-- Joining Inspo Groups is immediate. An Inspo Group is a creator's handle, and nobody has to create it first: joining
-- one is a row. The first pick is the member's home group (memberships.inspiration_handle, where their invitations
-- lead), and each other pick is a creator_group_follows row. Stanley no longer chooses a group, so placement can't fail
-- or wait on a reply.
drop trigger follow_placement_inspirations on public.memberships;
drop function sc_instagram_private.follow_placement_inspirations();
drop function public.sc_placement_finish(uuid, uuid, text);
drop function public.sc_placement_job(uuid, uuid, text[]);

-- The service calls this with the verified session actor. Without picks it reports where the member stands, and
-- submitting again after joining returns 'joined', so a retried request is harmless.
create function public.sc_placement(p_user uuid, p_inspirations text[] default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_circle uuid;
begin
  if p_inspirations is not null then perform public.sc_member_lock_profile(p_user); end if;
  v_circle := public.sc_member_default_circle(p_user);
  if not public.sc_placement_eligible(p_user, v_circle) then
    if public.sc_member_is_admitted(v_circle, p_user) then return jsonb_build_object('status', 'joined'); end if;
    return jsonb_build_object('status', 'ineligible');
  end if;
  if p_inspirations is null then return jsonb_build_object('status', 'ready'); end if;
  if coalesce(cardinality(p_inspirations), 0) not between 1 and 12
    or exists (select 1 from unnest(p_inspirations) h where h is null or h !~ '^[a-z0-9._]{1,30}$') then
    raise exception 'invalid_input';
  end if;

  -- The membership goes in first, so its trigger announces the home group and the follows after it are deduplicated.
  insert into public.memberships (circle_id, user_id, path, status, admitted_at, inspiration_handle)
    values (v_circle, p_user, 'stanley', 'admitted', clock_timestamp(), p_inspirations[1]);
  insert into public.creator_group_follows (circle_id, user_id, handle)
    select v_circle, p_user, h from unnest(p_inspirations) h where h <> p_inspirations[1] on conflict do nothing;
  insert into public.audit_events (circle_id, actor_id, target_id, action, metadata)
    values (v_circle, p_user, p_user, 'inspo_placement', jsonb_build_object('homeGroup', p_inspirations[1]));
  return jsonb_build_object('status', 'joined');
end;
$$;

revoke all on function public.sc_placement(uuid, text[]) from public, anon, authenticated, service_role;
grant execute on function public.sc_placement(uuid, text[]) to service_role;

-- Redeeming an invitation used to clear a waiting placement job. There are none now, so the table goes.
create or replace function public.sc_member_redeem(p_user uuid, p_email text, p_body jsonb, p_inspect boolean) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_invite public.invites;
  v_member public.memberships;
  v_sponsor public.creator_cards;
  v_hash text;
  v_now timestamptz;
  v_consent boolean := (p_body->>'attributionConsent')::boolean;
  v_a uuid;
  v_b uuid;
begin
  if coalesce(p_body->>'token', '') !~ '^[0-9a-f]{64}$' then raise exception 'invitation_invalid'; end if;
  v_hash := encode(sha256(convert_to(p_body->>'token', 'UTF8')), 'hex');
  select * into v_invite from public.invites where token_hash = v_hash and recipient_email_normalized = p_email;
  if not found or v_invite.sponsor_id = p_user or not exists (
    select 1 from public.circles where id = v_invite.circle_id and active) then raise exception 'invitation_invalid'; end if;

  if not p_inspect then
    perform 1 from public.circles where id = v_invite.circle_id and active for update;
    if not found then raise exception 'invitation_invalid'; end if;
    perform 1 from public.memberships m where m.circle_id = v_invite.circle_id and m.user_id in (v_invite.sponsor_id, p_user)
      order by m.user_id for update;
    select * into strict v_invite from public.invites where token_hash = v_hash for update;
    if public.sc_member_verified_email(p_user) is distinct from v_invite.recipient_email_normalized then raise exception 'invitation_invalid'; end if;
  end if;
  v_now := clock_timestamp();
  select * into v_member from public.memberships where (circle_id, user_id) = (v_invite.circle_id, p_user);
  if not p_inspect and v_invite.status = 'redeemed' then
    if v_invite.recipient_id is distinct from p_user or v_member.invite_id is distinct from v_invite.id then
      raise exception 'invitation_invalid';
    end if;
    return public.sc_member_format_membership(v_member);
  end if;
  if not p_inspect and v_invite.status = 'revoked' and v_invite.close_reason = 'already_member'
    and v_member.status = 'admitted' then return public.sc_member_format_membership(v_member); end if;
  if v_invite.status <> 'issued' or v_invite.expires_at <= v_now or v_member.status in ('suspended', 'withdrawn')
    or public.sc_member_blocked(v_invite.circle_id, v_invite.sponsor_id, p_user)
    or not public.sc_member_is_admitted(v_invite.circle_id, v_invite.sponsor_id) then raise exception 'invitation_invalid'; end if;

  if p_inspect then
    select * into v_sponsor from public.creator_cards where user_id = v_invite.sponsor_id;
    return jsonb_build_object('inviter', jsonb_build_object('userId', v_sponsor.user_id, 'displayName', v_sponsor.display_name),
       'circle', (select public.sc_member_format_circle(c) from public.circles c where c.id = v_invite.circle_id),
       'expiresAt', v_invite.expires_at, 'inspirationHandle', v_invite.inspiration_handle, 'profileComplete', public.sc_member_is_complete(p_user));
  end if;
  if v_member.status = 'admitted' then
    update public.invites set status = 'revoked', close_reason = 'already_member' where id = v_invite.id;
    return public.sc_member_format_membership(v_member);
  end if;
  if (p_body->>'knows')::boolean is distinct from true or v_consent is null or not public.sc_member_is_complete(p_user) then
    raise exception 'invalid_input';
  end if;
  if (select n.used + n.reserved > m.invite_allowance from public.memberships m
    cross join public.sc_member_invite_counts(v_invite.circle_id, v_invite.sponsor_id, v_now) n
    where (m.circle_id, m.user_id) = (v_invite.circle_id, v_invite.sponsor_id)) then raise exception 'invitation_invalid'; end if;

  perform public.sc_member_expire_invites(v_invite.circle_id, v_invite.sponsor_id, v_now);
  update public.invites set status = 'redeemed', recipient_id = p_user, recipient_ack_at = v_now, redeemed_at = v_now
    where id = v_invite.id;
  insert into public.memberships as m(circle_id, user_id, path, status, invite_id, admitted_at, inspiration_handle)
    values (v_invite.circle_id, p_user, 'invited', 'admitted', v_invite.id, v_now, v_invite.inspiration_handle)
    on conflict (circle_id, user_id) do update set path = 'invited', status = 'admitted', invite_id = excluded.invite_id,
      admitted_at = excluded.admitted_at, inspiration_handle = excluded.inspiration_handle, reviewed_by = null, public_reason = null, version = m.version + 1 returning * into v_member;
  insert into public.sponsorships(invite_id, circle_id, sponsor_id, recipient_id, sponsor_ack_at, recipient_ack_at,
    sponsor_attribution_consent, recipient_attribution_consent)
    values (v_invite.id, v_invite.circle_id, v_invite.sponsor_id, p_user, v_invite.sponsor_ack_at, v_now,
      v_invite.sponsor_attribution_consent, v_consent);
  v_a := least(p_user, v_invite.sponsor_id);
  v_b := greatest(p_user, v_invite.sponsor_id);
  insert into public.known_connections as k(circle_id, a, b, status, a_ack_at, b_ack_at, a_attribution_consent,
    b_attribution_consent, source_invite_id)
  values (v_invite.circle_id, v_a, v_b, 'active', case when v_a = p_user then v_now else v_invite.sponsor_ack_at end,
    case when v_b = p_user then v_now else v_invite.sponsor_ack_at end,
    case when v_a = p_user then v_consent else v_invite.sponsor_attribution_consent end,
    case when v_b = p_user then v_consent else v_invite.sponsor_attribution_consent end, v_invite.id)
  on conflict (circle_id, a, b) do update set status = 'active', a_ack_at = excluded.a_ack_at, b_ack_at = excluded.b_ack_at,
    a_attribution_consent = excluded.a_attribution_consent, b_attribution_consent = excluded.b_attribution_consent,
    source_invite_id = excluded.source_invite_id, version = k.version + 1;
  insert into public.audit_events(circle_id, actor_id, target_id, action, metadata)
    values (v_invite.circle_id, p_user, p_user, 'invite_redeem', jsonb_build_object('status', 'admitted', 'inviteId', v_invite.id));
  return public.sc_member_format_membership(v_member);
end;
$$;

drop table sc_instagram_private.placement_jobs;
