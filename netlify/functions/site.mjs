import { gate } from '../lib/gate.mjs';
import { stripeKey, mailReady, googleId, json, PLANS, trialDays } from '../lib/auth.mjs';
import { current, tierOf, pub } from '../lib/users.mjs';
import { loadSections } from '../lib/sections.mjs';
import { loadPoly } from '../lib/poly-store.mjs';
import { applyPolymarket } from '../lib/polymarket.mjs';
import { store } from '../lib/util.mjs';
import { specialsView } from '../lib/specials.mjs';
import { freePicks } from '../lib/free.mjs';
// Everyone: track record, past results and the daily free picks. Free account: every game's win chances. Trial or subscribed: everything.
const loadSpecials = async () => { try { return await store().get('specials', { type: 'json' }); } catch { return null; } };
export default async (req) => {
  const [secs, u, poly, sp] = await Promise.all([loadSections(), current(req), loadPoly(), loadSpecials()]);
  applyPolymarket(secs, poly);
  const tier = tierOf(u);
  return json({ tier, payments: !!stripeKey(), mail: mailReady(), google: googleId(), member: pub(u), plans: PLANS(), trialDays: trialDays(), trial: !u || !u.trialUsed, free: freePicks(secs), specials: specialsView(sp, tier), poly: poly ? { updated: poly.updated, n: poly.games.length } : null, sections: gate(secs, tier) }, 200, { 'Cache-Control': 'private, no-store' });
};
export const config = { path: '/api/site' };
