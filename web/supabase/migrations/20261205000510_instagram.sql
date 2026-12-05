create schema sc_instagram_private;
revoke all on schema sc_instagram_private from public, anon, authenticated;

create table sc_instagram_private.identities (
  instagram_id text primary key check (instagram_id ~ '^[1-9][0-9]{0,31}$'),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  handle text not null check (handle ~ '^[a-z0-9._]{1,30}$'),
  verified_at timestamptz not null
);

create table sc_instagram_private.flows (
  state_digest text primary key check (state_digest ~ '^[a-f0-9]{64}$'),
  platform text not null check (platform in ('web', 'native')),
  challenge text not null check (challenge ~ '^[a-f0-9]{64}$'),
  expires_at timestamptz not null,
  state_claimed boolean not null default false,
  ticket_digest text unique check (ticket_digest ~ '^[a-f0-9]{64}$'),
  instagram_id text check (instagram_id ~ '^[1-9][0-9]{0,31}$'),
  handle text check (handle ~ '^[a-z0-9._]{1,30}$'),
  verified_at timestamptz,
  owner_id uuid references auth.users(id) on delete cascade,
  linked_id uuid references auth.users(id) on delete cascade,
  lease uuid,
  lease_until timestamptz,
  login_digest text,
  login_retry_until timestamptz
);

alter table sc_instagram_private.identities enable row level security;
alter table sc_instagram_private.flows enable row level security;
create index on sc_instagram_private.flows (expires_at);
create index on sc_instagram_private.flows (instagram_id);
create index on sc_instagram_private.flows (owner_id);
create index on sc_instagram_private.flows (linked_id);

