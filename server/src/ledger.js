import { q } from './db.js';

/**
 * Accounts module: double-entry books.
 *
 * The general ledger is DERIVED, not copied. Every posting comes from one of three sources:
 *   T  a project transaction (rz_transactions)   income:  Dr cash/bank      Cr income account
 *                                                 expense: Dr expense account Cr cash/bank
 *                                                 not-in-profit rows post to Tenant Security Deposits
 *                                                 (or Suspense) instead of an income/expense account
 *   D  a profit payment (rz_distributions)       Dr Profit Distributed to Shareholders  Cr cash/bank
 *   J  a manual voucher (rz_journal_entries/lines), entered by the accountant
 *
 * Income and expense accounts are tied to transaction categories by name: the category "Rent" on an
 * income transaction posts to the income account named "Rent". Missing accounts are created on demand.
 *
 * Nothing is closed at year end. Profit of earlier periods is rolled into Retained Earnings when a
 * report is drawn, so reports for any date are always consistent with the entries.
 */

/** Account groups, in the order they appear on statements. */
export const GROUPS = [
  { type: 'asset', key: 'fixed', label: 'Fixed assets' },
  { type: 'asset', key: 'investment', label: 'Investments' },
  { type: 'asset', key: 'receivable', label: 'Receivables & advances' },
  { type: 'asset', key: 'cash_bank', label: 'Cash & bank balances' },
  { type: 'asset', key: 'other_asset', label: 'Other assets' },
  { type: 'equity', key: 'capital', label: 'Capital' },
  { type: 'equity', key: 'reserve', label: 'Reserves & surplus' },
  { type: 'equity', key: 'distribution', label: 'Profit distributed' },
  { type: 'liability', key: 'loan', label: 'Loans & borrowings' },
  { type: 'liability', key: 'deposit', label: 'Tenant security deposits' },
  { type: 'liability', key: 'payable', label: 'Payables' },
  { type: 'liability', key: 'other_liability', label: 'Other liabilities' },
  { type: 'income', key: 'operating_income', label: 'Operating income' },
  { type: 'income', key: 'other_income', label: 'Other income' },
  { type: 'expense', key: 'operating_expense', label: 'Operating expenses' },
  { type: 'expense', key: 'admin_expense', label: 'Administrative expenses' },
  { type: 'expense', key: 'finance_cost', label: 'Finance costs' },
  { type: 'expense', key: 'depreciation', label: 'Depreciation' },
];
export const TYPES = ['asset', 'liability', 'equity', 'income', 'expense'];
export const MONEY_SUBTYPE = 'cash_bank';
export const validSubtype = (type, subtype) => GROUPS.some(g => g.type === type && g.key === subtype);

/** Accounts the ledger itself posts to. They can be renamed and recoded but not deleted or regrouped. */
const SYSTEM_ACCOUNTS = [
  { key: 'unallocated', code: '1090', name: 'Cash & Bank - Unallocated', type: 'asset', subtype: 'cash_bank',
    description: 'Receipts and payments entered without saying which cash or bank account was used.' },
  { key: 'deposits', code: '2100', name: 'Tenant Security Deposits', type: 'liability', subtype: 'deposit',
    description: 'Security deposits received from tenants, less refunds. Owed back to tenants, not income.' },
  { key: 'suspense', code: '2900', name: 'Suspense Account', type: 'liability', subtype: 'other_liability',
    description: 'Not-in-profit entries that are not security deposits (transfers and the like), until reclassified by journal.' },
  { key: 'retained', code: '3100', name: 'Retained Earnings', type: 'equity', subtype: 'reserve',
    description: 'Accumulated profit of earlier periods. Carried forward automatically; no closing entry is needed.' },
  { key: 'distributed', code: '3200', name: 'Profit Distributed to Shareholders', type: 'equity', subtype: 'distribution',
    description: 'Profit paid out to shareholders (recorded on the Distributions page).' },
];

