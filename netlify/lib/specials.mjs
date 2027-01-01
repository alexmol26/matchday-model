// Special picks: each day, for every sport, the pick we like best and the outsiders we fancy, each with its reasons.
// They come from our own chances and real results only. There is no inside information, and the page says so.
//
// How they are chosen
//   best:     the strongest favourite of the day in that sport (60% to 78%, or 50% to 78% in football; shorter than that is no pick at all). Racing: the clearest favourite.
//   outsider: not our favourite. In team sports our ratings must make the team likelier than the bookmakers do (where there are
//             prices) and its form must be better than the opponent's. Of the rules tried on the 2025-26 and 2026-27 seasons
//             this did least badly: 266 football outsiders, 24% won, 24% expected, -3% at average prices.
//             Racing outsiders are priced about 5/1 to 20/1 by us and need at least two things in their favour.
// A pick is saved the first time it is made, never swapped afterwards, and settled from the result, so the record is honest.
import { DAY, r3 } from './util.mjs';
export const TEAM_SPORTS = ['football', 'nfl', 'nba', 'nhl', 'rugby'];
const HOUR = 3600e3, LEAD = 20 * 60e3, KEEP = 400;
const kickT = (f) => Date.parse(f.date + 'T' + (f.time || '12:00') + ':00Z');
// The sporting day runs 06:00 to 06:00 Irish time, so late NBA and NHL games stay with the evening they belong to.
export const sportDay = (t) => new Date(t - 6 * HOUR).toLocaleDateString('en-CA', { timeZone: 'Europe/Dublin' });
const irishHour = (t) => +new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Europe/Dublin' });
// Today's picks, and tomorrow's from 6 in the evening.
export const daysToPick = (now) => (irishHour(now) >= 18 ? [sportDay(now), sportDay(now + DAY)] : [sportDay(now)]);

const LIMIT = { football: [1, 2], nfl: [1, 1], nba: [1, 1], nhl: [1, 1], rugby: [1, 1], racing: [1, 3] }; // best, outsiders
const BAND = { football: [0.1, 0.33], nfl: [0.15, 0.42], nba: [0.15, 0.42], nhl: [0.15, 0.45], rugby: [0.1, 0.42] };

function teamCandidates(sport, sec, day, now) {
  const best = [], outs = [];
  for (const l of sec?.leagues || []) for (const f of l.fixtures || []) {
    const t = kickT(f); if (isNaN(t) || t < now + LEAD || sportDay(t) !== day || f.new || !f.facts) continue;
    const top = f.p.indexOf(Math.max(...f.p));
    for (const [i, side, o] of [[0, 'h', 2], [2, 'a', 0]]) {
      const facts = f.facts || [], other = side === 'h' ? 'a' : 'h';
      const good = facts.filter((x) => (x[0] === side && x[1]) || (x[0] === other && !x[1])).map((x) => x[2]);
      const bad = facts.filter((x) => (x[0] === side && !x[1]) || (x[0] === other && x[1])).map((x) => x[2]);
      const src = f.od ? 'bookmakers' : f.pm && f.pmLiq >= 5000 ? 'polymarket' : 'ours';
      const price = r3(src === 'bookmakers' ? f.od[i] : 1 / (src === 'polymarket' ? f.pm[i] : f.p[i]));
      const pk = { id: [sport, l.code, f.date, f.h, f.a].join('|'), sport, code: l.code, lg: l.name, day, t, date: f.date, h: f.h, a: f.a, side: i, name: i ? f.a : f.h, p: f.p[i], src, price, why: good.slice(0, 4), against: bad.slice(0, 3) };
      if (i === top && f.p[i] >= (sport === 'football' ? 0.5 : 0.6) && f.p[i] <= 0.78) best.push({ ...pk, kind: 'best', score: f.p[i] });
      const [lo, hi] = BAND[sport]; if (i === top || f.p[i] < lo || f.p[i] >= hi || f.p[i] >= f.p[o]) continue;
      const own = f.own || f.p0, mkt = f.mk || (f.p0 ? f.pm : null), edge = own && mkt ? own[i] - mkt[i] : null;
      const fm = f.fm || [null, null], fd = fm[i ? 1 : 0] == null || fm[i ? 0 : 1] == null ? null : fm[i ? 1 : 0] - fm[i ? 0 : 1];
      if (fd == null || fd <= 0 || (edge != null && edge <= 0) || !good.length) continue;
      outs.push({ ...pk, kind: 'outsider', score: edge != null ? 1 + edge : fd / 10 });
    }
  }
  return { best, outs };
}

