begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(55);

select ok(not has_schema_privilege('authenticated', 'sc_instagram_private', 'USAGE'), 'Identity and flow data are private');
select ok(not has_function_privilege('anon', 'public.sc_instagram_claim(text)', 'EXECUTE'), 'Anonymous clients cannot claim OAuth state');
select ok(not has_function_privilege('authenticated', 'public.sc_instagram_link(text,text,uuid)', 'EXECUTE'), 'Members cannot call the link RPC with arbitrary user IDs');
select ok(has_function_privilege('service_role', 'public.sc_instagram_resolve(text,text)', 'EXECUTE'), 'The gateway service role can resolve tickets');

insert into auth.users(id, email, email_confirmed_at) values
  ('c6000000-0000-4000-8000-000000000001', 'instagram-owner@example.test', now()),
  ('c6000000-0000-4000-8000-000000000002', 'instagram-other@example.test', now()),
  ('c6000000-0000-4000-8000-000000000003', 'instagram-unconfirmed@example.test', null);

create function pg_temp.instagram_receipt(p_seed text, p_instagram text, p_handle text) returns text language plpgsql as $$
declare v_state text := encode(sha256(convert_to(p_seed, 'UTF8')), 'hex');
  v_ticket text := encode(sha256(convert_to('ticket:' || p_seed, 'UTF8')), 'hex');
begin
  perform public.sc_instagram_start(v_state, 'web', repeat('c',64));
  perform public.sc_instagram_claim(v_state);
  perform public.sc_instagram_issue(v_state, v_ticket, p_instagram, p_handle);
  return v_ticket;
end;
$$;

do $$ begin perform public.sc_instagram_start(repeat('a',64), 'native', repeat('c',64)); end; $$;
select is(public.sc_instagram_issue(repeat('a',64), repeat('b',64), '17841402599999991', 'creator'), false, 'Unclaimed state cannot produce a ticket');
select is(public.sc_instagram_claim(repeat('a',64)), 'native', 'Claiming state discloses its fixed platform');
select is(public.sc_instagram_claim(repeat('a',64)), null, 'A consumed state cannot be replayed');
select is(public.sc_instagram_issue(repeat('a',64), repeat('b',64), '17841402599999991', 'creator'), true, 'A claimed state issues a ticket');
select is(public.sc_instagram_issue(repeat('a',64), repeat('1',64), '17841402599999992', 'different'), false, 'The claimed state cannot issue a second ticket');
select throws_ok($q$select public.sc_instagram_resolve(repeat('b',64), repeat('d',64))$q$,
  'P0001', 'instagram_ticket_invalid', 'The handoff cannot be opened using a different verifier');
select is(public.sc_instagram_resolve(repeat('b',64), repeat('c',64)), '{"handle":"creator","tokenHash":null}'::jsonb,
  'The unlinked ticket discloses only the verified handle');
select throws_ok($q$select public.sc_instagram_link(repeat('b',64), repeat('c',64), 'c6000000-0000-4000-8000-000000000003')$q$,
  'P0001', 'unauthenticated', 'An unconfirmed Supabase account cannot link');
select is(public.sc_instagram_link(repeat('b',64), repeat('c',64), 'c6000000-0000-4000-8000-000000000001'), 'creator',
  'After resolving, the same ticket links to a verified email account');
select is(public.sc_instagram_link(repeat('b',64), repeat('c',64), 'c6000000-0000-4000-8000-000000000001'), 'creator',
  'The confirmed owner can retry the link');
select throws_ok($q$select public.sc_instagram_resolve(repeat('b',64), repeat('c',64))$q$,
  'P0001', 'instagram_ticket_invalid', 'A link receipt cannot be replayed to mint a session');
select throws_ok($q$select public.sc_instagram_link(repeat('b',64), repeat('c',64), 'c6000000-0000-4000-8000-000000000002')$q$,
  'P0001', 'instagram_link_conflict', 'Another verified user cannot take over a linked ticket');

create temporary table instagram_test_tickets as select
  pg_temp.instagram_receipt('returning', '17841402599999991', 'creator.new') as returning_ticket,
  pg_temp.instagram_receipt('different-ig', '17841402599999992', 'different') as different_ig,
  pg_temp.instagram_receipt('already-linked', '17841402599999991', 'creator.new') as already_linked;
select throws_ok($q$select public.sc_instagram_link(already_linked, repeat('c',64), 'c6000000-0000-4000-8000-000000000002')
  from instagram_test_tickets$q$, 'P0001', 'instagram_link_conflict', 'An Instagram ID belongs to exactly one Supabase user');
