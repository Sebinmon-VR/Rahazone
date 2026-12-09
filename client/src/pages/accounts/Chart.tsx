import { Fragment, useState } from 'react';
import { Plus, Pencil, Trash2, Lock } from 'lucide-react';
import { api } from '../../lib/api';
import type { Account, AccountType } from '../../lib/types';
import { date } from '../../lib/format';
import { Card, Empty, ErrorBanner, FormModal, SearchInput, Segmented, type FieldDef } from '../../components/ui';
import { ExportPrint, Head, PrintHeading, TYPE_LABEL, TYPE_ORDER, downloadCsv, drcr, offset, type AccountsCtx } from './shared';

const TYPE_SINGULAR: Record<AccountType, string> = { asset: 'Asset', liability: 'Liability', equity: 'Equity', income: 'Income', expense: 'Expense' };
type Filter = 'all' | AccountType;

/** The list of accounts the books are kept in, grouped the way the statements present them. */
export default function Chart({ ctx }: { ctx: AccountsCtx }) {
  const { accounts, meta, period } = ctx;
  const [modal, setModal] = useState<null | 'new' | Account>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const groupLabel = (key: string) => meta.groups.find(g => g.key === key)?.label || key;
  const q = search.trim().toLowerCase();
  const live = accounts.filter(a => showInactive || a.is_active);
  const visible = live.filter(a => (filter === 'all' || a.type === filter) && (!q || a.name.toLowerCase().includes(q) || (a.code || '').includes(q)));
  const inactiveCount = accounts.filter(a => !a.is_active).length;

  const remove = async (a: Account) => {
    if (!window.confirm(`Delete the account "${a.name}"?`)) return;
    setError(null);
    try { await api(`/accounts/${a.id}`, { method: 'DELETE' }); ctx.reloadAccounts(); }
    catch (e) { setError((e as Error).message); }
  };

  const newFields = (v: Record<string, string>): FieldDef[] => [
    { name: 'type', label: 'Type', type: 'select', required: true, options: TYPE_ORDER.map(t => ({ value: t, label: TYPE_SINGULAR[t] })) },
    { name: 'subtype', label: 'Group', type: 'select', required: true, hint: 'Where it appears on the statements',
      options: meta.groups.filter(g => g.type === (v.type || 'asset')).map(g => ({ value: g.key, label: g.label })) },
    { name: 'code', label: 'Code', placeholder: 'e.g. 1020' },
    { name: 'name', label: 'Account name', required: true, placeholder: 'e.g. HDFC Current Account' },
    { name: 'description', label: 'Description', type: 'textarea', span: 2 },
  ];
  const editFields = (a: Account): FieldDef[] => [
    { name: 'code', label: 'Code' },
    { name: 'name', label: 'Account name', required: true,
      hint: a.type === 'income' || a.type === 'expense' ? 'Also renames the category on its transactions' : undefined },
    ...(a.system_key ? [] : [
      { name: 'subtype', label: 'Group', type: 'select', required: true, options: meta.groups.filter(g => g.type === a.type).map(g => ({ value: g.key, label: g.label })) },
      { name: 'is_active', label: 'Status', type: 'select', required: true, options: [{ value: '1', label: 'Active' }, { value: '0', label: 'Inactive: hidden from pickers' }] },
    ] as FieldDef[]),
    { name: 'description', label: 'Description', type: 'textarea', span: 2 },
  ];

  const exportCsv = () => downloadCsv('chart-of-accounts.csv', [
    ['Code', 'Account', 'Type', 'Group', 'Status', `Balance as at ${period.to} (Dr +, Cr -)`],
    ...accounts.map(a => [a.code, a.name, TYPE_SINGULAR[a.type], groupLabel(a.subtype), a.is_active ? 'Active' : 'Inactive', a.balance]),
  ]);

  return (
    <div>
      <Head ctx={ctx} title="Chart of accounts" note={`${live.length} accounts · balances as at ${date(period.to)}`}
        actions={<><ExportPrint onExport={exportCsv} /><button className="btn-primary" onClick={() => setModal('new')}><Plus className="h-4 w-4" />Add account</button></>}>
        <SearchInput value={search} onChange={setSearch} placeholder="Find account" className="w-44" />
      </Head>
      <div className="mb-3 flex flex-wrap items-center gap-3 print:hidden">
        <Segmented value={filter} onChange={setFilter} options={[
          { key: 'all', label: 'All', count: live.length },
          ...TYPE_ORDER.map(t => ({ key: t as Filter, label: TYPE_LABEL[t], count: live.filter(a => a.type === t).length })),
        ]} />
        {inactiveCount > 0 && (
          <label className="inline-flex items-center gap-1.5 text-xs text-ink-2">
            <input type="checkbox" checked={showInactive} onChange={e => setShowInactive(e.target.checked)} />Show {inactiveCount} inactive
          </label>
        )}
      </div>
      <ErrorBanner message={error} />
      <PrintHeading title="Chart of Accounts" subtitle={`Balances as at ${date(period.to)}`} />
      <Card padded={false} className={error ? 'mt-3' : ''}>
        {visible.length === 0 ? <Empty title="No accounts match" /> : (
          <div className="tbl-scroll" style={offset(152)}>
            <table className="tbl tbl-dense">
              <thead><tr><th className="w-20">Code</th><th>Account</th><th>Group</th><th className="num">Balance</th><th className="w-20 print:hidden" /></tr></thead>
              <tbody>
                {TYPE_ORDER.map(type => {
                  const rows = visible.filter(a => a.type === type);
                  return rows.length === 0 ? null : (
                    <Fragment key={type}>
                      {filter === 'all' && <tr><td colSpan={5} className="!bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wide text-ink-2">{TYPE_LABEL[type]}</td></tr>}
                      {rows.map(a => (
                        <tr key={a.id} className={`group ${a.is_active ? '' : 'text-ink-3'}`}>
                          <td className="text-ink-3 tabular-nums">{a.code}</td>
                          <td>
                            <button className="text-left font-medium hover:text-brand-600" title={a.description || 'Open ledger'} onClick={() => ctx.openLedger(a.id)}>{a.name}</button>
                            {a.system_key && <Lock className="ml-1.5 inline h-3 w-3 text-ink-3" aria-label="System account" />}
                            {!a.is_active && <span className="ml-2 text-xs">inactive</span>}
                          </td>
                          <td className="whitespace-nowrap text-ink-2">{groupLabel(a.subtype)}</td>
                          <td className="num">{a.balance ? drcr(a.balance) : <span className="text-ink-3">–</span>}</td>
                          <td className="whitespace-nowrap !py-0 text-right print:hidden">
                            <span className="opacity-0 transition group-hover:opacity-100 focus-within:opacity-100">
                              <button className="btn-icon" title="Edit" onClick={() => setModal(a)}><Pencil className="h-3.5 w-3.5" /></button>
                              {!a.system_key && <button className="btn-icon hover:!text-red-600" title="Delete" onClick={() => remove(a)}><Trash2 className="h-3.5 w-3.5" /></button>}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {modal === 'new' && (
        <FormModal title="Add account" wide fields={newFields} initial={{ type: filter === 'all' ? 'asset' : filter, subtype: filter === 'all' ? 'cash_bank' : '' }}
          submitLabel="Add account" onClose={() => setModal(null)}
          onSubmit={async v => {
            // A group left over from a previously chosen type is not on screen: the first group of the type is.
            const groups = meta.groups.filter(g => g.type === v.type);
            const subtype = groups.some(g => g.key === v.subtype) ? v.subtype : groups[0]?.key;
            await api('/accounts', { body: { ...v, subtype } });
            setModal(null); ctx.reloadAccounts();
          }} />
      )}
      {modal && modal !== 'new' && (
        <FormModal title={`Edit ${TYPE_SINGULAR[modal.type].toLowerCase()} account`} wide fields={editFields(modal)}
          initial={{ ...modal, is_active: modal.is_active ? '1' : '0' }} onClose={() => setModal(null)}
          onSubmit={async v => { await api(`/accounts/${modal.id}`, { method: 'PUT', body: v }); setModal(null); ctx.reloadAccounts(); }} />
      )}
    </div>
  );
}
