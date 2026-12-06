-- Who a creator is, as Stanley found it: their public name, where they are based and what they make. A creator is public
-- and the same for everyone, so one answer serves every member who adds them. `requested_by` is the member whose pick
-- sent Stanley to look, and `requested_at` names his request, so asking again later is a new one.
create table public.creator_profiles (
  handle text primary key check (handle ~ '^[a-z0-9._]{1,30}$'),
  status text not null default 'pending' check (status in ('pending', 'ready', 'failed')),
  name text check (char_length(name) <= 65),
  about text check (char_length(about) <= 280),
  place jsonb,
  requested_by uuid references auth.users(id) on delete set null,
  requested_at timestamptz not null default clock_timestamp(),
  finished_at timestamptz
);
alter table public.creator_profiles enable row level security;
revoke all on public.creator_profiles from public, anon, authenticated;
grant select, insert, update, delete on public.creator_profiles to service_role;

-- Starting over also forgets the creators this member sent Stanley to look up, so adding them again has him look again.
create or replace function public.sc_demo_reset(p_user uuid, p_live text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_live public.contact_memory;
begin
  if exists (select 1 from public.curator_roles where user_id = p_user) then raise exception 'state_conflict'; end if;
  delete from public.group_photos where id in (
    select photo from public.group_xp where p_user in (user_id, partner, met) and photo is not null);
  delete from public.group_xp where p_user in (user_id, partner, met);
  delete from public.group_checkins where user_id = p_user;
  delete from public.meet_messages where p_user in (a, b);
  delete from public.meet_plans where p_user in (a, b);
  delete from public.meet_wants where p_user in (from_user, to_user);
  update public.meet_settings set dismissed = array_remove(dismissed, p_user) where p_user = any(dismissed);
  update public.meet_settings set dismissed = '{}' where user_id = p_user;
  delete from sc_push_private.queue where p_user in (user_id, about);
  delete from public.connection_edges where user_id = p_user;
  delete from public.creator_profiles where requested_by = p_user;
  delete from public.creator_group_follows where user_id = p_user;
  -- A member with invitations, introductions or blocks has history this cannot undo, and the delete says so.
  begin
    delete from public.memberships where user_id = p_user;
  exception when foreign_key_violation then raise exception 'state_conflict';
  end;

  if p_live is distinct from '-' then
    select * into v_live from public.contact_memory m
      where m.user_id = p_user and m.result is not null and (p_live is null or m.key = p_live or lower(m.name) = lower(btrim(p_live)))
      order by coalesce((m.result ->> 'attempts')::integer, 0), m.name limit 1;
    if found then update public.contact_memory set result = null where (user_id, key) = (p_user, v_live.key); end if;
  end if;
  return jsonb_build_object('userId', p_user, 'live', v_live.name,
    'remembered', (select count(*) from public.contact_memory where user_id = p_user and result is not null));
end;
$$;
