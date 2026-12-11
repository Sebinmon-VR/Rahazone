import { Router } from 'express';
import { q, tx } from '../db.js';
import { requireAuth, requireAdmin, requireFinance, isStaff, canAccessProject, tenantHas } from '../auth.js';
import { projectPnl, earnedByUser, recordShareChange, shareTotals } from '../pnl.js';
import { deleteProject } from '../cascade.js';
import { lockError, moneyAccountId } from '../ledger.js';
import { deleteFiles } from '../storage.js';
import { withImage, storeImage, sendImage, unitPicture } from '../images.js';

const r = Router();
r.use(requireAuth);

async function shareFor(user, projectId) {
  if (isStaff(user)) return null;
  return q.get('SELECT share_percent, invested_amount FROM rz_project_shares WHERE project_id = ? AND user_id = ?', projectId, user.id);
}

async function projectSummary(p, user) {
  const [counts, pnl, share, shareholders] = await Promise.all([
    q.get(`SELECT COUNT(*) AS item_count, SUM(CASE WHEN status='rented' THEN 1 ELSE 0 END) AS rented_count
           FROM rz_items WHERE project_id = ?`, p.id),
    projectPnl(p.id, { userId: isStaff(user) ? undefined : user.id }),
    shareFor(user, p.id),
    shareTotals(p.id),
  ]);
  // The stored file name stays on the server; clients get a link that changes whenever the
  // photograph does, so they can keep a copy for as long as they like.
  const { image_file, ...fields } = p;
  const base = {
    ...fields,
    image_url: image_file ? `/api/projects/${p.id}/image?v=${encodeURIComponent(image_file)}` : null,
    item_count: counts.item_count,
    rented_count: counts.rented_count || 0,
    income: pnl.income, expense: pnl.expense, net: pnl.net,
  };
  // How many others hold shares, and how much is allocated, is for admins and accountants only.
  if (isStaff(user)) {
    base.shareholder_count = shareholders.c;
    base.allocated_percent = shareholders.allocated;
  }
  if (share) {
    base.share_percent = share.share_percent;
    base.invested_amount = share.invested_amount;
    base.my_income = pnl.my_income;
    base.my_expense = pnl.my_expense;
    base.my_net = pnl.my_net;
  }
  return base;
}

async function visibleProjects(user) {
  return isStaff(user)
    ? q.all('SELECT * FROM rz_projects ORDER BY created_at DESC')
    : q.all(`SELECT p.* FROM rz_projects p JOIN rz_project_shares s ON s.project_id = p.id
             WHERE s.user_id = ? ORDER BY p.created_at DESC`, user.id);
}

// List projects visible to the current user
r.get('/', async (req, res) => {
  const projects = await visibleProjects(req.user);
  res.json(await Promise.all(projects.map(p => projectSummary(p, req.user))));
});

// Portfolio-wide summary for the current user
r.get('/portfolio', async (req, res) => {
  const isAdmin = isStaff(req.user); // whole-portfolio view
  const pnlFor = (p) => projectPnl(p.id, { userId: isAdmin ? undefined : req.user.id });
  // Everything is asked for at once: each database round trip is slow, so none of them wait on another.
  const [{ summaries, pnls }, feedbackCount, expiring] = await Promise.all([
    visibleProjects(req.user).then(async projects => {
      const [summaries, pnls] = await Promise.all([
        Promise.all(projects.map(p => projectSummary(p, req.user))),
        Promise.all(projects.map(pnlFor)),
      ]);
      return { summaries, pnls };
    }),
    (req.user.role === 'admin'
      ? q.get('SELECT COUNT(*) AS c FROM rz_feedback WHERE admin_reply IS NULL')
      : q.get('SELECT COUNT(*) AS c FROM rz_feedback WHERE user_id = ?', req.user.id)).then(row => row.c),
    isAdmin ? q.all(`
      SELECT TOP 10 c.id, c.tenant_name, c.end_date, i.name AS item_name, p.name AS project_name, p.id AS project_id, i.id AS item_id
      FROM rz_contracts c JOIN rz_items i ON i.id = c.item_id JOIN rz_projects p ON p.id = i.project_id
      WHERE c.status = 'active' AND c.end_date <= CONVERT(NVARCHAR(10), DATEADD(day, 60, GETUTCDATE()), 23)
      ORDER BY c.end_date`) : [],
  ]);
  const totals = summaries.reduce((acc, p) => {
    acc.income += isAdmin ? p.income : p.my_income;
    acc.expense += isAdmin ? p.expense : p.my_expense;
    acc.items += p.item_count;
    acc.rented += p.rented_count;
    acc.invested += isAdmin ? (p.total_investment || 0) : (p.invested_amount || 0);
    return acc;
  }, { income: 0, expense: 0, items: 0, rented: 0, invested: 0 });
  totals.net = totals.income - totals.expense;

  // Monthly trend across all projects (share-weighted for users)
  const monthlyMap = new Map();
  for (const pnl of pnls) {
    for (const m of pnl.monthly) {
      const cur = monthlyMap.get(m.month) || { month: m.month, income: 0, expense: 0, net: 0 };
      cur.income += isAdmin ? m.income : m.my_income;
      cur.expense += isAdmin ? m.expense : m.my_expense;
      cur.net += isAdmin ? m.net : m.my_net;
      monthlyMap.set(m.month, cur);
    }
  }
  const monthly = [...monthlyMap.values()].sort((a, b) => a.month.localeCompare(b.month));

  res.json({ totals, monthly, projects: summaries, project_count: summaries.length, feedback_count: feedbackCount, expiring_contracts: expiring });
});

