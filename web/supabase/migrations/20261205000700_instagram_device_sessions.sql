-- Meta Unified Login grants access to a business asset. Only an existing
-- personal session can open a previously linked account.
create or replace function sc_gateway.verified(actor uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists(select from auth.users u where u.id = actor
    and u.deleted_at is null and (u.banned_until is null or u.banned_until <= statement_timestamp())
    and (
      (not u.is_anonymous and u.email_confirmed_at is not null and u.email is not null)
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
  if (v_flow.owner_id is not null and v_flow.owner_id <> p_user) or
     (v_flow.linked_id is not null and v_flow.linked_id <> p_user) then
    raise exception 'instagram_link_conflict';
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

create or replace function public.sc_placement_eligible(p_user uuid, p_circle uuid) returns boolean
language sql stable set search_path = '' as $$
  select p_circle is not null and sc_gateway.verified(p_user)
    and public.sc_member_is_complete(p_user)
    and exists (select 1 from public.circles where id = p_circle and active)
    and exists (select 1 from sc_instagram_private.identities where user_id = p_user)
    and not exists (select 1 from public.memberships where user_id = p_user)
    and not exists (select 1 from public.curator_roles where user_id = p_user);
$$;

create or replace function public.sc_member_me(p_user uuid, p_circle uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('userId', p_user,
    'instagramHandle', (select handle from sc_instagram_private.identities where user_id = p_user),
    'hasVerifiedEmail', public.sc_member_verified_email(p_user) is not null,
    'profile', (select public.sc_member_format_card(c) from public.creator_cards c where c.user_id = p_user and c.deleted_at is null),
    'settings', (select public.sc_member_format_settings(s) from public.creator_settings s where s.user_id = p_user),
    'membership', (select public.sc_member_format_membership(m) from public.memberships m where (m.circle_id, m.user_id) = (p_circle, p_user)),
    'circle', (select public.sc_member_format_circle(c) from public.circles c where c.id = p_circle),
    'curator', public.sc_member_curator_circle(p_user) is not null,
    'destination', case
      when public.sc_member_is_admitted(p_circle, p_user) then '/circle'
      when not public.sc_member_is_complete(p_user) then '/onboarding'
      when exists (select 1 from public.memberships m where (m.circle_id, m.user_id) = (p_circle, p_user)) then '/application'
      when public.sc_placement_eligible(p_user, p_circle) then '/placement'
      else '/apply' end,
    'evidence', public.sc_member_owned_evidence(p_user),
    'summary', (select public.sc_member_format_summary(s) from public.creator_summaries s
      join public.creator_settings cs using (user_id) where s.user_id = p_user and (s.origin <> 'ai' or cs.ai_consent)));
$$;

create or replace function public.sc_member(p_method text, p_path text[], p_body jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_circle uuid;
  v_size integer := cardinality(p_path);
  v_limit integer;
begin
  if not sc_gateway.verified(v_user) then raise exception 'unauthenticated'; end if;
  p_body := coalesce(p_body, '{}'::jsonb);
  if jsonb_typeof(p_body) <> 'object' or octet_length(p_body::text) > 30000 then raise exception 'invalid_input'; end if;
  v_circle := public.sc_member_default_circle(v_user);

  if p_path = array['me'] and p_method = 'GET' then
    return public.sc_member_me(v_user, v_circle);
  elsif p_path = array['me', 'profile'] and p_method = 'PUT' then
    return public.sc_member_save_profile(v_user, p_body);
  elsif p_path = array['me', 'evidence'] and p_method = 'POST' then
    return public.sc_member_save_evidence(v_user, p_method, null, p_body);
  elsif v_size = 3 and p_path[1:2] = array['me', 'evidence'] and p_method in ('PUT', 'DELETE') then
    return public.sc_member_save_evidence(v_user, p_method, p_path[3]::uuid, p_body);
  elsif p_path = array['applications'] and p_method = 'POST' then
    if (p_body->>'circleId')::uuid is distinct from v_circle then raise exception 'not_found'; end if;
    return public.sc_member_save_application(v_user, v_circle, p_body, true);
  elsif p_path = array['applications', 'me'] and p_method = 'GET' then
    return public.sc_member_application(v_user, v_circle);
  elsif p_path = array['applications', 'me'] and p_method = 'PUT' then
    return public.sc_member_save_application(v_user, v_circle, p_body, false);
  elsif p_path = array['memberships', 'withdraw'] and p_method = 'POST' then
    return public.sc_member_withdraw(v_user, (p_body->>'circleId')::uuid, (p_body->>'expectedVersion')::integer);
  elsif p_path in (array['circle'], array['circle', 'members']) and p_method = 'GET' then
    return public.sc_member_directory(v_circle, v_user, null);
  elsif v_size = 3 and p_path[1:2] = array['circle', 'members'] and p_method = 'GET' then
    return public.sc_member_directory(v_circle, v_user, p_path[3]::uuid);
  elsif p_path = array['connections'] and p_method = 'GET' then
    if not public.sc_member_is_admitted(v_circle, v_user) then raise exception 'forbidden'; end if;
    return public.sc_member_connections(v_user, v_circle);
  elsif p_path = array['connections'] and p_method = 'POST' then
    return public.sc_member_assert_connection(v_user, v_circle, (p_body->>'memberId')::uuid, p_body);
  elsif v_size = 2 and p_path[1] = 'connections' and p_method = 'PUT' then
    return public.sc_member_edit_connection(v_user, p_path[2]::uuid, p_body, false);
  elsif v_size = 3 and p_path[1] = 'connections' and p_path[3] = 'respond' and p_method = 'POST' then
    return public.sc_member_edit_connection(v_user, p_path[2]::uuid, p_body, true);
  elsif p_path = array['invites'] and p_method = 'GET' then
    if not public.sc_member_is_admitted(v_circle, v_user) then raise exception 'forbidden'; end if;
    return public.sc_member_invite_list(v_circle, v_user, clock_timestamp());
  elsif p_path = array['invites'] and p_method = 'POST' then
    return public.sc_member_issue(v_user, (p_body->>'circleId')::uuid, null, p_body);
  elsif v_size = 3 and p_path[1] = 'invites' and p_path[3] = 'reissue' and p_method = 'POST' then
    return public.sc_member_issue(v_user, null, p_path[2]::uuid, p_body);
  elsif v_size = 3 and p_path[1] = 'invites' and p_path[3] = 'revoke' and p_method = 'POST' then
    return public.sc_member_revoke(v_user, p_path[2]::uuid, p_body->>'expectedStatus');
  elsif p_path in (array['invites', 'inspect'], array['invites', 'redeem']) and p_method = 'POST' then
    return public.sc_member_redeem(v_user, public.sc_member_verified_email(v_user), p_body, p_path[2] = 'inspect');
  elsif p_path = array['reports'] and p_method = 'POST' then
    return public.sc_member_submit_report(v_user, (p_body->>'circleId')::uuid, p_body);
  elsif p_path = array['curator', 'overview'] and p_method = 'GET' then
    v_circle := coalesce((p_body->>'circleId')::uuid, public.sc_member_curator_circle(v_user));
    v_limit := coalesce((p_body->>'limit')::integer, 50);
    if v_limit not between 1 and 100 then raise exception 'invalid_input'; end if;
    return public.sc_member_overview(v_circle, v_user, (p_body->>'applicationId')::uuid, v_limit);
  elsif v_size = 4 and p_path[1:2] = array['curator', 'memberships'] then
    v_circle := public.sc_member_curator_circle(v_user);
    if p_method = 'POST' and p_path[4] = 'review' then return public.sc_member_review(v_user, v_circle, p_path[3]::uuid, p_body); end if;
    if p_method = 'POST' and p_path[4] = 'status' then return public.sc_member_moderate(v_user, v_circle, p_path[3]::uuid, p_body); end if;
    if p_method = 'PUT' and p_path[4] = 'allowance' then return public.sc_member_change_allowance(v_user, v_circle, p_path[3]::uuid, p_body); end if;
  elsif v_size = 4 and p_path[1:2] = array['curator', 'reports'] and p_path[4] = 'resolve' and p_method = 'POST' then
    return public.sc_member_resolve_report(v_user, p_path[3]::uuid, p_body);
  end if;
  raise exception 'not_found';
exception
  when invalid_text_representation or invalid_parameter_value or check_violation or not_null_violation
    or numeric_value_out_of_range or invalid_datetime_format or datetime_field_overflow then
    raise exception 'invalid_input';
end;
$$;

create or replace function public.sc_member_review(p_actor uuid, p_circle uuid, p_user uuid, p_body jsonb) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_m public.memberships;
  v_path text := p_body->>'path';
  v_action text := p_body->>'action';
  v_reason text := nullif(btrim(p_body->>'publicReason'), '');
  v_status text;
  v_private text := nullif(btrim(p_body->>'privateNote'), '');
begin
  if not public.sc_member_is_curator(p_circle, p_actor) then raise exception 'forbidden'; end if;
  perform public.sc_member_lock(p_circle);
  if not public.sc_member_is_curator(p_circle, p_actor) then raise exception 'forbidden'; end if;
  if v_path is null or v_path not in ('founding', 'curator', 'application') or v_reason is null then raise exception 'invalid_input'; end if;
  v_status := case v_action when 'admit' then 'admitted' when 'reject' then 'rejected'
    when 'start-review' then 'under_review' when 'waitlist' then 'waitlisted' end;
  if v_status is null then raise exception 'invalid_input'; end if;

  select * into v_m from public.memberships where (circle_id, user_id) = (p_circle, p_user) for update;
  if coalesce(v_m.version, 0) is distinct from (p_body->>'expectedVersion')::integer then raise exception 'stale_version'; end if;
  if v_status = 'admitted' and (not public.sc_member_is_complete(p_user) or not sc_gateway.verified(p_user))
    then raise exception 'invalid_input'; end if;

  if v_m.user_id is null then
    if v_status <> 'admitted' or v_path = 'application' then raise exception 'state_conflict'; end if;
    insert into public.memberships(circle_id, user_id, path, status, admitted_at, reviewed_by, public_reason)
      values (p_circle, p_user, v_path, 'admitted', clock_timestamp(), p_actor, v_reason) returning * into v_m;
  else
    if (v_status = 'under_review' and v_m.status <> 'waitlisted')
      or v_m.status not in ('profile_pending', 'waitlisted', 'under_review') then raise exception 'state_conflict'; end if;
    update public.memberships set path = case when invite_id is null then v_path else path end, status = v_status,
      admitted_at = case when v_status = 'admitted' then coalesce(admitted_at, clock_timestamp()) else admitted_at end,
      reviewed_by = p_actor, public_reason = v_reason, version = version + 1
      where (circle_id, user_id) = (p_circle, p_user) returning * into v_m;
  end if;
  if p_body ? 'privateNote' then
    update public.applications set private_review_note = v_private, version = version + 1
      where (circle_id, user_id) = (p_circle, p_user);
    if not found and v_private is not null then raise exception 'invalid_input'; end if;
  end if;
  insert into public.audit_events(circle_id, actor_id, target_id, action, metadata)
    values (p_circle, p_actor, p_user, 'membership_review', jsonb_build_object('path', v_m.path, 'status', v_m.status, 'version', v_m.version));
  return public.sc_member_format_membership(v_m);
end;
$$;

create or replace function public.sc_member_moderate(p_actor uuid, p_circle uuid, p_user uuid, p_body jsonb) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_m public.memberships;
  v_action text := p_body->>'action';
  v_reason text := nullif(btrim(p_body->>'reason'), '');
  v_status text;
begin
  if not public.sc_member_is_curator(p_circle, p_actor) then raise exception 'forbidden'; end if;
  perform public.sc_member_lock(p_circle);
  if not public.sc_member_is_curator(p_circle, p_actor) then raise exception 'forbidden'; end if;
  select * into v_m from public.memberships where (circle_id, user_id) = (p_circle, p_user) for update;
  if not found then raise exception 'not_found'; end if;
  if v_m.version is distinct from (p_body->>'expectedVersion')::integer then raise exception 'stale_version'; end if;
  if v_reason is null then raise exception 'invalid_input'; end if;
  if v_action = 'suspend' then
    if v_m.status = 'suspended' then raise exception 'state_conflict'; end if;
    v_status := 'suspended';
    perform public.sc_member_revoke_sponsor(p_circle, p_user);
    perform public.sc_cancel_member(p_circle, p_user);
  elsif v_action = 'restore' then
    if v_m.status not in ('withdrawn', 'suspended') then raise exception 'state_conflict'; end if;
    v_status := p_body->>'status';
    if v_status is null or v_status not in ('admitted', 'waitlisted')
      or (v_status = 'admitted' and (not public.sc_member_is_complete(p_user) or not sc_gateway.verified(p_user)))
      then raise exception 'invalid_input'; end if;
  else raise exception 'invalid_input'; end if;
  update public.memberships set status = v_status, reviewed_by = p_actor, public_reason = v_reason,
    admitted_at = case when v_status = 'admitted' then coalesce(admitted_at, clock_timestamp()) else admitted_at end,
    version = version + 1 where (circle_id, user_id) = (p_circle, p_user) returning * into v_m;
  insert into public.audit_events(circle_id, actor_id, target_id, action, metadata)
    values (p_circle, p_actor, p_user, case when v_action = 'restore' then 'membership_restore' else 'membership_suspend' end,
      jsonb_build_object('status', v_m.status, 'version', v_m.version));
  return public.sc_member_format_membership(v_m);
end;
$$;
