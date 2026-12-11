import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TransactionRow } from '@/components/lists';
import { Chips, Empty, NO_OUTLINE, Pending, T, type Option } from '@/components/ui';
import { money } from '@/lib/format';
import { useApi } from '@/lib/store';
import { GUTTER, useColors } from '@/lib/theme';
import type { ProjectDetail, Transaction } from '@/lib/types';

type Filter = 'all' | 'income' | 'expense' | 'other';

const FILTERS: Option<Filter>[] = [
  { key: 'all', label: 'All' },
  { key: 'income', label: 'Income' },
  { key: 'expense', label: 'Expenses' },
  { key: 'other', label: 'Not in profit' },
];

/** Every entry recorded for a project, newest first, with search. */
export default function Ledger() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const state = useApi<Transaction[]>(`/projects/${id}/transactions`);
  const project = useApi<ProjectDetail>(`/projects/${id}`); // already held from the project screen
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');

  const words = query.trim().toLowerCase();
  const rows = (state.data ?? []).filter(t => {
    if (filter === 'other' ? t.affects_pnl : filter !== 'all' && (t.type !== filter || !t.affects_pnl)) return false;
    return !words || [t.category, t.description, t.item_name, t.date].some(s => s?.toLowerCase().includes(words));
  });
  const sum = (type: Transaction['type']) => rows.reduce((a, t) => a + (t.type === type && t.affects_pnl ? t.amount : 0), 0);

  // Passed to the list as an element, not a component, so typing in the search box keeps its focus.
  const header = (
    <View style={{ paddingTop: 12 }}>
      <T v="title" accessibilityRole="header">Transactions</T>
      <T v="small" dim={3} style={{ marginTop: 2 }}>{[project.data?.name, 'whole project'].filter(Boolean).join('  ·  ')}</T>

      <View style={[styles.search, { backgroundColor: c.fill }]}>
        <Ionicons name="search" size={18} color={c.ink3} />
        <TextInput value={query} onChangeText={setQuery} placeholder="Search category, unit or note" placeholderTextColor={c.ink3}
          accessibilityLabel="Search transactions" autoCorrect={false} autoCapitalize="none" returnKeyType="search" clearButtonMode="while-editing"
          style={[styles.input, { color: c.ink }]} />
      </View>
      <Chips options={FILTERS} value={filter} onChange={setFilter} />

      {state.data ? (
        <T v="small" dim={2} style={{ marginTop: 16, marginBottom: 4 }}>
          {rows.length} {rows.length === 1 ? 'entry' : 'entries'}
          {filter === 'other' ? '' : `  ·  Income ${money(sum('income'))}  ·  Expenses ${money(sum('expense'))}`}
        </T>
      ) : <Pending state={state} />}
    </View>
  );

  return (
    <FlatList
      style={{ flex: 1, backgroundColor: c.bg }}
      contentContainerStyle={{ width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: GUTTER, paddingBottom: 40 + insets.bottom }}
      data={rows}
      keyExtractor={t => String(t.id)}
      renderItem={({ item, index }) => <TransactionRow tx={item} last={index === rows.length - 1} />}
      ListHeaderComponent={header}
      ListEmptyComponent={state.data ? <Empty title={state.data.length === 0 ? 'No transactions yet' : 'Nothing matches'} /> : undefined}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      initialNumToRender={20}
      refreshControl={<RefreshControl refreshing={state.refreshing} onRefresh={state.refresh} tintColor={c.ink3} colors={[c.ink]} />}
    />
  );
}

const styles = StyleSheet.create({
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 12, paddingHorizontal: 12, minHeight: 44, marginTop: 16, marginBottom: 10 },
  input: { flex: 1, fontSize: 16, paddingVertical: 8, ...NO_OUTLINE },
});
