import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { IconBox, type TabItem } from '@/components/blocks';
import { DocumentList } from '@/components/lists';
import { ProfileFrame, TenancyDocuments, TenancyLease, TenancyRent, tenancyFigures, tenancyPicture } from '@/components/profile';
import { ProjectThumb } from '@/components/ProjectImage';
import { Button, Chips, Empty, Line, Pending, Row, Section, T, toneOf, type IconName } from '@/components/ui';
import { isStaff, useAuth } from '@/lib/auth';
import { useBranding } from '@/lib/branding';
import { APP_VERSION } from '@/lib/config';
import { date, money, num, pct } from '@/lib/format';
import { useApi, useApis } from '@/lib/store';
import { appPicture } from '@/lib/templates';
import type { Distribution, DistributionSummary, Portfolio, ProjectDetail, Role, TenantHome, User } from '@/lib/types';

const ROLES: Record<Role, string> = { user: 'Shareholder', admin: 'Administrator', accountant: 'Accountant', tenant: 'Tenant' };

/**
 * Everyone's profile: who they are, and everything the office holds about them in one place.
 * A tenant sees their rent, lease and papers; a shareholder their shares, payouts and papers.
 */
export default function Profile() {
  const { user } = useAuth();
  if (!user) return null;
  return user.role === 'tenant' ? <TenantProfile user={user} /> : <HolderProfile user={user} />;
}

// ----- What every role has: their sign-in -----

function AccountTab({ user }: { user: User }) {
  const { logout } = useAuth();
  const router = useRouter();
  const branding = useBranding();
  const [leaving, setLeaving] = useState(false);
  const link = (icon: IconName, title: string, subtitle: string, onPress: () => void, last = false) =>
    <Row title={title} subtitle={subtitle} leading={<IconBox icon={icon} />} onPress={onPress} last={last} />;
  return (
    <View>
      <Section title="Details">
        <Line label="Name" value={user.name} />
        <Line label="Email" value={user.email} />
        <Line label="Phone" value={user.phone || '–'} />
        <Line label="Signed in as" value={ROLES[user.role]} />
        <T v="small" dim={3} style={{ marginTop: 6 }}>To change these, ask the Rahazone office.</T>
      </Section>
      <Section title="Security">
        {link('lock-closed-outline', 'Change password', 'At least 6 characters', () => router.push('/change-password'), true)}
      </Section>
      <Button title="Sign out" kind="plain" loading={leaving} style={{ marginTop: 32 }}
        onPress={async () => { setLeaving(true); await logout(); /* also wipes the figures saved on this phone */ }} />
      <T v="small" dim={3} style={{ marginTop: 16, textAlign: 'center' }}>{branding?.company_name ?? 'Rahazone'}  ·  Version {APP_VERSION}</T>
    </View>
  );
}

// ----- Tenant -----

type TenantTab = 'rent' | 'lease' | 'documents' | 'account';
const TENANT_TABS: TabItem<TenantTab>[] = [
  { key: 'rent', label: 'Rent' }, { key: 'lease', label: 'Lease' }, { key: 'documents', label: 'Documents' }, { key: 'account', label: 'Account' },
];

function TenantProfile({ user }: { user: User }) {
  const router = useRouter();
  const branding = useBranding();
  const state = useApi<TenantHome>('/tenant/home');
  const [tab, setTab] = useState<TenantTab>('rent');
  const [picked, setPicked] = useState<number | null>(null);

  const tenancies = state.data?.tenancies ?? [];
  const t = tenancies.find(x => x.id === picked) ?? tenancies[0];

  return (
    <ProfileFrame name={user.name} caption={`${user.email}  ·  ${ROLES[user.role]}`} tabs={TENANT_TABS} tab={tab} onTab={setTab} state={state}
      cover={t ? tenancyPicture(t, branding) : appPicture(branding)}
      figures={t ? tenancyFigures(t) : []}
      about={t ? `Tenant of ${t.unit.name}, ${t.project.name}, since ${date(t.start_date)}.` : null}
      action={t && t.status === 'active' ? { title: 'Pay rent', onPress: () => router.push({ pathname: '/tenant-pay', params: { id: String(t.id) } }) } : null}
      onMessage={t ? () => router.push({ pathname: '/feedback', params: { item_id: String(t.unit.id), project_id: String(t.project.id), title: t.unit.name } }) : null}>
      {tab === 'account' ? <AccountTab user={user} />
        : !state.data ? <View style={{ paddingTop: 12 }}><Pending state={state} /></View>
          : !t ? <Empty title="No unit is attached to this login yet" hint="Please ask the office to connect your tenancy." />
            : (
              <View>
                {tenancies.length > 1 ? (
                  <View style={{ marginTop: 12 }}>
                    <Chips options={tenancies.map(x => ({ key: x.id, label: x.unit.name }))} value={t.id} onChange={setPicked} />
                  </View>
                ) : null}
                {tab === 'rent' ? <TenancyRent t={t} /> : null}
                {tab === 'lease' ? <TenancyLease t={t} /> : null}
                {tab === 'documents' ? <TenancyDocuments t={t} hint="Your lease papers appear here once the office adds them." /> : null}
              </View>
            )}
    </ProfileFrame>
  );
}

