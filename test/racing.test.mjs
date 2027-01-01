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
