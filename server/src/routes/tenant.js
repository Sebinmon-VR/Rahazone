import { Router } from 'express';
import { q, tx } from '../db.js';
import { requireAuth } from '../auth.js';
import { clearCache } from '../cache.js';
import { todayStr } from '../ledger.js';
import { rentStatement } from '../rent.js';
import { TENANCY_SQL, tenancyView } from '../tenancy.js';
import { payEnabled, createLink, fetchLink, validWebhook } from '../razorpay.js';

/**
 * What a tenant sees: only the tenancies their own login is attached to. Nothing here reads
 * project profit, shareholders or any other tenant's unit.
 */
const r = Router();
r.use(requireAuth, (req, res, next) => {
  if (req.user.role !== 'tenant') return res.status(403).json({ error: 'This is for tenants' });
  next();
});

const myContract = (userId, contractId) => q.get(`${TENANCY_SQL} WHERE c.tenant_user_id = ? AND c.id = ?`, userId, contractId);

r.get('/home', async (req, res) => {
  const contracts = await q.all(
    `${TENANCY_SQL} WHERE c.tenant_user_id = ? ORDER BY CASE WHEN c.status = 'active' THEN 0 ELSE 1 END, c.start_date DESC`, req.user.id);
  res.json({ tenancies: await Promise.all(contracts.map(tenancyView)), pay_enabled: payEnabled });
});