/** A starter chart, created once. Any of these can be renamed or deleted. */
const STARTER_ACCOUNTS = [
  ['1000', 'Cash in Hand', 'asset', 'cash_bank'],
  ['1010', 'Bank Account', 'asset', 'cash_bank'],
  ['1200', 'Rent Receivable', 'asset', 'receivable'],
  ['1210', 'Advances & Deposits Paid', 'asset', 'receivable'],
  ['1500', 'Land & Building', 'asset', 'fixed'],
  ['1510', 'Furniture & Equipment', 'asset', 'fixed'],
  ['1590', 'Accumulated Depreciation', 'asset', 'fixed'],
  ['2000', 'Loans from Directors & Shareholders', 'liability', 'loan'],
  ['2010', 'Bank Loan', 'liability', 'loan'],
  ['2200', 'Sundry Creditors', 'liability', 'payable'],
  ['2210', 'Expenses Payable', 'liability', 'payable'],
  ['2220', 'Taxes Payable', 'liability', 'payable'],
  ['3000', 'Share Capital', 'equity', 'capital'],
  ['3900', 'Opening Balance Equity', 'equity', 'capital'],
  ['5900', 'Depreciation', 'expense', 'depreciation'],
];

const MIN_DATE = '0000-00-00';
const MAX_DATE = '9999-12-31';
export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const pad = (n) => String(n).padStart(2, '0');
export const todayStr = () => new Date().toISOString().slice(0, 10);

async function insertAccount({ code, name, type, subtype, key = null, description = null }) {
  try {
    await q.run('INSERT INTO rz_accounts (code, name, type, subtype, system_key, description) VALUES (?,?,?,?,?,?)',
      code, name, type, subtype, key, description);
    return true;
  } catch (err) {
    if (/UNIQUE|duplicate/i.test(err.message)) return false; // same type and name already there
    throw err;
  }
}

/** Creates the system accounts and, the first time only, the starter chart. Called at startup. */
export async function ensureAccounts() {
  const existing = new Set((await q.all('SELECT system_key FROM rz_accounts WHERE system_key IS NOT NULL')).map(r => r.system_key));
  for (const a of SYSTEM_ACCOUNTS) {
    if (existing.has(a.key)) continue;
    if (!await insertAccount(a)) {
      await q.run('UPDATE rz_accounts SET system_key = ?, subtype = ?, is_active = 1 WHERE type = ? AND name = ?', a.key, a.subtype, a.type, a.name);
    }
  }
  if (!await q.get("SELECT 1 AS ok FROM rz_settings WHERE [key] = 'accounts_seeded'")) {
    for (const [code, name, type, subtype] of STARTER_ACCOUNTS) await insertAccount({ code, name, type, subtype });
    await q.run("INSERT INTO rz_settings ([key], value) VALUES ('accounts_seeded', '1')");
  }
  await syncCategoryAccounts();
}

const ADMIN_EXPENSE_RE = /audit|roc|filing|statione|courier|bank charge|director|donation|licen[cs]e|insurance|legal|professional|consult|office|telephone|internet|printing|management/i;
function guessSubtype(type, name) {
  if (type === 'income') return /rent|service|parking|agreement|maintenance|net profit/i.test(name) ? 'operating_income' : 'other_income';
  if (/depreciation/i.test(name)) return 'depreciation';
  if (/interest|finance|loan/i.test(name)) return 'finance_cost';
  return ADMIN_EXPENSE_RE.test(name) ? 'admin_expense' : 'operating_expense';
}

/** Makes sure every income/expense category used on a transaction has an account of the same name. */
export async function syncCategoryAccounts() {
  const missing = await q.all(`
    SELECT DISTINCT t.type, LTRIM(RTRIM(t.category)) AS name FROM rz_transactions t
    WHERE t.affects_pnl = 1
      AND NOT EXISTS (SELECT 1 FROM rz_accounts a WHERE a.type = t.type AND a.name = t.category)`);
  if (missing.length === 0) return;
  const codes = await q.all("SELECT type, code FROM rz_accounts WHERE type IN ('income','expense') AND code IS NOT NULL");
  const next = { income: 4000, expense: 5000 };
  for (const c of codes) {
    const n = Number(c.code);
    const base = c.type === 'income' ? 4000 : 5000;
    if (Number.isInteger(n) && n >= base && n < base + 900) next[c.type] = Math.max(next[c.type], n + 10);
  }
  for (const m of missing.sort((a, b) => a.name.localeCompare(b.name))) {
    if (!m.name) continue;
    const created = await insertAccount({ code: String(next[m.type]), name: m.name, type: m.type, subtype: guessSubtype(m.type, m.name) });
    if (created) next[m.type] += 10;
  }
}

