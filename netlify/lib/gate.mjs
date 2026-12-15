// What free visitors see. Premium members get everything.
// Free: every track record and past result, the Premier League (win chances and likely score)
// and the next two games in each other sport. Racing cards are Premium only.
export const FREE_LEAGUES = ['E0'];
export const FREE_PER_SPORT = 2;
const liteFootball = ({ date, time, h, a, p, mk, new: nw, round, score, sp, why }) => ({ date, time, h, a, p, mk, new: nw, round, score, sp, why, lite: true });
const liteMargin = ({ date, time, h, a, p, mk, new: nw, round, score, why }) => ({ date, time, h, a, p, mk, new: nw, round, score, why, lite: true });
const key = (f) => f.date + (f.time || '');

export function gate(sections) {
  const out = {};
  for (const [k, s] of Object.entries(sections)) {
    if (k === 'racing') {
      out[k] = { ...s, upcoming: [], locked: (s.upcoming || []).length };
      continue;
    }
    if (!s.leagues) { out[k] = s; continue; }
    if (k === 'football') {
      out[k] = { ...s, leagues: s.leagues.map((l) => FREE_LEAGUES.includes(l.code)
        ? { ...l, fixtures: l.fixtures.map(liteFootball) }
        : { ...l, fixtures: [], locked: l.fixtures.length }) };
      continue;
    }
    const all = s.leagues.flatMap((l) => l.fixtures.map((f) => ({ f, c: l.code }))).sort((a, b) => key(a.f).localeCompare(key(b.f)));
    const keep = new Set(all.slice(0, FREE_PER_SPORT).map((x) => x.f));
    out[k] = { ...s, leagues: s.leagues.map((l) => {
      const free = l.fixtures.filter((f) => keep.has(f));
      return { ...l, fixtures: free.map(liteMargin), locked: l.fixtures.length - free.length };
    }) };
  }
  return out;
}
