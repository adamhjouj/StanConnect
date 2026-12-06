-- Meet, from a member joining an Inspo Group to their meetup posted in it: who to suggest, a chat for the pair,
-- the photo they post, and what is kept so a run-through can start over without Stanley and Studio redoing their work.
begin;

-- What Stanley found for a contact outlives the Contact Edge. Linking the same contact again reuses it, so he is only
-- asked about people he has not researched for this member. A null result means he is asked again.
create table public.contact_memory (
  user_id uuid not null references auth.users(id) on delete cascade,
  key text not null check (char_length(key) between 1 and 120),
  name text not null check (char_length(name) between 1 and 100),
  -- handle, profiles, place, avatar, steps, note and attempts, as the Contact Edge held them when he finished.
  result jsonb,
  researched_at timestamptz not null default clock_timestamp(),
  primary key (user_id, key)
);

-- A Montage Pitch is cut once for a pair of creators in a look. It is keyed by Instagram handle, so it can be cut
-- before the person it is for has signed in.
create table public.meet_montages (
  from_handle text not null check (from_handle ~ '^[a-z0-9._]{1,30}$'),
  to_handle text not null check (to_handle ~ '^[a-z0-9._]{1,30}$'),
  style text not null check (char_length(style) <= 20),
  pitch jsonb not null,
  updated_at timestamptz not null default clock_timestamp(),
  primary key (from_handle, to_handle, style)
);

-- A photo two members post of their meetup. Only the API reads it, and serves it at an address nobody can guess.
create table public.group_photos (
  id uuid primary key default gen_random_uuid(),
  data bytea not null check (octet_length(data) between 1 and 600000),
  created_at timestamptz not null default clock_timestamp()
);

-- The private chat of two members who both want to meet. `author` is null for Stanley.
create table public.meet_messages (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null,
  a uuid not null,
  b uuid not null check (a < b),
  author uuid,
  text text not null check (char_length(text) between 1 and 1000),
  photo uuid references public.group_photos(id) on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  foreign key (circle_id, a) references public.memberships(circle_id, user_id) on delete cascade,
  foreign key (circle_id, b) references public.memberships(circle_id, user_id) on delete cascade
);
create index meet_messages_pair on public.meet_messages (circle_id, a, b, created_at);

alter table public.contact_memory enable row level security;
alter table public.meet_montages enable row level security;
alter table public.group_photos enable row level security;
alter table public.meet_messages enable row level security;
revoke all on public.contact_memory, public.meet_montages, public.group_photos, public.meet_messages from public, anon, authenticated;
grant select, insert, update, delete on public.contact_memory, public.meet_montages, public.group_photos, public.meet_messages to service_role;

-- A post can carry the meetup photo, and names who the meetup was with.
alter table public.group_xp
  add column photo uuid references public.group_photos(id) on delete set null,
  add column met uuid;

-- People this member said "not now" to before anyone asked to meet.
alter table public.meet_settings add column dismissed uuid[] not null default '{}';

-- When each group was joined, so Meet can tell who is new in it. Follows from before this are as old as the membership.
alter table public.creator_group_follows add column created_at timestamptz not null default clock_timestamp();
update public.creator_group_follows f set created_at = coalesce(m.admitted_at, m.created_at)
  from public.memberships m where (m.circle_id, m.user_id) = (f.circle_id, f.user_id);

-- A pitch is cached by handle, so the pair carries both.
create or replace function public.sc_meet_pair(p_circle uuid, p_from uuid, p_to uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'from', jsonb_build_object('name', f.display_name, 'bio', f.bio, 'niches', f.niche_tags, 'formats', f.format_tags,
      'strengths', f.strength_tags, 'needs', f.need_tags, 'aiConsent', coalesce(fs.ai_consent, false),
      'handle', (select i.handle from sc_instagram_private.identities i where i.user_id = f.user_id limit 1)),
    'to', jsonb_build_object('name', t.display_name, 'bio', t.bio, 'niches', t.niche_tags, 'formats', t.format_tags,
      'strengths', t.strength_tags, 'needs', t.need_tags, 'aiConsent', coalesce(ts.ai_consent, false),
      'handle', (select i.handle from sc_instagram_private.identities i where i.user_id = t.user_id limit 1)))
  from public.creator_cards f join public.creator_cards t on t.user_id = p_to
  left join public.creator_settings fs on fs.user_id = f.user_id
  left join public.creator_settings ts on ts.user_id = t.user_id
  where f.user_id = p_from and p_from <> p_to and t.card_share
    and public.sc_member_is_admitted(p_circle, p_from) and public.sc_member_is_admitted(p_circle, p_to)
    and not public.sc_member_blocked(p_circle, p_from, p_to);
