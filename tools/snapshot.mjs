// Builds netlify/lib/snapshot.json from local data files (used as a fallback before the first scheduled refresh).
// Usage: node tools/snapshot.mjs <football csv files...> --nfl <games.csv> --now 2026-12-15
import fs from 'fs';
import { parseCSV } from '../netlify/lib/football-source.mjs';
import { buildFootball } from '../netlify/lib/football-build.mjs';
import { buildMargin, section, SETTINGS } from '../netlify/lib/margin-build.mjs';
const args = process.argv.slice(2); const get = (k) => { const i = args.indexOf(k); return i >= 0 ? args.splice(i, 2)[1] : null; };
const now = Date.parse((get('--now') || new Date().toISOString().slice(0, 10)) + 'T00:00:00Z'); const nfl = get('--nfl'); const fx = get('--fixtures'); const espn = get('--espn'); const racing = get('--racing'); const out = get('--out') || 'netlify/lib/snapshot.json';
const H = 'Div,Date,HomeTeam,AwayTeam,FTHG,FTAG,AvgH,AvgD,AvgA,Avg>2.5,Avg<2.5,P>2.5,P<2.5\n';
const games = args.flatMap((f) => parseCSV(H + fs.readFileSync(f, 'utf8'))).filter((g) => g.hg != null);
const cache = JSON.parse(fs.readFileSync('netlify/lib/mx-seed.json', 'utf8'));
const fixtures = fx ? JSON.parse(fs.readFileSync(fx, 'utf8')) : [];
const secs = { football: buildFootball(games, fixtures, now, cache, 60000) };
if (nfl) {
  const L = fs.readFileSync(nfl, 'utf8').trim().split('\n'); const h = L[0].split(','); const ix = (n) => h.indexOf(n);
  const { loadNFL } = await import('../netlify/lib/us-source.mjs');
  globalThis.fetch = async () => ({ ok: true, text: async () => L.join('\n') });
  const g = await loadNFL();
  secs.nfl = section('nfl', 'American football', [buildMargin({ code: 'NFL', name: 'NFL', games: g, now, opt: SETTINGS.NFL })], now);
}
if (espn) {
  const { ESPN } = await import('../netlify/lib/us-source.mjs');
  const rows = fs.readFileSync(espn, 'utf8').trim().split('\n').map((l) => { const [lg, id, dt, h, a, hs, as, st, n] = l.split('|'); return { lg, id, t: Date.parse(dt), h, a, hs: st === 'post' ? +hs : null, as: st === 'post' ? +as : null, n: +n, st }; }).filter((g) => g.h && g.a);
  const by = (c) => rows.filter((g) => g.lg === c).sort((a, b) => a.t - b.t);
  secs.nba = section('nba', 'Basketball', [buildMargin({ code: 'NBA', name: 'NBA', games: by('NBA'), now, opt: SETTINGS.NBA })], now);
  secs.nhl = section('nhl', 'Ice hockey', [buildMargin({ code: 'NHL', name: 'NHL', games: by('NHL'), now, opt: SETTINGS.NHL })], now);
  const pool = rows.filter((g) => ['URC', 'PREM', 'TOP14', 'ERCC'].includes(g.lg)).sort((a, b) => a.t - b.t);
  secs.rugby = section('rugby', 'Rugby union', ['URC', 'PREM', 'TOP14', 'ERCC'].map((c) => buildMargin({ code: c, name: ESPN[c].name, games: pool, now, opt: SETTINGS.RUGBY, only: c })).filter((l) => l.fixtures.length || l.track.n), now);
}
secs.racing = { sport: 'racing', name: 'Horse racing', connected: false, updated: new Date(now).toISOString() };
fs.writeFileSync(out, JSON.stringify({ snapshot: true, sections: secs }));
console.log('wrote', out, Object.keys(secs), fs.statSync(out).size);
