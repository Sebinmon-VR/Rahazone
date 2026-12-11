import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { ProjectThumb } from '@/components/ProjectImage';
import { Divider, Empty, Page, Pending, T, toneOf } from '@/components/ui';
import { isStaff, useAuth } from '@/lib/auth';
import { money, pct } from '@/lib/format';
import { useApi } from '@/lib/store';
import { useColors } from '@/lib/theme';
import type { Project } from '@/lib/types';

export default function Projects() {
  const { user } = useAuth();
  const router = useRouter();
  const c = useColors();
  const staff = isStaff(user);
  const state = useApi<Project[]>('/projects');

  if (!state.data) return <Page tab title="Projects"><Pending state={state} /></Page>;

  return (
    <Page tab title="Projects" state={state}>
      {state.data.length === 0 ? <Empty title="No projects yet" hint="A share has not been assigned to you yet." /> : state.data.map((p, i) => {
        const net = staff ? p.net : p.my_net ?? 0;
        const facts = [staff ? null : `${pct(p.share_percent)} share`, `${p.rented_count}/${p.item_count} rented`]
          .filter(Boolean).join('  ·  ');
        return (
          <Pressable key={p.id} accessibilityRole="button" accessibilityLabel={`Open ${p.name}`}
            onPress={() => router.push({ pathname: '/project/[id]', params: { id: String(p.id) } })}
            style={({ pressed }) => ({ opacity: pressed ? 0.55 : 1 })}>
            {i > 0 ? <Divider /> : null}
            <View style={styles.item}>
            <ProjectThumb project={p} size={56} />
            <View style={{ flex: 1, gap: 3 }}>
              <T v="heading">{p.name}</T>
              {p.location ? <T v="small" dim={3}>{p.location}</T> : null}
              <T v="small" dim={2} numberOfLines={1}>{facts}</T>
            </View>
            <View style={{ alignItems: 'flex-end', gap: 2 }}>
              <T v="heading" tone={toneOf(net)} style={{ fontVariant: ['tabular-nums'] }}>{money(net)}</T>
              <T v="small" dim={3}>net profit</T>
            </View>
            <Ionicons name="chevron-forward" size={16} color={c.ink3} />
            </View>
          </Pressable>
        );
      })}
    </Page>
  );
}

const styles = StyleSheet.create({
  item: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 16 },
});
