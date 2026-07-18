import * as ImagePicker from 'expo-image-picker';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { TaskRow } from '@/components/task-row';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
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
import { dayNumber } from '@/lib/date';
import { ChallengeGroup, getMyGroups, GroupRole } from '@/lib/groups';
import { TaskSchemaEntry } from '@/types/challenge';

type Attempt = ChallengeAttempt & {
  challenge_definitions: ChallengeDefinition;
  challenge_groups: { name: string } | null;
};

export default function HomeScreen() {
  const { session } = useAuth();
  const userId = session?.user.id;

  const [loading, setLoading] = useState(true);
  const [presets, setPresets] = useState<ChallengeDefinition[]>([]);
  const [groups, setGroups] = useState<{ role: GroupRole; group: ChallengeGroup }[]>([]);
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [checklist, setChecklist] = useState<ChecklistState | null>(null);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    setError(null);
    try {
      const activeAttempt = await getActiveAttempt(userId);
      setAttempt(activeAttempt);

      if (!activeAttempt) {
        const [presetsData, groupsData] = await Promise.all([getPresetDefinitions(), getMyGroups(userId)]);
        setPresets(presetsData);
        setGroups(groupsData);
        setChecklist(null);
      } else {
        const taskSchema = activeAttempt.challenge_definitions.task_schema as unknown as TaskSchemaEntry[];
        setChecklist(
          await loadTodayChecklist(activeAttempt, taskSchema, activeAttempt.challenge_definitions.duration_days)
        );
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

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
    if (!attempt || !checklist) return;
    setBusyTaskId(task.task_id);
    try {
      const value = task.kind === 'checkbox' ? undefined : { amount: amount ?? task.target_value };
      await setTaskCompletion({
        attempt,
        log: checklist.log,
        taskSchema: attempt.challenge_definitions.task_schema as unknown as TaskSchemaEntry[],
        durationDays: attempt.challenge_definitions.duration_days,
        challengeName: attempt.challenge_definitions.name,
        taskId: task.task_id,
        completed,
        value,
      });
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyTaskId(null);
    }
  }

  async function handleNotes(taskId: string, notes: string) {
    if (!checklist) return;
    try {
      await setTaskNotes(checklist.log.id, taskId, notes);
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
      await uploadProgressPhoto({
        userId,
        attemptId: attempt.id,
        logId: checklist.log.id,
        groupId: attempt.group_id,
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

  if (!attempt) {
    return <OnboardingView presets={presets} groups={groups} onStart={handleStart} error={error} />;
  }

  const taskSchema = attempt.challenge_definitions.task_schema as unknown as TaskSchemaEntry[];
  const today = dayNumber(attempt.start_date, checklist?.log.log_date ?? attempt.start_date);

  return (
    <ScrollView contentContainerStyle={styles.scrollContent}>
      <SafeAreaView style={styles.safeArea}>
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

        {checklist?.streakJustBroke && (
          <ThemedView type="backgroundElement" style={styles.streakBanner}>
            <ThemedText type="smallBold">Your streak broke — you missed a day.</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              You can keep going from where you are, or restart {attempt.challenge_definitions.name} from
              Day 1.
            </ThemedText>
            <Button title="Restart from Day 1" variant="secondary" onPress={handleRestart} />
          </ThemedView>
        )}

        {error && (
          <ThemedText type="small" style={styles.error}>
            {error}
          </ThemedText>
        )}

        <ThemedView style={styles.taskList}>
          {taskSchema.map((task) => {
            const completion = checklist?.completions.find((c) => c.task_id === task.task_id);
            const streak = checklist?.taskStreaks.find((s) => s.task_id === task.task_id)?.current_streak;
            return (
              <TaskRow
                key={task.task_id}
                task={task}
                completion={completion}
                streak={streak}
                busy={busyTaskId === task.task_id}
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
          <ThemedText type="small" style={styles.error}>
            {error}
          </ThemedText>
        )}

        <ThemedView style={styles.presetList}>
          {presets.map((preset) => (
            <Pressable key={preset.id} onPress={() => setSelectedDefinitionId(preset.id)}>
              <ThemedView
                type={selectedDefinitionId === preset.id ? 'backgroundSelected' : 'backgroundElement'}
                style={styles.presetCard}>
                <ThemedText type="subtitle">{preset.name}</ThemedText>
                <ThemedText themeColor="textSecondary">{preset.duration_days} days</ThemedText>
              </ThemedView>
            </Pressable>
          ))}

          <ThemedView type="backgroundElement" style={[styles.presetCard, styles.presetCardDisabled]}>
            <ThemedText type="subtitle">Custom challenge</ThemedText>
            <ThemedText themeColor="textSecondary">Coming soon</ThemedText>
          </ThemedView>
        </ThemedView>

        {selectedDefinitionId && groups.length > 0 && (
          <ThemedView style={styles.groupPicker}>
            <ThemedText type="smallBold" themeColor="textSecondary">
              WHO IS THIS FOR?
            </ThemedText>
            <Pressable onPress={() => setSelectedGroupId(null)}>
              <ThemedView
                type={selectedGroupId === null ? 'backgroundSelected' : 'backgroundElement'}
                style={styles.groupOption}>
                <ThemedText>Just for me</ThemedText>
              </ThemedView>
            </Pressable>
            {groups.map(({ group }) => (
              <Pressable key={group.id} onPress={() => setSelectedGroupId(group.id)}>
                <ThemedView
                  type={selectedGroupId === group.id ? 'backgroundSelected' : 'backgroundElement'}
                  style={styles.groupOption}>
                  <ThemedText>{group.name}</ThemedText>
                </ThemedView>
              </Pressable>
            ))}
          </ThemedView>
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
  streakBanner: {
    padding: Spacing.four,
    borderRadius: Spacing.three,
    gap: Spacing.two,
  },
  taskList: {
    gap: Spacing.three,
  },
  error: {
    color: '#e5484d',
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
    borderRadius: Spacing.three,
    gap: Spacing.one,
  },
  presetCardDisabled: {
    opacity: 0.5,
  },
  groupPicker: {
    gap: Spacing.two,
  },
  groupOption: {
    padding: Spacing.three,
    borderRadius: Spacing.three,
  },
});
