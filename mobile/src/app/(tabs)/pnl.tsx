import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { NetChart } from '@/components/NetChart';
import { Chips, Divider, Empty, Headline, Line, Page, Pending, Section, Skeleton, Stats, T, toneOf, type Option } from '@/components/ui';
import { isStaff, useAuth } from '@/lib/auth';
import { fyLabel, fyRange, money, num } from '@/lib/format';
import { byFinancialYear, byMonth, financialYears, mergePnl, type Scope } from '@/lib/pnl';
import { useApi, useApis } from '@/lib/store';
import type { CategoryRow, Portfolio, ProjectDetail } from '@/lib/types';

/** Profit & loss statement: pick a project and a financial year, see income and expenses by category. */
export default function PnlScreen() {
  const { user } = useAuth();
  const scope: Scope = isStaff(user) ? 'whole' : 'mine';
  const portfolio = useApi<Portfolio>('/projects/portfolio');
  const [project, setProject] = useState<number | 'all'>('all');
  const [period, setPeriod] = useState<number | 'all'>('all');

  const projects = portfolio.data?.projects ?? null;
  const range = period === 'all' ? '' : `?from=${fyRange(period).from}&to=${fyRange(period).to}`;
  const ids = projects ? (project === 'all' ? projects.map(p => p.id) : [project]) : null;
  const details = useApis<ProjectDetail[]>(ids && ids.length ? ids.map(id => `/projects/${id}${range}`) : null);

  if (!portfolio.data) return <Page tab title="Profit & loss"><Pending state={portfolio} /></Page>;
  if (portfolio.data.projects.length === 0) {
    return <Page tab title="Profit & loss" state={portfolio}><Empty title="Nothing to show yet" hint="Your statement appears once you hold a share in a project." /></Page>;
  }

  const projectOptions: Option<number | 'all'>[] = [
    { key: 'all', label: 'All projects' },
    ...portfolio.data.projects.map(p => ({ key: p.id, label: p.name })),
  ];
  const periodOptions: Option<number | 'all'>[] = [
    { key: 'all', label: 'All time' },
    ...financialYears(portfolio.data.monthly).map(y => ({ key: y, label: fyLabel(y) })),
  ];
  const refresh = { refreshing: portfolio.refreshing || details.refreshing, refresh: async () => { await Promise.all([portfolio.refresh(), details.refresh()]); } };

  const pnl = details.data ? mergePnl(details.data.map(d => d.pnl)) : null;
  const pick = (row: CategoryRow) => (scope === 'mine' ? row.my_amount ?? row.amount : row.amount);
  const rows = (type: 'income' | 'expense') =>
    (pnl?.byCategory ?? []).filter(r => r.type === type && Math.round(pick(r)) !== 0).sort((a, b) => pick(b) - pick(a));
  const income = pnl ? (scope === 'mine' ? pnl.my_income ?? pnl.income : pnl.income) : 0;
  const expense = pnl ? (scope === 'mine' ? pnl.my_expense ?? pnl.expense : pnl.expense) : 0;
  const net = income - expense;
  const points = pnl ? (period === 'all' ? byFinancialYear(pnl.monthly, scope) : byMonth(pnl.monthly, scope)) : [];
  const share = (amount: number, total: number) => (total > 0 ? `${num((amount / total) * 100)}%` : undefined);

  return (
    <Page tab title="Profit & loss" state={refresh}>
      <View style={{ gap: 8 }}>
        <Chips options={projectOptions} value={project} onChange={setProject} />
        <Chips options={periodOptions} value={period} onChange={setPeriod} />
      </View>

      {!pnl ? (
        details.error ? <Pending state={details} /> : <Skeleton rows={6} />
      ) : (
        <View style={{ marginTop: 16 }}>
          <Headline label={`${net < 0 ? 'Net loss' : 'Net profit'}, ${period === 'all' ? 'all time' : fyLabel(period)}`}
            value={money(net)} tone={net < 0 ? 'neg' : undefined} />
          <Stats items={[
            { label: 'Income', value: money(income, { compact: true }) },
            { label: 'Expenses', value: money(expense, { compact: true }) },
            { label: 'Margin', value: income > 0 ? `${num((net / income) * 100)}%` : '–' },
          ]} />

          <Section title="Income">
            {rows('income').length === 0 ? <Empty title="No income in this period" />
              : rows('income').map(r => <Line key={r.category} label={r.category} note={share(pick(r), income)} value={money(pick(r))} />)}
            <Divider style={{ marginTop: 4 }} />
            <Line bold label="Total income" value={money(income)} />
          </Section>

          <Section title="Expenses">
            {rows('expense').length === 0 ? <Empty title="No expenses in this period" />
              : rows('expense').map(r => <Line key={r.category} label={r.category} note={share(pick(r), expense)} value={money(pick(r))} />)}
            <Divider style={{ marginTop: 4 }} />
            <Line bold label="Total expenses" value={money(expense)} />
            <Divider solid style={{ marginTop: 4 }} />
            <Line bold label={net < 0 ? 'Net loss' : 'Net profit'} value={money(net)} tone={toneOf(net)} />
          </Section>

          <Section title={period === 'all' ? 'By year' : 'By month'}>
            <View style={{ marginTop: 6 }}>
              <NetChart data={points} />
            </View>
            {points.length > 0 && (
              <View style={{ marginTop: 12 }}>
                <View style={styles.tr}>
                  <T v="small" dim={3} style={styles.th}>{period === 'all' ? 'Year' : 'Month'}</T>
                  <T v="small" dim={3} style={styles.td}>Income</T>
                  <T v="small" dim={3} style={styles.td}>Expenses</T>
                  <T v="small" dim={3} style={styles.td}>Net</T>
                </View>
                {[...points].reverse().map(p => {
                  const cells = (
                    <View>
                    <Divider />
                    <View style={styles.tr}>
                      <T v="small" tone={period === 'all' ? 'link' : undefined} style={styles.th}>{p.title}</T>
                      <T v="small" dim={2} style={styles.td}>{money(p.income, { compact: true })}</T>
                      <T v="small" dim={2} style={styles.td}>{money(p.expense, { compact: true })}</T>
                      <T v="smallStrong" tone={toneOf(p.income - p.expense)} style={styles.td}>{money(p.income - p.expense, { compact: true })}</T>
                    </View>
                    </View>
                  );
                  // In the all-time view a year opens its month-by-month statement.
                  return period === 'all'
                    ? <Pressable key={p.key} onPress={() => setPeriod(Number(p.key))} accessibilityRole="button" accessibilityLabel={`Open ${p.title}`}>{cells}</Pressable>
                    : <View key={p.key}>{cells}</View>;
                })}
              </View>
            )}
          </Section>
        </View>
      )}
    </Page>
  );
}

const styles = StyleSheet.create({
  tr: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, gap: 6 },
  th: { flex: 1.2 },
  td: { flex: 1, textAlign: 'right', fontVariant: ['tabular-nums'] },
});
