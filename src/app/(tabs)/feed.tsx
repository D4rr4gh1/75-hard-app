import { Image } from 'expo-image';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { Card } from '@/components/card';
import { Chip } from '@/components/chip';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { useAuth } from '@/lib/auth-context';
import { FeedEventWithActor, getFeed, getSignedPhotoUrl } from '@/lib/feed';
import { ChallengeGroup, getMyGroups, GroupRole } from '@/lib/groups';

function eventText(event: FeedEventWithActor): string {
  const name = event.actor.display_name ?? event.actor.username;
  const payload = (event.payload ?? {}) as { day?: number; challenge_name?: string; message?: string };

  switch (event.type) {
    case 'checkin':
      return `${name} completed Day ${payload.day} of ${payload.challenge_name}`;
    case 'photo':
      return `${name} added a progress photo`;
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
  const [groups, setGroups] = useState<{ role: GroupRole; group: ChallengeGroup }[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [events, setEvents] = useState<FeedEventWithActor[]>([]);
  const [photoUrls, setPhotoUrls] = useState<Record<string, string | null>>({});
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) return;
    getMyGroups(userId)
      .then(setGroups)
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, [userId]);

  const refresh = useCallback(() => {
    let active = true;
    setLoading(true);
    setError(null);

    getFeed(selectedGroupId)
      .then(async (data) => {
        if (!active) return;
        setEvents(data);

        const photoEvents = data.filter((e) => e.type === 'photo');
        const entries = await Promise.all(
          photoEvents.map(async (e) => {
            const path = (e.payload as { photo_path?: string } | null)?.photo_path;
            return [e.id, path ? await getSignedPhotoUrl(path) : null] as const;
          })
        );
        if (active) setPhotoUrls(Object.fromEntries(entries));
      })
      .catch((e) => setError(e instanceof Error ? e.message : String(e)))
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [selectedGroupId]);

  useEffect(() => refresh(), [refresh]);

  return (
    <ScrollView contentContainerStyle={styles.scrollContent}>
      <SafeAreaView style={styles.safeArea}>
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
              <Card key={event.id} style={styles.card}>
                <ThemedView style={styles.cardHeader}>
                  <Avatar
                    uri={event.actor.avatar_url}
                    name={event.actor.display_name ?? event.actor.username}
                    size={36}
                  />
                  <ThemedView style={styles.cardHeaderText}>
                    <ThemedText type="small">{eventText(event)}</ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">
                      {new Date(event.created_at).toLocaleString()}
                    </ThemedText>
                  </ThemedView>
                </ThemedView>

                {event.type === 'photo' &&
                  (photoUrls[event.id] ? (
                    <Image source={{ uri: photoUrls[event.id]! }} style={styles.photo} />
                  ) : (
                    <ThemedText type="small" themeColor="textSecondary">
                      Add them as a friend to see this photo.
                    </ThemedText>
                  ))}
              </Card>
            ))}
          </ThemedView>
        )}
      </SafeAreaView>
    </ScrollView>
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
  photo: {
    width: '100%',
    aspectRatio: 4 / 5,
    borderRadius: Spacing.two,
  },
});
