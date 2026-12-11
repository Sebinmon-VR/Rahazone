import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import type { ReactNode } from 'react';
import { Pressable, RefreshControl, ScrollView, View, type ImageSourcePropType } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Cover, Credit, Facts, Logo, Notice, Progress, SquareAvatar, TabBar, type TabItem } from '@/components/blocks';
import { DocumentList } from '@/components/lists';
import { sourceOf } from '@/components/ProjectImage';
import { ReceiptRow, RentMonthRow } from '@/components/rent';
import { Empty, Line, Section, T } from '@/components/ui';
import { coverSource, type Branding } from '@/lib/branding';
import { date, floorLabel, money } from '@/lib/format';
import { leaseSpan } from '@/lib/lease';
import type { ApiState } from '@/lib/store';
import { templateFor } from '@/lib/templates';
import { GUTTER, useColors, useIsDark } from '@/lib/theme';
import type { Tenancy } from '@/lib/types';

/**
 * The pieces a profile page is made of: the frame every profile shares (picture, name, figures,
 * tabs) and the three views of a tenancy. A tenant's own profile and the owners' view of that
 * tenant are built from the same pieces, so they always show the same thing.
 */

export type ProfileFigure = { value: string; label: string };

type FrameProps<K extends string> = {
  name: string;
  /** The quiet line under the name, e.g. "name@example.com · Tenant" */
  caption: string;
  cover: ImageSourcePropType | null;
  /** Two or three figures under the name, e.g. "₹15,000 rent a month" */
  figures: ProfileFigure[];
  about: string | null;
  /** The main thing to do from here, and where the message button leads */
  action: { title: string; onPress: () => void } | null;
  onMessage: (() => void) | null;
  tabs: TabItem<K>[];
  tab: K;
  onTab: (k: K) => void;
  state: Pick<ApiState<unknown>, 'refreshing' | 'refresh'>;
  children: ReactNode;
};

export function ProfileFrame<K extends string>({ name, caption, cover, figures, about, action, onMessage, tabs, tab, onTab, state, children }: FrameProps<K>) {
  const c = useColors();
  const dark = useIsDark();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}
      refreshControl={<RefreshControl refreshing={state.refreshing} onRefresh={state.refresh} tintColor={c.ink3} colors={[c.ink]} />}>
      <StatusBar style={cover ? (dark ? 'light' : 'dark') : 'light'} />
      <Cover source={cover} height={236 + insets.top}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: insets.top + 10, paddingHorizontal: GUTTER }}>
          <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back"
            style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(14,23,38,0.55)', alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="chevron-back" size={20} color="#ffffff" />
          </Pressable>
          {cover ? null : <Logo size={22} />}
        </View>
      </Cover>

      <View style={{ width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: GUTTER, marginTop: -46 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
          <SquareAvatar name={name} />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingBottom: 2 }}>
            {onMessage ? (
              <Pressable onPress={onMessage} accessibilityRole="button" accessibilityLabel="Message the office"
                style={({ pressed }) => ({ width: 40, height: 40, borderRadius: 20, borderWidth: 1, borderColor: c.rule, backgroundColor: c.card, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
                <Ionicons name="mail-outline" size={19} color={c.ink} />
              </Pressable>
            ) : null}
            {action ? (
              <Pressable onPress={action.onPress} accessibilityRole="button"
                style={({ pressed }) => ({ height: 40, borderRadius: 20, paddingHorizontal: 20, backgroundColor: c.brand, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.8 : 1 })}>
                <T v="smallStrong" style={{ color: c.onBrand, fontSize: 14 }}>{action.title}</T>
              </Pressable>
            ) : null}
          </View>
        </View>

        <T v="title" numberOfLines={2} style={{ fontSize: 22, lineHeight: 28, marginTop: 12 }} accessibilityRole="header">{name}</T>
        <T v="small" dim={3} numberOfLines={1} style={{ marginTop: 1 }}>{caption}</T>

        {figures.length > 0 ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 18, rowGap: 4, marginTop: 14 }}>
            {figures.map(f => (
              <T key={f.label} v="body" dim={2}>
                <T v="strong" style={{ fontVariant: ['tabular-nums'] }}>{f.value}</T> {f.label}
              </T>
            ))}
          </View>
        ) : null}
        {about ? <T v="body" dim={2} style={{ marginTop: 10 }}>{about}</T> : null}

        <View style={{ marginTop: 18 }}>
          <TabBar tabs={tabs} value={tab} onChange={onTab} />
        </View>
        <View style={{ paddingTop: 8 }}>{children}</View>
        <Credit style={{ marginTop: 48 }} />
      </View>
    </ScrollView>
  );
}

// ----- A tenancy, in three views -----

/**
 * The picture for a tenancy: the unit's own photograph, else the building's, else the picture the
 * office chose for the app, else a stock photograph that stays the same for that unit.
 */
