-- Creator groups share their parent circle's visibility, moderation, rounds and invite limits.
alter table public.memberships
  drop constraint memberships_path_check,
  add constraint memberships_path_check check (path in ('founding', 'curator', 'invited', 'application', 'stanley')),
  add column inspiration_handle text check (inspiration_handle ~ '^[a-z0-9._]{1,30}$'),
  add constraint memberships_stanley_group_check check (path <> 'stanley' or inspiration_handle is not null);
create index memberships_inspiration_group on public.memberships (circle_id, inspiration_handle, user_id)
  where status = 'admitted' and inspiration_handle is not null;

alter table public.invites
  add column inspiration_handle text check (inspiration_handle ~ '^[a-z0-9._]{1,30}$');

create function public.sc_invite_capture_group() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- Rotation preserves the original invitation's destination.
  if new.replaces_invite_id is not null then
    select i.inspiration_handle into new.inspiration_handle from public.invites i where i.id = new.replaces_invite_id;
  else
    select m.inspiration_handle into new.inspiration_handle from public.memberships m
      where (m.circle_id, m.user_id) = (new.circle_id, new.sponsor_id);
  end if;
  return new;
end;
$$;
revoke all on function public.sc_invite_capture_group() from public, anon, authenticated, service_role;
create trigger sc_invite_capture_group before insert on public.invites
  for each row execute function public.sc_invite_capture_group();

create table sc_instagram_private.placement_jobs (
  user_id uuid primary key references sc_instagram_private.identities(user_id) on delete cascade,
  circle_id uuid not null references public.circles(id),
  request_id uuid not null,
  inspirations text[] not null,
  input jsonb,
  expires_at timestamptz not null
);
alter table sc_instagram_private.placement_jobs enable row level security;
revoke all on sc_instagram_private.placement_jobs from public, anon, authenticated, service_role;

create function public.sc_placement_eligible(p_user uuid, p_circle uuid) returns boolean
language sql stable set search_path = '' as $$
  select p_circle is not null and public.sc_member_verified_email(p_user) is not null
    and public.sc_member_is_complete(p_user)
    and exists (select 1 from public.circles where id = p_circle and active)
    and exists (select 1 from sc_instagram_private.identities where user_id = p_user)
    and not exists (select 1 from public.memberships where user_id = p_user)
    and not exists (select 1 from public.curator_roles where user_id = p_user);
$$;

