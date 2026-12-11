import { q } from './db.js';
import { cached } from './cache.js';

/**
 * Profit & loss.
 *  - Only transactions with affects_pnl = 1 count. Security deposits, refunds and transfers
 *    are stored with affects_pnl = 0 so they appear in the ledger and in "deposits held" only.
 *  - A shareholder's portion is computed month by month with the share they held in that month
 *    (rz_share_history), because shares change over time. Without history rows the current
 *    share in rz_project_shares applies to every month.
 *  - Journal vouchers posted to an income or expense account (accounts module: depreciation,
 *    accruals, corrections…) count too, in the project the voucher line is tagged with. Every such
 *    line must carry a project, so project profit always adds up to the profit in the books.
 */

const BEGINNING = '1900-01-01';

/** Everything that makes up profit: P&L transactions plus journal lines on income/expense accounts. */
const PNL_SOURCE = `
  SELECT project_id, [date], type, category, amount, affects_pnl FROM rz_transactions
  UNION ALL
  SELECT l.project_id, e.[date], a.type, a.name,
         CASE WHEN a.type = 'income' THEN l.credit - l.debit ELSE l.debit - l.credit END, CAST(1 AS BIT)
  FROM rz_journal_lines l
  JOIN rz_journal_entries e ON e.id = l.entry_id
  JOIN rz_accounts a ON a.id = l.account_id
  WHERE a.type IN ('income','expense') AND l.project_id IS NOT NULL`;

/** P&L entries matching a WHERE clause (on project_id / [date]), aggregated by month, type and category. */
function monthlyRows(where, params) {
  return cached(`pnl-rows:${where}:${JSON.stringify(params)}`, () => q.all(
    `SELECT LEFT([date],7) AS month, type, category, COALESCE(SUM(amount),0) AS amount
     FROM (${PNL_SOURCE}) src WHERE ${where} AND affects_pnl = 1
     GROUP BY LEFT([date],7), type, category ORDER BY LEFT([date],7)`, ...params));
}

/**
 * Every current share and every share change, read once and kept in memory. Both tables are tiny,
 * and reading them whole replaces two queries per shareholder per project.
 */
function shareTables() {
  return cached('share-tables', async () => {
    const [shares, changes] = await Promise.all([
      q.all('SELECT project_id, user_id, share_percent FROM rz_project_shares'),
      q.all('SELECT project_id, user_id, share_percent, effective_from FROM rz_share_history ORDER BY effective_from, id'),
    ]);
    const current = new Map(shares.map(s => [`${s.project_id}:${s.user_id}`, s.share_percent]));
    const history = new Map();
    for (const h of changes) {
      const key = `${h.project_id}:${h.user_id}`;
      if (!history.has(key)) history.set(key, []);
      history.get(key).push(h);
    }
    return { shares, current, history };
  });
}

/** Number of shareholders in a project and the total percentage allocated to them. */
export async function shareTotals(projectId) {
  const { shares } = await shareTables();
  const held = shares.filter(s => s.project_id === projectId);
  return { c: held.length, allocated: held.reduce((a, s) => a + s.share_percent, 0) };
}

/** Share a user holds in a project: `current` (percent) and `at(month)` (fraction in force that month). */
export async function shareWeights(projectId, userId) {
  const tables = await shareTables();
  const key = `${projectId}:${userId}`;
  const currentPct = tables.current.get(key) || 0;
  const history = tables.history.get(key) || [];
  if (history.length === 0) return { current: currentPct, at: () => currentPct / 100 };
  const steps = history.map(h => ({ month: h.effective_from.slice(0, 7), pct: h.share_percent }));
  return {
    current: currentPct,
    at(month) {
      let pct = 0;
      for (const s of steps) { if (s.month <= month) pct = s.pct; else break; }
      return pct / 100;
    },
  };
}

/** Totals, monthly series and category breakdown, each row weighted by w(month). */
function summarise(rows, w = () => 1) {
  const months = new Map();
  const cats = new Map();
  let income = 0, expense = 0;
  for (const r of rows) {
    const amt = r.amount * w(r.month);
    const m = months.get(r.month) || { month: r.month, income: 0, expense: 0 };
    m[r.type] += amt;
    months.set(r.month, m);
    const k = `${r.type}\0${r.category}`;
    cats.set(k, { type: r.type, category: r.category, amount: (cats.get(k)?.amount || 0) + amt });
    if (r.type === 'income') income += amt; else expense += amt;
  }
  const monthly = [...months.values()].map(m => ({ ...m, net: m.income - m.expense }));
  const byCategory = [...cats.values()].sort((a, b) => a.type.localeCompare(b.type) || b.amount - a.amount);
  return { income, expense, net: income - expense, monthly, byCategory };
}

