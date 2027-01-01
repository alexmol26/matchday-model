// Start the free trial or a subscription: POST {plan: 'monthly'|'yearly', adult, startNow}.
// Sends a signed-in account to Stripe's secure page. The first trial is free; a later subscription starts paid.
import { isAdmin, stripe, stripeKey, json, body, origin, PLANS, trialDays, eur, stripeProblem } from '../lib/auth.mjs';
import { current, hasAccess } from '../lib/users.mjs';
import { catalog } from '../lib/billing.mjs';
export default async (req) => {
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405);
  const u = await current(req); if (!u) return json({ error: 'Create an account or sign in first.', signin: true }, 401);
  if (isAdmin(u)) return json({ error: 'Your account already has Premium for good, so there is nothing to pay.' }, 409);
  if (hasAccess(u)) return json({ error: 'You already have a subscription. You can change or cancel it from your account.' }, 409);
  if (!stripeKey()) return json({ error: 'Subscriptions are not open yet.' }, 503);
  const b = await body(req); if (!b) return json({ error: 'Bad request' }, 400);
  const plans = PLANS(); const key = b.plan === 'yearly' ? 'yearly' : b.plan === 'monthly' ? 'monthly' : null;
  if (!key) return json({ error: 'Choose monthly or yearly.' }, 400);
  if (b.adult !== true) return json({ error: 'Sixty Forty is for adults aged 18 or over only.' }, 400);
  if (b.startNow !== true) return json({ error: 'Please tick the box about access starting straight away.' }, 400);
  const plan = plans[key]; const trial = !u.trialUsed; const days = trialDays(); const site = origin(req);
  const per = `${eur(plan.cents)} a ${plan.interval}`;
  let price;
  try { price = (await catalog(site)).prices[key]; } catch (e) {
    console.error('subscribe catalog', e.message);
    return json({ error: 'The payment page could not be opened. Please try again shortly.', problem: stripeProblem(e, 'catalog') }, 502);
  }
  const p = {
    mode: 'subscription',
    'line_items[0][price]': price.id,
    'line_items[0][quantity]': 1,
    integration_identifier: 'sixty_forty_trial_qmxvrtza',
    client_reference_id: u.id,
    payment_method_collection: 'always',
    'metadata[user]': u.id, 'metadata[plan]': key, 'metadata[adult_confirmed]': 'yes', 'metadata[start_now_consent]': 'yes',
    'subscription_data[metadata][user]': u.id, 'subscription_data[metadata][plan]': key,
    expires_at: Math.floor(Date.now() / 1000) + 31 * 60,
    success_url: `${site}/api/welcome?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${site}/#pricing`,
    'custom_text[submit][message]': trial
      ? `Free for ${days} days, then ${per} until you cancel. We'll email you before your first payment. Cancel any time from your account and you won't be charged. 18+ only.`
      : `${per}, renewing until you cancel. Cancel any time from your account. 18+ only.`,
  };
  if (u.customer) p.customer = u.customer; else p.customer_email = u.email;
  if (trial) { p['subscription_data[trial_period_days]'] = days; p['subscription_data[trial_settings][end_behavior][missing_payment_method]'] = 'cancel'; }
  try {
    let s;
    try { s = await stripe('checkout/sessions', p); }
    catch (e) {
      // Stripe Managed Payments (Stripe sells as merchant of record and handles VAT) doesn't allow our own text on its page,
      // and shows its own trial and renewal terms instead.
      if (!/custom_text/.test(e.message || '')) throw e;
      delete p['custom_text[submit][message]'];
      s = await stripe('checkout/sessions', p);
    }
    return json({ url: s.url, trial, plan: key });
  } catch (e) {
    console.error('subscribe', e.message);
    return json({ error: 'The payment page could not be opened. Please try again shortly.', problem: stripeProblem(e, 'checkout') }, 502);
  }
};
export const config = { path: '/api/subscribe' };