export function tenancyPicture(t: Pick<Tenancy, 'unit' | 'project'>, branding: Branding | null): ImageSourcePropType {
  const photo = t.unit.image_url ?? t.project.image_url;
  return photo ? sourceOf(photo) : coverSource(branding) ?? templateFor(t.unit.id);
}

/** The figures under a tenant's name. `tracked` is false while no rent account is being kept. */
export function tenancyFigures(t: Tenancy, tracked = true): ProfileFigure[] {
  const owed = Math.max(0, t.due.balance);
  const rent = { value: money(t.monthly_rent), label: 'rent a month' };
  if (!tracked) return [rent, { value: money(t.deposit), label: 'deposit held' }];
  return [rent, owed > 0 ? { value: money(owed), label: 'due now' } : { value: 'Paid up', label: 'to date' }];
}

/**
 * The rent account: what has been charged and received, each month, and each payment.
 * With `tracked` false nothing is shown as owed: only the rent and the payments on record.
 */
export function TenancyRent({ t, tracked = true }: { t: Tenancy; tracked?: boolean }) {
  const owed = Math.max(0, t.due.balance);
  if (!tracked) {
    return (
      <View>
        <View style={{ marginTop: 8 }}>
          <Line label="Rent a month" value={money(t.monthly_rent)} />
          <Line label="Due each month" value={`Day ${t.payment_day}`} />
        </View>
        <View style={{ marginTop: 16 }}>
          <Notice title="Rent is not being tracked for this tenant yet"
            text="Month-by-month dues start when the office gives the tenant an app login. Until then only the payments on record are listed." />
        </View>
        <Section title="Payments on record">
          {t.payments.length === 0 ? <Empty title="No payments recorded during this lease" />
            : t.payments.map((r, i) => <ReceiptRow key={r.id} receipt={r} last={i === t.payments.length - 1} />)}
        </Section>
      </View>
    );
  }
  return (
    <View>
      <View style={{ marginTop: 8 }}>
        <Line label="Rent a month" value={money(t.monthly_rent)} />
        <Line label="Rent charged so far" value={money(t.due.charged)} />
        <Line label="Rent received" value={money(t.due.paid)} />
        <Line bold label={t.due.balance < 0 ? 'Paid ahead' : 'Due now'} value={money(Math.abs(t.due.balance))} tone={owed > 0 ? 'neg' : undefined} />
      </View>
      <Section title="Rent by month">
        {t.due.months.length === 0 ? <Empty title="No rent has fallen due yet" />
          : t.due.months.map((m, i) => <RentMonthRow key={m.month} month={m} last={i === t.due.months.length - 1} />)}
      </Section>
      <Section title="Payments received">
        {t.payments.length === 0 ? <Empty title="No payments recorded yet" hint="A payment shows here once the office has recorded it." />
          : t.payments.map((r, i) => <ReceiptRow key={r.id} receipt={r} last={i === t.payments.length - 1} />)}
      </Section>
    </View>
  );
}

/** The lease: how long is left, its terms, and where the unit is. `contact` adds how to reach the tenant. */
export function TenancyLease({ t, contact }: { t: Tenancy; contact?: { phone?: string | null; email?: string | null } }) {
  const lease = leaseSpan(t);
  return (
    <View style={{ marginTop: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 12, marginBottom: 12 }}>
        <T v="strong" style={{ flex: 1 }}>{lease.left}</T>
        <T v="small" dim={3}>{date(t.start_date)} – {date(t.end_date)}</T>
      </View>
      <Progress value={lease.part} tone={lease.days < 60 ? 'warn' : undefined} />
      <View style={{ marginTop: 8 }}>
        <Facts items={[
          { label: 'Unit', value: t.unit.name },
          { label: 'Building', value: t.project.name },
          { label: 'Started', value: date(t.start_date) },
          { label: 'Ends', value: date(t.end_date) },
          { label: 'Rent a month', value: money(t.monthly_rent) },
          { label: 'Due each month', value: `Day ${t.payment_day}` },
          { label: 'Deposit held', value: money(t.deposit) },
          { label: 'Lease', value: t.status === 'active' ? 'Active' : 'Ended', tone: t.status === 'active' ? 'pos' : undefined },
        ]} />
      </View>
      <Section title="Where">
        <Line label="Address" value={[t.project.location, floorLabel(t.unit.floor)].filter(Boolean).join(', ') || '–'} />
        <Line label="Tenant" value={t.tenant_name} />
        {t.business_name ? <Line label="Trading as" value={t.business_name} /> : null}
        {contact?.phone ? <Line label="Phone" value={contact.phone} /> : null}
        {contact?.email ? <Line label="Email" value={contact.email} /> : null}
      </Section>
    </View>
  );
}

/** The lease papers. */
export function TenancyDocuments({ t, hint }: { t: Tenancy; hint: string }) {
  return (
    <View style={{ marginTop: 8 }}>
      {t.documents.length === 0 ? <Empty title="No documents yet" hint={hint} /> : <DocumentList docs={t.documents} />}
    </View>
  );
}
