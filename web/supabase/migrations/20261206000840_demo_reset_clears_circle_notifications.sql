-- A demo reset also clears the notifications of everyone else in the member's circle, so the other phone starts the
-- next run as clean as this one. Before, resetting Leon left Parth's bell full of the last run: "Leon Si wants to meet
-- you too", "Plan your meetup with Leon Si", "It’s set. You’re meeting Leon Si at Stan HQ". Those name nobody in
-- `about`, so deleting the notifications about Leon missed them.
--
-- Otherwise the same as 20261206000660_contact_memory_again.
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
  -- Their notifications, the ones about them, and every notification of the others in their circle. A member already
  -- reset has no membership left, so the circle they would be placed in counts, and a second reset still clears Parth's.
  delete from sc_push_private.queue q
    where p_user in (q.user_id, q.about) or q.user_id in (select m.user_id from public.memberships m
      where m.circle_id in (select circle_id from public.memberships where user_id = p_user
        union select public.sc_member_default_circle(p_user)));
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
