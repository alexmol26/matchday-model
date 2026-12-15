// Points-based team ratings for basketball, American football, ice hockey and rugby.
// Each team has an offence and defence rating fitted by time-weighted ridge regression on points scored.
// Win chance comes from the predicted margin and the spread of past margins (normal approximation).
export const DAY = 864e5;
const erf = (x) => { const t = 1 / (1 + 0.3275911 * Math.abs(x)); const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); return x >= 0 ? y : -y; };
export const Phi = (z) => 0.5 * (1 + erf(z / Math.SQRT2));

// Inverse normal CDF (Acklam) for turning bookmaker win chances into an expected margin.
export function invPhi(p) { const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239], b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572], c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783], d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const q = Math.min(Math.max(p, 1e-6), 1 - 1e-6); if (q < 0.02425) { const r = Math.sqrt(-2 * Math.log(q)); return (((((c[0] * r + c[1]) * r + c[2]) * r + c[3]) * r + c[4]) * r + c[5]) / ((((d[0] * r + d[1]) * r + d[2]) * r + d[3]) * r + 1); }
  if (q > 1 - 0.02425) return -invPhi(1 - q); const r = q - 0.5, t = r * r; return (((((a[0] * t + a[1]) * t + a[2]) * t + a[3]) * t + a[4]) * t + a[5]) * r / (((((b[0] * t + b[1]) * t + b[2]) * t + b[3]) * t + b[4]) * t + 1); }

export function fit(games, now, { half = 90, lambda = 4, alpha = 1, msig = 13 } = {}) {
  const g = games.filter((x) => x.t < now && x.hs != null).map((x) => { let hs = x.hs, as = x.as;
    if (alpha < 1 && x.oH > 1 && x.oA > 1) { const s = 1 / x.oH + 1 / x.oA; const mm = msig * invPhi(1 / x.oH / s); const d = (1 - alpha) * ((hs - as) - mm) / 2; hs -= d; as += d; }
    return { ...x, rh: x.hs, ra: x.as, hs, as, w: Math.pow(0.5, (now - x.t) / DAY / half) }; });
  const teams = [...new Set(g.flatMap((x) => [x.h, x.a]))];
  const O = {}, Dd = {}; for (const t of teams) { O[t] = 0; Dd[t] = 0; }
  let sw = 0, sp = 0; for (const x of g) { sw += 2 * x.w; sp += x.w * (x.hs + x.as); }
  const mu = sw ? sp / sw : 0; let H = 0;
  for (let it = 0; it < 40; it++) {
    // home advantage (split equally between both scores)
    let nh = 0, dh = 0; for (const x of g) { if (x.n) continue; nh += x.w * ((x.hs - mu - O[x.h] + Dd[x.a]) - (x.as - mu - O[x.a] + Dd[x.h])); dh += 2 * x.w; } H = dh ? nh / dh : 0;
    const no = {}, dn = {}; for (const t of teams) { no[t] = 0; dn[t] = lambda; }
    for (const x of g) { const hh = x.n ? 0 : H; no[x.h] += x.w * (x.hs - mu - hh + Dd[x.a]); dn[x.h] += x.w; no[x.a] += x.w * (x.as - mu + hh + Dd[x.h]); dn[x.a] += x.w; }
    for (const t of teams) O[t] = no[t] / dn[t];
    const nd = {}, dd = {}; for (const t of teams) { nd[t] = 0; dd[t] = lambda; }
    for (const x of g) { const hh = x.n ? 0 : H; nd[x.a] += x.w * (mu + hh + O[x.h] - x.hs); dd[x.a] += x.w; nd[x.h] += x.w * (mu - hh + O[x.a] - x.as); dd[x.h] += x.w; }
    for (const t of teams) Dd[t] = nd[t] / dd[t];
  }
  let rs = 0, rw = 0; for (const x of g) { const p = pm(x.h, x.a, x.n); rs += x.w * ((x.rh - x.ra) - (p.sh - p.sa)) ** 2; rw += x.w; }
  function pm(h, a, n) { const hh = n ? 0 : H; return { sh: mu + hh + (O[h] ?? 0) - (Dd[a] ?? 0), sa: mu - hh + (O[a] ?? 0) - (Dd[h] ?? 0) }; }
  const sigma = rw > 5 ? Math.sqrt(rs / rw) : 12;
  return { O, D: Dd, H, mu, sigma, n: g.length, pm };
}

export function predict(M, h, a, n = 0, drawWidth = 0) {
  const { sh, sa } = M.pm(h, a, n); const mar = sh - sa;
  let pH = Phi((mar - drawWidth) / M.sigma), pA = 1 - Phi((mar + drawWidth) / M.sigma), pD = drawWidth ? 1 - pH - pA : 0;
  if (!drawWidth) { pA = 1 - pH; }
  return { pH, pD, pA, sh, sa, margin: mar, total: sh + sa };
}

// Mix the model's win chance with the bookmakers' (log-odds average, weight w on the market),
// then move the predicted score so it agrees with the mixed chance (same total, new margin).
export function blend(p, M, oH, oA, w = 0) {
  if (!w || !(oH > 1 && oA > 1) || p.pD) return p; const s = 1 / oH + 1 / oA, mk = 1 / oH / s;
  const c = (q) => Math.min(Math.max(q, 1e-4), 1 - 1e-4), lo = (q) => Math.log(c(q) / (1 - c(q)));
  const pH = 1 / (1 + Math.exp(-((1 - w) * lo(p.pH) + w * lo(mk)))); const margin = M.sigma * invPhi(pH);
  return { ...p, pH, pA: 1 - pH, margin, sh: (p.total + margin) / 2, sa: (p.total - margin) / 2, mb: true };
}

export function backtest(games, from, to, opt, drawWidth = 0) {
  const w = opt && opt.w || 0;
  const out = []; for (let cut = from; cut < to; cut += 7 * DAY) { const M = fit(games, cut, opt); if (M.n < 20) continue; for (const x of games) if (x.hs != null && x.t >= cut && x.t < cut + 7 * DAY && x.t < to) out.push({ m: x, p: blend(predict(M, x.h, x.a, x.n, drawWidth), M, x.oH, x.oA, w) }); }
  return out;
}
