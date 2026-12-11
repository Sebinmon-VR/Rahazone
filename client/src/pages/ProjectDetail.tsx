import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Plus, Pencil, Trash2, MapPin, Users, ImagePlus } from 'lucide-react';
import { api, imageUrl, shrinkImage } from '../lib/api';
import { useAuth, isStaff } from '../lib/auth';
import type { ProjectDetail as PD, Transaction, User, Item, MoneyAccount } from '../lib/types';
import { money, pct, date, num, today } from '../lib/format';
import { Badge, Card, ConfirmButton, Empty, FormModal, KpiStrip, PageHeader, SearchInput, Segmented, Spinner, Tabs, ErrorBanner, type FieldDef } from '../components/ui';
import MonthlyChart from '../components/MonthlyChart';
import { DocumentList } from '../components/Documents';
import FeedbackThread from '../components/FeedbackThread';
import { projectFields } from './Projects';

const TAB_KEYS = ['overview', 'units', 'transactions', 'documents', 'shareholders', 'feedback'] as const;
type Tab = typeof TAB_KEYS[number];
const tblOffset = (px: number) => ({ '--tbl-offset': `${px}px` }) as React.CSSProperties;

export const itemFields: FieldDef[] = [
  { name: 'name', label: 'Unit name', required: true, placeholder: 'e.g. Shop G-01' },
  { name: 'type', label: 'Type', type: 'select', required: true, options: [
    { value: 'shop', label: 'Shop' }, { value: 'office', label: 'Office' }, { value: 'room', label: 'Room' },
    { value: 'apartment', label: 'Apartment' }, { value: 'warehouse', label: 'Warehouse' }, { value: 'parking', label: 'Parking' }, { value: 'other', label: 'Other' } ] },
  { name: 'floor', label: 'Floor', placeholder: 'Ground, 1, 2…' },
  { name: 'area_sqft', label: 'Area (sq ft)', type: 'number' },
  { name: 'expected_rent', label: 'Expected monthly rent ({cur})', type: 'number' },
  { name: 'status', label: 'Status', type: 'select', required: true, options: [
    { value: 'vacant', label: 'Vacant' }, { value: 'rented', label: 'Rented' }, { value: 'maintenance', label: 'Under maintenance' } ] },
  { name: 'notes', label: 'Notes', type: 'textarea', span: 2 },
];

const INCOME_CATS = ['Rent', 'Security Deposit', 'Agreement Charges', 'Service Charge', 'Parking', 'Other Income'];
const EXPENSE_CATS = ['Salary', 'Festival Allowance', 'Staff Education Allowance', 'Electricity Charges', 'Water Charges', 'Building Maintenance',
  'Maintenance', 'Repairs', 'Cleaning Charges', 'Labour Charges', 'Renovation', 'Security Deposit Refund', 'Brokerage', 'Bank Charges', 'Stationery',
  'Courier Charges', 'Audit Fee', 'Audit Consulting Fee', 'ROC Filing Fee', 'Building Tax', 'Municipality', 'Insurance', 'Vehicle Insurance',
  'Vehicle Maintenance', 'License Agreement Renewal', 'Donation', 'Director Fee', 'Management', 'Marketing', 'Other Expense'];
/** Categories that are money held or returned rather than earned or spent: excluded from profit by default. */
const NON_PNL_RE = /deposit|refund|transfer/i;

/** Small marker for ledger rows that are kept out of profit. */
export function PnlTag({ t }: { t: Transaction }) {
  return t.affects_pnl ? null : <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-ink-3" title="Not counted in profit">not in profit</span>;
}

/** Which entries a transactions list shows: all, income, expense, or money held outside profit. */
export type TxFilter = 'all' | 'income' | 'expense' | 'held';

/**
 * Income and expense entries as one card: search and type filter in the header, a table that
 * scrolls inside the screen, and the totals of what is shown pinned at the bottom.
 */
