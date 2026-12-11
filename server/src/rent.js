import { q } from './db.js';
import { todayStr } from './ledger.js';

/**
 * What a tenant owes on a tenancy contract.
 *
 * Rent falls due once a month on the contract's payment day. Dues are counted from the
 * contract's `dues_from` date (set when the tenant's login is created) rather than from the
 * start of the lease, because older receipts were imported in bulk and cannot be matched to
 * months reliably. Anything owed before that date is carried as `opening_due`.
 * Receipts are the income entries in the "Rent" category recorded against the contract.
 */

const pad = (n) => String(n).padStart(2, '0');
const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** Every date rent falls due between `from` and `to`, oldest first. */
export function dueDates(contract, from, to) {
  const out = [];
  if (!contract.monthly_rent || from > to) return out;
  let [y, m] = from.split('-').map(Number);
  const [ey, em] = to.split('-').map(Number);
  const startMonth = contract.start_date.slice(0, 7);
  while (y < ey || (y === ey && m <= em)) {
    const month = `${y}-${pad(m)}`;
    let due = `${month}-${pad(Math.min(Number(contract.payment_day) || 1, lastDay(y, m)))}`;
    if (month === startMonth && due < contract.start_date) due = contract.start_date; // first rent is due the day the lease starts
    if (due >= from && due <= to) out.push({ month, due_date: due, amount: Number(contract.monthly_rent) });
    m++; if (m > 12) { m = 1; y++; }
  }
  return out;
}

/** Income recorded for this tenancy: tagged with the contract, or untagged on the unit during the lease. */
export async function receipts(contract, from) {
  return q.all(`
    SELECT id, category, amount, [date], description, affects_pnl FROM rz_transactions
    WHERE type = 'income' AND [date] >= ?
      AND (contract_id = ? OR (contract_id IS NULL AND item_id = ? AND [date] BETWEEN ? AND ?))
    ORDER BY [date] DESC, id DESC`, from, contract.id, contract.item_id, contract.start_date, contract.end_date);
}

/** The date dues are counted from: the later of the lease start and the contract's dues_from. */
const duesStart = (contract) => (contract.dues_from && contract.dues_from > contract.start_date ? contract.dues_from : contract.start_date);

export async function rentStatement(contract) {
  return buildStatement(contract, await receipts(contract, duesStart(contract)), todayStr());
}

/** The arithmetic on its own, given the receipts: kept apart from the database so it can be checked. */
export function buildStatement(contract, history, today) {
  const from = duesStart(contract);
  // An ended tenancy stops accruing on the day it ended.
  const horizon = contract.status === 'active' ? contract.end_date : (contract.end_date < today ? contract.end_date : today);
  const all = dueDates(contract, from, horizon);
  const paid = history.filter(t => t.category.toLowerCase() === 'rent').reduce((a, t) => a + Number(t.amount), 0);
  const opening = Number(contract.opening_due) || 0;

  // Receipts settle the opening balance first, then the months in order.
  let pool = Math.max(0, paid - opening);
  const months = all.map(d => {
    const covered = Math.min(pool, d.amount);
    pool -= covered;
    const status = covered >= d.amount ? 'paid' : d.due_date > today ? 'upcoming' : covered > 0 ? 'part' : 'due';
    return { ...d, paid: covered, status };
  });
  const charged = all.filter(d => d.due_date <= today).reduce((a, d) => a + d.amount, 0);
  const balance = Math.round((opening + charged - paid) * 100) / 100;
  const unpaid = months.find(m => m.status === 'due' || m.status === 'part');
  const next = months.find(m => m.due_date > today && m.status !== 'paid');

  return {
    balance, // above zero: rent owed today; below zero: paid ahead
    opening_due: opening, charged, paid,
    overdue_since: balance > 0 ? (unpaid?.due_date ?? from) : null,
    next_due: next ? { date: next.due_date, amount: next.amount - next.paid } : null,
    // The year behind us and the next due date: enough to read, without the whole lease.
    months: months.filter(m => m.due_date <= today || m === next).slice(-13).reverse(),
    history,
  };
}
