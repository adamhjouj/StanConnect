-- Picking several Inspo Groups at once joins the home group first, and the push names that one. Meet now names the same
-- group: of the groups a newcomer shares with the actor, the first they joined, not the last.
create or replace function public.sc_meet_newcomers(p_actor uuid, p_circle uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with joined as (
    select m.user_id, m.inspiration_handle as handle, coalesce(m.admitted_at, m.created_at) as at
      from public.memberships m where m.circle_id = p_circle and m.status = 'admitted' and m.inspiration_handle is not null
    union all
    select f.user_id, f.handle, f.created_at from public.creator_group_follows f
      join public.memberships m on (m.circle_id, m.user_id) = (f.circle_id, f.user_id)
      where f.circle_id = p_circle and m.status = 'admitted'
  ), newest as (
    select distinct on (theirs.user_id) theirs.user_id, theirs.handle, theirs.at
    from joined mine join joined theirs on theirs.handle = mine.handle and theirs.user_id <> mine.user_id
    where mine.user_id = p_actor and theirs.at > mine.at and theirs.at > clock_timestamp() - interval '7 days'
      and not public.sc_member_blocked(p_circle, p_actor, theirs.user_id)
    order by theirs.user_id, theirs.at
  )
  select coalesce(jsonb_agg(jsonb_build_object('userId', n.user_id, 'name', c.display_name, 'group', n.handle, 'joinedAt', n.at,
    'handle', (select i.handle from sc_instagram_private.identities i where i.user_id = n.user_id limit 1)) order by n.at desc), '[]'::jsonb)
  from newest n join public.creator_cards c on c.user_id = n.user_id where c.card_share;
$$;
