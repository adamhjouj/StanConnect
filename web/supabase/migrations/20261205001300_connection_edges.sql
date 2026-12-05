begin;

-- Two kinds of edge from a person: 'contact' (someone in their address book, they know them) and
-- 'inspo' (a creator whose content inspires them, they don't know them). Only the Bun API touches
-- this table, with the service role, after it has authorized the actor.
create table public.connection_edges (
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('contact', 'inspo')),
  -- The device's contact ID for a contact, the Instagram handle for an inspo.
  key text not null check (char_length(key) between 1 and 120),
  name text check (char_length(name) <= 100),
  -- Their Instagram handle when known. Matching joins edges on it.
  handle text check (handle ~ '^[a-z0-9._]{1,30}$'),
  profiles jsonb not null default '[]'::jsonb,
  place jsonb,
  avatar text check (avatar ~ '^https://' and char_length(avatar) <= 512),
  -- A city from the contact card, for the background worker to geocode.
  hint text check (char_length(hint) <= 120),
  -- pending: a linked contact the background worker has not looked up yet.
  status text not null default 'ready' check (status in ('pending', 'ready')),
  created_at timestamptz not null default clock_timestamp(),
  primary key (user_id, kind, key)
);
create index connection_edges_handle on public.connection_edges (kind, handle) where handle is not null;

alter table public.connection_edges enable row level security;
revoke all on public.connection_edges from public, anon, authenticated;
grant select, insert, update, delete on public.connection_edges to service_role;

-- What ties the actor to each other admitted member of the circle, through both kinds of edge:
--   contact: one of them has the other in their contacts.
--   inspires: the actor has an inspo edge to them.
--   mutualContacts: how many contacts both have.
--   inspo: up to three creators that inspire both. Inspo Groups count as inspo edges.
-- Members with no tie are left out.
-- ponytail: reads every member's edges on each call. Fine for one circle; precompute if it grows.
create function public.sc_connection_ties(p_actor uuid, p_circle uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with inspo as (
    select user_id, handle from public.connection_edges where kind = 'inspo' and handle is not null
    union select user_id, inspiration_handle from public.memberships
      where circle_id = p_circle and inspiration_handle is not null
    union select user_id, handle from public.creator_group_follows where circle_id = p_circle
  ), contacts as (
    select distinct user_id, handle from public.connection_edges where kind = 'contact' and handle is not null
  ), others as (
    select m.user_id, i.handle from public.memberships m
    left join sc_instagram_private.identities i on i.user_id = m.user_id
    where m.circle_id = p_circle and m.status = 'admitted' and m.user_id <> p_actor
      and not public.sc_member_blocked(p_circle, p_actor, m.user_id)
  ), ties as (
    select o.user_id,
      exists (select 1 from contacts c where c.user_id = p_actor and c.handle = o.handle)
        or exists (select 1 from contacts c join sc_instagram_private.identities me
          on me.user_id = p_actor and me.handle = c.handle where c.user_id = o.user_id) as contact,
      exists (select 1 from inspo a where a.user_id = p_actor and a.handle = o.handle) as inspires,
      (select count(*) from contacts a join contacts b on b.handle = a.handle
        where a.user_id = p_actor and b.user_id = o.user_id)::integer as mutual,
      array(select a.handle from inspo a join inspo b on b.handle = a.handle
        where a.user_id = p_actor and b.user_id = o.user_id order by a.handle limit 3) as inspo
    from others o
  )
  select coalesce(jsonb_agg(jsonb_build_object('userId', user_id, 'contact', contact, 'inspires', inspires,
    'mutualContacts', mutual, 'inspo', inspo)), '[]'::jsonb)
  from ties where contact or inspires or mutual > 0 or cardinality(inspo) > 0;
$$;

revoke all on function public.sc_connection_ties(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.sc_connection_ties(uuid, uuid) to service_role;

commit;
