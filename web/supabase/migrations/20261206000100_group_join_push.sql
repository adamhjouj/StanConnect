-- When someone joins an Inspo Group, the group's other members hear about it on their phones.
-- Triggers queue one push per member, and the API sends the queue through Expo.
create schema sc_push_private;
revoke all on schema sc_push_private from public, anon, authenticated, service_role;

create table sc_push_private.queue (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  about uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) <= 160),
  body text not null check (char_length(body) <= 240),
  path text not null check (path in ('/meet', '/feed/stanley')),
  created_at timestamptz not null default clock_timestamp(),
  sent_at timestamptz
);
create index on sc_push_private.queue (id) where sent_at is null;
create index on sc_push_private.queue (user_id, about, created_at);

create function sc_push_private.group_joined(p_circle uuid, p_user uuid, p_handle text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_name text;
begin
  if p_handle is null or not public.sc_member_is_admitted(p_circle, p_user) then return; end if;
  select nullif(btrim(c.display_name), '') into v_name from public.creator_cards c where c.user_id = p_user;
  insert into sc_push_private.queue (user_id, about, title, body, path)
    select m.user_id, p_user, format('%s just joined @%s’s Inspo Group', coalesce(v_name, 'A creator'), p_handle),
      'You’re both in it now. Open Meet to say hi.', '/meet'
    from public.memberships m
    where m.circle_id = p_circle and m.status = 'admitted' and m.user_id <> p_user
      and (m.inspiration_handle = p_handle or exists (select 1 from public.creator_group_follows f
        where (f.circle_id, f.user_id, f.handle) = (p_circle, m.user_id, p_handle)))
      -- Placement joins several groups at once. A member who shares more than one hears about the home group only.
      and not exists (select 1 from sc_push_private.queue q
        where (q.user_id, q.about) = (m.user_id, p_user) and q.created_at > clock_timestamp() - interval '2 minutes');
end;
$$;

create function sc_push_private.announce_follow() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform sc_push_private.group_joined(new.circle_id, new.user_id, new.handle);
  return null;
end;
$$;

create function sc_push_private.announce_home_group() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform sc_push_private.group_joined(new.circle_id, new.user_id, new.inspiration_handle);
  return null;
end;
$$;

create trigger announce_follow after insert on public.creator_group_follows
for each row execute function sc_push_private.announce_follow();

-- Named to fire before follow_placement_inspirations, so the home group is the one announced.
create trigger announce_home_group after insert on public.memberships
for each row when (new.status = 'admitted' and new.inspiration_handle is not null)
execute function sc_push_private.announce_home_group();
create trigger announce_home_group_change after update of status, inspiration_handle on public.memberships
for each row when (new.status = 'admitted' and new.inspiration_handle is not null
  and (old.status is distinct from 'admitted' or old.inspiration_handle is distinct from new.inspiration_handle))
execute function sc_push_private.announce_home_group();

-- Claims queued pushes for sending. A push for someone without a token, or older than ten minutes, is dropped.
create function public.sc_push_take(p_limit integer default 100)
returns table (token text, title text, body text, path text)
language plpgsql security definer set search_path = '' as $$
begin
  delete from sc_push_private.queue where sent_at < clock_timestamp() - interval '1 day';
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

revoke all on function sc_push_private.group_joined(uuid, uuid, text), sc_push_private.announce_follow(),
  sc_push_private.announce_home_group() from public, anon, authenticated, service_role;
revoke all on function public.sc_push_take(integer) from public, anon, authenticated, service_role;
grant execute on function public.sc_push_take(integer) to service_role;
