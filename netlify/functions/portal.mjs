// Opens Stripe's billing page, where members update their card, see receipts or cancel.
import { member, stripe, json, origin } from '../lib/auth.mjs';
export default async (req) => {
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405);
  const m = await member(req);
  if (!m.customer) return json({ error: 'Please sign in first.' }, 401);
  try {
    const s = await stripe('billing_portal/sessions', { customer: m.customer, return_url: origin(req) + '/account.html' });
    return json({ url: s.url });
  } catch (e) {
    console.error('portal', e.message);
    return json({ error: 'The billing page could not be opened. Please try again shortly.' }, 502);
  }
};
export const config = { path: '/api/portal' };
