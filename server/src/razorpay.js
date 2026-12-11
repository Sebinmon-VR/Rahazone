import './env.js';
import crypto from 'node:crypto';

/**
 * Razorpay Payment Links: the tenant pays on a page Razorpay hosts, so no card or UPI details
 * ever touch this server. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET to switch payments on,
 * and RAZORPAY_WEBHOOK_SECRET to accept the "payment_link.paid" webhook.
 */
const KEY = process.env.RAZORPAY_KEY_ID;
const SECRET = process.env.RAZORPAY_KEY_SECRET;
const WEBHOOK_SECRET = process.env.RAZORPAY_WEBHOOK_SECRET;

export const payEnabled = !!(KEY && SECRET);

async function call(method, path, body) {
  const res = await fetch(`https://api.razorpay.com/v1${path}`, {
    method,
    headers: { Authorization: `Basic ${Buffer.from(`${KEY}:${SECRET}`).toString('base64')}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error?.description || `Payment service answered ${res.status}`);
  return data;
}

/** `amount` is in rupees here; Razorpay wants paise. */
export const createLink = ({ amount, ...rest }) => call('POST', '/payment_links/', { amount: Math.round(amount * 100), currency: 'INR', ...rest });

export const fetchLink = (id) => call('GET', `/payment_links/${encodeURIComponent(id)}`);

/** True when the webhook body was signed with our webhook secret. `raw` is the untouched request body. */
export function validWebhook(raw, signature) {
  if (!WEBHOOK_SECRET || !signature) return false;
  const expected = crypto.createHmac('sha256', WEBHOOK_SECRET).update(raw).digest('hex');
  const a = Buffer.from(expected);
  const b = Buffer.from(String(signature));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
