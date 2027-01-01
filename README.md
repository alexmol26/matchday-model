# Sixty Forty

Sports predictions with an honest track record: 3 free picks a day for everyone, every game's win chances with a free account, and all the detail with Premium (7-day free trial, then monthly or yearly). Football (18 European leagues), NFL, NBA, NHL, rugby union and UK & Irish horse racing. 18+.

## How it runs (Netlify, free plan)

- `public/` is the website (index, polymarket, account, terms, privacy). It reads `/api/site`; before the first refresh the function falls back to `netlify/lib/snapshot.json`.
- Scheduled functions in `netlify/functions/` refresh the data and save it in Netlify Blobs:
  - `refresh-football` (4 times a day): results and odds from football-data.co.uk, fixtures from football-data.co.uk, openfootball and ESPN.
  - `refresh-us` (every 3 hours): NFL from nflverse, NBA and NHL from ESPN.
  - `refresh-rugby` (every 3 hours): URC, Premiership, Top 14 and Champions Cup from ESPN.
  - `refresh-racing` (8 times a day): The Racing API free plan. Needs environment variables `RACING_API_USERNAME` and `RACING_API_PASSWORD`.
  - `refresh-polymarket` (hourly, kept light to save Netlify credits): match-winner prices from Polymarket's public Gamma API (no key) for football, NFL, NBA, NHL and rugby, saved as the `polymarket` blob. `/api/polymarket` also refreshes it on demand if it is over 3 hours old.
- In Netlify you can run any scheduled function straight away from Logs & metrics > Functions > (function) > Run now.

## Models (in `netlify/lib/`)

- `football.mjs`: time-weighted Poisson attack/defence ratings with a Dixon-Coles adjustment, learned from 25% goals and 75% bookmaker-implied expected goals.
- `margin.mjs`: offence/defence ratings from points (ridge regression, recent games weighted more); win chance from predicted margin.
- `racing.mjs`: runner score from official rating vs field, recent form and time off, turned into win chances; weights re-learned from stored results after 150 races. Non-runners and reserves are left out. `notes` writes the plain facts shown for each race. The free API plan has no bookmaker odds, so the odds on the page are our own chances written as odds.

- `polymarket.mjs`: fetches Polymarket's sports markets and matches each game to our fixture by team names (accents, short names and aliases handled) and kick-off within 30 hours. Where a game has **no bookmaker prices** and the Polymarket market holds at least $5,000 (`MIN_LIQ`), its prices are mixed in: 75% market for football, 70% for the NFL, NBA, NHL and rugby (`PM_W`), the same weights that tested best against bookmaker prices. Games that already have bookmaker prices keep them; Polymarket is only shown next to them. This mix is not yet backtested for NBA, NHL and rugby.
- `free.mjs`: picks the 3 free games a day (the most confident in the next 2 days, one per sport first).