const last3 = (form) => String(form || '').replace(/[^0-9PFURBS]/gi, '').toUpperCase().slice(-3).split('').filter(Boolean);
// What a runner has going for it (each worth about a point) and against it.
export function runnerFacts(u, r, c) {
  const why = [], against = []; let score = 0; const rs = r.runners, L = last3(u.form), d = u.d || {};
  const ors = rs.map((x) => x.d?.or).filter(Boolean).sort((a, b) => b - a), placed = L.filter((x) => /[123]/.test(x)).length;
  if (L[L.length - 1] === '1') { score += 1; why.push('Won last time out.'); }
  if (placed >= 2) { score += 1; why.push(L.length === 3 && placed === 3 ? 'In the first three in each of the last three runs.' : `In the first three in two of the last ${L.length === 2 ? 'two' : 'three'} runs.`); }
  if (d.or && ors.length > 2) { if (d.or === ors[0] && ors[0] > ors[1]) { score += 1; why.push(`Highest official rating in the race (${d.or}).`); } else if (ors[0] - d.or <= 2) { score += 0.5; why.push(`Rated ${d.or}, within ${Math.max(1, ors[0] - d.or)} lb of the best in the race.`); } }
  if (d.days >= 7 && d.days <= 35) { score += 0.5; why.push(`Race fit: last ran ${d.days} days ago.`); }
  if (u.tr && c.one.has(r.date + '|' + u.tr)) { score += 0.5; why.push(`The only runner ${u.tr} sends out that day.`); }
  const tr = c.tr[u.tr]; if (tr && tr.n >= 15 && tr.w / tr.n >= 0.18) { score += 1; why.push(`${u.tr} has had ${tr.w} winners from ${tr.n} runners since we started keeping results.`); }
  if (d.days > 90) { score -= 0.5; against.push(`Off the track for ${d.days} days.`); }
  if (L.some((x) => /[PFURBS]/.test(x))) against.push('Failed to finish in one of the last three runs.');
  if (!L.length) against.push('No form to go on.');
  if (rs.length >= 14) against.push(`A big field: ${rs.length} runners.`);
  return { why, against, score };
}
function racingCounts(races) {
  const day = {}, tr = {};
  for (const r of races) for (const u of r.runners) { if (!u.tr) continue; const k = r.date + '|' + u.tr; day[k] = (day[k] || 0) + 1; if (r.win != null) { const x = (tr[u.tr] ??= { n: 0, w: 0 }); x.n++; if (u.id === r.win) x.w++; } }
  return { one: new Set(Object.keys(day).filter((k) => day[k] === 1)), tr };
}
function racingCandidates(log, day, now) {
  const races = Object.values(log?.races || {}), c = racingCounts(races), best = [], outs = [];
  for (const r of races) {
    const t = Date.parse(r.dt); if (isNaN(t) || t < now + LEAD || sportDay(t) !== day || r.win != null || r.runners.length < 5) continue;
    const s = r.runners.filter((u) => u.p != null).sort((a, b) => b.p - a.p); if (s.length < 5) continue;
    const make = (u, f) => ({ id: 'racing|' + r.id, sport: 'racing', rid: r.id, uid: u.id, lg: r.course, race: r.name, day, t, date: r.date, no: u.no, name: u.h, j: u.j, p: u.p, src: 'ours', price: r3(1 / u.p), why: f.why.slice(0, 4), against: f.against.slice(0, 3) });
    const gap = s[0].p - s[1].p, f0 = runnerFacts(s[0], r, c);
    if (s[0].p >= 0.25 && gap >= 0.05) { f0.why.unshift(`${Math.round(gap * 100)} points clear of ${s[1].h}, the next best in our chances.`); best.push({ ...make(s[0], f0), kind: 'best', score: gap + f0.score / 20 }); }
    // best-supported outsider in this race: our odds from about 5/1 to 20/1
    const o = s.slice(1).filter((u) => u.p >= 1 / 21 && u.p <= 1 / 5.5).map((u) => ({ u, f: runnerFacts(u, r, c) })).filter((x) => x.f.why.length >= 2 && x.f.score >= 1.5).sort((a, b) => b.f.score - a.f.score || b.u.p - a.u.p)[0];
    if (o) outs.push({ ...make(o.u, o.f), kind: 'outsider', score: o.f.score + o.u.p });
  }
  return { best, outs };
}

