begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(20);

insert into public.circles (id, name, created_at)
values ('c8000000-0000-4000-8000-000000000001', 'Synthetic Inspo Group test', '2000-01-01');
insert into auth.users (id, email, email_confirmed_at, is_anonymous) values
  ('c8100000-0000-4000-8000-000000000001', 'joiner@example.test', now(), false),
  ('c8100000-0000-4000-8000-000000000002', null, null, true);
insert into public.creator_cards (user_id, display_name, bio, city, stage, niche_tags, strength_tags, need_tags, card_share)
values ('c8100000-0000-4000-8000-000000000001', 'Leon', 'Builds apps', 'Toronto', 'building', '{tech}', '{editing}', '{audio}', true);
insert into public.creator_settings (user_id, profile_complete) values ('c8100000-0000-4000-8000-000000000001', true);

select ok(not has_function_privilege('service_role', 'sc_push_private.group_joined(uuid,uuid,text)', 'EXECUTE'),
  'The push queue is written only by its triggers');
select ok(not has_function_privilege('authenticated', 'public.sc_operator_provision_member(text,jsonb,text,text[])', 'EXECUTE'),
  'Members cannot set up accounts');

set local role service_role;
select is(public.sc_operator_provision_member('Synthetic.Parth', '{"displayName": "Parth", "bio": "Tech videos",
  "city": "Toronto", "stage": "established", "nicheTags": ["tech"], "formatTags": ["short video"],
  "strengthTags": ["editing"], "needTags": ["collaborators"]}', 'nicktarmo', array['chrispathway', 'nicktarmo']) ->> 'status',
  'pending', 'A handle that has not signed in waits for its owner');
reset role;

-- Linking Instagram is what sc_instagram_link does once the handle is verified.
insert into sc_instagram_private.identities (instagram_id, user_id, handle, verified_at)
values ('17841409999999981', 'c8100000-0000-4000-8000-000000000002', 'synthetic.parth', now());
select is((select status || ':' || inspiration_handle from public.memberships
  where user_id = 'c8100000-0000-4000-8000-000000000002'), 'admitted:nicktarmo',
  'Signing in with the handle admits them to their home Inspo Group');
select is(array(select handle from public.creator_group_follows where user_id = 'c8100000-0000-4000-8000-000000000002'),
  array['chrispathway'], 'They follow the other groups');
select ok(public.sc_member_is_complete('c8100000-0000-4000-8000-000000000002'), 'Their profile is complete');
select is((select count(*)::int from sc_instagram_private.provisions), 0, 'The setup applies once');
select is((select count(*)::int from sc_push_private.queue), 0, 'Nobody else is in their groups yet');

insert into public.meet_settings (user_id, push_token)
values ('c8100000-0000-4000-8000-000000000002', 'ExponentPushToken[synthetic]');
insert into sc_instagram_private.identities (instagram_id, user_id, handle, verified_at)
values ('17841409999999982', 'c8100000-0000-4000-8000-000000000001', 'synthetic.leon', now());
-- Leon picks @chrispathway first, so it is his home group, and @nicktarmo is Parth's.
select is(public.sc_placement('c8100000-0000-4000-8000-000000000001', array['chrispathway', 'nicktarmo'])->>'status',
  'joined', 'Picking two groups joins both at once');
select is(array(select title from sc_push_private.queue where user_id = 'c8100000-0000-4000-8000-000000000002'),
  array['Leon just joined @nicktarmo’s Inspo Group'],
  'Placement into two shared groups notifies once, naming the member''s own home group');

set local role service_role;
select is((select array_agg(token || ' ' || path) from public.sc_push_take()), array['ExponentPushToken[synthetic] /meet'],
  'The API takes the push with its device token');
select is((select count(*)::int from public.sc_push_take()), 0, 'A push is taken once');
reset role;

-- A later join is a transaction of its own. The test is one transaction, so the earlier one is moved into the past.
delete from public.creator_group_follows where user_id = 'c8100000-0000-4000-8000-000000000001';
update sc_push_private.queue set created_at = now() - interval '30 seconds';
insert into public.creator_group_follows (circle_id, user_id, handle)
values ('c8000000-0000-4000-8000-000000000001', 'c8100000-0000-4000-8000-000000000001', 'nicktarmo');
select is((select count(*)::int from sc_push_private.queue where sent_at is null), 1,
  'Joining a shared group again, even seconds later, notifies again');

-- The demo reset takes Leon out of every group. Joining @nicktarmo after it tells Parth again.
-- Parth's notifications from the last run, such as the meetup being set, name nobody in `about`.
insert into sc_push_private.queue (user_id, title, body, path) values ('c8100000-0000-4000-8000-000000000002',
  'It’s set. You’re meeting Leon at Stan HQ', 'See you there.', '/meet/chat/c8100000-0000-4000-8000-000000000001');
select is(public.sc_demo_reset('c8100000-0000-4000-8000-000000000001', '-') ->> 'userId', 'c8100000-0000-4000-8000-000000000001',
  'The demo reset takes Leon out of his groups');
select is((select count(*)::int from sc_push_private.queue where about = 'c8100000-0000-4000-8000-000000000001'), 0,
  'It clears the notifications about him');
select is((select count(*)::int from sc_push_private.queue where user_id = 'c8100000-0000-4000-8000-000000000002'), 0,
  'It clears every notification Parth has, so his phone starts clean too');
select is(public.sc_placement('c8100000-0000-4000-8000-000000000001', array['chrispathway', 'nicktarmo'])->>'status',
  'joined', 'He goes through placement again');
select is(array(select title from sc_push_private.queue where user_id = 'c8100000-0000-4000-8000-000000000002' and sent_at is null),
  array['Leon just joined @nicktarmo’s Inspo Group'], 'Rejoining @nicktarmo after a demo reset notifies Parth again');

-- Resetting twice in a row: Leon is in no group the second time, and Parth's notifications still go.
select public.sc_demo_reset('c8100000-0000-4000-8000-000000000001', '-') ->> 'userId';
insert into sc_push_private.queue (user_id, title, body, path)
values ('c8100000-0000-4000-8000-000000000002', 'Fresh spots to swipe', 'Open Meet.', '/meet');
select public.sc_demo_reset('c8100000-0000-4000-8000-000000000001', '-') ->> 'userId';
select is((select count(*)::int from sc_push_private.queue where user_id = 'c8100000-0000-4000-8000-000000000002'), 0,
  'A second reset in a row still clears Parth''s notifications');

-- With no active circle the setup cannot apply, and the sign-in still links.
update public.circles set active = false;
set local role service_role;
select public.sc_operator_provision_member('synthetic.later', '{"displayName": "Later", "bio": "Tech videos",
  "stage": "emerging", "nicheTags": ["tech"], "formatTags": [], "strengthTags": ["editing"], "needTags": ["audio"]}',
  'nicktarmo', '{}');
reset role;
insert into auth.users (id, is_anonymous) values ('c8100000-0000-4000-8000-000000000003', true);
insert into sc_instagram_private.identities (instagram_id, user_id, handle, verified_at)
values ('17841409999999983', 'c8100000-0000-4000-8000-000000000003', 'synthetic.later', now());
select is((select count(*)::int from sc_instagram_private.provisions where handle = 'synthetic.later'), 1,
  'A setup that cannot apply waits without blocking the sign-in');

select * from finish();
rollback;
