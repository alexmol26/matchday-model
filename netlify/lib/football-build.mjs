import { fit, predict, backtest, marketXG, implied, blend, DAY } from './football.mjs';
import { LEAGUES } from './football-source.mjs';
import { r3, iso, scorecard, calibration } from './util.mjs';
import { gameFacts, formOf, gapFacts } from './facts.mjs';

// football-data.co.uk uses short names; show fuller ones on the site.
const SHOW = { 'Man United': 'Manchester United', 'Man City': 'Manchester City', "Nott'm Forest": 'Nottingham Forest', 'Sheffield Weds': 'Sheffield Wednesday', 'Peterboro': 'Peterborough', 'Bristol Rvs': 'Bristol Rovers',
  'Ath Madrid': 'Atlético Madrid', 'Ath Bilbao': 'Athletic Club', 'Sociedad': 'Real Sociedad', 'Betis': 'Real Betis', 'Vallecano': 'Rayo Vallecano', 'Espanol': 'Espanyol', 'La Coruna': 'Deportivo La Coruña', 'Santander': 'Racing Santander',
  'Sp Gijon': 'Sporting Gijón', 'Sociedad B': 'Real Sociedad B', "M'gladbach": 'Mönchengladbach', 'Ein Frankfurt': 'Eintracht Frankfurt', 'FC Koln': 'FC Köln', 'Paris SG': 'Paris Saint-Germain', 'St Etienne': 'Saint-Étienne',
  'For Sittard': 'Fortuna Sittard', 'Sp Lisbon': 'Sporting CP', 'Sp Braga': 'Braga', 'Buyuksehyr': 'Başakşehir', 'Goztep': 'Göztepe', 'Karagumruk': 'Karagümrük', 'Olympiakos': 'Olympiacos', 'St. Gilloise': 'Union Saint-Gilloise',
  'St Truiden': 'Sint-Truiden', 'Oud-Heverlee Leuven': 'OH Leuven', 'RAAL La Louviere': 'La Louvière', 'Greuther Furth': 'Greuther Fürth', 'Nurnberg': 'Nürnberg', 'Osnabruck': 'Osnabrück', 'Fortuna Dusseldorf': 'Fortuna Düsseldorf', 'Academico Viseu': 'Académico de Viseu', 'Famalicao': 'Famalicão', 'Guimaraes': 'Vitória de Guimarães' };
const show = (t) => SHOW[t] || t;
const key = (g) => `${g.lg}|${g.t}|${g.h}|${g.a}`;
// games: results with odds; fixtures: upcoming; cache: market-xG cache (mutated). Returns the football section.
export function buildFootball(games, fixtures, now, cache, budgetMs = 15000) {
  const t0 = Date.now(); let fresh = 0;
  for (const g of games) { const k = key(g); if (k in cache) { g.mx = cache[k]; continue; } if (Date.now() - t0 > budgetMs) continue; g.mx = cache[k] = marketXG(g); fresh++; }
  const leagues = [];
  for (const L of LEAGUES) {
    const ms = games.filter((g) => g.lg === L.code).sort((a, b) => a.t - b.t); if (!ms.length) continue;
    const cur = ms.filter((g) => g.t >= firstOfSeason(now) && g.t < now);
    const from = cur.length ? cur[0].t + 35 * DAY : now;
    const bt = from < now ? backtest(ms, from, now + DAY) : [];
    const rows = bt.map(({ m, p }) => ({ p: [p.pH, p.pD, p.pA], o: m.hg > m.ag ? 0 : m.hg === m.ag ? 1 : 2, mk: implied(m.oH, m.oD, m.oA), odds: m.oH ? [m.oH, m.oD, m.oA] : null, ou: (p.o25 > 0.5) === (m.hg + m.ag > 2), m }));
    const sc = scorecard(rows); sc.ou = rows.length ? r3(rows.filter((r) => r.ou).length / rows.length) : null;
    const last = rows.length ? Math.max(...rows.map((r) => r.m.t)) : 0;
    const recent = rows.filter((r) => r.m.t > last - 4 * DAY).map(({ m, p }) => ({ date: iso(m.t), h: show(m.h), a: show(m.a), s: [m.hg, m.ag], p: p.map(r3) }));
    const M = fit(ms, now);
    const past = ms.filter((g) => g.t < now); const tc = {}; for (const g of past) { tc[g.h] = (tc[g.h] || 0) + 1; tc[g.a] = (tc[g.a] || 0) + 1; }
    const why = { n: past.length, odds: past.filter((g) => g.oH > 1).length, from: past.length ? iso(past[0].t) : null };
    const played = past.map((g) => ({ t: g.t, h: g.h, a: g.a, hs: g.hg, as: g.ag }));
    const fx = fixtures.filter((f) => f.lg === L.code).map((f) => { const o = f.odds || []; const mk = f.odds ? implied(o[0], o[1], o[2]) : null; const own = predict(M, f.h, f.a), t = Date.parse(f.date); const p = blend(own, mk ? marketXG({ oH: o[0], oD: o[1], oA: o[2], oO: o[3], oU: o[4] }) : null);
      return { date: f.date, time: f.time, h: show(f.h), a: show(f.a), p: [r3(p.pH), r3(p.pD), r3(p.pA)], xg: [Math.round(p.xh * 100) / 100, Math.round(p.xa * 100) / 100], o25: r3(p.o25), btts: r3(p.btts), score: p.score, sp: r3(p.sp), why: [tc[f.h] || 0, tc[f.a] || 0], mk: mk && mk.map(r3), mb: !!p.mb, new: !M.A[f.h] || !M.A[f.a],
        ...(mk ? { od: o.slice(0, 3), own: [r3(own.pH), r3(own.pD), r3(own.pA)] } : {}),
        ...(t < now + 7 * DAY ? { fm: formOf({ t, h: f.h, a: f.a, played }), facts: [...gapFacts([own.pH, own.pD, own.pA], mk, show(f.h), show(f.a)), ...gameFacts({ code: L.code, t, h: f.h, a: f.a, played, name: show })] } : {}) }; });
    leagues.push({ code: L.code, name: L.name, country: L.country, track: sc, bins: calibration(rows), rows: rows.map((r) => ({ p: r.p, o: r.o, mk: r.mk, odds: r.odds })), recent, fixtures: fx, why, dataTo: ms.length ? iso(ms[ms.length - 1].t) : null });
  }
  // combined football scorecard
  const all = leagues.flatMap((l) => l.rows); const total = scorecard(all);
  for (const l of leagues) delete l.rows;
  return { sport: 'football', name: 'Football', updated: new Date(now).toISOString(), track: total, bins: calibration(all), leagues, fresh };
}
function firstOfSeason(now) { const d = new Date(now); const y = d.getUTCMonth() >= 6 ? d.getUTCFullYear() : d.getUTCFullYear() - 1; return Date.UTC(y, 6, 1); }
