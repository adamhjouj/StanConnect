begin;

-- The look each creator picks for their own Montage Pitch. The names match `montageStyles` in web/lib/contracts/meet.ts.
alter table public.meet_settings add column montage_style text not null default 'clean'
  check (montage_style in ('clean', 'anime', 'sports', 'retro'));

commit;
