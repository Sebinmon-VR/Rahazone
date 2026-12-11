import { Ionicons } from '@expo/vector-icons';
import { Redirect } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import type { ColorValue } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { IconName } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useColors } from '@/lib/theme';

const icon = (outline: IconName, filled: IconName) =>
  function TabIcon({ color, focused }: { color: ColorValue; focused: boolean }) {
    return <Ionicons name={focused ? filled : outline} size={22} color={color as string} />;
  };

export default function TabsLayout() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  // These tabs are the shareholder's. A tenant is sent to their own home before any of them loads.
  if (user?.role === 'tenant') return <Redirect href="/tenant" />;
  return (
    <Tabs screenOptions={{
      headerShown: false, // each tab starts with its own large title
      sceneStyle: { backgroundColor: c.bg },
      tabBarActiveTintColor: c.ink, tabBarInactiveTintColor: c.ink3,
      // A fixed height leaves room for the label under the icon on every platform.
      tabBarStyle: { backgroundColor: c.bg, borderTopColor: c.line, height: 66 + insets.bottom, paddingTop: 6, paddingBottom: insets.bottom + 8, elevation: 0 },
      tabBarLabelStyle: { fontSize: 11, lineHeight: 14, fontWeight: '500' },
    }}>
      <Tabs.Screen name="index" options={{ title: 'Overview', tabBarIcon: icon('pie-chart-outline', 'pie-chart') }} />
      <Tabs.Screen name="pnl" options={{ title: 'P&L', tabBarIcon: icon('stats-chart-outline', 'stats-chart') }} />
      <Tabs.Screen name="projects" options={{ title: 'Projects', tabBarIcon: icon('business-outline', 'business') }} />
      <Tabs.Screen name="payouts" options={{ title: 'Payouts', tabBarIcon: icon('wallet-outline', 'wallet') }} />
    </Tabs>
  );
}
