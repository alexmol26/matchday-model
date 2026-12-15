# Matchday Model

Free sports predictions with an honest track record: football (18 European leagues), NFL, NBA, NHL, rugby union and UK & Irish horse racing. 18+.

## How it runs (Netlify, free plan)

- `public/` is the website. It reads `/api/site`; before the first refresh it falls back to `public/snapshot.json`.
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
