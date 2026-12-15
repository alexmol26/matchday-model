// "Continue with Google": POST {credential, adult}. Only works when GOOGLE_CLIENT_ID is set.
import { json, body, googleId, sessionCookie } from '../lib/auth.mjs';
import { byEmail, create, save, pub } from '../lib/users.mjs';
export default async (req) => {
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405);
  const cid = googleId(); if (!cid) return json({ error: 'Google sign-in is not switched on.' }, 503);
  const b = await body(req); if (!b || typeof b.credential !== 'string') return json({ error: 'Bad request' }, 400);
  let t; try { const r = await fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(b.credential)); t = await r.json(); if (!r.ok) throw new Error(); } catch { return json({ error: 'Google sign-in failed. Please try again.' }, 400); }
  if (t.aud !== cid || !['accounts.google.com', 'https://accounts.google.com'].includes(t.iss) || String(t.email_verified) !== 'true' || !t.email || Number(t.exp) * 1000 < Date.now()) return json({ error: 'Google sign-in failed. Please try again.' }, 400);
  let u = await byEmail(t.email);
  if (!u) { if (b.adult !== true) return json({ error: 'Please confirm you are 18 or over first.', needAdult: true }, 400); u = await create(t.email, { google: t.sub }); }
  else if (!u.google) { u.google = t.sub; await save(u); }
  else if (u.google !== t.sub) return json({ error: 'That email is linked to a different Google account.' }, 400);
  return json({ ok: true, member: pub(u) }, 200, { 'Set-Cookie': sessionCookie(u) });
};
export const config = { path: '/api/google' };
