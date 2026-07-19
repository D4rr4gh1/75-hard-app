import { Pressable, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type ChipProps = {
  label: string;
  selected: boolean;
  onPress: () => void;
};

/** A tappable pill with an unambiguous selected state (filled + accent),
 * rather than two similarly-toned greys that are hard to tell apart. */
export function Chip({ label, selected, onPress }: ChipProps) {
  const theme = useTheme();
  return (
    <Pressable onPress={onPress}>
      <ThemedView
        type={selected ? undefined : 'backgroundElement'}
        style={[
          styles.chip,
          selected
            ? { backgroundColor: theme.tint }
            : { borderWidth: StyleSheet.hairlineWidth, borderColor: theme.border },
        ]}>
        <ThemedText type="smallBold" style={selected && styles.selectedText}>
          {label}
        </ThemedText>
      </ThemedView>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.two,
    borderRadius: Spacing.five,
  },
  selectedText: {
    color: '#FFFFFF',
  },
});
