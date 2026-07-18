import { Pressable, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { ChallengeGroup, GroupRole } from '@/lib/groups';

type GroupPickerProps = {
  groups: { role: GroupRole; group: ChallengeGroup }[];
  selectedGroupId: string | null;
  onSelect: (groupId: string | null) => void;
};

export function GroupPicker({ groups, selectedGroupId, onSelect }: GroupPickerProps) {
  const theme = useTheme();
  if (groups.length === 0) return null;

  function optionStyle(selected: boolean) {
    return [styles.option, { borderColor: selected ? theme.tint : theme.border }];
  }

  return (
    <ThemedView style={styles.container}>
      <ThemedText type="smallBold" themeColor="textSecondary">
        WHO IS THIS FOR?
      </ThemedText>
      <Pressable onPress={() => onSelect(null)}>
        <ThemedView type="backgroundElement" style={optionStyle(selectedGroupId === null)}>
          <ThemedText>Just for me</ThemedText>
        </ThemedView>
      </Pressable>
      {groups.map(({ group }) => (
        <Pressable key={group.id} onPress={() => onSelect(group.id)}>
          <ThemedView type="backgroundElement" style={optionStyle(selectedGroupId === group.id)}>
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
    borderWidth: 1.5,
  },
});
