create function public.sc_member_save_application(p_user uuid, p_circle uuid, p_body jsonb, p_create boolean) returns jsonb
language plpgsql set search_path = '' as $$
declare v_m public.memberships; v_a public.applications; v_now timestamptz;
begin
  perform public.sc_member_lock(p_circle);
  v_now := clock_timestamp();
  if not public.sc_member_is_complete(p_user) then raise exception 'invalid_input'; end if;
  select * into v_m from public.memberships where (circle_id, user_id) = (p_circle, p_user) for update;
  select * into v_a from public.applications where (circle_id, user_id) = (p_circle, p_user) for update;
  if v_m.status in ('admitted', 'suspended', 'withdrawn') then raise exception 'state_conflict'; end if;
  if p_create and v_a.id is not null then raise exception 'state_conflict'; end if;
  if not p_create then
    if v_a.id is null then raise exception 'not_found'; end if;
    if v_a.version is distinct from (p_body->>'expectedVersion')::integer then raise exception 'stale_version'; end if;
  end if;
  if v_m.user_id is null then
    insert into public.memberships(circle_id, user_id, path, status) values (p_circle, p_user, 'application', 'waitlisted') returning * into v_m;
  else
    update public.memberships set version = version + 1,
      status = case when status in ('profile_pending', 'rejected') then 'waitlisted' else status end,
      path = case when invite_id is null then 'application' else path end,
      public_reason = case when status in ('profile_pending', 'rejected') then null else public_reason end
      where (circle_id, user_id) = (p_circle, p_user) returning * into v_m;
  end if;
  if p_create then
    insert into public.applications(circle_id, user_id, effort_statement, source_links, submitted_at)
      values (p_circle, p_user, btrim(p_body->>'effortStatement'), p_body->'sourceLinks', v_now) returning * into v_a;
  else
    update public.applications set effort_statement = btrim(p_body->>'effortStatement'), source_links = p_body->'sourceLinks',
      submitted_at = v_now, version = version + 1 where id = v_a.id returning * into v_a;
  end if;
  insert into public.audit_events(circle_id, actor_id, target_id, action, metadata)
    values (p_circle, p_user, p_user, case when p_create then 'application_submitted' else 'application_updated' end,
      jsonb_build_object('status', v_m.status, 'applicationVersion', v_a.version, 'membershipVersion', v_m.version));
  return jsonb_build_object('membership', public.sc_member_format_membership(v_m), 'application', public.sc_member_format_application(v_a));
end;
$$;

create function public.sc_member_withdraw(p_user uuid, p_circle uuid, p_version integer) returns jsonb
language plpgsql set search_path = '' as $$
declare v_m public.memberships;
begin
  perform public.sc_member_lock(p_circle);
  select * into v_m from public.memberships where (circle_id, user_id) = (p_circle, p_user) for update;
  if not found then raise exception 'not_found'; end if;
  if v_m.version is distinct from p_version then raise exception 'stale_version'; end if;
  if v_m.status in ('withdrawn', 'suspended') then raise exception 'state_conflict'; end if;
  update public.memberships set status = 'withdrawn', public_reason = null, version = version + 1
    where (circle_id, user_id) = (p_circle, p_user) returning * into v_m;
  perform public.sc_member_revoke_sponsor(p_circle, p_user);
  perform public.sc_cancel_member(p_circle, p_user);
  insert into public.audit_events(circle_id, actor_id, target_id, action, metadata) values
    (p_circle, p_user, p_user, 'membership_withdrawal', jsonb_build_object('status', v_m.status, 'version', v_m.version));
  return public.sc_member_format_membership(v_m);
end;
$$;

create function public.sc_member_assert_connection(p_user uuid, p_circle uuid, p_other uuid, p_body jsonb) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_k public.known_connections;
  v_now timestamptz;
  v_a uuid := least(p_user, p_other);
  v_b uuid := greatest(p_user, p_other);
  v_consent boolean := (p_body->>'attributionConsent')::boolean;
begin
  perform public.sc_member_lock(p_circle);
  if not public.sc_member_is_admitted(p_circle, p_user) then raise exception 'forbidden'; end if;
  if p_other is null or p_other = p_user or (p_body->>'knows')::boolean is distinct from true or v_consent is null then
    raise exception 'invalid_input';
  end if;
  if not public.sc_member_visible(p_circle, p_user, p_other)
    or not public.sc_member_visible(p_circle, p_other, p_user) then raise exception 'not_found'; end if;
  perform 1 from public.memberships where circle_id = p_circle and user_id in (v_a, v_b) order by user_id for update;
  select * into v_k from public.known_connections where (circle_id, a, b) = (p_circle, v_a, v_b) for update;
  if v_k.status in ('pending', 'active') then return public.sc_member_format_connection(v_k, p_user); end if;
  v_now := clock_timestamp();
  insert into public.known_connections as k(circle_id, a, b, a_ack_at, b_ack_at, status, a_attribution_consent, b_attribution_consent)
  values (p_circle, v_a, v_b, case when v_a = p_user then v_now end, case when v_b = p_user then v_now end,
    'pending', v_a = p_user and v_consent, v_b = p_user and v_consent)
  on conflict (circle_id, a, b) do update set a_ack_at = excluded.a_ack_at, b_ack_at = excluded.b_ack_at,
    status = 'pending', a_attribution_consent = excluded.a_attribution_consent,
    b_attribution_consent = excluded.b_attribution_consent, source_invite_id = null, version = k.version + 1 returning * into v_k;
  return public.sc_member_format_connection(v_k, p_user);
