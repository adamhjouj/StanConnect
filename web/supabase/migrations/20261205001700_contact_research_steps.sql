begin;

-- The progress feed for a contact Stanley researches: short steps a model writes from the exchange with him,
-- each { kind, text, at } plus the attempt and event it came from.
alter table public.connection_edges add column steps jsonb not null default '[]'::jsonb;

commit;
