"""Piper voice -> WORLD vocoder -> performance (pitch, throat, length, growl) -> loudness."""
import sys, os, zlib, numpy as np, pyworld as pw, soundfile as sf
from scipy.signal import butter, sosfilt, resample_poly, sosfiltfilt
from piper import speak
from texts import jobs
# voice, median pitch Hz, throat size (formant ratio), pace, growl, breath
CAST = {'valya': ('lili', 178, .93, 1.02, .38, .22), 'tikhon': ('denis', 84, .90, 1.12, .30, .10), 'olga': ('lili', 248, 1.10, .92, .10, .05), 'professor': ('dmitri', 158, 1.12, 1.0, .05, .18),
        'officer': ('dimitar', 100, .92, 1.15, .42, .06), 'dispatcher': ('lili', 188, 1.0, 1.0, .0, .04), 'hero': ('darkman', 106, .93, 1.08, .18, .08)}
# pitch x, contour range x, vowel stretch, tilt dB/oct, growl x, drive, F1 raise
MOOD = {'calm': (1, 1.25, 1, 0, .35, 1.2, 1), 'plead': (1.38, 1.9, 1.35, 1.5, .5, 1.6, 1.04), 'angry': (1.62, 1.6, 1.08, 3, 1.1, 3, 1.08), 'scream': (2.15, 1.45, 1.42, 4.5, 1.6, 5, 1.14),
        's0': (1, 1.4, 1, 0, .3, 1.2, 1), 's1': (1.08, 1.8, 1.12, 0, .4, 1.3, 1), 's2': (1.0, 2.1, 1.38, -1, .6, 1.4, .98), 's3': (.88, 2.3, 1.7, -2.5, .9, 1.5, .95), 'fx': (1.2, 1.5, 1.3, 1, .8, 2, 1)}
def warp(sp, k):
    n = sp.shape[1]; a = np.arange(n); return np.exp(np.array([np.interp(a / k, a, r) for r in np.log(sp + 1e-16)]))
