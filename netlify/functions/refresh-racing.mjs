import { store } from '../lib/util.mjs';
import { connected, refreshRacing, racingSection } from '../lib/racing.mjs';
export default async () => {
  const now = Date.now(); const s = store();
  if (!connected()) { await s.setJSON('sec-racing', { sport: 'racing', name: 'Horse racing', connected: false, updated: new Date(now).toISOString() }); return new Response('racing not connected'); }
  const state = (await s.get('racing-log', { type: 'json' })) || {};
  const r = await refreshRacing(state, now);
  await s.setJSON('racing-log', { races: r.races, w: r.w, learned: r.learned });
  const sec = racingSection(r, now); sec.errors = r.errors;
  await s.setJSON('sec-racing', sec);
  return new Response(`ok racing ${sec.upcoming.length} upcoming, ${sec.track.n} graded` + (r.errors.length ? ' | ' + r.errors.join('; ') : ''));
};
export const config = { schedule: '0 7,9,11,13,15,17,19,21 * * *' };