r.post('/', requireAdmin, async (req, res) => {
  const { name, location, description, type, total_investment, status } = req.body || {};
  if (!name) return res.status(400).json({ error: 'Project name is required' });
  const info = await q.run(
    'INSERT INTO rz_projects (name, location, description, type, total_investment, status) VALUES (?, ?, ?, ?, ?, ?)',
    name, location || null, description || null, type || 'building', Number(total_investment) || 0, status || 'active');
  res.status(201).json(await q.get('SELECT * FROM rz_projects WHERE id = ?', info.lastInsertRowid));
});

r.get('/:id', async (req, res) => {
  const id = Number(req.params.id);
  const [p, allowed] = await Promise.all([
    q.get('SELECT * FROM rz_projects WHERE id = ?', id),
    canAccessProject(req.user, id),
  ]);
  if (!p) return res.status(404).json({ error: 'Project not found' });
  if (!allowed) return res.status(403).json({ error: 'No access to this project' });

  const isAdmin = isStaff(req.user);
  // A shareholder sees only their own holding: other people's names, shares, investments and
  // earnings never leave the server. Admins and accountants see everyone.
  const own = isAdmin ? '' : ' AND s.user_id = ?';
  const ownArgs = isAdmin ? [] : [req.user.id];
  const [items, shareholders, documents, pnl, earned, shareHistory, summary] = await Promise.all([
    q.all(`
      SELECT i.*, c.id AS contract_id, c.tenant_name, c.business_name, c.monthly_rent, c.end_date AS contract_end
      FROM rz_items i
      LEFT JOIN rz_contracts c ON c.item_id = i.id AND c.status = 'active'
      WHERE i.project_id = ? ORDER BY i.floor, i.name`, id),
    q.all(`
      SELECT s.id, s.user_id, s.share_percent, s.invested_amount, u.name, u.email
      FROM rz_project_shares s JOIN rz_users u ON u.id = s.user_id
      WHERE s.project_id = ?${own} ORDER BY s.share_percent DESC`, id, ...ownArgs),
    q.all('SELECT * FROM rz_documents WHERE project_id = ? AND item_id IS NULL AND contract_id IS NULL ORDER BY created_at DESC', id),
    projectPnl(id, { from: req.query.from, to: req.query.to, userId: isAdmin ? undefined : req.user.id }),
    earnedByUser(id),
    q.all(`SELECT s.id, s.user_id, u.name, s.share_percent, s.effective_from
           FROM rz_share_history s JOIN rz_users u ON u.id = s.user_id
           WHERE s.project_id = ?${own} ORDER BY s.effective_from DESC, s.id DESC`, id, ...ownArgs),
    projectSummary(p, req.user),
  ]);
  const withEarned = shareholders.map(s => ({
    ...s, email: isAdmin ? s.email : undefined,
    earned: earned.find(e => e.user_id === s.user_id)?.earned ?? 0,
  }));
  res.json({ ...summary, items: items.map(unitPicture), shareholders: withEarned, documents, pnl, share_history: shareHistory });
});

// ----- Photograph -----
r.get('/:id/image', async (req, res) => {
  const id = Number(req.params.id);
  const [p, allowed] = await Promise.all([
    q.get('SELECT image_file FROM rz_projects WHERE id = ?', id),
    canAccessProject(req.user, id),
  ]);
  // A tenant may see the photograph of the building their unit is in, and nothing else about it.
  if (!allowed && !await tenantHas(req.user, { projectId: id })) return res.status(403).json({ error: 'No access to this project' });
  await sendImage(res, p?.image_file);
});

