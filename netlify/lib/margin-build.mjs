import { fit, predict, backtest, blend, DAY } from './margin.mjs';
import { r3, iso, scorecard, calibration } from './util.mjs';
import { gameFacts, formOf, gapFacts, injuryFacts } from './facts.mjs';
// w: weight on bookmaker prices where they exist (NFL moneylines). 0.7 tested best over the 2024, 2025 and 2026 seasons.
export const SETTINGS = { NFL: { half: 120, lambda: 2, w: 0.7 }, NBA: { half: 60, lambda: 8 }, NHL: { half: 90, lambda: 8 }, RUGBY: { half: 120, lambda: 3 } };
const two = (oH, oA) => { if (!(oH > 1 && oA > 1)) return null; const s = 1 / oH + 1 / oA; return [1 / oH / s, 0, 1 / oA / s]; };
// games for one competition (or a pool), returns league block. `only` limits fixtures/track to one competition inside a pool.
export function buildMargin({ code, name, games, now, opt, only = null, label = null, injuries = null }) {
  const played = games.filter((g) => g.hs != null);
  const season = played.filter((g) => g.t > now - 200 * DAY && (!only || g.lg === only));
  const from = season.length ? season[0].t + 21 * DAY : now;
  const bt = from < now ? backtest(games, from, now + DAY, opt).filter((r) => !only || r.m.lg === only) : [];
  const rows = bt.filter((r) => r.m.hs !== r.m.as).map(({ m, p }) => ({ p: [p.pH, 0, p.pA], o: m.hs > m.as ? 0 : 2, mk: two(m.oH, m.oA), odds: m.oH ? [m.oH, 0, m.oA] : null, m, pp: p }));
  const last = rows.length ? Math.max(...rows.map((r) => r.m.t)) : 0;
  const recent = rows.filter((r) => r.m.t > last - 3 * DAY).map(({ m, p }) => ({ date: iso(m.t), h: m.h, a: m.a, s: [m.hs, m.as], p: p.map(r3) }));
  const M = fit(games, now, opt);
  const past = played.filter((g) => g.t < now); const tc = {}; for (const g of past) { tc[g.h] = (tc[g.h] || 0) + 1; tc[g.a] = (tc[g.a] || 0) + 1; }
  const why = { n: past.length, odds: past.filter((g) => g.oH > 1).length, from: past.length ? iso(past[0].t) : null };
  const fixtures = games.filter((g) => g.hs == null && g.t >= now - 3 * 3600e3 && g.t <= now + 10 * DAY && (!only || g.lg === only)).sort((a, b) => a.t - b.t).map((g) => {
    const own = predict(M, g.h, g.a, g.n); const p = blend(own, M, g.oH, g.oA, opt && opt.w); const mk = two(g.oH, g.oA);
    return { date: iso(g.t), time: new Date(g.t).toISOString().slice(11, 16), h: g.h, a: g.a, round: g.round || '', p: [r3(p.pH), 0, r3(p.pA)], score: [Math.round(p.sh), Math.round(p.sa)], margin: Math.round(p.margin * 10) / 10, total: Math.round(p.total * 10) / 10, why: [tc[g.h] || 0, tc[g.a] || 0], mk: mk && mk.map(r3), mb: !!p.mb, new: !(g.h in M.O) || !(g.a in M.O),
      ...(mk ? { od: [g.oH, 0, g.oA], own: [r3(own.pH), 0, r3(own.pA)] } : {}),
      ...(g.t < now + 7 * DAY ? { fm: formOf({ t: g.t, h: g.h, a: g.a, played: past }), facts: [...gapFacts([own.pH, 0, own.pA], mk, g.h, g.a), ...gameFacts({ code, t: g.t, h: g.h, a: g.a, played: past, sched: games }), ...injuryFacts(injuries, g.h, g.a)] } : {}) }; });
  return { code, name: label || name, track: scorecard(rows), bins: calibration(rows), recent, fixtures, why, dataTo: played.length ? iso(played[played.length - 1].t) : null, _rows: rows.map((r) => ({ p: r.p, o: r.o, mk: r.mk, odds: r.odds })) };
}
export function section(sport, name, leagues, now, extra = {}) {
  const all = leagues.flatMap((l) => l._rows || []); for (const l of leagues) delete l._rows;
  return { sport, name, updated: new Date(now).toISOString(), track: scorecard(all), bins: calibration(all), leagues, ...extra };
}
