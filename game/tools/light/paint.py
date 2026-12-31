"""python paint.py <CC0 source folder> <public/textures> [name...]: paints one unique picture for each wall, the ceiling and the floor.
<name>_c.webp = color, <name>_n.webp = normal x, normal y, roughness. Sources are listed in CREDITS.md; the layout is ours."""
import sys, numpy as np
from PIL import Image, ImageDraw, ImageFilter
SRC, DST = sys.argv[1:3]; only = sys.argv[3:]; P = 512
def srgb(a): return np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4).astype('f4')
def unsrgb(a): a = np.clip(a, 0, 1); return np.where(a <= .0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - .055)
def load(p, lin=True): a = np.asarray(Image.open(f'{SRC}/{p}').convert('RGB'), 'f4') / 255; return srgb(a) if lin else a
def tile(a, h, w, size, ox=0, oy=0):  # cover h x w pixels, one repeat = size meters
    s = max(8, int(size * P)); im = np.stack([np.asarray(Image.fromarray(a[..., k].astype("f4")).resize((s, max(8, s * a.shape[0] // a.shape[1])), Image.LANCZOS)) for k in range(a.shape[2])], 2)
    y = (np.arange(h) + int(oy * P)) % im.shape[0]; x = (np.arange(w) + int(ox * P)) % im.shape[1]; return im[y][:, x]
def step(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def noise(h, w, scale, seed, octaves=5, sx=1., sy=1.):  # 0..1, features about `scale` meters
    r = np.random.default_rng(seed); out = np.zeros((h, w), 'f4'); amp = 1; tot = 0
    for o in range(octaves):
        gh = max(2, int(h / (scale * sy * P) * 2 ** o) + 2); gw = max(2, int(w / (scale * sx * P) * 2 ** o) + 2)
        if (gh > max(h, 2) and h > 1) or gw > w: break
        out += amp * np.asarray(Image.fromarray(r.random((gh, gw), 'f4')).resize((w, h), Image.BICUBIC)); tot += amp; amp *= .55
    out /= tot; return np.clip((out - .5) * 1.75 + .5, 0, 1)
def blur(a, px): return np.asarray(Image.fromarray(a.astype('f4')).filter(ImageFilter.BoxBlur(px)).filter(ImageFilter.BoxBlur(px))) if False else gauss(a, px)
def gauss(a, px):
    k = np.exp(-(np.arange(-int(px * 3), int(px * 3) + 1) ** 2) / (2 * px * px)); k = (k / k.sum()).astype('f4')
    s = max(1, int(px // 4)); 
    if s > 1: b = np.asarray(Image.fromarray(a.astype('f4')).resize((max(2, a.shape[1] // s), max(2, a.shape[0] // s)), Image.BOX)); return np.asarray(Image.fromarray(gauss(b, px / s)).resize((a.shape[1], a.shape[0]), Image.BICUBIC))
    q = np.pad(a, ((len(k) // 2,) * 2, (0, 0)), 'edge'); a = sum(k[i] * q[i:i + a.shape[0]] for i in range(len(k))); q = np.pad(a, ((0, 0), (len(k) // 2,) * 2), 'edge'); return sum(k[i] * q[:, i:i + a.shape[1]] for i in range(len(k)))
def mix(a, b, m): m = np.asarray(m, 'f4'); return (a + (np.asarray(b, 'f4') - a) * (m[..., None] if a.ndim == 3 else m)).astype('f4')
def draw(h, w, f):
    im = Image.new('L', (w, h)); f(ImageDraw.Draw(im)); return np.asarray(im, 'f4') / 255
def save(name, col, height, rough, detail=None):
    h, w = height.shape; gy, gx = np.gradient(height * P); nx, ny = -gx, gy  # rows run down, v runs up
    if detail is not None: nx = nx + detail[..., 0]; ny = ny + detail[..., 1]
    l = np.sqrt(nx * nx + ny * ny + 1); n = np.stack([nx / l * .5 + .5, ny / l * .5 + .5, np.clip(rough, .03, 1)], 2)
    a = Image.fromarray((unsrgb(col) * 255 + .5).astype('u1')); b = Image.fromarray((np.clip(n, 0, 1) * 255 + .5).astype('u1'))
    a.save(f'{DST}/{name}_c.webp', quality=88, method=5); b.save(f'{DST}/{name}_n.webp', quality=90, method=5)
    for q, k in ((a, 'c'), (b, 'n')): q.resize((w // 3, h // 3), Image.LANCZOS).save(f'{DST}/{name}_{k}_s.webp', quality=82, method=5)
    print(name, w, h, flush=True)
def nrm(p, k): return (load(p, False)[..., :2] * 2 - 1) * k

def lines(r, n, h, w, lo, hi, length, width):
    def f(d):
        for _ in range(n):
            x, y = r.random() * w, h - (lo + r.random() * (hi - lo)) * P; a = r.normal(0, .5); L = length * P * (.3 + r.random()); pts = [(x, y)]
            for i in range(6): a += r.normal(0, .12); x += np.cos(a) * L / 6; y += np.sin(a) * L / 6; pts.append((x, y))
            d.line(pts, fill=int(90 + 165 * r.random()), width=max(1, int(width * (.5 + r.random()))))
    return draw(h, w, f)
def cracks(r, h, w, starts, length):
    def f(d):
        def go(x, y, a, L, wd):
            a0 = a
            while L > 0:
                s = 3 + r.random() * 11; a = a0 + (a - a0) * .75 + r.normal(0, .42); nx, ny = x + np.cos(a) * s, y + np.sin(a) * s; d.line((x, y, nx, ny), fill=int(110 + 145 * min(1, wd / 2.2)), width=max(1, int(round(wd)))); x, y = nx, ny; L -= s; wd *= .988
                if r.random() < .035 and L > 60: go(x, y, a0 + r.choice([-1, 1]) * (.5 + r.random() * .5), L * .45, wd * .6)
        for x, y, a in starts: go(x * P, h - y * P, a, length * P * (.6 + r.random() * .8), 2.6)
    return draw(h, w, f)
def wall(name, L, seed, big, soot=(), pipes=(), text=None):
    """big = (x, y, radius, how deep 1..3) places where paint has come off"""
    h, w = int(2.8 * P), int(L * P); r = np.random.default_rng(seed); Y = ((h - .5 - np.arange(h)) / P)[:, None].astype('f4'); X = ((np.arange(w) + .5) / P)[None].astype('f4')
    fine = noise(h, w, .05, seed + 1, 5); mid = noise(h, w, .35, seed + 2, 6); wide = noise(h, w, 1.4, seed + 3, 4); streak = noise(h, w, .05, seed + 4, 4, 1, 16); streak2 = noise(h, w, .16, seed + 5, 4, 1, 9)
    # plaster under everything, brick under that
    grain = tile(load('painted_plaster_wall/Diffuse.jpg'), h, w, 1.7, .3 * seed, .2); grain = grain / grain.mean((0, 1)); base = np.array([.47, .43, .355], 'f4') * grain ** 1.4 * (.8 + .4 * mid[..., None])
    peel = tile(load('peeling_painted_wall/Diffuse.jpg', False), h, w, 1.55, .37 * seed, .11 * seed); chip0 = step(.2, .1, peel[..., 0] - peel[..., 1])
    peel2 = tile(load('peeling_painted_wall/Diffuse.jpg', False), h, w, 2.3, .77 * seed + .4, .6); chip0 = np.maximum(chip0 * step(.56, .74, wide), step(.2, .1, peel2[..., 0] - peel2[..., 1]) * step(.36, .24, wide))
    edge = (noise(h, w, .22, seed + 6, 7) - .5); deep = np.zeros((h, w), 'f4')
    for x, y, rad, k in big: d = np.hypot(X - x, (Y - y) * 1.15) / rad; deep = np.maximum(deep, np.where(1.05 - d + edge * 1.7 > 0, 1, 0) * np.minimum(k, (1.05 - d + edge * 1.7) * 5.5 + .6))
    spots = noise(h, w, .5, seed + 7, 7); low = step(.45, .0, Y); off = step(.735, .742, spots + low * .07 - step(1.4, 1.6, Y) * .03); off = np.maximum(off, chip0); off = np.maximum(off, np.clip(deep, 0, 1) > .02)
    off = np.maximum(off, step(.84, .88, noise(h, w, .03, seed + 8, 3) * .55 + spots * .5 + low * .06)); off = gauss(off, .7)
    halo = np.clip(gauss(off, 7) * 1.7 - off, 0, 1)  # an older coat shows round the edge
    zone = step(.55, .8, noise(h, w, 1.3, seed + 20, 3)); streak = streak * zone; streak2 = streak2 * zone  # water runs in a few places only
    # upper half: whitewash gone gray; lower half: oil paint, brushed on by hand
    top = np.array([.56, .545, .50], 'f4') * grain * (.86 + .22 * wide[..., None]); g = step(1.55, 2.8, Y)
    dirt = np.clip(g ** 2 * .34 + step(.5, .85, streak) * g * .5 + step(.6, .95, mid) * .16 + step(.55, .8, streak2) * g ** 3 * .45, 0, .86); top = mix(top, np.array([.12, .10, .075]) * (.6 + fine[..., None]), dirt)
    patch = step(.0, .012, .33 - np.abs(X - 5.05)) * step(.0, .012, .27 - np.abs(Y - .98)) if name == 'wallN' else 0
    brush = noise(h, w, .012, seed + 9, 3, 14, 1); band = noise(h, w, .8, seed + 10, 3); teal = np.array([.085, .300, .262], 'f4') * (.84 + .2 * brush[..., None] * .8 + .22 * (band[..., None] - .4)); fresh = step(.62, .63, noise(h, w, 1.1, seed + 11, 2)); teal = mix(teal, teal * np.array([.9, 1.06, 1.08]), fresh * .5)
    if name == 'wallN': teal = mix(teal, np.array([.10, .40, .30]) * (.85 + .3 * brush[..., None]), patch * np.ones_like(mid)); off = off * (1 - patch)
    edgeY = 1.5 + (noise(1, w, .5, seed + 12, 4) - .5) * .012; lower = step(.0015, -.0015, Y - edgeY); line = step(.0125, .0105, np.abs(Y - 1.5 - (noise(1, w, .3, seed + 13, 4) - .5) * .008))
    col = mix(top, teal, lower); col = mix(col, np.array([.22, .045, .03]) * (.8 + .4 * fine[..., None]), line)
    # dirt people leave: scuffs by the floor, a greasy band at shoulder height, runs under the line
    foot = step(.55, .02, Y + (mid - .5) * .35); col = mix(col, np.array([.05, .042, .03]), np.clip(foot * .78 + lower * step(.62, .9, streak) * .22 + lower * step(.7, .9, mid) * .12, 0, .85)); greasy = .6 * np.exp(-((Y - 1.12) / .2) ** 2) * step(.35, .75, wide) * .32; col = mix(col, col * np.array([.62, .55, .42]), greasy)
    scr = lines(r, int(26 * L), h, w, .02, 1.45, .16, 1.6); scuff = gauss(lines(r, int(9 * L), h, w, .03, .5, .22, 7), 1.6) * step(.35, .7, fine + .1); col = mix(col, np.array([.35, .42, .36]), scr * .55 * lower); col = mix(col, np.array([.02, .018, .016]), np.clip(scuff, 0, 1) * .6)
    # paint off: older ochre coat, plaster, at worst the bricks
    old = np.array([.36, .27, .13], 'f4') * (.8 + .4 * mid[..., None]); under = mix(base, old, step(.5, .56, noise(h, w, .3, seed + 14, 5)) * .75 * lower); under = mix(under, under * .45, step(.5, .9, streak) * .6)
    col = mix(col, old, halo * lower * .5); col = mix(col, under, off)
    br = tile(load('damaged_plaster/Diffuse.jpg'), h, w, 1.9, .41 * seed, .35); bare = step(1.55, 1.75, deep + (mid - .5) * .8); col = mix(col, br * .8, bare)
    ck = cracks(r, h, w, [(x + r.normal(0, rad * .3), y + r.normal(0, rad * .3), r.random() * 6.28) for x, y, rad, k in big for _ in range(1)] + [(r.random() * L, 2.75, 1.3 + r.random() * .6) for _ in range(int(L * .7))], .7); ck = np.maximum(ck, 0); soft = gauss(ck, 1.1); col = mix(col, col * .16, np.clip(soft * 1.3, 0, 1))
    wet = np.zeros((h, w), 'f4')
    for x in pipes: wet = np.maximum(wet, np.exp(-((X - x) / (.07 + .12 * mid)) ** 2) * (.45 + .55 * step(.5, .1, Y / 2.8 + (streak2 - .5) * .5)))
    col = mix(col, col * np.array([.52, .40, .27]), wet * .85); rusty = wet * step(.5, .8, streak); col = mix(col, np.array([.17, .062, .018]), np.clip(rusty * .7, 0, 1))
    for x, y, rad, k in soot: d = np.hypot((X - x) / (1 + np.clip(Y - y, 0, 2) * .5), np.where(Y > y, (Y - y) * .42, (Y - y) * 1.3)) / rad; s = np.clip(1.15 - d + (mid - .5) * .9, 0, 1) ** 1.4 * k; col = mix(col, np.array([.012, .011, .010]), np.clip(s, 0, .93))
    if text: t, k, c = text(h, w); t = t * step(.1, .3, fine * .8 + mid * .3) * (1 - off * .5); col = mix(col, np.array(c), t * k)
    height = (1 - off) * .0010 + halo * off * .0003 - np.clip(deep, 0, 1.5) * .0035 * off - bare * .010 + (fine - .5) * .0006 + (brush - .5) * .00022 * lower * (1 - off) + (br.mean(2) - .2) * .012 * bare - soft * .0022 - scr * .00025 + (noise(h, w, .14, seed + 15, 3) - .5) * .004 + (mid - .5) * .0015 * (1 - lower)
    rough = .82 - lower * (1 - off) * (.42 - .16 * brush + .1 * (mid - .5)) + foot * .22 * lower + off * .12; rough = np.where(line > .5, .5, rough); rough -= wet * .28; rough = np.clip(rough + scr * .15, .22, .97)
    det = tile(nrm('painted_plaster_wall/nor_gl.jpg', .8), h, w, .8) * .6 + tile(nrm('damaged_plaster/nor_gl.jpg', 1.6), h, w, 1.9, .41 * seed, .35) * bare[..., None]
    save(name, col, height, rough, det)

def floor():
    """7 x 4.8 m, z = 2.5 at the bottom row... seen from above with the north wall on top"""
    h, w = int(4.8 * P), 7 * P; r = np.random.default_rng(5); Z = (-2.3 + (np.arange(h) + .5) / P)[:, None].astype('f4'); X = (-3.5 + (np.arange(w) + .5) / P)[None].astype('f4')
    fine = noise(h, w, .04, 71, 5); mid = noise(h, w, .4, 72, 6); wide = noise(h, w, 1.5, 73, 4)
    a = tile(load('Terrazzo005/Terrazzo005_1K-JPG_Color.jpg'), h, w, .31); b = tile(load('Terrazzo013/Terrazzo013_1K-JPG_Color.jpg'), h, w, .30, .2, .3)
    a = a * .62 + a.mean((0, 1)) * .38; b = b * .62 + b.mean((0, 1)) * .38
    slab = 1.0; ix, iz = np.floor((X + 3.5) / slab), np.floor((Z + 2.3) / slab * 1.0); tone = np.random.default_rng(9).random((8, 8)); t = tone[np.clip(iz.astype(int), 0, 7)[:, 0]][:, np.clip(ix.astype(int), 0, 7)[0]]
    col = a * np.array([.74, .66, .54]) ; red = b * np.array([.62, .5, .38]); col = mix(col, red, (np.asarray(t) > .8).astype('f4')) * (.72 + .22 * t[..., None])
    border = ((np.abs(X) > 3.22) | (Z < -2.02)); col = col * .8; col = np.where(border[..., None], a * np.array([.20, .10, .07]) * 1.6, col); 
    jx, jz = np.abs((X + 3.5) / slab - np.round((X + 3.5) / slab)) * slab, np.abs((Z + 2.3) / slab - np.round((Z + 2.3) / slab)) * slab; j = np.maximum(step(.0045, .003, jx) * np.ones_like(Z), step(.0045, .003, jz) * np.ones_like(X)); be = np.minimum(np.abs(np.abs(X) - 3.22), np.where(np.abs(X) < 3.22, np.abs(Z + 2.02), 9)); j = np.where(border, 0, j); brass = np.maximum(j, step(.005, .0035, be))
    # where forty years of feet went: stairs to the doors and to the panel
    def seg(x0, z0, x1, z1, rad): dx, dz = x1 - x0, z1 - z0; k = np.clip(((X - x0) * dx + (Z - z0) * dz) / (dx * dx + dz * dz), 0, 1); return np.exp(-(np.hypot(X - x0 - k * dx, Z - z0 - k * dz) / rad) ** 2)
    path = np.maximum.reduce([seg(1.9, 2.5, 0, -1.6, .55), seg(1.9, 2.3, 2.3, -2.2, .4), seg(1.7, 2.2, -2.3, -2.2, .4), seg(1.8, 2.2, -3.4, .6, .4)]) * (.6 + .8 * mid)
    rim = step(.35, .0, np.minimum(np.minimum(3.5 - np.abs(X), Z + 2.3), 9) + (mid - .5) * .3); grime = np.clip(rim * .8 + step(.62, .95, mid) * .22 + step(.6, .9, fine * .5 + wide * .5) * .3, 0, .88); col = mix(col, np.array([.052, .042, .030]), grime * .85); col = mix(col, col * np.array([.80, .77, .72]), np.clip(path, 0, 1) * .45)
    chips = step(.86, .885, noise(h, w, .06, 74, 5) * .62 + mid * .4 + np.clip(path, 0, 1) * .03) ; col = mix(col, np.array([.10, .088, .07]) * (.6 + fine[..., None]), chips)
    ck = cracks(r, h, w, [(3.9, 1.2, .3), (4.4, 1.4, 2.5), (1.1, 3.9, -.5), (5.9, 3.2, 2.2), (2.2, .4, 1.2), (5.2, .3, 2.)], 1.5); soft = gauss(ck, 1.2); col = mix(col, np.array([.02, .017, .013]), np.clip(soft * 1.4, 0, 1) * .9)
    drops = np.zeros((h, w), 'f4')
    for _ in range(26): x, z, rad = r.uniform(-3, 3), r.uniform(-2, 2), .015 + .11 * r.random() ** 3; d = np.hypot(X - x, Z - z) / rad + (fine - .5) * .5; drops = np.maximum(drops, step(1.05, .9, d) * (.25 + .75 * step(.7, 1., d)))
    col = mix(col, np.array([.05, .032, .018]), drops * .45); paint = step(.90, .905, noise(h, w, .02, 75, 3) * .6 + noise(h, w, .7, 76, 3) * .42) * step(-1.2, -2.1, Z); col = mix(col, np.array([.098, .315, .262]), paint * .9)
    sc = lines(r, 150, h, w, 0, 4.8, .35, 1.5); col = mix(col, col * 1.45, sc * .3)
    col = mix(col, np.array([.45, .29, .10]) * (.5 + .6 * mid[..., None]), brass * .85)
    rough = .30 + .2 * mid + .10 * fine - np.clip(path, 0, 1) * .14 + grime * .34 + chips * .5 + drops * .2 + soft * .3 + sc * .1 - brass * .05; puddly = step(.60, .72, noise(h, w, .9, 77, 6)) * step(.4, .0, np.hypot((X + 1.55) / 2.2, (Z + 1.3) / 1.6) - .45); rough = rough * (1 - puddly * .75) + .05 * puddly; col = mix(col, col * .55, puddly)
    height = (fine - .5) * .00025 * (1 - puddly) - chips * .0022 - soft * .0018 + (noise(h, w, 1.2, 78, 3) - .5) * .006 + brass * .0003 - sc * .00012 + (.5 - np.mod(t * 7.3, 1)) * .0006
    save('floor', col, height, np.clip(rough, .05, .95))

def ceiling():
    h, w = int(4.6 * P), 7 * P; X = (-3.5 + (np.arange(w) + .5) / P)[None].astype('f4'); Z = (2.3 - (np.arange(h) + .5) / P)[:, None].astype('f4'); r = np.random.default_rng(31)
    fine = noise(h, w, .05, 81, 5); mid = noise(h, w, .5, 82, 6); wide = noise(h, w, 1.6, 83, 4); g = tile(load('painted_plaster_wall/Diffuse.jpg'), h, w, 1.9); g = g / g.mean((0, 1)); col = np.array([.60, .565, .48], 'f4') * g * (.8 + .3 * wide[..., None])
    peel = tile(load('peeling_painted_wall/Diffuse.jpg', False), h, w, 1.8, .4, .7); off = step(.2, .1, peel[..., 0] - peel[..., 1]) * step(.35, .6, wide); flake = step(.60, .606, noise(h, w, .55, 84, 7) + .22 * np.exp(-((X + 2.2) ** 2 + (Z + 1.4) ** 2) / .8)); off = np.maximum(off, flake); halo = np.clip(gauss(off, 8) * 1.8 - off, 0, 1); col = mix(col, np.array([.30, .27, .21]) * g * (.7 + .5 * mid[..., None]), off)
    for x, z, rad in ((-2.2, -1.5, .8), (.95, -2.0, .55), (3.2, 1.5, .5), (-.2, 1.7, .45)):
        d = np.hypot(X - x, Z - z) / rad + (noise(h, w, .5, int(100 + x * 9), 5) - .5) * .9; ring = np.exp(-((d - .92) / .07) ** 2) + .7 * np.exp(-((d - .66) / .05) ** 2); col = mix(col, np.array([.20, .115, .045]), np.clip(step(1., .55, d) * .35 + ring * .62, 0, .9))
    smoke = np.exp(-((X - .35) ** 2 + (Z - .25) ** 2) / .12); edge = step(.5, .0, np.minimum(3.5 - np.abs(X), 2.3 - np.abs(Z)) + (mid - .5) * .4); mold = step(.6, .8, fine * .5 + mid * .5) * np.clip(edge * 1.4 + .15, 0, 1); col = mix(col, np.array([.05, .048, .04]), np.clip(smoke * .45 + edge * .55 + mold * .5, 0, .85))
    ck = gauss(cracks(r, h, w, [(1.2, 3.2, .2), (5.2, 2.6, 2.), (3.4, .4, 1.4), (6., 4., 3.6)], 1.7), 1.1); col = mix(col, col * .15, np.clip(ck * 1.3, 0, 1))
    save('ceil', col, (1 - off) * .0012 + halo * (1 - off) * .0016 + (fine - .5) * .0006 + (mid - .5) * .003 - ck * .002, np.clip(.86 + off * .1 - .1 * mid, 0, 1), tile(nrm('painted_plaster_wall/nor_gl.jpg', .7), h, w, .9))

def letters(items):
    from PIL import ImageFont
    def f(h, w):
        im = Image.new('L', (w, h)); d = ImageDraw.Draw(im)
        for s, x, y, size, rot, wt in items:
            fnt = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', int(size * P)) if FONT is None else ImageFont.truetype(FONT, int(size * P)); t = Image.new('L', (int(len(s) * size * P) + 40, int(size * P * 1.5))); ImageDraw.Draw(t).text((10, 5), s, 255 if wt else 210, fnt); t = t.rotate(rot, expand=True, resample=Image.BICUBIC); im.paste(255, (int(x * P), int(h - y * P)), t)
        return np.asarray(im, 'f4') / 255, .82, (.17, .035, .025)
    return f
import glob
FONT = next(iter(glob.glob('/usr/share/fonts/**/*ondensed*Bold*.ttf', recursive=True)), None) or next(iter(glob.glob('/usr/share/fonts/**/*Bold*.ttf', recursive=True)), None)
JOBS = {
  # x runs from the left end as seen from the room
  'wallN': lambda: wall('wallN', 7., 3, [(4.62, .34, .46, 2.8), (1.62, .95, .20, 1.2), (5.15, 2.35, .30, 1.5)], [(3.34, 1.62, .36, .55), (3.5, 2.2, .42, .5), (5.22, 1.24, .1, .95)], [4.45], letters([('FLOOR 4', 1.72, 2.62, .2, 0, 1)])),
  'wallW': lambda: wall('wallW', 4.6, 4, [(.75, .55, .34, 1.6), (3.3, 1.16, .27, 2.2)], [], [.75], None),
  'wallE': lambda: wall('wallE', 4.6, 6, [(2.12, 1.02, .17, 1.2), (3.9, .5, .38, 2.6), (.7, 2.3, .3, 1.3)], [], [3.85, 3.98], None),
  'wallS': lambda: wall('wallS', 7., 8, [(.5, .5, .4, 2.), (3.3, .4, .5, 2.6), (3.0, 1.9, .3, 1.4), (6.2, 1.1, .3, 1.6)], [], [], None),
  'floor': floor, 'ceil': ceiling }
for k, f in JOBS.items():
    if not only or k in only: f()
