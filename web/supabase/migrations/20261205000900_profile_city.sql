begin;

alter table public.creator_cards
  drop constraint creator_cards_city_check,
  alter column city set default '',
  add constraint creator_cards_city_check check (char_length(city) <= 64 and (city = '' or city ~ '[^[:space:]]'));

-- Earlier drafts received Toronto automatically. Ask for a city when their owners finish onboarding.
update public.creator_cards c set city = '', version = c.version + 1
  where c.deleted_at is not null or not exists (
    select 1 from public.creator_settings s where s.user_id = c.user_id and s.profile_complete
  );

create function public.sc_member_clear_deleted_city() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.city := '';
  return new;
end;
$$;
revoke all on function public.sc_member_clear_deleted_city() from public, anon, authenticated, service_role;

create trigger creator_cards_clear_deleted_city before update of deleted_at on public.creator_cards
  for each row when (old.deleted_at is null and new.deleted_at is not null)
  execute function public.sc_member_clear_deleted_city();

create or replace function public.sc_member_save_profile(p_user uuid, p_body jsonb) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_old public.creator_cards;
  v_settings public.creator_settings;
  v_new public.creator_cards;
  v_version integer := (p_body->>'expectedVersion')::integer;
  v_city text := regexp_replace(p_body->>'city', '^[[:space:]]+|[[:space:]]+$', '', 'g');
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
    or jsonb_typeof(p_body->'city') is distinct from 'string' or char_length(v_city) > 64
    or p_body->>'timezone' is null or length(p_body->>'timezone') > 64
    or not exists (select 1 from pg_timezone_names where name = p_body->>'timezone')
    or jsonb_array_length(p_body->'nicheTags') > 5 or jsonb_array_length(p_body->'formatTags') > 5
    or jsonb_array_length(p_body->'strengthTags') > 5 or jsonb_array_length(p_body->'needTags') > 5
    then raise exception 'invalid_input'; end if;

  insert into public.creator_cards as c(user_id, display_name, bio, city, timezone, links, niche_tags, format_tags,
    stage, strength_tags, need_tags, card_share)
  values (p_user, btrim(p_body->>'displayName'), btrim(p_body->>'bio'),
    case when lower(v_city) = 'toronto' then 'Toronto' else v_city end, p_body->>'timezone', p_body->'links',
    public.sc_member_normalize_tags(p_body->'nicheTags'), public.sc_member_normalize_tags(p_body->'formatTags'),
    p_body->>'stage', public.sc_member_normalize_tags(p_body->'strengthTags'), public.sc_member_normalize_tags(p_body->'needTags'),
    (p_body->>'cardShare')::boolean)
  on conflict (user_id) do update set display_name = excluded.display_name, bio = excluded.bio, city = excluded.city,
    timezone = excluded.timezone, links = excluded.links, niche_tags = excluded.niche_tags, format_tags = excluded.format_tags,
    stage = excluded.stage, strength_tags = excluded.strength_tags, need_tags = excluded.need_tags,
    card_share = excluded.card_share, version = c.version + 1
  returning * into v_new;

  v_complete := v_new.display_name <> '' and v_new.bio <> '' and v_new.city <> '' and v_new.stage is not null and v_new.card_share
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
commit;