select throws_ok($q$select public.sc_instagram_link(different_ig, repeat('c',64), 'c6000000-0000-4000-8000-000000000001')
  from instagram_test_tickets$q$, 'P0001', 'instagram_link_conflict', 'A Supabase user has only one verified Instagram ID');

create temporary table instagram_test_login as select returning_ticket as ticket,
  public.sc_instagram_resolve(returning_ticket, repeat('c',64)) as claim from instagram_test_tickets;
select is((select claim - 'lease' from instagram_test_login),
  '{"handle":"creator.new","owner":"c6000000-0000-4000-8000-000000000001","email":"instagram-owner@example.test"}'::jsonb,
  'A returning ticket claims the stored owner and the owner’s verified email');
select throws_ok($q$select public.sc_instagram_resolve(ticket, repeat('c',64)) from instagram_test_login$q$,
  'P0001', 'unavailable', 'Concurrent returning requests do not start a second mint');
update auth.users set recovery_token = 'other-token' where id = 'c6000000-0000-4000-8000-000000000002';
select is((select public.sc_instagram_finish_login(ticket, repeat('c',64), (claim->>'lease')::uuid, claim->>'email', 'other-token')
  from instagram_test_login), false, 'A different Auth user’s token cannot complete the claim');
update auth.users set recovery_token = 'owner-token' where id = 'c6000000-0000-4000-8000-000000000001';
update auth.users set email = 'changed-owner@example.test' where id = 'c6000000-0000-4000-8000-000000000001';
select is((select public.sc_instagram_finish_login(ticket, repeat('c',64), (claim->>'lease')::uuid, claim->>'email', 'owner-token')
  from instagram_test_login), false, 'An email change after the claim invalidates the in-flight login');
update auth.users set email = 'instagram-owner@example.test' where id = 'c6000000-0000-4000-8000-000000000001';
select is((select public.sc_instagram_finish_login(ticket, repeat('c',64), (claim->>'lease')::uuid, claim->>'email', 'owner-token')
  from instagram_test_login), true, 'Exactly the owner’s current token can complete the claim');
select is((select public.sc_instagram_resolve(ticket, repeat('c',64)) from instagram_test_login),
  '{"handle":"creator.new","tokenHash":"owner-token"}'::jsonb, 'A retry returns the same GoTrue token during its retry window');
update auth.users set recovery_token = '' where id = 'c6000000-0000-4000-8000-000000000001';
select throws_ok($q$select public.sc_instagram_resolve(ticket, repeat('c',64)) from instagram_test_login$q$,
  'P0001', 'instagram_ticket_invalid', 'A redeemed GoTrue token cannot be minted again with the same ticket');

select is(public.sc_member_me('c6000000-0000-4000-8000-000000000001', null)->>'instagramHandle',
  'creator.new', 'The owner projection returns the latest verified handle');
select is(public.sc_member_me('c6000000-0000-4000-8000-000000000002', null)->>'instagramHandle', null,
  'Another account’s projection cannot read the handle');
select ok(not has_function_privilege('authenticated', 'public.sc_member_me(uuid,uuid)', 'EXECUTE'),
  'Members cannot use the projection function to choose a different owner');

do $$ begin perform public.sc_instagram_start(repeat('d',64), 'web', repeat('c',64)); end; $$;
update sc_instagram_private.flows set expires_at = now() - interval '1 second' where state_digest = repeat('d',64);
select is(public.sc_instagram_claim(repeat('d',64)), null, 'Expired state cannot be consumed');
update sc_instagram_private.flows set expires_at = now() - interval '1 second'
  where ticket_digest = (select different_ig from instagram_test_tickets);
select throws_ok($q$select public.sc_instagram_resolve(different_ig, repeat('c',64)) from instagram_test_tickets$q$,
  'P0001', 'instagram_ticket_invalid', 'Expired tickets are rejected');

insert into public.creator_cards(user_id, display_name) values ('c6000000-0000-4000-8000-000000000001', 'Synthetic creator');
update public.creator_cards set deleted_at = now() where user_id = 'c6000000-0000-4000-8000-000000000001';
select ok(not exists (select 1 from sc_instagram_private.identities where instagram_id = '17841402599999991')
  and not exists (select 1 from sc_instagram_private.flows where instagram_id = '17841402599999991'),
  'Operator profile deletion removes the binding and its receipts');

do $$ begin
  perform public.sc_instagram_link(pg_temp.instagram_receipt('soft-deleted-auth', '17841402599999993', 'different'),
    repeat('c',64), 'c6000000-0000-4000-8000-000000000002');
