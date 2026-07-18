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
};

/** Streak/completion requirements only apply to daily tasks; weekly ones
 * (e.g. 75 Soft's "active recovery day") are tracked but optional per-day. */
export function requiredDailyTasks(taskSchema: TaskSchemaEntry[]): TaskSchemaEntry[] {
  return taskSchema.filter((task) => task.frequency === 'daily');
}
