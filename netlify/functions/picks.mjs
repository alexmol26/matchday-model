// Free picks game. GET: games, your tokens and picks. POST {fid, choice}: make a pick.
import crypto from 'node:crypto';
import { loadSections } from '../lib/sections.mjs';
import { json } from '../lib/auth.mjs';
import { pstore, playerId, playerCookie, newId, blank, games, settle, view, findFixture, todayCount, DAILY_PICKS, UNLOCK_COST, dublinDay } from '../lib/picks.mjs';
const rules = { unlockCost: UNLOCK_COST, daily: DAILY_PICKS };
export default async (req) => {
  const secs = await loadSections();
  const st = pstore(); const now = Date.now();
  let id = playerId(req); let player = id ? await st.get('p/' + id, { type: 'json' }) : null;
  if (player && settle(player, secs, now)) await st.setJSON('p/' + id, player);
  const list = games(secs, now);
  const out = (extra = {}, status = 200, cookie) => json({ ...rules, me: view(player, now), games: list.map(({ t, ...g }) => g), unlocked: player ? player.unlocks.map((u) => findFixture(secs, u.fid) || u.card).filter(Boolean) : [], ...extra }, status, cookie ? { 'Set-Cookie': cookie } : {});
  if (req.method === 'GET') return out();
  if (req.method !== 'POST') return json({ error: 'Use GET or POST' }, 405);
  let b; try { b = await req.json(); } catch { return json({ error: 'Bad request' }, 400); }
  const g = list.find((x) => x.fid === b.fid);
  const choice = Number(b.choice);
  if (!g) return out({ error: 'That game has started or is no longer open for picks.' }, 400);
  if (![0, 1, 2].includes(choice) || (g.two && choice === 1)) return out({ error: 'Pick a winner.' }, 400);
  let cookie;
  if (!player) {
    // Limit new players per connection per day, so tokens can't be farmed with fresh browsers.
    const ip = req.headers.get('x-nf-client-connection-ip') || req.headers.get('x-forwarded-for') || 'unknown';
    const k = `ip/${dublinDay(now)}/${crypto.createHash('sha256').update(ip).digest('hex').slice(0, 24)}`;
    const n = Number(await st.get(k)) || 0;
    if (n >= 3) return out({ error: 'Too many new players from this connection today. Please try again tomorrow.' }, 429);
    await st.set(k, String(n + 1));
    id = newId(); player = blank(id); cookie = playerCookie(id);
  }
  if (player.picks.some((p) => p.fid === g.fid)) return out({ error: 'You already picked this game.' }, 400, cookie);
  if (todayCount(player, now) >= DAILY_PICKS) return out({ error: `That's your ${DAILY_PICKS} picks for today. More tomorrow.` }, 400, cookie);
  player.picks.push({ fid: g.fid, sport: g.sport, code: g.code, lg: g.lg, date: g.date, time: g.time, h: g.h, a: g.a, two: g.two, t: g.t, choice, reward: g.rewards[choice], src: g.src, at: now, status: 'open' });
  if (player.picks.length > 300) player.picks = player.picks.slice(-300);
  await st.setJSON('p/' + id, player);
  return out({ ok: true }, 200, cookie);
};
export const config = { path: '/api/picks' };
