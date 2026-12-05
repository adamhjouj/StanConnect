create function public.sc_member(p_method text, p_path text[], p_body jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_email text;
  v_circle uuid;
  v_size integer := cardinality(p_path);
  v_limit integer;
begin
  v_email := public.sc_member_verified_email(v_user);
  if v_email is null then raise exception 'unauthenticated'; end if;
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
    return public.sc_member_redeem(v_user, v_email, p_body, p_path[2] = 'inspect');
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

do $$
declare f record;
begin
  for f in select p.proname, pg_get_function_identity_arguments(p.oid) arguments from pg_proc p
    join pg_namespace s on s.oid = p.pronamespace where s.nspname = 'public'
    and (p.proname = 'sc_member' or starts_with(p.proname, 'sc_member_') or p.proname in ('sc_cancel_member', 'sc_redact_member'))
  loop
    execute format('revoke all on function public.%I(%s) from public, anon, authenticated, service_role', f.proname, f.arguments);
  end loop;
end;
$$;

grant execute on function public.sc_member_url(text), public.sc_member_links(jsonb), public.sc_member_tags(text[]) to service_role;