create function public.sc_instagram_start(p_state text, p_platform text, p_challenge text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from sc_instagram_private.flows where state_digest in (
    select state_digest from sc_instagram_private.flows where expires_at <= statement_timestamp()
    order by expires_at limit 256 for update skip locked
  );
  insert into sc_instagram_private.flows(state_digest, platform, challenge, expires_at)
  values (p_state, p_platform, p_challenge, clock_timestamp() + interval '10 minutes');
end;
$$;

create function public.sc_instagram_claim(p_state text) returns text
language sql security definer set search_path = '' as $$
  update sc_instagram_private.flows set state_claimed = true
  where state_digest = p_state and not state_claimed and expires_at > clock_timestamp()
  returning platform;
$$;

create function public.sc_instagram_issue(p_state text, p_ticket text, p_instagram text, p_handle text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_now timestamptz := clock_timestamp();
begin
  update sc_instagram_private.flows
  set ticket_digest = p_ticket, instagram_id = p_instagram, handle = p_handle,
      verified_at = v_now, expires_at = v_now + interval '10 minutes',
      owner_id = (select user_id from sc_instagram_private.identities where instagram_id = p_instagram)
  where state_digest = p_state and state_claimed and ticket_digest is null and expires_at > v_now;
  return found;
end;
$$;

create function sc_instagram_private.login_digest(p_email text, p_token_hash text) returns text
language sql immutable strict set search_path = '' as $$
  select encode(sha256(convert_to(jsonb_build_array(p_email, p_token_hash)::text, 'UTF8')), 'hex');
$$;

create function public.sc_instagram_resolve(p_ticket text, p_challenge text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_flow sc_instagram_private.flows; v_email text; v_token_hash text; v_lease uuid;
begin
  select * into v_flow from sc_instagram_private.flows
  where ticket_digest = p_ticket and challenge = p_challenge for update;
  if not found or v_flow.expires_at <= clock_timestamp() or v_flow.linked_id is not null then
    raise exception 'instagram_ticket_invalid';
  end if;
  if v_flow.owner_id is null then return jsonb_build_object('handle', v_flow.handle, 'tokenHash', null); end if;

  v_email := public.sc_member_verified_email(v_flow.owner_id);
  if v_email is null or not exists (select 1 from sc_instagram_private.identities
      where instagram_id = v_flow.instagram_id and user_id = v_flow.owner_id)
    or exists (select 1 from public.creator_cards where user_id = v_flow.owner_id and deleted_at is not null) then
    raise exception 'instagram_ticket_invalid';
  end if;
  if v_flow.login_digest is not null then
    select recovery_token into v_token_hash from auth.users where id = v_flow.owner_id;
    if v_flow.login_retry_until <= clock_timestamp() or
        sc_instagram_private.login_digest(v_email, v_token_hash) is distinct from v_flow.login_digest then
      raise exception 'instagram_ticket_invalid';
    end if;
    return jsonb_build_object('handle', v_flow.handle, 'tokenHash', v_token_hash);
  end if;
  if v_flow.lease_until > clock_timestamp() then raise exception 'unavailable'; end if;

  v_lease := gen_random_uuid();
  update sc_instagram_private.flows set lease = v_lease, lease_until = clock_timestamp() + interval '30 seconds'
    where state_digest = v_flow.state_digest;
  return jsonb_build_object('handle', v_flow.handle, 'owner', v_flow.owner_id, 'email', v_email, 'lease', v_lease);
end;
$$;

create function public.sc_instagram_finish_login(p_ticket text, p_challenge text, p_lease uuid, p_email text, p_token_hash text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_flow sc_instagram_private.flows;
begin
  select * into v_flow from sc_instagram_private.flows
    where ticket_digest = p_ticket and challenge = p_challenge and lease = p_lease for update;
  if not found or v_flow.expires_at <= clock_timestamp() or v_flow.lease_until <= clock_timestamp() then return false; end if;
  if p_token_hash is null then
    update sc_instagram_private.flows set lease = null, lease_until = null where state_digest = v_flow.state_digest;
    return true;
  end if;
  if public.sc_member_verified_email(v_flow.owner_id) is distinct from p_email or p_email is null
    or not exists (select 1 from auth.users where id = v_flow.owner_id and recovery_token = p_token_hash)
    or not exists (select 1 from sc_instagram_private.identities
      where instagram_id = v_flow.instagram_id and user_id = v_flow.owner_id)
    or exists (select 1 from public.creator_cards where user_id = v_flow.owner_id and deleted_at is not null) then
    return false;
  end if;
  update sc_instagram_private.flows set lease = null, lease_until = null,
    login_digest = sc_instagram_private.login_digest(p_email, p_token_hash),
    login_retry_until = clock_timestamp() + interval '1 minute' where state_digest = v_flow.state_digest;
  update sc_instagram_private.identities set handle = v_flow.handle, verified_at = v_flow.verified_at
    where instagram_id = v_flow.instagram_id and user_id = v_flow.owner_id and verified_at < v_flow.verified_at;
  return true;
end;
$$;

create function public.sc_instagram_link(p_ticket text, p_challenge text, p_user uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_flow sc_instagram_private.flows; v_handle text; v_deleted timestamptz;
begin
  perform 1 from auth.users where id = p_user for share;
  if public.sc_member_verified_email(p_user) is null then raise exception 'unauthenticated'; end if;
  select deleted_at into v_deleted from public.creator_cards where user_id = p_user for share;
  if v_deleted is not null then raise exception 'forbidden'; end if;

  select * into v_flow from sc_instagram_private.flows
    where ticket_digest = p_ticket and challenge = p_challenge for update;
  if not found or v_flow.expires_at <= clock_timestamp() or v_flow.login_digest is not null then
    raise exception 'instagram_ticket_invalid';
  end if;
  if (v_flow.owner_id is not null and v_flow.owner_id <> p_user) or
     (v_flow.linked_id is not null and v_flow.linked_id <> p_user) then
    raise exception 'instagram_link_conflict';
  end if;
  if v_flow.lease_until > clock_timestamp() then raise exception 'unavailable'; end if;

  -- Either unique key can conflict. An existing binding is writable only by
  -- the exact same pair, including when another ticket raced to install it.
  insert into sc_instagram_private.identities(instagram_id, user_id, handle, verified_at)
    values (v_flow.instagram_id, p_user, v_flow.handle, v_flow.verified_at) on conflict do nothing;
  update sc_instagram_private.identities set
    handle = case when verified_at < v_flow.verified_at then v_flow.handle else handle end,
    verified_at = greatest(verified_at, v_flow.verified_at)
    where instagram_id = v_flow.instagram_id and user_id = p_user returning handle into v_handle;
  if not found then raise exception 'instagram_link_conflict'; end if;

  update sc_instagram_private.flows set linked_id = p_user, lease = null, lease_until = null
    where state_digest = v_flow.state_digest;
  return v_handle;
end;
$$;

revoke all on function public.sc_instagram_start(text,text,text), public.sc_instagram_claim(text),
  public.sc_instagram_issue(text,text,text,text), public.sc_instagram_resolve(text,text),
  public.sc_instagram_finish_login(text,text,uuid,text,text), public.sc_instagram_link(text,text,uuid)
  from public, anon, authenticated;
grant execute on function public.sc_instagram_start(text,text,text), public.sc_instagram_claim(text),
  public.sc_instagram_issue(text,text,text,text), public.sc_instagram_resolve(text,text),
  public.sc_instagram_finish_login(text,text,uuid,text,text), public.sc_instagram_link(text,text,uuid) to service_role;

create function sc_instagram_private.forget_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_user uuid;
begin
  v_user := (to_jsonb(new)->>tg_argv[0])::uuid;
  delete from sc_instagram_private.flows where owner_id = v_user or linked_id = v_user
    or instagram_id = (select instagram_id from sc_instagram_private.identities where user_id = v_user);
  delete from sc_instagram_private.identities where user_id = v_user;
  return new;
end;
$$;

create trigger sc_instagram_forget_deleted_profile after update of deleted_at on public.creator_cards
  for each row when (old.deleted_at is null and new.deleted_at is not null)
  execute function sc_instagram_private.forget_user('user_id');
create trigger sc_instagram_forget_deleted_auth after update of deleted_at on auth.users
  for each row when (old.deleted_at is null and new.deleted_at is not null)
  execute function sc_instagram_private.forget_user('id');

-- The member RPC supplies the verified actor to this private /me projection.
create or replace function public.sc_member_me(p_user uuid, p_circle uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('userId', p_user,
    'instagramHandle', (select handle from sc_instagram_private.identities where user_id = p_user),
    'profile', (select public.sc_member_format_card(c) from public.creator_cards c where c.user_id = p_user and c.deleted_at is null),
    'settings', (select public.sc_member_format_settings(s) from public.creator_settings s where s.user_id = p_user),
    'membership', (select public.sc_member_format_membership(m) from public.memberships m where (m.circle_id, m.user_id) = (p_circle, p_user)),
    'circle', (select public.sc_member_format_circle(c) from public.circles c where c.id = p_circle),
    'curator', public.sc_member_curator_circle(p_user) is not null,
    'destination', case
      when public.sc_member_is_admitted(p_circle, p_user) then '/circle'
      when not public.sc_member_is_complete(p_user) then '/onboarding'
      when exists (select 1 from public.memberships m where (m.circle_id, m.user_id) = (p_circle, p_user)) then '/application'
      else '/apply' end,
    'evidence', public.sc_member_owned_evidence(p_user),
    'summary', (select public.sc_member_format_summary(s) from public.creator_summaries s
      join public.creator_settings cs using (user_id) where s.user_id = p_user and (s.origin <> 'ai' or cs.ai_consent)));
$$;
