import { ActivityIndicator, Platform, StyleSheet } from 'react-native';

import { ThemedView } from '@/components/themed-view';

const MAX_HEIGHT = 40;

/** Visual for the web pull-to-refresh gesture handled by usePullToRefresh —
 * native platforms get their own RefreshControl indicator instead. */
export function PullIndicator({ pullDistance, refreshing }: { pullDistance: number; refreshing: boolean }) {
  if (Platform.OS !== 'web' || (!refreshing && pullDistance <= 0)) return null;

  return (
    <ThemedView style={[styles.pullIndicator, { height: refreshing ? MAX_HEIGHT : Math.min(pullDistance, MAX_HEIGHT) }]}>
      <ActivityIndicator size="small" />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  pullIndicator: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
});
