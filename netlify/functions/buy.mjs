// Lifetime access, one payment: POST {adult, waive}. Sends a signed-in member to Stripe's secure payment page.
import { stripe, stripeKey, json, body, origin } from '../lib/auth.mjs';
import { current, offer } from '../lib/users.mjs';
const eur = (c) => '€' + (c / 100).toFixed(2);
export default async (req) => {
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405);
  const u = await current(req); if (!u) return json({ error: 'Create a free account or sign in first.', signin: true }, 401);
  if (u.lifetime) return json({ error: 'You already have lifetime access.' }, 409);
  if (!stripeKey()) return json({ error: 'Payments are not open yet.' }, 503);
  const b = await body(req); if (!b) return json({ error: 'Bad request' }, 400);
  if (b.adult !== true) return json({ error: 'Lifetime access is for adults aged 18 or over only.' }, 400);
  if (b.waive !== true) return json({ error: 'Please tick the box about instant access.' }, 400);
  const o = await offer(true); const site = origin(req);
  const tag = o.early ? 'early-bird' : 'standard';
  try {
    const s = await stripe('checkout/sessions', {
      mode: 'payment',
      'line_items[0][quantity]': 1,
      'line_items[0][price_data][currency]': 'eur',
      'line_items[0][price_data][unit_amount]': o.price,
      'line_items[0][price_data][product_data][name]': 'Sixty Forty lifetime access',
      'line_items[0][price_data][product_data][description]': (o.early ? `Early-bird price for the first ${o.places} members. ` : '') + 'Every prediction in every sport, one payment, no subscription.',
      customer_email: u.email,
      customer_creation: 'always',
      client_reference_id: u.id,
      'metadata[user]': u.id, 'metadata[offer]': tag, 'metadata[adult_confirmed]': 'yes', 'metadata[instant_access_waiver]': 'yes',
      'payment_intent_data[metadata][user]': u.id, 'payment_intent_data[metadata][offer]': tag,
      expires_at: Math.floor(Date.now() / 1000) + 31 * 60,
      success_url: `${site}/api/welcome?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${site}/#pricing`,
      'custom_text[submit][message]': `18+ only. One payment of ${eur(o.price)}, no subscription. Predictions are statistics for interest, not guaranteed wins.`,
    });
    return json({ url: s.url, price: o.price });
  } catch (e) {
    console.error('buy', e.message);
    return json({ error: 'The payment page could not be opened. Please try again shortly.' }, 502);
  }
};
export const config = { path: '/api/buy' };
