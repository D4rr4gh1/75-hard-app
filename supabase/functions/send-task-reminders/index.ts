// Runs every 15 minutes via pg_cron (see the push_notifications_cron
// migration). Sends a Web Push reminder to any subscription whose device
// timezone currently reads 1pm or 8pm and still has incomplete tasks today.
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const VAPID_PUBLIC_KEY = Deno.env.get('VAPID_PUBLIC_KEY')!;
const VAPID_PRIVATE_KEY = Deno.env.get('VAPID_PRIVATE_KEY')!;

webpush.setVapidDetails('mailto:darragh.connolly@helvar.com', VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

type TaskSchemaEntry = {
  task_id: string;
  label: string;
  frequency: 'daily' | 'weekly';
  substitutes_for?: string;
};

function localParts(date: Date, timeZone: string) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const parts = Object.fromEntries(formatter.formatToParts(date).map((p) => [p.type, p.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour), minute: Number(parts.minute) };
}

/** Mirrors src/types/challenge.ts's isTaskSatisfied — duplicated here since
 * this Deno function can't import from the Expo app's TS sources. */
function isTaskSatisfied(task: TaskSchemaEntry, taskSchema: TaskSchemaEntry[], completedIds: Set<string>): boolean {
  if (completedIds.has(task.task_id)) return true;
  return taskSchema.some((t) => t.substitutes_for === task.task_id && completedIds.has(t.task_id));
}

Deno.serve(async () => {
  const now = new Date();

  const { data: subscriptions, error: subError } = await supabase
    .from('push_subscriptions')
    .select('id, user_id, endpoint, p256dh, auth, timezone');
  if (subError) throw subError;

  let sent = 0;

  for (const sub of subscriptions ?? []) {
    const { date: localDate, hour, minute } = localParts(now, sub.timezone);
    const slot = hour === 13 ? '13:00' : hour === 20 ? '20:00' : null;
    // The 15-min cron can't land exactly on the hour in every timezone (e.g.
    // UTC+5:30/+5:45 offsets), so this treats "the first 15 minutes of the
    // target hour" as the send window rather than requiring minute === 0.
    if (!slot || minute >= 15) continue;

    // Claims this (subscription, date, slot) atomically — if it's already
    // been claimed by an earlier/overlapping run, this insert fails and we
    // skip, so the same reminder never sends twice.
    const { error: claimError } = await supabase
      .from('push_reminder_log')
      .insert({ subscription_id: sub.id, local_date: localDate, slot });
    if (claimError) continue;

    const { data: attempt } = await supabase
      .from('challenge_attempts')
      .select('id, challenge_definitions(task_schema)')
      .eq('user_id', sub.user_id)
      .eq('status', 'active')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!attempt) continue;

    const taskSchema = (attempt.challenge_definitions as unknown as { task_schema: TaskSchemaEntry[] }).task_schema;
    const required = taskSchema.filter((t) => t.frequency === 'daily');

    const { data: log } = await supabase
      .from('daily_logs')
      .select('id')
      .eq('attempt_id', attempt.id)
      .eq('log_date', localDate)
      .maybeSingle();

    let completedIds = new Set<string>();
    if (log) {
      const { data: completions } = await supabase.from('task_completions').select('task_id').eq('daily_log_id', log.id);
      completedIds = new Set((completions ?? []).map((c) => c.task_id));
    }

    const incomplete = required.filter((t) => !isTaskSatisfied(t, taskSchema, completedIds));
    if (incomplete.length === 0) continue;

    const labels = incomplete.map((t) => t.label);
    const body =
      labels.length <= 3
        ? `Still to do today: ${labels.join(', ')}`
        : `Still to do today: ${labels.slice(0, 3).join(', ')} and ${labels.length - 3} more`;

    try {
      await webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        JSON.stringify({ title: '75 Hard reminder', body, url: '/' })
      );
      sent++;
    } catch (err) {
      const statusCode = (err as { statusCode?: number }).statusCode;
      if (statusCode === 404 || statusCode === 410) {
        await supabase.from('push_subscriptions').delete().eq('id', sub.id);
      }
    }
  }

  return new Response(JSON.stringify({ checked: subscriptions?.length ?? 0, sent }), {
    headers: { 'Content-Type': 'application/json' },
  });
});
