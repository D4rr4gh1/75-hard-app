import { Alert, Platform } from 'react-native';

/** react-native-web's Alert.alert is a no-op stub (it does nothing), so the
 * web/PWA build needs window.confirm instead; native gets the real Alert. */
export function confirm(title: string, message: string): Promise<boolean> {
  if (Platform.OS === 'web') {
    return Promise.resolve(window.confirm(`${title}\n\n${message}`));
  }

  return new Promise((resolve) => {
    Alert.alert(title, message, [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
      { text: 'OK', style: 'destructive', onPress: () => resolve(true) },
    ]);
  });
}
