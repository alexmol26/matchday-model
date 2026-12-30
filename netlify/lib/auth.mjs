// Accounts and subscriptions: a free trial, then monthly or yearly.
// Settings (Netlify > Project configuration > Environment variables):
//   SESSION_SECRET         optional; a long random string that signs the sign-in cookie (otherwise one is made and stored)
//   STRIPE_SECRET_KEY      turns payments on (use a separate Stripe account from the shop; a restricted rk_ key is best, see README)
//   STRIPE_WEBHOOK_SECRET  lets Stripe tell the site about renewals, cancellations and failed payments (needed)
//   MONTHLY_PRICE_CENTS / YEARLY_PRICE_CENTS / TRIAL_DAYS  optional; defaults 799, 4999 and 7
//   RESEND_API_KEY + MAIL_FROM  recommended; the reminder email before a trial ends, and password resets
//   GOOGLE_CLIENT_ID       optional; shows "Continue with Google"
import crypto from 'node:crypto';
export const env = (k) => (globalThis.Netlify?.env?.get?.(k)) ?? process.env[k];
export const COOKIE = 'sf_session';
const DAY = 864e5;

export const stripeKey = () => env('STRIPE_SECRET_KEY') || '';
export const mailReady = () => !!(env('RESEND_API_KEY') && env('MAIL_FROM'));
export const googleId = () => env('GOOGLE_CLIENT_ID') || null;
// Owner accounts that may open the dashboard (/admin.html): the ADMIN_EMAILS setting, comma-separated.
export const adminEmails = () => String(env('ADMIN_EMAILS') || '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
export const isAdmin = (u) => !!(u && u.email && adminEmails().includes(u.email));
const int = (k, d) => { const v = Math.round(Number(env(k))); return v > 0 ? v : d; };
// Plans. The site creates the matching Stripe product and prices itself (see billing.mjs), so nothing needs setting up in Stripe first.
export const PLANS = () => ({
  monthly: { cents: int('MONTHLY_PRICE_CENTS', 799), interval: 'month', name: 'Monthly' },
  yearly: { cents: int('YEARLY_PRICE_CENTS', 4999), interval: 'year', name: 'Yearly' },
});
export const trialDays = () => int('TRIAL_DAYS', 7);
export const eur = (c) => '€' + (c / 100).toFixed(2);
export const DUBLIN_DATE = (t) => new Date(t).toLocaleDateString('en-IE', { timeZone: 'Europe/Dublin', day: 'numeric', month: 'long', year: 'numeric' });

// Signing key: SESSION_SECRET if set, otherwise a random key the site makes once and keeps in storage (see users.mjs prep).
let stored = null;
export const setStoredSecret = (s) => { stored = s; };
export const hasSecret = () => !!(env('SESSION_SECRET') || stored);
function secret() {
  const s = env('SESSION_SECRET') || stored;
  if (s) return s;
  throw new Error('No signing key yet');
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
  if (!sig || sig.length !== want.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return null;
  try { const o = JSON.parse(Buffer.from(body, 'base64url').toString()); return o.x && o.x > Date.now() ? o : null; } catch { return null; }
}
export function readCookie(req, name = COOKIE) {
  const h = req.headers.get('cookie') || '';
  for (const part of h.split(/;\s*/)) { const i = part.indexOf('='); if (i > 0 && part.slice(0, i) === name) return decodeURIComponent(part.slice(i + 1)); }
  return null;
}
// The cookie only says who you are; what you can see is read from your account on every visit.
export const sessionCookie = (u) => `${COOKIE}=${sign({ u: u.id, v: u.sv || 0, x: Date.now() + 90 * DAY })}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${90 * 86400}`;
export const clearCookies = () => [`${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`, 'mm_member=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0', 'sf_player=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0'];
export const sessionOf = (req) => { const t = verify(readCookie(req)); return t && t.u ? t : null; };

// Stripe API version. Webhook endpoints should be created on the same version (Stripe's default for a new endpoint).
export const STRIPE_VERSION = '2026-11-18.endive';
export async function stripe(path, body, method) {
  const r = await fetch('https://api.stripe.com/v1/' + path, {
    method: method || (body ? 'POST' : 'GET'),
    headers: { Authorization: 'Bearer ' + stripeKey(), 'Content-Type': 'application/x-www-form-urlencoded', 'Stripe-Version': STRIPE_VERSION },
    body: body ? new URLSearchParams(body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.error?.message || 'Stripe error ' + r.status); e.status = r.status; e.code = j.error?.code; e.param = j.error?.param; e.path = path.split('?')[0]; throw e; }
  return j;
}
// A short, safe description of a Stripe failure to show on the page, so a setup problem (wrong key, missing permission)
// can be seen without opening the logs. Keys and account ids are taken out.
export const stripeProblem = (e, stage) => ({ stage, status: e.status || null, code: e.code || null, param: e.param || null, call: e.path || null,
  detail: String(e.message || '').replace(/\b[a-z]{2,4}_(live|test)_[A-Za-z0-9*._-]+/g, '[key]').replace(/\bacct_[A-Za-z0-9]+/g, '[account]').slice(0, 300) });
// Checks a Stripe webhook signature (header "Stripe-Signature: t=...,v1=...").
export function stripeSigOk(payload, header, secretKey, now = Date.now()) {
  if (!header || !secretKey) return false;
  const parts = Object.fromEntries(header.split(',').map((p) => p.split('=')).filter((p) => p.length === 2).map(([k, v]) => [k, v]));
  const sigs = header.split(',').filter((p) => p.startsWith('v1=')).map((p) => p.slice(3));
  const t = Number(parts.t); if (!t || Math.abs(now / 1000 - t) > 600) return false;
  const want = crypto.createHmac('sha256', secretKey).update(`${t}.${payload}`).digest('hex');
  return sigs.some((s) => s.length === want.length && crypto.timingSafeEqual(Buffer.from(s), Buffer.from(want)));
}
export const json = (body, status = 200, headers = {}) => {
  const h = new Headers({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  for (const [k, v] of Object.entries(headers)) { if (Array.isArray(v)) v.forEach((x) => h.append(k, x)); else h.set(k, v); }
  return new Response(JSON.stringify(body), { status, headers: h });
};
// Sends an email through Resend. Returns true when it was accepted.
export async function sendMail({ to, subject, text, html }) {
  if (!mailReady()) return false;
  try {
    const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: 'Bearer ' + env('RESEND_API_KEY'), 'Content-Type': 'application/json' }, body: JSON.stringify({ from: env('MAIL_FROM'), to, subject, text, html }) });
    if (!r.ok) console.error('mail', r.status, await r.text());
    return r.ok;
  } catch (e) { console.error('mail', e.message); return false; }
}
export const origin = (req) => env('URL') || new URL(req.url).origin;
export const okEmail = (e) => typeof e === 'string' && e.length <= 200 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
export const clientIp = (req) => req.headers.get('x-nf-client-connection-ip') || (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown';
export async function body(req) { try { const b = await req.json(); return b && typeof b === 'object' ? b : {}; } catch { return null; } }
