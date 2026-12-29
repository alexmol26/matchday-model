# Short clips for TikTok, Reels and Shorts

`make_clip.py` turns the model's real numbers into 13-second vertical videos (1080x1920), with a cover image and a ready caption. Needs Python 3 with Pillow, and ffmpeg.

- `python3 make_clip.py pick --date 2026-12-19` : the model's pick of the day. By default the most confident call that day in the featured football leagues (a draw is never chosen). `--match Arsenal` picks a named game; `--sport nfl` (or nba, nhl, rugby, any) changes the sport.
- `python3 make_clip.py week --date 2026-12-15` : the model's 8 most confident football calls in the 7 days before the date, with the real scores, misses included.
- `--data file.json` uses a saved copy of `/api/site` taken while signed in as a member (fresher than the bundled snapshot). Default: `netlify/lib/snapshot.json`.
- Files go to `tools/clips/out/` (or `--out DIR`). The video has a silent sound track: add a sound in TikTok from its Commercial Music Library.
- `SF_URL=example.ie` changes the web address on the end card.

Rules built in: chances only, never odds or bookmaker names; no "bet", "lock" or "guaranteed"; the end card shows the honest hit rate for that sport and 18+ / safer-gambling lines. Fonts: Barlow (SIL Open Font License, in `fonts/`).
