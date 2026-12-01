/* ListenLab statistics. Used by analysis.html, and by the automated tests (tests/).
   Every function here is checked against SciPy and R in tests/tests.js. */
(function (root) {
  'use strict';
  /* ================================================================== stats */
  const S = {};
  S.mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  S.sd = (a) => { if (a.length < 2) return NaN; const m = S.mean(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1)); };
  S.quantile = (a, q) => { const s = [...a].sort((x, y) => x - y), p = (s.length - 1) * q, lo = Math.floor(p), hi = Math.ceil(p); return s[lo] + (s[hi] - s[lo]) * (p - lo); };
  S.lgamma = (x) => {   // Lanczos approximation
    const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
    let y = x, t = x + 5.5; t -= (x + 0.5) * Math.log(t); let s = 1.000000000190015;
    for (const k of c) s += k / ++y;
    return -t + Math.log(2.5066282746310005 * s / x);
  };
  S.betacf = (a, b, x) => {
    const MAXIT = 300, EPS = 3e-14, FPMIN = 1e-300; let qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap;
    if (Math.abs(d) < FPMIN) d = FPMIN; d = 1 / d; let h = d;
    for (let m = 1; m <= MAXIT; m++) {
      const m2 = 2 * m; let aa = m * (b - m) * x / ((qam + m2) * (a + m2));
      d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN; c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN; d = 1 / d; h *= d * c;
      aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
      d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN; c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN; d = 1 / d;
      const del = d * c; h *= del; if (Math.abs(del - 1) < EPS) break;
    }
    return h;
  };
  S.betai = (a, b, x) => {
    if (x <= 0) return 0; if (x >= 1) return 1;
    const bt = Math.exp(S.lgamma(a + b) - S.lgamma(a) - S.lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
    return x < (a + 1) / (a + b + 2) ? bt * S.betacf(a, b, x) / a : 1 - bt * S.betacf(b, a, 1 - x) / b;
  };
  S.tcdf = (t, df) => { const p = 0.5 * S.betai(df / 2, 0.5, df / (df + t * t)); return t > 0 ? 1 - p : p; };
  S.tinv = (p, df) => { let lo = 0, hi = 1000; for (let i = 0; i < 100; i++) { const m = (lo + hi) / 2; if (S.tcdf(m, df) < p) lo = m; else hi = m; } return (lo + hi) / 2; };
  S.gammq = (a, x) => {   // upper regularised incomplete gamma
    if (x <= 0) return 1;
    if (x < a + 1) { let ap = a, sum = 1 / a, del = sum; for (let n = 0; n < 500; n++) { ap++; del *= x / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 3e-14) break; } return 1 - sum * Math.exp(-x + a * Math.log(x) - S.lgamma(a)); }
    let b = x + 1 - a, c = 1e300, d = 1 / b, h = d;
    for (let i = 1; i < 500; i++) { const an = -i * (i - a); b += 2; d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300; c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; const del = d * c; h *= del; if (Math.abs(del - 1) < 3e-14) break; }
    return Math.exp(-x + a * Math.log(x) - S.lgamma(a)) * h;
  };
  S.chi2sf = (x, df) => S.gammq(df / 2, x / 2);
  S.ncdf = (z) => { const t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2), y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-z * z / 2); return z >= 0 ? (1 + y) / 2 : (1 - y) / 2; };
  S.lchoose = (n, k) => S.lgamma(n + 1) - S.lgamma(k + 1) - S.lgamma(n - k + 1);
  S.binomGE = (k, n) => { let p = 0; for (let i = k; i <= n; i++) p += Math.exp(S.lchoose(n, i) - n * Math.LN2); return Math.min(1, p); };   // P(X >= k), p = 0.5
  S.binom2 = (k, n) => (n ? Math.min(1, 2 * Math.min(S.binomGE(k, n), S.binomGE(n - k, n))) : NaN);
  S.critical = (n, alpha = 0.05) => { for (let k = 0; k <= n; k++) if (S.binomGE(k, n) <= alpha) return k; return Infinity; };
  S.ci = (a) => { const n = a.length; if (n < 2) return NaN; return S.tinv(0.975, n - 1) * S.sd(a) / Math.sqrt(n); };
  S.rank = (a) => {   // average ranks for ties; returns [ranks, tie sizes]
    const idx = a.map((v, i) => [v, i]).sort((x, y) => x[0] - y[0]), r = new Array(a.length), ties = [];
    for (let i = 0; i < idx.length;) { let j = i; while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++; const rk = (i + j) / 2 + 1; for (let k = i; k <= j; k++) r[idx[k][1]] = rk; if (j > i) ties.push(j - i + 1); i = j + 1; }
    return [r, ties];
  };
  S.friedman = (M) => {   // M: n blocks × k conditions
    const n = M.length, k = M[0].length; let R = new Array(k).fill(0), tieSum = 0;
    for (const row of M) { const [r, ties] = S.rank(row); r.forEach((v, j) => { R[j] += v; }); ties.forEach((t) => { tieSum += t ** 3 - t; }); }
    let chi = 12 / (n * k * (k + 1)) * R.reduce((s, v) => s + v * v, 0) - 3 * n * (k + 1);
    const corr = 1 - tieSum / (n * (k ** 3 - k)); if (corr > 0) chi /= corr;
    return { chi2: chi, df: k - 1, p: S.chi2sf(chi, k - 1), n, meanRanks: R.map((v) => v / n) };
  };
  S.wilcoxon = (x, y) => {   // paired, two-sided
    const d = x.map((v, i) => Math.round((v - y[i]) * 1e9) / 1e9).filter((v) => v !== 0), n = d.length;   // rounding: 78.9-70.4 must tie with 83.3-74.8
    if (!n) return { n: 0, W: 0, p: 1, z: 0, exact: true };
    const [r, ties] = S.rank(d.map(Math.abs)); const Wp = d.reduce((s, v, i) => s + (v > 0 ? r[i] : 0), 0);
    const mu = n * (n + 1) / 4, varW = n * (n + 1) * (2 * n + 1) / 24 - ties.reduce((s, t) => s + (t ** 3 - t), 0) / 48;
    const z = varW > 0 ? (Wp - mu - Math.sign(Wp - mu) * 0.5) / Math.sqrt(varW) : 0;
    if (!ties.length && n <= 30) {   // exact distribution of W+
      const max = n * (n + 1) / 2, cnt = new Float64Array(max + 1); cnt[0] = 1;
      for (let i = 1; i <= n; i++) for (let s = max; s >= i; s--) cnt[s] += cnt[s - i];
      const tot = Math.pow(2, n); let lo = 0, hi = 0; const w = Math.round(Wp);
      for (let s = 0; s <= max; s++) { if (s <= w) lo += cnt[s]; if (s >= w) hi += cnt[s]; }
      return { n, W: Wp, z, p: Math.min(1, 2 * Math.min(lo, hi) / tot), exact: true };
    }
    return { n, W: Wp, z, p: 2 * (1 - S.ncdf(Math.abs(z))), exact: false };
  };
  S.holm = (ps) => { const o = ps.map((p, i) => [p, i]).sort((a, b) => a[0] - b[0]), m = ps.length, out = new Array(m); let run = 0; o.forEach(([p, i], j) => { run = Math.max(run, Math.min(1, (m - j) * p)); out[i] = run; }); return out; };
  S.pearson = (x, y) => { const mx = S.mean(x), my = S.mean(y); let a = 0, b = 0, c = 0; for (let i = 0; i < x.length; i++) { const dx = x[i] - mx, dy = y[i] - my; a += dx * dy; b += dx * dx; c += dy * dy; } return b && c ? a / Math.sqrt(b * c) : NaN; };
  S.spearman = (x, y) => {   // rank correlation, two-sided p from the t approximation
    const n = x.length; if (n < 3) return { rho: NaN, p: NaN, n };
    const rho = S.pearson(S.rank(x)[0], S.rank(y)[0]);
    if (Math.abs(rho) >= 1) return { rho, p: 0, n };
    const t = rho * Math.sqrt((n - 2) / (1 - rho * rho));
    return { rho, p: 2 * (1 - S.tcdf(Math.abs(t), n - 2)), n };
  };
  S.kruskal = (groups) => {   // Kruskal-Wallis H with tie correction
    const all = groups.flat(), N = all.length, k = groups.length;
    if (k < 2 || groups.some((g) => !g.length)) return { H: NaN, df: k - 1, p: NaN };
    const [r, ties] = S.rank(all); let o = 0, sum = 0;
    groups.forEach((g) => { let R = 0; for (let i = 0; i < g.length; i++) R += r[o + i]; o += g.length; sum += R * R / g.length; });
    let H = 12 / (N * (N + 1)) * sum - 3 * (N + 1);
    const corr = 1 - ties.reduce((s, t) => s + (t ** 3 - t), 0) / (N ** 3 - N); if (corr > 0) H /= corr;
    return { H, df: k - 1, p: S.chi2sf(H, k - 1) };
  };
  S.betainv = (p, a, b) => { let lo = 0, hi = 1; for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (S.betai(a, b, m) < p) lo = m; else hi = m; } return (lo + hi) / 2; };
  S.clopper = (k, n) => [k === 0 ? 0 : S.betainv(0.025, k, n - k + 1), k === n ? 1 : S.betainv(0.975, k + 1, n - k)];   // exact 95% CI
  // ---- planning: how many trials or listeners (power 0.8, alpha 0.05 unless given)
  S.pmf = (i, n, p) => Math.exp(S.lchoose(n, i) + i * Math.log(p) + (n - i) * Math.log(1 - p));
  /** one-sided exact binomial test against guessing: power when the true chance of a right answer is p */
  S.powerGE = (n, p, alpha = 0.05) => { let s = 0; for (let i = S.critical(n, alpha); i <= n; i++) s += S.pmf(i, n, p); return s; };
  /** two-sided exact binomial test against 50/50 */
  S.power2 = (n, p, alpha = 0.05) => { let s = 0; for (let i = 0; i <= n; i++) if (S.binom2(i, n) <= alpha) s += S.pmf(i, n, p); return s; };
  S.trialsFor = (p, power = 0.8, alpha = 0.05) => { for (let n = 1; n <= 400; n++) if (S.powerGE(n, p, alpha) >= power) return n; return Infinity; };
  S.listenersForPreference = (p, power = 0.8, alpha = 0.05) => { for (let n = 5; n <= 3000; n++) if (S.power2(n, p, alpha) >= power) return n; return Infinity; };
  /** paired t test (two-sided): listeners to detect a mean difference `diff` when the differences have SD `sd` (matches R's power.t.test) */
  S.pairedN = (diff, sd, power = 0.8, alpha = 0.05) => {
    const d = Math.abs(diff) / sd;
    for (let n = 3; n <= 5000; n++) { const df = n - 1; if (1 - S.tcdf(S.tinv(1 - alpha / 2, df) - d * Math.sqrt(n), df) >= power) return n; }
    return Infinity;
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = S;
  else root.ListenLabStats = S;
})(typeof window !== 'undefined' ? window : this);
