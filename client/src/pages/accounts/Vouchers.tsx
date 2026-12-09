import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Plus, Pencil, Trash2, Loader2, X } from 'lucide-react';
import { api } from '../../lib/api';
import type { Journal, VoucherType } from '../../lib/types';
import { Card, Empty, ErrorBanner, Field, Modal, SearchInput, Spinner } from '../../components/ui';
import { AccountSelect, Head, PrintHeading, VOUCHER_LABEL, VoucherList, amt, periodText, useApi, voucherText, type AccountsCtx, type VoucherRow } from './shared';

const TYPE_HINT: Record<VoucherType, string> = {
  journal: 'No money moves: depreciation, accruals, corrections, reclassifying an entry.',
  receipt: 'Money received that is not project income: capital, a loan taken, an advance returned.',
  payment: 'Money paid that is not a project expense: buying an asset, repaying a loan.',
  contra: 'Between cash and bank: cash deposited in the bank, cash withdrawn.',
  opening: 'Balances brought forward when the books start: assets, loans, capital.',
};

const toRow = (j: Journal): VoucherRow => ({
  key: String(j.id), date: j.date, no: j.entry_no, type: j.voucher_type, narration: j.narration, reference: j.reference, amount: j.amount,
  lines: j.lines.map(l => ({ account_id: l.account_id, account: l.account_name || '', project: l.project_name, note: l.description, debit: l.debit, credit: l.credit })),
});

/** Manual vouchers: the entries the accountant makes directly in the books. */
export default function Vouchers({ ctx, editId }: { ctx: AccountsCtx; editId: number | null }) {
  const { period } = ctx;
  const { data: list, error, reload } = useApi<Journal[]>(`/accounts/journals?${period.from === 'all' ? '' : `from=${period.from}&`}to=${period.to}`);
  const [modal, setModal] = useState<null | 'new' | Journal>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [type, setType] = useState('');

  // Arriving from a ledger or the day book with a voucher to open
  useEffect(() => {
    if (!editId) return;
    api<Journal>(`/accounts/journals/${editId}`).then(setModal).catch(e => setActionError((e as Error).message));
  }, [editId]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (list || []).filter(j => !type || j.voucher_type === type).map(toRow).filter(r => !q || voucherText(r).includes(q));
  }, [list, search, type]);
  const byId = new Map((list || []).map(j => [String(j.id), j]));

  const close = () => { setModal(null); if (editId) ctx.go('vouchers'); };
  const saved = () => { close(); reload(); ctx.reloadAccounts(); ctx.reloadMeta(); };
  const remove = async (j: Journal) => {
    if (!window.confirm(`Delete voucher ${j.entry_no}? This removes it from the books.`)) return;
    setActionError(null);
    try { await api(`/accounts/journals/${j.id}`, { method: 'DELETE' }); reload(); ctx.reloadAccounts(); }
    catch (e) { setActionError((e as Error).message); }
  };
  const newButton = <button className="btn-primary" onClick={() => setModal('new')}><Plus className="h-4 w-4" />New voucher</button>;

  return (
    <div>
      <Head ctx={ctx} title="Vouchers" actions={newButton}>
        <SearchInput value={search} onChange={setSearch} placeholder="Search vouchers" />
        <select className="input !w-auto" value={type} aria-label="Voucher type" onChange={e => setType(e.target.value)}>
          <option value="">All types</option>
          {ctx.meta.voucher_types.map(t => <option key={t} value={t}>{VOUCHER_LABEL[t]}</option>)}
        </select>
      </Head>
      <ErrorBanner message={error || actionError} />
      <PrintHeading title="Vouchers" subtitle={periodText(period)} />
      <Card padded={false} className={error || actionError ? 'mt-3' : ''}>
        {!list ? (error ? null : <Spinner />) : (
          <VoucherList ctx={ctx} rows={rows} tblOffset={150}
            empty={<Empty title={list.length ? 'No vouchers match' : 'No vouchers in this period'}
              hint={list.length ? undefined : 'Project income, expenses and profit payments post on their own. Enter everything else here: opening balances, capital, loans, assets, depreciation, cash to bank.'}
              action={list.length ? undefined : newButton} />}
            actions={row => {
              const j = byId.get(row.key);
              return j && <>
                <button className="btn-icon" title="Edit" onClick={() => setModal(j)}><Pencil className="h-3.5 w-3.5" /></button>
                <button className="btn-icon hover:!text-red-600" title="Delete" onClick={() => remove(j)}><Trash2 className="h-3.5 w-3.5" /></button>
              </>;
            }} />
        )}
      </Card>
      {modal && <VoucherModal ctx={ctx} journal={modal === 'new' ? null : modal} onClose={close} onSaved={saved} />}
    </div>
  );
}