r.post('/:id/image', requireAdmin, withImage(async (req, res) => {
  const id = Number(req.params.id);
  const p = await q.get('SELECT image_file FROM rz_projects WHERE id = ?', id);
  if (!p) return res.status(404).json({ error: 'Project not found' });
  const fileName = await storeImage(`project-${id}`, req.file);
  await q.run('UPDATE rz_projects SET image_file = ? WHERE id = ?', fileName, id);
  if (p.image_file) await deleteFiles([p.image_file]);
  res.status(201).json({ image_url: `/api/projects/${id}/image?v=${encodeURIComponent(fileName)}` });
}));

r.delete('/:id/image', requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  const p = await q.get('SELECT image_file FROM rz_projects WHERE id = ?', id);
  if (!p) return res.status(404).json({ error: 'Project not found' });
  await q.run('UPDATE rz_projects SET image_file = NULL WHERE id = ?', id);
  if (p.image_file) await deleteFiles([p.image_file]);
  res.json({ ok: true });
});

r.put('/:id', requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  const p = await q.get('SELECT * FROM rz_projects WHERE id = ?', id);
  if (!p) return res.status(404).json({ error: 'Project not found' });
  const b = req.body || {};
  await q.run('UPDATE rz_projects SET name=?, location=?, description=?, type=?, total_investment=?, status=? WHERE id=?',
    b.name ?? p.name, b.location ?? p.location, b.description ?? p.description, b.type ?? p.type,
    b.total_investment !== undefined ? Number(b.total_investment) : p.total_investment, b.status ?? p.status, id);
  res.json(await q.get('SELECT * FROM rz_projects WHERE id = ?', id));
});

r.delete('/:id', requireAdmin, async (req, res) => {
  await deleteProject(Number(req.params.id));
  res.json({ ok: true });
});

// ----- Shares -----
r.put('/:id/shares', requireAdmin, async (req, res) => {
  const projectId = Number(req.params.id);
  const { user_id, share_percent, invested_amount } = req.body || {};
  const userId = Number(user_id);
  const pct = Number(share_percent);
  if (!userId || !(pct > 0 && pct <= 100)) return res.status(400).json({ error: 'user_id and share_percent (0-100) required' });
  if (!await q.get('SELECT 1 AS ok FROM rz_users WHERE id = ?', userId)) return res.status(404).json({ error: 'User not found' });
  const others = (await q.get('SELECT COALESCE(SUM(share_percent),0) AS s FROM rz_project_shares WHERE project_id = ? AND user_id != ?', projectId, userId)).s;
  if (others + pct > 100.0001) return res.status(400).json({ error: `Only ${(100 - others).toFixed(2)}% remains unallocated` });
  const invested = Number(invested_amount) || 0;
  const effective = /^\d{4}-\d{2}-\d{2}$/.test(String(req.body?.effective_from || '')) ? req.body.effective_from : today();
  const existing = await q.get('SELECT id, share_percent FROM rz_project_shares WHERE project_id = ? AND user_id = ?', projectId, userId);
  await tx(async t => {
    if (existing) await t.run('UPDATE rz_project_shares SET share_percent = ?, invested_amount = ? WHERE id = ?', pct, invested, existing.id);
    else await t.run('INSERT INTO rz_project_shares (project_id, user_id, share_percent, invested_amount) VALUES (?, ?, ?, ?)', projectId, userId, pct, invested);
    if (!existing || Number(existing.share_percent) !== pct) await recordShareChange(t, projectId, userId, existing?.share_percent ?? null, pct, effective);
  });
  res.json({ ok: true });
});

r.delete('/:id/shares/:userId', requireAdmin, async (req, res) => {
  const projectId = Number(req.params.id), userId = Number(req.params.userId);
  const effective = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.effective_from || '')) ? req.query.effective_from : today();
  await tx(async t => {
    const cur = await t.get('SELECT share_percent FROM rz_project_shares WHERE project_id = ? AND user_id = ?', projectId, userId);
    await t.run('DELETE FROM rz_project_shares WHERE project_id = ? AND user_id = ?', projectId, userId);
    if (cur) await recordShareChange(t, projectId, userId, cur.share_percent, 0, effective); // profit up to now stays attributed
  });
  res.json({ ok: true });
});

