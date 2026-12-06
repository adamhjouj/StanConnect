-- Starting over used to forget one contact by erasing what Stanley had found, so that he researched them again. If he
-- then failed, the finding was gone. It is now kept and only marked `again`: he is asked again, and what he found
-- before stands if he does not answer. The mark stays on the same contact from one reset to the next.
alter table public.contact_memory add column again boolean not null default false;
update public.contact_memory set again = true where result is null;

-- `p_live` names the contact Stanley researches again, by memory key or name. Null keeps the one already marked, or
-- marks the one he researched last. '-' marks none.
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

  if p_live is null then
    select * into v_live from public.contact_memory m where m.user_id = p_user
      order by m.again desc, m.researched_at desc, m.name limit 1;
  elsif p_live <> '-' then
    select * into v_live from public.contact_memory m
      where m.user_id = p_user and (m.key = p_live or lower(m.name) = lower(btrim(p_live))) order by m.name limit 1;
    if not found then raise exception 'not_found'; end if;
  end if;
  update public.contact_memory set again = coalesce(key = v_live.key, false)
    where user_id = p_user and again <> coalesce(key = v_live.key, false);
  return jsonb_build_object('userId', p_user, 'live', v_live.name,
    'remembered', (select count(*) from public.contact_memory where user_id = p_user and result is not null and not again));
end;
$$;