// Adds any picks still missing for the day. Existing picks are left alone.
export function addSpecials(ledger, secs, log, now) {
  const picks = ledger.picks; let added = 0;
  for (const day of daysToPick(now)) for (const sport of [...TEAM_SPORTS, 'racing']) {
    const { best, outs } = sport === 'racing' ? racingCandidates(log, day, now) : teamCandidates(sport, secs[sport], day, now);
    for (const [pool, max, kind] of [[best, LIMIT[sport][0], 'best'], [outs, LIMIT[sport][1], 'outsider']]) {
      let have = picks.filter((p) => p.day === day && p.sport === sport && p.kind === kind).length; const courses = new Set(picks.filter((p) => p.day === day && p.kind === kind && p.sport === 'racing').map((p) => p.lg));
      pool.sort((a, b) => b.score - a.score || a.t - b.t);
      // racing outsiders: one per racecourse first, then the next best
      const order = sport === 'racing' ? [...pool.filter((p, i) => pool.findIndex((q) => q.lg === p.lg) === i && !courses.has(p.lg)), ...pool] : pool;
      for (const { score, ...p } of order) { if (have >= max) break; if (picks.some((q) => q.id === p.id)) continue; picks.push({ ...p, at: now, status: 'open' }); have++; added++; }
    }
  }
  return added;
}

// Settles picks from results already stored. Non-runners, and games with no result after 8 days, are void.
export function settleSpecials(ledger, secs, log, now) {
  let changed = 0; const done = (p, status, res) => { p.status = status; if (res) p.res = res; p.settled = now; changed++; };
  for (const p of ledger.picks) {
    if (p.status !== 'open') continue;
    if (p.sport === 'racing') {
      const r = log?.races?.[p.rid]; if (!r) { if (now - p.t > 3 * DAY) done(p, 'void'); continue; }
      if (r.win != null) { const w = r.runners.find((u) => u.id === r.win), ran = r.runners.some((u) => u.id === p.uid); if (ran) done(p, r.win === p.uid ? 'won' : 'lost', w ? `${w.h} won` : ''); else done(p, 'void', 'Did not run'); }
      else if (!r.runners.some((u) => u.id === p.uid)) done(p, 'void', 'Did not run');
      else if (now - p.t > 3 * DAY) done(p, 'void', 'No result');
      continue;
    }
    if (p.t > now) continue;
    const l = secs[p.sport]?.leagues?.find((x) => x.code === p.code);
    const r = (l?.recent || []).find((x) => x.h === p.h && x.a === p.a && Math.abs(Date.parse(x.date) - Date.parse(p.date)) <= 1.5 * DAY);
    if (r) { const o = r.s[0] > r.s[1] ? 0 : r.s[0] === r.s[1] ? 1 : 2; done(p, o === p.side ? 'won' : o === 1 && p.sport !== 'football' ? 'void' : 'lost', `${p.h} ${r.s[0]}-${r.s[1]} ${p.a}`); }
    else if (now - p.t > 8 * DAY) done(p, 'void', 'No result');
  }
  ledger.totals ??= {}; // kept apart from the list, so old picks can be dropped without losing the record
  for (const p of ledger.picks) if (!p.counted && (p.status === 'won' || p.status === 'lost')) { p.counted = true; const k = (p.sport === 'racing' ? 'racing' : 'games') + '-' + p.kind, T = (ledger.totals[k] ??= { n: 0, won: 0, exp: 0 }); T.n++; if (p.status === 'won') T.won++; T.exp = r3(T.exp + p.p); }
  if (ledger.picks.length > KEEP) ledger.picks = [...ledger.picks.filter((p) => p.status !== 'open').slice(-(KEEP - 50)), ...ledger.picks.filter((p) => p.status === 'open')];
  return changed;
}

// What a visitor gets. Open picks go to Premium only; everyone else gets how many there are per sport. Settled picks are public.
export function specialsView(ledger, tier, now = Date.now()) {
  if (!ledger) return null; const P = ledger.picks || [];
  const show = ({ uid, rid, counted, settled, ...p }) => p;
  const open = P.filter((p) => p.status === 'open' && p.t > now - 6 * HOUR).sort((a, b) => a.t - b.t), next = open.filter((p) => p.t > now);
  const counts = {}; for (const p of next) { const c = (counts[p.sport] ??= { best: 0, outsider: 0 }); c[p.kind]++; }
  const past = P.filter((p) => p.status !== 'open').sort((a, b) => b.t - a.t).slice(0, 24).map(({ why, against, ...p }) => show(p));
  return { updated: ledger.updated, counts, n: next.length, top: next.length ? Math.max(...next.map((p) => p.price)) : null, open: tier === 'premium' ? open.map(show) : [], past, totals: ledger.totals || {} };
}
