import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { useRef, useState, type ComponentRef } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Cover, Credit, Logo, ON_DARK } from '@/components/blocks';
import { Button, ErrorNote, Field, SlowNote, T } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useBranding } from '@/lib/branding';
import { API_HOST, APP_VERSION, TEST_LOGINS, type TestLogin } from '@/lib/config';
import { appPicture } from '@/lib/templates';
import { GUTTER, useColors } from '@/lib/theme';

export default function Login() {
  const { login } = useAuth();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const branding = useBranding();
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const signIn = async (as: { email: string; password: string }) => {
    if (!as.email.trim() || !as.password || busy) return;
    setBusy(true);
    setError(null);
    try {
      await login(as.email, as.password); // on success the navigator swaps this screen for the app
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  };
  const submit = () => signIn({ email, password });
  /** A test login fills the form in as well, so it is plain which account is being used. */
  const signInAs = (t: TestLogin) => {
    setEmail(t.email);
    setPassword(t.password);
    void signIn(t);
  };

  const column = { width: '100%', maxWidth: 440, alignSelf: 'center' } as const;

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled" bounces={false}>
        {/* The office's own photograph when one has been added (Settings on the website), a stock
            one otherwise. The mark sits on it; it fades into the page, and the words begin on its foot. */}
        <Cover source={appPicture(branding)} height={insets.top + 264}>
          <View style={{ paddingTop: insets.top + 28, paddingHorizontal: GUTTER + 4 }}>
            <View style={[column, { flexDirection: 'row', alignItems: 'center', gap: 12 }]}>
              <Logo size={26} />
              <T v="heading" style={{ color: ON_DARK, fontSize: 19, letterSpacing: -0.3 }}>Rahazone</T>
            </View>
          </View>
        </Cover>

        <View style={{ flexGrow: 1, paddingHorizontal: GUTTER + 4, marginTop: -40, paddingBottom: insets.bottom + 24 }}>
          <View style={[column, { flexGrow: 1 }]}>
            <T v="label" dim={2}>Tenants and shareholders</T>
            <T v="title" accessibilityRole="header" style={{ fontSize: 28, lineHeight: 34, marginTop: 8 }}>
              Your rent, returns and papers in one place.
            </T>
            <T v="body" dim={2} style={{ marginTop: 10 }}>Sign in with the email and password the office gave you.</T>

            <View style={{ gap: 16, marginTop: 24 }}>
              <Field label="Email" icon="mail-outline" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false}
                placeholder="name@example.com" autoComplete="email" textContentType="username" returnKeyType="next" onSubmitEditing={() => passwordRef.current?.focus()} />
              <Field ref={passwordRef} label="Password" icon="lock-closed-outline" value={password} onChangeText={setPassword} secureTextEntry={!show} autoCapitalize="none"
                placeholder="Password" autoComplete="current-password" textContentType="password" returnKeyType="go" onSubmitEditing={submit}
                right={
                  <Pressable onPress={() => setShow(s => !s)} hitSlop={12} accessibilityRole="button" accessibilityLabel={show ? 'Hide password' : 'Show password'}>
                    <Ionicons name={show ? 'eye-off-outline' : 'eye-outline'} size={20} color={c.ink3} />
                  </Pressable>
                } />
              <ErrorNote message={error} />
              <Button title="Sign in" onPress={submit} loading={busy} disabled={!email.trim() || !password} />
              <SlowNote waiting={busy} />
            </View>

            <T v="small" dim={2} style={{ marginTop: 20 }}>
              Forgotten your password? The Rahazone office can reset it for you.
            </T>

            {/* Only while developing: one tap signs in with a login from .env.local. */}
            {TEST_LOGINS.length > 0 ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 24 }}>
                <T v="label" dim={3} style={{ marginRight: 4 }}>Test logins</T>
                {TEST_LOGINS.map(t => (
                  <Pressable key={t.email} onPress={() => signInAs(t)} disabled={busy} hitSlop={4} accessibilityRole="button" accessibilityLabel={`Sign in with the ${t.label} test login`}
                    style={({ pressed }) => ({ height: 34, paddingHorizontal: 14, borderRadius: 17, borderWidth: 1, borderColor: c.rule, justifyContent: 'center', opacity: busy ? 0.4 : pressed ? 0.55 : 1 })}>
                    <T v="smallStrong">{t.label}</T>
                  </Pressable>
                ))}
              </View>
            ) : null}

            <View style={{ flexGrow: 1, justifyContent: 'flex-end', marginTop: 32 }}>
              <View style={{ borderTopWidth: 1, borderTopColor: c.line, paddingTop: 16, gap: 2 }}>
                <T v="small" dim={3}>{branding?.company_name ?? 'Rahazone'}</T>
                <T v="small" dim={3}>Version {APP_VERSION}{__DEV__ ? `  ·  ${API_HOST}` : ''}</T>
                <Credit align="left" style={{ marginTop: 10 }} />
              </View>
            </View>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
