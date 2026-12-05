-- Run with psql -X -v ON_ERROR_STOP=1 -f web/tests/gateway.sql against a disposable migrated database.
begin;

insert into auth.users(id,email,email_confirmed_at,created_at,updated_at,raw_app_meta_data,raw_user_meta_data)
values('30000000-0000-4000-8000-000000000001','synthetic-gateway@example.test',now(),now(),now(),'{}','{}');
insert into public.circles(id,name,is_demo)
values('30000000-0000-4000-8000-000000000003','Synthetic gateway test',true);
insert into public.memberships(circle_id,user_id,path,status,admitted_at)
values('30000000-0000-4000-8000-000000000003','30000000-0000-4000-8000-000000000001','founding','admitted',now());

do $$
begin
  assert not has_function_privilege('anon','public.sc_api(text,text[],jsonb,uuid)','execute');
  assert not has_function_privilege('authenticated','public.sc_ai_claim(text,uuid,uuid,text,text,text,boolean)','execute');
  assert not has_table_privilege('authenticated','public.mutation_receipts','select');
end;
$$;

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"30000000-0000-4000-8000-000000000001","role":"authenticated"}',true);

do $$
declare
  body jsonb := '{"displayName":"Synthetic gateway test","bio":"I explain editing.","city":"Toronto","timezone":"America/Toronto","links":[],"nicheTags":["editing"],"formatTags":[],"stage":"building","strengthTags":["editing"],"needTags":["storytelling"],"cardShare":true,"followerCount":null,"followerReportedAt":null,"travelNote":null,"expectedVersion":0,"aiConsent":true,"pairEvidenceConsent":true}';
  key uuid := '30000000-0000-4000-8000-000000000004';
  summary jsonb;
  first jsonb;
  replay jsonb;
  denied boolean := false;
begin
  first := public.sc_api('PUT',array['me','profile'],body,key);
  assert first#>>'{data,profile,displayName}' = 'Synthetic gateway test';
  replay := public.sc_api('PUT',array['me','profile'],body,key);
  assert replay#>>'{data,userId}' = '30000000-0000-4000-8000-000000000001';
  begin
    perform public.sc_api('PUT',array['me','profile'],body || '{"displayName":"Changed"}',key);
  exception when raise_exception then
    if sqlerrm <> 'idempotency_conflict' then raise; end if;
    denied := true;
  end;
  assert denied;
  assert public.sc_api('GET',array['me'],'{}')#>>'{data,profile,version}' = '1';

  summary := public.sc_api('POST',array['me','summary'],'{}',gen_random_uuid())->'data';
  assert summary#>>'{result,claims,0,text}' = 'I explain editing.';
  first := public.sc_api('POST',array['me','summary','approve'],
    jsonb_build_object('inputHash',summary->'inputHash','expectedVersion',summary->'version'),gen_random_uuid());
  assert first#>>'{data,approvedAt}' is not null;
end;
$$;

do $$
declare
  body jsonb := '{"circleId":"30000000-0000-4000-8000-000000000003","recipientEmail":"synthetic-invite@example.test","knows":true,"attributionConsent":true}';
  key uuid := '30000000-0000-4000-8000-000000000005';
  first jsonb;
  replay jsonb;
begin
  first := public.sc_api('POST',array['invites'],body,key)->'data';
  replay := public.sc_api('POST',array['invites'],body,key)->'data';
  assert first->>'inviteId' is not null;
  assert coalesce(first->>'token',first->>'link') ~ '[a-f0-9]{64}$';
  assert replay->>'inviteId' = first->>'inviteId';
  assert replay->'linkReissueRequired' = 'true'::jsonb and replay->>'link' is null and not replay ? 'token';
end;
$$;

reset role;
set local role service_role;
do $$
declare
  actor uuid := '30000000-0000-4000-8000-000000000001';
  lease jsonb;
begin
  lease := public.sc_ai_claim('summary',actor,actor,'1','test-prompt','test-model');
  assert lease->>'leaseToken' is not null;
  assert public.sc_ai_claim('summary',actor,actor,'1','test-prompt','test-model') is null;
  assert public.sc_ai_lease('summary',actor,actor,lease->>'inputHash',(lease->>'leaseToken')::uuid);
  perform set_config('stanconnect.test_lease',lease::text,true);
end;
$$;

