// Premium membership: Stripe subscriptions plus a signed cookie. No passwords are stored.
// Settings (Netlify > Project configuration > Environment variables):
//   STRIPE_SECRET_KEY  required to take payments (use a separate Stripe account from the shop)
//   SESSION_SECRET     optional; a long random string that signs the sign-in cookie
//   PREMIUM_PRICE_CENTS optional; monthly price in cents, default 499 (EUR 4.99)
//   RESEND_API_KEY + MAIL_FROM  optional; lets members sign in on another device by email link
import crypto from 'node:crypto';
const env = (k) => (globalThis.Netlify?.env?.get?.(k)) ?? process.env[k];
export const COOKIE = 'mm_member';
export const LOOKUP = 'matchday-premium-monthly';
const HOUR = 36e5;

export const stripeKey = () => env('STRIPE_SECRET_KEY') || '';
export const priceCents = () => Math.max(100, Math.round(Number(env('PREMIUM_PRICE_CENTS')) || 499));
export const mailReady = () => !!(env('RESEND_API_KEY') && env('MAIL_FROM'));
function secret() {
  const s = env('SESSION_SECRET');
  if (s) return s;
  return crypto.createHash('sha256').update('matchday-model:' + stripeKey()).digest('hex');
}
const b64 = (s) => Buffer.from(s).toString('base64url');
export function sign(obj) {
  const body = b64(JSON.stringify(obj));
  return body + '.' + crypto.createHmac('sha256', secret()).update(body).digest('base64url');
}
export function verify(tok) {
  if (!tok || typeof tok !== 'string' || !tok.includes('.')) return null;
  const [body, sig] = tok.split('.');
  const want = crypto.createHmac('sha256', secret()).update(body).digest('base64url');
  if (sig.length !== want.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return null;
  try { const o = JSON.parse(Buffer.from(body, 'base64url').toString()); return o.x && o.x > Date.now() ? o : null; } catch { return null; }
}
export function readCookie(req, name = COOKIE) {
  const h = req.headers.get('cookie') || '';
  for (const part of h.split(/;\s*/)) { const i = part.indexOf('='); if (i > 0 && part.slice(0, i) === name) return decodeURIComponent(part.slice(i + 1)); }
  return null;
}
export function sessionCookie(m) {
  const tok = sign({ c: m.c, e: m.e, p: m.p ? 1 : 0, k: m.k || Date.now(), x: Date.now() + 60 * 24 * HOUR });
  return `${COOKIE}=${tok}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${60 * 24 * 3600}`;
}
export const clearCookie = () => `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;

export async function stripe(path, body, method) {
  const r = await fetch('https://api.stripe.com/v1/' + path, {
    method: method || (body ? 'POST' : 'GET'),
    headers: { Authorization: 'Bearer ' + stripeKey(), 'Content-Type': 'application/x-www-form-urlencoded', 'Stripe-Version': '2024-06-20' },
    body: body ? new URLSearchParams(body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error?.message || 'Stripe error ' + r.status);
  return j;
}
// True when the customer has a subscription that should unlock Premium.
export async function hasActive(customer) {
  const j = await stripe(`subscriptions?customer=${encodeURIComponent(customer)}&status=all&limit=10`);
  return (j.data || []).some((s) => ['active', 'trialing', 'past_due'].includes(s.status));
}
// Creates the Premium product and monthly price the first time, then reuses it.
let priceId = null;
export async function ensurePrice() {
  if (env('STRIPE_PRICE_ID')) return env('STRIPE_PRICE_ID');
  if (priceId) return priceId;
  const found = await stripe(`prices?lookup_keys[]=${LOOKUP}&active=true&limit=1`);
  if (found.data?.length) return (priceId = found.data[0].id);
  const prod = await stripe('products', { name: 'Matchday Model Premium', description: 'All predictions for every sport and league, plus horse racing. Cancel any time.' });
  const price = await stripe('prices', { product: prod.id, currency: 'eur', unit_amount: priceCents(), 'recurring[interval]': 'month', lookup_key: LOOKUP, nickname: 'Premium monthly' });
  return (priceId = price.id);
}

// Who is visiting. Re-checks Stripe every 6 hours; returns a fresh cookie when it did.
export async function member(req) {
  const m = verify(readCookie(req));
  if (!m || !m.c) return { premium: false };
  if (!stripeKey()) return { premium: false, email: m.e };
  if (Date.now() - (m.k || 0) < 6 * HOUR) return { premium: !!m.p, email: m.e, customer: m.c };
  try {
    const p = await hasActive(m.c);
    return { premium: p, email: m.e, customer: m.c, cookie: sessionCookie({ c: m.c, e: m.e, p, k: Date.now() }) };
  } catch {
    // Stripe unreachable: keep the last answer for up to 3 days.
    return { premium: !!m.p && Date.now() - m.k < 72 * HOUR, email: m.e, customer: m.c };
  }
}
export const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers } });
export const origin = (req) => env('URL') || new URL(req.url).origin;
export const okEmail = (e) => typeof e === 'string' && e.length <= 200 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
