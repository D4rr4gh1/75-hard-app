-- Lets a user attach a persistent per-task detail to their current attempt
-- (e.g. which book they're reading, which diet they're following), so they
-- don't have to retype it into a task's notes every single day. Scoped to
-- the attempt (not the definition) since it's specific to this run of the
-- challenge, not the challenge itself — a shared preset shouldn't carry one
-- user's book title into another user's attempt of the same preset.
alter table public.challenge_attempts
  add column task_config jsonb not null default '{}'::jsonb;
