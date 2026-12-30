// Polymarket: live win chances from its public market data (gamma-api.polymarket.com, no account or key needed).
// We read only the match-winner ("moneyline") markets, match them to our fixtures by team names and kick-off time,
// and use them two ways: as a second opinion on the Polymarket page, and, where a game has no bookmaker prices,
// as the market half of the prediction (the same market-plus-ratings mix that tested best for football and the NFL).
import { get, pool, r3 } from './util.mjs';

const API = 'https://gamma-api.polymarket.com';
// Our competition codes -> Polymarket's league keys (from GET /sports).
export const PM_LEAGUES = {
  football: { E0: 'epl', E1: 'elc', SP1: 'lal', D1: 'bun', I1: 'sea', F1: 'fl1', N1: 'ere', P1: 'por', SC0: 'scop', T1: 'tur', B1: 'bel1' },
  nfl: { NFL: 'nfl' }, nba: { NBA: 'nba' }, nhl: { NHL: 'nhl' },
  rugby: { URC: 'ruurc', PREM: 'ruprem', TOP14: 'rutopft', ERCC: 'rueuchamp' },
};
// A market needs at least this much money waiting to trade before we mix it into a prediction (US dollars).
export const MIN_LIQ = 5000;
// Market share of the final chance when a game has Polymarket prices but no bookmaker prices.
export const PM_W = { football: 0.75, nfl: 0.7, nba: 0.7, nhl: 0.7, rugby: 0.7 };

const arr = (s) => { try { return Array.isArray(s) ? s : JSON.parse(s || '[]'); } catch { return []; } };
const when = (m) => { const s = m.gameStartTime || m.events?.[0]?.startTime || m.endDate; const t = Date.parse(String(s || '').replace(' ', 'T').replace(/\+00$/, 'Z')); return isNaN(t) ? null : t; };

// Fetches every upcoming match-winner market for the leagues we cover. Returns [{key, sport, code, t, title, slug, teams: [{name, p}], draw, liq, vol}].
export async function fetchPolymarket(now = Date.now()) {
  const sports = await get(API + '/sports', { type: 'json', timeout: 10000 });
  const tag = {}; for (const s of sports || []) tag[s.sport] = s.primaryTagId || String(s.tags || '').split(',').pop();
  const jobs = []; for (const [sport, m] of Object.entries(PM_LEAGUES)) for (const [code, key] of Object.entries(m)) if (tag[key]) jobs.push({ sport, code, key, tag: tag[key] });
  const lo = new Date(now - 3 * 3600e3).toISOString(), hi = new Date(now + 15 * 864e5).toISOString();
  const res = await pool(jobs, 6, async (j) => ({ j, ms: await get(`${API}/markets?sports_market_types=moneyline&closed=false&limit=500&end_date_min=${lo}&end_date_max=${hi}&tag_id=${j.tag}`, { type: 'json', timeout: 12000 }) }));
  const games = new Map(); const errors = [];
  for (const r of res) { if (!r || r.error) { errors.push(r && r.error); continue; } addMarkets(games, r.j, r.ms, now); }
  return { updated: new Date(now).toISOString(), games: finish(games), errors: errors.filter(Boolean).slice(0, 5) };
}
export const finish = (games) => [...games.values()].filter((g) => g.teams.length === 2 && g.teams.every((x) => x.p >= 0 && x.p <= 1)).map((g) => ({ ...g, liq: g.liq === Infinity ? 0 : Math.round(g.liq), vol: Math.round(g.vol) }));


// Groups one league's markets into games (one entry per match).
export function addMarkets(games, j, ms, now) {
  for (const m of Array.isArray(ms) ? ms : []) {
    const t = when(m); if (!t || t < now - 3 * 3600e3) continue;
    const ev = m.events?.[0] || {}; const slug = ev.slug || m.slug; const title = ev.title || m.question || '';
    if (/ - /.test(title)) continue; // "More Markets", "Halftime Result" and the like
    const k = j.code + '|' + slug;
    const g = games.get(k) || { key: k, sport: j.sport, code: j.code, t, title, slug, teams: [], draw: null, liq: Infinity, vol: 0 };
    const out = arr(m.outcomes), pr = arr(m.outcomePrices).map(Number);
    const liq = Number(m.liquidityNum ?? m.liquidity) || 0; g.liq = Math.min(g.liq, liq); g.vol += Number(m.volumeNum ?? m.volume) || 0;
    if (out.length === 2 && !/^yes$/i.test(out[0])) { out.forEach((n, i) => g.teams.push({ name: n, p: pr[i] })); }
    else if (/^yes$/i.test(out[0]) && pr.length) {
      const name = m.groupItemTitle || ''; const p = pr[0];
      if (/^draw/i.test(name) || /end in a draw/i.test(m.question || '')) g.draw = p;
      else { const n = name || (m.question || '').replace(/^Will (the )?/i, '').replace(/ win.*$/i, ''); g.teams.push({ name: n, p }); }
    }
    games.set(k, g);
  }
}

