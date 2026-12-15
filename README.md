# Matchday Model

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

## Premium subscription (Stripe)

Free visitors see every track record, Premier League win chances and the next two games in each other sport (`netlify/lib/gate.mjs`). Premium members see everything. The gating happens on the server, so locked predictions never reach a free visitor's browser. Until `STRIPE_SECRET_KEY` is set, everything is open and the Join button says "Premium opens soon".

Environment variables (Netlify > Project configuration > Environment variables):

- `STRIPE_SECRET_KEY` (required for payments). Use a Stripe account that is separate from any other business. The Premium product and a EUR 4.99 monthly price are created automatically on the first sign-up (lookup key `matchday-premium-monthly`).
- `PREMIUM_PRICE_CENTS` (optional, default 499). Only used when the price is first created; to change a live price, set `STRIPE_PRICE_ID` to a new price.
- `SESSION_SECRET` (optional, recommended): a long random string that signs the sign-in cookie.
- `RESEND_API_KEY` and `MAIL_FROM` (optional): turn on "email me a sign-in link" for members on a new device.

In Stripe, turn on the customer portal (Settings > Billing > Customer portal) so members can cancel and update cards from "Manage billing".

Functions: `subscribe` (Stripe Checkout), `welcome` (confirms payment, sets the cookie), `me`, `portal`, `login`, `logout`. Membership is re-checked with Stripe every 6 hours, so a cancelled plan locks again on its own.
