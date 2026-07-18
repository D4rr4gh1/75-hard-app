import { Image } from 'expo-image';
import { StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';

type AvatarProps = {
  uri?: string | null;
  name: string;
  size?: number;
};

export function Avatar({ uri, name, size = 64 }: AvatarProps) {
  const dimensionStyle = { width: size, height: size, borderRadius: size / 2 };

  if (uri) {
    return <Image source={{ uri }} style={[styles.image, dimensionStyle]} />;
  }

  const initial = name.trim().charAt(0).toUpperCase() || '?';

  return (
    <ThemedView type="backgroundElement" style={[styles.fallback, dimensionStyle]}>
      <ThemedText type="subtitle">{initial}</ThemedText>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  image: {
    backgroundColor: '#0000',
  },
  fallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
