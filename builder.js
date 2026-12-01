/* Test builder: makes config.json for the listening test (index.html). */
(() => {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const slug = (s) => String(s || '').toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40);
  const stem = (path) => String(path || '').split('/').pop().replace(/\.[^.]+$/, '');
  const fileName = (path) => String(path || '').split('/').pop();
  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
  };
  const DRAFT = 'lt-builder';
  /** announce something to screen readers without moving focus */
  const say = (msg) => { const el = document.getElementById('sr-live'); if (!el) return; el.textContent = ''; setTimeout(() => { el.textContent = msg; }, 60); };


  /* ================================================================== defaults */
  const SUGGESTED = [
    { id: 'age', label: 'Age range', type: 'select', options: ['18-24', '25-34', '35-44', '45-54', '55-64', '65+', 'Prefer not to say'], required: true },
    { id: 'experience', label: 'How would you describe your listening experience?', type: 'radio', options: ['No particular experience', 'I play an instrument or produce music', 'I work or study in audio'], required: true },
    { id: 'hearing', label: 'Do you have any known hearing problems?', type: 'radio', options: ['No', 'Yes', 'Prefer not to say'], required: true },
    { id: 'headphones', label: 'Which headphones are you using? (make and model, if you know)', type: 'text', required: false },
  ];
  const SUGGESTED_POST = [
    { id: 'confidence', label: 'How confident are you in your answers overall?', type: 'radio', options: ['Very confident', 'Fairly confident', 'Not very confident', 'Not at all confident'], required: false },
    { id: 'noticed', label: 'What differences did you notice, if any?', type: 'textarea', required: false },
    { id: 'comments', label: 'Any other comments about the test?', type: 'textarea', required: false },
  ];
  const CONSENT = 'This listening test is part of a research project at [organisation]. Taking part is voluntary and you can stop at any time by closing this page. Your answers are anonymous: we do not record your name or IP address. The results will be stored securely and used only for this project.\n\nPlease keep the volume at a comfortable level. If you have any questions, contact the researcher using the details below.';
  const blank = () => ({
    version: 1, id: 'my-listening-test', title: 'My listening test',
    intro: 'Thank you for taking part. You will listen to short audio clips and tell us what you hear.',
    researcher: { name: '', email: '', institution: '' }, duration: 'about 15 minutes', askParticipantId: false,
    consent: { enabled: true, text: CONSENT, statements: ['I have read the information above and agree to take part.', 'I am 18 or over.'] },
    questionnaire: clone(SUGGESTED), postQuestionnaire: [],
    headphoneCheck: { enabled: true, required: false }, volumeCheck: { enabled: true, file: '' },
    blockOrder: 'fixed', groups: [], results: { endpoint: '', allowDownload: true },
    finish: "That's everything. Thank you very much for your time!", blocks: [],
  });
  const BLOCK_DEFAULTS = {
    mushra: { title: 'Audio quality', instructions: 'Rate how close each version sounds to the Reference, from 0 (bad) to 100 (excellent: you cannot hear a difference). One of the versions is the Reference itself, hidden, so give at least one version 100.', hiddenReference: true, requireOne100: true, listenFirst: true, randomiseTrials: true, matchLoudness: false, practice: false },
    ab: { title: 'Which do you prefer?', instructions: 'You will hear two versions, A and B. Switch between them as often as you like, then choose the one you prefer.', question: 'Which version do you prefer?', allowNoPreference: false, repeats: 2, listenFirst: true, randomiseTrials: true, matchLoudness: false, practice: false },
    abx: { title: 'Can you hear a difference?', instructions: 'A and B are two different versions. X is the same as one of them. Listen to all three, then say whether X is A or B. If you can\'t tell, make your best guess.', question: 'Is X the same as A or B?', repeats: 10, listenFirst: true, randomiseTrials: true, matchLoudness: false, practice: false },
    acr: { title: 'Quality rating', instructions: 'You will hear a series of short recordings, one at a time. Rate the quality of each one, from Bad to Excellent. There are no right or wrong answers: we are interested in your opinion.', question: 'How would you rate the quality of this recording?', scale: ['Bad', 'Poor', 'Fair', 'Good', 'Excellent'], repeats: 1, allowReplay: true, listenFirst: true, maxDuration: null, randomiseTrials: true, matchLoudness: false, practice: false },
    axb: { title: 'Which one matches?', instructions: 'You will hear three clips in a row: A, then X, then B. Decide whether X sounds the same as A or the same as B.', question: 'Is X the same as A or B?', repeats: 10, gap: 0.5, maxDuration: null, randomiseTrials: true, matchLoudness: false, practice: false },
  };
  const TYPE_NAME = { mushra: 'MUSHRA', ab: 'A/B preference', abx: 'ABX', axb: 'AXB', acr: 'MOS (ACR)' };
  function normalise(c) {
    const d = blank();
    c = Object.assign({}, d, c);
    ['researcher', 'consent', 'headphoneCheck', 'volumeCheck', 'results'].forEach((k) => { c[k] = Object.assign({}, d[k], c[k] || {}); });
    c.questionnaire = Array.isArray(c.questionnaire) ? c.questionnaire : [];
    c.postQuestionnaire = Array.isArray(c.postQuestionnaire) ? c.postQuestionnaire : [];
    if (!['fixed', 'random', 'balanced'].includes(c.blockOrder)) c.blockOrder = c.randomiseBlocks ? 'random' : 'fixed';
    delete c.randomiseBlocks;
    c.groups = Array.isArray(c.groups) ? c.groups.filter((g) => g && g.id) : [];
    c.blocks = (Array.isArray(c.blocks) ? c.blocks : []).map((b) => {
      b = Object.assign({}, BLOCK_DEFAULTS[b.type] || {}, b);
      b.trials = Array.isArray(b.trials) ? b.trials : [];
      if (b.type !== 'mushra') b.trials.forEach((t) => { t.check = Object.assign({ enabled: false }, t.check || {}); });
      if (b.group && !c.groups.some((g) => g.id === b.group)) b.group = '';
      return b;
    });
    return c;
  }

  /* ================================================================== state */
  let cfg = normalise(blank());
  const lib = new Map();      // file name → { name, file, url, duration, sr, bits, ch, peakDb, lufs, generated, status, buffer }
  let saveT = 0;
  function save() {
    clearTimeout(saveT);
    saveT = setTimeout(() => { $('#draft-state').textContent = store.set(DRAFT, cfg) ? 'Draft saved in this browser' : 'Could not save a draft in this browser'; }, 300);
    scheduleOutputs();
  }
  const getP = (o, p) => p.split('.').reduce((a, k) => (a == null ? undefined : a[k]), o);
  function setP(o, p, v) { const ks = p.split('.'), last = ks.pop(); const t = ks.reduce((a, k) => (a[k] == null ? (a[k] = {}) : a[k]), o); t[last] = v; }

  /* ================================================================== GitLab links */
  // Work out the project page from the site address, on GitLab Pages or GitHub Pages
  const GL = (() => {
    const h = location.hostname, m = h.match(/^([^.]+)\.(gitlab|github)\.io$/);
    const proj = location.pathname.split('/').filter(Boolean)[0];
    if (!m || !proj || /\.html$/.test(proj)) return null;
    const [, user, host] = m;
    if (host === 'gitlab') {
      const base = `https://gitlab.com/${user}/${proj}`;
      return { base, guide: `${base}#readme`, audio: `${base}/-/tree/main/audio`, config: `${base}/-/edit/main/config.json`,
        audioLabel: 'open the audio folder', audioHow: 'then <b>+</b> &rarr; <b>Upload file</b>', configHow: 'click <b>Edit</b>, select everything, paste, and click <b>Commit changes</b>' };
    }
    const base = `https://github.com/${user}/${proj}`;
    return { base, guide: `${base}#readme`, audio: `${base}/upload/main/audio`, config: `${base}/edit/main/config.json`,
      audioLabel: 'open the upload page', audioHow: 'drag your files in, then click <b>Commit changes</b>', configHow: 'select everything, paste, and click <b>Commit changes</b>' };
  })();
  if (GL) {
    $('#guide-link').href = GL.guide;
    $('#sheet-guide').href = `${GL.base}#step-2-connect-a-google-sheet`;
    $('#gl-audio').innerHTML = `(<a href="${GL.audio}" target="_blank" rel="noopener">${GL.audioLabel}</a>, ${GL.audioHow})`;
    $('#gl-config').innerHTML = `(<a href="${GL.config}" target="_blank" rel="noopener">open config.json for editing</a> and ${GL.configHow})`;
    $('#publish-steps li:nth-child(2)').innerHTML = `Open <code>config.json</code> in your project ${$('#gl-config').outerHTML}.`;
  } else {
    $('#guide-link').href = 'README.md'; $('#sheet-guide').href = 'README.md';
  }

  /* ================================================================== audio analysis */
  function wavInfo(ab) {
    const v = new DataView(ab);
    if (ab.byteLength < 44 || v.getUint32(0) !== 0x52494646 || v.getUint32(8) !== 0x57415645) return null;
    for (let o = 12; o + 8 <= ab.byteLength;) {
      const id = v.getUint32(o), size = v.getUint32(o + 4, true);
      if (id === 0x666d7420) return { ch: v.getUint16(o + 10, true), sr: v.getUint32(o + 12, true), bits: v.getUint16(o + 22, true) };
      o += 8 + size + (size % 2);
    }
    return null;
  }
  function decodeAt(ab, sr) {
    const oc = new OfflineAudioContext(1, 1, sr);
    return new Promise((res, rej) => { const p = oc.decodeAudioData(ab.slice(0), res, rej); if (p && p.then) p.then(res, rej); });
  }
  /** ITU-R BS.1770-4 integrated loudness (LUFS), K-weighted and gated. Filter design as in pyloudnorm. */
  function lufs(buf) {
    const fs = buf.sampleRate, blk = Math.round(0.4 * fs), hop = Math.round(0.1 * fs);
    if (buf.length < blk) return null;
    const biquad = (type, G, Q, fc) => {
      const A = Math.pow(10, G / 40), w0 = 2 * Math.PI * fc / fs, al = Math.sin(w0) / (2 * Q), c = Math.cos(w0);
      if (type === 'shelf') {
        const s = 2 * Math.sqrt(A) * al;
        return [A * ((A + 1) + (A - 1) * c + s), -2 * A * ((A - 1) + (A + 1) * c), A * ((A + 1) + (A - 1) * c - s), (A + 1) - (A - 1) * c + s, 2 * ((A - 1) - (A + 1) * c), (A + 1) - (A - 1) * c - s];
      }
      return [(1 + c) / 2, -(1 + c), (1 + c) / 2, 1 + al, -2 * c, 1 - al];
    };
    const F = [biquad('shelf', 3.99984385397, 0.7071752369554193, 1681.9744509555319), biquad('hp', 0, 0.5003270373253953, 38.13547087613982)];
    const nb = Math.floor((buf.length - blk) / hop) + 1, z = new Float64Array(nb);
    for (let ch = 0; ch < buf.numberOfChannels; ch++) {
      const x = Float64Array.from(buf.getChannelData(ch));
      for (const [b0, b1, b2, a0, a1, a2] of F) {
        let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
        for (let i = 0; i < x.length; i++) { const y = (b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0; x2 = x1; x1 = x[i]; y2 = y1; y1 = y; x[i] = y; }
      }
      const cs = new Float64Array(x.length + 1); for (let i = 0; i < x.length; i++) cs[i + 1] = cs[i] + x[i] * x[i];
      for (let j = 0; j < nb; j++) z[j] += (cs[j * hop + blk] - cs[j * hop]) / blk;
    }
    const L = (v) => -0.691 + 10 * Math.log10(v);
    const g1 = Array.from(z).filter((v) => v > 0 && L(v) > -70); if (!g1.length) return null;
    const rel = L(g1.reduce((a, b) => a + b, 0) / g1.length) - 10;
    const g2 = g1.filter((v) => L(v) > rel); if (!g2.length) return null;
    return L(g2.reduce((a, b) => a + b, 0) / g2.length);
  }
  async function analyse(e) {
    try {
      const ab = await e.file.arrayBuffer(), info = wavInfo(ab);
      const buf = await decodeAt(ab, (info && info.sr) || 48000);
      let pk = 0; for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > pk) pk = a; } }
      Object.assign(e, { buffer: buf, duration: buf.duration, sr: info ? info.sr : null, bits: info ? info.bits : null, ch: info ? info.ch : buf.numberOfChannels, peakDb: 20 * Math.log10(pk || 1e-9), lufs: lufs(buf), status: e.generated ? 'generated' : 'ok' });
    } catch (err) { console.error(err); e.status = 'error'; e.error = 'This browser could not decode the file'; }
    renderLib(); scheduleOutputs();
  }
  function addFiles(files) {
    for (const f of files) {
      if (!/\.(wav|flac|mp3|ogg|opus|m4a|aac|aiff?)$/i.test(f.name)) continue;
      const old = lib.get(f.name); if (old && old.url) URL.revokeObjectURL(old.url);
      const e = { name: f.name, file: f, url: URL.createObjectURL(f), status: 'analysing', generated: !!f._generated };
      lib.set(f.name, e); analyse(e);
    }
    renderLib(); render();
    const n = [...files].filter((f) => /\.(wav|flac|mp3|ogg|opus|m4a|aac|aiff?)$/i.test(f.name)).length;
    say(n ? `Added ${n} audio file${n > 1 ? 's' : ''}. They are listed in step 1.` : 'Those files are not audio files.');
  }
  $('#add-files').addEventListener('change', (ev) => { addFiles(ev.target.files); ev.target.value = ''; });
  const drop = $('#drop');
  drop.addEventListener('dragover', (ev) => { ev.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (ev) => { ev.preventDefault(); drop.classList.remove('over'); addFiles(ev.dataTransfer.files); });

  /* ------------------------------------------------------------------ anchors (ITU-R BS.1534-3) */
  function encodeWav(buf, bits = 16) {
    const ch = buf.numberOfChannels, n = buf.length, d = [...Array(ch)].map((_, c) => buf.getChannelData(c)), B = bits / 8;
    const v = new DataView(new ArrayBuffer(44 + n * ch * B)), s = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
    s(0, 'RIFF'); v.setUint32(4, 36 + n * ch * B, true); s(8, 'WAVE'); s(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true);
    v.setUint16(22, ch, true); v.setUint32(24, buf.sampleRate, true); v.setUint32(28, buf.sampleRate * ch * B, true); v.setUint16(32, ch * B, true); v.setUint16(34, bits, true);
    s(36, 'data'); v.setUint32(40, n * ch * B, true);
    let o = 44;
    for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) {
      const x = Math.max(-1, Math.min(1, d[c][i]));
      if (B === 2) { v.setInt16(o, Math.round(x * 32767), true); o += 2; }
      else { const q = Math.round(x * 8388607); v.setUint8(o, q & 255); v.setUint8(o + 1, (q >> 8) & 255); v.setUint8(o + 2, (q >> 16) & 255); o += 3; }
    }
    return new Blob([v], { type: 'audio/wav' });
  }
  async function lowpass(buf, fc) {
    // 8th-order Butterworth: four cascaded 2nd-order sections
    const oc = new OfflineAudioContext(buf.numberOfChannels, buf.length, buf.sampleRate), s = oc.createBufferSource(); s.buffer = buf;
    let node = s;
    // (Web Audio's low-pass Q is in dB, so convert the linear Butterworth Q values)
    for (const Q of [0.5098, 0.6013, 0.9000, 2.5629]) { const f = oc.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = fc; f.Q.value = 20 * Math.log10(Q); node.connect(f); node = f; }
    node.connect(oc.destination); s.start();
    return oc.startRendering();
  }
  async function makeAnchors(b, t, quiet = false) {
    const tr = cfg.blocks[b].trials[t], ref = lib.get(fileName(tr.reference));
    if (!ref || !ref.buffer) { if (!quiet) alert('Add the reference file to the Audio files list first, so the builder can make anchors from it.'); return; }
    const base = splitName(ref.name).item, made = [];   // piano_ref.wav -> piano_anchor-3k5.wav, piano_anchor-7k.wav
    for (const [fc, tag, role, label] of [[3500, '3k5', 'anchor_low', ANCHOR_LABEL.anchor_low], [7000, '7k', 'anchor_mid', ANCHOR_LABEL.anchor_mid]]) {
      const name = `${base}_anchor-${tag}.wav`;
      if (!lib.has(name)) {
        const out = await lowpass(ref.buffer, fc), blob = encodeWav(out), f = new File([blob], name, { type: 'audio/wav' });
        f._generated = true; made.push(f);
      }
      if (!tr.conditions.some((c) => fileName(c.file) === name)) tr.conditions.push({ id: uniqueId(tr.conditions, `anchor_${tag}`), file: `audio/${name}`, label, role });
    }
    if (made.length) { addFiles(made); say(`Made ${made.length} anchor file${made.length > 1 ? 's' : ''}. Download them with "Download the generated files" in step 1.`); }
    if (!quiet) { save(); render(); }
  }
  // a minimal ZIP writer (no compression) for downloading generated files
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = (u) => { let c = 0xffffffff; for (let i = 0; i < u.length; i++) c = CRC[(c ^ u[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  async function zip(files) {
    const parts = [], central = []; let off = 0;
    for (const f of files) {
      const data = new Uint8Array(await f.arrayBuffer()), name = new TextEncoder().encode('audio/' + f.name), crc = crc32(data);
      const h = new DataView(new ArrayBuffer(30)); h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true);
      parts.push(h.buffer, name, data);
      const c = new DataView(new ArrayBuffer(46)); c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, name.length, true); c.setUint32(42, off, true);
      central.push(c.buffer, name); off += 30 + name.length + data.length;
    }
    const csize = central.reduce((a, p) => a + p.byteLength, 0), e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, csize, true); e.setUint32(16, off, true);
    return new Blob([...parts, ...central, e.buffer], { type: 'application/zip' });
  }
  function saveBlob(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); }
  /* ------------------------------------------------------------------ prepare my audio */
  const stemOf = (n) => n.replace(/\.[^.]+$/, '');
  /** what each file should be as long as: the first file of each trial that uses it */
  function targetLengths() {
    const t = new Map(), dur = (p) => { const e = lib.get(fileName(p)); return e && e.duration; };
    cfg.blocks.forEach((b) => b.trials.forEach((tr) => {
      const files = b.type === 'mushra' ? [tr.reference, ...tr.conditions.map((c) => c.file)] : b.type === 'acr' ? [] : [tr.a.file, tr.b.file];
      const d = files[0] && dur(files[0]); if (!d) return;
      files.slice(1).forEach((f) => { if (f && !t.has(fileName(f))) t.set(fileName(f), d); });
    }));
    return t;
  }
  function prepProblems() {
    const es = [...lib.values()].filter((e) => e.buffer), out = [];
    const rates = new Set(es.map((e) => e.sr || e.buffer.sampleRate)); if (rates.size > 1) out.push(`${rates.size} different sample rates`);
    const tl = targetLengths(); let n = 0; tl.forEach((d, nm) => { const e = lib.get(nm); if (e && e.duration && Math.abs(e.duration - d) > 0.005) n++; });
    if (n) out.push(`${n} file${n > 1 ? 's' : ''} a different length from the rest of the trial`);
    const nw = es.filter((e) => !/\.wav$/i.test(e.name)).length; if (nw) out.push(`${nw} file${nw > 1 ? 's' : ''} that aren't WAV`);
    return out;
  }
  function updatePrep() {
    const es = [...lib.values()].filter((e) => e.buffer);
    $('#prep').hidden = !es.length; if (!es.length) return;
    const p = prepProblems();
    $('#prep-why').innerHTML = p.length ? `<span class="warn-txt">Found ${list(p)}.</span> Preparing your audio fixes this.` : 'Your files already look consistent. You can still use this to change the loudness or format.';
    const rates = {}; es.forEach((e) => { const r = e.sr || e.buffer.sampleRate; rates[r] = (rates[r] || 0) + 1; });
    const common = +Object.keys(rates).sort((a, b) => rates[b] - rates[a])[0];
    const sel = $('#prep-sr-val'); if (!sel.dataset.touched && [44100, 48000].includes(common)) sel.value = String(common);
  }
  const list = (a) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
  $('#prep-sr-val').addEventListener('change', (e) => { e.target.dataset.touched = 1; });
  async function resample(buf, sr) {
    const oc = new OfflineAudioContext(buf.numberOfChannels, Math.max(1, Math.round(buf.duration * sr)), sr), s = oc.createBufferSource();
    s.buffer = buf; s.connect(oc.destination); s.start(); return oc.startRendering();
  }
  function fitLength(buf, n) {
    const out = new AudioBuffer({ numberOfChannels: buf.numberOfChannels, length: n, sampleRate: buf.sampleRate }), fade = Math.min(n, Math.round(0.01 * buf.sampleRate));
    for (let c = 0; c < buf.numberOfChannels; c++) {
      const src = buf.getChannelData(c), dst = out.getChannelData(c); dst.set(src.subarray(0, Math.min(n, src.length)));
      if (src.length > n) for (let i = 0; i < fade; i++) dst[n - 1 - i] *= i / fade;   // cut: fade out over 10 ms, so there's no click
    }
    return out;
  }
  function scaled(buf, g) {
    const out = new AudioBuffer({ numberOfChannels: buf.numberOfChannels, length: buf.length, sampleRate: buf.sampleRate });
    for (let c = 0; c < buf.numberOfChannels; c++) { const s = buf.getChannelData(c), d = out.getChannelData(c); for (let i = 0; i < s.length; i++) d[i] = s[i] * g; }
    return out;
  }
  const peakOf = (buf) => { let pk = 0; for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > pk) pk = a; } } return pk; };
  $('#prep-go').addEventListener('click', async () => {
    const btn = $('#prep-go'), out = $('#prep-out'), es = [...lib.values()].filter((e) => e.buffer && !e.generated);
    const sr = $('#prep-sr').checked ? +$('#prep-sr-val').value : null, doLen = $('#prep-len').checked;
    const target = $('#prep-lufs').checked ? +$('#prep-lufs-val').value : null, bits = $('#prep-24').checked ? 24 : 16;
    btn.disabled = true; out.textContent = 'Preparing… this can take a little while for long files.';
    try {
      const tl = targetLengths(), files = [], report = [], renamed = new Map();
      for (const e of es) {
        let buf = e.buffer; const did = [];
        if (sr && buf.sampleRate !== sr) { buf = await resample(buf, sr); did.push(`${e.buffer.sampleRate / 1000} → ${sr / 1000} kHz`); }
        const d = doLen && tl.get(e.name);
        if (d) { const n = Math.round(d * buf.sampleRate); if (Math.abs(n - buf.length) > 1) { did.push(`${buf.length > n ? 'cut' : 'padded'} to ${d.toFixed(2)} s`); buf = fitLength(buf, n); } }
        if (target != null) {
          const L = lufs(buf);
          if (L != null) {
            let g = target - L; const pk = peakOf(buf), room = -1 - 20 * Math.log10(pk || 1e-9);
            if (g > room) { did.push(`loudness ${L.toFixed(1)} → ${(L + room).toFixed(1)} LUFS (turned up only as far as −1 dBFS peak)`); g = room; }
            else if (Math.abs(g) > 0.05) did.push(`loudness ${L.toFixed(1)} → ${target} LUFS`);
            if (Math.abs(g) > 0.05) buf = scaled(buf, Math.pow(10, g / 20));
          }
        }
        const name = `${stemOf(e.name)}.wav`; if (name !== e.name) { renamed.set(e.name, name); did.push('converted to WAV'); }
        const f = new File([encodeWav(buf, bits)], name, { type: 'audio/wav' });
        files.push(f); report.push([name, did]);
      }
      saveBlob(await zip(files), 'prepared-audio.zip');
      // use the prepared files in the builder from now on, and follow any renamed files in the test
      renamed.forEach((nw, old) => { const e = lib.get(old); if (e && e.url) URL.revokeObjectURL(e.url); lib.delete(old); });
      if (renamed.size) {
        const walk = (o) => { if (Array.isArray(o)) o.forEach((x, i) => { if (typeof x === 'string') { const m = renamed.get(fileName(x)); if (m && x.startsWith('audio/')) o[i] = `audio/${m}`; } else walk(x); });
          else if (o && typeof o === 'object') Object.keys(o).forEach((k) => { const x = o[k]; if (typeof x === 'string') { const m = renamed.get(fileName(x)); if (m && x.startsWith('audio/')) o[k] = `audio/${m}`; } else walk(x); }); };
        walk(cfg); save();
      }
      files.forEach((f) => { const old = lib.get(f.name); if (old && old.url) URL.revokeObjectURL(old.url); const e = { name: f.name, file: f, url: URL.createObjectURL(f), status: 'analysing', generated: false }; lib.set(f.name, e); analyse(e); });
      render();
      const changed = report.filter(([, d]) => d.length);
      out.innerHTML = `<p class="ok-txt">&#10003; Downloaded <b>prepared-audio.zip</b> with ${files.length} file${files.length > 1 ? 's' : ''}. Upload them to your project's <code>audio</code> folder, replacing the old ones.</p>` +
        (renamed.size ? `<p>${renamed.size} file${renamed.size > 1 ? 's are' : ' is'} now WAV, and the test has been updated to use the new name${renamed.size > 1 ? 's' : ''}: copy the settings again in step 6.</p>` : '') +
        (changed.length ? `<ul>${changed.map(([n, d]) => `<li><code>${esc(n)}</code>: ${esc(d.join('; '))}</li>`).join('')}</ul>` : '<p class="muted">Nothing needed changing apart from the format.</p>');
    } catch (err) { console.error(err); out.innerHTML = `<span class="bad">Something went wrong: ${esc(err.message)}</span>`; }
    btn.disabled = false;
  });

  /* ------------------------------------------------------------------ how many participants */
  const PLAN = {
    abx: { a: ['How often is someone who can hear it right? (%)', 75, 55, 99, 1], b: null },
    ab: { a: ['What share of people do you expect to prefer one version? (%)', 65, 52, 95, 1], b: null },
    mushra: { a: ['Smallest difference that matters (points)', 10, 1, 50, 1], b: ['How much listeners differ (SD of the differences, points)', 15, 1, 50, 1] },
    mos: { a: ['Smallest difference that matters (scale points)', 0.5, 0.1, 3, 0.1], b: ['How much listeners differ (SD of the differences)', 0.8, 0.1, 3, 0.1] },
  };
  function planInputs() {
    const k = $('#pl-kind').value, P = PLAN[k], inp = (id, [label, v, min, max, step]) => `<label class="field">${label}<input type="number" id="${id}" value="${v}" min="${min}" max="${max}" step="${step}"></label>`;
    $('#pl-inputs').innerHTML = inp('pl-a', P.a) + (P.b ? inp('pl-b', P.b) : '');
    planOut();
  }
  function planOut() {
    const S = window.ListenLabStats, k = $('#pl-kind').value, a = +$('#pl-a').value, b = $('#pl-b') ? +$('#pl-b').value : 0, out = $('#pl-out');
    if (!S || !(a > 0)) { out.textContent = ''; return; }
    if (k === 'abx') {
      const p = a / 100; if (p <= 0.5 || p >= 1) { out.textContent = 'Enter a number between 51 and 99.'; return; }
      const n = S.trialsFor(p), rep = (cfg.blocks.find((x) => x.type === 'abx' || x.type === 'axb') || {}).repeats;
      out.innerHTML = `Each listener needs about <b>${n} trials</b> to show they can hear it. ` +
        `<span class="muted">With fewer, someone who is right ${a}% of the time will often look like they are guessing.</span>` +
        (rep ? ` Your ABX/AXB part has ${rep} repeat${rep > 1 ? 's' : ''} of each pair, which finds them ${Math.round(100 * S.powerGE(rep, p))}% of the time.` : '') +
        ' <span class="muted">For the group as a whole, 15–20 listeners is typical.</span>';
    } else if (k === 'ab') {
      const p = a / 100; if (p <= 0.5 || p >= 1) { out.textContent = 'Enter a number between 51 and 95.'; return; }
      out.innerHTML = `You need about <b>${S.listenersForPreference(p)} participants</b>, each answering once.`;
    } else {
      if (!(b > 0)) { out.textContent = ''; return; }
      const n = S.pairedN(a, b), w = Math.max(6, Math.ceil(n * 1.15));
      out.innerHTML = `You need about <b>${w} listeners</b>. <span class="muted">(${n} for a paired t-test; the analysis uses the Wilcoxon test, which needs about 15% more.)</span>`;
    }
  }
  $('#pl-kind').addEventListener('change', planInputs);
  $('#pl-inputs').addEventListener('input', planOut);
  planInputs();

  $('#download-generated').addEventListener('click', async () => {
    const files = [...lib.values()].filter((e) => e.generated).map((e) => e.file);
    if (files.length) saveBlob(await zip(files), 'generated-audio.zip');
  });

  /* ================================================================== rendering */
  const libNames = () => {
    const names = new Set(lib.keys());
    const refd = referencedFiles(); refd.forEach((p) => names.add(fileName(p)));
    return [...names].sort((a, b) => a.localeCompare(b));
  };
  function referencedFiles(c = cfg) {
    const out = new Set();
    if (c.volumeCheck && c.volumeCheck.file) out.add(c.volumeCheck.file);
    (c.blocks || []).forEach((b) => (b.trials || []).forEach((t) => {
      if (b.type === 'mushra') { if (t.reference) out.add(t.reference); t.conditions.forEach((c) => c.file && out.add(c.file)); }
      else if (b.type === 'acr') { if (t.file) out.add(t.file); }
      else ['a', 'b'].forEach((s) => t[s] && t[s].file && out.add(t[s].file));
    }));
    return out;
  }
  const fmtDur = (s) => (s == null ? '' : s.toFixed(2) + ' s');
  function renderLib() {
    const names = libNames(), used = new Set([...referencedFiles()].map(fileName));
    if (!names.length) { $('#lib').innerHTML = '<p class="muted small">No files yet.</p>'; $('#gen-actions').hidden = true; $('#prep').hidden = true; return; }
    $('#lib').innerHTML = `<div class="table-wrap"><table class="lib"><caption class="sr-only">Your audio files</caption><thead><tr><th>File</th><th>Length</th><th>Rate</th><th>Bits</th><th>Ch</th><th>Peak</th><th>Loudness</th><th></th><th></th></tr></thead><tbody>${names.map((n) => {
      const e = lib.get(n);
      if (!e) return `<tr class="missing"><td><code>${esc(n)}</code></td><td colspan="6" class="muted">In config.json but not added here, so it can't be checked or previewed.</td><td>${used.has(n) ? '<span class="tag">used</span>' : ''}</td><td></td></tr>`;
      const st = e.status === 'analysing' ? '<span class="muted">checking…</span>' : e.status === 'error' ? `<span class="bad">${esc(e.error)}</span>` : '';
      return `<tr><td><code>${esc(n)}</code> ${e.generated ? '<span class="tag gen">generated</span>' : ''}</td>
        <td>${fmtDur(e.duration)}</td><td>${e.sr ? (e.sr / 1000) + ' kHz' : e.duration != null ? '?' : ''}</td><td>${e.bits || ''}</td><td>${e.ch || ''}</td>
        <td class="${e.peakDb > -0.1 ? 'warn-txt' : ''}">${e.peakDb != null ? e.peakDb.toFixed(1) + ' dBFS' : ''}</td><td>${e.lufs != null ? e.lufs.toFixed(1) + ' LUFS' : st}</td>
        <td>${used.has(n) ? '<span class="tag">used</span>' : ''}</td>
        <td><button class="small-btn" data-act="play" data-name="${esc(n)}" title="Listen" aria-label="Listen to ${esc(n)}">&#9654;</button> <button class="small-btn" data-act="removeFile" data-name="${esc(n)}" title="Remove from this list" aria-label="Remove ${esc(n)} from the list">&times;</button></td></tr>`;
    }).join('')}</tbody></table></div>`;
    $('#gen-actions').hidden = ![...lib.values()].some((e) => e.generated);
    updatePrep();
  }
  const fileOpts = (blankLabel = 'Choose a file…') => `<option value="">${blankLabel}</option>` + libNames().map((n) => `<option value="audio/${esc(n)}">${esc(n)}</option>`).join('');

  function renderQuestions() { renderQuestionList('questionnaire', '#questions'); renderQuestionList('postQuestionnaire', '#post-questions'); }
  function renderQuestionList(L, host) {
    $(host).innerHTML = cfg[L].map((q, i) => `
      <div class="q-row">
        <div class="q-main">
          <label class="field">Question ${i + 1}<input data-path="${L}.${i}.label"></label>
          <div class="q-opts">
            <label class="field">Answer type<select data-path="${L}.${i}.type" data-rerender>
              <option value="text">Short text</option><option value="textarea">Long text</option><option value="number">Number</option>
              <option value="select">Drop-down list</option><option value="radio">Pick one</option><option value="checkbox">Tick any</option></select></label>
            <label class="field">Column name <span class="muted">(results: q_${L === 'postQuestionnaire' ? 'post_' : ''}…)</span><input data-path="${L}.${i}.id" data-kind="slug"></label>
            <label class="check"><input type="checkbox" data-path="${L}.${i}.required" data-kind="bool"> Required</label>
          </div>
          ${['select', 'radio', 'checkbox'].includes(q.type) ? `<label class="field">Choices <span class="muted">(one per line)</span><textarea data-path="${L}.${i}.options" data-kind="lines" rows="3"></textarea></label>` : ''}
        </div>
        <div class="row-tools"><button class="small-btn" data-act="qUp" data-list="${L}" data-i="${i}" title="Move up" aria-label="Move question ${i + 1} up">&uarr;</button><button class="small-btn" data-act="qDel" data-list="${L}" data-i="${i}" title="Remove" aria-label="Remove question ${i + 1}">&times;</button></div>
      </div>`).join('') || '<p class="muted small">No questions.</p>';
  }

  function trialHTML(b, bi, t, ti) {
    const P = `blocks.${bi}.trials.${ti}`;
    const head = `<div class="trial-top"><b>Trial ${ti + 1}</b><input class="title-in" data-path="${P}.title" placeholder="Title shown to participants (optional)" aria-label="Trial ${ti + 1} title, shown to participants (optional)">
      <button class="small-btn" data-act="tDel" data-b="${bi}" data-t="${ti}" title="Remove this trial" aria-label="Remove trial ${ti + 1}">&times;</button></div>`;
    if (b.type === 'mushra') {
      const refName = fileName(t.reference);
      const rows = libNames().filter((n) => n !== refName).map((n) => {
        const k = t.conditions.findIndex((c) => fileName(c.file) === n), on = k >= 0;
        return `<div class="cond${on ? ' on' : ''}"><label class="check"><input type="checkbox" data-act="cond" data-b="${bi}" data-t="${ti}" data-name="${esc(n)}"${on ? ' checked' : ''}> <code>${esc(n)}</code></label>
          ${on ? `<input data-path="${P}.conditions.${k}.label" placeholder="Label (for your results)" aria-label="Label for ${esc(n)}"><select data-path="${P}.conditions.${k}.role" aria-label="Role of ${esc(n)}">
            <option value="condition">Condition</option><option value="anchor_low">Low anchor</option><option value="anchor_mid">Mid anchor</option><option value="anchor">Other anchor</option></select>` : ''}</div>`;
      }).join('');
      return `<div class="trial">${head}
        <label class="field">Reference<select data-path="${P}.reference" data-kind="file" data-rerender aria-label="Trial ${ti + 1} reference">${fileOpts()}</select></label>
        <div class="field">Versions to rate <span class="muted">(tick each file; ${b.hiddenReference ? 'a hidden reference is added automatically' : 'no hidden reference'})</span>
          <div class="conds">${rows || '<p class="muted small">Add files in step 1 first.</p>'}</div></div>
        <div class="actions"><button class="small-btn" data-act="anchors" data-b="${bi}" data-t="${ti}">Make ITU anchors from the reference (3.5 kHz and 7 kHz low-pass)</button></div>
        ${t.conditions.length ? `<p class="muted small">${t.conditions.length + (b.hiddenReference ? 1 : 0)} versions on screen (BS.1534 suggests no more than 12).</p>` : ''}
        ${gainNote(b, t)}</div>`;
    }
    const ck = t.check || {};
    const checkUI = `<div class="check-row"><label class="check"><input type="checkbox" data-path="${P}.check.enabled" data-kind="bool" data-rerender> Attention check</label>
      ${!ck.enabled ? '<span class="muted small">(optional: a trial with an obvious answer, to spot people who aren\'t really listening)</span>'
        : b.type === 'ab' ? `<label class="inline">The right answer is <select data-path="${P}.check.answer" aria-label="Trial ${ti + 1} attention check: right answer"><option value="a">Version 1</option><option value="b">Version 2</option></select></label>`
        : b.type === 'acr' ? `<label class="inline">Right if the rating is from <input type="number" min="1" max="${(b.scale || []).length || 5}" data-path="${P}.check.min" data-kind="number" aria-label="Clip ${ti + 1} attention check: lowest right rating"></label>
          <label class="inline">to <input type="number" min="1" max="${(b.scale || []).length || 5}" data-path="${P}.check.max" data-kind="number" aria-label="Clip ${ti + 1} attention check: highest right rating"></label> <span class="muted small">(1 = ${esc((b.scale || [])[0] || 'worst')})</span>`
        : '<span class="muted small">Right if they answer correctly. Use two clearly different files.</span>'}</div>`;
    if (b.type === 'acr') {
      return `<div class="trial acr-trial"><b>${ti + 1}</b>
        <label class="field">File<select data-path="${P}.file" data-kind="file" data-acr data-rerender aria-label="Clip ${ti + 1} file">${fileOpts()}</select></label>
        <label class="field">Condition <span class="muted">(clips with the same condition are averaged together)</span><input data-path="${P}.condition_label" placeholder="e.g. Codec A, 16 kbit/s" aria-label="Clip ${ti + 1} condition"></label>
        <button class="small-btn" data-act="tDel" data-b="${bi}" data-t="${ti}" title="Remove this clip" aria-label="Remove clip ${ti + 1}">&times;</button>${checkUI}${gainNote(b, t)}</div>`;
    }
    const side = (s, name) => `<div class="side"><label class="field">${name}<select data-path="${P}.${s}.file" data-kind="file" data-side="${s}" data-rerender aria-label="Trial ${ti + 1}, ${name}">${fileOpts()}</select></label>
      <label class="field">Label <span class="muted">(for your results)</span><input data-path="${P}.${s}.label"></label></div>`;
    return `<div class="trial">${head}<div class="grid2">${side('a', b.type === 'ab' ? 'Version 1' : 'Stimulus A')}${side('b', b.type === 'ab' ? 'Version 2' : 'Stimulus B')}</div>
      <p class="muted small">${b.type === 'ab' ? 'Which one is shown as "A" is swapped at random (and balanced across repeats).' : b.type === 'abx' ? 'X is A in half of the repeats and B in the other half, in random order.' : 'X matches the first clip in half the repeats; the order of the two references is also swapped and balanced.'}</p>${checkUI}${gainNote(b, t)}</div>`;
  }
  function gainNote(b, t) {
    if (!b.matchLoudness) return '';
    const g = trialGains(b, t);
    return g.length ? `<p class="small gain-note">Loudness matching: ${g.map(([n, d]) => `<code>${esc(n)}</code> ${d == null ? '<span class="warn-txt">not measured (add the file in step 1)</span>' : `${d >= 0 ? '+' : ''}${d.toFixed(1)} dB`}`).join(' · ')}</p>` : '';
  }
  function blockHTML(b, i) {
    const P = `blocks.${i}`, ty = b.type;
    const opt = (k, label, help = '') => `<label class="check"><input type="checkbox" data-path="${P}.${k}" data-kind="bool"${k === 'hiddenReference' ? ' data-rerender' : ''}${k === 'matchLoudness' ? ' data-rerender' : ''}> ${label}${help ? ` <span class="muted">${help}</span>` : ''}</label>`;
    let opts = '';
    if (ty === 'mushra') opts = opt('hiddenReference', 'Add a hidden reference', '(standard in MUSHRA)') + opt('requireOne100', 'Require at least one rating of 100') + opt('listenFirst', 'A slider unlocks only after its version has been played');
    else if (ty === 'acr') {
      opts = `<div class="grid3"><label class="field">Question<input data-path="${P}.question"></label>
        <label class="field">Repeats of each clip<input type="number" min="1" max="10" data-path="${P}.repeats" data-kind="number"></label>
        <label class="field">Play only the first … seconds <span class="muted">(blank = all)</span><input type="number" step="0.5" min="0.5" data-path="${P}.maxDuration" data-kind="number"></label></div>
        <label class="field">Rating scale <span class="muted">(one per line, from worst to best; scored 1, 2, 3…)</span><textarea data-path="${P}.scale" data-kind="lines" rows="5"></textarea></label>`;
      opts += opt('allowReplay', 'Let people play each clip more than once', '(ITU-T P.800 plays each clip once; most online tests allow replays)') + opt('listenFirst', 'The rating unlocks only after the whole clip has played');
    } else {
      opts = `<div class="grid3"><label class="field">Question<input data-path="${P}.question"></label>
        <label class="field">Repeats of each trial<input type="number" min="1" max="50" data-path="${P}.repeats" data-kind="number"></label>
        ${ty === 'axb' ? `<label class="field">Gap between clips (s)<input type="number" step="0.1" min="0" data-path="${P}.gap" data-kind="number"></label>
        <label class="field">Play only the first … seconds <span class="muted">(blank = all)</span><input type="number" step="0.5" min="0.5" data-path="${P}.maxDuration" data-kind="number"></label>` : ''}</div>`;
      if (ty === 'ab') opts += opt('allowNoPreference', 'Allow a "No preference" answer');
      if (ty !== 'axb') opts += opt('listenFirst', 'Every version must be played before answering');
      if (ty !== 'ab') opts += `<p class="muted small">With 10 repeats, a listener needs 9 or more correct for p &lt; 0.05 (one-sided binomial). More repeats give more power.</p>`;
    }
    opts += opt('randomiseTrials', ty === 'acr' ? 'Shuffle the order of the clips' : 'Shuffle the order of trials') +
      opt('matchLoudness', ty === 'acr' ? 'Match the loudness of all the clips' : 'Match loudness within each trial', ty === 'acr' ? '(BS.1770: every clip is played at the median loudness of the clips in this part)' : '(BS.1770: a gain is applied at playback so every version is as loud as the first. Usually right unless loudness is part of what you are testing)') +
      opt('practice', 'This is a practice part', '(results are marked practice=1 and left out of the analysis)');
    return `<div class="block" data-type="${ty}">
      <div class="block-top"><span class="badge type-${ty}">${TYPE_NAME[ty]}</span><input class="title-in" data-path="${P}.title" placeholder="Part title" aria-label="Part ${i + 1} title">
        <div class="row-tools"><button class="small-btn" data-act="bUp" data-i="${i}" title="Move up" aria-label="Move part ${i + 1} up">&uarr;</button><button class="small-btn" data-act="bDel" data-i="${i}" title="Remove this part" aria-label="Remove part ${i + 1}">&times;</button></div></div>
      <label class="field">Instructions <span class="muted">(shown before this part starts)</span><textarea data-path="${P}.instructions" rows="3"></textarea></label>
      ${cfg.groups.length ? `<label class="field">Who does this part<select data-path="${P}.group" aria-label="Part ${i + 1}: who does this part"><option value="">Everyone</option>${cfg.groups.map((g, gi) => `<option value="${esc(g.id)}">Only ${esc(g.name || `Group ${gi + 1}`)}</option>`).join('')}</select></label>` : ''}
      <div class="opts">${opts}</div>
      <div class="trials">${b.trials.map((t, ti) => trialHTML(b, i, t, ti)).join('')}</div>
      <div class="actions"><button data-act="addTrial" data-b="${i}">+ Add ${ty === 'acr' ? 'a clip' : 'a trial'}</button>
        <button data-act="fromNames" data-b="${i}" title="Name files like piano_ref.wav, piano_codecA.wav">Fill in from file names</button>
        ${ty === 'mushra' ? `<button data-act="anchorsAll" data-b="${i}">Make ITU anchors for every trial</button>` : ''}
        <span class="muted small">${ty === 'mushra' ? 'One trial per reference clip.' : ty === 'acr' ? 'One row per clip; each is rated "Repeats" times.' : 'One trial per pair of files; each is played "Repeats" times.'}</span></div>
      <p class="muted small names-help">File names like <code>piano_ref.wav</code>, <code>piano_codecA.wav</code>, <code>drums_ref.wav</code>, <code>drums_codecA.wav</code>
        make trials automatically: the part before the first <code>_</code> is the clip, the part after is the version, and <code>ref</code> marks the reference.</p>
    </div>`;
  }
  function renderBlocks() { $('#blocks').innerHTML = cfg.blocks.map(blockHTML).join('') || '<p class="muted small">No parts yet: add one below.</p>'; renderGroups(); }
  function renderGroups() {
    const used = (g) => cfg.blocks.filter((b) => b.group === g.id).length;
    $('#groups').innerHTML = cfg.groups.map((g, gi) => `<div class="group-row"><label class="field">Group ${gi + 1} name<input data-path="groups.${gi}.name" data-rerender></label>
      <span class="muted small">${used(g) ? `${used(g)} part${used(g) > 1 ? 's' : ''} only for this group` : 'No parts yet: choose this group under "Who does this part" above'}</span>
      <button class="small-btn" data-act="gDel" data-i="${gi}" aria-label="Remove group ${gi + 1}">&times;</button></div>`).join('');
  }

  function fill(root = document) {
    $$('[data-path]', root).forEach((el) => {
      const v = getP(cfg, el.dataset.path), k = el.dataset.kind;
      if (k === 'bool') el.checked = !!v;
      else if (k === 'lines') el.value = (v || []).join('\n');
      else if (el.tagName === 'SELECT') {
        if (v && ![...el.options].some((o) => o.value === v)) el.insertAdjacentHTML('beforeend', `<option value="${esc(v)}">${esc(fileName(v))}</option>`);
        el.value = v ?? '';
      } else el.value = v ?? '';
    });
  }
  function render() {
    $('#vol-file').innerHTML = fileOpts('Steady pink noise (no file)');
    renderLib(); renderQuestions(); renderBlocks(); fill(); scheduleOutputs();
  }

  /* ================================================================== editing */
  function uniqueId(list, base) { let id = slug(base) || 'c', k = 2; const ids = new Set(list.map((c) => c.id)); const b0 = id; while (ids.has(id)) id = `${b0}_${k++}`; return id; }
  document.addEventListener('input', onEdit);
  document.addEventListener('change', onEdit);
  function onEdit(ev) {
    const el = ev.target; if (!el.dataset || !el.dataset.path) return;
    if (ev.type === 'input' && (el.tagName === 'SELECT' || el.type === 'checkbox')) return;
    const k = el.dataset.kind; let v;
    if (k === 'bool') v = el.checked;
    else if (k === 'lines') v = el.value.split('\n').map((s) => s.trim()).filter(Boolean);
    else if (k === 'number') v = el.value === '' ? null : +el.value;
    else if (k === 'slug') { v = el.value.toLowerCase().replace(/[^a-z0-9_-]+/g, '-'); if (ev.type === 'change') el.value = v; }
    else v = el.value;
    setP(cfg, el.dataset.path, v);
    if (el.dataset.side && ev.type === 'change') {         // a pair file was chosen: set its id and a default label
      const o = getP(cfg, el.dataset.path.replace(/\.file$/, ''));
      o.id = slug(stem(v)) || el.dataset.side;
      if (!o.label || o._auto) { o.label = stem(v); o._auto = true; }
    }
    if ('acr' in el.dataset && ev.type === 'change') {          // a MOS clip was chosen: suggest its condition from the file name
      const t = getP(cfg, el.dataset.path.replace(/\.file$/, ''));
      if (v && !t.condition_label) { const { version } = splitName(fileName(v)); t.condition_label = REF.test(version) ? 'Reference' : version; }
    }
    if (/\.label$/.test(el.dataset.path) && ev.type === 'input') { const o = getP(cfg, el.dataset.path.replace(/\.label$/, '')); if (o) delete o._auto; }
    if (/^(questionnaire|postQuestionnaire)\.\d+\.label$/.test(el.dataset.path)) {   // keep the column name in step with the question until it's edited
      const q = getP(cfg, el.dataset.path.replace(/\.label$/, ''));
      if (!q.id || q._autoId) { q.id = slug(v).slice(0, 24); q._autoId = true; const idEl = $(`[data-path="${el.dataset.path.replace(/label$/, 'id')}"]`); if (idEl) idEl.value = q.id; }
    }
    if (/^(questionnaire|postQuestionnaire)\.\d+\.id$/.test(el.dataset.path)) delete getP(cfg, el.dataset.path.replace(/\.id$/, ''))._autoId;
    save();
    if ('rerender' in el.dataset && ev.type === 'change') render();
  }
  document.addEventListener('click', async (ev) => {
    const el = ev.target.closest('[data-act]'); if (!el) return;
    const a = el.dataset.act, i = +el.dataset.i, bi = +el.dataset.b, ti = +el.dataset.t;
    if (a === 'cond') {                                    // tick/untick a MUSHRA condition
      const tr = cfg.blocks[bi].trials[ti], path = `audio/${el.dataset.name}`, k = tr.conditions.findIndex((c) => c.file === path);
      if (el.checked && k < 0) tr.conditions.push({ id: uniqueId(tr.conditions, stem(path)), file: path, label: stem(path), role: /anchor.*3k5|lp3k5|3\.5k/i.test(path) ? 'anchor_low' : /anchor.*7k|lp7k/i.test(path) ? 'anchor_mid' : 'condition' });
      if (!el.checked && k >= 0) tr.conditions.splice(k, 1);
      save(); render(); return;
    }
    const QL = cfg[el.dataset.list === 'postQuestionnaire' ? 'postQuestionnaire' : 'questionnaire'];
    if (a === 'addQuestion') QL.push({ id: '', label: '', type: 'text', required: false, _autoId: true });
    else if (a === 'addSuggested') (el.dataset.list === 'postQuestionnaire' ? SUGGESTED_POST : SUGGESTED).forEach((q) => { if (!QL.some((x) => x.id === q.id)) QL.push(clone(q)); });
    else if (a === 'qUp' && i > 0) QL.splice(i - 1, 0, QL.splice(i, 1)[0]);
    else if (a === 'qDel') QL.splice(i, 1);
    else if (a === 'useEstimate') { cfg.duration = estimateText(); }
    else if (a === 'addGroup') {
      if (!cfg.groups.length) cfg.groups.push({ id: 'g1', name: 'Group 1' });
      let k = 1; while (cfg.groups.some((g) => g.id === `g${k}`)) k++;
      cfg.groups.push({ id: `g${k}`, name: `Group ${cfg.groups.length + 1}` });
    } else if (a === 'gDel') {
      const g = cfg.groups.splice(i, 1)[0]; cfg.blocks.forEach((b) => { if (b.group === g.id) b.group = ''; });
      if (cfg.groups.length === 1) { cfg.blocks.forEach((b) => { b.group = ''; }); cfg.groups = []; }
    }
    else if (a === 'addBlock') {
      const ty = el.dataset.type, n = cfg.blocks.filter((b) => b.type === ty).length;
      const b = Object.assign({ type: ty, id: `${ty}${n ? n + 1 : ''}` }, clone(BLOCK_DEFAULTS[ty]), { trials: [] });
      b.trials.push(newTrial(ty, 1));
      cfg.blocks.push(b);
    } else if (a === 'bUp' && i > 0) cfg.blocks.splice(i - 1, 0, cfg.blocks.splice(i, 1)[0]);
    else if (a === 'bDel') { if (!confirm('Remove this part and all its trials?')) return; cfg.blocks.splice(i, 1); }
    else if (a === 'addTrial') {
      const b = cfg.blocks[bi];
      b.trials.push(newTrial(b.type, b.trials.length + 1));
    } else if (a === 'tDel') cfg.blocks[bi].trials.splice(ti, 1);
    else if (a === 'anchors') { el.disabled = true; el.textContent = 'Making anchors…'; await makeAnchors(bi, ti); return; }
    else if (a === 'anchorsAll') { await anchorsForAll(bi, el); return; }
    else if (a === 'fromNames') { fillFromNames(bi); return; }
    else if (a === 'template') { applyTemplate(el.dataset.t); return; }
    else if (a === 'removeFile') { const e = lib.get(el.dataset.name); if (e && e.url) URL.revokeObjectURL(e.url); lib.delete(el.dataset.name); }
    else if (a === 'play') { playFile(el.dataset.name); return; }
    else return;
    save(); render();
  });
  let player = null;
  function playFile(name) {
    const e = lib.get(name); if (!e) return;
    if (player) { player.pause(); if (player.dataset.name === name) { player = null; return; } }
    player = new Audio(e.url); player.dataset.name = name; player.play();
  }

  /* ================================================================== loudness + export */
  function trialGains(b, t) {
    const L = (p) => { const e = lib.get(fileName(p)); return e && e.lufs != null ? e.lufs : null; };
    if (b.type === 'acr') {
      const all = b.trials.map((x) => L(x.file)).filter((v) => v != null).sort((x, y) => x - y);
      const med = all.length ? (all.length % 2 ? all[(all.length - 1) / 2] : (all[all.length / 2 - 1] + all[all.length / 2]) / 2) : null;
      return t.file ? [[fileName(t.file), med != null && L(t.file) != null ? med - L(t.file) : null]] : [];
    }
    if (b.type === 'mushra') { const r = L(t.reference); return t.conditions.map((c) => [fileName(c.file), r != null && L(c.file) != null ? r - L(c.file) : null]); }
    const a = L(t.a.file), bb = L(t.b.file);
    return t.a.file && t.b.file ? [[fileName(t.b.file), a != null && bb != null ? a - bb : null]] : [];
  }
  function exportConfig(src = cfg) {
    const c = clone(src);
    const strip = (o) => { if (Array.isArray(o)) o.forEach(strip); else if (o && typeof o === 'object') Object.keys(o).forEach((k) => { if (k.startsWith('_')) delete o[k]; else strip(o[k]); }); };
    [c.questionnaire, c.postQuestionnaire].forEach((list) => list.forEach((q, i) => { if (!q.id) q.id = slug(q.label).slice(0, 24) || `q${i + 1}`; }));
    c.blocks.forEach((b, bi) => {
      b.id = b.id || `block${bi + 1}`;
      if (!b.group) delete b.group;
      b.trials.forEach((t, ti) => {
        t.id = t.id || `t${ti + 1}`;
        if (t.check && !t.check.enabled) delete t.check;
        if (b.type === 'acr') {
          t.condition_id = slug(t.condition_label) || slug(stem(t.file)) || t.id;
          delete t.gainDb;
          if (b.matchLoudness) { const g = trialGains(b, t); if (g[0] && g[0][1] != null) t.gainDb = Math.round(g[0][1] * 10) / 10; }
          return;
        }
        const items = b.type === 'mushra' ? t.conditions : [t.a, t.b];
        items.forEach((x) => { delete x.gainDb; });
        delete t.referenceGainDb;
        if (b.matchLoudness) {
          const g = trialGains(b, t);
          if (b.type === 'mushra') t.conditions.forEach((x, k) => { if (g[k] && g[k][1] != null) x.gainDb = Math.round(g[k][1] * 10) / 10; });
          else if (g[0] && g[0][1] != null) t.b.gainDb = Math.round(g[0][1] * 10) / 10;
        }
      });
      if ((b.type === 'axb' || b.type === 'acr') && !b.maxDuration) delete b.maxDuration;
    });
    strip(c);
    return c;
  }

  /* ================================================================== checks */
  function checks() {
    const out = [], add = (lvl, msg) => out.push([lvl, msg]);
    if (!cfg.title) add('warn', 'Give the test a title.');
    if (!cfg.researcher.name || !cfg.researcher.email) add('warn', 'Add your name and email in step 2, so participants can contact you.');
    if (!cfg.consent.enabled) add('warn', 'There is no consent page. Almost every project needs one: check your ethics approval.');
    else if (/\[(university|organisation)\]/.test(cfg.consent.text)) add('warn', 'The consent text still has a placeholder in square brackets: edit it to match your approved information sheet.');
    if (!cfg.results.endpoint) add('warn', 'No Google Sheet is connected (step 5). Results will only reach you if participants download them and email them to you.');
    else if (!/^https:\/\/script\.google\.com\/macros\/s\/.+\/exec$/.test(cfg.results.endpoint.trim())) add('warn', 'The Sheet URL doesn\'t look like a web-app URL (https://script.google.com/macros/s/…/exec).');
    if (!cfg.blocks.length) add('error', 'Add at least one listening part (step 4).');
    [['questionnaire', 'before'], ['postQuestionnaire', 'after']].forEach(([L, when]) => {
      const ids = cfg[L].map((q) => q.id).filter(Boolean), dup = ids.filter((x, k) => ids.indexOf(x) !== k);
      if (dup.length) add('error', `Two questions ${when} the test have the same column name (${[...new Set(dup)].join(', ')}). Give each a different one.`);
      cfg[L].forEach((q, k) => { if (!q.label) add('warn', `Question ${k + 1} ${when} the test has no text.`); });
    });
    const info = (p) => lib.get(fileName(p));
    const notAdded = new Set();
    cfg.blocks.forEach((b, bi) => {
      const where = `Part ${bi + 1} (${TYPE_NAME[b.type]})`;
      if (!b.trials.length) add('error', `${where}: has no trials.`);
      b.trials.forEach((t, ti) => {
        const w = `${where}, trial ${ti + 1}`;
        const files = b.type === 'mushra' ? [t.reference, ...t.conditions.map((c) => c.file)] : b.type === 'acr' ? [t.file] : [t.a.file, t.b.file];
        if (b.type === 'mushra') {
          if (!t.reference) add('error', `${w}: choose a reference.`);
          if (!t.conditions.length) add('error', `${w}: tick at least one version to rate.`);
          if (t.conditions.length + (b.hiddenReference ? 1 : 0) > 12) add('warn', `${w}: ${t.conditions.length + (b.hiddenReference ? 1 : 0)} versions is a lot (BS.1534 suggests 12 at most).`);
          if (t.conditions.length && !t.conditions.some((c) => c.role === 'anchor_low')) add('info', `${w}: BS.1534-3 asks for a low anchor (3.5 kHz low-pass). Use "Make ITU anchors", or explain in your write-up why you left it out.`);
        } else if (b.type === 'acr') {
          if (!t.file) add('error', `${w}: choose a file.`);
          if (!t.condition_label) add('warn', `${w}: give the clip a condition, so its ratings can be grouped (otherwise each file is its own condition).`);
        } else {
          if (!t.a.file || !t.b.file) add('error', `${w}: choose both files.`);
          else if (t.a.file === t.b.file) add('error', `${w}: A and B are the same file.`);
        }
        const ref = b.type === 'acr' ? null : info(files[0]);
        files.filter(Boolean).forEach((f) => {
          const e = info(f);
          if (!e) { notAdded.add(fileName(f)); return; }
          if (e.status === 'error') add('error', `${fileName(f)}: ${e.error}.`);
          if (ref && e !== ref && ref.duration && e.duration && Math.abs(ref.duration - e.duration) > 0.05) add('warn', `${w}: ${fileName(f)} is ${e.duration.toFixed(2)} s but ${fileName(files[0])} is ${ref.duration.toFixed(2)} s. Versions are cut or padded with silence to the first file's length.`);
          if (ref && e !== ref && ref.sr && e.sr && ref.sr !== e.sr) add('warn', `${w}: ${fileName(f)} is ${e.sr / 1000} kHz but ${fileName(files[0])} is ${ref.sr / 1000} kHz. Use one sample rate throughout.`);
        });
        if (b.matchLoudness) trialGains(b, t).forEach(([n, g]) => {
          const e = lib.get(n);
          if (g != null && e && e.peakDb + g > -0.1) add('warn', `${w}: matching loudness boosts ${n} by ${g.toFixed(1)} dB, which would clip (peak ${(e.peakDb + g).toFixed(1)} dBFS). Turn the reference down instead, or don't match loudness.`);
        });
      });
      if (b.type === 'acr' && new Set(b.trials.map((t) => t.condition_label || t.file)).size < 2) add('info', `${where}: all the clips have the same condition, so there is nothing to compare.`);
      if (cfg.finishUrl && !/^https:\/\//.test(cfg.finishUrl)) add('warn', 'The end-of-test link should start with https://.');
      if ((b.type === 'abx' || b.type === 'axb') && (b.repeats || 1) < 8) add('info', `${where}: with only ${b.repeats || 1} repeats per pair, nobody can reach p < 0.05 on their own. 10 or more is usual.`);
    });
    cfg.blocks.forEach((b, bi) => b.trials.forEach((t, ti) => {
      const c = t.check; if (!c || !c.enabled || b.type !== 'acr') return;
      if (c.min == null && c.max == null) add('error', `Part ${bi + 1}, clip ${ti + 1}: the attention check needs the range of right ratings.`);
    }));
    cfg.groups.forEach((g, gi) => { if (!cfg.blocks.some((b) => b.group === g.id)) add('warn', `${g.name || `Group ${gi + 1}`} has no parts of its own: choose it under "Who does this part" in step 4, or remove the group.`); });
    if ((cfg.groups.length > 1 || cfg.blockOrder === 'balanced') && !cfg.results.endpoint) add('info', 'Groups and balanced orders are shared out in turn using your Google Sheet. Without one, each participant gets a random group or order instead.');
    if (notAdded.size) add('info', `Not checked, because they aren't in the file list (step 1): ${[...notAdded].join(', ')}. That's fine if they are already in your project's audio folder.`);
    return out;
  }
  let outT = 0;
  function scheduleOutputs() { clearTimeout(outT); outT = setTimeout(outputs, 150); }
  function outputs() {
    const cs = checks(), icon = { error: '&#10007;', warn: '!', info: 'i' }, spoken = { error: 'Problem: ', warn: 'Warning: ', info: 'Note: ' };
    $('#checks').innerHTML = cs.length
      ? `<ul class="checks">${cs.map(([l, m]) => `<li class="${l}"><span aria-hidden="true">${icon[l]}</span><span class="sr-only">${spoken[l]}</span>${esc(m)}</li>`).join('')}</ul>`
      : '<p class="ok-txt">&#10003; Everything looks good.</p>';
    const ne = cs.filter(([l]) => l === 'error').length, sum = ne ? `${ne} problem${ne > 1 ? 's' : ''} to fix before you preview.` : 'No problems to fix.';
    if ($('#checks-sum').textContent !== sum) $('#checks-sum').textContent = sum;
    $('#json-out').textContent = JSON.stringify(exportConfig(), null, 2);
    const e = estimate();
    $('#dur-est').innerHTML = cfg.blocks.length ? `Estimated time: <b>${e.lo}&ndash;${e.hi} minutes</b>${e.unknown ? ` <span class="muted">(${e.unknown} file${e.unknown > 1 ? 's' : ''} not in the list in step 1, counted as 10 s)</span>` : ''}. Pilot it to check.` : '';
    $('#use-est').hidden = !cfg.blocks.length || cfg.duration === estimateText();
  }


  /* ================================================================== starter templates */
  const TEMPLATES = {
    mushra: () => ({
      title: 'Audio quality listening test', duration: 'about 20 minutes',
      intro: 'Thank you for taking part. You will hear short audio clips, each in several versions, and rate how close each version sounds to the original.',
      headphoneCheck: { enabled: true, required: false },
      postQuestionnaire: [SUGGESTED_POST[0], SUGGESTED_POST[1]],
      blocks: [newBlock('mushra', { title: 'Audio quality', matchLoudness: true })],
    }),
    abx: () => ({
      title: 'Can you hear a difference?', duration: 'about 15 minutes',
      intro: 'Thank you for taking part. You will hear pairs of short audio clips and say whether a third clip matches the first or the second. Some differences are very small, so just make your best guess when you are not sure.',
      headphoneCheck: { enabled: true, required: false },
      postQuestionnaire: [SUGGESTED_POST[0], SUGGESTED_POST[1]],
      blocks: [newBlock('abx', { repeats: 16, matchLoudness: true })],
    }),
    ab: () => ({
      title: 'Which version do you prefer?', duration: 'about 10 minutes',
      intro: 'Thank you for taking part. You will hear two versions of short audio clips and choose the one you prefer. There are no right or wrong answers.',
      headphoneCheck: { enabled: true, required: false },
      postQuestionnaire: [SUGGESTED_POST[2]],
      blocks: [newBlock('ab', { allowNoPreference: true, matchLoudness: true })],
    }),
    mos: () => ({
      title: 'Speech quality listening test', duration: 'about 15 minutes',
      intro: 'Thank you for taking part. You will hear a series of short recordings, one at a time, and rate the quality of each one.',
      headphoneCheck: { enabled: true, required: false },
      postQuestionnaire: [SUGGESTED_POST[2]],
      blocks: [newBlock('acr', { matchLoudness: true })],
    }),
  };
  function newBlock(ty, extra = {}) {
    const b = Object.assign({ type: ty, id: ty }, clone(BLOCK_DEFAULTS[ty]), extra, { trials: [] });
    b.trials.push(newTrial(ty, 1));
    return b;
  }
  function newTrial(ty, n) {
    const id = `t${n}`;
    if (ty === 'mushra') return { id, title: '', reference: '', conditions: [] };
    if (ty === 'acr') return { id, title: '', file: '', condition_label: '' };
    return { id, title: '', a: { id: 'a', file: '', label: '' }, b: { id: 'b', file: '', label: '' } };
  }
  function applyTemplate(name) {
    if (cfg.blocks.length && !confirm('Replace the parts, questions and texts in the builder with this template? Your details, Test ID and Google Sheet URL are kept.')) return;
    const keep = { researcher: cfg.researcher, results: cfg.results, finishUrl: cfg.finishUrl, screenOutUrl: cfg.screenOutUrl };
    const t = TEMPLATES[name]();
    cfg = normalise(Object.assign(blank(), t, keep, { id: cfg.id && cfg.id !== 'my-listening-test' ? cfg.id : slug(t.title).replace(/_/g, '-') }));
    say(`Template applied: ${t.title}. Next, add your audio files in step 1.`);
    save(); render();
    $('#files-card').scrollIntoView({ behavior: 'smooth' });
  }

  /* ================================================================== trials from file names */
  // <item>_<version>.wav, e.g. piano_ref.wav, piano_codecA.wav, drums_ref.wav, drums_codecA.wav
  const REF = /^(ref|reference|orig|original|source|clean|unprocessed)$/i;
  function splitName(n) {
    const s = stem(n), m = s.match(/^(.+?)[_-](.+)$/);
    return m ? { item: m[1], version: m[2] } : { item: s, version: s };
  }
  const ANCHOR_LABEL = { anchor_low: 'Low anchor (3.5 kHz low-pass)', anchor_mid: 'Mid anchor (7 kHz low-pass)' };
  function roleOf(version) { return /3k5|3\.5k|lp3/i.test(version) ? 'anchor_low' : /7k|lp7/i.test(version) ? 'anchor_mid' : /anchor/i.test(version) ? 'anchor' : 'condition'; }
  function trialsFromNames(b) {
    const names = libNames(), items = {};
    names.forEach((n) => { const { item, version } = splitName(n); (items[item] = items[item] || []).push({ n, version }); });
    const out = [], skipped = [];
    Object.entries(items).forEach(([item, fs]) => {
      const ref = fs.find((f) => REF.test(f.version)), others = fs.filter((f) => f !== ref);
      if (b.type === 'acr') fs.forEach((f) => out.push({ title: item, file: `audio/${f.n}`, condition_label: REF.test(f.version) ? 'Reference' : f.version }));
      else if (b.type === 'mushra') {
        if (!ref || !others.length) { skipped.push(item); return; }
        out.push({ title: item, reference: `audio/${ref.n}`, conditions: others.map((f) => { const role = roleOf(f.version); return { id: slug(f.version) || slug(f.n), file: `audio/${f.n}`, label: ANCHOR_LABEL[role] || f.version, role }; }) });
      } else {
        const pairs = ref ? others.map((f) => [ref, f]) : fs.flatMap((f, i) => fs.slice(i + 1).map((g) => [f, g]));
        if (!pairs.length) { skipped.push(item); return; }
        pairs.forEach(([x, y]) => out.push({ title: '', a: { id: slug(x.version) || 'a', file: `audio/${x.n}`, label: REF.test(x.version) ? 'Reference' : x.version }, b: { id: slug(y.version) || 'b', file: `audio/${y.n}`, label: y.version } }));
      }
    });
    out.forEach((t, k) => { t.id = `t${k + 1}`; });
    return { trials: out, skipped, nItems: Object.keys(items).length };
  }
  function fillFromNames(bi) {
    const b = cfg.blocks[bi];
    if (!libNames().length) { alert('Add your audio files in step 1 first.'); return; }
    const { trials, skipped } = trialsFromNames(b);
    if (!trials.length) { alert('No trials could be made. Name your files <item>_<version>.wav, and give the reference of each item the version name "ref", e.g. piano_ref.wav and piano_codecA.wav.'); return; }
    const what = b.type === 'acr' ? `${trials.length} clips` : `${trials.length} trial${trials.length > 1 ? 's' : ''}`;
    const msg = `Replace the trials in this part with ${what} made from your file names?` + (skipped.length ? `\n\nLeft out (no file named ..._ref, or nothing to compare): ${skipped.join(', ')}` : '');
    if (!confirm(msg)) return;
    b.trials = trials; save(); render();
    say(`Made ${trials.length} ${b.type === 'acr' ? 'clips' : 'trials'} from your file names.`);
  }
  async function anchorsForAll(bi, el) {
    const b = cfg.blocks[bi]; el.disabled = true;
    for (let ti = 0; ti < b.trials.length; ti++) { el.textContent = `Making anchors (${ti + 1} of ${b.trials.length})…`; if (b.trials[ti].reference) await makeAnchors(bi, ti, true); }
    save(); render();
  }

  /* ================================================================== duration estimate */
  // Rough rules of thumb: people loop short sections rather than playing long clips in full.
  function estimate() {
    let sec = 0, unknown = 0;
    const d = (p) => { const e = lib.get(fileName(p)); if (!e || !e.duration) { unknown++; return 10; } return Math.min(e.duration, 20); };
    if (cfg.consent.enabled) sec += 60;
    sec += 15 * (cfg.questionnaire.length + cfg.postQuestionnaire.length);
    if (cfg.volumeCheck.enabled) sec += 30;
    if (cfg.headphoneCheck.enabled) sec += 60;
    cfg.blocks.forEach((b) => {
      sec += 20;
      b.trials.forEach((t) => {
        if (b.type === 'mushra') sec += 20 + 2.5 * d(t.reference) * (t.conditions.length + (b.hiddenReference ? 2 : 1));
        else if (b.type === 'acr') sec += Math.max(1, b.repeats || 1) * (1.3 * Math.min(d(t.file), b.maxDuration || 1e9) + 6);
        else {
          const L = d(t.a.file), reps = Math.max(1, b.repeats || 1);
          const per = b.type === 'ab' ? 3 * L + 8 : b.type === 'abx' ? 4.5 * L + 8 : 1.3 * (3 * Math.min(L, b.maxDuration || 1e9) + 2 * (b.gap ?? 0.5)) + 6;
          sec += per * reps;
        }
      });
    });
    const m = sec / 60;
    return { lo: Math.max(1, Math.round(m * 0.8)), hi: Math.max(2, Math.round(m * 1.3)), mid: m, unknown };
  }
  function estimateText() { const { mid } = estimate(); const r = mid < 10 ? Math.max(1, Math.round(mid)) : Math.round(mid / 5) * 5; return `about ${r} minutes`; }

  /* ================================================================== check the published site */
  $('#check-site').addEventListener('click', async () => {
    const st = $('#site-state'), out = [], add = (l, m) => out.push([l, m]);
    st.innerHTML = '<p class="small muted">Checking…</p>';
    let live = null;
    try {
      const r = await fetch('config.json', { cache: 'no-store' });
      if (!r.ok) add('error', `config.json could not be loaded from this site (error ${r.status}).`);
      else { try { live = JSON.parse(await r.text()); } catch (e) { add('error', 'The config.json on the site is not valid JSON. Copy it from the builder and commit it again.'); } }
    } catch (e) { add('error', 'Could not reach this site.'); }
    if (live) {
      // compare after filling in defaults the same way, so an unchanged test isn't reported as different
      if (JSON.stringify(exportConfig(normalise(clone(live)))) === JSON.stringify(exportConfig())) add('ok', 'The site has the same config.json as the builder.');
      else add('warn', 'The config.json on the site is different from the builder. If you have just committed, wait a minute and check again. Otherwise copy config.json and commit it again, or press "Load this project\'s config.json" if the version on the site is the one you want.');
      const files = [...referencedFiles(live)], missing = [];
      await Promise.all(files.map(async (p) => {
        try { const r = await fetch(p, { method: 'HEAD', cache: 'no-store' }); if (!r.ok) missing.push(`${p} (error ${r.status})`); } catch (e) { missing.push(p); }
      }));
      if (missing.length) add('error', `${missing.length} of ${files.length} audio files are missing from the site: ${missing.join(', ')}. Upload them to the audio folder (names are case-sensitive).`);
      else add('ok', `All ${files.length} audio files that the test uses are on the site.`);
    }
    const icon = { error: '&#10007;', warn: '!', ok: '&#10003;' }, spoken = { error: 'Problem: ', warn: 'Warning: ', ok: 'OK: ' };
    st.innerHTML = `<ul class="checks">${out.map(([l, m]) => `<li class="${l}"><span aria-hidden="true">${icon[l]}</span><span class="sr-only">${spoken[l]}</span>${esc(m)}</li>`).join('')}</ul>`;
  });

  /* ================================================================== preview, copy, download */
  $('#preview').addEventListener('click', () => {
    if (checks().some(([l]) => l === 'error')) { alert('Fix the problems marked ✗ first.'); return; }
    const blobs = {};
    lib.forEach((e, n) => { blobs[`audio/${n}`] = e.url; });
    const missing = [...referencedFiles()].filter((p) => !blobs[p]);
    if (missing.length && !confirm(`These files aren't in the file list, so the preview will try to load them from the website instead:\n\n${missing.map(fileName).join('\n')}\n\nCarry on?`)) return;
    if (!store.set('lt-preview', { config: exportConfig(), blobs })) { alert('This browser would not store the preview.'); return; }
    window.open('index.html?preview=1', '_blank');
  });
  $('#copy-config').addEventListener('click', async () => {
    const txt = JSON.stringify(exportConfig(), null, 2);
    try { await navigator.clipboard.writeText(txt); $('#copy-state').innerHTML = '<span class="ok-txt">&#10003; Copied. Now paste it into config.json in GitLab.</span>'; }
    catch (e) { $('#json-out').closest('details').open = true; $('#copy-state').textContent = 'Copy it from the box below.'; }
  });
  $('#download-config').addEventListener('click', () => saveBlob(new Blob([JSON.stringify(exportConfig(), null, 2)], { type: 'application/json' }), 'config.json'));

  /* ================================================================== results endpoint */
  $('#test-endpoint').addEventListener('click', async () => {
    const url = String(cfg.results.endpoint || '').trim(), st = $('#endpoint-state');
    if (!url) { st.innerHTML = '<span class="bad">Paste the URL first.</span>'; return; }
    st.textContent = 'Testing… (this can take up to 30 seconds the first time)';
    const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 30000);
    try {
      const r = await fetch(url, { method: 'POST', body: JSON.stringify({ kind: 'ping' }), signal: ctl.signal });
      const j = await r.json();
      if (!j.ok) st.innerHTML = `<span class="bad">The script replied with an error: ${esc(j.error)}</span>`;
      else if (j.testId && j.testId !== cfg.id) st.innerHTML = `<span class="bad">Connected to "${esc(j.sheet || '')}", but that Sheet only accepts the test "${esc(j.testId)}" and this test's ID is "${esc(cfg.id)}". Results would be rejected: in your Sheet, use the <b>ListenLab</b> menu &rarr; <b>Only accept one test</b> to change it, or change the Test ID in step 2.</span>`;
      else st.innerHTML = `<span class="ok-txt">&#10003; Connected to your Sheet "${esc(j.sheet || '')}"${j.testId ? ', locked to this test' : ''}.</span>` +
        (!j.menu ? ' <span class="muted">This Sheet has an older copy of the script. It still works, but the latest <code>Code.gs</code> adds a ListenLab menu that makes the settings easier (paste it in and deploy a new version).</span>'
          : !j.testId ? ` <span class="muted">Optional: in your Sheet, use the <b>ListenLab</b> menu &rarr; <b>Only accept one test</b> and type <code>${esc(cfg.id)}</code>.</span>` : '');
    } catch (e) {
      st.innerHTML = `<span class="bad">${e.name === 'AbortError' ? 'No answer after 30 seconds.' : 'No answer from the script.'}</span> The usual causes:` + '<ul class="causes"><li>The URL must end in <code>/exec</code>. Copy it from <b>Deploy &rarr; Manage deployments</b>.</li><li>"Who has access" must be <b>Anyone</b>.</li><li>An ad blocker, or a work or university network, may be blocking Google scripts. Try another browser, or your mobile data.</li></ul>' +
        '<span class="muted">If you changed the script, deploy a <b>new version</b> and test again.</span>';
    } finally { clearTimeout(tm); }
  });

  /* ================================================================== start */
  async function loadProject(confirmFirst) {
    if (confirmFirst && !confirm('Replace what is in the builder with this project\'s config.json?')) return;
    try {
      const r = await fetch('config.json', { cache: 'no-cache' }); if (!r.ok) throw new Error(r.status);
      cfg = normalise(await r.json()); save(); render();
      $('#draft-state').textContent = 'Loaded the project\'s config.json';
    } catch (e) { if (confirmFirst) alert('Could not load config.json from this site.'); else { cfg = normalise(blank()); render(); } }
  }
  $('#load-project').addEventListener('click', () => loadProject(true));
  $('#new-test').addEventListener('click', () => { if (!confirm('Start again with an empty test? (Your current draft will be replaced.)')) return; cfg = normalise(blank()); save(); render(); });
  $('#open-config').addEventListener('change', async (ev) => {
    const f = ev.target.files[0]; if (!f) return;
    try { cfg = normalise(JSON.parse(await f.text())); save(); render(); } catch (e) { alert('That file is not valid JSON: ' + e.message); }
    ev.target.value = '';
  });
  const draft = store.get(DRAFT);
  if (draft) { cfg = normalise(draft); render(); $('#draft-state').textContent = 'Your saved draft is loaded'; }
  else loadProject(false);
})();