end;
$$;

create function public.sc_member_edit_connection(p_user uuid, p_edge uuid, p_body jsonb, p_respond boolean) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_k public.known_connections;
  v_other uuid;
  v_actor_acknowledged boolean;
  v_consent boolean := (p_body->>'attributionConsent')::boolean;
  v_action text := p_body->>'action';
  v_now timestamptz;
begin
  select * into v_k from public.known_connections where id = p_edge and p_user in (a, b);
  if not found then raise exception 'not_found'; end if;
  perform public.sc_member_lock(v_k.circle_id);
  select * into strict v_k from public.known_connections where id = p_edge for update;
  v_other := case when v_k.a = p_user then v_k.b else v_k.a end;
  v_actor_acknowledged := case when v_k.a = p_user then v_k.a_ack_at is not null else v_k.b_ack_at is not null end;
  if not public.sc_member_is_admitted(v_k.circle_id, p_user) or not public.sc_member_visible(v_k.circle_id, p_user, v_other)
    then raise exception 'not_found'; end if;
  if v_k.version is distinct from (p_body->>'expectedVersion')::integer then raise exception 'stale_version'; end if;
  if p_respond then
    if v_k.status <> 'pending' or v_actor_acknowledged then raise exception 'state_conflict'; end if;
    if v_action = 'acknowledge' then
      if v_consent is null or not public.sc_member_visible(v_k.circle_id, v_other, p_user) then raise exception 'invalid_input'; end if;
      v_now := clock_timestamp();
      update public.known_connections set status = 'active',
        a_ack_at = case when a = p_user then v_now else a_ack_at end,
        b_ack_at = case when b = p_user then v_now else b_ack_at end,
        a_attribution_consent = case when a = p_user then v_consent else a_attribution_consent end,
        b_attribution_consent = case when b = p_user then v_consent else b_attribution_consent end,
        version = version + 1 where id = p_edge returning * into v_k;
      -- The newly acknowledged existing relationship is ineligible for a new-person introduction.
      perform public.sc_cancel_member(v_k.circle_id, p_user, v_other);
    elsif v_action = 'decline' then
      update public.known_connections set status = 'declined', version = version + 1 where id = p_edge returning * into v_k;
    else raise exception 'invalid_input'; end if;
  elsif v_action = 'withdraw' then
    if v_k.status = 'withdrawn' then return public.sc_member_format_connection(v_k, p_user); end if;
    update public.known_connections set status = 'withdrawn', a_attribution_consent = false, b_attribution_consent = false,
      version = version + 1 where id = p_edge returning * into v_k;
    update public.sponsorships set sponsor_attribution_consent = false, recipient_attribution_consent = false
      where invite_id = v_k.source_invite_id;
  elsif v_action = 'set_attribution' then
    if v_consent is null or not v_actor_acknowledged then raise exception 'invalid_input'; end if;
    if v_k.status not in ('pending', 'active') then raise exception 'state_conflict'; end if;
    update public.known_connections set
      a_attribution_consent = case when a = p_user then v_consent else a_attribution_consent end,
      b_attribution_consent = case when b = p_user then v_consent else b_attribution_consent end,
      version = version + 1 where id = p_edge returning * into v_k;
    update public.sponsorships set
      sponsor_attribution_consent = case when sponsor_id = p_user then v_consent else sponsor_attribution_consent end,
      recipient_attribution_consent = case when recipient_id = p_user then v_consent else recipient_attribution_consent end
      where invite_id = v_k.source_invite_id;
  else raise exception 'invalid_input'; end if;
  return public.sc_member_format_connection(v_k, p_user);
end;
$$;

create function public.sc_member_connections(p_user uuid, p_circle uuid) returns jsonb
language sql stable set search_path = '' as $$
  select public.sc_member_invite_list(p_circle, p_user, statement_timestamp()) || jsonb_build_object('connections',
    coalesce(jsonb_agg(k.projection order by k.created_at desc, k.id) filter (where k.projection is not null), '[]'))
  from (select id, created_at, public.sc_member_format_connection(e, p_user) as projection
    from public.known_connections e where e.circle_id = p_circle and p_user in (e.a, e.b)) k;
$$;
