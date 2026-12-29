#!/usr/bin/env python3
"""Sixty Forty short vertical clips (1080x1920, 30fps) made from the model's real numbers.

  python3 make_clip.py pick  [--date YYYY-MM-DD] [--sport football] [--match TEAM] [--data FILE] [--out DIR]
  python3 make_clip.py week  [--date YYYY-MM-DD] [--sport football] [--data FILE] [--out DIR]

pick: "the model's pick of the day": the most confident call on that date in the featured
      competitions (or the game named with --match), its chance, the three-way split and the predicted score.
week: "last week's calls": the model's most confident calls in the 7 days before --date, with the
      real results, misses included.

Data: a saved copy of the site's /api/site answer while signed in as a member, or
netlify/lib/snapshot.json (the default). Each run writes an .mp4, a cover .png and a caption .txt.
Nothing here invents numbers: every figure on screen comes from the data file.
"""
import argparse, datetime as dt, json, math, os, subprocess, sys
from functools import lru_cache
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
W, H, FPS = 1080, 1920, 30
YEL = (255, 212, 0); WHT = (250, 250, 250); BLK = (11, 11, 11); GRY = (150, 150, 150)
CARD = (24, 24, 24); EDGE = (52, 52, 52); GOOD = (70, 200, 110); BAD = (235, 80, 70)
URL = os.environ.get("SF_URL", "sixtyforty.ie")
# Featured competitions, in the order they are preferred when two calls are equally confident.
FEATURED = ["E0", "SP1", "I1", "D1", "F1", "SC0", "NFL", "URC", "PREM", "TOP14", "E1", "P1", "N1", "NBA", "NHL"]
SPORT_WORD = {"football": "football", "nfl": "NFL", "nba": "NBA", "nhl": "NHL", "rugby": "rugby"}

# ---------------- data ----------------
def load(path):
    d = json.load(open(path))
    return d.get("sections", d)

def all_leagues(secs):
    for sk, s in secs.items():
        for l in s.get("leagues") or []:
            yield sk, s, l

def fav(p):
    """index and chance of the most likely result (0 home, 1 draw, 2 away)"""
    i = max(range(len(p)), key=lambda k: p[k]); return i, p[i]

def pick_game(secs, day, match=None, sport="football"):
    rows = []
    for sk, s, l in all_leagues(secs):
        if sport != "any" and sk != sport and not match: continue
        for f in l.get("fixtures") or []:
            if match:
                if match.lower() not in (f["h"] + " " + f["a"]).lower(): continue
            elif f["date"] != day or l["code"] not in FEATURED: continue
            i, c = fav(f["p"])
            if i == 1 and not match: continue  # a draw as "pick of the day" makes a poor clip
            rows.append((c, -FEATURED.index(l["code"]) if l["code"] in FEATURED else -99, sk, s, l, f))
    if not rows: return None
    rows.sort(key=lambda r: (r[0], r[1]), reverse=True)
    return rows[0][2:]

def week_calls(secs, day, n=8, sport="football"):
    end = dt.date.fromisoformat(day); start = end - dt.timedelta(days=7)
    rows = []
    for sk, s, l in all_leagues(secs):
        if l["code"] not in FEATURED or (sport != "any" and sk != sport): continue
        for r in l.get("recent") or []:
            d = dt.date.fromisoformat(r["date"])
            if not (start <= d < end) or not r.get("s"): continue
            i, c = fav(r["p"]); a, b = r["s"]
            won = 0 if a > b else 2 if b > a else 1
            rows.append(dict(c=c, i=i, ok=(i == won), sk=sk, l=l, r=r))
    rows.sort(key=lambda x: x["c"], reverse=True)
    return rows[:n], start, end

def outcome_name(f, i, sk):
    if i == 1: return "Draw"
    return (f["h"] if i == 0 else f["a"]) + " win"

def track_line(secs, sk):
    t = secs[sk].get("track") or {}
    if not t.get("n") or t.get("hit") is None: return None
    return round(t["hit"] * 100), t["n"]

# ---------------- drawing helpers ----------------
@lru_cache(None)
def F(name, size): return ImageFont.truetype(os.path.join(HERE, "fonts", name + ".ttf"), int(size))
XB, CB, CS, BM, BS, BB = "BarlowCondensed-ExtraBold", "BarlowCondensed-Bold", "BarlowCondensed-SemiBold", "Barlow-Medium", "Barlow-SemiBold", "Barlow-Bold"
def clamp(x, a=0.0, b=1.0): return max(a, min(b, x))
def lin(t, a, b): return clamp((t - a) / (b - a)) if b != a else float(t >= a)
def eo(x): x = clamp(x); return 1 - (1 - x) ** 3
def back(x, s=1.6): x = clamp(x) - 1; return x * x * ((s + 1) * x + s) + 1

