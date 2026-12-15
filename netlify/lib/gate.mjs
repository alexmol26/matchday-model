// What each visitor sees. Track records and past results are always public.
//   none:    signed out. No predictions, only how many there are.
//   free:    free account. The next 5 Premier League games and the next 2 games in each other sport (win chances + predicted score)
//   premium: lifetime access. Everything, including expected goals, over 2.5, both teams to score, margins, totals and horse racing
export const FREE_LEAGUES = ['E0'];
export const FREE_FOOTBALL = 5;
export const FREE_PER_SPORT = 2;
export const TIERS = ['none', 'free', 'premium'];
const lite = ({ date, time, h, a, p, mk, mb, new: nw, round, score, sp, why }) => ({ date, time, h, a, p, mk, mb, new: nw, round, score, sp, why, lite: true });
const key = (f) => f.date + (f.time || '');

export function gate(sections, tier = 'none') {
  if (tier === 'premium') return sections;
  const need = tier === 'none' ? 'account' : 'lifetime';
  const out = {};
  for (const [k, s] of Object.entries(sections)) {
    if (k === 'racing') { out[k] = { ...s, upcoming: [], locked: (s.upcoming || []).length, need }; continue; }
    if (!s.leagues) { out[k] = s; continue; }
    let keep = new Set();
    if (tier === 'free') {
      if (k === 'football') keep = new Set(s.leagues.filter((l) => FREE_LEAGUES.includes(l.code)).flatMap((l) => l.fixtures).sort((a, b) => key(a).localeCompare(key(b))).slice(0, FREE_FOOTBALL));
      else keep = new Set(s.leagues.flatMap((l) => l.fixtures).sort((a, b) => key(a).localeCompare(key(b))).slice(0, FREE_PER_SPORT));
    }
    out[k] = { ...s, leagues: s.leagues.map((l) => { const free = l.fixtures.filter((f) => keep.has(f)); return { ...l, fixtures: free.map(lite), locked: l.fixtures.length - free.length, need }; }) };
  }
  return out;
}
