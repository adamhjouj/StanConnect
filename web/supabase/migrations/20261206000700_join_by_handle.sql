begin;

-- Anyone signed in can open the feed and join an Inspo Group by typing its creator's handle. The first group someone
-- joins makes them a member with that group as their home group, as picking groups in onboarding does. Only an
-- account that a curator suspended, that withdrew or that deleted its card is turned away.
create or replace function public.sc_creator_feed(p_actor uuid, p_circle uuid, p_handle text default null, p_following boolean default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  home_group text;
begin
  if not exists (select 1 from public.circles where id = p_circle and active)
    or exists (select 1 from public.creator_cards where user_id = p_actor and deleted_at is not null)
    or exists (select 1 from public.memberships
      where (circle_id, user_id) = (p_circle, p_actor) and status in ('suspended', 'withdrawn'))
  then raise exception 'forbidden'; end if;

  if p_following is not null then
    if p_handle is null or p_handle !~ '^[a-z0-9._]{1,30}$' then raise exception 'invalid_input'; end if;
    perform public.sc_member_lock_profile(p_actor);
    if p_following and sc_gateway.verified(p_actor)
      and not exists (select 1 from public.creator_cards where user_id = p_actor and deleted_at is not null) then
      -- Membership requires a card row. The defaults keep the card private until its owner shares it.
      insert into public.creator_cards (user_id) values (p_actor) on conflict (user_id) do nothing;
      insert into public.memberships as m (circle_id, user_id, path, status, admitted_at, inspiration_handle)
        values (p_circle, p_actor, 'stanley', 'admitted', clock_timestamp(), p_handle)
        on conflict (circle_id, user_id) do update set status = 'admitted', admitted_at = excluded.admitted_at,
          inspiration_handle = coalesce(m.inspiration_handle, excluded.inspiration_handle),
          reviewed_by = null, public_reason = null, version = m.version + 1
        where m.status not in ('admitted', 'suspended', 'withdrawn');
      if found then
        insert into public.audit_events (circle_id, actor_id, target_id, action, metadata)
          values (p_circle, p_actor, p_actor, 'inspo_placement', jsonb_build_object('homeGroup', p_handle));
      end if;
    end if;
    if not public.sc_member_is_admitted(p_circle, p_actor) then raise exception 'forbidden'; end if;
  end if;

  select m.inspiration_handle into home_group from public.memberships m
    where (m.circle_id, m.user_id) = (p_circle, p_actor) and m.status = 'admitted';

  if p_following and p_handle is distinct from home_group then
    if (select count(*) from public.creator_group_follows where (circle_id, user_id) = (p_circle, p_actor)) >= 12
      and not exists (select 1 from public.creator_group_follows
        where (circle_id, user_id, handle) = (p_circle, p_actor, p_handle))
      then raise exception 'follow_limit'; end if;
    insert into public.creator_group_follows (circle_id, user_id, handle)
      values (p_circle, p_actor, p_handle) on conflict do nothing;
  elsif not p_following then
    if p_handle = home_group then raise exception 'state_conflict'; end if;
    delete from public.creator_group_follows where (circle_id, user_id, handle) = (p_circle, p_actor, p_handle);
  end if;

  return (
    with followed as (
      select handle from public.creator_group_follows where (circle_id, user_id) = (p_circle, p_actor)
      union select home_group where home_group is not null
    ), catalog as (
      select m.inspiration_handle as handle from public.memberships m
        where m.circle_id = p_circle and m.status = 'admitted' and m.inspiration_handle is not null
      union select f.handle from public.creator_group_follows f join public.memberships m using (circle_id, user_id)
        where f.circle_id = p_circle and m.status = 'admitted'
    )
    select jsonb_build_object(
      'homeGroup', home_group,
      'followed', array(select handle from followed order by handle),
      'discover', array(select handle from catalog where handle not in (select handle from followed) order by handle limit 24)
    )
  );
end;
$$;

commit;
