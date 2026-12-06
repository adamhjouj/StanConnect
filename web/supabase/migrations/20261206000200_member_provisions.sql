-- An operator can set up a creator's account before they first sign in: their profile, their home Inspo Group and the
-- groups they follow. It is keyed by Instagram handle, because Instagram assigns the account ID only at sign-in, and it
-- applies when that handle is verified and linked. Whoever proves they own the handle gets the account set up.
create table sc_instagram_private.provisions (
  handle text primary key check (handle ~ '^[a-z0-9._]{1,30}$'),
  display_name text not null check (char_length(btrim(display_name)) between 1 and 80),
  bio text not null check (char_length(btrim(bio)) between 1 and 500),
  city text not null default '' check (char_length(city) <= 64),
  stage text not null check (stage in ('emerging', 'building', 'established')),
  niche_tags text[] not null check (public.sc_member_tags(niche_tags)),
  format_tags text[] not null check (public.sc_member_tags(format_tags)),
  strength_tags text[] not null check (cardinality(strength_tags) > 0 and public.sc_member_tags(strength_tags)),
  need_tags text[] not null check (cardinality(need_tags) > 0 and public.sc_member_tags(need_tags)),
  home_group text not null check (home_group ~ '^[a-z0-9._]{1,30}$'),
  follows text[] not null default '{}' check (cardinality(follows) <= 12),
  created_at timestamptz not null default clock_timestamp()
);

create function sc_instagram_private.apply_provision(p_user uuid, p_handle text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v sc_instagram_private.provisions; v_circle uuid;
begin
  select * into v from sc_instagram_private.provisions where handle = p_handle for update;
  if not found then return false; end if;
  -- A profile the creator already made is theirs to keep.
  insert into public.creator_cards (user_id, display_name, bio, city, stage, niche_tags, format_tags, strength_tags, need_tags, card_share)
    values (p_user, btrim(v.display_name), btrim(v.bio), v.city, v.stage, v.niche_tags, v.format_tags, v.strength_tags, v.need_tags, true)
    on conflict (user_id) do nothing;
  insert into public.creator_settings (user_id, pair_evidence_consent, profile_complete) values (p_user, true, true)
    on conflict (user_id) do nothing;
  v_circle := public.sc_member_default_circle(p_user);
  if v_circle is null then raise exception 'sc_operator_no_circle'; end if;
  insert into public.memberships (circle_id, user_id, path, status, admitted_at, inspiration_handle)
    values (v_circle, p_user, 'stanley', 'admitted', clock_timestamp(), v.home_group)
    on conflict (circle_id, user_id) do update set status = 'admitted', inspiration_handle = excluded.inspiration_handle,
      admitted_at = coalesce(public.memberships.admitted_at, excluded.admitted_at)
    where public.memberships.status not in ('suspended', 'rejected');
  insert into public.creator_group_follows (circle_id, user_id, handle)
    select v_circle, p_user, h from unnest(v.follows) h where h <> v.home_group on conflict do nothing;
  insert into public.audit_events (circle_id, actor_id, target_id, action, metadata)
    values (v_circle, null, p_user, 'operator_provision', jsonb_build_object('homeGroup', v.home_group));
  delete from sc_instagram_private.provisions where handle = p_handle;
  return true;
end;
$$;

create function sc_instagram_private.apply_provision_on_link() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform sc_instagram_private.apply_provision(new.user_id, new.handle);
  return null;
end;
$$;
create trigger apply_provision after insert or update of user_id, handle on sc_instagram_private.identities
for each row when (new.user_id is not null) execute function sc_instagram_private.apply_provision_on_link();

-- Saves the setup, and applies it at once if the handle already belongs to an account. Running it again replaces a setup
-- that has not applied yet. p_profile holds displayName, bio, city, stage and the niche, format, strength and need tags.
create function public.sc_operator_provision_member(p_handle text, p_profile jsonb, p_home_group text, p_follows text[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_user uuid; v_handle text := lower(btrim(p_handle));
begin
  if jsonb_typeof(p_profile) is distinct from 'object'
    or exists (select 1 from unnest(array['nicheTags', 'formatTags', 'strengthTags', 'needTags']) k
      where jsonb_typeof(p_profile -> k) is distinct from 'array')
    or exists (select 1 from unnest(coalesce(p_follows, '{}')) h where h is null or h !~ '^[a-z0-9._]{1,30}$') then
    raise exception 'sc_operator_invalid_input';
  end if;
  insert into sc_instagram_private.provisions (handle, display_name, bio, city, stage,
    niche_tags, format_tags, strength_tags, need_tags, home_group, follows)
  values (v_handle, p_profile ->> 'displayName', p_profile ->> 'bio', coalesce(p_profile ->> 'city', ''), p_profile ->> 'stage',
    array(select jsonb_array_elements_text(p_profile -> 'nicheTags')), array(select jsonb_array_elements_text(p_profile -> 'formatTags')),
    array(select jsonb_array_elements_text(p_profile -> 'strengthTags')), array(select jsonb_array_elements_text(p_profile -> 'needTags')),
    lower(btrim(p_home_group)), coalesce(p_follows, '{}'))
  on conflict (handle) do update set display_name = excluded.display_name, bio = excluded.bio, city = excluded.city,
    stage = excluded.stage, niche_tags = excluded.niche_tags, format_tags = excluded.format_tags,
    strength_tags = excluded.strength_tags, need_tags = excluded.need_tags, home_group = excluded.home_group,
    follows = excluded.follows, created_at = clock_timestamp();
  select user_id into v_user from sc_instagram_private.identities where handle = v_handle and user_id is not null
    order by verified_at desc limit 1;
  if v_user is null then return jsonb_build_object('handle', v_handle, 'status', 'pending'); end if;
  perform sc_instagram_private.apply_provision(v_user, v_handle);
  return jsonb_build_object('handle', v_handle, 'status', 'applied', 'userId', v_user);
end;
$$;

revoke all on table sc_instagram_private.provisions from public, anon, authenticated, service_role;
revoke all on function sc_instagram_private.apply_provision(uuid, text), sc_instagram_private.apply_provision_on_link()
  from public, anon, authenticated, service_role;
revoke all on function public.sc_operator_provision_member(text, jsonb, text, text[]) from public, anon, authenticated, service_role;
grant execute on function public.sc_operator_provision_member(text, jsonb, text, text[]) to service_role;
