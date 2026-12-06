-- Run against an isolated, migrated Supabase/PostgreSQL database with
-- psql -X -v ON_ERROR_STOP=1 -f supabase/tests/round_workflow.sql.
begin;
select '1..1';

create function pg_temp.check_that(condition boolean, description text) returns void
language plpgsql as $$
begin
  if condition is distinct from true then raise exception 'Failed assertion: %',description; end if;
end;
$$;

create function pg_temp.expect_error(statement text, expected text) returns void
language plpgsql as $$
begin
  execute statement;
  raise exception 'Expected % for %',expected,statement;
exception when others then
  if sqlerrm <> expected then raise; end if;
end;
$$;

create function pg_temp.creator(i integer) returns uuid language sql immutable as $$
  select ('10000000-0000-4000-8000-' || lpad(i::text,12,'0'))::uuid
$$;

create function pg_temp.venue(i integer) returns uuid language sql immutable as $$
  select ('20000000-0000-4000-8000-' || lpad(i::text,12,'0'))::uuid
$$;

create function pg_temp.actor(i integer) returns void language sql as $$
  select set_config('request.jwt.claim.sub',pg_temp.creator(i)::text,true)
$$;

create function pg_temp.join_body(first_slot timestamptz, second_slot timestamptz, alternate boolean default false)
returns jsonb language sql as $$
  select jsonb_build_object('expectedVersion',0,'shareConsent',true,'intents',array['conversation'],
    'slots',jsonb_build_array(first_slot,second_slot),
    'venueIds',case when alternate then array[pg_temp.venue(1),pg_temp.venue(2)] else array[pg_temp.venue(1)] end)
$$;

create function pg_temp.action(target uuid, actor_number integer, operation text, body jsonb, at_time timestamptz)
returns jsonb language plpgsql as $$
declare
  item public.matches;
  item_round public.rounds;
begin
  perform pg_temp.actor(actor_number);
  select * into strict item from public.matches m where m.id = target;
  select * into strict item_round from public.rounds r where r.id = item.round_id;
  return sc_round_internal.match_action(item,item_round,pg_temp.creator(actor_number),operation,body,at_time);
end;
$$;

create function pg_temp.invitation(circle uuid, sponsor integer, recipient integer) returns void language plpgsql as $$
declare
  invite uuid;
  at_time timestamptz := '2026-12-01T18:00:00Z';
  parent_id uuid := pg_temp.creator(sponsor);
  child_id uuid := pg_temp.creator(recipient);
begin
  insert into public.invites(circle_id,sponsor_id,recipient_email_normalized,token_hash,expires_at,status,
    sponsor_ack_at,sponsor_attribution_consent,recipient_id,recipient_ack_at,redeemed_at)
  values(circle,parent_id,'creator' || recipient || '@example.test',repeat('c',62) || lpad(recipient::text,2,'0'),
    at_time + interval '1 day','redeemed',at_time,true,child_id,at_time,at_time) returning id into invite;
  update public.memberships set path = 'invited',invite_id = invite where circle_id = circle and user_id = child_id;
  insert into public.sponsorships(invite_id,circle_id,sponsor_id,recipient_id,sponsor_ack_at,recipient_ack_at,
    sponsor_attribution_consent,recipient_attribution_consent)
  values(invite,circle,parent_id,child_id,at_time,at_time,true,true);
  insert into public.known_connections(circle_id,a,b,a_ack_at,b_ack_at,status,a_attribution_consent,b_attribution_consent,source_invite_id)
  values(circle,least(parent_id,child_id),greatest(parent_id,child_id),at_time,at_time,'active',true,true,invite);
end;
$$;

insert into auth.users(id,email,email_confirmed_at)
select pg_temp.creator(n),'creator' || n || '@example.test',clock_timestamp() from generate_series(1,8) n;
insert into public.circles(id,name,is_demo)
values('40000000-0000-4000-8000-000000000001','Synthetic test data',true);
insert into public.creator_cards(user_id,display_name,bio,city,niche_tags,format_tags,stage,strength_tags,need_tags,card_share)
select pg_temp.creator(n),'Test creator ' || n,'Synthetic test data','Toronto',array['technology'],array['short_demo'],
  'building',array['editing'],array['storytelling'],true from generate_series(1,8) n;
