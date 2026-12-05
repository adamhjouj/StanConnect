begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(93);

-- Isolated synthetic identities. The test rolls back every write, including invite tokens.
create function pg_temp.member_id(n integer) returns uuid language sql as $$
  select ('ab000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid;
$$;

create function pg_temp.member_as(n integer) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', pg_temp.member_id(n)::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.member_id(n), 'role', 'authenticated')::text, true);
end;
$$;

create function pg_temp.member_call(method text, route text, body jsonb default '{}', request_id uuid default gen_random_uuid())
returns jsonb language sql as $$
  select public.sc_api(method, string_to_array(route, '/'), body, request_id)->'data';
$$;

create function pg_temp.member_profile(n integer, expected integer default 0) returns jsonb language sql as $$
  select jsonb_build_object('expectedVersion', expected, 'displayName', 'Synthetic creator ' || n, 'bio', 'Consent test fixture.',
    'city', 'Toronto', 'timezone', 'America/Toronto', 'links', '[]'::jsonb, 'nicheTags', jsonb_build_array('Test niche'),
    'formatTags', '[]'::jsonb, 'stage', 'emerging', 'strengthTags', jsonb_build_array('Editing'), 'needTags', jsonb_build_array('Advice'),
    'cardShare', true, 'pairEvidenceConsent', true, 'aiConsent', false, 'followerCount', null, 'followerReportedAt', null, 'travelNote', null);
$$;

create temporary table member_results (label text primary key, value jsonb);

create function pg_temp.member_value(result_name text) returns jsonb language sql stable as $$
  select value from pg_temp.member_results where label = result_name;
$$;

create function pg_temp.member_invite_body(n integer) returns jsonb language sql as $$
  select jsonb_build_object('circleId', pg_temp.member_id(100), 'recipientEmail', 'SYNTHETIC-MEMBER-' || n || '@example.test',
    'knows', true, 'attributionConsent', true);
$$;

create function pg_temp.member_invite_token(result_name text) returns jsonb language sql stable as $$
  select jsonb_build_object('token', pg_temp.member_value(result_name)->>'token', 'knows', true, 'attributionConsent', true);
$$;

insert into auth.users(id, email, email_confirmed_at)
select pg_temp.member_id(n), 'synthetic-member-' || n || '@example.test', case when n <> 5 then now() end
from generate_series(1, 5) n;
insert into public.circles(id, name, is_demo) values
  (pg_temp.member_id(100), 'Synthetic member test circle', true), (pg_temp.member_id(200), 'Synthetic unrelated circle', true);

select ok(not has_function_privilege('authenticated', 'public.sc_member(text,text[],jsonb)', 'execute'), 'Browser cannot execute the private member dispatcher');
select ok(not has_function_privilege('anon', 'public.sc_api(text,text[],jsonb,uuid)', 'execute'), 'Anonymous browser cannot execute the gateway');
select ok(not has_table_privilege('authenticated', 'public.memberships', 'select,insert,update,delete'), 'Browser cannot read or mutate raw memberships');
select ok(not has_table_privilege('authenticated', 'public.invites', 'select,insert,update,delete'), 'Browser cannot read raw invite emails or hashes');
select ok(not has_table_privilege('authenticated', 'public.safety_reports', 'select,insert,update,delete'), 'Browser cannot read or forge raw safety reports');
select ok(not exists (select 1 from pg_class where oid in ('public.invites'::regclass, 'public.content_evidence'::regclass,
  'public.creator_cards'::regclass, 'public.memberships'::regclass, 'public.curator_roles'::regclass) and not relrowsecurity), 'Private public tables have RLS');

do $$ begin perform pg_temp.member_as(5); end $$;
select throws_ok($q$select pg_temp.member_call('GET','me')$q$, 'P0001', 'unauthenticated', 'Unconfirmed email cannot read member data');
select throws_ok($q$select public.sc_member('GET',array['me'],'{}')$q$, 'P0001', 'unauthenticated', 'Domain independently rejects the unverified actor');
do $$ begin perform pg_temp.member_as(1); end $$;
select is(pg_temp.member_call('GET', 'me')->>'destination', '/onboarding', 'Verified new account starts at onboarding');
select throws_ok($q$select pg_temp.member_call('PUT','me/profile',pg_temp.member_profile(1) - 'city')$q$,
  'P0001', 'invalid_input', 'Profile writes must supply the city field');
select is(pg_temp.member_call('PUT','me/profile',pg_temp.member_profile(1) || jsonb_build_object('city', E' \t '))->'settings'->>'profileComplete',
  'false', 'An otherwise complete profile without a city stays a draft');
select is(pg_temp.member_call('GET','me')->>'destination', '/onboarding', 'A draft without a city stays in onboarding');
select is(pg_temp.member_call('PUT','me/profile',pg_temp.member_profile(1,1) || jsonb_build_object('city', '  toronto  '))->'settings'->>'profileComplete',
  'true', 'Server derives completeness from submitted fields');
select is(pg_temp.member_call('GET','me')->'profile'->>'city', 'Toronto', 'Toronto casing is normalized for matching');
select is((select niche_tags[1] from public.creator_cards where user_id = pg_temp.member_id(1)), 'test niche', 'Tag keys are normalized in SQL');
select throws_ok($q$select pg_temp.member_call('PUT','me/profile',pg_temp.member_profile(1))$q$, 'P0001', 'stale_version', 'Profile edit requires current version');
select throws_ok($q$select pg_temp.member_call('GET','circle')$q$, 'P0001', 'forbidden', 'Verified nonmember cannot read directory');
select throws_ok($q$select pg_temp.member_call('GET','curator/overview')$q$, 'P0001', 'forbidden', 'Verified profile does not grant curator rights');

insert into public.memberships(circle_id,user_id,path,status,admitted_at)
values (pg_temp.member_id(100), pg_temp.member_id(1), 'founding', 'admitted', now());
insert into public.curator_roles(circle_id, user_id) values (pg_temp.member_id(100), pg_temp.member_id(1));

insert into pg_temp.member_results values ('original', pg_temp.member_call('POST','invites',pg_temp.member_invite_body(2),pg_temp.member_id(101)));
select ok(length(pg_temp.member_value('original')->>'token') = 64, 'First issue provides a 32-byte one-time token');
select ok(not exists (select 1 from public.invites where token_hash = pg_temp.member_value('original')->>'token'), 'Stored invitation uses a digest');
select ok(pg_temp.member_call('POST','invites',pg_temp.member_invite_body(2),pg_temp.member_id(101))->'linkReissueRequired' = 'true', 'Lost response passes through link-reissue metadata');
select throws_ok($q$select pg_temp.member_call('POST','invites',pg_temp.member_invite_body(3),pg_temp.member_id(101))$q$,
  'P0001','idempotency_conflict','Request key cannot be reused with different input');
select ok(not exists (select 1 from public.mutation_receipts where result::text like '%' || (pg_temp.member_value('original')->>'token') || '%'
  or result::text like '%example.test%'), 'Receipts keep neither tokens nor recipient email');
select ok(pg_temp.member_call('POST','invites',pg_temp.member_invite_body(2))->'linkReissueRequired' = 'true', 'Duplicate outstanding recipient uses existing reservation');
insert into pg_temp.member_results values ('extra', pg_temp.member_call('POST','invites',pg_temp.member_invite_body(4)));
select throws_ok($q$select pg_temp.member_call('POST','invites',pg_temp.member_invite_body(3))$q$, 'P0001', 'cap_exhausted', 'Two outstanding invites fill the lifetime capacity');
select throws_ok($q$select pg_temp.member_call('PUT','curator/memberships/' || pg_temp.member_id(1) || '/allowance', '{"expectedVersion":1,"allowance":1}')$q$,
  'P0001','cap_exhausted','Curator cannot lower allowance below live reservations');
insert into pg_temp.member_results values ('rotated', pg_temp.member_call('POST', 'invites/' || (pg_temp.member_value('original')->>'inviteId') || '/reissue', '{"expectedStatus":"issued"}'));
select is(pg_temp.member_call('GET','invites')->'allowance'->>'reserved', '2', 'Full-cap reissue preserves one reservation');
select is((select status from public.invites where id = (pg_temp.member_value('original')->>'inviteId')::uuid), 'revoked', 'Reissue revokes old token in same transaction');
select ok(pg_temp.member_value('rotated')->>'token' <> pg_temp.member_value('original')->>'token', 'Reissue generates a new token');

do $$ begin perform pg_temp.member_as(4); end $$;
select throws_ok($q$select pg_temp.member_call('POST','invites/inspect', pg_temp.member_invite_token('rotated') - 'knows' - 'attributionConsent')$q$,
  'P0001', 'invitation_invalid', 'Forwarded token cannot reveal sponsor or expected email');
do $$ begin perform pg_temp.member_as(2); end $$;
select throws_ok($q$select pg_temp.member_call('POST','invites/redeem', pg_temp.member_invite_token('original'))$q$,
  'P0001', 'invitation_invalid', 'Rotated token cannot be redeemed');
select is(pg_temp.member_call('POST','invites/inspect',pg_temp.member_invite_token('rotated') - 'knows' - 'attributionConsent')->>'profileComplete',
  'false', 'Intended recipient can inspect before profile completion');
select throws_ok($q$select pg_temp.member_call('POST','invites/redeem',pg_temp.member_invite_token('rotated'))$q$,
  'P0001','invalid_input','Intended recipient still needs complete profile');
select is(pg_temp.member_call('PUT','me/profile',pg_temp.member_profile(2) || jsonb_build_object('city', '  Mississauga  '))->'settings'->>'profileComplete',
  'true', 'Invitee completes their profile with their own city');
select is(pg_temp.member_call('POST','invites/redeem',pg_temp.member_invite_token('rotated'))->>'status', 'admitted', 'Invite admits without curator review');
select is(pg_temp.member_call('POST','invites/redeem',pg_temp.member_invite_token('rotated'))->>'path', 'invited', 'Fresh-key redemption retry preserves membership');
select is((select count(*) from public.sponsorships where circle_id = pg_temp.member_id(100)), 1::bigint, 'Redemption commits exactly one sponsorship');
select is((select count(*) from public.known_connections where circle_id = pg_temp.member_id(100) and status = 'active'), 1::bigint,
  'Redemption records exactly one mutually attested edge');
select is(pg_temp.member_call('GET', 'circle/members/' || pg_temp.member_id(2))->'provenance'->>'label', 'Personally invited by Synthetic creator 1', 'Directory label reflects actual inviter');
select is(pg_temp.member_call('GET', 'circle/members/' || pg_temp.member_id(2))->>'city', 'Mississauga', 'The directory shows the creator’s reported city');
select is(pg_temp.member_call('PUT','connections/' || (select id from public.known_connections where source_invite_id = (pg_temp.member_value('rotated')->>'inviteId')::uuid),
  '{"expectedVersion":1,"action":"set_attribution","attributionConsent":false}')->>'attributionConsent', 'false', 'Endpoint can withdraw its own attribution consent');
select is(pg_temp.member_call('GET', 'circle/members/' || pg_temp.member_id(2))->'provenance'->>'label', 'Joined by personal invitation', 'Directory removes the inviter name when attribution is withdrawn');

do $$ begin perform pg_temp.member_as(1); end $$;
select is(pg_temp.member_call('GET','invites')->'allowance'->>'used', '1', 'Redeemed invitation consumes capacity permanently');
update public.invites set expires_at = clock_timestamp() - interval '1 second' where id = (pg_temp.member_value('extra')->>'inviteId')::uuid;
select is(pg_temp.member_call('GET','invites')->'allowance'->>'reserved', '0', 'DB time releases expired reservation without a job');
insert into pg_temp.member_results values ('after-expiry', pg_temp.member_call('POST','invites',pg_temp.member_invite_body(4)));
select is(pg_temp.member_call('POST','invites/' || (pg_temp.member_value('after-expiry')->>'inviteId') || '/revoke','{"expectedStatus":"issued"}')->>'status',
  'revoked', 'Sponsor can revoke an unused current token');

do $$ begin perform pg_temp.member_as(3); end $$;
select is(pg_temp.member_call('PUT','me/profile',pg_temp.member_profile(3))->'settings'->>'profileComplete', 'true', 'Emerging creator completes without follower counts');
insert into pg_temp.member_results values ('application', pg_temp.member_call('POST','applications',jsonb_build_object('circleId',pg_temp.member_id(100),
  'effortStatement','Synthetic application statement.', 'sourceLinks', jsonb_build_array('https://example.test/creator-work'))));
select is(pg_temp.member_value('application')->'membership'->>'status', 'waitlisted', 'Public application creates a private waitlist membership');
select throws_ok($q$select pg_temp.member_call('GET','circle/members/' || pg_temp.member_id(1))$q$, 'P0001','not_found','Waitlisted user cannot guess a directory member');
select throws_ok($q$select pg_temp.member_call('POST','curator/memberships/' || pg_temp.member_id(3) || '/review','{"expectedVersion":1,"path":"application","action":"admit","publicReason":"Test"}')$q$,
  'P0001','forbidden','Applicant cannot self-admit through curator route');

do $$ begin perform pg_temp.member_as(1); end $$;
select is(pg_temp.member_call('POST','curator/memberships/' || pg_temp.member_id(3) || '/review',
  '{"expectedVersion":1,"path":"application","action":"start-review","publicReason":"We are reviewing your application.","privateNote":"Private synthetic note."}')->>'status',
  'under_review','Scoped curator can begin review at the expected version');
select is(pg_temp.member_call('GET','curator/overview')->'applications'->0->'application'->>'privateReviewNote',
  'Private synthetic note.', 'Scoped curator receives the private review note');
select throws_ok($q$select pg_temp.member_call('GET','curator/overview',jsonb_build_object('circleId',pg_temp.member_id(200)))$q$,
  'P0001','forbidden','Curator role does not cross circles');
do $$ begin perform pg_temp.member_as(3); end $$;
select ok(not (pg_temp.member_call('GET','applications/me')->'application' ? 'privateReviewNote'), 'Applicant projection excludes private note');
do $$ begin perform pg_temp.member_as(1); end $$;
select is(pg_temp.member_call('POST','curator/memberships/' || pg_temp.member_id(3) || '/review',
  '{"expectedVersion":2,"path":"application","action":"admit","publicReason":"Application accepted."}')->>'status', 'admitted', 'Reviewed application can be admitted');

do $$ begin perform pg_temp.member_as(2); end $$;
insert into pg_temp.member_results values ('pending-edge', pg_temp.member_call('POST','connections',
  jsonb_build_object('memberId',pg_temp.member_id(3),'knows',true,'attributionConsent',true)));
select is(pg_temp.member_value('pending-edge')->>'status','pending','One known assertion is never active');
select throws_ok($q$select pg_temp.member_call('POST','connections/' || (pg_temp.member_value('pending-edge')->>'id') || '/respond',
  '{"expectedVersion":1,"action":"acknowledge","attributionConsent":true}')$q$,'P0001','state_conflict','Initiator cannot respond on behalf of counterpart');
do $$ begin perform pg_temp.member_as(3); end $$;
select is(pg_temp.member_call('POST','connections/' || (pg_temp.member_value('pending-edge')->>'id') || '/respond',
  '{"expectedVersion":1,"action":"acknowledge","attributionConsent":true}')->>'status','active','Second distinct endpoint can activate edge');
insert into pg_temp.member_results values ('excerpt',pg_temp.member_call('POST','me/evidence',
  '{"kind":"caption","text":"Synthetic pair-only excerpt","sourceUrl":null,"pairShare":true,"circleShare":false}'));
do $$ begin perform pg_temp.member_as(2); end $$;
select is(jsonb_array_length(pg_temp.member_call('GET', 'circle/members/' || pg_temp.member_id(3))->'evidence'), 0, 'Pair-only excerpt never leaks through directory');
select throws_ok($q$select pg_temp.member_call('DELETE','me/evidence/' || (pg_temp.member_value('excerpt')->>'id'),'{"expectedRevision":1}')$q$,
  'P0001','not_found','Another member cannot delete evidence by ID');

insert into pg_temp.member_results values ('report',pg_temp.member_call('POST','reports',jsonb_build_object('circleId',pg_temp.member_id(100),
  'subjectId',pg_temp.member_id(3),'matchId',null,'category','safety','note','Confidential synthetic report','block',true)));
select is(pg_temp.member_value('report')->>'status','open','Report and block commit together');
select throws_ok($q$select pg_temp.member_call('GET','circle/members/' || pg_temp.member_id(3))$q$,'P0001','not_found','Blocker cannot view subject card');
do $$ begin perform pg_temp.member_as(3); end $$;
select throws_ok($q$select pg_temp.member_call('GET','circle/members/' || pg_temp.member_id(2))$q$,'P0001','not_found','Blocked subject cannot view blocker card');
select throws_ok($q$select pg_temp.member_call('POST','curator/reports/' || (pg_temp.member_value('report')->>'id') || '/resolve',
  '{"expectedStatus":"open","resolution":"Test resolution"}')$q$,'P0001','not_found','Report subject cannot access private report');

do $$ begin perform pg_temp.member_as(1); end $$;
select is(pg_temp.member_call('POST','curator/reports/' || (pg_temp.member_value('report')->>'id') || '/resolve',
  '{"expectedStatus":"open","resolution":"Synthetic reviewed resolution"}')->>'status','resolved','Curator resolves scoped private report');
insert into pg_temp.member_results values ('suspend-target',pg_temp.member_call('POST','invites',pg_temp.member_invite_body(4)));
do $$ begin perform pg_temp.member_as(2); end $$;
insert into pg_temp.member_results values ('invitee-outstanding',pg_temp.member_call('POST','invites',pg_temp.member_invite_body(4)));
do $$ begin perform pg_temp.member_as(1); end $$;
select is(pg_temp.member_call('POST','curator/memberships/' || pg_temp.member_id(2) || '/status',
  '{"expectedVersion":1,"action":"suspend","reason":"Synthetic moderation"}')->>'status','suspended','Curator can explicitly suspend a member');
select is((select status from public.invites where id = (pg_temp.member_value('invitee-outstanding')->>'inviteId')::uuid),
  'revoked','Suspension revokes unused sponsor invitations');
select is(pg_temp.member_call('GET','invites')->'allowance'->>'used','1','Recipient suspension does not refund the inviter');
do $$ begin perform pg_temp.member_as(4); end $$;
select throws_ok($q$select pg_temp.member_call('POST','invites/inspect',pg_temp.member_invite_token('invitee-outstanding') - 'knows' - 'attributionConsent')$q$,
  'P0001','invitation_invalid','Suspended sponsor token fails generically');

do $$ begin perform pg_temp.member_as(3); end $$;
select is(pg_temp.member_call('PUT','me/profile',pg_temp.member_profile(3,1) || '{"aiConsent":true}')->'settings'->>'aiConsent', 'true',
  'Creator can consent to AI independently of pair evidence');
insert into pg_temp.member_results values ('circle-excerpt',pg_temp.member_call('POST','me/evidence',
  '{"kind":"transcript","text":"Synthetic circle excerpt","sourceUrl":null,"pairShare":false,"circleShare":true}'));
insert into pg_temp.member_results values ('private-note',pg_temp.member_call('POST','me/evidence',
  '{"kind":"profile_note","text":"Synthetic private note","sourceUrl":null,"pairShare":false,"circleShare":false}'));
select throws_ok($q$select pg_temp.member_call('POST','me/evidence',
  '{"kind":"caption","text":"Fourth synthetic excerpt","sourceUrl":null,"pairShare":false,"circleShare":false}')$q$,
  'P0001','state_conflict','Evidence cap is enforced inside the owner transaction');

-- Synthetic persisted round and pair. Use the production freeze and brief-source helpers.
insert into public.rounds(id,circle_id,starts_at,ends_at,opt_in_cutoff,status)
  values (pg_temp.member_id(300),pg_temp.member_id(100),now()+interval '1 hour',now()+interval '1 day',now(),'matched');
insert into public.round_entries(round_id,user_id,intents,slots,venue_ids,snapshot,snapshot_hash,pool_state)
  select pg_temp.member_id(300),pg_temp.member_id(n),array['conversation'],
    jsonb_build_array(sc_round_internal.slot(now()+interval '1 hour')),array[pg_temp.member_id(400)],'{"schema_version":1}','test','allocated'
  from (values (1), (3)) n(n);
update public.round_entries e set snapshot = sc_round_internal.entry_snapshot(e) where round_id = pg_temp.member_id(300);
insert into public.round_runs(id,round_id,request_id,actor_id,kind,input_hash,evaluation_at,result)
  values (pg_temp.member_id(301),pg_temp.member_id(300),pg_temp.member_id(302),pg_temp.member_id(1),'initial','test',now(),'{}');
insert into public.matches(id,round_id,a,b,response_deadline,planning_deadline,suggested_slot,context_snapshot,run_id)
  values (pg_temp.member_id(303),pg_temp.member_id(300),pg_temp.member_id(1),pg_temp.member_id(3),now()+interval '15 minutes',
    now()+interval '30 minutes',sc_round_internal.slot(now()+interval '1 hour'),'{"schema_version":1}',pg_temp.member_id(301));
insert into public.match_members(match_id,user_id,round_id)
  select pg_temp.member_id(303),pg_temp.member_id(n),pg_temp.member_id(300) from (values (1), (3)) n(n);
insert into public.match_briefs(match_id,input_snapshot,input_hash,origin,status,result)
  select pg_temp.member_id(303),jsonb_build_object('schemaVersion',1,'creators',
    jsonb_agg(sc_round_internal.brief_creator(user_id,snapshot) order by user_id)),
    'test','ai','ready','{"schemaVersion":1,"synthetic":true}'::jsonb
  from public.round_entries where round_id = pg_temp.member_id(300);

select is(pg_temp.member_call('GET','circle')->>'activeMatchId',pg_temp.member_id(303)::text, 'Circle read projects the caller’s live match');
select is(pg_temp.member_call('PUT','me/evidence/' || (pg_temp.member_value('excerpt')->>'id'),
  '{"expectedRevision":1,"kind":"caption","text":"Edited synthetic excerpt","sourceUrl":null,"pairShare":true,"circleShare":false}')->>'revision',
  '2','Routine evidence edit advances revision');
select ok((select input_snapshot::text like '%Synthetic pair-only excerpt%' and input_snapshot::text not like '%Edited synthetic excerpt%'
  from public.match_briefs where match_id = pg_temp.member_id(303)), 'Ordinary edit preserves frozen shared text');
select is(pg_temp.member_call('PUT','me/profile',pg_temp.member_profile(3,2))->'settings'->>'aiConsent','false','Creator can revoke AI processing');
select ok((select b.result is null and b.status = 'idle' and b.input_snapshot::text like '%Synthetic pair-only excerpt%'
  from public.match_briefs b where b.match_id = pg_temp.member_id(303)), 'AI withdrawal removes generated prose and retains consented deterministic sources');
select is((select status from public.matches where id = pg_temp.member_id(303)), 'offered', 'AI-only withdrawal keeps the introduction active');
select is(pg_temp.member_call('PUT','me/profile',pg_temp.member_profile(3,3) || '{"pairEvidenceConsent":false}')->'settings'->>'pairEvidenceConsent',
  'false','Creator can separately revoke pair evidence');
select is((select status from public.matches where id = pg_temp.member_id(303)), 'closed_cancelled', 'Pair evidence withdrawal cancels active introduction');
select ok((select bool_and(released_at is not null) from public.match_members where match_id = pg_temp.member_id(303)), 'Cancellation atomically releases both allocations');
select ok((select input_snapshot::text not like '%Synthetic pair-only excerpt%' from public.match_briefs where match_id = pg_temp.member_id(303)),
  'Previously frozen excerpt is removed after pair consent withdrawal');

do $$ begin perform pg_temp.member_as(1); end $$;
select is(jsonb_array_length(pg_temp.member_call('GET','circle/members/' || pg_temp.member_id(3))->'evidence'),1,'Directory shows only separately circle-shared evidence');
select is(pg_temp.member_call('GET','curator/overview')->'currentRound'->>'id',pg_temp.member_id(300)::text, 'Curator overview includes current round');
select is(pg_temp.member_call('GET','curator/overview')->'runs'->0->>'id',pg_temp.member_id(301)::text, 'Curator overview includes persisted run receipt');
do $$ begin perform pg_temp.member_as(3); end $$;
select is(pg_temp.member_call('PUT','me/profile',pg_temp.member_profile(3,4) || '{"cardShare":false,"pairEvidenceConsent":false}')->'profile'->>'cardShare',
  'false','Creator can withdraw card sharing');
select is(pg_temp.member_call('POST','memberships/withdraw',jsonb_build_object('circleId',pg_temp.member_id(100),'expectedVersion',3))->>'status',
  'withdrawn','Member can explicitly withdraw');
do $$ begin perform pg_temp.member_as(1); end $$;
select throws_ok($q$select pg_temp.member_call('GET','circle/members/' || pg_temp.member_id(3))$q$, 'P0001','not_found','Withdrawn card disappears from member lookup');
select is(pg_temp.member_call('POST','curator/memberships/' || pg_temp.member_id(3) || '/status',
  '{"expectedVersion":4,"action":"restore","status":"waitlisted","reason":"Synthetic explicit restoration"}')->>'status',
  'waitlisted','Only explicit curator action restores a withdrawn membership');

do $$ begin perform pg_temp.member_as(4); end $$;
select is(pg_temp.member_call('PUT','me/profile',pg_temp.member_profile(4))->'settings'->>'profileComplete','true','Founding applicant completes their own profile');
do $$ begin perform pg_temp.member_as(1); end $$;
select is(pg_temp.member_call('POST','curator/memberships/' || pg_temp.member_id(4) || '/review',
  '{"expectedVersion":0,"path":"founding","action":"admit","publicReason":"Synthetic founding review"}')->>'reviewedBy',
  pg_temp.member_id(1)::text,'Version-zero founding review records the actual scoped curator');
do $$ begin perform pg_temp.member_as(4); end $$;
select is(pg_temp.member_call('POST','invites/redeem',pg_temp.member_invite_token('suspend-target'))->>'path','founding',
  'An already admitted recipient keeps their actual admission path');
select is((select close_reason from public.invites where id = (pg_temp.member_value('suspend-target')->>'inviteId')::uuid),
  'already_member','Already-admitted redemption closes unused invitation without sponsorship');
do $$ begin perform pg_temp.member_as(1); end $$;
insert into pg_temp.member_results values ('suspended-recipient',pg_temp.member_call('POST','invites',pg_temp.member_invite_body(2)));
do $$ begin perform pg_temp.member_as(2); end $$;
select throws_ok($q$select pg_temp.member_call('POST','invites/redeem',pg_temp.member_invite_token('suspended-recipient'))$q$,
  'P0001','invitation_invalid','Valid new invitation cannot self-revive a suspension');
select is(pg_temp.member_call('GET','me')->'membership'->>'status','suspended','Failed redemption leaves suspension intact');

select * from finish();
rollback;
