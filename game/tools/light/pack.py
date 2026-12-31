"""python pack.py <dir with .f32> <public/light>: soften the noise, pack to WebP and one half-float volume file."""
import sys, json, numpy as np
from PIL import Image
src, dst = sys.argv[1:3]; W, H = 576, 756; N = (42, 18, 38)
rects = [(4,4,336,230),(4,240,336,221),(4,467,336,134),(4,607,336,134),(346,4,221,134),(346,144,221,134)]
def soft(a, sig, rounds=2):  # edge-keeping blur inside one face
    for r in range(rounds):
        out = a * 1.0; w = np.ones(a.shape[:2] + (1,)); st = 1 + r
        for dy in range(-2, 3):
            for dx in range(-2, 3):
                if not (dx or dy): continue
                b = np.roll(np.pad(a, ((8, 8), (8, 8), (0, 0)), 'edge'), (dy * st, dx * st), (0, 1))[8:-8, 8:-8]
                k = np.exp(-(((np.sqrt(b) - np.sqrt(a)) / (sig * (np.sqrt(a) + .02))) ** 2).mean(2, keepdims=True) - (dx * dx + dy * dy) / 6)
                out += b * k; w += k
        a = out / w
    return a
scale = []; vols = []
for g in range(8):
    a = np.fromfile(f'{src}/lm{g}.f32', 'f4').reshape(H, W, 3); full = np.zeros_like(a)
    for x, y, w, h in rects:
        q0 = a[y:y+h, x:x+w]; pd = np.pad(q0, ((1, 1), (1, 1), (0, 0)), 'edge'); nb = np.stack([pd[1+dy:h+1+dy, 1+dx:w+1+dx] for dy in (-1, 0, 1) for dx in (-1, 0, 1) if dx or dy]); a[y:y+h, x:x+w] = np.minimum(q0, np.sort(nb, 0)[5] * 1.25 + 1e-4)  # lone bright texels
        f = np.maximum(soft(a[y:y+h, x:x+w], .16 if g else .3, 3), 0); p = np.pad(f, ((3, 3), (3, 3), (0, 0)), 'edge'); full[y-3:y+h+3, x-3:x+w+3] = p
    m = float(np.percentile(full, 99.97)); q = np.sqrt(np.clip(full / m, 0, 1)) * 255 + np.random.rand(H, W, 3) - .5
    Image.fromarray(np.clip(q + .5, 0, 255).astype('u1')).save(f'{dst}/lm{g}.webp', quality=92, method=6); scale.append(m)
    vols.append(np.fromfile(f'{src}/vol{g}.f32', 'f4').reshape(N + (6,)))
a = np.fromfile(f'{src}/ao.f32', 'f4').reshape(H, W, 1); full = np.ones_like(a)
for x, y, w, h in rects: full[y-3:y+h+3, x-3:x+w+3] = np.pad(soft(a[y:y+h, x:x+w], .3, 2), ((3, 3), (3, 3), (0, 0)), 'edge')
Image.fromarray((np.clip(full[..., 0], 0, 1) * 255).astype('u1')).save(f'{dst}/ao.webp', quality=92)
np.stack(vols).astype('<f2').tofile(f'{dst}/volume.bin'); json.dump({'scale': scale}, open(f'{dst}/light.json', 'w')); print(scale)