export function TxPanel({ txs, title, filter, onFilter, search, onSearch, sharePercent, showUnit, add, onEdit, onDelete, offset }: {
  txs: Transaction[] | null; title: string; filter: TxFilter; onFilter: (f: TxFilter) => void; search: string; onSearch: (s: string) => void;
  sharePercent?: number; showUnit?: boolean; add?: ReactNode; onEdit?: (t: Transaction) => void; onDelete?: (t: Transaction) => void; offset: number;
}) {
  const q = search.trim().toLowerCase();
  const rows = (txs || []).filter(t =>
    (filter === 'all' || (filter === 'held' ? !t.affects_pnl : t.type === filter && t.affects_pnl)) &&
    (!q || [t.category, t.description, t.item_name, t.account_name, date(t.date)].some(v => v?.toLowerCase().includes(q))));
  const received = rows.filter(t => t.type === 'income').reduce((a, t) => a + t.amount, 0);
  const paid = rows.filter(t => t.type === 'expense').reduce((a, t) => a + t.amount, 0);
  const mine = sharePercent !== undefined;
  const actions = !!(onEdit || onDelete);
  const showAccount = rows.some(t => t.account_name); // empty until entries are posted to a cash or bank account
  const count = (f: TxFilter) => (txs || []).filter(t => f === 'all' || (f === 'held' ? !t.affects_pnl : t.type === f && t.affects_pnl)).length;
  return (
    <Card padded={false} title={title} actions={<>
      <SearchInput value={search} onChange={onSearch} placeholder="Search entries" className="w-48" />
      <Segmented value={filter} onChange={onFilter} options={[
        { key: 'all', label: 'All', count: count('all') }, { key: 'income', label: 'Income', count: count('income') },
        { key: 'expense', label: 'Expenses', count: count('expense') }, { key: 'held', label: 'Not in profit', count: count('held') },
      ]} />
      {add}
    </>}>
      {!txs ? <Spinner /> : txs.length === 0 ? <Empty title="No transactions" hint="Record rent received and expenses paid to build the P&L." />
        : rows.length === 0 ? <Empty title="No entries match" /> : (
          <div className="tbl-scroll" style={tblOffset(offset)}>
            <table className="tbl tbl-dense">
              <thead><tr><th>Date</th><th>Type</th><th>Category</th>{showUnit && <th>Unit</th>}<th>Description</th>{showAccount && <th>Account</th>}
                <th className="num">Amount</th>{mine && <th className="num">My share</th>}{actions && <th className="w-16" />}</tr></thead>
              <tbody>
                {rows.map(t => (
                  <tr key={t.id} className="group">
                    <td className="whitespace-nowrap tabular-nums">{date(t.date)}</td>
                    <td><Badge tone={t.type}>{t.type}</Badge></td>
                    <td className="whitespace-nowrap">{t.category}<PnlTag t={t} /></td>
                    {showUnit && <td className="max-w-52 truncate" title={t.item_name || undefined}>{t.item_name || <span className="text-ink-3">Project</span>}</td>}
                    <td className="max-w-72 truncate text-ink-2" title={t.description || undefined}>{t.description}</td>
                    {showAccount && <td className="whitespace-nowrap text-ink-2">{t.account_name || <span className="text-ink-3">–</span>}</td>}
                    <td className={`num font-medium ${!t.affects_pnl ? 'text-ink-2' : t.type === 'income' ? 'text-emerald-700' : 'text-red-600'}`}>{t.type === 'income' ? '+' : '−'}{money(t.amount)}</td>
                    {mine && <td className="num">{t.affects_pnl ? money(t.amount * sharePercent / 100) : <span className="text-ink-3">–</span>}</td>}
                    {actions && <td className="whitespace-nowrap !py-0 text-right">
                      <span className="opacity-0 transition group-hover:opacity-100 focus-within:opacity-100">
                        {onEdit && <button className="btn-icon" title="Edit" onClick={() => onEdit(t)}><Pencil className="h-3.5 w-3.5" /></button>}
                        {onDelete && <button className="btn-icon hover:!text-red-600" title="Delete" onClick={() => onDelete(t)}><Trash2 className="h-3.5 w-3.5" /></button>}
                      </span>
                    </td>}
                  </tr>
                ))}
              </tbody>
              <tfoot><tr>
                <td colSpan={4 + (showUnit ? 1 : 0) + (showAccount ? 1 : 0)}>
                  {rows.length} {rows.length === 1 ? 'entry' : 'entries'}
                  <span className="ml-3 font-normal text-ink-2">Received {money(received)} · Paid {money(paid)}</span>
                </td>
                <td className="num">{money(received - paid)}</td>
                {mine && <td />}{actions && <td />}
              </tr></tfoot>
            </table>
          </div>
        )}
    </Card>
  );
}

