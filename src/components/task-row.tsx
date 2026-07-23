import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedTextInput } from '@/components/themed-text-input';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { TaskCompletion } from '@/lib/challenges';
import { TaskSchemaEntry } from '@/types/challenge';

type TaskRowProps = {
  task: TaskSchemaEntry;
  completion?: TaskCompletion;
  streak?: number;
  busy?: boolean;
  /** Already used elsewhere this week (e.g. 75 Soft's once-a-week recovery
   * day) — shown greyed out and non-interactive until it resets on Monday. */
  blocked?: boolean;
  onToggle: (completed: boolean, amount?: number) => void;
  onNotesSubmit: (notes: string) => void;
  onPhotoPress?: () => void;
};

function targetLabel(task: TaskSchemaEntry) {
  if (task.kind === 'checkbox') return null;
  return `Target: ${task.target_value} ${task.unit}`;
}

export function TaskRow({
  task,
  completion,
  streak,
  busy,
  blocked,
  onToggle,
  onNotesSubmit,
  onPhotoPress,
}: TaskRowProps) {
  const theme = useTheme();
  const isComplete = !!completion;
  const isPhotoTask = task.task_id === 'photo';
  const [amountText, setAmountText] = useState(
    completion?.value && typeof completion.value === 'object' && completion.value !== null
      ? String((completion.value as { amount?: number }).amount ?? '')
      : ''
  );
  // null until the user actually edits the field, so a configured default
  // note that arrives on the completion prop later (TaskRow stays mounted
  // across the refresh that follows completing a task) is still shown —
  // without this being derived, an untouched useState initial value would
  // miss it entirely.
  const [notesDraft, setNotesDraft] = useState<string | null>(null);
  const notes = notesDraft ?? completion?.notes ?? '';

  function handlePress() {
    if (busy || blocked) return;
    if (isPhotoTask) {
      onPhotoPress?.();
      return;
    }
    if (task.kind === 'checkbox') {
      onToggle(!isComplete);
      return;
    }
    // counter/duration: tapping the indicator toggles using the target value
    // by default; the amount field lets them override what they actually did.
    const amount = amountText ? Number(amountText) : task.target_value;
    onToggle(!isComplete, amount);
  }

  return (
    <ThemedView
      type="backgroundElement"
      style={[styles.row, { borderColor: theme.border }, blocked && styles.blockedRow]}>
      <Pressable
        onPress={handlePress}
        disabled={busy || blocked}
        style={styles.mainRow}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: isComplete, disabled: blocked }}>
        <ThemedView
          style={[
            styles.indicator,
            {
              borderColor: isComplete ? theme.tint : theme.border,
              backgroundColor: isComplete ? theme.tint : 'transparent',
            },
          ]}>
          {isComplete && <Ionicons name="checkmark" size={16} color="#FFFFFF" />}
        </ThemedView>
        <ThemedView style={styles.labelColumn}>
          <ThemedText type="default">{task.label}</ThemedText>
          {targetLabel(task) && (
            <ThemedText type="small" themeColor="textSecondary">
              {targetLabel(task)}
            </ThemedText>
          )}
          {isPhotoTask && isComplete && (
            <ThemedText type="small" themeColor="textSecondary">
              Photo saved
            </ThemedText>
          )}
          {blocked && (
            <ThemedText type="small" themeColor="textSecondary">
              Used this week — available again Monday
            </ThemedText>
          )}
        </ThemedView>
        {!!streak && streak > 0 && (
          <ThemedText type="smallBold" style={{ color: theme.tint }}>
            🔥{streak}
          </ThemedText>
        )}
      </Pressable>

      {task.kind !== 'checkbox' && (
        <ThemedTextInput
          placeholder={`Amount (${task.unit})`}
          keyboardType="numeric"
          value={amountText}
          onChangeText={setAmountText}
          onBlur={() => {
            if (isComplete && amountText) onToggle(true, Number(amountText));
          }}
          style={styles.amountInput}
        />
      )}

      {task.allow_notes && (
        <ThemedTextInput
          placeholder="Add a note (optional)"
          value={notes}
          onChangeText={setNotesDraft}
          onBlur={() => {
            if (notes !== (completion?.notes ?? '')) onNotesSubmit(notes);
          }}
          style={styles.notesInput}
        />
      )}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  row: {
    borderRadius: Spacing.three,
    borderWidth: StyleSheet.hairlineWidth,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  blockedRow: {
    opacity: 0.5,
  },
  mainRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  indicator: {
    width: 24,
    height: 24,
    borderRadius: Spacing.two,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  labelColumn: {
    flex: 1,
    gap: Spacing.half,
  },
  amountInput: {
    marginLeft: 24 + Spacing.three,
  },
  notesInput: {
    marginLeft: 24 + Spacing.three,
  },
});
