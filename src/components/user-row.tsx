import { ReactNode } from 'react';
import { StyleSheet } from 'react-native';

import { Avatar } from '@/components/avatar';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { Profile } from '@/lib/profile';

type UserRowProps = {
  profile: Profile;
  action?: ReactNode;
};

export function UserRow({ profile, action }: UserRowProps) {
  const theme = useTheme();
  return (
    <ThemedView type="backgroundElement" style={[styles.row, { borderColor: theme.border }]}>
      <Avatar uri={profile.avatar_url} name={profile.display_name ?? profile.username} size={44} />
      <ThemedView style={styles.textColumn}>
        <ThemedText type="smallBold">{profile.display_name ?? profile.username}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          @{profile.username}
        </ThemedText>
      </ThemedView>
      {action}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.three,
    borderRadius: Spacing.three,
    borderWidth: StyleSheet.hairlineWidth,
  },
  textColumn: {
    flex: 1,
    gap: Spacing.half,
  },
});
