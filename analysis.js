/* Results analysis for the listening test: reads the results CSVs, shows plots and statistics. */
(() => {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (v) => (v === '' || v == null ? NaN : +v);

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
  window.LT_STATS = S;   // handy for checking in the console

  /* ================================================================== CSV */
  function parseCSV(text) {
    const rows = []; let row = [], f = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
      else if (c === '"') q = true;
      else if (c === ',') { row.push(f); f = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
      else f += c;
    }
    if (f !== '' || row.length) { row.push(f); rows.push(row); }
    const head = (rows.shift() || []).map((h) => h.trim().replace(/^﻿/, ''));
    return rows.filter((r) => r.some((v) => v !== '')).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
  }
  function toCSV(rows, keys) {
    keys = keys || [...new Set(rows.flatMap(Object.keys))];
    const q = (v) => { v = v === undefined || v === null || (typeof v === 'number' && isNaN(v)) ? '' : String(v); return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; };
    return [keys, ...rows.map((r) => keys.map((k) => r[k]))].map((r) => r.map(q).join(',')).join('\r\n') + '\r\n';
  }
  function save(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); }

  /* ================================================================== loading */
  let ALL = [];
  const rowKey = (r) => [r.session_id, r.block_id, r.trial_id, r.presentation, r.repeat, r.condition_id].join('|');
  async function load(files) {
    const seen = new Set(ALL.map(rowKey)); let added = 0, dup = 0, bad = [];
    for (const f of files) {
      try {
        const rows = parseCSV(await f.text());
        if (!rows.length || !('block_type' in rows[0])) { bad.push(f.name); continue; }
        rows.forEach((r) => { const k = rowKey(r); if (seen.has(k)) dup++; else { seen.add(k); ALL.push(r); added++; } });
      } catch (e) { bad.push(f.name); }
    }
    $('#load-msg').innerHTML = `Loaded ${added} rows${dup ? `, skipped ${dup} duplicates` : ''} (${ALL.length} in total, from ${new Set(ALL.map((r) => r.session_id)).size} participants).` +
      (bad.length ? ` <span class="bad">Not a results file: ${esc(bad.join(', '))}. Make sure you downloaded the <b>Results</b> tab.</span>` : '');
    $('#options').hidden = !ALL.length; $('#method').hidden = !ALL.length;
    analyse();
  }
  $('#example').addEventListener('click', async () => {
    try { const r = await fetch('examples/example-results.csv'); if (!r.ok) throw 0; load([new File([await r.blob()], 'example-results.csv')]); }
    catch (e) { $('#load-msg').textContent = 'The example file could not be loaded.'; }
  });
  $('#files').addEventListener('change', (e) => { load(e.target.files); e.target.value = ''; });
  const drop = $('#drop');
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); load(e.dataTransfer.files); });
  document.querySelectorAll('#options input').forEach((i) => i.addEventListener('change', analyse));

  /* ================================================================== plots */
  const PAL = ['#1769aa', '#2f8a4c', '#d08a12', '#c2412d', '#6a5acd', '#0f8b8d', '#a0522d', '#8e44ad', '#5d6b7a', '#e8890c', '#3d8fd1', '#b5651d'];
  const roleColour = (role, i) => (role === 'hidden_reference' ? '#1769aa' : role === 'anchor_low' ? '#c2412d' : role === 'anchor_mid' ? '#d08a12' : PAL[(i % (PAL.length - 1)) + 1]);
  function mushraPlot(groups, title) {
    const W = 860, L = 56, R = 16, T = 34, B = 110, H = 380, pw = W - L - R, ph = H - T - B, n = groups.length, bw = pw / n;
    const Y = (v) => T + ph * (1 - v / 100);
    let s = `<svg class="plot" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" font-family="system-ui, sans-serif"><title>${esc(title)}</title>`;
    ['Excellent', 'Good', 'Fair', 'Poor', 'Bad'].forEach((lab, i) => {
      s += `<rect x="${L}" y="${Y(100 - i * 20)}" width="${pw}" height="${ph / 5}" fill="${i % 2 ? '#eef3f8' : '#f8fafc'}"/>`;
      s += `<text class="tick" x="${W - R - 4}" y="${Y(90 - i * 20) + 4}" text-anchor="end" fill="#8a97a6">${lab}</text>`;
    });
    for (let v = 0; v <= 100; v += 20) s += `<line class="grid" x1="${L}" x2="${L + pw}" y1="${Y(v)}" y2="${Y(v)}" stroke="#dde2e8"/><text class="tick" x="${L - 8}" y="${Y(v) + 4}" text-anchor="end" fill="#5d6b7a">${v}</text>`;
    s += `<text x="16" y="${T + ph / 2}" transform="rotate(-90 16 ${T + ph / 2})" text-anchor="middle" fill="#1b2430">Rating</text>`;
    groups.forEach((g, i) => {
      const cx = L + bw * (i + 0.5), c = roleColour(g.role, i), v = g.values;
      if (!v.length) return;
      const q1 = S.quantile(v, 0.25), md = S.quantile(v, 0.5), q3 = S.quantile(v, 0.75), iqr = q3 - q1;
      const lo = Math.min(...v.filter((x) => x >= q1 - 1.5 * iqr)), hi = Math.max(...v.filter((x) => x <= q3 + 1.5 * iqr)), w = Math.min(46, bw * 0.42);
      s += `<line x1="${cx - w * 0.6}" x2="${cx - w * 0.6}" y1="${Y(hi)}" y2="${Y(lo)}" stroke="${c}" stroke-width="1.5"/>`;
      s += `<rect x="${cx - w * 1.1}" y="${Y(q3)}" width="${w}" height="${Math.max(1, Y(q1) - Y(q3))}" fill="${c}" fill-opacity=".18" stroke="${c}" stroke-width="1.5"/>`;
      s += `<line x1="${cx - w * 1.1}" x2="${cx - w * 0.1}" y1="${Y(md)}" y2="${Y(md)}" stroke="${c}" stroke-width="2.5"/>`;
      v.filter((x) => x < lo || x > hi).forEach((x) => { s += `<circle cx="${cx - w * 0.6}" cy="${Y(x)}" r="2.5" fill="none" stroke="${c}"/>`; });
      const m = S.mean(v), ci = S.ci(v);
      if (!isNaN(ci)) s += `<line x1="${cx + w * 0.55}" x2="${cx + w * 0.55}" y1="${Y(Math.min(100, m + ci))}" y2="${Y(Math.max(0, m - ci))}" stroke="#1b2430" stroke-width="2"/>`;
      s += `<circle cx="${cx + w * 0.55}" cy="${Y(m)}" r="5" fill="${c}" stroke="#fff" stroke-width="1.5"/>`;
      const lab = g.label.length > 22 ? g.label.slice(0, 21) + '…' : g.label;
      s += `<text x="${cx}" y="${T + ph + 14}" text-anchor="end" transform="rotate(-35 ${cx} ${T + ph + 14})" fill="#1b2430">${esc(lab)}</text>`;
    });
    s += `<text x="${L}" y="20" fill="#1b2430" font-weight="600">${esc(title)}</text><text x="${L + pw}" y="20" text-anchor="end" fill="#5d6b7a" font-size="11">box: median and quartiles · dot and bar: mean and 95% CI</text></svg>`;
    return s;
  }
  function barPlot(items, title, opts = {}) {   // items: [{label, value (0..1), colour, note}]
    const W = 860, L = 220, R = 70, rowH = 30, T = 34, H = T + items.length * rowH + 30, pw = W - L - R, X = (v) => L + v * pw;
    let s = `<svg class="plot" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" font-family="system-ui, sans-serif"><title>${esc(title)}</title>`;
    for (let v = 0; v <= 1.0001; v += 0.25) s += `<line x1="${X(v)}" x2="${X(v)}" y1="${T - 6}" y2="${H - 24}" stroke="#dde2e8"/><text class="tick" x="${X(v)}" y="${H - 8}" text-anchor="middle" fill="#5d6b7a">${Math.round(v * 100)}%</text>`;
    if (opts.chance != null) s += `<line x1="${X(opts.chance)}" x2="${X(opts.chance)}" y1="${T - 10}" y2="${H - 24}" stroke="#c2412d" stroke-dasharray="4 3"/><text class="tick" x="${X(opts.chance) + 4}" y="${H - 28}" fill="#c2412d">chance</text>`;
    items.forEach((it, i) => {
      const y = T + i * rowH;
      s += `<text x="${L - 10}" y="${y + rowH / 2 + 4}" text-anchor="end" fill="#1b2430">${esc(it.label)}</text>`;
      if (it.parts) { let x0 = 0; it.parts.forEach((p) => { s += `<rect x="${X(x0)}" y="${y + 5}" width="${Math.max(0, X(x0 + p.v) - X(x0))}" height="${rowH - 10}" fill="${p.c}"/>`; x0 += p.v; }); }
      else s += `<rect x="${X(0)}" y="${y + 5}" width="${Math.max(2, X(it.value) - X(0))}" height="${rowH - 10}" rx="3" fill="${it.colour || '#1769aa'}"/>`;
      if (it.note) s += `<text x="${W - R + 8}" y="${y + rowH / 2 + 4}" fill="#1b2430" font-weight="600">${esc(it.note)}</text>`;
    });
    s += `<text x="${L}" y="18" fill="#1b2430" font-weight="600">${esc(title)}</text></svg>`;
    return s;
  }
  const pfmt = (p) => (isNaN(p) ? '–' : p < 0.001 ? '< .001' : p.toFixed(3).replace(/^0/, ''));
  const f1 = (v) => (isNaN(v) ? '–' : v.toFixed(1));
  const tools = (id) => `<div class="panel-tools"><button class="small-btn" data-svg="${id}">Download plot (SVG)</button><button class="small-btn" data-png="${id}">Download plot (PNG)</button><button class="small-btn" data-csv="${id}">Download tidy data (CSV)</button><button class="small-btn" data-sum="${id}">Download summary (CSV)</button></div>`;
  const store = {};    // id -> {svg, tidy, summary, name}

  /* ================================================================== analysis */
  function analyse() {
    const out = $('#out'); if (!ALL.length) { out.innerHTML = ''; return; }
    let rows = ALL.filter((r) => num(r.preview) !== 1);
    if (!$('#o-practice').checked) rows = rows.filter((r) => num(r.practice) !== 1);
    if ($('#o-hp').checked) rows = rows.filter((r) => String(r.headphone_pass) !== '0');
    const blocks = [...new Set(rows.map((r) => r.block_id))];
    if ($('#o-incomplete').checked) {
      const need = new Set(blocks), have = {};
      rows.forEach((r) => { (have[r.session_id] = have[r.session_id] || new Set()).add(r.block_id); });
      rows = rows.filter((r) => [...need].every((b) => have[r.session_id].has(b)));
    }
    let html = participantsCard(rows);
    for (const b of [...new Set(rows.map((r) => r.block_id))]) {
      const br = rows.filter((r) => r.block_id === b), type = br[0].block_type;
      html += type === 'mushra' ? mushraCard(b, br) : type === 'ab' ? abCard(b, br) : discrimCard(b, br);
    }
    out.innerHTML = html;
  }

  function participantsCard(rows) {
    const ids = [...new Set(rows.map((r) => r.session_id))];
    const qcols = [...new Set(rows.flatMap((r) => Object.keys(r)))].filter((k) => k.startsWith('q_'));
    const first = Object.fromEntries(ids.map((id) => [id, rows.find((r) => r.session_id === id)]));
    let html = `<div class="card"><h2>Participants</h2><p><b>${ids.length}</b> participant${ids.length === 1 ? '' : 's'} after the options above, ${rows.length} rows.</p>`;
    const hp = ids.map((id) => first[id].headphone_pass).filter((v) => v !== '' && v != null);
    if (hp.length) html += `<p>Headphone check: ${hp.filter((v) => String(v) === '1').length} passed, ${hp.filter((v) => String(v) === '0').length} failed.</p>`;
    qcols.forEach((q) => {
      const vals = ids.map((id) => first[id][q]).filter((v) => v !== '');
      const counts = {}; vals.forEach((v) => String(v).split('; ').forEach((x) => { counts[x] = (counts[x] || 0) + 1; }));
      const keys = Object.keys(counts);
      if (keys.length > 12) { html += `<p class="small"><b>${esc(q.slice(2))}</b>: ${vals.length} answers (free text: see the tidy data).</p>`; return; }
      html += `<p class="small"><b>${esc(q.slice(2))}</b>: ${keys.sort((a, b) => counts[b] - counts[a]).map((k) => `${esc(k)} (${counts[k]})`).join(', ')}</p>`;
    });
    return html + '</div>';
  }

  function mushraCard(bid, rows) {
    const title = rows[0].block_title || bid;
    const ratings = rows.filter((r) => !isNaN(num(r.rating)));
    // post-screening (BS.1534-3)
    const excluded = new Map();
    const bySession = {}; ratings.forEach((r) => { (bySession[r.session_id] = bySession[r.session_id] || []).push(r); });
    const rule = (role, bad, why) => Object.entries(bySession).forEach(([sid, rs]) => {
      const t = rs.filter((r) => r.role === role); if (!t.length) return;
      const n = t.filter((r) => bad(num(r.rating))).length;
      if (n / t.length > 0.15) excluded.set(sid, `${why} in ${n} of ${t.length} trials`);
    });
    if ($('#o-screen').checked) rule('hidden_reference', (v) => v < 90, 'rated the hidden reference below 90');
    if ($('#o-anchor').checked) rule('anchor_mid', (v) => v > 90, 'rated the mid anchor above 90');
    const kept = ratings.filter((r) => !excluded.has(r.session_id));
    const conds = [...new Set(kept.map((r) => r.condition_id))];
    const info = (c) => kept.find((r) => r.condition_id === c);
    const roleOrder = { hidden_reference: 0, condition: 1, anchor: 2, anchor_mid: 3, anchor_low: 4 };
    const groups = conds.map((c) => ({ id: c, label: info(c).condition_label || c, role: info(c).role || 'condition', values: kept.filter((r) => r.condition_id === c).map((r) => num(r.rating)) }))
      .sort((a, b) => (roleOrder[a.role] ?? 1) - (roleOrder[b.role] ?? 1) || S.mean(b.values) - S.mean(a.values));
    const id = `m_${bid}`, plot = mushraPlot(groups, `${title}: all trials`);
    // per-trial plots
    const trials = [...new Set(kept.map((r) => r.trial_id))];
    const trialPlots = trials.length > 1 ? trials.map((t) => mushraPlot(groups.map((g) => ({ ...g, values: kept.filter((r) => r.trial_id === t && r.condition_id === g.id).map((r) => num(r.rating)) })),
      `${kept.find((r) => r.trial_id === t).trial_title || t}`)).join('') : '';
    // Friedman + pairwise Wilcoxon on participant × trial blocks
    const blocksMap = {}; kept.forEach((r) => { const k = `${r.session_id}|${r.trial_id}`; (blocksMap[k] = blocksMap[k] || {})[r.condition_id] = num(r.rating); });
    const order = groups.map((g) => g.id), complete = Object.values(blocksMap).filter((b) => order.every((c) => b[c] !== undefined));
    let statsHtml = '';
    if (complete.length >= 2 && order.length >= 2) {
      const fr = S.friedman(complete.map((b) => order.map((c) => b[c])));
      const pairs = []; for (let i = 0; i < order.length; i++) for (let j = i + 1; j < order.length; j++) pairs.push([i, j]);
      const wx = pairs.map(([i, j]) => S.wilcoxon(complete.map((b) => b[order[i]]), complete.map((b) => b[order[j]])));
      const adj = S.holm(wx.map((w) => w.p));
      statsHtml = `<p><b>Friedman test:</b> &chi;&sup2;(${fr.df}) = ${fr.chi2.toFixed(2)}, p ${pfmt(fr.p).startsWith('<') ? pfmt(fr.p) : '= ' + pfmt(fr.p)}, n = ${fr.n} blocks (participant &times; trial)${Object.keys(blocksMap).length > fr.n ? `; ${Object.keys(blocksMap).length - fr.n} incomplete blocks left out` : ''}.</p>
        <details><summary>Pairwise comparisons (Wilcoxon signed-rank, Holm-corrected)</summary><div class="table-wrap"><table class="stats"><thead><tr><th>Comparison</th><th>n</th><th>W+</th><th>z</th><th>r</th><th>p</th><th>p (Holm)</th></tr></thead><tbody>
        ${pairs.map(([i, j], k) => `<tr><td>${esc(groups[i].label)} vs ${esc(groups[j].label)}</td><td>${wx[k].n}</td><td>${wx[k].W}</td><td>${wx[k].z.toFixed(2)}</td><td>${wx[k].n ? (Math.abs(wx[k].z) / Math.sqrt(wx[k].n)).toFixed(2) : '–'}</td><td>${pfmt(wx[k].p)}${wx[k].exact ? '' : '*'}</td><td class="${adj[k] < 0.05 ? 'sig' : ''}">${pfmt(adj[k])}</td></tr>`).join('')}
        </tbody></table></div><p class="muted small">* normal approximation (ties, or n &gt; 30). Otherwise exact. Bold green: significant at .05 after correction.</p></details>`;
    } else statsHtml = '<p class="muted">Not enough complete data yet for the significance tests.</p>';
    const summary = groups.map((g) => ({ condition_id: g.id, label: g.label, role: g.role, n: g.values.length, mean: S.mean(g.values), ci95: S.ci(g.values), sd: S.sd(g.values), median: S.quantile(g.values, 0.5), q1: S.quantile(g.values, 0.25), q3: S.quantile(g.values, 0.75) }));
    store[id] = { svg: plot, tidy: kept, summary, name: `mushra_${bid}` };
    const exHtml = excluded.size ? `<p class="small"><b>Post-screening left out ${excluded.size} participant${excluded.size > 1 ? 's' : ''}:</b> ${[...excluded].map(([s, w]) => `<code>${esc(s)}</code> (${esc(w)})`).join('; ')}.</p>` : ($('#o-screen').checked ? '<p class="small muted">Post-screening: nobody was left out.</p>' : '');
    return `<div class="card"><h2>MUSHRA: ${esc(title)}</h2>
      <p class="small muted">${new Set(kept.map((r) => r.session_id)).size} participants · ${trials.length} trial${trials.length > 1 ? 's' : ''} · ${kept.length} ratings</p>
      ${exHtml}<div id="${id}">${plot}</div>${tools(id)}
      <div class="table-wrap"><table class="stats"><thead><tr><th>Condition</th><th>Role</th><th>n</th><th>Mean</th><th>95% CI</th><th>SD</th><th>Median</th><th>IQR</th></tr></thead><tbody>
      ${summary.map((s) => `<tr><td>${esc(s.label)}</td><td>${esc(s.role)}</td><td>${s.n}</td><td>${f1(s.mean)}</td><td>&plusmn; ${f1(s.ci95)}</td><td>${f1(s.sd)}</td><td>${f1(s.median)}</td><td>${f1(s.q1)}–${f1(s.q3)}</td></tr>`).join('')}
      </tbody></table></div>${statsHtml}
      ${trialPlots ? `<details><summary>Each trial separately</summary>${trialPlots}</details>` : ''}</div>`;
  }

  function abCard(bid, rows) {
    const title = rows[0].block_title || bid, id = `ab_${bid}`;
    const pairs = [...new Set(rows.map((r) => r.trial_id))], items = [], summary = [];
    pairs.forEach((p) => {
      const pr = rows.filter((r) => r.trial_id === p), a = pr[0].a_label || pr[0].a_id, b = pr[0].b_label || pr[0].b_id;
      const na = pr.filter((r) => r.choice === 'a').length, nb = pr.filter((r) => r.choice === 'b').length, nn = pr.filter((r) => r.choice === 'none').length, n = pr.length;
      const p2 = S.binom2(na, na + nb);
      summary.push({ trial_id: p, version_1: a, version_2: b, n, prefer_1: na, prefer_2: nb, no_preference: nn, p_binomial_two_sided: p2 });
      items.push({ label: `${a} vs ${b}`, parts: [{ v: na / n, c: '#1769aa' }, { v: nn / n, c: '#c9d3de' }, { v: nb / n, c: '#2f8a4c' }], note: `p ${pfmt(p2)}` });
    });
    const plot = barPlot(items, `${title}: preference (blue = version 1, grey = no preference, green = version 2)`);
    store[id] = { svg: plot, tidy: rows, summary, name: `ab_${bid}` };
    return `<div class="card"><h2>A/B preference: ${esc(title)}</h2><p class="small muted">${new Set(rows.map((r) => r.session_id)).size} participants · ${rows.length} answers</p>
      <div id="${id}">${plot}</div>${tools(id)}
      <div class="table-wrap"><table class="stats"><thead><tr><th>Pair</th><th>n</th><th>Prefer version 1</th><th>Prefer version 2</th><th>No preference</th><th>p (binomial, 2-sided)</th></tr></thead><tbody>
      ${summary.map((s) => `<tr><td>${esc(s.version_1)} vs ${esc(s.version_2)}</td><td>${s.n}</td><td>${s.prefer_1} (${Math.round(100 * s.prefer_1 / s.n)}%)</td><td>${s.prefer_2} (${Math.round(100 * s.prefer_2 / s.n)}%)</td><td>${s.no_preference}</td><td class="${s.p_binomial_two_sided < 0.05 ? 'sig' : ''}">${pfmt(s.p_binomial_two_sided)}</td></tr>`).join('')}
      </tbody></table></div></div>`;
  }

  function discrimCard(bid, rows) {
    const title = rows[0].block_title || bid, type = rows[0].block_type.toUpperCase(), id = `d_${bid}`;
    const pairs = [...new Set(rows.map((r) => r.trial_id))];
    let html = `<div class="card"><h2>${type}: ${esc(title)}</h2><p class="small muted">${new Set(rows.map((r) => r.session_id)).size} participants · ${rows.length} answers</p>`;
    const summary = [], items = [];
    pairs.forEach((p) => {
      const pr = rows.filter((r) => r.trial_id === p), a = pr[0].a_label || pr[0].a_id, b = pr[0].b_label || pr[0].b_id;
      const people = [...new Set(pr.map((r) => r.session_id))].map((sid) => {
        const rs = pr.filter((r) => r.session_id === sid), k = rs.filter((r) => num(r.correct) === 1).length;
        return { session_id: sid, participant_id: rs[0].participant_id, trial_id: p, pair: `${a} vs ${b}`, correct: k, n: rs.length, p_one_sided: S.binomGE(k, rs.length), critical: S.critical(rs.length) };
      });
      const K = people.reduce((s, x) => s + x.correct, 0), N = people.reduce((s, x) => s + x.n, 0), Ppool = S.binomGE(K, N);
      summary.push(...people);
      items.push({ label: `${a} vs ${b} (all)`, value: K / N, colour: Ppool < 0.05 ? '#2f8a4c' : '#5d6b7a', note: `${K}/${N}` });
      people.forEach((x) => items.push({ label: `  ${x.participant_id || x.session_id}`, value: x.correct / x.n, colour: x.p_one_sided < 0.05 ? '#2f8a4cbb' : '#9aa7b5', note: `${x.correct}/${x.n}` }));
      html += `<p><b>${esc(a)} vs ${esc(b)}:</b> ${K} of ${N} answers correct (${Math.round(100 * K / N)}%), pooled one-sided binomial p ${pfmt(Ppool).startsWith('<') ? pfmt(Ppool) : '= ' + pfmt(Ppool)}.
        ${people.filter((x) => x.p_one_sided < 0.05).length} of ${people.length} participants did better than guessing on their own (p &lt; .05).</p>`;
    });
    const plot = barPlot(items, `${title}: proportion correct (green = better than chance, p < .05)`, { chance: 0.5 });
    store[id] = { svg: plot, tidy: rows, summary, name: `${type.toLowerCase()}_${bid}` };
    html += `<div id="${id}">${plot}</div>${tools(id)}
      <details><summary>Each participant</summary><div class="table-wrap"><table class="stats"><thead><tr><th>Participant</th><th>Pair</th><th>Correct</th><th>%</th><th>Needed for p &lt; .05</th><th>p (1-sided)</th></tr></thead><tbody>
      ${summary.map((x) => `<tr><td>${esc(x.participant_id || x.session_id)}</td><td>${esc(x.pair)}</td><td>${x.correct}/${x.n}</td><td>${Math.round(100 * x.correct / x.n)}</td><td>${isFinite(x.critical) ? x.critical : 'not possible'}</td><td class="${x.p_one_sided < 0.05 ? 'sig' : ''}">${pfmt(x.p_one_sided)}</td></tr>`).join('')}
      </tbody></table></div></details></div>`;
    return html;
  }

  /* ================================================================== downloads */
  document.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-svg],[data-png],[data-csv],[data-sum]'); if (!b) return;
    const id = b.dataset.svg || b.dataset.png || b.dataset.csv || b.dataset.sum, s = store[id]; if (!s) return;
    if (b.dataset.svg) save(new Blob([s.svg], { type: 'image/svg+xml' }), `${s.name}.svg`);
    else if (b.dataset.csv) save(new Blob([toCSV(s.tidy)], { type: 'text/csv' }), `${s.name}_tidy.csv`);
    else if (b.dataset.sum) save(new Blob([toCSV(s.summary)], { type: 'text/csv' }), `${s.name}_summary.csv`);
    else {
      const img = new Image(), url = URL.createObjectURL(new Blob([s.svg], { type: 'image/svg+xml' }));
      img.onload = () => {
        const vb = s.svg.match(/viewBox="0 0 (\d+) (\d+)"/), w = +vb[1] * 2, h = +vb[2] * 2, c = document.createElement('canvas');
        c.width = w; c.height = h; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.drawImage(img, 0, 0, w, h);
        c.toBlob((bl) => save(bl, `${s.name}.png`)); URL.revokeObjectURL(url);
      };
      img.src = url;
    }
  });
})();