insert into public.creator_settings(user_id,ai_consent,pair_evidence_consent,profile_complete)
select pg_temp.creator(n),true,true,true from generate_series(1,8) n;
insert into public.content_evidence(id,owner_id,kind,text,pair_share)
values('30000000-0000-4000-8000-000000000001',pg_temp.creator(1),'caption',
  'I explain developer tools with short demonstrations.',true);
insert into public.memberships(circle_id,user_id,path,status,admitted_at)
select '40000000-0000-4000-8000-000000000001',pg_temp.creator(n),'founding','admitted','2026-12-01T12:00:00Z'
from generate_series(1,8) n;
insert into public.curator_roles(circle_id,user_id)
values('40000000-0000-4000-8000-000000000001',pg_temp.creator(8));
insert into public.venues(id,circle_id,name,address,city,source_url,checked_at)
select pg_temp.venue(n),'40000000-0000-4000-8000-000000000001','Synthetic cafe ' || n,
  'Synthetic test address','Toronto','https://example.test/cafe-' || n,'2026-12-01T12:00:00Z'
from generate_series(1,2) n;

do $$
declare
  circle constant uuid := '40000000-0000-4000-8000-000000000001';
  t constant timestamptz := '2026-12-05T18:00:00Z';
  s constant timestamptz := t + interval '30 minutes';
  later constant timestamptz := t + interval '120 minutes';
  item public.rounds;
  offer public.matches;
  initial_receipt jsonb;
  preview jsonb;
  a uuid := pg_temp.creator(1);
  b uuid := pg_temp.creator(2);
  c uuid := pg_temp.creator(3);
  k uuid := pg_temp.creator(8);
  result jsonb;
  first_message jsonb;
  second_message jsonb;
  first_client uuid := gen_random_uuid();
  first_request uuid := gen_random_uuid();
  join_form jsonb := pg_temp.join_body(s,later,true);
