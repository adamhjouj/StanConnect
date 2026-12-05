begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select plan(16);
select ok(not has_function_privilege('authenticated','public.sc_operator_bootstrap(uuid,uuid[],boolean)','EXECUTE'),
  'A member cannot promote themselves to curator');
select ok(not has_function_privilege('anon','public.sc_operator_demo(text)','EXECUTE'),
  'Public clients cannot install fixtures');
select ok(not has_function_privilege('authenticated','public.sc_operator_maintain(uuid,uuid,boolean)','EXECUTE'),
  'Member sessions cannot run retention or deletion');

-- All test writes roll back. The IDs deliberately differ from the demo roster.
insert into auth.users(id,email,email_confirmed_at)
select ('ee000000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid,'operator-test-'||i||'@example.test',now()
from generate_series(1,3) i;
create temporary table test_bootstrap as select
  'ee100000-0000-4000-8000-000000000001'::uuid as circle,
  array_agg(id order by id) as ids from auth.users where id::text like 'ee000000-%';
select throws_ok($q$select public.sc_operator_demo('circle')$q$,'P0001','sc_operator_demo_isolation_required',
  'Synthetic provisioning refuses a project with other Auth identities');
select throws_ok($q$select public.sc_operator_bootstrap(circle,ids,true) from test_bootstrap$q$,
  'P0001','sc_operator_verified_complete_profiles_required','Bootstrap requires verified completed profiles');
insert into public.creator_cards(user_id,display_name,bio,city,niche_tags,stage,strength_tags,need_tags,card_share)
select unnest(ids),'Operator fixture','Synthetic test data','Toronto',array['technology'],'building',
  array['editing'],array['writing'],true from test_bootstrap;
insert into public.creator_settings(user_id,profile_complete) select unnest(ids),true from test_bootstrap;
select is((select public.sc_operator_bootstrap(circle,ids,false)->>'rolesToGrant' from test_bootstrap),
  '3','Bootstrap dry run counts the three founding roles');
select is((select count(*) from public.curator_roles cr join test_bootstrap t on t.circle=cr.circle_id),
  0::bigint,'Dry run leaves protected roles empty');
select is((select public.sc_operator_bootstrap(circle,ids,true)->>'verifiedFounders' from test_bootstrap),
  '3','Apply admits the three verified founders');
select is((select public.sc_operator_bootstrap(circle,ids,true)->>'rolesToGrant' from test_bootstrap),
  '0','Bootstrap apply can be retried');
select throws_ok($q$select public.sc_operator_maintain(circle,ids[1],true) from test_bootstrap$q$,
  'P0001','sc_operator_review_user_scope_or_curator_role','An active curator cannot be accidentally erased');
insert into public.audit_events(circle_id,actor_id,action,created_at)
  select circle,ids[1],'expired_synthetic_event',now()-interval '91 days' from test_bootstrap;
select is((select public.sc_operator_maintain(circle,null,false)->>'targetAuditEvents' from test_bootstrap),
  '1','Retention preview counts expired audit events');
select is((select count(*) from public.audit_events where action='expired_synthetic_event'),
  1::bigint,'Retention preview leaves the expired event intact');
select is((select public.sc_operator_maintain(circle,null,true)->>'applied' from test_bootstrap),
  'true','Retention apply executes within the circle');
select is((select count(*) from public.audit_events where action='expired_synthetic_event'),
  0::bigint,'Retention removes the expired event');
insert into auth.users(id,email,email_confirmed_at)
  values ('ee000000-0000-4000-8000-000000000004','operator-delete@example.test',now());
insert into public.creator_cards(user_id,display_name,card_share,bio,city)
  values ('ee000000-0000-4000-8000-000000000004','Delete fixture',true,'Text to remove','Mississauga');
insert into public.creator_settings(user_id) values ('ee000000-0000-4000-8000-000000000004');
insert into public.memberships(circle_id,user_id,status,path)
  select circle,'ee000000-0000-4000-8000-000000000004','admitted','curator' from test_bootstrap;
select is((select public.sc_operator_maintain(circle,'ee000000-0000-4000-8000-000000000004',true)->>'applied'
  from test_bootstrap),'true','Targeted deletion runs without revoking the entire circle');
select ok((select c.deleted_at is not null and not c.card_share and c.bio='' and c.city='' and m.status='withdrawn'
  from public.creator_cards c join public.memberships m using (user_id)
  where c.user_id='ee000000-0000-4000-8000-000000000004'),'Deletion withdraws membership and removes card contents');
select * from finish();
rollback;
