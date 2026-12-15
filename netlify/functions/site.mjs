import { store } from '../lib/util.mjs';
import { gate } from '../lib/gate.mjs';
import { member, stripeKey, priceCents } from '../lib/auth.mjs';
import snapshot from '../lib/snapshot.json' with { type: 'json' };
const KEYS = ['football', 'nfl', 'nba', 'nhl', 'rugby', 'racing'];
export default async (req) => {
  const secs = {};
  try {
    const s = store();
    await Promise.all(KEYS.map(async (k) => { const v = await s.get('sec-' + k, { type: 'json' }); if (v) secs[k] = v; }));
  } catch {}
  for (const k of KEYS) if (!secs[k] && snapshot.sections[k]) secs[k] = snapshot.sections[k];
  const payments = !!stripeKey();
  const m = await member(req);
  // Until payments are switched on, everything stays open.
  const premium = !payments || m.premium;
  const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' };
  if (m.cookie) headers['Set-Cookie'] = m.cookie;
  const body = { premium, payments, member: m.email ? { email: m.email, premium: !!m.premium } : null, price: priceCents(), sections: premium ? secs : gate(secs) };
  return new Response(JSON.stringify(body), { headers });
};
export const config = { path: '/api/site' };
