-- An Instagram-only account lives in the device session that made it. Once it has no recovery email and no session left
-- anywhere (logged out, or the app deleted and its session revoked), nobody can open it again, yet it kept its Instagram
-- account and refused every later sign-in with a link conflict. Such an account now lets its Instagram account go: whoever
-- proves that Instagram account again links it to the account they are signed in to, as on a first connection. The old
-- account's data stays where it is, out of everyone's reach as before. A banned, suspended or rejected account keeps its
-- Instagram account, so signing out never gets round a moderation decision.
create function sc_instagram_private.released(p_user uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select from auth.users u where u.id = p_user and u.is_anonymous
      and coalesce(u.email, '') = '' and coalesce(u.email_change, '') = ''
      and (u.banned_until is null or u.banned_until <= statement_timestamp()))
    and not exists (select from auth.sessions s where s.user_id = p_user
      and (s.not_after is null or s.not_after > clock_timestamp()))
    and not exists (select from public.memberships m where m.user_id = p_user and m.status in ('suspended', 'rejected'));
$$;

create or replace function public.sc_instagram_resolve(p_ticket text, p_challenge text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_flow sc_instagram_private.flows;
begin
  select * into v_flow from sc_instagram_private.flows
    where ticket_digest = p_ticket and challenge = p_challenge for update;
  if not found or v_flow.expires_at <= clock_timestamp() or v_flow.linked_id is not null then
    raise exception 'instagram_ticket_invalid';
  end if;
  if v_flow.owner_id is not null and sc_instagram_private.released(v_flow.owner_id) then
    return jsonb_build_object('handle', v_flow.handle, 'tokenHash', null);
  end if;
  if v_flow.person_authorized then
    -- Instagram's own login signs a returning member in through their recovery email. Without one, only the
    -- device that holds the account's session can open it.
    if v_flow.owner_id is not null and public.sc_member_verified_email(v_flow.owner_id) is null then
      raise exception 'instagram_link_conflict';
    end if;
    return sc_instagram_private.resolve_person(p_ticket, p_challenge);
  end if;
  return jsonb_build_object('handle', v_flow.handle, 'tokenHash', null);
end;
$$;

create or replace function public.sc_instagram_link(p_ticket text, p_challenge text, p_user uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_flow sc_instagram_private.flows; v_handle text; v_deleted timestamptz;
begin
  perform 1 from auth.users u where u.id = p_user and u.deleted_at is null
    and (u.banned_until is null or u.banned_until <= statement_timestamp())
    and (u.is_anonymous or (u.email_confirmed_at is not null and u.email is not null))
    for share;
  if not found then raise exception 'unauthenticated'; end if;
  select deleted_at into v_deleted from public.creator_cards where user_id = p_user for share;
  if v_deleted is not null then raise exception 'forbidden'; end if;

  select * into v_flow from sc_instagram_private.flows
    where ticket_digest = p_ticket and challenge = p_challenge for update;
  if not found or v_flow.expires_at <= clock_timestamp() or v_flow.login_digest is not null then
    raise exception 'instagram_ticket_invalid';
  end if;
  if v_flow.linked_id is not null and v_flow.linked_id <> p_user then
    raise exception 'instagram_link_conflict';
  end if;
  if v_flow.owner_id is not null and v_flow.owner_id <> p_user then
    if not sc_instagram_private.released(v_flow.owner_id) then raise exception 'instagram_link_conflict'; end if;
    delete from sc_instagram_private.identities where instagram_id = v_flow.instagram_id and user_id = v_flow.owner_id;
  end if;
  if v_flow.lease_until > clock_timestamp() then raise exception 'unavailable'; end if;

  -- Either unique key can conflict. An existing binding is writable only by
  -- the exact same pair, including when another ticket raced to install it.
  insert into sc_instagram_private.identities(instagram_id, user_id, handle, verified_at)
    values (v_flow.instagram_id, p_user, v_flow.handle, v_flow.verified_at) on conflict do nothing;
  update sc_instagram_private.identities set
    handle = case when verified_at < v_flow.verified_at then v_flow.handle else handle end,
    verified_at = greatest(verified_at, v_flow.verified_at)
    where instagram_id = v_flow.instagram_id and user_id = p_user returning handle into v_handle;
  if not found then raise exception 'instagram_link_conflict'; end if;

  update sc_instagram_private.flows set linked_id = p_user, lease = null, lease_until = null
    where state_digest = v_flow.state_digest;
  return v_handle;
end;
$$;

revoke all on function sc_instagram_private.released(uuid) from public, anon, authenticated, service_role;
revoke all on function public.sc_instagram_resolve(text, text), public.sc_instagram_link(text, text, uuid)
  from public, anon, authenticated;
grant execute on function public.sc_instagram_resolve(text, text), public.sc_instagram_link(text, text, uuid) to service_role;
