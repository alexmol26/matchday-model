// The latest Polymarket prices, saved by the refresh-polymarket schedule.
import { store } from './util.mjs';
import { fetchPolymarket } from './polymarket.mjs';
export async function loadPoly() { try { return await store().get('polymarket', { type: 'json' }); } catch { return null; } }
export async function refreshPoly(now = Date.now()) { const p = await fetchPolymarket(now); if (p.games.length || !p.errors.length) await store().setJSON('polymarket', p); return p; }