$$;

-- Members who joined one of the actor's Inspo Groups in the last week, after the actor did: the people Meet suggests.
-- One row each, for the group they joined last. Anyone blocked, or not sharing their card, is left out.
create function public.sc_meet_newcomers(p_actor uuid, p_circle uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with joined as (
    select m.user_id, m.inspiration_handle as handle, coalesce(m.admitted_at, m.created_at) as at
      from public.memberships m where m.circle_id = p_circle and m.status = 'admitted' and m.inspiration_handle is not null
    union all
    select f.user_id, f.handle, f.created_at from public.creator_group_follows f
      join public.memberships m on (m.circle_id, m.user_id) = (f.circle_id, f.user_id)
      where f.circle_id = p_circle and m.status = 'admitted'
  ), newest as (
    select distinct on (theirs.user_id) theirs.user_id, theirs.handle, theirs.at
    from joined mine join joined theirs on theirs.handle = mine.handle and theirs.user_id <> mine.user_id
    where mine.user_id = p_actor and theirs.at > mine.at and theirs.at > clock_timestamp() - interval '7 days'
      and not public.sc_member_blocked(p_circle, p_actor, theirs.user_id)
    order by theirs.user_id, theirs.at desc
  )
  select coalesce(jsonb_agg(jsonb_build_object('userId', n.user_id, 'name', c.display_name, 'group', n.handle, 'joinedAt', n.at,
    'handle', (select i.handle from sc_instagram_private.identities i where i.user_id = n.user_id limit 1)) order by n.at desc), '[]'::jsonb)
  from newest n join public.creator_cards c on c.user_id = n.user_id where c.card_share;
$$;

-- The push says why to open it: a montage is waiting.
create or replace function sc_push_private.group_joined(p_circle uuid, p_user uuid, p_handle text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_name text;
begin
  if p_handle is null or not public.sc_member_is_admitted(p_circle, p_user) then return; end if;
  select nullif(btrim(c.display_name), '') into v_name from public.creator_cards c where c.user_id = p_user;
  insert into sc_push_private.queue (user_id, about, title, body, path)
    select m.user_id, p_user, format('%s just joined @%s’s Inspo Group', coalesce(v_name, 'A creator'), p_handle),
      'You’re in it too, so you might click. Open Meet to watch their montage.', '/meet'
    from public.memberships m
    where m.circle_id = p_circle and m.status = 'admitted' and m.user_id <> p_user
      and (m.inspiration_handle = p_handle or exists (select 1 from public.creator_group_follows f
        where (f.circle_id, f.user_id, f.handle) = (p_circle, m.user_id, p_handle)))
      -- Placement joins several groups at once. A member who shares more than one hears about the home group only.
      and not exists (select 1 from sc_push_private.queue q
        where (q.user_id, q.about) = (m.user_id, p_user) and q.created_at > clock_timestamp() - interval '2 minutes');
end;
$$;

-- Takes a member back to before they picked their Inspo Groups, so they can go through onboarding and Meet again:
-- their contacts, groups, membership, wants, plans, chats and XP go, on both sides of every pair they were in. What
-- Stanley and Studio made is kept: what he found for each contact, his inspo suggestions and every Montage Pitch.
-- One remembered contact is forgotten, so linking the same contacts again has him research exactly that one.
-- `p_live` names it by contact key or name. Null picks the one he found in the fewest attempts; '-' forgets none.
create function public.sc_demo_reset(p_user uuid, p_live text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_live public.contact_memory;
begin
  if exists (select 1 from public.curator_roles where user_id = p_user) then raise exception 'state_conflict'; end if;
  delete from public.group_photos where id in (
    select photo from public.group_xp where p_user in (user_id, partner, met) and photo is not null);
  delete from public.group_xp where p_user in (user_id, partner, met);
  delete from public.group_checkins where user_id = p_user;
  delete from public.meet_messages where p_user in (a, b);
  delete from public.meet_plans where p_user in (a, b);
  delete from public.meet_wants where p_user in (from_user, to_user);
  update public.meet_settings set dismissed = array_remove(dismissed, p_user) where p_user = any(dismissed);
  update public.meet_settings set dismissed = '{}' where user_id = p_user;
  delete from sc_push_private.queue where p_user in (user_id, about);
  delete from public.connection_edges where user_id = p_user;
  delete from public.creator_group_follows where user_id = p_user;
  -- A member with invitations, introductions or blocks has history this cannot undo, and the delete says so.
  begin
    delete from public.memberships where user_id = p_user;
  exception when foreign_key_violation then raise exception 'state_conflict';
  end;

  if p_live is distinct from '-' then
    select * into v_live from public.contact_memory m
      where m.user_id = p_user and m.result is not null and (p_live is null or m.key = p_live or lower(m.name) = lower(btrim(p_live)))
      order by coalesce((m.result ->> 'attempts')::integer, 0), m.name limit 1;
    if found then update public.contact_memory set result = null where (user_id, key) = (p_user, v_live.key); end if;
  end if;
  return jsonb_build_object('userId', p_user, 'live', v_live.name,
    'remembered', (select count(*) from public.contact_memory where user_id = p_user and result is not null));
end;
$$;

-- The same, for an operator who knows the Instagram handle.
create function public.sc_operator_demo_reset(p_handle text, p_live text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_user uuid;
begin
  select user_id into v_user from sc_instagram_private.identities
    where handle = lower(btrim(p_handle)) and user_id is not null order by verified_at desc limit 1;
  if v_user is null then raise exception 'sc_operator_not_found'; end if;
  return public.sc_demo_reset(v_user, p_live);
end;
$$;

-- Who a Montage Pitch can be cut for ahead of time, by Instagram handle: a member's card, Inspo Groups and look, or the
-- setup waiting for someone who has not signed in yet. Null when the handle is neither.
create function public.sc_operator_meet_person(p_handle text) returns jsonb
language sql stable security definer set search_path = '' as $$
  with h as (select lower(btrim(p_handle)) as handle), u as (
    select i.user_id from sc_instagram_private.identities i, h
      where i.handle = h.handle and i.user_id is not null order by i.verified_at desc limit 1)
  select coalesce(
    (select jsonb_build_object('handle', h.handle, 'userId', c.user_id, 'name', c.display_name,
      'card', jsonb_build_object('bio', c.bio, 'niches', c.niche_tags, 'formats', c.format_tags, 'strengths', c.strength_tags, 'needs', c.need_tags),
      'groups', array(select m.inspiration_handle from public.memberships m
          where m.user_id = c.user_id and m.status = 'admitted' and m.inspiration_handle is not null
        union select f.handle from public.creator_group_follows f where f.user_id = c.user_id),
      'style', (select s.montage_style from public.meet_settings s where s.user_id = c.user_id),
      'circle', public.sc_member_default_circle(c.user_id))
    from u join public.creator_cards c on c.user_id = u.user_id cross join h),
    (select jsonb_build_object('handle', p.handle, 'userId', null, 'name', p.display_name,
      'card', jsonb_build_object('bio', p.bio, 'niches', p.niche_tags, 'formats', p.format_tags, 'strengths', p.strength_tags, 'needs', p.need_tags),
      'groups', array_prepend(p.home_group, p.follows), 'style', null,
      'circle', (select c.id from public.circles c where c.active order by c.is_demo, c.created_at, c.id limit 1))
    from sc_instagram_private.provisions p join h on p.handle = h.handle));
$$;

revoke all on function public.sc_meet_newcomers(uuid, uuid), public.sc_demo_reset(uuid, text),
  public.sc_operator_demo_reset(text, text), public.sc_operator_meet_person(text) from public, anon, authenticated, service_role;
grant execute on function public.sc_meet_newcomers(uuid, uuid), public.sc_demo_reset(uuid, text),
  public.sc_operator_demo_reset(text, text), public.sc_operator_meet_person(text) to service_role;

commit;
