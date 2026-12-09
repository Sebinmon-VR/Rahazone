import { Router } from 'express';
import { q } from '../db.js';
import { requireAuth, requireFinance, isStaff } from '../auth.js';
import { earnedByUser } from '../pnl.js';
import { lockError, moneyAccountId } from '../ledger.js';

/**
 * Profit distributions: money actually paid out to shareholders.
 * A shareholder's "earned" figure is their share of each project's all-time net profit;
 * balance = earned - paid. Admins and accountants see everyone, shareholders see only themselves.
 */
const r = Router();
r.use(requireAuth);

const LIST_SQL = `
  SELECT d.*, u.name AS user_name, p.name AS project_name, a.name AS account_name
  FROM rz_distributions d
  JOIN rz_users u ON u.id = d.user_id
  LEFT JOIN rz_projects p ON p.id = d.project_id
  LEFT JOIN rz_accounts a ON a.id = d.account_id`;

r.get('/', async (req, res) => {
  const rows = isStaff(req.user)
    ? await q.all(`${LIST_SQL} ORDER BY d.[date] DESC, d.id DESC`)
    : await q.all(`${LIST_SQL} WHERE d.user_id = ? ORDER BY d.[date] DESC, d.id DESC`, req.user.id);
  res.json(rows);
});

// Earned / paid / balance per shareholder
r.get('/summary', async (req, res) => {
  const mine = !isStaff(req.user);
  const [earned, paid, users] = await Promise.all([
    earnedByUser(),
    q.all('SELECT user_id, COALESCE(SUM(amount),0) AS paid FROM rz_distributions GROUP BY user_id'),
    q.all('SELECT id, name FROM rz_users'),
  ]);
  const nameOf = new Map(users.map(u => [u.id, u.name]));
  const visible = (userId) => !mine || userId === req.user.id;
  const byUser = new Map();
  const ensure = (id) => {
    if (!byUser.has(id)) byUser.set(id, { user_id: id, name: nameOf.get(id) || `User ${id}`, earned: 0, paid: 0, balance: 0, projects: [] });
    return byUser.get(id);
  };
  for (const e of earned) {
    if (!visible(e.user_id) || (e.share_percent === 0 && e.earned === 0)) continue;
    const u = ensure(e.user_id);
    u.earned += e.earned;
    u.projects.push({ project_id: e.project_id, share_percent: e.share_percent, earned: e.earned });
  }
  for (const p of paid) if (visible(p.user_id)) ensure(p.user_id).paid = p.paid; // paid but no longer a shareholder still gets a row
  if (mine && byUser.size === 0) ensure(req.user.id);
  const rows = [...byUser.values()].map(u => ({ ...u, balance: u.earned - u.paid }))
    .sort((a, b) => b.balance - a.balance);
  res.json(rows);
});

function validate(b) {
  if (!b.user_id) throw new Error('Shareholder is required');
  if (!b.date || !/^\d{4}-\d{2}-\d{2}$/.test(b.date)) throw new Error('Date is required (YYYY-MM-DD)');
  if (!(Number(b.amount) > 0)) throw new Error('Amount must be a positive number');
}

r.post('/', requireFinance, async (req, res) => {
  const b = req.body || {};
  let accountId;
  try {
    validate(b);
    accountId = await moneyAccountId(b.account_id);
    const locked = await lockError(b.date);
    if (locked) throw new Error(locked);
  } catch (e) { return res.status(400).json({ error: e.message }); }
  if (!await q.get('SELECT 1 AS ok FROM rz_users WHERE id = ?', Number(b.user_id))) return res.status(404).json({ error: 'Shareholder not found' });
  const info = await q.run(
    'INSERT INTO rz_distributions (user_id, project_id, amount, [date], mode, notes, account_id) VALUES (?,?,?,?,?,?,?)',
    Number(b.user_id), b.project_id ? Number(b.project_id) : null, Number(b.amount), b.date, b.mode || null, b.notes || null, accountId);
  res.status(201).json(await q.get(`${LIST_SQL} WHERE d.id = ?`, info.lastInsertRowid));
});

r.put('/:id', requireFinance, async (req, res) => {
  const d = await q.get('SELECT * FROM rz_distributions WHERE id = ?', Number(req.params.id));
  if (!d) return res.status(404).json({ error: 'Payment not found' });
  const b = { ...d, ...(req.body || {}) };
  let accountId;
  try {
    validate(b);
    accountId = req.body?.account_id === undefined ? d.account_id : await moneyAccountId(req.body.account_id);
    const locked = await lockError(d.date, b.date);
    if (locked) throw new Error(locked);
  } catch (e) { return res.status(400).json({ error: e.message }); }
  await q.run('UPDATE rz_distributions SET user_id=?, project_id=?, amount=?, [date]=?, mode=?, notes=?, account_id=? WHERE id=?',
    Number(b.user_id), b.project_id ? Number(b.project_id) : null, Number(b.amount), b.date, b.mode || null, b.notes || null, accountId, d.id);
  res.json(await q.get(`${LIST_SQL} WHERE d.id = ?`, d.id));
});

r.delete('/:id', requireFinance, async (req, res) => {
  const d = await q.get('SELECT [date] FROM rz_distributions WHERE id = ?', Number(req.params.id));
  const locked = d && await lockError(d.date);
  if (locked) return res.status(400).json({ error: locked });
  await q.run('DELETE FROM rz_distributions WHERE id = ?', Number(req.params.id));
  res.json({ ok: true });
});

export default r;
