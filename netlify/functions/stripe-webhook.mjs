// Stripe tells the site about payments, refunds and disputes here.
// In Stripe: Developers > Webhooks > Add endpoint: https://YOUR-SITE/api/stripe-webhook
// Events: checkout.session.completed, checkout.session.async_payment_succeeded, charge.refunded, charge.dispute.created
// Then copy the signing secret into the STRIPE_WEBHOOK_SECRET setting.
import { env, stripeSigOk, json } from '../lib/auth.mjs';
import { grant, revoke } from '../lib/users.mjs';
export default async (req) => {
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405);
  const raw = await req.text();
  if (!stripeSigOk(raw, req.headers.get('stripe-signature'), env('STRIPE_WEBHOOK_SECRET'))) return json({ error: 'Bad signature' }, 400);
  let ev; try { ev = JSON.parse(raw); } catch { return json({ error: 'Bad JSON' }, 400); }
  const o = ev.data?.object || {};
  try {
    if (ev.type === 'checkout.session.completed' || ev.type === 'checkout.session.async_payment_succeeded') await grant(o);
    else if (ev.type === 'charge.refunded' && o.refunded && o.payment_intent) await revoke(o.payment_intent, 'refund');
    else if (ev.type === 'charge.dispute.created' && o.payment_intent) await revoke(o.payment_intent, 'dispute');
  } catch (e) { console.error('webhook', ev.type, e.message); return json({ error: 'retry' }, 500); }
  return json({ received: true });
};
export const config = { path: '/api/stripe-webhook' };
