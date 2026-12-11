import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import type { TabItem } from '@/components/blocks';
import { ProfileFrame, TenancyDocuments, TenancyLease, TenancyRent, tenancyFigures, tenancyPicture } from '@/components/profile';
import { Pending } from '@/components/ui';
import { useBranding } from '@/lib/branding';
import { date } from '@/lib/format';
import { useApi } from '@/lib/store';
import { appPicture } from '@/lib/templates';
import type { TenancyView } from '@/lib/types';

type Tab = 'rent' | 'lease' | 'documents';
const TABS: TabItem<Tab>[] = [{ key: 'rent', label: 'Rent' }, { key: 'lease', label: 'Lease' }, { key: 'documents', label: 'Documents' }];

/**
 * A tenant's profile as a shareholder or the office sees it: the same rent account, lease and
 * papers the tenant has on their own profile, without the tenant's sign-in or a way to pay.
 */
export default function TenancyScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const branding = useBranding();
  const state = useApi<TenancyView>(`/tenancies/${id}`);
  const [tab, setTab] = useState<Tab>('rent');
  const t = state.data;

  return (
    <ProfileFrame name={t ? t.business_name || t.tenant_name : 'Tenant'} tabs={TABS} tab={tab} onTab={setTab} state={state}
      caption={t ? `Tenant  ·  ${t.status === 'active' ? 'Lease active' : 'Lease ended'}` : 'Tenant'}
      cover={t ? tenancyPicture(t, branding) : appPicture(branding)}
      figures={t ? tenancyFigures(t, t.rent_tracked) : []}
      about={t ? `${t.status === 'active' ? 'Rents' : 'Rented'} ${t.unit.name}, ${t.project.name}, ${t.status === 'active' ? 'since' : 'from'} ${date(t.start_date)}.` : null}
      action={t ? { title: 'Unit', onPress: () => router.navigate({ pathname: '/unit/[id]', params: { id: String(t.unit.id) } }) } : null}
      onMessage={t ? () => router.push({ pathname: '/feedback', params: { item_id: String(t.unit.id), project_id: String(t.project.id), title: t.unit.name } }) : null}>
      {!t ? <View style={{ paddingTop: 12 }}><Pending state={state} /></View>
        : tab === 'rent' ? <TenancyRent t={t} tracked={t.rent_tracked} />
          : tab === 'lease' ? <TenancyLease t={t} contact={{ phone: t.tenant_phone, email: t.tenant_email }} />
            : <TenancyDocuments t={t} hint="Lease papers appear here once the office adds them." />}
    </ProfileFrame>
  );
}
