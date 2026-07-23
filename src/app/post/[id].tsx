import { Image } from 'expo-image';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Platform, RefreshControl, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { Card } from '@/components/card';
import { PullIndicator } from '@/components/pull-indicator';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { usePullToRefresh } from '@/hooks/use-pull-to-refresh';
import { useTheme } from '@/hooks/use-theme';
import { CheckinPayload, CheckinTaskSummary, FeedEventWithActor, getFeedEvent, getSignedPhotoUrl } from '@/lib/feed';

function formatValue(task: CheckinTaskSummary): string | null {
  if (task.kind === 'checkbox') return null;
  const amount = (task.value as { amount?: number } | null)?.amount;
  if (amount == null) return null;
  return task.unit ? `${amount} ${task.unit}` : String(amount);
}

export default function PostDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const theme = useTheme();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [event, setEvent] = useState<FeedEventWithActor | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const hasLoadedRef = useRef(false);

  const refresh = useCallback(() => {
    if (!id) return;
    let active = true;
    if (hasLoadedRef.current) setRefreshing(true);
    else setLoading(true);
    setError(null);

    getFeedEvent(id)
      .then(async (data) => {
        if (!active) return;
        setEvent(data);

        const photoPath = (data.payload as CheckinPayload | null)?.photo_path;
        if (photoPath) setPhotoUrl(await getSignedPhotoUrl(photoPath));
      })
      .catch((e) => setError(e instanceof Error ? e.message : String(e)))
      .finally(() => {
        if (active) {
          hasLoadedRef.current = true;
          setLoading(false);
          setRefreshing(false);
        }
      });

    return () => {
      active = false;
    };
  }, [id]);

  const { pullDistance, scrollViewProps } = usePullToRefresh(refresh);

  if (loading) {
    return (
      <ThemedView style={styles.centered}>
        <ActivityIndicator />
      </ThemedView>
    );
  }

  if (error || !event) {
    return (
      <ThemedView style={styles.centered}>
        <ThemedText themeColor="danger">{error ?? 'This post could not be found.'}</ThemedText>
      </ThemedView>
    );
  }

  const payload = (event.payload ?? {}) as CheckinPayload;
  const name = event.actor.display_name ?? event.actor.username;

  return (
    <ScrollView
      contentContainerStyle={styles.scrollContent}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
      {...scrollViewProps}
    >
      <Stack.Screen options={{ title: `Day ${payload.day}` }} />
      <SafeAreaView style={styles.safeArea} edges={['bottom', 'left', 'right']}>
        <PullIndicator pullDistance={pullDistance} refreshing={refreshing} />
        <ThemedView style={styles.header}>
          <Avatar uri={event.actor.avatar_url} name={name} size={36} />
          <ThemedView style={styles.headerText}>
            <ThemedText type="small">
              {payload.complete
                ? `${name} completed Day ${payload.day} of ${payload.challenge_name}`
                : `${name} is on Day ${payload.day} of ${payload.challenge_name} (${payload.progress?.done ?? 0}/${payload.progress?.total ?? 0})`}
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {new Date(event.created_at).toLocaleString()}
            </ThemedText>
          </ThemedView>
        </ThemedView>

        {photoUrl && <Image source={{ uri: photoUrl }} style={styles.photo} contentFit="cover" />}

        <ThemedView style={styles.statsList}>
          {(payload.tasks ?? []).map((task) => {
            const valueLabel = formatValue(task);
            return (
              <Card key={task.task_id} style={styles.statCard}>
                <ThemedView style={styles.statHeader}>
                  <ThemedText type="smallBold" style={{ color: theme.tint }}>
                    ✓
                  </ThemedText>
                  <ThemedText type="default" style={styles.statLabel}>
                    {task.label}
                  </ThemedText>
                  {valueLabel && (
                    <ThemedText type="small" themeColor="textSecondary">
                      {valueLabel}
                    </ThemedText>
                  )}
                </ThemedView>
                {task.notes && (
                  <ThemedText type="small" themeColor="textSecondary">
                    {task.notes}
                  </ThemedText>
                )}
              </Card>
            );
          })}
        </ThemedView>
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
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  headerText: {
    flex: 1,
    gap: Spacing.half,
  },
  photo: {
    width: '100%',
    aspectRatio: 4 / 5,
    borderRadius: Spacing.three,
  },
  statsList: {
    gap: Spacing.two,
  },
  statCard: {
    padding: Spacing.three,
    gap: Spacing.one,
  },
  statHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  statLabel: {
    flex: 1,
  },
});
