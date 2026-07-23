import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Platform, RefreshControl, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { PullIndicator } from '@/components/pull-indicator';
import { ThemedText } from '@/components/themed-text';
import { ThemedTextInput } from '@/components/themed-text-input';
import { ThemedView } from '@/components/themed-view';
import { UserRow } from '@/components/user-row';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { usePullToRefresh } from '@/hooks/use-pull-to-refresh';
import { useAuth } from '@/lib/auth-context';
import {
  cancelFriendRequest,
  FriendRequest,
  getFriends,
  getIncomingRequests,
  getOutgoingRequests,
  respondToFriendRequest,
  searchProfiles,
  sendFriendRequest,
} from '@/lib/friends';
import { Profile } from '@/lib/profile';

type Status = 'none' | 'friend' | 'outgoing' | 'incoming';

export default function FriendsScreen() {
  const { session } = useAuth();
  const userId = session?.user.id;

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [friends, setFriends] = useState<Profile[]>([]);
  const [incoming, setIncoming] = useState<(FriendRequest & { requester: Profile })[]>([]);
  const [outgoing, setOutgoing] = useState<(FriendRequest & { addressee: Profile })[]>([]);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Profile[]>([]);
  const [searching, setSearching] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const hasLoadedRef = useRef(false);

  const refresh = useCallback(async () => {
    if (!userId) return;
    if (hasLoadedRef.current) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const [friendsData, incomingData, outgoingData] = await Promise.all([
        getFriends(userId),
        getIncomingRequests(userId),
        getOutgoingRequests(userId),
      ]);
      setFriends(friendsData);
      setIncoming(incomingData);
      setOutgoing(outgoingData);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      hasLoadedRef.current = true;
      setLoading(false);
      setRefreshing(false);
    }
  }, [userId]);

  const { pullDistance, scrollViewProps } = usePullToRefresh(refresh);

  function statusFor(profileId: string): Status {
    if (friends.some((f) => f.id === profileId)) return 'friend';
    if (outgoing.some((r) => r.addressee.id === profileId)) return 'outgoing';
    if (incoming.some((r) => r.requester.id === profileId)) return 'incoming';
    return 'none';
  }

  async function handleSearch() {
    if (!userId) return;
    setSearching(true);
    setError(null);
    try {
      setResults(await searchProfiles(query, userId));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSearching(false);
    }
  }

  async function handleSend(profileId: string) {
    if (!userId) return;
    setBusyId(profileId);
    try {
      await sendFriendRequest(userId, profileId);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyId(null);
    }
  }

  async function handleRespond(requestId: string, accept: boolean) {
    setBusyId(requestId);
    try {
      await respondToFriendRequest(requestId, accept);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyId(null);
    }
  }

  async function handleCancel(requestId: string) {
    setBusyId(requestId);
    try {
      await cancelFriendRequest(requestId);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <ScrollView
      contentContainerStyle={styles.scrollContent}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
      {...scrollViewProps}
    >
      <SafeAreaView style={styles.safeArea}>
        <PullIndicator pullDistance={pullDistance} refreshing={refreshing} />
        <ThemedText type="title" style={styles.title}>
          Friends
        </ThemedText>

        {error && (
          <ThemedText type="small" themeColor="danger">
            {error}
          </ThemedText>
        )}

        <ThemedView style={styles.searchRow}>
          <ThemedTextInput
            placeholder="Search by username"
            autoCapitalize="none"
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={handleSearch}
            style={styles.searchInput}
          />
          <Button title="Search" loading={searching} onPress={handleSearch} style={styles.searchButton} />
        </ThemedView>

        {results.length > 0 && (
          <Section title="Results">
            {results.map((profile) => (
              <UserRow
                key={profile.id}
                profile={profile}
                action={<SearchAction status={statusFor(profile.id)} busy={busyId === profile.id} onAdd={() => handleSend(profile.id)} />}
              />
            ))}
          </Section>
        )}

        {loading ? (
          <ActivityIndicator />
        ) : (
          <>
            {incoming.length > 0 && (
              <Section title="Requests">
                {incoming.map((request) => (
                  <UserRow
                    key={request.id}
                    profile={request.requester}
                    action={
                      <ThemedView style={styles.requestActions}>
                        <Button
                          title="Accept"
                          loading={busyId === request.id}
                          onPress={() => handleRespond(request.id, true)}
                          style={styles.smallButton}
                        />
                        <Button
                          title="Decline"
                          variant="secondary"
                          loading={busyId === request.id}
                          onPress={() => handleRespond(request.id, false)}
                          style={styles.smallButton}
                        />
                      </ThemedView>
                    }
                  />
                ))}
              </Section>
            )}

            {outgoing.length > 0 && (
              <Section title="Sent">
                {outgoing.map((request) => (
                  <UserRow
                    key={request.id}
                    profile={request.addressee}
                    action={
                      <Button
                        title="Cancel"
                        variant="secondary"
                        loading={busyId === request.id}
                        onPress={() => handleCancel(request.id)}
                        style={styles.smallButton}
                      />
                    }
                  />
                ))}
              </Section>
            )}

            <Section title={`Friends (${friends.length})`}>
              {friends.length === 0 ? (
                <ThemedText themeColor="textSecondary">No friends yet — search above to add some.</ThemedText>
              ) : (
                friends.map((profile) => <UserRow key={profile.id} profile={profile} />)
              )}
            </Section>
          </>
        )}
      </SafeAreaView>
    </ScrollView>
  );
}

function SearchAction({
  status,
  busy,
  onAdd,
}: {
  status: Status;
  busy: boolean;
  onAdd: () => void;
}) {
  if (status === 'friend') {
    return (
      <ThemedText type="small" themeColor="textSecondary">
        Friends
      </ThemedText>
    );
  }
  if (status === 'outgoing') {
    return (
      <ThemedText type="small" themeColor="textSecondary">
        Requested
      </ThemedText>
    );
  }
  if (status === 'incoming') {
    return (
      <ThemedText type="small" themeColor="textSecondary">
        Check requests
      </ThemedText>
    );
  }
  return <Button title="Add" loading={busy} onPress={onAdd} style={styles.smallButton} />;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <ThemedView style={styles.section}>
      <ThemedText type="smallBold" themeColor="textSecondary">
        {title.toUpperCase()}
      </ThemedText>
      <ThemedView style={styles.sectionList}>{children}</ThemedView>
    </ThemedView>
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
  searchRow: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  searchInput: {
    flex: 1,
  },
  searchButton: {
    paddingHorizontal: Spacing.four,
  },
  section: {
    gap: Spacing.two,
  },
  sectionList: {
    gap: Spacing.two,
  },
  requestActions: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  smallButton: {
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
  },
});
