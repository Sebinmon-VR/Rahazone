import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { DocumentList } from '@/components/lists';
import { NetChart } from '@/components/NetChart';
import { ProjectCover } from '@/components/ProjectImage';
import { Divider, Empty, Headline, Line, Page, Pending, Row, Section, Segmented, Stats, Status, T, toneOf, type Option } from '@/components/ui';
import { isStaff, useAuth } from '@/lib/auth';
import { capitalize, date, floorLabel, money, num, pct } from '@/lib/format';
import { byFinancialYear, type Scope } from '@/lib/pnl';
import { useApi } from '@/lib/store';
import type { Item, ProjectDetail } from '@/lib/types';

type Tab = 'overview' | 'units' | 'documents';

/** One project: the shareholder's profit from it, its units and its paperwork. */
export default function ProjectScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const staff = isStaff(user);
  const scope: Scope = staff ? 'whole' : 'mine';
  const state = useApi<ProjectDetail>(`/projects/${id}`);
  const [tab, setTab] = useState<Tab>('overview');
  // Leases ending within 90 days get a mention in the unit list.
  const [soon] = useState(() => new Date(Date.now() + 90 * 86_400_000).toISOString().slice(0, 10));

  if (!state.data) return <Page><Pending state={state} /></Page>;
  const p = state.data;
  const income = staff ? p.pnl.income : p.pnl.my_income ?? 0;
  const expense = staff ? p.pnl.expense : p.pnl.my_expense ?? 0;
  const net = income - expense;
  const invested = staff ? p.total_investment : p.invested_amount ?? 0;

  const tabs: Option<Tab>[] = [
    { key: 'overview', label: 'Overview' },
    { key: 'units', label: `Units (${p.items.length})` },
    { key: 'documents', label: `Documents (${p.documents.length})` },
  ];

  return (
    <Page title={p.name} subtitle={p.location} state={state} cover={<ProjectCover project={p} />}>
      <Headline label={staff ? 'Net profit to date' : 'Your net profit to date'} value={money(net)} tone={net < 0 ? 'neg' : undefined}
        note={staff ? undefined : <T v="small" dim={2}>Whole project {money(p.pnl.net)}</T>} />
      <Stats items={staff ? [
        { label: 'Investment', value: money(invested, { compact: true }) },
        { label: 'Units rented', value: `${p.rented_count} of ${p.item_count}` },
        { label: 'Shares allotted', value: pct(p.allocated_percent) },
      ] : [
        { label: 'Your share', value: pct(p.share_percent) },
        { label: 'Invested', value: money(invested, { compact: true }) },
        { label: 'Units rented', value: `${p.rented_count} of ${p.item_count}` },
      ]} />

      <View style={{ marginTop: 24 }}>
        <Segmented options={tabs} value={tab} onChange={setTab} />
      </View>

      {tab === 'overview' && (
        <>
          <Section title="Profit by year">
            <View style={{ marginTop: 6 }}>
              <NetChart data={byFinancialYear(p.pnl.monthly, scope)} />
            </View>
          </Section>

          <Section title={staff ? 'Statement' : 'Your statement'}>
            <Line label="Income" value={money(income)} />
            <Line label="Expenses" value={money(expense)} />
            <Divider style={{ marginTop: 4 }} />
            <Line bold label={net < 0 ? 'Net loss' : 'Net profit'} value={money(net)} tone={toneOf(net)} />
            {invested > 0 ? <Line label="Return on investment" value={`${num((net / invested) * 100, 1)}%`} /> : null}
            {p.pnl.deposits_held ? <Line label="Tenant deposits held" note="not profit" value={money(p.pnl.deposits_held)} /> : null}
          </Section>

          {staff ? (
            p.shareholders.length > 0 && (
              <Section title="Shareholders">
                {p.shareholders.map((s, i) => (
                  <Row key={s.id} last={i === p.shareholders.length - 1} title={s.name}
                    subtitle={`${pct(s.share_percent)}  ·  ${money(s.invested_amount, { compact: true })} invested`}
                    value={money(s.earned)} valueTone={toneOf(s.earned)} />
                ))}
              </Section>
            )
          ) : p.share_history.length > 1 && (
            // Shown only when the share has changed; otherwise the figure above says it all.
            <Section title="Your share over time">
              {p.share_history.map((h, i) => (
                <Row key={h.id} last={i === p.share_history.length - 1} // The first entry carries a placeholder date far in the past.
                  title={h.effective_from < '1950' ? 'At the start' : `From ${date(h.effective_from)}`} value={pct(h.share_percent)} />
              ))}
            </Section>
          )}

          <Section>
            <Row title="Transactions" onPress={() => router.push({ pathname: '/ledger/[id]', params: { id: String(p.id) } })} />
            <Row title="Feedback" last onPress={() => router.push({ pathname: '/feedback', params: { project_id: String(p.id), title: p.name } })} />
          </Section>
        </>
      )}

      {tab === 'units' && (
        <View style={{ marginTop: 8 }}>
          {p.items.length === 0 ? <Empty title="No units yet" /> : p.items.map((u, i) => (
            <UnitRow key={u.id} unit={u} soon={soon} last={i === p.items.length - 1}
              onPress={() => router.push({ pathname: '/unit/[id]', params: { id: String(u.id) } })} />
          ))}
        </View>
      )}

      {tab === 'documents' && (
        <View style={{ marginTop: 8 }}>
          <DocumentList docs={p.documents} />
        </View>
      )}
    </Page>
  );
}

function UnitRow({ unit: u, soon, last, onPress }: { unit: Item; soon: string; last: boolean; onPress: () => void }) {
  const rented = u.status === 'rented';
  const who = u.business_name || u.tenant_name;
  // A lease is only worth a mention here when it is about to run out.
  const ending = rented && u.contract_end && u.contract_end.slice(0, 10) <= soon ? `Lease ends ${date(u.contract_end)}` : null;
  const subtitle = [floorLabel(u.floor), rented ? who : null, ending].filter(Boolean).join('  ·  ');
  return (
    <Row last={last} title={u.name} subtitle={subtitle || null} onPress={onPress}
      value={rented ? money(u.monthly_rent ?? u.expected_rent) : undefined} valueNote={rented ? 'a month' : undefined}
      accessory={rented ? undefined : <Status label={capitalize(u.status)} tone="warn" />} />
  );
}
