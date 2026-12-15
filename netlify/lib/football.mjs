// Football (soccer): time-weighted Poisson team ratings, Dixon-Coles low-score adjustment.
// Ratings are learned from a blend of actual goals and bookmaker-implied expected goals.
export const DAY = 864e5;
// Settings chosen by walk-forward tests on 1,868 games this season (Dec 2026).
export const OPT = { half: 90, prior: 1, rho: -0.08, alpha: 0.25 };
// Where bookmaker prices exist, the final expected goals are 75% market, 25% ratings: in testing that beat either on its own.
export const MKT_W = 0.75;

export const parseDate = (s) => { const [d, m, y] = s.split('/'); return Date.UTC(+y < 100 ? 2000 + +y : +y, m - 1, +d); };

function pmf(l, N = 10) { const p = new Float64Array(N + 1); p[0] = Math.exp(-l); for (let i = 1; i <= N; i++) p[i] = p[i - 1] * l / i; return p; }

export function grid(lh, la, rho = OPT.rho, N = 10) {
  const ph = pmf(lh, N), pa = pmf(la, N);
  let pH = 0, pD = 0, pA = 0, o25 = 0, btts = 0, best = [0, 0, -1];
  for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
    let p = ph[i] * pa[j];
    if (rho) { if (i === 0 && j === 0) p *= 1 - lh * la * rho; else if (i === 0 && j === 1) p *= 1 + lh * rho; else if (i === 1 && j === 0) p *= 1 + la * rho; else if (i === 1 && j === 1) p *= 1 - rho; }
    if (i > j) pH += p; else if (i === j) pD += p; else pA += p;
    if (i + j > 2) o25 += p; if (i > 0 && j > 0) btts += p; if (p > best[2]) best = [i, j, p];
  }
  const s = pH + pD + pA;
  return { pH: pH / s, pD: pD / s, pA: pA / s, o25: o25 / s, btts: btts / s, score: [best[0], best[1]], sp: best[2] / s };
}

export const implied = (a, b, c) => { if (!(a > 1 && b > 1 && c > 1)) return null; const s = 1 / a + 1 / b + 1 / c; return [1 / a / s, 1 / b / s, 1 / c / s]; };

// Expected goals implied by 1X2 (+ over/under) prices: coarse-to-fine search.
export function marketXG(m) {
  const I = implied(m.oH, m.oD, m.oA); if (!I) return null;
  let ov = null; if (m.oO > 1 && m.oU > 1) { const s = 1 / m.oO + 1 / m.oU; ov = 1 / m.oO / s; }
  const err = (lh, la) => { const p = grid(lh, la, 0, 8); return (p.pH - I[0]) ** 2 + (p.pA - I[2]) ** 2 + (ov != null ? (p.o25 - ov) ** 2 : 0); };
  let be = Infinity, bl = 1.4, ba = 1.1;
  for (let lh = 0.2; lh <= 4.6; lh += 0.2) for (let la = 0.2; la <= 4.6; la += 0.2) { const e = err(lh, la); if (e < be) { be = e; bl = lh; ba = la; } }
  for (let k = 0; k < 2; k++) { const st = k ? 0.01 : 0.04, cl = bl, ca = ba; for (let lh = cl - 5 * st; lh <= cl + 5 * st + 1e-9; lh += st) for (let la = ca - 5 * st; la <= ca + 5 * st + 1e-9; la += st) { if (lh <= 0.05 || la <= 0.05) continue; const e = err(lh, la); if (e < be) { be = e; bl = lh; ba = la; } } }
  return [Math.round(bl * 100) / 100, Math.round(ba * 100) / 100];
}

export function fit(ms, now, o = OPT) {
  const w = []; let sw = 0, shg = 0, sag = 0;
  for (const m of ms) { if (m.t >= now) continue; const hg = m.mx ? o.alpha * m.hg + (1 - o.alpha) * m.mx[0] : m.hg, ag = m.mx ? o.alpha * m.ag + (1 - o.alpha) * m.mx[1] : m.ag, wt = Math.pow(0.5, (now - m.t) / DAY / o.half); w.push({ h: m.h, a: m.a, hg, ag, w: wt }); sw += wt; shg += wt * hg; sag += wt * ag; }
  const teams = [...new Set(w.flatMap((m) => [m.h, m.a]))];
  const A = {}, D = {}; for (const t of teams) { A[t] = 1; D[t] = 1; }
  if (!w.length) return { A, D, mh: 1.45, ma: 1.15, teams };
  let mh = shg / sw, ma = sag / sw;
  for (let it = 0; it < 50; it++) {
    const na = {}, da = {}, nd = {}, dd = {}; for (const t of teams) { na[t] = da[t] = nd[t] = dd[t] = o.prior; }
    for (const m of w) { na[m.h] += m.w * m.hg; da[m.h] += m.w * mh * D[m.a]; na[m.a] += m.w * m.ag; da[m.a] += m.w * ma * D[m.h]; }
    for (const t of teams) A[t] = na[t] / da[t];
    for (const m of w) { nd[m.a] += m.w * m.hg; dd[m.a] += m.w * mh * A[m.h]; nd[m.h] += m.w * m.ag; dd[m.h] += m.w * ma * A[m.a]; }
    for (const t of teams) D[t] = nd[t] / dd[t];
    let ga = 0, gd = 0; for (const t of teams) { ga += Math.log(A[t]); gd += Math.log(D[t]); } ga /= teams.length; gd /= teams.length;
    for (const t of teams) { A[t] /= Math.exp(ga); D[t] /= Math.exp(gd); }
    let eh = 0, ea = 0; for (const m of w) { eh += m.w * A[m.h] * D[m.a]; ea += m.w * A[m.a] * D[m.h]; }
    mh = shg / eh; ma = sag / ea;
  }
  return { A, D, mh, ma, teams };
}

export function predict(M, h, a) {
  const A = (t) => M.A[t] ?? 0.82, D = (t) => M.D[t] ?? 1.15; // unseen (newly promoted) teams start below average
  const xh = M.mh * A(h) * D(a), xa = M.ma * A(a) * D(h);
  return { ...grid(xh, xa), xh, xa };
}

// Mix the ratings' expected goals with the bookmakers' (mx = [home, away] from marketXG).
export function blend(p, mx, w = MKT_W) {
  if (!mx || !w) return p; const xh = (1 - w) * p.xh + w * mx[0], xa = (1 - w) * p.xa + w * mx[1];
  return { ...grid(xh, xa), xh, xa, mb: true };
}

// Walk-forward test: refit every 7 days using only earlier games, predict the next 7 days (blended with that game's prices, as the site does).
export function backtest(ms, from, to) {
  const out = []; for (let cut = from; cut < to; cut += 7 * DAY) { const M = fit(ms, cut); for (const m of ms) if (m.t >= cut && m.t < cut + 7 * DAY && m.t < to) out.push({ m, p: blend(predict(M, m.h, m.a), m.mx) }); }
  return out;
}
