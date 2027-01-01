// Horse racing (UK & Ireland) from The Racing API's free plan: today's/tomorrow's racecards and today's results.
// Each runner gets a score from official rating, recent form and time off; scores become win chances (softmax).
// Once enough results are stored, the weights are re-learned from them (conditional logit).
import { get, r3 } from './util.mjs';
export const DEFAULT_W = [0.9, 1.2, -0.25, -0.35];
const FEAT = ['Official rating vs field (per 10 lb)', 'Recent form', 'Long break (90+ days)', 'No form shown'];

function auth() { const u = process.env.RACING_API_USERNAME, p = process.env.RACING_API_PASSWORD; return u && p ? 'Basic ' + Buffer.from(`${u}:${p}`).toString('base64') : null; }
export const connected = () => !!auth();
const api = (path) => get('https://api.theracingapi.com' + path, { type: 'json', timeout: 15000, headers: { Authorization: auth() } });

const posScore = (c) => ({ 1: 1, 2: 0.6, 3: 0.4, 4: 0.25, 5: 0.1, 6: 0.1, 7: 0.05, 8: 0.05, 9: 0.05, 0: 0 })[c] ?? (/[PFURBS]/.test(c) ? -0.2 : null);
export function features(race) {
  const rs = race.runners || []; const ors = rs.map((r) => parseFloat(r.ofr)).filter((x) => x > 0); const mean = ors.length ? ors.reduce((a, b) => a + b, 0) / ors.length : 0;
  return rs.map((r) => { const or = parseFloat(r.ofr); const form = String(r.form || '').replace(/[^0-9PFURBS]/gi, '').toUpperCase().slice(-3).split('').map(posScore).filter((x) => x != null);
    const f = form.length ? form.reduce((a, b) => a + b, 0) / form.length : 0; const days = parseInt(r.last_run, 10);
    return { h: r.horse, id: r.horse_id, no: r.number, j: r.jockey, tr: r.trainer, form: r.form || '', x: [or > 0 && ors.length > 1 ? (or - mean) / 10 : 0, f, days > 90 ? 1 : 0, form.length ? 0 : 1] }; });
}
export function probs(xs, w) { const s = xs.map((x) => Math.exp(x.reduce((a, v, i) => a + v * w[i], 0))); const t = s.reduce((a, b) => a + b, 0); return s.map((v) => v / t); }

// Conditional-logit fit by gradient ascent, starting from the defaults, with a little shrinkage towards them.
export function learn(races) {
  const R = races.filter((r) => r.win != null && r.runners.length > 1); if (R.length < 150) return null;
  let w = DEFAULT_W.slice();
  for (let it = 0; it < 300; it++) { const g = w.map((v, i) => -0.5 * (v - DEFAULT_W[i]));
    for (const r of R) { const xs = r.runners.map((u) => u.x); const p = probs(xs, w); const wi = r.runners.findIndex((u) => u.id === r.win); if (wi < 0) continue;
      for (let i = 0; i < w.length; i++) { let e = 0; for (let k = 0; k < xs.length; k++) e += p[k] * xs[k][i]; g[i] += xs[wi][i] - e; } }
    w = w.map((v, i) => v + 0.5 * g[i] / R.length); }
  return w.map((v) => Math.round(v * 1000) / 1000);
}

export async function refreshRacing(log, now) {
  const races = log.races || {}; const errors = [];
  for (const day of ['today', 'tomorrow']) for (const reg of ['gb', 'ire']) {
    try { const j = await api(`/v1/racecards/free?day=${day}&region_codes=${reg}`);
      for (const rc of j.racecards || []) { const old = races[rc.race_id]; const runners = features(rc);
        if (old) for (const u of runners) { const o = old.runners.find((v) => v.id === u.id); if (o?.p != null) u.p = o.p; } // keep the chances shown before the race
        races[rc.race_id] = { id: rc.race_id, date: rc.date, off: rc.off_time, dt: rc.off_dt, course: rc.course, region: rc.region, name: rc.race_name, dist: rc.distance_f, type: rc.type, cls: rc.race_class, going: rc.going, runners, win: old?.win ?? null, status: rc.race_status || '' }; }
    } catch (e) { errors.push(String(e.message || e)); }
    await new Promise((r) => setTimeout(r, 1100)); // free plan: 1 request per second
  }
  for (const reg of ['gb', 'ire']) {
    try { const j = await api(`/v1/results/today/free?region=${reg}&limit=100`);
      for (const rs of j.results || []) { const race = races[rs.race_id]; if (!race) continue; const w = (rs.runners || []).find((u) => String(u.position) === '1'); if (w) race.win = w.horse_id; }
    } catch (e) { errors.push(String(e.message || e)); }
    await new Promise((r) => setTimeout(r, 1100));
  }
  const cutoff = new Date(now - 150 * 864e5).toISOString().slice(0, 10);
  for (const k of Object.keys(races)) if (races[k].date < cutoff) delete races[k];
  const all = Object.values(races); const learned = learn(all); const w = learned || DEFAULT_W;
  // track record uses the probabilities that were shown before each race (stored at prediction time)
  for (const r of all) { if (!r.shown && r.win == null) { const p = probs(r.runners.map((u) => u.x), w); r.runners.forEach((u, i) => (u.p = r3(p[i]))); } if (r.win != null && !r.shown) r.shown = true; }
  return { races, w, learned: !!learned, errors };
}

export function racingSection(state, now) {
  const all = Object.values(state.races || {}); const today = new Date(now).toISOString().slice(0, 10);
  const graded = all.filter((r) => r.win != null && r.runners.some((u) => u.p != null));
  let hit = 0, top3 = 0, pw = 0, base = 0;
  for (const r of graded) { const s = r.runners.slice().sort((a, b) => (b.p || 0) - (a.p || 0)); if (s[0].id === r.win) hit++; if (s.slice(0, 3).some((u) => u.id === r.win)) top3++; const w = r.runners.find((u) => u.id === r.win); pw += w?.p || 0; base += 1 / r.runners.length; }
  const n = graded.length;
  const upcoming = all.filter((r) => r.date >= today && r.win == null).sort((a, b) => (a.date + (a.dt || a.off)).localeCompare(b.date + (b.dt || b.off)))
    .map((r) => ({ date: r.date, off: r.off, dt: r.dt, course: r.course, region: r.region, name: r.name, dist: r.dist, type: r.type, cls: r.cls, going: r.going,
      runners: r.runners.map((u) => ({ h: u.h, no: u.no, j: u.j, tr: u.tr, form: u.form, p: u.p })).sort((a, b) => (b.p || 0) - (a.p || 0)) }));
  const recent = graded.sort((a, b) => (b.date + (b.dt || b.off)).localeCompare(a.date + (a.dt || a.off))).slice(0, 24).map((r) => { const s = r.runners.slice().sort((a, b) => (b.p || 0) - (a.p || 0)); const w = r.runners.find((u) => u.id === r.win); return { date: r.date, off: r.off, course: r.course, pick: s[0].h, pickP: s[0].p, winner: w?.h || '?', winP: w?.p ?? null, ok: s[0].id === r.win }; });
  return { sport: 'racing', name: 'Horse racing', connected: true, updated: new Date(now).toISOString(), weights: state.w, features: FEAT, learned: state.learned,
    track: { n, hit: n ? r3(hit / n) : null, top3: n ? r3(top3 / n) : null, pWin: n ? r3(pw / n) : null, base: n ? r3(base / n) : null }, upcoming, recent };
}
