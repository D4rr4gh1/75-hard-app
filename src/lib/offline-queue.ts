import {
  getAttemptWithDefinition,
  getDailyLog,
  setTaskCompletion,
  setTaskNotes,
  uploadProgressPhoto,
} from '@/lib/challenges';
import { Json } from '@/lib/database.types';
import { loadCache, saveCache } from '@/lib/local-cache';
import { TaskSchemaEntry } from '@/types/challenge';

const QUEUE_KEY = 'offline_action_queue';
const MAX_ATTEMPTS = 3;

type ToggleTaskAction = {
  id: string;
  attempts: number;
  kind: 'toggle_task';
  attemptId: string;
  logId: string;
  taskId: string;
  completed: boolean;
  value?: Json;
};

type SetNotesAction = {
  id: string;
  attempts: number;
  kind: 'set_notes';
  logId: string;
  taskId: string;
  notes: string;
};

type UploadPhotoAction = {
  id: string;
  attempts: number;
  kind: 'upload_photo';
  userId: string;
  attemptId: string;
  logId: string;
  uri: string;
  contentType: string;
  fileExt: string;
};

export type PendingAction = ToggleTaskAction | SetNotesAction | UploadPhotoAction;

// Plain `Omit<Union, K>` collapses to the keys common across every member
// instead of distributing per-member, since `keyof` a union is already the
// intersection of its members' keys. This distributes it properly.
type DistributiveOmit<T, K extends keyof never> = T extends unknown ? Omit<T, K> : never;
type NewAction = DistributiveOmit<PendingAction, 'id' | 'attempts'>;

async function getQueue(): Promise<PendingAction[]> {
  return (await loadCache<PendingAction[]>(QUEUE_KEY)) ?? [];
}

async function setQueue(queue: PendingAction[]): Promise<void> {
  await saveCache(QUEUE_KEY, queue);
}

export async function enqueueAction(action: NewAction): Promise<void> {
  const queue = await getQueue();
  const withMeta = {
    ...action,
    id: `${queue.length}-${Math.random().toString(36).slice(2)}`,
    attempts: 0,
  } as PendingAction;
  await setQueue([...queue, withMeta]);
}

export async function getPendingCount(): Promise<number> {
  return (await getQueue()).length;
}

/**
 * Replays queued actions against the server, oldest first. Each action
 * re-fetches the current attempt/log from the server rather than trusting
 * whatever was true when it was queued, since earlier actions in the same
 * flush may have changed streak state that this one needs to build on.
 */
export async function flushQueue(): Promise<void> {
  const queue = await getQueue();
  if (queue.length === 0) return;

  const remaining: PendingAction[] = [];

  for (const action of queue) {
    try {
      await processAction(action);
    } catch {
      const attempts = action.attempts + 1;
      if (attempts < MAX_ATTEMPTS) {
        remaining.push({ ...action, attempts } as PendingAction);
      }
      // else: drop it after repeated failures rather than blocking the
      // queue forever on one broken action (e.g. an expired web blob: URL).
    }
  }

  await setQueue(remaining);
}

async function processAction(action: PendingAction): Promise<void> {
  switch (action.kind) {
    case 'toggle_task': {
      const [attempt, log] = await Promise.all([
        getAttemptWithDefinition(action.attemptId),
        getDailyLog(action.logId),
      ]);
      await setTaskCompletion({
        attempt,
        log,
        taskSchema: attempt.challenge_definitions.task_schema as unknown as TaskSchemaEntry[],
        durationDays: attempt.challenge_definitions.duration_days,
        challengeName: attempt.challenge_definitions.name,
        taskId: action.taskId,
        completed: action.completed,
        value: action.value,
      });
      return;
    }
    case 'set_notes':
      await setTaskNotes(action.logId, action.taskId, action.notes);
      return;
    case 'upload_photo': {
      const attempt = await getAttemptWithDefinition(action.attemptId);
      await uploadProgressPhoto({
        userId: action.userId,
        attemptId: action.attemptId,
        logId: action.logId,
        groupId: attempt.group_id,
        uri: action.uri,
        contentType: action.contentType,
        fileExt: action.fileExt,
      });
      return;
    }
  }
}
