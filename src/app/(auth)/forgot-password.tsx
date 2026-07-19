import { Link } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { ThemedText } from '@/components/themed-text';
import { ThemedTextInput } from '@/components/themed-text-input';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { getResetPasswordRedirectUrl } from '@/lib/reset-password-url';
import { supabase } from '@/lib/supabase';
import { resolveLoginEmail } from '@/lib/username-login';

export default function ForgotPasswordScreen() {
  const [identifier, setIdentifier] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  async function handleSubmit() {
    setError(null);
    setLoading(true);
    try {
      const email = await resolveLoginEmail(identifier);
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: getResetPasswordRedirectUrl(),
      });
      if (resetError) {
        setError(resetError.message);
      } else {
        setSent(true);
      }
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
          <ThemedText type="title" style={styles.title}>
            Reset password
          </ThemedText>

          {sent ? (
            <ThemedText themeColor="textSecondary">
              If an account exists for that email or username, a reset link is on its way — check
              your inbox.
            </ThemedText>
          ) : (
            <>
              <ThemedText themeColor="textSecondary">
                Enter your email or username and we&apos;ll send you a link to reset your password.
              </ThemedText>

              <ThemedView style={styles.form}>
                <ThemedTextInput
                  placeholder="Email or username"
                  autoCapitalize="none"
                  autoComplete="username"
                  value={identifier}
                  onChangeText={setIdentifier}
                />

                {error && (
                  <ThemedText type="small" themeColor="danger">
                    {error}
                  </ThemedText>
                )}

                <Button title="Send reset link" loading={loading} onPress={handleSubmit} />
              </ThemedView>
            </>
          )}

          <Link href="/(auth)/login" style={styles.link}>
            <ThemedText type="link" themeColor="textSecondary">
              Back to <ThemedText type="linkPrimary">sign in</ThemedText>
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
  link: {
    marginTop: Spacing.five,
    alignSelf: 'center',
  },
});
