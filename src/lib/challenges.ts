import { Database, Json } from '@/lib/database.types';
import { addDays, dayNumber, todayISODate, weekStartDate } from '@/lib/date';
import {
  CheckinPayload,
  CheckinTaskSummary,
  deleteFeedEventByRef,
  postFeedEvent,
  upsertFeedEvent,
} from '@/lib/feed';
import { supabase } from '@/lib/supabase';
import { isTaskSatisfied, requiredDailyTasks, TaskSchemaEntry } from '@/types/challenge';

/** Reached-day milestones to post to the group feed; the final day is
 * handled separately as a "completed" milestone instead. */
const DAY_MILESTONES = [1, 25, 50];

function milestoneMessageForDay(day: number, durationDays: number): string | null {
  if (day === 1) return 'Started the challenge';
  if (DAY_MILESTONES.includes(day) && day < durationDays) return `Reached Day ${day}`;
  return null;
}

export type ChallengeDefinition = Database['public']['Tables']['challenge_definitions']['Row'];
export type ChallengeAttempt = Database['public']['Tables']['challenge_attempts']['Row'];
export type DailyLog = Database['public']['Tables']['daily_logs']['Row'];
export type TaskCompletion = Database['public']['Tables']['task_completions']['Row'];
export type TaskStreak = Database['public']['Tables']['task_streaks']['Row'];

