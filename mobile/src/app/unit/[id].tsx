import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { DocumentList, TransactionRow } from '@/components/lists';
import { Button, Empty, Headline, Line, Page, Pending, Row, Section, Stats, T } from '@/components/ui';
import { capitalize, date, floorLabel, money, num } from '@/lib/format';
import { useApi } from '@/lib/store';
import type { ItemDetail } from '@/lib/types';

const FIRST = 15;

/** One shop, flat or other unit: who rents it, what it has brought in, and its paperwork. */
export default function UnitScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const state = useApi<ItemDetail>(`/items/${id}`);
  const [all, setAll] = useState(false);

  if (!state.data) return <Page><Pending state={state} /></Page>;
  const u = state.data;
  const current = u.contracts.find(c => c.status === 'active');
  const earlier = u.contracts.filter(c => c !== current);
  const documents = [...(current?.documents ?? []), ...u.documents];
  const shown = all ? u.transactions : u.transactions.slice(0, FIRST);
  const place = [u.project.name, floorLabel(u.floor), u.area_sqft ? `${num(u.area_sqft)} sq ft` : null].filter(Boolean).join('  ·  ');

  return (
    <Page title={u.name} subtitle={place} state={state}>
      {/* Unit figures are for the whole unit; the shareholder's portion is worked out per project. */}
      <Headline label="Net income, whole unit" value={money(u.net)} tone={u.net < 0 ? 'neg' : undefined}
        note={<T v="small" dim={2}>Income {money(u.income)}  ·  Expenses {money(u.expense)}</T>} />
      <Stats items={[
        current
          ? { label: 'Rent a month', value: money(current.monthly_rent) }
          : { label: 'Expected rent', value: money(u.expected_rent) },
        { label: 'Status', value: capitalize(u.status), tone: u.status === 'rented' ? undefined : 'warn' },
        { label: 'Deposit held', value: money(u.deposits_held, { compact: true }) },
      ]} />

      <Section title="Tenancy">
        {current ? (
          <>
            <Line label="Tenant" value={current.business_name || current.tenant_name} />
            {current.business_name ? <Line label="Contact" value={current.tenant_name} /> : null}
            <Line label="Lease" value={`${date(current.start_date)} – ${date(current.end_date)}`} />
            <Line label="Rent due" value={`Day ${current.payment_day} of the month`} />
            <Line label="Deposit" value={money(current.deposit)} />
            <View style={{ marginTop: 4 }}>
              <Row title="Tenant profile" subtitle="Rent account, lease and papers" last
                onPress={() => router.push({ pathname: '/tenancy/[id]', params: { id: String(current.id) } })} />
            </View>
          </>
        ) : <Empty title="No tenant at the moment" />}
        {u.notes ? <T v="small" dim={2} style={{ marginTop: 8 }}>{u.notes}</T> : null}
      </Section>

      {earlier.length > 0 && (
        <Section title="Earlier tenancies">
          {earlier.map((c, i) => (
            <Row key={c.id} last={i === earlier.length - 1} title={c.business_name || c.tenant_name}
              subtitle={`${date(c.start_date)} – ${date(c.end_date)}`} value={money(c.monthly_rent)} valueNote="a month"
              onPress={() => router.push({ pathname: '/tenancy/[id]', params: { id: String(c.id) } })} />
          ))}
        </Section>
      )}

      <Section title="Transactions">
        {u.transactions.length === 0 ? <Empty title="No transactions yet" /> : shown.map((t, i) => (
          <TransactionRow key={t.id} tx={t} showUnit={false} last={i === shown.length - 1} />
        ))}
        {!all && u.transactions.length > FIRST ? (
          <Button kind="plain" title={`Show all ${u.transactions.length}`} onPress={() => setAll(true)} style={{ marginTop: 12 }} />
        ) : null}
      </Section>

      {documents.length > 0 && (
        <Section title="Documents">
          <DocumentList docs={documents} />
        </Section>
      )}

      <Section>
        <Row title="Feedback about this unit" last
          onPress={() => router.push({ pathname: '/feedback', params: { item_id: String(u.id), project_id: String(u.project_id), title: u.name } })} />
      </Section>
    </Page>
  );
}
