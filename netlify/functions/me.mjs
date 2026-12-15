// Account status for the account page.
import { stripeKey, mailReady, googleId, json } from '../lib/auth.mjs';
import { current, publicOffer, pub } from '../lib/users.mjs';
export default async (req) => {
  const u = await current(req);
  return json({ payments: !!stripeKey(), mail: mailReady(), google: googleId(), offer: await publicOffer(), signedIn: !!u, member: pub(u) });
};
export const config = { path: '/api/me' };
