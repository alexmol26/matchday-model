// Stripe sends new subscribers here. Confirms the subscription, unlocks everything and signs the subscriber in.
import { stripe, stripeKey, sessionCookie, origin } from '../lib/auth.mjs';
import { syncSub } from '../lib/users.mjs';
export default async (req) => {
  const site = origin(req);
  const id = new URL(req.url).searchParams.get('session_id') || '';
  if (!stripeKey() || !/^cs_[A-Za-z0-9_]+$/.test(id)) return Response.redirect(site + '/account.html', 302);
  try {
    const s = await stripe('checkout/sessions/' + id + '?expand[]=subscription');
    if (s.status !== 'complete' || !s.subscription) return Response.redirect(site + '/account.html?pay=pending', 302);
    const sub = typeof s.subscription === 'string' ? await stripe('subscriptions/' + s.subscription) : s.subscription;
    const u = await syncSub(sub, s.client_reference_id || s.metadata?.user);
    if (!u) return Response.redirect(site + '/account.html?pay=error', 302);
    return new Response(null, { status: 302, headers: { Location: site + '/account.html?welcome=1', 'Set-Cookie': sessionCookie(u) } });
  } catch (e) {
    console.error('welcome', e.message);
    return Response.redirect(site + '/account.html?pay=error', 302);
  }
};
export const config = { path: '/api/welcome' };
