create schema sc_gateway;
revoke all on schema sc_gateway from public, anon, authenticated;

create table public.mutation_receipts (
  actor_id uuid not null references auth.users(id),
  operation text not null check (length(operation) between 1 and 220),
  request_id uuid not null,
  body_hash text not null check (body_hash ~ '^[a-f0-9]{64}$'),
  result jsonb not null check (jsonb_typeof(result) = 'object'),
  created_at timestamptz not null default clock_timestamp(),
  primary key (actor_id, operation, request_id)
);
create index mutation_receipts_age on public.mutation_receipts (created_at);
alter table public.mutation_receipts enable row level security;
revoke all on public.mutation_receipts from public, anon, authenticated;
grant select, delete on public.mutation_receipts to service_role;

alter table public.creator_summaries add column lease_token uuid, add column error_code text;
alter table public.match_briefs add column lease_token uuid;

create function sc_gateway.hash(payload jsonb) returns text
language sql immutable strict set search_path = '' as $$
  select encode(sha256(convert_to(payload::text, 'UTF8')), 'hex');
$$;

create function sc_gateway.verified(actor uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists(select from auth.users u where u.id = actor and u.email is not null
    and u.email_confirmed_at is not null and not coalesce(u.is_anonymous, false)
    and u.deleted_at is null and (u.banned_until is null or u.banned_until <= statement_timestamp()));
$$;

create function sc_gateway.summary_input(actor uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('schemaVersion', 1, 'creators', jsonb_build_array(jsonb_build_object(
    'userId', actor, 'aiConsent', s.ai_consent, 'nicheTags', c.niche_tags, 'formatTags', c.format_tags,
    'strengthTags', c.strength_tags, 'needTags', c.need_tags, 'intents', '[]'::jsonb,
    'evidence', coalesce((select jsonb_agg(jsonb_build_object(
      'id', 'profile:' || actor || ':' || c.version || ':' || f.field,
      'ownerId', actor, 'kind', 'profile_field', 'text', f.value, 'sourceUrl', null, 'revision', c.version)
      order by f.field collate "C")
      from (values ('bio', c.bio), ('niche_tags', array_to_string(c.niche_tags, ', ')),
        ('format_tags', array_to_string(c.format_tags, ', ')), ('strength_tags', array_to_string(c.strength_tags, ', ')),
        ('need_tags', array_to_string(c.need_tags, ', '))) as f(field, value)
      where nullif(btrim(f.value), '') is not null), '[]'::jsonb)
      || coalesce((select jsonb_agg(jsonb_build_object('id', 'excerpt:' || e.id || ':' || e.revision,
        'ownerId', actor, 'kind', e.kind, 'text', e.text, 'sourceUrl', e.source_url, 'revision', e.revision) order by e.id)
        from public.content_evidence e where e.owner_id = actor and e.deleted_at is null), '[]'::jsonb)
  ))) from public.creator_cards c join public.creator_settings s using (user_id)
  where c.user_id = actor and c.deleted_at is null;
$$;

create function sc_gateway.summary_template(payload jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  with claims as (
    select jsonb_build_object('text', left(e->>'text', 180), 'evidence', jsonb_build_array(jsonb_build_object(
      'evidenceId', e->>'id', 'quote', left(e->>'text', 180)))) as claim, e->>'id' as id
    from jsonb_array_elements(payload#>'{creators,0,evidence}') as e
    where e->>'kind' = 'profile_field' and e->>'id' ~ ':(bio|niche_tags|format_tags)$'
      and e->>'text' !~* '(ignore|disregard|override).{0,45}(instruction|rule|prompt|previous|system)|(system|developer) (prompt|message)|(reveal|print|return|output).{0,32}(secret|credential|api key)|(call|invoke|execute|run).{0,24}(tool|command|shell|code)'
  ) select jsonb_build_object('schemaVersion', 1, 'claims', coalesce(jsonb_agg(claim order by id), '[]'),
    'limitations', jsonb_build_array(case when count(*) > 0 then 'From your profile.' else 'No supplied profile details to summarize.' end))
  from claims;
$$;

create function sc_gateway.summary_view(actor uuid, prepare boolean default false) returns jsonb
language plpgsql set search_path = '' as $$
declare
  payload jsonb;
  fingerprint text;
  summary public.creator_summaries;
begin
  if prepare then perform public.sc_member_lock_profile(actor); end if;
  payload := sc_gateway.summary_input(actor);
  if payload is null then
    if prepare then raise exception 'profile_incomplete'; end if;
    return null;
  end if;
  fingerprint := sc_gateway.hash(payload);
  if prepare then
    insert into public.creator_summaries(user_id,input_hash,result,status,origin)
      values(actor,fingerprint,sc_gateway.summary_template(payload),'fallback','template')
      on conflict(user_id) do update set input_hash = excluded.input_hash, result = excluded.result,
        status = 'fallback', origin = 'template', schema_version = '', prompt_version = '', model_version = '',
        lease_until = null, lease_token = null, error_code = null, approved_at = null, version = creator_summaries.version + 1
      where creator_summaries.input_hash is distinct from excluded.input_hash;
  end if;
  select * into summary from public.creator_summaries s where s.user_id = actor and s.input_hash = fingerprint;
  if not found then return null; end if;
  return jsonb_build_object('status', summary.status, 'origin', summary.origin, 'result', summary.result,
    'inputHash', fingerprint, 'version', summary.version, 'approvedAt', summary.approved_at,
    'sources', payload#>'{creators,0,evidence}');
end;
$$;

create function sc_gateway.approve_summary(actor uuid, body jsonb) returns jsonb
language plpgsql set search_path = '' as $$
declare cached public.creator_summaries;
begin
  perform public.sc_member_lock_profile(actor);
  select * into cached from public.creator_summaries where user_id = actor for update;
  if not found or cached.version is distinct from (body->>'expectedVersion')::integer
    or cached.input_hash is distinct from body->>'inputHash'
    or cached.input_hash is distinct from sc_gateway.hash(sc_gateway.summary_input(actor)) then
    raise exception 'stale_version';
  end if;
  if cached.result is null or cached.status not in ('ready','fallback') then raise exception 'state_conflict'; end if;
  update public.creator_summaries set approved_at = clock_timestamp(), version = version + 1 where user_id = actor;
  return sc_gateway.summary_view(actor);
end;
$$;

create function sc_gateway.pair_access(actor uuid, target uuid, lock_circle boolean default false) returns jsonb
language plpgsql set search_path = '' as $$
declare
  circle uuid;
  item public.matches;
  cached public.match_briefs;
  payload jsonb;
  can_ai boolean;
  pair_consent boolean;
  input_hash text;
  curator boolean;
begin
  select r.circle_id into circle from public.matches m join public.rounds r on r.id = m.round_id where m.id = target;
  if circle is null then raise exception 'not_found'; end if;
  if lock_circle then perform 1 from public.circles where id = circle for update; end if;
  select * into item from public.matches where id = target;
  if not found then raise exception 'not_found'; end if;
  curator := public.sc_member_is_curator(circle, actor);
  if not curator and (actor not in (item.a, item.b) or not sc_round_internal.admitted(circle, actor)) then
    raise exception 'not_found';
  end if;
  select * into cached from public.match_briefs where match_id = target;
  if not found then return jsonb_build_object('status','idle','origin','template'); end if;

  if cached.status <> 'redacted' and not sc_round_internal.blocked(circle,item.a,item.b)
    and sc_round_internal.eligible_member(circle,item.a) and sc_round_internal.eligible_member(circle,item.b)
    and jsonb_typeof(cached.input_snapshot->'creators') = 'array' then
    payload := cached.input_snapshot;
    pair_consent := (select count(*) from public.creator_settings s where s.user_id in (item.a,item.b)
      and s.pair_evidence_consent) = 2;
    if not pair_consent then
      select jsonb_set(payload,'{creators}',coalesce(jsonb_agg(jsonb_set(c.value,'{evidence}',coalesce((
        select jsonb_agg(e.value order by e.ord) from jsonb_array_elements(c.value->'evidence') with ordinality e(value,ord)
        where e.value->>'kind' = 'profile_field'),'[]')) order by c.ord),'[]')) into payload
      from jsonb_array_elements(payload->'creators') with ordinality c(value,ord);
    end if;
    can_ai := pair_consent
      and (select count(*) from public.creator_settings s where s.user_id in (item.a,item.b) and s.ai_consent) = 2
      and not exists(select from jsonb_array_elements(payload->'creators') c where c->'aiConsent' is distinct from 'true'::jsonb);
    input_hash := sc_gateway.hash(payload || jsonb_build_object('matchId',target));
  end if;
  return jsonb_build_object('input',payload,'inputHash',input_hash,'canAi',coalesce(can_ai,false),
    'curator',curator,'circleId',circle,
    'status',case when payload is null then 'redacted' when input_hash is distinct from cached.input_hash
      or (cached.origin = 'ai' and not can_ai) then 'fallback' else cached.status end,
    'origin',case when can_ai and input_hash = cached.input_hash then cached.origin else 'template' end,
    'result',case when input_hash = cached.input_hash and (can_ai or cached.origin = 'template') then cached.result end);
end;
$$;

-- Only the trusted API worker can claim/complete provider work. It supplies the verified
-- actor. The same circle/profile locks as workflow writes protect consent and lease state.
create function public.sc_ai_claim(p_operation text, p_target uuid, p_actor uuid,
  p_schema text, p_prompt text, p_model text, p_retry boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  payload jsonb;
  access jsonb;
  fingerprint text;
  summary public.creator_summaries;
  brief public.match_briefs;
  lease uuid := gen_random_uuid();
  claimed_at timestamptz;
begin
  if not sc_gateway.verified(p_actor) or length(p_schema) not between 1 and 20
    or length(p_prompt) not between 1 and 60 or length(p_model) not between 1 and 120 then return null; end if;
  if p_operation = 'summary' and p_target = p_actor then
    perform public.sc_member_lock_profile(p_actor);
    claimed_at := clock_timestamp();
    payload := sc_gateway.summary_input(p_actor);
    fingerprint := sc_gateway.hash(payload);
    if payload is null or payload#>'{creators,0,aiConsent}' is distinct from 'true'::jsonb then return null; end if;
    select * into summary from public.creator_summaries where user_id = p_actor for update;
    if not found or summary.input_hash is distinct from fingerprint then return null; end if;
    if summary.lease_until > claimed_at or (summary.schema_version = p_schema and summary.prompt_version = p_prompt
      and summary.model_version = p_model and summary.status in ('ready','fallback')
      and (not coalesce(p_retry,false) or summary.updated_at > claimed_at - interval '30 seconds')) then return null; end if;
    update public.creator_summaries set status = 'generating', origin = 'template',
      result = sc_gateway.summary_template(payload), approved_at = null, error_code = null, version = version + 1,
      schema_version = p_schema, prompt_version = p_prompt, model_version = p_model,
      lease_until = claimed_at + interval '30 seconds', lease_token = lease where user_id = p_actor;
  elsif p_operation = 'pair' then
    access := sc_gateway.pair_access(p_actor,p_target,true);
    claimed_at := clock_timestamp();
    if access->'canAi' is distinct from 'true'::jsonb then return null; end if;
    payload := access->'input';
    fingerprint := access->>'inputHash';
    select * into brief from public.match_briefs where match_id = p_target for update;
    if brief.lease_until > claimed_at or (brief.input_hash = fingerprint and brief.schema_version = p_schema
      and brief.prompt_version = p_prompt and brief.model_version = p_model and brief.status in ('ready','fallback')
      and (not coalesce(p_retry,false) or brief.updated_at > claimed_at - interval '30 seconds')) then return null; end if;
    update public.match_briefs set status = 'generating', origin = 'template', result = null, error_code = null,
      input_hash = fingerprint, schema_version = p_schema, prompt_version = p_prompt, model_version = p_model,
      lease_until = claimed_at + interval '30 seconds', lease_token = lease, updated_at = claimed_at where match_id = p_target;
  else return null;
  end if;
  return jsonb_build_object('input',payload,'inputHash',fingerprint,'leaseToken',lease);
end;
$$;

create function public.sc_ai_lease(p_operation text, p_target uuid, p_actor uuid, p_hash text, p_lease uuid,
  p_result jsonb default null, p_origin text default null, p_error text default null) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  payload jsonb;
  access jsonb;
  summary public.creator_summaries;
  brief public.match_briefs;
  new_status text := case when p_origin = 'ai' then 'ready' else 'fallback' end;
begin
  if not sc_gateway.verified(p_actor) or p_hash is null or p_lease is null then return false; end if;
  if p_result is not null and (jsonb_typeof(p_result) <> 'object' or octet_length(p_result::text) > 10000
    or p_result->'schemaVersion' is distinct from '1'::jsonb or coalesce(p_origin,'') not in ('ai','template')
    or (p_error is not null and p_error !~ '^[a-z_]{1,48}$')) then return false; end if;
  if p_operation = 'summary' and p_target = p_actor then
    perform public.sc_member_lock_profile(p_actor);
    payload := sc_gateway.summary_input(p_actor);
    select * into summary from public.creator_summaries where user_id = p_actor for update;
    if not found or summary.input_hash is distinct from p_hash or summary.lease_token is distinct from p_lease
      or summary.lease_until is null or summary.lease_until <= clock_timestamp() or summary.status <> 'generating'
      or p_hash is distinct from sc_gateway.hash(payload) or payload#>'{creators,0,aiConsent}' is distinct from 'true'::jsonb then return false; end if;
    if p_result is not null then
      update public.creator_summaries set result = p_result, origin = p_origin, status = new_status, error_code = p_error,
        lease_until = null, lease_token = null, version = version + 1 where user_id = p_actor;
    end if;
  elsif p_operation = 'pair' then
    access := sc_gateway.pair_access(p_actor,p_target,true);
    select * into brief from public.match_briefs where match_id = p_target for update;
    if not found or brief.lease_token is distinct from p_lease or brief.lease_until is null
      or brief.lease_until <= clock_timestamp() or brief.status <> 'generating' or brief.input_hash is distinct from p_hash
      or (access->>'inputHash') is distinct from p_hash or access->'canAi' is distinct from 'true'::jsonb then return false; end if;
    if p_result is not null then
      update public.match_briefs set result = p_result, origin = p_origin, status = new_status, error_code = p_error,
        lease_until = null, lease_token = null, updated_at = clock_timestamp() where match_id = p_target;
    end if;
  else return false;
  end if;
  return true;
end;
$$;

revoke all on function public.sc_ai_claim(text,uuid,uuid,text,text,text,boolean),
  public.sc_ai_lease(text,uuid,uuid,text,uuid,jsonb,text,text) from public, anon, authenticated;
grant execute on function public.sc_ai_claim(text,uuid,uuid,text,text,text,boolean),
  public.sc_ai_lease(text,uuid,uuid,text,uuid,jsonb,text,text) to service_role;

create function sc_gateway.safe_receipt(data jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_object_agg(key, value), '{}'::jsonb) from jsonb_each(data)
  where key in ('id','inviteId','circleId','roundId','matchId','userId','memberId','messageId','clientMessageId',
    'status','version','revision','currentVersion','scheduledVersion','expectedVersion','proposalVersion',
    'inputHash','kind','optState','poolState','linkReissueRequired','createdAt','approvedAt','matchIds')
  and case jsonb_typeof(value)
    when 'array' then key = 'matchIds' and not exists(select from jsonb_array_elements_text(value) id
      where id !~ '^[a-f0-9-]{36}$')
    when 'string' then length(value #>> '{}') <= 100
    else jsonb_typeof(value) in ('number','boolean','null')
  end;
$$;

create function public.sc_api(p_method text, p_path text[], p_body jsonb, p_request_id uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  route text;
  v_operation text;
  body jsonb := coalesce(p_body,'{}'::jsonb);
  fingerprint text;
  prior public.mutation_receipts;
  data jsonb;
  projection jsonb;
  receipt jsonb;
  lane text;
  is_invite boolean;
  can_repeat_read boolean;
  domain_replay boolean;
  replayed boolean := false;
  read_only boolean;
  session_id text := auth.jwt()->>'session_id';
begin
  if not sc_gateway.verified(actor) or (session_id is not null and not exists (
    select from auth.sessions s where s.id::text = session_id and s.user_id = actor
      and (s.not_after is null or s.not_after > clock_timestamp()))) then raise exception 'unauthenticated'; end if;
  if p_method is null or p_method not in ('GET','POST','PUT','DELETE') or cardinality(p_path) not between 1 and 4
    or array_ndims(p_path) is distinct from 1 or array_lower(p_path,1) is distinct from 1
    or exists(select from unnest(p_path) part where part is null or part !~ '^[a-z0-9-]{1,48}$') then
    raise exception 'not_found';
  end if;
  if jsonb_typeof(body) is distinct from 'object' or octet_length(body::text) > 18000 then raise exception 'invalid_input'; end if;
  route := array_to_string(p_path,'/');
  v_operation := p_method || ' ' || route;
  lane := case
    when p_path[1] in ('rounds','matches') or (p_path[1] = 'curator' and p_path[2] in ('rounds','matches','venues')) then 'round'
    when p_path[1] in ('me','circle','applications','memberships','invites','connections','reports','curator') then 'member'
  end;
  if lane is null then raise exception 'not_found'; end if;
  is_invite := v_operation = 'POST invites' or (p_method = 'POST' and p_path[1] = 'invites' and p_path[3] = 'reissue');
  can_repeat_read := v_operation = 'POST me/summary' or (p_method = 'POST' and p_path[1] = 'matches' and p_path[3] = 'brief');
  domain_replay := (p_method = 'POST' and p_path[1] = 'matches' and p_path[3] = 'messages')
    or (p_method = 'POST' and p_path[1:2] = array['curator','rounds'] and p_path[4] = 'run');
  read_only := p_method = 'GET' or v_operation = 'POST invites/inspect'
    or (p_method = 'POST' and p_path[1:2] = array['curator','rounds'] and p_path[4] = 'preview');
  if not read_only then
    if p_request_id is null then raise exception 'invalid_input'; end if;
    fingerprint := sc_gateway.hash(body);
    -- A receipt lock has no dependencies on any domain rows and is always acquired first.
    perform pg_advisory_xact_lock(hashtextextended(actor || ':' || v_operation || ':' || p_request_id,0));
    select * into prior from public.mutation_receipts where actor_id = actor and operation = v_operation
      and request_id = p_request_id;
    if found then
      if prior.body_hash <> fingerprint then raise exception 'idempotency_conflict'; end if;
      if not (can_repeat_read or domain_replay) then return jsonb_build_object('data',prior.result); end if;
      replayed := true;
    end if;
  end if;
  perform set_config('stanconnect.request_id',coalesce(p_request_id::text,''),true);
  if v_operation = 'POST me/summary' then
    data := sc_gateway.summary_view(actor,true);
  elsif v_operation = 'POST me/summary/approve' then
    data := sc_gateway.approve_summary(actor,body);
  elsif p_method = 'POST' and p_path[1] = 'matches' and p_path[3] = 'brief' and cardinality(p_path) = 3 then
    data := sc_gateway.pair_access(actor,p_path[2]::uuid,false);
    if data->'curator' = 'true'::jsonb then
      insert into public.audit_events(circle_id,actor_id,target_id,action,metadata)
        values((data->>'circleId')::uuid,actor,p_path[2]::uuid,'curator_match_brief_read','{}');
    end if;
  else
    if p_path[1:2] = array['curator','rounds'] and p_path[4] = 'preview' then
      body := body - 'evaluationAt';
    end if;
    data := case lane when 'member' then public.sc_member(p_method,p_path,body)
      else public.sc_round(p_method,p_path,body) end;
    if data is not null and not data ? 'error' and p_method = 'GET' then
      if v_operation = 'GET me' and jsonb_typeof(data) = 'object' then
        data := data || jsonb_build_object('summary',sc_gateway.summary_view(actor));
      elsif (p_path[1] = 'matches' and cardinality(p_path) = 2)
        or (p_path[1:2] = array['curator','matches'] and cardinality(p_path) = 3) then
        projection := sc_gateway.pair_access(actor,p_path[cardinality(p_path)]::uuid,false);
        data := (data - 'briefInput') || jsonb_build_object('brief',projection);
      end if;
    end if;
  end if;
  if data is null then raise exception 'not_found'; end if;
  if jsonb_typeof(data) = 'object' and data ? 'error' then return data; end if;

  if not read_only then
    receipt := case when jsonb_typeof(data) = 'object' then sc_gateway.safe_receipt(data) else '{}' end;
    if is_invite then
      receipt := receipt || jsonb_build_object('inviteId',coalesce(data->'inviteId',data->'id'),
        'link',null,'linkReissueRequired',true);
    end if;
    insert into public.mutation_receipts(actor_id,operation,request_id,body_hash,result)
      values(actor,v_operation,p_request_id,fingerprint,receipt) on conflict do nothing;
  end if;
  return jsonb_build_object('data',data,'replayed',replayed);
end;
$$;

revoke all on function public.sc_api(text,text[],jsonb,uuid) from public, anon;
grant execute on function public.sc_api(text,text[],jsonb,uuid) to authenticated;
