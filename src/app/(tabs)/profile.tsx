import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Avatar } from "@/components/avatar";
import { Button } from "@/components/button";
import { Card } from "@/components/card";
import { Chip } from "@/components/chip";
import { PullIndicator } from "@/components/pull-indicator";
import { ThemedText } from "@/components/themed-text";
import { ThemedTextInput } from "@/components/themed-text-input";
import { ThemedView } from "@/components/themed-view";
import { BottomTabInset, MaxContentWidth, Spacing } from "@/constants/theme";
import { usePullToRefresh } from "@/hooks/use-pull-to-refresh";
import { useTheme } from "@/hooks/use-theme";
import { useAuth } from "@/lib/auth-context";
import {
  ChallengeAttempt,
  ChallengeDefinition,
  getActiveAttempt,
  restartAttempt,
  setTaskConfigEntry,
  updateStartDate,
} from "@/lib/challenges";
import { confirm } from "@/lib/confirm";
import { dayNumber, todayISODate } from "@/lib/date";
import { createInviteCode } from "@/lib/invite";
import { getProfile, Profile, updateAvatar } from "@/lib/profile";
import {
  disablePushNotifications,
  enablePushNotifications,
  getPushSubscriptionStatus,
  isPushSupported,
} from "@/lib/push-notifications";
import { supabase } from "@/lib/supabase";
import { ThemePreference, useThemePreference } from "@/lib/theme-preference";
import { TaskSchemaEntry } from "@/types/challenge";

type Attempt = ChallengeAttempt & {
  challenge_definitions: ChallengeDefinition;
};

