import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Figure, IconBox, Notice } from '@/components/blocks';
import { Button, Divider, Empty, Line, Page, Pending, Row, Section, T, type IconName, type Tone } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { date, money, monthLabel } from '@/lib/format';
import { invalidate, useApi } from '@/lib/store';
import { useColors } from '@/lib/theme';
import type { TenantHome } from '@/lib/types';

type Choice = 'due' | 'ahead';

/** "2026-12" as "Dec 2026". */
const monthName = (ym: string) => `${monthLabel(ym)} ${ym.slice(0, 4)}`;

/** The ways to pay that the payment page offers. */
const METHODS: { icon: IconName; title: string; text: string }[] = [
  { icon: 'phone-portrait-outline', title: 'UPI', text: 'Google Pay, PhonePe, Paytm or any UPI app' },
  { icon: 'card-outline', title: 'Card', text: 'Debit or credit card' },
  { icon: 'business-outline', title: 'Net banking', text: 'Straight from your bank account' },
];

/** Paying rent: what is owed, how much to pay now, and on to the payment page. */
export default function TenantPay() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const c = useColors();
  const state = useApi<TenantHome>('/tenant/home');
  const [choice, setChoice] = useState<Choice | null>(null);
  const [paying, setPaying] = useState(false);
  const [paid, setPaid] = useState<number | null>(null);
  const [notice, setNotice] = useState<{ title: string; text: string; tone?: Tone } | null>(null);

  if (!state.data) return <Page title="Pay rent"><Pending state={state} /></Page>;
  const t = state.data.tenancies.find(x => String(x.id) === id) ?? state.data.tenancies[0];
  if (!t) return <Page title="Pay rent" state={state}><Empty title="No tenancy found" /></Page>;

  if (paid !== null) {
    return (
      <Page title="Payment received">
        <Ionicons name="checkmark-circle" size={36} color={c.pos} style={{ marginTop: 12, marginBottom: 16 }} />
        <Figure label="Paid" value={money(paid)}>Thank you. Your rent for {t.unit.name} has been recorded.</Figure>
        <Button title="Done" onPress={() => router.back()} style={{ marginTop: 28 }} />
      </Page>
    );
  }

  const owed = Math.max(0, t.due.balance);
  const rent = t.monthly_rent;
  const next = t.due.next_due;
  const unpaid = t.due.months.filter(m => m.status === 'due' || m.status === 'part').reverse();
  const unpaidLabel = unpaid.length === 0 ? 'Rent from before'
    : unpaid.length <= 2 ? unpaid.map(m => monthName(m.month)).join(' and ')
      : `${unpaid.length} months, from ${monthName(unpaid[0].month)}`;
  const nextLabel = next ? `the rent due ${date(next.date)}` : 'one more month';
  const options: { key: Choice; title: string; text: string; amount: number }[] = owed > 0
    ? [
      { key: 'due', title: 'What is due now', text: unpaidLabel, amount: owed },
      { key: 'ahead', title: 'Due now and next month', text: `Also covers ${nextLabel}`, amount: owed + rent },
    ]
    : [{ key: 'ahead', title: 'Next rent in advance', text: next ? `Due ${date(next.date)}` : 'One month of rent', amount: rent }];
  const pick = options.find(o => o.key === choice) ?? options[0];

  const pay = async () => {
    setNotice(null);
    if (!state.data?.pay_enabled) {
      setNotice({
        title: 'Online payment opens soon',
        text: 'The office is still switching it on. Until then please pay at the office: your payment will show in the app once it is recorded.',
      });
      return;
    }
    setPaying(true);
    try {
      const started = await api<{ id: number; url: string; amount: number }>(`/tenant/contracts/${t.id}/pay`, { body: { amount: pick.amount } });
      await WebBrowser.openBrowserAsync(started.url); // comes back when the tenant closes the payment page
      const result = await api<{ status: string }>(`/tenant/payments/${started.id}/refresh`, { method: 'POST' });
      await invalidate(path => path.startsWith('/tenant'));
      if (result.status === 'paid') setPaid(started.amount);
      else setNotice({ title: 'No payment received yet', text: 'If money left your account, it will show in the app shortly. Otherwise you can try again.' });
    } catch (e) {
      setNotice({ title: 'The payment could not be started', text: errorMessage(e), tone: 'neg' });
    } finally {
      setPaying(false);
    }
  };

  return (
    <Page title="Pay rent" subtitle={`${t.unit.name}  ·  ${t.project.name}`} state={state}>
      <View style={{ marginTop: 12 }}>
        <Figure label="You are paying" value={money(pick.amount)}>{pick.title}  ·  {pick.text}</Figure>
      </View>

      <Section title="Amount">
        <View accessibilityRole="radiogroup">
          {options.map((o, i) => {
            const on = o.key === pick.key;
            return (
              <View key={o.key}>
                <Pressable onPress={() => { setChoice(o.key); setNotice(null); }} accessibilityRole="radio" accessibilityState={{ selected: on }}
                  style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14, opacity: pressed ? 0.55 : 1 })}>
                  <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={22} color={on ? c.ink : c.ink3} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <T v="body" style={{ fontWeight: on ? '600' : '500' }}>{o.title}</T>
                    <T v="small" dim={3} numberOfLines={2}>{o.text}</T>
                  </View>
                  <T v="num" dim={on ? 1 : 2} style={{ fontWeight: on ? '600' : '400' }}>{money(o.amount)}</T>
                </Pressable>
                {i === options.length - 1 ? null : <Divider />}
              </View>
            );
          })}
        </View>
      </Section>

      <Section title="Rent account">
        <Line label="Rent a month" value={money(rent)} />
        {t.due.opening_due > 0 ? <Line label="Owed from before" value={money(t.due.opening_due)} /> : null}
        <Line label={t.due.balance < 0 ? 'Paid ahead' : 'Due today'} value={money(Math.abs(t.due.balance))} tone={owed > 0 ? 'neg' : undefined} />
        <Line bold label="Paying now" value={money(pick.amount)} />
      </Section>

      <Section title="Ways to pay">
        {METHODS.map((m, i) => (
          <Row key={m.title} last={i === METHODS.length - 1} leading={<IconBox icon={m.icon} />} title={m.title} subtitle={m.text} />
        ))}
        <T v="small" dim={3} style={{ marginTop: 8 }}>You choose one on the payment page.</T>
      </Section>

      {notice ? <View style={{ marginTop: 24 }}><Notice {...notice} /></View> : null}

      <Button title={`Pay ${money(pick.amount)}`} onPress={pay} loading={paying} style={{ marginTop: 24 }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 14 }}>
        <Ionicons name="lock-closed-outline" size={14} color={c.ink3} />
        <T v="small" dim={3} style={{ flex: 1 }}>Paid on Razorpay’s secure page. Rahazone never sees your card or UPI details.</T>
      </View>
    </Page>
  );
}
