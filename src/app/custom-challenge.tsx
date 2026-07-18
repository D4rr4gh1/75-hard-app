import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { GroupPicker } from '@/components/group-picker';
import { ThemedText } from '@/components/themed-text';
import { ThemedTextInput } from '@/components/themed-text-input';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useAuth } from '@/lib/auth-context';
import { createCustomDefinition, startAttempt } from '@/lib/challenges';
import { ChallengeGroup, getMyGroups, GroupRole } from '@/lib/groups';
import { TaskFrequency, TaskKind } from '@/types/challenge';

type TaskDraft = {
  key: number;
  label: string;
  kind: TaskKind;
  targetValue: string;
  unit: string;
  frequency: TaskFrequency;
  allowNotes: boolean;
};

function newDraft(key: number): TaskDraft {
  return { key, label: '', kind: 'checkbox', targetValue: '', unit: '', frequency: 'daily', allowNotes: false };
}

function slugify(label: string, index: number): string {
  const base = label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return `${base || 'task'}_${index}`;
}

export default function CustomChallengeScreen() {
  const { session } = useAuth();
  const userId = session?.user.id;
  const router = useRouter();

  const [name, setName] = useState('');
  const [durationDays, setDurationDays] = useState('75');
  const [tasks, setTasks] = useState<TaskDraft[]>([]);
  const [groups, setGroups] = useState<{ role: GroupRole; group: ChallengeGroup }[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nextKey = useRef(0);

  const addTask = useCallback(() => {
    setTasks((current) => [...current, newDraft(nextKey.current++)]);
  }, []);

  useEffect(() => {
    if (!userId) return;
    getMyGroups(userId)
      .then(setGroups)
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
    addTask();
  }, [userId, addTask]);

  function updateTask(key: number, patch: Partial<TaskDraft>) {
    setTasks((current) => current.map((t) => (t.key === key ? { ...t, ...patch } : t)));
  }

  function removeTask(key: number) {
    setTasks((current) => current.filter((t) => t.key !== key));
  }

  async function handleSubmit() {
    if (!userId) return;
    setError(null);

    const trimmedName = name.trim();
    const duration = Number(durationDays);

    if (!trimmedName) return setError('Give your challenge a name.');
    if (!Number.isInteger(duration) || duration <= 0) return setError('Duration must be a whole number of days.');
    if (tasks.length === 0) return setError('Add at least one task.');

    for (const task of tasks) {
      if (!task.label.trim()) return setError('Every task needs a label.');
      if (task.kind !== 'checkbox') {
        const target = Number(task.targetValue);
        if (!target || target <= 0) return setError(`"${task.label}" needs a target amount greater than 0.`);
        if (!task.unit.trim()) return setError(`"${task.label}" needs a unit (e.g. pages, minutes).`);
      }
    }

    setSubmitting(true);
    try {
      const taskSchema = tasks.map((task, index) => ({
        task_id: slugify(task.label, index),
        label: task.label.trim(),
        kind: task.kind,
        ...(task.kind !== 'checkbox'
          ? { target_value: Number(task.targetValue), unit: task.unit.trim() }
          : {}),
        frequency: task.frequency,
        allow_notes: task.allowNotes,
      }));

      const definition = await createCustomDefinition(userId, trimmedName, duration, taskSchema);
      await startAttempt(userId, definition.id, selectedGroupId);
      router.replace('/');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setSubmitting(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.scrollContent}>
      <SafeAreaView style={styles.safeArea} edges={['bottom', 'left', 'right']}>
        {error && (
          <ThemedText type="small" style={styles.error}>
            {error}
          </ThemedText>
        )}

        <ThemedView style={styles.section}>
          <ThemedText type="smallBold" themeColor="textSecondary">
            NAME
          </ThemedText>
          <ThemedTextInput placeholder="e.g. Marathon Prep" value={name} onChangeText={setName} />
        </ThemedView>

        <ThemedView style={styles.section}>
          <ThemedText type="smallBold" themeColor="textSecondary">
            DURATION (DAYS)
          </ThemedText>
          <ThemedTextInput keyboardType="numeric" value={durationDays} onChangeText={setDurationDays} />
        </ThemedView>

        <ThemedView style={styles.section}>
          <ThemedText type="smallBold" themeColor="textSecondary">
            DAILY TASKS
          </ThemedText>
          <ThemedView style={styles.taskList}>
            {tasks.map((task) => (
              <TaskDraftEditor
                key={task.key}
                draft={task}
                onChange={(patch) => updateTask(task.key, patch)}
                onRemove={() => removeTask(task.key)}
              />
            ))}
          </ThemedView>
          <Button title="Add task" variant="secondary" onPress={addTask} />
        </ThemedView>

        <GroupPicker groups={groups} selectedGroupId={selectedGroupId} onSelect={setSelectedGroupId} />

        <Button title="Create & start" loading={submitting} onPress={handleSubmit} />
      </SafeAreaView>
    </ScrollView>
  );
}

function TaskDraftEditor({
  draft,
  onChange,
  onRemove,
}: {
  draft: TaskDraft;
  onChange: (patch: Partial<TaskDraft>) => void;
  onRemove: () => void;
}) {
  return (
    <ThemedView type="backgroundElement" style={styles.taskCard}>
      <ThemedTextInput
        placeholder="Task label (e.g. Meditate)"
        value={draft.label}
        onChangeText={(label) => onChange({ label })}
      />

      <ThemedView style={styles.chipRow}>
        {(['checkbox', 'counter', 'duration'] as TaskKind[]).map((kind) => (
          <Pressable key={kind} onPress={() => onChange({ kind })}>
            <ThemedView
              type={draft.kind === kind ? 'backgroundSelected' : 'backgroundElement'}
              style={styles.chip}>
              <ThemedText type="small">{kind}</ThemedText>
            </ThemedView>
          </Pressable>
        ))}
      </ThemedView>

      {draft.kind !== 'checkbox' && (
        <ThemedView style={styles.row}>
          <ThemedTextInput
            placeholder="Target (e.g. 10)"
            keyboardType="numeric"
            value={draft.targetValue}
            onChangeText={(targetValue) => onChange({ targetValue })}
            style={styles.flexInput}
          />
          <ThemedTextInput
            placeholder="Unit (e.g. pages)"
            value={draft.unit}
            onChangeText={(unit) => onChange({ unit })}
            style={styles.flexInput}
          />
        </ThemedView>
      )}

      <ThemedView style={styles.chipRow}>
        {(['daily', 'weekly'] as TaskFrequency[]).map((frequency) => (
          <Pressable key={frequency} onPress={() => onChange({ frequency })}>
            <ThemedView
              type={draft.frequency === frequency ? 'backgroundSelected' : 'backgroundElement'}
              style={styles.chip}>
              <ThemedText type="small">{frequency}</ThemedText>
            </ThemedView>
          </Pressable>
        ))}
        <Pressable onPress={() => onChange({ allowNotes: !draft.allowNotes })}>
          <ThemedView type={draft.allowNotes ? 'backgroundSelected' : 'backgroundElement'} style={styles.chip}>
            <ThemedText type="small">Allow notes</ThemedText>
          </ThemedView>
        </Pressable>
      </ThemedView>

      <Pressable onPress={onRemove}>
        <ThemedText type="small" style={styles.removeText}>
          Remove task
        </ThemedText>
      </Pressable>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    flexGrow: 1,
    alignItems: 'center',
  },
  safeArea: {
    width: '100%',
    maxWidth: MaxContentWidth,
    paddingHorizontal: Spacing.four,
    paddingTop: Platform.select({ web: Spacing.six, default: Spacing.four }),
    paddingBottom: Spacing.four,
    gap: Spacing.four,
  },
  section: {
    gap: Spacing.two,
  },
  taskList: {
    gap: Spacing.three,
  },
  taskCard: {
    padding: Spacing.three,
    borderRadius: Spacing.three,
    gap: Spacing.two,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  chip: {
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: Spacing.five,
  },
  row: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  flexInput: {
    flex: 1,
  },
  removeText: {
    color: '#e5484d',
    alignSelf: 'flex-start',
  },
  error: {
    color: '#e5484d',
  },
});
