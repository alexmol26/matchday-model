// Sign in: POST {email, password}. Ten wrong passwords lock the account for 15 minutes.
import { json, okEmail, body, clientIp, sessionCookie } from '../lib/auth.mjs';
import { byEmail, checkPw, save, bump, ipKey, pub } from '../lib/users.mjs';
const WRONG = 'That email and password don\'t match. Check them and try again.';
export default async (req) => {
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405);
  const b = await body(req); if (!b) return json({ error: 'Bad request' }, 400);
  const email = String(b.email || '').trim().toLowerCase();
  if (!okEmail(email) || typeof b.password !== 'string') return json({ error: WRONG }, 400);
  const hour = new Date().toISOString().slice(0, 13);
  if (!(await bump(`signin/${hour}/${ipKey(clientIp(req))}`, 40))) return json({ error: 'Too many attempts. Please wait an hour and try again.' }, 429);
  const u = await byEmail(email);
  if (u && u.lock && u.lock > Date.now()) return json({ error: 'Too many wrong passwords. Try again in 15 minutes, or reset your password.' }, 429);
  if (!u || !u.pw) { if (u && u.google) return json({ error: 'This account uses Google. Use "Continue with Google", or reset your password to add one.' }, 400); return json({ error: WRONG }, 401); }
  if (!(await checkPw(b.password, u.pw))) { u.fails = (u.fails || 0) + 1; if (u.fails >= 10) { u.lock = Date.now() + 15 * 60e3; u.fails = 0; } await save(u); return json({ error: WRONG }, 401); }
  if (u.fails || u.lock) { u.fails = 0; u.lock = 0; await save(u); }
  return json({ ok: true, member: pub(u) }, 200, { 'Set-Cookie': sessionCookie(u) });
};
export const config = { path: '/api/signin' };