interface LineDraft { key: number; account_id: number | null; project_id: string; description: string; debit: string; credit: string }
let lineKey = 0;
const blankLine = (): LineDraft => ({ key: ++lineKey, account_id: null, project_id: '', description: '', debit: '', credit: '' });
const toCents = (s: string) => Math.round((Number(s) || 0) * 100);

export function VoucherModal({ ctx, journal, onClose, onSaved }: { ctx: AccountsCtx; journal: Journal | null; onClose: () => void; onSaved: () => void }) {
  const { meta, accounts } = ctx;
  const [type, setType] = useState<VoucherType>(journal?.voucher_type || 'journal');
  const [day, setDay] = useState(journal?.date || (ctx.period.to < meta.today ? ctx.period.to : meta.today));
  const [reference, setReference] = useState(journal?.reference || '');
  const [narration, setNarration] = useState(journal?.narration || '');
  const [lines, setLines] = useState<LineDraft[]>(() => journal
    ? journal.lines.map(l => ({ key: ++lineKey, account_id: l.account_id, project_id: l.project_id ? String(l.project_id) : '',
        description: l.description || '', debit: l.debit ? String(l.debit) : '', credit: l.credit ? String(l.credit) : '' }))
    : [blankLine(), blankLine()]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const debit = lines.reduce((s, l) => s + toCents(l.debit), 0);
  const credit = lines.reduce((s, l) => s + toCents(l.credit), 0);
  const diff = debit - credit;
  const typeOf = (id: number | null) => accounts.find(a => a.id === id)?.type;
  const needsProject = (l: LineDraft) => { const t = typeOf(l.account_id); return t === 'income' || t === 'expense'; };

  const set = (key: number, patch: Partial<LineDraft>) => setLines(ls => ls.map(l => (l.key === key ? { ...l, ...patch } : l)));
  /** A new line starts with whatever amount would balance the voucher. */
  const addLine = () => setLines(ls => [...ls, { ...blankLine(), debit: diff < 0 ? (-diff / 100).toFixed(2) : '', credit: diff > 0 ? (diff / 100).toFixed(2) : '' }]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const used = lines.filter(l => l.account_id || toCents(l.debit) || toCents(l.credit));
    const missing = used.find(l => needsProject(l) && !l.project_id);
    if (missing) { setError(`Pick a project for "${accounts.find(a => a.id === missing.account_id)?.name}": income and expenses always belong to a project.`); return; }
    const body = {
      voucher_type: type, date: day, reference, narration,
      lines: used.map(l => ({ account_id: l.account_id, project_id: l.project_id || null, description: l.description, debit: l.debit || 0, credit: l.credit || 0 })),
    };
    setBusy(true);
    try {
      if (journal) await api(`/accounts/journals/${journal.id}`, { method: 'PUT', body });
      else await api('/accounts/journals', { body });
      onSaved();
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  };

  const status = debit === 0 && credit === 0 ? { ok: false, text: 'Debits must equal credits' }
    : diff === 0 ? { ok: true, text: 'Balanced' }
    : { ok: false, text: `${diff > 0 ? 'Credits' : 'Debits'} short by ${amt(Math.abs(diff) / 100)}` };

  return (
    <Modal title={journal ? `Edit voucher ${journal.entry_no}` : 'New voucher'} onClose={onClose} wide="xl">
      <form onSubmit={submit} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-4">
          <Field label="Type" hint={TYPE_HINT[type]} className="sm:col-span-2">
            <select className="input" value={type} onChange={e => setType(e.target.value as VoucherType)}>
              {meta.voucher_types.map(t => <option key={t} value={t}>{VOUCHER_LABEL[t]}</option>)}
            </select>
          </Field>
          <Field label="Date"><input type="date" className="input" required value={day} onChange={e => setDay(e.target.value)} /></Field>
          <Field label="Reference"><input className="input" value={reference} maxLength={100} placeholder="Cheque / bill no." onChange={e => setReference(e.target.value)} /></Field>
        </div>

        <div className="overflow-x-auto rounded-md border border-line">
          <table className="w-full min-w-[720px] text-[13px]">
            <thead><tr className="bg-slate-50 text-left text-[11px] font-medium uppercase tracking-wide text-ink-3">
              <th className="px-2.5 py-1.5">Account</th><th className="px-2.5 py-1.5">Project</th><th className="px-2.5 py-1.5">Note</th>
              <th className="px-2.5 py-1.5 text-right">Debit</th><th className="px-2.5 py-1.5 text-right">Credit</th><th className="w-8" />
            </tr></thead>
            <tbody>
              {lines.map(l => (
                <tr key={l.key} className="border-t border-line">
                  <td className="w-[30%] px-1.5 py-1"><AccountSelect accounts={accounts} value={l.account_id} onChange={id => set(l.key, { account_id: id })} /></td>
                  <td className="w-[20%] px-1.5 py-1">
                    <select className={`input ${needsProject(l) && !l.project_id ? '!border-amber-400' : ''}`} value={l.project_id} aria-label="Project"
                      onChange={e => set(l.key, { project_id: e.target.value })}>
                      <option value="">{needsProject(l) ? 'Pick a project' : 'No project'}</option>
                      {meta.projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                  </td>
                  <td className="px-1.5 py-1"><input className="input" value={l.description} maxLength={500} aria-label="Line note" onChange={e => set(l.key, { description: e.target.value })} /></td>
                  <td className="w-[14%] px-1.5 py-1"><input className="input text-right tabular-nums" type="number" min="0" step="0.01" inputMode="decimal" aria-label="Debit" value={l.debit}
                    onChange={e => set(l.key, { debit: e.target.value, credit: e.target.value ? '' : l.credit })} /></td>
                  <td className="w-[14%] px-1.5 py-1"><input className="input text-right tabular-nums" type="number" min="0" step="0.01" inputMode="decimal" aria-label="Credit" value={l.credit}
                    onChange={e => set(l.key, { credit: e.target.value, debit: e.target.value ? '' : l.debit })} /></td>
                  <td className="pr-1.5 text-right">
                    {lines.length > 2 && <button type="button" className="btn-icon" title="Remove line" onClick={() => setLines(ls => ls.filter(x => x.key !== l.key))}><X className="h-3.5 w-3.5" /></button>}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-line bg-slate-50 font-semibold">
                <td className="px-2.5 py-1.5" colSpan={2}>
                  <button type="button" className="inline-flex items-center gap-1 font-medium text-brand-600 hover:text-brand-700" onClick={addLine}><Plus className="h-3.5 w-3.5" />Add line</button>
                </td>
                <td className={`px-2.5 py-1.5 text-right text-xs font-medium ${status.ok ? 'text-emerald-700' : 'text-amber-700'}`}>{status.text}</td>
                <td className="px-2.5 py-1.5 text-right tabular-nums">{amt(debit / 100)}</td>
                <td className="px-2.5 py-1.5 text-right tabular-nums">{amt(credit / 100)}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>

        <Field label="Narration"><textarea className="input min-h-[56px]" value={narration} maxLength={1000} placeholder="What this voucher is for" onChange={e => setNarration(e.target.value)} /></Field>
        <ErrorBanner message={error} />
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn-primary" disabled={busy || diff !== 0 || debit === 0}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}{journal ? 'Save voucher' : 'Post voucher'}</button>
        </div>
      </form>
    </Modal>
  );
}
