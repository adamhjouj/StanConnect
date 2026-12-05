create function public.sc_member_review(p_actor uuid, p_circle uuid, p_user uuid, p_body jsonb) returns jsonb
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
  if v_status = 'admitted' and (not public.sc_member_is_complete(p_user) or public.sc_member_verified_email(p_user) is null)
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

create function public.sc_member_moderate(p_actor uuid, p_circle uuid, p_user uuid, p_body jsonb) returns jsonb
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
      or (v_status = 'admitted' and (not public.sc_member_is_complete(p_user) or public.sc_member_verified_email(p_user) is null))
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

create function public.sc_member_change_allowance(p_actor uuid, p_circle uuid, p_user uuid, p_body jsonb) returns jsonb
language plpgsql set search_path = '' as $$
declare v_m public.memberships; v_allowance integer := (p_body->>'allowance')::integer; v_now timestamptz;
begin
  if not public.sc_member_is_curator(p_circle, p_actor) then raise exception 'forbidden'; end if;
  perform public.sc_member_lock(p_circle);
  if not public.sc_member_is_curator(p_circle, p_actor) then raise exception 'forbidden'; end if;
  select * into v_m from public.memberships where (circle_id, user_id) = (p_circle, p_user) for update;
  if not found then raise exception 'not_found'; end if;
  if v_m.version is distinct from (p_body->>'expectedVersion')::integer then raise exception 'stale_version'; end if;
  if v_allowance is null or v_allowance < 0 then raise exception 'invalid_input'; end if;
  v_now := clock_timestamp();
  perform public.sc_member_expire_invites(p_circle, p_user, v_now);
  if (select used + reserved from public.sc_member_invite_counts(p_circle, p_user, v_now)) > v_allowance then
    raise exception 'cap_exhausted';
  end if;
  update public.memberships set invite_allowance = v_allowance, version = version + 1
    where (circle_id, user_id) = (p_circle, p_user) returning * into v_m;
  insert into public.audit_events(circle_id, actor_id, target_id, action, metadata)
    values (p_circle, p_actor, p_user, 'allowance_change', jsonb_build_object('allowance', v_m.invite_allowance, 'version', v_m.version));
  return public.sc_member_format_membership(v_m);
end;
$$;

create function public.sc_member_submit_report(p_user uuid, p_circle uuid, p_body jsonb) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_subject uuid := (p_body->>'subjectId')::uuid;
  v_match uuid := (p_body->>'matchId')::uuid;
  v_counterpart uuid;
  v_category text := p_body->>'category';
  v_block boolean := (p_body->>'block')::boolean;
  v_record public.safety_reports;
begin
  perform public.sc_member_lock(p_circle);
  if not exists (select 1 from public.memberships where (circle_id, user_id) = (p_circle, p_user))
    and p_circle is distinct from public.sc_member_default_circle(p_user) then raise exception 'not_found'; end if;
  if v_block is null or v_category is null then raise exception 'invalid_input'; end if;
  if v_category = 'deletion' then
    if (v_subject is not null and v_subject <> p_user) or v_match is not null or v_block then raise exception 'invalid_input'; end if;
    v_subject := p_user;
  else
    if v_subject = p_user then raise exception 'invalid_input'; end if;
    if v_match is not null then
      if to_regclass('public.matches') is null then raise exception 'not_found'; end if;
      select case when m.a = p_user then m.b else m.a end into v_counterpart
      from public.matches m join public.rounds r on r.id = m.round_id
      where m.id = v_match and r.circle_id = p_circle and p_user in (m.a, m.b);
      if not found or (v_subject is not null and v_subject is distinct from v_counterpart) then raise exception 'not_found'; end if;
      v_subject := v_counterpart;
    elsif v_subject is not null and not (
      public.sc_member_is_admitted(p_circle, p_user) and (
        public.sc_member_visible(p_circle, p_user, v_subject) or exists (
          select 1 from public.member_blocks b where (b.circle_id, b.blocker_id, b.blocked_id) = (p_circle, p_user, v_subject)))) then
      raise exception 'not_found';
    end if;
    if v_block and v_subject is null then raise exception 'invalid_input'; end if;
    if v_category = 'attendance_correction' and v_match is null then raise exception 'invalid_input'; end if;
  end if;
  insert into public.safety_reports(circle_id, reporter_id, subject_id, match_id, category, note, block)
    values (p_circle, p_user, v_subject, v_match, v_category, btrim(p_body->>'note'), v_block) returning * into v_record;
  if v_block then
    insert into public.member_blocks(circle_id, blocker_id, blocked_id) values (p_circle, p_user, v_subject) on conflict do nothing;
    perform public.sc_cancel_member(p_circle, p_user, v_subject);
  end if;
  return public.sc_member_format_report(v_record, false);
end;
$$;

create function public.sc_member_resolve_report(p_actor uuid, p_report uuid, p_body jsonb) returns jsonb
language plpgsql set search_path = '' as $$
declare v_r public.safety_reports;
begin
  select * into v_r from public.safety_reports where id = p_report;
  if not found or not public.sc_member_is_curator(v_r.circle_id, p_actor) then raise exception 'not_found'; end if;
  perform public.sc_member_lock(v_r.circle_id);
  if not public.sc_member_is_curator(v_r.circle_id, p_actor) then raise exception 'not_found'; end if;
  select * into strict v_r from public.safety_reports where id = p_report for update;
  if v_r.status is distinct from p_body->>'expectedStatus' or v_r.status <> 'open' then raise exception 'state_conflict'; end if;
  if nullif(btrim(p_body->>'resolution'), '') is null then raise exception 'invalid_input'; end if;
  update public.safety_reports set status = 'resolved', resolution_note = btrim(p_body->>'resolution'), resolved_by = p_actor
    where id = p_report returning * into v_r;
  insert into public.audit_events(circle_id, actor_id, target_id, action, metadata)
    values (v_r.circle_id, p_actor, p_report, 'safety_report_resolution', jsonb_build_object('status', v_r.status, 'category', v_r.category));
  return public.sc_member_format_report(v_r, true);
end;
$$;
