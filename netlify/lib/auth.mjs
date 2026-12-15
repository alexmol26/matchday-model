// Memberships (Plus and Premium): Stripe subscriptions plus a signed cookie. No passwords are stored.
// Settings (Netlify > Project configuration > Environment variables):
//   STRIPE_SECRET_KEY  required to take payments (use a separate Stripe account from the shop)
//   SESSION_SECRET     optional; a long random string that signs the sign-in cookie
//   PLUS_PRICE_CENTS / PREMIUM_PRICE_CENTS optional; monthly prices in cents, defaults 299 and 499
//   STRIPE_PLUS_PRICE_ID / STRIPE_PRICE_ID optional; use existing Stripe prices instead of creating them
//   RESEND_API_KEY + MAIL_FROM  optional; lets members sign in on another device by email link
import crypto from 'node:crypto';
const env = (k) => (globalThis.Netlify?.env?.get?.(k)) ?? process.env[k];
export const COOKIE = 'mm_member';
export const PLANS = {
  plus: { lookup: 'matchday-plus-monthly', name: 'Matchday Model Plus', env: 'STRIPE_PLUS_PRICE_ID', cents: 'PLUS_PRICE_CENTS', def: 299, desc: 'Every game in every football league, NFL, NBA, NHL and rugby, with win chances and predicted scores. Cancel any time.' },
  premium: { lookup: 'matchday-premium-monthly', name: 'Matchday Model Premium', env: 'STRIPE_PRICE_ID', cents: 'PREMIUM_PRICE_CENTS', def: 499, desc: 'Everything in Plus, plus expected goals, goal markets, margins and UK and Irish horse racing. Cancel any time.' },
};
const RANK = { free: 0, plus: 1, premium: 2 };
export const better = (a, b) => (RANK[a || 'free'] >= RANK[b || 'free'] ? a || 'free' : b);
const HOUR = 36e5;

export const stripeKey = () => env('STRIPE_SECRET_KEY') || '';
export const priceCents = (plan = 'premium') => Math.max(100, Math.round(Number(env(PLANS[plan].cents)) || PLANS[plan].def));
export const prices = () => ({ plus: priceCents('plus'), premium: priceCents('premium') });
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
  const tok = sign({ c: m.c, e: m.e, t: m.t || 'free', k: m.k || Date.now(), x: Date.now() + 60 * 24 * HOUR });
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
const LIVE = ['active', 'trialing', 'past_due'];
// The customer's live subscriptions, each with the plan it gives.
export async function subs(customer) {
  const j = await stripe(`subscriptions?customer=${encodeURIComponent(customer)}&status=all&limit=10`);
  const ids = { plus: env('STRIPE_PLUS_PRICE_ID'), premium: env('STRIPE_PRICE_ID') };
  return (j.data || []).filter((s) => LIVE.includes(s.status)).map((s) => {
    const it = s.items?.data?.[0]; const pr = it?.price || {};
    const plan = pr.lookup_key === PLANS.plus.lookup || (ids.plus && pr.id === ids.plus) ? 'plus' : 'premium';
    return { id: s.id, item: it?.id, plan };
  });
}
// Best plan the customer currently pays for: 'premium', 'plus' or 'free'.
export async function tierOf(customer) { return (await subs(customer)).reduce((t, s) => better(t, s.plan), 'free'); }
export const hasActive = async (customer) => (await tierOf(customer)) !== 'free';
// Creates each plan's product and monthly price the first time, then reuses it.
const priceIds = {};
export async function ensurePrice(plan = 'premium') {
  const P = PLANS[plan];
  if (env(P.env)) return env(P.env);
  if (priceIds[plan]) return priceIds[plan];
  const found = await stripe(`prices?lookup_keys[]=${P.lookup}&active=true&limit=1`);
  if (found.data?.length) return (priceIds[plan] = found.data[0].id);
  const prod = await stripe('products', { name: P.name, description: P.desc });
  const price = await stripe('prices', { product: prod.id, currency: 'eur', unit_amount: priceCents(plan), 'recurring[interval]': 'month', lookup_key: P.lookup, nickname: P.name + ' monthly' });
  return (priceIds[plan] = price.id);
}

// Who is visiting. Re-checks Stripe every 6 hours; returns a fresh cookie when it did.
export async function member(req) {
  const m = verify(readCookie(req));
  if (!m || !m.c) return { tier: 'free' };
  const old = m.t || (m.p ? 'premium' : 'free');
  if (!stripeKey()) return { tier: 'free', email: m.e };
  if (Date.now() - (m.k || 0) < 6 * HOUR) return { tier: old, email: m.e, customer: m.c };
  try {
    const t = await tierOf(m.c);
    return { tier: t, email: m.e, customer: m.c, cookie: sessionCookie({ c: m.c, e: m.e, t, k: Date.now() }) };
  } catch {
    // Stripe unreachable: keep the last answer for up to 3 days.
    return { tier: Date.now() - m.k < 72 * HOUR ? old : 'free', email: m.e, customer: m.c };
  }
}
export const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers } });
export const origin = (req) => env('URL') || new URL(req.url).origin;
export const okEmail = (e) => typeof e === 'string' && e.length <= 200 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
