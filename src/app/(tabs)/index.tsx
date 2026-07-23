import * as ImagePicker from 'expo-image-picker';
import { Link } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, RefreshControl, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { GroupPicker } from '@/components/group-picker';
import { PullIndicator } from '@/components/pull-indicator';
import { TaskRow } from '@/components/task-row';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { usePullToRefresh } from '@/hooks/use-pull-to-refresh';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth-context';
import {
  ChallengeAttempt,
  ChallengeDefinition,
  ChecklistState,
  getActiveAttempt,
  getPresetDefinitions,
  loadTodayChecklist,
  restartAttempt,
  setTaskCompletion,
  setTaskNotes,
  startAttempt,
  uploadProgressPhoto,
} from '@/lib/challenges';
import { Json } from '@/lib/database.types';
import { dayNumber, todayISODate } from '@/lib/date';
import { ChallengeGroup, getMyGroups, GroupRole } from '@/lib/groups';
import { loadCache, saveCache } from '@/lib/local-cache';
import { useIsOnline } from '@/lib/network';
import { enqueueAction, flushQueue, getPendingCount } from '@/lib/offline-queue';
import { requiredDailyTasks, TaskSchemaEntry } from '@/types/challenge';

type Attempt = ChallengeAttempt & {
  challenge_definitions: ChallengeDefinition;
  challenge_groups: { name: string } | null;
};

type CachedChecklist = {
  attempt: Attempt;
  checklist: ChecklistState;
};

function checklistCacheKey(userId: string, date: string) {
  return `checklist_cache_${userId}_${date}`;
}

