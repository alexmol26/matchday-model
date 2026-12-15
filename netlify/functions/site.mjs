import { gate } from '../lib/gate.mjs';
import { stripeKey, mailReady, googleId, json } from '../lib/auth.mjs';
import { current, tierOf, publicOffer, pub } from '../lib/users.mjs';
import { loadSections } from '../lib/sections.mjs';
// Signed out: no predictions (track record and past results only). Free account: a sample. Lifetime: everything.
export default async (req) => {
  const [secs, u, o] = await Promise.all([loadSections(), current(req), publicOffer()]);
  const tier = tierOf(u);
  return json({ tier, payments: !!stripeKey(), mail: mailReady(), google: googleId(), member: pub(u), offer: o, sections: gate(secs, tier) }, 200, { 'Cache-Control': 'private, no-store' });
};
export const config = { path: '/api/site' };
