import { useRouter } from 'expo-router';

import { Empty, Headline, Page, Pending, Row, Section, Stats, toneOf } from '@/components/ui';
import { isStaff, useAuth } from '@/lib/auth';
import { date, money, pct } from '@/lib/format';
import { useApis } from '@/lib/store';
import type { Distribution, DistributionSummary, Project } from '@/lib/types';

/** Profit earned, what has actually been paid out, and the balance still owed. */
export default function Payouts() {
  const { user } = useAuth();
  const router = useRouter();
  const staff = isStaff(user);
  const state = useApis<[DistributionSummary[], Distribution[], Project[]]>(['/distributions/summary', '/distributions', '/projects']);

  if (!state.data) return <Page tab title="Payouts"><Pending state={state} /></Page>;
  const [summary, payments, projects] = state.data;
  const total = summary.reduce((a, s) => ({ earned: a.earned + s.earned, paid: a.paid + s.paid, balance: a.balance + s.balance }), { earned: 0, paid: 0, balance: 0 });
  const mine = staff ? null : summary[0];
  const projectName = (id: number) => projects.find(p => p.id === id)?.name ?? `Project ${id}`;

  return (
    <Page tab title="Payouts" state={state}>
      <Headline label={staff ? 'Owed to shareholders' : total.balance < 0 ? 'Paid ahead of profit' : 'Owed to you'}
        value={money(Math.abs(total.balance))} tone={total.balance < 0 ? 'warn' : undefined} />
      <Stats items={[
        { label: 'Profit earned', value: money(total.earned), tone: total.earned < 0 ? 'neg' : undefined },
        { label: staff ? 'Paid out' : 'Paid to you', value: money(total.paid) },
      ]} />

      {staff ? (
        <Section title="By shareholder">
          {summary.length === 0 ? <Empty title="No shareholders yet" /> : summary.map((s, i) => (
            <Row key={s.user_id} last={i === summary.length - 1} title={s.name}
              subtitle={`Earned ${money(s.earned)}  ·  Paid ${money(s.paid)}`} value={money(s.balance)} valueTone={toneOf(s.balance)} />
          ))}
        </Section>
      ) : (
        <Section title="Earned by project">
          {!mine || mine.projects.length === 0 ? <Empty title="No shares yet" /> : mine.projects.map((p, i) => (
            <Row key={p.project_id} last={i === mine.projects.length - 1} title={projectName(p.project_id)}
              subtitle={p.share_percent > 0 ? `${pct(p.share_percent)} share` : 'Share no longer held'}
              value={money(p.earned)} valueTone={toneOf(p.earned)}
              onPress={projects.some(x => x.id === p.project_id) ? () => router.push({ pathname: '/project/[id]', params: { id: String(p.project_id) } }) : undefined} />
          ))}
        </Section>
      )}

      <Section title="Payments">
        {payments.length === 0 ? <Empty title="No payments yet" /> : payments.map((d, i) => (
          <Row key={d.id} last={i === payments.length - 1} title={date(d.date)}
            subtitle={[staff ? d.user_name : null, d.project_name, d.mode, d.notes].filter(Boolean).join('  ·  ') || null}
            value={money(d.amount)} />
        ))}
      </Section>
    </Page>
  );
}