/** Net of non-P&L money in minus out (security deposits received less refunded) for a WHERE clause. */
export async function depositsHeld(where, params) {
  const row = await cached(`deposits:${where}:${JSON.stringify(params)}`, () => q.get(
    `SELECT COALESCE(SUM(CASE WHEN type='income' THEN amount ELSE -amount END),0) AS held
     FROM rz_transactions WHERE ${where} AND affects_pnl = 0`, ...params));
  return row.held;
}

/**
 * Aggregate P&L for a project, optionally filtered to a date range (YYYY-MM-DD).
 * With `userId`, adds that shareholder's portion: share_percent (current), my_income,
 * my_expense, my_net, monthly[].my_*, byCategory[].my_amount.
 */
export async function projectPnl(projectId, { from, to, userId } = {}) {
  const conds = ['project_id = ?'];
  const params = [projectId];
  if (from) { conds.push('[date] >= ?'); params.push(from); }
  if (to) { conds.push('[date] <= ?'); params.push(to); }
  const where = conds.join(' AND ');

  const [rows, deposits, weights] = await Promise.all([
    monthlyRows(where, params),
    depositsHeld(where, params),
    userId ? shareWeights(projectId, userId) : null,
  ]);
  const all = summarise(rows);
  const result = { ...all, deposits_held: deposits };
  if (weights) {
    const mine = summarise(rows, weights.at);
    const mineMonth = new Map(mine.monthly.map(m => [m.month, m]));
    const mineCat = new Map(mine.byCategory.map(c => [`${c.type}\0${c.category}`, c.amount]));
    result.share_percent = weights.current;
    result.my_income = mine.income;
    result.my_expense = mine.expense;
    result.my_net = mine.net;
    result.monthly = all.monthly.map(m => {
      const x = mineMonth.get(m.month) || { income: 0, expense: 0, net: 0 };
      return { ...m, my_income: x.income, my_expense: x.expense, my_net: x.net };
    });
    result.byCategory = all.byCategory.map(c => ({ ...c, my_amount: mineCat.get(`${c.type}\0${c.category}`) || 0 }));
  }
  return result;
}

/**
 * All-time profit attributed to each (project, user) pair that holds or has held a share:
 * [{ project_id, user_id, share_percent (current), earned }].
 */
export async function earnedByUser(projectId) {
  const tables = await shareTables();
  // Everyone who holds or has held a share, as [project, user] pairs.
  const pairs = [...new Set([...tables.current.keys(), ...tables.history.keys()])]
    .map(key => key.split(':').map(Number))
    .filter(([pid]) => !projectId || pid === projectId);
  const projectIds = [...new Set(pairs.map(([pid]) => pid))];
  const rows = await Promise.all(projectIds.map(pid => monthlyRows('project_id = ?', [pid])));
  const rowsByProject = new Map(projectIds.map((pid, i) => [pid, rows[i]]));
  return Promise.all(pairs.map(async ([project_id, user_id]) => {
    const w = await shareWeights(project_id, user_id);
    return { project_id, user_id, share_percent: w.current, earned: summarise(rowsByProject.get(project_id), w.at).net };
  }));
}

/** Records a share change so profit before `effectiveFrom` keeps the previous share. Runs inside a transaction `t`. */
export async function recordShareChange(t, projectId, userId, previousPct, newPct, effectiveFrom) {
  const hasHistory = await t.get('SELECT TOP 1 1 AS ok FROM rz_share_history WHERE project_id = ? AND user_id = ?', projectId, userId);
  if (!hasHistory && previousPct != null) {
    // The share existed before history was tracked: it counts from the beginning.
    await t.run('INSERT INTO rz_share_history (project_id, user_id, share_percent, effective_from) VALUES (?,?,?,?)', projectId, userId, previousPct, BEGINNING);
  }
  await t.run('INSERT INTO rz_share_history (project_id, user_id, share_percent, effective_from) VALUES (?,?,?,?)', projectId, userId, newPct, effectiveFrom);
}
