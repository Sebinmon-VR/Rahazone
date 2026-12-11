import jwt from 'jsonwebtoken';
import { q } from './db.js';
import { cached } from './cache.js';

export const JWT_SECRET = process.env.JWT_SECRET || 'rahazone-dev-secret-change-me';

export function signToken(user) {
  return jwt.sign({ id: user.id, role: user.role }, JWT_SECRET, { expiresIn: '7d' });
}

export async function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : req.query.token;
  if (!token) return res.status(401).json({ error: 'Not authenticated' });
  let payload;
  try { payload = jwt.verify(token, JWT_SECRET); }
  catch { return res.status(401).json({ error: 'Invalid or expired token' }); }
  // Looked up on every request, so it is remembered for a minute. Any change made through the
  // API (a new role, a deleted user) clears the cache and takes effect at once.
  const user = await cached(`user:${payload.id}`, () =>
    q.get('SELECT id, name, email, role, phone FROM rz_users WHERE id = ?', payload.id), 60_000);
  if (!user) return res.status(401).json({ error: 'User no longer exists' });
  req.user = user;
  next();
}

export function requireAdmin(req, res, next) {
  if (req.user?.role !== 'admin') return res.status(403).json({ error: 'Admin access required' });
  next();
}

/** Admins and accountants see every project with whole-project figures; shareholders see their own share. */
export const isStaff = (user) => user?.role === 'admin' || user?.role === 'accountant';

/** Bookkeeping (transactions, profit payments, the accounts module) is open to admins and accountants. */
export function requireFinance(req, res, next) {
  if (!isStaff(req.user)) return res.status(403).json({ error: 'Accountant or admin access required' });
  next();
}

/** True if the user is an admin or accountant, or holds a share in the project. */
export async function canAccessProject(user, projectId) {
  if (isStaff(user)) return true;
  const row = await cached(`access:${projectId}:${user.id}`, () =>
    q.get('SELECT 1 AS ok FROM rz_project_shares WHERE project_id = ? AND user_id = ?', projectId, user.id), 60_000);
  return !!row;
}

/** True if this tenant's login is attached to a tenancy matching the given unit, project or contract. */
export async function tenantHas(user, { itemId, projectId, contractId }) {
  if (user?.role !== 'tenant') return false;
  const row = contractId ? await q.get('SELECT 1 AS ok FROM rz_contracts WHERE tenant_user_id = ? AND id = ?', user.id, contractId)
    : itemId ? await q.get('SELECT 1 AS ok FROM rz_contracts WHERE tenant_user_id = ? AND item_id = ?', user.id, itemId)
    : await q.get('SELECT 1 AS ok FROM rz_contracts c JOIN rz_items i ON i.id = c.item_id WHERE c.tenant_user_id = ? AND i.project_id = ?', user.id, projectId);
  return !!row;
}

export async function itemProjectId(itemId) {
  return (await q.get('SELECT project_id FROM rz_items WHERE id = ?', itemId))?.project_id;
}

export async function contractProjectId(contractId) {
  return (await q.get(
    'SELECT i.project_id FROM rz_contracts c JOIN rz_items i ON i.id = c.item_id WHERE c.id = ?', contractId
  ))?.project_id;
}
