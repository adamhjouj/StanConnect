create function public.sc_member_normalize_tags(p_tags jsonb) returns text[]
language sql immutable strict set search_path = '' as $$
  select coalesce(array_agg(distinct lower(btrim(t)) order by lower(btrim(t))), '{}') from jsonb_array_elements_text(p_tags) t;
$$;

create function public.sc_member_lock_profile(p_user uuid) returns void
language plpgsql set search_path = '' as $$
begin
  -- A profile can be edited before it has a membership. Existing and active admission
  -- circles must lock first, including any circle that could admit this profile concurrently.
  perform 1 from public.circles c where c.active or exists (
    select 1 from public.memberships m where (m.circle_id, m.user_id) = (c.id, p_user))
  order by c.id for update;
  perform pg_advisory_xact_lock(hashtextextended('member-owner:' || p_user::text, 0));
end;
$$;

create function public.sc_member_invalidate_summary(p_user uuid) returns void
language sql set search_path = '' as $$
  update public.creator_summaries set input_hash = '', result = null, status = 'idle', lease_until = null,
    approved_at = null, origin = 'template', version = version + 1 where user_id = p_user;
$$;

create function public.sc_member_cancel_all(p_user uuid) returns void
language plpgsql set search_path = '' as $$
declare v_circle uuid;
begin
  for v_circle in select circle_id from public.memberships where user_id = p_user order by circle_id loop
    perform public.sc_cancel_member(v_circle, p_user);
  end loop;
end;
$$;

create function public.sc_member_save_profile(p_user uuid, p_body jsonb) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_old public.creator_cards;
  v_settings public.creator_settings;
  v_new public.creator_cards;
  v_version integer := (p_body->>'expectedVersion')::integer;
  v_complete boolean;
  v_count bigint := (p_body->>'followerCount')::bigint;
  v_dated timestamptz := (p_body->>'followerReportedAt')::timestamptz;
begin
  perform public.sc_member_lock_profile(p_user);
  select * into v_old from public.creator_cards where user_id = p_user for update;
  select * into v_settings from public.creator_settings where user_id = p_user for update;
  if v_old.deleted_at is not null then raise exception 'state_conflict'; end if;
  if v_version is distinct from coalesce(v_old.version, 0) then raise exception 'stale_version'; end if;
  if (v_count is null) <> (v_dated is null) or v_count > 9007199254740991 or not isfinite(v_dated)
    or p_body->>'timezone' is null or length(p_body->>'timezone') > 64
    or not exists (select 1 from pg_timezone_names where name = p_body->>'timezone')
    or jsonb_array_length(p_body->'nicheTags') > 5 or jsonb_array_length(p_body->'formatTags') > 5
    or jsonb_array_length(p_body->'strengthTags') > 5 or jsonb_array_length(p_body->'needTags') > 5
    then raise exception 'invalid_input'; end if;

  insert into public.creator_cards as c(user_id, display_name, bio, city, timezone, links, niche_tags, format_tags,
    stage, strength_tags, need_tags, card_share)
  values (p_user, btrim(p_body->>'displayName'), btrim(p_body->>'bio'), p_body->>'city', p_body->>'timezone', p_body->'links',
    public.sc_member_normalize_tags(p_body->'nicheTags'), public.sc_member_normalize_tags(p_body->'formatTags'),
    p_body->>'stage', public.sc_member_normalize_tags(p_body->'strengthTags'), public.sc_member_normalize_tags(p_body->'needTags'),
    (p_body->>'cardShare')::boolean)
  on conflict (user_id) do update set display_name = excluded.display_name, bio = excluded.bio, city = excluded.city,
    timezone = excluded.timezone, links = excluded.links, niche_tags = excluded.niche_tags, format_tags = excluded.format_tags,
    stage = excluded.stage, strength_tags = excluded.strength_tags, need_tags = excluded.need_tags,
    card_share = excluded.card_share, version = c.version + 1
  returning * into v_new;

  v_complete := v_new.display_name <> '' and v_new.bio <> '' and v_new.stage is not null and v_new.card_share
    and cardinality(v_new.niche_tags) + cardinality(v_new.format_tags) > 0
    and cardinality(v_new.strength_tags) > 0 and cardinality(v_new.need_tags) > 0;
  insert into public.creator_settings as s(user_id, ai_consent, pair_evidence_consent, follower_count, follower_reported_at,
    travel_note, profile_complete)
  values (p_user, (p_body->>'aiConsent')::boolean, (p_body->>'pairEvidenceConsent')::boolean, v_count, v_dated,
    nullif(btrim(p_body->>'travelNote'), ''), v_complete)
  on conflict (user_id) do update set ai_consent = excluded.ai_consent, pair_evidence_consent = excluded.pair_evidence_consent,
    follower_count = excluded.follower_count, follower_reported_at = excluded.follower_reported_at,
    travel_note = excluded.travel_note, profile_complete = excluded.profile_complete, version = s.version + 1;

  perform public.sc_member_invalidate_summary(p_user);
  if v_old.card_share and not v_new.card_share then
    perform public.sc_member_cancel_all(p_user);
    perform public.sc_redact_member(p_user, null, 'card');
  elsif v_settings.pair_evidence_consent and (p_body->>'pairEvidenceConsent')::boolean is false then
    perform public.sc_member_cancel_all(p_user);
    perform public.sc_redact_member(p_user, null, 'pair');
  end if;
  if v_settings.ai_consent and (p_body->>'aiConsent')::boolean is false then
    perform public.sc_redact_member(p_user, null, 'ai');
  end if;
  return public.sc_member_me(p_user, public.sc_member_default_circle(p_user));
end;
$$;

