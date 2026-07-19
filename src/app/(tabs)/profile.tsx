import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  ScrollView,
  StyleSheet,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Avatar } from "@/components/avatar";
import { Button } from "@/components/button";
import { Card } from "@/components/card";
import { Chip } from "@/components/chip";
import { ThemedText } from "@/components/themed-text";
import { ThemedTextInput } from "@/components/themed-text-input";
import { ThemedView } from "@/components/themed-view";
import { BottomTabInset, MaxContentWidth, Spacing } from "@/constants/theme";
import { useAuth } from "@/lib/auth-context";
import {
  ChallengeAttempt,
  ChallengeDefinition,
  getActiveAttempt,
  setTaskConfigEntry,
} from "@/lib/challenges";
import { dayNumber, todayISODate } from "@/lib/date";
import { createInviteCode } from "@/lib/invite";
import { getProfile, Profile } from "@/lib/profile";
import { supabase } from "@/lib/supabase";
import { ThemePreference, useThemePreference } from "@/lib/theme-preference";
import { TaskSchemaEntry } from "@/types/challenge";

type Attempt = ChallengeAttempt & {
  challenge_definitions: ChallengeDefinition;
};

export default function ProfileScreen() {
  const { session } = useAuth();
  const userId = session?.user.id;

  const { preference, setPreference } = useThemePreference();

  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [inviteCode, setInviteCode] = useState<string | null>(null);
  const [generatingCode, setGeneratingCode] = useState(false);

  const refresh = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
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
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  async function handleTaskConfigSubmit(taskId: string, detail: string) {
    if (!attempt) return;
    try {
      const nextConfig = await setTaskConfigEntry(attempt, taskId, detail);
      setAttempt({ ...attempt, task_config: nextConfig });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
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
    <ScrollView contentContainerStyle={styles.scrollContent}>
      <SafeAreaView style={styles.safeArea}>
        <ThemedView style={styles.header}>
          <Avatar
            uri={profile.avatar_url}
            name={profile.display_name ?? profile.username}
            size={88}
          />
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
