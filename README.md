# Sixty Forty

Sports predictions with an honest track record, for members on a 7-day free trial or a monthly or yearly subscription: football (18 European leagues), NFL, NBA, NHL, rugby union and UK & Irish horse racing. 18+.

## How it runs (Netlify, free plan)

- `public/` is the website (index, account, terms, privacy). It reads `/api/site`; before the first refresh the function falls back to `netlify/lib/snapshot.json`.
- Scheduled functions in `netlify/functions/` refresh the data and save it in Netlify Blobs:
  - `refresh-football` (4 times a day): results and odds from football-data.co.uk, fixtures from football-data.co.uk, openfootball and ESPN.
  - `refresh-us` (every 3 hours): NFL from nflverse, NBA and NHL from ESPN.
  - `refresh-rugby` (every 3 hours): URC, Premiership, Top 14 and Champions Cup from ESPN.
  - `refresh-racing` (8 times a day): The Racing API free plan. Needs environment variables `RACING_API_USERNAME` and `RACING_API_PASSWORD`.
- In Netlify you can run any scheduled function straight away from Logs & metrics > Functions > (function) > Run now.

## Models (in `netlify/lib/`)

- `football.mjs`: time-weighted Poisson attack/defence ratings with a Dixon-Coles adjustment, learned from 25% goals and 75% bookmaker-implied expected goals.
- `margin.mjs`: offence/defence ratings from points (ridge regression, recent games weighted more); win chance from predicted margin.
- `racing.mjs`: runner score from official rating vs field, recent form and time off, turned into win chances; weights re-learned from stored results after 150 races.

Track records are walk-forward: each week the model is refitted on earlier games only and predicts the next week.

## Rebuilding the fallback snapshot

`node tools/snapshot.mjs <football csv files> --nfl games.csv --espn espn.txt --fixtures fixtures.json --now YYYY-MM-DD`

## Accounts, free trial and subscriptions (Stripe)

- Signed out, or signed in without a trial or plan: the track record, the results carousel and the number of games waiting. No upcoming predictions are sent to the browser.
- Free trial (7 days, card taken on Stripe's page, nothing charged) and then a plan: EUR 7.99 a month or EUR 49.99 a year, renewing until cancelled. Members see every game in every sport, with all the detail, and the picks game.
- One free trial per account. A later subscription starts paid. Two checkouts at once can't create two subscriptions: the newer one is cancelled.

Gating happens on the server (`netlify/lib/gate.mjs`). Until `STRIPE_SECRET_KEY` is set, any signed-in account sees everything and the plan button says subscriptions open soon.

Environment variables (Netlify > Project configuration > Environment variables):

- `STRIPE_SECRET_KEY` (required for payments). Use a Stripe account separate from any other business, and check with Stripe that this use is allowed. Best is a restricted key (`rk_live_...`, Stripe > Developers > API keys > Create restricted key) with Write on: Checkout Sessions, Customers, Subscriptions, Products, Prices, Customer portal, Refunds; Read on Charges. No products need creating: the site makes the "Sixty Forty" product with its monthly and yearly prices (`netlify/lib/billing.mjs`), and the billing page set-up, the first time someone opens checkout.
- `STRIPE_WEBHOOK_SECRET` (required). In Stripe > Developers > Webhooks add the endpoint `https://<your site>/api/stripe-webhook` with the events `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `customer.subscription.trial_will_end`, `invoice.paid`, `invoice.payment_failed`, `charge.refunded`, `charge.dispute.created` and `radar.early_fraud_warning.created` (leave the API version on Stripe's latest), then copy its signing secret here. A full refund or a dispute ends the subscription so the member isn't charged again; a fraud warning refunds that payment and ends it. The site also re-checks each subscription with Stripe every 6 hours in case a message is missed.
- `RESEND_API_KEY` and `MAIL_FROM` (recommended): the reminder email about 3 days before a trial ends (sent from the `trial_will_end` event), and password resets.
- `MONTHLY_PRICE_CENTS`, `YEARLY_PRICE_CENTS`, `TRIAL_DAYS` (optional, defaults 799 / 4999 / 7). Existing subscribers keep their price; a new price applies to new checkouts only.
- `SESSION_SECRET` (optional): a long random string that signs the sign-in cookie. Without it a random key is made and kept in the `users` Blobs store.
- `GOOGLE_CLIENT_ID` (optional): shows "Continue with Google". Create a Web client in Google Cloud and add your site address as an authorised JavaScript origin.

In Stripe, also:

- Settings > Billing > Customer portal: the site makes its own set-up (switch monthly/yearly, cancel at the end of the period, update card, receipts), so nothing to tick here. The account page's "Manage or cancel" button opens it.
- Settings > Billing > Subscriptions and emails: turn on the emails for upcoming renewals, failed payments and receipts, and the free-trial reminder. Smart retries handle failed cards.

Accounts live in the Netlify Blobs store `users` (scrypt password hashes, nothing in plain text). Limits: 5 sign-ups per connection per day, 40 sign-in tries per hour, and an account locks for 15 minutes after 10 wrong passwords. Changing or resetting a password signs out every other device. Deleting an account cancels its subscription first.

Functions: `signup`, `signin`, `logout`, `me`, `account` (change password, delete account), `reset`, `google`, `subscribe` (Stripe Checkout, subscription with trial), `welcome` (confirms the checkout and unlocks), `portal` (Stripe billing page), `stripe-webhook`.

## Free weekly email (newsletter)

A signup box on the home page (`#newsletter`) posts to `/api/newsletter`. It asks for an email and an 18+ tick, then emails a confirm link (double opt-in); confirmed addresses are added to Resend's contacts. Every signup is also kept in the Netlify Blobs store `newsletter`. Add `?src=tiktok` (or any word) to a link to see where signups came from.

- Needs `RESEND_API_KEY` and `MAIL_FROM` (already used for trial reminders). Without them, signups are stored but no confirm email goes out.
- `NEWSLETTER_SEGMENT_ID` (optional): in Resend > Audience > Segments, make a segment called "Weekly email" and paste its id here, so the weekly email goes only to newsletter readers and not to every account.
- Write and send each issue in Resend > Broadcasts. Resend adds the unsubscribe link and handles unsubscribes. Free plan: up to 1,000 contacts.

## Picks game (members)

`/api/picks` (GET games and your picks, POST a pick). Players need the free trial or a plan (the points on offer would give the model's chances away); records are kept per account in the Netlify Blobs store `picks`. A right pick earns `10 / chance` points (bookmaker odds when available, otherwise the model), between 11 and 200. 5 picks a day. Points are a score only; there is no unlock, since members already see every prediction. `settle-picks` runs every 3 hours and pays out from the latest results; unsettled picks are voided after 6 days. Settings are at the top of `netlify/lib/picks.mjs`.
