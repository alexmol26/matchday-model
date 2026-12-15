// Account status for the account page.
import { member, stripeKey, mailReady, prices, json } from '../lib/auth.mjs';
export default async (req) => {
  const m = await member(req);
  return json({ payments: !!stripeKey(), emailSignIn: mailReady(), prices: prices(), signedIn: !!m.customer, email: m.email || null, tier: m.tier || 'free' }, 200, m.cookie ? { 'Set-Cookie': m.cookie } : {});
};
export const config = { path: '/api/me' };
