// Accounts live in the "users" Blobs store. Passwords are stored only as scrypt hashes.
//   e/<sha256 of email>  -> account id
//   u/<id>               -> account
//   sale/<checkout id>   -> one paid lifetime purchase (counted for the early-bird places)
//   pi/<payment intent>  -> which account a payment belongs to (for refunds and disputes)
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { getStore } from '@netlify/blobs';
import { sessionOf, offerFor, stripeKey, hasSecret, setStoredSecret } from './auth.mjs';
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
  const st = ustore(); const u = { id: newId(), email: String(email).trim().toLowerCase(), created: Date.now(), adult: true, lifetime: null, sv: 0, ...fields };
  await st.setJSON('u/' + u.id, u); await st.set(ekey(u.email), u.id); return u;
}
export async function remove(u) { const st = ustore(); await st.delete('u/' + u.id); await st.delete(ekey(u.email)); }
// The signed-in account, or null. A cookie from before a password change (sv) no longer works.
export async function current(req) { await prep(); const s = sessionOf(req); if (!s) return null; const u = await byId(s.u); return u && (u.sv || 0) === (s.v || 0) ? u : null; }
// What the account can see: 'none' (signed out), 'free' or 'premium'. Until payments are switched on, every account sees everything.
export const tierOf = (u) => (!u ? 'none' : u.lifetime || !stripeKey() ? 'premium' : 'free');
export const pub = (u) => (u ? { email: u.email, lifetime: !!u.lifetime, since: u.lifetime ? u.lifetime.at : null, google: !!u.google, password: !!u.pw } : null);

// Counting sales: one blob per paid checkout, so two buyers at once can't overwrite each other.
let cache = { n: null, t: 0 };
export async function soldCount(fresh = false) {
  if (!fresh && cache.n != null && Date.now() - cache.t < 30e3) return cache.n;
  let n = 0, cursor; const st = ustore();
  do { const r = await st.list({ prefix: 'sale/', cursor }); n += r.blobs.length; cursor = r.cursor; } while (cursor);
  cache = { n, t: Date.now() }; return n;
}
export const offer = async (fresh) => offerFor(await soldCount(fresh));
// What the browser sees: the prices and the 500 limit, never how many have sold.
export const publicOffer = async () => { const { early, price, earlyPrice, later, places } = await offer(); return { early, price, earlyPrice, later, places }; };
// Gives lifetime access for a paid Stripe Checkout session. Safe to call twice for the same session.
export async function grant(s) {
  if (!s || s.payment_status !== 'paid' || s.mode !== 'payment') return null;
  const id = s.client_reference_id || s.metadata?.user; if (!id) return null;
  const st = ustore(); const u = await byId(id); if (!u) return null;
  if (!(await st.get('sale/' + s.id))) { await st.setJSON('sale/' + s.id, { at: Date.now(), user: id, cents: s.amount_total, offer: s.metadata?.offer || null }); cache.n = null; }
  if (s.payment_intent) await st.setJSON('pi/' + s.payment_intent, { user: id, session: s.id });
  if (!u.lifetime || u.lifetime.session !== s.id) { u.lifetime = { at: Date.now(), session: s.id, pi: s.payment_intent || null, cents: s.amount_total, offer: s.metadata?.offer || null, customer: s.customer || null }; await save(u); }
  return u;
}
// Takes lifetime access away after a full refund or a dispute, and frees the early-bird place.
export async function revoke(pi, why) {
  const st = ustore(); const m = await st.get('pi/' + pi, { type: 'json' }); if (!m) return false;
  const u = await byId(m.user); await st.delete('sale/' + m.session); cache.n = null;
  if (u && u.lifetime && u.lifetime.pi === pi) { u.ended = { at: Date.now(), why, session: m.session }; u.lifetime = null; await save(u); }
  return true;
}
// Simple counters for rate limits, keyed by day or hour.
export async function bump(key, limit) { const st = ustore(); const n = (Number(await st.get('rl/' + key)) || 0) + 1; await st.set('rl/' + key, String(n)); return n <= limit; }
export const ipKey = (ip) => crypto.createHash('sha256').update(String(ip)).digest('hex').slice(0, 24);
