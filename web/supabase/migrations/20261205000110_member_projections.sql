create function public.sc_member_verified_email(p_user uuid) returns text
language sql stable set search_path = '' as $$
  select nullif(lower(btrim(u.email)), '') from auth.users u where u.id = p_user and u.email_confirmed_at is not null
    and u.deleted_at is null and not coalesce(u.is_anonymous, false)
    and (u.banned_until is null or u.banned_until <= statement_timestamp());
$$;

create function public.sc_member_default_circle(p_user uuid) returns uuid
language sql stable set search_path = '' as $$
  select c.id from public.circles c
  left join public.memberships m on (m.circle_id, m.user_id) = (c.id, p_user)
  left join public.curator_roles r on (r.circle_id, r.user_id) = (c.id, p_user)
  where c.active
  order by (m.status = 'admitted') desc nulls last, (r.user_id is not null) desc,
    (m.user_id is not null) desc, c.is_demo, c.created_at, c.id limit 1;
$$;

create function public.sc_member_is_curator(p_circle uuid, p_user uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.curator_roles r join public.circles c on c.id = r.circle_id
    where r.circle_id = p_circle and r.user_id = p_user and c.active
    and not exists (select 1 from public.memberships m where (m.circle_id, m.user_id) = (p_circle, p_user)
      and m.status in ('suspended', 'withdrawn')));
$$;

create function public.sc_member_curator_circle(p_user uuid) returns uuid
language sql stable set search_path = '' as $$
  select c.id from public.curator_roles r join public.circles c on c.id = r.circle_id
  where r.user_id = p_user and public.sc_member_is_curator(c.id, p_user)
  order by (c.id = public.sc_member_default_circle(p_user)) desc, c.is_demo, c.created_at, c.id limit 1;
$$;

create function public.sc_member_is_admitted(p_circle uuid, p_user uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.memberships m join public.circles c on c.id = m.circle_id
    join public.creator_cards cc on cc.user_id = m.user_id
    where (m.circle_id, m.user_id) = (p_circle, p_user) and m.status = 'admitted' and c.active and cc.deleted_at is null);
$$;

create function public.sc_member_is_complete(p_user uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.creator_cards c join public.creator_settings s using (user_id)
    where c.user_id = p_user and c.deleted_at is null and c.card_share and s.profile_complete
    and length(btrim(c.display_name)) > 0 and length(btrim(c.bio)) > 0 and c.stage is not null
    and cardinality(c.niche_tags) + cardinality(c.format_tags) > 0
    and cardinality(c.strength_tags) > 0 and cardinality(c.need_tags) > 0
    and exists (select 1 from pg_timezone_names tz where tz.name = c.timezone));
$$;

create function public.sc_member_blocked(p_circle uuid, p_a uuid, p_b uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.member_blocks where circle_id = p_circle
    and ((blocker_id, blocked_id) = (p_a, p_b) or (blocker_id, blocked_id) = (p_b, p_a)));
$$;

create function public.sc_member_format_circle(c public.circles) returns jsonb
language sql immutable strict set search_path = '' as $$
  select jsonb_build_object('id', c.id, 'name', c.name, 'city', c.city, 'timezone', c.timezone,
    'cadenceDays', c.cadence_days, 'active', c.active, 'isDemo', c.is_demo, 'version', c.version);
$$;

create function public.sc_member_format_card(c public.creator_cards) returns jsonb
language sql immutable strict set search_path = '' as $$
  select jsonb_build_object('userId', c.user_id, 'displayName', c.display_name, 'bio', c.bio, 'city', c.city,
    'timezone', c.timezone, 'links', c.links, 'nicheTags', c.niche_tags, 'formatTags', c.format_tags,
    'stage', c.stage, 'strengthTags', c.strength_tags, 'needTags', c.need_tags, 'cardShare', c.card_share, 'version', c.version);
$$;

create function public.sc_member_format_settings(s public.creator_settings) returns jsonb
language sql immutable strict set search_path = '' as $$
  select jsonb_build_object('aiConsent', s.ai_consent, 'pairEvidenceConsent', s.pair_evidence_consent,
    'followerCount', s.follower_count, 'followerReportedAt', s.follower_reported_at, 'travelNote', s.travel_note,
    'profileComplete', s.profile_complete, 'version', s.version);
$$;

create function public.sc_member_format_evidence(e public.content_evidence) returns jsonb
language sql immutable strict set search_path = '' as $$
  select jsonb_build_object('id', e.id, 'kind', e.kind, 'text', e.text, 'sourceUrl', e.source_url,
    'pairShare', e.pair_share, 'circleShare', e.circle_share, 'revision', e.revision);
$$;

create function public.sc_member_format_membership(m public.memberships) returns jsonb
language sql immutable strict set search_path = '' as $$
  select jsonb_build_object('circleId', m.circle_id, 'userId', m.user_id, 'path', m.path, 'status', m.status,
    'inviteId', m.invite_id, 'inviteAllowance', m.invite_allowance, 'admittedAt', m.admitted_at,
    'reviewedBy', m.reviewed_by, 'publicReason', m.public_reason, 'version', m.version);
