// Moves a signed-in Plus member to Premium. Stripe charges the difference for the rest of the month on the next bill.
import { member, subs, stripe, ensurePrice, sessionCookie, json } from '../lib/auth.mjs';
export default async (req) => {
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405);
  const m = await member(req);
  if (!m.customer) return json({ error: 'Please sign in first.' }, 401);
  let b = {}; try { b = await req.json(); } catch {}
  if (b.adult !== true) return json({ error: 'Premium is for adults aged 18 or over only.' }, 400);
  try {
    const list = await subs(m.customer);
    if (list.some((s) => s.plan === 'premium')) return json({ ok: true, tier: 'premium' }, 200, { 'Set-Cookie': sessionCookie({ c: m.customer, e: m.email, t: 'premium', k: Date.now() }) });
    const s = list.find((x) => x.plan === 'plus');
    if (!s) return json({ error: 'No active Plus plan to upgrade. Join Premium from the pricing section instead.' }, 400);
    await stripe('subscriptions/' + s.id, { 'items[0][id]': s.item, 'items[0][price]': await ensurePrice('premium'), proration_behavior: 'create_prorations', 'metadata[plan]': 'premium' });
    return json({ ok: true, tier: 'premium' }, 200, { 'Set-Cookie': sessionCookie({ c: m.customer, e: m.email, t: 'premium', k: Date.now() }) });
  } catch (e) {
    console.error('upgrade', e.message);
    return json({ error: 'The upgrade did not go through. Please try again or use Manage billing.' }, 502);
  }
};
export const config = { path: '/api/upgrade' };
