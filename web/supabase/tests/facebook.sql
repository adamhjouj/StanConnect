begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(9);

-- 1 signed in with a Facebook account that shared no email, 2 has neither an email nor Facebook,
-- and 3 signed in with Facebook and has an email too.
insert into auth.users(id, email, email_confirmed_at, is_anonymous) values
  ('c7000000-0000-4000-8000-000000000001', null, null, false),
  ('c7000000-0000-4000-8000-000000000002', null, null, false),
  ('c7000000-0000-4000-8000-000000000003', 'facebook-member@example.test', now(), false);
insert into auth.identities(provider_id, user_id, provider, identity_data) values
  ('1000000000000001', 'c7000000-0000-4000-8000-000000000001', 'facebook', '{"sub":"1000000000000001"}'),
  ('1000000000000003', 'c7000000-0000-4000-8000-000000000003', 'facebook', '{"sub":"1000000000000003","email":"facebook-member@example.test"}');

select ok(sc_gateway.verified('c7000000-0000-4000-8000-000000000001'), 'A Facebook account without an email opens the app');
select ok(not sc_gateway.verified('c7000000-0000-4000-8000-000000000002'), 'An account with neither an email nor Facebook does not');
select ok(sc_gateway.verified('c7000000-0000-4000-8000-000000000003'), 'A Facebook account with an email opens the app');

set local request.jwt.claim.sub = 'c7000000-0000-4000-8000-000000000001';
set local role authenticated;
select is(public.sc_api('GET', array['me'], '{}', null)#>'{data,hasVerifiedEmail}', 'false'::jsonb,
  'Without an email, the member is asked for a recovery email');
select is(public.sc_api('GET', array['me'], '{}', null)#>>'{data,destination}', '/onboarding',
  'A new Facebook member goes to onboarding');
reset role;

do $$ begin
  perform public.sc_instagram_start(repeat('a', 64), 'web', repeat('c', 64));
  perform public.sc_instagram_claim(repeat('a', 64));
  perform public.sc_instagram_issue_asset(repeat('a', 64), repeat('b', 64), '17841402599999981', 'facebook.creator');
  perform public.sc_instagram_start(repeat('d', 64), 'web', repeat('c', 64));
  perform public.sc_instagram_claim(repeat('d', 64));
  perform public.sc_instagram_issue_asset(repeat('d', 64), repeat('e', 64), '17841402599999982', 'nobody.creator');
end; $$;
select is(public.sc_instagram_link(repeat('b', 64), repeat('c', 64), 'c7000000-0000-4000-8000-000000000001'),
  'facebook.creator', 'A Facebook account without an email can connect Instagram');
select throws_ok($q$select public.sc_instagram_link(repeat('e', 64), repeat('c', 64), 'c7000000-0000-4000-8000-000000000002')$q$,
  'P0001', 'unauthenticated', 'An account with neither an email nor Facebook cannot');

update auth.users set banned_until = now() + interval '1 day' where id = 'c7000000-0000-4000-8000-000000000001';
select ok(not sc_gateway.verified('c7000000-0000-4000-8000-000000000001'), 'Banning a Facebook account disables access');
update auth.users set banned_until = null, deleted_at = now() where id = 'c7000000-0000-4000-8000-000000000001';
select ok(not sc_gateway.verified('c7000000-0000-4000-8000-000000000001'), 'Deleting a Facebook account disables access');

select * from finish();
rollback;
