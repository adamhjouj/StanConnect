begin;

create function public.sc_message_partner(p_match uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('name', e.snapshot#>>'{card,displayName}', 'handle', i.handle)
  from public.matches m
  join public.rounds r on r.id = m.round_id
  join public.match_members own on own.match_id = m.id and own.user_id = auth.uid()
  join public.match_members partner on partner.match_id = m.id and partner.user_id <> own.user_id
  join public.round_entries e on (e.round_id, e.user_id) = (m.round_id, partner.user_id)
  left join sc_instagram_private.identities i on i.user_id = partner.user_id
  where m.id = p_match and sc_gateway.verified(own.user_id)
    and own.response = 'accepted' and partner.response = 'accepted'
    and sc_round_internal.admitted(r.circle_id, own.user_id)
    and sc_round_internal.eligible_member(r.circle_id, partner.user_id)
    and not sc_round_internal.blocked(r.circle_id, m.a, m.b);
$$;

revoke all on function public.sc_message_partner(uuid) from public, anon, authenticated, service_role;
grant execute on function public.sc_message_partner(uuid) to authenticated;

commit;