def fit(txt, font, size, maxw):
    while size > 20 and F(font, size).getlength(txt) > maxw: size -= 2
    return size

def text(d, xy, txt, font, size, fill, anchor="mm", alpha=1.0):
    if alpha <= 0: return
    if alpha < 1: fill = tuple(int(c * alpha + 11 * (1 - alpha)) for c in fill[:3])
    d.text(xy, txt, font=F(font, size), fill=fill, anchor=anchor)

def layer(frame_fn, t):
    im = Image.new("RGB", (W, H), BLK); d = ImageDraw.Draw(im); frame_fn(im, d, t); return im

def pie(d, cx, cy, r, frac, col=YEL, rest=WHT):
    d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=rest)
    if frac > 0.001: d.pieslice((cx - r, cy - r, cx + r, cy + r), -90, -90 + 360 * frac, fill=col)
    d.ellipse((cx - r * .18, cy - r * .18, cx + r * .18, cy + r * .18), fill=BLK)

def logo(d, cx, cy, s):
    """the pie logo: 60% yellow, 40% white"""
    pie(d, cx, cy, s, 0.6)

def chrome(d, t, dur, legal=True):
    """things on every frame: brand, 18+ line, a thin progress bar"""
    logo(d, 112, 150, 30)
    text(d, (158, 150), "sixty/forty", XB, 46, WHT, "lm")
    text(d, (W - 80, 150), "18+", CB, 40, YEL, "rm")
    if legal: text(d, (80, 1530), "A forecast, not a guarantee. 18+ only. gamblingcare.ie", BM, 30, GRY, "lm")
    d.rectangle((0, 0, int(W * clamp(t / dur)), 8), fill=YEL)

