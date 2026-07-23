import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Platform, RefreshControl, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { PullIndicator } from '@/components/pull-indicator';
import { ThemedText } from '@/components/themed-text';
import { ThemedTextInput } from '@/components/themed-text-input';
import { ThemedView } from '@/components/themed-view';
import { UserRow } from '@/components/user-row';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { usePullToRefresh } from '@/hooks/use-pull-to-refresh';
import { useAuth } from '@/lib/auth-context';
import {
  ChallengeGroup,
  deleteGroup,
  getGroup,
  getGroupMembers,
  GroupRole,
  removeMember,
  renameGroup,
} from '@/lib/groups';
import { Profile } from '@/lib/profile';

export default function GroupDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth();
  const userId = session?.user.id;
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [group, setGroup] = useState<ChallengeGroup | null>(null);
  const [members, setMembers] = useState<{ role: GroupRole; joined_at: string; profile: Profile }[]>([]);
  const [nameDraft, setNameDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hasLoadedRef = useRef(false);

  const isAdmin = members.find((m) => m.profile.id === userId)?.role === 'admin';

  const refresh = useCallback(async () => {
    if (!id) return;
    if (hasLoadedRef.current) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const [groupData, membersData] = await Promise.all([getGroup(id), getGroupMembers(id)]);
      setGroup(groupData);
      setMembers(membersData);
      setNameDraft(groupData.name);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      hasLoadedRef.current = true;
      setLoading(false);
      setRefreshing(false);
    }
  }, [id]);

  const { pullDistance, scrollViewProps } = usePullToRefresh(refresh);

  async function handleRename() {
    if (!group || !nameDraft.trim() || nameDraft === group.name) return;
    setBusy(true);
    try {
      await renameGroup(group.id, nameDraft.trim());
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function handleRemoveMember(memberId: string) {
    if (!group) return;
    setBusy(true);
    try {
      await removeMember(group.id, memberId);
      if (memberId === userId) {
        router.replace('/groups');
      } else {
        await refresh();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteGroup() {
    if (!group) return;
    setBusy(true);
    try {
      await deleteGroup(group.id);
      router.replace('/groups');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  if (loading || !group) {
    return (
      <ThemedView style={styles.centered}>
        <ActivityIndicator />
      </ThemedView>
    );
  }

  return (
    <ScrollView
      contentContainerStyle={styles.scrollContent}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
      {...scrollViewProps}
    >
      <Stack.Screen options={{ title: group.name }} />
      <SafeAreaView style={styles.safeArea} edges={['bottom', 'left', 'right']}>
        <PullIndicator pullDistance={pullDistance} refreshing={refreshing} />
        {error && (
          <ThemedText type="small" themeColor="danger">
            {error}
          </ThemedText>
        )}

        <Card style={styles.inviteCard}>
          <ThemedText type="small" themeColor="textSecondary">
            Invite code
          </ThemedText>
          <ThemedText type="subtitle">{group.invite_code}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Share this so friends can join via the Groups tab.
          </ThemedText>
        </Card>

        {isAdmin && (
          <ThemedView style={styles.section}>
            <ThemedText type="smallBold" themeColor="textSecondary">
              GROUP NAME
            </ThemedText>
            <ThemedView style={styles.row}>
              <ThemedTextInput value={nameDraft} onChangeText={setNameDraft} style={styles.input} />
              <Button title="Save" loading={busy} onPress={handleRename} style={styles.actionButton} />
            </ThemedView>
          </ThemedView>
        )}

        <ThemedView style={styles.section}>
          <ThemedText type="smallBold" themeColor="textSecondary">
            MEMBERS ({members.length})
          </ThemedText>
          <ThemedView style={styles.list}>
            {members.map((member) => (
              <UserRow
                key={member.profile.id}
                profile={member.profile}
                action={
                  <ThemedView style={styles.memberAction}>
                    {member.role === 'admin' && (
                      <ThemedText type="small" themeColor="textSecondary">
                        Admin
                      </ThemedText>
                    )}
                    {(isAdmin || member.profile.id === userId) && (
                      <Button
                        title={member.profile.id === userId ? 'Leave' : 'Remove'}
                        variant="secondary"
                        loading={busy}
                        onPress={() => handleRemoveMember(member.profile.id)}
                        style={styles.smallButton}
                      />
                    )}
                  </ThemedView>
                }
              />
            ))}
          </ThemedView>
        </ThemedView>

        {isAdmin && (
          <Button title="Delete group" variant="secondary" loading={busy} onPress={handleDeleteGroup} />
        )}
      </SafeAreaView>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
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
  inviteCard: {
    padding: Spacing.four,
    gap: Spacing.half,
  },
  section: {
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
  memberAction: {
    alignItems: 'flex-end',
    gap: Spacing.one,
  },
  smallButton: {
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
  },
});
