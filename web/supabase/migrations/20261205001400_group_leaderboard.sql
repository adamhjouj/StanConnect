begin;

-- Inspo Group leaderboard. Posting in a group and meeting another member in person both earn XP.
-- Only the Bun API touches these tables, with the service role, after it has authorized the actor.
create table public.group_xp (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null,
  handle text not null check (handle ~ '^[a-z0-9._]{1,30}$'),
  user_id uuid not null,
  name text not null check (char_length(name) <= 80),
  kind text not null check (kind in ('post', 'meetup')),
  xp integer not null check (xp >= 0),
  -- A post's words.
  text text check (char_length(text) between 1 and 500),
  -- A meetup's other person and its Toronto day: each pair earns once per group per day.
  partner uuid,
  day date,
  created_at timestamptz not null default clock_timestamp(),
  check ((kind = 'post') = (text is not null)),
  check ((kind = 'meetup') = (partner is not null and day is not null)),
  unique (circle_id, handle, user_id, partner, day),
  foreign key (circle_id, user_id) references public.memberships(circle_id, user_id) on delete cascade
);
create index group_xp_recent on public.group_xp (circle_id, handle, created_at desc);

-- Each member's latest check-in per group. The API deletes them once they are too old to match a meetup.
create table public.group_checkins (
  circle_id uuid not null,
  handle text not null check (handle ~ '^[a-z0-9._]{1,30}$'),
  user_id uuid not null,
  name text not null check (char_length(name) <= 80),
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  at timestamptz not null default clock_timestamp(),
  primary key (circle_id, handle, user_id),
  foreign key (circle_id, user_id) references public.memberships(circle_id, user_id) on delete cascade
);

alter table public.group_xp enable row level security;
alter table public.group_checkins enable row level security;
revoke all on public.group_xp, public.group_checkins from public, anon, authenticated;
grant select, insert, update, delete on public.group_xp, public.group_checkins to service_role;

commit;