begin
  perform pg_temp.check_that(not has_function_privilege('authenticated','public.sc_round(text,text[],jsonb,uuid)','EXECUTE'),
    'The authenticated database role has access only through sc_api');
  perform pg_temp.check_that(not has_function_privilege('anon','public.sc_api(text,text[],jsonb,uuid)','EXECUTE'),
    'Anonymous cannot execute gateway');
  perform pg_temp.check_that(not exists(select from unnest(array['round_entries','matches','match_briefs','proposals',
    'plan_approvals','match_messages','meeting_reports']) name where
    has_table_privilege('authenticated','public.' || name,'SELECT,INSERT,UPDATE,DELETE')),
    'Private child tables deny all direct member access');

  insert into public.rounds(circle_id,starts_at,ends_at,opt_in_cutoff) values(circle,t,t + interval '1 day',t)
  returning * into item;
  perform sc_round_internal.save_entry(item,a,join_form,t - interval '1 second');
  perform sc_round_internal.save_entry(item,b,join_form,t - interval '1 second');
  perform pg_temp.expect_error(format('select sc_round_internal.save_entry(r,%L,%L,%L) from public.rounds r where id=%L',
    c,join_form,t,item.id),'state_conflict');

  begin
    perform public.sc_creator_feed(a,circle,'film.edits',true);
    perform public.sc_creator_feed(b,circle,'street.photo',true);
    preview := sc_round_internal.preview(item,t);
    perform pg_temp.check_that(jsonb_array_length(preview->'pairs') = 0
      and preview#>'{unmatched,0,exclusions}' @> '["creator_group"]',
      'Creators who follow different groups are excluded');
    perform public.sc_creator_feed(b,circle,'film.edits',true);
    preview := sc_round_internal.preview(item,t);
    perform pg_temp.check_that(jsonb_array_length(preview->'pairs') = 1,
      'Members can match when they follow at least one of the same groups');
    perform public.sc_creator_feed(b,circle,'film.edits',false);
    preview := sc_round_internal.preview(item,t);
    perform pg_temp.check_that(jsonb_array_length(preview->'pairs') = 0,
      'Unfollowing the only shared group removes compatibility');
    raise sqlstate 'RT001';
  exception when sqlstate 'RT001' then null;
  end;

  begin
    update public.round_entries e set venue_ids = array[pg_temp.venue(1)],stage_limits = array['emerging']
    where e.round_id = item.id and e.user_id = a;
    update public.round_entries e set intents = array['filming'],venue_ids = array[pg_temp.venue(2)],
      slots = jsonb_build_array(sc_round_internal.slot(s + interval '15 minutes'))
    where e.round_id = item.id and e.user_id = b;
    preview := sc_round_internal.preview(item,t);
    perform pg_temp.check_that(jsonb_array_length(preview->'pairs') = 0
      and preview#>'{unmatched,0,exclusions}' @> '["intent","stage","slot","venue"]',
      'Different intents, stage limits, slots and cafes each fail hard eligibility');
    raise sqlstate 'RT001';
  exception when sqlstate 'RT001' then null;
  end;

  begin
    perform pg_temp.invitation(circle,8,1);
    perform pg_temp.invitation(circle,8,2);
    preview := sc_round_internal.preview(item,t);
    perform pg_temp.check_that(preview#>>'{pairs,0,context,label}' = 'Both invited by Test creator 8','Actual shared inviter');
    perform pg_temp.check_that(preview#>>'{pairs,0,a}' = a::text and preview#>>'{pairs,0,b}' = b::text,'Canonical pair ordering');
    update public.sponsorships set sponsor_attribution_consent = false where recipient_id = a;
    perform pg_temp.check_that(sc_round_internal.preview(item,t)#>>'{pairs,0,context,label}' =
      'You both know Test creator 8','A separately consented known connection can remain visible');
    update public.known_connections e set a_attribution_consent = false where e.a = pg_temp.creator(1) or e.b = pg_temp.creator(1);
    perform pg_temp.check_that(sc_round_internal.preview(item,t)#>>'{pairs,0,context,tier}' = '2','Hidden known edge is not ranked');
    raise sqlstate 'RT001';
  exception when sqlstate 'RT001' then null;
  end;

  begin
    perform pg_temp.invitation(circle,8,1);
    perform pg_temp.invitation(circle,7,8);
    perform pg_temp.invitation(circle,7,2);
    preview := sc_round_internal.preview(item,t);
    perform pg_temp.check_that(preview#>>'{pairs,0,context,kind}' = 'invitation_path'
      and preview#>>'{pairs,0,context,arrows,0,fromUserId}' = k::text
      and preview#>>'{pairs,0,context,arrows,0,toUserId}' = a::text
      and preview#>>'{pairs,0,context,arrows,1,fromUserId}' = pg_temp.creator(7)::text
      and preview#>>'{pairs,0,context,arrows,1,toUserId}' = k::text
      and preview#>>'{pairs,0,context,arrows,2,fromUserId}' = pg_temp.creator(7)::text
      and preview#>>'{pairs,0,context,arrows,2,toUserId}' = b::text,'Truthful directed invitation path');
    raise sqlstate 'RT001';
  exception when sqlstate 'RT001' then null;
  end;

  begin
    insert into public.known_connections(circle_id,a,b,a_ack_at,b_ack_at,status,a_attribution_consent,b_attribution_consent)
    values(circle,a,b,t,t,'active',false,false);
    preview := sc_round_internal.preview(item,t);
    perform pg_temp.check_that(preview#>>'{unmatched,0,reason}' = 'no_compatible_partner'
      and preview#>>'{unmatched,0,exclusions,0}' = 'directly_known','Exclude direct known pair even with attribution hidden');
    raise sqlstate 'RT001';
  exception when sqlstate 'RT001' then null;
  end;

  begin
    insert into public.member_blocks(circle_id,blocker_id,blocked_id) values(circle,b,a);
    preview := sc_round_internal.preview(item,t);
    perform pg_temp.check_that(preview#>>'{unmatched,0,exclusions,0}' = 'blocked'
      and jsonb_array_length(preview->'pairs') = 0,'Reverse-direction block excludes pair');
    raise sqlstate 'RT001';
  exception when sqlstate 'RT001' then null;
  end;

  begin
    perform sc_round_internal.save_entry(item,c,join_form,t - interval '1 second');
    perform pg_temp.invitation(circle,8,1);
    perform pg_temp.invitation(circle,8,3);
    preview := sc_round_internal.preview(item,t);
    perform pg_temp.check_that(preview#>>'{pairs,0,b}' = c::text and preview#>>'{unmatched,0,userId}' = b::text
      and preview#>>'{unmatched,0,reason}' = 'odd_count','Trusted context breaks a score tie and yields an honest odd pool');
    perform pg_temp.actor(8);
    perform sc_round_internal.run(item,'initial',gen_random_uuid(),t);
    select * into item from public.rounds r where r.id = item.id;
    perform sc_round_internal.run(item,'expire',gen_random_uuid(),t + interval '15 minutes');
    first_request := gen_random_uuid();
    result := sc_round_internal.run(item,'close',first_request,t + interval '16 minutes');
    select * into item from public.rounds r where r.id = item.id;
    perform pg_temp.check_that(sc_round_internal.prior_unmatched(circle,b) = 1
      and sc_round_internal.prior_unmatched(circle,a) = 0
      and result = sc_round_internal.run(item,'close',first_request,t + interval '17 minutes')
      and sc_round_internal.prior_unmatched(circle,b) = 1,
      'Close adds unmatched priority once, and an expired offer still resets priority');
    raise sqlstate 'RT001';
  exception when sqlstate 'RT001' then null;
  end;

  perform pg_temp.actor(8);
  select * into item from public.rounds r where r.id = item.id;
  preview := sc_round_internal.preview(item,t);
  perform pg_temp.check_that(preview#>>'{pairs,0,context,tier}' = '2','Circle fallback contains no invented contact');
  initial_receipt := sc_round_internal.run(item,'initial',first_request,t);
  select * into item from public.rounds r where r.id = item.id;
  select * into strict offer from public.matches m where m.round_id = item.id;
  perform pg_temp.check_that(public.sc_creator_inbox(a)#>>'{matches,0,partnerName}' = 'Test creator 2'
    and public.sc_creator_inbox(c)->'matches' = '[]'::jsonb,
    'Inbox shows the eligible counterpart only to a participant');
  perform pg_temp.check_that(preview->'inputHash' = initial_receipt->'inputHash','Preview and commit match at the same timestamp');
  perform pg_temp.check_that(initial_receipt = sc_round_internal.run(item,'initial',gen_random_uuid(),t + interval '1 minute'),
    'Initial run returns original receipt even with a new key');
  perform pg_temp.check_that((select sc_round_internal.replay(r.replay_input)#>>'{pairs,0,a}' = a::text
    from public.round_runs r where r.round_id = item.id),'Committed graph replays exact pair');
  perform pg_temp.check_that(offer.response_deadline = t + interval '15 minutes' and offer.planning_deadline = t + interval '25 minutes',
    '1 pm allocation, 1:30 slot: 1:15 response and 1:25 planning');

  begin
    delete from public.match_members where match_id = offer.id and user_id = b;
    set constraints all immediate;
    raise exception 'The deferred participant constraint accepted an incomplete pair';
  exception when check_violation then null;
  end;

  perform pg_temp.actor(3);
  perform pg_temp.expect_error(format('select public.sc_api(''GET'',array[''matches'',%L],''{}'')',offer.id),'not_found');
  perform pg_temp.expect_error(format('select public.sc_api(''GET'',array[''matches'',%L,''messages''],''{}'')',offer.id),'not_found');
  perform pg_temp.actor(8);
  perform public.sc_api('GET',array['curator','matches',offer.id::text],'{}');
  perform pg_temp.check_that(exists(select 1 from public.audit_events e where e.target_id = offer.id
    and e.actor_id = k and e.action = 'curator_match_read'),'Curator troubleshooting is audited');

  begin
    perform pg_temp.check_that(jsonb_array_length(public.sc_api('GET',array['curator','rounds'],'{}')#>'{data,rounds}') = 1
      and jsonb_array_length(public.sc_api('GET',array['curator','venues'],'{}')#>'{data,venues}') = 2
      and public.sc_api('POST',array['matches',offer.id::text,'brief'],'{}',gen_random_uuid())#>>'{data,curator}' = 'true',
      'An active curator can list records and view a brief as a curator');
    update public.memberships m set status = 'suspended' where m.circle_id = circle and m.user_id = k;
    perform pg_temp.check_that(exists(select 1 from public.curator_roles r where r.circle_id = circle and r.user_id = k),
      'Suspension keeps the curator role row so restoration remains possible');
    perform pg_temp.expect_error('select public.sc_api(''GET'',array[''curator'',''rounds''],''{}'')','forbidden');
    perform pg_temp.expect_error('select public.sc_api(''GET'',array[''curator'',''venues''],''{}'')','forbidden');
    perform pg_temp.expect_error(format('select public.sc_api(''GET'',array[''curator'',''rounds'',%L],''{}'')',item.id),
      'not_found');
    perform pg_temp.expect_error(format('select public.sc_api(''POST'',array[''curator'',''rounds'',%L,''preview''],''{}'')',item.id),
      'not_found');
    perform pg_temp.expect_error(format('select public.sc_api(''GET'',array[''curator'',''venues'',%L],''{}'')',pg_temp.venue(1)),
      'not_found');
    perform pg_temp.expect_error(format('select public.sc_api(''GET'',array[''curator'',''matches'',%L],''{}'')',offer.id),
      'not_found');
    perform pg_temp.expect_error(format('select public.sc_api(''GET'',array[''matches'',%L],''{}'')',offer.id),
      'not_found');
    perform pg_temp.expect_error(format('select public.sc_api(''GET'',array[''matches'',%L,''messages''],''{}'')',offer.id),
      'not_found');
    perform pg_temp.expect_error(format('select public.sc_api(''POST'',array[''matches'',%L,''brief''],''{}'',gen_random_uuid())',offer.id),
      'not_found');
    perform pg_temp.expect_error(format('select public.sc_ai_claim(''pair'',%L,%L,''1'',''test'',''test'')',offer.id,k),
      'not_found');
    perform pg_temp.check_that(public.sc_member_round_details(circle) is null,
      'The private curator overview projection uses the same suspension policy');

    insert into public.circles(id,name,is_demo)
    values('40000000-0000-4000-8000-000000000002','Other synthetic circle',true);
    insert into public.curator_roles(circle_id,user_id) values('40000000-0000-4000-8000-000000000002',k);
    perform pg_temp.check_that(public.sc_api('GET',array['curator','rounds'],'{}')#>'{data,rounds}' = '[]'::jsonb
      and public.sc_api('GET',array['curator','venues'],'{}')#>'{data,venues}' = '[]'::jsonb,
      'An active role in a second circle cannot expose records from the suspended scope');
    raise sqlstate 'RT001';
  exception when sqlstate 'RT001' then null;
  end;

  begin
    update public.circles set active = false where id = circle;
    perform pg_temp.expect_error('select public.sc_api(''GET'',array[''curator'',''rounds''],''{}'')','forbidden');
    perform pg_temp.expect_error(format('select public.sc_api(''GET'',array[''curator'',''matches'',%L],''{}'')',offer.id),
      'not_found');
    raise sqlstate 'RT001';
  exception when sqlstate 'RT001' then null;
  end;

  perform pg_temp.actor(1);
  result := public.sc_api('GET',array['matches',offer.id::text],'{}')->'data';
  perform pg_temp.check_that(result#>>'{partner,displayName}' = 'Test creator 2'
    and result#>>'{brief,input,creators,0,evidence,6,id}' like 'excerpt:%'
    and not result ? 'roundEntries','Pair receives authorized frozen sources and no raw entry rows');
  perform pg_temp.expect_error(format('select pg_temp.action(%L,1,''respond'',''{"expectedVersion":1,"expectedStatus":"offered","response":"accept"}'',%L)',
    offer.id,offer.response_deadline),'state_conflict');

  insert into sc_instagram_private.identities(instagram_id,user_id,handle,verified_at)
  values('12000000000001',b,'creator.two',t);
  perform pg_temp.action(offer.id,1,'respond','{"expectedVersion":1,"expectedStatus":"offered","response":"accept"}',t + interval '1 minute');
  perform pg_temp.check_that(public.sc_message_partner(offer.id) is null,
    'Message profile is available when both creators accept');
  result := pg_temp.action(offer.id,2,'respond','{"expectedVersion":2,"expectedStatus":"offered","response":"accept"}',t + interval '2 minutes');
  perform pg_temp.check_that(result->>'status' = 'planning' and result->>'currentVersion' = '1'
    and (select start_at = s and venue_id = pg_temp.venue(1) from public.proposals where match_id = offer.id and version = 1),
    'Second acceptance creates the earliest shared slot and lowest-ID active cafe');
  perform pg_temp.check_that(public.sc_message_partner(offer.id) =
    '{"name":"Test creator 1","handle":null}'::jsonb,
    'Message header keeps the name when Instagram is unlinked');
  perform pg_temp.actor(1);
  perform pg_temp.check_that(public.sc_message_partner(offer.id) =
    '{"name":"Test creator 2","handle":"creator.two"}'::jsonb,
    'Message header uses the matched creator’s linked Instagram handle');
  perform pg_temp.actor(3);
  perform pg_temp.check_that(public.sc_message_partner(offer.id) is null,
    'Nonparticipants cannot read a message partner profile');
  begin
    perform pg_temp.actor(1);
    insert into public.member_blocks(circle_id,blocker_id,blocked_id) values(circle,b,a);
    perform pg_temp.check_that(public.sc_message_partner(offer.id) is null,
      'A block hides the message partner profile in either direction');
    raise sqlstate 'RT001';
  exception when sqlstate 'RT001' then null;
  end;
  perform pg_temp.action(offer.id,1,'approve','{"expectedVersion":1}',t + interval '3 minutes');

  begin
    result := pg_temp.action(offer.id,2,'approve','{"expectedVersion":1}',t + interval '4 minutes');
    perform pg_temp.check_that(result->>'status' = 'scheduled','Both can genuinely confirm the same-day slot');
    raise sqlstate 'RT001';
  exception when sqlstate 'RT001' then null;
  end;

  result := pg_temp.action(offer.id,2,'proposals',jsonb_build_object('expectedVersion',1,
    'venueId',pg_temp.venue(1),'slotStart',later),t + interval '4 minutes');
  perform pg_temp.check_that(result->>'currentVersion' = '2' and (select planning_deadline = t + interval '25 minutes'
    from public.matches where id = offer.id),'Unscheduled edit appends and never extends planning deadline');
  perform pg_temp.expect_error(format('select pg_temp.action(%L,2,''approve'',''{"expectedVersion":1}'',%L)',offer.id,t + interval '5 minutes'),'stale_version');
  perform pg_temp.action(offer.id,1,'approve','{"expectedVersion":2}',t + interval '5 minutes');
  result := pg_temp.action(offer.id,2,'approve','{"expectedVersion":2}',t + interval '6 minutes');
  perform pg_temp.check_that(result->>'status' = 'scheduled','Two v2 approvals schedule v2');

  perform pg_temp.actor(8);
  perform sc_round_internal.save_venue(circle,pg_temp.venue(1),jsonb_build_object('expectedVersion',1,
    'name','Synthetic cafe 1','address','Corrected synthetic test address','city','Toronto',
    'sourceUrl','https://example.test/cafe-1','checkedAt',t,'active',true),t + interval '7 minutes');
  perform pg_temp.check_that((select status = 'planning' and current_version = 3 and scheduled_version is null from public.matches where id = offer.id)
    and (select venue_snapshot->>'address' = 'Corrected synthetic test address' and origin = 'system'
      from public.proposals where match_id = offer.id and version = 3),'Material cafe correction requires fresh approvals');
  perform sc_round_internal.save_venue(circle,pg_temp.venue(1),jsonb_build_object('expectedVersion',2,
    'name','Synthetic cafe 1','address','Corrected synthetic test address','city','Toronto',
    'sourceUrl','https://example.test/cafe-1','checkedAt',t,'active',false),t + interval '8 minutes');
  perform pg_temp.check_that((select venue_id = pg_temp.venue(2) from public.proposals
    where match_id = offer.id and version = 4),'Cafe deactivation swaps to the other frozen shared cafe');
  perform pg_temp.action(offer.id,1,'approve','{"expectedVersion":4}',t + interval '9 minutes');
  perform pg_temp.action(offer.id,2,'approve','{"expectedVersion":4}',t + interval '10 minutes');
  result := pg_temp.action(offer.id,2,'proposals',jsonb_build_object('expectedVersion',4,
    'venueId',pg_temp.venue(2),'slotStart',later),later - interval '2 minutes');
  perform pg_temp.check_that(result->>'status' = 'scheduled' and result->>'currentVersion' = '4',
    'An identical scheduled plan remains confirmed even after its planning deadline');

  first_message := pg_temp.action(offer.id,1,'messages',jsonb_build_object('text','<b>Plain text</b>',
    'clientMessageId',first_client),t + interval '11 minutes');
  perform pg_temp.check_that(first_message = pg_temp.action(offer.id,1,'messages',jsonb_build_object(
    'text','<b>Plain text</b>','clientMessageId',first_client),t + interval '11 minutes'),'Client UUID deduplicates message retries');
  perform pg_temp.expect_error(format('select pg_temp.action(%L,1,''messages'',%L,%L)',offer.id,
    jsonb_build_object('text','Different text','clientMessageId',first_client),t + interval '11 minutes'),'idempotency_conflict');
  second_message := pg_temp.action(offer.id,2,'messages',jsonb_build_object(
    'text','See you then','clientMessageId',gen_random_uuid()),t + interval '12 minutes');
  begin
    for i in 1..9 loop
      perform pg_temp.action(offer.id,1,'messages',jsonb_build_object('text','Synthetic test message ' || i,
        'clientMessageId',gen_random_uuid()),t + interval '11 minutes 30 seconds');
    end loop;
    perform pg_temp.expect_error(format('select pg_temp.action(%L,1,''messages'',%L,%L)',offer.id,
      jsonb_build_object('text','Rate-limited test message','clientMessageId',gen_random_uuid()),
      t + interval '11 minutes 30 seconds'),'rate_limited');
    raise sqlstate 'RT001';
  exception when sqlstate 'RT001' then null;
  end;
  select * into offer from public.matches m where m.id = offer.id;
  result := sc_round_internal.read_messages(offer,circle,b,'{}',false,t + interval '12 minutes');
  perform pg_temp.check_that(result->'messages' = jsonb_build_array(first_message,second_message),
    'Independent read sees persisted, ordered plain-text messages');
  result := sc_round_internal.read_messages(offer,circle,b,jsonb_build_object('cursor',result->>'nextCursor'),false,t + interval '13 minutes');
  perform pg_temp.check_that(result->'messages' = '[]','Repeated cursor does not return duplicate rows');

  perform pg_temp.expect_error(format('select pg_temp.action(%L,1,''completion'',''{"expectedVersion":4,"answer":"met"}'',%L)',
    offer.id,later + interval '44 minutes'),'state_conflict');
  perform pg_temp.expect_error(format('select pg_temp.action(%L,1,''completion'',''{"expectedVersion":3,"answer":"met"}'',%L)',
    offer.id,later + interval '45 minutes'),'stale_version');
  result := pg_temp.action(offer.id,1,'completion','{"expectedVersion":4,"answer":"met"}',later + interval '45 minutes');
  perform pg_temp.check_that(result->>'status' = 'completion_pending','One post-end yes leaves attendance pending');
  begin
    result := pg_temp.action(offer.id,2,'completion','{"expectedVersion":4,"answer":"did_not_meet"}',later + interval '46 minutes');
    perform pg_temp.check_that(result->>'status' = 'completion_disputed','Different self-reports leave no mutual credit');
    perform pg_temp.expect_error(format('select pg_temp.action(%L,8,''close-unconfirmed'',%L,%L)',offer.id,
      jsonb_build_object('expectedVersion',(result->>'version')::integer),later + interval '48 hours 44 minutes'),'state_conflict');
    result := pg_temp.action(offer.id,8,'close-unconfirmed',jsonb_build_object('expectedVersion',(result->>'version')::integer),
      later + interval '48 hours 45 minutes');
    perform pg_temp.check_that(result->>'status' = 'closed_unconfirmed','Curator closes unresolved at 48 hours without attendance credit');
    raise sqlstate 'RT001';
  exception when sqlstate 'RT001' then null;
  end;
  result := pg_temp.action(offer.id,2,'completion','{"expectedVersion":4,"answer":"met"}',later + interval '46 minutes');
  perform pg_temp.check_that(result->>'status' = 'completed' and
    public.sc_round_circle_projection(circle,a)->>'completedMeetings' = '1','Two independent final-version yes answers award one meeting');
  perform pg_temp.check_that(result = pg_temp.action(offer.id,2,'completion','{"expectedVersion":4,"answer":"met"}',
    later + interval '47 minutes'),'Repeated same answer is idempotent');

  perform pg_temp.actor(8);
  perform sc_round_internal.run(item,'close',gen_random_uuid(),later + interval '50 minutes');
  perform pg_temp.check_that(not exists(select from public.match_members where match_id = offer.id and released_at is null),
    'Round close releases finished allocations');
  perform pg_temp.check_that(sc_round_internal.prior_unmatched(circle,a) = 0,'An offered introduction resets fairness');

  perform public.sc_redact_member(a,'30000000-0000-4000-8000-000000000001','evidence');
  perform pg_temp.check_that((select brief.input_snapshot::text not like '%developer tools%' and brief.result is null
    from public.match_briefs brief where brief.match_id = offer.id),'Excerpts and dependent brief prose are redacted');

  update public.venues set active = true where id = pg_temp.venue(1);
  insert into public.rounds(circle_id,starts_at,ends_at,opt_in_cutoff)
  values(circle,t + interval '7 days',t + interval '8 days',t + interval '7 days') returning * into item;
  join_form := pg_temp.join_body(s + interval '7 days',later + interval '7 days');
  perform sc_round_internal.save_entry(item,a,join_form,t);
  perform sc_round_internal.save_entry(item,b,join_form,t);
  preview := sc_round_internal.preview(item,t + interval '7 days');
  perform pg_temp.check_that(preview#>>'{unmatched,0,exclusions,0}' = 'prior_offer','Historical offers exclude a repeat pair');
  perform sc_round_internal.save_entry(item,c,join_form,t);
  perform pg_temp.actor(8);
  result := sc_round_internal.run(item,'initial',gen_random_uuid(),t + interval '7 days');
  select * into item from public.rounds r where r.id = item.id;
  select * into strict offer from public.matches m where m.round_id = item.id;
  perform pg_temp.check_that(offer.a = a and offer.b = c,'The next round chooses a different partner');
  perform pg_temp.action(offer.id,3,'respond','{"expectedVersion":1,"expectedStatus":"offered","response":"decline"}',
    t + interval '7 days 1 minute');
  perform pg_temp.check_that((select count(*) = 2 from public.round_entries where round_id = item.id and pool_state = 'paused'),
    'Decline releases and pauses both participants');
  perform sc_round_internal.entry_action(item,c,'rejoin','{}',t + interval '7 days 2 minutes');
  perform pg_temp.actor(8);
  first_request := gen_random_uuid();
  result := sc_round_internal.run(item,'rematch',first_request,t + interval '7 days 2 minutes');
  perform pg_temp.check_that(jsonb_array_length(result->'matchIds') = 1 and
    result = sc_round_internal.run(item,'rematch',first_request,t + interval '7 days 3 minutes'),
    'Rematch skips the paused entry and retries without duplicating a live pair');
  select * into strict offer from public.matches m where m.id = (result#>>'{matchIds,0}')::uuid;
  perform pg_temp.check_that(offer.a = b and offer.b = c,'Explicit rejoin yields another eligible new partner');
  insert into public.member_blocks(circle_id,blocker_id,blocked_id) values(circle,c,b);
  perform public.sc_cancel_member(circle,c,b);
  perform pg_temp.check_that((select status = 'closed_cancelled' from public.matches where id = offer.id)
    and not exists(select from public.match_members where match_id = offer.id and released_at is null),
    'Atomic block cleanup releases active pair');
  perform pg_temp.actor(2);
  perform pg_temp.expect_error(format('select public.sc_api(''GET'',array[''matches'',%L],''{}'')',offer.id),'not_found');
end;
$$;

set constraints all immediate;
select 'ok 1 - round workflows, deterministic contexts, safety, deadlines, matching, messages and attendance';
rollback;
