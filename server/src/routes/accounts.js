import { Router } from 'express';
import { q, tx } from '../db.js';
import { requireAuth, requireFinance } from '../auth.js';
import {
  GROUPS, TYPES, MONEY_SUBTYPE, DATE_RE, validSubtype, ledgerContext, accountSettings, saveAccountSettings, lockError,
  fyStart, todayStr, trialBalance, balanceSheet, profitAndLoss, accountLedger, dayBook, accountsWithBalances, overview, postingCount,
  moneyAccountId, allocateTagged, dateRange,
} from '../ledger.js';

/**
 * Accounts module (admins and accountants): chart of accounts, journal vouchers and the
 * statements drawn from the general ledger. See ledger.js for how the ledger is built.
 */
const r = Router();
r.use(requireAuth, requireFinance);

const VOUCHER_PREFIX = { journal: 'JV', receipt: 'RV', payment: 'PV', contra: 'CV', opening: 'OB' };
const dateParam = (v) => (DATE_RE.test(String(v || '')) ? String(v) : undefined);
const idParam = (v) => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : undefined; };
const cents = (v) => Math.round((Number(v) || 0) * 100);
const fail = (status, message) => Object.assign(new Error(message), { status });
const sendError = (res, e) => (e.status ? res.status(e.status).json({ error: e.message }) : Promise.reject(e));

/** Period from the query string; defaults to the current financial year to date. */
function period(req, ctx) {
  const to = dateParam(req.query.to) || todayStr();
  const from = dateParam(req.query.from) || (req.query.from === 'all' ? '0000-00-00' : fyStart(to, ctx.settings.fy_start_month));
  return { from, to, projectId: idParam(req.query.project_id) };
}

// ----- Reference data -----

r.get('/meta', async (_req, res) => {
  const [settings, projects, range] = await Promise.all([accountSettings(), q.all('SELECT id, name FROM rz_projects ORDER BY name'), dateRange()]);
  res.json({ groups: GROUPS, voucher_types: Object.keys(VOUCHER_PREFIX), settings, projects, ...range, today: todayStr() });
});

// Cash and bank accounts, for the "received in / paid from" picker on transactions and profit payments
r.get('/money', async (_req, res) => {
  res.json(await q.all('SELECT id, code, name, system_key FROM rz_accounts WHERE subtype = ? AND is_active = 1 ORDER BY code, name', MONEY_SUBTYPE));
});

r.put('/settings', async (req, res) => {
  try { res.json(await saveAccountSettings(req.body || {})); }
  catch (e) { res.status(400).json({ error: e.message }); }
});

// One-off helper: imported entries say [Cash] or [Bank] in their description; post them to real accounts.
r.post('/allocate-tagged', async (req, res) => {
  let ids;
  try {
    ids = { cashAccountId: await moneyAccountId(req.body?.cash_account_id), bankAccountId: await moneyAccountId(req.body?.bank_account_id) };
  } catch (e) { return res.status(400).json({ error: e.message }); }
  res.json(await allocateTagged(ids));
});

// ----- Statements -----

r.get('/overview', async (req, res) => {
  const ctx = await ledgerContext();
  res.json(await overview(ctx, dateParam(req.query.to) || todayStr()));
});

r.get('/trial-balance', async (req, res) => {
  const ctx = await ledgerContext();
  const { from, to } = period(req, ctx);
  res.json(await trialBalance(ctx, { from, to }));
});

r.get('/balance-sheet', async (req, res) => {
  const ctx = await ledgerContext();
  res.json(await balanceSheet(ctx, dateParam(req.query.to) || todayStr()));
});

r.get('/profit-loss', async (req, res) => {
  const ctx = await ledgerContext();
  res.json(await profitAndLoss(ctx, period(req, ctx)));
});

r.get('/day-book', async (req, res) => {
  const ctx = await ledgerContext();
  const { from, to } = period(req, ctx);
  res.json(await dayBook(ctx, { from, to }));
});

