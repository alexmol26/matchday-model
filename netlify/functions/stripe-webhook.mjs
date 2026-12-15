// Stripe tells the site about new subscriptions, renewals, cancellations, failed payments and trials ending here.
// In Stripe: Developers > Webhooks > Add endpoint: https://YOUR-SITE/api/stripe-webhook
// Events: checkout.session.completed, customer.subscription.created, customer.subscription.updated,
//         customer.subscription.deleted, customer.subscription.trial_will_end
// Then copy the signing secret into the STRIPE_WEBHOOK_SECRET setting.
import { env, stripeSigOk, json, stripe, sendMail, eur, DUBLIN_DATE } from '../lib/auth.mjs';
import { syncSub, save } from '../lib/users.mjs';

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
    }
  } catch (e) { console.error('webhook', ev.type, e.message); return json({ error: 'retry' }, 500); }
  return json({ received: true });
};
export const config = { path: '/api/stripe-webhook' };
