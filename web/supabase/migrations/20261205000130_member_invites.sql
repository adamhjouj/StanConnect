create function public.sc_member_expire_invites(p_circle uuid, p_sponsor uuid, p_now timestamptz) returns void
language sql set search_path = '' as $$
  update public.invites set status = 'expired', close_reason = 'expired'
    where (circle_id, sponsor_id) = (p_circle, p_sponsor) and status = 'issued' and expires_at <= p_now;
$$;

create function public.sc_member_revoke_sponsor(p_circle uuid, p_sponsor uuid) returns void
language plpgsql set search_path = '' as $$
begin
  perform public.sc_member_expire_invites(p_circle, p_sponsor, clock_timestamp());
  update public.invites set status = 'revoked', close_reason = 'sponsor_ineligible'
    where (circle_id, sponsor_id) = (p_circle, p_sponsor) and status = 'issued';
end;
$$;

create function public.sc_member_issue(p_user uuid, p_circle uuid, p_invite uuid, p_body jsonb) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_existing public.invites;
  v_new public.invites;
  v_email text := lower(btrim(p_body->>'recipientEmail'));
  v_sponsor uuid := p_user;
  v_consent boolean := (p_body->>'attributionConsent')::boolean;
  v_ack timestamptz;
  v_now timestamptz;
  v_token text;
  v_cap integer;
begin
  if p_invite is not null then
    select * into v_existing from public.invites where id = p_invite;
    if not found or (v_existing.sponsor_id <> p_user and not public.sc_member_is_curator(v_existing.circle_id, p_user)) then
      raise exception 'not_found';
    end if;
    p_circle := v_existing.circle_id;
    v_sponsor := v_existing.sponsor_id;
  end if;
  perform public.sc_member_lock(p_circle);
  v_now := clock_timestamp();
  v_ack := v_now;
  select invite_allowance into v_cap from public.memberships where (circle_id, user_id) = (p_circle, v_sponsor) for update;
  if not public.sc_member_is_admitted(p_circle, v_sponsor) then raise exception 'forbidden'; end if;
  if v_sponsor <> p_user and not public.sc_member_is_curator(p_circle, p_user) then raise exception 'not_found'; end if;
  perform public.sc_member_expire_invites(p_circle, v_sponsor, v_now);

  if p_invite is null then
    if (p_body->>'knows')::boolean is distinct from true or v_email is null
      or length(v_email) > 254 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
      or exists (select 1 from auth.users where id = p_user and lower(btrim(email)) = v_email) then
      raise exception 'invalid_input';
    end if;
    select * into v_existing from public.invites where (circle_id, sponsor_id, recipient_email_normalized) = (p_circle, v_sponsor, v_email)
      and status = 'issued' for update;
    if found then
      return jsonb_build_object('inviteId', v_existing.id, 'status', v_existing.status,
        'invite', public.sc_member_format_invite(v_existing, v_now), 'linkReissueRequired', true);
    end if;
  else
    select * into strict v_existing from public.invites where id = p_invite for update;
    if v_existing.status not in ('issued', 'expired') then raise exception 'state_conflict'; end if;
    if v_existing.status is distinct from p_body->>'expectedStatus' then raise exception 'state_conflict'; end if;
    v_email := v_existing.recipient_email_normalized;
    v_consent := v_existing.sponsor_attribution_consent;
    v_ack := v_existing.sponsor_ack_at;
    if exists (select 1 from public.invites where (circle_id, sponsor_id, recipient_email_normalized) = (p_circle, v_sponsor, v_email)
      and status = 'issued' and id <> p_invite) then raise exception 'state_conflict'; end if;
    if v_existing.status = 'issued' then update public.invites set status = 'revoked', close_reason = 'rotated' where id = p_invite; end if;
  end if;

  if (select used + reserved from public.sc_member_invite_counts(p_circle, v_sponsor, v_now)) >= v_cap then
    raise exception 'cap_exhausted';
  end if;
  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.invites(circle_id, sponsor_id, recipient_email_normalized, token_hash, expires_at,
    status, sponsor_ack_at, sponsor_attribution_consent, replaces_invite_id)
  values (p_circle, v_sponsor, v_email, encode(sha256(convert_to(v_token, 'UTF8')), 'hex'), v_now + interval '7 days',
    'issued', v_ack, v_consent, p_invite) returning * into v_new;
  insert into public.audit_events(circle_id, actor_id, target_id, action, metadata)
    values (p_circle, p_user, v_new.id, case when p_invite is null then 'invite_issue' else 'invite_reissue' end,
      jsonb_build_object('status', 'issued', 'replacesInviteId', p_invite));
  return jsonb_build_object('inviteId', v_new.id, 'status', v_new.status, 'invite', public.sc_member_format_invite(v_new, v_now),
    'token', v_token, 'linkReissueRequired', false);
end;
$$;

create function public.sc_member_revoke(p_user uuid, p_invite uuid, p_status text) returns jsonb
language plpgsql set search_path = '' as $$
declare v_invite public.invites; v_now timestamptz;
begin
  select * into v_invite from public.invites where id = p_invite;
  if not found or (v_invite.sponsor_id <> p_user and not public.sc_member_is_curator(v_invite.circle_id, p_user)) then
    raise exception 'not_found';
  end if;
  perform public.sc_member_lock(v_invite.circle_id);
  if not public.sc_member_is_curator(v_invite.circle_id, p_user) and not (
    v_invite.sponsor_id = p_user and public.sc_member_is_admitted(v_invite.circle_id, p_user)) then raise exception 'not_found'; end if;
  perform 1 from public.memberships where (circle_id, user_id) = (v_invite.circle_id, v_invite.sponsor_id) for update;
  v_now := clock_timestamp();
  perform public.sc_member_expire_invites(v_invite.circle_id, v_invite.sponsor_id, v_now);
  select * into strict v_invite from public.invites where id = p_invite for update;
  if v_invite.status in ('revoked', 'expired') then return public.sc_member_format_invite(v_invite, v_now); end if;
  if v_invite.status = 'redeemed' or v_invite.status is distinct from p_status then raise exception 'state_conflict'; end if;
  update public.invites set status = 'revoked', close_reason = 'revoked' where id = p_invite returning * into v_invite;
  insert into public.audit_events(circle_id, actor_id, target_id, action, metadata)
    values (v_invite.circle_id, p_user, p_invite, 'invite_revoke', jsonb_build_object('status', 'revoked'));
  return public.sc_member_format_invite(v_invite, v_now);
end;
$$;

create function public.sc_member_redeem(p_user uuid, p_email text, p_body jsonb, p_inspect boolean) returns jsonb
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
       'expiresAt', v_invite.expires_at, 'profileComplete', public.sc_member_is_complete(p_user));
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
  insert into public.memberships as m(circle_id, user_id, path, status, invite_id, admitted_at)
    values (v_invite.circle_id, p_user, 'invited', 'admitted', v_invite.id, v_now)
    on conflict (circle_id, user_id) do update set path = 'invited', status = 'admitted', invite_id = excluded.invite_id,
      admitted_at = excluded.admitted_at, reviewed_by = null, public_reason = null, version = m.version + 1 returning * into v_member;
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
