import { Fragment, useMemo, useState } from 'react';
import { CheckCircle2, AlertTriangle, ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown } from 'lucide-react';
import type { AccountType, BalanceSheet as BS, ProfitLoss as PL, StatementSection, TrialBalance as TB } from '../../lib/types';
import { date } from '../../lib/format';
import { Card, Empty, ErrorBanner, KpiStrip, SearchInput, Segmented, Spinner } from '../../components/ui';
import {
  ExportPrint, Head, PrintHeading, ProjectSelect, TYPE_LABEL, TYPE_ORDER, amt, amtOrBlank, cell, downloadCsv, offset, periodQuery, periodText,
  signed, useApi, type AccountsCtx,
} from './shared';

function Balanced({ difference }: { difference: number }) {
  return Math.abs(difference) < 0.005
    ? <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5" />Balanced</span>
    : <span className="inline-flex items-center gap-1 rounded-md bg-red-50 px-2 py-1 text-xs font-medium text-red-700"><AlertTriangle className="h-3.5 w-3.5" />Out by {amt(Math.abs(difference))}</span>;
}

// ----- Trial balance -----

export function TrialBalance({ ctx }: { ctx: AccountsCtx }) {
  const { period } = ctx;
  const { data, error } = useApi<TB>(`/accounts/trial-balance?${periodQuery(period)}`);
  const [view, setView] = useState<'closing' | 'movement'>('closing');
  const [search, setSearch] = useState('');
  const [closed, setClosed] = useState<Set<AccountType>>(new Set());
  const dr = (n: number) => (n > 0 ? n : 0), cr = (n: number) => (n < 0 ? -n : 0);
  const movement = view === 'movement';
  const q = search.trim().toLowerCase();
  const toggle = (t: AccountType) => setClosed(s => { const n = new Set(s); if (n.has(t)) n.delete(t); else n.add(t); return n; });

  const exportCsv = () => data && downloadCsv(`trial-balance-${period.to}.csv`, [
    ['Trial balance', periodText(period)],
    ['Code', 'Account', 'Type', 'Opening Dr', 'Opening Cr', 'Debit', 'Credit', 'Closing Dr', 'Closing Cr'],
    ...data.rows.map(r => [r.code, r.name, TYPE_LABEL[r.type], dr(r.opening) || '', cr(r.opening) || '', r.debit || '', r.credit || '', dr(r.closing) || '', cr(r.closing) || '']),
    ['', 'Total', '', data.totals.opening_debit, data.totals.opening_credit, data.totals.debit, data.totals.credit, data.totals.closing_debit, data.totals.closing_credit],
  ]);

  return (
    <div>
      <Head ctx={ctx} title="Trial balance" actions={<ExportPrint onExport={data ? exportCsv : undefined} />}>
        {data && <Balanced difference={data.difference} />}
        <SearchInput value={search} onChange={setSearch} placeholder="Find account" className="w-44" />
        <Segmented value={view} onChange={setView} options={[{ key: 'closing', label: 'Closing' }, { key: 'movement', label: 'With movement' }]} />
      </Head>
      <ErrorBanner message={error} />
      <PrintHeading title="Trial Balance" subtitle={periodText(period)} />
      <Card padded={false}>
        {!data ? (error ? null : <Spinner />) : data.rows.length === 0 ? <Empty title="No balances in this period" /> : (
          <div className="tbl-scroll" style={offset(106)}>
            <table className="tbl tbl-dense">
              <thead><tr>
                <th className="w-20">Code</th><th>Account</th>
                {movement && <><th className="num">Opening Dr</th><th className="num">Opening Cr</th><th className="num">Debit</th><th className="num">Credit</th></>}
                <th className="num">{movement ? 'Closing Dr' : 'Debit'}</th><th className="num">{movement ? 'Closing Cr' : 'Credit'}</th>
              </tr></thead>
              <tbody>
                {TYPE_ORDER.map(type => {
                  const all = data.rows.filter(r => r.type === type);
                  const rows = all.filter(r => !q || r.name.toLowerCase().includes(q) || (r.code || '').includes(q));
                  if (rows.length === 0) return null;
                  const open = !closed.has(type) || !!q;
                  const sum = (f: (n: number) => number) => all.reduce((s, r) => s + f(r.closing), 0);
                  return (
                    <Fragment key={type}>
                      <tr className="clickable" onClick={() => toggle(type)}>
                        <td colSpan={movement ? 6 : 2} className="!bg-slate-50/70 text-xs font-semibold uppercase tracking-wide text-ink-2">
                          <span className="inline-flex items-center gap-1">{open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}{TYPE_LABEL[type]}
                            <span className="font-normal normal-case tracking-normal text-ink-3">· {all.length}</span></span>
                        </td>
                        <td className="num !bg-slate-50/70 text-xs font-semibold text-ink-2">{amtOrBlank(sum(dr))}</td>
                        <td className="num !bg-slate-50/70 text-xs font-semibold text-ink-2">{amtOrBlank(sum(cr))}</td>
                      </tr>
                      {open && rows.map(r => (
                        <tr key={r.id}>
                          <td className="text-ink-3 tabular-nums">{r.code}</td>
                          <td><button className="text-left hover:text-brand-600" onClick={() => ctx.openLedger(r.id)}>{r.name}</button></td>
                          {movement && <>
                            <td className="num text-ink-2">{amtOrBlank(dr(r.opening))}</td><td className="num text-ink-2">{amtOrBlank(cr(r.opening))}</td>
                            <td className="num text-ink-2">{amtOrBlank(r.debit)}</td><td className="num text-ink-2">{amtOrBlank(r.credit)}</td>
                          </>}
                          <td className="num">{amtOrBlank(dr(r.closing))}</td>
                          <td className="num">{amtOrBlank(cr(r.closing))}</td>
                        </tr>
                      ))}
                    </Fragment>
                  );
                })}
              </tbody>
              <tfoot><tr>
                <td colSpan={2}>Total</td>
                {movement && [data.totals.opening_debit, data.totals.opening_credit, data.totals.debit, data.totals.credit].map((v, i) => <td key={i} className="num">{amt(v)}</td>)}
                <td className="num">{amt(data.totals.closing_debit)}</td><td className="num">{amt(data.totals.closing_credit)}</td>
              </tr></tfoot>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

// ----- One side of a statement: groups that fold, a total pinned to the bottom -----

interface Block { title?: string; section: StatementSection; totalLabel?: string }
interface ExtraRow { label: string; amount: number; prev: number; tone?: 'pos' | 'neg' }

function StatementSide({ title, blocks, extra, totalLabel, total, prevTotal, compare, prevLabel, closed, toggle, onAccount, tblOffset }: {
  title: string; blocks: Block[]; extra?: ExtraRow | null; totalLabel: string; total: number; prevTotal: number; compare: boolean; prevLabel: string;
  closed: Set<string>; toggle: (key: string) => void; onAccount: (id: number | null) => void; tblOffset: number;
}) {
  const span = compare ? 3 : 2;
  const amountCol = 'w-[132px]';
  return (
    <div className="card flex flex-col overflow-hidden">
      <div className="tbl-scroll flex-1" style={offset(tblOffset)}>
        <table className="tbl tbl-dense table-fixed">
          <thead><tr>
            <th>{title}</th><th className={`num ${amountCol}`}>Amount</th>{compare && <th className={`num ${amountCol}`}>{prevLabel}</th>}
          </tr></thead>
          <tbody>
            {blocks.map((b, bi) => (
              <Fragment key={bi}>
                {b.title && <tr><td colSpan={span} className="!bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wide text-ink-2">{b.title}</td></tr>}
                {b.section.groups.length === 0 && <tr><td colSpan={span} className="text-ink-3">Nothing to show</td></tr>}
                {b.section.groups.map(g => {
                  const key = `${bi}-${g.key}`;
                  const open = !closed.has(key);
                  return (
                    <Fragment key={key}>
                      <tr className="clickable" onClick={() => toggle(key)}>
                        <td className="font-medium"><span className="inline-flex items-center gap-1">
                          {open ? <ChevronDown className="h-3.5 w-3.5 text-ink-3" /> : <ChevronRight className="h-3.5 w-3.5 text-ink-3" />}{g.label}</span></td>
                        <td className="num font-medium">{signed(g.total)}</td>
                        {compare && <td className="num text-ink-2">{signed(g.prev_total)}</td>}
                      </tr>
                      {open && g.accounts.map((a, i) => (
                        <tr key={a.id ?? `x${i}`}>
                          <td className="truncate !pl-8"><button className="text-ink-2 hover:text-brand-600" title={a.name} onClick={() => onAccount(a.id)}>{a.name}</button></td>
                          <td className="num text-ink-2">{cell(a.amount)}</td>
                          {compare && <td className="num text-ink-3">{cell(a.prev)}</td>}
                        </tr>
                      ))}
                    </Fragment>
                  );
                })}
                {b.totalLabel && (
                  <tr className="font-semibold"><td>{b.totalLabel}</td><td className="num">{signed(b.section.total)}</td>{compare && <td className="num text-ink-2">{signed(b.section.prev_total)}</td>}</tr>
                )}
              </Fragment>
            ))}
            {extra && (
              <tr className="font-semibold">
                <td>{extra.label}</td>
                <td className={`num ${extra.tone === 'pos' ? 'text-emerald-700' : extra.tone === 'neg' ? 'text-red-600' : ''}`}>{cell(extra.amount)}</td>
                {compare && <td className="num text-ink-2">{cell(extra.prev)}</td>}
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {/* Pinned outside the scroll area so the totals of both sides line up */}
      <div className="flex border-t border-line bg-slate-50 text-[13px] font-semibold">
        <div className="flex-1 px-3 py-2">{totalLabel}</div>
        <div className={`${amountCol} px-3 py-2 text-right tabular-nums`}>{signed(total)}</div>
        {compare && <div className={`${amountCol} px-3 py-2 text-right tabular-nums text-ink-2`}>{signed(prevTotal)}</div>}
      </div>
    </div>
  );
}

/** Fold state shared by both sides of a statement, with fold-all / unfold-all. */
function useFolds(keys: string[]) {
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const toggle = (key: string) => setClosed(s => { const n = new Set(s); if (n.has(key)) n.delete(key); else n.add(key); return n; });
  const allClosed = keys.length > 0 && keys.every(k => closed.has(k));
  const button = (
    <button className="btn-secondary" onClick={() => setClosed(allClosed ? new Set() : new Set(keys))} title={allClosed ? 'Show every account' : 'Show group totals only'}>
      {allClosed ? <ChevronsUpDown className="h-4 w-4" /> : <ChevronsDownUp className="h-4 w-4" />}{allClosed ? 'Detail' : 'Summary'}
    </button>
  );
  return { closed, toggle, button };
}
const foldKeys = (side: string, blocks: Block[]) => blocks.flatMap((b, bi) => b.section.groups.map(g => `${side}:${bi}-${g.key}`));
const sideFolds = (side: string, f: { closed: Set<string>; toggle: (k: string) => void }) => ({
  closed: new Set([...f.closed].filter(k => k.startsWith(`${side}:`)).map(k => k.slice(side.length + 1))),
  toggle: (k: string) => f.toggle(`${side}:${k}`),
});

const sectionCsv = (title: string, s: StatementSection, totalLabel: string) => [
  [title],
  ...s.groups.flatMap(g => [[g.label, g.total, g.prev_total], ...g.accounts.map(a => [`    ${a.name}`, a.amount, a.prev])]),
  [totalLabel, s.total, s.prev_total],
];

// ----- Profit & loss -----

export function ProfitLoss({ ctx }: { ctx: AccountsCtx }) {
  const { period, meta } = ctx;
  const [projectId, setProjectId] = useState<number | null>(null);
  const [compare, setCompare] = useState(false);
  const { data, error } = useApi<PL>(`/accounts/profit-loss?${periodQuery(period)}${projectId ? `&project_id=${projectId}` : ''}`, { keep: true });
  const projectName = meta.projects.find(p => p.id === projectId)?.name;
  const heading = `Profit & Loss${projectName ? ` · ${projectName}` : ''}`;
  const left = useMemo<Block[]>(() => (data ? [{ section: data.expense }] : []), [data]);
  const right = useMemo<Block[]>(() => (data ? [{ section: data.income }] : []), [data]);
  const folds = useFolds([...foldKeys('L', left), ...foldKeys('R', right)]);
  const canCompare = !!data?.prev_from;
  const showPrev = compare && canCompare;

  const exportCsv = () => data && downloadCsv(`profit-and-loss-${period.to}.csv`, [
    [heading, periodText(period)],
    ['', 'This period', data.prev_from ? `${data.prev_from} to ${data.prev_to}` : ''],
    ...sectionCsv('Income', data.income, 'Total income'),
    ...sectionCsv('Expenses', data.expense, 'Total expenses'),
    [data.net >= 0 ? 'Net profit' : 'Net loss', data.net, data.prev_net],
  ]);
  const open = (id: number | null) => id && ctx.openLedger(id);
  const pos = (n: number) => Math.max(n, 0);

  return (
    <div>
      <Head ctx={ctx} title="Profit & loss" actions={<ExportPrint onExport={data ? exportCsv : undefined} />}>
        <ProjectSelect meta={meta} value={projectId} onChange={setProjectId} />
        {canCompare && <button className={compare ? 'btn-primary' : 'btn-secondary'} onClick={() => setCompare(c => !c)} title="Show the same period one year earlier">Compare</button>}
        {folds.button}
      </Head>
      <ErrorBanner message={error} />
      <PrintHeading title={heading} subtitle={periodText(period)} />
      {!data ? (error ? null : <Spinner />) : (
        <>
          <KpiStrip items={[
            { label: 'Income', value: amt(data.income.total) },
            { label: 'Expenses', value: amt(data.expense.total) },
            { label: data.net >= 0 ? 'Net profit' : 'Net loss', value: amt(Math.abs(data.net)), tone: data.net >= 0 ? 'pos' : 'neg',
              hint: data.income.total ? `${((data.net / data.income.total) * 100).toFixed(1)}% of income` : undefined },
            ...(canCompare ? [{ label: 'Year before', value: signed(data.prev_net), hint: `${date(data.prev_from)} – ${date(data.prev_to)}` }] : []),
          ]} />
          <div className="mt-3 grid gap-3 lg:grid-cols-2">
            <StatementSide title="Expenses" blocks={left} {...sideFolds('L', folds)} compare={showPrev} prevLabel="Year before" onAccount={open} tblOffset={222}
              extra={data.net > 0 || (showPrev && data.prev_net > 0) ? { label: 'Net profit', amount: pos(data.net), prev: pos(data.prev_net), tone: 'pos' } : null}
              totalLabel="Total" total={Math.max(data.income.total, data.expense.total)} prevTotal={Math.max(data.income.prev_total, data.expense.prev_total)} />
            <StatementSide title="Income" blocks={right} {...sideFolds('R', folds)} compare={showPrev} prevLabel="Year before" onAccount={open} tblOffset={222}
              extra={data.net < 0 || (showPrev && data.prev_net < 0) ? { label: 'Net loss', amount: pos(-data.net), prev: pos(-data.prev_net), tone: 'neg' } : null}
              totalLabel="Total" total={Math.max(data.income.total, data.expense.total)} prevTotal={Math.max(data.income.prev_total, data.expense.prev_total)} />
          </div>
        </>
      )}
    </div>
  );
}

// ----- Balance sheet -----

export function BalanceSheet({ ctx }: { ctx: AccountsCtx }) {
  const { period } = ctx;
  const [compare, setCompare] = useState(true);
  const { data, error } = useApi<BS>(`/accounts/balance-sheet?to=${period.to}`, { keep: true });
  const left = useMemo<Block[]>(() => (data ? [
    { title: 'Equity', section: data.equity, totalLabel: 'Total equity' },
    { title: 'Liabilities', section: data.liabilities, totalLabel: 'Total liabilities' },
  ] : []), [data]);
  const right = useMemo<Block[]>(() => (data ? [{ section: data.assets }] : []), [data]);
  const folds = useFolds([...foldKeys('L', left), ...foldKeys('R', right)]);
  const open = (id: number | null) => (id ? ctx.openLedger(id) : ctx.go('pnl'));

  const exportCsv = () => data && downloadCsv(`balance-sheet-${data.as_at}.csv`, [
    ['Balance sheet', `As at ${data.as_at}`],
    ['', data.as_at, data.compare_at],
    ...sectionCsv('Equity', data.equity, 'Total equity'),
    ...sectionCsv('Liabilities', data.liabilities, 'Total liabilities'),
    ['Total equity and liabilities', data.total_equity_liabilities, data.prev_total_equity_liabilities],
    ...sectionCsv('Assets', data.assets, 'Total assets'),
  ]);

  return (
    <div>
      <Head ctx={ctx} title="Balance sheet" note={`As at ${date(period.to)}`} actions={<ExportPrint onExport={data ? exportCsv : undefined} />}>
        {data && <Balanced difference={data.difference} />}
        <button className={compare ? 'btn-primary' : 'btn-secondary'} onClick={() => setCompare(c => !c)} title="Show the previous financial year end alongside">Compare</button>
        {folds.button}
      </Head>
      <ErrorBanner message={error} />
      <PrintHeading title="Balance Sheet" subtitle={`As at ${date(period.to)}`} />
      {!data ? (error ? null : <Spinner />) : (
        <div className="grid gap-3 lg:grid-cols-2">
          <StatementSide title="Equity & liabilities" blocks={left} {...sideFolds('L', folds)} compare={compare} prevLabel={date(data.compare_at)} onAccount={open} tblOffset={146}
            totalLabel="Total equity & liabilities" total={data.total_equity_liabilities} prevTotal={data.prev_total_equity_liabilities} />
          <StatementSide title="Assets" blocks={right} {...sideFolds('R', folds)} compare={compare} prevLabel={date(data.compare_at)} onAccount={open} tblOffset={146}
            totalLabel="Total assets" total={data.assets.total} prevTotal={data.assets.prev_total} />
        </div>
      )}
    </div>
  );
}