export default function ProfileScreen() {
  const { session } = useAuth();
  const userId = session?.user.id;
  const theme = useTheme();

  const { preference, setPreference } = useThemePreference();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [inviteCode, setInviteCode] = useState<string | null>(null);
  const [generatingCode, setGeneratingCode] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [savingStartDate, setSavingStartDate] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);

  const hasLoadedRef = useRef(false);

  useEffect(() => {
    getPushSubscriptionStatus().then(setPushEnabled);
  }, []);

  const refresh = useCallback(async () => {
    if (!userId) return;
    if (hasLoadedRef.current) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const [profileData, attemptData] = await Promise.all([
        getProfile(userId),
        getActiveAttempt(userId),
      ]);
      setProfile(profileData);
      setAttempt(attemptData);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      hasLoadedRef.current = true;
      setLoading(false);
      setRefreshing(false);
    }
  }, [userId]);

  const { pullDistance, scrollViewProps } = usePullToRefresh(refresh);

  async function handleTaskConfigSubmit(taskId: string, detail: string) {
    if (!attempt) return;
    try {
      const nextConfig = await setTaskConfigEntry(attempt, taskId, detail);
      setAttempt({ ...attempt, task_config: nextConfig });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function handleStartDateSave(newStartDate: string) {
    if (!attempt) return;
    const ok = await confirm(
      "Change start date?",
      "This changes which day of the challenge you're on and can't be undone."
    );
    if (!ok) return;

    setSavingStartDate(true);
    setError(null);
    try {
      const updated = await updateStartDate(attempt.id, newStartDate);
      setAttempt({ ...attempt, start_date: updated.start_date });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSavingStartDate(false);
    }
  }

  async function handleRestart() {
    if (!attempt) return;
    const ok = await confirm(
      "Restart challenge?",
      `This ends your current attempt and starts ${attempt.challenge_definitions.name} over from Day 1.`
    );
    if (!ok) return;

    setRestarting(true);
    setError(null);
    try {
      await restartAttempt(attempt);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setRestarting(false);
    }
  }

  async function handleTogglePush() {
    if (!userId) return;
    setPushBusy(true);
    setError(null);
    try {
      if (pushEnabled) {
        await disablePushNotifications(userId);
        setPushEnabled(false);
      } else {
        await enablePushNotifications(userId);
        setPushEnabled(true);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setPushBusy(false);
    }
  }

  async function handlePickAvatar() {
    if (!userId) return;
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setError("Photo library permission is required to set a profile picture.");
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.7,
      allowsEditing: true,
      aspect: [1, 1],
    });
    if (result.canceled) return;

    const asset = result.assets[0];
    setUploadingAvatar(true);
    setError(null);
    try {
      const fileExt = asset.fileName?.split(".").pop() ?? "jpg";
      const avatarUrl = await updateAvatar({
        userId,
        uri: asset.uri,
        contentType: asset.mimeType ?? "image/jpeg",
        fileExt,
      });
      setProfile((prev) => (prev ? { ...prev, avatar_url: avatarUrl } : prev));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setUploadingAvatar(false);
    }
  }

  async function handleGenerateCode() {
    setGeneratingCode(true);
    setError(null);
    try {
      setInviteCode(await createInviteCode());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setGeneratingCode(false);
    }
  }

  if (loading) {
    return (
      <ThemedView style={styles.centered}>
        <ActivityIndicator />
      </ThemedView>
    );
  }

  if (error || !profile) {
    return (
      <ThemedView style={styles.centered}>
        <ThemedText type="small" themeColor="danger">
          {error ?? "Could not load your profile."}
        </ThemedText>
        <Button
          title="Sign out"
          variant="secondary"
          onPress={() => supabase.auth.signOut()}
        />
      </ThemedView>
    );
  }

  return (
    <ScrollView
      contentContainerStyle={styles.scrollContent}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
      {...scrollViewProps}
    >
      <SafeAreaView style={styles.safeArea}>
        <PullIndicator pullDistance={pullDistance} refreshing={refreshing} />
        <ThemedView style={styles.header}>
          <Pressable
            onPress={handlePickAvatar}
            disabled={uploadingAvatar}
            style={styles.avatarWrapper}
            accessibilityLabel="Change profile picture"
          >
            <Avatar
              uri={profile.avatar_url}
              name={profile.display_name ?? profile.username}
              size={88}
            />
            <ThemedView
              style={[
                styles.avatarBadge,
                { backgroundColor: theme.tint, borderColor: theme.background },
              ]}
            >
              {uploadingAvatar ? (
                <ActivityIndicator size="small" color={theme.background} />
              ) : (
                <Ionicons name="camera" size={14} color={theme.background} />
              )}
            </ThemedView>
          </Pressable>
          <ThemedText type="subtitle">
            {profile.display_name ?? profile.username}
          </ThemedText>
          <ThemedText themeColor="textSecondary">
            @{profile.username}
          </ThemedText>
        </ThemedView>

        {attempt ? (
          <Card style={styles.statsCard}>
            <ThemedText type="smallBold">
              {attempt.challenge_definitions.name}
            </ThemedText>
            <ThemedView style={styles.statsRow}>
              <Stat
                label="Day"
                value={`${dayNumber(attempt.start_date, todayISODate())} / ${attempt.challenge_definitions.duration_days}`}
              />
              <Stat
                label="Current streak"
                value={`🔥 ${attempt.current_day_streak}`}
              />
              <Stat
                label="Longest streak"
                value={`${attempt.longest_day_streak}`}
              />
            </ThemedView>
          </Card>
        ) : (
          <Card style={styles.statsCard}>
            <ThemedText themeColor="textSecondary">
              No active challenge yet.
            </ThemedText>
          </Card>
        )}

        {error && (
          <ThemedText type="small" themeColor="danger">
            {error}
          </ThemedText>
        )}

        {attempt && (
          <ChallengeDetailsSection
            attempt={attempt}
            onSubmit={handleTaskConfigSubmit}
          />
        )}

        {attempt && (
          <ThemedView style={styles.section}>
            <ThemedText type="smallBold" themeColor="textSecondary">
              CHALLENGE SETTINGS
            </ThemedText>
            <StartDateRow
              startDate={attempt.start_date}
              saving={savingStartDate}
              onSave={handleStartDateSave}
            />
            <Button
              title="Restart from Day 1"
              variant="secondary"
              loading={restarting}
              onPress={handleRestart}
            />
          </ThemedView>
        )}

        <ThemedView style={styles.section}>
          <ThemedText type="smallBold" themeColor="textSecondary">
            INVITE A FRIEND
          </ThemedText>
          {inviteCode ? (
            <Card style={styles.inviteCard}>
              <ThemedText type="subtitle">{inviteCode}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                Share this code — it's good for one signup.
              </ThemedText>
            </Card>
          ) : (
            <Button
              title="Generate invite code"
              variant="secondary"
              loading={generatingCode}
              onPress={handleGenerateCode}
            />
          )}
        </ThemedView>

        <ThemedView style={styles.section}>
          <ThemedText type="smallBold" themeColor="textSecondary">
            APPEARANCE
          </ThemedText>
          <ThemedView style={styles.chipRow}>
            {(["system", "light", "dark"] as ThemePreference[]).map(
              (option) => (
                <Chip
                  key={option}
                  label={option.charAt(0).toUpperCase() + option.slice(1)}
                  selected={preference === option}
                  onPress={() => setPreference(option)}
                />
              ),
            )}
          </ThemedView>
        </ThemedView>

        <ThemedView style={styles.section}>
          <ThemedText type="smallBold" themeColor="textSecondary">
            NOTIFICATIONS
          </ThemedText>
          {isPushSupported() ? (
            <>
              <ThemedText type="small" themeColor="textSecondary">
                Get a reminder at 1pm and 8pm (your local time) if you still
                have tasks left to complete that day.
              </ThemedText>
              <Button
                title={pushEnabled ? "Disable task reminders" : "Enable task reminders"}
                variant="secondary"
                loading={pushBusy}
                onPress={handleTogglePush}
              />
            </>
          ) : (
            <ThemedText type="small" themeColor="textSecondary">
              Task reminders aren&apos;t supported on this browser/device. On
              iOS, add this app to your home screen first (Share → Add to
              Home Screen).
            </ThemedText>
          )}
        </ThemedView>

        <Button
          title="Sign out"
          variant="secondary"
          onPress={() => supabase.auth.signOut()}
        />
      </SafeAreaView>
    </ScrollView>
  );
}

