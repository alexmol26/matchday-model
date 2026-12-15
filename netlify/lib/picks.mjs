// Free picks game: no money involved. Players pick a winner; a right pick earns tokens.
// Reward = 10 / chance of that result (bookmaker odds when we have them, otherwise the model),
// so a 70% favourite pays 14 and a 10% outsider pays 100. On average every pick is worth about
// 10 tokens whatever you choose, so 500 tokens for a Premium prediction takes around 50 picks.
import crypto from 'node:crypto';
import { getStore } from '@netlify/blobs';
import { sign, verify, readCookie } from './auth.mjs';
export const UNLOCK_COST = 500;
export const DAILY_PICKS = 5;
export const BASE = 10;
export const MIN_REWARD = 11, MAX_REWARD = 200;
export const PCOOKIE = 'sf_player';
const DAY = 864e5;
export const pstore = () => getStore({ name: 'picks', consistency: 'strong' });
export const reward = (p) => Math.max(MIN_REWARD, Math.min(MAX_REWARD, Math.round(BASE / Math.max(p, 0.01))));
export const dublinDay = (t = Date.now()) => new Date(t).toLocaleDateString('en-CA', { timeZone: 'Europe/Dublin' });
export const kickoff = (f) => Date.parse(f.date + 'T' + (f.time || '12:00') + ':00Z');
export const fid = (sport, code, f) => [sport, code, f.date, f.h, f.a].join('|');

export function playerId(req) { const t = verify(readCookie(req, PCOOKIE)); return t && t.i ? t.i : null; }
export const playerCookie = (id) => `${PCOOKIE}=${sign({ i: id, x: Date.now() + 730 * DAY })}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${730 * 86400}`;
export const newId = () => crypto.randomBytes(12).toString('base64url');
export const blank = (id) => ({ id, created: Date.now(), tokens: 0, picks: [], unlocks: [] });

// Every upcoming game players can pick (not started, within 7 days).
export function games(secs, now = Date.now()) {
  const out = [];
  for (const sport of ['football', 'nfl', 'nba', 'nhl', 'rugby']) {
    const s = secs[sport]; if (!s || !s.leagues) continue;
    for (const l of s.leagues) for (const f of l.fixtures || []) {
      const t = kickoff(f); if (!(t > now + 5 * 60e3 && t < now + 7 * DAY)) continue;
      const two = sport !== 'football';
      const src = f.mk && f.mk.every((x, i) => (two && i === 1) || x > 0) ? 'odds' : 'model';
      const P = src === 'odds' ? f.mk : f.p;
      out.push({ fid: fid(sport, l.code, f), sport, lg: l.name, code: l.code, date: f.date, time: f.time, h: f.h, a: f.a, two, src, rewards: P.map((p, i) => (two && i === 1 ? null : reward(p))), t });
    }
  }
  return out.sort((a, b) => a.t - b.t);
}
// The full fixture (for unlocking) from the ungated sections.
export function findFixture(secs, id) {
  const [sport, code] = id.split('|');
  const l = secs[sport]?.leagues?.find((x) => x.code === code); if (!l) return null;
  const f = l.fixtures.find((x) => fid(sport, code, x) === id);
  return f ? { ...f, lg: l.name, lw: l.why, lt: l.track, sport } : null;
}
// Settles open picks from the latest results. Returns true when anything changed.
export function settle(player, secs, now = Date.now()) {
  let changed = false;
  for (const pk of player.picks) {
    if (pk.status !== 'open' || pk.t > now) continue;
    const s = secs[pk.sport]; const l = s?.leagues?.find((x) => x.code === pk.code);
    const near = (d) => Math.abs(Date.parse(d) - Date.parse(pk.date)) <= 1.5 * DAY;
    const r = (l?.recent || []).find((x) => x.h === pk.h && x.a === pk.a && near(x.date));
    if (r) {
      const o = r.s[0] > r.s[1] ? 0 : r.s[0] === r.s[1] ? 1 : 2;
      if (pk.two && o === 1) pk.status = 'void';
      else if (o === pk.choice) { pk.status = 'won'; player.tokens += pk.reward; }
      else pk.status = 'lost';
      pk.score = r.s; pk.settled = now; changed = true;
    } else if (now - pk.t > 6 * DAY) { pk.status = 'void'; pk.settled = now; changed = true; }
  }
  return changed;
}
export const todayCount = (player, now = Date.now()) => player.picks.filter((p) => dublinDay(p.at) === dublinDay(now)).length;
export function view(player, now = Date.now()) {
  if (!player) return { tokens: 0, left: DAILY_PICKS, picks: [], unlocks: [] };
  return { tokens: player.tokens, left: Math.max(0, DAILY_PICKS - todayCount(player, now)), picks: player.picks.slice(-40).reverse(), unlocks: player.unlocks.map((u) => u.fid) };
}
