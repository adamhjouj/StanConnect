-- Every join tells the members already in the group, and names their own home group when the newcomer joined it.
--
-- Before, a member heard about a newcomer at most once every two minutes, about whichever group was announced first:
-- the newcomer's home group. When Leon picked @chrisoh.zip before @nicktarmo in onboarding, Parth, whose home group is
-- @nicktarmo, heard "Leon Si just joined @chrisoh.zip’s Inspo Group", and nothing about @nicktarmo. A second join
-- within two minutes, such as joining @nicktarmo from the feed right after onboarding, told him nothing at all.
--
-- Now the notifications are one per member per join. Placement joins several groups in one transaction, so a member
-- who shares more than one of them still gets a single notification, and it names their home group when it is one of
-- them. A later join is a new transaction and always queues a new notification, so the app drops in a new banner.
create or replace function sc_push_private.group_joined(p_circle uuid, p_user uuid, p_handle text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_name text;
begin
  if p_handle is null or not public.sc_member_is_admitted(p_circle, p_user) then return; end if;
  select nullif(btrim(c.display_name), '') into v_name from public.creator_cards c where c.user_id = p_user;

  -- Already told about this join, in this transaction, about another group: name the member's own home group instead.
  -- Nobody has seen that notification yet, since the transaction hasn't committed.
  update sc_push_private.queue q
    set title = format('%s just joined @%s’s Inspo Group', coalesce(v_name, 'A creator'), p_handle)
    from public.memberships m
    where m.circle_id = p_circle and m.status = 'admitted' and m.user_id <> p_user and m.inspiration_handle = p_handle
      and (q.user_id, q.about) = (m.user_id, p_user) and q.path = '/meet' and q.created_at >= now();

  insert into sc_push_private.queue (user_id, about, title, body, path)
    select m.user_id, p_user, format('%s just joined @%s’s Inspo Group', coalesce(v_name, 'A creator'), p_handle),
      'You’re in it too, so you might click. Open Meet to watch their montage.', '/meet'
    from public.memberships m
    where m.circle_id = p_circle and m.status = 'admitted' and m.user_id <> p_user
      and (m.inspiration_handle = p_handle or exists (select 1 from public.creator_group_follows f
        where (f.circle_id, f.user_id, f.handle) = (p_circle, m.user_id, p_handle)))
      -- One notification per member for one join. now() is when this transaction started.
      and not exists (select 1 from sc_push_private.queue q
        where (q.user_id, q.about) = (m.user_id, p_user) and q.path = '/meet' and q.created_at >= now());
end;
$$;

revoke all on function sc_push_private.group_joined(uuid, uuid, text) from public, anon, authenticated, service_role;
