// What each plan sees. Track records and past results are always free.
//   free:    next 5 Premier League games and the next 2 games in each other sport (win chances + predicted score)
//   plus:    every game in every football league and every NFL, NBA, NHL and rugby game (win chances + predicted score)
//   premium: everything, including expected goals, over 2.5, both teams to score, margins, totals and horse racing
export const FREE_LEAGUES = ['E0'];
export const FREE_FOOTBALL = 5;
export const FREE_PER_SPORT = 2;
export const TIERS = ['free', 'plus', 'premium'];
const lite = ({ date, time, h, a, p, mk, mb, new: nw, round, score, sp, why }) => ({ date, time, h, a, p, mk, mb, new: nw, round, score, sp, why, lite: true });
const key = (f) => f.date + (f.time || '');

export function gate(sections, tier = 'free') {
  if (tier === 'premium') return sections;
  const out = {};
  for (const [k, s] of Object.entries(sections)) {
    if (k === 'racing') { out[k] = { ...s, upcoming: [], locked: (s.upcoming || []).length, need: 'premium' }; continue; }
    if (!s.leagues) { out[k] = s; continue; }
    if (tier === 'plus') { out[k] = { ...s, leagues: s.leagues.map((l) => ({ ...l, fixtures: l.fixtures.map(lite) })) }; continue; }
    let keep;
    if (k === 'football') {
      const pl = s.leagues.filter((l) => FREE_LEAGUES.includes(l.code)).flatMap((l) => l.fixtures).sort((a, b) => key(a).localeCompare(key(b)));
      keep = new Set(pl.slice(0, FREE_FOOTBALL));
    } else {
      const all = s.leagues.flatMap((l) => l.fixtures).sort((a, b) => key(a).localeCompare(key(b)));
      keep = new Set(all.slice(0, FREE_PER_SPORT));
    }
    out[k] = { ...s, leagues: s.leagues.map((l) => {
      const free = l.fixtures.filter((f) => keep.has(f));
      return { ...l, fixtures: free.map(lite), locked: l.fixtures.length - free.length, need: 'plus' };
    }) };
  }
  return out;
}
