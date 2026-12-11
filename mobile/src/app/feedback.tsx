import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button, Chips, Divider, Empty, ErrorNote, Field, Page, Pending, Section, T } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { confirm } from '@/lib/confirm';
import { date } from '@/lib/format';
import { invalidate, useApi } from '@/lib/store';
import { useColors } from '@/lib/theme';
import type { Feedback, Project } from '@/lib/types';

/**
 * Messages between a shareholder and the administrator. Opened from a project or unit it is
 * limited to that one; opened from the account screen it lists everything the shareholder wrote.
 */
export default function FeedbackScreen() {
  const params = useLocalSearchParams<{ project_id?: string; item_id?: string; title?: string }>();
  const { user } = useAuth();
  const c = useColors();
  const scope = params.item_id ? `?item_id=${params.item_id}` : params.project_id ? `?project_id=${params.project_id}` : '';
  const state = useApi<Feedback[]>(`/feedback${scope}`);
  const projects = useApi<Project[]>('/projects');

  const [picked, setPicked] = useState<number | null>(null);
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The server sends a shareholder only their own messages and the administrator's notes. The app
  // checks again, so nothing written by another shareholder can ever be shown here.
  const messages = state.data && user?.role !== 'admin'
    ? state.data.filter(f => f.user_id === user?.id || f.user_role === 'admin')
    : state.data;
  const list = projects.data ?? [];
  // A message always belongs to a project: the one we came from, the only one held, or the one picked.
  const projectId = params.project_id ? Number(params.project_id) : picked ?? (list.length === 1 ? list[0].id : null);
  const refetch = () => invalidate(p => p.startsWith('/feedback'));

  const send = async () => {
    if (!message.trim() || projectId === null) return;
    setSending(true);
    setError(null);
    try {
      await api('/feedback', { body: { project_id: projectId, item_id: params.item_id ? Number(params.item_id) : undefined, message: message.trim() } });
      setMessage('');
      await refetch();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSending(false);
    }
  };

  const remove = (f: Feedback) => confirm('Delete this message?', 'It is removed for the administrator as well.', 'Delete', async () => {
    try {
      await api(`/feedback/${f.id}`, { method: 'DELETE' });
      await refetch();
    } catch (e) {
      setError(errorMessage(e));
    }
  });

  return (
    <Page title="Feedback" subtitle={params.title} state={state}>
      <View style={{ gap: 12 }}>
        {!params.project_id && list.length > 1 ? (
          <Chips options={list.map(p => ({ key: p.id, label: p.name }))} value={projectId ?? -1} onChange={setPicked} />
        ) : null}
        <Field label="Message to the administrator" value={message} onChangeText={setMessage} multiline maxLength={2000} />
        <ErrorNote message={error} />
        <Button title="Send" onPress={send} loading={sending} disabled={!message.trim() || projectId === null} />
      </View>

      <Section title="Messages">
        {!messages ? <Pending state={state} /> : messages.length === 0 ? <Empty title="No messages yet" /> : messages.map((f, i) => {
          const mine = f.user_id === user?.id;
          const about = [mine ? 'You' : f.user_role === 'admin' ? 'Administrator' : f.user_name, params.title ? null : f.item_name ?? f.project_name, date(f.created_at)].filter(Boolean).join('  ·  ');
          return (
            <View key={f.id}>
              {i > 0 ? <Divider /> : null}
              <View style={styles.item}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <T v="small" dim={3} style={{ flex: 1 }}>{about}</T>
                {mine ? (
                  <Pressable onPress={() => remove(f)} hitSlop={12} accessibilityRole="button" accessibilityLabel="Delete message">
                    <T v="small" dim={3}>Delete</T>
                  </Pressable>
                ) : null}
              </View>
              <T v="body" style={{ marginTop: 4 }}>{f.message}</T>
              {f.admin_reply ? (
                <View style={[styles.reply, { backgroundColor: c.fill }]}>
                  <T v="small" dim={3}>Reply  ·  {date(f.replied_at)}</T>
                  <T v="body" style={{ marginTop: 2 }}>{f.admin_reply}</T>
                </View>
              ) : mine ? <T v="small" dim={3} style={{ marginTop: 6 }}>No reply yet</T> : null}
              </View>
            </View>
          );
        })}
      </Section>
    </Page>
  );
}

const styles = StyleSheet.create({
  item: { paddingVertical: 16 },
  reply: { marginTop: 10, padding: 12, borderRadius: 10 },
});
