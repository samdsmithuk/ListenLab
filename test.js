/* Listening test player: MUSHRA, A/B preference, ABX and AXB.
 *
 * The test is described by config.json (make it with builder.html). Results are sent,
 * a block at a time, to a Google Sheet (see apps-script/Code.gs) when results.endpoint
 * is set, and participants can always download them as a CSV.
 *
 * Audio engine (from the DIG4157 listening test): every version of a trial plays at once,
 * each through its own gain, and selecting a version crossfades the gains over a few ms.
 * Playback never restarts when you switch, so the versions stay sample-locked.
 */
(() => {
  'use strict';

  const XFADE = 0.008, RAMP = 0.010, MIN_LOOP = 0.25;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const prose = (t) => String(t || '').split(/\n\s*\n/).filter((p) => p.trim()).map((p) => `<p>${esc(p.trim()).replace(/\n/g, '<br>')}</p>`).join('');
  const fmt = (t) => { t = Math.max(0, t); const m = Math.floor(t / 60); return `${m}:${(t - 60 * m).toFixed(1).padStart(4, '0')}`; };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const uid = () => { const a = new Uint32Array(2); crypto.getRandomValues(a); return a[0].toString(36) + a[1].toString(36).slice(0, 4); };
  const shuffle = (a) => {
    a = a.slice(); const r = new Uint32Array(a.length); crypto.getRandomValues(r);
    for (let i = a.length - 1; i > 0; i--) { const j = r[i] % (i + 1); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  };
  /** n booleans, half of them true (the odd one out at random), in random order */
  const balanced = (n) => shuffle(Array.from({ length: n }, (_, i) => (i < Math.floor(n / 2) ? true : i === n - 1 && n % 2 ? Math.random() < 0.5 : false)));
  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode: progress isn't kept */ } },
    del(k) { try { localStorage.removeItem(k); } catch (e) { } },
  };
  const show = (id) => {
    $$('.screen').forEach((s) => { s.hidden = s.id !== id; }); window.scrollTo(0, 0);
    const h = $(`#${id} h1, #${id} h2`);   // move focus to the new screen's heading, so screen readers announce it
    if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
  };
  /** announce something to screen readers without moving focus */
  const say = (msg) => { const el = $('#sr-live'); if (!el) return; el.textContent = ''; setTimeout(() => { el.textContent = msg; }, 60); };
  const band = (v) => (v >= 80 ? 'Excellent' : v >= 60 ? 'Good' : v >= 40 ? 'Fair' : v >= 20 ? 'Poor' : 'Bad');

  /* ================================================================== engine */
  class Engine {
    constructor(ctx) {
      this.ctx = ctx; this.master = ctx.createGain(); this.master.connect(ctx.destination);
      this.buffers = []; this.gains = []; this.levels = []; this.srcs = null; this.seq = null;
      this.sel = 0; this.duration = 0; this.loopA = 0; this.loopB = 0; this.pos = 0; this.t0 = 0; this.p0 = 0; this.wrapAt = -1;
    }
    load(buffers, sel = 0, levels = null) {
      this.halt(); this.stopSequence();
      this.gains.forEach((g) => g.disconnect());
      this.buffers = buffers; this.sel = sel; this.duration = buffers[0].duration;
      this.levels = levels || buffers.map(() => 1);
      this.gains = buffers.map((b, i) => { const g = this.ctx.createGain(); g.gain.value = i === sel ? this.levels[i] : 0; g.connect(this.master); return g; });
      this.loopA = 0; this.loopB = this.duration; this.pos = 0;
    }
    get playing() { return !!this.srcs; }
    get looped() { return this.loopA > 0 || this.loopB < this.duration; }
    position() {
      if (!this.srcs) return this.pos;
      const e = this.ctx.currentTime - this.t0; if (e <= 0) return this.p0;
      let p = this.p0 + e; const L = this.loopB - this.loopA;
      if (p >= this.loopB) p = this.loopA + ((p - this.loopA) % L);
      return p;
    }
    play() {
      if (this.srcs || !this.buffers.length) return;
      this.stopSequence();
      const t0 = this.ctx.currentTime + 0.03; let p = this.pos;
      if (p < this.loopA || p >= this.loopB - 0.02) p = this.loopA;
      this.srcs = this.buffers.map((b, i) => {
        const s = this.ctx.createBufferSource(); s.buffer = b; s.loop = true; s.loopStart = this.loopA; s.loopEnd = this.loopB;
        s.connect(this.gains[i]); s.start(t0, p); return s;
      });
      this.t0 = t0; this.p0 = p; this.wrapAt = -1;
      const g = this.master.gain; g.cancelScheduledValues(t0); g.setValueAtTime(0, t0); g.linearRampToValueAtTime(1, t0 + RAMP);
    }
    pause() {
      this.stopSequence();
      if (!this.srcs) return;
      const t = this.ctx.currentTime; this.pos = this.position();
      const g = this.master.gain; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(0, t + RAMP);
      this.srcs.forEach((s) => s.stop(t + RAMP + 0.005)); this.srcs = null;
    }
    halt() { if (this.srcs) this.srcs.forEach((s) => { try { s.stop(); } catch (e) { } }); this.srcs = null; }
    seek(p) { const was = this.playing; this.pause(); this.pos = Math.min(Math.max(p, 0), this.duration - 0.01); if (was) this.play(); }
    setLoop(a, b) {
      const was = this.playing; this.pause();
      if (a === null) { this.loopA = 0; this.loopB = this.duration; } else { this.loopA = a; this.loopB = b; this.pos = a; }
      if (was) this.play();
    }
    select(i) {
      if (i === this.sel) return;
      const t = this.ctx.currentTime;
      this.gains.forEach((g, j) => { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(j === i ? this.levels[j] : 0, t + XFADE); });
      this.sel = i;
    }
    tick() {   // dip the output around each loop wrap so loops don't click
      if (!this.srcs || !this.looped) return;
      const now = this.ctx.currentTime, L = this.loopB - this.loopA, first = this.t0 + (this.loopB - this.p0);
      const k = now < first ? 0 : Math.floor((now - first) / L) + 1, next = first + k * L;
      if (next - now < 0.2 && Math.abs(next - this.wrapAt) > 1e-4) {
        const g = this.master.gain;
        g.setValueAtTime(1, next - 0.006); g.linearRampToValueAtTime(0, next - 0.0005); g.linearRampToValueAtTime(1, next + 0.006);
        this.wrapAt = next;
      }
    }
    /** play buffers one after another (AXB): items are buffer indices */
    playSequence(items, gap, maxDur) {
      this.halt(); this.stopSequence();
      const seg = Math.min(this.duration, maxDur || this.duration), t0 = this.ctx.currentTime + 0.05, F = 0.01;
      const g = this.master.gain; g.cancelScheduledValues(t0); g.setValueAtTime(1, t0);
      const srcs = items.map((idx, k) => {
        const s = this.ctx.createBufferSource(), sg = this.ctx.createGain(), st = t0 + k * (seg + gap), lv = this.levels[idx];
        s.buffer = this.buffers[idx];
        sg.gain.setValueAtTime(0, st); sg.gain.linearRampToValueAtTime(lv, st + F);
        sg.gain.setValueAtTime(lv, st + seg - F); sg.gain.linearRampToValueAtTime(0, st + seg);
        s.connect(sg); sg.connect(this.master); s.start(st, 0, seg + 0.01);
        return s;
      });
      this.seq = { srcs, t0, seg, gap, items };
      return this.seq;
    }
    stopSequence() { if (this.seq) { this.seq.srcs.forEach((s) => { try { s.stop(); } catch (e) { } }); this.seq = null; } }
    /** which sequence item is sounding now: index, -1 in a gap, null when finished */
    seqStep() {
      const q = this.seq; if (!q) return null;
      const e = this.ctx.currentTime - q.t0; if (e < 0) return -1;
      const k = Math.floor(e / (q.seg + q.gap));
      if (k >= q.items.length) { this.seq = null; return null; }
      return e - k * (q.seg + q.gap) <= q.seg ? k : -1;
    }
  }

  /* ================================================================== audio loading */
  let ctx = null, engine = null, PREVIEW = null;
  function audio() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      try { ctx = new AC({ latencyHint: 'playback' }); } catch (e) { ctx = new AC(); }
      engine = new Engine(ctx);
    }
    unlockAudio(ctx);
    return ctx;
  }
  autoUnlock(() => ctx);
  const bytesCache = new Map();
  const resolve = (path) => (PREVIEW && PREVIEW.blobs && PREVIEW.blobs[path]) || path;
  function fetchBytes(path) {
    if (!bytesCache.has(path)) {
      const p = (async () => {
        let r;
        try { r = await fetch(resolve(path)); } catch (e) { throw Object.assign(new Error('network'), { path }); }
        if (!r.ok) throw Object.assign(new Error(String(r.status)), { path, status: r.status });
        return r.arrayBuffer();
      })();
      p.catch(() => bytesCache.delete(path));
      bytesCache.set(path, p);
    }
    return bytesCache.get(path);
  }
  const decode = (bytes) => new Promise((res, rej) => {
    const p = ctx.decodeAudioData(bytes.slice(0), res, rej);
    if (p && p.then) p.then(res, rej);
  });
  function padTo(buf, n) {
    if (buf.length === n && buf.numberOfChannels === 2) return buf;
    const out = ctx.createBuffer(2, n, buf.sampleRate);
    for (let c = 0; c < 2; c++) {
      const src = buf.getChannelData(Math.min(c, buf.numberOfChannels - 1));
      out.getChannelData(c).set(src.length > n ? src.subarray(0, n) : src);
    }
    return out;
  }
  /** decode files (paths) and return them padded/trimmed to the first one's length */
  async function loadSet(paths, label) {
    show('loading'); $('#loading-msg').textContent = `Loading ${label}…`; $('#loading-bar').style.width = '0%'; $('#loading-meter').setAttribute('aria-valuenow', 0);
    const uniq = [...new Set(paths)]; let done = 0;
    const map = new Map();
    await Promise.all(uniq.map(async (p) => {
      let b;
      try { b = await decode(await fetchBytes(p)); } catch (e) { throw Object.assign(e, { path: e.path || p, decodeFail: !e.path }); }
      map.set(p, b); const pc = Math.round(100 * ++done / uniq.length); $('#loading-bar').style.width = `${pc}%`; $('#loading-meter').setAttribute('aria-valuenow', pc);
    }));
    const n = map.get(paths[0]).length;
    return paths.map((p) => padTo(map.get(p), n));
  }
  function prefetch(paths) { paths.forEach((p) => fetchBytes(p).catch(() => { })); }
  function audioError(err, retry) {
    console.error(err);
    const p = esc(err.path || '');
    $('#audio-error-msg').innerHTML = err.status === 404
      ? `<p><code>${p}</code> was not found (error 404).</p><p>Researcher: check that the file is in the <code>audio</code> folder of the project and that its name matches <i>exactly</i>, including capital letters and the extension.</p>`
      : err.decodeFail
        ? `<p><code>${p}</code> was downloaded but this browser could not decode it.</p><p>Researcher: WAV (16 or 24-bit PCM) works in every browser. Some browsers can't play FLAC, Ogg or Opus.</p>`
        : `<p>Couldn't download <code>${p}</code>${err.status ? ` (error ${err.status})` : ''}. Please check your internet connection and try again.</p>`;
    $('#audio-retry').onclick = retry;
    show('audio-error');
  }

  /* ================================================================== config */
  let CFG = null;
  const TYPES = { mushra: 'MUSHRA', ab: 'A/B preference', abx: 'ABX', axb: 'AXB', acr: 'Quality rating (MOS)' };
  const slugify = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  function validate(c) {
    const out = [];
    if (!c || typeof c !== 'object') return ['config.json is empty.'];
    if (!Array.isArray(c.blocks) || !c.blocks.length) out.push('There are no test blocks (add a MUSHRA, A/B, ABX, AXB or MOS block in the builder).');
    (c.blocks || []).forEach((b, i) => {
      const where = `Block ${i + 1}${b.title ? ` ("${b.title}")` : ''}`;
      if (!TYPES[b.type]) out.push(`${where}: unknown type "${b.type}".`);
      if (!Array.isArray(b.trials) || !b.trials.length) { out.push(`${where}: has no trials.`); return; }
      b.trials.forEach((t, j) => {
        if (b.type === 'mushra') {
          if (!t.reference) out.push(`${where}, trial ${j + 1}: no reference file.`);
          if (!Array.isArray(t.conditions) || !t.conditions.length) out.push(`${where}, trial ${j + 1}: no conditions.`);
        } else if (b.type === 'acr') { if (!t.file) out.push(`${where}, trial ${j + 1}: no file.`); } else if (!t.a || !t.a.file || !t.b || !t.b.file) out.push(`${where}, trial ${j + 1}: needs both an A and a B file.`);
      });
    });
    return out;
  }
  function normalise(c) {
    c.id = String(c.id || c.title || 'listening-test').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'test';
    c.results = c.results || {}; c.researcher = c.researcher || {};
    c.consent = c.consent || { enabled: false }; c.questionnaire = c.questionnaire || []; c.postQuestionnaire = c.postQuestionnaire || [];
    c.blocks.forEach((b, i) => {
      b.id = b.id || `block${i + 1}`;
      b.trials.forEach((t, j) => {
        t.id = t.id || `t${j + 1}`;
        if (b.type === 'mushra') t.conditions.forEach((cd, k) => { cd.id = cd.id || `c${k + 1}`; cd.label = cd.label || cd.id; });
        else if (b.type === 'acr') { t.condition_id = t.condition_id || slugify(t.condition_label) || t.id; t.condition_label = t.condition_label || t.condition_id; }
        else ['a', 'b'].forEach((s) => { t[s].id = t[s].id || s; t[s].label = t[s].label || t[s].id; });
      });
    });
    return c;
  }
  const endpoint = () => (!PREVIEW && CFG.results && CFG.results.endpoint ? String(CFG.results.endpoint).trim() : '');
  const gainOf = (f) => (f && f.gainDb ? Math.pow(10, f.gainDb / 20) : 1);

  /* ================================================================== saving (Google Sheet) */
  const OUTBOX = 'lt-outbox';
  let sending = null;
  function setSave(state) {
    const el = $('#save-state'); if (!endpoint()) { el.hidden = true; return; }
    el.hidden = false; el.dataset.state = state;
    el.textContent = { saving: 'Saving…', saved: 'Saved', error: 'Not saved yet: will retry' }[state] || '';
  }
  // The queue lives in memory and is copied to localStorage, so it survives a closed tab
  // but still works in private windows where storage is unavailable.
  const outbox = store.get(OUTBOX) || [];
  const persist = () => store.set(OUTBOX, outbox);
  function enqueue(payload) {
    if (!endpoint()) return;
    outbox.push({ url: endpoint(), payload });
    persist();
    flush();
  }
  async function postOnce(url, payload) {
    try {
      const r = await fetch(url, { method: 'POST', body: JSON.stringify(payload) });   // text/plain: no CORS preflight
      const j = await r.json().catch(() => null);
      if (j && j.ok) return true;
      if (j && j.error) console.warn('Sheet said:', j.error);
    } catch (e) { console.warn('Saving failed:', e); }
    return false;
  }
  function flush() {
    if (sending) return sending;
    sending = (async () => {
      if (!outbox.length) return true;
      setSave('saving');
      while (outbox.length) {           // items added while this runs are picked up too
        const item = outbox[0];
        let ok = false;
        for (let a = 0; a < 3 && !ok; a++) { ok = await postOnce(item.url, item.payload); if (!ok) await sleep(1500 * (a + 1)); }
        if (!ok) { setSave('error'); setTimeout(() => flush(), 20000); return false; }
        outbox.shift(); persist();
      }
      setSave('saved');
      return true;
    })().finally(() => { sending = null; });
    return sending;
  }

  /* ================================================================== session */
  let S = null;                         // { session, plan, stage, pos, rows }
  const KEY = () => `lt-progress-${CFG.id}`;
  const save = () => { if (S && !PREVIEW) store.set(KEY(), S); };
  const STAGES = () => ['consent', 'questions', 'volume', 'hpcheck', 'blocks', 'postquestions', 'finish'].filter((s) =>
    (s === 'consent' ? CFG.consent.enabled : s === 'questions' ? CFG.questionnaire.length : s === 'volume' ? CFG.volumeCheck && CFG.volumeCheck.enabled
      : s === 'hpcheck' ? CFG.headphoneCheck && CFG.headphoneCheck.enabled : s === 'postquestions' ? CFG.postQuestionnaire.length : true));

  function planItems(b) {
    if (b.type === 'mushra') {
      const t = b.trials.map((_, ti) => ({ ti }));
      return b.randomiseTrials === false ? t : shuffle(t);
    }
    if (b.type === 'acr') {   // each clip once per repeat; with repeats, every clip is heard once before any is repeated
      const reps = Math.max(1, +b.repeats || 1), out = [];
      for (let r = 0; r < reps; r++) { const round = b.trials.map((_, ti) => ({ ti, r })); out.push(...(b.randomiseTrials === false ? round : shuffle(round))); }
      return out;
    }
    const reps = Math.max(1, +b.repeats || 1), out = [];
    b.trials.forEach((_, ti) => {
      const f1 = balanced(reps), f2 = balanced(reps);
      for (let r = 0; r < reps; r++) {
        if (b.type === 'ab') out.push({ ti, r, swap: f1[r] });
        else if (b.type === 'abx') out.push({ ti, r, x: f1[r] ? 'b' : 'a' });
        else out.push({ ti, r, x: f1[r] ? 'b' : 'a', swap: f2[r] });
      }
    });
    return b.randomiseTrials === false ? out : shuffle(out);
  }
  /** a balanced Latin square: every part comes first equally often, and follows every other part equally often */
  function balancedLatin(n) {
    const first = Array.from({ length: n }, (_, j) => (j % 2 ? (j + 1) / 2 : (n - j / 2) % n));
    const rows = Array.from({ length: n }, (_, r) => first.map((v) => (v + r) % n));
    return n % 2 ? [...rows, ...rows.map((r) => [...r].reverse())] : rows;
  }
  const groupsOf = () => (Array.isArray(CFG.groups) ? CFG.groups.filter((g) => g && g.id) : []);
  /** k: this participant's number (from the Sheet's counter, or random) */
  function buildPlan(k) {
    const groups = groupsOf(), g = groups.length ? groups[k % groups.length] : null;
    let idx = CFG.blocks.map((b, bi) => bi).filter((bi) => !CFG.blocks[bi].group || (g && CFG.blocks[bi].group === g.id));
    if (!idx.length) idx = CFG.blocks.map((b, bi) => bi);
    const order = CFG.blockOrder || (CFG.randomiseBlocks ? 'random' : 'fixed');
    const prac = idx.filter((i) => CFG.blocks[i].practice), rest = idx.filter((i) => !CFG.blocks[i].practice);
    if (order === 'random') idx = [...prac, ...shuffle(rest)];
    else if (order === 'balanced' && rest.length > 1) {
      const L = balancedLatin(rest.length), row = L[Math.floor(k / Math.max(1, groups.length)) % L.length];
      idx = [...prac, ...row.map((j) => rest[j])];
    }
    return { plan: idx.map((bi) => ({ bi, items: planItems(CFG.blocks[bi]) })), group: g };
  }
  /** which participant number this is: the Sheet counts participants, which keeps groups and orders balanced */
  async function assignIndex() {
    const needed = groupsOf().length > 1 || CFG.blockOrder === 'balanced';
    const random = () => crypto.getRandomValues(new Uint32Array(1))[0] % 100000;
    if (!needed || !endpoint()) return random();
    try {
      const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 5000);
      const r = await fetch(endpoint(), { method: 'POST', body: JSON.stringify({ kind: 'assign', test_id: CFG.id }), signal: ctl.signal });
      clearTimeout(tm);
      const j = await r.json();
      if (j && j.ok && Number.isFinite(j.n)) return j.n;
    } catch (e) { }
    return random();
  }
  const totalItems = () => S.plan.reduce((a, b) => a + b.items.length, 0);
  const doneItems = () => S.plan.slice(0, S.pos.b).reduce((a, b) => a + b.items.length, 0) + (S.pos.b < S.plan.length ? S.pos.t : 0);
  function progress() {
    const el = $('#progress'); if (!S) { el.hidden = true; return; }
    const pc = Math.round(100 * doneItems() / Math.max(1, totalItems()));
    el.hidden = false; $('div', el).style.width = `${pc}%`; el.setAttribute('aria-valuenow', pc);
    el.title = `${doneItems()} of ${totalItems()} done`;
  }

  function newSession(k) {
    const qs = new URLSearchParams(location.search), built = buildPlan(k);
    return {
      session: {
        session_id: uid(), test_id: CFG.id, participant_id: $('#pid').value.trim() || qs.get('pid') || qs.get('PROLIFIC_PID') || '',
        started: new Date().toISOString(), finished: '', completed: 0, blocks_done: 0,
        consented_at: '', headphone_check: '', headphone_pass: '', volume_set: '',
        user_agent: navigator.userAgent, screen: `${screen.width}x${screen.height}`, preview: PREVIEW ? 1 : 0,
        group: built.group ? built.group.name || built.group.id : '', group_id: built.group ? built.group.id : '',
        part_order: built.plan.map((p) => CFG.blocks[p.bi].id).join(' > '), assigned_number: k,
      },
      answers: {}, plan: built.plan, stage: 0, pos: { b: 0, t: 0 }, rows: [], blockRows: [],
    };
  }
  function goStage(i) {
    S.stage = i; save();
    const st = STAGES()[i];
    if (st === 'consent') showConsent();
    else if (st === 'questions') showQuestions('pre');
    else if (st === 'postquestions') showQuestions('post');
    else if (st === 'volume') showVolume();
    else if (st === 'hpcheck') showHeadphoneCheck();
    else if (st === 'blocks') runBlock();
    else finish();
  }
  const nextStage = () => goStage(S.stage + 1);

  /* ------------------------------------------------------------------ welcome */
  function initWelcome() {
    document.title = CFG.title || 'Listening test';
    $('#brand').textContent = CFG.title || 'Listening test';
    $('#w-title').textContent = CFG.title || 'Listening test';
    $('#w-intro').innerHTML = prose(CFG.intro);
    $('#w-duration').innerHTML = CFG.duration ? `It takes <b>${esc(CFG.duration)}</b>.` : 'Take your time: there is no time limit.';
    const r = CFG.researcher, contact = r.name || r.email ? `Questions? Contact ${esc(r.name || 'the researcher')}${r.email ? ` at <a href="mailto:${esc(r.email)}">${esc(r.email)}</a>` : ''}${r.institution ? `, ${esc(r.institution)}` : ''}.` : '';
    $('#w-contact').innerHTML = contact; $('#c-contact').innerHTML = contact; $('#f-contact').innerHTML = contact;
    $('#preview-banner').hidden = !PREVIEW;
    const qs = new URLSearchParams(location.search), given = qs.get('pid') || qs.get('PROLIFIC_PID');
    $('#pid-field').hidden = !CFG.askParticipantId || !!given;
    $('#device-warning').hidden = !(matchMedia('(pointer: coarse)').matches && innerWidth < 760);
    const old = PREVIEW ? null : store.get(KEY());
    if (old && !old.session.finished && old.plan) {
      $('#resume-card').hidden = false;
      $('#resume-detail').textContent = `You had finished ${old.pos.b} of ${old.plan.length} part${old.plan.length > 1 ? 's' : ''}.`;
      $('#start').hidden = true;
      $('#resume').onclick = () => { audio(); S = old; progress(); setSave('saved'); flush(); goStage(S.stage); };
      $('#restart').onclick = () => { store.del(KEY()); $('#resume-card').hidden = true; $('#start').hidden = false; };
    }
    show('welcome');
    flush();
  }
  $('#start').addEventListener('click', async () => {
    if (CFG.askParticipantId && !$('#pid-field').hidden && !$('#pid').value.trim()) { $('#pid').focus(); $('#pid').classList.add('bad'); return; }
    audio();
    const btn = $('#start'); btn.disabled = true; btn.textContent = 'Starting…';
    const k = await assignIndex();
    btn.disabled = false; btn.textContent = 'Start';
    S = newSession(k); save(); progress(); goStage(0);
  });

  /* ------------------------------------------------------------------ consent */
  function showConsent() {
    $('#c-text').innerHTML = prose(CFG.consent.text);
    const st = CFG.consent.statements && CFG.consent.statements.length ? CFG.consent.statements : ['I have read the information above and agree to take part.'];
    $('#c-statements').innerHTML = st.map((s, i) => `<label class="check big-check"><input type="checkbox" data-i="${i}"> ${esc(s)}</label>`).join('');
    const upd = () => {
      const left = $$('#c-statements input').filter((c) => !c.checked).length;
      $('#c-next').disabled = !!left;
      $('#c-todo').textContent = left ? 'Tick every statement to continue' : '';
    };
    $('#c-statements').onchange = upd; upd();
    $('#c-next').onclick = () => { S.session.consented_at = new Date().toISOString(); nextStage(); };
    show('consent');
  }

  /* ------------------------------------------------------------------ questionnaire */
  // The same screen asks the questions before the listening ('pre') and after it ('post').
  // Answers after the test are saved as q_post_<id>, so they can't clash with the ones before.
  function showQuestions(which = 'pre') {
    const list = which === 'post' ? CFG.postQuestionnaire : CFG.questionnaire, prefix = which === 'post' ? 'post_' : '';
    const key = (q, i) => prefix + (q.id || `q${i + 1}`);
    $('#questions h1').textContent = which === 'post' ? 'A few last questions' : 'About you';
    $('#questions .lead').textContent = which === 'post' ? 'The listening is finished. Just a few questions about it.' : 'A few short questions before the listening starts.';
    $('#q-next').textContent = which === 'post' ? 'Finish' : 'Continue';
    const f = $('#q-form');
    f.innerHTML = list.map((q, i) => {
      const id = `q_${i}`, req = q.required ? ' <span class="req">*</span>' : ' <span class="muted">(optional)</span>';
      const opts = q.options || [];
      const ar = q.required ? ' aria-required="true"' : '';
      if (q.type === 'select') return `<label class="field" data-q="${i}">${esc(q.label)}${req}<select id="${id}"${ar}><option value="">Choose…</option>${opts.map((o) => `<option>${esc(o)}</option>`).join('')}</select></label>`;
      if (q.type === 'radio' || q.type === 'checkbox') return `<fieldset class="field" data-q="${i}"${q.required ? ' aria-required="true"' : ''}><legend>${esc(q.label)}${req}</legend>${opts.map((o) => `<label class="check"><input type="${q.type}" name="${id}" value="${esc(o)}"> ${esc(o)}</label>`).join('')}</fieldset>`;
      if (q.type === 'textarea') return `<label class="field" data-q="${i}">${esc(q.label)}${req}<textarea id="${id}" rows="3"${ar}></textarea></label>`;
      return `<label class="field" data-q="${i}">${esc(q.label)}${req}<input id="${id}" type="${q.type === 'number' ? 'number' : 'text'}" autocomplete="off"${ar}></label>`;
    }).join('');
    const value = (q, i) => {
      if (q.type === 'radio') { const c = $(`input[name="q_${i}"]:checked`, f); return c ? c.value : ''; }
      if (q.type === 'checkbox') return $$(`input[name="q_${i}"]:checked`, f).map((c) => c.value).join('; ');
      return $(`#q_${i}`, f).value.trim();
    };
    // restore earlier answers when resuming
    list.forEach((q, i) => {
      const v = S.answers[key(q, i)]; if (!v) return;
      if (q.type === 'radio' || q.type === 'checkbox') $$(`input[name="q_${i}"]`, f).forEach((c) => { c.checked = String(v).split('; ').includes(c.value); });
      else $(`#q_${i}`, f).value = v;
    });
    $('#q-next').onclick = () => {
      let missing = 0;
      list.forEach((q, i) => {
        const v = value(q, i), el = $(`[data-q="${i}"]`, f);
        el.classList.toggle('bad', !!q.required && !v); if (q.required && !v) missing++;
        $$('input, select, textarea', el).forEach((c) => { if (q.required && !v) c.setAttribute('aria-invalid', 'true'); else c.removeAttribute('aria-invalid'); });
        S.answers[key(q, i)] = v;
      });
      if (missing) {
        $('#q-todo').textContent = `Please answer the ${missing} question${missing > 1 ? 's' : ''} marked in red`;
        const first = $('.bad', f); first.scrollIntoView({ behavior: 'smooth', block: 'center' });
        const c = $('input, select, textarea', first); if (c) c.focus({ preventScroll: true });
        return;
      }
      Object.entries(S.answers).forEach(([k, v]) => { S.session[`q_${k}`] = v; });
      if (which === 'post') {   // the listening rows were sent already; add these answers to the downloadable copy
        list.forEach((q, i) => { const k = `q_${key(q, i)}`; S.rows.forEach((r) => { r[k] = S.answers[key(q, i)]; }); });
      }
      enqueue({ kind: 'session', session: S.session });
      nextStage();
    };
    $('#q-todo').textContent = '';
    show('questions');
  }

  /* ------------------------------------------------------------------ volume */
  function pinkNoise(sec) {
    const n = Math.round(sec * ctx.sampleRate), b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c); let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < n; i++) {   // Paul Kellet's pink noise filter
        const w = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
        b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
        d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.03; b6 = w * 0.115926;
      }
    }
    return b;
  }
  async function showVolume() {
    const file = CFG.volumeCheck.file;
    let buf;
    try { buf = file ? (await loadSet([file], 'the volume check'))[0] : pinkNoise(4); } catch (e) { return audioError(e, showVolume); }
    engine.load([buf], 0, [file ? gainOf(CFG.volumeCheck) : 1]);
    $('#v-note').textContent = file ? 'This is one of the clips from the test.' : 'This is a steady noise.';
    const btn = $('#v-play'), upd = () => { btn.classList.toggle('on', engine.playing); $('.lbl', btn).textContent = engine.playing ? 'Pause' : 'Play'; };
    btn.onclick = () => { audio(); engine.playing ? engine.pause() : engine.play(); upd(); };
    $('#v-ok').checked = false; $('#v-next').disabled = true;
    $('#v-ok').onchange = () => { $('#v-next').disabled = !$('#v-ok').checked; };
    $('#v-next').onclick = () => { engine.pause(); S.session.volume_set = new Date().toISOString(); nextStage(); };
    upd(); show('volume');
  }

  /* ------------------------------------------------------------------ headphone check
     Woods, Siegel, Traer & McDermott (2017), "Headphone screening to facilitate web-based auditory
     experiments", Attention, Perception & Psychophysics 79, 2064-2072. Three 200 Hz tones; one is 6 dB
     quieter and one is in antiphase between the ears. Over loudspeakers the antiphase tone partly cancels
     and sounds quietest, so people without headphones tend to pick it. Pass = 5 of 6 correct. */
  const HP_N = 6, HP_PASS = 5;
  let hp = null;
  function hpBuffer(order) {
    const fs = ctx.sampleRate, T = 1, G = 0.5, n = Math.round((3 * T + 2 * G) * fs), b = ctx.createBuffer(2, n, fs);
    const L = b.getChannelData(0), R = b.getChannelData(1), A = 0.25;
    order.forEach((kind, k) => {
      const o = Math.round(k * (T + G) * fs), m = Math.round(T * fs), amp = kind === 'quiet' ? A / 2 : A;
      for (let i = 0; i < m; i++) {
        const env = Math.min(1, i / (0.1 * fs), (m - i) / (0.1 * fs)), v = amp * env * Math.sin(2 * Math.PI * 200 * i / fs);
        L[o + i] = v; R[o + i] = kind === 'anti' ? -v : v;
      }
    });
    return b;
  }
  function showHeadphoneCheck() {
    hp = { trial: 0, score: 0, attempts: (hp && hp.attempts) || 0, order: null };
    $('#hp-n').textContent = HP_N; $('#hp-fail').hidden = true;
    hpTrial(); show('hpcheck');
  }
  function hpTrial() {
    hp.order = shuffle(['std', 'quiet', 'anti']);
    $('#hp-count').textContent = `Set ${hp.trial + 1} of ${HP_N}`;
    $$('#hp-choices button').forEach((b) => { b.disabled = true; b.classList.remove('active'); });
    const play = $('#hp-play'); play.disabled = false; play.textContent = 'Play the three tones';
    play.onclick = () => {
      audio(); play.disabled = true; play.textContent = 'Playing…';
      const s = ctx.createBufferSource(); s.buffer = hpBuffer(hp.order); s.connect(ctx.destination);
      const btns = $$('#hp-choices button'), t0 = ctx.currentTime + 0.05; s.start(t0);
      let done = false;
      const tick = () => {   // highlight the tone that is playing
        if (done) return;
        const e = ctx.currentTime - t0, k = Math.floor(e / 1.5);
        btns.forEach((b, i) => b.classList.toggle('active', i === k && e - k * 1.5 < 1));
        requestAnimationFrame(tick);
      };
      tick();
      setTimeout(() => {     // a timer, not animation frames, so slow or background tabs can't get stuck
        done = true; btns.forEach((b) => { b.classList.remove('active'); b.disabled = false; });
        play.textContent = 'Now choose 1, 2 or 3'; say('Which tone was the quietest: 1, 2 or 3?');
      }, 4150);
    };
  }
  $('#hp-choices').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    if (hp.order[+b.dataset.i] === 'quiet') hp.score++;
    hp.trial++;
    if (hp.trial < HP_N) { hpTrial(); return; }
    hp.attempts++;
    const pass = hp.score >= HP_PASS;
    S.session.headphone_check = `${hp.score}/${HP_N}`; S.session.headphone_pass = pass ? 1 : 0; S.session.headphone_attempts = hp.attempts;
    if (pass) { nextStage(); return; }
    const req = CFG.headphoneCheck.required, last = hp.attempts >= 2;
    $('#hp-fail').hidden = false;
    $('#hp-fail-msg').textContent = req && last
      ? 'Sorry, this test needs headphones and the check was not passed. Thank you for your time.'
      : `You got ${hp.score} of ${HP_N}. This check works best with headphones on, both sides the right way round, in a quiet room.`;
    $('#hp-retry').hidden = req && last;
    $('#hp-skip').hidden = !!req;
    $('#hp-retry').onclick = showHeadphoneCheck;
    $('#hp-skip').onclick = nextStage;
    if (req && last) { S.session.screened_out = 1; enqueue({ kind: 'session', session: S.session }); setTimeout(() => goStage(STAGES().length - 1), 2500); }
    $$('#hp-choices button').forEach((x) => { x.disabled = true; });
    $('#hp-play').disabled = true;
  });

  /* ------------------------------------------------------------------ blocks */
  const block = () => CFG.blocks[S.plan[S.pos.b].bi];
  const HOW = {
    mushra: 'Press <b>Play</b> and click <b>Reference</b> and the numbered versions to switch between them. The music carries on from the same point, so you always compare the same moment. Drag across the waveform to loop a short section. Move each slider to rate that version.',
    ab: 'Press <b>Play</b>, then click <b>A</b> and <b>B</b> to switch between them as often as you like. Drag across the waveform to loop a short section.',
    abx: 'Press <b>Play</b>, then click <b>A</b>, <b>B</b> and <b>X</b> to switch between them as often as you like. Drag across the waveform to loop a short section.',
    axb: 'Press <b>Play A, X, B</b> to hear the three clips in order. You can play the sequence again, or click a single clip to hear just that one.',
    acr: 'You will hear one clip at a time. Press <b>Play</b>, listen to the whole clip, then choose the rating that best describes its quality.',
  };
  function runBlock() {
    if (S.pos.b >= S.plan.length) { nextStage(); return; }
    const b = block();
    if (S.pos.t > 0) { runTrial(); return; }          // resuming part-way through a block
    $('#bi-eyebrow').textContent = `Part ${S.pos.b + 1} of ${S.plan.length}${b.practice ? ' · practice' : ''}`;
    $('#bi-title').textContent = b.title || TYPES[b.type];
    $('#bi-text').innerHTML = prose(b.instructions);
    $('#bi-how').innerHTML = `<p>${HOW[b.type]} There ${S.plan[S.pos.b].items.length === 1 ? 'is 1 trial' : `are ${S.plan[S.pos.b].items.length} trials`} in this part.</p>`;
    $('#bi-start').onclick = () => { audio(); runTrial(); };
    show('block-intro'); progress();
  }
  function trialDone(rows) {
    const b = block();
    rows.forEach((r) => { Object.entries(S.answers).forEach(([k, v]) => { r[`q_${k}`] = v; }); });
    S.rows.push(...rows); S.blockRows.push(...rows);
    S.pos.t++;
    if (S.pos.t >= S.plan[S.pos.b].items.length) {
      S.pos.b++; S.pos.t = 0; S.session.blocks_done = S.pos.b;
      enqueue({ kind: 'rows', rows: S.blockRows, session: S.session });
      S.blockRows = [];
      save(); progress();
      runBlock();
    } else { save(); progress(); runTrial(); }
    void b;
  }
  function baseRow(b, it, extra) {
    const t = b.trials[it.ti];
    return {
      timestamp: new Date().toISOString(), test_id: CFG.id, session_id: S.session.session_id, participant_id: S.session.participant_id,
      block_id: b.id, block_type: b.type, block_title: b.title || '', practice: b.practice ? 1 : 0,
      trial_id: t.id, trial_title: t.title || '', presentation: S.pos.t + 1, repeat: (it.r || 0) + 1, ...extra,
      headphone_pass: S.session.headphone_pass, ...(S.session.group ? { group: S.session.group } : {}), ...(PREVIEW ? { preview: 1 } : {}),
    };
  }
  function runTrial() {
    const b = block(), it = S.plan[S.pos.b].items[S.pos.t];
    (b.type === 'mushra' ? runMushra : b.type === 'acr' ? runAcr : runPair)(b, it).catch((e) => audioError(e, runTrial));
  }
  function prefetchNext() {
    const p = S.plan[S.pos.b], nxt = p.items[S.pos.t + 1] ? { b: block(), it: p.items[S.pos.t + 1] } : S.plan[S.pos.b + 1] ? { b: CFG.blocks[S.plan[S.pos.b + 1].bi], it: S.plan[S.pos.b + 1].items[0] } : null;
    if (!nxt) return;
    const t = nxt.b.trials[nxt.it.ti];
    prefetch(nxt.b.type === 'mushra' ? [t.reference, ...t.conditions.map((c) => c.file)] : nxt.b.type === 'acr' ? [t.file] : [t.a.file, t.b.file]);
  }

  /* ------------------------------------------------------------------ transport (shared) */
  const transport = $('#transport-tpl').content.firstElementChild.cloneNode(true);
  const wave = $('canvas', transport), wctx = wave.getContext('2d');
  let peaks = null, drag = null, onSelectHook = null;
  function mountTransport(screen) { loopMark = null; $('.transport-slot', screen).appendChild(transport); resizeWave(); updateLoopInfo(); updatePlay(); }
  function computePeaks(buf) {
    const n = 1200, L = buf.getChannelData(0), R = buf.numberOfChannels > 1 ? buf.getChannelData(1) : L, step = Math.max(1, Math.floor(buf.length / n));
    peaks = new Float32Array(n); let max = 1e-9;
    for (let i = 0; i < n; i++) { let m = 0; for (let j = i * step, e = Math.min(buf.length, j + step); j < e; j += 4) { const v = Math.abs(L[j]) + Math.abs(R[j]); if (v > m) m = v; } peaks[i] = m; if (m > max) max = m; }
    for (let i = 0; i < n; i++) peaks[i] /= max;
  }
  function resizeWave() { const dpr = window.devicePixelRatio || 1; wave.width = Math.round(wave.clientWidth * dpr); wave.height = Math.round(wave.clientHeight * dpr); }
  window.addEventListener('resize', resizeWave);
  const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  function drawWave() {
    if (!peaks || !engine || !engine.duration || !wave.isConnected) return;
    const W = wave.width, H = wave.height, D = engine.duration, x = (t) => (t / D) * W;
    wctx.clearRect(0, 0, W, H);
    let a = engine.loopA, b = engine.loopB;
    if (drag && drag.moved) { a = Math.min(drag.t0, drag.t1); b = Math.max(drag.t0, drag.t1); }
    if (engine.looped || (drag && drag.moved)) { wctx.fillStyle = css('--loop'); wctx.fillRect(x(a), 0, x(b) - x(a), H); }
    const px = x(engine.position()), cw = css('--wave'), cp = css('--wave-played'), mid = H / 2;
    for (let i = 0; i < W; i++) { const v = peaks[Math.floor((i / W) * peaks.length)] * (H * 0.46); wctx.fillStyle = i < px ? cp : cw; wctx.fillRect(i, mid - v, 1, Math.max(1, 2 * v)); }
    wctx.fillStyle = css('--active'); wctx.fillRect(Math.round(px) - 1, 0, 2 * (window.devicePixelRatio || 1), H);
  }
  const tAt = (e) => { const r = wave.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * engine.duration; };
  wave.addEventListener('pointerdown', (e) => { wave.setPointerCapture(e.pointerId); drag = { t0: tAt(e), t1: tAt(e), x0: e.clientX, moved: false }; });
  wave.addEventListener('pointermove', (e) => { if (!drag) return; drag.t1 = tAt(e); if (Math.abs(e.clientX - drag.x0) > 5) drag.moved = true; });
  wave.addEventListener('pointerup', () => {
    if (!drag) return; const d = drag; drag = null;
    if (d.moved) { const a = Math.min(d.t0, d.t1), b = Math.max(d.t0, d.t1); if (b - a >= MIN_LOOP) engine.setLoop(a, b); }
    else { if (engine.looped && (d.t0 < engine.loopA || d.t0 > engine.loopB)) engine.setLoop(null); engine.seek(d.t0); }
    updateLoopInfo();
  });
  wave.addEventListener('dblclick', () => { engine.setLoop(null); updateLoopInfo(); });
  function updateLoopInfo() {
    if (!engine) return;
    $('.t-clear-loop', transport).hidden = !engine.looped;
    $('.t-loop-info', transport).textContent = engine.looped ? `Looping ${fmt(engine.loopA)} – ${fmt(engine.loopB)}`
      : loopMark != null ? `Loop starts at ${fmt(loopMark)}: now press "Loop to here"` : 'Drag on the waveform, or use the loop buttons, to loop a part';
  }
  // looping without a mouse: mark the start and the end at the current playback position
  let loopMark = null;
  function loopFrom() {
    if (!engine || !engine.duration) return;
    const p = engine.position();
    if (engine.looped && p < engine.loopB - MIN_LOOP) { engine.setLoop(p, engine.loopB); loopMark = null; say(`Looping ${fmt(p)} to ${fmt(engine.loopB)}`); }
    else { loopMark = p; say(`Loop starts at ${fmt(p)}. Now choose where it ends.`); }
    updateLoopInfo();
  }
  function loopTo() {
    if (!engine || !engine.duration) return;
    const p = engine.position(), a = loopMark != null ? loopMark : engine.looped ? engine.loopA : 0;
    if (p - a < MIN_LOOP) { say('The loop end must be after its start. Let it play a little further first.'); return; }
    engine.setLoop(a, p); loopMark = null; say(`Looping ${fmt(a)} to ${fmt(p)}`);
    updateLoopInfo();
  }
  function updatePlay() {
    if (!engine) return; const b = $('.t-play', transport);
    b.classList.toggle('on', engine.playing); $('.lbl', b).textContent = engine.playing ? 'Pause' : 'Play';
  }
  function togglePlay() { audio(); if (engine.playing) engine.pause(); else { engine.play(); if (onSelectHook) onSelectHook(engine.sel, true); } updatePlay(); }
  $('.t-play', transport).addEventListener('click', togglePlay);
  $('.t-rewind', transport).addEventListener('click', () => engine.seek(engine.loopA));
  $('.t-clear-loop', transport).addEventListener('click', () => { engine.setLoop(null); loopMark = null; updateLoopInfo(); say('Loop cleared'); });
  $('.t-loop-a', transport).addEventListener('click', loopFrom);
  $('.t-loop-b', transport).addEventListener('click', loopTo);

  /* ------------------------------------------------------------------ MUSHRA */
  let M = null;
  async function runMushra(b, it) {
    const t = b.trials[it.ti], hidden = b.hiddenReference !== false;
    const conds = t.conditions.map((c) => ({ ...c, role: c.role || 'condition' }));
    if (hidden) conds.push({ id: 'hidden_reference', label: 'Hidden reference', file: t.reference, role: 'hidden_reference', gainDb: t.referenceGainDb || 0 });
    const order = shuffle(conds.map((_, i) => i));
    const bufs = await loadSet([t.reference, ...order.map((i) => conds[i].file)], t.title || 'the next clip');
    engine.load(bufs, 0, [gainOf({ gainDb: t.referenceGainDb }), ...order.map((i) => gainOf(conds[i]))]);
    computePeaks(bufs[0]);
    M = { b, it, t, conds, order, played: new Set(), ratings: {}, plays: {}, listen: {}, sel: 0, start: performance.now(), listenFirst: b.listenFirst !== false };
    order.forEach((i) => { M.plays[i] = 0; M.listen[i] = 0; });
    const nT = S.plan[S.pos.b].items.length;
    $('#m-eyebrow').textContent = `${b.title || 'MUSHRA'} · ${nT > 1 ? `clip ${S.pos.t + 1} of ${nT}` : ''}`.replace(/ · $/, '');
    $('#m-title').textContent = t.title || `Clip ${S.pos.t + 1}`;
    $('#m-help').innerHTML = `Rate each version against the <b>Reference</b>: 100 means you can't tell it apart from the Reference.` +
      (M.listenFirst ? ' Play a version to unlock its slider.' : '') + (hidden && b.requireOne100 !== false ? ' One version is the hidden Reference, so give at least one version 100.' : '');
    $('#m-cols').innerHTML = order.map((ci, k) => `
      <div class="col">
        <button class="sample" data-pos="${k + 1}" aria-label="Version ${k + 1}"><span class="sname" aria-hidden="true">${k + 1}</span><span class="dot" aria-hidden="true"></span></button>
        <div class="rate-area"><div class="score unset${M.listenFirst ? ' disabled' : ''}" role="slider" tabindex="${M.listenFirst ? -1 : 0}" data-ci="${ci}"
          aria-label="Rating for version ${k + 1}" aria-valuemin="0" aria-valuemax="100" aria-valuetext="not rated yet${M.listenFirst ? ': play this version first' : ''}"
          ${M.listenFirst ? 'aria-disabled="true"' : ''}><div class="track"><div class="fill"></div></div><div class="thumb"></div></div></div>
        <div class="val unset" data-val="${ci}" aria-hidden="true">&ndash;</div>
      </div>`).join('');
    $('#m-comment').value = '';
    $('#m-next').textContent = S.pos.t + 1 < nT ? 'Next clip' : S.pos.b + 1 < S.plan.length ? 'Next part' : 'Finish';
    mountTransport($('#mushra'));
    onSelectHook = (pos, viaPlay) => { mMark(pos); if (!viaPlay) { if (pos === 0) M.refPlays = (M.refPlays || 0) + 1; else M.plays[M.order[pos - 1]]++; } mButtons(); };
    mButtons(); mTodo(); show('mushra'); resizeWave(); prefetchNext();
  }
  function mSelect(pos) {
    if (!M) return; pos = Math.max(0, Math.min(M.order.length, pos)); M.sel = pos; engine.select(pos);
    if (!engine.playing) { audio(); engine.play(); updatePlay(); }
    onSelectHook(pos, false);
  }
  function mMark(pos) {
    if (!engine.playing || M.played.has(pos)) return;
    M.played.add(pos);
    if (pos > 0) {
      const s = $(`.score[data-ci="${M.order[pos - 1]}"]`);
      if (s && s.classList.contains('disabled')) { s.classList.remove('disabled'); s.tabIndex = 0; s.setAttribute('aria-disabled', 'false'); s.setAttribute('aria-valuetext', 'not rated yet'); }
    }
    mTodo();
  }
  function mButtons() {
    $$('#m-board button.sample').forEach((b) => {
      const p = +b.dataset.pos, on = p === M.sel, heard = M.played.has(p);
      b.classList.toggle('active', on); b.classList.toggle('played', heard);
      b.setAttribute('aria-pressed', on && engine.playing ? 'true' : 'false');
      b.setAttribute('aria-label', `${p === 0 ? 'Reference' : `Version ${p}`}${heard ? ', played' : ''}`);
    });
  }
  function mTodo() {
    const n = M.order.length, unplayed = [], unrated = [];
    for (let p = 1; p <= n; p++) { if (!M.played.has(p)) unplayed.push(p); if (M.ratings[M.order[p - 1]] === undefined) unrated.push(p); }
    const need100 = M.b.hiddenReference !== false && M.b.requireOne100 !== false;
    let msg = '', ready = false;
    if (M.listenFirst && unplayed.length) msg = `Still to play: ${unplayed.join(', ')}`;
    else if (unrated.length) msg = `Still to rate: ${unrated.join(', ')}`;
    else if (need100 && !Object.values(M.ratings).includes(100)) msg = 'One version is the hidden Reference: give at least one a score of 100';
    else { msg = 'All rated'; ready = true; }
    $('#m-todo').textContent = msg; $('#m-todo').classList.toggle('ready', ready); $('#m-next').disabled = !ready;
  }
  function mSetScore(ci, v) {
    v = Math.max(0, Math.min(100, Math.round(v))); M.ratings[ci] = v;
    const s = $(`.score[data-ci="${ci}"]`); s.classList.remove('unset'); s.style.setProperty('--v', v); s.setAttribute('aria-valuenow', v); s.setAttribute('aria-valuetext', `${v}, ${band(v)}`);
    const el = $(`[data-val="${ci}"]`); el.textContent = v; el.classList.remove('unset'); mTodo();
  }
  $('#m-board').addEventListener('click', (e) => { const b = e.target.closest('button.sample'); if (b) mSelect(+b.dataset.pos); });
  // keyboard control of a focused slider (also how screen readers use it): arrows ±1, Page Up/Down ±10, Home 0, End 100
  $('#m-cols').addEventListener('keydown', (e) => {
    const s = e.target.closest('.score'); if (!s || !M || s.classList.contains('disabled')) return;
    const ci = +s.dataset.ci, cur = M.ratings[ci] ?? 50, step = e.shiftKey ? 10 : 1;
    const to = { ArrowUp: cur + step, ArrowRight: cur + step, ArrowDown: cur - step, ArrowLeft: cur - step, PageUp: cur + 10, PageDown: cur - 10, Home: 0, End: 100 }[e.key];
    if (to === undefined) return;
    e.preventDefault(); e.stopPropagation();
    if (M.ratings[ci] === undefined && /Arrow|Page/.test(e.key)) mSetScore(ci, 50); else mSetScore(ci, to);
  });
  // focusing a slider while the music plays switches to that version, so you hear what you are rating
  $('#m-cols').addEventListener('focusin', (e) => {
    const s = e.target.closest('.score'); if (!s || !M || !engine.playing) return;
    const pos = M.order.indexOf(+s.dataset.ci) + 1; if (pos !== M.sel) mSelect(pos);
  });
  let slide = null;
  const scoreAt = (s, e) => { const r = s.getBoundingClientRect(); return 100 * (1 - (e.clientY - r.top) / r.height); };
  $('#m-cols').addEventListener('pointerdown', (e) => {
    const s = e.target.closest('.score'); if (!s || s.classList.contains('disabled')) return;
    e.preventDefault(); s.setPointerCapture(e.pointerId); s.focus({ preventScroll: true }); slide = s;
    const pos = M.order.indexOf(+s.dataset.ci) + 1; if (pos !== M.sel) mSelect(pos);
    mSetScore(+s.dataset.ci, scoreAt(s, e));
  });
  $('#m-cols').addEventListener('pointermove', (e) => { if (slide) mSetScore(+slide.dataset.ci, scoreAt(slide, e)); });
  $('#m-cols').addEventListener('pointerup', () => { slide = null; });
  $('#m-cols').addEventListener('pointercancel', () => { slide = null; });
  $('#m-next').addEventListener('click', () => {
    engine.pause(); updatePlay();
    const secs = Math.round((performance.now() - M.start) / 100) / 10, comment = $('#m-comment').value.trim();
    const rows = M.order.map((ci, k) => {
      const c = M.conds[ci];
      return baseRow(M.b, M.it, {
        condition_id: c.id, condition_label: c.label, role: c.role, file: c.file, rating: M.ratings[ci], position: k + 1,
        plays: M.plays[ci], listen_s: Math.round(M.listen[ci] * 10) / 10, reference_plays: M.refPlays || 0, trial_s: secs, comment,
      });
    });
    M = null; onSelectHook = null; trialDone(rows);
  });

  /* ------------------------------------------------------------------ pair tests (A/B, ABX, AXB) */
  let P = null;
  async function runPair(b, it) {
    const t = b.trials[it.ti], type = b.type;
    let slots;    // what each button plays: {name, stim: 'a'|'b'}
    if (type === 'ab') slots = it.swap ? [{ name: 'A', stim: 'b' }, { name: 'B', stim: 'a' }] : [{ name: 'A', stim: 'a' }, { name: 'B', stim: 'b' }];
    else if (type === 'abx') slots = [{ name: 'A', stim: 'a' }, { name: 'B', stim: 'b' }, { name: 'X', stim: it.x }];
    else {
      const first = it.swap ? 'b' : 'a', last = it.swap ? 'a' : 'b';
      slots = [{ name: 'A', stim: first }, { name: 'X', stim: it.x }, { name: 'B', stim: last }];
    }
    const bufs = await loadSet(slots.map((s) => t[s.stim].file), t.title || 'the next clips');
    engine.load(bufs, 0, slots.map((s) => gainOf(t[s.stim])));
    computePeaks(bufs[0]);
    P = { b, it, t, type, slots, played: new Set(), plays: slots.map(() => 0), sel: 0, answer: null, seqPlays: 0, seqDone: false, start: performance.now(), listenFirst: b.listenFirst !== false };
    const nT = S.plan[S.pos.b].items.length;
    $('#p-eyebrow').textContent = `${b.title || TYPES[type]} · trial ${S.pos.t + 1} of ${nT}`;
    $('#p-title').textContent = t.title || (type === 'ab' ? 'Which do you prefer?' : 'Is X the same as A or B?');
    $('#p-help').innerHTML = HOW[type];
    $('#p-question').textContent = b.question || (type === 'ab' ? 'Which version do you prefer?' : 'Is X the same as A or B?');
    $('#p-buttons').className = `pair-buttons n${slots.length}`;
    $('#p-buttons').innerHTML = slots.map((s, i) => `<button class="sample big-sample${s.name === 'X' ? ' x' : ''}" data-i="${i}" aria-label="${s.name}"><span class="sname" aria-hidden="true">${s.name}</span><span class="dot" aria-hidden="true"></span></button>`).join('');
    const answers = type === 'ab'
      ? [['A', 'A'], ['B', 'B'], ...(b.allowNoPreference ? [['none', 'No preference']] : [])]
      : [['A', 'X is A'], ['B', 'X is B']];
    $('#p-answers').innerHTML = answers.map(([v, l]) => `<button class="answer-btn" data-v="${v}" aria-pressed="false" disabled>${l}</button>`).join('');
    $('#p-answers').setAttribute('role', 'group'); $('#p-answers').setAttribute('aria-labelledby', 'p-question');
    $('#p-comment').value = '';
    $('#p-next').textContent = S.pos.t + 1 < nT ? 'Next' : S.pos.b + 1 < S.plan.length ? 'Next part' : 'Finish';
    const seq = type === 'axb';
    $('#p-seq').hidden = !seq;
    $('.transport-slot', $('#pair')).hidden = seq;
    if (seq) { $('#p-seq-note').textContent = `About ${Math.round(3 * Math.min(engine.duration, b.maxDuration || 1e9) + 2 * (b.gap ?? 0.5))} s`; }
    else mountTransport($('#pair'));
    $('#p-keys').innerHTML = seq ? 'Keys: <kbd>Space</kbd> play the sequence' : `Keys: <kbd>Space</kbd> play/pause &middot; ${slots.map((s) => `<kbd>${s.name}</kbd>`).join(' ')} switch`;
    onSelectHook = (i, viaPlay) => { pMark(i); if (!viaPlay) P.plays[i]++; pButtons(); };
    pButtons(); pTodo(); show('pair'); if (!seq) resizeWave(); prefetchNext();
  }
  function pSelect(i) {
    if (!P) return;
    if (P.type === 'axb') { audio(); engine.playSequence([i], 0, P.b.maxDuration); P.plays[i]++; P.sel = i; pButtons(); return; }
    P.sel = i; engine.select(i); if (!engine.playing) { audio(); engine.play(); updatePlay(); } onSelectHook(i, false);
  }
  function pMark(i) { if (engine.playing && !P.played.has(i)) { P.played.add(i); pTodo(); } }
  function pButtons() {
    const step = P && P.type === 'axb' ? engine.seqStep() : null;
    $$('#p-buttons button').forEach((b) => {
      const i = +b.dataset.i;
      const active = P.type === 'axb' ? step != null && step >= 0 && engine.seq && engine.seq.items[step] === i : i === P.sel;
      b.classList.toggle('active', active); b.classList.toggle('played', P.played.has(i));
      b.setAttribute('aria-pressed', active && (P.type === 'axb' || engine.playing) ? 'true' : 'false');
      b.setAttribute('aria-label', `${P.slots[i].name}${P.played.has(i) ? ', played' : ''}`);
    });
  }
  function pTodo() {
    let msg = '', canAnswer = true;
    if (P.type === 'axb') { if (!P.seqDone) { canAnswer = false; msg = 'Play the whole A, X, B sequence first'; } }
    else if (P.listenFirst && P.played.size < P.slots.length) {
      canAnswer = false; msg = `Still to hear: ${P.slots.filter((s, i) => !P.played.has(i)).map((s) => s.name).join(', ')}`;
    }
    $$('#p-answers button').forEach((b) => { b.disabled = !canAnswer; b.classList.toggle('chosen', b.dataset.v === P.answer); b.setAttribute('aria-pressed', b.dataset.v === P.answer ? 'true' : 'false'); });
    if (canAnswer) msg = P.answer ? 'Ready' : 'Choose an answer';
    $('#p-todo').textContent = msg; $('#p-todo').classList.toggle('ready', !!P.answer && canAnswer);
    $('#p-next').disabled = !(P.answer && canAnswer);
  }
  $('#p-buttons').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) pSelect(+b.dataset.i); });
  $('#p-answers').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b || b.disabled) return; P.answer = b.dataset.v; pTodo(); });
  $('#p-seq-play').addEventListener('click', () => {
    if (!P) return; audio();
    const q = engine.playSequence([0, 1, 2], P.b.gap ?? 0.5, P.b.maxDuration); P.seqPlays++;
    P.seqRunning = true;
    const mine = P, ms = (q.t0 - engine.ctx.currentTime + 3 * q.seg + 2 * q.gap) * 1000 + 80;
    setTimeout(() => {      // a timer, not animation frames, so slow or background tabs can't get stuck
      if (P !== mine || !P.seqRunning) return;
      P.seqRunning = false; P.seqDone = true; [0, 1, 2].forEach((i) => P.played.add(i)); pTodo(); pButtons();
      say('The sequence has finished. Now choose your answer.');
    }, ms);
  });
  $('#p-next').addEventListener('click', () => {
    engine.pause(); updatePlay();
    const { b, it, t, type, slots } = P, secs = Math.round((performance.now() - P.start) / 100) / 10;
    const extra = { a_id: t.a.id, a_label: t.a.label, a_file: t.a.file, b_id: t.b.id, b_label: t.b.label, b_file: t.b.file, trial_s: secs, comment: $('#p-comment').value.trim() };
    if (type === 'ab') {
      const ch = P.answer === 'none' ? null : slots[P.answer === 'A' ? 0 : 1].stim;
      Object.assign(extra, { shown_as_a: slots[0].stim, choice: ch || 'none', choice_id: ch ? t[ch].id : '', choice_label: ch ? t[ch].label : 'No preference', plays_a: P.plays[0], plays_b: P.plays[1] });
    } else if (type === 'abx') {
      const ans = P.answer === 'A' ? 'a' : 'b';
      Object.assign(extra, { x_is: it.x, answer: ans, correct: ans === it.x ? 1 : 0, plays_a: P.plays[0], plays_b: P.plays[1], plays_x: P.plays[2] });
    } else {
      const ans = P.answer === 'A' ? slots[0].stim : slots[2].stim;
      Object.assign(extra, { x_is: it.x, first: slots[0].stim, answer: ans, correct: ans === it.x ? 1 : 0, sequence_plays: P.seqPlays, plays_a: P.plays[0], plays_x: P.plays[1], plays_b: P.plays[2] });
    }
    if (t.check && t.check.enabled) {   // an attention check: participants aren't told which trials these are
      const pass = type === 'ab' ? extra.choice === (t.check.answer || 'a') : extra.correct === 1;
      Object.assign(extra, { attention_check: 1, attention_pass: pass ? 1 : 0 });
    }
    const row = baseRow(b, it, extra);
    P = null; onSelectHook = null; trialDone([row]);
  });

  /* ------------------------------------------------------------------ ACR / MOS (ITU-T P.800) */
  const ACR_SCALE = ['Bad', 'Poor', 'Fair', 'Good', 'Excellent'];   // 1 .. 5
  let Q = null;
  async function runAcr(b, it) {
    const t = b.trials[it.ti], scale = Array.isArray(b.scale) && b.scale.length >= 2 ? b.scale : ACR_SCALE;
    const [buf] = await loadSet([t.file], 'the next clip');
    engine.load([buf], 0, [gainOf(t)]);
    Q = { b, it, t, scale, plays: 0, heard: b.listenFirst === false, rating: null, start: performance.now(), playing: false, t0: 0, dur: 0 };
    const nT = S.plan[S.pos.b].items.length;
    $('#r-eyebrow').textContent = `${b.title || TYPES.acr} · clip ${S.pos.t + 1} of ${nT}`;
    $('#r-title').textContent = b.question || 'How would you rate the quality of this recording?';
    $('#r-help').innerHTML = b.allowReplay === false ? 'Press <b>Play</b> to hear the clip. It plays once, so listen carefully. Then choose a rating.'
      : 'Press <b>Play</b> to hear the clip, then choose the rating that fits best. You can play it again if you need to.';
    $('#r-ratings').innerHTML = scale.map((lab, k) => ({ lab, v: k + 1 })).reverse()
      .map(({ lab, v }) => `<button class="rate-btn" data-v="${v}" aria-pressed="false" aria-label="${v}, ${esc(lab)}" disabled><span class="rv" aria-hidden="true">${v}</span><span aria-hidden="true">${esc(lab)}</span></button>`).join('');
    $('#r-ratings').setAttribute('aria-labelledby', 'r-title');
    $('#r-next').textContent = S.pos.t + 1 < nT ? 'Next' : S.pos.b + 1 < S.plan.length ? 'Next part' : 'Finish';
    $('#r-play').disabled = false; $('#r-play').innerHTML = '&#9654; Play';
    $('#r-bar').style.width = '0%';
    qTodo(); show('acr'); prefetchNext();
  }
  function qPlay() {
    if (!Q || Q.playing) return;
    if (Q.b.allowReplay === false && Q.plays > 0) return;
    audio();
    const seq = engine.playSequence([0], 0, Q.b.maxDuration), mine = Q;
    Q.plays++; Q.playing = true; Q.t0 = seq.t0; Q.dur = seq.seg;
    $('#r-play').disabled = true; $('#r-play').textContent = 'Playing…';
    setTimeout(() => {      // a timer, not animation frames, so slow or background tabs can't get stuck
      if (Q !== mine) return;
      Q.playing = false; Q.heard = true; $('#r-bar').style.width = '100%'; say('The clip has finished. Now choose a rating.');
      const again = Q.b.allowReplay !== false;
      $('#r-play').disabled = !again; $('#r-play').innerHTML = again ? '&#8635; Play again' : 'Played';
      qTodo();
    }, (seq.t0 - engine.ctx.currentTime + seq.seg) * 1000 + 80);
  }
  function qTodo() {
    const can = Q.heard;
    $$('#r-ratings button').forEach((b) => { b.disabled = !can; b.classList.toggle('chosen', +b.dataset.v === Q.rating); b.setAttribute('aria-pressed', +b.dataset.v === Q.rating ? 'true' : 'false'); });
    $('#r-todo').textContent = !can ? 'Play the clip first' : Q.rating ? 'Ready' : 'Choose a rating';
    $('#r-todo').classList.toggle('ready', !!Q.rating && can);
    $('#r-next').disabled = !(Q.rating && can);
  }
  $('#r-play').addEventListener('click', qPlay);
  $('#r-ratings').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b || b.disabled) return; Q.rating = +b.dataset.v; qTodo(); });
  $('#r-next').addEventListener('click', () => {
    engine.pause();
    const { b, it, t, scale } = Q;
    const row = baseRow(b, it, {
      condition_id: t.condition_id, condition_label: t.condition_label, role: t.role || 'condition', file: t.file,
      rating: Q.rating, rating_label: scale[Q.rating - 1], plays: Q.plays, trial_s: Math.round((performance.now() - Q.start) / 100) / 10,
      ...(t.check && t.check.enabled ? { attention_check: 1, attention_pass: (t.check.min == null || Q.rating >= t.check.min) && (t.check.max == null || Q.rating <= t.check.max) ? 1 : 0 } : {}),
    });
    Q = null; trialDone([row]);
  });

  /* ------------------------------------------------------------------ keyboard + animation loop */
  document.addEventListener('keydown', (e) => {
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'textarea' || tag === 'input' || tag === 'select' || e.ctrlKey || e.metaKey || e.altKey) return;
    if ((tag === 'button' || tag === 'a' || tag === 'summary') && (e.code === 'Space' || e.key === 'Enter')) return;   // let buttons work as buttons
    if (e.target.closest && e.target.closest('.score') && /^(Arrow|Page|Home|End)/.test(e.key)) return;
    if ((e.key === '[' || e.key === ']') && ((!$('#mushra').hidden && M) || (!$('#pair').hidden && P && P.type !== 'axb'))) { e.preventDefault(); (e.key === '[' ? loopFrom : loopTo)(); return; }
    if (!$('#mushra').hidden && M) {
      const n = M.order.length;
      if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
      else if (e.key === 'r' || e.key === 'R') mSelect(0);
      else if (/^[1-9]$/.test(e.key) && +e.key <= n) mSelect(+e.key);
      else if (e.key === 'ArrowRight') { e.preventDefault(); mSelect((M.sel + 1) % (n + 1)); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); mSelect((M.sel + n) % (n + 1)); }
      else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && M.sel > 0) {
        e.preventDefault(); const ci = M.order[M.sel - 1], s = $(`.score[data-ci="${ci}"]`);
        if (s && !s.classList.contains('disabled')) mSetScore(ci, (M.ratings[ci] ?? 0) + (e.shiftKey ? 10 : 1) * (e.key === 'ArrowUp' ? 1 : -1));
      }
    } else if (!$('#acr').hidden && Q) {
      if (e.code === 'Space') { e.preventDefault(); qPlay(); return; }
      const v = +e.key; if (v >= 1 && v <= Q.scale.length && Q.heard) { Q.rating = v; qTodo(); }
    } else if (!$('#pair').hidden && P) {
      if (e.code === 'Space') { e.preventDefault(); P.type === 'axb' ? $('#p-seq-play').click() : togglePlay(); return; }
      const i = P.slots.findIndex((s) => s.name === e.key.toUpperCase());
      if (i >= 0) pSelect(i);
    }
  });
  let last = 0;
  function frame(ts) {
    requestAnimationFrame(frame);
    const dt = last ? Math.min(0.25, (ts - last) / 1000) : 0; last = ts;
    if (!engine) return;
    engine.tick();
    if (M && !$('#mushra').hidden) {
      if (engine.playing && M.sel > 0) M.listen[M.order[M.sel - 1]] += dt;
      $('.t-time', transport).textContent = `${fmt(engine.position())} / ${fmt(engine.duration)}`; drawWave();
    } else if (Q && !$('#acr').hidden && Q.playing) {
      $('#r-bar').style.width = `${Math.round(100 * Math.min(1, Math.max(0, (engine.ctx.currentTime - Q.t0) / Q.dur)))}%`;
    } else if (P && !$('#pair').hidden) {
      if (P.type === 'axb') {
        const st = engine.seqStep();
        if (st != null && st >= 0) P.played.add(engine.seq.items[st]);
        if (P.seqRunning && st === null) { P.seqRunning = false; P.seqDone = true; pTodo(); }
        pButtons();
      } else { $('.t-time', transport).textContent = `${fmt(engine.position())} / ${fmt(engine.duration)}`; drawWave(); }
    }
  }
  requestAnimationFrame(frame);

  /* ------------------------------------------------------------------ finish + CSV */
  const FIRST_COLS = ['timestamp', 'test_id', 'session_id', 'participant_id', 'block_id', 'block_type', 'block_title', 'practice', 'trial_id', 'trial_title', 'presentation', 'repeat',
    'condition_id', 'condition_label', 'role', 'file', 'rating', 'position', 'plays', 'listen_s', 'reference_plays',
    'a_id', 'a_label', 'a_file', 'b_id', 'b_label', 'b_file', 'shown_as_a', 'choice', 'choice_id', 'choice_label', 'x_is', 'first', 'answer', 'correct',
    'plays_a', 'plays_b', 'plays_x', 'sequence_plays', 'rating_label', 'trial_s', 'comment', 'attention_check', 'attention_pass', 'group'];
  function toCSV(rows) {
    const keys = [...FIRST_COLS.filter((k) => rows.some((r) => k in r)), ...[...new Set(rows.flatMap(Object.keys))].filter((k) => !FIRST_COLS.includes(k))];
    const q = (v) => { v = v === undefined || v === null ? '' : String(v); return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; };
    return [keys, ...rows.map((r) => keys.map((k) => r[k]))].map((r) => r.map(q).join(',')).join('\r\n') + '\r\n';
  }
  function download() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([toCSV(S.rows)], { type: 'text/csv' }));
    a.download = `${CFG.id}_${S.session.participant_id || S.session.session_id}.csv`.replace(/[^\w.-]+/g, '_');
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  async function finish() {
    engine && engine.pause();
    S.session.finished = new Date().toISOString(); S.session.completed = S.session.screened_out ? 0 : 1; save();
    $('#progress div').style.width = '100%';
    $('#f-title').textContent = S.session.screened_out ? 'Thank you for your time' : 'Thank you!';
    $('#f-text').innerHTML = S.session.screened_out ? '' : prose(CFG.finish || 'That\'s everything. Thank you very much for taking part!');
    const dl = $('#f-download'), retry = $('#f-retry'), msg = $('#f-save-msg'), allowDl = CFG.results.allowDownload !== false;
    dl.onclick = download; retry.onclick = () => finishSave();
    $('#f-code-val').textContent = S.session.session_id;      // lets a participant withdraw later
    $('#f-code-copy').onclick = async () => {
      try { await navigator.clipboard.writeText(S.session.session_id); $('#f-code-copy').textContent = 'Copied'; } catch (e) { }
    };
    show('finish');
    const r = CFG.researcher;
    // where to send people next (Prolific, SONA...): {pid} = participant ID, {code} = participant code
    const nextUrl = String((S.session.screened_out ? CFG.screenOutUrl : CFG.finishUrl) || '').trim();
    const link = nextUrl ? nextUrl.replace(/\{pid\}/g, encodeURIComponent(S.session.participant_id || S.session.session_id)).replace(/\{code\}/g, encodeURIComponent(S.session.session_id)) : '';
    const cont = $('#f-continue'), cmsg = $('#f-continue-msg');
    const offer = (auto) => {
      if (!/^https?:\/\//.test(link)) return;
      cont.href = link; cont.hidden = false;
      if (!auto) return;
      let n = 5; cmsg.hidden = false;
      const tick = () => { cmsg.textContent = `Taking you back in ${n} second${n === 1 ? '' : 's'}… (or press Continue)`; if (n-- <= 0) location.href = link; else setTimeout(tick, 1000); };
      tick();
    };
    if (PREVIEW) {
      msg.innerHTML = '<b>Preview:</b> nothing was saved. You can download the answers to check the results file.' + (link ? ` At the end of the real test, participants are sent to: <code>${esc(link)}</code>` : '');
      dl.hidden = false; return;
    }
    if (!endpoint()) {
      msg.innerHTML = `<b>Please download your answers and send the file to ${esc(r.name || 'the researcher')}${r.email ? ` (<a href="mailto:${esc(r.email)}?subject=${encodeURIComponent(CFG.title + ' results')}">${esc(r.email)}</a>)` : ''}.</b> They are not saved anywhere else.`;
      dl.hidden = false; dl.classList.add('primary'); offer(false); return;
    }
    enqueue({ kind: 'session', session: S.session });
    finishSave();
    async function finishSave() {
      retry.hidden = true; msg.textContent = 'Saving your answers…';
      const ok = await flush();
      if (ok) { msg.innerHTML = link ? '&#10003; Your answers have been saved.' : '&#10003; Your answers have been saved. You can close this page.'; dl.hidden = !allowDl; store.del(KEY()); offer(true); }
      else {
        msg.innerHTML = `<b>Your answers could not be saved just now.</b> Please try again${allowDl ? `, or download them and email the file to ${esc(r.name || 'the researcher')}${r.email ? ` (<a href="mailto:${esc(r.email)}">${esc(r.email)}</a>)` : ''}` : ''}. Your answers are kept in this browser and will be sent next time you open the test.`;
        retry.hidden = false; dl.hidden = !allowDl;
        if (link) { offer(false); cmsg.hidden = false; cmsg.textContent = 'You can still press Continue, but please try saving first.'; }
      }
    }
  }

  /* ================================================================== boot */
  (async function boot() {
    const qs = new URLSearchParams(location.search);
    try {
      if (qs.has('preview')) {
        PREVIEW = store.get('lt-preview');
        if (!PREVIEW || !PREVIEW.config) throw new Error('No preview was found. Open the preview from the Test builder.');
        CFG = PREVIEW.config;
      } else {
        const r = await fetch('config.json', { cache: 'no-cache' });
        if (!r.ok) throw new Error(`config.json could not be loaded (error ${r.status}).`);
        const txt = await r.text();
        try { CFG = JSON.parse(txt); } catch (e) { throw new Error(`config.json is not valid JSON (${e.message}).\n\nThe easiest fix is to make it again in the Test builder and paste the whole thing in.`); }
      }
      const probs = validate(CFG);
      if (probs.length) throw new Error(probs.join('\n'));
      normalise(CFG);
    } catch (e) {
      $('#config-error-msg').innerHTML = prose(e.message);
      show('config-error');
      return;
    }
    initWelcome();
  })();
})();