// ---- matching Polymarket's team names to ours ----
const ALIAS = { wolves: 'wolverhampton', spurs: 'tottenham', psg: 'paris saint germain', 'man utd': 'manchester united', 'man united': 'manchester united', 'man city': 'manchester city', "nott'm forest": 'nottingham forest', inter: 'internazionale', 'sp lisbon': 'sporting', 'la clippers': 'clippers', 'la lakers': 'lakers' };
const STOP = new Set(['fc', 'afc', 'cf', 'sc', 'ac', 'as', 'ss', 'ssc', 'us', 'rc', 'cd', 'ud', 'sd', 'ca', 'fk', 'sk', 'bk', 'if', 'club', 'de', 'del', 'da', 'do', 'la', 'le', 'les', 'the', 'calcio', 'sv', 'vfb', 'vfl', 'tsg', 'bsc', 'and', 'rugby', 'hockey', 'team', 'cp', 'ec', 'sporting club']);
export function tokens(s) {
  let x = String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, ' and ').trim();
  if (ALIAS[x]) x = ALIAS[x];
  return x.replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter((w) => w && !STOP.has(w) && !/^\d+$/.test(w));
}
const tokMatch = (a, b) => a === b || (a.length >= 3 && b.startsWith(a)) || (b.length >= 3 && a.startsWith(b));
// 0..1: how well two team names agree (share of each name's words found in the other, averaged).
export function nameScore(x, y) {
  const A = tokens(x), B = tokens(y); if (!A.length || !B.length) return 0;
  const fa = A.filter((a) => B.some((b) => tokMatch(a, b))).length / A.length, fb = B.filter((b) => A.some((a) => tokMatch(a, b))).length / B.length;
  return fa && fb ? (fa + fb) / 2 : 0;
}
const kickT = (f) => { const t = Date.parse(f.date + 'T' + (f.time || '12:00') + ':00Z'); return isNaN(t) ? null : t; };

// Finds the Polymarket game for one of our fixtures. Returns {g, home, away, draw} with chances that add up to 1, or null.
export function matchFixture(f, games) {
  const t = kickT(f); if (t == null) return null;
  let best = null;
  for (const g of games) {
    if (Math.abs(g.t - t) > 30 * 3600e3) continue;
    const [x, y] = g.teams; const s1 = Math.min(nameScore(f.h, x.name), nameScore(f.a, y.name)), s2 = Math.min(nameScore(f.h, y.name), nameScore(f.a, x.name));
    const s = Math.max(s1, s2); if (s < 0.5) continue;
    // closest kick-off wins (the same two teams can meet twice in a few days), then the better name match
    const rank = Math.abs(g.t - t) / 3600e3 - 4 * s; if (best && best.rank <= rank) continue;
    const [H, A] = s1 >= s2 ? [x, y] : [y, x];
    best = { s, rank, g, H, A };
  }
  if (!best) return null;
  const { g, H, A } = best; const three = f.p && f.p[1] > 0 && g.draw != null;
  const raw = three ? [H.p, g.draw, A.p] : [H.p, 0, A.p]; const sum = raw.reduce((a, b) => a + b, 0); if (!(sum > 0.5)) return null;
  return { g, p: raw.map((v) => r3(v / sum)) };
}

// Adds Polymarket chances to every fixture we can match (f.pm), and mixes them into games with no bookmaker prices (f.pmb).
// The ratings-only chance is kept in f.p0 so the Polymarket page can compare like with like. Mutates and returns sections.
export function applyPolymarket(secs, poly) {
  if (!poly || !poly.games || !poly.games.length) return secs;
  for (const [sport, m] of Object.entries(PM_LEAGUES)) {
    const s = secs[sport]; if (!s || !s.leagues) continue;
    for (const l of s.leagues) {
      if (!m[l.code]) continue; const games = poly.games.filter((g) => g.code === l.code);
      if (!games.length) continue;
      l.fixtures = (l.fixtures || []).map((f) => {
        const hit = matchFixture(f, games); if (!hit) return f;
        const out = { ...f, pm: hit.p, pmLiq: hit.g.liq, pmVol: hit.g.vol };
        if (!f.mk && hit.g.liq >= MIN_LIQ) { const w = PM_W[sport] ?? 0.7; out.p0 = f.p; out.p = f.p.map((v, i) => r3(w * hit.p[i] + (1 - w) * v)); out.pmb = true; }
        return out;
      });
    }
  }
  return secs;
}
