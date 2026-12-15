import { gate } from '../lib/gate.mjs';
import { member, stripeKey, prices } from '../lib/auth.mjs';
import { loadSections } from '../lib/sections.mjs';
export default async (req) => {
  const secs = await loadSections();
  const payments = !!stripeKey();
  const m = await member(req);
  // Until payments are switched on, everything stays open.
  const tier = payments ? m.tier || 'free' : 'premium';
  const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' };
  if (m.cookie) headers['Set-Cookie'] = m.cookie;
  const body = { tier, payments, member: m.email ? { email: m.email, tier: m.tier || 'free' } : null, prices: prices(), sections: gate(secs, tier) };
  return new Response(JSON.stringify(body), { headers });
};
export const config = { path: '/api/site' };
