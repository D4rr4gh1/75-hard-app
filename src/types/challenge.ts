export type TaskKind = 'checkbox' | 'counter' | 'duration';
export type TaskFrequency = 'daily' | 'weekly';

export type TaskSchemaEntry = {
  task_id: string;
  label: string;
  kind: TaskKind;
  target_value?: number;
  unit?: string;
  frequency: TaskFrequency;
  allow_notes: boolean;
  /** task_id of a daily task this one can stand in for (e.g. 75 Soft's
   * "active recovery day" substituting for that day's workout) — completing
   * either one satisfies the substituted task's slot in the required count. */
  substitutes_for?: string;
};

/** Streak/completion requirements only apply to daily tasks; weekly ones
 * (e.g. 75 Soft's "active recovery day") are tracked but optional per-day. */
export function requiredDailyTasks(taskSchema: TaskSchemaEntry[]): TaskSchemaEntry[] {
  return taskSchema.filter((task) => task.frequency === 'daily');
}

/** A required (daily) task is satisfied either directly, or via a substitute
 * task that was completed instead (see `substitutes_for`). */
export function isTaskSatisfied(
  task: TaskSchemaEntry,
  taskSchema: TaskSchemaEntry[],
  completedTaskIds: Set<string>
): boolean {
  if (completedTaskIds.has(task.task_id)) return true;
  return taskSchema.some((t) => t.substitutes_for === task.task_id && completedTaskIds.has(t.task_id));
}
