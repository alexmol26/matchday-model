// Football data: results + bookmaker odds from football-data.co.uk, fixtures from football-data.co.uk,
// openfootball (GitHub) and ESPN, matched to football-data team names.
import { get, pool, DAY, iso } from './util.mjs';
import { parseDate } from './football.mjs';
import ofNames from './of-names.json' with { type: 'json' };

export const LEAGUES = [
  ['E0', 'Premier League', 'England', 'en.1', 'eng.1'], ['E1', 'Championship', 'England', 'en.2', 'eng.2'], ['E2', 'League One', 'England', null, 'eng.3'], ['E3', 'League Two', 'England', null, 'eng.4'],
  ['SC0', 'Scottish Premiership', 'Scotland', null, 'sco.1'], ['SP1', 'La Liga', 'Spain', 'es.1', 'esp.1'], ['SP2', 'La Liga 2', 'Spain', null, 'esp.2'],
  ['D1', 'Bundesliga', 'Germany', 'de.1', 'ger.1'], ['D2', '2. Bundesliga', 'Germany', null, 'ger.2'], ['I1', 'Serie A', 'Italy', 'it.1', 'ita.1'], ['I2', 'Serie B', 'Italy', null, 'ita.2'],
  ['F1', 'Ligue 1', 'France', 'fr.1', 'fra.1'], ['F2', 'Ligue 2', 'France', null, 'fra.2'], ['N1', 'Eredivisie', 'Netherlands', 'nl.1', 'ned.1'], ['B1', 'Belgian Pro League', 'Belgium', null, 'bel.1'],
  ['P1', 'Primeira Liga', 'Portugal', 'pt.1', 'por.1'], ['T1', 'Süper Lig', 'Turkey', null, 'tur.1'], ['G1', 'Super League Greece', 'Greece', null, 'gre.1'],
].map(([code, name, country, of, espn]) => ({ code, name, country, of, espn }));

export const seasonCode = (t) => { const d = new Date(t); const y = d.getUTCFullYear() % 100, start = d.getUTCMonth() >= 6 ? y : y - 1; return String(start).padStart(2, '0') + String(start + 1).padStart(2, '0'); };
const ofSeason = (t) => { const d = new Date(t); const y = d.getUTCFullYear(), s = d.getUTCMonth() >= 6 ? y : y - 1; return `${s}-${String((s + 1) % 100).padStart(2, '0')}`; };

export function parseCSV(text) {
  const L = text.replace(/^﻿/, '').trim().split(/\r?\n/); const h = L[0].split(','); const ix = (n) => h.indexOf(n);
  const num = (r, ...ns) => { for (const n of ns) { const i = ix(n); if (i >= 0 && r[i] !== '' && !isNaN(+r[i])) return +r[i]; } return null; };
  const out = [];
  for (const line of L.slice(1)) { const r = line.split(','); const div = r[ix('Div')], home = r[ix('HomeTeam')], away = r[ix('AwayTeam')], date = r[ix('Date')]; if (!div || !home || !away || !date) continue;
    out.push({ lg: div, t: parseDate(date), time: r[ix('Time')] || '', h: home, a: away, hg: num(r, 'FTHG'), ag: num(r, 'FTAG'), oH: num(r, 'AvgH', 'B365H', 'PSH'), oD: num(r, 'AvgD', 'B365D', 'PSD'), oA: num(r, 'AvgA', 'B365A', 'PSA'), oO: num(r, 'Avg>2.5', 'P>2.5', 'B365>2.5'), oU: num(r, 'Avg<2.5', 'P<2.5', 'B365<2.5') }); }
  return out;
}

export async function loadResults(now) {
  const cur = seasonCode(now), prev = seasonCode(now - 365 * DAY);
  const jobs = LEAGUES.flatMap((l) => [cur, prev].map((s) => ({ l, s })));
  const res = await pool(jobs, 6, async ({ l, s }) => parseCSV(await get(`https://www.football-data.co.uk/mmz4281/${s}/${l.code}.csv`)));
  const games = [], errors = [];
  res.forEach((r, i) => { if (r?.error) errors.push(r.error); else games.push(...r.filter((g) => g.hg != null)); });
  return { games, errors };
}

