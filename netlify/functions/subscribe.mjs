// Starts a Premium subscription: sends the visitor to Stripe's secure payment page.
import { stripe, stripeKey, ensurePrice, json, origin, okEmail, tierOf, PLANS } from '../lib/auth.mjs';
export default async (req) => {
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405);
  if (!stripeKey()) return json({ error: 'Premium is not open yet.' }, 503);
  let b; try { b = await req.json(); } catch { return json({ error: 'Bad request' }, 400); }
  const email = String(b.email || '').trim().toLowerCase();
  if (!okEmail(email)) return json({ error: 'Please enter a valid email address.' }, 400);
  const plan = b.plan === 'plus' ? 'plus' : 'premium';
  if (b.adult !== true) return json({ error: 'Memberships are for adults aged 18 or over only.' }, 400);
  if (b.waive !== true) return json({ error: 'Please tick the box about instant access.' }, 400);
  try {
    const ex = await stripe(`customers?email=${encodeURIComponent(email)}&limit=5`);
    for (const c of ex.data || []) { const t = await tierOf(c.id); if (t !== 'free') return json({ error: `That email already has ${t === 'plus' ? 'Plus' : 'Premium'}. Sign in on your account page to unlock it here${t === 'plus' && plan === 'premium' ? ' and upgrade' : ''}.`, already: true }, 409); }
    const site = origin(req);
    const s = await stripe('checkout/sessions', {
      mode: 'subscription',
      'line_items[0][price]': await ensurePrice(plan),
      'line_items[0][quantity]': 1,
      customer_email: email,
      allow_promotion_codes: 'true',
      success_url: `${site}/api/welcome?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${site}/#pricing`,
      'metadata[adult_confirmed]': 'yes',
      'metadata[plan]': plan,
      'metadata[instant_access_waiver]': 'yes',
      'subscription_data[metadata][adult_confirmed]': 'yes',
      'subscription_data[metadata][plan]': plan,
      'subscription_data[metadata][instant_access_waiver]': 'yes',
      'custom_text[submit][message]': '18+ only. Predictions are statistics for interest, not guaranteed wins. Cancel any time from your account page.',
    });
    return json({ url: s.url });
  } catch (e) {
    console.error('subscribe', e.message);
    return json({ error: 'Payment page could not be opened. Please try again shortly.' }, 502);
  }
};
export const config = { path: '/api/subscribe' };