export default function HomeScreen() {
  const { session } = useAuth();
  const userId = session?.user.id;
  const isOnline = useIsOnline();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [presets, setPresets] = useState<ChallengeDefinition[]>([]);
  const [groups, setGroups] = useState<{ role: GroupRole; group: ChallengeGroup }[]>([]);
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [checklist, setChecklist] = useState<ChecklistState | null>(null);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);
  const [pendingCount, setPendingCount] = useState(0);
  const [offlineNoCache, setOfflineNoCache] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hasLoadedRef = useRef(false);

  const refresh = useCallback(async () => {
    if (!userId) return;
    // Only the very first load blocks the screen with a spinner — every
    // refresh after that keeps the current checklist on screen and shows the
    // pull/RefreshControl indicator instead, so re-fetching never blanks it.
    if (hasLoadedRef.current) setRefreshing(true);
    else setLoading(true);
    setError(null);
    setOfflineNoCache(false);

    if (!isOnline) {
      const cached = await loadCache<CachedChecklist>(checklistCacheKey(userId, todayISODate()));
      if (cached) {
        setAttempt(cached.attempt);
        setChecklist(cached.checklist);
      } else {
        setAttempt(null);
        setChecklist(null);
        setOfflineNoCache(true);
      }
      setPendingCount(await getPendingCount());
      hasLoadedRef.current = true;
      setLoading(false);
      setRefreshing(false);
      return;
    }

    try {
      await flushQueue();
      setPendingCount(await getPendingCount());

      const activeAttempt = await getActiveAttempt(userId);
      setAttempt(activeAttempt);

      if (!activeAttempt) {
        const [presetsData, groupsData] = await Promise.all([getPresetDefinitions(), getMyGroups(userId)]);
        setPresets(presetsData);
        setGroups(groupsData);
        setChecklist(null);
      } else {
        const taskSchema = activeAttempt.challenge_definitions.task_schema as unknown as TaskSchemaEntry[];
        const loaded = await loadTodayChecklist(
          activeAttempt,
          taskSchema,
          activeAttempt.challenge_definitions.duration_days
        );
        setChecklist(loaded);
        await saveCache(checklistCacheKey(userId, todayISODate()), { attempt: activeAttempt, checklist: loaded });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      hasLoadedRef.current = true;
      setLoading(false);
      setRefreshing(false);
    }
  }, [userId, isOnline]);

  const { pullDistance, scrollViewProps } = usePullToRefresh(refresh);

  async function handleStart(definitionId: string, groupId: string | null) {
    if (!userId) return;
    setLoading(true);
    try {
      await startAttempt(userId, definitionId, groupId);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setLoading(false);
    }
  }

  async function handleRestart() {
    if (!attempt) return;
    setLoading(true);
    try {
      await restartAttempt(attempt);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setLoading(false);
    }
  }

  async function handleToggle(task: TaskSchemaEntry, completed: boolean, amount?: number) {
    if (!attempt || !checklist || !userId) return;
    setBusyTaskId(task.task_id);
    try {
      const value = task.kind === 'checkbox' ? undefined : { amount: amount ?? task.target_value };
      const notes = configuredNoteFor(attempt, checklist, task, completed);

      if (isOnline) {
        await setTaskCompletion({
          attempt,
          log: checklist.log,
          taskSchema: attempt.challenge_definitions.task_schema as unknown as TaskSchemaEntry[],
          durationDays: attempt.challenge_definitions.duration_days,
          challengeName: attempt.challenge_definitions.name,
          taskId: task.task_id,
          completed,
          value,
          notes,
        });
        await refresh();
      } else {
        const updated = applyOptimisticCompletion(attempt, checklist, task, completed, value, notes);
        setChecklist(updated);
        await saveCache(checklistCacheKey(userId, todayISODate()), { attempt, checklist: updated });
        await enqueueAction({
          kind: 'toggle_task',
          attemptId: attempt.id,
          logId: checklist.log.id,
          taskId: task.task_id,
          completed,
          value,
          notes,
        });
        setPendingCount(await getPendingCount());
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyTaskId(null);
    }
  }

  async function handleNotes(taskId: string, notes: string) {
    if (!checklist) return;
    try {
      if (isOnline) {
        await setTaskNotes(checklist.log.id, taskId, notes);
      } else {
        await enqueueAction({ kind: 'set_notes', logId: checklist.log.id, taskId, notes });
        setPendingCount(await getPendingCount());
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function handlePhotoPress(task: TaskSchemaEntry) {
    if (!attempt || !checklist || !userId) return;
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setError('Photo library permission is required to add a progress photo.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.7,
    });
    if (result.canceled) return;

    const asset = result.assets[0];
    setBusyTaskId(task.task_id);
    try {
      const fileExt = asset.fileName?.split('.').pop() ?? 'jpg';

      if (isOnline) {
        await uploadProgressPhoto({
          userId,
          attemptId: attempt.id,
          logId: checklist.log.id,
          uri: asset.uri,
          contentType: asset.mimeType ?? 'image/jpeg',
          fileExt,
        });
        await setTaskCompletion({
          attempt,
          log: checklist.log,
          taskSchema: attempt.challenge_definitions.task_schema as unknown as TaskSchemaEntry[],
          durationDays: attempt.challenge_definitions.duration_days,
          challengeName: attempt.challenge_definitions.name,
          taskId: task.task_id,
          completed: true,
        });
        await refresh();
      } else {
        // Order matters: the photo has to actually exist before the
        // checklist completion (and its streak/day-completion math) replays.
        await enqueueAction({
          kind: 'upload_photo',
          userId,
          attemptId: attempt.id,
          logId: checklist.log.id,
          uri: asset.uri,
          contentType: asset.mimeType ?? 'image/jpeg',
          fileExt,
        });
        await enqueueAction({
          kind: 'toggle_task',
          attemptId: attempt.id,
          logId: checklist.log.id,
          taskId: task.task_id,
          completed: true,
        });
        const updated = applyOptimisticCompletion(attempt, checklist, task, true, undefined);
        setChecklist(updated);
        await saveCache(checklistCacheKey(userId, todayISODate()), { attempt, checklist: updated });
        setPendingCount(await getPendingCount());
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyTaskId(null);
    }
  }

  if (loading) {
    return (
      <ThemedView style={styles.centered}>
        <ActivityIndicator />
      </ThemedView>
    );
  }

  if (offlineNoCache) {
    return (
      <ThemedView style={styles.centered}>
        <ThemedText themeColor="textSecondary" style={styles.centeredText}>
          You&apos;re offline and today&apos;s checklist hasn&apos;t loaded on this device yet. Connect
          once to load it, then it&apos;ll keep working offline for the rest of the day.
        </ThemedText>
      </ThemedView>
    );
  }

  if (!attempt) {
    return <OnboardingView presets={presets} groups={groups} onStart={handleStart} error={error} />;
  }

  const taskSchema = attempt.challenge_definitions.task_schema as unknown as TaskSchemaEntry[];
  const today = dayNumber(attempt.start_date, checklist?.log.log_date ?? attempt.start_date);

  return (
    <ScrollView
      contentContainerStyle={styles.scrollContent}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
      {...scrollViewProps}
    >
      <SafeAreaView style={styles.safeArea}>
        <PullIndicator pullDistance={pullDistance} refreshing={refreshing} />
        <ThemedView style={styles.header}>
          <ThemedText type="subtitle">{attempt.challenge_definitions.name}</ThemedText>
          {attempt.challenge_groups && (
            <ThemedText type="small" themeColor="textSecondary">
              with {attempt.challenge_groups.name}
            </ThemedText>
          )}
          <ThemedText themeColor="textSecondary">
            Day {today} of {attempt.challenge_definitions.duration_days}
          </ThemedText>
          <ThemedText type="smallBold">🔥 {attempt.current_day_streak} day streak</ThemedText>
        </ThemedView>

        {!isOnline && (
          <Card style={styles.offlineBanner}>
            <ThemedText type="small">You&apos;re offline — changes will sync once you reconnect.</ThemedText>
          </Card>
        )}
        {isOnline && pendingCount > 0 && (
          <Card style={styles.offlineBanner}>
            <ThemedText type="small">Syncing {pendingCount} change{pendingCount === 1 ? '' : 's'}…</ThemedText>
          </Card>
        )}

        {checklist?.streakJustBroke && (
          <Card style={styles.streakBanner}>
            <ThemedText type="smallBold">Your streak broke — you missed a day.</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              You can keep going from where you are, or restart {attempt.challenge_definitions.name} from
              Day 1.
            </ThemedText>
            <Button title="Restart from Day 1" variant="secondary" onPress={handleRestart} />
          </Card>
        )}

        {error && (
          <ThemedText type="small" themeColor="danger">
            {error}
          </ThemedText>
        )}

        <ThemedView style={styles.taskList}>
          {taskSchema.map((task) => {
            const completion = checklist?.completions.find((c) => c.task_id === task.task_id);
            const streak = checklist?.taskStreaks.find((s) => s.task_id === task.task_id)?.current_streak;
            const blocked = !completion && (checklist?.blockedTaskIds.includes(task.task_id) ?? false);
            return (
              <TaskRow
                key={task.task_id}
                task={task}
                completion={completion}
                streak={streak}
                busy={busyTaskId === task.task_id}
                blocked={blocked}
                onToggle={(completed, amount) => handleToggle(task, completed, amount)}
                onNotesSubmit={(notes) => handleNotes(task.task_id, notes)}
                onPhotoPress={() => handlePhotoPress(task)}
              />
            );
          })}
        </ThemedView>
      </SafeAreaView>
    </ScrollView>
  );
}

/**
 * The configured detail for a task (e.g. book title, diet name) only gets
 * applied the first time a task is completed on a given day — re-toggling
 * (adjusting a counter's amount, say) shouldn't stomp a note the user has
 * since edited for that specific day.
 */
function configuredNoteFor(
  attempt: Attempt,
  checklist: ChecklistState,
  task: TaskSchemaEntry,
  completed: boolean
): string | undefined {
  if (!completed || !task.allow_notes) return undefined;
  const alreadyCompletedToday = checklist.completions.some((c) => c.task_id === task.task_id);
  if (alreadyCompletedToday) return undefined;
  const taskConfig = (attempt.task_config as Record<string, string> | null) ?? {};
  return taskConfig[task.task_id] || undefined;
}

/**
 * Client-side mirror of the completions half of recomputeDayCompletion, for
 * instant offline feedback. Streak numbers are deliberately left untouched —
 * that math depends on server state (yesterday's log, other queued actions)
 * we can't safely recompute offline, so it just shows the last-known value
 * until the queue flushes.
 */
function applyOptimisticCompletion(
  attempt: Attempt,
  checklist: ChecklistState,
  task: TaskSchemaEntry,
  completed: boolean,
  value: Json | undefined,
  notes?: string
): ChecklistState {
  const taskSchema = attempt.challenge_definitions.task_schema as unknown as TaskSchemaEntry[];
  const withoutTask = checklist.completions.filter((c) => c.task_id !== task.task_id);
  const completions = completed
    ? [
        ...withoutTask,
        {
          id: `local-${task.task_id}`,
          daily_log_id: checklist.log.id,
          task_id: task.task_id,
          value: (value ?? null) as never,
          notes: notes ?? null,
          completed_at: new Date().toISOString(),
        },
      ]
    : withoutTask;

  const required = requiredDailyTasks(taskSchema);
  const allComplete = required.every((t) => completions.some((c) => c.task_id === t.task_id));

  return { ...checklist, completions, log: { ...checklist.log, all_tasks_complete: allComplete } };
}

function OnboardingView({
  presets,
  groups,
  onStart,
  error,
}: {
  presets: ChallengeDefinition[];
  groups: { role: GroupRole; group: ChallengeGroup }[];
  onStart: (definitionId: string, groupId: string | null) => void;
  error: string | null;
}) {
  const theme = useTheme();
  const [selectedDefinitionId, setSelectedDefinitionId] = useState<string | null>(null);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);

  return (
    <ScrollView contentContainerStyle={styles.scrollContent}>
      <SafeAreaView style={styles.safeArea}>
        <ThemedText type="title" style={styles.onboardingTitle}>
          Pick your challenge
        </ThemedText>
        <ThemedText themeColor="textSecondary">
          Choose a preset to start today. Everyone in a group can be on their own day count.
        </ThemedText>

        {error && (
          <ThemedText type="small" themeColor="danger">
            {error}
          </ThemedText>
        )}

        <ThemedView style={styles.presetList}>
          {presets.map((preset) => (
            <Pressable key={preset.id} onPress={() => setSelectedDefinitionId(preset.id)}>
              <Card
                style={[
                  styles.presetCard,
                  selectedDefinitionId === preset.id && { borderColor: theme.tint, borderWidth: 2 },
                ]}>
                <ThemedText type="subtitle">{preset.name}</ThemedText>
                <ThemedText themeColor="textSecondary">{preset.duration_days} days</ThemedText>
              </Card>
            </Pressable>
          ))}

          <Link href="/custom-challenge" asChild>
            <Pressable>
              <Card style={styles.presetCard}>
                <ThemedText type="subtitle">Custom challenge</ThemedText>
                <ThemedText themeColor="textSecondary">Build your own task list</ThemedText>
              </Card>
            </Pressable>
          </Link>
        </ThemedView>

        {selectedDefinitionId && (
          <GroupPicker groups={groups} selectedGroupId={selectedGroupId} onSelect={setSelectedGroupId} />
        )}

        {selectedDefinitionId && (
          <Button
            title="Start"
            onPress={() => onStart(selectedDefinitionId, selectedGroupId)}
          />
        )}
      </SafeAreaView>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.four,
  },
  centeredText: {
    textAlign: 'center',
  },
  scrollContent: {
    flexGrow: 1,
    alignItems: 'center',
  },
  safeArea: {
    width: '100%',
    maxWidth: MaxContentWidth,
    paddingHorizontal: Spacing.four,
    paddingTop: Platform.select({ web: Spacing.six, default: Spacing.four }),
    paddingBottom: BottomTabInset + Spacing.four,
    gap: Spacing.four,
  },
  header: {
    gap: Spacing.one,
  },
  offlineBanner: {
    padding: Spacing.three,
  },
  streakBanner: {
    padding: Spacing.four,
    gap: Spacing.two,
  },
  taskList: {
    gap: Spacing.three,
  },
  onboardingTitle: {
    marginBottom: Spacing.one,
  },
  presetList: {
    gap: Spacing.three,
    marginTop: Spacing.three,
  },
  presetCard: {
    padding: Spacing.four,
    gap: Spacing.one,
  },
});
