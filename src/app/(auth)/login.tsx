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
import { resolveLoginEmail } from '@/lib/username-login';

export default function LoginScreen() {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleLogin() {
    setError(null);
    setLoading(true);
    try {
      const email = await resolveLoginEmail(identifier);
      const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
      if (signInError) setError(signInError.message);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }

  return (
    <ThemedView style={styles.container}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.keyboardAvoiding}>
        <SafeAreaView style={styles.safeArea}>
          <ThemedText type="title" style={[styles.title, styles.brandTitle]}>
            75HardChallenge
          </ThemedText>
          <ThemedText themeColor="textSecondary">Sign in to keep your streak going.</ThemedText>

          <ThemedView style={styles.form}>
            <ThemedTextInput
              placeholder="Email or username"
              autoCapitalize="none"
              autoComplete="username"
              value={identifier}
              onChangeText={setIdentifier}
            />
            <ThemedTextInput
              placeholder="Password"
              secureTextEntry
              autoComplete="password"
              value={password}
              onChangeText={setPassword}
            />

            {error && (
              <ThemedText type="small" themeColor="danger">
                {error}
              </ThemedText>
            )}

            <Button title="Sign in" loading={loading} onPress={handleLogin} />

            <Link href="/(auth)/forgot-password" style={styles.forgotLink}>
              <ThemedText type="link" themeColor="textSecondary">
                Forgot password?
              </ThemedText>
            </Link>
          </ThemedView>

          <Link href="/(auth)/signup" style={styles.link}>
            <ThemedText type="link" themeColor="textSecondary">
              Need an account? <ThemedText type="linkPrimary">Sign up</ThemedText>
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
  brandTitle: {
    fontSize: 34,
    lineHeight: 38,
  },
  form: {
    gap: Spacing.three,
    marginTop: Spacing.five,
  },
  forgotLink: {
    alignSelf: 'center',
  },
  link: {
    marginTop: Spacing.five,
    alignSelf: 'center',
  },
});
