import { Pressable, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { ChallengeGroup, GroupRole } from '@/lib/groups';

type GroupPickerProps = {
  groups: { role: GroupRole; group: ChallengeGroup }[];
  selectedGroupId: string | null;
  onSelect: (groupId: string | null) => void;
};

export function GroupPicker({ groups, selectedGroupId, onSelect }: GroupPickerProps) {
  if (groups.length === 0) return null;

  return (
    <ThemedView style={styles.container}>
      <ThemedText type="smallBold" themeColor="textSecondary">
        WHO IS THIS FOR?
      </ThemedText>
      <Pressable onPress={() => onSelect(null)}>
        <ThemedView
          type={selectedGroupId === null ? 'backgroundSelected' : 'backgroundElement'}
          style={styles.option}>
          <ThemedText>Just for me</ThemedText>
        </ThemedView>
      </Pressable>
      {groups.map(({ group }) => (
        <Pressable key={group.id} onPress={() => onSelect(group.id)}>
          <ThemedView
            type={selectedGroupId === group.id ? 'backgroundSelected' : 'backgroundElement'}
            style={styles.option}>
            <ThemedText>{group.name}</ThemedText>
          </ThemedView>
        </Pressable>
      ))}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: Spacing.two,
  },
  option: {
    padding: Spacing.three,
    borderRadius: Spacing.three,
  },
});