r.get('/ledger/:id', async (req, res) => {
  const ctx = await ledgerContext();
  const ledger = await accountLedger(ctx, Number(req.params.id), period(req, ctx));
  if (!ledger) return res.status(404).json({ error: 'Account not found' });
  res.json(ledger);
});

// ----- Journal vouchers -----

async function loadJournals(where, params) {
  const entries = await q.all(
    `SELECT e.id, e.voucher_type, e.entry_no, e.[date], e.reference, e.narration, e.created_at, e.updated_at, u.name AS created_by_name
     FROM rz_journal_entries e LEFT JOIN rz_users u ON u.id = e.created_by
     WHERE ${where} ORDER BY e.[date] DESC, e.id DESC`, ...params);
  if (entries.length === 0) return [];
  const lines = await q.all(
    `SELECT l.id, l.entry_id, l.line_no, l.account_id, a.name AS account_name, a.code AS account_code, l.project_id, p.name AS project_name,
            l.debit, l.credit, l.description
     FROM rz_journal_lines l
     JOIN rz_journal_entries e ON e.id = l.entry_id
     JOIN rz_accounts a ON a.id = l.account_id
     LEFT JOIN rz_projects p ON p.id = l.project_id
     WHERE ${where} ORDER BY l.entry_id, l.line_no`, ...params);
  const byEntry = new Map(entries.map(e => [e.id, { ...e, lines: [], amount: 0 }]));
  for (const l of lines) {
    const e = byEntry.get(l.entry_id);
    e.lines.push(l);
    e.amount = Math.round((e.amount + l.debit) * 100) / 100;
  }
  return [...byEntry.values()];
}

r.get('/journals', async (req, res) => {
  const conds = ['1 = 1'];
  const params = [];
  const from = dateParam(req.query.from), to = dateParam(req.query.to);
  if (from) { conds.push('e.[date] >= ?'); params.push(from); }
  if (to) { conds.push('e.[date] <= ?'); params.push(to); }
  res.json(await loadJournals(conds.join(' AND '), params));
});

r.get('/journals/:id', async (req, res) => {
  const [journal] = await loadJournals('e.id = ?', [Number(req.params.id) || 0]);
  if (!journal) return res.status(404).json({ error: 'Voucher not found' });
  res.json(journal);
});

/** Checks a voucher from the form and returns it normalised. Throws { status, message } on bad input. */
async function readVoucher(body) {
  const b = body || {};
  if (!VOUCHER_PREFIX[b.voucher_type]) throw fail(400, 'Pick a voucher type');
  if (!DATE_RE.test(String(b.date || ''))) throw fail(400, 'Date is required (YYYY-MM-DD)');
  const raw = (Array.isArray(b.lines) ? b.lines : []).filter(l => l && (l.account_id || cents(l.debit) || cents(l.credit)));
  if (raw.length < 2) throw fail(400, 'A voucher needs at least two lines');

  const [accounts, projects] = await Promise.all([
    q.all('SELECT id, name, type, is_active FROM rz_accounts'),
    q.all('SELECT id FROM rz_projects'),
  ]);
  const accountOf = new Map(accounts.map(a => [a.id, a]));
  const projectIds = new Set(projects.map(p => p.id));
  let debit = 0, credit = 0;
  const lines = raw.map((l, i) => {
    const n = i + 1;
    const account = accountOf.get(Number(l.account_id));
    if (!account) throw fail(400, `Line ${n}: pick an account`);
    const dr = cents(l.debit), cr = cents(l.credit);
    if (dr < 0 || cr < 0) throw fail(400, `Line ${n}: amounts cannot be negative`);
    if ((dr > 0) === (cr > 0)) throw fail(400, `Line ${n}: enter either a debit or a credit amount`);
    const projectId = l.project_id ? Number(l.project_id) : null;
    if (projectId && !projectIds.has(projectId)) throw fail(400, `Line ${n}: project not found`);
    // Profit is shared out project by project, so income and expense always need a project.
    if (!projectId && (account.type === 'income' || account.type === 'expense')) {
      throw fail(400, `Line ${n}: "${account.name}" is an ${account.type} account, so the line needs a project`);
    }
    debit += dr; credit += cr;
    return { account_id: account.id, project_id: projectId, debit: dr / 100, credit: cr / 100, description: String(l.description || '').trim().slice(0, 500) || null };
  });
  if (debit !== credit) throw fail(400, `Debits (${(debit / 100).toFixed(2)}) and credits (${(credit / 100).toFixed(2)}) must be equal`);
  return {
    voucher_type: b.voucher_type, date: b.date,
    reference: String(b.reference || '').trim().slice(0, 100) || null,
    narration: String(b.narration || '').trim().slice(0, 1000) || null,
    lines,
  };
}

