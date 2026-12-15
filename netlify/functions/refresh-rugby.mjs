import { store } from '../lib/util.mjs';
import { syncESPN, flatten, ESPN } from '../lib/us-source.mjs';
import { buildMargin, section, SETTINGS } from '../lib/margin-build.mjs';
const COMPS = ['URC', 'PREM', 'TOP14', 'ERCC'];
export default async () => {
  const now = Date.now(); const s = store(); const notes = []; let pool = []; let missing = 0;
  await Promise.all(COMPS.map(async (code) => { try { const arch = (await s.get('espn-' + code, { type: 'json' })) || {}; const r = await syncESPN(code, now, arch, { backfill: 20 }); await s.setJSON('espn-' + code, { days: r.days }); pool.push(...flatten(r.days)); missing += r.missing; } catch (e) { notes.push(code + ' ' + e.message); } }));
  pool.sort((a, b) => a.t - b.t);
  // one rating pool: the Champions Cup links teams from all three leagues
  const leagues = COMPS.map((c) => buildMargin({ code: c, name: ESPN[c].name, games: pool, now, opt: SETTINGS.RUGBY, only: c })).filter((l) => l.fixtures.length || l.track.n);
  if (leagues.length) await s.setJSON('sec-rugby', section('rugby', 'Rugby union', leagues, now, { loading: missing }));
  return new Response('ok rugby ' + leagues.length + (notes.length ? ' | ' + notes.join('; ') : ''));
};
export const config = { schedule: '40 */3 * * *' };
