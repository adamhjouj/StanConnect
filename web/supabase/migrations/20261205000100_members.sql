create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

create function public.sc_member_url(p_url text) returns boolean
language sql immutable strict set search_path = '' as $$
  select length(p_url) <= 2048 and p_url ~* '^https?://[^[:space:]/?#\\]+([/?#][^[:space:]\\]*)?$';
$$;

create function public.sc_member_links(p_links jsonb) returns boolean
language plpgsql immutable strict set search_path = '' as $$
begin
  if jsonb_typeof(p_links) <> 'array' or jsonb_array_length(p_links) > 3 then return false; end if;
  return not exists (select 1 from jsonb_array_elements(p_links) l
    where jsonb_typeof(l) <> 'string' or not public.sc_member_url(l #>> '{}'));
end;
$$;

create function public.sc_member_tags(p_tags text[]) returns boolean
language sql immutable strict set search_path = '' as $$
  select cardinality(p_tags) <= 5
    and not exists (select 1 from unnest(p_tags) t
      where t is null or length(t) not between 1 and 40 or lower(btrim(t)) <> t)
    and cardinality(p_tags) = (select count(distinct t) from unnest(p_tags) t);
$$;

create table public.circles (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 100),
  city text not null default 'Toronto' check (city = 'Toronto'),
  timezone text not null default 'America/Toronto',
  cadence_days integer not null default 7 check (cadence_days in (7, 14)),
  active boolean not null default true,
  is_demo boolean not null default false,
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.curator_roles (
  circle_id uuid not null references public.circles(id),
  user_id uuid not null references auth.users(id),
  granted_by uuid references auth.users(id),
  granted_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  primary key (circle_id, user_id)
);
create index curator_roles_user on public.curator_roles (user_id, circle_id);

create table public.creator_cards (
  user_id uuid primary key references auth.users(id),
  display_name text not null default '' check (length(display_name) <= 80),
  bio text not null default '' check (length(bio) <= 500),
  city text not null default 'Toronto' check (city = 'Toronto'),
  timezone text not null default 'America/Toronto',
  links jsonb not null default '[]' check (public.sc_member_links(links)),
  niche_tags text[] not null default '{}' check (public.sc_member_tags(niche_tags)),
  format_tags text[] not null default '{}' check (public.sc_member_tags(format_tags)),
  stage text check (stage in ('emerging', 'building', 'established')),
  strength_tags text[] not null default '{}' check (public.sc_member_tags(strength_tags)),
  need_tags text[] not null default '{}' check (public.sc_member_tags(need_tags)),
  card_share boolean not null default false,
  version integer not null default 1 check (version > 0),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.creator_settings (
  user_id uuid primary key references auth.users(id),
  ai_consent boolean not null default false,
  pair_evidence_consent boolean not null default false,
  follower_count bigint check (follower_count >= 0),
  follower_reported_at timestamptz,
  travel_note text check (length(travel_note) <= 500),
  profile_complete boolean not null default false,
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((follower_count is null) = (follower_reported_at is null))
);

create table public.content_evidence (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id),
  kind text not null check (kind in ('caption', 'transcript', 'profile_note')),
  text text not null check (length(btrim(text)) between 1 and 2000),
  source_url text check (public.sc_member_url(source_url)),
  revision integer not null default 1 check (revision > 0),
  pair_share boolean not null default false,
  circle_share boolean not null default false,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index content_evidence_owner on public.content_evidence (owner_id, created_at, id) where deleted_at is null;

create table public.creator_summaries (
  user_id uuid primary key references auth.users(id),
  input_hash text not null default '',
  schema_version text not null default '',
  prompt_version text not null default '',
  model_version text not null default '',
  result jsonb,
  status text not null default 'idle' check (status in ('idle', 'generating', 'ready', 'fallback')),
  lease_until timestamptz,
  approved_at timestamptz,
  origin text not null default 'template' check (origin in ('ai', 'template')),
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.memberships (
  circle_id uuid not null references public.circles(id),
  user_id uuid not null references auth.users(id),
  path text not null check (path in ('founding', 'curator', 'invited', 'application')),
  status text not null check (status in ('profile_pending', 'waitlisted', 'under_review', 'admitted', 'rejected', 'withdrawn', 'suspended')),
  invite_id uuid unique,
  invite_allowance integer not null default 2 check (invite_allowance >= 0),
  admitted_at timestamptz,
  reviewed_by uuid references auth.users(id),
  public_reason text check (length(public_reason) <= 1000),
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (circle_id, user_id),
  check ((path = 'invited') = (invite_id is not null))
);
create index memberships_user on public.memberships (user_id, circle_id);
create index memberships_status on public.memberships (circle_id, status, user_id);

create table public.applications (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null,
  user_id uuid not null,
  effort_statement text not null check (length(btrim(effort_statement)) between 1 and 2000),
  source_links jsonb not null default '[]' check (public.sc_member_links(source_links)),
  private_review_note text check (length(private_review_note) <= 2000),
  submitted_at timestamptz not null default now(),
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (circle_id, user_id),
  foreign key (circle_id, user_id) references public.memberships(circle_id, user_id)
);

create table public.invites (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null,
  sponsor_id uuid not null,
  recipient_email_normalized text not null check (length(recipient_email_normalized) <= 254 and recipient_email_normalized = lower(btrim(recipient_email_normalized))),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null,
  status text not null check (status in ('issued', 'redeemed', 'revoked', 'expired')),
  sponsor_ack_at timestamptz not null,
  sponsor_attribution_consent boolean not null,
  recipient_id uuid references auth.users(id),
  recipient_ack_at timestamptz,
  redeemed_at timestamptz,
  replaces_invite_id uuid references public.invites(id),
  close_reason text check (close_reason in ('rotated', 'revoked', 'expired', 'already_member', 'sponsor_ineligible')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (circle_id, sponsor_id) references public.memberships(circle_id, user_id),
  unique (id, circle_id, recipient_id),
  unique (id, circle_id, sponsor_id, recipient_id),
  check (sponsor_id <> recipient_id),
  check ((status = 'redeemed' and recipient_id is not null and recipient_ack_at is not null and redeemed_at is not null)
      or (status <> 'redeemed' and recipient_id is null and recipient_ack_at is null and redeemed_at is null))
);
create index invites_sponsor_status on public.invites (circle_id, sponsor_id, status, expires_at);
create index invites_recipient on public.invites (circle_id, recipient_email_normalized);
create unique index invites_one_outstanding on public.invites (circle_id, sponsor_id, recipient_email_normalized) where status = 'issued';
alter table public.memberships add foreign key (invite_id, circle_id, user_id)
  references public.invites(id, circle_id, recipient_id) deferrable initially deferred;

create table public.sponsorships (
  id uuid primary key default gen_random_uuid(),
  invite_id uuid not null unique,
  circle_id uuid not null,
  sponsor_id uuid not null,
  recipient_id uuid not null,
  sponsor_ack_at timestamptz not null,
  recipient_ack_at timestamptz not null,
  sponsor_attribution_consent boolean not null,
  recipient_attribution_consent boolean not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (circle_id, sponsor_id) references public.memberships(circle_id, user_id),
  foreign key (circle_id, recipient_id) references public.memberships(circle_id, user_id),
  foreign key (invite_id, circle_id, sponsor_id, recipient_id) references public.invites(id, circle_id, sponsor_id, recipient_id),
  check (sponsor_id <> recipient_id)
);
create index sponsorships_circle_pair on public.sponsorships (circle_id, sponsor_id, recipient_id);

create table public.known_connections (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null,
  a uuid not null,
  b uuid not null,
  a_ack_at timestamptz,
  b_ack_at timestamptz,
  status text not null check (status in ('pending', 'active', 'declined', 'withdrawn')),
  a_attribution_consent boolean not null default false,
  b_attribution_consent boolean not null default false,
  source_invite_id uuid references public.invites(id),
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (circle_id, a) references public.memberships(circle_id, user_id),
  foreign key (circle_id, b) references public.memberships(circle_id, user_id),
  unique (circle_id, a, b),
  check (a < b),
  check (status <> 'active' or (a_ack_at is not null and b_ack_at is not null)),
  check (status <> 'pending' or ((a_ack_at is null) <> (b_ack_at is null)))
);
create index known_connections_b on public.known_connections (circle_id, b, a);

create table public.safety_reports (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null references public.circles(id),
  reporter_id uuid not null references auth.users(id),
  subject_id uuid references auth.users(id),
  match_id uuid, -- The rounds migration supplies the FK after creating matches.
  category text not null check (category in ('safety', 'incorrect_evidence', 'attendance_correction', 'deletion', 'other')),
  note text not null check (length(btrim(note)) between 1 and 2000),
  block boolean not null default false,
  status text not null default 'open' check (status in ('open', 'resolved')),
  resolution_note text check (length(resolution_note) <= 2000),
  resolved_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((category = 'deletion' and subject_id is not distinct from reporter_id and match_id is null and not block)
      or (category <> 'deletion' and subject_id is distinct from reporter_id)),
  check (not block or subject_id is not null)
);
create index safety_reports_circle_status on public.safety_reports (circle_id, status, created_at);

create table public.member_blocks (
  circle_id uuid not null,
  blocker_id uuid not null,
  blocked_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (circle_id, blocker_id, blocked_id),
  foreign key (circle_id, blocker_id) references public.memberships(circle_id, user_id),
  foreign key (circle_id, blocked_id) references public.memberships(circle_id, user_id),
  check (blocker_id <> blocked_id)
);
create index member_blocks_inverse on public.member_blocks (circle_id, blocked_id, blocker_id);

create table public.audit_events (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null references public.circles(id),
  actor_id uuid references auth.users(id),
  target_id uuid,
  action text not null,
  metadata jsonb not null default '{}' check (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz not null default now()
);
create index audit_events_target on public.audit_events (circle_id, target_id, created_at desc);

create function public.sc_member_touch() returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array['circles', 'creator_cards', 'creator_settings', 'content_evidence', 'creator_summaries',
    'memberships', 'applications', 'invites', 'sponsorships', 'known_connections', 'safety_reports'] loop
    execute format('create trigger member_touch before update on public.%I for each row execute function public.sc_member_touch()', t);
  end loop;
  foreach t in array array['circles', 'curator_roles', 'creator_cards', 'creator_settings', 'content_evidence',
    'creator_summaries', 'memberships', 'applications', 'invites', 'sponsorships', 'known_connections',
    'safety_reports', 'member_blocks', 'audit_events'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on table public.%I to service_role', t);
  end loop;
end;
$$;

-- All domain writers lock this same circle row before acquiring entity locks.
create function public.sc_member_lock(p_circle uuid) returns void language plpgsql set search_path = '' as $$
begin
  perform 1 from public.circles where id = p_circle and active for update;
  if not found then raise exception 'not_found'; end if;
end;
$$;

-- The rounds migration replaces the stubs. p_other narrows a block to the affected pair.
create function public.sc_cancel_member(p_circle uuid, p_user uuid, p_other uuid default null)
returns void language plpgsql set search_path = '' as $$ begin return; end; $$;

-- Scopes are card (all shared profile content), pair, evidence (one ID), and ai (generated prose).
-- Called under circle locks, with evidence ID null except for a single-evidence withdrawal.
create function public.sc_redact_member(p_user uuid, p_evidence uuid, p_scope text)
returns void language plpgsql set search_path = '' as $$ begin return; end; $$;

-- The rounds migration supplies the scoped projection when its tables are available.
create function public.sc_member_round_details(p_circle uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('rounds', '[]'::jsonb, 'venues', '[]'::jsonb, 'runs', '[]'::jsonb,
    'currentRound', null, 'activeRound', null, 'activeRoundId', null, 'activeMatchId', null,
    'completedMeetings', 0, 'unresolvedMatchIds', '[]'::jsonb);
$$;
