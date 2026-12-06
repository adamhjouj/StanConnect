-- An account set up before its owner signs in can also say which look their Montage Pitches are cut in. A pitch cut
-- for them ahead of time in that look is then the one they send, without them picking the look first.
alter table sc_instagram_private.provisions add column montage_style text
  check (montage_style in ('clean', 'anime', 'sports', 'retro'));

create or replace function sc_instagram_private.apply_provision(p_user uuid, p_handle text) returns boolean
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
  -- A look the creator already picked is theirs to keep, like their profile.
  if v.montage_style is not null then
    insert into public.meet_settings (user_id, montage_style) values (p_user, v.montage_style) on conflict (user_id) do nothing;
  end if;
  insert into public.audit_events (circle_id, actor_id, target_id, action, metadata)
    values (v_circle, null, p_user, 'operator_provision', jsonb_build_object('homeGroup', v.home_group));
  delete from sc_instagram_private.provisions where handle = p_handle;
  return true;
end;
$$;

-- p_profile may also hold montageStyle.
create or replace function public.sc_operator_provision_member(p_handle text, p_profile jsonb, p_home_group text, p_follows text[])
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
    niche_tags, format_tags, strength_tags, need_tags, home_group, follows, montage_style)
  values (v_handle, p_profile ->> 'displayName', p_profile ->> 'bio', coalesce(p_profile ->> 'city', ''), p_profile ->> 'stage',
    array(select jsonb_array_elements_text(p_profile -> 'nicheTags')), array(select jsonb_array_elements_text(p_profile -> 'formatTags')),
    array(select jsonb_array_elements_text(p_profile -> 'strengthTags')), array(select jsonb_array_elements_text(p_profile -> 'needTags')),
    lower(btrim(p_home_group)), coalesce(p_follows, '{}'), p_profile ->> 'montageStyle')
  on conflict (handle) do update set display_name = excluded.display_name, bio = excluded.bio, city = excluded.city,
    stage = excluded.stage, niche_tags = excluded.niche_tags, format_tags = excluded.format_tags,
    strength_tags = excluded.strength_tags, need_tags = excluded.need_tags, home_group = excluded.home_group,
    follows = excluded.follows, montage_style = excluded.montage_style, created_at = clock_timestamp();
  select user_id into v_user from sc_instagram_private.identities where handle = v_handle and user_id is not null
    order by verified_at desc limit 1;
  if v_user is null then return jsonb_build_object('handle', v_handle, 'status', 'pending'); end if;
  perform sc_instagram_private.apply_provision(v_user, v_handle);
  return jsonb_build_object('handle', v_handle, 'status', 'applied', 'userId', v_user);
end;
$$;

-- The look waiting in a setup counts for a pitch cut before its owner signs in.
create or replace function public.sc_operator_meet_person(p_handle text) returns jsonb
language sql stable security definer set search_path = '' as $$
  with h as (select lower(btrim(p_handle)) as handle), u as (
    select i.user_id from sc_instagram_private.identities i, h
      where i.handle = h.handle and i.user_id is not null order by i.verified_at desc limit 1)
  select coalesce(
    (select jsonb_build_object('handle', h.handle, 'userId', c.user_id, 'name', c.display_name,
      'card', jsonb_build_object('bio', c.bio, 'niches', c.niche_tags, 'formats', c.format_tags, 'strengths', c.strength_tags, 'needs', c.need_tags),
      'groups', array(select m.inspiration_handle from public.memberships m
          where m.user_id = c.user_id and m.status = 'admitted' and m.inspiration_handle is not null
        union select f.handle from public.creator_group_follows f where f.user_id = c.user_id),
      'style', (select s.montage_style from public.meet_settings s where s.user_id = c.user_id),
      'circle', public.sc_member_default_circle(c.user_id))
    from u join public.creator_cards c on c.user_id = u.user_id cross join h),
    (select jsonb_build_object('handle', p.handle, 'userId', null, 'name', p.display_name,
      'card', jsonb_build_object('bio', p.bio, 'niches', p.niche_tags, 'formats', p.format_tags, 'strengths', p.strength_tags, 'needs', p.need_tags),
      'groups', array_prepend(p.home_group, p.follows), 'style', p.montage_style,
      'circle', (select c.id from public.circles c where c.active order by c.is_demo, c.created_at, c.id limit 1))
    from sc_instagram_private.provisions p join h on p.handle = h.handle));
$$;