- `facts.mjs`: plain facts for each game in the next 7 days (form, home and away record, meetings, rest, where our ratings and the bookmakers differ, and ESPN's injury lists for the NFL, NBA and NHL). Shown as "What stands out" on Premium cards. Injuries are shown but do not change the chances.
- `specials.mjs`: special picks. Every two hours from 07:10 to 21:10 UTC `refresh-specials` settles finished ones and adds new ones: one best pick per sport per day, plus outsiders (3 in racing, 2 in football, 1 elsewhere) when something qualifies. The rules are at the top of the file. Picks are saved in the `specials` blob, never swapped after posting, and the results are public; open picks are Premium only. Racing prices are our own odds, not a bookmaker's.

Track records are walk-forward: each week the model is refitted on earlier games only and predicts the next week.

Model test, December 2026 (2,023 games across 5 football leagues, walk-forward, log loss, lower is better): ratings only 0.974, bookmaker prices only 0.968, the site's blend 0.969. Higher market weights and recalibration changed the third decimal at most. Bookmaker prices are the ceiling for football; the gains available are in games that have no bookmaker prices, which is why Polymarket is mixed in there only.

Each card's confidence badge (Strong 70%+, Good 60%+, Lean 50%+, Close call) comes with how often favourites in that band actually won in that league (at least 15 games) or that sport, from the walk-forward track record.

## Rebuilding the fallback snapshot

`node tools/snapshot.mjs <football csv files> --nfl games.csv --espn espn.txt --fixtures fixtures.json --now YYYY-MM-DD`

## Free, free account and Premium (Stripe)

- Everyone, signed out too: 3 full free picks a day, the track record, the results carousel and Polymarket's chances on `/polymarket.html`. Other upcoming predictions are not sent to the browser.
- Free account (email and password or Google, no card): win chances for every football, NFL, NBA, NHL and rugby game (no predicted scores, goals or margins, no racing), our chances next to Polymarket's, and the picks game.
- Premium: free trial (7 days, card taken on Stripe's page, nothing charged) and then a plan: EUR 7.99 a month or EUR 49.99 a year, renewing until cancelled. Every game in every sport with all the detail, confidence ratings, bookmaker and Polymarket prices on each card, and racing.
- One free trial per account. A later subscription starts paid. Two checkouts at once can't create two subscriptions: the newer one is cancelled.

Gating happens on the server (`netlify/lib/gate.mjs`: tiers `none`, `account`, `premium`). Until `STRIPE_SECRET_KEY` is set, any signed-in account sees everything and the plan button says subscriptions open soon.

Environment variables (Netlify > Project configuration > Environment variables):

- `STRIPE_SECRET_KEY` (required for payments). Use a Stripe account separate from any other business, and check with Stripe that this use is allowed. Best is a restricted key (`rk_live_...`, Stripe > Developers > API keys > Create restricted key) with Write on: Checkout Sessions, Customers, Subscriptions, Products, Prices, Customer portal, Refunds; Read on Charges. No products need creating: the site makes the "Sixty Forty" product with its monthly and yearly prices (`netlify/lib/billing.mjs`), and the billing page set-up, the first time someone opens checkout.
- `STRIPE_WEBHOOK_SECRET` (required). In Stripe > Developers > Webhooks add the endpoint `https://<your site>/api/stripe-webhook` with the events `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `customer.subscription.trial_will_end`, `invoice.paid`, `invoice.payment_failed`, `charge.refunded`, `charge.dispute.created` and `radar.early_fraud_warning.created` (leave the API version on Stripe's latest), then copy its signing secret here. A full refund or a dispute ends the subscription so the member isn't charged again; a fraud warning refunds that payment and ends it. The site also re-checks each subscription with Stripe every 6 hours in case a message is missed.
- `RESEND_API_KEY` and `MAIL_FROM` (recommended): the reminder email about 3 days before a trial ends (sent from the `trial_will_end` event), and password resets.
- `MONTHLY_PRICE_CENTS`, `YEARLY_PRICE_CENTS`, `TRIAL_DAYS` (optional, defaults 799 / 4999 / 7). Existing subscribers keep their price; a new price applies to new checkouts only.
- `SESSION_SECRET` (optional): a long random string that signs the sign-in cookie. Without it a random key is made and kept in the `users` Blobs store.
- `GOOGLE_CLIENT_ID` (optional): shows "Continue with Google". Create a Web client in Google Cloud and add your site address as an authorised JavaScript origin.
- `ADMIN_EMAILS` (for the dashboard): the email(s) of the owner account(s), comma-separated. Those accounts can open `/admin.html` and have Premium for good without a subscription.

In Stripe, also:

- Settings > Billing > Customer portal: the site makes its own set-up (switch monthly/yearly, cancel at the end of the period, update card, receipts), so nothing to tick here. The account page's "Manage or cancel" button opens it.
- Settings > Billing > Subscriptions and emails: turn on the emails for upcoming renewals, failed payments and receipts, and the free-trial reminder. Smart retries handle failed cards.

Accounts live in the Netlify Blobs store `users` (scrypt password hashes, nothing in plain text). Limits: 5 sign-ups per connection per day, 40 sign-in tries per hour, and an account locks for 15 minutes after 10 wrong passwords. Changing or resetting a password signs out every other device. Deleting an account cancels its subscription first.

Functions: `signup`, `signin`, `logout`, `me`, `account` (change password, delete account), `reset`, `google`, `subscribe` (Stripe Checkout, subscription with trial), `welcome` (confirms the checkout and unlocks), `portal` (Stripe billing page), `stripe-webhook`.

## Picks game (free accounts)

`/api/picks` (GET games and your picks, POST a pick). Players need an account, free or Premium (the points on offer give the model's chances away, and free accounts see those anyway); records are kept per account in the Netlify Blobs store `picks`. A right pick earns `10 / chance` points (bookmaker odds when available, otherwise the model), between 11 and 200. 5 picks a day. Points are a score only; there is no unlock. `settle-picks` runs every 3 hours and pays out from the latest results; unsettled picks are voided after 6 days. Settings are at the top of `netlify/lib/picks.mjs`.

## Owner dashboard

`/admin.html` (with `/api/admin`) shows accounts made, new sign-ups per day, paying subscribers, free trials, cancellations, failing cards, trial-to-paid rate, money taken (Stripe charges less refunds, before Stripe's fees and VAT), monthly recurring revenue, the latest payments and subscriptions, and a searchable list of everyone who signed up (email, date, Google or email, current plan) with a CSV download, for the last 7, 30 or 90 days or all time. Only signed-in accounts listed in `ADMIN_EMAILS` can load it; everyone else gets a sign-in or "not your dashboard" screen. Accounts come from the `users` Blobs store; subscriptions and payments from Stripe (the restricted key needs Read on Charges and Subscriptions), falling back to the site's saved subscription records if Stripe can't be read. Emails are shown in full (the page is owner-only and never cached). The page refreshes every 2 minutes while open, and the account page shows an "Open dashboard" button to admins.
