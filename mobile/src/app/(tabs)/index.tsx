import { useRouter } from 'expo-router';
import { Pressable, View } from 'react-native';

import { NetChart } from '@/components/NetChart';
import { ProjectThumb } from '@/components/ProjectImage';
import { Avatar, CoverPage, Figure, IconButton } from '@/components/blocks';
import { Button, Empty, Page, Pending, Row, Section, Stats, T, toneOf } from '@/components/ui';
import { isStaff, useAuth } from '@/lib/auth';
import { useBranding } from '@/lib/branding';
import { currentFy, date, fyLabel, fyOf, money, num, pct } from '@/lib/format';
import { byFinancialYear } from '@/lib/pnl';
import { useApis } from '@/lib/store';
import { appPicture } from '@/lib/templates';
import type { Distribution, DistributionSummary, Portfolio } from '@/lib/types';

/** Where the shareholder stands: profit so far, what has been paid, and each project at a glance. */
export default function Overview() {
  const { user } = useAuth();
  const router = useRouter();
  const branding = useBranding();
  const staff = isStaff(user); // admins and accountants see the whole portfolio
  const state = useApis<[Portfolio, DistributionSummary[], Distribution[]]>(['/projects/portfolio', '/distributions/summary', '/distributions']);

  const account = (
    <Pressable onPress={() => router.push('/account')} hitSlop={8} accessibilityRole="button" accessibilityLabel="Profile">
      <Avatar name={user?.name ?? ''} size={50} />
    </Pressable>
  );

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const firstName = (user?.name ?? '').trim().split(/\s+/)[0] || 'Overview';

  if (!state.data) return <Page tab overline={greeting} title={firstName} right={account}><Pending state={state} /></Page>;
  const [portfolio, summary, payments] = state.data;
  const t = portfolio.totals;
  const paid = summary.reduce((a, s) => a + s.paid, 0);
  const owed = summary.reduce((a, s) => a + s.balance, 0);
  const fy = currentFy();
  const thisYear = portfolio.monthly.filter(m => fyOf(m.month) === fy).reduce((a, m) => a + m.net, 0);
  const lastPayment = payments[0];

  return (
    <CoverPage source={appPicture(branding)} overline={greeting} title={firstName} right={account} state={state}>
      <View style={{ marginTop: 28 }}>
        <Figure label={staff ? 'Net profit, all projects' : 'Your net profit to date'} value={money(t.net)} tone={t.net < 0 ? 'neg' : undefined}>
          <T v="smallStrong">{thisYear >= 0 ? '+' : ''}{money(thisYear)}</T> so far in {fyLabel(fy)}
        </Figure>
      </View>

      <Stats items={[
        { label: 'Invested', value: money(t.invested, { compact: true }) },
        { label: 'Return', value: t.invested > 0 ? `${num((t.net / t.invested) * 100, 1)}%` : '–' },
        { label: 'Units rented', value: `${t.rented} of ${t.items}` },
      ]} />

      <View style={{ flexDirection: 'row', gap: 10, marginTop: 20 }}>
        <Button title="View statement" onPress={() => router.navigate('/pnl')} style={{ flex: 1 }} />
        <IconButton icon="chatbubble-outline" label="Message the office" onPress={() => router.push('/feedback')} />
      </View>

      <Section title="Profit by year" action="Statement" onAction={() => router.navigate('/pnl')}>
        <View style={{ marginTop: 6 }}>
          <NetChart data={byFinancialYear(portfolio.monthly, 'whole')} />
        </View>
      </Section>

      <Section title="Payouts" action="All payouts" onAction={() => router.navigate('/payouts')}>
        <Row title={staff ? 'Paid out' : 'Paid to you'} value={money(paid)}
          subtitle={lastPayment ? `Last payment ${date(lastPayment.date)}` : 'No payments yet'} />
        <Row title={staff ? 'Still owed' : 'Still owed to you'} value={money(owed)} last />
      </Section>

      <Section title="Projects">
        {portfolio.projects.length === 0 ? <Empty title="No projects yet" hint="A share has not been assigned to you yet." /> : portfolio.projects.map((p, i) => {
          const net = staff ? p.net : p.my_net ?? 0;
          return (
            <Row key={p.id} last={i === portfolio.projects.length - 1} title={p.name} leading={<ProjectThumb project={p} size={44} />}
              subtitle={`${staff ? '' : `${pct(p.share_percent)} share  ·  `}${p.rented_count} of ${p.item_count} rented`}
              value={money(net)} valueTone={toneOf(net)}
              onPress={() => router.push({ pathname: '/project/[id]', params: { id: String(p.id) } })} />
          );
        })}
      </Section>
    </CoverPage>
  );
}