/** Next voucher number for a type, e.g. JV-0007. Numbers run separately for each voucher type. */
async function nextNumber(t, voucherType) {
  const row = await t.get('SELECT COALESCE(MAX(seq), 0) + 1 AS seq FROM rz_journal_entries WITH (UPDLOCK, HOLDLOCK) WHERE voucher_type = ?', voucherType);
  return { seq: row.seq, entry_no: `${VOUCHER_PREFIX[voucherType]}-${String(row.seq).padStart(4, '0')}` };
}

async function insertLines(t, entryId, lines) {
  let n = 0;
  for (const l of lines) {
    await t.run('INSERT INTO rz_journal_lines (entry_id, line_no, account_id, project_id, debit, credit, description) VALUES (?,?,?,?,?,?,?)',
      entryId, ++n, l.account_id, l.project_id, l.debit, l.credit, l.description);
  }
}

r.post('/journals', async (req, res) => {
  let v;
  try {
    v = await readVoucher(req.body);
    const locked = await lockError(v.date);
    if (locked) throw fail(400, locked);
  } catch (e) { return sendError(res, e); }
  const id = await tx(async t => {
    const { seq, entry_no } = await nextNumber(t, v.voucher_type);
    const info = await t.run(
      'INSERT INTO rz_journal_entries (voucher_type, seq, entry_no, [date], reference, narration, created_by) VALUES (?,?,?,?,?,?,?)',
      v.voucher_type, seq, entry_no, v.date, v.reference, v.narration, req.user.id);
    await insertLines(t, info.lastInsertRowid, v.lines);
    return info.lastInsertRowid;
  });
  res.status(201).json((await loadJournals('e.id = ?', [id]))[0]);
});

r.put('/journals/:id', async (req, res) => {
  const existing = await q.get('SELECT * FROM rz_journal_entries WHERE id = ?', Number(req.params.id));
  if (!existing) return res.status(404).json({ error: 'Voucher not found' });
  let v;
  try {
    v = await readVoucher(req.body);
    const locked = await lockError(existing.date, v.date);
    if (locked) throw fail(400, locked);
  } catch (e) { return sendError(res, e); }
  await tx(async t => {
    // The number stays with the voucher unless its type changes.
    const num = v.voucher_type === existing.voucher_type ? { seq: existing.seq, entry_no: existing.entry_no } : await nextNumber(t, v.voucher_type);
    await t.run('UPDATE rz_journal_entries SET voucher_type=?, seq=?, entry_no=?, [date]=?, reference=?, narration=?, updated_at=SYSUTCDATETIME() WHERE id=?',
      v.voucher_type, num.seq, num.entry_no, v.date, v.reference, v.narration, existing.id);
    await t.run('DELETE FROM rz_journal_lines WHERE entry_id = ?', existing.id);
    await insertLines(t, existing.id, v.lines);
  });
  res.json((await loadJournals('e.id = ?', [existing.id]))[0]);
});

r.delete('/journals/:id', async (req, res) => {
  const existing = await q.get('SELECT id, [date] FROM rz_journal_entries WHERE id = ?', Number(req.params.id));
  if (!existing) return res.json({ ok: true });
  const locked = await lockError(existing.date);
  if (locked) return res.status(400).json({ error: locked });
  await q.run('DELETE FROM rz_journal_entries WHERE id = ?', existing.id); // cascades lines
  res.json({ ok: true });
});

// ----- Chart of accounts -----

