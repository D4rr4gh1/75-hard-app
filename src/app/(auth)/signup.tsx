import { Link } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { ThemedText } from '@/components/themed-text';
import { ThemedTextInput } from '@/components/themed-text-input';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { supabase } from '@/lib/supabase';

function friendlyErrorMessage(message: string) {
  if (message.includes('profiles_username_key')) return 'That username is already taken.';
  return message;
}

export default function SignupScreen() {
  const [inviteCode, setInviteCode] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSignup() {
    setError(null);
    setLoading(true);
    const { error: signUpError } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { invite_code: inviteCode.trim(), username: username.trim() } },
    });
    setLoading(false);
    if (signUpError) setError(friendlyErrorMessage(signUpError.message));
  }

  return (
    <ThemedView style={styles.container}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.keyboardAvoiding}>
        <SafeAreaView style={styles.safeArea}>
          <ThemedText type="title" style={styles.title}>
            Create account
          </ThemedText>
          <ThemedText themeColor="textSecondary">
            You&apos;ll need an invite code from a friend already using the app.
          </ThemedText>

          <ThemedView style={styles.form}>
            <ThemedTextInput
              placeholder="Invite code"
              autoCapitalize="none"
              value={inviteCode}
              onChangeText={setInviteCode}
            />
            <ThemedTextInput
              placeholder="Username"
              autoCapitalize="none"
              value={username}
              onChangeText={setUsername}
            />
            <ThemedTextInput
              placeholder="Email"
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              value={email}
              onChangeText={setEmail}
            />
            <ThemedTextInput
              placeholder="Password"
              secureTextEntry
              autoComplete="password-new"
              value={password}
              onChangeText={setPassword}
            />

            {error && (
              <ThemedText type="small" style={styles.error}>
                {error}
              </ThemedText>
            )}

            <Button title="Create account" loading={loading} onPress={handleSignup} />
          </ThemedView>

          <Link href="/(auth)/login" style={styles.link}>
            <ThemedText type="link" themeColor="textSecondary">
              Already have an account? <ThemedText type="linkPrimary">Sign in</ThemedText>
            </ThemedText>
          </Link>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  keyboardAvoiding: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
    justifyContent: 'center',
    alignSelf: 'center',
    width: '100%',
    maxWidth: MaxContentWidth / 2,
    paddingHorizontal: Spacing.four,
    gap: Spacing.two,
  },
  title: {
    marginBottom: Spacing.one,
  },
  form: {
    gap: Spacing.three,
    marginTop: Spacing.five,
  },
  error: {
    color: '#e5484d',
  },
  link: {
    marginTop: Spacing.five,
    alignSelf: 'center',
  },
});