export async function createCustomDefinition(
  ownerUserId: string,
  name: string,
  durationDays: number,
  taskSchema: TaskSchemaEntry[]
): Promise<ChallengeDefinition> {
  const { data, error } = await supabase
    .from('challenge_definitions')
    .insert({
      owner_user_id: ownerUserId,
      type: 'custom',
      name,
      duration_days: durationDays,
      task_schema: taskSchema as unknown as Json,
    })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function getAttemptWithDefinition(
  attemptId: string
): Promise<ChallengeAttempt & { challenge_definitions: ChallengeDefinition }> {
  const { data, error } = await supabase
    .from('challenge_attempts')
    .select('*, challenge_definitions(*)')
    .eq('id', attemptId)
    .single();
  if (error) throw error;
  return data;
}

export async function getDailyLog(logId: string): Promise<DailyLog> {
  const { data, error } = await supabase.from('daily_logs').select('*').eq('id', logId).single();
  if (error) throw error;
  return data;
}

export async function getPresetDefinitions(): Promise<ChallengeDefinition[]> {
  const { data, error } = await supabase
    .from('challenge_definitions')
    .select('*')
    .is('owner_user_id', null)
    .order('type');
  if (error) throw error;
  return data;
}

export async function getActiveAttempt(
  userId: string
): Promise<
  | (ChallengeAttempt & {
      challenge_definitions: ChallengeDefinition;
      challenge_groups: { name: string } | null;
    })
  | null
> {
  const { data, error } = await supabase
    .from('challenge_attempts')
    .select('*, challenge_definitions(*), challenge_groups(name)')
    .eq('user_id', userId)
    .eq('status', 'active')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function startAttempt(
  userId: string,
  definitionId: string,
  groupId?: string | null,
  startDate: string = todayISODate(),
  taskConfig?: Json
): Promise<ChallengeAttempt> {
  const { data, error } = await supabase
    .from('challenge_attempts')
    .insert({
      user_id: userId,
      challenge_definition_id: definitionId,
      group_id: groupId ?? null,
      start_date: startDate,
      task_config: taskConfig ?? {},
    })
    .select()
    .single();
  if (error) throw error;
  return data;
}

/** Lets a user correct their challenge's start date (e.g. they started a few
 * days ago but only just set up the app) — every "day" display and milestone
 * derives from this rather than a stored day counter, so this alone reshapes
 * the whole attempt's timeline. */
export async function updateStartDate(attemptId: string, startDate: string): Promise<ChallengeAttempt> {
  const { data, error } = await supabase
    .from('challenge_attempts')
    .update({ start_date: startDate })
    .eq('id', attemptId)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function restartAttempt(attempt: ChallengeAttempt): Promise<ChallengeAttempt> {
  const { error } = await supabase
    .from('challenge_attempts')
    .update({ status: 'broken' })
    .eq('id', attempt.id);
  if (error) throw error;
  // Carried forward on the assumption a restart is the same run of the same
  // challenge (same book, same diet) rather than a fresh start.
  return startAttempt(
    attempt.user_id,
    attempt.challenge_definition_id,
    attempt.group_id,
    undefined,
    attempt.task_config
  );
}

/** Sets (or clears, with an empty string) the persistent per-task detail for
 * this attempt — e.g. the book being read, the diet being followed — so it
 * doesn't need retyping into that task's notes every day. */
export async function setTaskConfigEntry(
  attempt: ChallengeAttempt,
  taskId: string,
  detail: string
): Promise<Record<string, string>> {
  const current = (attempt.task_config as Record<string, string> | null) ?? {};
  const next = { ...current, [taskId]: detail };
  const { error } = await supabase
    .from('challenge_attempts')
    .update({ task_config: next as unknown as Json })
    .eq('id', attempt.id);
  if (error) throw error;
  return next;
}

export type ChecklistState = {
  log: DailyLog;
  completions: TaskCompletion[];
  taskStreaks: TaskStreak[];
  streakJustBroke: boolean;
  /** Once-per-week tasks (e.g. 75 Soft's recovery day) already used on a
   * different day this week — not selectable again until next Monday.
   * A plain array (not a Set) so it survives the offline JSON cache round-trip. */
  blockedTaskIds: string[];
};

/** Whether a once-per-week task (identified by `substitutes_for` being set)
 * was already completed on some other day within the week containing
 * `today` — used to block re-selecting it until the week resets on Monday. */
async function isWeeklyTaskUsedElsewhereThisWeek(
  attemptId: string,
  taskId: string,
  today: string,
  excludeLogId: string
): Promise<boolean> {
  const { data, error } = await supabase
    .from('daily_logs')
    .select('id, task_completions!inner(task_id)')
    .eq('attempt_id', attemptId)
    .eq('task_completions.task_id', taskId)
    .gte('log_date', weekStartDate(today))
    .neq('id', excludeLogId);
  if (error) throw error;
  return (data ?? []).length > 0;
}

/**
 * Loads (or creates) today's daily log for an attempt. On a day's first
 * visit, checks whether yesterday went uncompleted and — per design spec
 * §5 — breaks the streak automatically but leaves restarting the attempt
 * to the user (via `streakJustBroke`), rather than forcing a hard reset.
 */
export async function loadTodayChecklist(
  attempt: ChallengeAttempt,
  taskSchema: TaskSchemaEntry[],
  durationDays: number
): Promise<ChecklistState> {
  const today = todayISODate();

  const { data: existingLog, error: fetchError } = await supabase
    .from('daily_logs')
    .select('*')
    .eq('attempt_id', attempt.id)
    .eq('log_date', today)
    .maybeSingle();
  if (fetchError) throw fetchError;

  let log = existingLog;
  let streakJustBroke = false;

  if (!log) {
    const isFirstDay = attempt.start_date === today;

    if (!isFirstDay) {
      streakJustBroke = await breakStreakIfDayWasMissed(attempt, today);
    }

    const { data: createdLog, error: insertError } = await supabase
      .from('daily_logs')
      .insert({ attempt_id: attempt.id, log_date: today })
      .select()
      .single();
    if (insertError) throw insertError;
    log = createdLog;

    const message = milestoneMessageForDay(dayNumber(attempt.start_date, today), durationDays);
    if (message) {
      await postFeedEvent({
        actorUserId: attempt.user_id,
        groupId: attempt.group_id,
        type: 'milestone',
        payload: { message },
      });
    }
  }

  const [{ data: completions, error: completionsError }, { data: taskStreaks, error: streaksError }] =
    await Promise.all([
      supabase.from('task_completions').select('*').eq('daily_log_id', log.id),
      supabase.from('task_streaks').select('*').eq('attempt_id', attempt.id),
    ]);
  if (completionsError) throw completionsError;
  if (streaksError) throw streaksError;

  const weeklySubstituteTasks = taskSchema.filter((t) => t.frequency === 'weekly' && t.substitutes_for);
  const blockedChecks = await Promise.all(
    weeklySubstituteTasks.map(async (t) => ({
      taskId: t.task_id,
      usedElsewhere: await isWeeklyTaskUsedElsewhereThisWeek(attempt.id, t.task_id, today, log.id),
    }))
  );
  const blockedTaskIds = blockedChecks.filter((c) => c.usedElsewhere).map((c) => c.taskId);

  return { log, completions: completions ?? [], taskStreaks: taskStreaks ?? [], streakJustBroke, blockedTaskIds };
}

async function breakStreakIfDayWasMissed(attempt: ChallengeAttempt, today: string): Promise<boolean> {
  const yesterday = addDays(today, -1);

  const { data: yesterdayLog, error: yesterdayLogError } = await supabase
    .from('daily_logs')
    .select('*')
    .eq('attempt_id', attempt.id)
    .eq('log_date', yesterday)
    .maybeSingle();
  if (yesterdayLogError) throw yesterdayLogError;

  const dayWasMissed = !yesterdayLog || !yesterdayLog.all_tasks_complete;

  let broke = false;
  if (dayWasMissed && attempt.current_day_streak > 0) {
    broke = true;
    const { error } = await supabase
      .from('challenge_attempts')
      .update({ current_day_streak: 0 })
      .eq('id', attempt.id);
    if (error) throw error;
    attempt.current_day_streak = 0;

    await postFeedEvent({
      actorUserId: attempt.user_id,
      groupId: attempt.group_id,
      type: 'streak_broken',
    });
  }

  const { data: streaks, error: streaksError } = await supabase
    .from('task_streaks')
    .select('*')
    .eq('attempt_id', attempt.id)
    .gt('current_streak', 0);
  if (streaksError) throw streaksError;

  const { data: yesterdayCompletions } = yesterdayLog
    ? await supabase.from('task_completions').select('task_id').eq('daily_log_id', yesterdayLog.id)
    : { data: [] as { task_id: string }[] };

  const completedYesterday = new Set((yesterdayCompletions ?? []).map((c) => c.task_id));
  const toReset = (streaks ?? []).filter((s) => !completedYesterday.has(s.task_id));

  await Promise.all(
    toReset.map((s) =>
      supabase
        .from('task_streaks')
        .update({ current_streak: 0 })
        .eq('attempt_id', attempt.id)
        .eq('task_id', s.task_id)
    )
  );

  return broke;
}

async function updateTaskStreak(attempt: ChallengeAttempt, taskId: string, completed: boolean) {
  const { data: existing, error } = await supabase
    .from('task_streaks')
    .select('*')
    .eq('attempt_id', attempt.id)
    .eq('task_id', taskId)
    .maybeSingle();
  if (error) throw error;

  const current = existing?.current_streak ?? 0;
  const longest = existing?.longest_streak ?? 0;
  const nextCurrent = completed ? current + 1 : Math.max(0, current - 1);
  const nextLongest = Math.max(longest, nextCurrent);

  const { error: upsertError } = await supabase
    .from('task_streaks')
    .upsert(
      { attempt_id: attempt.id, task_id: taskId, current_streak: nextCurrent, longest_streak: nextLongest },
      { onConflict: 'attempt_id,task_id' }
    );
  if (upsertError) throw upsertError;
}

/**
 * Keeps the day's single roundup post in sync with whatever's been ticked so
 * far — created on the first tick, refreshed in place on every tick after
 * (including un-ticks), rather than only appearing once at 100% completion.
 */
async function syncDayRoundupPost(
  attempt: ChallengeAttempt,
  log: DailyLog,
  taskSchema: TaskSchemaEntry[],
  durationDays: number,
  challengeName: string,
  completions: { task_id: string; value: Json; notes: string | null }[],
  allComplete: boolean
): Promise<void> {
  if (completions.length === 0) {
    await deleteFeedEventByRef({ actorUserId: attempt.user_id, type: 'checkin', refId: log.id });
    return;
  }

  const required = requiredDailyTasks(taskSchema);
  const day = dayNumber(attempt.start_date, log.log_date);

  // Denormalized here rather than re-fetched by viewers: this becomes the
  // content of the day's roundup post, so it shouldn't drift if the
  // challenge definition or the underlying log entries change later.
  const { data: photoRow } = await supabase
    .from('progress_photos')
    .select('photo_path')
    .eq('daily_log_id', log.id)
    .maybeSingle();

  const tasks: CheckinTaskSummary[] = completions
    .filter((c) => c.task_id !== 'photo')
    .map((c) => {
      const schema = taskSchema.find((t) => t.task_id === c.task_id);
      return {
        task_id: c.task_id,
        label: schema?.label ?? c.task_id,
        kind: schema?.kind ?? 'checkbox',
        unit: schema?.unit,
        target_value: schema?.target_value,
        value: c.value,
        notes: c.notes,
      };
    });

  const completedIds = new Set(completions.map((c) => c.task_id));
  const payload: CheckinPayload = {
    day,
    challenge_name: challengeName,
    duration_days: durationDays,
    photo_path: photoRow?.photo_path ?? null,
    complete: allComplete,
    progress: {
      done: required.filter((t) => isTaskSatisfied(t, taskSchema, completedIds)).length,
      total: required.length,
    },
    tasks,
  };

  await upsertFeedEvent({
    actorUserId: attempt.user_id,
    groupId: attempt.group_id,
    type: 'checkin',
    refId: log.id,
    payload: payload as unknown as Json,
  });
}

async function recomputeDayCompletion(
  attempt: ChallengeAttempt,
  log: DailyLog,
  taskSchema: TaskSchemaEntry[],
  durationDays: number,
  challengeName: string
): Promise<DailyLog> {
  const required = requiredDailyTasks(taskSchema);
  const { data: completions, error } = await supabase
    .from('task_completions')
    .select('task_id, value, notes')
    .eq('daily_log_id', log.id);
  if (error) throw error;

  const completedIds = new Set((completions ?? []).map((c) => c.task_id));
  const allComplete = required.every((task) => isTaskSatisfied(task, taskSchema, completedIds));

  await syncDayRoundupPost(attempt, log, taskSchema, durationDays, challengeName, completions ?? [], allComplete);

  if (allComplete === log.all_tasks_complete) {
    return { ...log, all_tasks_complete: allComplete };
  }

  const { error: logError } = await supabase
    .from('daily_logs')
    .update({ all_tasks_complete: allComplete })
    .eq('id', log.id);
  if (logError) throw logError;

  const nextCurrent = allComplete
    ? attempt.current_day_streak + 1
    : Math.max(0, attempt.current_day_streak - 1);
  const nextLongest = Math.max(attempt.longest_day_streak, nextCurrent);

  const { error: attemptError } = await supabase
    .from('challenge_attempts')
    .update({ current_day_streak: nextCurrent, longest_day_streak: nextLongest })
    .eq('id', attempt.id);
  if (attemptError) throw attemptError;

  attempt.current_day_streak = nextCurrent;
  attempt.longest_day_streak = nextLongest;

  if (allComplete) {
    const day = dayNumber(attempt.start_date, log.log_date);

    if (day >= durationDays) {
      const { error: completeError } = await supabase
        .from('challenge_attempts')
        .update({ status: 'completed' })
        .eq('id', attempt.id);
      if (completeError) throw completeError;
      attempt.status = 'completed';

      await postFeedEvent({
        actorUserId: attempt.user_id,
        groupId: attempt.group_id,
        type: 'milestone',
        payload: { message: `Completed ${challengeName}!` },
        refId: attempt.id,
      });
    }
  }

  return { ...log, all_tasks_complete: allComplete };
}

export async function setTaskCompletion(params: {
  attempt: ChallengeAttempt;
  log: DailyLog;
  taskSchema: TaskSchemaEntry[];
  durationDays: number;
  challengeName: string;
  taskId: string;
  completed: boolean;
  value?: Json;
  notes?: string | null;
}): Promise<DailyLog> {
  const { attempt, log, taskSchema, durationDays, challengeName, taskId, completed, value, notes } = params;

  if (completed) {
    // TaskRow re-calls this with completed: true on every amount-field blur
    // (e.g. correcting a counter's amount) even when nothing was unticked, so
    // whether a completion already existed determines whether this is a new
    // completion or just an edit — the streak may only advance on the former.
    const { data: existing, error: existingError } = await supabase
      .from('task_completions')
      .select('id')
      .eq('daily_log_id', log.id)
      .eq('task_id', taskId)
      .maybeSingle();
    if (existingError) throw existingError;

    // notes is omitted entirely (rather than sent as null) when the caller
    // isn't setting it, so re-completing an already-completed task (e.g.
    // adjusting a counter's amount) doesn't wipe out a note it already has.
    const { error } = await supabase
      .from('task_completions')
      .upsert(
        {
          daily_log_id: log.id,
          task_id: taskId,
          value: value ?? null,
          ...(notes !== undefined ? { notes } : {}),
        },
        { onConflict: 'daily_log_id,task_id' }
      );
    if (error) throw error;

    if (!existing) {
      await updateTaskStreak(attempt, taskId, true);
    }
  } else {
    const { error } = await supabase
      .from('task_completions')
      .delete()
      .eq('daily_log_id', log.id)
      .eq('task_id', taskId);
    if (error) throw error;

    await updateTaskStreak(attempt, taskId, false);
  }

  return recomputeDayCompletion(attempt, log, taskSchema, durationDays, challengeName);
}

export async function setTaskNotes(logId: string, taskId: string, notes: string) {
  const { error } = await supabase
    .from('task_completions')
    .update({ notes })
    .eq('daily_log_id', logId)
    .eq('task_id', taskId);
  if (error) throw error;
}

export async function uploadProgressPhoto(params: {
  userId: string;
  attemptId: string;
  logId: string;
  uri: string;
  contentType: string;
  fileExt: string;
}): Promise<string> {
  const { userId, attemptId, logId, uri, contentType, fileExt } = params;
  const path = `${userId}/${todayISODate()}-${logId}.${fileExt}`;

  const response = await fetch(uri);
  const arrayBuffer = await response.arrayBuffer();

  const { error: uploadError } = await supabase.storage
    .from('progress-photos')
    .upload(path, arrayBuffer, { contentType, upsert: true });
  if (uploadError) throw uploadError;

  const { error: insertError } = await supabase
    .from('progress_photos')
    .upsert(
      { user_id: userId, attempt_id: attemptId, daily_log_id: logId, photo_path: path },
      { onConflict: 'daily_log_id' }
    );
  if (insertError) throw insertError;

  return path;
}