const norm = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\b(fc|cf|afc|sc|ac|as|cd|ud|sd|rc|ss|ssc|us|club|de|des|calcio|football|the|1|07|04|05|calcio|sv|vfl|vfb|tsg|ogc|osc|aj|fk|sk|kv|krc|rsc|bk)\b/g, ' ').replace(/\s+/g, ' ').trim();
// Full names (as ESPN and others write them) that the fuzzy match can't link to football-data's short names.
const ALIAS = {
  'Queens Park Rangers': 'QPR', 'Paris Saint-Germain': 'Paris SG', 'Borussia Monchengladbach': "M'gladbach", 'Borussia Mönchengladbach': "M'gladbach", 'Sporting CP': 'Sp Lisbon', 'Sporting Lisbon': 'Sp Lisbon',
  'SC Braga': 'Sp Braga', 'Braga': 'Sp Braga', 'Heart of Midlothian': 'Hearts', 'Athletic Club': 'Ath Bilbao', 'Athletic Bilbao': 'Ath Bilbao', 'Atletico Madrid': 'Ath Madrid', 'Atlético Madrid': 'Ath Madrid',
  'Real Betis': 'Betis', 'Celta Vigo': 'Celta', 'Rayo Vallecano': 'Vallecano', 'Espanyol': 'Espanol', 'Real Sociedad': 'Sociedad', 'Deportivo La Coruña': 'La Coruna', 'Racing Santander': 'Santander',
  'Sporting Gijón': 'Sp Gijon', 'Sporting Gijon': 'Sp Gijon', 'Real Sociedad II': 'Sociedad B', 'RC Celta Fortuna': 'Celta B', 'Celta Vigo B': 'Celta B', 'Internazionale': 'Inter', 'AC Milan': 'Milan',
  'Hellas Verona': 'Verona', 'Saint-Étienne': 'St Etienne', 'Saint-Etienne': 'St Etienne', 'AS Nancy Lorraine': 'Nancy', 'Red Star FC 93': 'Red Star', 'Stade de Reims': 'Reims', 'Stade Laval': 'Laval',
  'Union St.-Gilloise': 'St. Gilloise', 'Union Saint-Gilloise': 'St. Gilloise', 'Sint-Truiden': 'St Truiden', 'Standard Liege': 'Standard', 'Royal Antwerp': 'Antwerp', 'OH Leuven': 'Oud-Heverlee Leuven', 'Zulte Waregem': 'Waregem',
  'Fortuna Sittard': 'For Sittard', 'NEC Nijmegen': 'Nijmegen', 'PEC Zwolle': 'Zwolle', 'ADO Den Haag': 'Den Haag', 'SC Cambuur': 'Cambuur', 'Vitória de Guimarães': 'Guimaraes', 'Vitoria Guimaraes': 'Guimaraes',
  'Olympiacos': 'Olympiakos', 'AEK Athens': 'AEK', 'Volos': 'Volos NFC', 'İstanbul Başakşehir': 'Buyuksehyr', 'Istanbul Basaksehir': 'Buyuksehyr', 'Göztepe': 'Goztep', 'Goztepe': 'Goztep', 'Fatih Karagümrük': 'Karagumruk',
  'Feyenoord Rotterdam': 'Feyenoord', 'Preston North End': 'Preston', 'C.D. Nacional': 'Nacional', 'Levadiakos': 'Levadeiakos', 'TSV Eintracht Braunschweig': 'Braunschweig', 'Deportivo': 'La Coruna', 'PSV': 'PSV Eindhoven', 'AZ': 'AZ Alkmaar',
  'Peterborough United': 'Peterboro', 'Bristol Rovers': 'Bristol Rvs', 'Wolverhampton Wanderers': 'Wolves', 'Brighton & Hove Albion': 'Brighton', 'Tottenham Hotspur': 'Tottenham', 'Nottingham Forest': "Nott'm Forest",
  'Sheffield Wednesday': 'Sheffield Weds', 'West Bromwich Albion': 'West Brom', 'MK Dons': 'Milton Keynes Dons', 'Greuther Fürth': 'Greuther Furth', 'SpVgg Greuther Fürth': 'Greuther Furth', '1. FC Nürnberg': 'Nurnberg',
  'Preussen Munster': 'Preußen Münster', 'Hertha Berlin': 'Hertha', 'Eintracht Braunschweig': 'Braunschweig', 'Bayern Munich': 'Bayern Munich', 'Mainz': 'Mainz', 'FC Cologne': 'FC Koln', '1. FC Köln': 'FC Koln',
};
const GEN = new Set(['city', 'united', 'town', 'rovers', 'athletic', 'real', 'county', 'wanderers', 'albion', 'sporting', 'olympique', 'stade', 'borussia', 'racing', 'deportivo', 'atletico', 'inter', 'royal', 'fortuna', 'dynamo', 'hotspur']);
// Map an outside team name to one of the league's football-data names.
export function matcher(teams) {
  const N = teams.map((t) => ({ t, n: norm(t), tok: new Set(norm(t).split(' ')) }));
  return (name, extra = {}) => {
    if (extra[name]) return extra[name]; if (teams.includes(name)) return name; if (ALIAS[name] && teams.includes(ALIAS[name])) return ALIAS[name];
    const n = norm(name); const tok = n.split(' ').filter(Boolean);
    let best = null, bs = 0, b2 = 0; const wt = (x) => (GEN.has(x) ? 0.5 : 1); const tw = tok.reduce((s, x) => s + wt(x), 0);
    for (const c of N) { if (c.n === n) return c.t; let s = 0; for (const a of tok) { let b0 = 0; for (const b of c.tok) { if (!b) continue; if (a === b) b0 = Math.max(b0, 2 * wt(a)); else if (a.length >= 3 && b.length >= 3 && (a.startsWith(b) || b.startsWith(a))) b0 = Math.max(b0, 1.5 * Math.min(wt(a), wt(b))); } s += b0; }
      const cw = [...c.tok].reduce((s, x) => s + wt(x), 0); s /= Math.max(tw, cw); if (s > 0 && tok[0] && c.n.split(' ')[0] === tok[0]) s += 0.05;
      if (s > bs + 1e-9) { b2 = bs; bs = s; best = c.t; } else if (s > b2) b2 = s; }
    return bs >= 0.7 && bs - b2 > 1e-6 ? best : null; // ambiguous ties are skipped rather than guessed
  };
}

