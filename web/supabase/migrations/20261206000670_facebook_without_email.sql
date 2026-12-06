-- Facebook shares no email for many accounts, such as those made with a phone number, and Supabase Auth's
-- email_optional setting signs them in anyway. Such an account opens the app like an email one, and can add a
-- recovery email later, as an Instagram device account can. Every account that signed in with Facebook counts,
-- whether or not it has an email, so a member who signs in both ways stays one member.
create or replace function sc_gateway.verified(actor uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists(select from auth.users u where u.id = actor
    and u.deleted_at is null and (u.banned_until is null or u.banned_until <= statement_timestamp())
    and (
      (not u.is_anonymous and u.email_confirmed_at is not null and u.email is not null)
      or (not u.is_anonymous and exists (
        select from auth.identities i where i.user_id = u.id and i.provider = 'facebook'
      ))
      or (u.is_anonymous and exists (
        select from sc_instagram_private.identities i where i.user_id = u.id
      ))
    ));
$$;

create or replace function public.sc_instagram_link(p_ticket text, p_challenge text, p_user uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_flow sc_instagram_private.flows; v_handle text; v_deleted timestamptz;
begin
  perform 1 from auth.users u where u.id = p_user and u.deleted_at is null
    and (u.banned_until is null or u.banned_until <= statement_timestamp())
    and (u.is_anonymous or (u.email_confirmed_at is not null and u.email is not null)
      or exists (select from auth.identities i where i.user_id = u.id and i.provider = 'facebook'))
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
