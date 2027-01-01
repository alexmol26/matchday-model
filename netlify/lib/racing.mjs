// Horse racing (UK & Ireland) from The Racing API's free plan: today's/tomorrow's racecards and today's results.
// Each runner gets a score from official rating less the weight it carries, recent form and time off; scores become win chances (softmax).
// FV marks how the scores were worked out. Races scored an older way keep their track record but are not learned from.
// Once enough results are stored, the weights are re-learned from them (conditional logit).
import { get, r3 } from './util.mjs';
export const DEFAULT_W = [0.9, 1.2, -0.25, -0.35];
const FV = 2;
const FEAT = ['Official rating after weight carried, vs field (per 10 lb)', 'Recent form', 'Long break (90+ days)', 'No form shown'];

function auth() { const u = process.env.RACING_API_USERNAME, p = process.env.RACING_API_PASSWORD; return u && p ? 'Basic ' + Buffer.from(`${u}:${p}`).toString('base64') : null; }
export const connected = () => !!auth();
const api = (path) => get('https://api.theracingapi.com' + path, { type: 'json', timeout: 15000, headers: { Authorization: auth() } });

const posScore = (c) => ({ 1: 1, 2: 0.6, 3: 0.4, 4: 0.25, 5: 0.1, 6: 0.1, 7: 0.05, 8: 0.05, 9: 0.05, 0: 0 })[c] ?? (/[PFURBS]/.test(c) ? -0.2 : null);
// The racecard keeps non-runners (number 'NR') and reserves (number 'R1', 'R2'...) in the list. They get no chance.
const live = (r) => !/^N?R/i.test(String(r.number || ''));
// Extra racecard details shown on the page. Kept only until the race day is over, so the log stays small.
const detail = (r) => Object.fromEntries(Object.entries({ age: r.age, sex: r.sex, lbs: parseInt(r.lbs, 10) || null, draw: r.draw, hg: r.headgear, or: parseInt(r.ofr, 10) || null, days: /^\d+/.test(r.last_run || '') ? parseInt(r.last_run, 10) : null, own: r.owner, sire: r.sire, dam: r.dam })
  .filter(([, v]) => v != null && v !== '' && v !== '-'));
export function features(race) {
  const rs = (race.runners || []).filter(live); const ors = rs.map((r) => parseFloat(r.ofr)).filter((x) => x > 0); const mean = ors.length ? ors.reduce((a, b) => a + b, 0) / ors.length : 0;
  // In a handicap better horses carry more weight to cancel their higher rating, so a rating only counts after taking the weight off.
  const rated = rs.filter((r) => parseFloat(r.ofr) > 0), lbs = rated.map((r) => parseFloat(r.lbs)), wOk = lbs.length > 0 && lbs.every((x) => x > 0); const meanLb = wOk ? lbs.reduce((a, b) => a + b, 0) / lbs.length : 0;
  return rs.map((r) => { const or = parseFloat(r.ofr); const extra = wOk ? parseFloat(r.lbs) - meanLb : 0; const form = String(r.form || '').replace(/[^0-9PFURBS]/gi, '').toUpperCase().slice(-3).split('').map(posScore).filter((x) => x != null);
    const f = form.length ? form.reduce((a, b) => a + b, 0) / form.length : 0; const days = parseInt(r.last_run, 10);
    return { h: r.horse, id: r.horse_id, no: r.number, j: r.jockey, tr: r.trainer, form: r.form || '', d: detail(r), x: [or > 0 && ors.length > 1 ? (or - mean - extra) / 10 : 0, f, days > 90 ? 1 : 0, form.length ? 0 : 1] }; });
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
        races[rc.race_id] = { id: rc.race_id, fv: FV, date: rc.date, off: rc.off_time, dt: rc.off_dt, course: rc.course, region: rc.region, name: rc.race_name, dist: rc.distance_f, type: rc.type, cls: rc.race_class, going: rc.going, surf: rc.surface, prize: rc.prize, pattern: rc.pattern, age: rc.age_band, band: rc.rating_band, nr: (rc.runners || []).filter((r) => /^NR/i.test(String(r.number || ''))).map((r) => r.horse), runners, win: old?.win ?? null, status: rc.race_status || '' }; }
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
  const today = new Date(now).toISOString().slice(0, 10);
  for (const r of Object.values(races)) if (r.date < today) for (const u of r.runners) delete u.d;
  const all = Object.values(races); const learned = learn(all.filter((r) => r.fv === FV)); const w = learned || DEFAULT_W;
  // track record uses the probabilities that were shown before each race (stored at prediction time)
  for (const r of all) { if (!r.shown && r.win == null) { const p = probs(r.runners.map((u) => u.x), w); r.runners.forEach((u, i) => (u.p = r3(p[i]))); } if (r.win != null && !r.shown) r.shown = true; }
  return { races, w, learned: !!learned, errors };
}