create function public.sc_member_save_evidence(p_user uuid, p_method text, p_evidence uuid, p_body jsonb) returns jsonb
language plpgsql set search_path = '' as $$
declare v_old public.content_evidence; v_new public.content_evidence; v_redact boolean := false;
begin
  perform public.sc_member_lock_profile(p_user);
  if not exists (select 1 from public.creator_cards where user_id = p_user and deleted_at is null) then raise exception 'invalid_input'; end if;
  if p_method = 'POST' then
    if (select count(*) from public.content_evidence where owner_id = p_user and deleted_at is null) >= 3 then
      raise exception 'state_conflict';
    end if;
    insert into public.content_evidence(owner_id, kind, text, source_url, pair_share, circle_share)
      values (p_user, p_body->>'kind', btrim(p_body->>'text'), p_body->>'sourceUrl', (p_body->>'pairShare')::boolean,
        (p_body->>'circleShare')::boolean) returning * into v_new;
  else
    select * into v_old from public.content_evidence where id = p_evidence and owner_id = p_user and deleted_at is null for update;
    if not found then raise exception 'not_found'; end if;
    if v_old.revision is distinct from (p_body->>'expectedRevision')::integer then raise exception 'stale_version'; end if;
    if p_method = 'DELETE' then
      update public.content_evidence set deleted_at = clock_timestamp(), revision = revision + 1,
        pair_share = false, circle_share = false where id = v_old.id returning * into v_new;
      v_redact := true;
    else
      update public.content_evidence set kind = p_body->>'kind', text = btrim(p_body->>'text'), source_url = p_body->>'sourceUrl',
        pair_share = (p_body->>'pairShare')::boolean, circle_share = (p_body->>'circleShare')::boolean,
        revision = revision + 1 where id = v_old.id returning * into v_new;
      v_redact := v_old.pair_share and not v_new.pair_share;
    end if;
  end if;
  perform public.sc_member_invalidate_summary(p_user);
  if v_redact then
    if v_old.pair_share and exists (select 1 from public.creator_settings where user_id = p_user and pair_evidence_consent) then
      perform public.sc_member_cancel_all(p_user);
    end if;
    perform public.sc_redact_member(p_user, v_new.id, 'evidence');
  end if;
  if p_method = 'DELETE' then return jsonb_build_object('id', v_new.id, 'revision', v_new.revision); end if;
  return public.sc_member_format_evidence(v_new);
end;
$$;

create function public.sc_member_directory(p_circle uuid, p_user uuid, p_other uuid) returns jsonb
language plpgsql stable set search_path = '' as $$
declare v_card public.creator_cards; v_member public.memberships; v_summary jsonb; v_round jsonb;
begin
  if not public.sc_member_is_admitted(p_circle, p_user) and not public.sc_member_is_curator(p_circle, p_user) then
    if p_other is null then raise exception 'forbidden'; end if;
    raise exception 'not_found';
  end if;
  if p_other is null then
    if to_regprocedure('public.sc_round_circle_projection(uuid,uuid)') is not null then
      v_round := public.sc_round_circle_projection(p_circle, p_user);
    else
      v_round := jsonb_build_object('activeRound', null, 'activeRoundId', null, 'activeMatchId', null, 'completedMeetings', 0);
    end if;
    return jsonb_build_object('circle', (select public.sc_member_format_circle(c) from public.circles c where c.id = p_circle),
      'members', coalesce((select jsonb_agg(public.sc_member_directory_card(c, m, p_user) order by lower(c.display_name), c.user_id)
        from public.memberships m join public.creator_cards c on c.user_id = m.user_id
        where m.circle_id = p_circle and public.sc_member_visible(p_circle, p_user, m.user_id)), '[]'),
      'currentRound', v_round->'activeRound') || v_round;
  end if;
  if not public.sc_member_visible(p_circle, p_user, p_other) then raise exception 'not_found'; end if;
  select * into v_card from public.creator_cards where user_id = p_other;
  select * into v_member from public.memberships where (circle_id, user_id) = (p_circle, p_other);
  -- Summary approval is required. Claims citing private excerpts cannot enter the directory.
  select jsonb_build_object('origin', s.origin, 'result', s.result) into v_summary
    from public.creator_summaries s join public.creator_settings cs using (user_id)
    where s.user_id = p_other and s.approved_at is not null and s.status in ('ready', 'fallback') and (s.origin <> 'ai' or cs.ai_consent)
    and s.result is not null
    and (s.origin <> 'ai' or not exists (select 1 from public.content_evidence e
      where e.owner_id = p_other and not e.circle_share and e.deleted_at is null))
    and not exists (
      select 1 from jsonb_array_elements(s.result->'claims') as claim
      cross join lateral jsonb_array_elements(claim->'evidence') as ref
      where ref->>'evidenceId' like 'excerpt:%' and not exists (
        select 1 from public.content_evidence e
        where e.owner_id = p_other and e.circle_share and e.deleted_at is null
          and 'excerpt:' || e.id::text || ':' || e.revision::text = ref->>'evidenceId'));
  return public.sc_member_directory_card(v_card, v_member, p_user) || jsonb_build_object('summary', v_summary,
    'evidence', coalesce((select jsonb_agg(public.sc_member_format_evidence(e) - 'pairShare' - 'circleShare' order by e.created_at, e.id)
      from public.content_evidence e where e.owner_id = p_other and e.circle_share and e.deleted_at is null), '[]'),
    'connection', (select public.sc_member_format_connection(k, p_user) from public.known_connections k
      where (k.circle_id, k.a, k.b) = (p_circle, least(p_user, p_other), greatest(p_user, p_other))));
end;
$$;