def perform(x, sr, who, mood, seed=1, whisper=0, pitch=None, stretch=None):
    _, hz, size, _, gr, br = CAST[who]; pm, rng, vs, tilt, gx, drive, f1 = MOOD[mood]; pm = pitch or pm; vs = stretch or vs
    r = np.random.default_rng(seed); x = np.ascontiguousarray(x, dtype=np.float64); x = x / (abs(x).max() + 1e-9) * .8
    f0, t = pw.harvest(x, sr, f0_floor=55, f0_ceil=500); sp = pw.cheaptrick(x, f0, t, sr); ap = pw.d4c(x, f0, t, sr)
    v = f0 > 0; med = np.median(f0[v]) if v.any() else 120
    e = np.convolve(np.sqrt(sp.mean(1)), np.ones(7) / 7, 'same'); e /= e.max() + 1e-12
    rate = np.where(v & (e > .22), vs * r.uniform(.92, 1.08), 1 if mood in ('calm', 's0') else .93)       # only the vowels get longer
    rate = np.convolve(rate, np.ones(9) / 9, 'same'); pos = np.cumsum(rate); idx = np.interp(np.arange(int(pos[-1])), pos, np.arange(len(rate)))
    j = np.clip(np.round(idx).astype(int), 0, len(f0) - 1); f0, sp, ap, e, v = f0[j], sp[j], ap[j], e[j], v[j]; n = len(f0); u = np.linspace(0, 1, n)
    lg = np.where(v, np.log(np.maximum(f0, 50) / med), 0) * rng
    arch = {'calm': -.12 * u, 'plead': .14 * np.sin(u * 2.6) - .16 * u, 'angry': .20 * np.sin(np.pi * u ** .7) - .08 * u, 'scream': .16 * np.sin(np.pi * u ** .6)}.get(mood, -.08 * u)
    lift = {'calm': .06, 's0': .08, 's1': .14, 's2': .14, 's3': .1, 'plead': .12}.get(mood, .22) * (e - .5)                # louder syllables go higher
    slow = np.interp(np.arange(n), np.arange(0, n + 12, 12), r.normal(0, 1, n // 12 + 2)[:len(np.arange(0, n + 12, 12))])
    shake = {'plead': .05, 'scream': .035, 's3': .05, 's2': .035}.get(mood, .015) * np.sin(2 * np.pi * (6.2 if mood == 'plead' else 4.4) * np.arange(n) * .005) + .018 * slow
    f = np.where(v, np.clip(hz * pm * np.exp(np.clip(lg + arch + lift + shake, -.5, .55)), 55, 620), 0)
    f = np.where(v, f * (1 + r.normal(0, .006 + .012 * gr * gx, n)), 0)
    sp = warp(sp, size * f1); hzs = np.linspace(0, sr / 2, sp.shape[1]); oct_ = np.clip(np.log2(np.maximum(hzs, 60) / 600), 0, 3); tilt = tilt * (.45 if who == 'professor' else 1); sp = sp * 10 ** (tilt * oct_ / 10) / (1 + (hzs / 5200) ** 4 * (tilt > 1))
    ap = np.clip(ap + br * (1 + .5 * (gx > 1)) * np.clip(hzs / 4000, 0, 1), 0, 1)
    if whisper: ap = np.clip(ap + whisper, 0, 1); f = np.where(whisper >= 1, 0, f)
    y = pw.synthesize(np.ascontiguousarray(f), np.ascontiguousarray(sp), np.ascontiguousarray(ap), sr)
    # false vocal folds: every second pulse weaker, with rough edges
    ff = np.interp(np.arange(len(y)) / (sr * .005), np.arange(n), f); ph = np.cumsum(ff) / sr * np.pi; rough = sosfilt(butter(2, 70, fs=sr, output='sos'), r.normal(0, 1, len(y))) * 6
    env = np.interp(np.arange(len(y)) / (sr * .005), np.arange(n), e); g = np.clip(gr * gx, 0, .75) * np.clip(env * 1.6, .25, 1)
    y = y * (1 - g * (.5 + .5 * np.sin(ph)) * (1 + .5 * np.clip(rough, -1, 1)))
    y /= abs(y).max() + 1e-9
    up = resample_poly(y, 2, 1); y = resample_poly(np.tanh(drive * (up + .06 * up ** 2)) / np.tanh(drive), 1, 2)
    y = sosfiltfilt(butter(2, 75, 'high', fs=sr, output='sos'), y)
    if who == 'dispatcher': y = sosfilt(butter(4, [380, 2900], 'band', fs=sr, output='sos'), y); y = np.tanh(3 * y / abs(y).max()) + r.normal(0, .012, len(y))
    return finish(y, sr, {'calm': -20, 's0': -20, 's3': -20}.get(mood, -17))
def finish(y, sr, db):
    w = int(sr * .02); lv = np.sqrt(np.convolve(y ** 2, np.ones(w) / w, 'same')); on = np.where(lv > lv.max() * .025)[0]; y = y[max(0, on[0] - int(.02 * sr)):on[-1] + int(.05 * sr)]; lv = np.sqrt(np.convolve(y ** 2, np.ones(w) / w, 'same'))
    y = y * 10 ** (db / 20) / np.sqrt(np.mean(y[lv > lv.max() * .15] ** 2)); y = np.where(abs(y) < .6, y, np.sign(y) * (.6 + .3 * np.tanh((abs(y) - .6) / .3)))
    k = int(.006 * sr); y[:k] *= np.linspace(0, 1, k); k = int(.03 * sr); y[-k:] *= np.linspace(1, 0, k); return y
FX = {'gasp1': dict(whisper=1), 'sigh1': dict(whisper=.6, pitch=.9, stretch=2.6), 'sigh2': dict(whisper=.7, pitch=.95, stretch=2.2), 'cough1': dict(whisper=.55, pitch=.9, stretch=.8), 'shout-fall': dict(pitch=2.2, stretch=2), 'shout-fall2': dict(pitch=1.9), 'zap1': dict(pitch=2.4, stretch=1.7), 'grunt1': dict(pitch=1.1), 'grunt3': dict(pitch=1.5, stretch=1.8), 'laugh1': dict(pitch=1.5, stretch=1.0), 'groan1': dict(pitch=.85, stretch=2)}
if __name__ == '__main__':
    os.makedirs('out', exist_ok=True); pat = sys.argv[1:]
    for q in jobs():
        if pat and not any(p in q['id'] for p in pat): continue
        s = zlib.crc32(q['id'].encode()); c = CAST[q['who']]; L = c[3] * {'angry': .88, 'scream': .95, 's2': 1.15, 's3': 1.3, 'plead': 1.05}.get(q['mood'], 1)
        x, sr = speak(c[0], q['text'], L, .7, .6); k = FX.get(q['id'].split('fx-')[-1], {}) if q['mood'] == 'fx' else {}
        sf.write(f"out/{q['id']}.wav", perform(x, sr, q['who'], q['mood'], s, **k), sr, subtype='PCM_16')
