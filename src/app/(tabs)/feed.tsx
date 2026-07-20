import { Ionicons } from '@expo/vector-icons';
import { Link, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  GestureResponderEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { Card } from '@/components/card';
import { Chip } from '@/components/chip';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth-context';
import { CheckinPayload, FeedEventWithActor, getFeed } from '@/lib/feed';
import { ChallengeGroup, getMyGroups, GroupRole } from '@/lib/groups';

const PULL_THRESHOLD = 64;

/** DOM TouchEvents (web) only carry position on `touches`/`changedTouches`,
 * unlike native RN's touch events which also set it at the top level. */
function touchY(e: GestureResponderEvent): number | null {
  const touches = (e.nativeEvent as unknown as { touches?: { pageY: number }[] }).touches;
  if (touches && touches.length > 0) return touches[0].pageY;
  return e.nativeEvent.pageY ?? null;
}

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
  const [pullDistance, setPullDistance] = useState(0);
  const [groups, setGroups] = useState<{ role: GroupRole; group: ChallengeGroup }[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [events, setEvents] = useState<FeedEventWithActor[]>([]);
  const [error, setError] = useState<string | null>(null);

  const hasLoadedRef = useRef(false);
  const touchStartY = useRef<number | null>(null);
  const scrollOffsetY = useRef(0);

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

  // The tabs layout keeps every visited tab mounted (just hidden) rather than
  // unmounting it, so a plain mount effect never re-fires when switching back
  // to this tab — useFocusEffect is what re-fetches on both the initial visit
  // and every return visit.
  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh])
  );

  // Backgrounding the whole PWA (home screen / app switcher) doesn't change
  // which tab is focused, so useFocusEffect alone won't catch it — iOS keeps
  // a home-screen PWA's JS alive rather than reloading it, and this is what
  // refetches once it's back in the foreground.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') refresh();
    });
    return () => subscription.remove();
  }, [refresh]);

  // react-native-web's RefreshControl is a stub that ignores onRefresh, so
  // pull-to-refresh on the web/PWA build needs a hand-rolled touch gesture;
  // native iOS/Android get the real thing via the RefreshControl prop below.
  const handleScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    scrollOffsetY.current = e.nativeEvent.contentOffset.y;
  }, []);

  const handleTouchStart = useCallback((e: GestureResponderEvent) => {
    if (Platform.OS !== 'web' || scrollOffsetY.current > 0) return;
    touchStartY.current = touchY(e);
  }, []);

  const handleTouchMove = useCallback((e: GestureResponderEvent) => {
    if (Platform.OS !== 'web' || touchStartY.current === null) return;
    const y = touchY(e);
    if (y === null) return;
    const delta = y - touchStartY.current;
    if (delta > 0) setPullDistance(Math.min(delta, PULL_THRESHOLD * 1.5));
  }, []);

  const handleTouchEnd = useCallback(() => {
    if (Platform.OS !== 'web' || touchStartY.current === null) return;
    if (pullDistance >= PULL_THRESHOLD) refresh();
    touchStartY.current = null;
    setPullDistance(0);
  }, [pullDistance, refresh]);

  return (
    <ScrollView
      contentContainerStyle={styles.scrollContent}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
      onScroll={handleScroll}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      scrollEventThrottle={16}
    >
      <SafeAreaView style={styles.safeArea}>
        {Platform.OS === 'web' && (pullDistance > 0 || refreshing) && (
          <ThemedView style={[styles.pullIndicator, { height: refreshing ? 40 : Math.min(pullDistance, 40) }]}>
            <ActivityIndicator size="small" />
          </ThemedView>
        )}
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
  pullIndicator: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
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
