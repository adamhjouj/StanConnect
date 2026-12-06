-- The app opens a "just joined your Inspo Group" notification on the newcomer's montage, so each notification also says
-- who it is about. Same name and parameter as before, so a build that doesn't read `about` keeps working.
drop function public.sc_my_notifications(integer);

create function public.sc_my_notifications(p_limit integer default 40)
returns table (id bigint, title text, body text, path text, created_at timestamptz, read boolean, about uuid)
language sql stable security definer set search_path = '' as $$
  select q.id, q.title, q.body, q.path, q.created_at, q.read_at is not null, q.about
    from sc_push_private.queue q
    where q.user_id = (select auth.uid())
    order by q.id desc
    limit least(greatest(p_limit, 1), 100);
$$;

revoke all on function public.sc_my_notifications(integer) from public, anon, authenticated, service_role;
grant execute on function public.sc_my_notifications(integer) to authenticated;
