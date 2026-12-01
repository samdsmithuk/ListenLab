/* Makes Web Audio work on iPhone / iPad.
   1. iOS mutes Web Audio when the ring/silent switch is on silent. Telling Safari this page is
      "playback" (like a music app) fixes that: navigator.audioSession on iOS 17+, and on older
      iOS a looping, silent <audio> element does the same job.
   2. iOS only starts audio inside a real tap (touchend/click), so unlock on those as well.
   Call unlockAudio(ctx) from inside any user-gesture handler; it is safe to call repeatedly. */
'use strict';
const IS_IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { }

let _silentEl = null, _unlocked = false;
function _silentWavUrl() {                       // 0.5 s of 8 kHz, 8-bit mono silence
  const n = 4000, b = new Uint8Array(44 + n), v = new DataView(b.buffer);
  const s = (o, t) => [...t].forEach((c, i) => b[o + i] = c.charCodeAt(0));
  s(0, 'RIFF'); v.setUint32(4, 36 + n, true); s(8, 'WAVE'); s(12, 'fmt '); v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 8000, true);
  v.setUint16(32, 1, true); v.setUint16(34, 8, true); s(36, 'data'); v.setUint32(40, n, true); b.fill(128, 44);
  return URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
}
function unlockAudio(ctx) {
  if (!ctx) return;
  if (ctx.state !== 'running') ctx.resume().catch(() => { });
  if (_unlocked && ctx.state === 'running') return;
  try {                                          // a 1-sample buffer started inside the gesture unlocks older iOS
    const s = ctx.createBufferSource(); s.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
    s.connect(ctx.destination); s.start(0);
  } catch (e) { }
  if (IS_IOS && !navigator.audioSession && !_silentEl) {
    _silentEl = document.createElement('audio');
    _silentEl.src = _silentWavUrl(); _silentEl.loop = true; _silentEl.setAttribute('playsinline', '');
    _silentEl.play().catch(() => { _silentEl = null; });
  }
  _unlocked = true;
}
/** unlock on every kind of tap, including the ones older iOS insists on */
function autoUnlock(getCtx) {
  const h = () => unlockAudio(getCtx());
  ['pointerdown', 'touchstart', 'touchend', 'mousedown', 'click', 'keydown'].forEach(ev => window.addEventListener(ev, h, { capture: true, passive: true }));
  // after a phone call or switching apps iOS leaves the context "interrupted": resume on the next tap
  document.addEventListener('visibilitychange', () => {
    if (_silentEl) document.hidden ? _silentEl.pause() : _silentEl.play().catch(() => { });
  });
}
