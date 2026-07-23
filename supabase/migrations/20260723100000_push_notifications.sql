-- Web Push subscriptions for the "incomplete tasks" reminder feature (1pm/8pm
-- in each user's own local time). One row per (user, browser/device) — a
-- user with the PWA on multiple devices gets one subscription per device.
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  -- IANA zone (e.g. "Europe/Dublin"), captured client-side at subscribe time
  -- so the sender can work out when it's 1pm/8pm for this specific device.
  timezone text not null,
  created_at timestamptz not null default now()
);

create index push_subscriptions_user_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;

create policy "users manage their own push subscriptions"
  on public.push_subscriptions for all
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

grant select, insert, delete on public.push_subscriptions to authenticated;

-- Dedup guard so a retried/overlapping cron run can't double-send the same
-- day's 1pm or 8pm reminder to the same subscription.
create table public.push_reminder_log (
  subscription_id uuid not null references public.push_subscriptions (id) on delete cascade,
  local_date date not null,
  slot text not null check (slot in ('13:00', '20:00')),
  sent_at timestamptz not null default now(),
  primary key (subscription_id, local_date, slot)
);

-- No RLS policies: this table is only ever touched by the send-task-reminders
-- edge function using the service role key, never by client requests.
alter table public.push_reminder_log enable row level security;
