// Accounts and the one-time lifetime payment.
// Settings (Netlify > Project configuration > Environment variables):
//   SESSION_SECRET         optional; a long random string that signs the sign-in cookie (otherwise one is made and stored)
//   STRIPE_SECRET_KEY      turns payments on (use a separate Stripe account from the shop)
//   STRIPE_WEBHOOK_SECRET  lets Stripe tell the site about payments, refunds and disputes (recommended)
//   EARLY_BIRD_PLACES / EARLY_PRICE_CENTS / LATER_PRICE_CENTS  optional; defaults 500, 3999 and 6499
//   RESEND_API_KEY + MAIL_FROM  optional; password-reset emails
//   GOOGLE_CLIENT_ID       optional; shows "Continue with Google"
import crypto from 'node:crypto';
export const env = (k) => (globalThis.Netlify?.env?.get?.(k)) ?? process.env[k];
export const COOKIE = 'sf_session';
const DAY = 864e5;

export const stripeKey = () => env('STRIPE_SECRET_KEY') || '';
export const mailReady = () => !!(env('RESEND_API_KEY') && env('MAIL_FROM'));
export const googleId = () => env('GOOGLE_CLIENT_ID') || null;
const int = (k, d) => { const v = Math.round(Number(env(k))); return v > 0 ? v : d; };
export const PRICING = () => ({ places: int('EARLY_BIRD_PLACES', 500), early: int('EARLY_PRICE_CENTS', 3999), later: int('LATER_PRICE_CENTS', 6499) });
// The live offer, from the real number of paid lifetime sales.
export function offerFor(sold) {
  const P = PRICING(); const left = Math.max(0, P.places - sold);
  return { early: left > 0, price: left > 0 ? P.early : P.later, earlyPrice: P.early, later: P.later, places: P.places, left, sold };
}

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
export const origin = (req) => env('URL') || new URL(req.url).origin;
export const okEmail = (e) => typeof e === 'string' && e.length <= 200 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
export const clientIp = (req) => req.headers.get('x-nf-client-connection-ip') || (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown';
export async function body(req) { try { const b = await req.json(); return b && typeof b === 'object' ? b : {}; } catch { return null; } }
