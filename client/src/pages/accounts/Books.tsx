import { useMemo, useState } from 'react';
import type { DayBook as DayBookData, Ledger as LedgerData } from '../../lib/types';
import { date } from '../../lib/format';
import { Card, Empty, ErrorBanner, KpiStrip, SearchInput, Spinner } from '../../components/ui';
import {
  AccountSelect, ExportPrint, Head, PrintHeading, ProjectSelect, VOUCHER_LABEL, VoucherList, amt, amtOrBlank, downloadCsv, drcr, offset,
  periodQuery, periodText, useApi, voucherText, type AccountsCtx, type VoucherRow,
} from './shared';

/** Every voucher in the period, from every source, in date order. */
export function DayBook({ ctx }: { ctx: AccountsCtx }) {
  const { period } = ctx;
  const { data, error } = useApi<DayBookData>(`/accounts/day-book?${periodQuery(period)}`);
  const [type, setType] = useState('');
  const [search, setSearch] = useState('');

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.vouchers || []).filter(v => !type || v.vtype === type).map((v): VoucherRow & { src: typeof v.src; src_id: number; project_id: number | null } => ({
      key: v.src + v.src_id, date: v.date, no: v.vno, type: v.vtype, narration: v.narration, reference: v.reference, amount: v.amount,
      src: v.src, src_id: v.src_id, project_id: v.project_id,
      lines: v.lines.map(l => ({ account_id: l.account_id, account: l.account, project: l.project_name, note: l.narration, debit: l.debit, credit: l.credit })),
    })).filter(r => !q || voucherText(r).includes(q));
  }, [data, type, search]);

  const exportCsv = () => downloadCsv(`day-book-${period.to}.csv`, [
    ['Date', 'Voucher', 'Type', 'Account', 'Project', 'Narration', 'Debit', 'Credit'],
    ...rows.flatMap(v => v.lines.map(l => [v.date, v.no, VOUCHER_LABEL[v.type] || v.type, l.account, l.project, l.note, l.debit || '', l.credit || ''])),
  ]);

  return (
    <div>
      <Head ctx={ctx} title="Day book" actions={<ExportPrint onExport={exportCsv} />}>
        <SearchInput value={search} onChange={setSearch} placeholder="Search entries" />
        <select className="input !w-auto" value={type} aria-label="Voucher type" onChange={e => setType(e.target.value)}>
          <option value="">All types</option>
          {['receipt', 'payment', 'distribution', 'journal', 'contra', 'opening'].map(t => <option key={t} value={t}>{VOUCHER_LABEL[t]}</option>)}
        </select>
      </Head>
      <ErrorBanner message={error} />
      <PrintHeading title="Day Book" subtitle={periodText(period)} />
      <Card padded={false}>
        {!data ? (error ? null : <Spinner />) : (
          <VoucherList ctx={ctx} rows={rows} tblOffset={150} pageSize={20}
            empty={<Empty title={data.vouchers.length ? 'No entries match' : 'No entries in this period'} />}
            onOpen={row => { const r = row as typeof rows[number]; ctx.openSource(r.src, r.src_id, r.project_id); }} />
        )}
      </Card>
    </div>
  );
}

