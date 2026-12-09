import { Fragment, useCallback, useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { ChevronDown, ChevronRight, Download, Printer } from 'lucide-react';
import { api } from '../../lib/api';
import { numberLocale, date as fmtDate } from '../../lib/format';
import type { Account, AccountsMeta, AccountType, LedgerSource } from '../../lib/types';
import { Badge, Pager, usePaged } from '../../components/ui';

export type Tab = 'overview' | 'vouchers' | 'daybook' | 'ledger' | 'trial' | 'pnl' | 'balance' | 'chart' | 'settings';
export const TABS: Tab[] = ['overview', 'vouchers', 'daybook', 'ledger', 'trial', 'pnl', 'balance', 'chart', 'settings'];

/** What every page of the accounts module gets from the shell. */
export interface AccountsCtx {
  meta: AccountsMeta;
  /** Chart of accounts with balances as at the end of the chosen period */
  accounts: Account[];
  period: Period;
  setPeriod: (p: Period) => void;
  /** Back to the default period, e.g. after the financial year setting changes */
  resetPeriod: () => void;
  reloadAccounts: () => void;
  reloadMeta: () => void;
  go: (tab: Tab, extra?: Record<string, string>) => void;
  openLedger: (accountId: number) => void;
  /** Opens the entry a posting came from: the voucher, the project, or the profit payments page. */
  openSource: (src: LedgerSource, srcId: number, projectId: number | null) => void;
}

export const TYPE_ORDER: AccountType[] = ['asset', 'liability', 'equity', 'income', 'expense'];
export const TYPE_LABEL: Record<AccountType, string> = { asset: 'Assets', liability: 'Liabilities', equity: 'Equity', income: 'Income', expense: 'Expenses' };
export const VOUCHER_LABEL: Record<string, string> = {
  journal: 'Journal', receipt: 'Receipt', payment: 'Payment', contra: 'Contra', opening: 'Opening', distribution: 'Profit paid',
};
const VOUCHER_TONE: Record<string, string> = { receipt: 'income', payment: 'expense', distribution: 'admin', journal: 'planning', contra: 'neutral', opening: 'neutral' };
export const VoucherBadge = ({ type }: { type: string }) => <Badge tone={VOUCHER_TONE[type] || 'neutral'}>{VOUCHER_LABEL[type] || type}</Badge>;

// ----- Amounts -----

const clean = (n: number | null | undefined) => { const v = Number(n) || 0; return Math.abs(v) < 0.005 ? 0 : v; };
const locale = numberLocale;
/** 1,23,456.00 for rupees, 123,456.00 otherwise. Statements always show two decimals. */
export const amt = (n: number | null | undefined) => new Intl.NumberFormat(locale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(clean(n));
/** Whole units, for headline figures */
export const amt0 = (n: number | null | undefined) => new Intl.NumberFormat(locale(), { maximumFractionDigits: 0 }).format(clean(n));
/** Blank instead of 0.00, for debit/credit columns */
export const amtOrBlank = (n: number | null | undefined) => (clean(n) ? amt(n) : '');
/** Negative amounts in brackets, the way statements show them */
export const signed = (n: number | null | undefined) => (clean(n) < 0 ? `(${amt(-clean(n))})` : amt(n));
/** Statement cell: a dash for nil, brackets for negative */
export const cell = (n: number | null | undefined) => (clean(n) ? signed(n) : '–');
/** A debit-positive balance as "1,200.00 Dr" / "1,200.00 Cr" */
export const drcr = (n: number | null | undefined) => (clean(n) ? `${amt(Math.abs(clean(n)))} ${clean(n) > 0 ? 'Dr' : 'Cr'}` : amt(0));

// ----- Periods -----

export interface Period { key: string; label: string; /** YYYY-MM-DD, or 'all' for the beginning */ from: string; to: string }

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => d.toISOString().slice(0, 10);
const utc = (s: string) => new Date(`${s}T00:00:00Z`);

/** The financial year containing `day`. */
export function fyOf(day: string, startMonth: number) {
  const y = Number(day.slice(0, 4)), m = Number(day.slice(5, 7));
  const startYear = m >= startMonth ? y : y - 1;
  const from = `${startYear}-${pad(startMonth)}-01`;
  const end = utc(`${startYear + 1}-${pad(startMonth)}-01`);
  end.setUTCDate(end.getUTCDate() - 1);
  const label = startMonth === 1 ? `Year ${startYear}` : `FY ${startYear}-${String(startYear + 1).slice(2)}`;
  return { from, to: iso(end), label, startYear };
}

/** Financial years that have entries (newest first), then months, all time. */
export function periodOptions(meta: AccountsMeta): Period[] {
  const { today } = meta;
  const m = meta.settings.fy_start_month;
  const current = fyOf(today, m);
  const first = fyOf(meta.first_date && meta.first_date < today ? meta.first_date : today, m);
  const last = fyOf(meta.last_date && meta.last_date > today ? meta.last_date : today, m);
  const out: Period[] = [];
  for (let y = last.startYear; y >= first.startYear; y--) {
    const fy = fyOf(`${y}-${pad(m)}-01`, m);
    // The running year stops at today so the balance sheet is not drawn at a future date.
    const isCurrent = fy.from === current.from;
    out.push({ key: `fy${y}`, label: isCurrent ? `${fy.label} to date` : fy.label, from: fy.from, to: isCurrent ? today : fy.to });
  }
  const monthStart = `${today.slice(0, 8)}01`;
  const prevEnd = utc(monthStart); prevEnd.setUTCDate(0);
  out.push({ key: 'month', label: 'This month', from: monthStart, to: today });
  out.push({ key: 'lastmonth', label: 'Last month', from: `${iso(prevEnd).slice(0, 8)}01`, to: iso(prevEnd) });
  out.push({ key: 'all', label: 'All time', from: 'all', to: today });
  return out;
}

/** Starts on the latest financial year that has entries, so the first screen is never empty. */
export function defaultPeriod(meta: AccountsMeta): Period {
  const options = periodOptions(meta);
  const latest = meta.last_date && meta.last_date < meta.today ? meta.last_date : meta.today;
  const fy = fyOf(latest, meta.settings.fy_start_month);
  return options.find(o => o.key === `fy${fy.startYear}`) || options[0];
}

export const periodQuery = (p: Period) => `from=${p.from}&to=${p.to}`;
export const periodText = (p: Period) => (p.from === 'all' ? `Up to ${fmtDate(p.to)}` : `${fmtDate(p.from)} – ${fmtDate(p.to)}`);

/** One select for the usual periods; the two date boxes appear only for a custom range. */
export function PeriodPicker({ meta, value, onChange }: { meta: AccountsMeta; value: Period; onChange: (p: Period) => void }) {
  const options = periodOptions(meta);
  const custom = (patch: Partial<Period>) => onChange({ ...value, ...patch, key: 'custom', label: 'Custom range' });
  return (
    <div className="flex items-center gap-1.5">
      <select className="input !w-auto font-medium" value={value.key} aria-label="Period"
        onChange={e => { const o = options.find(x => x.key === e.target.value); if (o) onChange(o); else custom({}); }}>
        {options.map(o => <option key={o.key} value={o.key}>{o.label}</option>)}
        <option value="custom">Custom range…</option>
      </select>
      {value.key === 'custom' && <>
        <input type="date" className="input !w-auto" aria-label="From" value={value.from === 'all' ? '' : value.from} max={value.to}
          onChange={e => custom({ from: e.target.value || 'all' })} />
        <span className="text-xs text-ink-3">to</span>
        <input type="date" className="input !w-auto" aria-label="To" value={value.to} min={value.from === 'all' ? undefined : value.from}
          onChange={e => e.target.value && custom({ to: e.target.value })} />
      </>}
    </div>
  );
}

// ----- Page furniture -----

/**
 * The single header row of an accounts page: title on the left, then filters, the period and
 * the page's actions on the right. Hidden on paper, where PrintHeading takes over.
 */
export function Head({ ctx, title, note, children, actions, period = true }:
  { ctx: AccountsCtx; title: string; note?: ReactNode; children?: ReactNode; actions?: ReactNode; period?: boolean }) {
  return (
    <div className="mb-3 flex flex-wrap items-center gap-x-2 gap-y-2 print:hidden">
      <div className="mr-auto min-w-0 pr-2">
        <h1 className="text-lg font-semibold leading-6 tracking-tight">{title}</h1>
        <div className="text-xs text-ink-2">{note ?? (period ? periodText(ctx.period) : null)}</div>
      </div>
      {children}
      {period && <PeriodPicker meta={ctx.meta} value={ctx.period} onChange={ctx.setPeriod} />}
      {actions}
    </div>
  );
}

export function ExportPrint({ onExport }: { onExport?: () => void }) {
  return (
    <>
      {onExport && <button className="btn-secondary" onClick={onExport} title="Download for Excel"><Download className="h-4 w-4" />Export</button>}
      <button className="btn-secondary" onClick={() => window.print()} title="Print or save as PDF"><Printer className="h-4 w-4" />Print</button>
    </>
  );
}

/** Heading that only appears on paper, where the page chrome is hidden. */
export function PrintHeading({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="hidden print:block mb-4 text-center">
      <div className="text-lg font-semibold">Rahazone</div>
      <div className="font-medium">{title}</div>
      {subtitle && <div className="text-sm">{subtitle}</div>}
    </div>
  );
}

/** Sets how much screen height sits outside a `.tbl-scroll` table, so the table fills the rest. */
export const offset = (px: number) => ({ '--tbl-offset': `${px}px` }) as CSSProperties;

// ----- Data loading -----

/** GETs `path` and re-fetches when it changes or `reload()` is called. Old data stays on screen during a reload. */
export function useApi<T>(path: string | null, opts: { keep?: boolean } = {}) {
  const [state, setState] = useState<{ path: string | null; data: T | null; error: string | null }>({ path: null, data: null, error: null });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!path) return;
    let live = true;
    api<T>(path)
      .then(data => { if (live) setState({ path, data, error: null }); })
      .catch(e => { if (live) setState({ path, data: null, error: (e as Error).message }); });
    return () => { live = false; };
  }, [path, tick]);
  const reload = useCallback(() => setTick(t => t + 1), []);
  const current = state.path === path;
  // `keep` leaves the previous answer on screen while a different path loads (no flash of a spinner).
  return { data: current || opts.keep ? state.data : null, error: current ? state.error : null, reload };
}