// Start an online payment: returns the address of the payment page to open.
r.post('/contracts/:id/pay', async (req, res) => {
  if (!payEnabled) return res.status(503).json({ error: 'Online payment is not set up yet. Please pay the office directly.' });
  const c = await myContract(req.user.id, Number(req.params.id));
  if (!c) return res.status(404).json({ error: 'Tenancy not found' });
  const { balance } = await rentStatement(c);
  const owed = Math.max(0, balance);
  const most = owed + Number(c.monthly_rent); // what is owed, plus at most one month ahead
  const amount = req.body?.amount === undefined ? (owed || Number(c.monthly_rent)) : Math.round(Number(req.body.amount) * 100) / 100;
  if (!(amount >= 1) || amount > most) return res.status(400).json({ error: 'That amount cannot be paid here' });

  const row = await q.run('INSERT INTO rz_rent_payments (contract_id, user_id, amount) VALUES (?,?,?)', c.id, req.user.id, amount);
  const id = row.lastInsertRowid;
  const base = (process.env.PUBLIC_URL || `${req.headers['x-forwarded-proto'] || req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
  const phone = String(c.tenant_phone || '').replace(/[^\d+]/g, '');
  try {
    const link = await createLink({
      amount,
      description: `Rent for ${c.item_name}, ${c.project_name}`.slice(0, 200),
      reference_id: `rent-${id}`,
      customer: { name: c.tenant_name, ...(c.tenant_email ? { email: c.tenant_email } : {}), ...(phone.length >= 8 && phone.length <= 14 ? { contact: phone } : {}) },
      notify: { sms: false, email: false },
      reminder_enable: false,
      expire_by: Math.floor(Date.now() / 1000) + 30 * 60,
      notes: { contract_id: String(c.id), unit: c.item_name },
      callback_url: `${base}/api/pay/return?p=${id}`,
      callback_method: 'get',
    });
    await q.run('UPDATE rz_rent_payments SET link_id = ?, link_url = ? WHERE id = ?', link.id, link.short_url, id);
    res.status(201).json({ id, url: link.short_url, amount });
  } catch (e) {
    await q.run("UPDATE rz_rent_payments SET status = 'failed' WHERE id = ?", id);
    console.error('Payment link failed:', e.message);
    res.status(502).json({ error: 'The payment page could not be opened. Please try again.' });
  }
});

// Called when the tenant comes back from the payment page.
r.post('/payments/:id/refresh', async (req, res) => {
  const p = await q.get(`
    SELECT rp.* FROM rz_rent_payments rp JOIN rz_contracts c ON c.id = rp.contract_id
    WHERE rp.id = ? AND c.tenant_user_id = ?`, Number(req.params.id), req.user.id);
  if (!p) return res.status(404).json({ error: 'Payment not found' });
  res.json({ status: await settle(p) });
});

export default r;

/**
 * Asks Razorpay what became of a payment and, if it was paid, records the rent once.
 * Safe to call any number of times and from several places at once (the app, the return page,
 * the webhook): only the caller that flips the row to "paid" writes the receipt.
 */
export async function settle(p) {
  if (p.status === 'paid' || !p.link_id || !payEnabled) return p.status;
  const link = await fetchLink(p.link_id);
  if (link.status === 'expired' || link.status === 'cancelled') {
    await q.run("UPDATE rz_rent_payments SET status = ? WHERE id = ? AND status <> 'paid'", link.status, p.id);
    return link.status;
  }
  if (link.status !== 'paid') return 'created';

  const paymentId = link.payments?.[0]?.payment_id || null;
  const amount = Number(link.amount_paid || link.amount) / 100;
  const c = await q.get('SELECT c.id, c.item_id, i.project_id FROM rz_contracts c JOIN rz_items i ON i.id = c.item_id WHERE c.id = ?', p.contract_id);
  await tx(async (t) => {
    const claim = await t.run(
      "UPDATE rz_rent_payments SET status = 'paid', paid_at = SYSUTCDATETIME(), gateway_payment_id = ?, amount = ? WHERE id = ? AND status <> 'paid'",
      paymentId, amount, p.id);
    if (!claim.changes) return; // someone else recorded it a moment ago
    const receipt = await t.run(
      `INSERT INTO rz_transactions (project_id, item_id, contract_id, type, category, amount, [date], description, affects_pnl)
       VALUES (?,?,?,'income','Rent',?,?,?,1)`,
      c.project_id, c.item_id, c.id, amount, todayStr(), `Paid online${paymentId ? ` (${paymentId})` : ''}`);
    await t.run('UPDATE rz_rent_payments SET transaction_id = ? WHERE id = ?', receipt.lastInsertRowid, p.id);
  });
  clearCache();
  return 'paid';
}

const page = (title, text) => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title><body style="margin:0;font:16px/1.5 system-ui,sans-serif;color:#0c0e12;display:grid;place-items:center;min-height:100vh">
<div style="max-width:320px;padding:24px"><h1 style="font-size:24px;margin:0 0 8px">${title}</h1><p style="margin:0;color:#525a67">${text}</p></div></body></html>`;

/** Where Razorpay sends the tenant after paying. Public: it carries no secrets and only triggers a status check. */
export async function payReturn(req, res) {
  let status = 'created';
  try {
    const p = await q.get('SELECT * FROM rz_rent_payments WHERE id = ?', Number(req.query.p));
    if (p) status = await settle(p);
  } catch (e) {
    console.error('Payment return failed:', e.message);
  }
  res.type('html').send(status === 'paid'
    ? page('Payment received', 'Thank you. You can close this page and go back to the app.')
    : page('Payment not completed', 'No money was recorded. Close this page and try again from the app.'));
}

/** Razorpay calls this itself when a link is paid, so a payment is recorded even if the tenant never comes back. */
export async function razorpayWebhook(req, res) {
  const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.from('');
  if (!validWebhook(raw, req.headers['x-razorpay-signature'])) return res.status(400).json({ error: 'Bad signature' });
  try {
    const event = JSON.parse(raw.toString('utf8'));
    const linkId = event?.payload?.payment_link?.entity?.id;
    if (event.event === 'payment_link.paid' && linkId) {
      const p = await q.get('SELECT * FROM rz_rent_payments WHERE link_id = ?', linkId);
      if (p) await settle(p);
    }
    res.json({ ok: true });
  } catch (e) {
    console.error('Webhook failed:', e.message);
    res.status(500).json({ error: 'Could not process' }); // Razorpay will try again
  }
}
