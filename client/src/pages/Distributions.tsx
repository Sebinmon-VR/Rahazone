import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Pencil, Trash2 } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth, isStaff } from '../lib/auth';
import type { Distribution, DistributionSummary, MoneyAccount, Project, User } from '../lib/types';
import { money, date, pct, today } from '../lib/format';
import { Card, Empty, FormModal, KpiStrip, PageHeader, SearchInput, Segmented, Spinner, ErrorBanner, type FieldDef } from '../components/ui';

const tblOffset = (px: number) => ({ '--tbl-offset': `${px}px` }) as React.CSSProperties;

/**
 * Profit distributions: what each shareholder has earned (their share of each project's
 * all-time net profit), what has actually been paid out, and the balance still owed.
 */
export default function Distributions() {
  const { user } = useAuth();
  const isAdmin = isStaff(user); // admins and accountants see everyone and record payments
  const [summary, setSummary] = useState<DistributionSummary[] | null>(null);
  const [list, setList] = useState<Distribution[] | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [moneyAccounts, setMoneyAccounts] = useState<MoneyAccount[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [modal, setModal] = useState<null | 'new' | Distribution>(null);
  const [view, setView] = useState<'summary' | 'payments'>('summary');
  const [search, setSearch] = useState('');

  const load = useCallback(() => Promise.all([
    api<DistributionSummary[]>('/distributions/summary').then(setSummary),
    api<Distribution[]>('/distributions').then(setList),
    api<Project[]>('/projects').then(setProjects),
  ]).catch(e => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!isAdmin) return;
    api<User[]>('/users').then(u => setUsers(u.filter(x => x.role === 'user'))).catch(() => {});
    api<MoneyAccount[]>('/accounts/money').then(setMoneyAccounts).catch(() => {});
  }, [isAdmin]);

  if (error) return <ErrorBanner message={error} />;
  if (!summary || !list) return <Spinner />;

  const projectName = (id?: number | null) => projects.find(p => p.id === id)?.name || (id ? `Project ${id}` : null);
  const totals = summary.reduce((a, s) => ({ earned: a.earned + s.earned, paid: a.paid + s.paid, balance: a.balance + s.balance }), { earned: 0, paid: 0, balance: 0 });
  const mine = isAdmin ? null : summary[0];
  const q = search.trim().toLowerCase();
  const payments = list.filter(d => !q || [d.user_name, d.project_name, d.mode, d.notes, d.account_name, date(d.date)].some(v => v?.toLowerCase().includes(q)));
  const shown = payments.reduce((a, d) => a + d.amount, 0);
  /** Opens the payments behind a figure, optionally for one shareholder. */
  const openPayments = (who = '') => { setSearch(who); setView('payments'); };

  const fields: FieldDef[] = [
    { name: 'user_id', label: 'Shareholder', type: 'select', required: true, options: users.map(u => ({ value: u.id, label: u.name })) },
    { name: 'project_id', label: 'Project (optional)', type: 'select', options: projects.map(p => ({ value: p.id, label: p.name })) },
    { name: 'amount', label: 'Amount ({cur})', type: 'number', required: true },
    { name: 'date', label: 'Date', type: 'date', required: true },
    { name: 'mode', label: 'Mode of payment', suggestions: ['Bank', 'Cash', 'Cheque', 'JV'] },
    { name: 'account_id', label: 'Paid from', type: 'select', options: moneyAccounts.map(a => ({ value: a.id, label: a.name })), hint: 'Cash or bank account the payment came out of' },
    { name: 'notes', label: 'Notes', type: 'textarea', span: 2 },
  ];
  const save = async (v: Record<string, string>) => {
    const body = { ...v, project_id: v.project_id || null, account_id: v.account_id || null };
    if (modal && modal !== 'new') await api(`/distributions/${modal.id}`, { method: 'PUT', body });
    else await api('/distributions', { body });
    setModal(null); load();
  };

  return (
    <div>
      <PageHeader title="Profit distributions"
        subtitle={isAdmin ? 'Profit earned by each shareholder, what has been paid out, and what is still owed.' : 'Your share of profit, payments received, and the balance still owed to you.'}
        actions={isAdmin && <button className="btn-primary" onClick={() => setModal('new')}><Plus className="h-4 w-4" />Record payment</button>} />

      <KpiStrip items={[
        { label: isAdmin ? 'Profit earned · all shareholders' : 'My profit earned', value: money(isAdmin ? totals.earned : mine?.earned), hint: 'Share of all-time net profit', onClick: () => setView('summary') },
        { label: isAdmin ? 'Paid out' : 'Paid to me', value: money(isAdmin ? totals.paid : mine?.paid), hint: `${list.length} payment${list.length === 1 ? '' : 's'}`, onClick: () => openPayments() },
        { label: isAdmin ? 'Balance owed' : 'Balance owed to me', value: money(isAdmin ? totals.balance : mine?.balance), hint: 'Earned less paid',
          tone: (isAdmin ? totals.balance : mine?.balance ?? 0) >= 0 ? 'pos' : 'neg', onClick: () => setView('summary') },
      ]} />

      <Card className="mt-3" padded={false}
        title={<Segmented value={view} onChange={setView} options={[
          { key: 'summary', label: isAdmin ? 'By shareholder' : 'By project', count: isAdmin ? summary.length : mine?.projects.length ?? 0 },
          { key: 'payments', label: 'Payments', count: list.length },
        ]} />}
        actions={view === 'payments' && <SearchInput value={search} onChange={setSearch} placeholder="Search payments" className="w-52" />}>
        {view === 'summary' && (isAdmin ? (
          summary.length === 0 ? <Empty title="No shareholders yet" hint="Assign project shares to users to see their profit here." /> : (
            <div className="tbl-scroll" style={tblOffset(206)}><table className="tbl tbl-dense">
              <thead><tr><th>Shareholder</th><th>Shares</th><th className="num">Earned</th><th className="num">Paid</th><th className="num">Balance</th></tr></thead>
              <tbody>
                {summary.map(s => (
                  <tr key={s.user_id} className="clickable" title="Show payments" onClick={() => openPayments(s.name)}>
                    <td className="font-medium whitespace-nowrap">{s.name}</td>
                    <td className="text-xs text-ink-2">{s.projects.map((p, i) => <span key={p.project_id}>{i > 0 && <span className="mx-1.5 text-ink-3">·</span>}<Link to={`/projects/${p.project_id}`} className="hover:text-brand-600" onClick={e => e.stopPropagation()}>{projectName(p.project_id)}</Link> {pct(p.share_percent)}</span>)}</td>
                    <td className="num">{money(s.earned)}</td>
                    <td className="num">{money(s.paid)}</td>
                    <td className={`num font-medium ${s.balance >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>{money(s.balance)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr><td colSpan={2}>Total</td><td className="num">{money(totals.earned)}</td><td className="num">{money(totals.paid)}</td><td className="num">{money(totals.balance)}</td></tr></tfoot>
            </table></div>
          )
        ) : (
          !mine || mine.projects.length === 0 ? <Empty title="No shares yet" hint="You have not been assigned a share in any project." /> : (
            <div className="tbl-scroll" style={tblOffset(206)}><table className="tbl tbl-dense">
              <thead><tr><th>Project</th><th className="num">My share</th><th className="num">Profit earned</th></tr></thead>
              <tbody>
                {mine.projects.map(p => (
                  <tr key={p.project_id}>
                    <td><Link to={`/projects/${p.project_id}`} className="font-medium hover:text-brand-600">{projectName(p.project_id)}</Link></td>
                    <td className="num">{pct(p.share_percent)}</td>
                    <td className={`num font-medium ${p.earned >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>{money(p.earned)}</td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          )
        ))}

        {view === 'payments' && (
          list.length === 0 ? <Empty title="No payments recorded" hint={isAdmin ? 'Record a payment when profit is paid out to a shareholder.' : 'No profit has been paid out to you yet.'} />
            : payments.length === 0 ? <Empty title="No payments match" /> : (
              <div className="tbl-scroll" style={tblOffset(206)}><table className="tbl tbl-dense">
                <thead><tr><th>Date</th>{isAdmin && <th>Shareholder</th>}<th>Project</th><th>Mode</th><th>Paid from</th><th>Notes</th><th className="num">Amount</th>{isAdmin && <th className="w-16" />}</tr></thead>
                <tbody>
                  {payments.map(d => (
                    <tr key={d.id} className="group">
                      <td className="whitespace-nowrap tabular-nums">{date(d.date)}</td>
                      {isAdmin && <td className="font-medium whitespace-nowrap">{d.user_name}</td>}
                      <td className="whitespace-nowrap">{d.project_name || <span className="text-ink-3">–</span>}</td>
                      <td>{d.mode || <span className="text-ink-3">–</span>}</td>
                      <td className="whitespace-nowrap text-ink-2">{d.account_name || <span className="text-ink-3">–</span>}</td>
                      <td className="max-w-xs truncate text-ink-2" title={d.notes || undefined}>{d.notes}</td>
                      <td className="num font-medium">{money(d.amount)}</td>
                      {isAdmin && <td className="whitespace-nowrap !py-0 text-right">
                        <span className="opacity-0 transition group-hover:opacity-100 focus-within:opacity-100">
                          <button className="btn-icon" title="Edit" onClick={() => setModal(d)}><Pencil className="h-3.5 w-3.5" /></button>
                          <button className="btn-icon hover:!text-red-600" title="Delete" onClick={async () => { if (window.confirm('Delete this payment?')) { await api(`/distributions/${d.id}`, { method: 'DELETE' }); load(); } }}><Trash2 className="h-3.5 w-3.5" /></button>
                        </span>
                      </td>}
                    </tr>
                  ))}
                </tbody>
                <tfoot><tr><td colSpan={isAdmin ? 6 : 5}>{payments.length} payment{payments.length === 1 ? '' : 's'}</td><td className="num">{money(shown)}</td>{isAdmin && <td />}</tr></tfoot>
              </table></div>
            )
        )}
      </Card>

      {modal && (
        <FormModal title={modal === 'new' ? 'Record profit payment' : 'Edit payment'} fields={fields} wide submitLabel={modal === 'new' ? 'Record payment' : 'Save'}
          initial={modal === 'new' ? { date: today(), mode: 'Bank' } : { ...modal }} onClose={() => setModal(null)} onSubmit={save} />
      )}
    </div>
  );
}