/** One account's statement with a running balance. Cash and bank accounts read as the cash book and bank book. */
export function Ledger({ ctx, accountId }: { ctx: AccountsCtx; accountId: number | null }) {
  const { period, accounts, meta } = ctx;
  const [projectId, setProjectId] = useState<number | null>(null);
  const { data, error } = useApi<LedgerData>(accountId ? `/accounts/ledger/${accountId}?${periodQuery(period)}${projectId ? `&project_id=${projectId}` : ''}` : null);
  const money = accounts.filter(a => a.subtype === 'cash_bank' && a.is_active);

  const exportCsv = () => data && downloadCsv(`ledger-${data.account.name.replace(/[^\w]+/g, '-')}-${period.to}.csv`, [
    [`${data.account.code || ''} ${data.account.name}`.trim(), periodText(period)],
    ['Date', 'Voucher', 'Type', 'Particulars', 'Project', 'Narration', 'Debit', 'Credit', 'Balance (Dr +, Cr -)'],
    ['', '', '', 'Opening balance', '', '', '', '', data.opening],
    ...data.lines.map(l => [l.date, l.vno, VOUCHER_LABEL[l.vtype] || l.vtype, l.contra, l.project_name, l.narration, l.debit || '', l.credit || '', l.balance]),
    ['', '', '', 'Totals / closing balance', '', '', data.debit, data.credit, data.closing],
  ]);

  return (
    <div>
      <Head ctx={ctx} title="Ledger" actions={<ExportPrint onExport={data ? exportCsv : undefined} />}>
        <div className="w-64 max-w-full"><AccountSelect accounts={accounts} value={accountId} onChange={id => ctx.go('ledger', id ? { account: String(id) } : {})} /></div>
        <ProjectSelect meta={meta} value={projectId} onChange={setProjectId} />
      </Head>
      {!accountId && (
        <Card>
          <Empty title="Pick an account" hint="Any account shows its entries with a running balance. Cash and bank accounts are your cash book and bank book."
            action={money.length > 0 && <div className="flex flex-wrap justify-center gap-2">
              {money.map(a => <button key={a.id} className="btn-secondary" onClick={() => ctx.openLedger(a.id)}>{a.name}</button>)}
            </div>} />
        </Card>
      )}
      <ErrorBanner message={error} />
      {accountId && !data && !error && <Spinner />}
      {data && (
        <>
          <PrintHeading title={`Ledger: ${data.account.name}`} subtitle={periodText(period)} />
          <KpiStrip items={[
            { label: 'Account', value: <span className="text-[15px]">{data.account.code && <span className="mr-1.5 text-ink-3">{data.account.code}</span>}{data.account.name}</span> },
            { label: 'Opening', value: drcr(data.opening), hint: data.includes_prior_profit ? 'Includes earlier profit' : undefined },
            { label: 'Debits', value: amt(data.debit) },
            { label: 'Credits', value: amt(data.credit) },
            { label: 'Closing', value: drcr(data.closing) },
          ]} />
          <Card padded={false} className="mt-3">
            <div className="tbl-scroll" style={offset(182)}>
              <table className="tbl tbl-dense">
                <thead><tr><th>Date</th><th>Voucher</th><th>Particulars</th><th>Narration</th><th className="num">Debit</th><th className="num">Credit</th><th className="num">Balance</th></tr></thead>
                <tbody>
                  <tr>
                    <td className="whitespace-nowrap text-ink-2">{period.from === 'all' ? '' : date(period.from)}</td><td />
                    <td className="font-medium" colSpan={2}>Opening balance</td>
                    <td /><td /><td className="num font-medium">{drcr(data.opening)}</td>
                  </tr>
                  {data.lines.map((l, i) => (
                    <tr key={i}>
                      <td className="whitespace-nowrap">{date(l.date)}</td>
                      <td className="whitespace-nowrap">
                        <button className="font-medium hover:text-brand-600" title={`${VOUCHER_LABEL[l.vtype] || l.vtype}: open the entry`} onClick={() => ctx.openSource(l.src, l.src_id, l.project_id)}>{l.vno}</button>
                      </td>
                      <td className="max-w-[240px] truncate">
                        {l.contra_id
                          ? <button className="hover:text-brand-600" onClick={() => ctx.openLedger(l.contra_id!)}>{l.contra}</button>
                          : <span>{l.contra || '–'}</span>}
                        {l.project_name && <span className="ml-2 text-xs text-ink-3">{l.project_name}</span>}
                      </td>
                      <td className="max-w-[320px] truncate text-ink-2 print:max-w-none print:whitespace-normal" title={l.narration || undefined}>{l.narration}</td>
                      <td className="num">{amtOrBlank(l.debit)}</td>
                      <td className="num">{amtOrBlank(l.credit)}</td>
                      <td className="num">{drcr(l.balance)}</td>
                    </tr>
                  ))}
                  {data.lines.length === 0 && <tr><td colSpan={7} className="!py-6 text-center text-ink-3">No entries in this period.</td></tr>}
                </tbody>
                <tfoot><tr>
                  <td colSpan={4}>{data.lines.length} entr{data.lines.length === 1 ? 'y' : 'ies'} · closing balance</td>
                  <td className="num">{amt(data.debit)}</td><td className="num">{amt(data.credit)}</td><td className="num">{drcr(data.closing)}</td>
                </tr></tfoot>
              </table>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
