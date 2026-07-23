import { Link, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, RefreshControl, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { PullIndicator } from '@/components/pull-indicator';
import { ThemedText } from '@/components/themed-text';
import { ThemedTextInput } from '@/components/themed-text-input';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { usePullToRefresh } from '@/hooks/use-pull-to-refresh';
import { useAuth } from '@/lib/auth-context';
import { ChallengeGroup, createGroup, getMyGroups, GroupRole, joinGroup } from '@/lib/groups';

export default function GroupsListScreen() {
  const { session } = useAuth();
  const userId = session?.user.id;
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [groups, setGroups] = useState<{ role: GroupRole; group: ChallengeGroup }[]>([]);
  const [groupName, setGroupName] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [creating, setCreating] = useState(false);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hasLoadedRef = useRef(false);

  const refresh = useCallback(async () => {
    if (!userId) return;
    if (hasLoadedRef.current) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      setGroups(await getMyGroups(userId));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      hasLoadedRef.current = true;
      setLoading(false);
      setRefreshing(false);
    }
  }, [userId]);

  const { pullDistance, scrollViewProps } = usePullToRefresh(refresh);

  async function handleCreate() {
    if (!groupName.trim()) return;
    setCreating(true);
    setError(null);
    try {
      const group = await createGroup(groupName.trim());
      setGroupName('');
      await refresh();
      router.push(`/groups/${group.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setCreating(false);
    }
  }

  async function handleJoin() {
    if (!inviteCode.trim()) return;
    setJoining(true);
    setError(null);
    try {
      const group = await joinGroup(inviteCode.trim());
      setInviteCode('');
      await refresh();
      router.push(`/groups/${group.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setJoining(false);
    }
  }

  return (
    <ScrollView
      contentContainerStyle={styles.scrollContent}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
      {...scrollViewProps}
    >
      <SafeAreaView style={styles.safeArea} edges={['bottom', 'left', 'right']}>
        <PullIndicator pullDistance={pullDistance} refreshing={refreshing} />
        <ThemedText type="title" style={styles.title}>
          Groups
        </ThemedText>

        {error && (
          <ThemedText type="small" themeColor="danger">
            {error}
          </ThemedText>
        )}

        <ThemedView style={styles.formSection}>
          <ThemedText type="smallBold" themeColor="textSecondary">
            CREATE A GROUP
          </ThemedText>
          <ThemedView style={styles.row}>
            <ThemedTextInput
              placeholder="Group name"
              value={groupName}
              onChangeText={setGroupName}
              onSubmitEditing={handleCreate}
              style={styles.input}
            />
            <Button title="Create" loading={creating} onPress={handleCreate} style={styles.actionButton} />
          </ThemedView>
        </ThemedView>

        <ThemedView style={styles.formSection}>
          <ThemedText type="smallBold" themeColor="textSecondary">
            JOIN A GROUP
          </ThemedText>
          <ThemedView style={styles.row}>
            <ThemedTextInput
              placeholder="Invite code"
              autoCapitalize="none"
              value={inviteCode}
              onChangeText={setInviteCode}
              onSubmitEditing={handleJoin}
              style={styles.input}
            />
            <Button title="Join" loading={joining} onPress={handleJoin} style={styles.actionButton} />
          </ThemedView>
        </ThemedView>

        {loading ? (
          <ActivityIndicator />
        ) : (
          <ThemedView style={styles.list}>
            {groups.length === 0 ? (
              <ThemedText themeColor="textSecondary">
                You&apos;re not in any groups yet — create one or join with an invite code.
              </ThemedText>
            ) : (
              groups.map(({ role, group }) => (
                <Link key={group.id} href={`/groups/${group.id}`} asChild>
                  <Pressable>
                    <Card style={styles.groupCard}>
                      <ThemedText type="smallBold">{group.name}</ThemedText>
                      {role === 'admin' && (
                        <ThemedText type="small" themeColor="textSecondary">
                          Admin
                        </ThemedText>
                      )}
                    </Card>
                  </Pressable>
                </Link>
              ))
            )}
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
  formSection: {
    gap: Spacing.two,
  },
  row: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  input: {
    flex: 1,
  },
  actionButton: {
    paddingHorizontal: Spacing.four,
  },
  list: {
    gap: Spacing.two,
  },
  groupCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: Spacing.four,
  },
});
