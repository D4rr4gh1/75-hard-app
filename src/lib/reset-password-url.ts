import * as Linking from 'expo-linking';
import { Platform } from 'react-native';

/** Where the password-reset email should send the user back to. On web this
 * has to match whatever host they're actually using (localhost vs a LAN IP
 * during phone testing, or the real domain once deployed), which is exactly
 * what window.location.origin gives — there's no fixed value that works for
 * all three. Native isn't the active target yet, but the scheme-based deep
 * link is the right fallback for when it is. */
export function getResetPasswordRedirectUrl(): string {
  if (Platform.OS === 'web') {
    return `${window.location.origin}/reset-password`;
  }
  return Linking.createURL('reset-password');
}