-- The service calls this with the verified session actor. A pending request is reused across
-- retries and reloads, and snapshots the prompt input for Stanley's idempotency contract.
create function public.sc_placement_job(p_user uuid, p_request uuid default null, p_inspirations text[] default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_circle uuid;
  v_job sc_instagram_private.placement_jobs;
  v_pending boolean;
begin
  if p_request is not null then perform public.sc_member_lock_profile(p_user); end if;
  v_circle := public.sc_member_default_circle(p_user);
  if not public.sc_placement_eligible(p_user, v_circle) then
    if public.sc_member_is_admitted(v_circle, p_user) then return jsonb_build_object('status', 'joined'); end if;
    return jsonb_build_object('status', 'ineligible');
  end if;
  select * into v_job from sc_instagram_private.placement_jobs where user_id = p_user;
  v_pending := v_job.input is not null and v_job.expires_at > clock_timestamp();
  if p_request is not null and not v_pending and p_request is distinct from v_job.request_id then
    if coalesce(cardinality(p_inspirations), 0) not between 1 and 3
      or exists (select 1 from unnest(p_inspirations) h where h is null or h !~ '^[a-z0-9._]{1,30}$')
      or p_request::text !~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
      raise exception 'invalid_input';
    end if;
    insert into sc_instagram_private.placement_jobs as job (user_id, circle_id, request_id, inspirations, input, expires_at)
      select p_user, v_circle, p_request, p_inspirations, jsonb_build_object(
        'niches', c.niche_tags, 'formats', c.format_tags,
        'existingGroups', array(select h from unnest(p_inspirations) h where exists (
          select 1 from public.memberships m where m.circle_id = v_circle and m.inspiration_handle = h and m.status = 'admitted'
        ))
      ), clock_timestamp() + interval '8 minutes'
      from public.creator_cards c where c.user_id = p_user
      on conflict (user_id) do update set circle_id = excluded.circle_id, request_id = excluded.request_id,
        inspirations = excluded.inspirations, input = excluded.input, expires_at = excluded.expires_at
      returning * into v_job;
    v_pending := true;
  end if;
  if v_job.request_id is null then return jsonb_build_object('status', 'ready'); end if;
  return jsonb_build_object('status', case when v_pending then 'pending' else 'failed' end, 'inspirations', v_job.inspirations)
    || case when v_pending then jsonb_build_object('requestId', v_job.request_id, 'input', v_job.input) else '{}'::jsonb end;
end;
$$;

create function public.sc_placement_finish(p_user uuid, p_request uuid, p_inspiration text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_job sc_instagram_private.placement_jobs;
begin
  perform public.sc_member_lock_profile(p_user);
  select * into v_job from sc_instagram_private.placement_jobs where user_id = p_user for update;
  if v_job.request_id is distinct from p_request or v_job.input is null then
    return public.sc_placement_job(p_user);
  end if;
  if not public.sc_placement_eligible(p_user, v_job.circle_id) then
    delete from sc_instagram_private.placement_jobs where user_id = p_user;
    return public.sc_placement_job(p_user);
  end if;
  if p_inspiration is null or v_job.expires_at <= clock_timestamp() or not (p_inspiration = any(v_job.inspirations)) then
    update sc_instagram_private.placement_jobs set input = null where user_id = p_user;
    return public.sc_placement_job(p_user);
  end if;

  insert into public.memberships (circle_id, user_id, path, status, admitted_at, inspiration_handle)
    values (v_job.circle_id, p_user, 'stanley', 'admitted', clock_timestamp(), p_inspiration);
  insert into public.audit_events (circle_id, actor_id, target_id, action, metadata)
    values (v_job.circle_id, p_user, p_user, 'stanley_placement', '{}'::jsonb);
  delete from sc_instagram_private.placement_jobs where user_id = p_user;
  return jsonb_build_object('status', 'joined');
end;
$$;

revoke all on function public.sc_placement_eligible(uuid, uuid), public.sc_placement_job(uuid, uuid, text[]),
  public.sc_placement_finish(uuid, uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.sc_placement_job(uuid, uuid, text[]), public.sc_placement_finish(uuid, uuid, text) to service_role;

create or replace function public.sc_member_format_membership(m public.memberships) returns jsonb
language sql immutable strict set search_path = '' as $$
  select jsonb_build_object('circleId', m.circle_id, 'userId', m.user_id, 'path', m.path, 'status', m.status,
    'inviteId', m.invite_id, 'inspirationHandle', m.inspiration_handle, 'inviteAllowance', m.invite_allowance, 'admittedAt', m.admitted_at,
    'reviewedBy', m.reviewed_by, 'publicReason', m.public_reason, 'version', m.version);
$$;

create or replace function public.sc_member_provenance(m public.memberships, p_viewer uuid) returns jsonb
language sql stable strict set search_path = '' as $$
  select jsonb_build_object('kind', m.path, 'inviter', i.inviter,
    'label', case m.path when 'founding' then 'Admitted by founding curators'
      when 'stanley' then 'Joined through creator placement'
      when 'curator' then 'Admitted by a circle curator' when 'application' then 'Admitted after application review'
      else case when i.inviter is not null then 'Personally invited by ' || (i.inviter->>'displayName') else 'Joined by personal invitation' end end)
  from (select jsonb_build_object('userId', c.user_id, 'displayName', c.display_name) as inviter
    from public.sponsorships s join public.creator_cards c on c.user_id = s.sponsor_id
    join public.known_connections k on k.source_invite_id = s.invite_id and k.circle_id = s.circle_id
      and (k.a, k.b) = (least(s.sponsor_id, s.recipient_id), greatest(s.sponsor_id, s.recipient_id))
    where s.invite_id = m.invite_id and s.sponsor_attribution_consent and s.recipient_attribution_consent
      and k.status = 'active' and k.a_attribution_consent and k.b_attribution_consent
      and c.card_share and c.deleted_at is null and public.sc_member_is_admitted(m.circle_id, c.user_id)
      and not public.sc_member_blocked(m.circle_id, c.user_id, m.user_id)
      and not public.sc_member_blocked(m.circle_id, c.user_id, p_viewer)) i
  right join (select 1) presence on true;
$$;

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
      when public.sc_placement_eligible(p_user, p_circle) then '/placement'
      else '/apply' end,
    'evidence', public.sc_member_owned_evidence(p_user),
    'summary', (select public.sc_member_format_summary(s) from public.creator_summaries s
      join public.creator_settings cs using (user_id) where s.user_id = p_user and (s.origin <> 'ai' or cs.ai_consent)));
$$;

create or replace function public.sc_member_directory(p_circle uuid, p_user uuid, p_other uuid) returns jsonb
language plpgsql stable set search_path = '' as $$
declare v_card public.creator_cards; v_member public.memberships; v_summary jsonb; v_round jsonb;
begin
  if not public.sc_member_is_admitted(p_circle, p_user) and not public.sc_member_is_curator(p_circle, p_user) then
    if p_other is null then raise exception 'forbidden'; end if;
    raise exception 'not_found';
  end if;
  if p_other is null then
    if to_regprocedure('public.sc_round_circle_projection(uuid,uuid)') is not null then
      v_round := public.sc_round_circle_projection(p_circle, p_user);
    else
      v_round := jsonb_build_object('activeRound', null, 'activeRoundId', null, 'activeMatchId', null, 'completedMeetings', 0);
    end if;
    return jsonb_build_object('circle', (select public.sc_member_format_circle(c) from public.circles c where c.id = p_circle),
      'members', coalesce((select jsonb_agg(public.sc_member_directory_card(c, m, p_user) order by lower(c.display_name), c.user_id)
        from public.memberships m join public.creator_cards c on c.user_id = m.user_id
        where m.circle_id = p_circle and public.sc_member_visible(p_circle, p_user, m.user_id)), '[]'),
      'groupMemberIds', (select coalesce(jsonb_agg(m.user_id), '[]')
        from public.memberships m join public.memberships own
          on own.circle_id = m.circle_id and own.inspiration_handle = m.inspiration_handle
        where (own.circle_id, own.user_id) = (p_circle, p_user) and own.status = 'admitted'
          and m.status = 'admitted' and public.sc_member_visible(p_circle, p_user, m.user_id)),
      'currentRound', v_round->'activeRound') || v_round;
  end if;
  if not public.sc_member_visible(p_circle, p_user, p_other) then raise exception 'not_found'; end if;
  select * into v_card from public.creator_cards where user_id = p_other;
  select * into v_member from public.memberships where (circle_id, user_id) = (p_circle, p_other);
  -- Summary approval is required. Claims citing private excerpts cannot enter the directory.
  select jsonb_build_object('origin', s.origin, 'result', s.result) into v_summary
    from public.creator_summaries s join public.creator_settings cs using (user_id)
    where s.user_id = p_other and s.approved_at is not null and s.status in ('ready', 'fallback') and (s.origin <> 'ai' or cs.ai_consent)
    and s.result is not null
    and (s.origin <> 'ai' or not exists (select 1 from public.content_evidence e
      where e.owner_id = p_other and not e.circle_share and e.deleted_at is null))
    and not exists (
      select 1 from jsonb_array_elements(s.result->'claims') as claim
      cross join lateral jsonb_array_elements(claim->'evidence') as ref
      where ref->>'evidenceId' like 'excerpt:%' and not exists (
        select 1 from public.content_evidence e
        where e.owner_id = p_other and e.circle_share and e.deleted_at is null
          and 'excerpt:' || e.id::text || ':' || e.revision::text = ref->>'evidenceId'));
  return public.sc_member_directory_card(v_card, v_member, p_user) || jsonb_build_object('summary', v_summary,
    'evidence', coalesce((select jsonb_agg(public.sc_member_format_evidence(e) - 'pairShare' - 'circleShare' order by e.created_at, e.id)
      from public.content_evidence e where e.owner_id = p_other and e.circle_share and e.deleted_at is null), '[]'),
    'connection', (select public.sc_member_format_connection(k, p_user) from public.known_connections k
      where (k.circle_id, k.a, k.b) = (p_circle, least(p_user, p_other), greatest(p_user, p_other))));
end;
$$;

create or replace function public.sc_member_redeem(p_user uuid, p_email text, p_body jsonb, p_inspect boolean) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_invite public.invites;
  v_member public.memberships;
  v_sponsor public.creator_cards;
  v_hash text;
  v_now timestamptz;
  v_consent boolean := (p_body->>'attributionConsent')::boolean;
  v_a uuid;
  v_b uuid;
begin
  if coalesce(p_body->>'token', '') !~ '^[0-9a-f]{64}$' then raise exception 'invitation_invalid'; end if;
  v_hash := encode(sha256(convert_to(p_body->>'token', 'UTF8')), 'hex');
  select * into v_invite from public.invites where token_hash = v_hash and recipient_email_normalized = p_email;
  if not found or v_invite.sponsor_id = p_user or not exists (
    select 1 from public.circles where id = v_invite.circle_id and active) then raise exception 'invitation_invalid'; end if;

  if not p_inspect then
    perform 1 from public.circles where id = v_invite.circle_id and active for update;
    if not found then raise exception 'invitation_invalid'; end if;
    perform 1 from public.memberships m where m.circle_id = v_invite.circle_id and m.user_id in (v_invite.sponsor_id, p_user)
      order by m.user_id for update;
    select * into strict v_invite from public.invites where token_hash = v_hash for update;
    if public.sc_member_verified_email(p_user) is distinct from v_invite.recipient_email_normalized then raise exception 'invitation_invalid'; end if;
  end if;
  v_now := clock_timestamp();
  select * into v_member from public.memberships where (circle_id, user_id) = (v_invite.circle_id, p_user);
  if not p_inspect and v_invite.status = 'redeemed' then
    if v_invite.recipient_id is distinct from p_user or v_member.invite_id is distinct from v_invite.id then
      raise exception 'invitation_invalid';
    end if;
    return public.sc_member_format_membership(v_member);
  end if;
  if not p_inspect and v_invite.status = 'revoked' and v_invite.close_reason = 'already_member'
    and v_member.status = 'admitted' then return public.sc_member_format_membership(v_member); end if;
  if v_invite.status <> 'issued' or v_invite.expires_at <= v_now or v_member.status in ('suspended', 'withdrawn')
    or public.sc_member_blocked(v_invite.circle_id, v_invite.sponsor_id, p_user)
    or not public.sc_member_is_admitted(v_invite.circle_id, v_invite.sponsor_id) then raise exception 'invitation_invalid'; end if;

  if p_inspect then
    select * into v_sponsor from public.creator_cards where user_id = v_invite.sponsor_id;
    return jsonb_build_object('inviter', jsonb_build_object('userId', v_sponsor.user_id, 'displayName', v_sponsor.display_name),
       'circle', (select public.sc_member_format_circle(c) from public.circles c where c.id = v_invite.circle_id),
       'expiresAt', v_invite.expires_at, 'inspirationHandle', v_invite.inspiration_handle, 'profileComplete', public.sc_member_is_complete(p_user));
  end if;
  if v_member.status = 'admitted' then
    update public.invites set status = 'revoked', close_reason = 'already_member' where id = v_invite.id;
    return public.sc_member_format_membership(v_member);
  end if;
  if (p_body->>'knows')::boolean is distinct from true or v_consent is null or not public.sc_member_is_complete(p_user) then
    raise exception 'invalid_input';
  end if;
  if (select n.used + n.reserved > m.invite_allowance from public.memberships m
    cross join public.sc_member_invite_counts(v_invite.circle_id, v_invite.sponsor_id, v_now) n
    where (m.circle_id, m.user_id) = (v_invite.circle_id, v_invite.sponsor_id)) then raise exception 'invitation_invalid'; end if;

  perform public.sc_member_expire_invites(v_invite.circle_id, v_invite.sponsor_id, v_now);
  update public.invites set status = 'redeemed', recipient_id = p_user, recipient_ack_at = v_now, redeemed_at = v_now
    where id = v_invite.id;
  insert into public.memberships as m(circle_id, user_id, path, status, invite_id, admitted_at, inspiration_handle)
    values (v_invite.circle_id, p_user, 'invited', 'admitted', v_invite.id, v_now, v_invite.inspiration_handle)
    on conflict (circle_id, user_id) do update set path = 'invited', status = 'admitted', invite_id = excluded.invite_id,
      admitted_at = excluded.admitted_at, inspiration_handle = excluded.inspiration_handle, reviewed_by = null, public_reason = null, version = m.version + 1 returning * into v_member;
  delete from sc_instagram_private.placement_jobs where user_id = p_user;
  insert into public.sponsorships(invite_id, circle_id, sponsor_id, recipient_id, sponsor_ack_at, recipient_ack_at,
    sponsor_attribution_consent, recipient_attribution_consent)
    values (v_invite.id, v_invite.circle_id, v_invite.sponsor_id, p_user, v_invite.sponsor_ack_at, v_now,
      v_invite.sponsor_attribution_consent, v_consent);
  v_a := least(p_user, v_invite.sponsor_id);
  v_b := greatest(p_user, v_invite.sponsor_id);
  insert into public.known_connections as k(circle_id, a, b, status, a_ack_at, b_ack_at, a_attribution_consent,
    b_attribution_consent, source_invite_id)
  values (v_invite.circle_id, v_a, v_b, 'active', case when v_a = p_user then v_now else v_invite.sponsor_ack_at end,
    case when v_b = p_user then v_now else v_invite.sponsor_ack_at end,
    case when v_a = p_user then v_consent else v_invite.sponsor_attribution_consent end,
    case when v_b = p_user then v_consent else v_invite.sponsor_attribution_consent end, v_invite.id)
  on conflict (circle_id, a, b) do update set status = 'active', a_ack_at = excluded.a_ack_at, b_ack_at = excluded.b_ack_at,
    a_attribution_consent = excluded.a_attribution_consent, b_attribution_consent = excluded.b_attribution_consent,
    source_invite_id = excluded.source_invite_id, version = k.version + 1;
  insert into public.audit_events(circle_id, actor_id, target_id, action, metadata)
    values (v_invite.circle_id, p_user, p_user, 'invite_redeem', jsonb_build_object('status', 'admitted', 'inviteId', v_invite.id));
  return public.sc_member_format_membership(v_member);
end;
$$;
