-- Every notification the app would push now also shows in the app: a banner from the top while it is open, and a list
-- under the bell on Profile. The push queue is that list. The API queues Meet's and Stanley's notifications here instead
-- of sending them to Expo itself, and the queue still goes to Expo for phones that registered for pushes.

-- Meet's "Fresh spots to swipe" is about nobody in particular, and Meet's chats and Stanley's contacts open other screens.
alter table sc_push_private.queue alter column about drop not null;
alter table sc_push_private.queue drop constraint queue_path_check;
alter table sc_push_private.queue add constraint queue_path_check check (path ~ '^/[a-z0-9/-]{0,80}$');
alter table sc_push_private.queue add column read_at timestamptz;
create index on sc_push_private.queue (user_id, id desc);

-- Queues one notification for each person. Only the API calls it, for what happens on its side.
create function public.sc_notify(p_users uuid[], p_title text, p_body text, p_path text, p_about uuid default null)
returns void
language sql security definer set search_path = '' as $$
  insert into sc_push_private.queue (user_id, about, title, body, path)
    select distinct u, p_about, left(p_title, 160), left(p_body, 240), p_path from unnest(p_users) u where u is not null;
$$;

-- The signed-in member's notifications, newest first.
create function public.sc_my_notifications(p_limit integer default 40)
returns table (id bigint, title text, body text, path text, created_at timestamptz, read boolean)
language sql stable security definer set search_path = '' as $$
  select q.id, q.title, q.body, q.path, q.created_at, q.read_at is not null
    from sc_push_private.queue q
    where q.user_id = (select auth.uid())
    order by q.id desc
    limit least(greatest(p_limit, 1), 100);
$$;

-- Marks the member's notifications read up to and including one they have seen.
create function public.sc_read_notifications(p_through bigint)
returns void
language sql security definer set search_path = '' as $$
  update sc_push_private.queue set read_at = clock_timestamp()
    where user_id = (select auth.uid()) and id <= p_through and read_at is null;
$$;

-- Keeps a week of notifications for the list. Pushes still go out only while they are fresh.
create or replace function public.sc_push_take(p_limit integer default 100)
returns table (token text, title text, body text, path text)
language plpgsql security definer set search_path = '' as $$
begin
  delete from sc_push_private.queue where created_at < clock_timestamp() - interval '7 days';
  return query
    with taken as (
      update sc_push_private.queue q set sent_at = clock_timestamp()
      where q.id in (select id from sc_push_private.queue where sent_at is null order by id
        limit least(greatest(p_limit, 1), 500) for update skip locked)
      returning q.user_id, q.title, q.body, q.path, q.created_at
    )
    select s.push_token, t.title, t.body, t.path from taken t
      join public.meet_settings s on s.user_id = t.user_id
      where s.push_token is not null and t.created_at > clock_timestamp() - interval '10 minutes';
end;
$$;

revoke all on function public.sc_notify(uuid[], text, text, text, uuid), public.sc_my_notifications(integer),
  public.sc_read_notifications(bigint) from public, anon, authenticated, service_role;
grant execute on function public.sc_notify(uuid[], text, text, text, uuid) to service_role;
grant execute on function public.sc_my_notifications(integer), public.sc_read_notifications(bigint) to authenticated;
