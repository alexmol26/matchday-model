// Stripe sends new members here after paying. Confirms the payment and signs them in on this device.
import { stripe, stripeKey, sessionCookie, hasActive, origin } from '../lib/auth.mjs';
export default async (req) => {
  const site = origin(req);
  const id = new URL(req.url).searchParams.get('session_id') || '';
  if (!stripeKey() || !/^cs_[A-Za-z0-9_]+$/.test(id)) return Response.redirect(site + '/account.html', 302);
  try {
    const s = await stripe('checkout/sessions/' + id);
    if (s.status !== 'complete' || !s.customer) return Response.redirect(site + '/account.html?pay=pending', 302);
    const p = await hasActive(s.customer);
    const email = s.customer_details?.email || s.customer_email || '';
    return new Response(null, { status: 302, headers: { Location: site + '/account.html?welcome=1', 'Set-Cookie': sessionCookie({ c: s.customer, e: email, p, k: Date.now() }) } });
  } catch (e) {
    console.error('welcome', e.message);
    return Response.redirect(site + '/account.html?pay=error', 302);
  }
};
export const config = { path: '/api/welcome' };
