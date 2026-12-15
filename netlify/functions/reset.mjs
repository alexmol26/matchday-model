// Forgotten password. POST {email}: emails a link that works for one hour. POST {token, password}: sets a new password.
import crypto from 'node:crypto';
import { json, body, okEmail, sign, verify, origin, mailReady, env, sessionCookie, clientIp } from '../lib/auth.mjs';
import { byEmail, byId, hashPw, pwProblem, save, bump, ipKey, prep } from '../lib/users.mjs';
const stamp = (u) => crypto.createHash('sha256').update(JSON.stringify(u.pw || u.id)).digest('hex').slice(0, 16);
export default async (req) => {
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405);
  const b = await body(req); if (!b) return json({ error: 'Bad request' }, 400);
  if (b.token) {
    await prep(); const t = verify(String(b.token)); const u = t && t.t === 'reset' ? await byId(t.u) : null;
    if (!u || t.s !== stamp(u)) return json({ error: 'That reset link has expired or was already used. Ask for a new one.' }, 400);
    const bad = pwProblem(b.password); if (bad) return json({ error: bad }, 400);
    u.pw = await hashPw(b.password); u.sv = (u.sv || 0) + 1; u.fails = 0; u.lock = 0; await save(u);
    return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie(u) });
  }
  if (!mailReady()) return json({ error: 'Password reset by email is not switched on yet. Please contact us and we will help.' }, 503);
  const email = String(b.email || '').trim().toLowerCase();
  if (!okEmail(email)) return json({ error: 'Please enter a valid email address.' }, 400);
  const hour = new Date().toISOString().slice(0, 13);
  if (!(await bump(`reset/${hour}/${ipKey(clientIp(req))}`, 5))) return json({ error: 'Too many requests. Please try again in an hour.' }, 429);
  const u = await byEmail(email);
  if (u) {
    const link = `${origin(req)}/account.html?reset=${encodeURIComponent(sign({ t: 'reset', u: u.id, s: stamp(u), x: Date.now() + 3600e3 }))}`;
    try {
      const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: 'Bearer ' + env('RESEND_API_KEY'), 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: env('MAIL_FROM'), to: email, subject: 'Reset your Sixty Forty password',
          text: `Open this link within an hour to choose a new password:\n\n${link}\n\nIf you didn't ask for this, you can ignore this email.\n\nSixty Forty. 18+ only. gamblingcare.ie`,
          html: `<p>Open this link within an hour to choose a new password:</p><p><a href="${link}">Choose a new password</a></p><p>If you didn't ask for this, you can ignore this email.</p><p style="color:#666">Sixty Forty. 18+ only. <a href="https://gamblingcare.ie">gamblingcare.ie</a></p>` }) });
      if (!r.ok) console.error('reset mail', r.status, await r.text());
    } catch (e) { console.error('reset', e.message); }
  }
  // Same answer either way, so nobody can check who has an account.
  return json({ ok: true });
};
export const config = { path: '/api/reset' };