$$;

create function public.sc_member_format_application(a public.applications) returns jsonb
language sql immutable strict set search_path = '' as $$
  select jsonb_build_object('id', a.id, 'circleId', a.circle_id, 'userId', a.user_id, 'effortStatement', a.effort_statement,
    'sourceLinks', a.source_links, 'submittedAt', a.submitted_at, 'version', a.version);
$$;

create function public.sc_member_format_summary(s public.creator_summaries) returns jsonb
language sql immutable strict set search_path = '' as $$
  select jsonb_build_object('inputHash', s.input_hash, 'status', s.status, 'origin', s.origin,
    'result', s.result, 'approvedAt', s.approved_at, 'version', s.version);
$$;

create function public.sc_member_format_invite(i public.invites, p_now timestamptz) returns jsonb
language sql immutable strict set search_path = '' as $$
  select jsonb_build_object('id', i.id, 'circleId', i.circle_id, 'sponsorId', i.sponsor_id,
    'recipientEmail', i.recipient_email_normalized, 'expiresAt', i.expires_at, 'createdAt', i.created_at,
    'status', case when i.status = 'issued' and i.expires_at <= p_now then 'expired' else i.status end,
    'redeemedAt', i.redeemed_at, 'replacesInviteId', i.replaces_invite_id,
    'closeReason', case when i.status = 'issued' and i.expires_at <= p_now then 'expired' else i.close_reason end);
$$;

create function public.sc_member_format_report(r public.safety_reports, p_curator boolean) returns jsonb
language sql immutable strict set search_path = '' as $$
  select jsonb_build_object('id', r.id, 'circleId', r.circle_id, 'reporterId', r.reporter_id,
    'subjectId', r.subject_id, 'matchId', r.match_id, 'category', r.category, 'note', r.note, 'block', r.block,
    'status', r.status, 'createdAt', r.created_at)
    || case when p_curator then jsonb_build_object('resolutionNote', r.resolution_note, 'resolvedBy', r.resolved_by) else '{}' end;
$$;

create function public.sc_member_owned_evidence(p_user uuid) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(public.sc_member_format_evidence(e) order by e.created_at, e.id), '[]')
  from public.content_evidence e where e.owner_id = p_user and e.deleted_at is null;
$$;

