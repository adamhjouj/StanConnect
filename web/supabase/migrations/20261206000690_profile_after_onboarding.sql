begin;

-- A linked creator can join while Stanley is still drafting their private card.
create or replace function public.sc_placement_eligible(p_user uuid, p_circle uuid) returns boolean
language sql stable set search_path = '' as $$
  select p_circle is not null and sc_gateway.verified(p_user)
    and exists (select 1 from public.circles where id = p_circle and active)
    and exists (select 1 from sc_instagram_private.identities where user_id = p_user)
    and not exists (select 1 from public.creator_cards where user_id = p_user and deleted_at is not null)
    and not exists (select 1 from public.memberships where user_id = p_user)
    and not exists (select 1 from public.curator_roles where user_id = p_user);
$$;

create or replace function public.sc_placement(p_user uuid, p_inspirations text[] default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_circle uuid;
begin
  if p_inspirations is not null then perform public.sc_member_lock_profile(p_user); end if;
  v_circle := public.sc_member_default_circle(p_user);
  if not public.sc_placement_eligible(p_user, v_circle) then
    if public.sc_member_is_admitted(v_circle, p_user) then return jsonb_build_object('status', 'joined'); end if;
    return jsonb_build_object('status', 'ineligible');
  end if;
  if p_inspirations is null then return jsonb_build_object('status', 'ready'); end if;
  if coalesce(cardinality(p_inspirations), 0) not between 1 and 12
    or exists (select 1 from unnest(p_inspirations) h where h is null or h !~ '^[a-z0-9._]{1,30}$') then
    raise exception 'invalid_input';
  end if;

  -- Membership requires a card row. The defaults keep the card private until its owner shares it.
  insert into public.creator_cards (user_id) values (p_user) on conflict (user_id) do nothing;
  insert into public.memberships (circle_id, user_id, path, status, admitted_at, inspiration_handle)
    values (v_circle, p_user, 'stanley', 'admitted', clock_timestamp(), p_inspirations[1]);
  insert into public.creator_group_follows (circle_id, user_id, handle)
    select v_circle, p_user, h from unnest(p_inspirations) h where h <> p_inspirations[1] on conflict do nothing;
  insert into public.audit_events (circle_id, actor_id, target_id, action, metadata)
    values (v_circle, p_user, p_user, 'inspo_placement', jsonb_build_object('homeGroup', p_inspirations[1]));
  return jsonb_build_object('status', 'joined');
end;
$$;

create or replace function public.sc_member_me(p_user uuid, p_circle uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('userId', p_user,
    'instagramHandle', (select handle from sc_instagram_private.identities where user_id = p_user),
    'hasVerifiedEmail', public.sc_member_verified_email(p_user) is not null,
    'profile', (select public.sc_member_format_card(c) from public.creator_cards c where c.user_id = p_user and c.deleted_at is null),
    'settings', (select public.sc_member_format_settings(s) from public.creator_settings s where s.user_id = p_user),
    'membership', (select public.sc_member_format_membership(m) from public.memberships m where (m.circle_id, m.user_id) = (p_circle, p_user)),
    'circle', (select public.sc_member_format_circle(c) from public.circles c where c.id = p_circle),
    'curator', public.sc_member_curator_circle(p_user) is not null,
    'destination', case
      when public.sc_member_is_admitted(p_circle, p_user) then '/circle'
      when public.sc_placement_eligible(p_user, p_circle) then '/placement'
      when not public.sc_member_is_complete(p_user) then '/onboarding'
      when exists (select 1 from public.memberships m where (m.circle_id, m.user_id) = (p_circle, p_user)) then '/application'
      else '/apply' end,
    'evidence', public.sc_member_owned_evidence(p_user),
    'summary', (select public.sc_member_format_summary(s) from public.creator_summaries s
      join public.creator_settings cs using (user_id) where s.user_id = p_user and (s.origin <> 'ai' or cs.ai_consent)));
$$;

commit;