// ----- Settings: financial year and period lock -----

export async function accountSettings() {
  const rows = await q.all("SELECT [key], value FROM rz_settings WHERE [key] IN ('fy_start_month','books_locked_until')");
  const s = Object.fromEntries(rows.map(r => [r.key, r.value]));
  const m = Number(s.fy_start_month);
  return {
    fy_start_month: m >= 1 && m <= 12 ? m : 4, // April to March unless changed
    books_locked_until: DATE_RE.test(s.books_locked_until || '') ? s.books_locked_until : '',
  };
}

export async function saveAccountSettings(patch) {
  const updates = {};
  if (patch.fy_start_month !== undefined) {
    const m = Number(patch.fy_start_month);
    if (!(Number.isInteger(m) && m >= 1 && m <= 12)) throw new Error('Financial year start month must be 1 to 12');
    updates.fy_start_month = String(m);
  }
  if (patch.books_locked_until !== undefined) {
    const d = String(patch.books_locked_until || '');
    if (d && !DATE_RE.test(d)) throw new Error('Lock date must be YYYY-MM-DD, or empty to unlock');
    updates.books_locked_until = d;
  }
  for (const [key, value] of Object.entries(updates)) {
    const exists = await q.get('SELECT 1 AS ok FROM rz_settings WHERE [key] = ?', key);
    if (exists) await q.run('UPDATE rz_settings SET value = ?, updated_at = SYSUTCDATETIME() WHERE [key] = ?', value, key);
    else await q.run('INSERT INTO rz_settings ([key], value) VALUES (?, ?)', key, value);
  }
  return accountSettings();
}

/** Message if any of the dates falls in the locked period, otherwise null. */
export async function lockError(...dates) {
  const { books_locked_until: lock } = await accountSettings();
  if (!lock || !dates.some(d => d && String(d) <= lock)) return null;
  return `The books are locked up to ${lock}. Move the lock date (Accounts > Settings) to change entries in that period.`;
}

/** Validates an optional cash/bank account id from a form; returns the id or null. Throws if it is not a cash/bank account. */
export async function moneyAccountId(value) {
  if (value === undefined || value === null || value === '') return null;
  const id = Number(value);
  const a = Number.isInteger(id) ? await q.get('SELECT id FROM rz_accounts WHERE id = ? AND subtype = ?', id, MONEY_SUBTYPE) : null;
  if (!a) throw new Error('Pick a cash or bank account');
  return a.id;
}

/** First day of the financial year containing `date`. */
export function fyStart(date, startMonth) {
  const y = Number(date.slice(0, 4)), m = Number(date.slice(5, 7));
  return `${m >= startMonth ? y : y - 1}-${pad(startMonth)}-01`;
}
export function addDays(date, n) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
/** Same day one year earlier (29 Feb becomes 28 Feb). */
export function yearBefore(date) {
  const y = Number(date.slice(0, 4)) - 1;
  const rest = date.slice(4);
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  return `${String(y).padStart(4, '0')}${rest === '-02-29' && !leap ? '-02-28' : rest}`;
}

// ----- The general ledger -----

