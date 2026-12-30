// Owner dashboard data: accounts, subscriptions and money. GET /api/admin
// Only for signed-in accounts whose email is listed in the ADMIN_EMAILS setting (comma-separated) in Netlify.
// No passwords, card details or full emails are sent: emails are shortened (al***@gmail.com).
import { json, stripe, stripeKey, adminEmails, isAdmin } from '../lib/auth.mjs';
import { current, ustore, LIVE } from '../lib/users.mjs';

const mask = (e) => { const [a, d] = String(e || '').split('@'); return d ? (a.slice(0, 2) + '***@' + d) : ''; };
const ms = (t) => (t ? t * 1000 : null);

// Every account (newest data straight from the store, read in small batches).
async function accounts() {
  const st = ustore(); const keys = (await st.list({ prefix: 'u/' })).blobs.map((b) => b.key);
  const out = [];
  for (let i = 0; i < keys.length; i += 25) {
    const got = await Promise.all(keys.slice(i, i + 25).map((k) => st.get(k, { type: 'json' }).catch(() => null)));
    out.push(...got.filter(Boolean));
  }
  return out;
}
// Every object from a Stripe list call, page by page (capped so one slow call can't run forever).
async function all(path, max = 30) {
  const data = []; let after = null;
  for (let i = 0; i < max; i++) {
    const j = await stripe(path + (path.includes('?') ? '&' : '?') + 'limit=100' + (after ? '&starting_after=' + after : ''));
    data.push(...(j.data || [])); if (!j.has_more || !j.data?.length) break; after = j.data[j.data.length - 1].id;
  }
  return data;
}
const subRow = (s, email) => {
  const item = s.items?.data?.[0] || {}; const price = item.price || item.plan || {};
  const interval = price.recurring?.interval || price.interval || 'month';
  const end = ms(s.current_period_end ?? item.current_period_end);
  return { created: ms(s.created), status: s.status, plan: interval === 'year' ? 'yearly' : 'monthly', cents: price.unit_amount ?? price.amount ?? null,
    trialEnd: ms(s.trial_end), periodEnd: end, cancelAt: s.cancel_at_period_end ? end : ms(s.cancel_at), endedAt: ms(s.ended_at || s.canceled_at), who: mask(email) };
};

export default async (req) => {
  if (!adminEmails().length) return json({ error: 'setup', message: 'Add ADMIN_EMAILS in Netlify first.' }, 403);
  const u = await current(req);
  if (!u) return json({ error: 'signin', message: 'Sign in with your admin account.' }, 401);
  if (!isAdmin(u)) return json({ error: 'forbidden', message: 'This account is not on the admin list.' }, 403);

  const errors = []; const key = stripeKey();
  const users = await accounts();
  const emailOf = new Map(users.filter((x) => x.customer).map((x) => [x.customer, x.email]));
  const acc = users.map((x) => ({ created: x.created || null, google: !!x.google, live: !!(x.sub && LIVE(x.sub.status)), trialUsed: !!x.trialUsed }));

  // Subscriptions: Stripe is the record. If it can't be read, fall back to what the site saved on each account.
  let subs = null; let pays = null;
  if (key) {
    try { subs = (await all('subscriptions?status=all')).map((s) => subRow(s, emailOf.get(typeof s.customer === 'object' ? s.customer?.id : s.customer))); }
    catch (e) { errors.push({ what: 'subscriptions', msg: e.message }); }
    try {
      pays = (await all('charges')).map((c) => ({
        t: ms(c.created), cents: c.amount || 0, refunded: c.amount_refunded || 0, cur: c.currency, ok: c.status === 'succeeded' && c.paid !== false,
        disputed: !!c.disputed, who: mask(c.billing_details?.email || c.receipt_email || emailOf.get(typeof c.customer === 'object' ? c.customer?.id : c.customer)),
      }));
    } catch (e) { errors.push({ what: 'payments', msg: e.message }); }
  }
  if (!subs) subs = users.filter((x) => x.sub).map((x) => ({ ...x.sub, endedAt: null, who: mask(x.email), saved: true }));

  return json({
    updated: Date.now(),
    mode: !key ? 'off' : /^(sk|rk)_test_/.test(key) ? 'test' : 'live',
    accounts: acc, subs, payments: pays, errors,
  });
};
export const config = { path: '/api/admin' };
