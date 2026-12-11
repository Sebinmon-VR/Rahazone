import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, ErrorNote, Field, Page, T } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';

export default function ChangePassword() {
  const router = useRouter();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const save = async () => {
    if (next.length < 6) return setError('The new password needs at least 6 characters.');
    if (next !== again) return setError('The two new passwords do not match.');
    setSaving(true);
    setError(null);
    try {
      await api('/auth/change-password', { body: { current_password: current, new_password: next } });
      setDone(true);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  if (done) {
    return (
      <Page title="Password changed">
        <T v="body" dim={2}>Use the new password the next time you sign in.</T>
        <Button title="Done" onPress={() => router.back()} style={{ marginTop: 24 }} />
      </Page>
    );
  }

  return (
    <Page title="Change password">
      <View style={{ gap: 16 }}>
        <Field label="Current password" value={current} onChangeText={setCurrent} secureTextEntry autoCapitalize="none" autoComplete="current-password" />
        <Field label="New password" value={next} onChangeText={setNext} secureTextEntry autoCapitalize="none" autoComplete="new-password" />
        <Field label="New password again" value={again} onChangeText={setAgain} secureTextEntry autoCapitalize="none" autoComplete="new-password"
          onSubmitEditing={save} returnKeyType="done" />
        <ErrorNote message={error} />
        <Button title="Change password" onPress={save} loading={saving} disabled={!current || !next || !again} />
      </View>
    </Page>
  );
}
