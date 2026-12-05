alter table sc_instagram_private.flows add column person_authorized boolean not null default true;

-- Unified Login proves access to an asset owned by a business portfolio.
-- A verified personal email is still required to sign in to Stan Connect.
create function public.sc_instagram_issue_asset(p_state text, p_ticket text, p_instagram text, p_handle text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not public.sc_instagram_issue(p_state, p_ticket, p_instagram, p_handle) then return false; end if;
  update sc_instagram_private.flows set person_authorized = false where state_digest = p_state;
  return true;
end;
$$;

alter function public.sc_instagram_resolve(text, text) set schema sc_instagram_private;
alter function sc_instagram_private.sc_instagram_resolve(text, text) rename to resolve_person;
revoke all on function sc_instagram_private.resolve_person(text, text) from public, anon, authenticated, service_role;

create function public.sc_instagram_resolve(p_ticket text, p_challenge text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_flow sc_instagram_private.flows;
begin
  select * into v_flow from sc_instagram_private.flows
    where ticket_digest = p_ticket and challenge = p_challenge for update;
  if not found or v_flow.expires_at <= clock_timestamp() or v_flow.linked_id is not null then
    raise exception 'instagram_ticket_invalid';
  end if;
  if v_flow.person_authorized then
    return sc_instagram_private.resolve_person(p_ticket, p_challenge);
  end if;
  return jsonb_build_object('handle', v_flow.handle, 'tokenHash', null);
end;
$$;

revoke all on function public.sc_instagram_issue_asset(text, text, text, text),
  public.sc_instagram_resolve(text, text) from public, anon, authenticated;
grant execute on function public.sc_instagram_issue_asset(text, text, text, text),
  public.sc_instagram_resolve(text, text) to service_role;