def end_card(d, t, t0, secs, sk):
    a = eo(lin(t, t0, t0 + .5))
    if a <= 0: return False
    d.rectangle((0, 0, W, H), fill=BLK)
    logo(d, W // 2, 560 - int(40 * (1 - a)), 120)
    text(d, (W // 2, 780), "sixty/forty", XB, 120, WHT, alpha=a)
    tl = track_line(secs, sk)
    if tl:
        text(d, (W // 2, 930), f"Our {SPORT_WORD.get(sk, sk)} model called the result right in", BM, 38, GRY, alpha=a)
        text(d, (W // 2, 990), f"{tl[0]} of every 100 games we tested ({tl[1]:,} games)", BS, 38, WHT, alpha=a)
    b = eo(lin(t, t0 + .5, t0 + 1.0))
    d.rounded_rectangle((170, 1110, W - 170, 1230), 60, fill=YEL if b > 0 else BLK)
    text(d, (W // 2, 1170), "Every game, every day", XB, 62, BLK, alpha=1) if b > 0 else None
    text(d, (W // 2, 1300), f"{URL}  ·  7 days free", CB, 58, YEL, alpha=b)
    text(d, (W // 2, 1440), "18+ only. Please gamble responsibly.", BM, 32, GRY, alpha=b)
    text(d, (W // 2, 1485), "Free help: gamblingcare.ie · 1800 459 459", BM, 32, GRY, alpha=b)
    return True

def nice_date(day):
    return dt.date.fromisoformat(day).strftime("%a %-d %b").upper()

# ---------------- pick of the day ----------------
def pick_clip(secs, sk, s, l, f):
    i, c = fav(f["p"]); pct = round(c * 100)
    three = len(f["p"]) == 3 and f["p"][1] > 0
    DUR = 13.0; END = 9.6

    def frame(im, d, t):
        if end_card(d, t, END, secs, sk): chrome(d, t, DUR, False); return
        # scene 1: title
        a = back(lin(t, 0.1, 0.7))
        text(d, (W // 2, 330), "THE MODEL'S", XB, 96, WHT, alpha=clamp(a))
        text(d, (W // 2, 430), "PICK OF THE DAY", XB, int(118 * (0.7 + 0.3 * clamp(a))), YEL)
        text(d, (W // 2, 525), f"{l['name'].upper()}  ·  {nice_date(f['date'])}" + (f"  ·  {f['time']}" if f.get("time") else ""), CB, 44, GRY, alpha=eo(lin(t, .5, 1)))
        # scene 2: the game
        b = eo(lin(t, 1.0, 1.6))
        if b > 0:
            y0 = 600 + int(60 * (1 - b))
            d.rounded_rectangle((70, y0, W - 70, y0 + 330), 36, fill=CARD, outline=EDGE, width=3)
            hs = fit(f["h"], XB, 92, W - 220); as_ = fit(f["a"], XB, 92, W - 220)
            text(d, (W // 2, y0 + 80), f["h"], XB, hs, YEL if i == 0 else WHT, alpha=b)
            text(d, (W // 2, y0 + 165), "v", CB, 50, GRY, alpha=b)
            text(d, (W // 2, y0 + 250), f["a"], XB, as_, YEL if i == 2 else WHT, alpha=b)
        # pie fills to the chance, number counts up
        g = eo(lin(t, 2.0, 3.6))
        if t >= 1.8:
            pie(d, 300, 1170, 150, c * g)
            text(d, (520, 1110), f"{round(pct * g)}%", XB, 150, YEL, "lm")
            text(d, (526, 1225), outcome_name(f, i, sk).upper(), CB, fit(outcome_name(f, i, sk).upper(), CB, 50, 470), WHT, "lm")
            text(d, (526, 1275), "the model's chance", BM, 32, GRY, "lm")
        # scene 3: split + predicted score
        h = eo(lin(t, 4.4, 5.0))
        if h > 0:
            y = 1380
            labels = [("Home", f["p"][0]), ("Draw", f["p"][1]), ("Away", f["p"][2])] if three else [(f["h"].split()[-1], f["p"][0]), (f["a"].split()[-1], f["p"][2])]
            bw = (W - 160 - 20 * (len(labels) - 1)) / len(labels)
            for k, (lab, p) in enumerate(labels):
                x0 = 80 + k * (bw + 20)
                d.rounded_rectangle((x0, y, x0 + bw, y + 22), 11, fill=EDGE)
                d.rounded_rectangle((x0, y, x0 + max(22, bw * p * h), y + 22), 11, fill=YEL if p == c else WHT)
                text(d, (x0, y + 60), f"{lab} {round(p * 100)}%", CB, 40, WHT if p == c else GRY, "lm")
        k = eo(lin(t, 6.3, 6.9))
        if k > 0 and f.get("score"):
            d.rectangle((0, 1020, W, 1340), fill=BLK)
            text(d, (W // 2, 1080), "PREDICTED SCORE", CB, 48, GRY, alpha=k)
            text(d, (W // 2, 1200), f"{f['score'][0]} – {f['score'][1]}", XB, 190, YEL, alpha=k)
            extra = (f"Expected goals {f['xg'][0]:.1f} – {f['xg'][1]:.1f}" if f.get("xg") else
                     f"Predicted margin {abs(f['margin']):.1f} pts" if f.get("margin") is not None else "")
            text(d, (W // 2, 1310), extra, BM, 38, WHT, alpha=k)
        chrome(d, t, DUR)

    cap = caption_pick(secs, sk, l, f, i, pct)
    return frame, DUR, 3.0, cap

def caption_pick(secs, sk, l, f, i, pct):
    tl = track_line(secs, sk)
    lines = [f"The model's pick of the day: {outcome_name(f, i, sk)} ({pct}% chance) in {f['h']} v {f['a']}, {l['name']}.",
             f"Predicted score {f['score'][0]}-{f['score'][1]}." if f.get("score") else "",
             f"Our {SPORT_WORD.get(sk, sk)} model has called {tl[0]} in every 100 results right ({tl[1]:,} games tested). That means it misses too." if tl else "",
             f"Every game, every day: {URL} (link in bio). 7 days free.",
             "18+ only. A forecast, not a guarantee. Free help: gamblingcare.ie",
             "#" + l["name"].replace(" ", "").replace(".", "") + " #footballstats #datascience #matchpreview" if sk == "football" else "#" + l["code"] + " #sportsstats #datascience"]
    return "\n".join(x for x in lines if x)

# ---------------- last week ----------------
def week_clip(secs, rows, start, end):
    DUR = 14.0; END = 10.6
    hits = sum(r["ok"] for r in rows)

    def frame(im, d, t):
        if end_card(d, t, END, secs, rows[0]["sk"] if rows else "football"): chrome(d, t, DUR, False); return
        a = back(lin(t, .1, .7))
        text(d, (W // 2, 280), "LAST WEEK'S CALLS", XB, int(110 * (0.7 + .3 * clamp(a))), YEL)
        text(d, (W // 2, 365), f"The model's {len(rows)} most confident calls, {start.strftime('%-d %b')} – {(end - dt.timedelta(days=1)).strftime('%-d %b')}", BM, 36, WHT, alpha=eo(lin(t, .5, 1)))
        text(d, (W // 2, 412), "Misses included.", BS, 36, GRY, alpha=eo(lin(t, .5, 1)))
        y = 470
        for k, r in enumerate(rows):
            g = eo(lin(t, 1.2 + k * .55, 1.6 + k * .55))
            if g <= 0: continue
            x = 70 + int(60 * (1 - g)); rr = r["r"]
            d.rounded_rectangle((x, y, x + W - 140, y + 96), 24, fill=CARD, outline=EDGE, width=2)
            pick = "Draw" if r["i"] == 1 else (rr["h"] if r["i"] == 0 else rr["a"])
            title = f"{rr['h']} {rr['s'][0]}–{rr['s'][1]} {rr['a']}"
            text(d, (x + 30, y + 32), title, CB, fit(title, CB, 44, W - 330), WHT, "lm")
            text(d, (x + 30, y + 72), f"Model: {pick} {round(r['c'] * 100)}%  ·  {r['l']['name']}", BM, 28, GRY, "lm")
            col = GOOD if r["ok"] else BAD
            cx, cy = x + W - 210, y + 48
            d.ellipse((cx - 32, cy - 32, cx + 32, cy + 32), fill=col)
            if r["ok"]: d.line((cx - 15, cy + 1, cx - 4, cy + 13, cx + 17, cy - 12), fill=BLK, width=9, joint="curve")
            else: d.line((cx - 13, cy - 13, cx + 13, cy + 13), fill=BLK, width=9); d.line((cx - 13, cy + 13, cx + 13, cy - 13), fill=BLK, width=9)
            y += 106
        s = eo(lin(t, 1.6 + len(rows) * .55, 2.1 + len(rows) * .55))
        if s > 0:
            text(d, (W // 2, 470 + 106 * len(rows) + 60), f"{hits} of {len(rows)} right", XB, 96, YEL, alpha=s)
        chrome(d, t, DUR)

    cap = "\n".join([f"Last week's {len(rows)} most confident calls from the model: {hits} right, {len(rows) - hits} wrong. We show the misses too.",
                     f"Full track record, free to check: {URL} (link in bio).",
                     "18+ only. A forecast, not a guarantee. Free help: gamblingcare.ie",
                     "#footballstats #sportsstats #datascience"])
    return frame, DUR, END - 0.6, cap

# ---------------- output ----------------
def render(frame, dur, cover_t, cap, base):
    os.makedirs(os.path.dirname(base) or ".", exist_ok=True)
    layer(frame, cover_t).save(base + "-cover.png")
    open(base + "-caption.txt", "w").write(cap + "\n")
    n = int(dur * FPS)
    p = subprocess.Popen(["ffmpeg", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
                          "-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo", "-shortest",
                          "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k",
                          "-movflags", "+faststart", base + ".mp4"], stdin=subprocess.PIPE)
    for k in range(n): p.stdin.write(layer(frame, k / FPS).tobytes())
    p.stdin.close(); p.wait()
    if p.returncode: sys.exit("ffmpeg failed")
    print("wrote", base + ".mp4", base + "-cover.png", base + "-caption.txt")

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("kind", choices=["pick", "week"])
    ap.add_argument("--date", default=dt.date.today().isoformat())
    ap.add_argument("--sport", default="football", help="football, nfl, nba, nhl, rugby or any")
    ap.add_argument("--match"); ap.add_argument("--data", default=os.path.join(ROOT, "netlify", "lib", "snapshot.json"))
    ap.add_argument("--out", default=os.path.join(HERE, "out"))
    a = ap.parse_args(); secs = load(a.data)
    if a.kind == "pick":
        g = pick_game(secs, a.date, a.match, a.sport)
        if not g: sys.exit(f"No featured game on {a.date}. Try another --date or name a team with --match.")
        sk, s, l, f = g
        render(*pick_clip(secs, sk, s, l, f), os.path.join(a.out, f"pick-{f['date']}"))
    else:
        rows, start, end = week_calls(secs, a.date, sport=a.sport)
        if len(rows) < 4: sys.exit("Not enough results in the week before --date.")
        render(*week_clip(secs, rows, start, end), os.path.join(a.out, f"week-{a.date}"))

if __name__ == "__main__":
    main()