function ChallengeDetailsSection({
  attempt,
  onSubmit,
}: {
  attempt: Attempt;
  onSubmit: (taskId: string, detail: string) => void;
}) {
  const taskSchema = attempt.challenge_definitions
    .task_schema as unknown as TaskSchemaEntry[];
  const configurableTasks = taskSchema.filter((task) => task.allow_notes);
  if (configurableTasks.length === 0) return null;

  const taskConfig =
    (attempt.task_config as Record<string, string> | null) ?? {};

  return (
    <ThemedView style={styles.section}>
      <ThemedText type="smallBold" themeColor="textSecondary">
        CHALLENGE DETAILS
      </ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        Set these once and they&apos;ll be filled in automatically each day you
        complete the task.
      </ThemedText>
      <ThemedView style={styles.taskConfigList}>
        {configurableTasks.map((task) => (
          <TaskConfigRow
            key={task.task_id}
            label={task.label}
            value={taskConfig[task.task_id] ?? ""}
            onSubmit={(detail) => onSubmit(task.task_id, detail)}
          />
        ))}
      </ThemedView>
    </ThemedView>
  );
}

function TaskConfigRow({
  label,
  value,
  onSubmit,
}: {
  label: string;
  value: string;
  onSubmit: (detail: string) => void;
}) {
  const [draft, setDraft] = useState(value);

  return (
    <Card style={styles.taskConfigCard}>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
      <ThemedTextInput
        placeholder="e.g. 5km run, Atomic Habits, Under 2000 calories"
        value={draft}
        onChangeText={setDraft}
        onBlur={() => {
          if (draft !== value) onSubmit(draft);
        }}
      />
    </Card>
  );
}

function StartDateRow({
  startDate,
  saving,
  onSave,
}: {
  startDate: string;
  saving: boolean;
  onSave: (date: string) => void;
}) {
  const [draft, setDraft] = useState(startDate);
  const isValidDate = /^\d{4}-\d{2}-\d{2}$/.test(draft) && draft <= todayISODate();

  return (
    <Card style={styles.taskConfigCard}>
      <ThemedText type="small" themeColor="textSecondary">
        Start date
      </ThemedText>
      <ThemedView style={styles.row}>
        <ThemedTextInput
          placeholder="YYYY-MM-DD"
          value={draft}
          onChangeText={setDraft}
          style={styles.input}
        />
        <Button
          title="Save"
          variant="secondary"
          loading={saving}
          disabled={!isValidDate || draft === startDate}
          onPress={() => onSave(draft)}
          style={styles.actionButton}
        />
      </ThemedView>
      {!isValidDate && draft.length > 0 && (
        <ThemedText type="small" themeColor="danger">
          Enter a valid date (YYYY-MM-DD) that isn&apos;t in the future.
        </ThemedText>
      )}
    </Card>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <ThemedView style={styles.stat}>
      <ThemedText type="smallBold">{value}</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.three,
    paddingHorizontal: Spacing.four,
  },
  scrollContent: {
    flexGrow: 1,
    alignItems: "center",
  },
  safeArea: {
    width: "100%",
    maxWidth: MaxContentWidth,
    paddingHorizontal: Spacing.four,
    paddingTop: Platform.select({ web: Spacing.six, default: Spacing.four }),
    paddingBottom: BottomTabInset + Spacing.four,
    gap: Spacing.four,
  },
  header: {
    alignItems: "center",
    gap: Spacing.one,
  },
  avatarWrapper: {
    position: "relative",
  },
  avatarBadge: {
    position: "absolute",
    bottom: 0,
    right: 0,
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  statsCard: {
    padding: Spacing.four,
    gap: Spacing.three,
  },
  statsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  stat: {
    alignItems: "center",
    gap: Spacing.half,
  },
  section: {
    gap: Spacing.two,
  },
  taskConfigList: {
    gap: Spacing.two,
    marginTop: Spacing.one,
  },
  taskConfigCard: {
    padding: Spacing.three,
    gap: Spacing.one,
  },
  row: {
    flexDirection: "row",
    gap: Spacing.two,
  },
  input: {
    flex: 1,
  },
  actionButton: {
    paddingHorizontal: Spacing.four,
  },
  inviteCard: {
    padding: Spacing.four,
    gap: Spacing.half,
    alignItems: "center",
  },
  chipRow: {
    flexDirection: "row",
    gap: Spacing.two,
  },
});
