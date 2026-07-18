-- Local dev only: supabase/seed.sql is applied by `supabase db reset` but is
-- NOT pushed to a linked hosted project. For a real deployment, the first
-- invite code has to be inserted manually (there's no one to invite the
-- first user) via the Supabase SQL editor:
--   insert into public.invite_codes (code) values ('some-code-you-choose');
insert into public.invite_codes (code) values ('LOCALDEV1');