reset role;
set local role authenticated;
do $$
declare
  actor uuid := '30000000-0000-4000-8000-000000000001';
  profile jsonb;
begin
  profile := public.sc_api('GET',array['me'],'{}')#>'{data,profile}';
  perform public.sc_api('PUT',array['me','profile'],(profile - 'userId' - 'version')
    || '{"expectedVersion":1,"aiConsent":false,"pairEvidenceConsent":true,"followerCount":null,"followerReportedAt":null,"travelNote":null}',gen_random_uuid());
  assert public.sc_api('GET',array['me'],'{}')#>>'{data,summary,approvedAt}' is null;
end;
$$;

reset role;
set local role service_role;
do $$
declare
  actor uuid := '30000000-0000-4000-8000-000000000001';
  lease jsonb := current_setting('stanconnect.test_lease')::jsonb;
begin
  assert not public.sc_ai_lease('summary',actor,actor,lease->>'inputHash',(lease->>'leaseToken')::uuid);
  assert public.sc_ai_claim('summary',actor,actor,'1','test-prompt','test-model') is null;
end;
$$;

reset role;
do $$
declare stored jsonb;
begin
  select r.result into stored from public.mutation_receipts r where request_id = '30000000-0000-4000-8000-000000000005';
  assert stored->'link' = 'null'::jsonb and not stored ? 'token';
  assert stored::text not like '%example.test%';
  assert (select count(*) from public.invites where recipient_email_normalized = 'synthetic-invite@example.test') = 1;
end;
$$;

do $$
declare
  a uuid := '30000000-0000-4000-8000-000000000001';
  b uuid := '30000000-0000-4000-8000-000000000002';
  circle uuid := '30000000-0000-4000-8000-000000000003';
  reviewer uuid := '30000000-0000-4000-8000-000000000006';
  round_id uuid := gen_random_uuid();
  model_run uuid := gen_random_uuid();
  pair uuid := gen_random_uuid();
  membership_state text;
  denied boolean;
  path text[] := array['matches',pair::text,'brief'];
begin
  insert into auth.users(id,email,email_confirmed_at)
    values(b,'synthetic-partner@example.test',now()), (reviewer,'synthetic-reviewer@example.test',now());
  insert into public.memberships(circle_id,user_id,path,status) values(circle,reviewer,'founding','admitted');
  insert into public.curator_roles(circle_id,user_id) values(circle,reviewer);
  insert into public.rounds(id,circle_id,starts_at,ends_at,opt_in_cutoff)
    values(round_id,circle,now(),now() + interval '1 day',now());
  insert into public.round_entries(round_id,user_id,intents,slots,venue_ids,snapshot,snapshot_hash)
    values(round_id,a,array['conversation'],'[{}]',array[gen_random_uuid()],'{"schema_version":1}','synthetic'),
      (round_id,b,array['conversation'],'[{}]',array[gen_random_uuid()],'{"schema_version":1}','synthetic');
  insert into public.round_runs(id,round_id,request_id,kind,actor_id,input_hash,evaluation_at,result)
    values(model_run,round_id,gen_random_uuid(),'initial',a,'synthetic',now(),'{}');
  insert into public.matches(id,round_id,a,b,response_deadline,planning_deadline,suggested_slot,context_snapshot,run_id)
    values(pair,round_id,a,b,now() + interval '15 minutes',now() + interval '25 minutes','{}','{"schema_version":1}',model_run);
  insert into public.match_members(match_id,user_id,round_id) values(pair,a,round_id), (pair,b,round_id);
  insert into public.match_briefs(match_id,input_snapshot,input_hash,status)
    values(pair,'{"schemaVersion":1,"redacted":true}','synthetic','redacted');

  perform set_config('request.jwt.claims',jsonb_build_object('sub',reviewer,'role','authenticated')::text,true);
  assert public.sc_api('POST',path,'{}',gen_random_uuid())#>>'{data,status}' = 'redacted';
  foreach membership_state in array array['suspended','withdrawn'] loop
    update public.memberships set status = membership_state where circle_id = circle and user_id = reviewer;
    denied := false;
    begin
      perform public.sc_api('POST',path,'{}',gen_random_uuid());
    exception when raise_exception then
      if sqlerrm <> 'not_found' then raise; end if;
      denied := true;
    end;
    assert denied;
  end loop;
end;
$$;

rollback;
