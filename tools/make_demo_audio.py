"""Make the demo audio for the template's example test.

Writes audio/demo_*.wav (48 kHz, 16-bit, stereo, 7 s):
  demo_reference.wav     a synthesised musical phrase (no copyright issues)
  demo_mp3_128k.wav      the reference through LAME at 128 / 64 / 32 kbit/s, decoded back to WAV
  demo_mp3_64k.wav
  demo_mp3_32k.wav
  demo_anchor_lp7k.wav   ITU-R BS.1534-3 mid anchor (7 kHz low-pass)
  demo_anchor_lp3k5.wav  ITU-R BS.1534-3 low anchor (3.5 kHz low-pass)

Needs numpy, scipy and ffmpeg (with libmp3lame) on the PATH.
Run from the repository root:  python tools/make_demo_audio.py
"""
import os, subprocess, tempfile
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfiltfilt, correlate

FS, DUR = 48000, 7.0
OUT = 'audio'
rng = np.random.default_rng(7)
t = np.arange(int(FS * DUR)) / FS
mix = np.zeros((len(t), 2))


def place(sig, start, pan):
    n0 = int(start * FS); n1 = min(len(t), n0 + len(sig))
    if n1 <= n0: return
    g = np.array([np.cos(pan * np.pi / 2), np.sin(pan * np.pi / 2)])
    mix[n0:n1] += sig[: n1 - n0, None] * g


def pluck(f, dur, bright=0.5):
    n = int(dur * FS); tt = np.arange(n) / FS
    x = sum((1 / k) * np.sin(2 * np.pi * f * k * tt) * np.exp(-tt * (2 + k * (6 - 5 * bright))) for k in range(1, 18))
    return x * np.minimum(1, tt / 0.003)


def hat(dur=0.08):
    n = int(dur * FS); x = rng.standard_normal(n) * np.exp(-np.arange(n) / FS / 0.018)
    sos = butter(4, 7000, 'highpass', fs=FS, output='sos')
    return sosfiltfilt(sos, x) * 0.5


def kick():
    n = int(0.4 * FS); tt = np.arange(n) / FS
    f = 45 + 105 * np.exp(-tt / 0.03)
    return np.sin(2 * np.pi * np.cumsum(f) / FS) * np.exp(-tt / 0.12)


beat = 60 / 112
chords = [[57, 60, 64, 67], [53, 57, 60, 64], [48, 52, 55, 60], [55, 59, 62, 67]]
midi = lambda m: 440 * 2 ** ((m - 69) / 12)
for bar in range(4):
    for k, m in enumerate(chords[bar % 4]):                       # arpeggio
        for rep in range(2):
            place(0.16 * pluck(midi(m + 12), 0.9, 0.7), bar * 4 * beat + (k + 4 * rep) * beat / 2, 0.25 + 0.15 * k)
    place(0.35 * pluck(midi(chords[bar][0] - 12), 1.6, 0.3), bar * 4 * beat, 0.5)   # bass
    for b in range(4):
        place(0.55 * kick(), (bar * 4 + b) * beat, 0.5)
        place(0.10 * hat(), (bar * 4 + b + 0.5) * beat, 0.7)
mix = mix[: len(t)]
fade = np.minimum(1, np.minimum(t / 0.02, (DUR - t) / 0.3))[:, None]
mix = mix * fade
mix = mix / np.max(np.abs(mix)) * 0.8           # leave headroom so the MP3s don't clip


def write(name, x):
    wavfile.write(os.path.join(OUT, name), FS, (np.clip(x, -1, 1) * 32767).astype(np.int16))


def read(path):
    fs, x = wavfile.read(path)
    return x.astype(float) / 32768


def align(y, ref):
    """Undo any codec delay by cross-correlation, then trim/pad to the reference length."""
    a, b = ref[: FS * 2, 0], y[: FS * 2 + 4000, 0]
    lag = np.argmax(correlate(b, a, mode='valid')) if len(b) > len(a) else 0
    y = y[lag:]
    if len(y) < len(ref): y = np.vstack([y, np.zeros((len(ref) - len(y), 2))])
    return y[: len(ref)], lag


os.makedirs(OUT, exist_ok=True)
write('demo_reference.wav', mix)
ref = read(os.path.join(OUT, 'demo_reference.wav'))
with tempfile.TemporaryDirectory() as tmp:
    for kbps in (128, 64, 32):
        mp3, wav = os.path.join(tmp, 'x.mp3'), os.path.join(tmp, 'x.wav')
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', os.path.join(OUT, 'demo_reference.wav'),
                        '-c:a', 'libmp3lame', '-b:a', f'{kbps}k', mp3], check=True)
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', mp3, '-ar', str(FS), '-ac', '2', wav], check=True)
        y, lag = align(read(wav), ref)
        write(f'demo_mp3_{kbps}k.wav', y)
        print(f'{kbps} kbit/s: removed {lag} samples of delay')
for fc, name in ((7000, 'demo_anchor_lp7k.wav'), (3500, 'demo_anchor_lp3k5.wav')):
    sos = butter(8, fc, 'lowpass', fs=FS, output='sos')
    write(name, sosfiltfilt(sos, ref, axis=0))
print('done')
