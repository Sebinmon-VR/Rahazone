import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Avatar, CoverPage, Figure, IconButton, Progress } from '@/components/blocks';
import { DocumentList } from '@/components/lists';
import { tenancyPicture } from '@/components/profile';
import { ReceiptRow, RentMonthRow } from '@/components/rent';
import { Button, Chips, Empty, Line, Page, Pending, Section, T } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useBranding } from '@/lib/branding';
import { date, floorLabel, money } from '@/lib/format';
import { leaseSpan } from '@/lib/lease';
import { useApi } from '@/lib/store';
import type { TenantHome } from '@/lib/types';

/** A tenant's home: their unit, what rent is due, a way to pay it, and the details of their lease. */
export default function TenantHomeScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const branding = useBranding();
  const state = useApi<TenantHome>('/tenant/home');
  const [picked, setPicked] = useState<number | null>(null);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const firstName = (user?.name ?? '').trim().split(/\s+/)[0] || 'Home';
  const account = (
    <Pressable onPress={() => router.push('/account')} hitSlop={8} accessibilityRole="button" accessibilityLabel="Profile">
      <Avatar name={user?.name ?? ''} size={50} />
    </Pressable>
  );
  const frame = { tab: true, overline: greeting, title: firstName, right: account };

  if (!state.data) return <Page {...frame}><Pending state={state} /></Page>;
  const { tenancies } = state.data;
  if (tenancies.length === 0) {
    return <Page {...frame} state={state}><Empty title="No unit is attached to this login yet" hint="Please ask the office to connect your tenancy." /></Page>;
  }

  const t = tenancies.find(x => x.id === picked) ?? tenancies[0];
  const owed = Math.max(0, t.due.balance);
  const next = t.due.next_due;
  const active = t.status === 'active';
  const lease = leaseSpan(t);
  const where = [t.unit.name, t.project.name, t.project.location, floorLabel(t.unit.floor)].filter(Boolean).join('  ·  ');
  const picture = tenancyPicture(t, branding);
  const canPay = active && (owed > 0 || !!next);
  const toPay = () => router.push({ pathname: '/tenant-pay', params: { id: String(t.id) } });
  const toStatement = () => router.push({ pathname: '/tenant-payments', params: { id: String(t.id) } });
  const toMessage = () => router.push({ pathname: '/feedback', params: { item_id: String(t.unit.id), project_id: String(t.project.id), title: t.unit.name } });

  return (
    <CoverPage source={picture} overline={greeting} title={firstName} subtitle={where} right={account} state={state}>
      {tenancies.length > 1 ? (
        <View style={{ marginTop: 16 }}>
          <Chips options={tenancies.map(x => ({ key: x.id, label: x.unit.name }))} value={t.id} onChange={setPicked} />
        </View>
      ) : null}

      <View style={{ marginTop: 28 }}>
        <Figure label={!active ? 'Lease ended' : owed > 0 ? 'Rent due' : 'Rent'} value={owed > 0 ? money(owed) : 'Paid up'}>
          {owed > 0 ? [t.due.overdue_since ? `Since ${date(t.due.overdue_since)}` : null, next ? `Next rent ${money(next.amount)} on ${date(next.date)}` : null].filter(Boolean).join('  ·  ')
            : t.due.balance < 0 ? `${money(-t.due.balance)} paid ahead`
              : next ? `Next rent ${money(next.amount)} on ${date(next.date)}` : 'Nothing more is due on this lease'}
        </Figure>
      </View>

      {/* The one thing most people come for, with the statement and a message to the office beside it. */}
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 20 }}>
        {canPay
          ? <Button title={owed > 0 ? 'Pay now' : 'Pay in advance'} onPress={toPay} style={{ flex: 1 }} />
          : <Button title="Rent statement" kind="plain" onPress={toStatement} style={{ flex: 1 }} />}
        {canPay ? <IconButton icon="receipt-outline" label="Rent statement" onPress={toStatement} /> : null}
        <IconButton icon="chatbubble-outline" label="Message the office" onPress={toMessage} />
      </View>

      <Section title="Lease">
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 12, marginBottom: 12 }}>
          <T v="body" style={{ flex: 1, fontWeight: '500' }}>{lease.left}</T>
          <T v="small" dim={3}>{date(t.start_date)} – {date(t.end_date)}</T>
        </View>
        <Progress value={lease.part} tone={lease.days < 60 ? 'warn' : undefined} />
        <View style={{ marginTop: 8 }}>
          <Line label="Rent a month" value={money(t.monthly_rent)} />
          <Line label="Due each month" value={`Day ${t.payment_day}`} />
          <Line label="Deposit held" value={money(t.deposit)} />
        </View>
      </Section>

      <Section title="Rent by month" action="See all" onAction={toStatement}>
        {t.due.months.length === 0 ? <Empty title="No rent has fallen due yet" />
          : t.due.months.slice(0, 4).map((m, i, list) => <RentMonthRow key={m.month} month={m} last={i === list.length - 1} />)}
      </Section>

      <Section title="Payments received" action={t.payments.length > 4 ? 'See all' : undefined} onAction={toStatement}>
        {t.payments.length === 0 ? <Empty title="No payments recorded yet" hint="A payment shows here once the office has recorded it." />
          : t.payments.slice(0, 4).map((r, i, list) => <ReceiptRow key={r.id} receipt={r} last={i === list.length - 1} />)}
      </Section>

      {t.documents.length > 0 && (
        <Section title="Documents">
          <DocumentList docs={t.documents} />
        </Section>
      )}
    </CoverPage>
  );
}
