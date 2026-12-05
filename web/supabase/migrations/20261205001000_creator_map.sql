create table sc_instagram_private.creator_map_jobs (
  user_id uuid primary key references sc_instagram_private.identities(user_id) on delete cascade,
  handle text not null,
  request_id uuid not null,
  expires_at timestamptz not null,
  status text not null check (status in ('pending', 'ready', 'failed')),
  result jsonb check ((status = 'ready') = (result is not null))
);
alter table sc_instagram_private.creator_map_jobs enable row level security;
revoke all on sc_instagram_private.creator_map_jobs from public, anon, authenticated, service_role;

-- Serialize starts and retries for this identity. Only the observed failed attempt can be replaced.
create function public.sc_creator_map_job(p_user uuid, p_retry uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_handle text;
  v_job sc_instagram_private.creator_map_jobs;
begin
  select handle into v_handle from sc_instagram_private.identities where user_id = p_user for update;
  if not found then return jsonb_build_object('status', 'unavailable'); end if;
  select * into v_job from sc_instagram_private.creator_map_jobs where user_id = p_user;
  if v_job.status = 'pending' and v_job.expires_at <= clock_timestamp() then
    update sc_instagram_private.creator_map_jobs set status = 'failed' where user_id = p_user returning * into v_job;
  end if;
  if v_job.handle is distinct from v_handle or (v_job.status = 'failed' and v_job.request_id = p_retry) then
    insert into sc_instagram_private.creator_map_jobs (user_id, handle, request_id, expires_at, status)
      values (p_user, v_handle, gen_random_uuid(), clock_timestamp() + interval '8 minutes', 'pending')
      on conflict (user_id) do update set handle = excluded.handle, request_id = excluded.request_id,
        expires_at = excluded.expires_at, status = 'pending', result = null
      returning * into v_job;
  end if;
  return jsonb_build_object('status', v_job.status, 'handle', v_job.handle,
    'requestId', v_job.request_id, 'result', v_job.result);
end;
$$;

create function public.sc_creator_map_finish(p_user uuid, p_request uuid, p_result jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_handle text;
begin
  select handle into v_handle from sc_instagram_private.identities where user_id = p_user for update;
  update sc_instagram_private.creator_map_jobs
    set status = case when p_result is null then 'failed' else 'ready' end, result = p_result
    where user_id = p_user and request_id = p_request and status = 'pending'
      and handle = v_handle and expires_at > clock_timestamp();
  return public.sc_creator_map_job(p_user);
end;
$$;

revoke all on function public.sc_creator_map_job(uuid, uuid), public.sc_creator_map_finish(uuid, uuid, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.sc_creator_map_job(uuid, uuid), public.sc_creator_map_finish(uuid, uuid, jsonb)
  to service_role;