export async function loadFixtures(now, games) {
  const from = iso(now), to = iso(now + 16 * DAY);
  const teamsBy = {}; for (const g of games) { if (g.t < now - 300 * DAY) continue; (teamsBy[g.lg] ??= new Set()).add(g.h).add(g.a); }
  const fx = new Map(); const add = (lg, date, time, h, a, src, odds) => { if (!h || !a || h === a) return; const k = `${lg}|${date}|${h}|${a}`; const old = fx.get(k); if (old) { if (odds && !old.odds) old.odds = odds; return; } fx.set(k, { lg, date, time, h, a, src, odds: odds || null }); };
  // 1) football-data fixtures.csv (comes with odds, published midweek)
  try { for (const g of parseCSV(await get('https://www.football-data.co.uk/fixtures.csv'))) { if (!teamsBy[g.lg]) continue; const d = iso(g.t); if (d >= from && d <= to) add(g.lg, d, g.time, g.h, g.a, 'fd', g.oH ? [g.oH, g.oD, g.oA, g.oO, g.oU] : null); } } catch (e) {}
  // 2) openfootball schedules
  await pool(LEAGUES.filter((l) => l.of && teamsBy[l.code]), 4, async (l) => {
    const j = await get(`https://raw.githubusercontent.com/openfootball/football.json/master/${ofSeason(now)}/${l.of}.json`, { type: 'json' });
    const m = matcher([...teamsBy[l.code]]);
    for (const x of j.matches || []) { if (x.date < from || x.date > to) continue; const s = x.score; if (s && (s.ft || Array.isArray(s))) continue; add(l.code, x.date, x.time || '', m(x.team1, ofNames), m(x.team2, ofNames), 'of'); }
  });
  // 3) ESPN scoreboards (fills leagues the others miss)
  const days = []; for (let t = now; t <= now + 14 * DAY; t += DAY) days.push(iso(t).replace(/-/g, ''));
  const jobs = LEAGUES.filter((l) => teamsBy[l.code]).flatMap((l) => days.map((d) => ({ l, d })));
  const espn = await pool(jobs, 8, async ({ l, d }) => ({ l, j: await get(`https://site.api.espn.com/apis/site/v2/sports/soccer/${l.espn}/scoreboard?dates=${d}`, { type: 'json', timeout: 8000 }) }));
  const ms = {}; for (const r of espn) { if (!r || r.error) continue; const { l, j } = r; const m = (ms[l.code] ??= matcher([...teamsBy[l.code]]));
    for (const e of j.events || []) { const c = e.competitions?.[0]; if (!c || c.status?.type?.state !== 'pre') continue; const h = c.competitors?.find((x) => x.homeAway === 'home'), a = c.competitors?.find((x) => x.homeAway === 'away'); if (!h || !a) continue;
      const dt = new Date(c.date || e.date); add(l.code, iso(dt.getTime()), dt.toISOString().slice(11, 16), m(h.team?.displayName || ''), m(a.team?.displayName || ''), 'espn'); } }
  // drop duplicates of the same pairing within 2 days (sources disagree on dates/times)
  const list = [...fx.values()].sort((a, b) => (a.src === 'fd' ? 0 : a.src === 'of' ? 1 : 2) - (b.src === 'fd' ? 0 : b.src === 'of' ? 1 : 2));
  const seen = new Map(), out = [];
  for (const f of list) { const k = `${f.lg}|${f.h}|${f.a}`; const t = Date.parse(f.date); const o = seen.get(k); if (o != null && Math.abs(o - t) <= 3 * DAY) continue; seen.set(k, t); out.push(f); }
  return out.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
}
