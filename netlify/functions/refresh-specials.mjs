// Ten minutes after each racing refresh: settles finished special picks and adds new ones for the day.
import { store } from '../lib/util.mjs';
import { loadSections } from '../lib/sections.mjs';
import { loadPoly } from '../lib/poly-store.mjs';
import { applyPolymarket } from '../lib/polymarket.mjs';
import { addSpecials, settleSpecials } from '../lib/specials.mjs';
export default async () => {
  const now = Date.now(), s = store();
  const [secs, poly, log, saved] = await Promise.all([loadSections(), loadPoly(), s.get('racing-log', { type: 'json' }), s.get('specials', { type: 'json' })]);
  applyPolymarket(secs, poly);
  const ledger = saved || { picks: [], totals: {} };
  const settled = settleSpecials(ledger, secs, log, now), added = addSpecials(ledger, secs, log, now);
  ledger.updated = new Date(now).toISOString(); await s.setJSON('specials', ledger);
  return new Response(`ok specials: ${added} added, ${settled} settled, ${ledger.picks.filter((p) => p.status === 'open').length} open`);
};
export const config = { schedule: '10 7,9,11,13,15,17,19,21 * * *' };
