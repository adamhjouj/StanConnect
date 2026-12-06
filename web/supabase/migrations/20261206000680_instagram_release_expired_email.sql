-- A device account that asked for a recovery email holds a pending email change until the code is confirmed. Once the
-- code has expired and the account has no session left, nobody can confirm it or send a new one, yet the pending change
-- kept the account's Instagram account from ever being released, and every later connection of that Instagram account
-- failed with a link conflict. A pending recovery email now holds the account only while its code can still be used:
-- the [auth.email] otp_expiry in config.toml, 600 seconds. Keep the two in step.
create or replace function sc_instagram_private.released(p_user uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select from auth.users u where u.id = p_user and u.is_anonymous
      and coalesce(u.email, '') = ''
      and (coalesce(u.email_change, '') = '' or u.email_change_sent_at <= clock_timestamp() - interval '600 seconds')
      and (u.banned_until is null or u.banned_until <= statement_timestamp()))
    and not exists (select from auth.sessions s where s.user_id = p_user
      and (s.not_after is null or s.not_after > clock_timestamp()))
    and not exists (select from public.memberships m where m.user_id = p_user and m.status in ('suspended', 'rejected'));
$$;

revoke all on function sc_instagram_private.released(uuid) from public, anon, authenticated, service_role;
