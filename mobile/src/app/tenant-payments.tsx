import { useLocalSearchParams } from 'expo-router';

import { ReceiptRow, RentMonthRow } from '@/components/rent';
import { Empty, Line, Page, Pending, Section } from '@/components/ui';
import { money } from '@/lib/format';
import { useApi } from '@/lib/store';
import type { TenantHome } from '@/lib/types';

/** The full record for one tenancy: every month's rent and every payment the office has received. */
export default function TenantPayments() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const state = useApi<TenantHome>('/tenant/home');

  if (!state.data) return <Page title="Rent and payments"><Pending state={state} /></Page>;
  const t = state.data.tenancies.find(x => String(x.id) === id) ?? state.data.tenancies[0];
  if (!t) return <Page title="Rent and payments" state={state}><Empty title="No tenancy found" /></Page>;
  const { due } = t;

  return (
    <Page title="Rent and payments" subtitle={t.unit.name} state={state}>
      <Line label="Rent charged" value={money(due.charged)} />
      {due.opening_due > 0 ? <Line label="Owed from before" value={money(due.opening_due)} /> : null}
      <Line label="Rent received" value={money(due.paid)} />
      <Line bold label={due.balance < 0 ? 'Paid ahead' : 'Still to pay'} value={money(Math.abs(due.balance))} tone={due.balance > 0 ? 'neg' : undefined} />

      <Section title="Rent by month">
        {due.months.length === 0 ? <Empty title="No rent has fallen due yet" />
          : due.months.map((m, i) => <RentMonthRow key={m.month} month={m} last={i === due.months.length - 1} />)}
      </Section>

      <Section title="Payments received">
        {t.payments.length === 0 ? <Empty title="No payments recorded yet" />
          : t.payments.map((r, i) => <ReceiptRow key={r.id} receipt={r} last={i === t.payments.length - 1} />)}
      </Section>
    </Page>
  );
}
