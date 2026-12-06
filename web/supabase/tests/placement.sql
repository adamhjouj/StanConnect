begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(19);

insert into public.circles (id, name, created_at)
values ('c7000000-0000-4000-8000-000000000001', 'Synthetic placement test', '2000-01-01');
insert into auth.users (id, email, email_confirmed_at) values
  ('c7100000-0000-4000-8000-000000000001', 'placement-linked@example.test', now()),
  ('c7100000-0000-4000-8000-000000000002', 'placement-email@example.test', now());
insert into sc_instagram_private.identities (user_id, instagram_id, handle, verified_at)
values ('c7100000-0000-4000-8000-000000000001', '17841409999999991', 'synthetic.linked', now());
insert into public.creator_cards (user_id, display_name, bio, city, stage, niche_tags, strength_tags, need_tags, card_share)
select id, 'Synthetic placement creator', 'Creates short videos', 'Toronto', 'emerging', '{technology}', '{editing}', '{audio}', true
from auth.users where email = 'placement-email@example.test';
insert into public.creator_settings (user_id, profile_complete)
select user_id, true from public.creator_cards where display_name = 'Synthetic placement creator';

select ok(not has_function_privilege('authenticated', 'public.sc_placement(uuid,text[])', 'EXECUTE'),
  'Clients cannot place themselves directly');
select is(public.sc_placement('c7100000-0000-4000-8000-000000000002')->>'status', 'ineligible',
  'An email-only profile cannot use placement');
select is(public.sc_placement('c7100000-0000-4000-8000-000000000001')->>'status', 'ready',
  'A verified Instagram creator without a profile can pick Inspo Groups');
select is(public.sc_member_me('c7100000-0000-4000-8000-000000000001',
  'c7000000-0000-4000-8000-000000000001')->>'destination', '/placement', 'The profile draft does not block placement');
select throws_ok($$select public.sc_placement('c7100000-0000-4000-8000-000000000001', array['Not A Handle'])$$,
  'invalid_input', 'Only Instagram handles can be picked');
select is(public.sc_placement('c7100000-0000-4000-8000-000000000001',
  array['tech.creator', 'another.creator', 'tech.creator'])->>'status', 'joined',
  'Picking groups joins them at once, with nobody else in them yet');
select is(public.sc_placement('c7100000-0000-4000-8000-000000000001', array['other.creator'])->>'status', 'joined',
  'Submitting again returns the existing membership');
select ok(public.sc_member_is_admitted('c7000000-0000-4000-8000-000000000001',
  'c7100000-0000-4000-8000-000000000001'), 'The membership is active while the profile is being drafted');
select is((select card_share from public.creator_cards where user_id = 'c7100000-0000-4000-8000-000000000001'),
  false, 'The new member’s card starts private');
select is((select inspiration_handle || ':' || invite_allowance || ':' || path from public.memberships
  where user_id = 'c7100000-0000-4000-8000-000000000001'), 'tech.creator:2:stanley',
  'The first pick is the home group, with the default two invitations');
select is(array(select handle from public.creator_group_follows where user_id = 'c7100000-0000-4000-8000-000000000001'),
  array['another.creator'], 'Each other pick is a follow, written once');
select is(public.sc_creator_feed('c7100000-0000-4000-8000-000000000001',
  'c7000000-0000-4000-8000-000000000001')->'followed', '["another.creator", "tech.creator"]'::jsonb,
  'The feed shows every picked group');
select is((select count(*)::int from public.audit_events
  where target_id = 'c7100000-0000-4000-8000-000000000001' and action = 'inspo_placement'), 1, 'Joining is audited once');

-- Joining by handle is open to anyone signed in: the email-only account that placement turned away.
select is(public.sc_creator_feed('c7100000-0000-4000-8000-000000000002',
  'c7000000-0000-4000-8000-000000000001')->'followed', '[]'::jsonb, 'Someone in no Inspo Group reads an empty feed');
select throws_ok($$select public.sc_creator_feed('c7100000-0000-4000-8000-000000000002',
  'c7000000-0000-4000-8000-000000000001', 'tech.creator', false)$$, 'forbidden', 'There is no group to leave before joining one');
select is(public.sc_creator_feed('c7100000-0000-4000-8000-000000000002',
  'c7000000-0000-4000-8000-000000000001', 'tech.creator', true)->>'homeGroup', 'tech.creator',
  'Typing a creator’s handle joins their group, with no Instagram account or invitation');
select ok(public.sc_member_is_admitted('c7000000-0000-4000-8000-000000000001',
  'c7100000-0000-4000-8000-000000000002'), 'The first group joined makes them a member');
select is(public.sc_creator_feed('c7100000-0000-4000-8000-000000000002',
  'c7000000-0000-4000-8000-000000000001', 'another.creator', true)->'followed',
  '["another.creator", "tech.creator"]'::jsonb, 'The next handle is a follow');
update public.memberships set status = 'suspended' where user_id = 'c7100000-0000-4000-8000-000000000002';
select throws_ok($$select public.sc_creator_feed('c7100000-0000-4000-8000-000000000002',
  'c7000000-0000-4000-8000-000000000001', 'third.creator', true)$$, 'forbidden', 'A suspended account cannot join');

select * from finish();
rollback;
