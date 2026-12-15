# Sixty Forty

Sports predictions with an honest track record, behind a free account, with one-time lifetime access for everything: football (18 European leagues), NFL, NBA, NHL, rugby union and UK & Irish horse racing. 18+.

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

## Accounts and lifetime access (Stripe, one payment)

- Signed out: nothing but the track record, the results carousel and the number of games waiting. No predictions are sent to the browser.
- Free account (email and password, or Google): next 5 Premier League games and next 2 games in each other sport, with win chance and predicted score, plus the picks game.
- Lifetime access (one payment, no subscription): every game in every sport, with expected goals, goal markets, margins, totals and horse racing.

Early bird: the first 500 buyers pay EUR 39.99, then the price moves to EUR 64.99 by itself. The count is real (one record per paid checkout, minus refunds) and is kept private: the site and its API show the prices, never how many have sold. Gating happens on the server (`netlify/lib/gate.mjs`). Until `STRIPE_SECRET_KEY` is set, any signed-in account sees everything and the buy button says lifetime access opens soon.

Environment variables (Netlify > Project configuration > Environment variables):

- `STRIPE_SECRET_KEY` (required for payments). Use a Stripe account separate from any other business, and check with Stripe that this use is allowed. No products need creating: each checkout sends its own one-time price.
- `STRIPE_WEBHOOK_SECRET` (strongly recommended). In Stripe > Developers > Webhooks add the endpoint `https://<your site>/api/stripe-webhook` with the events `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `charge.refunded` and `charge.dispute.created`, then copy its signing secret here. It grants access even if the buyer closes the tab, and removes access after a full refund or a dispute.
- `EARLY_BIRD_PLACES`, `EARLY_PRICE_CENTS`, `LATER_PRICE_CENTS` (optional, defaults 500 / 3999 / 6499).
- `SESSION_SECRET` (optional): a long random string that signs the sign-in cookie. Without it a random key is made and kept in the `users` Blobs store.
- `RESEND_API_KEY` and `MAIL_FROM` (optional): "forgot password" emails. Without them the reset link is hidden.
- `GOOGLE_CLIENT_ID` (optional): shows "Continue with Google". Create a Web client in Google Cloud and add your site address as an authorised JavaScript origin.

Accounts live in the Netlify Blobs store `users` (scrypt password hashes, nothing in plain text). Limits: 5 sign-ups per connection per day, 40 sign-in tries per hour, and an account locks for 15 minutes after 10 wrong passwords. Changing or resetting a password signs out every other device.

Functions: `signup`, `signin`, `logout`, `me`, `account` (change password, delete account), `reset`, `google`, `buy` (Stripe Checkout, one-time), `welcome` (confirms the payment and grants access), `stripe-webhook`.

## Free picks game

`/api/picks` (GET games and your picks, POST a pick) and `/api/unlock` (spend tokens). Players need a free account; records are kept per account in the Netlify Blobs store `picks`. A right pick earns `10 / chance` tokens (bookmaker odds when available, otherwise the model), between 11 and 200. 5 picks a day, 500 tokens unlocks one game's full prediction. `settle-picks` runs every 3 hours and pays out from the latest results; unsettled picks are voided after 6 days. Settings are at the top of `netlify/lib/picks.mjs`.