end; $$;
update auth.users set deleted_at = now() where id = 'c6000000-0000-4000-8000-000000000002';
select ok(not exists (select 1 from sc_instagram_private.identities where instagram_id = '17841402599999993')
  and not exists (select 1 from sc_instagram_private.flows where instagram_id = '17841402599999993'),
  'Auth soft deletion removes the binding and its receipts');

insert into auth.users (id, email, email_confirmed_at) values
  ('c6000000-0000-4000-8000-000000000004', 'instagram-asset-owner@example.test', now());
insert into sc_instagram_private.identities (instagram_id, user_id, handle, verified_at)
  values ('17841402599999995', 'c6000000-0000-4000-8000-000000000004', 'organization', now());
do $$ begin
  perform public.sc_instagram_start(repeat('e', 64), 'web', repeat('c', 64));
  perform public.sc_instagram_claim(repeat('e', 64));
end; $$;
select ok(public.sc_instagram_issue_asset(repeat('e', 64), repeat('f', 64), '17841402599999995', 'organization'),
  'A verified Instagram asset can create a link ticket');
select is(public.sc_instagram_resolve(repeat('f', 64), repeat('c', 64)),
  '{"handle":"organization","tokenHash":null}'::jsonb, 'An already linked business asset cannot mint a personal session');
select throws_ok($q$select public.sc_instagram_link(repeat('f', 64), repeat('c', 64), 'c6000000-0000-4000-8000-000000000002')$q$,
  'P0001', 'unauthenticated', 'An account with a deleted Auth user cannot claim a business asset');
select is(public.sc_instagram_link(repeat('f', 64), repeat('c', 64), 'c6000000-0000-4000-8000-000000000004'),
  'organization', 'The existing account can confirm the asset link after authenticating');

insert into auth.users (id, is_anonymous) values
  ('c6000000-0000-4000-8000-000000000005', true),
  ('c6000000-0000-4000-8000-000000000006', true);
-- Device 5 is still signed in, so its account can still be opened.
insert into auth.sessions (id, user_id) values ('c6100000-0000-4000-8000-000000000005', 'c6000000-0000-4000-8000-000000000005');
set local request.jwt.claim.sub = 'c6000000-0000-4000-8000-000000000005';
set local role authenticated;
select throws_ok($q$select public.sc_api('GET', array['me'], '{}', null)$q$,
  'P0001', 'unauthenticated', 'An unlinked device session cannot access the app');
reset role;

do $$ begin
  perform public.sc_instagram_start(repeat('7', 64), 'web', repeat('c', 64));
  perform public.sc_instagram_claim(repeat('7', 64));
  perform public.sc_instagram_issue_asset(repeat('7', 64), repeat('8', 64), '17841402599999996', 'device.creator');
end; $$;
select is(public.sc_instagram_link(repeat('8', 64), repeat('c', 64), 'c6000000-0000-4000-8000-000000000005'),
  'device.creator', 'A fresh Meta connection can be linked to a device session without email');
select is(public.sc_instagram_link(repeat('8', 64), repeat('c', 64), 'c6000000-0000-4000-8000-000000000005'),
  'device.creator', 'A device can retry its own link');
select throws_ok($q$select public.sc_instagram_link(repeat('8', 64), repeat('c', 64), 'c6000000-0000-4000-8000-000000000006')$q$,
  'P0001', 'instagram_link_conflict', 'Another device cannot take over a linked account');

set local role authenticated;
select is(public.sc_api('GET', array['me'], '{}', null)#>>'{data,instagramHandle}', 'device.creator',
  'A linked device can access its own profile');
select is(public.sc_api('GET', array['me'], '{}', null)#>'{data,hasVerifiedEmail}', 'false'::jsonb,
  'Instagram linkage leaves the email unverified');
select is(public.sc_api('GET', array['me'], '{}', null)#>>'{data,destination}', '/onboarding',
  'A linked device goes directly to onboarding');
select throws_ok($q$select public.sc_api('POST', array['invites','inspect'], jsonb_build_object('token', repeat('2', 64)), null)$q$,
  'P0001', 'invitation_invalid', 'Invitation inspection keeps its verified recipient address requirement');
reset role;

update auth.users set banned_until = now() + interval '1 day' where id = 'c6000000-0000-4000-8000-000000000005';
select ok(not sc_gateway.verified('c6000000-0000-4000-8000-000000000005'), 'Banning the device account disables access');
update auth.users set banned_until = null, deleted_at = now() where id = 'c6000000-0000-4000-8000-000000000005';
select ok(not sc_gateway.verified('c6000000-0000-4000-8000-000000000005'), 'Deleting the device account disables access');

