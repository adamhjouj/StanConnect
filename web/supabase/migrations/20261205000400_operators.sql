-- Operator functions are service-role only. Dry runs acquire the same locks and
-- validate the same preconditions as apply. Output contains IDs and counts.
create or replace function public.sc_operator_bootstrap(
  p_circle uuid, p_founders uuid[], p_apply boolean default false
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  verified integer;
  member_count integer;
  role_count integer;
begin
  perform pg_advisory_xact_lock(hashtextextended('stanconnect:circle-bootstrap',0));
  if p_circle is null or cardinality(p_founders) is distinct from 3 or
     (select count(distinct id) from unnest(p_founders) f(id)) <> 3 then
    raise exception 'sc_operator_three_founders_required';
  end if;
  if exists (select 1 from public.circles where id <> p_circle or is_demo or not active) then
    raise exception 'sc_operator_circle_mismatch';
  end if;
  perform 1 from public.circles where id=p_circle for update;
  select count(*) into verified from auth.users u
  join public.creator_settings s on s.user_id=u.id
  join public.creator_cards c on c.user_id=u.id
  where u.id=any(p_founders) and u.email_confirmed_at is not null and u.email is not null
    and u.deleted_at is null and not coalesce(u.is_anonymous,false)
    and (u.banned_until is null or u.banned_until<=now())
    and s.profile_complete and c.card_share and c.deleted_at is null;
  if verified <> 3 then raise exception 'sc_operator_verified_complete_profiles_required'; end if;
  if exists (select 1 from public.memberships where circle_id=p_circle and user_id=any(p_founders)
      and (status <> 'admitted' or path <> 'founding')) or
     exists (select 1 from public.curator_roles where circle_id=p_circle and user_id<>all(p_founders))
  then raise exception 'sc_operator_existing_membership_conflict'; end if;
  select count(*) into role_count from public.curator_roles where circle_id=p_circle and user_id=any(p_founders);
  select count(*) into member_count from public.memberships where circle_id=p_circle and user_id=any(p_founders);
  if p_apply then
    insert into public.circles(id,name,city,timezone,cadence_days,active,is_demo)
    values (p_circle,'Toronto creator circle','Toronto','America/Toronto',7,true,false)
    on conflict(id) do nothing;
    insert into public.memberships(circle_id,user_id,path,status,invite_allowance,admitted_at)
    select p_circle,id,'founding','admitted',2,now() from unnest(p_founders) f(id) on conflict do nothing;
    insert into public.curator_roles(circle_id,user_id)
    select p_circle,id from unnest(p_founders) f(id) on conflict do nothing;
  end if;
  return jsonb_build_object('circleId',p_circle,'applied',p_apply,'verifiedFounders',verified,
    'foundingMembershipsToCreate',3-member_count,'rolesToGrant',3-role_count);
end;
$$;
revoke all on function public.sc_operator_bootstrap(uuid,uuid[],boolean) from public, anon, authenticated;
grant execute on function public.sc_operator_bootstrap(uuid,uuid[],boolean) to service_role;

-- This fixture will only run on an empty or exclusively synthetic Auth project.
create or replace function public.sc_operator_demo(p_phase text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  c constant uuid := '20000000-0000-4000-8000-000000000001';
  v constant uuid := '30000000-0000-4000-8000-000000000001';
  n integer;
  ids uuid[];
begin
  perform pg_advisory_xact_lock(hashtextextended('stanconnect:circle-bootstrap',0));
  select array_agg(('10000000-0000-4000-8000-' || lpad(i::text,12,'0'))::uuid order by i)
    into ids from generate_series(1,8) i;
  if p_phase not in ('inspect','circle','provision') or p_phase is null or
     exists (select 1 from public.circles where id<>c or not is_demo) or
     exists (select 1 from auth.users u where u.email is distinct from
       ('creator' || array_position(ids,u.id)::text || '@example.test') or u.id<>all(ids))
  then raise exception 'sc_operator_demo_isolation_required'; end if;
  select count(*) into n from auth.users;
  if p_phase <> 'inspect' then
    insert into public.circles(id,name,city,timezone,cadence_days,active,is_demo)
      values(c,'Toronto creator circle','Toronto','America/Toronto',7,true,true)
      on conflict(id) do nothing;
  end if;
  if p_phase = 'provision' then
    if (select count(*) from public.creator_settings where user_id=any(ids) and profile_complete) <> 8 then
      raise exception 'sc_operator_demo_verified_profiles_required';
    end if;
    insert into public.memberships(circle_id,user_id,path,status,invite_allowance,admitted_at)
      select c,id,'founding','admitted',2,now() from unnest(ids[3:8]) id on conflict do nothing;
    insert into public.curator_roles(circle_id,user_id) values(c,ids[8]) on conflict do nothing;
    insert into public.venues(id,circle_id,name,address,city,source_url,checked_at,active)
      values(v,c,'Synthetic test cafe','Fictional address for testing','Toronto','https://example.test/fixture-cafe',now(),true)
      on conflict(id) do nothing;
  end if;
  return jsonb_build_object('projectType','Synthetic test data','circleId',c,'venueId',v,
    'existingFixtureUsers',n,'expectedFixtureUsers',8,'phase',p_phase);
end;
$$;
revoke all on function public.sc_operator_demo(text) from public, anon, authenticated;
grant execute on function public.sc_operator_demo(text) to service_role;

create or replace function public.sc_operator_maintain(
  p_circle uuid, p_user uuid default null, p_apply boolean default false
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  cutoff30 timestamptz := now()-interval '30 days';
  cutoff90 timestamptz := now()-interval '90 days';
  archived uuid[];
  archived_matches uuid[];
  target_matches uuid[];
  messages uuid[];
  snapshots integer;
  receipts integer;
  audit_rows integer;
  report_rows integer;
  forgotten_email text;
begin
  perform 1 from public.circles where id=p_circle for update;
  if not found then raise exception 'sc_operator_circle_mismatch'; end if;
  if p_user is not null then
    if not exists(select 1 from public.creator_cards where user_id=p_user) or
       exists(select 1 from public.memberships where user_id=p_user and circle_id<>p_circle) or
       exists(select 1 from public.curator_roles where user_id=p_user)
      then raise exception 'sc_operator_review_user_scope_or_curator_role'; end if;
    select lower(email) into forgotten_email from auth.users where id=p_user;
  end if;
  select coalesce(array_agg(id),'{}') into archived from public.rounds
    where circle_id=p_circle and status='closed' and ends_at<cutoff90 and p_user is null;
  select coalesce(array_agg(id),'{}') into archived_matches from public.matches where round_id=any(archived);
  select coalesce(array_agg(m.id),'{}') into target_matches from public.matches m
    join public.rounds r on r.id=m.round_id where r.circle_id=p_circle and
      ((p_user is null and m.created_at<cutoff30) or p_user in(m.a,m.b));
  select coalesce(array_agg(msg.id),'{}') into messages from public.match_messages msg
    join public.matches m on m.id=msg.match_id join public.rounds r on r.id=m.round_id
    where r.circle_id=p_circle and ((p_user is null and msg.created_at<cutoff30)
      or msg.author_id=p_user or msg.match_id=any(archived_matches));
  select count(*) into snapshots from public.round_entries e join public.rounds r on r.id=e.round_id
    where r.circle_id=p_circle and (e.user_id=p_user or (p_user is null and e.created_at<cutoff30))
      and e.snapshot <> '{"schema_version":1,"redacted":true}'::jsonb;
  select count(*) into receipts from public.mutation_receipts
    where (actor_id=p_user or (p_user is null and created_at<cutoff30 and not exists
      (select 1 from public.memberships ms where ms.circle_id<>p_circle and ms.user_id=actor_id)));
  select count(*) into audit_rows from public.audit_events where circle_id=p_circle and p_user is null and created_at<cutoff90;
  select count(*) into report_rows from public.safety_reports where circle_id=p_circle and p_user is null and created_at<cutoff90 and status='resolved';
  if p_apply then
    if p_user is not null then
      perform public.sc_cancel_member(p_circle,p_user,null);
      update public.memberships set status='withdrawn',public_reason=null,version=version+1
        where circle_id=p_circle and user_id=p_user and status<>'withdrawn';
      update public.invites set status='revoked',close_reason='sponsor_ineligible'
        where circle_id=p_circle and status='issued' and (sponsor_id=p_user or recipient_email_normalized=forgotten_email);
      update public.invites set recipient_email_normalized='redacted',sponsor_attribution_consent=false
        where circle_id=p_circle and (recipient_id=p_user or recipient_email_normalized=forgotten_email);
      update public.known_connections set status='withdrawn',a_attribution_consent=false,b_attribution_consent=false,
        version=version+1 where circle_id=p_circle and p_user in (a,b) and status<>'withdrawn';
      update public.sponsorships set sponsor_attribution_consent=false,recipient_attribution_consent=false
        where circle_id=p_circle and p_user in (sponsor_id,recipient_id);
      delete from public.creator_summaries where user_id=p_user;
      delete from public.content_evidence where owner_id=p_user;
      delete from public.applications where circle_id=p_circle and user_id=p_user;
      update public.creator_cards set display_name='',bio='',links='[]',niche_tags='{}',format_tags='{}',
        strength_tags='{}',need_tags='{}',stage=null,card_share=false,deleted_at=now(),version=version+1
        where user_id=p_user and deleted_at is null;
      update public.creator_settings set profile_complete=false,ai_consent=false,pair_evidence_consent=false,
        travel_note=null,follower_count=null,follower_reported_at=null where user_id=p_user;
      update public.safety_reports set note='Redacted',resolution_note=null where reporter_id=p_user and circle_id=p_circle;
      update public.matches m set context_snapshot='{"schema_version":1,"redacted":true}'
        from public.rounds r where m.round_id=r.id and r.circle_id=p_circle and m.context_snapshot::text like '%'||p_user::text||'%';
    end if;
    delete from public.match_messages where id=any(messages);
    update public.match_briefs set input_snapshot='{"schemaVersion":1,"redacted":true}',result=null,
      lease_until=null,status='redacted',updated_at=now() where match_id=any(target_matches);
    update public.round_entries e set snapshot='{"schema_version":1,"redacted":true}'
      from public.rounds r where e.round_id=r.id and r.circle_id=p_circle and
      (e.user_id=p_user or (p_user is null and e.created_at<cutoff30));
    update public.round_runs rr set result=jsonb_build_object('redacted',true)
      from public.rounds r where r.id=rr.round_id and r.circle_id=p_circle and
      ((p_user is null and rr.created_at<cutoff30) or rr.result::text like '%'||p_user::text||'%');
    delete from public.mutation_receipts where actor_id=p_user or
      (p_user is null and created_at<cutoff30 and not exists
        (select 1 from public.memberships ms where ms.circle_id<>p_circle and ms.user_id=actor_id));
    delete from public.audit_events where circle_id=p_circle and p_user is null and created_at<cutoff90;
    delete from public.safety_reports where circle_id=p_circle and p_user is null and created_at<cutoff90 and status='resolved';
    update public.safety_reports set match_id=null where match_id=any(archived_matches);
    delete from public.meeting_reports where match_id=any(archived_matches);
    delete from public.plan_approvals where match_id=any(archived_matches);
    update public.matches set status='closed_cancelled',scheduled_version=null
      where id=any(archived_matches) and scheduled_version is not null;
    delete from public.proposals where match_id=any(archived_matches);
    delete from public.match_briefs where match_id=any(archived_matches);
    delete from public.match_members where match_id=any(archived_matches);
    delete from public.matches where id=any(archived_matches);
    delete from public.round_entries where round_id=any(archived);
    delete from public.round_runs where round_id=any(archived);
    delete from public.rounds where id=any(archived);
  end if;
  return jsonb_build_object('circleId',p_circle,'applied',p_apply,'userId',p_user,
    'targetMessages',cardinality(messages),'targetEntrySnapshots',snapshots,
    'targetMatchSnapshots',cardinality(target_matches),'targetReceipts',receipts,
    'targetClosedRounds',cardinality(archived),'targetAuditEvents',audit_rows,'targetResolvedReports',report_rows);
end;
$$;
revoke all on function public.sc_operator_maintain(uuid,uuid,boolean) from public, anon, authenticated;
grant execute on function public.sc_operator_maintain(uuid,uuid,boolean) to service_role;
