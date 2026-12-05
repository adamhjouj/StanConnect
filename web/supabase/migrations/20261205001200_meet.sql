begin;

-- "Want to Meet" is directional. Both directions make a match. Only the Bun API touches these
-- tables, with the service role, after it has authorized the actor.
create table public.meet_wants (
  circle_id uuid not null,
  from_user uuid not null,
  to_user uuid not null check (to_user <> from_user),
  created_at timestamptz not null default clock_timestamp(),
  passed_at timestamptz,
  pitch jsonb not null default '{}'::jsonb,
  primary key (circle_id, from_user, to_user),
  foreign key (circle_id, from_user) references public.memberships(circle_id, user_id) on delete cascade,
  foreign key (circle_id, to_user) references public.memberships(circle_id, user_id) on delete cascade
);
create index meet_wants_to on public.meet_wants (circle_id, to_user);

create table public.meet_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  calendar_token text check (char_length(calendar_token) <= 2048),
  origin text check (char_length(origin) <= 120),
  push_token text check (char_length(push_token) <= 200)
);

create table public.meet_plans (
  circle_id uuid not null,
  a uuid not null,
  b uuid not null check (a < b),
  -- scheduling: Stanley is finding free times and spots. choosing: both swipe spots and rank times.
  status text not null check (status in ('scheduling', 'choosing', 'planned', 'failed')),
  places jsonb not null default '[]'::jsonb,
  times jsonb not null default '[]'::jsonb,
  -- Each person writes only their own side: { hearts: [spot names], passes: [spot names], ranking: [time indexes, best first] }.
  a_votes jsonb not null default '{}'::jsonb,
  b_votes jsonb not null default '{}'::jsonb,
  start_at timestamptz,
  place jsonb,
  updated_at timestamptz not null default clock_timestamp(),
  primary key (circle_id, a, b)
);

alter table public.meet_wants enable row level security;
alter table public.meet_settings enable row level security;
alter table public.meet_plans enable row level security;
revoke all on public.meet_wants, public.meet_settings, public.meet_plans from public, anon, authenticated;
grant select, insert, update, delete on public.meet_wants, public.meet_settings, public.meet_plans to service_role;

-- Both creators are admitted, unblocked and the recipient shares their card. Returns null otherwise.
create function public.sc_meet_pair(p_circle uuid, p_from uuid, p_to uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'from', jsonb_build_object('name', f.display_name, 'bio', f.bio, 'niches', f.niche_tags, 'formats', f.format_tags,
      'strengths', f.strength_tags, 'needs', f.need_tags, 'aiConsent', coalesce(fs.ai_consent, false)),
    'to', jsonb_build_object('name', t.display_name, 'bio', t.bio, 'niches', t.niche_tags, 'formats', t.format_tags,
      'strengths', t.strength_tags, 'needs', t.need_tags, 'aiConsent', coalesce(ts.ai_consent, false)))
  from public.creator_cards f join public.creator_cards t on t.user_id = p_to
  left join public.creator_settings fs on fs.user_id = f.user_id
  left join public.creator_settings ts on ts.user_id = t.user_id
  where f.user_id = p_from and p_from <> p_to and t.card_share
    and public.sc_member_is_admitted(p_circle, p_from) and public.sc_member_is_admitted(p_circle, p_to)
    and not public.sc_member_blocked(p_circle, p_from, p_to);
$$;

-- The actor's wants in either direction, hiding anyone who has left or is blocked.
create function public.sc_meet_rows(p_actor uuid, p_circle uuid) returns setof public.meet_wants
language sql stable security definer set search_path = '' as $$
  select w.* from public.meet_wants w
  where w.circle_id = p_circle and p_actor in (w.from_user, w.to_user)
    and public.sc_member_is_admitted(p_circle, w.from_user) and public.sc_member_is_admitted(p_circle, w.to_user)
    and not public.sc_member_blocked(p_circle, w.from_user, w.to_user);
$$;

revoke all on function public.sc_meet_pair(uuid, uuid, uuid), public.sc_meet_rows(uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.sc_meet_pair(uuid, uuid, uuid), public.sc_meet_rows(uuid, uuid) to service_role;

commit;
