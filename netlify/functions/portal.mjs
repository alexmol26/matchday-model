// Opens Stripe's billing page, where subscribers cancel, switch between monthly and yearly, update their card or see receipts.
import { stripe, stripeKey, json, origin } from '../lib/auth.mjs';
import { current } from '../lib/users.mjs';
import { catalog } from '../lib/billing.mjs';
export default async (req) => {
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405);
  const u = await current(req); if (!u) return json({ error: 'Please sign in first.', signin: true }, 401);
  if (!stripeKey() || !u.customer) return json({ error: 'There is no subscription on this account yet.' }, 400);
  try {
    const site = origin(req);
    let configuration = null;
    try { configuration = (await catalog(site)).portal; } catch (e) { console.error('portal catalog', e.message); }
    const p = { customer: u.customer, return_url: site + '/account.html' };
    if (configuration) p.configuration = configuration;
    const s = await stripe('billing_portal/sessions', p);
    return json({ url: s.url });
  } catch (e) {
    console.error('portal', e.message);
    return json({ error: 'The billing page could not be opened. Please try again shortly.' }, 502);
  }
};
export const config = { path: '/api/portal' };