create function public.sc_member_me(p_user uuid, p_circle uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('userId', p_user,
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

create function public.sc_member_application(p_user uuid, p_circle uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'membership', (select public.sc_member_format_membership(m) from public.memberships m where (m.circle_id, m.user_id) = (p_circle, p_user)),
    'application', (select public.sc_member_format_application(a) from public.applications a where (a.circle_id, a.user_id) = (p_circle, p_user)));
$$;

create function public.sc_member_invite_counts(p_circle uuid, p_user uuid, p_now timestamptz) returns table (used bigint, reserved bigint)
language sql stable set search_path = '' as $$
  select count(*) filter (where status = 'redeemed'), count(*) filter (where status = 'issued' and expires_at > p_now)
  from public.invites where (circle_id, sponsor_id) = (p_circle, p_user);
$$;

create function public.sc_member_invite_list(p_circle uuid, p_user uuid, p_now timestamptz) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('invites', coalesce((select jsonb_agg(public.sc_member_format_invite(i, p_now) order by i.created_at desc, i.id)
    from public.invites i where (i.circle_id, i.sponsor_id) = (p_circle, p_user)), '[]'),
    'allowance', jsonb_build_object('allowance', m.invite_allowance, 'used', n.used, 'reserved', n.reserved,
      'available', greatest(0, m.invite_allowance - n.used - n.reserved)))
  from public.memberships m cross join public.sc_member_invite_counts(p_circle, p_user, p_now) n
  where (m.circle_id, m.user_id) = (p_circle, p_user);
$$;

create function public.sc_member_format_connection(k public.known_connections, p_user uuid) returns jsonb
language sql stable strict set search_path = '' as $$
  select jsonb_build_object('id', k.id, 'circleId', k.circle_id,
    'member', jsonb_build_object('userId', c.user_id, 'displayName', c.display_name), 'status', k.status,
    'acknowledged', (case when k.a = p_user then k.a_ack_at else k.b_ack_at end) is not null,
    'otherAcknowledged', (case when k.a = p_user then k.b_ack_at else k.a_ack_at end) is not null,
    'attributionConsent', case when k.a = p_user then k.a_attribution_consent else k.b_attribution_consent end,
    'version', k.version)
  from public.creator_cards c where c.user_id = (case when k.a = p_user then k.b else k.a end)
    and c.card_share and c.deleted_at is null and public.sc_member_is_admitted(k.circle_id, c.user_id)
    and not public.sc_member_blocked(k.circle_id, p_user, c.user_id);
$$;

create function public.sc_member_provenance(m public.memberships, p_viewer uuid) returns jsonb
language sql stable strict set search_path = '' as $$
  select jsonb_build_object('kind', m.path, 'inviter', i.inviter,
    'label', case m.path when 'founding' then 'Admitted by founding curators'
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

create function public.sc_member_completed(p_circle uuid, p_user uuid) returns boolean
language plpgsql stable set search_path = '' as $$
begin
  if to_regclass('public.matches') is null then return false; end if;
  return exists (select 1 from public.matches m join public.rounds r on r.id = m.round_id
    where r.circle_id = p_circle and p_user in (m.a, m.b) and m.status = 'completed');
end;
$$;

create function public.sc_member_visible(p_circle uuid, p_viewer uuid, p_other uuid) returns boolean
language sql stable set search_path = '' as $$
  select public.sc_member_is_admitted(p_circle, p_other) and not public.sc_member_blocked(p_circle, p_viewer, p_other)
    and exists (select 1 from public.creator_cards where user_id = p_other and card_share and deleted_at is null);
$$;

create function public.sc_member_directory_card(c public.creator_cards, m public.memberships, p_viewer uuid) returns jsonb
language sql stable strict set search_path = '' as $$
  select public.sc_member_format_card(c) || jsonb_build_object('provenance', public.sc_member_provenance(m, p_viewer),
    'completedMeeting', public.sc_member_completed(m.circle_id, m.user_id));
$$;

create function public.sc_member_overview(p_circle uuid, p_actor uuid, p_application uuid, p_limit integer) returns jsonb
language plpgsql set search_path = '' as $$
declare v_now timestamptz := clock_timestamp();
begin
  if not public.sc_member_is_curator(p_circle, p_actor) then raise exception 'forbidden'; end if;
  if p_application is not null and not exists (select 1 from public.applications where id = p_application and circle_id = p_circle)
    then raise exception 'not_found'; end if;
  insert into public.audit_events(circle_id, actor_id, target_id, action)
    values (p_circle, p_actor, p_application, 'curator_overview');
  return jsonb_build_object(
    'circle', (select public.sc_member_format_circle(c) from public.circles c where c.id = p_circle),
    'counts', (select jsonb_build_object('admitted', count(*) filter (where status = 'admitted'),
      'waitlisted', count(*) filter (where status = 'waitlisted'), 'underReview', count(*) filter (where status = 'under_review'),
      'openReports', (select count(*) from public.safety_reports where circle_id = p_circle and status = 'open'))
      from public.memberships where circle_id = p_circle),
    'members', coalesce((select jsonb_agg(m.projection order by m.created_at desc, m.user_id) from (
      select m.created_at, m.user_id, jsonb_build_object('membership', public.sc_member_format_membership(m),
        'displayName', c.display_name, 'profileComplete', coalesce(s.profile_complete, false)) as projection
      from public.memberships m left join public.creator_cards c on c.user_id = m.user_id and c.deleted_at is null
      left join public.creator_settings s on s.user_id = m.user_id
      where m.circle_id = p_circle order by m.created_at desc, m.user_id limit p_limit) m), '[]'),
    'applications', coalesce((select jsonb_agg(a.projection order by a.submitted_at desc, a.id) from (
      select a.id, a.submitted_at, jsonb_build_object('membership', public.sc_member_format_membership(m),
        'application', public.sc_member_format_application(a) || jsonb_build_object('privateReviewNote', a.private_review_note),
        'profile', public.sc_member_format_card(c), 'evidence', public.sc_member_owned_evidence(a.user_id),
        'history', coalesce((select jsonb_agg(h.projection order by h.created_at desc) from (
          select e.created_at, jsonb_build_object('action', e.action, 'actorId', e.actor_id, 'createdAt', e.created_at,
            'metadata', e.metadata) as projection from public.audit_events e
          where e.circle_id = p_circle and e.target_id = a.user_id and e.action in ('application_submitted', 'application_updated', 'membership_review')
          order by e.created_at desc limit 50) h), '[]')) as projection
      from public.applications a join public.memberships m using (circle_id, user_id)
      left join public.creator_cards c on c.user_id = a.user_id and c.deleted_at is null
      where a.circle_id = p_circle and (p_application is null or a.id = p_application)
      order by a.submitted_at desc, a.id limit p_limit) a), '[]'),
    'invites', coalesce((select jsonb_agg(public.sc_member_format_invite(i, v_now) order by i.created_at desc, i.id)
      from (select * from public.invites where circle_id = p_circle order by created_at desc, id limit p_limit) i), '[]'),
    'reports', coalesce((select jsonb_agg(public.sc_member_format_report(r, true) order by r.created_at desc, r.id)
      from (select * from public.safety_reports where circle_id = p_circle order by created_at desc, id limit p_limit) r), '[]'),
    'blocks', coalesce((select jsonb_agg(jsonb_build_object('blockerId', b.blocker_id, 'blockedId', b.blocked_id, 'createdAt', b.created_at)
      order by b.created_at desc, b.blocker_id, b.blocked_id)
      from (select * from public.member_blocks where circle_id = p_circle order by created_at desc, blocker_id, blocked_id limit p_limit) b), '[]'))
    || public.sc_member_round_details(p_circle);
end;
$$;
