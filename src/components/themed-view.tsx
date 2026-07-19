import { View, type ViewProps } from 'react-native';

import { ThemeColor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export type ThemedViewProps = ViewProps & {
  lightColor?: string;
  darkColor?: string;
  type?: ThemeColor;
};

export function ThemedView({ style, lightColor, darkColor, type, ...otherProps }: ThemedViewProps) {
  const theme = useTheme();

  // Omitting `type` means "just a layout wrapper" (a flex row/column), not a
  // surface — it should stay transparent, not silently paint an opaque
  // rectangle. Anything that actually wants a themed surface passes `type`
  // explicitly (see Card, or `type="background"` for a real screen root).
  const backgroundColor = type ? theme[type] : 'transparent';

  return <View style={[{ backgroundColor }, style]} {...otherProps} />;
}
