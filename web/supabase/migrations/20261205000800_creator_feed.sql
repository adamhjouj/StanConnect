begin;

create table public.creator_group_follows (
  circle_id uuid not null,
  user_id uuid not null,
  handle text not null check (handle ~ '^[a-z0-9._]{1,30}$'),
  primary key (circle_id, user_id, handle),
  foreign key (circle_id, user_id) references public.memberships(circle_id, user_id) on delete cascade
);
create index creator_group_follows_handle on public.creator_group_follows (circle_id, handle);
alter table public.creator_group_follows enable row level security;
revoke all on public.creator_group_follows from public, anon, authenticated, service_role;

create function sc_instagram_private.follow_placement_inspirations() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.creator_group_follows (circle_id, user_id, handle)
    select new.circle_id, new.user_id, handle
    from sc_instagram_private.placement_jobs j cross join lateral unnest(j.inspirations) as handle
    where (j.circle_id, j.user_id) = (new.circle_id, new.user_id) and handle <> new.inspiration_handle
    on conflict do nothing;
  return new;
end;
$$;

create trigger follow_placement_inspirations after insert on public.memberships
for each row when (new.path = 'stanley' and new.status = 'admitted')
execute function sc_instagram_private.follow_placement_inspirations();

create function public.sc_creator_feed(p_actor uuid, p_circle uuid, p_handle text default null, p_following boolean default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  admitted boolean := public.sc_member_is_admitted(p_circle, p_actor);
  home_group text;
begin
  if not admitted and not public.sc_member_is_curator(p_circle, p_actor) then raise exception 'forbidden'; end if;
  select m.inspiration_handle into home_group from public.memberships m
    where (m.circle_id, m.user_id) = (p_circle, p_actor) and m.status = 'admitted';

  if p_following is not null then
    if not admitted then raise exception 'forbidden'; end if;
    if p_handle is null or p_handle !~ '^[a-z0-9._]{1,30}$' then raise exception 'invalid_input'; end if;
    perform public.sc_member_lock_profile(p_actor);
    if not public.sc_member_is_admitted(p_circle, p_actor) then raise exception 'forbidden'; end if;
    if p_following and p_handle is distinct from home_group then
      if (select count(*) from public.creator_group_follows where (circle_id, user_id) = (p_circle, p_actor)) >= 12
        and not exists (select 1 from public.creator_group_follows
          where (circle_id, user_id, handle) = (p_circle, p_actor, p_handle))
        then raise exception 'follow_limit'; end if;
      insert into public.creator_group_follows (circle_id, user_id, handle)
        values (p_circle, p_actor, p_handle) on conflict do nothing;
    elsif not p_following then
      if p_handle = home_group then raise exception 'state_conflict'; end if;
      delete from public.creator_group_follows where (circle_id, user_id, handle) = (p_circle, p_actor, p_handle);
    end if;
  end if;

  return (
    with followed as (
      select handle from public.creator_group_follows where (circle_id, user_id) = (p_circle, p_actor)
      union select home_group where home_group is not null
    ), catalog as (
      select m.inspiration_handle as handle from public.memberships m
        where m.circle_id = p_circle and m.status = 'admitted' and m.inspiration_handle is not null
      union select f.handle from public.creator_group_follows f join public.memberships m using (circle_id, user_id)
        where f.circle_id = p_circle and m.status = 'admitted'
    )
    select jsonb_build_object(
      'homeGroup', home_group,
      'followed', array(select handle from followed order by handle),
      'discover', array(select handle from catalog where handle not in (select handle from followed) order by handle limit 24)
    )
  );
end;
$$;

revoke all on function public.sc_creator_feed(uuid, uuid, text, boolean) from public, anon, authenticated, service_role;
grant execute on function public.sc_creator_feed(uuid, uuid, text, boolean) to service_role;

create function sc_round_internal.creator_groups(circle uuid, actor uuid) returns text[]
language sql stable set search_path = '' as $$
  select array(
    select m.inspiration_handle from public.memberships m where (m.circle_id, m.user_id) = (circle, actor)
      and m.inspiration_handle is not null
    union
    select f.handle from public.creator_group_follows f where (f.circle_id, f.user_id) = (circle, actor)
  );
$$;

create or replace function sc_round_internal.graph(item public.rounds, evaluated_at timestamptz, initial boolean)
returns jsonb language sql stable set search_path = '' as $$
  with entries as materialized (
    select e.*, sc_round_internal.creator_groups(item.circle_id,e.user_id) as creator_groups,
      case when initial then sc_round_internal.entry_snapshot(e) else e.snapshot end as frozen,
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
        case when cardinality(a.creator_groups || b.creator_groups) > 0 and not a.creator_groups && b.creator_groups
          then 'creator_group' end,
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


-- The gateway authorizes the actor before this service-only query.
create function public.sc_creator_inbox(p_actor uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('matches', coalesce(jsonb_agg(sc_round_internal.match_json(m) || jsonb_build_object(
    'createdAt', m.created_at,
    'partnerName', case when sc_round_internal.eligible_member(r.circle_id, partner.user_id)
      then e.snapshot#>>'{card,displayName}' end
  ) order by m.created_at desc, m.id), '[]'::jsonb))
  from public.matches m join public.rounds r on r.id = m.round_id
  join public.match_members own on own.match_id = m.id and own.user_id = p_actor
  join public.match_members partner on partner.match_id = m.id and partner.user_id <> p_actor
  join public.round_entries e on (e.round_id, e.user_id) = (m.round_id, partner.user_id)
  where sc_round_internal.admitted(r.circle_id, p_actor) and not sc_round_internal.blocked(r.circle_id, m.a, m.b);
$$;

revoke all on function public.sc_creator_inbox(uuid) from public, anon, authenticated, service_role;
grant execute on function public.sc_creator_inbox(uuid) to service_role;

commit;
