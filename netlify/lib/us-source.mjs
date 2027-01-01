// American football from nflverse (GitHub, includes bookmaker moneylines); basketball, ice hockey and rugby from ESPN scoreboards.
import { get, pool, DAY, iso } from './util.mjs';
import { parseInjuries } from './facts.mjs';

export async function loadNFL() {
  const csv = await get('https://raw.githubusercontent.com/nflverse/nfldata/master/data/games.csv', { timeout: 20000 });
  const L = csv.trim().split('\n'); const h = L[0].split(','); const ix = (n) => h.indexOf(n);
  const yr = new Date().getUTCFullYear(); const out = [];
  for (const line of L.slice(1)) { const r = line.split(','); const season = +r[ix('season')]; if (season < yr - 2) continue;
    const t = Date.parse(r[ix('gameday')] + 'T' + (r[ix('gametime')] || '18:00') + ':00-05:00'); const hs = r[ix('home_score')], as = r[ix('away_score')];
    const ml = (v) => { v = +v; if (!v) return null; return v > 0 ? 1 + v / 100 : 1 + 100 / -v; };
    out.push({ lg: 'NFL', t, h: TEAM[r[ix('home_team')]] || r[ix('home_team')], a: TEAM[r[ix('away_team')]] || r[ix('away_team')], hs: hs === '' ? null : +hs, as: as === '' ? null : +as, n: r[ix('location')] === 'Neutral' ? 1 : 0, oH: ml(r[ix('home_moneyline')]), oA: ml(r[ix('away_moneyline')]), round: r[ix('game_type')] === 'REG' ? `Week ${r[ix('week')]}` : r[ix('game_type')] });
  }
  return out;
}
const TEAM = { ARI: 'Arizona Cardinals', ATL: 'Atlanta Falcons', BAL: 'Baltimore Ravens', BUF: 'Buffalo Bills', CAR: 'Carolina Panthers', CHI: 'Chicago Bears', CIN: 'Cincinnati Bengals', CLE: 'Cleveland Browns', DAL: 'Dallas Cowboys', DEN: 'Denver Broncos', DET: 'Detroit Lions', GB: 'Green Bay Packers', HOU: 'Houston Texans', IND: 'Indianapolis Colts', JAX: 'Jacksonville Jaguars', KC: 'Kansas City Chiefs', LA: 'Los Angeles Rams', LAC: 'Los Angeles Chargers', LV: 'Las Vegas Raiders', MIA: 'Miami Dolphins', MIN: 'Minnesota Vikings', NE: 'New England Patriots', NO: 'New Orleans Saints', NYG: 'New York Giants', NYJ: 'New York Jets', PHI: 'Philadelphia Eagles', PIT: 'Pittsburgh Steelers', SEA: 'Seattle Seahawks', SF: 'San Francisco 49ers', TB: 'Tampa Bay Buccaneers', TEN: 'Tennessee Titans', WAS: 'Washington Commanders' };

export const ESPN = {
  NBA: { path: 'basketball/nba', name: 'NBA', sport: 'basketball', start: '10-15' },
  NHL: { path: 'hockey/nhl', name: 'NHL', sport: 'hockey', start: '10-01' },
  URC: { path: 'rugby/270557', name: 'United Rugby Championship', sport: 'rugby', start: '09-15' },
  PREM: { path: 'rugby/267979', name: 'Premiership Rugby', sport: 'rugby', start: '09-15' },
  TOP14: { path: 'rugby/270559', name: 'Top 14', sport: 'rugby', start: '08-25' },
  ERCC: { path: 'rugby/271937', name: 'Champions Cup', sport: 'rugby', start: '12-01' },
};
const seasonStart = (code, now) => { const [m, d] = ESPN[code].start.split('-').map(Number); const y = new Date(now).getUTCFullYear(); let t = Date.UTC(y, m - 1, d); if (t > now) t = Date.UTC(y - 1, m - 1, d); if (code === 'ERCC') t = Math.min(t, Date.UTC(new Date(t).getUTCFullYear(), 11, 1)); return t; };

function parseEvents(code, j) {
  const out = [];
  for (const e of j.events || []) { const c = e.competitions?.[0]; if (!c) continue; const h = c.competitors?.find((x) => x.homeAway === 'home'), a = c.competitors?.find((x) => x.homeAway === 'away'); if (!h || !a) continue;
    const st = c.status?.type?.state; const t = Date.parse(c.date || e.date);
    out.push({ id: e.id, lg: code, t, h: h.team?.displayName, a: a.team?.displayName, hs: st === 'post' ? +h.score : null, as: st === 'post' ? +a.score : null, n: c.neutralSite ? 1 : 0, st }); }
  return out;
}

// Keeps a per-league archive of days in the store; each run fetches the recent and coming days plus a slice of missing history.
export async function syncESPN(code, now, archive, { backfill = 25, ahead = 12 } = {}) {
  const days = archive.days || {}; const want = [];
  for (let t = now - 3 * DAY; t <= now + ahead * DAY; t += DAY) want.push(iso(t));
  const start = seasonStart(code, now); let n = 0;
  for (let t = now - 4 * DAY; t >= start && n < backfill; t -= DAY) { const d = iso(t); if (!days[d]) { want.push(d); n++; } }
  const res = await pool(want, 5, async (d) => ({ d, ev: parseEvents(code, await get(`https://site.api.espn.com/apis/site/v2/sports/${ESPN[code].path}/scoreboard?dates=${d.replace(/-/g, '')}`, { type: 'json', timeout: 8000 })) }));
  let errors = 0; for (const r of res) { if (!r || r.error) { errors++; continue; } days[r.d] = r.ev; }
  for (const d of Object.keys(days)) if (Date.parse(d) < start - 200 * DAY) delete days[d];
  const missing = (() => { let m = 0; for (let t = now - 4 * DAY; t >= start; t -= DAY) if (!days[iso(t)]) m++; return m; })();
  return { days, errors, missing, start };
}
export const flatten = (days) => { const seen = new Set(), out = []; for (const d of Object.keys(days).sort()) for (const g of days[d]) { if (seen.has(g.id)) continue; seen.add(g.id); out.push(g); } return out.sort((a, b) => a.t - b.t); };

// Who is out or doubtful. Returns null when the list can't be loaded, so games simply show no injury line.
const INJ = { NFL: 'football/nfl', NBA: 'basketball/nba', NHL: 'hockey/nhl' };
export async function loadInjuries(code) { try { return parseInjuries(await get(`https://site.api.espn.com/apis/site/v2/sports/${INJ[code]}/injuries`, { type: 'json', timeout: 8000 })); } catch { return null; } }