/** SQL for the derived general ledger: one row per posting. Account ids are integers from our own table. */
function glSql(sys) {
  const txnAccount = `COALESCE(ca.id, CASE WHEN t.category LIKE '%deposit%' OR t.category LIKE '%refund%' THEN ${sys.deposits} ELSE ${sys.suspense} END)`;
  const txnNarr = `COALESCE(NULLIF(t.description, ''), t.category)`;
  const txnHead = `'T' AS src, t.id AS src_id, t.[date], CASE WHEN t.type = 'income' THEN 'receipt' ELSE 'payment' END AS vtype, CONCAT('TX-', t.id) AS vno`;
  const distNarr = `CONCAT('Profit paid to ', u.name, CASE WHEN d.mode IS NULL OR d.mode = '' THEN '' ELSE CONCAT(' (', d.mode, ')') END)`;
  const distHead = `'D' AS src, d.id AS src_id, d.[date], 'distribution' AS vtype, CONCAT('DS-', d.id) AS vno`;
  return `
    SELECT ${txnHead}, ${txnAccount} AS account_id, t.project_id,
           CASE WHEN t.type = 'expense' THEN t.amount ELSE 0 END AS debit,
           CASE WHEN t.type = 'income' THEN t.amount ELSE 0 END AS credit,
           ${txnNarr} AS narration, CAST(NULL AS NVARCHAR(100)) AS reference, 1 AS line_no
    FROM rz_transactions t
    LEFT JOIN rz_accounts ca ON t.affects_pnl = 1 AND ca.type = t.type AND ca.name = t.category
    UNION ALL
    SELECT ${txnHead}, COALESCE(t.account_id, ${sys.unallocated}), t.project_id,
           CASE WHEN t.type = 'income' THEN t.amount ELSE 0 END,
           CASE WHEN t.type = 'expense' THEN t.amount ELSE 0 END,
           ${txnNarr}, NULL, 2
    FROM rz_transactions t
    UNION ALL
    SELECT ${distHead}, ${sys.distributed}, d.project_id, d.amount, 0, ${distNarr}, NULL, 1
    FROM rz_distributions d JOIN rz_users u ON u.id = d.user_id
    UNION ALL
    SELECT ${distHead}, COALESCE(d.account_id, ${sys.unallocated}), d.project_id, 0, d.amount, ${distNarr}, NULL, 2
    FROM rz_distributions d JOIN rz_users u ON u.id = d.user_id
    UNION ALL
    SELECT 'J', e.id, e.[date], e.voucher_type, e.entry_no, l.account_id, l.project_id, l.debit, l.credit,
           COALESCE(NULLIF(l.description, ''), e.narration), e.reference, l.line_no
    FROM rz_journal_lines l JOIN rz_journal_entries e ON e.id = l.entry_id`;
}

/** Everything a report needs: accounts, system account ids, settings and the ledger SQL. */
export async function ledgerContext() {
  await syncCategoryAccounts();
  const [accounts, settings] = await Promise.all([
    q.all('SELECT id, code, name, type, subtype, system_key, description, is_active FROM rz_accounts'),
    accountSettings(),
  ]);
  const sys = Object.fromEntries(accounts.filter(a => a.system_key).map(a => [a.system_key, a.id]));
  for (const a of SYSTEM_ACCOUNTS) if (!Number.isInteger(sys[a.key])) throw new Error(`System account "${a.name}" is missing; restart the server to recreate it`);
  const order = new Map(GROUPS.map((g, i) => [g.key, i]));
  accounts.sort((a, b) => (order.get(a.subtype) ?? 99) - (order.get(b.subtype) ?? 99)
    || String(a.code || '~').localeCompare(String(b.code || '~'), 'en', { numeric: true }) || a.name.localeCompare(b.name));
  return { accounts, byId: new Map(accounts.map(a => [a.id, a])), sys, settings, gl: glSql(sys) };
}

const isPnl = (a) => a.type === 'income' || a.type === 'expense';

/**
 * Per account: `opening` (debit minus credit before `from`), and `debit` / `credit` posted from `from` to `to`.
 * All amounts are debit-positive.
 */
async function balances(ctx, { from = MIN_DATE, to = MAX_DATE, projectId } = {}) {
  const rows = await q.all(
    `WITH gl AS (${ctx.gl})
     SELECT account_id,
            COALESCE(SUM(CASE WHEN [date] < ? THEN debit - credit ELSE 0 END), 0) AS opening,
            COALESCE(SUM(CASE WHEN [date] >= ? THEN debit ELSE 0 END), 0) AS debit,
            COALESCE(SUM(CASE WHEN [date] >= ? THEN credit ELSE 0 END), 0) AS credit
     FROM gl WHERE [date] <= ? ${projectId ? 'AND project_id = ?' : ''}
     GROUP BY account_id`, from, from, from, to, ...(projectId ? [projectId] : []));
  return new Map(rows.map(r => [r.account_id, { opening: r2(r.opening), debit: r2(r.debit), credit: r2(r.credit) }]));
}