// ----- Shareholder, accountant, administrator -----

type HolderTab = 'shares' | 'payouts' | 'documents' | 'account';

function HolderProfile({ user }: { user: User }) {
  const router = useRouter();
  const branding = useBranding();
  const staff = isStaff(user); // admins and accountants see the whole portfolio
  const [tab, setTab] = useState<HolderTab>('shares');
  const state = useApis<[Portfolio, DistributionSummary[], Distribution[]]>(['/projects/portfolio', '/distributions/summary', '/distributions']);
  const projects = state.data?.[0].projects ?? [];
  // A project's papers come with its details: asked for only once the Documents tab is opened.
  const papers = useApis<ProjectDetail[]>(tab === 'documents' && state.data ? projects.map(p => `/projects/${p.id}`) : null);

  const tabs: TabItem<HolderTab>[] = [
    { key: 'shares', label: staff ? 'Projects' : 'Shares' }, { key: 'payouts', label: 'Payouts' },
    { key: 'documents', label: 'Documents' }, { key: 'account', label: 'Account' },
  ];
  const totals = state.data?.[0].totals;
  const summary = state.data?.[1] ?? [];
  const payments = state.data?.[2] ?? [];
  const paid = summary.reduce((a, s) => a + s.paid, 0);
  const earned = summary.reduce((a, s) => a + s.earned, 0);
  const balance = summary.reduce((a, s) => a + s.balance, 0);

  return (
    <ProfileFrame name={user.name} caption={`${user.email}  ·  ${ROLES[user.role]}`} tabs={tabs} tab={tab} onTab={setTab} state={state} cover={appPicture(branding)}
      figures={totals ? [
        { value: String(projects.length), label: projects.length === 1 ? 'project' : 'projects' },
        { value: money(totals.net, { compact: true }), label: staff ? 'net profit' : 'your profit' },
      ] : []}
      about={staff ? `${ROLES[user.role]} of the Rahazone portfolio.`
        : projects.length > 0 ? `Shareholder in ${projects.map(p => p.name).join(' and ')}.` : 'Shareholder with Rahazone.'}
      action={{ title: 'Statement', onPress: () => router.navigate('/pnl') }}
      onMessage={() => router.push('/feedback')}>
      {tab === 'account' ? <AccountTab user={user} />
        : !state.data || !totals ? <View style={{ paddingTop: 12 }}><Pending state={state} /></View>
          : tab === 'shares' ? (
            <View>
              <View style={{ marginTop: 8 }}>
                <Line label={staff ? 'Invested, all projects' : 'You invested'} value={money(totals.invested)} />
                <Line label={staff ? 'Net profit to date' : 'Your net profit to date'} value={money(totals.net)} tone={toneOf(totals.net)} />
                <Line bold label="Return" value={totals.invested > 0 ? `${num((totals.net / totals.invested) * 100, 1)}%` : '–'} />
              </View>
              <Section title={staff ? 'Projects' : 'Your shares'}>
                {projects.length === 0 ? <Empty title="No projects yet" hint="A share has not been assigned to you yet." /> : projects.map((p, i) => {
                  const net = staff ? p.net : p.my_net ?? 0;
                  return (
                    <Row key={p.id} last={i === projects.length - 1} title={p.name} leading={<ProjectThumb project={p} size={44} />}
                      subtitle={staff ? `${p.rented_count} of ${p.item_count} units rented`
                        : `${pct(p.share_percent)} share  ·  ${money(p.invested_amount ?? 0, { compact: true })} invested`}
                      value={money(net)} valueTone={toneOf(net)}
                      onPress={() => router.push({ pathname: '/project/[id]', params: { id: String(p.id) } })} />
                  );
                })}
              </Section>
            </View>
          ) : tab === 'payouts' ? (
            <View>
              <View style={{ marginTop: 8 }}>
                <Line label="Profit earned" value={money(earned)} tone={earned < 0 ? 'neg' : undefined} />
                <Line label={staff ? 'Paid out' : 'Paid to you'} value={money(paid)} />
                <Line bold label={staff ? 'Still owed to shareholders' : balance < 0 ? 'Paid ahead of profit' : 'Still owed to you'} value={money(Math.abs(balance))} />
              </View>
              <Section title="Payments" action={payments.length > 6 ? 'See all' : undefined} onAction={() => router.navigate('/payouts')}>
                {payments.length === 0 ? <Empty title="No payments yet" /> : payments.slice(0, 6).map((d, i, list) => (
                  <Row key={d.id} last={i === list.length - 1} title={date(d.date)}
                    subtitle={[staff ? d.user_name : null, d.project_name, d.mode, d.notes].filter(Boolean).join('  ·  ') || null}
                    value={money(d.amount)} />
                ))}
              </Section>
            </View>
          ) : !papers.data ? <View style={{ paddingTop: 12 }}><Pending state={papers} /></View>
            : papers.data.every(p => p.documents.length === 0) ? <Empty title="No documents yet" hint="Papers the office adds to your projects appear here." />
              : (
                <View>
                  {papers.data.filter(p => p.documents.length > 0).map(p => (
                    <Section key={p.id} title={p.name}>
                      <DocumentList docs={p.documents} />
                    </Section>
                  ))}
                </View>
              )}
    </ProfileFrame>
  );
}