function today() { return new Date().toISOString().slice(0, 10); }
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// ----- Transactions (P&L entries) -----
r.get('/:id/transactions', async (req, res) => {
  const id = Number(req.params.id);
  if (!await canAccessProject(req.user, id)) return res.status(403).json({ error: 'No access to this project' });
  res.json(await q.all(`
    SELECT t.*, i.name AS item_name, a.name AS account_name FROM rz_transactions t
    LEFT JOIN rz_items i ON i.id = t.item_id
    LEFT JOIN rz_accounts a ON a.id = t.account_id
    WHERE t.project_id = ? ORDER BY t.[date] DESC, t.id DESC`, id));
});

r.post('/:id/transactions', requireFinance, async (req, res) => {
  const projectId = Number(req.params.id);
  const { type, category, amount, date, description, item_id, contract_id, affects_pnl, account_id } = req.body || {};
  if (!['income', 'expense'].includes(type)) return res.status(400).json({ error: 'type must be income or expense' });
  if (!category || !DATE_RE.test(String(date)) || !(Number(amount) > 0)) return res.status(400).json({ error: 'category, date and positive amount required' });
  let accountId;
  try {
    accountId = await moneyAccountId(account_id);
    const locked = await lockError(date);
    if (locked) throw new Error(locked);
  } catch (e) { return res.status(400).json({ error: e.message }); }
  const info = await q.run(
    'INSERT INTO rz_transactions (project_id, item_id, contract_id, type, category, amount, [date], description, affects_pnl, account_id) VALUES (?,?,?,?,?,?,?,?,?,?)',
    projectId, item_id ? Number(item_id) : null, contract_id ? Number(contract_id) : null, type, String(category).trim(), Number(amount), date,
    description || null, pnlFlag(affects_pnl, true), accountId);
  res.status(201).json(await q.get('SELECT * FROM rz_transactions WHERE id = ?', info.lastInsertRowid));
});

/** affects_pnl arrives as true/false, 1/0 or "1"/"0"; anything else keeps the fallback. */
function pnlFlag(v, fallback) {
  if (v === undefined || v === null || v === '') return fallback ? 1 : 0;
  return v === true || v === 1 || v === '1' || v === 'true' ? 1 : 0;
}

r.put('/:id/transactions/:txId', requireFinance, async (req, res) => {
  const t = await q.get('SELECT * FROM rz_transactions WHERE id = ? AND project_id = ?', Number(req.params.txId), Number(req.params.id));
  if (!t) return res.status(404).json({ error: 'Transaction not found' });
  const b = req.body || {};
  if (b.date !== undefined && !DATE_RE.test(String(b.date))) return res.status(400).json({ error: 'Date must be YYYY-MM-DD' });
  if (b.amount !== undefined && !(Number(b.amount) > 0)) return res.status(400).json({ error: 'Amount must be a positive number' });
  let accountId;
  try {
    accountId = b.account_id === undefined ? t.account_id : await moneyAccountId(b.account_id);
    const locked = await lockError(t.date, b.date ?? t.date);
    if (locked) throw new Error(locked);
  } catch (e) { return res.status(400).json({ error: e.message }); }
  await q.run('UPDATE rz_transactions SET item_id=?, contract_id=?, type=?, category=?, amount=?, [date]=?, description=?, affects_pnl=?, account_id=? WHERE id=?',
    b.item_id === undefined ? t.item_id : (b.item_id ? Number(b.item_id) : null),
    b.contract_id === undefined ? t.contract_id : (b.contract_id ? Number(b.contract_id) : null),
    b.type ?? t.type, b.category ? String(b.category).trim() : t.category, b.amount !== undefined ? Number(b.amount) : t.amount, b.date ?? t.date,
    b.description ?? t.description, pnlFlag(b.affects_pnl, t.affects_pnl), accountId, t.id);
  res.json(await q.get('SELECT * FROM rz_transactions WHERE id = ?', t.id));
});

r.delete('/:id/transactions/:txId', requireFinance, async (req, res) => {
  const t = await q.get('SELECT [date] FROM rz_transactions WHERE id = ? AND project_id = ?', Number(req.params.txId), Number(req.params.id));
  const locked = t && await lockError(t.date);
  if (locked) return res.status(400).json({ error: locked });
  await q.run('DELETE FROM rz_transactions WHERE id = ? AND project_id = ?', Number(req.params.txId), Number(req.params.id));
  res.json({ ok: true });
});

export default r;
