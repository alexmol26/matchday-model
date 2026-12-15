// Stripe sends buyers here after paying. Confirms the payment, unlocks lifetime access and signs the buyer in.
import { stripe, stripeKey, sessionCookie, origin } from '../lib/auth.mjs';
import { grant } from '../lib/users.mjs';
export default async (req) => {
  const site = origin(req);
  const id = new URL(req.url).searchParams.get('session_id') || '';
  if (!stripeKey() || !/^cs_[A-Za-z0-9_]+$/.test(id)) return Response.redirect(site + '/account.html', 302);
  try {
    const s = await stripe('checkout/sessions/' + id);
    if (s.status !== 'complete' || s.payment_status !== 'paid') return Response.redirect(site + '/account.html?pay=pending', 302);
    const u = await grant(s);
    if (!u) return Response.redirect(site + '/account.html?pay=error', 302);
    return new Response(null, { status: 302, headers: { Location: site + '/account.html?welcome=1', 'Set-Cookie': sessionCookie(u) } });
  } catch (e) {
    console.error('welcome', e.message);
    return Response.redirect(site + '/account.html?pay=error', 302);
  }
};
export const config = { path: '/api/welcome' };
