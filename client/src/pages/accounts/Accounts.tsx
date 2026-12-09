import { useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { CheckCircle2, AlertTriangle, Info, Loader2, Plus } from 'lucide-react';
import { api } from '../../lib/api';
import type { Account, AccountsMeta, AccountsOverview, ProfitLoss as PL } from '../../lib/types';
import { currencyCode, date } from '../../lib/format';
import { Card, ErrorBanner, Field, FormModal, KpiStrip, Spinner } from '../../components/ui';
import { Head, TABS, amt, amt0, defaultPeriod, drcr, fyOf, periodOptions, periodQuery, useApi, type AccountsCtx, type Period, type Tab } from './shared';
import Vouchers, { VoucherModal } from './Vouchers';
import { DayBook, Ledger } from './Books';
import { BalanceSheet, ProfitLoss, TrialBalance } from './Statements';
import Chart from './Chart';

/**
 * Accounts module for the accountant and admins. The books are double entry: project income and
 * expenses and profit payments post automatically; everything else is entered as a voucher.
 * Each page has its own URL (/accounts/vouchers, /accounts/balance …) and its own menu entry.
 */
export default function Accounts() {
  const { tab: tabParam } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const tab: Tab = TABS.find(t => t === tabParam) || 'overview';
  const meta = useApi<AccountsMeta>('/accounts/meta', { keep: true });
  const [chosen, setChosen] = useState<Period | null>(null);
  // A link may ask for a period (?period=all), e.g. the dashboard's all-time figures.
  const asked = params.get('period');
  const [applied, setApplied] = useState<string | null>(null);
  if (meta.data && asked && applied !== asked) {
    setApplied(asked);
    const option = periodOptions(meta.data).find(o => o.key === asked);
    if (option) setChosen(option);
  }
  const period = chosen ?? (meta.data ? defaultPeriod(meta.data) : null);
  const accounts = useApi<Account[]>(period ? `/accounts?to=${period.to}` : null, { keep: true });

  if (meta.error || accounts.error) return <ErrorBanner message={meta.error || accounts.error} />;
  if (!meta.data || !period || !accounts.data) return <Spinner />;

  const go: AccountsCtx['go'] = (t, extra = {}) => {
    const query = new URLSearchParams(extra).toString();
    navigate(`/accounts${t === 'overview' ? '' : `/${t}`}${query ? `?${query}` : ''}`);
  };
  const ctx: AccountsCtx = {
    meta: meta.data, accounts: accounts.data, period, setPeriod: setChosen, resetPeriod: () => setChosen(null), go,
    reloadAccounts: accounts.reload, reloadMeta: meta.reload,
    openLedger: id => go('ledger', { account: String(id) }),
    openSource: (src, srcId, projectId) => {
      if (src === 'J') go('vouchers', { edit: String(srcId) });
      else if (src === 'D') navigate('/distributions');
      else navigate(projectId ? `/projects/${projectId}` : '/projects');
    },
  };

  switch (tab) {
    case 'vouchers': return <Vouchers ctx={ctx} editId={Number(params.get('edit')) || null} />;
    case 'daybook': return <DayBook ctx={ctx} />;
    case 'ledger': return <Ledger ctx={ctx} accountId={Number(params.get('account')) || null} />;
    case 'trial': return <TrialBalance ctx={ctx} />;
    case 'pnl': return <ProfitLoss ctx={ctx} />;
    case 'balance': return <BalanceSheet ctx={ctx} />;
    case 'chart': return <Chart ctx={ctx} />;
    case 'settings': return <SettingsPage ctx={ctx} />;
    default: return <Overview ctx={ctx} />;
  }
}

// ----- Overview -----

function Check({ tone, title, children, action }: { tone: 'ok' | 'warn' | 'info'; title: string; children?: ReactNode; action?: ReactNode }) {
  const icon = tone === 'ok' ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : tone === 'warn' ? <AlertTriangle className="h-4 w-4 text-amber-500" /> : <Info className="h-4 w-4 text-brand-500" />;
  return (
    <li className="flex items-start gap-2.5 px-4 py-2.5">
      <div className="mt-0.5 shrink-0">{icon}</div>
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-medium">{title}</div>
        {children && <div className="text-xs leading-relaxed text-ink-2">{children}</div>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </li>
  );
}
const linkBtn = 'text-xs font-medium text-brand-600 hover:text-brand-700 whitespace-nowrap';

function Overview({ ctx }: { ctx: AccountsCtx }) {
  const { period, meta, accounts } = ctx;
  const { data: o, error, reload } = useApi<AccountsOverview>(`/accounts/overview?to=${period.to}`, { keep: true });
  const { data: pl } = useApi<PL>(`/accounts/profit-loss?${periodQuery(period)}`, { keep: true });
  const [modal, setModal] = useState<null | 'voucher' | 'allocate'>(null);
  const [note, setNote] = useState<string | null>(null);

  if (error) return <ErrorBanner message={error} />;
  if (!o) return <Spinner />;
  const fy = fyOf(o.as_at, meta.settings.fy_start_month);
  const cur = currencyCode();
  const tagged = o.tagged_cash + o.tagged_bank;
  const pick = (re: RegExp) => o.money.find(a => !a.system_key && re.test(a.name))?.id ?? '';
  const refresh = () => { reload(); ctx.reloadAccounts(); ctx.reloadMeta(); };
  const moneyOptions = accounts.filter(a => a.subtype === 'cash_bank' && !a.system_key && a.is_active).map(a => ({ value: a.id, label: a.name }));
  const mainMoney = [...o.money].sort((a, b) => Math.abs(b.balance) - Math.abs(a.balance))[0];
  const expenses = (pl?.expense.groups.flatMap(g => g.accounts) || []).filter(a => a.id && a.amount > 0).sort((a, b) => b.amount - a.amount);
  const top = expenses.slice(0, 7);
  const maxExpense = top[0]?.amount || 1;

  return (
    <div>
      <Head ctx={ctx} title="Books overview" note={`As at ${date(o.as_at)}`}
        actions={<button className="btn-primary" onClick={() => setModal('voucher')}><Plus className="h-4 w-4" />New voucher</button>} />

      <KpiStrip items={[
        { label: 'Cash & bank', value: amt0(o.cash_bank), hint: `${cur} · ${o.money.length} accounts`, onClick: () => (mainMoney ? ctx.openLedger(mainMoney.id) : ctx.go('ledger')) },
        { label: 'Total assets', value: amt0(o.assets), hint: 'Balance sheet', onClick: () => ctx.go('balance') },
        { label: 'Liabilities', value: amt0(o.liabilities), hint: o.deposits ? `Tenant deposits ${amt0(o.deposits)}` : 'Balance sheet', onClick: () => (o.deposits ? ctx.openLedger(o.deposits_id) : ctx.go('balance')) },
        { label: 'Equity', value: amt0(o.equity), hint: 'Assets less liabilities', onClick: () => ctx.go('balance') },
        { label: `Profit · ${fy.label}`, value: amt0(o.profit), tone: o.profit >= 0 ? 'pos' : 'neg', hint: `Income ${amt0(o.income)} · expenses ${amt0(o.expense)}`, onClick: () => ctx.go('pnl') },
      ]} />

      <div className="mt-3 grid gap-3 lg:grid-cols-3">
        <Card padded={false} title="Cash & bank" actions={<button className={linkBtn} onClick={() => ctx.go('ledger')}>Ledgers</button>}>
          <table className="tbl tbl-dense">
            <tbody>
              {o.money.map(a => (
                <tr key={a.id} className="clickable" onClick={() => ctx.openLedger(a.id)}>
                  <td><span className="font-medium">{a.name}</span></td>
                  <td className="num">{drcr(a.balance)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr><td>Total</td><td className="num">{drcr(o.cash_bank)}</td></tr></tfoot>
          </table>
        </Card>

        <Card padded={false} title={`Largest expenses · ${period.label}`} actions={<button className={linkBtn} onClick={() => ctx.go('pnl')}>Profit &amp; loss</button>}>
          {top.length === 0 ? <div className="px-4 py-6 text-center text-[13px] text-ink-3">No expenses in this period.</div> : (
            <ul className="px-4 py-2.5">
              {top.map(a => (
                <li key={a.id}>
                  <button className="group block w-full py-1 text-left" onClick={() => ctx.openLedger(a.id!)}>
                    <div className="flex justify-between gap-3 text-[13px]"><span className="truncate group-hover:text-brand-600">{a.name}</span><span className="tabular-nums text-ink-2">{amt0(a.amount)}</span></div>
                    <div className="mt-1 h-1 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-series-expense" style={{ width: `${Math.max(2, (a.amount / maxExpense) * 100)}%` }} /></div>
                  </button>
                </li>
              ))}
              {expenses.length > top.length && <li className="pt-1 text-xs text-ink-3">and {expenses.length - top.length} more</li>}
            </ul>
          )}
        </Card>

        <Card padded={false} title="Health of the books">
          <ul className="divide-y divide-line">
            {Math.abs(o.difference) < 0.005
              ? <Check tone="ok" title="Books balance" action={<button className={linkBtn} onClick={() => ctx.go('trial')}>Trial balance</button>} />
              : <Check tone="warn" title={`Out of balance by ${amt(Math.abs(o.difference))}`} action={<button className={linkBtn} onClick={() => ctx.go('trial')}>Trial balance</button>} />}
            {Math.abs(o.unallocated) >= 0.005 && (
              <Check tone="warn" title={`${amt0(o.unallocated)} not on a named account`} action={<button className={linkBtn} onClick={() => ctx.openLedger(o.unallocated_id)}>View</button>}>
                Receipts and payments entered without a cash or bank account.
              </Check>
            )}
            {tagged > 0 && (
              <Check tone="info" title={`${tagged} entries marked [Cash] or [Bank]`} action={<button className={linkBtn} onClick={() => setModal('allocate')}>Allocate</button>}>
                Post them to your cash and bank accounts in one step.
              </Check>
            )}
            {Math.abs(o.suspense) >= 0.005 && (
              <Check tone="warn" title={`Suspense holds ${amt0(Math.abs(o.suspense))}`} action={<button className={linkBtn} onClick={() => ctx.openLedger(o.suspense_id)}>View</button>}>
                Reclassify with a journal voucher.
              </Check>
            )}
            {o.journal_count === 0 && (
              <Check tone="info" title="No opening balances yet" action={<button className={linkBtn} onClick={() => setModal('voucher')}>Enter</button>}>
                Building, capital, loans and bank balances.
              </Check>
            )}
            <Check tone={o.locked_until ? 'ok' : 'info'} title={o.locked_until ? `Locked up to ${date(o.locked_until)}` : 'No period locked'}
              action={<button className={linkBtn} onClick={() => ctx.go('settings')}>Settings</button>} />
          </ul>
          {note && <p className="border-t border-line px-4 py-2 text-xs text-emerald-700">{note}</p>}
        </Card>
      </div>

      {modal === 'voucher' && <VoucherModal ctx={ctx} journal={null} onClose={() => setModal(null)} onSaved={() => { setModal(null); refresh(); }} />}
      {modal === 'allocate' && (
        <FormModal title="Allocate tagged entries" submitLabel="Allocate" onClose={() => setModal(null)}
          initial={{ cash_account_id: pick(/cash/i), bank_account_id: pick(/bank/i) }}
          fields={[
            { name: 'cash_account_id', label: `Post the ${o.tagged_cash} [Cash] entries to`, type: 'select', options: moneyOptions },
            { name: 'bank_account_id', label: `Post the ${o.tagged_bank} [Bank] entries to`, type: 'select', options: moneyOptions,
              hint: 'Only entries with no account yet are changed. Leave a box empty to skip it. Locked periods are left alone.' },
          ]}
          onSubmit={async v => {
            const r = await api<{ cash: number; bank: number }>('/accounts/allocate-tagged', { body: v });
            setNote(`Allocated ${r.cash} cash and ${r.bank} bank entries.`);
            setModal(null); refresh();
          }} />
      )}
    </div>
  );
}

// ----- Settings -----

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function SettingsPage({ ctx }: { ctx: AccountsCtx }) {
  const { settings } = ctx.meta;
  const [month, setMonth] = useState(String(settings.fy_start_month));
  const [lock, setLock] = useState(settings.books_locked_until);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null); setSaved(false); setBusy(true);
    try {
      await api('/accounts/settings', { method: 'PUT', body: { fy_start_month: month, books_locked_until: lock } });
      setSaved(true); ctx.reloadMeta(); ctx.resetPeriod();
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  };

  return (
    <div>
      <Head ctx={ctx} title="Accounting settings" note="Financial year and period lock" period={false} />
      <Card className="max-w-xl">
        <form onSubmit={submit} className="space-y-4">
          <Field label="Financial year starts in" hint="April for an April to March year.">
            <select className="input" value={month} onChange={e => setMonth(e.target.value)}>
              {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
            </select>
          </Field>
          <Field label="Lock the books up to" hint="Entries dated on or before this day cannot be added, changed or deleted. Clear to unlock.">
            <div className="flex gap-2">
              <input type="date" className="input" value={lock} onChange={e => setLock(e.target.value)} />
              {lock && <button type="button" className="btn-secondary" onClick={() => setLock('')}>Clear</button>}
            </div>
          </Field>
          <ErrorBanner message={error} />
          <div className="flex items-center gap-3">
            <button type="submit" className="btn-primary" disabled={busy}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}Save</button>
            {saved && <span className="text-xs text-emerald-700">Saved</span>}
          </div>
        </form>
      </Card>
    </div>
  );
}