-- An Instagram-only account with no recovery email and no session left can never be opened again, so it lets its
-- Instagram account go to whoever proves it next. One that is still signed in somewhere, or banned, keeps it.
create function pg_temp.instagram_asset_receipt(p_seed text, p_instagram text, p_handle text) returns text language plpgsql as $$
declare v_state text := encode(sha256(convert_to(p_seed, 'UTF8')), 'hex');
  v_ticket text := encode(sha256(convert_to('ticket:' || p_seed, 'UTF8')), 'hex');
begin
  perform public.sc_instagram_start(v_state, 'native', repeat('c',64));
  perform public.sc_instagram_claim(v_state);
  perform public.sc_instagram_issue_asset(v_state, v_ticket, p_instagram, p_handle);
  return v_ticket;
end;
$$;
insert into auth.users (id, is_anonymous) values
  ('c6000000-0000-4000-8000-000000000007', true),
  ('c6000000-0000-4000-8000-000000000008', true),
  ('c6000000-0000-4000-8000-000000000009', true);
insert into auth.sessions (id, user_id) values
  ('c6100000-0000-4000-8000-000000000007', 'c6000000-0000-4000-8000-000000000007'),
  ('c6100000-0000-4000-8000-000000000008', 'c6000000-0000-4000-8000-000000000008');
do $$ begin
  perform public.sc_instagram_link(pg_temp.instagram_receipt('released-first', '17841402599999997', 'released.creator'),
    repeat('c',64), 'c6000000-0000-4000-8000-000000000007');
  perform public.sc_instagram_link(pg_temp.instagram_asset_receipt('banned-first', '17841402599999998', 'banned.creator'),
    repeat('c',64), 'c6000000-0000-4000-8000-000000000009');
end; $$;
create temporary table instagram_release_tickets as select
  pg_temp.instagram_receipt('released-person', '17841402599999997', 'released.creator') as person,
  pg_temp.instagram_asset_receipt('released-asset', '17841402599999997', 'released.creator') as asset,
  pg_temp.instagram_asset_receipt('banned-asset', '17841402599999998', 'banned.creator') as banned;
select throws_ok($q$select public.sc_instagram_resolve(person, repeat('c',64)) from instagram_release_tickets$q$,
  'P0001', 'instagram_link_conflict', 'Instagram login cannot open a device account that is still signed in');
select throws_ok($q$select public.sc_instagram_link(asset, repeat('c',64), 'c6000000-0000-4000-8000-000000000008')
  from instagram_release_tickets$q$, 'P0001', 'instagram_link_conflict', 'Another device cannot take a signed-in account’s Instagram');
delete from auth.sessions where user_id = 'c6000000-0000-4000-8000-000000000007';
select is((select public.sc_instagram_resolve(person, repeat('c',64)) from instagram_release_tickets),
  '{"handle":"released.creator","tokenHash":null}'::jsonb, 'A signed-out device account’s Instagram resolves like a new one');
select is((select public.sc_instagram_link(asset, repeat('c',64), 'c6000000-0000-4000-8000-000000000008') from instagram_release_tickets),
  'released.creator', 'Proving the Instagram again links it to the new device');
select is((select user_id from sc_instagram_private.identities where instagram_id = '17841402599999997'),
  'c6000000-0000-4000-8000-000000000008'::uuid, 'The Instagram account moves to the new device');
select ok(not sc_gateway.verified('c6000000-0000-4000-8000-000000000007'), 'The signed-out account no longer opens the app');
update auth.users set banned_until = now() + interval '1 day' where id = 'c6000000-0000-4000-8000-000000000009';
delete from sc_instagram_private.identities where user_id = 'c6000000-0000-4000-8000-000000000008';
select throws_ok($q$select public.sc_instagram_link(banned, repeat('c',64), 'c6000000-0000-4000-8000-000000000008')
  from instagram_release_tickets$q$, 'P0001', 'instagram_link_conflict', 'A banned account keeps its Instagram after signing out');

-- A signed-out device account that asked for a recovery email keeps its Instagram while the code can still be
-- confirmed, and lets it go once the code has expired.
update auth.users set email_change = 'recovery@example.test', email_change_sent_at = now() - interval '5 minutes'
  where id = 'c6000000-0000-4000-8000-000000000007';
select ok(not sc_instagram_private.released('c6000000-0000-4000-8000-000000000007'),
  'A recovery email still waiting for its code keeps the account');
update auth.users set email_change_sent_at = now() - interval '11 minutes' where id = 'c6000000-0000-4000-8000-000000000007';
select ok(sc_instagram_private.released('c6000000-0000-4000-8000-000000000007'),
  'A recovery email whose code expired no longer keeps a signed-out account');

select * from finish();
rollback;