const ZERO = { opening: 0, debit: 0, credit: 0 };

/**
 * Trial balance for a period. Balance-sheet accounts carry their opening balance; income and expense
 * accounts start the period at nil, with all earlier profit sitting in Retained Earnings.
 */
export async function trialBalance(ctx, { from, to }) {
  const bal = await balances(ctx, { from, to });
  let priorPnl = 0;
  for (const a of ctx.accounts) if (isPnl(a)) priorPnl += (bal.get(a.id) || ZERO).opening;
  const rows = [];
  const totals = { opening_debit: 0, opening_credit: 0, debit: 0, credit: 0, closing_debit: 0, closing_credit: 0 };
  for (const a of ctx.accounts) {
    const b = bal.get(a.id) || ZERO;
    let opening = isPnl(a) ? 0 : b.opening;
    if (a.id === ctx.sys.retained) opening += priorPnl;
    opening = r2(opening);
    const closing = r2(opening + b.debit - b.credit);
    if (!opening && !b.debit && !b.credit) continue;
    rows.push({ id: a.id, code: a.code, name: a.name, type: a.type, subtype: a.subtype, opening, debit: b.debit, credit: b.credit, closing });
    totals[opening >= 0 ? 'opening_debit' : 'opening_credit'] += Math.abs(opening);
    totals.debit += b.debit; totals.credit += b.credit;
    totals[closing >= 0 ? 'closing_debit' : 'closing_credit'] += Math.abs(closing);
  }
  for (const k of Object.keys(totals)) totals[k] = r2(totals[k]);
  return { from, to, rows, totals, difference: r2(totals.closing_debit - totals.closing_credit) };
}

/** Closing figures for a balance sheet at one date: account id -> debit-positive balance, plus the year's profit. */
async function positionAt(ctx, asAt) {
  const start = fyStart(asAt, ctx.settings.fy_start_month);
  const bal = await balances(ctx, { from: start, to: asAt });
  const closing = new Map();
  let priorPnl = 0, yearPnl = 0;
  for (const a of ctx.accounts) {
    const b = bal.get(a.id) || ZERO;
    if (isPnl(a)) { priorPnl += b.opening; yearPnl += b.debit - b.credit; }
    else closing.set(a.id, b.opening + b.debit - b.credit);
  }
  closing.set(ctx.sys.retained, (closing.get(ctx.sys.retained) || 0) + priorPnl);
  return { start, closing, profit: r2(-yearPnl) };
}

/** Balance sheet as at `asAt`, with the previous financial year end alongside for comparison. */
export async function balanceSheet(ctx, asAt) {
  const cur = await positionAt(ctx, asAt);
  const compareAt = addDays(cur.start, -1);
  const prev = await positionAt(ctx, compareAt);

  const section = (type, sign) => {
    const groups = [];
    for (const g of GROUPS.filter(x => x.type === type)) {
      const accounts = [];
      for (const a of ctx.accounts) {
        if (a.type !== type || a.subtype !== g.key) continue;
        const amount = r2(sign * (cur.closing.get(a.id) || 0));
        const prevAmount = r2(sign * (prev.closing.get(a.id) || 0));
        if (amount || prevAmount) accounts.push({ id: a.id, code: a.code, name: a.name, amount, prev: prevAmount });
      }
      if (type === 'equity' && g.key === 'reserve' && (cur.profit || prev.profit)) {
        accounts.push({ id: null, code: null, name: 'Profit for the year', amount: cur.profit, prev: prev.profit,
          from: cur.start, to: asAt, prev_from: prev.start, prev_to: compareAt });
      }
      if (accounts.length) {
        groups.push({ key: g.key, label: g.label, accounts,
          total: r2(accounts.reduce((s, a) => s + a.amount, 0)), prev_total: r2(accounts.reduce((s, a) => s + a.prev, 0)) });
      }
    }
    return { groups, total: r2(groups.reduce((s, g) => s + g.total, 0)), prev_total: r2(groups.reduce((s, g) => s + g.prev_total, 0)) };
  };

  const assets = section('asset', 1);
  const liabilities = section('liability', -1);
  const equity = section('equity', -1);
  return {
    as_at: asAt, compare_at: compareAt, fy_start: cur.start, assets, liabilities, equity,
    total_equity_liabilities: r2(equity.total + liabilities.total),
    prev_total_equity_liabilities: r2(equity.prev_total + liabilities.prev_total),
    difference: r2(assets.total - equity.total - liabilities.total),
  };
}

