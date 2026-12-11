import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { q } from '../db.js';
import { requireAuth, requireAdmin } from '../auth.js';
import { deleteContract } from '../cascade.js';

const r = Router();
r.use(requireAuth, requireAdmin);

const FIELDS = ['tenant_name', 'tenant_phone', 'tenant_email', 'tenant_id_number', 'tenant_address',
  'business_name', 'start_date', 'end_date', 'monthly_rent', 'deposit', 'payment_day', 'status', 'notes'];

async function syncItemStatus(itemId) {
  const active = await q.get("SELECT 1 AS ok FROM rz_contracts WHERE item_id = ? AND status = 'active'", itemId);
  const item = await q.get('SELECT status FROM rz_items WHERE id = ?', itemId);
  if (!item) return;
  if (active && item.status !== 'rented') await q.run("UPDATE rz_items SET status = 'rented' WHERE id = ?", itemId);
  if (!active && item.status === 'rented') await q.run("UPDATE rz_items SET status = 'vacant' WHERE id = ?", itemId);
}

r.get('/', async (_req, res) => {
  res.json(await q.all(`
    SELECT c.*, i.name AS item_name, i.project_id, p.name AS project_name
    FROM rz_contracts c JOIN rz_items i ON i.id = c.item_id JOIN rz_projects p ON p.id = i.project_id
    ORDER BY CASE WHEN c.status = 'active' THEN 0 ELSE 1 END, c.end_date`));
});

r.post('/', async (req, res) => {
  const b = req.body || {};
  const itemId = Number(b.item_id);
  if (!itemId || !b.tenant_name || !b.start_date || !b.end_date) {
    return res.status(400).json({ error: 'item_id, tenant_name, start_date and end_date are required' });
  }
  if (!await q.get('SELECT 1 AS ok FROM rz_items WHERE id = ?', itemId)) return res.status(404).json({ error: 'Item not found' });
  if ((b.status || 'active') === 'active' && await q.get("SELECT 1 AS ok FROM rz_contracts WHERE item_id = ? AND status = 'active'", itemId)) {
    return res.status(409).json({ error: 'This item already has an active contract. End it first.' });
  }
  const info = await q.run(
    `INSERT INTO rz_contracts (item_id, ${FIELDS.join(',')}) VALUES (?, ${FIELDS.map(() => '?').join(',')})`,
    itemId, b.tenant_name, b.tenant_phone || null, b.tenant_email || null, b.tenant_id_number || null,
    b.tenant_address || null, b.business_name || null, b.start_date, b.end_date, Number(b.monthly_rent) || 0,
    Number(b.deposit) || 0, Number(b.payment_day) || 1, b.status || 'active', b.notes || null);
  await syncItemStatus(itemId);
  res.status(201).json(await q.get('SELECT * FROM rz_contracts WHERE id = ?', info.lastInsertRowid));
});

r.put('/:id', async (req, res) => {
  const id = Number(req.params.id);
  const c = await q.get('SELECT * FROM rz_contracts WHERE id = ?', id);
  if (!c) return res.status(404).json({ error: 'Contract not found' });
  const b = req.body || {};
  if (b.status === 'active' && c.status !== 'active' &&
      await q.get("SELECT 1 AS ok FROM rz_contracts WHERE item_id = ? AND status = 'active' AND id != ?", c.item_id, id)) {
    return res.status(409).json({ error: 'Another contract is already active for this item' });
  }
  const values = FIELDS.map(f => {
    if (b[f] === undefined) return c[f];
    if (['monthly_rent', 'deposit', 'payment_day'].includes(f)) return Number(b[f]) || 0;
    return b[f] === '' ? null : b[f];
  });
  await q.run(`UPDATE rz_contracts SET ${FIELDS.map(f => `${f} = ?`).join(', ')} WHERE id = ?`, ...values, id);
  await syncItemStatus(c.item_id);
  res.json(await q.get('SELECT * FROM rz_contracts WHERE id = ?', id));
});

r.delete('/:id', async (req, res) => {
  const c = await q.get('SELECT item_id FROM rz_contracts WHERE id = ?', Number(req.params.id));
  if (!c) return res.status(404).json({ error: 'Contract not found' });
  await deleteContract(Number(req.params.id));
  await syncItemStatus(c.item_id);
  res.json({ ok: true });
});

// ----- Tenant login -----
// Gives the tenant of this contract a sign-in for the app, or attaches the contract to a login
// they already have (a tenant renting two units signs in once and sees both).
r.put('/:id/login', async (req, res) => {
  const id = Number(req.params.id);
  const c = await q.get('SELECT * FROM rz_contracts WHERE id = ?', id);
  if (!c) return res.status(404).json({ error: 'Contract not found' });
  const b = req.body || {};
  const email = String(b.email || '').trim();
  if (!email) return res.status(400).json({ error: 'An email to sign in with is required' });
  if (b.dues_from && !/^\d{4}-\d{2}-\d{2}$/.test(b.dues_from)) return res.status(400).json({ error: 'Date must be YYYY-MM-DD' });
  if (b.password && String(b.password).length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters' });

  let user = await q.get('SELECT id, role FROM rz_users WHERE LOWER(email) = LOWER(?)', email);
  if (user && user.role !== 'tenant') return res.status(409).json({ error: 'That email belongs to a shareholder or staff login. Use a different one.' });
  if (user) {
    if (b.password) await q.run('UPDATE rz_users SET password_hash = ? WHERE id = ?', bcrypt.hashSync(String(b.password), 10), user.id);
  } else {
    if (!b.password) return res.status(400).json({ error: 'A password is required for a new login' });
    const info = await q.run('INSERT INTO rz_users (name, email, password_hash, role, phone) VALUES (?, ?, ?, ?, ?)',
      c.tenant_name, email, bcrypt.hashSync(String(b.password), 10), 'tenant', c.tenant_phone || null);
    user = { id: info.lastInsertRowid };
  }
  // Unless told otherwise, dues start with the current month: older rent is taken as settled.
  const duesFrom = b.dues_from || c.dues_from || `${new Date().toISOString().slice(0, 7)}-01`;
  await q.run('UPDATE rz_contracts SET tenant_user_id = ?, dues_from = ?, opening_due = ? WHERE id = ?',
    user.id, duesFrom, b.opening_due === undefined || b.opening_due === '' ? c.opening_due : Math.max(0, Number(b.opening_due) || 0), id);
  res.json({ ok: true, tenant_login: email, dues_from: duesFrom });
});

// Detaches the login from this contract. The login itself is removed on the Users page.
r.delete('/:id/login', async (req, res) => {
  await q.run('UPDATE rz_contracts SET tenant_user_id = NULL WHERE id = ?', Number(req.params.id));
  res.json({ ok: true });
});

export default r;
