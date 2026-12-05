create schema sc_round_internal;
revoke all on schema sc_round_internal from public, anon, authenticated;

create table public.venues (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null references public.circles(id),
  name text not null check (char_length(btrim(name)) between 1 and 100),
  address text not null check (char_length(btrim(address)) between 1 and 240),
  city text not null check (city = 'Toronto'),
  source_url text not null check (public.sc_member_url(source_url)),
  checked_at timestamptz not null check (isfinite(checked_at)),
  active boolean not null default true,
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index venues_circle on public.venues(circle_id, id);

create table public.rounds (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null references public.circles(id),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  opt_in_cutoff timestamptz not null,
  min_lead_minutes integer not null default 30 check (min_lead_minutes between 16 and 1440),
  response_window_minutes integer not null default 720,
  planning_window_minutes integer not null default 1440,
  status text not null default 'open' check (status in ('open','locked','matched','closed')),
  algorithm_version text not null default 'local-greedy-v1' check (algorithm_version = 'local-greedy-v1'),
  snapshot_hash text,
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (circle_id, starts_at),
  check (isfinite(opt_in_cutoff) and isfinite(starts_at) and isfinite(ends_at)
    and opt_in_cutoff <= starts_at and starts_at < ends_at),
  check (response_window_minutes > 0 and response_window_minutes < planning_window_minutes
    and planning_window_minutes <= 10080)
);
create unique index rounds_one_current on public.rounds(circle_id) where status <> 'closed';

create table public.round_entries (
  round_id uuid not null references public.rounds(id),
  user_id uuid not null references auth.users(id),
  opt_state text not null default 'joined' check (opt_state in ('joined','withdrawn')),
  pool_state text not null default 'eligible' check (pool_state in ('eligible','paused','allocated','finished')),
  intents text[] not null check (cardinality(intents) between 1 and 5 and array_position(intents,null) is null
    and intents <@ array['conversation','friendship','advice','motivation','filming']),
  slots jsonb not null check (jsonb_typeof(slots) = 'array' and jsonb_array_length(slots) between 1 and 96),
  venue_ids uuid[] not null check (cardinality(venue_ids) between 1 and 20 and array_position(venue_ids,null) is null),
  stage_limits text[] check (cardinality(stage_limits) between 1 and 3 and array_position(stage_limits,null) is null
    and stage_limits <@ array['emerging','building','established']),
  stage_preference text check (stage_preference in ('emerging','building','established')),
  share_consent boolean not null default true,
  snapshot jsonb not null check (snapshot->'schema_version' is not distinct from '1'::jsonb),
  snapshot_hash text not null,
  prior_unmatched integer not null default 0 check (prior_unmatched >= 0),
  waitlist_reason text check (waitlist_reason in ('no_compatible_partner','odd_count','pool_exhausted')),
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (round_id,user_id)
);
create index round_entries_user on public.round_entries(user_id,round_id);

create table public.round_runs (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.rounds(id),
  request_id uuid not null,
  kind text not null check (kind in ('initial','rematch','expire','close')),
  actor_id uuid not null references auth.users(id),
  input_hash text not null,
  evaluation_at timestamptz not null,
  replay_input jsonb,
  result jsonb not null,
  created_at timestamptz not null default now(),
  unique (round_id,request_id),
  unique (id,round_id)
);
create unique index round_runs_one_initial on public.round_runs(round_id) where kind = 'initial';

create table public.matches (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.rounds(id),
  a uuid not null,
  b uuid not null,
  status text not null default 'offered' check (status in ('offered','planning','scheduled',
    'completion_pending','completed','completion_disputed','closed_declined','closed_expired',
    'closed_cancelled','closed_unconfirmed')),
  response_deadline timestamptz not null,
  planning_deadline timestamptz not null,
  suggested_slot jsonb not null check (jsonb_typeof(suggested_slot) = 'object'),
  current_version integer not null default 0 check (current_version >= 0),
  scheduled_version integer check (scheduled_version > 0 and scheduled_version = current_version),
  context_snapshot jsonb not null check (context_snapshot->'schema_version' is not distinct from '1'::jsonb),
  plan_notice text,
  run_id uuid not null,
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (a < b),
  check ((status in ('scheduled','completion_pending','completed','completion_disputed','closed_unconfirmed'))
    = (scheduled_version is not null)),
  unique (round_id,a,b),
  unique (id,round_id),
  foreign key (round_id,a) references public.round_entries(round_id,user_id),
  foreign key (round_id,b) references public.round_entries(round_id,user_id),
  foreign key (run_id,round_id) references public.round_runs(id,round_id)
);
create index matches_pair_history on public.matches(a,b,round_id);
alter table public.safety_reports add constraint safety_reports_match_fkey
  foreign key (match_id) references public.matches(id);

create table public.match_members (
  match_id uuid not null,
  user_id uuid not null,
  round_id uuid not null,
  response text not null default 'pending' check (response in ('pending','accepted','declined')),
  responded_at timestamptz,
  released_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (match_id,user_id),
  foreign key (match_id,round_id) references public.matches(id,round_id),
  foreign key (round_id,user_id) references public.round_entries(round_id,user_id)
);
create unique index match_members_one_live on public.match_members(round_id,user_id) where released_at is null;
create index match_members_lookup on public.match_members(round_id,user_id,match_id);

create table public.proposals (
  match_id uuid not null references public.matches(id),
  version integer not null check (version > 0),
  venue_id uuid not null references public.venues(id),
  venue_snapshot jsonb not null check (jsonb_typeof(venue_snapshot) = 'object'),
  start_at timestamptz not null,
  end_at timestamptz not null check (end_at = start_at + interval '45 minutes'),
  timezone text not null,
  author_id uuid,
  origin text not null check (origin in ('system','member')),
  planning_deadline timestamptz not null check (planning_deadline < start_at),
  created_at timestamptz not null default now(),
  check ((origin = 'system') = (author_id is null)),
  primary key (match_id,version),
  foreign key (match_id,author_id) references public.match_members(match_id,user_id)
);
alter table public.matches add constraint matches_scheduled_proposal
  foreign key (id,scheduled_version) references public.proposals(match_id,version);
create index proposals_venue on public.proposals(venue_id,match_id,version);

create table public.plan_approvals (
  match_id uuid not null,
  proposal_version integer not null,
  user_id uuid not null,
  approved_at timestamptz not null,
  created_at timestamptz not null default now(),
  primary key (match_id,proposal_version,user_id),
  foreign key (match_id,proposal_version) references public.proposals(match_id,version),
  foreign key (match_id,user_id) references public.match_members(match_id,user_id)
);

create table public.match_messages (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id),
  author_id uuid not null,
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  client_message_id uuid not null,
  created_at timestamptz not null default now(),
  foreign key (match_id,author_id) references public.match_members(match_id,user_id),
  unique (author_id,client_message_id)
);
create index match_messages_cursor on public.match_messages(match_id,created_at,id);
create index match_messages_rate on public.match_messages(match_id,author_id,created_at);

create table public.meeting_reports (
  match_id uuid not null,
  user_id uuid not null,
  proposal_version integer not null,
  answer text not null check (answer in ('met','did_not_meet')),
  submitted_at timestamptz not null,
  created_at timestamptz not null default now(),
  primary key (match_id,user_id),
  foreign key (match_id,user_id) references public.match_members(match_id,user_id),
  foreign key (match_id,proposal_version) references public.proposals(match_id,version)
);