/** Income statement for a period, with the same period one year earlier alongside. */
export async function profitAndLoss(ctx, { from, to, projectId }) {
  const prevFrom = from === MIN_DATE ? null : yearBefore(from);
  const prevTo = yearBefore(to);
  const [cur, prev] = await Promise.all([
    balances(ctx, { from, to, projectId }),
    prevFrom ? balances(ctx, { from: prevFrom, to: prevTo, projectId }) : new Map(),
  ]);
  const section = (type, sign) => {
    const groups = [];
    for (const g of GROUPS.filter(x => x.type === type)) {
      const accounts = [];
      for (const a of ctx.accounts) {
        if (a.type !== type || a.subtype !== g.key) continue;
        const c = cur.get(a.id) || ZERO, p = prev.get(a.id) || ZERO;
        const amount = r2(sign * (c.debit - c.credit)), prevAmount = r2(sign * (p.debit - p.credit));
        if (amount || prevAmount) accounts.push({ id: a.id, code: a.code, name: a.name, amount, prev: prevAmount });
      }
      if (accounts.length) {
        groups.push({ key: g.key, label: g.label, accounts,
          total: r2(accounts.reduce((s, a) => s + a.amount, 0)), prev_total: r2(accounts.reduce((s, a) => s + a.prev, 0)) });
      }
    }
    return { groups, total: r2(groups.reduce((s, g) => s + g.total, 0)), prev_total: r2(groups.reduce((s, g) => s + g.prev_total, 0)) };
  };
  const income = section('income', -1);
  const expense = section('expense', 1);
  return { from, to, prev_from: prevFrom, prev_to: prevFrom ? prevTo : null, income, expense,
    net: r2(income.total - expense.total), prev_net: r2(income.prev_total - expense.prev_total) };
}

/** One account's ledger for a period: opening balance, every posting with its contra account, running balance. */
export async function accountLedger(ctx, accountId, { from = MIN_DATE, to = MAX_DATE, projectId } = {}) {
  const account = ctx.byId.get(accountId);
  if (!account) return null;
  const proj = projectId ? 'AND g.project_id = ?' : '';
  const projParams = projectId ? [projectId] : [];
  const [rows, contras, openRow, priorPnl] = await Promise.all([
    q.all(`WITH gl AS (${ctx.gl})
           SELECT g.src, g.src_id, g.[date], g.vtype, g.vno, g.project_id, p.name AS project_name, g.debit, g.credit, g.narration, g.reference, g.line_no
           FROM gl g LEFT JOIN rz_projects p ON p.id = g.project_id
           WHERE g.account_id = ? AND g.[date] >= ? AND g.[date] <= ? ${proj}
           ORDER BY g.[date], g.src, g.src_id, g.line_no`, accountId, from, to, ...projParams),
    q.all(`WITH gl AS (${ctx.gl})
           SELECT DISTINCT g.src, g.src_id, g.account_id FROM gl g
           WHERE g.[date] >= ? AND g.[date] <= ? AND g.account_id <> ?`, from, to, accountId),
    q.get(`WITH gl AS (${ctx.gl})
           SELECT COALESCE(SUM(g.debit - g.credit), 0) AS opening FROM gl g
           WHERE g.account_id = ? AND g.[date] < ? ${proj}`, accountId, from, ...projParams),
    accountId === ctx.sys.retained
      ? q.get(`WITH gl AS (${ctx.gl})
               SELECT COALESCE(SUM(g.debit - g.credit), 0) AS amount FROM gl g JOIN rz_accounts a ON a.id = g.account_id
               WHERE a.type IN ('income','expense') AND g.[date] < ? ${proj}`, from, ...projParams)
      : null,
  ]);
  const contraOf = new Map();
  for (const c of contras) {
    const k = `${c.src}${c.src_id}`;
    if (!contraOf.has(k)) contraOf.set(k, []);
    contraOf.get(k).push(c.account_id);
  }
  // Income and expense accounts start each period at nil; their earlier balance is in Retained Earnings.
  const opening = r2((isPnl(account) ? 0 : openRow.opening) + (priorPnl?.amount || 0));
  let balance = opening, debit = 0, credit = 0;
  const lines = rows.map(row => {
    const others = contraOf.get(`${row.src}${row.src_id}`) || [];
    balance = r2(balance + row.debit - row.credit);
    debit += row.debit; credit += row.credit;
    return {
      src: row.src, src_id: row.src_id, date: row.date, vtype: row.vtype, vno: row.vno, reference: row.reference,
      project_id: row.project_id, project_name: row.project_name, narration: row.narration,
      contra_id: others.length === 1 ? others[0] : null,
      contra: others.length === 1 ? ctx.byId.get(others[0])?.name : others.length > 1 ? 'Multiple accounts' : null,
      debit: r2(row.debit), credit: r2(row.credit), balance,
    };
  });
  return {
    account: { id: account.id, code: account.code, name: account.name, type: account.type, subtype: account.subtype, system_key: account.system_key },
    from: from === MIN_DATE ? null : from, to: to === MAX_DATE ? null : to,
    opening, includes_prior_profit: accountId === ctx.sys.retained, lines,
    debit: r2(debit), credit: r2(credit), closing: balance,
  };
}

