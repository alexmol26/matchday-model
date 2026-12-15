// Change password: POST {action:'password', current, next}. Delete account: POST {action:'delete', password}.
import { json, body, sessionCookie, clearCookies } from '../lib/auth.mjs';
import { current, checkPw, hashPw, pwProblem, save, remove } from '../lib/users.mjs';
import { pstore } from '../lib/picks.mjs';
export default async (req) => {
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405);
  const u = await current(req); if (!u) return json({ error: 'Please sign in first.' }, 401);
  const b = await body(req); if (!b) return json({ error: 'Bad request' }, 400);
  const okPw = async (pw) => !u.pw || (typeof pw === 'string' && (await checkPw(pw, u.pw)));
  if (b.action === 'password') {
    if (!(await okPw(b.current))) return json({ error: 'Your current password is not right.' }, 400);
    const bad = pwProblem(b.next); if (bad) return json({ error: bad }, 400);
    u.pw = await hashPw(b.next); u.sv = (u.sv || 0) + 1; await save(u);
    return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie(u) });
  }
  if (b.action === 'delete') {
    if (!(await okPw(b.password))) return json({ error: 'Your password is not right.' }, 400);
    await remove(u); try { await pstore().delete('p/' + u.id); } catch {}
    return json({ ok: true }, 200, { 'Set-Cookie': clearCookies() });
  }
  return json({ error: 'Unknown action' }, 400);
};
export const config = { path: '/api/account' };
