import { Ionicons } from '@expo/vector-icons';
import { Tabs, TabList, TabTrigger, TabSlot, TabTriggerSlotProps } from 'expo-router/ui';
import { ComponentProps } from 'react';
import { Pressable, StyleSheet } from 'react-native';

import { ThemedView } from './themed-view';

import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type TabDef = {
  name: string;
  href: ComponentProps<typeof TabTrigger>['href'];
  icon: keyof typeof Ionicons.glyphMap;
  iconActive: keyof typeof Ionicons.glyphMap;
};

const TABS: TabDef[] = [
  { name: 'home', href: '/', icon: 'home-outline', iconActive: 'home' },
  { name: 'feed', href: '/feed', icon: 'flame-outline', iconActive: 'flame' },
  { name: 'friends', href: '/friends', icon: 'people-outline', iconActive: 'people' },
  { name: 'groups', href: '/groups', icon: 'trophy-outline', iconActive: 'trophy' },
  { name: 'profile', href: '/profile', icon: 'person-circle-outline', iconActive: 'person-circle' },
];

export default function AppTabs() {
  return (
    <Tabs>
      <TabSlot style={{ height: '100%' }} />
      <TabList asChild>
        <TabBar>
          {TABS.map((tab) => (
            <TabTrigger key={tab.name} name={tab.name} href={tab.href} asChild>
              <TabIconButton icon={tab.icon} iconActive={tab.iconActive} />
            </TabTrigger>
          ))}
        </TabBar>
      </TabList>
    </Tabs>
  );
}

function TabIconButton({
  icon,
  iconActive,
  isFocused,
  ...props
}: TabTriggerSlotProps & { icon: keyof typeof Ionicons.glyphMap; iconActive: keyof typeof Ionicons.glyphMap }) {
  const theme = useTheme();
  return (
    <Pressable {...props} style={styles.tabButton} accessibilityRole="tab" accessibilityState={{ selected: isFocused }}>
      <Ionicons name={isFocused ? iconActive : icon} size={26} color={isFocused ? theme.tint : theme.textSecondary} />
    </Pressable>
  );
}

function TabBar({ children }: { children: React.ReactNode }) {
  const theme = useTheme();
  return (
    <ThemedView type="background" style={[styles.bar, { borderTopColor: theme.border }]}>
      <ThemedView style={styles.barInner}>{children}</ThemedView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    alignItems: 'center',
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  barInner: {
    width: '100%',
    maxWidth: MaxContentWidth,
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingTop: Spacing.two,
    paddingBottom: Spacing.three,
  },
  tabButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.one,
  },
});
