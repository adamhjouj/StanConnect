begin;

-- Stanley researches the contacts a person picks while onboarding. Two more states for a Contact Edge:
--   researching: waiting on Stanley, who is asked again when an answer fails its check.
--   failed: Stanley used every attempt and confirmed no public profile.
alter table public.connection_edges drop constraint connection_edges_status_check;
alter table public.connection_edges add constraint connection_edges_status_check
  check (status in ('pending', 'researching', 'ready', 'failed'));

alter table public.connection_edges
  -- Prompts sent to Stanley so far.
  add column attempts smallint not null default 0,
  -- What was wrong with Stanley's last answer. It goes into the next prompt, and stays as the reason once he gives up.
  add column note text check (char_length(note) <= 300),
  -- When the research ended, found or not.
  add column finished_at timestamptz,
  -- A push already told the person Stanley gave up, so the app does not tell them again.
  add column pushed boolean not null default false;

commit;
