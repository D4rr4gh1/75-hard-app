import { StyleSheet } from 'react-native';

import { ThemedView, ThemedViewProps } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export function Card({ style, ...rest }: ThemedViewProps) {
  const theme = useTheme();
  return <ThemedView type="backgroundElement" style={[styles.card, { borderColor: theme.border }, style]} {...rest} />;
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Spacing.three,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
