// Accounts live in the "users" Blobs store. Passwords are stored only as scrypt hashes.
//   e/<sha256 of email>  -> account id
//   u/<id>               -> account
//   c/<stripe customer>  -> account id (so Stripe's messages about a subscription find the account)
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { getStore } from '@netlify/blobs';
import { sessionOf, stripeKey, hasSecret, setStoredSecret, stripe, isAdmin } from './auth.mjs';
const scrypt = promisify(crypto.scrypt);
export const ustore = () => getStore({ name: 'users', consistency: 'strong' });
const ekey = (email) => 'e/' + crypto.createHash('sha256').update(String(email).trim().toLowerCase()).digest('hex');
export const newId = () => crypto.randomBytes(12).toString('base64url');

export async function hashPw(pw) { const s = crypto.randomBytes(16); const h = await scrypt(String(pw).normalize('NFKC'), s, 32, { N: 16384, r: 8, p: 1 }); return { s: s.toString('base64'), h: h.toString('base64') }; }
export async function checkPw(pw, rec) {
  if (!rec || !rec.s || !rec.h) return false;
  const h = await scrypt(String(pw).normalize('NFKC'), Buffer.from(rec.s, 'base64'), 32, { N: 16384, r: 8, p: 1 });
  const want = Buffer.from(rec.h, 'base64'); return want.length === h.length && crypto.timingSafeEqual(h, want);
}
export const pwProblem = (pw) => typeof pw !== 'string' || pw.length < 8 ? 'Use at least 8 characters for your password.' : pw.length > 200 ? 'That password is too long.' : null;

// Makes sure there is a signing key for cookies and links before any are read or made.
export async function prep() {
  if (hasSecret()) return; const st = ustore(); let k = await st.get('meta/secret');
  if (!k) { await st.set('meta/secret', crypto.randomBytes(32).toString('base64url')); k = await st.get('meta/secret'); }
  setStoredSecret(k);
}
export async function byEmail(email) { await prep(); const st = ustore(); const id = await st.get(ekey(email)); return id ? st.get('u/' + id, { type: 'json' }) : null; }
export const byId = async (id) => { await prep(); return ustore().get('u/' + id, { type: 'json' }); };
export const save = (u) => ustore().setJSON('u/' + u.id, u);
export async function create(email, fields = {}) {
  const st = ustore(); const u = { id: newId(), email: String(email).trim().toLowerCase(), created: Date.now(), adult: true, sub: null, sv: 0, ...fields };
  await st.setJSON('u/' + u.id, u); await st.set(ekey(u.email), u.id); return u;
}
export async function remove(u) { const st = ustore(); await st.delete('u/' + u.id); await st.delete(ekey(u.email)); if (u.customer) await st.delete('c/' + u.customer); }
// The signed-in account, or null. A cookie from before a password change (sv) no longer works.
export async function current(req) {
  await prep(); const s = sessionOf(req); if (!s) return null;
  const u = await byId(s.u); if (!u || (u.sv || 0) !== (s.v || 0)) return null;
  return checkSub(u);
}

// Subscriptions. Stripe's statuses that still give access: trialing, active, and past_due (while Stripe retries the card).
const DAY = 864e5;
export const LIVE = (status) => ['trialing', 'active', 'past_due'].includes(status);
// Owner accounts (ADMIN_EMAILS) have Premium for good, with no subscription needed.
export const hasAccess = (u) => isAdmin(u) || !!(u && u.sub && LIVE(u.sub.status) && (!u.sub.periodEnd || u.sub.periodEnd + 2 * DAY > Date.now()));
// What the account can see: 'none' (signed out), 'account' (no trial or subscription) or 'premium'.
// Until payments are switched on, every account sees everything.
export const tierOf = (u) => (!u ? 'none' : !stripeKey() || hasAccess(u) ? 'premium' : 'account');
export const pub = (u) => (u ? {
  email: u.email, google: !!u.google, password: !!u.pw, trialUsed: !!u.trialUsed, access: hasAccess(u), owner: isAdmin(u),
  sub: u.sub ? { status: u.sub.status, plan: u.sub.plan, cents: u.sub.cents, interval: u.sub.interval, trialEnd: u.sub.trialEnd, periodEnd: u.sub.periodEnd, cancelAt: u.sub.cancelAt } : null,
} : null);

const ms = (t) => (t ? t * 1000 : null);
// Saves what Stripe says about a subscription onto its account. Safe to call many times with the same data.
export async function syncSub(sub, userId) {
  if (!sub || !sub.id) return null;
  const st = ustore();
  const id = userId || sub.metadata?.user || (sub.customer ? await st.get('c/' + sub.customer) : null);
  const u = id ? await byId(id) : null; if (!u) return null;
  const item = sub.items?.data?.[0] || {}; const price = item.price || item.plan || {};
  const interval = price.recurring?.interval || price.interval || 'month';
  const next = {
    id: sub.id, status: sub.status, created: ms(sub.created),
    plan: interval === 'year' ? 'yearly' : 'monthly', cents: price.unit_amount ?? price.amount ?? null, interval,
    trialEnd: ms(sub.trial_end), periodEnd: ms(sub.current_period_end ?? item.current_period_end),
    cancelAt: sub.cancel_at_period_end ? ms(sub.current_period_end ?? item.current_period_end) : ms(sub.cancel_at),
    checked: Date.now(),
  };
  const cur = u.sub;
  if (cur && cur.id !== sub.id && LIVE(cur.status)) {
    if (!LIVE(next.status)) return u; // an older, ended subscription: keep the live one
    if ((next.created || 0) > (cur.created || 0)) {
      // A second subscription started while one was already running (two checkouts at once): cancel the newer one so nobody pays twice.
      try { await stripe('subscriptions/' + sub.id, null, 'DELETE'); } catch (e) { console.error('cancel duplicate', e.message); }
      return u;
    }
  }
  u.sub = next; u.trialUsed = true;
  if (sub.customer && u.customer !== sub.customer) { u.customer = sub.customer; await st.set('c/' + sub.customer, u.id); }
  await save(u); return u;
}
// If Stripe hasn't been asked about this subscription for 6 hours, or its period looks over, asks again (in case a message from Stripe was missed).
export async function checkSub(u) {
  if (!u || !u.sub || !stripeKey()) return u;
  const stale = Date.now() - (u.sub.checked || 0) > 6 * 3600e3;
  const due = LIVE(u.sub.status) && u.sub.periodEnd && u.sub.periodEnd < Date.now();
  if (!stale && !due) return u;
  if (!LIVE(u.sub.status) && u.sub.status !== 'incomplete') return u;
  try { const s = await stripe('subscriptions/' + u.sub.id); return (await syncSub(s, u.id)) || u; } catch (e) { console.error('checkSub', e.message); return u; }
}

// Simple counters for rate limits, keyed by day or hour.
export async function bump(key, limit) { const st = ustore(); const n = (Number(await st.get('rl/' + key)) || 0) + 1; await st.set('rl/' + key, String(n)); return n <= limit; }
export const ipKey = (ip) => crypto.createHash('sha256').update(String(ip)).digest('hex').slice(0, 24);
