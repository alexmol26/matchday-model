// Plain facts about one game, worked out from real results: form, home and away record, meetings, rest and injuries.
// Each fact is [side, good, text]: side 'h' or 'a' is the team it is about, good says whether it helps that team.
import { DAY } from './util.mjs';
const win = (g, t) => (g.h === t ? g.hs - g.as : g.as - g.hs);
const streak = (rs) => { let n = 0; const s = Math.sign(rs[rs.length - 1] || 0); for (let i = rs.length - 1; i >= 0 && Math.sign(rs[i]) === s; i--) n++; return s * n; };
const ROUND_REST = { NBA: 1, NHL: 1 }; // sports played often enough for back-to-back nights

// played: {t, h, a, hs, as} results for the competition; sched: every game including ones still to come (for rest days).
export function gameFacts({ code, t, h, a, played, sched = [], name = (x) => x }) {
  const out = []; const day = Math.floor(t / DAY) * DAY; const before = played.filter((g) => g.t < (ROUND_REST[code] ? t - 3600e3 : day));
  for (const [side, team] of [['h', h], ['a', a]]) {
    const n = name(team); const all = before.filter((g) => g.h === team || g.a === team).sort((x, y) => x.t - y.t); const rs = all.map((g) => win(g, team));
    const five = rs.slice(-5), w = five.filter((x) => x > 0).length, run = five.length ? streak(rs) : 0;
    if (run >= 3) out.push([side, true, `${n} have won ${run} in a row.`]);
    else if (run <= -3) out.push([side, false, `${n} have lost ${-run} in a row.`]);
    else if (five.length === 5 && w >= 3) out.push([side, true, `${n} have won ${w} of their last 5.`]);
    else if (five.length === 5 && w <= 1) out.push([side, false, `${n} have won ${w === 1 ? 'only 1' : 'none'} of their last 5.`]);
    const at = all.filter((g) => !g.n && (side === 'h' ? g.h === team : g.a === team)).slice(-10).map((g) => win(g, team)), aw = at.filter((x) => x > 0).length;
    if (at.length >= 5 && aw / at.length >= 0.6) out.push([side, true, `${n} have won ${aw} of their last ${at.length} ${side === 'h' ? 'at home' : 'away'}.`]);
    else if (at.length >= 5 && aw / at.length <= 0.2) out.push([side, false, `${n} have won ${aw || 'none'} of their last ${at.length} ${side === 'h' ? 'at home' : 'away'}.`]);
    const prev = sched.filter((g) => g.t < t - 3600e3 && (g.h === team || g.a === team)).reduce((m, g) => Math.max(m, g.t), 0), gap = prev ? (t - prev) / DAY : null;
    if (gap != null && ROUND_REST[code] && gap < 1.25) out.push([side, false, `${n} also play the night before, so they have no rest day.`]);
    if (gap != null && code === 'NFL' && gap < 5.5) out.push([side, false, `${n} are on a short week: ${Math.round(gap)} days since their last game.`]);
    if (gap != null && code === 'NFL' && gap > 12 && gap < 22) out.push([side, true, `${n} are fresh from a week off.`]);
  }
  const met = before.filter((g) => (g.h === h && g.a === a) || (g.h === a && g.a === h)).slice(-5);
  if (met.length >= 3) for (const [side, team] of [['h', h], ['a', a]]) { const w = met.filter((g) => win(g, team) > 0).length; if (w / met.length >= 0.6) out.push([side, true, `${name(team)} have won ${w} of the last ${met.length} meetings.`]); }
  return out;
}
// Points a game over the last 5 (win 3, draw 1), home team then away team.
export function formOf({ t, h, a, played }) { const day = Math.floor(t / DAY) * DAY; return [h, a].map((team) => { const l = played.filter((g) => g.t < day && (g.h === team || g.a === team)).sort((x, y) => x.t - y.t).slice(-5); return l.length < 3 ? null : Math.round(l.reduce((s, g) => s + (win(g, team) > 0 ? 3 : win(g, team) === 0 ? 1 : 0), 0) / l.length * 100) / 100; }); }
// Our ratings against the bookmakers, when they clearly differ. r and mk are [home, draw, away].
export function gapFacts(r, mk, hn, an) {
  const out = []; if (!r || !mk) return out; const pc = (x) => Math.round(x * 100) + '%';
  for (const [side, i, n] of [['h', 0, hn], ['a', 2, an]]) if (r[i] - mk[i] >= 0.03) out.push([side, true, `Our own ratings give ${n} ${pc(r[i])}. The bookmakers' prices say ${pc(mk[i])}.`]);
  return out;
}

// ESPN's injury lists for the NBA, NHL and NFL: {team name: [{n, pos, s}]}, players listed as out or doubtful only.
export function parseInjuries(j) {
  const out = {};
  for (const t of j?.injuries || []) { const list = [];
    for (const i of t.injuries || []) { const s = String(i.status || ''), n = i.athlete?.displayName; if (!n || !/^(out|doubtful|injured reserve)/i.test(s)) continue; list.push({ n, pos: i.athlete?.position?.abbreviation || '', s: /^doubtful/i.test(s) ? 'doubtful' : 'out', t: Date.parse(i.date) || 0 }); }
    if (t.displayName && list.length) out[t.displayName] = list.sort((x, y) => y.t - x.t); }
  return out;
}
export function injuryFacts(inj, h, a) {
  const out = []; if (!inj) return out;
  for (const [side, team] of [['h', h], ['a', a]]) { const L = inj[team]; if (!L) continue; const top = L.slice(0, 3).map((p) => p.n + (p.s === 'doubtful' ? ' (doubtful)' : ''));
    out.push([side, false, `${team} injury list: ${top.join(', ')}${L.length > 3 ? ` and ${L.length - 3} more` : ''}. Our chances don't allow for this.`]); }
  return out;
}
