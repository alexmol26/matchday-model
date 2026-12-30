// What each visitor sees. Track records, past results and the daily free picks are always public.
//   none:    signed out. No upcoming predictions beyond the free picks, only how many there are.
//   account: a free account (no card). Every game's win chances and the picks game, without the detail.
//   premium: on the free trial or subscribed. Everything.
export const TIERS = ['none', 'account', 'premium'];
// The parts of a prediction a free account sees.
const lite = (f) => ({ date: f.date, time: f.time, h: f.h, a: f.a, round: f.round, p: f.p, new: f.new, lite: true });

export function gate(sections, tier = 'none') {
  if (tier === 'premium') return sections;
  const out = {};
  for (const [k, s] of Object.entries(sections)) {
    if (k === 'racing') { out[k] = { ...s, upcoming: [], locked: (s.upcoming || []).length, need: tier === 'none' ? 'account' : 'subscribe' }; continue; }
    if (!s.leagues) { out[k] = s; continue; }
    out[k] = { ...s, leagues: s.leagues.map((l) => tier === 'account'
      ? { ...l, fixtures: (l.fixtures || []).map(lite), need: 'subscribe' }
      : { ...l, fixtures: [], locked: (l.fixtures || []).length, need: 'account' }) };
  }
  return out;
}
