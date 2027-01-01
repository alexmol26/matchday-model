import { store } from '../lib/util.mjs';
import { loadNFL, syncESPN, flatten, ESPN, loadInjuries } from '../lib/us-source.mjs';
import { buildMargin, section, SETTINGS } from '../lib/margin-build.mjs';

export default async () => {
  const now = Date.now(); const s = store(); const notes = []; const out = {};
  const tasks = [
    (async () => { try { const [g, injuries] = await Promise.all([loadNFL(), loadInjuries('NFL')]); if (!injuries) notes.push('NFL no injury list'); out.nfl = section('nfl', 'American football', [buildMargin({ code: 'NFL', name: 'NFL', games: g, now, opt: SETTINGS.NFL, injuries })], now); } catch (e) { notes.push('NFL ' + e.message); } })(),
    ...['NBA', 'NHL'].map(async (code) => { try {
      const arch = (await s.get('espn-' + code, { type: 'json' })) || {}; const [r, injuries] = await Promise.all([syncESPN(code, now, arch), loadInjuries(code)]); if (!injuries) notes.push(code + ' no injury list');
      await s.setJSON('espn-' + code, { days: r.days });
      const lg = buildMargin({ code, name: ESPN[code].name, games: flatten(r.days), now, opt: SETTINGS[code], injuries });
      out[code.toLowerCase()] = section(code === 'NBA' ? 'nba' : 'nhl', code === 'NBA' ? 'Basketball' : 'Ice hockey', [lg], now, { loading: r.missing > 0 ? r.missing : 0 });
    } catch (e) { notes.push(code + ' ' + e.message); } }),
  ];
  await Promise.all(tasks);
  // only replace a sport's saved section when the new one has games in it
  for (const [k, v] of Object.entries(out)) if (v.leagues.some((l) => l.track.n || l.fixtures.length)) await s.setJSON('sec-' + k, v); else notes.push(k + ' empty, kept previous');
  return new Response('ok ' + Object.keys(out).join(',') + (notes.length ? ' | ' + notes.join('; ') : ''));
};
export const config = { schedule: '20 */3 * * *' };
