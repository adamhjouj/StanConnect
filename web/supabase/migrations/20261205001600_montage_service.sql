begin;

-- A creator's own Studio montage Worker (server/studio/worker on their Cloudflare account). Null uses the shared one.
-- Only the Bun API reads these, with the service role; the key never leaves the server.
alter table public.meet_settings
  add column montage_url text check (montage_url ~ '^https://[^/]{1,190}$'),
  add column montage_key text check (char_length(montage_key) between 8 and 200),
  add check ((montage_url is null) = (montage_key is null));

commit;
