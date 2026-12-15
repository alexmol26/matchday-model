# Sixty Forty

Sports predictions with an honest track record, with free and Premium plans: football (18 European leagues), NFL, NBA, NHL, rugby union and UK & Irish horse racing. 18+.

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

## Memberships (Stripe): Free, Plus and Premium

- Free: next 5 Premier League games and next 2 games in each other sport, every track record.
- Plus (EUR 2.99/month): every game in every football league and every NFL, NBA, NHL and rugby game, with win chances, predicted score and "how we got this".
- Premium (EUR 4.99/month): everything, plus expected goals, over 2.5, both teams to score, margins, totals and horse racing.

Gating happens on the server (`netlify/lib/gate.mjs`), so locked predictions never reach the browser. Until `STRIPE_SECRET_KEY` is set, everything is open and the Join button says "Memberships open soon".

Environment variables (Netlify > Project configuration > Environment variables):

- `STRIPE_SECRET_KEY` (required for payments). Use a Stripe account separate from any other business. Products and monthly prices are created automatically on first sign-up (lookup keys `matchday-plus-monthly`, `matchday-premium-monthly`).
- `PLUS_PRICE_CENTS` / `PREMIUM_PRICE_CENTS` (optional, defaults 299 / 499). Only used when a price is first created; to change a live price, set `STRIPE_PLUS_PRICE_ID` / `STRIPE_PRICE_ID` to a new Stripe price.
- `SESSION_SECRET` (optional, recommended): a long random string that signs the sign-in cookie.
- `RESEND_API_KEY` and `MAIL_FROM` (optional): "email me a sign-in link" for members on a new device.

In Stripe, turn on the customer portal (Settings > Billing > Customer portal) so members can cancel and update cards from "Manage billing".

Functions: `subscribe` (Stripe Checkout for either plan), `welcome` (confirms payment, sets the cookie), `upgrade` (Plus to Premium with proration), `me`, `portal`, `login`, `logout`. Plans are re-checked with Stripe every 6 hours, so a cancelled plan locks again on its own.

## Free picks game

`/api/picks` (GET games and your picks, POST a pick) and `/api/unlock` (spend tokens). Players are anonymous: a signed cookie per device, records in the Netlify Blobs store `picks`. A right pick earns `10 / chance` tokens (bookmaker odds when available, otherwise the model), between 11 and 200. 5 picks a day, 500 tokens unlocks one game's full Premium prediction. New players are limited to 3 per connection per day. `settle-picks` runs every 3 hours and pays out from the latest results; unsettled picks are voided after 6 days. Settings are at the top of `netlify/lib/picks.mjs`.
