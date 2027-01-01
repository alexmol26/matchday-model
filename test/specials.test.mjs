// Run with: node --test test/specials.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { gameFacts, formOf, parseInjuries, injuryFacts } from '../netlify/lib/facts.mjs';
import { addSpecials, settleSpecials, specialsView, sportDay, daysToPick } from '../netlify/lib/specials.mjs';
const DAY = 864e5, now = Date.parse('2027-01-02T09:10:00Z');
const runner = (id, no, p, form, or, days = 20) => ({ id, no: '' + no, h: 'Horse ' + no, tr: 'T' + no, j: 'J', form, p, d: { or, days } });
const log = () => ({ races: { r1: { id: 'r1', date: '2027-01-02', dt: '2027-01-02T14:00:00+00:00', course: 'Naas', name: 'Chase', win: null, runners: [runner('a', 1, 0.4, '121', 120), runner('b', 2, 0.25, '345', 118), runner('c', 3, 0.15, '000', 100), runner('d', 4, 0.083, '4211', 119), runner('e', 5, 0.117, 'P00', 101)] } } });
const game = { date: '2027-01-02', time: '15:00', h: 'Reds', a: 'Blues', p: [0.55, 0.25, 0.2], od: [1.7, 3.8, 5], own: [0.48, 0.25, 0.27], mk: [0.57, 0.25, 0.18], fm: [0.6, 2.2], facts: [['a', true, 'Blues have won 4 in a row.'], ['h', true, 'Reds have won 6 of their last 10 at home.']] };
const secs = (over = {}, recent = []) => ({ football: { leagues: [{ code: 'E0', name: 'Premier League', fixtures: [{ ...game, ...over }], recent }] } });

test('racing: a best pick, and a supported outsider with its number and reasons', () => {
  const L = { picks: [], totals: {} }; addSpecials(L, {}, log(), now);
  const out = L.picks.find((p) => p.kind === 'outsider'); assert.equal(out, undefined, 'one pick per race: the clear favourite took it');
  const l2 = log(); l2.races.r1.runners[0].p = 0.27; const M = { picks: [], totals: {} }; addSpecials(M, {}, l2, now);
  const o = M.picks.find((p) => p.kind === 'outsider'); assert.equal(o.no, '4'); assert.ok(o.price > 12 && o.price < 12.1); assert.ok(o.why.length >= 2); assert.equal(M.picks.length, 1);
});
test('football outsider needs better form and our ratings above the market', () => {
  const pick = (over) => { const L = { picks: [], totals: {} }; addSpecials(L, secs(over), null, now); return L.picks.find((p) => p.kind === 'outsider'); };
  const lo = { p: [0.45, 0.3, 0.25] }; const o = pick(lo);
  assert.equal(o.name, 'Blues'); assert.equal(o.price, 5); assert.equal(o.src, 'bookmakers'); assert.deepEqual(o.against, ['Reds have won 6 of their last 10 at home.']);
  assert.equal(pick({ ...lo, fm: [2.4, 2.2] }), undefined); assert.equal(pick({ ...lo, own: [0.6, 0.25, 0.15] }), undefined); assert.equal(pick({ ...lo, facts: undefined }), undefined);
});
test('picks are kept, not doubled, then settled once', () => {
  const L = { picks: [], totals: {} }, s = secs({ p: [0.45, 0.3, 0.25] }), g = log(); g.races.r1.runners[0].p = 0.27;
  assert.equal(addSpecials(L, s, g, now), 2); g.races.r1.runners[3].p = 0.01; assert.equal(addSpecials(L, s, g, now + 36e5), 0);
  g.races.r1.win = 'a'; const later = now + 12 * 36e5; const done = secs({}, [{ date: '2027-01-02', h: 'Reds', a: 'Blues', s: [0, 1] }]);
  assert.equal(settleSpecials(L, done, g, later), 2); assert.equal(settleSpecials(L, done, g, later), 0);
  assert.deepEqual(L.picks.map((p) => p.status).sort(), ['lost', 'won']); assert.equal(L.totals['games-outsider'].won, 1); assert.equal(L.totals['racing-outsider'].n, 1);
});
test('a non-runner is void and does not count', () => {
  const g = log(), L = { picks: [], totals: {} }; addSpecials(L, {}, g, now); g.races.r1.runners.shift(); settleSpecials(L, {}, g, now + 36e5);
  assert.equal(L.picks[0].status, 'void'); assert.deepEqual(L.totals, {});
});
test('only Premium gets open picks', () => {
  const L = { picks: [], totals: {} }; addSpecials(L, secs(), log(), now);
  for (const t of ['none', 'account']) { const v = specialsView(L, t, now); assert.equal(v.open.length, 0); assert.equal(v.n, 2); assert.ok(!/Horse 1|Reds/.test(JSON.stringify(v))); }
  assert.equal(specialsView(L, 'premium', now).open.length, 2);
});
test('late US games belong to the evening before, and tomorrow is picked from 6pm', () => {
  assert.equal(sportDay(Date.parse('2027-01-03T02:00:00Z')), '2027-01-02');
  assert.equal(daysToPick(now).length, 1); assert.equal(daysToPick(Date.parse('2027-01-02T19:10:00Z')).length, 2);
});
test('facts: streaks, back-to-back nights and injuries', () => {
  const t = Date.parse('2027-01-02T20:00:00Z'); const g = (d, h, a, hs, as) => ({ t: t - d * DAY, h, a, hs, as });
  const played = [g(1, 'X', 'Z', 100, 90), g(3, 'X', 'W', 100, 90), g(5, 'Q', 'X', 80, 90), g(4, 'Y', 'Q', 80, 90), g(6, 'Y', 'W', 80, 90), g(8, 'Z', 'Y', 99, 90)];
  const f = gameFacts({ code: 'NBA', t, h: 'X', a: 'Y', played, sched: played }).map((x) => x[2]).join(' ');
  assert.match(f, /X have won 3 in a row/); assert.match(f, /Y have lost 3 in a row/); assert.match(f, /X also play the night before/);
  assert.deepEqual(formOf({ t, h: 'X', a: 'Y', played }), [3, 0]);
  const inj = parseInjuries({ injuries: [{ displayName: 'X', injuries: [{ status: 'Out', date: '2027-01-01T00:00Z', athlete: { displayName: 'A Player', position: { abbreviation: 'G' } } }, { status: 'Day-To-Day', athlete: { displayName: 'B' } }] }] });
  assert.match(injuryFacts(inj, 'X', 'Y')[0][2], /X injury list: A Player\./); assert.deepEqual(parseInjuries({}), {});
});