export default function ProjectDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const canBook = isStaff(user); // accountants record income and expenses too
  const [p, setP] = useState<PD | null>(null);
  const [error, setError] = useState<string | null>(null);
  const tab: Tab = TAB_KEYS.find(t => t === params.get('tab')) || 'overview';
  const setTab = (t: Tab) => setParams(t === 'overview' ? {} : { tab: t });
  const [modal, setModal] = useState<null | 'edit' | 'item' | 'tx' | 'share'>(null);
  const [editTx, setEditTx] = useState<Transaction | null>(null);
  const [txs, setTxs] = useState<Transaction[] | null>(null);
  const [txFilter, setTxFilter] = useState<TxFilter>('all');
  const [txSearch, setTxSearch] = useState('');
  const [unitSearch, setUnitSearch] = useState('');
  const [unitFilter, setUnitFilter] = useState<'all' | 'rented' | 'vacant'>('all');
  const [users, setUsers] = useState<User[]>([]);

  const load = useCallback(() => api<PD>(`/projects/${id}`).then(setP).catch(e => setError(e.message)), [id]);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const uploadPhoto = async (file?: File) => {
    if (!file) return;
    setPhotoError(null);
    try {
      const form = new FormData();
      form.append('image', await shrinkImage(file), 'photo.jpg');
      await api(`/projects/${id}/image`, { form });
      await load();
    } catch (e) {
      setPhotoError(e instanceof Error ? e.message : 'Could not upload the picture');
    }
  };
  const removePhoto = async () => {
    setPhotoError(null);
    try { await api(`/projects/${id}/image`, { method: 'DELETE' }); await load(); }
    catch (e) { setPhotoError(e instanceof Error ? e.message : 'Could not remove the picture'); }
  };
  const loadTx = useCallback(() => api<Transaction[]>(`/projects/${id}/transactions`).then(setTxs), [id]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (tab === 'transactions' && !txs) loadTx(); }, [tab, txs, loadTx]);
  useEffect(() => { if (isAdmin && tab === 'shareholders' && users.length === 0) api<User[]>('/users').then(u => setUsers(u.filter(x => x.role === 'user'))); }, [isAdmin, tab, users.length]);

  if (error) return <ErrorBanner message={error} />;
  if (!p) return <Spinner />;
  const pnl = p.pnl;
  const mine = pnl.share_percent !== undefined;
  const refresh = () => { load(); setTxs(null); if (tab === 'transactions') loadTx(); };
  /** Opens the entries behind a figure. */
  const openTx = (filter: TxFilter, search = '') => { setTxFilter(filter); setTxSearch(search); setTab('transactions'); };
  const openUnits = (filter: typeof unitFilter) => { setUnitFilter(filter); setUnitSearch(''); setTab('units'); };
  const uq = unitSearch.trim().toLowerCase();
  const units = p.items.filter(it => (unitFilter === 'all' || (unitFilter === 'rented' ? it.status === 'rented' : it.status !== 'rented')) &&
    (!uq || [it.name, it.tenant_name, it.business_name, it.floor, it.type].some(v => v?.toLowerCase().includes(uq))));

  return (
    <div>
      <PageHeader
        back={<Link to="/projects" className="inline-flex items-center gap-1 text-ink-2 hover:text-ink"><ArrowLeft className="h-4 w-4" />Projects</Link>}
        title={<span className="flex items-center gap-3">{p.name} <Badge tone={p.status}>{p.status}</Badge></span>}
        subtitle={<span className="flex flex-wrap items-center gap-x-4 gap-y-1">
          {p.location && <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{p.location}</span>}
          <span className="capitalize">{p.type}</span>
          {p.shareholder_count != null && <span className="inline-flex items-center gap-1"><Users className="h-3.5 w-3.5" />{p.shareholder_count} shareholder{p.shareholder_count === 1 ? '' : 's'}</span>}
          <span>Investment {money(p.total_investment)}</span>
          {mine && <span className="font-medium text-brand-700">Your share: {pct(pnl.share_percent)}</span>}
        </span>}
        actions={isAdmin && <>
          <label className="btn-secondary cursor-pointer">
            <ImagePlus className="h-4 w-4" />{p.image_url ? 'Change photo' : 'Add photo'}
            <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={e => { uploadPhoto(e.target.files?.[0]); e.target.value = ''; }} />
          </label>
          <button className="btn-secondary" onClick={() => setModal('edit')}><Pencil className="h-4 w-4" />Edit</button>
          <ConfirmButton message={`Delete "${p.name}" and everything in it?`} onConfirm={async () => { await api(`/projects/${p.id}`, { method: 'DELETE' }); navigate('/projects'); }}><Trash2 className="h-4 w-4" />Delete</ConfirmButton>
        </>} />

      <ErrorBanner message={photoError} />
      {p.image_url && (
        <div className="group relative mb-5 overflow-hidden rounded-xl">
          <img src={imageUrl(p.image_url)!} alt={p.name} className="h-56 w-full object-cover sm:h-72" />
          {isAdmin && <button className="btn-secondary absolute right-3 top-3 opacity-0 transition focus:opacity-100 group-hover:opacity-100" onClick={removePhoto}><Trash2 className="h-4 w-4" />Remove photo</button>}
        </div>
      )}

      <Tabs value={tab} onChange={setTab} tabs={[
        { key: 'overview', label: 'Overview' },
        { key: 'units', label: 'Units', count: p.items.length },
        { key: 'transactions', label: 'Transactions' },
        { key: 'documents', label: 'Documents', count: p.documents.length },
        // Shareholders see only their own holding here; the server sends them nothing about anyone else.
        p.allocated_percent != null ? { key: 'shareholders', label: 'Shareholders', count: p.shareholders.length } : { key: 'shareholders', label: 'My share' },
        { key: 'feedback', label: 'Feedback' },
      ]} />

      {tab === 'overview' && (
        <div className="space-y-3">
          <KpiStrip items={[
            { label: mine ? 'My net profit' : 'Net profit', value: money(mine ? pnl.my_net : pnl.net), tone: (mine ? pnl.my_net! : pnl.net) >= 0 ? 'pos' : 'neg',
              hint: mine ? `Project total ${money(pnl.net)}` : 'All time', onClick: () => openTx('all') },
            { label: mine ? 'My income' : 'Income', value: money(mine ? pnl.my_income : pnl.income), hint: mine ? `Project total ${money(pnl.income)}` : 'All time', onClick: () => openTx('income') },
            { label: mine ? 'My expenses' : 'Expenses', value: money(mine ? pnl.my_expense : pnl.expense), hint: mine ? `Project total ${money(pnl.expense)}` : 'All time', onClick: () => openTx('expense') },
            { label: 'Deposits held', value: money(pnl.deposits_held), hint: 'Not part of profit', onClick: () => openTx('held') },
            { label: 'Occupancy', value: `${p.item_count ? num((p.rented_count / p.item_count) * 100) : 0}%`, hint: `${p.rented_count} of ${p.item_count} units rented`, onClick: () => openUnits('all') },
          ]} />
          <div className="grid gap-3 lg:grid-cols-3">
            <Card className="lg:col-span-2" title={mine ? 'Project monthly income vs expense' : 'Monthly income vs expense'}>
              <MonthlyChart data={pnl.monthly} height={200} />
              {mine && <p className="mt-2 text-xs text-ink-3">Bars show project totals. Hover a month to see the net for your {pct(pnl.share_percent)} share.</p>}
            </Card>
            <Card fill title="Breakdown by category" padded={false}>
              {pnl.byCategory.length === 0 ? <div className="px-4 py-6 text-center text-[13px] text-ink-3">No transactions yet.</div> : (
                <table className="tbl tbl-dense">
                  <tbody>
                    {pnl.byCategory.map(c => (
                      <tr key={c.type + c.category} className="clickable" onClick={() => openTx('all', c.category)}>
                        <td className="w-px"><Badge tone={c.type}>{c.type}</Badge></td>
                        <td className="capitalize">{c.category}</td>
                        <td className="num font-medium">{money(mine ? c.my_amount ?? c.amount * pnl.share_percent! / 100 : c.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Card>
          </div>
          {p.description && <p className="px-1 text-[13px] text-ink-2 whitespace-pre-wrap">{p.description}{mine && <span className="ml-2 text-ink-3">My investment {money(p.invested_amount)}</span>}</p>}
        </div>
      )}

      {tab === 'units' && (
        <Card padded={false} title="Units" actions={<>
          <SearchInput value={unitSearch} onChange={setUnitSearch} placeholder="Find unit or tenant" className="w-48" />
          <Segmented value={unitFilter} onChange={setUnitFilter} options={[
            { key: 'all', label: 'All', count: p.items.length },
            { key: 'rented', label: 'Rented', count: p.items.filter(i => i.status === 'rented').length },
            { key: 'vacant', label: 'Not rented', count: p.items.filter(i => i.status !== 'rented').length },
          ]} />
          {isAdmin && <button className="btn-primary" onClick={() => setModal('item')}><Plus className="h-4 w-4" />Add unit</button>}
        </>}>
          {p.items.length === 0 ? <Empty title="No units yet" hint="Add the shops, rooms or offices that belong to this project." />
            : units.length === 0 ? <Empty title="No units match" /> : (
              <div className="tbl-scroll" style={tblOffset(238)}><table className="tbl tbl-dense">
                <thead><tr><th>Unit</th><th>Type</th><th>Floor</th><th>Area</th><th>Status</th><th>Tenant</th><th className="num">Rent / month</th><th>Contract ends</th></tr></thead>
                <tbody>
                  {units.map((it: Item) => (
                    <tr key={it.id} className="clickable" onClick={() => navigate(`/items/${it.id}`)}>
                      <td className="font-medium whitespace-nowrap">{it.name}</td>
                      <td className="capitalize">{it.type}</td>
                      <td>{it.floor || <span className="text-ink-3">–</span>}</td>
                      <td className="whitespace-nowrap">{it.area_sqft ? `${num(it.area_sqft)} sq ft` : <span className="text-ink-3">–</span>}</td>
                      <td><Badge tone={it.status}>{it.status}</Badge></td>
                      <td>{it.tenant_name ? <>{it.tenant_name}{it.business_name && <span className="ml-2 text-xs text-ink-3">{it.business_name}</span>}</> : <span className="text-ink-3">–</span>}</td>
                      <td className="num">{money(it.monthly_rent ?? it.expected_rent)}{!it.monthly_rent && <span className="ml-1 text-xs text-ink-3">expected</span>}</td>
                      <td className="whitespace-nowrap">{it.contract_end ? date(it.contract_end) : <span className="text-ink-3">–</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
            )}
        </Card>
      )}

      {tab === 'transactions' && (
        <TxPanel txs={txs} title="Income & expenses" filter={txFilter} onFilter={setTxFilter} search={txSearch} onSearch={setTxSearch}
          sharePercent={mine ? pnl.share_percent : undefined} showUnit offset={238}
          add={canBook && <button className="btn-primary" onClick={() => { setEditTx(null); setModal('tx'); }}><Plus className="h-4 w-4" />Add entry</button>}
          onEdit={canBook ? t => { setEditTx(t); setModal('tx'); } : undefined}
          onDelete={canBook ? async t => {
            if (!window.confirm('Delete this entry?')) return;
            try { await api(`/projects/${p.id}/transactions/${t.id}`, { method: 'DELETE' }); refresh(); }
            catch (e) { window.alert((e as Error).message); }
          } : undefined} />
      )}

      {tab === 'documents' && (
        <Card title="Project documents"><DocumentList docs={p.documents} scope={{ project_id: p.id }} onChange={load} /></Card>
      )}

      {tab === 'shareholders' && (
        <div className="grid items-start gap-3 lg:grid-cols-3">
          <Card className="lg:col-span-2" padded={false} title={p.allocated_percent != null ? `Shareholders · ${num(p.allocated_percent, 2)}% allocated` : 'My share'}
            actions={isAdmin && <button className="btn-primary" onClick={() => setModal('share')}><Plus className="h-4 w-4" />Add / update share</button>}>
            {p.shareholders.length === 0 ? <Empty title="No shareholders yet" hint="Assign users a percentage share to give them access to this project." /> : (
              <div className="tbl-scroll" style={tblOffset(238)}><table className="tbl tbl-dense">
                <thead><tr><th>Shareholder</th><th className="num">Current share</th><th className="num">Invested</th><th className="num">Profit earned</th>{isAdmin && <th className="w-10" />}</tr></thead>
                <tbody>
                  {p.shareholders.map(s => (
                    <tr key={s.id} className={`group ${s.user_id === user?.id ? 'bg-brand-50/40' : ''}`}>
                      <td><span className="font-medium">{s.name}</span>{s.user_id === user?.id && <span className="ml-2 text-xs text-brand-600">you</span>}{s.email && <span className="ml-2 text-xs text-ink-3">{s.email}</span>}</td>
                      <td className="num">{pct(s.share_percent)}</td>
                      <td className="num">{money(s.invested_amount)}</td>
                      <td className={`num font-medium ${s.earned >= 0 ? '' : 'text-red-600'}`} title="All time, using the share held in each month">{money(s.earned)}</td>
                      {isAdmin && <td className="!py-0 text-right"><button className="btn-icon opacity-0 transition hover:!text-red-600 group-hover:opacity-100 focus:opacity-100" title="Remove"
                        onClick={async () => { if (window.confirm(`Remove ${s.name} from this project?`)) { await api(`/projects/${p.id}/shares/${s.user_id}`, { method: 'DELETE' }); load(); } }}><Trash2 className="h-3.5 w-3.5" /></button></td>}
                    </tr>
                  ))}
                </tbody>
              </table></div>
            )}
          </Card>
          <Card padded={false} title="Share changes">
            {p.share_history.length === 0 ? <div className="px-4 py-6 text-center text-[13px] text-ink-3">No changes recorded.</div> : (
              <div className="tbl-scroll" style={tblOffset(238)}><table className="tbl tbl-dense">
                <thead><tr><th>Effective from</th><th>Shareholder</th><th className="num">Share</th></tr></thead>
                <tbody>
                  {p.share_history.map(h => (
                    <tr key={h.id}>
                      <td className="whitespace-nowrap">{h.effective_from <= '1900-01-01' ? 'From the beginning' : date(h.effective_from)}</td>
                      <td>{h.name}</td>
                      <td className="num">{h.share_percent === 0 ? <span className="text-ink-3">left project</span> : pct(h.share_percent)}</td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
            )}
          </Card>
        </div>
      )}

      {tab === 'feedback' && <FeedbackThread projectId={p.id} />}

      {modal === 'edit' && (
        <FormModal title="Edit project" fields={projectFields} wide initial={{ ...p }} onClose={() => setModal(null)}
          onSubmit={async v => { await api(`/projects/${p.id}`, { method: 'PUT', body: v }); setModal(null); load(); }} />
      )}
      {modal === 'item' && (
        <FormModal title="Add unit" fields={itemFields} wide initial={{ type: 'shop', status: 'vacant' }} submitLabel="Add unit" onClose={() => setModal(null)}
          onSubmit={async v => { await api('/items', { body: { ...v, project_id: p.id } }); setModal(null); load(); }} />
      )}
      {modal === 'tx' && (
        <TxModal projectId={p.id} items={p.items} tx={editTx} knownCategories={(txs || []).map(t => t.category)} onClose={() => setModal(null)} onDone={() => { setModal(null); refresh(); }} />
      )}
      {modal === 'share' && (
        <FormModal title="Assign share" onClose={() => setModal(null)} submitLabel="Save share" initial={{ effective_from: today() }}
          fields={[
            { name: 'user_id', label: 'Shareholder', type: 'select', required: true, options: users.map(u => ({ value: u.id, label: `${u.name} (${u.email})` })) },
            { name: 'share_percent', label: 'Share %', type: 'number', required: true, hint: `${num(100 - (p.allocated_percent ?? 0), 2)}% currently unallocated (existing share for this user is replaced)` },
            { name: 'invested_amount', label: 'Invested amount ({cur})', type: 'number' },
            { name: 'effective_from', label: 'Effective from', type: 'date', required: true, hint: 'Profit before this date stays with the previous share' },
          ]}
          onSubmit={async v => { await api(`/projects/${p.id}/shares`, { method: 'PUT', body: v }); setModal(null); load(); }}
          footer={users.length === 0 && <span className="text-xs text-ink-3">No shareholder users yet. <Link to="/users" className="text-brand-600">Create one</Link>.</span>} />
      )}
    </div>
  );
}

export function TxModal({ projectId, items, tx, onClose, onDone, defaultItemId, knownCategories = [] }:
  { projectId: number; items: Item[]; tx: Transaction | null; onClose: () => void; onDone: () => void; defaultItemId?: number; knownCategories?: string[] }) {
  const [moneyAccounts, setMoneyAccounts] = useState<MoneyAccount[]>([]);
  useEffect(() => { api<MoneyAccount[]>('/accounts/money').then(setMoneyAccounts).catch(() => {}); }, []);
  return (
    <FormModal title={tx ? 'Edit entry' : 'Add income / expense'} wide onClose={onClose} submitLabel={tx ? 'Save' : 'Add entry'}
      initial={{ type: tx?.type || 'income', category: tx?.category || '', amount: tx?.amount, date: tx?.date || today(),
        item_id: tx?.item_id ?? defaultItemId ?? '', description: tx?.description, affects_pnl: tx ? (tx.affects_pnl ? '1' : '0') : '',
        account_id: tx?.account_id ?? '' }}
      fields={v => {
        const cats = v.type === 'expense' ? EXPENSE_CATS : INCOME_CATS;
        const suggestions = [...new Set([...cats, ...knownCategories])].sort((a, b) => a.localeCompare(b));
        const looksNonPnl = NON_PNL_RE.test(v.category || '');
        return [
          { name: 'type', label: 'Type', type: 'select', required: true, options: [{ value: 'income', label: 'Income' }, { value: 'expense', label: 'Expense' }] },
          { name: 'category', label: 'Category', required: true, suggestions, placeholder: 'Pick one or type a new category' },
          { name: 'amount', label: 'Amount ({cur})', type: 'number', required: true },
          { name: 'date', label: 'Date', type: 'date', required: true },
          { name: 'item_id', label: 'Unit (optional)', type: 'select', options: items.map(i => ({ value: i.id, label: i.name })) },
          { name: 'account_id', label: v.type === 'expense' ? 'Paid from' : 'Received in', type: 'select', options: moneyAccounts.map(a => ({ value: a.id, label: a.name })),
            hint: 'Cash or bank account, for the cash book and bank book' },
          { name: 'affects_pnl', label: 'Counts toward profit?', type: 'select', options: [
            { value: '1', label: 'Yes: normal income or expense' }, { value: '0', label: 'No: security deposit, refund or transfer' } ],
            hint: v.affects_pnl ? undefined : looksNonPnl ? 'Defaults to No for this category' : 'Defaults to Yes' },
          { name: 'description', label: 'Description', type: 'textarea', span: 2 },
        ];
      }}
      onSubmit={async v => {
        const category = v.category.trim();
        if (!category) throw new Error('Category is required');
        const affects_pnl = v.affects_pnl ? v.affects_pnl === '1' : !NON_PNL_RE.test(category);
        const body = { ...v, item_id: v.item_id || null, account_id: v.account_id || null, category, affects_pnl };
        if (tx) await api(`/projects/${projectId}/transactions/${tx.id}`, { method: 'PUT', body });
        else await api(`/projects/${projectId}/transactions`, { body });
        onDone();
      }} />
  );
}
