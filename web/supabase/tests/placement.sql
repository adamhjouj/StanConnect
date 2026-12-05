begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(11);

insert into public.circles (id, name, created_at)
values ('c7000000-0000-4000-8000-000000000001', 'Synthetic placement test', '2000-01-01');
insert into auth.users (id, email, email_confirmed_at) values
  ('c7100000-0000-4000-8000-000000000001', 'placement-linked@example.test', now()),
  ('c7100000-0000-4000-8000-000000000002', 'placement-email@example.test', now());
insert into sc_instagram_private.identities (user_id, instagram_id, handle, verified_at)
values ('c7100000-0000-4000-8000-000000000001', '17841409999999991', 'synthetic.linked', now());
insert into public.creator_cards (user_id, display_name, bio, city, stage, niche_tags, strength_tags, need_tags, card_share)
select id, 'Synthetic placement creator', 'Creates short videos', 'Toronto', 'emerging', '{technology}', '{editing}', '{audio}', true
from auth.users where email in ('placement-linked@example.test', 'placement-email@example.test');
insert into public.creator_settings (user_id, profile_complete)
select user_id, true from public.creator_cards where display_name = 'Synthetic placement creator';

select ok(not has_function_privilege('authenticated', 'public.sc_placement_finish(uuid,uuid,text)', 'EXECUTE'),
  'Clients cannot submit a Stanley result directly');
select is(public.sc_placement_job('c7100000-0000-4000-8000-000000000002')->>'status', 'ineligible',
  'An email-only profile cannot start Stanley placement');
select is(public.sc_placement_job('c7100000-0000-4000-8000-000000000001',
  'c7200000-0000-4000-8000-000000000001', array['tech.creator'])->>'status', 'pending',
  'A verified Instagram creator can start placement');
select is(public.sc_placement_job('c7100000-0000-4000-8000-000000000001',
  'c7200000-0000-4000-8000-000000000002', array['other.creator'])->>'requestId', 'c7200000-0000-4000-8000-000000000001',
  'Parallel submissions resume the existing pending request');
select is(public.sc_placement_finish('c7100000-0000-4000-8000-000000000001',
  'c7200000-0000-4000-8000-000000000001', 'arbitrary.handle')->>'status', 'failed',
  'A reply outside the submitted inspirations never admits the creator');
select is(public.sc_placement_job('c7100000-0000-4000-8000-000000000001',
  'c7200000-0000-4000-8000-000000000002', array['tech.creator', 'another.creator'])->>'requestId', 'c7200000-0000-4000-8000-000000000002',
  'A new request can retry failed placement');
select is(public.sc_placement_finish('c7100000-0000-4000-8000-000000000001',
  'c7200000-0000-4000-8000-000000000001', 'tech.creator')->>'status', 'pending',
  'A late reply cannot finish the replacement request');
select is(public.sc_placement_finish('c7100000-0000-4000-8000-000000000001',
  'c7200000-0000-4000-8000-000000000002', 'tech.creator')->>'status', 'joined',
  'The current, validated reply places the creator');
select is(public.sc_placement_finish('c7100000-0000-4000-8000-000000000001',
  'c7200000-0000-4000-8000-000000000002', 'tech.creator')->>'status', 'joined',
  'Finalizing the same reply again returns the existing membership');
select is((select inspiration_handle || ':' || invite_allowance from public.memberships
  where user_id = 'c7100000-0000-4000-8000-000000000001'), 'tech.creator:2',
  'There is one placement membership with the selected group and the default two invitations');

select is(public.sc_creator_feed('c7100000-0000-4000-8000-000000000001',
  'c7000000-0000-4000-8000-000000000001')->'followed', '["another.creator", "tech.creator"]'::jsonb,
  'Feed follows the selected group and the other inspirations submitted during placement');

select * from finish();
rollback;
