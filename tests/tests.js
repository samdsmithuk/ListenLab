/* ListenLab automated checks.
   The same checks run in two places:
     - on GitLab, on every commit (tests/run.js, see .gitlab-ci.yml): a red mark on the pipeline means something needs a look;
     - in a browser: open tests/index.html on your site.
   They check: the statistics against values from SciPy and R; that the code has no syntax errors; that config.json is
   valid and every audio file it uses is in the project; and that the Google Sheet script accepts, rejects and reads data
   as it should. */
(function (root) {
  'use strict';
  const TYPES = ['mushra', 'ab', 'abx', 'axb', 'acr'];

  async function runAll(env) {   // env: { S, gs: Code.gs text, config: config.json text, js: {name: source}, exists: async path -> bool }
    const out = [];
    const check = (group, name, ok, detail = '') => out.push({ group, name, ok: !!ok, detail: ok ? '' : String(detail) });
    const near = (a, b, tol) => Math.abs(a - b) <= tol;

    /* ---------------------------------------------------------------- statistics (reference values: SciPy 1.10, R 4.3) */
    const S = env.S, G = 'Statistics';
    const A = [100, 65, 88, 80, 81, 83, 69, 83, 78, 100, 87, 82, 83, 80], B = [97, 57, 72, 70, 60, 73, 57, 57, 61, 93, 77, 65, 54, 70], C = [73, 23, 69, 54, 40, 46, 38, 45, 82, 58, 69, 72, 50, 42];
    const fr = S.friedman(A.map((a, i) => [a, B[i], C[i]]));
    check(G, 'Friedman test', near(fr.chi2, 21, 1e-9) && near(fr.p, 2.753644934974714e-05, 1e-12), `chi2 ${fr.chi2}, p ${fr.p}`);
    const w1 = S.wilcoxon(A, B);
    check(G, 'Wilcoxon signed-rank (normal approximation)', near(w1.p, 0.0010631555731834262, 2e-6) && !w1.exact, `p ${w1.p}`);
    const y = [65, 64, 70, 50, 80, 60, 70, 61, 74, 62, 55, 58], d = [1.1, 2.2, -3.3, 4.4, 5.5, 6.6, -7.7, 8.8, 9.9, 10.1, 12.3, -0.4];
    const w2 = S.wilcoxon(y.map((v, i) => v + d[i]), y);
    check(G, 'Wilcoxon signed-rank (exact)', w2.exact && near(w2.p, 0.04248046875, 1e-12), `p ${w2.p}`);
    check(G, 'Binomial test, one-sided', near(S.binomGE(9, 10), 0.0107421875, 1e-12), S.binomGE(9, 10));
    check(G, 'Planning: ABX trials for 75%, 70%, 90% correct (R: 23, 37, 8)', [S.trialsFor(0.75), S.trialsFor(0.7), S.trialsFor(0.9)].join() === '23,37,8');
    check(G, 'Planning: A/B listeners for 65%, 75% preference (R: 90, 30)', [S.listenersForPreference(0.65), S.listenersForPreference(0.75)].join() === '90,30');
    check(G, 'Planning: paired listeners, power.t.test (R: 20, 73, 7, 199)', [S.pairedN(10, 15), S.pairedN(5, 15), S.pairedN(20, 15), S.pairedN(3, 15)].join() === '20,73,7,199');
    check(G, 'Binomial test, two-sided', near(S.binom2(14, 20), 0.11531829833984375, 1e-9), S.binom2(14, 20));
    check(G, '95% confidence interval (t)', near(S.ci(A), 5.515690622815851, 1e-8), S.ci(A));
    check(G, 'Chi-squared distribution', near(S.chi2sf(7.5, 2), 0.023517745856009114, 1e-12), S.chi2sf(7.5, 2));
    const k1 = S.kruskal([[72, 85, 90, 66, 80], [55, 60, 72, 58, 49, 61], [88, 92, 79, 95]]), k2 = S.kruskal([[1, 2, 2, 3], [2, 3, 4, 4, 5]]);
    check(G, 'Kruskal-Wallis test', near(k1.H, 10.049195, 1e-6) && near(k1.p, 0.006574232120286046, 1e-10), `H ${k1.H}, p ${k1.p}`);
    check(G, 'Kruskal-Wallis test with ties', near(k2.H, 3.552632, 1e-6) && near(k2.p, 0.059451093311553724, 1e-9), `H ${k2.H}, p ${k2.p}`);
    const sp = S.spearman([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], [2, 1, 4, 3, 6, 5, 8, 7, 10, 9]);
    check(G, 'Spearman correlation', near(sp.rho, 0.939394, 1e-6) && near(sp.p, 5.484052998513666e-05, 1e-10), `rho ${sp.rho}, p ${sp.p}`);
    const cp = [[9, 10, 0.554984, 0.997471], [0, 8, 0, 0.369417], [51, 72, 0.589333, 0.809547]].every(([k, n, lo, hi]) => { const c = S.clopper(k, n); return near(c[0], lo, 1e-6) && near(c[1], hi, 1e-6); });
    check(G, 'Clopper-Pearson confidence interval', cp);
    const h = S.holm([0.01, 0.04, 0.03, 0.005]);
    check(G, 'Holm correction', [0.03, 0.06, 0.06, 0.02].every((v, i) => near(h[i], v, 1e-12)), h.join(', '));

    /* ---------------------------------------------------------------- code */
    for (const [name, src] of Object.entries(env.js)) {
      try { new Function(src); check('Code', `${name} has no syntax errors`, true); } catch (e) { check('Code', `${name} has no syntax errors`, false, e.message); }
    }

    /* ---------------------------------------------------------------- config.json */
    const GC = 'config.json';
    let cfg = null;
    try { cfg = JSON.parse(env.config); check(GC, 'is valid JSON', true); } catch (e) { check(GC, 'is valid JSON', false, `${e.message}. Make it again in the Test builder and paste it in.`); }
    if (cfg) {
      const blocks = Array.isArray(cfg.blocks) ? cfg.blocks : [];
      check(GC, 'has at least one listening part', blocks.length);
      const bad = [], files = new Set(), bids = new Set();
      if (cfg.volumeCheck && cfg.volumeCheck.enabled && cfg.volumeCheck.file) files.add(cfg.volumeCheck.file);
      blocks.forEach((b, i) => {
        const w = `part ${i + 1}${b.title ? ` ("${b.title}")` : ''}`;
        if (!TYPES.includes(b.type)) bad.push(`${w}: unknown type "${b.type}"`);
        if (b.id && bids.has(b.id)) bad.push(`${w}: two parts have the ID "${b.id}"`); bids.add(b.id);
        if (!Array.isArray(b.trials) || !b.trials.length) { bad.push(`${w}: no trials`); return; }
        const tids = new Set();
        b.trials.forEach((t, j) => {
          if (t.id && tids.has(t.id) && b.type !== 'acr') bad.push(`${w}: two trials have the ID "${t.id}"`); tids.add(t.id);
          if (b.type === 'mushra') {
            if (!t.reference) bad.push(`${w}, trial ${j + 1}: no reference`); else files.add(t.reference);
            if (!Array.isArray(t.conditions) || !t.conditions.length) bad.push(`${w}, trial ${j + 1}: no conditions`);
            else t.conditions.forEach((c) => (c.file ? files.add(c.file) : bad.push(`${w}, trial ${j + 1}: a condition has no file`)));
          } else if (b.type === 'acr') {
            if (!t.file) bad.push(`${w}, trial ${j + 1}: no file`); else files.add(t.file);
          } else ['a', 'b'].forEach((s) => (t[s] && t[s].file ? files.add(t[s].file) : bad.push(`${w}, trial ${j + 1}: no ${s.toUpperCase()} file`)));
        });
      });
      check(GC, 'every part and trial is complete', !bad.length, bad.join('; '));
      const missing = [];
      for (const f of files) if (!(await env.exists(f))) missing.push(f);
      check(GC, `all ${files.size} audio files it uses are in the project`, !missing.length, `missing: ${missing.join(', ')} (names are case-sensitive)`);
      const ep = cfg.results && cfg.results.endpoint;
      check(GC, 'the Google Sheet URL looks right (or is empty)', !ep || /^https:\/\/script\.google\.com\/macros\/s\/.+\/exec$/.test(String(ep).trim()), ep);
      if (cfg.finishUrl) check(GC, 'the end-of-test link starts with https://', /^https:\/\//.test(cfg.finishUrl), cfg.finishUrl);
    }

    /* ---------------------------------------------------------------- the Google Sheet script */
    const GS = 'Sheet script';
    const harness = (edit, props = {}) => {
      let src = env.gs; for (const [a, b] of edit || []) src = src.replace(a, b);
      class Range {
        constructor(sh, r, c, nr, nc) { Object.assign(this, { sh, r, c, nr, nc }); }
        getValues() { const o = []; for (let i = 0; i < this.nr; i++) { const row = []; for (let j = 0; j < this.nc; j++) { const v = (this.sh.d[this.r - 1 + i] || [])[this.c - 1 + j]; row.push(v === undefined ? '' : v); } o.push(row); } return o; }
        setValues(v) { v.forEach((row, i) => { const R = this.r - 1 + i; this.sh.d[R] = this.sh.d[R] || []; row.forEach((x, j) => { this.sh.d[R][this.c - 1 + j] = x; }); }); return this; }
        setFontWeight() { return this; }
      }
      class Sheet {
        constructor() { this.d = []; } getLastRow() { return this.d.length; } getLastColumn() { return Math.max(0, ...this.d.map((r) => r.length)); }
        getRange(r, c, nr = 1, nc = 1) { return new Range(this, r, c, nr, nc); } getDataRange() { return new Range(this, 1, 1, this.getLastRow(), this.getLastColumn()); } setFrozenRows() { }
      }
      const sheets = {};
      const api = new Function('SpreadsheetApp', 'LockService', 'ContentService', 'Utilities', 'PropertiesService', src + '\n;return { doPost, doGet };')(
        { getActiveSpreadsheet: () => ({ getName: () => 'Test', getSheetByName: (n) => sheets[n], insertSheet: (n) => (sheets[n] = new Sheet()) }) },
        { getScriptLock: () => ({ waitLock() { }, releaseLock() { } }) },
        { MimeType: { JSON: 'json' }, createTextOutput: (s) => ({ setMimeType: () => s }) }, { sleep() { } },
        { getScriptProperties: () => ({ getProperty: (k) => props[k] || null }) });
      return { post: (o) => JSON.parse(api.doPost({ postData: { contents: typeof o === 'string' ? o : JSON.stringify(o) } })), sheets };
    };
    try {
      const sess = { session_id: 'abc123xyz', test_id: 'demo-test', started: 't0', 'q_my-question': 'yes' };
      const row = (o = {}) => ({ session_id: 'abc123xyz', test_id: 'demo-test', block_type: 'mushra', rating: 80, ...o });
      const h1 = harness();
      check(GS, 'answers a connection test', h1.post({ kind: 'ping' }).ok);
      check(GS, 'counts participants for balanced groups (0 when empty)', h1.post({ kind: 'assign' }).n === 0);
      check(GS, 'saves results and participants', h1.post({ kind: 'rows', rows: [row(), row({ comment: '=HYPERLINK("x")' })], session: sess }).ok && h1.sheets.Results.d.length === 3 && h1.sheets.Participants.d.length === 2);
      check(GS, 'stores spreadsheet formulas as plain text', String(h1.sheets.Results.d[2][h1.sheets.Results.d[0].indexOf('comment')]).startsWith("'="));
      h1.post({ kind: 'session', session: { session_id: 'abc123xyz', test_id: 'demo-test', finished: 't9' } });
      const P = h1.sheets.Participants.d;
      check(GS, 'counts participants after one has started', h1.post({ kind: 'assign' }).n === 1);
      check(GS, 'updates a participant without losing earlier answers', P.length === 2 && P[1][P[0].indexOf('q_my-question')] === 'yes' && P[1][P[0].indexOf('finished')] === 't9');
      const junk = [{ kind: 'spam', session: sess }, { kind: 'rows', rows: [row()] }, { kind: 'rows', rows: [row({ session_id: 'zzz999' })], session: sess }, { kind: 'rows', rows: [row({ 'bad col!': 1 })], session: sess }, 'not json'];
      check(GS, 'rejects junk and malformed requests', junk.every((j) => h1.post(j).ok === false));
      const h2 = harness([["var TEST_ID = '';", "var TEST_ID = 'demo-test';"]]);
      check(GS, 'TEST_ID lock accepts its own test and refuses others', h2.post({ kind: 'session', session: sess }).ok && !h2.post({ kind: 'session', session: { ...sess, test_id: 'other' } }).ok);
      check(GS, 'reading is off without READ_KEY', h1.post({ kind: 'read', key: 'x' }).ok === false);
      const h3 = harness([["var READ_KEY = '';", "var READ_KEY = 'S3cret';"]]);
      h3.post({ kind: 'rows', rows: [row()], session: sess });
      const rd = h3.post({ kind: 'read', key: 'S3cret' });
      const h4 = harness(null, { READ_KEY: 'FromMenu123', TEST_ID: 'demo-test' });
      check(GS, 'settings from the ListenLab menu: password and test lock', h4.post({ kind: 'read', key: 'FromMenu123' }).ok && !h4.post({ kind: 'session', session: { ...sess, test_id: 'other' } }).ok && h4.post({ kind: 'ping' }).canRead === true);
      check(GS, 'READ_KEY: refuses a wrong password, reads with the right one', h3.post({ kind: 'read', key: 'nope' }).ok === false && rd.ok && rd.results.length === 1 && rd.participants.length === 1);
    } catch (e) { check(GS, 'runs', false, e.message); }
    return out;
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = { runAll };
  else root.ListenLabTests = { runAll };
})(this);
