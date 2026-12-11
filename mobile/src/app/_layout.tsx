import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { Ambient } from '@/components/Ambient';
import { Button, ErrorNote, SlowNote, T } from '@/components/ui';
import { AuthProvider, useAuth } from '@/lib/auth';
import { GUTTER, useColors, useIsDark } from '@/lib/theme';

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  return (
    <AuthProvider>
      <RootNavigator />
    </AuthProvider>
  );
}

/** A saved sign-in is being checked with the server and there is nothing saved to show meanwhile. */
function Connecting({ error }: { error: string | null }) {
  const { retry, logout } = useAuth();
  const c = useColors();
  const dark = useIsDark();
  return (
    <View style={{ flex: 1, backgroundColor: c.bg, justifyContent: 'center', padding: GUTTER + 4 }}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <View style={{ width: '100%', maxWidth: 420, alignSelf: 'center', gap: 16 }}>
        <T v="title" accessibilityRole="header">Rahazone</T>
        {error ? (
          <>
            <ErrorNote message={error} />
            <Button title="Try again" onPress={retry} />
          </>
        ) : (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <ActivityIndicator size="small" color={c.ink3} />
              <T v="body" dim={2}>Signing you in…</T>
            </View>
            <SlowNote waiting />
          </>
        )}
        <Button title="Sign in with a different account" kind="plain" onPress={() => { logout(); }} />
      </View>
      <Ambient />
    </View>
  );
}

function RootNavigator() {
  const { user, loading, confirming } = useAuth();
  const c = useColors();
  const dark = useIsDark();
  const tenant = user?.role === 'tenant';

  // The splash screen stays up only while the phone's own storage is read: never for the network.
  useEffect(() => {
    if (!loading) SplashScreen.hideAsync().catch(() => {});
  }, [loading]);
  if (loading) return null;
  if (!user && confirming) return <Connecting error={confirming.error} />;

  const base = dark ? DarkTheme : DefaultTheme;
  const theme = { ...base, colors: { ...base.colors, primary: c.ink, background: c.bg, card: c.bg, text: c.ink, border: c.line } };

  return (
    <ThemeProvider value={theme}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      {/* Pushed screens carry their own large title, so the bar holds only the back button. */}
      <Stack screenOptions={{
        title: '', headerStyle: { backgroundColor: c.bg }, headerTintColor: c.ink, headerShadowVisible: false,
        headerBackButtonDisplayMode: 'minimal', contentStyle: { backgroundColor: c.bg },
      }}>
        {/* Shareholders and staff get the portfolio; a tenant gets their own tenancy and nothing else.
            The tabs stay reachable for everyone signed in, because "/" lives there: for a tenant
            they hand straight over to the tenant home (see (tabs)/_layout). */}
        <Stack.Protected guard={!!user}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        </Stack.Protected>
        <Stack.Protected guard={!!user && !tenant}>
          <Stack.Screen name="project/[id]" />
          <Stack.Screen name="ledger/[id]" />
          <Stack.Screen name="unit/[id]" />
          <Stack.Screen name="tenancy/[id]" options={{ headerShown: false }} />
        </Stack.Protected>
        <Stack.Protected guard={tenant}>
          <Stack.Screen name="tenant" options={{ headerShown: false }} />
          <Stack.Screen name="tenant-payments" />
          <Stack.Screen name="tenant-pay" />
        </Stack.Protected>
        <Stack.Protected guard={!!user}>
          <Stack.Screen name="feedback" />
          <Stack.Screen name="account" options={{ headerShown: false }} />
          <Stack.Screen name="change-password" />
        </Stack.Protected>
        <Stack.Protected guard={!user}>
          <Stack.Screen name="login" options={{ headerShown: false }} />
        </Stack.Protected>
      </Stack>
      {/* The colour in the corners, laid over every screen alike. */}
      <Ambient />
    </ThemeProvider>
  );
}
