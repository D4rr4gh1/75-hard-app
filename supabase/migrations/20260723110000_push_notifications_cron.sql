-- Schedules the send-task-reminders edge function every 15 minutes. 15
-- minutes (not hourly) so the 1pm/8pm check still lands within the target
-- hour for timezones on a half/45-minute UTC offset (e.g. India, Nepal),
-- which an hourly-on-the-hour cron would otherwise miss entirely.
create extension if not exists pg_cron with schema extensions;
create extension if not exists pg_net with schema extensions;

select
  cron.schedule(
    'send-task-reminders',
    '*/15 * * * *',
    $$
    select net.http_post(
      url := 'https://verrijcvaiaoleufzblo.supabase.co/functions/v1/send-task-reminders',
      headers := '{"Content-Type": "application/json"}'::jsonb,
      body := '{}'::jsonb
    );
    $$
  );