create table public.match_briefs (
  match_id uuid primary key references public.matches(id),
  input_snapshot jsonb not null check (input_snapshot->'schemaVersion' is not distinct from '1'::jsonb),
  input_hash text not null,
  prompt_version text,
  schema_version text,
  model_version text,
  result jsonb,
  origin text not null default 'template' check (origin in ('ai','template')),
  status text not null default 'idle' check (status in ('idle','generating','ready','fallback','redacted')),
  lease_until timestamptz,
  error_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

do $$
declare table_name text;
begin
  foreach table_name in array array['venues','rounds','round_entries','round_runs','matches',
    'match_members','proposals','plan_approvals','match_messages','meeting_reports','match_briefs'] loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format('revoke all on table public.%I from public, anon, authenticated', table_name);
  end loop;
end;
$$;

-- Mutations and sensitive reads go through projections. Even curators have no
-- direct access to availability, message bodies or reports through PostgREST.
create function sc_round_internal.check_participants() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  changed jsonb;
  target uuid;
  pair public.matches;
  actual uuid[];
begin
  changed := case when TG_OP = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  target := (changed->>case when TG_TABLE_NAME = 'matches' then 'id' else 'match_id' end)::uuid;
  select * into pair from public.matches where id = target;
  if found then
    select array_agg(user_id order by user_id) into actual from public.match_members where match_id = target;
    if actual is distinct from array[pair.a,pair.b] then
      raise exception 'A match must have exactly its two designated members' using errcode = '23514';
    end if;
  end if;
  return null;
end;
$$;
create constraint trigger match_designated_members after insert or update of a,b on public.matches
  deferrable initially deferred for each row execute function sc_round_internal.check_participants();
create constraint trigger designated_match_members after insert or delete or update on public.match_members
  deferrable initially deferred for each row execute function sc_round_internal.check_participants();

create function sc_round_internal.check_member_identity() returns trigger
language plpgsql set search_path = '' as $$
begin
  if TG_OP = 'UPDATE' and (old.match_id,old.round_id,old.user_id) is distinct from
    (new.match_id,new.round_id,new.user_id) then
    raise exception 'Match member identity is immutable' using errcode = '23514';
  end if;
  if not exists (select 1 from public.matches m where m.id = new.match_id and new.user_id in (m.a,m.b)) then
    raise exception 'The user is not a designated match member' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger check_match_member before insert or update on public.match_members
  for each row execute function sc_round_internal.check_member_identity();

create function sc_round_internal.immutable_workflow_record() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'Historical workflow records are immutable' using errcode = '23514';
end;
$$;
create trigger proposals_immutable before update on public.proposals
  for each row execute function sc_round_internal.immutable_workflow_record();
create trigger meeting_reports_immutable before update on public.meeting_reports
  for each row execute function sc_round_internal.immutable_workflow_record();

create function sc_round_internal.redact_run_replay() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.result->'redacted' = 'true'::jsonb then new.replay_input := null; end if;
  return new;
end;
$$;
create trigger round_runs_redact_replay before update of result on public.round_runs
  for each row execute function sc_round_internal.redact_run_replay();

create function sc_round_internal.hash(payload jsonb) returns text
language sql immutable strict set search_path = '' as $$
  select encode(sha256(convert_to(payload::text,'UTF8')),'hex')
$$;

-- Serialize all workflow writers with the member lane's circle row lock.
create function sc_round_internal.lock_circle(circle uuid) returns void
language plpgsql set search_path = '' as $$
begin
  perform 1 from public.circles c where c.id = circle for update;
  if not found then raise exception 'not_found'; end if;
end;
$$;

create function sc_round_internal.admitted(circle uuid, actor uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists(select 1 from public.memberships m join public.circles c on c.id = m.circle_id
    where m.circle_id = circle and m.user_id = actor and m.status = 'admitted' and c.active)
$$;

create function sc_round_internal.curator(circle uuid, actor uuid) returns boolean
language sql stable set search_path = '' as $$
  select public.sc_member_is_curator(circle,actor)
$$;

create function sc_round_internal.blocked(circle uuid, first_user uuid, second_user uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists(select 1 from public.member_blocks b where b.circle_id = circle
    and ((b.blocker_id = first_user and b.blocked_id = second_user) or
         (b.blocker_id = second_user and b.blocked_id = first_user)))
$$;

create function sc_round_internal.eligible_member(circle uuid, actor uuid) returns boolean
language sql stable set search_path = '' as $$
  select sc_round_internal.admitted(circle,actor) and exists (
    select 1 from public.creator_cards c
    where c.user_id = actor and c.deleted_at is null and c.card_share
  )
$$;

create function sc_round_internal.slot(start_at timestamptz) returns jsonb
language sql stable strict set search_path = '' as $$
  select jsonb_build_object('startAt',to_char(start_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
    'endAt',to_char((start_at + interval '45 minutes') at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'))
$$;

create function sc_round_internal.venue_snapshot(venue public.venues) returns jsonb
language sql stable strict set search_path = '' as $$
  select jsonb_build_object('name',venue.name,'address',venue.address,'city',venue.city,
    'sourceUrl',venue.source_url,'checkedAt',venue.checked_at)
$$;

create function sc_round_internal.venue_json(venue public.venues) returns jsonb
language sql stable strict set search_path = '' as $$
  select sc_round_internal.venue_snapshot(venue) || jsonb_build_object('id',venue.id,'circleId',venue.circle_id,
    'active',venue.active,'version',venue.version)
$$;

create function sc_round_internal.round_json(item public.rounds) returns jsonb
language sql stable strict set search_path = '' as $$
  select jsonb_build_object('id',item.id,'circleId',item.circle_id,'startsAt',item.starts_at,'endsAt',item.ends_at,
    'optInCutoff',item.opt_in_cutoff,'timezone',c.timezone,'cadenceDays',c.cadence_days,
    'minLeadMinutes',item.min_lead_minutes,'responseWindowMinutes',item.response_window_minutes,
    'planningWindowMinutes',item.planning_window_minutes,'status',item.status,
    'algorithmVersion',item.algorithm_version,'version',item.version)
  from public.circles c where c.id = item.circle_id
$$;

create function sc_round_internal.entry_json(entry public.round_entries) returns jsonb
language sql stable strict set search_path = '' as $$
  select jsonb_build_object('version',entry.version,'optState',entry.opt_state,'poolState',entry.pool_state,
    'intents',entry.intents,'slots',entry.slots,'venueIds',entry.venue_ids,'stageLimits',entry.stage_limits,
    'stagePreference',entry.stage_preference,'priorUnmatched',entry.prior_unmatched,
    'waitlistReason',entry.waitlist_reason,'shareConsent',entry.share_consent)
$$;

create function sc_round_internal.match_json(item public.matches) returns jsonb
language sql stable strict set search_path = '' as $$
  select jsonb_build_object('id',item.id,'status',item.status,'version',item.version,'currentVersion',item.current_version)
$$;

create function sc_round_internal.proposal_json(item public.proposals) returns jsonb
language sql stable strict set search_path = '' as $$
  select sc_round_internal.slot(item.start_at) || jsonb_build_object('version',item.version,'venueId',item.venue_id,
    'venueSnapshot',item.venue_snapshot,'timezone',item.timezone,'authorId',item.author_id,
    'origin',item.origin,'planningDeadline',item.planning_deadline,'createdAt',item.created_at)
$$;

create function sc_round_internal.run_json(item public.round_runs) returns jsonb
language sql stable strict set search_path = '' as $$
  select item.result || jsonb_build_object('id',item.id,'kind',item.kind,'inputHash',item.input_hash,
    'evaluationAt',item.evaluation_at,'createdAt',item.created_at)
$$;

create function sc_round_internal.card_json(card public.creator_cards) returns jsonb
language sql stable strict set search_path = '' as $$
  select jsonb_build_object('userId',card.user_id,'displayName',card.display_name,'bio',card.bio,'city',card.city,
    'links',card.links,'nicheTags',card.niche_tags,'formatTags',card.format_tags,'stage',card.stage,
    'strengthTags',card.strength_tags,'needTags',card.need_tags)
$$;

create function sc_round_internal.sorted_tags(tags text[]) returns text[]
language sql immutable set search_path = '' as $$
  select array(select distinct tag collate "C" from unnest(tags) tag order by 1)
$$;

create function sc_round_internal.prior_unmatched(circle uuid, actor uuid) returns integer
language sql stable set search_path = '' as $$
  with history as (
    select row_number() over (order by r.starts_at desc,r.id)::integer as position,
      exists(select 1 from public.match_members m where m.round_id = r.id and m.user_id = actor) as offered
    from public.rounds r join public.round_entries e on e.round_id = r.id and e.user_id = actor
    where r.circle_id = circle and r.status = 'closed'
      and (e.opt_state = 'joined' or exists(select 1 from public.match_members m
        where m.round_id = r.id and m.user_id = actor))
  )
  select coalesce(min(position) filter(where offered) - 1,count(*)::integer) from history
$$;

create function sc_round_internal.entry_snapshot(entry public.round_entries) returns jsonb
language sql stable strict set search_path = '' as $$
  select jsonb_build_object('schema_version',1,'profileVersion',c.version,'settingsVersion',s.version,
    'card',sc_round_internal.card_json(c) || jsonb_build_object(
      'nicheTags',sc_round_internal.sorted_tags(c.niche_tags),'formatTags',sc_round_internal.sorted_tags(c.format_tags),
      'strengthTags',sc_round_internal.sorted_tags(c.strength_tags),'needTags',sc_round_internal.sorted_tags(c.need_tags)),
    'cardShare',c.card_share,'shareConsent',entry.share_consent,'aiConsent',s.ai_consent,
    'pairEvidenceConsent',s.pair_evidence_consent,'priorUnmatched',entry.prior_unmatched,
    'intents',entry.intents,'slots',entry.slots,'venueIds',entry.venue_ids,
    'stageLimits',entry.stage_limits,'stagePreference',entry.stage_preference,
    'evidence',coalesce((select jsonb_agg(jsonb_build_object('id','excerpt:' || e.id || ':' || e.revision,
      'ownerId',e.owner_id,'kind',e.kind,'text',e.text,'sourceUrl',e.source_url,'revision',e.revision)
      order by e.id,e.revision)
      from public.content_evidence e
      where e.owner_id = c.user_id and s.pair_evidence_consent and e.pair_share and e.deleted_at is null),'[]'::jsonb))
  from public.creator_cards c join public.creator_settings s on s.user_id = c.user_id
  where c.user_id = entry.user_id
$$;

create function sc_round_internal.brief_creator(actor uuid, frozen jsonb) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('userId',actor,'aiConsent',coalesce(frozen->'aiConsent','false'::jsonb),
    'nicheTags',coalesce(frozen#>'{card,nicheTags}','[]'::jsonb),
    'formatTags',coalesce(frozen#>'{card,formatTags}','[]'::jsonb),
    'strengthTags',coalesce(frozen#>'{card,strengthTags}','[]'::jsonb),
    'needTags',coalesce(frozen#>'{card,needTags}','[]'::jsonb),'intents',coalesce(frozen->'intents','[]'::jsonb),
    'evidence',coalesce((select jsonb_agg(jsonb_build_object(
      'id','profile:' || actor || ':' || (frozen->>'profileVersion') || ':' || fields.field,
      'ownerId',actor,'kind','profile_field','text',fields.value,'sourceUrl',null,
      'revision',frozen->'profileVersion') order by fields.field collate "C") from (values
        ('bio',frozen#>>'{card,bio}'),
        ('niche_tags',(select string_agg(x,', ') from jsonb_array_elements_text(frozen#>'{card,nicheTags}') x)),
        ('format_tags',(select string_agg(x,', ') from jsonb_array_elements_text(frozen#>'{card,formatTags}') x)),
        ('strength_tags',(select string_agg(x,', ') from jsonb_array_elements_text(frozen#>'{card,strengthTags}') x)),
        ('need_tags',(select string_agg(x,', ') from jsonb_array_elements_text(frozen#>'{card,needTags}') x)),
        ('intents',(select string_agg(x,', ') from jsonb_array_elements_text(frozen->'intents') x))
      ) fields(field,value) where nullif(btrim(fields.value),'') is not null),'[]'::jsonb)
      || coalesce(frozen->'evidence','[]'::jsonb))
$$;

create function sc_round_internal.live_context(circle uuid, first_user uuid, second_user uuid,
  required_path jsonb default null) returns jsonb
language sql stable set search_path = '' as $$
  with people as materialized (
    select m.user_id as id,c.display_name
    from public.memberships m join public.creator_cards c on c.user_id = m.user_id
    where m.circle_id = circle and m.status = 'admitted' and c.card_share and c.deleted_at is null
      and not sc_round_internal.blocked(circle,first_user,m.user_id)
      and not sc_round_internal.blocked(circle,second_user,m.user_id)
  ), edges as materialized (
    select e.id,e.a,e.b,e.source_invite_id
    from public.known_connections e join people p on p.id = e.a join people q on q.id = e.b
    where e.circle_id = circle and e.status = 'active' and e.a_ack_at is not null and e.b_ack_at is not null
      and e.a_attribution_consent and e.b_attribution_consent
      and not sc_round_internal.blocked(circle,e.a,e.b)
  ), invites as materialized (
    select s.id,s.sponsor_id,s.recipient_id,e.id as edge_id
    from public.sponsorships s join edges e on e.source_invite_id = s.invite_id
      and e.a = least(s.sponsor_id,s.recipient_id) and e.b = greatest(s.sponsor_id,s.recipient_id)
    where s.circle_id = circle and s.sponsor_attribution_consent and s.recipient_attribution_consent
      and s.sponsor_ack_at is not null and s.recipient_ack_at is not null
  ), known as (
    select id,a as source,b as target from edges union all select id,b,a from edges
  ), invited as (
    select *,sponsor_id as source,recipient_id as target from invites
    union all select *,recipient_id,sponsor_id from invites
  ), options as (
    select 0 as tier,array[first_user,k.id,second_user] as path,
      jsonb_build_object('edgeIds',jsonb_build_array(l.id,r.id),'sponsorshipIds',
        case when li.id is not null and ri.id is not null then jsonb_build_array(li.id,ri.id) else '[]'::jsonb end)
        as provenance,
      jsonb_build_object('tier',0,
        'kind',case when li.id is not null and ri.id is not null then 'common_inviter' else 'common_connection' end,
        'label',case when li.id is not null and ri.id is not null then 'Both invited by ' else 'You both know ' end
          || k.display_name,
        'people',jsonb_build_array(jsonb_build_object('userId',k.id,'displayName',k.display_name))) as context
    from known l join known r on r.source = second_user and r.target = l.target
      join people k on k.id = l.target
      left join invites li on li.edge_id = l.id and li.sponsor_id = k.id and li.recipient_id = first_user
      left join invites ri on ri.edge_id = r.id and ri.sponsor_id = k.id and ri.recipient_id = second_user
    where l.source = first_user
    union all
    select 1,array[first_user,x.target,y.target,second_user],
      jsonb_build_object('edgeIds',jsonb_build_array(x.edge_id,y.edge_id,z.edge_id),
        'sponsorshipIds',jsonb_build_array(x.id,y.id,z.id)),
      jsonb_build_object('tier',1,'kind','invitation_path','label','Connected through this invitation path',
        'people',(select jsonb_agg(jsonb_build_object('userId',p.id,'displayName',p.display_name) order by path.ord)
          from unnest(array[first_user,x.target,y.target,second_user]) with ordinality path(id,ord)
          join people p on p.id = path.id),
        'arrows',jsonb_build_array(
          jsonb_build_object('fromUserId',x.sponsor_id,'toUserId',x.recipient_id),
          jsonb_build_object('fromUserId',y.sponsor_id,'toUserId',y.recipient_id),
          jsonb_build_object('fromUserId',z.sponsor_id,'toUserId',z.recipient_id)))
    from invited x join invited y on y.source = x.target
      join invited z on z.source = y.target and z.target = second_user
    where x.source = first_user and x.target not in (first_user,second_user)
      and y.target not in (first_user,second_user,x.target)
  )
  select coalesce((select jsonb_build_object('schema_version',1,'context',o.context,'provenance',o.provenance)
    from options o where required_path is null or o.provenance = required_path order by o.tier,o.path limit 1),
    jsonb_build_object('schema_version',1,'provenance','{}'::jsonb,'context',
      jsonb_build_object('tier',2,'kind','circle','label','Recommended from your Toronto creator circle')))
$$;

create function sc_round_internal.common_slots(first_slots jsonb, second_slots jsonb)
returns table (start_at timestamptz, slot jsonb)
language sql stable set search_path = '' as $$
  select (a.value->>'startAt')::timestamptz,a.value from jsonb_array_elements(first_slots) a
  join jsonb_array_elements(second_slots) b on a.value = b.value order by 1
$$;

create function sc_round_internal.shared_venues(circle uuid, first_venues uuid[], second_venues uuid[])
returns setof public.venues
language sql stable set search_path = '' as $$
  select v.* from public.venues v where v.circle_id = circle and v.city = 'Toronto' and v.active
    and v.id = any(first_venues) and v.id = any(second_venues) order by v.id
$$;

create function sc_round_internal.text_array(items jsonb) returns text[]
language sql immutable set search_path = '' as $$
  select array(select jsonb_array_elements_text(items))
$$;

create function sc_round_internal.fit(first_card jsonb, second_card jsonb, first_pref text, second_pref text)
returns integer language sql immutable set search_path = '' as $$
  select
    case when sc_round_internal.text_array(first_card->'nicheTags') &&
      sc_round_internal.text_array(second_card->'nicheTags') then 4 else 0 end +
    case when sc_round_internal.text_array(first_card->'formatTags') &&
      sc_round_internal.text_array(second_card->'formatTags') then 2 else 0 end +
    case when sc_round_internal.text_array(first_card->'strengthTags') &&
      sc_round_internal.text_array(second_card->'needTags') then 3 else 0 end +
    case when sc_round_internal.text_array(second_card->'strengthTags') &&
      sc_round_internal.text_array(first_card->'needTags') then 3 else 0 end +
    case when first_pref = second_card->>'stage' or second_pref = first_card->>'stage' then 1 else 0 end
$$;

-- The graph contains only normalized matching inputs. Availability outside a
-- pair's shared option and the raw evidence snapshots never leave these tables.
create function sc_round_internal.graph(item public.rounds, evaluated_at timestamptz, initial boolean)
returns jsonb language sql stable set search_path = '' as $$
  with entries as materialized (
    select e.*,case when initial then sc_round_internal.entry_snapshot(e) else e.snapshot end as frozen,
      case when initial then sc_round_internal.prior_unmatched(item.circle_id,e.user_id) else e.prior_unmatched end as priority
    from public.round_entries e
    where e.round_id = item.id and e.opt_state = 'joined' and e.pool_state = 'eligible' and e.share_consent
      and sc_round_internal.eligible_member(item.circle_id,e.user_id)
      and (not initial or exists(select 1 from public.creator_settings s where s.user_id = e.user_id and s.profile_complete))
      and not exists(select 1 from public.match_members m
        where m.round_id = item.id and m.user_id = e.user_id and m.released_at is null)
  ), decisions as materialized (
    select a.user_id as a,b.user_id as b,sl.slot,v.id as venue_id,
      sc_round_internal.fit(a.frozen->'card',b.frozen->'card',a.stage_preference,b.stage_preference) as score,
      array_remove(array[
        case when a.frozen#>>'{card,city}' is distinct from 'Toronto' or
          b.frozen#>>'{card,city}' is distinct from 'Toronto' then 'city' end,
        case when not a.intents && b.intents then 'intent' end,
        case when sl.start_at is null then 'slot' end,
        case when v.id is null then 'venue' end,
        case when (a.stage_limits is not null and not coalesce((b.frozen#>>'{card,stage}') = any(a.stage_limits),false))
          or (b.stage_limits is not null and not coalesce((a.frozen#>>'{card,stage}') = any(b.stage_limits),false))
          then 'stage' end,
        case when sc_round_internal.blocked(item.circle_id,a.user_id,b.user_id) then 'blocked' end,
        case when exists(select 1 from public.known_connections k where k.circle_id = item.circle_id
          and k.a = a.user_id and k.b = b.user_id and k.status = 'active'
          and k.a_ack_at is not null and k.b_ack_at is not null) then 'directly_known' end,
        case when exists(select 1 from public.matches m join public.rounds h on h.id = m.round_id
          where h.circle_id = item.circle_id and m.a = a.user_id and m.b = b.user_id) then 'prior_offer' end
      ]::text[],null) as exclusions
    from entries a join entries b on a.user_id < b.user_id
    left join lateral (
      select s.* from sc_round_internal.common_slots(a.slots,b.slots) s
      where s.start_at >= evaluated_at + make_interval(mins => item.min_lead_minutes)
        and s.start_at >= item.starts_at and s.start_at + interval '45 minutes' <= item.ends_at
      order by s.start_at limit 1
    ) sl on true
    left join lateral (
      select vs.id from sc_round_internal.shared_venues(item.circle_id,a.venue_ids,b.venue_ids) vs
      order by vs.id limit 1
    ) v on true
  )
  select jsonb_build_object('algorithmVersion',item.algorithm_version,
    'evaluationAt',to_char(evaluated_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
    'entries',coalesce((select jsonb_agg(jsonb_build_object('userId',e.user_id,'priorUnmatched',e.priority,
      'snapshotHash',sc_round_internal.hash(e.frozen)) order by e.user_id) from entries e),'[]'::jsonb),
    'candidates',coalesce((select jsonb_agg(jsonb_build_object('a',d.a,'b',d.b,'score',d.score,
      'slot',d.slot,'venueId',d.venue_id,'contextSnapshot',
      sc_round_internal.live_context(item.circle_id,d.a,d.b)) order by d.a,d.b)
      from decisions d where cardinality(d.exclusions) = 0),'[]'::jsonb),
    'exclusions',coalesce((select jsonb_agg(jsonb_build_object('a',d.a,'b',d.b,'reasons',d.exclusions) order by d.a,d.b)
      from decisions d where cardinality(d.exclusions) > 0),'[]'::jsonb))
$$;

create function sc_round_internal.replay(graph jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  entry record;
  chosen jsonb;
  allocated uuid[] := '{}';
  pairs jsonb := '[]';
  unmatched jsonb;
  pool_size integer := jsonb_array_length(graph->'entries');
begin
  for entry in
    select x."userId" as user_id,count(edge.value)::integer as available
    from jsonb_to_recordset(graph->'entries') as x("userId" uuid,"priorUnmatched" integer)
    left join jsonb_array_elements(graph->'candidates') edge
      on x."userId" in ((edge.value->>'a')::uuid,(edge.value->>'b')::uuid)
    group by x."userId",x."priorUnmatched"
    order by x."priorUnmatched" desc,count(edge.value),x."userId"
  loop
    if entry.user_id = any(allocated) then continue; end if;
    select edge.value into chosen from jsonb_array_elements(graph->'candidates') edge
    where entry.user_id in ((edge.value->>'a')::uuid,(edge.value->>'b')::uuid)
      and not ((edge.value->>'a')::uuid = any(allocated) or (edge.value->>'b')::uuid = any(allocated))
    order by (edge.value#>>'{contextSnapshot,context,tier}')::integer,(edge.value->>'score')::integer desc,
      (edge.value->>'a')::uuid,(edge.value->>'b')::uuid limit 1;
    if found then
      allocated := allocated || array[(chosen->>'a')::uuid,(chosen->>'b')::uuid];
      pairs := pairs || jsonb_build_array(chosen);
    end if;
  end loop;

  select coalesce(jsonb_agg(jsonb_build_object('userId',e."userId",'reason',
    case when not exists (select 1 from jsonb_array_elements(graph->'candidates') c
      where e."userId" in ((c->>'a')::uuid,(c->>'b')::uuid)) then 'no_compatible_partner'
      when pool_size % 2 = 1 and pool_size - cardinality(allocated) = 1 then 'odd_count' else 'pool_exhausted' end,
    'exclusions',coalesce((select jsonb_agg(distinct d.reason order by d.reason)
      from jsonb_array_elements(graph->'exclusions') x cross join lateral
      jsonb_array_elements_text(x->'reasons') d(reason)
      where e."userId" in ((x->>'a')::uuid,(x->>'b')::uuid)),'[]'::jsonb)) order by e."userId"),'[]'::jsonb)
    into unmatched from jsonb_to_recordset(graph->'entries') e("userId" uuid) where not e."userId" = any(allocated);

  return jsonb_build_object('pairs',pairs,'unmatched',unmatched,'eligibleCount',pool_size);
end;
$$;

create function sc_round_internal.audit(circle uuid, target uuid, event text, metadata jsonb) returns void
language sql set search_path = '' as $$
  insert into public.audit_events(circle_id,actor_id,target_id,action,metadata)
  values(circle,auth.uid(),target,event,metadata)
$$;

create function sc_round_internal.finish_entries(item public.matches, at_time timestamptz) returns void
language sql set search_path = '' as $$
  update public.round_entries set pool_state = 'finished',version = version + 1,updated_at = at_time
  where round_id = item.round_id and user_id in (item.a,item.b) and pool_state <> 'finished'
$$;

create function sc_round_internal.end_match(item public.matches, new_status text, notice text, at_time timestamptz)
returns public.matches language plpgsql set search_path = '' as $$
begin
  if item.status not in ('offered','planning','scheduled') then return item; end if;
  update public.matches set status = new_status,scheduled_version = null,
    plan_notice = coalesce(notice,plan_notice),updated_at = at_time,version = version + 1
  where id = item.id returning * into item;
  update public.match_members set released_at = at_time,updated_at = at_time
  where match_id = item.id and released_at is null;
  update public.round_entries set pool_state = 'paused',waitlist_reason = null,
    version = version + 1,updated_at = at_time
  where round_id = item.round_id and user_id in (item.a,item.b) and pool_state = 'allocated';
  return item;
end;
$$;

create function sc_round_internal.new_proposal(item public.matches, venue public.venues, start_at timestamptz,
  author uuid, notice text, at_time timestamptz) returns public.matches
language plpgsql set search_path = '' as $$
declare
  old_plan public.proposals;
  deadline timestamptz;
  item_round public.rounds;
  zone text;
begin
  select * into old_plan from public.proposals p where p.match_id = item.id and p.version = item.current_version;
  select * into item_round from public.rounds r where r.id = item.round_id;
  select timezone into zone from public.circles c where c.id = item_round.circle_id;

  if item.status not in ('offered','planning','scheduled')
    or (item.status = 'scheduled' and at_time >= old_plan.start_at)
    or (item.status <> 'scheduled' and at_time >= item.planning_deadline) then
    raise exception 'state_conflict';
  end if;

  if old_plan.match_id is not null and old_plan.venue_id = venue.id and old_plan.start_at = start_at
    and (old_plan.venue_snapshot - 'checkedAt') = (sc_round_internal.venue_snapshot(venue) - 'checkedAt') then
    return item;
  end if;

  deadline := least(start_at - interval '5 minutes',case when item.status = 'scheduled'
    then at_time + make_interval(mins => item_round.response_window_minutes) else item.planning_deadline end);
  if deadline <= at_time then raise exception 'state_conflict'; end if;

  insert into public.proposals(match_id,version,venue_id,venue_snapshot,start_at,end_at,timezone,
    author_id,origin,planning_deadline,created_at)
  values(item.id,item.current_version + 1,venue.id,sc_round_internal.venue_snapshot(venue),
    start_at,start_at + interval '45 minutes',zone,author,case when author is null then 'system' else 'member' end,
    deadline,at_time);
  update public.matches set status = 'planning',current_version = current_version + 1,scheduled_version = null,
    planning_deadline = deadline,plan_notice = notice,version = version + 1,updated_at = at_time
  where id = item.id returning * into item;
  return item;
end;
$$;

create function sc_round_internal.same_day_options(item public.matches, earliest timestamptz)
returns table(start_at timestamptz, slot jsonb, venue_id uuid)
language sql stable set search_path = '' as $$
  select s.start_at,s.slot,v.id from public.rounds r
  join public.round_entries a on a.round_id = r.id and a.user_id = item.a
  join public.round_entries b on b.round_id = r.id and b.user_id = item.b
  cross join lateral sc_round_internal.common_slots(a.slots,b.slots) s
  cross join lateral sc_round_internal.shared_venues(r.circle_id,a.venue_ids,b.venue_ids) v
  where r.id = item.round_id and s.start_at > earliest order by s.start_at,v.id
$$;

create function sc_round_internal.initial_proposal(item public.matches, at_time timestamptz) returns public.matches
language plpgsql set search_path = '' as $$
declare
  option_row record;
  venue public.venues;
begin
  select * into option_row from sc_round_internal.same_day_options(item,at_time + interval '5 minutes') limit 1;
  if not found or at_time >= item.planning_deadline then
    return sc_round_internal.end_match(item,'closed_expired',null,at_time);
  end if;
  select * into venue from public.venues where id = option_row.venue_id;
  return sc_round_internal.new_proposal(item,venue,option_row.start_at,null,null,at_time);
end;
$$;

create function sc_round_internal.preview(item public.rounds, evaluated_at timestamptz) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  graph jsonb;
  output jsonb;
begin
  if item.status not in ('open','matched') then raise exception 'state_conflict'; end if;
  graph := sc_round_internal.graph(item,evaluated_at,item.status = 'open');
  output := sc_round_internal.replay(graph);
  return output || jsonb_build_object('algorithmVersion',item.algorithm_version,
    'evaluationAt',evaluated_at,'inputHash',sc_round_internal.hash(graph),
    'pairs',coalesce((select jsonb_agg((value - 'contextSnapshot') ||
      jsonb_build_object('context',value#>'{contextSnapshot,context}') order by ord)
      from jsonb_array_elements(output->'pairs') with ordinality x(value,ord)),'[]'::jsonb));
end;
$$;

create function sc_round_internal.run(item public.rounds, run_kind text, request_key uuid, at_time timestamptz)
returns jsonb language plpgsql set search_path = '' as $$
declare
  receipt public.round_runs;
  graph jsonb;
  allocation jsonb;
  frozen_hash text := item.snapshot_hash;
  records jsonb := '[]';
  unmatched jsonb := '[]';
  item_match public.matches;
  pair jsonb;
  a_id uuid;
  b_id uuid;
  slot_start timestamptz;
  response_cutoff timestamptz;
  plan_cutoff timestamptz;
  prepared jsonb;
begin
  if run_kind is null or run_kind not in ('initial','rematch','expire','close') or request_key is null then
    raise exception 'invalid_input';
  end if;
  select * into receipt from public.round_runs rr where rr.round_id = item.id and rr.request_id = request_key;
  if found then
    if receipt.kind <> run_kind then raise exception 'idempotency_conflict'; end if;
    return sc_round_internal.run_json(receipt);
  end if;
  if run_kind = 'initial' then
    select * into receipt from public.round_runs rr where rr.round_id = item.id and rr.kind = 'initial';
    if found then return sc_round_internal.run_json(receipt); end if;
    if item.status <> 'open' or at_time < item.opt_in_cutoff then raise exception 'state_conflict'; end if;
  elsif item.status <> 'matched' then
    raise exception 'state_conflict';
  end if;

  if run_kind in ('initial','rematch') then
    graph := sc_round_internal.graph(item,at_time,run_kind = 'initial');
    if run_kind = 'initial' then
      update public.rounds set status = 'locked',updated_at = at_time where id = item.id;
      update public.round_entries e set snapshot = prepared_entry.snapshot,
        snapshot_hash = sc_round_internal.hash(prepared_entry.snapshot),
        prior_unmatched = prepared_entry.priority,version = e.version + 1,updated_at = at_time
      from (select i.user_id,sc_round_internal.entry_snapshot(i) as snapshot,
        sc_round_internal.prior_unmatched(item.circle_id,i.user_id) as priority
        from public.round_entries i where i.round_id = item.id and i.opt_state = 'joined' and i.share_consent
          and sc_round_internal.eligible_member(item.circle_id,i.user_id)
          and exists(select 1 from public.creator_settings s where s.user_id = i.user_id and s.profile_complete)) prepared_entry
      where e.round_id = item.id and e.user_id = prepared_entry.user_id;
      select sc_round_internal.hash(coalesce(jsonb_agg(jsonb_build_array(e.user_id,e.snapshot_hash)
        order by e.user_id),'[]'::jsonb)) into frozen_hash from public.round_entries e
        where e.round_id = item.id and e.opt_state = 'joined';
    end if;
    allocation := sc_round_internal.replay(graph);
    unmatched := allocation->'unmatched';
  else
    graph := jsonb_build_object('algorithmVersion',item.algorithm_version,'kind',run_kind,
      'roundId',item.id,'version',item.version,
      'matches',coalesce((select jsonb_agg(jsonb_build_array(m.id,m.version) order by m.id)
        from public.matches m where m.round_id = item.id),'[]'::jsonb));
  end if;

  insert into public.round_runs(round_id,request_id,kind,actor_id,input_hash,evaluation_at,replay_input,result,created_at)
  values(item.id,request_key,run_kind,auth.uid(),sc_round_internal.hash(graph),at_time,
    case when run_kind in ('initial','rematch') then graph end,'{}',at_time)
  returning * into receipt;

  if run_kind in ('initial','rematch') then
    for pair in select value from jsonb_array_elements(allocation->'pairs') loop
      a_id := (pair->>'a')::uuid;
      b_id := (pair->>'b')::uuid;
      slot_start := (pair#>>'{slot,startAt}')::timestamptz;
      response_cutoff := least(at_time + make_interval(mins => item.response_window_minutes),
        slot_start - interval '15 minutes');
      plan_cutoff := least(at_time + make_interval(mins => item.planning_window_minutes),
        slot_start - interval '5 minutes');
      if not (at_time < response_cutoff and response_cutoff < plan_cutoff and plan_cutoff < slot_start) then
        raise exception 'state_conflict';
      end if;
      insert into public.matches(round_id,a,b,response_deadline,planning_deadline,suggested_slot,
        context_snapshot,run_id,created_at,updated_at)
      values(item.id,a_id,b_id,response_cutoff,plan_cutoff,pair->'slot',pair->'contextSnapshot',
        receipt.id,at_time,at_time) returning * into item_match;
      insert into public.match_members(match_id,round_id,user_id,created_at,updated_at)
      values(item_match.id,item.id,a_id,at_time,at_time),(item_match.id,item.id,b_id,at_time,at_time);
      select jsonb_build_object('schemaVersion',1,'creators',jsonb_agg(
        sc_round_internal.brief_creator(e.user_id,e.snapshot) order by e.user_id)) into prepared
      from public.round_entries e where e.round_id = item.id and e.user_id in (a_id,b_id);
      insert into public.match_briefs(match_id,input_snapshot,input_hash,created_at,updated_at)
      values(item_match.id,prepared,sc_round_internal.hash(prepared || jsonb_build_object('matchId',item_match.id)),
        at_time,at_time);
      update public.round_entries set pool_state = 'allocated',waitlist_reason = null,
        version = version + 1,updated_at = at_time where round_id = item.id and user_id in (a_id,b_id);
      records := records || jsonb_build_array(item_match.id);
    end loop;
    update public.round_entries e set waitlist_reason = u.reason,version = e.version + 1,updated_at = at_time
    from jsonb_to_recordset(unmatched) u("userId" uuid,reason text)
    where e.round_id = item.id and e.user_id = u."userId" and e.waitlist_reason is distinct from u.reason;
    if run_kind = 'initial' then
      update public.rounds set status = 'matched',snapshot_hash = frozen_hash,version = version + 1,
        updated_at = at_time where id = item.id;
    end if;
  elsif run_kind = 'expire' then
    for item_match in select m.* from public.matches m where m.round_id = item.id and (
      (m.status = 'offered' and at_time >= m.response_deadline) or
      (m.status = 'planning' and (at_time >= m.planning_deadline or not exists (
        select 1 from sc_round_internal.same_day_options(m,at_time + interval '5 minutes'))))
    ) order by m.id for update loop
      perform sc_round_internal.end_match(item_match,'closed_expired',null,at_time);
      records := records || jsonb_build_array(item_match.id);
    end loop;
  elsif run_kind = 'close' then
    if exists(select 1 from public.matches m where m.round_id = item.id
      and m.status not in ('closed_declined','closed_expired','closed_cancelled','completed','closed_unconfirmed')) then
      raise exception 'state_conflict';
    end if;
    update public.match_members set released_at = at_time,updated_at = at_time
      where round_id = item.id and released_at is null;
    update public.rounds set status = 'closed',version = version + 1,updated_at = at_time where id = item.id;
  end if;

  update public.round_runs set result = jsonb_build_object('matchIds',records,'unmatched',unmatched,
    'snapshotHash',frozen_hash) where id = receipt.id returning * into receipt;
  perform sc_round_internal.audit(item.circle_id,item.id,'round_' || run_kind,
    jsonb_build_object('runId',receipt.id,'matchCount',jsonb_array_length(records)));
  return sc_round_internal.run_json(receipt);
end;
$$;

create function sc_round_internal.venues_json(circle uuid, include_inactive boolean) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(sc_round_internal.venue_json(v) order by lower(v.name),v.id),'[]'::jsonb)
  from (select * from public.venues i where i.circle_id = circle and (i.active or include_inactive)
    order by lower(i.name),i.id limit 200) v
$$;

create function sc_round_internal.save_venue(circle uuid, venue_id uuid, body jsonb, at_time timestamptz)
returns jsonb language plpgsql set search_path = '' as $$
declare
  old_venue public.venues;
  venue public.venues;
  replacement public.venues;
  item public.matches;
  plan public.proposals;
  at_slot timestamptz;
  checked timestamptz := (body->>'checkedAt')::timestamptz;
  is_active boolean := coalesce((body->>'active')::boolean,true);
  notice text;
begin
  if checked is null or not isfinite(checked) or checked > at_time or body->>'city' is distinct from 'Toronto'
    or public.sc_member_url(body->>'sourceUrl') is distinct from true or nullif(btrim(body->>'name'),'') is null
    or char_length(btrim(body->>'name')) > 100 or nullif(btrim(body->>'address'),'') is null
    or char_length(btrim(body->>'address')) > 240 then
    raise exception 'invalid_input';
  end if;

  if venue_id is null then
    insert into public.venues(circle_id,name,address,city,source_url,checked_at,active)
    values(circle,btrim(body->>'name'),btrim(body->>'address'),'Toronto',body->>'sourceUrl',checked,is_active)
    returning * into venue;
  else
    select * into old_venue from public.venues v where v.id = venue_id and v.circle_id = circle for update;
    if not found then raise exception 'not_found'; end if;
    if old_venue.version is distinct from (body->>'expectedVersion')::integer then raise exception 'stale_version'; end if;
    if (old_venue.name,old_venue.address,old_venue.source_url,old_venue.checked_at,old_venue.active)
      is not distinct from (btrim(body->>'name'),btrim(body->>'address'),body->>'sourceUrl',checked,is_active) then
      return sc_round_internal.venue_json(old_venue);
    end if;
    update public.venues set name = btrim(body->>'name'),address = btrim(body->>'address'),
      source_url = body->>'sourceUrl',checked_at = checked,active = is_active,updated_at = at_time,version = version + 1
    where id = venue_id returning * into venue;

    if old_venue.active and (not venue.active or (old_venue.name,old_venue.address,old_venue.source_url)
        is distinct from (venue.name,venue.address,venue.source_url)) then
      for item in select m.* from public.matches m join public.rounds r on r.id = m.round_id and r.circle_id = circle
        join public.proposals p on p.match_id = m.id and p.version = m.current_version
        where p.venue_id = venue.id and p.start_at > at_time and m.status in ('planning','scheduled')
        order by m.id for update of m loop
        select * into plan from public.proposals p where p.match_id = item.id and p.version = item.current_version;
        at_slot := plan.start_at;
        replacement := venue;
        notice := 'The cafe details changed. Both participants need to approve this version.';
        if not venue.active then
          select v.* into replacement from public.round_entries a join public.round_entries b on b.round_id = a.round_id
          cross join lateral sc_round_internal.shared_venues(circle,a.venue_ids,b.venue_ids) v
          where a.round_id = item.round_id and a.user_id = item.a and b.user_id = item.b
          order by v.id limit 1;
          notice := 'The previous cafe is unavailable. Both participants need to approve the new cafe.';
        end if;
        if replacement.id is null then
          perform sc_round_internal.end_match(item,'closed_cancelled','The selected cafe is unavailable.',at_time);
        elsif at_slot - interval '5 minutes' <= at_time or
          (item.status = 'planning' and item.planning_deadline <= at_time) then
          perform sc_round_internal.end_match(item,'closed_expired',
            'The cafe changed and there is no time to confirm a new plan.',at_time);
        else
          perform sc_round_internal.new_proposal(item,replacement,at_slot,null,notice,at_time);
        end if;
      end loop;
    end if;
  end if;

  perform sc_round_internal.audit(circle,venue.id,case when venue_id is null then 'venue_create' else 'venue_update' end,
    jsonb_build_object('version',venue.version,'active',venue.active));
  return sc_round_internal.venue_json(venue);
end;
$$;

create function sc_round_internal.create_round(circle uuid, body jsonb, at_time timestamptz) returns jsonb
language plpgsql set search_path = '' as $$
declare
  item public.rounds;
  cadence integer := (body->>'cadenceDays')::integer;
  cut timestamptz := (body->>'optInCutoff')::timestamptz;
  starts timestamptz := (body->>'startsAt')::timestamptz;
  ends timestamptz := (body->>'endsAt')::timestamptz;
  lead_time integer := coalesce((body->>'minLeadMinutes')::integer,30);
  response_time integer := coalesce((body->>'responseWindowMinutes')::integer,720);
  plan_time integer := coalesce((body->>'planningWindowMinutes')::integer,1440);
begin
  if cut is null or starts is null or ends is null or not isfinite(cut) or not isfinite(starts)
    or not isfinite(ends) or cut <= at_time or cut > starts or ends < starts + interval '45 minutes'
    or lead_time not between 16 and 1440 or response_time < 1 or response_time >= plan_time
    or plan_time > 10080 or (cadence is not null and cadence not in (7,14)) then
    raise exception 'invalid_input';
  end if;
  if exists(select 1 from public.rounds r where r.circle_id = circle and (r.status <> 'closed' or r.starts_at = starts)) then
    raise exception 'state_conflict';
  end if;
  if cadence is not null then
    update public.circles set cadence_days = cadence, version = version + 1
    where id = circle and cadence_days <> cadence;
  end if;
  insert into public.rounds(circle_id,starts_at,ends_at,opt_in_cutoff,min_lead_minutes,
    response_window_minutes,planning_window_minutes)
  values(circle,starts,ends,cut,lead_time,response_time,plan_time) returning * into item;
  perform sc_round_internal.audit(circle,item.id,'round_create',jsonb_build_object('version',item.version));
  return sc_round_internal.round_json(item);
end;
$$;

create function sc_round_internal.save_entry(item public.rounds, actor uuid, body jsonb, at_time timestamptz)
returns jsonb language plpgsql set search_path = '' as $$
declare
  entry public.round_entries;
  zone text;
  chosen_intents text[];
  chosen_venues uuid[];
  stages text[];
  slot_count integer;
  start_at timestamptz;
  local_start timestamp;
  chosen_slots jsonb := '[]';
  frozen jsonb;
begin
  if item.status <> 'open' or at_time >= item.opt_in_cutoff then raise exception 'state_conflict'; end if;
  if not sc_round_internal.eligible_member(item.circle_id,actor) or not exists(
    select 1 from public.creator_settings s where s.user_id = actor and s.profile_complete) then raise exception 'profile_incomplete'; end if;
  if body->'shareConsent' is distinct from 'true'::jsonb
    or jsonb_typeof(body->'intents') is distinct from 'array'
    or jsonb_typeof(body->'slots') is distinct from 'array'
    or jsonb_typeof(body->'venueIds') is distinct from 'array'
    or coalesce(jsonb_typeof(body->'stageLimits'),'null') not in ('null','array') then
    raise exception 'invalid_input';
  end if;

  chosen_intents := sc_round_internal.sorted_tags(sc_round_internal.text_array(body->'intents'));
  chosen_venues := array(select distinct value::uuid from jsonb_array_elements_text(body->'venueIds') order by 1);
  if jsonb_typeof(body->'stageLimits') = 'array' then
    stages := nullif(sc_round_internal.sorted_tags(sc_round_internal.text_array(body->'stageLimits')),'{}'::text[]);
  end if;
  slot_count := jsonb_array_length(body->'slots');
  if cardinality(chosen_intents) not between 1 and 5 or array_position(chosen_intents,null) is not null
    or cardinality(chosen_intents) <> jsonb_array_length(body->'intents')
    or not chosen_intents <@ array['conversation','friendship','advice','motivation','filming']
    or cardinality(chosen_venues) not between 1 and 20 or array_position(chosen_venues,null) is not null
    or cardinality(chosen_venues) <> jsonb_array_length(body->'venueIds') or slot_count not between 1 and 96
    or exists(select 1 from unnest(chosen_venues) selected(id) where not exists (
      select 1 from public.venues v where v.id = selected.id and v.circle_id = item.circle_id and v.active))
    or (stages is not null and (array_position(stages,null) is not null or
      cardinality(stages) <> jsonb_array_length(body->'stageLimits')
      or not stages <@ array['emerging','building','established']))
    or (body->>'stagePreference' is not null and body->>'stagePreference' not in ('emerging','building','established')) then
    raise exception 'invalid_input';
  end if;

  select timezone into zone from public.circles c where c.id = item.circle_id;
  for start_at in select distinct value::timestamptz from jsonb_array_elements_text(body->'slots') order by 1 loop
    local_start := start_at at time zone zone;
    if start_at is null or not isfinite(start_at) or start_at < item.starts_at
      or start_at + interval '45 minutes' > item.ends_at or extract(minute from local_start)::integer % 15 <> 0
      or extract(second from local_start) <> 0 then
      raise exception 'invalid_input';
    end if;
    chosen_slots := chosen_slots || jsonb_build_array(sc_round_internal.slot(start_at));
  end loop;
  if jsonb_array_length(chosen_slots) <> slot_count then raise exception 'invalid_input'; end if;

  select * into entry from public.round_entries e where e.round_id = item.id and e.user_id = actor for update;
  if coalesce(entry.version,0) is distinct from (body->>'expectedVersion')::integer then raise exception 'stale_version'; end if;
  insert into public.round_entries as e(round_id,user_id,intents,slots,venue_ids,stage_limits,
    stage_preference,snapshot,snapshot_hash,prior_unmatched,created_at,updated_at)
  values(item.id,actor,chosen_intents,chosen_slots,chosen_venues,stages,body->>'stagePreference',
    '{"schema_version":1}',sc_round_internal.hash('{"schema_version":1}'),sc_round_internal.prior_unmatched(item.circle_id,actor),
    at_time,at_time)
  on conflict (round_id,user_id) do update set intents = excluded.intents,slots = excluded.slots,venue_ids = excluded.venue_ids,
    stage_limits = excluded.stage_limits,stage_preference = excluded.stage_preference,opt_state = 'joined',
    pool_state = 'eligible',share_consent = true,waitlist_reason = null,version = e.version + 1,updated_at = at_time
  returning * into entry;

  frozen := sc_round_internal.entry_snapshot(entry);
  update public.round_entries set snapshot = frozen,snapshot_hash = sc_round_internal.hash(frozen)
  where round_id = item.id and user_id = actor;
  return sc_round_internal.entry_json(entry);
end;
$$;

create function sc_round_internal.read_round(item public.rounds, actor uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('round',sc_round_internal.round_json(item),
    'venues',sc_round_internal.venues_json(item.circle_id,false),
    'entry',(select sc_round_internal.entry_json(e) from public.round_entries e where e.round_id = item.id and e.user_id = actor),
    'activeMatchId',(select m.id from public.match_members mm join public.matches m on m.id = mm.match_id
      where mm.round_id = item.id and mm.user_id = actor and mm.released_at is null
        and m.status in ('offered','planning','scheduled','completion_pending','completion_disputed')
        and not sc_round_internal.blocked(item.circle_id,m.a,m.b)),
    'matches',coalesce((select jsonb_agg(sc_round_internal.match_json(m) order by m.created_at desc,m.id)
      from public.match_members mm join public.matches m on m.id = mm.match_id
      where mm.round_id = item.id and mm.user_id = actor
        and not sc_round_internal.blocked(item.circle_id,m.a,m.b)),'[]'::jsonb))
$$;

create function sc_round_internal.read_curator_round(item public.rounds) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('round',sc_round_internal.round_json(item),'snapshotHash',item.snapshot_hash,
    'venues',sc_round_internal.venues_json(item.circle_id,true),
    'entries',coalesce((select jsonb_agg(jsonb_build_object('userId',e.user_id,'displayName',c.display_name,
      'entry',sc_round_internal.entry_json(e)) order by e.user_id) from public.round_entries e
      left join public.creator_cards c on c.user_id = e.user_id and c.deleted_at is null where e.round_id = item.id),'[]'::jsonb),
    'runs',coalesce((select jsonb_agg(sc_round_internal.run_json(r) order by r.created_at desc,r.id)
      from public.round_runs r where r.round_id = item.id),'[]'::jsonb),
    'matches',coalesce((select jsonb_agg(sc_round_internal.match_json(m) || jsonb_build_object('a',m.a,'b',m.b)
      order by m.created_at desc,m.id) from public.matches m where m.round_id = item.id),'[]'::jsonb))
$$;

create function sc_round_internal.can_message(item public.matches, circle uuid, actor uuid, at_time timestamptz)
returns boolean language sql stable set search_path = '' as $$
  select actor in (item.a,item.b) and item.status in ('planning','scheduled','completion_pending','completion_disputed',
    'completed','closed_unconfirmed') and item.created_at > at_time - interval '30 days'
    and sc_round_internal.admitted(circle,item.a) and sc_round_internal.admitted(circle,item.b)
    and not sc_round_internal.blocked(circle,item.a,item.b)
    and (select count(*) from public.match_members mm where mm.match_id = item.id and mm.response = 'accepted') = 2
$$;

create function sc_round_internal.read_match(item public.matches, item_round public.rounds, actor uuid,
  curator_access boolean, at_time timestamptz) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  members jsonb;
  partner_card jsonb;
  context jsonb;
  brief public.match_briefs;
  source_payload jsonb;
  show_sources boolean;
  own_status text;
  opt_a public.round_entries;
  opt_b public.round_entries;
  current_plan public.proposals;
  own_report public.meeting_reports;
  is_blocked boolean := sc_round_internal.blocked(item_round.circle_id,item.a,item.b);
begin
  select * into opt_a from public.round_entries e where e.round_id = item.round_id and e.user_id = item.a;
  select * into opt_b from public.round_entries e where e.round_id = item.round_id and e.user_id = item.b;
  select * into current_plan from public.proposals p where p.match_id = item.id and p.version = item.current_version;
  select mm.response into own_status from public.match_members mm where mm.match_id = item.id and mm.user_id = actor;
  select * into own_report from public.meeting_reports mr where mr.match_id = item.id and mr.user_id = actor;

  select jsonb_agg(jsonb_build_object('userId',mm.user_id,'response',mm.response,'card',
    case when not is_blocked and sc_round_internal.eligible_member(item_round.circle_id,mm.user_id)
      then e.snapshot->'card' end) order by mm.user_id) into members
  from public.match_members mm join public.round_entries e on e.round_id = mm.round_id and e.user_id = mm.user_id
  where mm.match_id = item.id;
  if actor in (item.a,item.b) then
    select value->'card' into partner_card from jsonb_array_elements(members) where (value->>'userId')::uuid <> actor;
  end if;

  context := sc_round_internal.live_context(item_round.circle_id,item.a,item.b,
    case when is_blocked then '{}'::jsonb else coalesce(item.context_snapshot->'provenance','{}'::jsonb) end)->'context';
  select * into brief from public.match_briefs b where b.match_id = item.id;
  show_sources := not is_blocked and sc_round_internal.eligible_member(item_round.circle_id,item.a)
    and sc_round_internal.eligible_member(item_round.circle_id,item.b);
  if show_sources then source_payload := brief.input_snapshot; end if;

  return sc_round_internal.match_json(item) || jsonb_build_object(
    'roundId',item.round_id,'circleId',item_round.circle_id,
    'timezone',(select c.timezone from public.circles c where c.id = item_round.circle_id),
    'scheduledVersion',item.scheduled_version,'responseDeadline',item.response_deadline,
    'planningDeadline',item.planning_deadline,'suggestedSlot',item.suggested_slot,'context',context,
    'partner',partner_card,'participants',members,'ownResponse',own_status,'planNotice',item.plan_notice,
    'proposal',case when current_plan.match_id is not null then sc_round_internal.proposal_json(current_plan) end,
    'approvalCount',(select count(*) from public.plan_approvals p where p.match_id = item.id and p.proposal_version = item.current_version),
    'ownApproved',exists(select 1 from public.plan_approvals p
      where p.match_id = item.id and p.proposal_version = item.current_version and p.user_id = actor),
    'sharedSlots',case when is_blocked then '[]'::jsonb else coalesce((
      select jsonb_agg(s.slot order by s.start_at) from sc_round_internal.common_slots(opt_a.slots,opt_b.slots) s
      where s.start_at > at_time + interval '5 minutes'),'[]'::jsonb) end,
    'sharedVenues',case when is_blocked then '[]'::jsonb else coalesce((
      select jsonb_agg(sc_round_internal.venue_json(v) order by v.id)
      from sc_round_internal.shared_venues(item_round.circle_id,opt_a.venue_ids,opt_b.venue_ids) v),'[]'::jsonb) end,
    'ownReport',case when own_report.match_id is not null then jsonb_build_object('proposalVersion',own_report.proposal_version,
      'answer',own_report.answer,'submittedAt',own_report.submitted_at) end,
    'counterpartReported',actor in (item.a,item.b) and exists(
      select 1 from public.meeting_reports mr where mr.match_id = item.id and mr.user_id <> actor),
    'canMessage',not curator_access and sc_round_internal.can_message(item,item_round.circle_id,actor,at_time),
    'briefInput',source_payload,'brief',jsonb_build_object(
      'status',case when show_sources then coalesce(brief.status,'idle') else 'redacted' end,
      'origin',case when show_sources then coalesce(brief.origin,'template') else 'template' end,
      'result',case when show_sources then brief.result end));
end;
$$;

create function sc_round_internal.message_json(msg public.match_messages) returns jsonb
language sql stable strict set search_path = '' as $$
  select jsonb_build_object('id',msg.id,'authorId',msg.author_id,'text',msg.body,
    'clientMessageId',msg.client_message_id,'createdAt',msg.created_at)
$$;

create function sc_round_internal.read_messages(item public.matches, circle uuid, actor uuid, body jsonb,
  curator_access boolean, at_time timestamptz) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  cursor text := body->>'cursor';
  cursor_time timestamptz;
  cursor_id uuid;
  page_size integer := coalesce((body->>'limit')::integer,50);
  rows jsonb;
  next_cursor text;
begin
  if page_size not between 1 and 50 then raise exception 'invalid_input'; end if;
  if cursor is not null then
    if length(cursor) > 100 or array_length(string_to_array(cursor,','),1) <> 2 then raise exception 'invalid_input'; end if;
    cursor_time := split_part(cursor,',',1)::timestamptz;
    cursor_id := split_part(cursor,',',2)::uuid;
    if not isfinite(cursor_time) then raise exception 'invalid_input'; end if;
  end if;
  -- Initial load starts with the latest page. Polls append newer rows in order.
  with page as (
    select m.* from public.match_messages m where m.match_id = item.id
      and m.created_at > at_time - interval '30 days'
      and (cursor_id is null or (m.created_at,m.id) > (cursor_time,cursor_id))
    order by case when cursor_id is null then m.created_at end desc,
      case when cursor_id is null then m.id end desc,m.created_at,m.id limit page_size
  )
  select coalesce(jsonb_agg(sc_round_internal.message_json(p) order by p.created_at,p.id),'[]'::jsonb),
    (array_agg(to_char(p.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') || ',' || p.id
      order by p.created_at desc,p.id desc))[1] into rows,next_cursor
  from page p where not sc_round_internal.blocked(circle,item.a,item.b);
  return jsonb_build_object('messages',rows,'nextCursor',coalesce(next_cursor,cursor),
    'canMessage',not curator_access and sc_round_internal.can_message(item,circle,actor,at_time));
end;
$$;

create function sc_round_internal.send_message(item public.matches, circle uuid, actor uuid, body jsonb, at_time timestamptz)
returns jsonb language plpgsql set search_path = '' as $$
declare
  msg public.match_messages;
  message_text text := btrim(body->>'text');
  client_id uuid := (body->>'clientMessageId')::uuid;
begin
  if client_id is null or nullif(message_text,'') is null or char_length(message_text) > 1000 then
    raise exception 'invalid_input';
  end if;
  select * into msg from public.match_messages m where m.author_id = actor and m.client_message_id = client_id;
  if found then
    if msg.match_id <> item.id or msg.body <> message_text then raise exception 'idempotency_conflict'; end if;
    if msg.created_at <= at_time - interval '30 days' then raise exception 'state_conflict'; end if;
    return sc_round_internal.message_json(msg);
  end if;
  if not sc_round_internal.can_message(item,circle,actor,at_time) then raise exception 'state_conflict'; end if;
  if (select count(*) from public.match_messages m where m.match_id = item.id and m.author_id = actor
    and m.created_at > at_time - interval '1 minute') >= 10 then raise exception 'rate_limited'; end if;
  insert into public.match_messages(match_id,author_id,body,client_message_id,created_at)
  values(item.id,actor,message_text,client_id,at_time) on conflict(author_id,client_message_id) do nothing returning * into msg;
  if not found then
    select * into msg from public.match_messages m where m.author_id = actor and m.client_message_id = client_id;
    if msg.match_id is distinct from item.id or msg.body is distinct from message_text then raise exception 'idempotency_conflict'; end if;
  end if;
  return sc_round_internal.message_json(msg);
end;
$$;

create function sc_round_internal.entry_action(item public.rounds, actor uuid, operation text, body jsonb, at_time timestamptz)
returns jsonb language plpgsql set search_path = '' as $$
declare
  entry public.round_entries;
  live public.matches;
begin
  select * into entry from public.round_entries e where e.round_id = item.id and e.user_id = actor for update;
  if not found then raise exception 'not_found'; end if;
  if (operation <> 'rejoin' or body ? 'expectedVersion')
    and entry.version is distinct from (body->>'expectedVersion')::integer then raise exception 'stale_version'; end if;
  if operation = 'withdraw' then
    if entry.opt_state = 'withdrawn' then return sc_round_internal.entry_json(entry); end if;
    select m.* into live from public.matches m join public.match_members mm on mm.match_id = m.id
    where mm.round_id = item.id and mm.user_id = actor and mm.released_at is null for update of m;
    if found then perform sc_round_internal.end_match(live,'closed_cancelled',null,at_time); end if;
    update public.round_entries set opt_state = 'withdrawn',share_consent = false,
      pool_state = case when pool_state = 'finished' then 'finished' else 'paused' end,
      waitlist_reason = null,version = version + 1,updated_at = at_time
    where round_id = item.id and user_id = actor returning * into entry;
  elsif operation = 'rejoin' then
    if item.status <> 'matched' or entry.opt_state <> 'joined' or entry.pool_state <> 'paused'
      or not entry.share_consent or not sc_round_internal.eligible_member(item.circle_id,actor)
      or entry.snapshot ? 'redacted' or exists(select 1 from public.match_members mm
        where mm.round_id = item.id and mm.user_id = actor and mm.released_at is null) then
      raise exception 'state_conflict';
    end if;
    update public.round_entries set pool_state = 'eligible',waitlist_reason = null,
      version = version + 1,updated_at = at_time where round_id = item.id and user_id = actor returning * into entry;
  end if;
  return sc_round_internal.entry_json(entry);
end;
$$;

create function sc_round_internal.match_action(item public.matches, item_round public.rounds, actor uuid,
  operation text, body jsonb, at_time timestamptz) returns jsonb
language plpgsql set search_path = '' as $$
declare
  expected integer := (body->>'expectedVersion')::integer;
  final_plan public.proposals;
  venue public.venues;
  answer_value text := body->>'answer';
  vote public.meeting_reports;
  response_value text := body->>'response';
  actor_response text;
  start_time timestamptz;
  next_state text;
begin
  if operation = 'messages' then
    return sc_round_internal.send_message(item,item_round.circle_id,actor,body,at_time);
  end if;

  if operation = 'cancel' then
    if item.status in ('closed_declined','closed_expired','closed_cancelled','completed','closed_unconfirmed') then
      return sc_round_internal.match_json(item);
    end if;
    if expected is distinct from item.version or
      (body->>'expectedProposalVersion')::integer is distinct from item.current_version
      then raise exception 'stale_version'; end if;
    if item.status not in ('offered','planning','scheduled') then raise exception 'state_conflict'; end if;
    return sc_round_internal.match_json(sc_round_internal.end_match(item,'closed_cancelled',null,at_time));
  end if;

  if operation = 'respond' then
    if body->>'expectedStatus' is distinct from 'offered' or response_value is null or response_value not in ('accept','decline')
      then raise exception 'invalid_input'; end if;
    if expected is distinct from item.version then raise exception 'stale_version'; end if;
    if item.status <> 'offered' or at_time >= item.response_deadline then raise exception 'state_conflict'; end if;
    select mm.response into actor_response from public.match_members mm where mm.match_id = item.id and mm.user_id = actor;
    if response_value = 'accept' and actor_response = 'accepted' then return sc_round_internal.match_json(item); end if;
    update public.match_members set response = case when response_value = 'accept' then 'accepted' else 'declined' end,
      responded_at = at_time,updated_at = at_time where match_id = item.id and user_id = actor;
    if response_value = 'decline' then
      item := sc_round_internal.end_match(item,'closed_declined',null,at_time);
    elsif (select count(*) from public.match_members mm where mm.match_id = item.id and mm.response = 'accepted') = 2 then
      item := sc_round_internal.initial_proposal(item,at_time);
    else
      update public.matches set version = version + 1,updated_at = at_time where id = item.id returning * into item;
    end if;
    return sc_round_internal.match_json(item);
  end if;

  if operation = 'proposals' then
    if item.current_version is distinct from expected then raise exception 'stale_version'; end if;
    if item.status not in ('planning','scheduled') or not exists(select 1 from public.match_members mm
      where mm.match_id = item.id and mm.user_id = actor and mm.response = 'accepted') then
      raise exception 'state_conflict';
    end if;
    start_time := (body->>'slotStart')::timestamptz;
    select v.* into venue from sc_round_internal.same_day_options(item,at_time) s
    join public.venues v on v.id = s.venue_id
    where s.start_at = start_time and s.venue_id = (body->>'venueId')::uuid;
    if not found then raise exception 'invalid_input'; end if;
    return sc_round_internal.match_json(sc_round_internal.new_proposal(item,venue,start_time,actor,null,at_time));
  end if;

  if operation = 'approve' then
    if expected is distinct from item.current_version then raise exception 'stale_version'; end if;
    if item.status = 'scheduled' and exists(select 1 from public.plan_approvals a where a.match_id = item.id
      and a.proposal_version = expected and a.user_id = actor) then return sc_round_internal.match_json(item); end if;
    select * into final_plan from public.proposals p where p.match_id = item.id and p.version = expected;
    if item.status <> 'planning' or final_plan.match_id is null
      or at_time >= item.planning_deadline or at_time >= final_plan.start_at
      or not exists(select 1 from public.match_members mm where mm.match_id = item.id and mm.user_id = actor
        and mm.response = 'accepted')
      or not exists(select 1 from public.venues v where v.id = final_plan.venue_id and v.active
        and sc_round_internal.venue_snapshot(v) - 'checkedAt' = final_plan.venue_snapshot - 'checkedAt') then
      raise exception 'state_conflict';
    end if;
    insert into public.plan_approvals(match_id,proposal_version,user_id,approved_at,created_at)
    values(item.id,expected,actor,at_time,at_time) on conflict do nothing;
    if found then
      if (select count(*) from public.plan_approvals a where a.match_id = item.id and a.proposal_version = expected
        and a.user_id in (item.a,item.b)) = 2 then
        update public.matches set status = 'scheduled',scheduled_version = current_version,
          version = version + 1,updated_at = at_time where id = item.id returning * into item;
      else
        update public.matches set version = version + 1,updated_at = at_time where id = item.id returning * into item;
      end if;
    end if;
    return sc_round_internal.match_json(item);
  end if;

  if operation = 'completion' then
    if answer_value is null or answer_value not in ('met','did_not_meet') then raise exception 'invalid_input'; end if;
    if expected is distinct from item.scheduled_version then raise exception 'stale_version'; end if;
    select * into vote from public.meeting_reports r where r.match_id = item.id and r.user_id = actor;
    if found then
      if vote.answer = answer_value and vote.proposal_version = expected then return sc_round_internal.match_json(item); end if;
      raise exception 'state_conflict';
    end if;
    select * into final_plan from public.proposals p where p.match_id = item.id and p.version = expected;
    if item.status not in ('scheduled','completion_pending','completion_disputed') or final_plan.match_id is null
      or at_time < final_plan.end_at then raise exception 'state_conflict'; end if;
    insert into public.meeting_reports(match_id,user_id,proposal_version,answer,submitted_at,created_at)
    values(item.id,actor,expected,answer_value,at_time,at_time);
    if item.status = 'completion_disputed' or answer_value = 'did_not_meet' then
      next_state := 'completion_disputed';
    elsif (select count(*) from public.meeting_reports r where r.match_id = item.id and r.proposal_version = expected
      and r.answer = 'met') = 2 then
      next_state := 'completed';
    else
      next_state := 'completion_pending';
    end if;
    if next_state in ('completed','completion_disputed') then
      perform sc_round_internal.finish_entries(item,at_time);
    end if;
    update public.matches set status = next_state,version = version + 1,updated_at = at_time
    where id = item.id returning * into item;
    return sc_round_internal.match_json(item);
  end if;

  if operation = 'close-unconfirmed' then
    if expected is distinct from item.version then raise exception 'stale_version'; end if;
    if item.status = 'closed_unconfirmed' then return sc_round_internal.match_json(item); end if;
    select * into final_plan from public.proposals p where p.match_id = item.id and p.version = item.scheduled_version;
    if item.status not in ('scheduled','completion_pending','completion_disputed') or final_plan.match_id is null
      or at_time < final_plan.end_at + interval '48 hours' then raise exception 'state_conflict'; end if;
    perform sc_round_internal.finish_entries(item,at_time);
    update public.matches set status = 'closed_unconfirmed',version = version + 1,updated_at = at_time
    where id = item.id returning * into item;
    perform sc_round_internal.audit(item_round.circle_id,item.id,'match_close_unconfirmed',
      jsonb_build_object('status',item.status,'version',item.version));
    return sc_round_internal.match_json(item);
  end if;
  raise exception 'not_found';
end;
$$;

create or replace function public.sc_cancel_member(p_circle uuid, p_user uuid, p_other uuid default null)
returns void language plpgsql set search_path = '' as $$
declare
  item public.matches;
  at_time timestamptz;
begin
  perform sc_round_internal.lock_circle(p_circle);
  at_time := clock_timestamp();
  for item in select m.* from public.matches m join public.rounds r on r.id = m.round_id
    where r.circle_id = p_circle and p_user in (m.a,m.b) and (p_other is null or p_other in (m.a,m.b))
      and m.status in ('offered','planning','scheduled') order by m.id for update of m loop
    perform sc_round_internal.end_match(item,'closed_cancelled',null,at_time);
  end loop;

  if p_other is null then
    update public.round_entries e set opt_state = 'withdrawn',share_consent = false,
      pool_state = case when e.pool_state = 'finished' then 'finished' else 'paused' end,
      waitlist_reason = null,version = e.version + 1,updated_at = at_time
    from public.rounds r where r.id = e.round_id and r.circle_id = p_circle and r.status <> 'closed'
      and e.user_id = p_user and e.opt_state <> 'withdrawn';
  else
    update public.match_briefs b set input_snapshot = '{"schemaVersion":1,"redacted":true}',
      status = 'redacted',origin = 'template',result = null,lease_until = null,updated_at = at_time
    from public.matches m join public.rounds r on r.id = m.round_id
    where m.id = b.match_id and r.circle_id = p_circle and m.a = least(p_user,p_other) and m.b = greatest(p_user,p_other);
  end if;
end;
$$;

create or replace function public.sc_redact_member(p_user uuid, p_evidence uuid, p_scope text) returns void
language plpgsql set search_path = '' as $$
declare
  at_time timestamptz := clock_timestamp();
  target public.match_briefs;
  updated_payload jsonb;
  excerpt_prefix text := 'excerpt:' || p_evidence || ':%';
begin
  if p_scope = 'card' then
    update public.round_entries set snapshot = '{"schema_version":1,"redacted":true}',updated_at = at_time
    where user_id = p_user;
    update public.round_runs rr set replay_input = null
    where rr.replay_input::text like '%' || p_user::text || '%';
    update public.matches m set context_snapshot = '{"schema_version":1,"redacted":true}'
    where exists(select 1 from jsonb_array_elements(m.context_snapshot#>'{context,people}') person
      where person->>'userId' = p_user::text);
  elsif p_scope = 'pair' then
    update public.round_entries set snapshot = snapshot || '{"pairEvidenceConsent":false,"evidence":[]}',updated_at = at_time
    where user_id = p_user and not snapshot ? 'redacted';
  elsif p_scope = 'evidence' then
    update public.round_entries e set snapshot = jsonb_set(e.snapshot,'{evidence}',coalesce((
      select jsonb_agg(s.value order by s.ord) from jsonb_array_elements(e.snapshot->'evidence') with ordinality s(value,ord)
      where s.value->>'id' not like excerpt_prefix),'[]'::jsonb)),updated_at = at_time
    where e.user_id = p_user and exists(select 1 from jsonb_array_elements(e.snapshot->'evidence') s where s->>'id' like excerpt_prefix);
  elsif p_scope = 'ai' then
    update public.round_entries set snapshot = jsonb_set(snapshot,'{aiConsent}','false'),updated_at = at_time
    where user_id = p_user and not snapshot ? 'redacted';
  else
    raise exception 'invalid_input';
  end if;

  for target in select b.* from public.match_briefs b join public.matches m on m.id = b.match_id
    where p_user in (m.a,m.b) and not b.input_snapshot ? 'redacted'
      and (p_scope <> 'evidence' or b.input_snapshot::text like '%excerpt:' || p_evidence || ':%')
    order by b.match_id for update of b loop
    if p_scope = 'card' then
      updated_payload := '{"schemaVersion":1,"redacted":true}';
    else
      select jsonb_set(target.input_snapshot,'{creators}',jsonb_agg(
        case when c.value->>'userId' <> p_user::text then c.value
          when p_scope = 'ai' then c.value || '{"aiConsent":false}'
          when p_scope = 'pair' then jsonb_set(c.value,'{evidence}',coalesce((
            select jsonb_agg(s.value order by s.ord) from jsonb_array_elements(c.value->'evidence') with ordinality s(value,ord)
            where s.value->>'kind' = 'profile_field'),'[]'::jsonb))
          else jsonb_set(c.value,'{evidence}',coalesce((
            select jsonb_agg(s.value order by s.ord) from jsonb_array_elements(c.value->'evidence') with ordinality s(value,ord)
            where s.value->>'id' not like excerpt_prefix),'[]'::jsonb))
        end order by c.ord)) into updated_payload
      from jsonb_array_elements(target.input_snapshot->'creators') with ordinality c(value,ord);
    end if;
    update public.match_briefs set input_snapshot = updated_payload,
      input_hash = sc_round_internal.hash(updated_payload || jsonb_build_object('matchId',target.match_id)),
      status = case when p_scope = 'card' then 'redacted' else 'idle' end,
      origin = 'template',result = null,lease_until = null,error_code = null,updated_at = at_time
    where match_id = target.match_id;
  end loop;
end;
$$;

create function sc_round_internal.redact_deleted_card() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.deleted_at is null and new.deleted_at is not null then
    perform public.sc_redact_member(new.user_id,null,'card');
  end if;
  return new;
end;
$$;
create trigger creator_cards_redact_round_sources after update of deleted_at on public.creator_cards
  for each row execute function sc_round_internal.redact_deleted_card();

create function public.sc_round_circle_projection(p_circle uuid, p_user uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'activeRound',(select sc_round_internal.round_json(r) from public.rounds r where r.circle_id = p_circle and r.status <> 'closed'),
    'activeRoundId',(select r.id from public.rounds r where r.circle_id = p_circle and r.status <> 'closed'),
    'activeMatchId',(select m.id from public.matches m join public.rounds r on r.id = m.round_id
      join public.match_members mm on mm.match_id = m.id and mm.user_id = p_user and mm.released_at is null
      where r.circle_id = p_circle and r.status <> 'closed' and not sc_round_internal.blocked(p_circle,m.a,m.b)
        and m.status in ('offered','planning','scheduled','completion_pending','completion_disputed')),
    'completedMeetings',(select count(*) from public.matches m join public.rounds r on r.id = m.round_id
      where r.circle_id = p_circle and m.status = 'completed' and p_user in (m.a,m.b)))
$$;

create or replace function public.sc_member_round_details(p_circle uuid) returns jsonb
language sql stable set search_path = '' as $$
  select public.sc_round_circle_projection(p_circle,auth.uid()) || jsonb_build_object(
    'currentRound',(select sc_round_internal.round_json(r) from public.rounds r where r.circle_id = p_circle and r.status <> 'closed'),
    'rounds',coalesce((select jsonb_agg(sc_round_internal.round_json(r) order by r.starts_at desc,r.id)
      from (select * from public.rounds i where i.circle_id = p_circle order by i.starts_at desc,i.id limit 100) r),'[]'::jsonb),
    'venues',sc_round_internal.venues_json(p_circle,true),
    'runs',coalesce((select jsonb_agg(sc_round_internal.run_json(rr) || jsonb_build_object('roundId',rr.round_id,'result',rr.result)
      order by rr.created_at desc,rr.id) from (select rr.* from public.round_runs rr join public.rounds r on r.id = rr.round_id
      where r.circle_id = p_circle order by rr.created_at desc,rr.id limit 100) rr),'[]'::jsonb),
    'unresolvedMatchIds',coalesce((select jsonb_agg(m.id order by m.id) from public.matches m
      join public.rounds r on r.id = m.round_id where r.circle_id = p_circle
      and m.status in ('scheduled','completion_pending','completion_disputed')),'[]'::jsonb))
  where sc_round_internal.curator(p_circle,auth.uid())
$$;

create function public.sc_round(p_method text, p_path text[], p_body jsonb, p_request_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  curator_route boolean := p_path[1] = 'curator';
  lane text := case when curator_route then p_path[2] else p_path[1] end;
  target_text text := case when curator_route then p_path[3] else p_path[2] end;
  operation text := case when curator_route then p_path[4] else p_path[3] end;
  mutating boolean := p_method <> 'GET' and operation is distinct from 'preview';
  target uuid;
  circle uuid;
  item public.rounds;
  item_match public.matches;
  venue public.venues;
  body jsonb := coalesce(p_body,'{}'::jsonb);
  member_access boolean;
  curator_access boolean;
  at_time timestamptz;
begin
  if actor is null then raise exception 'unauthenticated'; end if;
  if coalesce(cardinality(p_path),0) not between 1 and 4 or jsonb_typeof(body) <> 'object'
    or p_method is null or p_method not in ('GET','POST','PUT') then raise exception 'invalid_input'; end if;
  if target_text is not null then target := target_text::uuid; end if;

  if lane = 'matches' and not curator_route and target is null and p_method = 'GET' and cardinality(p_path) = 1 then
    return jsonb_build_object('matches',coalesce((select jsonb_agg(sc_round_internal.match_json(m)
      order by m.created_at desc,m.id) from public.matches m join public.rounds r on r.id = m.round_id
      join public.match_members mm on mm.match_id = m.id and mm.user_id = actor
      where sc_round_internal.admitted(r.circle_id,actor) and not sc_round_internal.blocked(r.circle_id,m.a,m.b)),'[]'::jsonb));
  end if;

  if curator_route and lane in ('rounds','venues') and target is null and cardinality(p_path) = 2 then
    if p_method = 'POST' then
      circle := (body->>'circleId')::uuid;
      if circle is null or not sc_round_internal.curator(circle,actor) then raise exception 'forbidden'; end if;
      perform sc_round_internal.lock_circle(circle);
      if not sc_round_internal.curator(circle,actor) then raise exception 'forbidden'; end if;
      at_time := clock_timestamp();
      if lane = 'venues' then return sc_round_internal.save_venue(circle,null,body,at_time); end if;
      return sc_round_internal.create_round(circle,body,at_time);
    end if;
    if p_method = 'GET' then
      if public.sc_member_curator_circle(actor) is null then raise exception 'forbidden'; end if;
      if lane = 'venues' then
        return jsonb_build_object('venues',coalesce((select jsonb_agg(sc_round_internal.venue_json(v) order by lower(v.name),v.id)
          from (select v.* from public.venues v where sc_round_internal.curator(v.circle_id,actor)
          order by lower(v.name),v.id limit 200) v),'[]'::jsonb));
      end if;
      return jsonb_build_object('rounds',coalesce((select jsonb_agg(sc_round_internal.round_json(r) order by r.starts_at desc,r.id)
        from (select r.* from public.rounds r where sc_round_internal.curator(r.circle_id,actor)
        order by r.starts_at desc,r.id limit 100) r),'[]'::jsonb));
    end if;
  end if;

  if target is null then raise exception 'not_found'; end if;
  if lane = 'venues' and curator_route then
    select v.circle_id into circle from public.venues v where v.id = target;
  elsif lane = 'rounds' then
    select r.circle_id into circle from public.rounds r where r.id = target;
  elsif lane = 'matches' then
    select r.circle_id into circle from public.matches m join public.rounds r on r.id = m.round_id where m.id = target;
  end if;
  if circle is null then raise exception 'not_found'; end if;

  -- Verify scope before taking any workflow lock, then recheck under that lock.
  if curator_route then
    if not sc_round_internal.curator(circle,actor) then raise exception 'not_found'; end if;
  elsif lane = 'matches' then
    if not (sc_round_internal.admitted(circle,actor) and exists(select 1 from public.matches m
      where m.id = target and actor in (m.a,m.b))) and not (p_method = 'GET' and sc_round_internal.curator(circle,actor))
      then raise exception 'not_found'; end if;
  elsif not sc_round_internal.admitted(circle,actor) then
    raise exception 'not_found';
  end if;
  if mutating then perform sc_round_internal.lock_circle(circle); end if;
  at_time := clock_timestamp();

  if lane = 'venues' then
    if not sc_round_internal.curator(circle,actor) then raise exception 'not_found'; end if;
    if p_method = 'PUT' and operation is null then return sc_round_internal.save_venue(circle,target,body,at_time); end if;
    if p_method = 'GET' and operation is null then
      select * into venue from public.venues v where v.id = target;
      return sc_round_internal.venue_json(venue);
    end if;
  elsif lane = 'rounds' then
    select * into item from public.rounds r where r.id = target;
    if not found then raise exception 'not_found'; end if;
    if curator_route then
      if not sc_round_internal.curator(circle,actor) then raise exception 'not_found'; end if;
      if p_method = 'GET' and operation is null then
        perform sc_round_internal.audit(circle,item.id,'curator_round_read','{}');
        return sc_round_internal.read_curator_round(item);
      end if;
      if p_method = 'POST' and operation = 'preview' then
        return sc_round_internal.preview(item,at_time);
      end if;
      if p_method = 'POST' and operation = 'run' then
        return sc_round_internal.run(item,body->>'kind',p_request_id,at_time);
      end if;
    else
      if not sc_round_internal.admitted(circle,actor) then raise exception 'not_found'; end if;
      if p_method = 'GET' and operation is null then return sc_round_internal.read_round(item,actor); end if;
      if p_method = 'PUT' and operation = 'entry' then return sc_round_internal.save_entry(item,actor,body,at_time); end if;
      if p_method = 'POST' and operation in ('withdraw','rejoin') then
        return sc_round_internal.entry_action(item,actor,operation,body,at_time);
      end if;
    end if;
  elsif lane = 'matches' then
    if mutating then
      select * into item_match from public.matches m where m.id = target for update;
    else
      select * into item_match from public.matches m where m.id = target;
    end if;
    if not found then raise exception 'not_found'; end if;
    select * into item from public.rounds r where r.id = item_match.round_id;
    member_access := actor in (item_match.a,item_match.b) and sc_round_internal.admitted(circle,actor);
    curator_access := sc_round_internal.curator(circle,actor) and (curator_route or not member_access);
    if (curator_route and not curator_access) or (not member_access and not curator_access) then raise exception 'not_found'; end if;
    if not curator_access and sc_round_internal.blocked(circle,item_match.a,item_match.b) then raise exception 'not_found'; end if;

    if p_method = 'GET' and (operation is null or operation = 'messages') then
      if curator_access then
        perform sc_round_internal.audit(circle,item_match.id,case when operation = 'messages'
          then 'curator_messages_read' else 'curator_match_read' end,'{}');
      end if;
      if operation = 'messages' then
        return sc_round_internal.read_messages(item_match,circle,actor,body,curator_access,at_time);
      end if;
      return sc_round_internal.read_match(item_match,item,actor,curator_access,at_time);
    end if;
    if p_method = 'POST' and curator_route and operation = 'close-unconfirmed' then
      return sc_round_internal.match_action(item_match,item,actor,operation,body,at_time);
    end if;
    if p_method = 'POST' and not curator_route and member_access
      and operation in ('respond','proposals','approve','cancel','messages','completion') then
      if operation not in ('cancel','completion') and
        (not sc_round_internal.eligible_member(circle,item_match.a) or not sc_round_internal.eligible_member(circle,item_match.b))
        then raise exception 'state_conflict'; end if;
      return sc_round_internal.match_action(item_match,item,actor,operation,body,at_time);
    end if;
  end if;
  raise exception 'not_found';
exception
  when invalid_text_representation or invalid_datetime_format or datetime_field_overflow
    or numeric_value_out_of_range or check_violation or not_null_violation then
    raise exception 'invalid_input';
end;
$$;

create function public.sc_round(p_method text, p_path text[], p_body jsonb) returns jsonb
language sql security definer set search_path = '' as $$
  select public.sc_round(p_method,p_path,p_body,nullif(current_setting('stanconnect.request_id',true),'')::uuid)
$$;

revoke all on all functions in schema sc_round_internal from public, anon, authenticated, service_role;
revoke all on function public.sc_round(text,text[],jsonb,uuid), public.sc_round(text,text[],jsonb),
  public.sc_cancel_member(uuid,uuid,uuid), public.sc_redact_member(uuid,uuid,text),
  public.sc_round_circle_projection(uuid,uuid), public.sc_member_round_details(uuid)
  from public, anon, authenticated, service_role;
