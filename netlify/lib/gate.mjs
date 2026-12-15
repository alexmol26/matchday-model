// What each visitor sees. Track records and past results are always public; upcoming predictions are not.
//   none:    signed out. No predictions, only how many there are.
//   account: signed in without a trial or subscription. The same as signed out, with a "start your free trial" button.
//   premium: on the free trial or subscribed. Everything.
export const TIERS = ['none', 'account', 'premium'];

export function gate(sections, tier = 'none') {
  if (tier === 'premium') return sections;
  const need = tier === 'none' ? 'account' : 'subscribe';
  const out = {};
  for (const [k, s] of Object.entries(sections)) {
    if (k === 'racing') { out[k] = { ...s, upcoming: [], locked: (s.upcoming || []).length, need }; continue; }
    if (!s.leagues) { out[k] = s; continue; }
    out[k] = { ...s, leagues: s.leagues.map((l) => ({ ...l, fixtures: [], locked: (l.fixtures || []).length, need })) };
  }
  return out;
}
