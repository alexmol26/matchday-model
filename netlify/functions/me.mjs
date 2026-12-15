// Account status for the account page.
import { member, stripeKey, mailReady, priceCents, json } from '../lib/auth.mjs';
export default async (req) => {
  const m = await member(req);
  return json({ payments: !!stripeKey(), emailSignIn: mailReady(), price: priceCents(), signedIn: !!m.customer, email: m.email || null, premium: !!m.premium }, 200, m.cookie ? { 'Set-Cookie': m.cookie } : {});
};
export const config = { path: '/api/me' };
