// Create a free account: POST {email, password, adult}.
import { json, okEmail, body, clientIp, sessionCookie } from '../lib/auth.mjs';
import { byEmail, create, hashPw, pwProblem, bump, ipKey, pub } from '../lib/users.mjs';
export default async (req) => {
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405);
  const b = await body(req); if (!b) return json({ error: 'Bad request' }, 400);
  const email = String(b.email || '').trim().toLowerCase();
  if (!okEmail(email)) return json({ error: 'Please enter a valid email address.' }, 400);
  const bad = pwProblem(b.password); if (bad) return json({ error: bad }, 400);
  if (b.adult !== true) return json({ error: 'Sixty Forty is for adults aged 18 or over only.' }, 400);
  if (await byEmail(email)) return json({ error: 'There is already an account with that email. Sign in instead.', exists: true }, 409);
  const day = new Date().toISOString().slice(0, 10);
  if (!(await bump(`signup/${day}/${ipKey(clientIp(req))}`, 5))) return json({ error: 'Too many new accounts from this connection today. Please try again tomorrow.' }, 429);
  const u = await create(email, { pw: await hashPw(b.password) });
  return json({ ok: true, member: pub(u) }, 200, { 'Set-Cookie': sessionCookie(u) });
};
export const config = { path: '/api/signup' };