/** Every voucher in a period, whatever its source, with its debit and credit lines. */
export async function dayBook(ctx, { from = MIN_DATE, to = MAX_DATE } = {}) {
  const rows = await q.all(
    `WITH gl AS (${ctx.gl})
     SELECT g.src, g.src_id, g.[date], g.vtype, g.vno, g.account_id, g.project_id, p.name AS project_name,
            g.debit, g.credit, g.narration, g.reference, g.line_no
     FROM gl g LEFT JOIN rz_projects p ON p.id = g.project_id
     WHERE g.[date] >= ? AND g.[date] <= ?
     ORDER BY g.[date], g.src, g.src_id, g.line_no`, from, to);
  const vouchers = [];
  let cur = null;
  for (const row of rows) {
    if (!cur || cur.src !== row.src || cur.src_id !== row.src_id) {
      cur = { src: row.src, src_id: row.src_id, date: row.date, vtype: row.vtype, vno: row.vno, reference: row.reference,
        narration: row.narration, project_id: row.project_id, project_name: row.project_name, amount: 0, lines: [] };
      vouchers.push(cur);
    }
    const a = ctx.byId.get(row.account_id);
    cur.lines.push({ account_id: row.account_id, account: a?.name || `Account ${row.account_id}`, code: a?.code || null,
      project_name: row.project_name, narration: row.narration, debit: r2(row.debit), credit: r2(row.credit) });
    cur.amount = r2(cur.amount + row.debit);
  }
  for (const v of vouchers) v.lines.sort((a, b) => (b.debit > 0) - (a.debit > 0)); // debits first; sort is stable
  return { from: from === MIN_DATE ? null : from, to: to === MAX_DATE ? null : to, vouchers,
    total: r2(vouchers.reduce((s, v) => s + v.amount, 0)) };
}

/** Chart of accounts with current balances (debit-positive; income/expense show the financial year to date). */
export async function accountsWithBalances(ctx, asAt) {
  const tb = await trialBalance(ctx, { from: fyStart(asAt, ctx.settings.fy_start_month), to: asAt });
  const closing = new Map(tb.rows.map(r => [r.id, r.closing]));
  return ctx.accounts.map(a => ({ ...a, is_active: !!a.is_active, balance: closing.get(a.id) || 0 }));
}

