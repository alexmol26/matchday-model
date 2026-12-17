// Claim free membership from an invite link: POST {code}. The account must be signed in.
import { json, body, clientIp } from '../lib/auth.mjs';
import { current, save, bump, ipKey, pub } from '../lib/users.mjs';
import { inviteName } from '../lib/invites.mjs';
export default async (req) => {
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405);
  const u = await current(req); if (!u) return json({ error: 'Create an account or sign in first.', signin: true }, 401);
  const b = await body(req); if (!b) return json({ error: 'Bad request' }, 400);
  if (u.free) return json({ ok: true, already: true, member: pub(u) });
  const hour = new Date().toISOString().slice(0, 13);
  if (!(await bump(`invite/${hour}/${ipKey(clientIp(req))}`, 10))) return json({ error: 'Too many tries. Please wait an hour and try again.' }, 429);
  const name = inviteName(b.code);
  if (!name) return json({ error: 'That invite link is not valid any more.' }, 400);
  u.free = { via: name, at: Date.now() }; await save(u);
  return json({ ok: true, member: pub(u) });
};
export const config = { path: '/api/invite' };
