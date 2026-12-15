import { store } from '../lib/util.mjs';
import { loadResults, loadFixtures } from '../lib/football-source.mjs';
import { buildFootball } from '../lib/football-build.mjs';
import seed from '../lib/mx-seed.json' with { type: 'json' };

export default async () => {
  const now = Date.now(); const s = store();
  const { games, errors } = await loadResults(now);
  if (!games.length) return new Response('no football data: ' + errors.join('; '), { status: 502 });
  let fixtures = []; try { fixtures = await loadFixtures(now, games); } catch (e) { errors.push('fixtures ' + e.message); }
  const cache = { ...seed, ...((await s.get('mx-cache', { type: 'json' })) || {}) };
  const sec = buildFootball(games, fixtures, now, cache, 9000);
  sec.errors = errors;
  await s.setJSON('mx-cache', cache);
  await s.setJSON('sec-football', sec);
  return new Response(`ok ${sec.leagues.length} leagues, ${sec.leagues.reduce((a, l) => a + l.fixtures.length, 0)} fixtures, ${sec.fresh} new prices`);
};
export const config = { schedule: '5 5,11,17,22 * * *' };