// ----- Export -----

type Cell = string | number | null | undefined;

/** Downloads rows as a CSV file that opens cleanly in Excel. */
export function downloadCsv(name: string, rows: Cell[][]) {
  const esc = (v: Cell) => {
    if (v == null) return '';
    if (typeof v === 'number') return String(Math.round(v * 100) / 100);
    // Text that Excel would read as a formula is prefixed so it stays text.
    const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const blob = new Blob(['﻿' + rows.map(r => r.map(esc).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ----- Pickers -----

export function AccountSelect({ accounts, value, onChange, placeholder = 'Select account', className = 'input' }:
  { accounts: Account[]; value: number | null; onChange: (id: number | null) => void; placeholder?: string; className?: string }) {
  return (
    <select className={className} value={value ?? ''} aria-label="Account" onChange={e => onChange(e.target.value ? Number(e.target.value) : null)}>
      <option value="">{placeholder}</option>
      {TYPE_ORDER.map(t => {
        const list = accounts.filter(a => a.type === t && (a.is_active || a.id === value));
        return list.length === 0 ? null : (
          <optgroup key={t} label={TYPE_LABEL[t]}>
            {list.map(a => <option key={a.id} value={a.id}>{a.code ? `${a.code} · ` : ''}{a.name}</option>)}
          </optgroup>
        );
      })}
    </select>
  );
}

export function ProjectSelect({ meta, value, onChange, placeholder = 'All projects', className = 'input !w-auto' }:
  { meta: AccountsMeta; value: number | null; onChange: (id: number | null) => void; placeholder?: string; className?: string }) {
  return (
    <select className={className} value={value ?? ''} aria-label="Project" onChange={e => onChange(e.target.value ? Number(e.target.value) : null)}>
      <option value="">{placeholder}</option>
      {meta.projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
    </select>
  );
}

// ----- Voucher list: one line per voucher, opened to see its postings -----

export interface VoucherRow {
  key: string; date: string; no: string; type: string; narration: string | null; reference?: string | null; amount: number;
  lines: { account_id: number; account: string; project?: string | null; note?: string | null; debit: number; credit: number }[];
}

const side = (row: VoucherRow, key: 'debit' | 'credit') => {
  const lines = row.lines.filter(l => l[key] > 0);
  return { first: lines[0]?.account || '', more: Math.max(0, lines.length - 1) };
};

/** Text a voucher can be searched by */
export const voucherText = (v: VoucherRow) => `${v.no} ${v.narration || ''} ${v.reference || ''} ${v.lines.map(l => `${l.account} ${l.project || ''}`).join(' ')}`.toLowerCase();

export function VoucherList({ ctx, rows, empty, onOpen, actions, pageSize = 15, tblOffset = 232 }: {
  ctx: AccountsCtx; rows: VoucherRow[]; empty: ReactNode; onOpen?: (row: VoucherRow) => void;
  actions?: (row: VoucherRow) => ReactNode; pageSize?: number; tblOffset?: number;
}) {
  const [openKey, setOpenKey] = useState<string | null>(null);
  const paged = usePaged(rows, pageSize);
  const total = rows.reduce((s, v) => s + v.amount, 0);
  if (rows.length === 0) return <>{empty}</>;
  const cols = actions ? 8 : 7;

  return (
    <>
      <div className="tbl-scroll" style={offset(tblOffset)}>
        <table className="tbl tbl-dense">
          <thead><tr>
            <th className="w-8" /><th>Date</th><th>Voucher</th><th>Type</th><th>Debit</th><th>Credit</th><th>Narration</th><th className="num">Amount</th>
            {actions && <th className="print:hidden" />}
          </tr></thead>
          <tbody>
            {paged.rows.map(v => {
              const open = openKey === v.key;
              const dr = side(v, 'debit'), cr = side(v, 'credit');
              return (
                <Fragment key={v.key}>
                  <tr className="clickable" onClick={() => setOpenKey(open ? null : v.key)}>
                    <td className="!pr-0 text-ink-3">{open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}</td>
                    <td className="whitespace-nowrap">{fmtDate(v.date)}</td>
                    <td className="whitespace-nowrap font-medium">{v.no}</td>
                    <td><VoucherBadge type={v.type} /></td>
                    <td className="max-w-[190px] truncate" title={dr.first}>{dr.first}{dr.more > 0 && <span className="ml-1 text-xs text-ink-3">+{dr.more}</span>}</td>
                    <td className="max-w-[190px] truncate" title={cr.first}>{cr.first}{cr.more > 0 && <span className="ml-1 text-xs text-ink-3">+{cr.more}</span>}</td>
                    <td className="max-w-[260px] truncate text-ink-2" title={v.narration || undefined}>{v.narration}</td>
                    <td className="num font-medium">{amt(v.amount)}</td>
                    {actions && <td className="whitespace-nowrap text-right print:hidden" onClick={e => e.stopPropagation()}>{actions(v)}</td>}
                  </tr>
                  {open && (
                    <tr>
                      <td colSpan={cols} className="!bg-slate-50/70 !px-0 !py-0">
                        <div className="border-l-2 border-brand-500 py-2 pl-11 pr-3">
                          <table className="w-full max-w-3xl text-[13px]">
                            <tbody>
                              {v.lines.map((l, i) => (
                                <tr key={i}>
                                  <td className={`py-1 ${l.credit > 0 ? 'pl-6' : ''}`}>
                                    <button className="text-left hover:text-brand-600" onClick={() => ctx.openLedger(l.account_id)}>{l.account}</button>
                                    {l.project && <span className="ml-2 text-xs text-ink-3">{l.project}</span>}
                                    {l.note && l.note !== v.narration && <span className="ml-2 text-xs text-ink-3">{l.note}</span>}
                                  </td>
                                  <td className="w-32 py-1 text-right tabular-nums">{l.debit > 0 && `${amt(l.debit)} Dr`}</td>
                                  <td className="w-32 py-1 text-right tabular-nums">{l.credit > 0 && `${amt(l.credit)} Cr`}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                          <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-2">
                            {v.narration && <span className="max-w-3xl">{v.narration}</span>}
                            {v.reference && <span className="text-ink-3">Ref {v.reference}</span>}
                            {onOpen && <button className="font-medium text-brand-600 hover:text-brand-700 print:hidden" onClick={() => onOpen(v)}>Open entry</button>}
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
          <tfoot><tr>
            <td colSpan={7}>{rows.length} voucher{rows.length === 1 ? '' : 's'}</td>
            <td className="num">{amt(total)}</td>
            {actions && <td className="print:hidden" />}
          </tr></tfoot>
        </table>
      </div>
      <Pager paged={paged} noun="vouchers" />
    </>
  );
}
