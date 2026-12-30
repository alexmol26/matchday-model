// Free picks: a few full predictions a day that everyone can see, signed in or not.
// One per sport where possible, the games the model is surest about, kicking off in the next two days.
const SPORTS = ['football', 'nfl', 'nba', 'nhl', 'rugby'];
const kickT = (f) => { const t = Date.parse(f.date + 'T' + (f.time || '12:00') + ':00Z'); return isNaN(t) ? null : t; };
export function freePicks(secs, now = Date.now(), n = 3) {
  const pool = [];
  for (const sport of SPORTS) {
    const s = secs[sport]; if (!s || !s.leagues) continue;
    for (const l of s.leagues) for (const f of l.fixtures || []) {
      const t = kickT(f); if (t == null || t < now + 15 * 60e3) continue;
      pool.push({ ...f, sport, code: l.code, lg: l.name, lw: l.why, lt: l.track, lb: l.bins, sb: s.bins, t, conf: Math.max(...f.p) });
    }
  }
  for (const days of [2, 4, 8]) {
    const soon = pool.filter((f) => f.t < now + days * 864e5 && !f.new); if (soon.length < n && days < 8) continue;
    soon.sort((a, b) => b.conf - a.conf || a.t - b.t);
    const out = []; const used = new Set();
    for (const f of soon) { if (out.length >= n) break; if (used.has(f.sport)) continue; used.add(f.sport); out.push(f); }
    for (const f of soon) { if (out.length >= n) break; if (!out.includes(f)) out.push(f); }
    return out.sort((a, b) => a.t - b.t).map(({ t, conf, ...f }) => f);
  }
  return [];
}
