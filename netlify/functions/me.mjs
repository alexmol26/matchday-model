// Account status for the account page.
import { stripeKey, mailReady, googleId, json, PLANS, trialDays, isAdmin } from '../lib/auth.mjs';
import { current, pub } from '../lib/users.mjs';
export default async (req) => {
  const u = await current(req);
  return json({ payments: !!stripeKey(), mail: mailReady(), google: googleId(), plans: PLANS(), trialDays: trialDays(), trial: !u || !u.trialUsed, signedIn: !!u, member: pub(u), admin: isAdmin(u) });
};
export const config = { path: '/api/me' };
