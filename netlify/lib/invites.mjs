// Free membership invite links: https://<site>/account.html?invite=<code>
// Anyone who opens the link and signs in (or creates an account) gets free membership for good: every prediction, no card, nothing to pay.
// Only a fingerprint (sha256) of each code is kept here, so the public repo never shows a working code.
// To stop a link working for new people, delete its line. People who already used it keep their free membership.
// More codes can also be added without a code change: Netlify env var FREE_INVITE_CODES, comma-separated.
import crypto from 'node:crypto';
import { env } from './auth.mjs';
const INVITES = {
  'a440fdda8c8353be4f1fd8b04a7730ce86b6e293a9e332371b353955bf5080af': 'invite-1', // made 17 Dec 2026
};
const fp = (c) => crypto.createHash('sha256').update(c).digest('hex');
// The invite's name if the code is good, otherwise null.
export function inviteName(code) {
  if (typeof code !== 'string') return null;
  const c = code.trim(); if (c.length < 6 || c.length > 100) return null;
  const hit = INVITES[fp(c)]; if (hit) return hit;
  const extra = String(env('FREE_INVITE_CODES') || '').split(',').map((s) => s.trim()).filter((s) => s.length >= 6);
  return extra.some((e) => e.length === c.length && crypto.timingSafeEqual(Buffer.from(e), Buffer.from(c))) ? 'env' : null;
}
