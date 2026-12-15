// Change password: POST {action:'password', current, next}. Delete account (cancels any subscription): POST {action:'delete', password}.
import { json, body, sessionCookie, clearCookies, stripe, stripeKey } from '../lib/auth.mjs';
import { current, checkPw, hashPw, pwProblem, save, remove, LIVE } from '../lib/users.mjs';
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
    // Cancel any running subscription first, so a deleted account is never charged again.
    if (u.sub && LIVE(u.sub.status) && stripeKey()) {
      try { await stripe('subscriptions/' + u.sub.id, null, 'DELETE'); }
      catch (e) { console.error('delete cancel', e.message); return json({ error: 'We could not cancel your subscription just now, so your account was not deleted. Please try again.' }, 502); }
    }
    await remove(u); try { await pstore().delete('p/' + u.id); } catch {}
    return json({ ok: true }, 200, { 'Set-Cookie': clearCookies() });
  }
  return json({ error: 'Unknown action' }, 400);
};
export const config = { path: '/api/account' };
