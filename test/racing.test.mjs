// Run with: node --test test/racing.test.mjs (takes about 15 seconds: the refresh waits between requests)
import test from 'node:test';
import assert from 'node:assert/strict';
import { refreshRacing, racingSection } from '../netlify/lib/racing.mjs';

test('predictions survive a refresh and every result on a busy day is graded', async () => {
  process.env.RACING_API_USERNAME = 'test'; process.env.RACING_API_PASSWORD = 'test';
  const now = Date.now(), day = new Date(now).toISOString().slice(0, 10), N = 56; let finished = false;
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = new URL(url), q = u.searchParams; let body;
    if (u.pathname === '/v1/racecards/free') body = { racecards: q.get('day') === 'today' && q.get('region_codes') === 'gb' ? Array.from({ length: N }, (_, i) => ({ race_id: 'r' + i, date: day, off_time: '1:30', off_dt: `${day}T13:30:00+00:00`, course: 'Ascot', region: 'GB', race_name: 'Test', runners: [1, 2, 3].map((k) => ({ horse: 'H' + k, horse_id: `h${i}_${k}`, number: '' + k, ofr: k === 3 ? '-' : '' + (80 + k * 5), form: k === 3 ? null : '12-' + k, last_run: '14' })) })) : [] };
    else body = { results: finished && q.get('region') === 'gb' ? Array.from({ length: N }, (_, i) => ({ race_id: 'r' + i, runners: [{ horse_id: `h${i}_2`, position: '1' }] })).slice(0, +(q.get('limit') || 50)) : [] };
    return new Response(JSON.stringify(body));
  };
  try {
    let s = await refreshRacing({}, now); let sec = racingSection(s, now);
    assert.deepEqual(s.errors, []); assert.equal(sec.upcoming.length, N);
    assert.ok(Math.abs(sec.upcoming[0].runners.reduce((a, r) => a + r.p, 0) - 1) < 0.01);
    const before = sec.upcoming[0].runners.find((r) => r.h === 'H2').p;
    finished = true; s = await refreshRacing(s, now); sec = racingSection(s, now);
    assert.equal(sec.upcoming.length, 0); assert.equal(sec.track.n, N); assert.equal(sec.recent[0].winP, before);
  } finally { globalThis.fetch = real; }
});

test('non-runners and reserves get no chance, and runner details reach the page', async () => {
  const { features, notes } = await import('../netlify/lib/racing.mjs');
  const f = features({ runners: [
    { horse: 'A', horse_id: 'a', number: '1', ofr: '100', form: '21', last_run: '14', lbs: '154', age: '6', sex: 'gelding', jockey: 'J One(7)', trainer: 'T1', draw: '', headgear: 'tp' },
    { horse: 'B', horse_id: 'b', number: '2', ofr: '-', form: null, last_run: '', lbs: '140', jockey: 'J Two', trainer: 'T2' },
    { horse: 'C', horse_id: 'c', number: 'NR', ofr: '120' }, { horse: 'D', horse_id: 'd', number: 'R1', ofr: '120' }] });
  assert.deepEqual(f.map((u) => u.h), ['A', 'B']);
  assert.equal(f[0].d.lbs, 154); assert.equal(f[0].d.days, 14); assert.equal('draw' in f[0].d, false); assert.equal('or' in f[1].d, false);
  f[0].p = 0.7; f[1].p = 0.3;
  const n = notes({ date: 'x', course: 'y', runners: f }, { j: {}, tr: {} });
  assert.ok(n.some((t) => t === 'Won last time out: A.')); assert.ok(n[0].startsWith('A stands out'));
});

test('a rating only helps after the weight carried is taken off', async () => {
  const { features, probs, DEFAULT_W } = await import('../netlify/lib/racing.mjs');
  const run = (lbs) => { const f = features({ runners: [120, 110, 100].map((or, i) => ({ horse: 'H' + i, horse_id: 'h' + i, number: '' + (i + 1), ofr: '' + or, lbs: lbs[i], form: '5', last_run: '20' })) }); return probs(f.map((u) => u.x), DEFAULT_W); };
  const handicap = run(['168', '158', '148']); assert.ok(Math.abs(handicap[0] - handicap[2]) < 1e-9); // weights cancel the ratings
  const level = run(['154', '154', '154']); assert.ok(level[0] > 0.6 && level[0] > level[1] && level[1] > level[2]);
  const missing = run([undefined, '154', '154']); assert.ok(missing.every(Number.isFinite));
});
