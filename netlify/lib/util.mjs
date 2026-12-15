import { getStore } from '@netlify/blobs';
export const store = () => getStore({ name: 'matchday', consistency: 'strong' });
export const DAY = 864e5;
export const r3 = (x) => Math.round(x * 1000) / 1000;
export const iso = (t) => new Date(t).toISOString().slice(0, 10);
export async function get(url, { timeout = 12000, headers = {}, type = 'text' } = {}) {
  const c = new AbortController(); const tm = setTimeout(() => c.abort(), timeout);
  try { const r = await fetch(url, { signal: c.signal, headers: { 'User-Agent': 'Mozilla/5.0 (compatible; matchday-model)', ...headers } }); if (!r.ok) throw new Error(`${r.status} ${url}`); return type === 'json' ? await r.json() : await r.text(); }
  finally { clearTimeout(tm); }
}
export async function pool(items, n, fn) { const out = new Array(items.length); let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; try { out[k] = await fn(items[k]); } catch (e) { out[k] = { error: String(e.message || e) }; } } })); return out; }
// Shared scorecard for 2- or 3-way predictions. probs: [home, draw, away] (draw 0 for 2-way); outcome index; optional market probs.
export function scorecard(rows) {
  let n = 0, hit = 0, ll = 0, mn = 0, mhit = 0, mll = 0, bets = 0, ret = 0;
  for (const r of rows) {
    const P = r.p, o = r.o; n++; if (P.indexOf(Math.max(...P)) === o) hit++; ll -= Math.log(Math.max(P[o], 1e-6));
    if (r.mk) { mn++; if (r.mk.indexOf(Math.max(...r.mk)) === o) mhit++; mll -= Math.log(Math.max(r.mk[o], 1e-6));
      if (r.odds) for (let k = 0; k < P.length; k++) if (r.odds[k] > 1 && P[k] * r.odds[k] > 1.1) { bets++; if (k === o) ret += r.odds[k]; } }
  }
  return { n, hit: n ? r3(hit / n) : null, ll: n ? r3(ll / n) : null, mn, mhit: mn ? r3(mhit / mn) : null, mll: mn ? r3(mll / mn) : null, bets, roi: bets ? r3((ret - bets) / bets) : null };
}
export function calibration(rows) {
  return [[0.3, 0.4], [0.4, 0.5], [0.5, 0.6], [0.6, 0.7], [0.7, 0.8], [0.8, 1.01]].map(([lo, hi]) => { let n = 0, w = 0, s = 0; for (const r of rows) { const m = Math.max(...r.p); if (m >= lo && m < hi) { n++; s += m; if (r.p.indexOf(m) === r.o) w++; } } return { lo, hi, n, pred: n ? r3(s / n) : null, act: n ? r3(w / n) : null }; }).filter((b) => b.n >= 5);
}
