// Spend tokens to unlock the full Premium prediction for one game.
import { loadSections } from '../lib/sections.mjs';
import { json } from '../lib/auth.mjs';
import { pstore, playerId, findFixture, kickoff, UNLOCK_COST } from '../lib/picks.mjs';
export default async (req) => {
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405);
  const id = await playerId(req); if (!id) return json({ error: 'Create a free account to play.', signin: true }, 401);
  const st = pstore(); const player = await st.get('p/' + id, { type: 'json' });
  if (!player) return json({ error: 'Make some picks first to earn tokens.' }, 401);
  let b; try { b = await req.json(); } catch { return json({ error: 'Bad request' }, 400); }
  const secs = await loadSections();
  const f = findFixture(secs, String(b.fid || ''));
  if (!f || kickoff(f) < Date.now()) return json({ error: 'That game has started or is no longer available.' }, 400);
  if (player.unlocks.some((u) => u.fid === b.fid)) return json({ ok: true, card: f });
  if (player.tokens < UNLOCK_COST) return json({ error: `You need ${UNLOCK_COST} tokens. You have ${player.tokens}.` }, 400);
  player.tokens -= UNLOCK_COST;
  player.unlocks.push({ fid: b.fid, at: Date.now(), card: f });
  if (player.unlocks.length > 50) player.unlocks = player.unlocks.slice(-50);
  await st.setJSON('p/' + id, player);
  return json({ ok: true, card: f, tokens: player.tokens });
};
export const config = { path: '/api/unlock' };
