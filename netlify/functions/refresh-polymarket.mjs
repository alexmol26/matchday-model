// Hourly: Polymarket's match-winner prices for the leagues we cover.
import { refreshPoly } from '../lib/poly-store.mjs';
export default async () => {
  try { const p = await refreshPoly(); return new Response(`ok polymarket ${p.games.length} games${p.errors.length ? ' | ' + p.errors.join('; ') : ''}`); }
  catch (e) { console.error('polymarket', e.message); return new Response('polymarket failed: ' + e.message, { status: 500 }); }
};
export const config = { schedule: '10 * * * *' };
