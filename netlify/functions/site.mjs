import { gate } from '../lib/gate.mjs';
import { stripeKey, mailReady, googleId, json, PLANS, trialDays } from '../lib/auth.mjs';
import { current, tierOf, pub } from '../lib/users.mjs';
import { loadSections } from '../lib/sections.mjs';
// Signed out, or signed in without a trial or subscription: no predictions (track record and past results only). Trial or subscribed: everything.
export default async (req) => {
  const [secs, u] = await Promise.all([loadSections(), current(req)]);
  const tier = tierOf(u);
  return json({ tier, payments: !!stripeKey(), mail: mailReady(), google: googleId(), member: pub(u), plans: PLANS(), trialDays: trialDays(), trial: !u || !u.trialUsed, sections: gate(secs, tier) }, 200, { 'Cache-Control': 'private, no-store' });
};
export const config = { path: '/api/site' };
