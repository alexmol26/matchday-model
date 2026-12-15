// Picks game, for subscribers and the free trial. GET: games, your points and picks. POST {fid, choice}: make a pick.
import { loadSections } from '../lib/sections.mjs';
import { json } from '../lib/auth.mjs';
import { pstore, player as who, blank, games, settle, view, todayCount, DAILY_PICKS } from '../lib/picks.mjs';
export default async (req) => {
  const secs = await loadSections();
  const st = pstore(); const now = Date.now();
  const { id, signedIn } = await who(req); let player = id ? await st.get('p/' + id, { type: 'json' }) : null;
  if (player && settle(player, secs, now)) await st.setJSON('p/' + id, player);
  // Only members get the games list: the points on offer would give the model's chances away.
  const list = id ? games(secs, now) : [];
  const out = (extra = {}, status = 200) => json({ daily: DAILY_PICKS, signedIn, member: !!id, me: view(player, now), games: list.map(({ t, ...g }) => g), ...extra }, status);
  if (req.method === 'GET') return out();
  if (req.method !== 'POST') return json({ error: 'Use GET or POST' }, 405);
  if (!signedIn) return out({ error: 'Create an account and start your free trial to play.', signin: true }, 401);
  if (!id) return out({ error: 'Start your free trial to play.', subscribe: true }, 403);
  let b; try { b = await req.json(); } catch { return json({ error: 'Bad request' }, 400); }
  const g = list.find((x) => x.fid === b.fid);
  const choice = Number(b.choice);
  if (!g) return out({ error: 'That game has started or is no longer open for picks.' }, 400);
  if (![0, 1, 2].includes(choice) || (g.two && choice === 1)) return out({ error: 'Pick a winner.' }, 400);
  if (!player) player = blank(id);
  if (player.picks.some((p) => p.fid === g.fid)) return out({ error: 'You already picked this game.' }, 400);
  if (todayCount(player, now) >= DAILY_PICKS) return out({ error: `That's your ${DAILY_PICKS} picks for today. More tomorrow.` }, 400);
  player.picks.push({ fid: g.fid, sport: g.sport, code: g.code, lg: g.lg, date: g.date, time: g.time, h: g.h, a: g.a, two: g.two, t: g.t, choice, reward: g.rewards[choice], src: g.src, at: now, status: 'open' });
  if (player.picks.length > 300) player.picks = player.picks.slice(-300);
  await st.setJSON('p/' + id, player);
  return out({ ok: true });
};
export const config = { path: '/api/picks' };
