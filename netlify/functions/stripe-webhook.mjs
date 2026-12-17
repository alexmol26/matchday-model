// Stripe tells the site about new subscriptions, renewals, cancellations, failed payments and trials ending here.
// In Stripe: Developers > Webhooks > Add endpoint: https://YOUR-SITE/api/stripe-webhook
// Events: checkout.session.completed, customer.subscription.created, customer.subscription.updated,
//         customer.subscription.deleted, customer.subscription.trial_will_end, invoice.paid,
//         invoice.payment_failed, charge.refunded, charge.dispute.created, radar.early_fraud_warning.created
// Then copy the signing secret into the STRIPE_WEBHOOK_SECRET setting.
import { env, stripeSigOk, json, stripe, sendMail, eur, DUBLIN_DATE } from '../lib/auth.mjs';
import { syncSub, save, byId, ustore, LIVE } from '../lib/users.mjs';

// Sent about 3 days before a free trial ends, so nobody is charged without warning.
async function remind(u, sub) {
  if (!u || !u.sub || u.sub.status !== 'trialing' || u.sub.cancelAt) return;
  const tag = sub.id + ':' + sub.trial_end; if (u.reminded === tag) return;
  const site = env('URL') || '';
  const when = DUBLIN_DATE(u.sub.trialEnd); const price = `${eur(u.sub.cents)} a ${u.sub.interval}`;
  const ok = await sendMail({ to: u.email, subject: `Your Sixty Forty free trial ends on ${when}`,
    text: `Your free trial ends on ${when}. After that, ${price} will be taken from your card, and it renews every ${u.sub.interval} until you cancel.\n\nTo keep using Sixty Forty, you don't need to do anything.\nTo cancel before you're charged, go to ${site}/account.html and choose "Manage or cancel".\n\nSixty Forty. 18+ only. gamblingcare.ie`,
    html: `<p>Your free trial ends on <b>${when}</b>. After that, <b>${price}</b> will be taken from your card, and it renews every ${u.sub.interval} until you cancel.</p><p>To keep using Sixty Forty, you don't need to do anything.</p><p>To cancel before you're charged, <a href="${site}/account.html">open your account</a> and choose "Manage or cancel".</p><p style="color:#666">Sixty Forty. 18+ only. <a href="https://gamblingcare.ie">gamblingcare.ie</a></p>` });
  if (ok) { u.reminded = tag; await save(u); }
}

// The subscription an invoice belongs to (newer API versions keep it under parent).
const invoiceSub = (inv) => inv.parent?.subscription_details?.subscription || inv.subscription || null;
const idOf = (x) => (x && typeof x === 'object' ? x.id : x) || null;

// The account behind a card payment, found through its Stripe customer.
async function accountOfCharge(chargeId) {
  if (!chargeId) return null;
  const ch = await stripe('charges/' + chargeId);
  const cus = idOf(ch.customer); if (!cus) return null;
  const id = await ustore().get('c/' + cus);
  return id ? byId(id) : null;
}
// Ends a subscription straight away (no more charges). Stripe then sends customer.subscription.deleted, which updates the account.
async function endNow(u, why) {
  if (!u?.sub || !LIVE(u.sub.status)) return;
  try { await stripe('subscriptions/' + u.sub.id, null, 'DELETE'); console.log('ended subscription', u.sub.id, why); }
  catch (e) { console.error('end subscription', why, e.message); }
}

export default async (req) => {
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405);
  const raw = await req.text();
  if (!stripeSigOk(raw, req.headers.get('stripe-signature'), env('STRIPE_WEBHOOK_SECRET'))) return json({ error: 'Bad signature' }, 400);
  let ev; try { ev = JSON.parse(raw); } catch { return json({ error: 'Bad JSON' }, 400); }
  const o = ev.data?.object || {};
  try {
    if (ev.type === 'checkout.session.completed' && o.mode === 'subscription' && o.subscription) {
      await syncSub(await stripe('subscriptions/' + o.subscription), o.client_reference_id || o.metadata?.user);
    } else if (ev.type?.startsWith('customer.subscription.')) {
      const u = await syncSub(o);
      if (ev.type === 'customer.subscription.trial_will_end') await remind(u, o);
    } else if (ev.type === 'invoice.paid' || ev.type === 'invoice.payment_failed') {
      // Renewal taken, or a card declined (Stripe retries it and emails the member if that's turned on in Stripe).
      const subId = idOf(invoiceSub(o)); if (subId) await syncSub(await stripe('subscriptions/' + subId));
    } else if (ev.type === 'charge.refunded') {
      // A full refund (made in the Stripe dashboard) also stops the subscription, so the member isn't charged again.
      if (o.refunded) await endNow(await accountOfCharge(o.id), 'refunded');
    } else if (ev.type === 'charge.dispute.created') {
      // The member asked their bank to reverse a payment: stop further charges. Answer the dispute in the Stripe dashboard.
      await endNow(await accountOfCharge(idOf(o.charge)), 'dispute');
    } else if (ev.type === 'radar.early_fraud_warning.created') {
      // The card's bank reports this payment as likely fraud: refund it (cheaper than a dispute) and stop the subscription.
      const chargeId = idOf(o.charge);
      if (o.actionable) { try { await stripe('refunds', { charge: chargeId, reason: 'fraudulent' }); } catch (e) { console.error('fraud refund', e.message); } }
      await endNow(await accountOfCharge(chargeId), 'fraud warning');
    }
  } catch (e) { console.error('webhook', ev.type, e.message); return json({ error: 'retry' }, 500); }
  return json({ received: true });
};
export const config = { path: '/api/stripe-webhook' };
