// The Polymarket page: Polymarket's live chances next to ours for every game we can match.
// Signed out: Polymarket's prices only. Free account and members: ours too.
import { json } from '../lib/auth.mjs';
import { current, tierOf } from '../lib/users.mjs';
import { loadSections } from '../lib/sections.mjs';
import { loadPoly, refreshPoly } from '../lib/poly-store.mjs';
import { applyPolymarket, MIN_LIQ } from '../lib/polymarket.mjs';
export default async (req) => {
  const [secs, u] = await Promise.all([loadSections(), current(req)]);
  let poly = await loadPoly();
  // first visit after a deploy, or the schedule has stalled: fetch now
  if (!poly || Date.now() - Date.parse(poly.updated) > 3 * 3600e3) { try { poly = (await Promise.race([refreshPoly(), new Promise((r) => setTimeout(() => r(null), 8000))])) || poly; } catch (e) { console.error('polymarket', e.message); } }
  applyPolymarket(secs, poly);
  const tier = tierOf(u); const show = tier !== 'none'; const now = Date.now();
  const games = [];
  for (const [sport, s] of Object.entries(secs)) {
    if (!s || !s.leagues) continue;
    for (const l of s.leagues) for (const f of l.fixtures || []) {
      if (!f.pm) continue; const t = Date.parse(f.date + 'T' + (f.time || '12:00') + ':00Z'); if (!(t > now)) continue; // not started yet: in-play prices move with the score
      const ours = f.p0 || f.p;
      games.push({ sport, code: l.code, lg: l.name, date: f.date, time: f.time, h: f.h, a: f.a, two: sport !== 'football', pm: f.pm, liq: f.pmLiq, vol: f.pmVol, thin: (f.pmLiq || 0) < MIN_LIQ,
        ours: show ? ours : null, final: show ? f.p : null, mixed: !!f.pmb, gap: show ? Math.round(Math.max(...ours.map((v, i) => Math.abs(v - f.pm[i]))) * 100) : null });
    }
  }
  games.sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
  return json({ tier, signedIn: !!u, updated: poly ? poly.updated : null, games }, 200, { 'Cache-Control': 'private, no-store' });
};
export const config = { path: '/api/polymarket' };
