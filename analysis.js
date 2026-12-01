/* ListenLab results analysis: reads results from the Google Sheet or CSV files, shows plots, statistics,
   listener checks and report text, and writes an R script that repeats the analysis. */
(() => {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (v) => (v === '' || v == null ? NaN : +v);

  const S = window.ListenLabStats;   // stats.js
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

  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } },
    del(k) { try { localStorage.removeItem(k); } catch (e) { } },
  };
  // a minimal ZIP writer (no compression), for the R script download
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = (u) => { let c = 0xffffffff; for (let i = 0; i < u.length; i++) c = CRC[(c ^ u[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  function zip(files) {   // files: [[name, text]]
    const parts = [], central = []; let off = 0;
    for (const [fname, text] of files) {
      const data = new TextEncoder().encode(text), name = new TextEncoder().encode(fname), crc = crc32(data);
      const h = new DataView(new ArrayBuffer(30)); h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true);
      parts.push(h.buffer, name, data);
      const c = new DataView(new ArrayBuffer(46)); c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, name.length, true); c.setUint32(42, off, true);
      central.push(c.buffer, name); off += 30 + name.length + data.length;
    }
    const csize = central.reduce((a, p) => a + p.byteLength, 0), e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, csize, true); e.setUint32(16, off, true);
    return new Blob([...parts, ...central, e.buffer], { type: 'application/zip' });
  }

  /** announce something to screen readers without moving focus */
  const say = (msg) => { const el = document.getElementById('sr-live'); if (!el) return; el.textContent = ''; setTimeout(() => { el.textContent = msg; }, 60); };

  /* ================================================================== data sources */
  const src = { sheet: null, csv: [] };   // the Sheet (if connected) and any CSV files
  let ALL = [], PARTS = {};
  const rowKey = (r) => [r.session_id, r.block_id, r.trial_id, r.presentation, r.repeat, r.condition_id].join('|');
  function rebuild() {
    ALL = []; PARTS = {}; const seen = new Set(); let dup = 0;
    const addRows = (rows) => rows.forEach((r) => { const k = rowKey(r); if (seen.has(k)) dup++; else { seen.add(k); ALL.push(r); } });
    const addParts = (ps) => ps.forEach((p) => { if (p.session_id) PARTS[p.session_id] = Object.assign(PARTS[p.session_id] || {}, p); });
    if (src.sheet) { addRows(src.sheet.results); addParts(src.sheet.participants); }
    src.csv.forEach((f) => (f.kind === 'results' ? addRows(f.rows) : addParts(f.rows)));
    return dup;
  }
  function refresh(extra = '') {
    const dup = rebuild(), nP = new Set(ALL.map((r) => r.session_id)).size, from = [];
    if (src.sheet) from.push(`your Sheet "${esc(src.sheet.name)}"`);
    if (src.csv.length) from.push(`${src.csv.length} CSV file${src.csv.length > 1 ? 's' : ''}`);
    $('#load-msg').innerHTML = (ALL.length ? `<b>${ALL.length}</b> rows from <b>${nP}</b> participant${nP === 1 ? '' : 's'}, from ${from.join(' and ')}.` +
      (dup ? ` ${dup} rows that appeared twice are counted once.` : '') : '') + (extra ? ' ' + extra : '');
    $('#clear').hidden = !src.sheet && !src.csv.length;
    ['#options', '#method', '#downloads'].forEach((s) => { $(s).hidden = !ALL.length; });
    groupOptions(); analyse();
  }
  async function loadFiles(files) {
    const bad = [];
    for (const f of files) {
      try {
        const rows = parseCSV(await f.text());
        const kind = rows.length && 'block_type' in rows[0] ? 'results' : rows.length && 'session_id' in rows[0] ? 'participants' : null;
        if (!kind) { bad.push(f.name); continue; }
        src.csv = src.csv.filter((x) => x.name !== f.name); src.csv.push({ name: f.name, kind, rows });
      } catch (e) { bad.push(f.name); }
    }
    refresh(bad.length ? `<span class="bad">Not a ListenLab results file: ${esc(bad.join(', '))}.</span>` : '');
    say(ALL.length ? `Loaded. The results are below, one section for each part of the test.` : 'No results loaded.');
  }
  $('#example').addEventListener('click', async () => {
    try { const r = await fetch('examples/example-results.csv'); if (!r.ok) throw 0; loadFiles([new File([await r.blob()], 'example-results.csv')]); }
    catch (e) { $('#load-msg').textContent = 'The example file could not be loaded.'; }
  });
  $('#files').addEventListener('change', (e) => { loadFiles(e.target.files); e.target.value = ''; });
  const drop = $('#drop');
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); loadFiles(e.dataTransfer.files); });
  $('#clear').addEventListener('click', () => { src.sheet = null; src.csv = []; $('#s-state').textContent = ''; $('#s-refresh').hidden = true; refresh(); });
  document.querySelectorAll('#options input, #options select').forEach((i) => i.addEventListener('change', analyse));

  /* ------------------------------------------------------------------ the Google Sheet */
  const SHEET_KEY = 'listenlab-analysis-sheet';
  (async () => {
    const saved = store.get(SHEET_KEY);
    if (saved) { $('#s-url').value = saved.url || ''; $('#s-key').value = saved.key || ''; $('#s-remember').checked = true; return; }
    try {
      const r = await fetch('config.json', { cache: 'no-store' }), c = await r.json();
      if (c.results && c.results.endpoint) { $('#s-url').value = c.results.endpoint; $('#s-url-note').textContent = '(found in this test\'s settings)'; }
    } catch (e) { }
  })();
  async function connect() {
    const url = $('#s-url').value.trim(), key = $('#s-key').value.trim(), st = $('#s-state');
    if (!url || !key) { st.innerHTML = '<span class="bad">Enter the web-app URL and your password.</span>'; return; }
    st.textContent = 'Connecting… (this can take up to 30 seconds)';
    const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 30000);
    try {
      const r = await fetch(url, { method: 'POST', body: JSON.stringify({ kind: 'read', key }), signal: ctl.signal }), j = await r.json();
      if (!j.ok) {
        const err = String(j.error || '').replace(/\.+$/, '');
        if (j.code === 'no_key' || /switched off/i.test(err)) {          // the Sheet has no password yet: walk them through it
          st.innerHTML = '<span class="bad">Your Sheet doesn\'t have a password yet.</span> In your Sheet, click the <b>ListenLab</b> menu &rarr; <b>Set the analysis password</b>. The steps are below.';
          showLine(); $('#s-setup').open = true; $('#s-setup').scrollIntoView({ behavior: 'smooth', block: 'center' });
        } else if (j.code === 'wrong_key' || /wrong password/i.test(err)) {
          st.innerHTML = '<span class="bad">That password doesn\'t match your Sheet\'s.</span> To see or change it, use the <b>ListenLab</b> menu in your Sheet &rarr; <b>Set the analysis password</b>.';
        } else if (/unknown request|invalid session/i.test(err)) {
          st.innerHTML = '<span class="bad">Your Sheet has an older copy of the script.</span> Paste in the latest <code>Code.gs</code>, add your password, and deploy a new version.';
        } else st.innerHTML = `<span class="bad">${esc(err)}.</span>`;
        return;
      }
      src.sheet = { name: j.sheet || 'Sheet', results: j.results || [], participants: j.participants || [] };
      if ($('#s-remember').checked) store.set(SHEET_KEY, { url, key }); else store.del(SHEET_KEY);
      st.innerHTML = `<span class="ok-txt">&#10003; Read ${src.sheet.results.length} rows and ${src.sheet.participants.length} participants at ${new Date().toLocaleTimeString()}.</span>`;
      $('#s-refresh').hidden = false; $('#s-setup').open = false;
      refresh(); say('Results loaded from your Sheet. They are below, one section for each part of the test.');
    } catch (e) {
      st.innerHTML = `<span class="bad">${e.name === 'AbortError' ? 'No answer from the Sheet after 30 seconds.' : 'No answer from the Sheet.'}</span> The usual causes:` + '<ul class="causes"><li>The URL must end in <code>/exec</code>. Copy it from <b>Deploy &rarr; Manage deployments</b>.</li><li>"Who has access" must be <b>Anyone</b>.</li><li>An ad blocker, or a work or university network, may be blocking Google scripts. Try another browser, or your mobile data.</li></ul>' +
        '<span class="muted">If you added the password just now, deploy a <b>new version</b> of the script.</span>';
    } finally { clearTimeout(tm); }
  }
  $('#s-connect').addEventListener('click', connect);
  $('#s-refresh').addEventListener('click', connect);
  $('#s-remember').addEventListener('change', () => { if (!$('#s-remember').checked) store.del(SHEET_KEY); });
  // the exact line to paste into the script, for whatever is in the Password box
  function showLine() {
    const k = $('#s-key').value.trim(), bad = /['"\\]/.test(k);
    $('#s-line').textContent = bad ? 'Please use only letters and numbers in the password (no quote marks or backslashes).' : `var READ_KEY = '${k}';`;
    $('#s-copy-line').hidden = bad; $('#s-line-wrap').hidden = !k;
  }
  $('#s-key').addEventListener('input', showLine);
  $('#s-gen').addEventListener('click', () => {
    const A = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789', r = new Uint32Array(20); crypto.getRandomValues(r);
    $('#s-key').value = Array.from(r, (x) => A[x % A.length]).join(''); showLine(); $('#s-copy-line').textContent = 'Copy the line';
  });
  $('#s-copy-line').addEventListener('click', async () => { try { await navigator.clipboard.writeText($('#s-line').textContent); $('#s-copy-line').textContent = 'Copied'; } catch (e) { } });

  /* ================================================================== groups */
  const PCOLS = (k) => k.startsWith('q_') || k === 'headphone_pass' || k === 'participant_id' || k === 'group';
  function enriched(rows) {   // add each participant's answers (Participants tab) to their rows
    return rows.map((r) => {
      const p = PARTS[r.session_id]; if (!p) return r;
      const o = { ...r }; for (const k in p) if (PCOLS(k) && (o[k] === undefined || o[k] === '')) o[k] = p[k];
      return o;
    });
  }
  const colName = (k) => (k === 'headphone_pass' ? 'Headphone check' : k === 'group' ? 'Test group' : k.startsWith('q_post_') ? `${k.slice(7)} (after the test)` : k.slice(2));
  let GROUP = '';
  const groupOf = (r) => {
    const v = r[GROUP];
    if (GROUP === 'headphone_pass') return String(v) === '1' ? 'Passed' : String(v) === '0' ? 'Failed' : 'Not checked';
    return v === '' || v == null ? 'No answer' : String(v);
  };
  function groupOptions() {
    const rows = enriched(ALL), per = {};
    rows.forEach((r) => { Object.keys(r).forEach((k) => { if (k === 'participant_id' || !PCOLS(k)) return; (per[k] = per[k] || new Map()).set(r.session_id, r[k]); }); });
    const ok = Object.keys(per).filter((k) => { const v = new Set([...per[k].values()].filter((x) => x !== '' && x != null).map(String)); return v.size >= 2 && v.size <= 8; });
    const sel = $('#o-group'), keep = sel.value;
    sel.innerHTML = '<option value="">Everyone together</option>' + ok.map((k) => `<option value="${esc(k)}">${esc(colName(k))}</option>`).join('');
    sel.value = ok.includes(keep) ? keep : '';
    $('#group-row').hidden = !ok.length;
  }

  /* ================================================================== plots */
  const PAL = ['#0b6e6e', '#2f8a4c', '#d08a12', '#c2412d', '#6a5acd', '#0f8b8d', '#a0522d', '#8e44ad', '#5d6b7a', '#e8890c', '#3d8fd1', '#b5651d'];
  const SERIES = ['#0b6e6e', '#e8890c', '#2f8a4c', '#c2412d', '#6a5acd', '#0f8b8d', '#a0522d', '#8e44ad'];
  const roleColour = (role, i) => (role === 'hidden_reference' ? '#0b6e6e' : role === 'anchor_low' ? '#c2412d' : role === 'anchor_mid' ? '#d08a12' : PAL[(i % (PAL.length - 1)) + 1]);
  /** conds: [{label, role, vals: [values for each series]}]; series: names (one series = everyone) */
  function mushraPlot(conds, title, series = ['All']) {
    const W = 860, L = 56, R = 16, T = series.length > 1 ? 52 : 34, B = 110, H = 380 + T - 34, pw = W - L - R, ph = H - T - B, n = conds.length, bw = pw / n, k = series.length;
    const Y = (v) => T + ph * (1 - v / 100);
    let s = `<svg class="plot" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" font-family="system-ui, sans-serif" role="img" aria-label="${esc(title)}. The numbers are in the table below the plot."><title>${esc(title)}</title>`;
    ['Excellent', 'Good', 'Fair', 'Poor', 'Bad'].forEach((lab, i) => {
      s += `<rect x="${L}" y="${Y(100 - i * 20)}" width="${pw}" height="${ph / 5}" fill="${i % 2 ? '#edf2f1' : '#f8faf9'}"/>`;
      s += `<text class="tick" x="${W - R - 4}" y="${Y(90 - i * 20) + 4}" text-anchor="end" fill="#8a97a6">${lab}</text>`;
    });
    for (let v = 0; v <= 100; v += 20) s += `<line class="grid" x1="${L}" x2="${L + pw}" y1="${Y(v)}" y2="${Y(v)}" stroke="#dde2e8"/><text class="tick" x="${L - 8}" y="${Y(v) + 4}" text-anchor="end" fill="#5d6b7a">${v}</text>`;
    s += `<text x="16" y="${T + ph / 2}" transform="rotate(-90 16 ${T + ph / 2})" text-anchor="middle" fill="#1b2430">Rating</text>`;
    conds.forEach((g, i) => {
      const slot = bw * 0.84 / k;
      g.vals.forEach((v, j) => {
        if (!v.length) return;
        const c = k > 1 ? SERIES[j % SERIES.length] : roleColour(g.role, i), cx = L + bw * i + bw * 0.08 + slot * (j + 0.5);
        const w = Math.min(k > 1 ? 18 : 46, slot * 0.42);
        const q1 = S.quantile(v, 0.25), md = S.quantile(v, 0.5), q3 = S.quantile(v, 0.75), iqr = q3 - q1;
        const lo = Math.min(...v.filter((x) => x >= q1 - 1.5 * iqr)), hi = Math.max(...v.filter((x) => x <= q3 + 1.5 * iqr));
        s += `<line x1="${cx - w * 0.6}" x2="${cx - w * 0.6}" y1="${Y(hi)}" y2="${Y(lo)}" stroke="${c}" stroke-width="1.5"/>`;
        s += `<rect x="${cx - w * 1.1}" y="${Y(q3)}" width="${w}" height="${Math.max(1, Y(q1) - Y(q3))}" fill="${c}" fill-opacity=".18" stroke="${c}" stroke-width="1.5"/>`;
        s += `<line x1="${cx - w * 1.1}" x2="${cx - w * 0.1}" y1="${Y(md)}" y2="${Y(md)}" stroke="${c}" stroke-width="2.5"/>`;
        v.filter((x) => x < lo || x > hi).forEach((x) => { s += `<circle cx="${cx - w * 0.6}" cy="${Y(x)}" r="2.5" fill="none" stroke="${c}"/>`; });
        const m = S.mean(v), ci = S.ci(v);
        if (!isNaN(ci) && v.length >= 3) s += `<line x1="${cx + w * 0.55}" x2="${cx + w * 0.55}" y1="${Y(Math.min(100, m + ci))}" y2="${Y(Math.max(0, m - ci))}" stroke="#1b2430" stroke-width="2"/>`;
        s += `<circle cx="${cx + w * 0.55}" cy="${Y(m)}" r="${k > 1 ? 4 : 5}" fill="${c}" stroke="#fff" stroke-width="1.5"/>`;
      });
      const cx = L + bw * (i + 0.5), lab = g.label.length > 22 ? g.label.slice(0, 21) + '…' : g.label;
      s += `<text x="${cx}" y="${T + ph + 14}" text-anchor="end" transform="rotate(-35 ${cx} ${T + ph + 14})" fill="#1b2430">${esc(lab)}</text>`;
    });
    s += `<text x="${L}" y="20" fill="#1b2430" font-weight="600">${esc(title)}</text><text x="${L + pw}" y="20" text-anchor="end" fill="#5d6b7a" font-size="11">box: median and quartiles · dot and bar: mean and 95% CI (n ≥ 3)</text>`;
    if (k > 1) { let x = L; series.forEach((nm, j) => { s += `<rect x="${x}" y="31" width="12" height="12" rx="2" fill="${SERIES[j % SERIES.length]}"/><text x="${x + 17}" y="41" fill="#1b2430" font-size="12">${esc(nm)}</text>`; x += 30 + nm.length * 7; }); }
    return s + '</svg>';
  }
  function barPlot(items, title, opts = {}) {   // items: [{label, value (0..1), colour, note, ci:[lo,hi]}]
    const W = 860, L = 220, R = 70, rowH = 30, T = 34, H = T + items.length * rowH + 30, pw = W - L - R, X = (v) => L + v * pw;
    let s = `<svg class="plot" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" font-family="system-ui, sans-serif" role="img" aria-label="${esc(title)}. The numbers are in the table below the plot."><title>${esc(title)}</title>`;
    for (let v = 0; v <= 1.0001; v += 0.25) s += `<line x1="${X(v)}" x2="${X(v)}" y1="${T - 6}" y2="${H - 24}" stroke="#dde2e8"/><text class="tick" x="${X(v)}" y="${H - 8}" text-anchor="middle" fill="#5d6b7a">${Math.round(v * 100)}%</text>`;
    if (opts.chance != null) s += `<line x1="${X(opts.chance)}" x2="${X(opts.chance)}" y1="${T - 10}" y2="${H - 24}" stroke="#c2412d" stroke-dasharray="4 3"/><text class="tick" x="${X(opts.chance) + 4}" y="${H - 28}" fill="#c2412d">chance</text>`;
    items.forEach((it, i) => {
      const y = T + i * rowH;
      s += `<text x="${L - 10}" y="${y + rowH / 2 + 4}" text-anchor="end" fill="#1b2430">${esc(it.label)}</text>`;
      if (it.parts) { let x0 = 0; it.parts.forEach((p) => { s += `<rect x="${X(x0)}" y="${y + 5}" width="${Math.max(0, X(x0 + p.v) - X(x0))}" height="${rowH - 10}" fill="${p.c}"/>`; x0 += p.v; }); }
      else s += `<rect x="${X(0)}" y="${y + 5}" width="${Math.max(2, X(it.value) - X(0))}" height="${rowH - 10}" rx="3" fill="${it.colour || '#0b6e6e'}"/>`;
      if (it.ci) s += `<line x1="${X(it.ci[0])}" x2="${X(it.ci[1])}" y1="${y + rowH / 2}" y2="${y + rowH / 2}" stroke="#1b2430" stroke-width="2"/><line x1="${X(it.ci[0])}" x2="${X(it.ci[0])}" y1="${y + 9}" y2="${y + rowH - 9}" stroke="#1b2430" stroke-width="2"/><line x1="${X(it.ci[1])}" x2="${X(it.ci[1])}" y1="${y + 9}" y2="${y + rowH - 9}" stroke="#1b2430" stroke-width="2"/>`;
      if (it.note) s += `<text x="${W - R + 8}" y="${y + rowH / 2 + 4}" fill="#1b2430" font-weight="600">${esc(it.note)}</text>`;
    });
    s += `<text x="${L}" y="18" fill="#1b2430" font-weight="600">${esc(title)}</text></svg>`;
    return s;
  }

  /* ================================================================== helpers for text */
  const pfmt = (p) => (isNaN(p) ? '–' : p < 0.001 ? '< .001' : p.toFixed(3).replace(/^0/, ''));
  const pEq = (p) => (isNaN(p) ? 'p = –' : p < 0.001 ? 'p < .001' : `p = ${pfmt(p)}`);
  const f1 = (v) => (isNaN(v) ? '–' : v.toFixed(1));
  const pct = (a, b) => (b ? Math.round(100 * a / b) : 0);
  const list = (a) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
  const CITE = 'The test was run and analysed with ListenLab (Smith, 2026).';
  const tools = (id) => `<div class="panel-tools" role="group" aria-label="Downloads"><button class="small-btn" data-svg="${id}">Download plot (SVG)</button><button class="small-btn" data-png="${id}">Download plot (PNG)</button><button class="small-btn" data-csv="${id}">Download tidy data (CSV)</button><button class="small-btn" data-sum="${id}">Download summary (CSV)</button></div>`;
  const reportBox = (id, text) => `<div class="report"><div class="report-head"><b>Report text</b> <span class="muted small">a starting point for your results section: check it and edit it</span>
    <button class="small-btn" data-copy="${id}" aria-label="Copy this report text">Copy</button></div><p id="rep_${id}">${esc(text)}</p></div>`;
  const store2 = {};     // id -> {svg, tidy, summary, name, report}
  let BLOCKS = [], FILTERED = [], QUALITY = { attn: new Map(), fast: new Map(), left: new Map() };

  /* ================================================================== data quality */
  const med = (a) => { const s = [...a].sort((x, y) => x - y), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : NaN; };
  function quality(rows) {
    const attn = new Map(), fast = new Map();
    // attention checks: how many each participant got wrong
    const per = {};
    rows.filter((r) => num(r.attention_check) === 1).forEach((r) => { const p = (per[r.session_id] = per[r.session_id] || [0, 0]); p[1]++; if (num(r.attention_pass) !== 1) p[0]++; });
    Object.entries(per).forEach(([s, [bad, n]]) => { if (bad) attn.set(s, `failed ${bad} of ${n} attention check${n > 1 ? 's' : ''}`); });
    // speed: each participant's typical (median) trial time in a part, against everyone's typical time in that part
    const trials = rows.filter((r) => num(r.attention_check) !== 1 && !isNaN(num(r.trial_s)));
    for (const b of new Set(trials.map((r) => r.block_id))) {
      const seen = new Set(), times = {};
      trials.filter((r) => r.block_id === b).forEach((r) => {
        const k = [r.session_id, r.trial_id, r.presentation, r.repeat].join('|'); if (seen.has(k)) return; seen.add(k);
        (times[r.session_id] = times[r.session_id] || []).push(num(r.trial_s));
      });
      const mine = Object.fromEntries(Object.entries(times).map(([s, t]) => [s, med(t)])), all = med(Object.values(mine));
      if (Object.keys(mine).length < 3 || !(all > 0)) continue;
      Object.entries(mine).forEach(([s, m]) => { if (m < all / 3 && !fast.has(s)) fast.set(s, `typical trial ${m.toFixed(1)} s against ${all.toFixed(1)} s for everyone`); });
    }
    // answering without listening: pair trials where a version was never played
    const pairs = {};
    rows.filter((r) => ['ab', 'abx'].includes(r.block_type) && num(r.attention_check) !== 1).forEach((r) => {
      const p = (pairs[r.session_id] = pairs[r.session_id] || [0, 0]); p[1]++;
      if (['plays_a', 'plays_b', 'plays_x'].some((k) => r[k] !== undefined && r[k] !== '' && num(r[k]) === 0)) p[0]++;
    });
    Object.entries(pairs).forEach(([s, [skip, n]]) => { if (n >= 4 && skip / n >= 0.5 && !fast.has(s)) fast.set(s, `answered ${skip} of ${n} trials without playing every version`); });
    return { attn, fast };
  }

  /* ================================================================== analysis */
  function analyse() {
    const out = $('#out'); if (!ALL.length) { out.innerHTML = ''; return; }
    GROUP = $('#o-group').value;
    let rows = enriched(ALL).filter((r) => num(r.preview) !== 1);
    if (!$('#o-practice').checked) rows = rows.filter((r) => num(r.practice) !== 1);
    if ($('#o-hp').checked) rows = rows.filter((r) => String(r.headphone_pass) !== '0');
    const q = quality(rows), left = new Map();
    $('#o-attn-row').hidden = !rows.some((r) => num(r.attention_check) === 1);
    if ($('#o-attn').checked) q.attn.forEach((w, s) => left.set(s, w));
    if ($('#o-fast').checked) q.fast.forEach((w, s) => { if (!left.has(s)) left.set(s, w); });
    QUALITY = { ...q, left };
    rows = rows.filter((r) => num(r.attention_check) !== 1 && !left.has(r.session_id));
    const blocks = [...new Set(rows.map((r) => r.block_id))];
    if ($('#o-incomplete').checked) {
      const have = {};
      rows.forEach((r) => { (have[r.session_id] = have[r.session_id] || new Set()).add(r.block_id); });
      rows = rows.filter((r) => blocks.every((b) => have[r.session_id].has(b)));
    }
    FILTERED = rows; BLOCKS = [];
    let html = participantsCard(rows);
    for (const b of [...new Set(rows.map((r) => r.block_id))]) {
      const br = rows.filter((r) => r.block_id === b), type = br[0].block_type;
      BLOCKS.push({ id: b, type, title: br[0].block_title || b });
      html += type === 'mushra' ? mushraCard(b, br) : type === 'ab' ? abCard(b, br) : type === 'acr' ? acrCard(b, br) : discrimCard(b, br);
    }
    out.innerHTML = html;
    // tables: header cells are column headers, and each part's buttons say which part they belong to
    const qa = (q) => [...out.querySelectorAll(q)];
    qa('thead th').forEach((th) => th.setAttribute('scope', 'col'));
    qa('.card').forEach((card) => { const h = card.querySelector('h2'); const g = card.querySelector('.panel-tools'); if (h && g) g.setAttribute('aria-label', `Downloads for ${h.textContent}`); });
  }

  function participantsCard(rows) {
    const ids = [...new Set(rows.map((r) => r.session_id))];
    const first = Object.fromEntries(ids.map((id) => [id, rows.find((r) => r.session_id === id)]));
    const qcols = [...new Set(rows.flatMap((r) => Object.keys(r)))].filter((k) => k.startsWith('q_'));
    let html = `<div class="card"><h2>Participants</h2><p><b>${ids.length}</b> participant${ids.length === 1 ? '' : 's'} with the options below, ${rows.length} rows.</p>`;
    const hp = ids.map((id) => first[id].headphone_pass).filter((v) => v !== '' && v != null);
    if (hp.length) html += `<p>Headphone check: ${hp.filter((v) => String(v) === '1').length} passed, ${hp.filter((v) => String(v) === '0').length} failed.</p>`;
    const grp = ids.map((id) => first[id].group).filter((v) => v !== '' && v != null);
    if (grp.length) { const c = {}; grp.forEach((g) => { c[g] = (c[g] || 0) + 1; }); html += `<p>Test groups: ${Object.keys(c).sort().map((g) => `${esc(g)} (${c[g]})`).join(', ')}. <span class="muted small">To compare groups on parts everyone did, choose "Test group" under Options.</span></p>`; }
    const flagList = (m) => [...m].map(([s, w]) => `<code>${esc(s)}</code> (${esc(w)})`).join('; ');
    if (QUALITY.left.size) html += `<p class="small"><b>Left out for data quality: ${QUALITY.left.size} participant${QUALITY.left.size > 1 ? 's' : ''}:</b> ${flagList(QUALITY.left)}.</p>`;
    const notLeft = new Map([...QUALITY.attn, ...QUALITY.fast].filter(([s]) => !QUALITY.left.has(s)));
    if (notLeft.size) html += `<p class="small"><b>Worth a look</b> <span class="muted">(still included: change this under Options)</span>: ${flagList(notLeft)}.</p>`;
    else if (!QUALITY.left.size) html += '<p class="small muted">Data quality: nobody failed an attention check or rushed.</p>';
    qcols.forEach((q) => {
      const vals = ids.map((id) => first[id][q]).filter((v) => v !== '' && v != null);
      const counts = {}; vals.forEach((v) => String(v).split('; ').forEach((x) => { counts[x] = (counts[x] || 0) + 1; }));
      const keys = Object.keys(counts);
      if (keys.length > 12) {
        html += `<details class="small"><summary><b>${esc(colName(q))}</b>: ${vals.length} answers</summary><ul>${vals.slice(0, 200).map((v) => `<li>${esc(v)}</li>`).join('')}</ul></details>`;
        return;
      }
      html += `<p class="small"><b>${esc(colName(q))}</b>: ${keys.sort((a, b) => counts[b] - counts[a]).map((k) => `${esc(k)} (${counts[k]})`).join(', ')}</p>`;
    });
    return html + '</div>';
  }

  /* ------------------------------------------------------------------ MUSHRA */
  function mushraCard(bid, rows) {
    const title = rows[0].block_title || bid, id = `m_${bid}`;
    const ratings = rows.filter((r) => !isNaN(num(r.rating)));
    // post-screening (ITU-R BS.1534-3)
    const excluded = new Map(), bySession = {};
    ratings.forEach((r) => { (bySession[r.session_id] = bySession[r.session_id] || []).push(r); });
    const rule = (role, bad, why) => Object.entries(bySession).forEach(([sid, rs]) => {
      const t = rs.filter((r) => r.role === role); if (!t.length) return;
      const n = t.filter((r) => bad(num(r.rating))).length;
      if (n / t.length > 0.15) excluded.set(sid, `${why} in ${n} of ${t.length} trials`);
    });
    if ($('#o-screen').checked) rule('hidden_reference', (v) => v < 90, 'rated the hidden reference below 90');
    if ($('#o-anchor').checked) rule('anchor_mid', (v) => v > 90, 'rated the mid anchor above 90');
    const kept = ratings.filter((r) => !excluded.has(r.session_id));
    const info = {}; kept.forEach((r) => { info[r.condition_id] = info[r.condition_id] || r; });
    const roleOrder = { hidden_reference: 0, condition: 1, anchor: 2, anchor_mid: 3, anchor_low: 4 };
    const conds = Object.keys(info).map((c) => ({ id: c, label: info[c].condition_label || c, role: info[c].role || 'condition', values: kept.filter((r) => r.condition_id === c).map((r) => num(r.rating)) }))
      .sort((a, b) => (roleOrder[a.role] ?? 1) - (roleOrder[b.role] ?? 1) || S.mean(b.values) - S.mean(a.values));
    const people = [...new Set(kept.map((r) => r.session_id))], trials = [...new Set(kept.map((r) => r.trial_id))];
    const series = GROUP ? [...new Set(kept.map(groupOf))].sort() : ['All'];
    const valsFor = (rs, c) => series.map((g) => rs.filter((r) => r.condition_id === c && (!GROUP || groupOf(r) === g)).map((r) => num(r.rating)));
    const plot = mushraPlot(conds.map((c) => ({ ...c, vals: valsFor(kept, c.id) })), `${title}: all trials${GROUP ? `, by ${colName(GROUP)}` : ''}`, series);
    const trialPlots = trials.length > 1 ? trials.map((t) => mushraPlot(conds.map((c) => ({ ...c, vals: valsFor(kept.filter((r) => r.trial_id === t), c.id) })),
      `${kept.find((r) => r.trial_id === t).trial_title || t}`, series)).join('') : '';
    // Friedman + pairwise Wilcoxon on participant × trial blocks
    const blocksMap = {}; kept.forEach((r) => { const k = `${r.session_id}|${r.trial_id}`; (blocksMap[k] = blocksMap[k] || {})[r.condition_id] = num(r.rating); });
    const order = conds.map((g) => g.id), complete = Object.values(blocksMap).filter((b) => order.every((c) => b[c] !== undefined));
    let statsHtml = '', fr = null, pairs = [], wx = [], adj = [];
    if (complete.length >= 2 && order.length >= 2) {
      fr = S.friedman(complete.map((b) => order.map((c) => b[c])));
      for (let i = 0; i < order.length; i++) for (let j = i + 1; j < order.length; j++) pairs.push([i, j]);
      wx = pairs.map(([i, j]) => S.wilcoxon(complete.map((b) => b[order[i]]), complete.map((b) => b[order[j]])));
      adj = S.holm(wx.map((w) => w.p));
      statsHtml = `<p><b>Friedman test:</b> &chi;&sup2;(${fr.df}) = ${fr.chi2.toFixed(2)}, ${pEq(fr.p)}, n = ${fr.n} blocks (participant &times; trial)${Object.keys(blocksMap).length > fr.n ? `; ${Object.keys(blocksMap).length - fr.n} incomplete blocks left out` : ''}.</p>
        <details><summary>Pairwise comparisons (Wilcoxon signed-rank, Holm-corrected)</summary><div class="table-wrap"><table class="stats"><thead><tr><th>Comparison</th><th>n</th><th>W+</th><th>z</th><th>r</th><th>p</th><th>p (Holm)</th></tr></thead><tbody>
        ${pairs.map(([i, j], k) => `<tr><td>${esc(conds[i].label)} vs ${esc(conds[j].label)}</td><td>${wx[k].n}</td><td>${wx[k].W}</td><td>${wx[k].z.toFixed(2)}</td><td>${wx[k].n ? (Math.abs(wx[k].z) / Math.sqrt(wx[k].n)).toFixed(2) : '–'}</td><td>${pfmt(wx[k].p)}${wx[k].exact ? '' : '*'}</td><td class="${adj[k] < 0.05 ? 'sig' : ''}">${pfmt(adj[k])}</td></tr>`).join('')}
        </tbody></table></div><p class="muted small">* normal approximation (ties, or n &gt; 30). Otherwise exact. Bold green: significant at .05 after correction.</p></details>`;
    } else statsHtml = '<p class="muted">Not enough complete data yet for the significance tests.</p>';
    // groups: Kruskal-Wallis on each participant's mean rating, per condition
    let groupHtml = '', groupSig = [];
    if (GROUP && series.length >= 2) {
      const pm = (c, g) => people.filter((s) => groupOf(kept.find((r) => r.session_id === s)) === g).map((s) => kept.filter((r) => r.session_id === s && r.condition_id === c).map((r) => num(r.rating))).filter((v) => v.length).map(S.mean);
      const kw = conds.map((c) => ({ c, per: series.map((g) => pm(c.id, g)) })).map((x) => ({ ...x, t: S.kruskal(x.per) }));
      const kadj = S.holm(kw.map((x) => (isNaN(x.t.p) ? 1 : x.t.p)));
      groupSig = kw.filter((x, k) => kadj[k] < 0.05).map((x) => x.c.label);
      groupHtml = `<details open><summary>Groups compared: <b>${esc(colName(GROUP))}</b> (Kruskal-Wallis on each participant's mean rating)</summary><div class="table-wrap"><table class="stats"><thead><tr><th>Condition</th>${series.map((g) => `<th>${esc(g)}<br><span class="muted">mean (n)</span></th>`).join('')}<th>H</th><th>p</th><th>p (Holm)</th></tr></thead><tbody>
        ${kw.map((x, k) => `<tr><td>${esc(x.c.label)}</td>${x.per.map((v) => `<td>${v.length ? f1(S.mean(v)) : '–'} (${v.length})</td>`).join('')}<td>${isNaN(x.t.H) ? '–' : x.t.H.toFixed(2)}</td><td>${pfmt(x.t.p)}</td><td class="${kadj[k] < 0.05 ? 'sig' : ''}">${pfmt(kadj[k])}</td></tr>`).join('')}
        </tbody></table></div><p class="muted small">Each participant counts once per condition (their mean over trials). With small groups these tests have little power: treat them as exploratory.</p></details>`;
    }
    // listener checks
    const condMean = (c, notSid) => { const v = ratings.filter((r) => r.condition_id === c && r.session_id !== notSid).map((r) => num(r.rating)); return v.length ? S.mean(v) : NaN; };
    const lc = Object.entries(bySession).map(([sid, rs]) => {
      const hr = rs.filter((r) => r.role === 'hidden_reference').map((r) => num(r.rating)), lo = rs.filter((r) => r.role === 'anchor_low').map((r) => num(r.rating));
      const cs = [...new Set(rs.map((r) => r.condition_id))], mine = cs.map((c) => S.mean(rs.filter((r) => r.condition_id === c).map((r) => num(r.rating)))), others = cs.map((c) => condMean(c, sid));
      const okIdx = others.map((v, i) => (!isNaN(v) ? i : -1)).filter((i) => i >= 0);
      const rho = okIdx.length >= 3 ? S.spearman(okIdx.map((i) => mine[i]), okIdx.map((i) => others[i])).rho : NaN;
      const hrFail = hr.length ? hr.filter((v) => v < 90).length / hr.length : NaN;
      return { sid, pid: rs[0].participant_id, trials: new Set(rs.map((r) => r.trial_id)).size, hrMed: hr.length ? S.quantile(hr, 0.5) : NaN, hrFail, lo: lo.length ? S.mean(lo) : NaN, rho, out: excluded.has(sid),
        flag: excluded.has(sid) ? 'left out' : (hrFail > 0.15 || rho < 0.3) ? 'check' : '' };
    });
    // order effect: does the button position change ratings?
    const cellMean = {}; kept.forEach((r) => { const k = `${r.trial_id}|${r.condition_id}`; (cellMean[k] = cellMean[k] || []).push(num(r.rating)); });
    const withPos = kept.filter((r) => !isNaN(num(r.position)));
    const resid = withPos.map((r) => num(r.rating) - S.mean(cellMean[`${r.trial_id}|${r.condition_id}`]));
    const posSp = withPos.length >= 10 ? S.spearman(withPos.map((r) => num(r.position)), resid) : null;
    const posTab = [...new Set(withPos.map((r) => num(r.position)))].sort((a, b) => a - b).map((p) => { const v = resid.filter((_, i) => num(withPos[i].position) === p); return [p, S.mean(v), v.length]; });
    const posOK = !posSp || posSp.p >= 0.05;
    const checksHtml = `<details><summary>Listener checks${lc.some((x) => x.flag === 'check') ? ' <span class="warn-txt">(some listeners to look at)</span>' : ''}</summary>
      <div class="table-wrap"><table class="stats"><thead><tr><th>Participant</th><th>Trials</th><th>Hidden ref. median</th><th>Hidden ref. &lt; 90</th><th>Low anchor mean</th><th>Agreement &rho;</th><th></th></tr></thead><tbody>
      ${lc.map((x) => `<tr><td>${esc(x.pid || x.sid)}</td><td>${x.trials}</td><td>${f1(x.hrMed)}</td><td>${isNaN(x.hrFail) ? '–' : pct(x.hrFail, 1) + '%'}</td><td>${f1(x.lo)}</td><td>${isNaN(x.rho) ? '–' : x.rho.toFixed(2)}</td><td class="${x.flag === 'check' ? 'warn-txt' : 'muted'}">${x.flag}</td></tr>`).join('')}
      </tbody></table></div><p class="muted small"><b>Agreement &rho;</b> is the Spearman correlation between a listener's mean rating of each condition and everyone else's. Low values (below about 0.3) mean that listener ranked the conditions differently from the rest. That may be worth a look, but it isn't a reason on its own to leave them out.</p>
      ${posSp ? `<p class="small"><b>Position on screen:</b> ${posOK ? 'no clear effect of which numbered button a version was on' : '<span class="warn-txt">ratings depended on the button position</span>'} (Spearman &rho; = ${posSp.rho.toFixed(2)}, ${pEq(posSp.p)}). Mean difference from the version's average, by position: ${posTab.map(([p, m]) => `${p}: ${m >= 0 ? '+' : ''}${f1(m)}`).join(' · ')}.</p>` : ''}</details>`;
    // summary, report
    const summary = conds.map((g) => ({ condition_id: g.id, label: g.label, role: g.role, n: g.values.length, mean: S.mean(g.values), ci95: S.ci(g.values), sd: S.sd(g.values), median: S.quantile(g.values, 0.5), q1: S.quantile(g.values, 0.25), q3: S.quantile(g.values, 0.75) }));
    let rep = `${people.length} listener${people.length === 1 ? '' : 's'} completed the MUSHRA test "${title}" (${trials.length} trial${trials.length === 1 ? '' : 's'})`;
    rep += excluded.size ? `, after ${excluded.size} ${excluded.size === 1 ? 'was' : 'were'} left out by ITU-R BS.1534-3 post-screening (hidden reference rated below 90 in more than 15% of trials). ` : '. ';
    rep += `Mean ratings (with 95% confidence intervals) were: ${list(summary.map((s) => `${s.label} ${f1(s.mean)} (±${f1(s.ci95)})`))}. `;
    if (fr) {
      rep += `A Friedman test showed ${fr.p < 0.05 ? 'a significant' : 'no significant'} effect of condition, χ²(${fr.df}) = ${fr.chi2.toFixed(2)}, ${pEq(fr.p)}. `;
      const sig = adj.filter((p) => p < 0.05).length, non = pairs.map(([i, j], k) => [conds[i].label, conds[j].label, adj[k]]).filter((x) => x[2] >= 0.05);
      rep += `Pairwise Wilcoxon signed-rank tests with Holm correction found significant differences between ${sig} of ${pairs.length} pairs of conditions`;
      rep += non.length && non.length <= 6 ? `; these pairs did not differ significantly: ${list(non.map(([a, b, p]) => `${a} and ${b} (${pEq(p)})`))}. ` : '. ';
    }
    if (GROUP && series.length >= 2) rep += groupSig.length ? `Comparing participants by ${colName(GROUP)}, ratings differed significantly between groups (Kruskal-Wallis, Holm-corrected) for ${list(groupSig)}. ` : `Comparing participants by ${colName(GROUP)}, no condition differed significantly between groups (Kruskal-Wallis, Holm-corrected). `;
    rep += CITE;
    store2[id] = { svg: plot, tidy: kept, summary, name: `mushra_${bid}`, report: rep };
    const exHtml = excluded.size ? `<p class="small"><b>Post-screening left out ${excluded.size} participant${excluded.size > 1 ? 's' : ''}:</b> ${[...excluded].map(([s, w]) => `<code>${esc(s)}</code> (${esc(w)})`).join('; ')}.</p>` : ($('#o-screen').checked ? '<p class="small muted">Post-screening: nobody was left out.</p>' : '');
    return `<div class="card"><h2>MUSHRA: ${esc(title)}</h2>
      <p class="small muted">${people.length} participants · ${trials.length} trial${trials.length > 1 ? 's' : ''} · ${kept.length} ratings</p>
      ${exHtml}<div id="${id}">${plot}</div>${tools(id)}
      <div class="table-wrap"><table class="stats"><thead><tr><th>Condition</th><th>Role</th><th>n</th><th>Mean</th><th>95% CI</th><th>SD</th><th>Median</th><th>IQR</th></tr></thead><tbody>
      ${summary.map((s) => `<tr><td>${esc(s.label)}</td><td>${esc(s.role)}</td><td>${s.n}</td><td>${f1(s.mean)}</td><td>&plusmn; ${f1(s.ci95)}</td><td>${f1(s.sd)}</td><td>${f1(s.median)}</td><td>${f1(s.q1)}–${f1(s.q3)}</td></tr>`).join('')}
      </tbody></table></div>${statsHtml}${groupHtml}${checksHtml}
      ${trialPlots ? `<details><summary>Each trial separately</summary>${trialPlots}</details>` : ''}${reportBox(id, rep)}</div>`;
  }

  /* ------------------------------------------------------------------ A/B preference */
  function abCard(bid, rows) {
    const title = rows[0].block_title || bid, id = `ab_${bid}`;
    const pairs = [...new Set(rows.map((r) => r.trial_id))], items = [], summary = [], reps = [];
    const series = GROUP ? [...new Set(rows.map(groupOf))].sort() : [null];
    pairs.forEach((p) => {
      const pr = rows.filter((r) => r.trial_id === p), a = pr[0].a_label || pr[0].a_id, b = pr[0].b_label || pr[0].b_id;
      series.forEach((g) => {
        const rs = g == null ? pr : pr.filter((r) => groupOf(r) === g);
        const na = rs.filter((r) => r.choice === 'a').length, nb = rs.filter((r) => r.choice === 'b').length, nn = rs.filter((r) => r.choice === 'none').length, n = rs.length;
        if (!n) return;
        const p2 = S.binom2(na, na + nb), lab = `${a} vs ${b}${g == null ? '' : ` · ${g}`}`;
        summary.push({ trial_id: p, group: g ?? '', version_1: a, version_2: b, n, prefer_1: na, prefer_2: nb, no_preference: nn, p_binomial_two_sided: p2 });
        items.push({ label: lab, parts: [{ v: na / n, c: '#0b6e6e' }, { v: nn / n, c: '#c9d3de' }, { v: nb / n, c: '#2f8a4c' }], note: `p ${pfmt(p2)}` });
        if (g == null) reps.push(`For ${a} versus ${b}, ${na} of ${n} answers (${pct(na, n)}%) preferred ${a} and ${nb} (${pct(nb, n)}%) preferred ${b}${nn ? `, with ${nn} giving no preference` : ''}. ${p2 < 0.05 ? 'This preference was significant' : 'This difference was not significant'} (two-sided binomial test${nn ? ' excluding "no preference"' : ''}, ${pEq(p2)}).`);
      });
    });
    const plot = barPlot(items, `${title}: preference (blue = version 1, grey = no preference, green = version 2)`);
    const rep = `${new Set(rows.map((r) => r.session_id)).size} participants took part in the A/B preference test "${title}". ${reps.join(' ')} ${CITE}`;
    store2[id] = { svg: plot, tidy: rows, summary, name: `ab_${bid}`, report: rep };
    return `<div class="card"><h2>A/B preference: ${esc(title)}</h2><p class="small muted">${new Set(rows.map((r) => r.session_id)).size} participants · ${rows.length} answers</p>
      <div id="${id}">${plot}</div>${tools(id)}
      <div class="table-wrap"><table class="stats"><thead><tr><th>Pair</th>${GROUP ? '<th>Group</th>' : ''}<th>n</th><th>Prefer version 1</th><th>Prefer version 2</th><th>No preference</th><th>p (binomial, 2-sided)</th></tr></thead><tbody>
      ${summary.map((s) => `<tr><td>${esc(s.version_1)} vs ${esc(s.version_2)}</td>${GROUP ? `<td>${esc(s.group)}</td>` : ''}<td>${s.n}</td><td>${s.prefer_1} (${pct(s.prefer_1, s.n)}%)</td><td>${s.prefer_2} (${pct(s.prefer_2, s.n)}%)</td><td>${s.no_preference}</td><td class="${s.p_binomial_two_sided < 0.05 ? 'sig' : ''}">${pfmt(s.p_binomial_two_sided)}</td></tr>`).join('')}
      </tbody></table></div>${reportBox(id, rep)}</div>`;
  }

  /* ------------------------------------------------------------------ ABX / AXB */
  function discrimCard(bid, rows) {
    const title = rows[0].block_title || bid, type = rows[0].block_type.toUpperCase(), id = `d_${bid}`;
    const pairs = [...new Set(rows.map((r) => r.trial_id))], summary = [], items = [], reps = [];
    let html = `<div class="card"><h2>${type}: ${esc(title)}</h2><p class="small muted">${new Set(rows.map((r) => r.session_id)).size} participants · ${rows.length} answers</p>`;
    pairs.forEach((p) => {
      const pr = rows.filter((r) => r.trial_id === p), a = pr[0].a_label || pr[0].a_id, b = pr[0].b_label || pr[0].b_id;
      const people = [...new Set(pr.map((r) => r.session_id))].map((sid) => {
        const rs = pr.filter((r) => r.session_id === sid), k = rs.filter((r) => num(r.correct) === 1).length, ci = S.clopper(k, rs.length);
        return { session_id: sid, participant_id: rs[0].participant_id, group: GROUP ? groupOf(rs[0]) : '', trial_id: p, pair: `${a} vs ${b}`, correct: k, n: rs.length, ci_low: ci[0], ci_high: ci[1], p_one_sided: S.binomGE(k, rs.length), critical: S.critical(rs.length) };
      });
      const K = people.reduce((s, x) => s + x.correct, 0), N = people.reduce((s, x) => s + x.n, 0), Ppool = S.binomGE(K, N), ci = S.clopper(K, N);
      const better = people.filter((x) => x.p_one_sided < 0.05).length;
      summary.push(...people);
      items.push({ label: `${a} vs ${b} (all)`, value: K / N, ci, colour: Ppool < 0.05 ? '#2f8a4c' : '#5d6b7a', note: `${K}/${N}` });
      if (GROUP) [...new Set(people.map((x) => x.group))].sort().forEach((g) => {
        const gp = people.filter((x) => x.group === g), k = gp.reduce((s, x) => s + x.correct, 0), n = gp.reduce((s, x) => s + x.n, 0);
        items.push({ label: `  ${g}`, value: k / n, ci: S.clopper(k, n), colour: S.binomGE(k, n) < 0.05 ? '#2f8a4cbb' : '#9aa7b5', note: `${k}/${n}` });
      });
      else people.forEach((x) => items.push({ label: `  ${x.participant_id || x.session_id}`, value: x.correct / x.n, colour: x.p_one_sided < 0.05 ? '#2f8a4cbb' : '#9aa7b5', note: `${x.correct}/${x.n}` }));
      html += `<p><b>${esc(a)} vs ${esc(b)}:</b> ${K} of ${N} answers correct (${pct(K, N)}%, 95% CI ${pct(ci[0], 1)}–${pct(ci[1], 1)}%), pooled one-sided binomial ${pEq(Ppool)}.
        ${better} of ${people.length} participants did better than guessing on their own (p &lt; .05).</p>`;
      reps.push(`For ${a} versus ${b}, listeners identified X correctly in ${K} of ${N} trials (${pct(K, N)}%, 95% Clopper-Pearson CI ${pct(ci[0], 1)}–${pct(ci[1], 1)}%), which is ${Ppool < 0.05 ? 'significantly above' : 'not significantly above'} chance (one-sided binomial test on pooled answers, ${pEq(Ppool)}). ${better} of ${people.length} listeners individually scored above chance (p < .05).`);
    });
    const plot = barPlot(items, `${title}: proportion correct with 95% CI (green = better than chance, p < .05)`, { chance: 0.5 });
    const rep = `${new Set(rows.map((r) => r.session_id)).size} participants took part in the ${type} test "${title}". ${reps.join(' ')} ${CITE}`;
    store2[id] = { svg: plot, tidy: rows, summary, name: `${type.toLowerCase()}_${bid}`, report: rep };
    html += `<div id="${id}">${plot}</div>${tools(id)}
      <details><summary>Each participant</summary><div class="table-wrap"><table class="stats"><thead><tr><th>Participant</th>${GROUP ? '<th>Group</th>' : ''}<th>Pair</th><th>Correct</th><th>%</th><th>95% CI</th><th>Needed for p &lt; .05</th><th>p (1-sided)</th></tr></thead><tbody>
      ${summary.map((x) => `<tr><td>${esc(x.participant_id || x.session_id)}</td>${GROUP ? `<td>${esc(x.group)}</td>` : ''}<td>${esc(x.pair)}</td><td>${x.correct}/${x.n}</td><td>${pct(x.correct, x.n)}</td><td>${pct(x.ci_low, 1)}–${pct(x.ci_high, 1)}%</td><td>${isFinite(x.critical) ? x.critical : 'not possible'}</td><td class="${x.p_one_sided < 0.05 ? 'sig' : ''}">${pfmt(x.p_one_sided)}</td></tr>`).join('')}
      </tbody></table></div></details>${reportBox(id, rep)}`;
    return html + '</div>';
  }

  /* ------------------------------------------------------------------ MOS (ACR, ITU-T P.800) */
  function mosPlot(conds, title, series, labels) {   // conds: [{label, role, vals: [values per series]}]
    const k = series.length, top = labels.length, W = 860, L = 120, R = 16, T = k > 1 ? 52 : 34, B = 110, H = 360 + T - 34, pw = W - L - R, ph = H - T - B, bw = pw / conds.length;
    const Y = (v) => T + ph * (1 - (v - 1) / (top - 1));
    let s = `<svg class="plot" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" font-family="system-ui, sans-serif" role="img" aria-label="${esc(title)}. The numbers are in the table below the plot."><title>${esc(title)}</title>`;
    labels.forEach((lab, i) => { const v = i + 1; s += `<line x1="${L}" x2="${L + pw}" y1="${Y(v)}" y2="${Y(v)}" stroke="#dde2e8"/><text x="${L - 8}" y="${Y(v) + 4}" text-anchor="end" fill="#5d6b7a" font-size="12">${v} ${esc(lab)}</text>`; });
    conds.forEach((g, i) => {
      const slot = bw * 0.7 / k;
      g.vals.forEach((v, j) => {
        if (!v.length) return;
        const c = k > 1 ? SERIES[j % SERIES.length] : roleColour(g.role, i), cx = L + bw * i + bw * 0.15 + slot * (j + 0.5), m = S.mean(v), ci = S.ci(v);
        if (!isNaN(ci) && v.length >= 3) s += `<line x1="${cx}" x2="${cx}" y1="${Y(Math.min(top, m + ci))}" y2="${Y(Math.max(1, m - ci))}" stroke="#1b2430" stroke-width="2"/><line x1="${cx - 6}" x2="${cx + 6}" y1="${Y(Math.min(top, m + ci))}" y2="${Y(Math.min(top, m + ci))}" stroke="#1b2430" stroke-width="2"/><line x1="${cx - 6}" x2="${cx + 6}" y1="${Y(Math.max(1, m - ci))}" y2="${Y(Math.max(1, m - ci))}" stroke="#1b2430" stroke-width="2"/>`;
        s += `<circle cx="${cx}" cy="${Y(m)}" r="7" fill="${c}" stroke="#fff" stroke-width="1.5"/>`;
        if (k === 1) s += `<text x="${cx + 12}" y="${Y(m) + 4}" fill="#1b2430" font-size="12" font-weight="600">${m.toFixed(2)}</text>`;
      });
      const cx = L + bw * (i + 0.5), lab = g.label.length > 22 ? g.label.slice(0, 21) + '…' : g.label;
      s += `<text x="${cx}" y="${T + ph + 16}" text-anchor="end" transform="rotate(-35 ${cx} ${T + ph + 16})" fill="#1b2430">${esc(lab)}</text>`;
    });
    s += `<text x="${L}" y="20" fill="#1b2430" font-weight="600">${esc(title)}</text><text x="${L + pw}" y="20" text-anchor="end" fill="#5d6b7a" font-size="11">dot: mean opinion score · bar: 95% CI (n ≥ 3)</text>`;
    if (k > 1) { let x = L; series.forEach((nm, j) => { s += `<rect x="${x}" y="31" width="12" height="12" rx="2" fill="${SERIES[j % SERIES.length]}"/><text x="${x + 17}" y="41" fill="#1b2430" font-size="12">${esc(nm)}</text>`; x += 30 + nm.length * 7; }); }
    return s + '</svg>';
  }
  function acrCard(bid, rows) {
    const title = rows[0].block_title || bid, id = `q_${bid}`;
    const R = rows.filter((r) => !isNaN(num(r.rating)));
    const maxV = Math.max(5, ...R.map((r) => num(r.rating)));
    const labelsBy = {}; R.forEach((r) => { if (r.rating_label) labelsBy[num(r.rating)] = r.rating_label; });
    const labels = Array.from({ length: maxV }, (_, i) => labelsBy[i + 1] || ['Bad', 'Poor', 'Fair', 'Good', 'Excellent'][i] || String(i + 1));
    const info = {}; R.forEach((r) => { info[r.condition_id] = info[r.condition_id] || r; });
    const roleOrder = { hidden_reference: 0, condition: 1, anchor: 2, anchor_mid: 3, anchor_low: 4 };
    const conds = Object.keys(info).map((c) => ({ id: c, label: info[c].condition_label || c, role: info[c].role || 'condition', values: R.filter((r) => r.condition_id === c).map((r) => num(r.rating)) }))
      .sort((a, b) => (roleOrder[a.role] ?? 1) - (roleOrder[b.role] ?? 1) || S.mean(b.values) - S.mean(a.values));
    const people = [...new Set(R.map((r) => r.session_id))];
    const series = GROUP ? [...new Set(R.map(groupOf))].sort() : ['All'];
    const plot = mosPlot(conds.map((c) => ({ ...c, vals: series.map((g) => R.filter((r) => r.condition_id === c.id && (!GROUP || groupOf(r) === g)).map((r) => num(r.rating))) })), `${title}: mean opinion scores${GROUP ? `, by ${colName(GROUP)}` : ''}`, series, labels);
    // each listener's mean score per condition: one value per listener, so repeats and multiple clips don't inflate the tests
    const pmean = (sid, c) => { const v = R.filter((r) => r.session_id === sid && r.condition_id === c).map((r) => num(r.rating)); return v.length ? S.mean(v) : undefined; };
    const order = conds.map((c) => c.id), complete = people.map((s) => order.map((c) => pmean(s, c))).filter((v) => v.every((x) => x !== undefined));
    let statsHtml = '', fr = null, pairs = [], wx = [], adj = [];
    if (complete.length >= 2 && order.length >= 2) {
      fr = S.friedman(complete);
      for (let i = 0; i < order.length; i++) for (let j = i + 1; j < order.length; j++) pairs.push([i, j]);
      wx = pairs.map(([i, j]) => S.wilcoxon(complete.map((v) => v[i]), complete.map((v) => v[j])));
      adj = S.holm(wx.map((w) => w.p));
      statsHtml = `<p><b>Friedman test</b> (each listener's mean score per condition): &chi;&sup2;(${fr.df}) = ${fr.chi2.toFixed(2)}, ${pEq(fr.p)}, n = ${fr.n} listeners${people.length > fr.n ? `; ${people.length - fr.n} who didn't rate every condition left out` : ''}.</p>
        <details><summary>Pairwise comparisons (Wilcoxon signed-rank, Holm-corrected)</summary><div class="table-wrap"><table class="stats"><thead><tr><th>Comparison</th><th>n</th><th>W+</th><th>z</th><th>p</th><th>p (Holm)</th></tr></thead><tbody>
        ${pairs.map(([i, j], k) => `<tr><td>${esc(conds[i].label)} vs ${esc(conds[j].label)}</td><td>${wx[k].n}</td><td>${wx[k].W}</td><td>${wx[k].z.toFixed(2)}</td><td>${pfmt(wx[k].p)}${wx[k].exact ? '' : '*'}</td><td class="${adj[k] < 0.05 ? 'sig' : ''}">${pfmt(adj[k])}</td></tr>`).join('')}
        </tbody></table></div><p class="muted small">* normal approximation (ties, or n &gt; 30). Otherwise exact.</p></details>`;
    } else statsHtml = '<p class="muted">Not enough complete data yet for the significance tests.</p>';
    let groupHtml = '', groupSig = [];
    if (GROUP && series.length >= 2) {
      const kw = conds.map((c) => ({ c, per: series.map((g) => people.filter((s) => groupOf(R.find((r) => r.session_id === s)) === g).map((s) => pmean(s, c.id)).filter((v) => v !== undefined)) })).map((x) => ({ ...x, t: S.kruskal(x.per) }));
      const kadj = S.holm(kw.map((x) => (isNaN(x.t.p) ? 1 : x.t.p)));
      groupSig = kw.filter((x, k) => kadj[k] < 0.05).map((x) => x.c.label);
      groupHtml = `<details open><summary>Groups compared: <b>${esc(colName(GROUP))}</b> (Kruskal-Wallis on each listener's mean score)</summary><div class="table-wrap"><table class="stats"><thead><tr><th>Condition</th>${series.map((g) => `<th>${esc(g)}<br><span class="muted">MOS (n)</span></th>`).join('')}<th>H</th><th>p</th><th>p (Holm)</th></tr></thead><tbody>
        ${kw.map((x, k) => `<tr><td>${esc(x.c.label)}</td>${x.per.map((v) => `<td>${v.length ? S.mean(v).toFixed(2) : '–'} (${v.length})</td>`).join('')}<td>${isNaN(x.t.H) ? '–' : x.t.H.toFixed(2)}</td><td>${pfmt(x.t.p)}</td><td class="${kadj[k] < 0.05 ? 'sig' : ''}">${pfmt(kadj[k])}</td></tr>`).join('')}
        </tbody></table></div></details>`;
    }
    const items = [...new Set(R.map((r) => r.trial_title || ''))].filter(Boolean);
    const itemHtml = items.length > 1 ? `<details><summary>Each clip separately</summary><div class="table-wrap"><table class="stats"><thead><tr><th>Clip</th>${conds.map((c) => `<th>${esc(c.label)}</th>`).join('')}</tr></thead><tbody>
      ${items.map((it) => `<tr><td>${esc(it)}</td>${conds.map((c) => { const v = R.filter((r) => (r.trial_title || '') === it && r.condition_id === c.id).map((r) => num(r.rating)); return `<td>${v.length ? S.mean(v).toFixed(2) : '–'}</td>`; }).join('')}</tr>`).join('')}
      </tbody></table></div></details>` : '';
    const summary = conds.map((g) => ({ condition_id: g.id, label: g.label, role: g.role, n: g.values.length, MOS: S.mean(g.values), ci95: S.ci(g.values), sd: S.sd(g.values), median: S.quantile(g.values, 0.5) }));
    let rep = `${people.length} listener${people.length === 1 ? '' : 's'} rated the quality of ${new Set(R.map((r) => r.trial_id)).size} clips in "${title}" on a ${labels.length}-point Absolute Category Rating scale (ITU-T P.800), from 1 (${labels[0]}) to ${labels.length} (${labels[labels.length - 1]}). `;
    rep += `Mean opinion scores (with 95% confidence intervals) were: ${list(summary.map((s) => `${s.label} ${s.MOS.toFixed(2)} (±${isNaN(s.ci95) ? '–' : s.ci95.toFixed(2)})`))}. `;
    if (fr) {
      rep += `A Friedman test on each listener's mean score per condition showed ${fr.p < 0.05 ? 'a significant' : 'no significant'} effect of condition, χ²(${fr.df}) = ${fr.chi2.toFixed(2)}, ${pEq(fr.p)}. `;
      const sig = adj.filter((p) => p < 0.05).length, non = pairs.map(([i, j], k) => [conds[i].label, conds[j].label, adj[k]]).filter((x) => x[2] >= 0.05);
      rep += `Pairwise Wilcoxon signed-rank tests with Holm correction found significant differences between ${sig} of ${pairs.length} pairs of conditions`;
      rep += non.length && non.length <= 6 ? `; these pairs did not differ significantly: ${list(non.map(([a, b, p]) => `${a} and ${b} (${pEq(p)})`))}. ` : '. ';
    }
    if (GROUP && series.length >= 2) rep += groupSig.length ? `Comparing listeners by ${colName(GROUP)}, scores differed significantly between groups (Kruskal-Wallis, Holm-corrected) for ${list(groupSig)}. ` : `Comparing listeners by ${colName(GROUP)}, no condition differed significantly between groups (Kruskal-Wallis, Holm-corrected). `;
    rep += CITE;
    store2[id] = { svg: plot, tidy: R, summary, name: `mos_${bid}`, report: rep };
    return `<div class="card"><h2>MOS: ${esc(title)}</h2><p class="small muted">${people.length} participants · ${conds.length} conditions · ${R.length} ratings</p>
      <div id="${id}">${plot}</div>${tools(id)}
      <div class="table-wrap"><table class="stats"><thead><tr><th>Condition</th><th>Role</th><th>Ratings</th><th>MOS</th><th>95% CI</th><th>SD</th><th>Median</th></tr></thead><tbody>
      ${summary.map((s) => `<tr><td>${esc(s.label)}</td><td>${esc(s.role)}</td><td>${s.n}</td><td>${s.MOS.toFixed(2)}</td><td>&plusmn; ${isNaN(s.ci95) ? '–' : s.ci95.toFixed(2)}</td><td>${isNaN(s.sd) ? '–' : s.sd.toFixed(2)}</td><td>${s.median}</td></tr>`).join('')}
      </tbody></table></div>${statsHtml}${groupHtml}${itemHtml}${reportBox(id, rep)}</div>`;
  }

  /* ================================================================== R script */
  const rq = (s) => JSON.stringify(String(s));
  function rScript() {
    const lines = [
      `# ListenLab analysis script, made by the ListenLab analysis page on ${new Date().toISOString().slice(0, 10)}.`,
      '# It repeats the main analysis so you can check it and build on it. It needs only base R.',
      '# Keep this file and results.csv in the same folder, set that folder as your working directory, then run:',
      '#   source("analysis.R")',
      '# (Small differences from the web page are possible where R uses exact p-values and the page uses an approximation.)',
      '',
      'd <- read.csv("results.csv", stringsAsFactors = FALSE, check.names = FALSE)',
      'ci95 <- function(x) qt(0.975, length(x) - 1) * sd(x) / sqrt(length(x))',
      `cat("Participants:", length(unique(d$session_id)), "\\n")`, '',
    ];
    const g = GROUP ? '`' + GROUP + '`' : null;
    BLOCKS.forEach((b) => {
      lines.push(`# ---------------------------------------------------------------- ${b.type.toUpperCase()}: ${b.title}`);
      if (b.type === 'mushra') {
        lines.push(`m <- subset(d, block_id == ${rq(b.id)} & !is.na(rating))`);
        if ($('#o-screen').checked) lines.push('# ITU-R BS.1534-3 post-screening: leave out listeners who rated the hidden reference below 90 in more than 15% of trials',
          'hr <- subset(m, role == "hidden_reference")', 'if (nrow(hr) > 0) {', '  fail <- tapply(hr$rating < 90, hr$session_id, mean)', '  m <- subset(m, !(session_id %in% names(fail)[fail > 0.15]))', '}');
        if ($('#o-anchor').checked) lines.push('ma <- subset(m, role == "anchor_mid")', 'if (nrow(ma) > 0) {', '  high <- tapply(ma$rating > 90, ma$session_id, mean)', '  m <- subset(m, !(session_id %in% names(high)[high > 0.15]))', '}');
        lines.push('ci95 <- function(x) qt(0.975, length(x) - 1) * sd(x) / sqrt(length(x))',
          'print(aggregate(rating ~ condition_label, data = m, FUN = function(x) round(c(n = length(x), mean = mean(x), ci95 = ci95(x), median = median(x)), 1)))',
          `boxplot(rating ~ condition_label, data = m, ylim = c(0, 100), las = 2, ylab = "Rating", xlab = "", main = ${rq(b.title)})`,
          '# Friedman test: each participant x trial is a block; incomplete blocks are dropped',
          'm$block <- interaction(m$session_id, m$trial_id, drop = TRUE)',
          'k <- length(unique(m$condition_id))',
          'mc <- m[m$block %in% names(which(table(m$block) == k)), ]',
          'mc <- mc[order(mc$block, mc$condition_id), ]',
          'print(friedman.test(rating ~ condition_id | block, data = mc))',
          'print(pairwise.wilcox.test(mc$rating, mc$condition_id, paired = TRUE, p.adjust.method = "holm"))');
        if (g) lines.push(`# Groups (${colName(GROUP)}): Kruskal-Wallis on each participant's mean rating, per condition`,
          `pm <- aggregate(rating ~ session_id + condition_label + ${g}, data = m, FUN = mean)`,
          'for (cnd in unique(pm$condition_label)) {', '  cat("\\n", cnd, "\\n")', `  print(kruskal.test(rating ~ ${g}, data = subset(pm, condition_label == cnd)))`, '}');
      } else if (b.type === 'acr') {
        lines.push(`q <- subset(d, block_id == ${rq(b.id)} & !is.na(rating))`,
          'print(aggregate(rating ~ condition_label, data = q, FUN = function(x) round(c(n = length(x), MOS = mean(x), ci95 = ci95(x)), 2)))',
          '# Friedman test on each listener\'s mean score per condition (listeners who rated every condition)',
          'pm <- aggregate(rating ~ session_id + condition_id, data = q, FUN = mean)',
          'k <- length(unique(pm$condition_id))',
          'pc <- pm[pm$session_id %in% names(which(table(pm$session_id) == k)), ]',
          'pc <- pc[order(pc$session_id, pc$condition_id), ]',
          'print(friedman.test(rating ~ condition_id | session_id, data = pc))',
          'print(pairwise.wilcox.test(pc$rating, pc$condition_id, paired = TRUE, p.adjust.method = "holm"))');
        if (g) lines.push(`# Groups (${colName(GROUP)}): Kruskal-Wallis on each listener's mean score, per condition`,
          `pg <- aggregate(rating ~ session_id + condition_label + ${g}, data = q, FUN = mean)`,
          'for (cnd in unique(pg$condition_label)) {', '  cat("\\n", cnd, "\\n")', `  print(kruskal.test(rating ~ ${g}, data = subset(pg, condition_label == cnd)))`, '}');
      } else if (b.type === 'ab') {
        lines.push(`a <- subset(d, block_id == ${rq(b.id)})`, 'for (t in unique(a$trial_id)) {', '  x <- subset(a, trial_id == t)',
          '  n1 <- sum(x$choice == "a"); n2 <- sum(x$choice == "b")',
          '  cat("\\n", x$a_label[1], "vs", x$b_label[1], ": version 1 =", n1, ", version 2 =", n2, ", no preference =", sum(x$choice == "none"), "\\n")',
          '  print(binom.test(n1, n1 + n2))', '}');
      } else {
        lines.push(`x <- subset(d, block_id == ${rq(b.id)})`, 'for (t in unique(x$trial_id)) {', '  y <- subset(x, trial_id == t)',
          '  cat("\\n", y$a_label[1], "vs", y$b_label[1], ": pooled", sum(y$correct), "of", nrow(y), "correct\\n")',
          '  print(binom.test(sum(y$correct), nrow(y), alternative = "greater"))',
          '  per <- aggregate(correct ~ session_id, data = y, FUN = function(v) c(correct = sum(v), n = length(v)))',
          '  per$p <- mapply(function(k, n) binom.test(k, n, alternative = "greater")$p.value, per$correct[, "correct"], per$correct[, "n"])',
          '  print(per)', '}');
      }
      lines.push('');
    });
    return lines.join('\n');
  }
  $('#dl-r').addEventListener('click', () => save(zip([['results.csv', toCSV(FILTERED)], ['analysis.R', rScript()]]), 'listenlab-analysis.zip'));
  $('#copy-all').addEventListener('click', async () => {
    const txt = BLOCKS.map((b) => { const s = Object.values(store2).find((x) => x.name.endsWith('_' + b.id)); return s ? s.report : ''; }).filter(Boolean).join('\n\n');
    try { await navigator.clipboard.writeText(txt); $('#copy-all').textContent = 'Copied'; setTimeout(() => { $('#copy-all').textContent = 'Copy all the report text'; }, 2000); } catch (e) { }
  });

  /* ================================================================== downloads */
  document.addEventListener('click', async (e) => {
    const c = e.target.closest('[data-copy]');
    if (c) { const s = store2[c.dataset.copy]; try { await navigator.clipboard.writeText(s.report); c.textContent = 'Copied'; } catch (er) { } return; }
    const b = e.target.closest('[data-svg],[data-png],[data-csv],[data-sum]'); if (!b) return;
    const id = b.dataset.svg || b.dataset.png || b.dataset.csv || b.dataset.sum, s = store2[id]; if (!s) return;
    if (b.dataset.svg) save(new Blob([s.svg], { type: 'image/svg+xml' }), `${s.name}.svg`);
    else if (b.dataset.csv) save(new Blob([toCSV(s.tidy)], { type: 'text/csv' }), `${s.name}_tidy.csv`);
    else if (b.dataset.sum) save(new Blob([toCSV(s.summary)], { type: 'text/csv' }), `${s.name}_summary.csv`);
    else {
      const img = new Image(), url = URL.createObjectURL(new Blob([s.svg], { type: 'image/svg+xml' }));
      img.onload = () => {
        const vb = s.svg.match(/viewBox="0 0 (\d+) (\d+)"/), w = +vb[1] * 2, h = +vb[2] * 2, cv = document.createElement('canvas');
        cv.width = w; cv.height = h; const x = cv.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.drawImage(img, 0, 0, w, h);
        cv.toBlob((bl) => save(bl, `${s.name}.png`)); URL.revokeObjectURL(url);
      };
      img.src = url;
    }
  });
})();
