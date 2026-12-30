// Stripe catalogue and billing page set-up. The site makes these itself the first time they're needed,
// so nothing has to be created by hand in Stripe:
//   - one product, "Sixty Forty" (id sixty_forty), with a monthly and a yearly price (found again by lookup key)
//   - a customer-portal set-up that lets members switch between monthly and yearly, cancel at the end
//     of the period, update their card and download receipts
// Changing MONTHLY_PRICE_CENTS or YEARLY_PRICE_CENTS makes new prices; existing subscribers keep theirs.
import { stripe, PLANS } from './auth.mjs';

const PRODUCT = 'sixty_forty';
const APP = 'sixty-forty';
let cache = null; // { key, prices: {monthly, yearly}, portal }

const lookupKey = (key, plan) => `sf_${key}_${plan.cents}`;

// Stripe's tax code for "electronically supplied services" (a website subscription), used for VAT and Managed Payments.
const TAX_CODE = 'txcd_10000000';
async function ensureProduct() {
  let p = null;
  try { p = await stripe('products/' + PRODUCT); } catch { /* not made yet */ }
  if (p) {
    if (!p.tax_code) { try { p = await stripe('products/' + PRODUCT, { tax_code: TAX_CODE }); } catch (e) { console.error('product tax code', e.message); } }
    return p;
  }
  try {
    return await stripe('products', { id: PRODUCT, name: 'Sixty Forty', description: 'Every prediction in every sport we cover. Renews until you cancel.', tax_code: TAX_CODE });
  } catch (e) {
    // Two first checkouts at once: the other one made it.
    return stripe('products/' + PRODUCT);
  }
}

async function findPrice(lk) {
  const r = await stripe(`prices?active=true&limit=1&lookup_keys[]=${encodeURIComponent(lk)}`);
  return r.data?.[0] || null;
}

async function ensurePrice(key, plan) {
  const lk = lookupKey(key, plan);
  const found = await findPrice(lk);
  if (found) {
    // Prices include VAT (what members see is what they pay). Stripe lets this be set once on an older price.
    if (!found.tax_behavior || found.tax_behavior === 'unspecified') {
      try { return await stripe('prices/' + found.id, { tax_behavior: 'inclusive' }); } catch (e) { console.error('price tax behaviour', e.message); }
    }
    return found;
  }
  try {
    return await stripe('prices', {
      product: PRODUCT, currency: 'eur', unit_amount: plan.cents, 'recurring[interval]': plan.interval,
      lookup_key: lk, tax_behavior: 'inclusive', nickname: `${plan.name} ${(plan.cents / 100).toFixed(2)}`, 'metadata[app]': APP, 'metadata[plan]': key,
    });
  } catch (e) {
    const again = await findPrice(lk); if (again) return again;
    throw e;
  }
}

async function ensurePortal(site, prices) {
  const tag = `${prices.monthly.id},${prices.yearly.id}`;
  const list = await stripe('billing_portal/configurations?active=true&limit=100');
  const have = (list.data || []).find((c) => c.metadata?.app === APP && c.metadata?.prices === tag);
  if (have) return have.id;
  const c = await stripe('billing_portal/configurations', {
    'business_profile[headline]': 'Sixty Forty: manage your membership',
    'business_profile[privacy_policy_url]': `${site}/privacy.html`,
    'business_profile[terms_of_service_url]': `${site}/terms.html`,
    default_return_url: `${site}/account.html`,
    'features[subscription_update][enabled]': 'true',
    'features[subscription_update][default_allowed_updates][0]': 'price',
    'features[subscription_update][proration_behavior]': 'create_prorations',
    'features[subscription_update][products][0][product]': PRODUCT,
    'features[subscription_update][products][0][prices][0]': prices.monthly.id,
    'features[subscription_update][products][0][prices][1]': prices.yearly.id,
    'features[subscription_cancel][enabled]': 'true',
    'features[subscription_cancel][mode]': 'at_period_end',
    'features[subscription_cancel][cancellation_reason][enabled]': 'true',
    'features[subscription_cancel][cancellation_reason][options][0]': 'too_expensive',
    'features[subscription_cancel][cancellation_reason][options][1]': 'unused',
    'features[subscription_cancel][cancellation_reason][options][2]': 'low_quality',
    'features[subscription_cancel][cancellation_reason][options][3]': 'other',
    'features[payment_method_update][enabled]': 'true',
    'features[invoice_history][enabled]': 'true',
    'metadata[app]': APP, 'metadata[prices]': tag,
  });
  return c.id;
}

// The monthly and yearly Stripe prices, and the billing-page set-up to use. Cached while the function stays warm.
export async function catalog(site) {
  const plans = PLANS();
  const key = `${plans.monthly.cents}/${plans.yearly.cents}/${site}`;
  if (cache && cache.key === key) return cache;
  await ensureProduct();
  const prices = { monthly: await ensurePrice('monthly', plans.monthly), yearly: await ensurePrice('yearly', plans.yearly) };
  let portal = null;
  try { portal = await ensurePortal(site, prices); } catch (e) { console.error('portal setup', e.message); }
  cache = { key, prices, portal };
  return cache;
}

// Which plan a Stripe price is, for subscriptions switched on the billing page.
export const planOfPrice = (price) => price?.metadata?.plan || (price?.recurring?.interval === 'year' ? 'yearly' : price?.recurring?.interval === 'month' ? 'monthly' : null);
