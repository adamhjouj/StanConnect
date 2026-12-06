-- The Instagram handle of each of these members, by user ID, so a leaderboard and its posts can show their photos.
-- Members without Instagram are left out.
create function public.sc_member_handles(p_users uuid[]) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(user_id, handle), '{}'::jsonb)
  from (select distinct on (user_id) user_id, handle from sc_instagram_private.identities
    where user_id = any(p_users) order by user_id, verified_at desc) latest;
$$;
revoke all on function public.sc_member_handles(uuid[]) from public, anon, authenticated, service_role;
grant execute on function public.sc_member_handles(uuid[]) to service_role;
