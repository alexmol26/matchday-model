import { store } from './util.mjs';
import snapshot from './snapshot.json' with { type: 'json' };
export const KEYS = ['football', 'nfl', 'nba', 'nhl', 'rugby', 'racing'];
// Latest data for every sport, falling back to the bundled snapshot.
export async function loadSections() {
  const secs = {};
  try { const s = store(); await Promise.all(KEYS.map(async (k) => { const v = await s.get('sec-' + k, { type: 'json' }); if (v) secs[k] = v; })); } catch {}
  for (const k of KEYS) if (!secs[k] && snapshot.sections[k]) secs[k] = snapshot.sections[k];
  return secs;
}
