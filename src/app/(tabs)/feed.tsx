import { Ionicons } from '@expo/vector-icons';
import { Link } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, RefreshControl, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { Card } from '@/components/card';
import { Chip } from '@/components/chip';
import { PullIndicator } from '@/components/pull-indicator';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { usePullToRefresh } from '@/hooks/use-pull-to-refresh';
import { useAuth } from '@/lib/auth-context';
import { CheckinPayload, FeedEventWithActor, getFeed } from '@/lib/feed';
import { ChallengeGroup, getMyGroups, GroupRole } from '@/lib/groups';

function eventText(event: FeedEventWithActor): string {
  const name = event.actor.display_name ?? event.actor.username;
  const payload = (event.payload ?? {}) as Partial<CheckinPayload> & { message?: string };

  switch (event.type) {
    case 'checkin':
      if (payload.complete) {
        return `${name} completed Day ${payload.day} of ${payload.challenge_name}`;
      }
      return `${name} is on Day ${payload.day} of ${payload.challenge_name} (${payload.progress?.done ?? 0}/${payload.progress?.total ?? 0})`;
    case 'milestone':
      return `${name}: ${payload.message}`;
    case 'streak_broken':
      return `${name}'s streak broke`;
    default:
      return name;
  }
}

export default function FeedScreen() {
  const { session } = useAuth();
  const userId = session?.user.id;

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [groups, setGroups] = useState<{ role: GroupRole; group: ChallengeGroup }[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [events, setEvents] = useState<FeedEventWithActor[]>([]);
  const [error, setError] = useState<string | null>(null);

  const hasLoadedRef = useRef(false);

  useEffect(() => {
    if (!userId) return;
    getMyGroups(userId)
      .then(setGroups)
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, [userId]);

  const refresh = useCallback(() => {
    let active = true;
    // Only the very first load blocks the screen with a spinner — every
    // refresh after that keeps the current list on screen and shows the
    // pull/RefreshControl indicator instead, so re-fetching never blanks it.
    if (hasLoadedRef.current) setRefreshing(true);
    else setLoading(true);
    setError(null);

    getFeed(selectedGroupId)
      .then((data) => {
        if (active) setEvents(data);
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
  }, [selectedGroupId]);

  const { pullDistance, scrollViewProps } = usePullToRefresh(refresh);

  return (
    <ScrollView
      contentContainerStyle={styles.scrollContent}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
      {...scrollViewProps}
    >
      <SafeAreaView style={styles.safeArea}>
        <PullIndicator pullDistance={pullDistance} refreshing={refreshing} />
        <ThemedText type="title" style={styles.title}>
          Feed
        </ThemedText>

        {groups.length > 0 && (
          <ThemedView style={styles.groupSelector}>
            <Chip label="All" selected={selectedGroupId === null} onPress={() => setSelectedGroupId(null)} />
            {groups.map(({ group }) => (
              <Chip
                key={group.id}
                label={group.name}
                selected={selectedGroupId === group.id}
                onPress={() => setSelectedGroupId(group.id)}
              />
            ))}
          </ThemedView>
        )}

        {error && (
          <ThemedText type="small" themeColor="danger">
            {error}
          </ThemedText>
        )}

        {loading ? (
          <ActivityIndicator />
        ) : events.length === 0 ? (
          <ThemedText themeColor="textSecondary">
            No activity yet — add some friends or check in today to get things started.
          </ThemedText>
        ) : (
          <ThemedView style={styles.list}>
            {events.map((event) => (
              <FeedCard key={event.id} event={event} />
            ))}
          </ThemedView>
        )}
      </SafeAreaView>
    </ScrollView>
  );
}

function FeedCard({ event }: { event: FeedEventWithActor }) {
  const theme = useTheme();
  const cardBody = (
    <Card style={styles.card}>
      <ThemedView style={styles.cardHeader}>
        <Avatar uri={event.actor.avatar_url} name={event.actor.display_name ?? event.actor.username} size={36} />
        <ThemedView style={styles.cardHeaderText}>
          <ThemedText type="small">{eventText(event)}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {new Date(event.created_at).toLocaleString()}
          </ThemedText>
        </ThemedView>
        {event.type === 'checkin' && (
          <Ionicons name="chevron-forward" size={18} color={theme.textSecondary} />
        )}
      </ThemedView>
    </Card>
  );

  if (event.type !== 'checkin') return cardBody;

  return (
    <Link href={`/post/${event.id}`} asChild>
      <Pressable>{cardBody}</Pressable>
    </Link>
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
    paddingBottom: BottomTabInset + Spacing.four,
    gap: Spacing.four,
  },
  title: {
    marginBottom: Spacing.one,
  },
  groupSelector: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  list: {
    gap: Spacing.three,
  },
  card: {
    padding: Spacing.three,
    gap: Spacing.three,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  cardHeaderText: {
    flex: 1,
    gap: Spacing.half,
  },
});
