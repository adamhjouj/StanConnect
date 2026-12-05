-- Members can pick up to 12 inspirations during placement. Each one becomes an Inspo Group.
create or replace function public.sc_placement_job(p_user uuid, p_request uuid default null, p_inspirations text[] default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_circle uuid;
  v_job sc_instagram_private.placement_jobs;
  v_pending boolean;
begin
  if p_request is not null then perform public.sc_member_lock_profile(p_user); end if;
  v_circle := public.sc_member_default_circle(p_user);
  if not public.sc_placement_eligible(p_user, v_circle) then
    if public.sc_member_is_admitted(v_circle, p_user) then return jsonb_build_object('status', 'joined'); end if;
    return jsonb_build_object('status', 'ineligible');
  end if;
  select * into v_job from sc_instagram_private.placement_jobs where user_id = p_user;
  v_pending := v_job.input is not null and v_job.expires_at > clock_timestamp();
  if p_request is not null and not v_pending and p_request is distinct from v_job.request_id then
    if coalesce(cardinality(p_inspirations), 0) not between 1 and 12
      or exists (select 1 from unnest(p_inspirations) h where h is null or h !~ '^[a-z0-9._]{1,30}$')
      or p_request::text !~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
      raise exception 'invalid_input';
    end if;
    insert into sc_instagram_private.placement_jobs as job (user_id, circle_id, request_id, inspirations, input, expires_at)
      select p_user, v_circle, p_request, p_inspirations, jsonb_build_object(
        'niches', c.niche_tags, 'formats', c.format_tags,
        'existingGroups', array(select h from unnest(p_inspirations) h where exists (
          select 1 from public.memberships m where m.circle_id = v_circle and m.inspiration_handle = h and m.status = 'admitted'
        ))
      ), clock_timestamp() + interval '8 minutes'
      from public.creator_cards c where c.user_id = p_user
      on conflict (user_id) do update set circle_id = excluded.circle_id, request_id = excluded.request_id,
        inspirations = excluded.inspirations, input = excluded.input, expires_at = excluded.expires_at
      returning * into v_job;
    v_pending := true;
  end if;
  if v_job.request_id is null then return jsonb_build_object('status', 'ready'); end if;
  return jsonb_build_object('status', case when v_pending then 'pending' else 'failed' end, 'inspirations', v_job.inspirations)
    || case when v_pending then jsonb_build_object('requestId', v_job.request_id, 'input', v_job.input) else '{}'::jsonb end;
end;
$$;
