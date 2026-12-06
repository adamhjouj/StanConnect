-- For the demo, everyone is available to everybody: every member's profile card is shared with all members, and
-- Connectly may use everyone's profile for collab ideas and Montage Pitches. A newcomer's card used to start private,
-- so a "just joined your Inspo Group" notification opened onto someone Meet hid, with no montage to watch.
-- A member can still switch either off on their profile afterwards.
alter table public.creator_cards alter column card_share set default true;
alter table public.creator_settings alter column ai_consent set default true, alter column pair_evidence_consent set default true;

-- Builds of the app and API from before this send false on a creator's first save (Stanley drafts the first card),
-- so each member's first card and settings rows start shared whatever they were given. Later saves are left alone.
create function public.sc_share_by_default() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'creator_cards' then
    if not exists (select 1 from public.creator_cards where user_id = new.user_id) then new.card_share := true; end if;
  elsif not exists (select 1 from public.creator_settings where user_id = new.user_id) then
    new.ai_consent := true;
    new.pair_evidence_consent := true;
  end if;
  return new;
end;
$$;
revoke all on function public.sc_share_by_default() from public, anon, authenticated, service_role;

create trigger creator_cards_share_by_default before insert on public.creator_cards
for each row execute function public.sc_share_by_default();
create trigger creator_settings_share_by_default before insert on public.creator_settings
for each row execute function public.sc_share_by_default();

-- Everyone already here, too.
update public.creator_cards set card_share = true, version = version + 1, updated_at = now()
  where not card_share and deleted_at is null;
insert into public.creator_settings (user_id)
  select user_id from public.creator_cards where deleted_at is null
  on conflict (user_id) do nothing;
update public.creator_settings s set ai_consent = true, pair_evidence_consent = true, version = s.version + 1, updated_at = now()
  where (not s.ai_consent or not s.pair_evidence_consent)
    and exists (select 1 from public.creator_cards c where c.user_id = s.user_id and c.deleted_at is null);