// Plain facts worth knowing about a race, worked out from the day's racecards. `c` counts jockey rides per meeting and trainer runners per day.
export function notes(r, c) {
  const rs = r.runners, out = []; if (rs.length < 2) return out;
  const s = rs.slice().sort((a, b) => (b.p || 0) - (a.p || 0)); const gap = (s[0].p || 0) - (s[1].p || 0);
  out.push(gap >= 0.15 ? `${s[0].h} stands out: ${Math.round(gap * 100)} points clear of ${s[1].h} in our chances.` : gap < 0.03 ? `Very open: almost nothing between ${s[0].h} and ${s[1].h} in our chances.` : `${s[1].h} is the main danger to ${s[0].h} in our chances.`);
  const o = rs.filter((u) => u.d?.or).sort((a, b) => b.d.or - a.d.or);
  if (!r.band && o.length > 1 && o[0].d.or > o[1].d.or) out.push(`${o[0].h} has the highest official rating (${o[0].d.or}), ${o[0].d.or - o[1].d.or} lb above the next best.`);
  const last = (u) => String(u.form).replace(/[^0-9PFURBS]/gi, '').slice(-1);
  const won = rs.filter((u) => last(u) === '1').map((u) => u.h);
  if (won.length) out.push(won.length <= 3 ? `Won last time out: ${won.join(', ')}.` : `${won.length} of the ${rs.length} runners won last time out.`);
  const back = rs.filter((u) => u.d?.days > 90).sort((a, b) => b.d.days - a.d.days);
  if (back.length) out.push(back.length <= 2 ? `Back from a break: ${back.map((u) => `${u.h} (${u.d.days} days)`).join(', ')}.` : `${back.length} runners are back after 90 days or more off. The longest is ${back[0].h} (${back[0].d.days} days).`);
  const one = rs.filter((u) => u.tr && c.tr[r.date + '|' + u.tr] === 1).map((u) => u.h);
  if (one.length && one.length <= 3) out.push(`Trainer's only UK or Irish runner that day: ${one.join(', ')}.`);
  const busy = rs.filter((u) => c.j[r.date + '|' + r.course + '|' + rider(u.j)] >= 5)[0];
  if (busy) out.push(`${rider(busy.j)} rides ${busy.h}, one of ${c.j[r.date + '|' + r.course + '|' + rider(busy.j)]} rides at the meeting.`);
  return out;
}
const rider = (j) => String(j || '').replace(/\s*\(\d+\)\s*$/, '');
function counts(all) {
  const c = { j: {}, tr: {} };
  for (const r of all) for (const u of r.runners) { const a = r.date + '|' + r.course + '|' + rider(u.j), b = r.date + '|' + u.tr; if (u.j) c.j[a] = (c.j[a] || 0) + 1; if (u.tr) c.tr[b] = (c.tr[b] || 0) + 1; }
  return c;
}

export function racingSection(state, now) {
  const all = Object.values(state.races || {}); const today = new Date(now).toISOString().slice(0, 10);
  const graded = all.filter((r) => r.win != null && r.runners.some((u) => u.p != null));
  let hit = 0, top3 = 0, pw = 0, base = 0;
  for (const r of graded) { const s = r.runners.slice().sort((a, b) => (b.p || 0) - (a.p || 0)); if (s[0].id === r.win) hit++; if (s.slice(0, 3).some((u) => u.id === r.win)) top3++; const w = r.runners.find((u) => u.id === r.win); pw += w?.p || 0; base += 1 / r.runners.length; }
  const n = graded.length; const c = counts(all.filter((r) => r.date >= today));
  const upcoming = all.filter((r) => r.date >= today && r.win == null).sort((a, b) => (a.date + (a.dt || a.off)).localeCompare(b.date + (b.dt || b.off)))
    .map((r) => ({ date: r.date, off: r.off, dt: r.dt, course: r.course, region: r.region, name: r.name, dist: r.dist, type: r.type, cls: r.cls, going: r.going, surf: r.surf, prize: r.prize, pattern: r.pattern, age: r.age, band: r.band, nr: r.nr, notes: notes(r, c),
      runners: r.runners.map((u) => ({ h: u.h, no: u.no, j: u.j, tr: u.tr, form: u.form, p: u.p, ...u.d })).sort((a, b) => (b.p || 0) - (a.p || 0)) }));
  const recent = graded.sort((a, b) => (b.date + (b.dt || b.off)).localeCompare(a.date + (a.dt || a.off))).slice(0, 24).map((r) => { const s = r.runners.slice().sort((a, b) => (b.p || 0) - (a.p || 0)); const w = r.runners.find((u) => u.id === r.win); return { date: r.date, off: r.off, course: r.course, pick: s[0].h, pickP: s[0].p, winner: w?.h || '?', winP: w?.p ?? null, ok: s[0].id === r.win }; });
  return { sport: 'racing', name: 'Horse racing', connected: true, updated: new Date(now).toISOString(), weights: state.w, features: FEAT, learned: state.learned,
    track: { n, hit: n ? r3(hit / n) : null, top3: n ? r3(top3 / n) : null, pWin: n ? r3(pw / n) : null, base: n ? r3(base / n) : null }, upcoming, recent };
}