/** Headline figures for the accounts dashboard. */
export async function overview(ctx, asAt) {
  const start = fyStart(asAt, ctx.settings.fy_start_month);
  const [bs, pl, journals, tagged] = await Promise.all([
    balanceSheet(ctx, asAt),
    profitAndLoss(ctx, { from: start, to: asAt }),
    q.get('SELECT COUNT(*) AS n FROM rz_journal_entries'),
    taggedUnallocated(),
  ]);
  const amountOf = (section, id) => {
    for (const g of section.groups) for (const a of g.accounts) if (a.id === id) return a.amount;
    return 0;
  };
  const money = ctx.accounts.filter(a => a.subtype === MONEY_SUBTYPE)
    .map(a => ({ id: a.id, code: a.code, name: a.name, system_key: a.system_key, balance: amountOf(bs.assets, a.id) }))
    .filter(a => a.balance || !a.system_key);
  return {
    as_at: asAt, fy_start: start,
    assets: bs.assets.total, liabilities: bs.liabilities.total, equity: bs.equity.total, difference: bs.difference,
    income: pl.income.total, expense: pl.expense.total, profit: pl.net,
    cash_bank: r2(money.reduce((s, a) => s + a.balance, 0)), money,
    unallocated: amountOf(bs.assets, ctx.sys.unallocated), unallocated_id: ctx.sys.unallocated,
    suspense: amountOf(bs.liabilities, ctx.sys.suspense), suspense_id: ctx.sys.suspense,
    deposits: amountOf(bs.liabilities, ctx.sys.deposits), deposits_id: ctx.sys.deposits,
    journal_count: journals.n, account_count: ctx.accounts.length, locked_until: ctx.settings.books_locked_until,
    tagged_cash: tagged.cash, tagged_bank: tagged.bank,
  };
}

// Imported entries carry the mode of payment at the end of the description: "... [Cash]" or "... [Bank]".
const TAG_SQL = { cash: "description LIKE '%[[]Cash]'", bank: "description LIKE '%[[]Bank]'" };

/** How many transactions with no cash/bank account say [Cash] or [Bank] in their description. */
export async function taggedUnallocated() {
  const row = await q.get(`
    SELECT COALESCE(SUM(CASE WHEN ${TAG_SQL.cash} THEN 1 ELSE 0 END), 0) AS cash,
           COALESCE(SUM(CASE WHEN ${TAG_SQL.bank} THEN 1 ELSE 0 END), 0) AS bank
    FROM rz_transactions WHERE account_id IS NULL`);
  return { cash: row.cash, bank: row.bank };
}

/** Puts those transactions on the given cash and bank accounts. Entries in a locked period are left alone. */
export async function allocateTagged({ cashAccountId, bankAccountId }) {
  const { books_locked_until: lock } = await accountSettings();
  const run = async (tag, accountId) => (accountId
    ? (await q.run(`UPDATE rz_transactions SET account_id = ? WHERE account_id IS NULL AND ${TAG_SQL[tag]} AND [date] > ?`, accountId, lock || MIN_DATE)).changes
    : 0);
  return { cash: await run('cash', cashAccountId), bank: await run('bank', bankAccountId) };
}

/** First and last posting dates, so the screens can offer the financial years that actually have entries. */
export async function dateRange() {
  const row = await q.get(`
    SELECT MIN(d) AS first_date, MAX(d) AS last_date FROM (
      SELECT [date] AS d FROM rz_transactions UNION ALL SELECT [date] FROM rz_distributions UNION ALL SELECT [date] FROM rz_journal_entries) x`);
  return { first_date: row?.first_date || null, last_date: row?.last_date || null };
}

/** How many postings touch an account, from any source. An account with postings cannot be deleted. */
export async function postingCount(accountId) {
  const row = await q.get(`
    SELECT (SELECT COUNT(*) FROM rz_journal_lines WHERE account_id = ?)
         + (SELECT COUNT(*) FROM rz_transactions WHERE account_id = ?)
         + (SELECT COUNT(*) FROM rz_distributions WHERE account_id = ?)
         + (SELECT COUNT(*) FROM rz_transactions t JOIN rz_accounts a ON a.type = t.type AND a.name = t.category
            WHERE a.id = ? AND t.affects_pnl = 1) AS n`, accountId, accountId, accountId, accountId);
  return row.n;
}