r.get('/', async (req, res) => {
  const ctx = await ledgerContext();
  res.json(await accountsWithBalances(ctx, dateParam(req.query.to) || todayStr()));
});

/** Shared checks for creating and editing an account. `current` is the row being edited, if any. */
async function readAccount(body, current) {
  const b = body || {};
  const type = current ? current.type : b.type;
  if (!TYPES.includes(type)) throw fail(400, 'Pick an account type');
  const name = String(b.name ?? current?.name ?? '').trim();
  if (!name) throw fail(400, 'Account name is required');
  // Income and expense account names double as transaction categories, which are limited to 50 characters.
  const max = type === 'income' || type === 'expense' ? 50 : 200;
  if (name.length > max) throw fail(400, `Name is too long (maximum ${max} characters)`);
  const subtype = current?.system_key ? current.subtype : (b.subtype ?? current?.subtype);
  if (!validSubtype(type, subtype)) throw fail(400, 'Pick a group for this account');
  const code = b.code === undefined ? (current?.code ?? null) : (String(b.code || '').trim().slice(0, 20) || null);
  const self = current?.id ?? 0;
  if (code && await q.get('SELECT 1 AS ok FROM rz_accounts WHERE code = ? AND id <> ?', code, self)) throw fail(409, `Code ${code} is already used by another account`);
  if (await q.get('SELECT 1 AS ok FROM rz_accounts WHERE type = ? AND name = ? AND id <> ?', type, name, self)) throw fail(409, `There is already ${/^[aeiou]/.test(type) ? 'an' : 'a'} ${type} account called "${name}"`);
  const description = b.description === undefined ? (current?.description ?? null) : (String(b.description || '').trim().slice(0, 500) || null);
  const active = current?.system_key ? 1 : b.is_active === undefined ? (current ? (current.is_active ? 1 : 0) : 1)
    : (b.is_active === true || b.is_active === 1 || b.is_active === '1' || b.is_active === 'true' ? 1 : 0);
  return { type, name, subtype, code, description, active };
}

r.post('/', async (req, res) => {
  let a;
  try { a = await readAccount(req.body, null); } catch (e) { return sendError(res, e); }
  const info = await q.run('INSERT INTO rz_accounts (code, name, type, subtype, description, is_active) VALUES (?,?,?,?,?,?)',
    a.code, a.name, a.type, a.subtype, a.description, a.active);
  res.status(201).json(await q.get('SELECT * FROM rz_accounts WHERE id = ?', info.lastInsertRowid));
});

r.put('/:id', async (req, res) => {
  const current = await q.get('SELECT * FROM rz_accounts WHERE id = ?', Number(req.params.id));
  if (!current) return res.status(404).json({ error: 'Account not found' });
  let a;
  try { a = await readAccount(req.body, current); } catch (e) { return sendError(res, e); }
  await tx(async t => {
    await t.run('UPDATE rz_accounts SET code=?, name=?, subtype=?, description=?, is_active=? WHERE id=?', a.code, a.name, a.subtype, a.description, a.active, current.id);
    // An income/expense account is linked to transactions by name, so renaming it renames the category too.
    if ((a.type === 'income' || a.type === 'expense') && a.name !== current.name) {
      await t.run('UPDATE rz_transactions SET category = ? WHERE type = ? AND category = ? AND affects_pnl = 1', a.name, a.type, current.name);
    }
  });
  res.json(await q.get('SELECT * FROM rz_accounts WHERE id = ?', current.id));
});

r.delete('/:id', async (req, res) => {
  const current = await q.get('SELECT * FROM rz_accounts WHERE id = ?', Number(req.params.id));
  if (!current) return res.json({ ok: true });
  if (current.system_key) return res.status(400).json({ error: 'This account is used by the system and cannot be deleted' });
  const n = await postingCount(current.id);
  if (n > 0) return res.status(400).json({ error: `"${current.name}" has ${n} posting${n === 1 ? '' : 's'}. Mark it inactive instead, or move the postings first.` });
  await q.run('DELETE FROM rz_accounts WHERE id = ?', current.id);
  res.json({ ok: true });
});

export default r;
