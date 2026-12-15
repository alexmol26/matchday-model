import { store } from '../lib/util.mjs';
const KEYS = ['football', 'nfl', 'nba', 'nhl', 'rugby', 'racing'];
export default async () => {
  const s = store(); const secs = {};
  await Promise.all(KEYS.map(async (k) => { const v = await s.get('sec-' + k, { type: 'json' }); if (v) secs[k] = v; }));
  if (!Object.keys(secs).length) return new Response(JSON.stringify({ empty: true }), { status: 404, headers: { 'Content-Type': 'application/json' } });
  return new Response(JSON.stringify({ sections: secs }), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300' } });
};
export const config = { path: '/api/site' };
