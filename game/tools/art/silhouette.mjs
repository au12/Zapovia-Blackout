// Draws Gennady's side silhouette for the loading screen: a small paper-doll rig, posed by hand, written as SVG paths.
//   node silhouette.mjs <out.json>
// Angles in degrees. Limbs: 0 hangs down, + is forward (he walks to the right). Trunk and head: 0 is upright, + is forward.
import fs from 'node:fs';
const R = Math.PI / 180, GROUND = 380, W = 480, H = 400;
const add = (a, b) => [a[0] + b[0], a[1] + b[1]], dn = (a, l) => [Math.sin(a * R) * l, Math.cos(a * R) * l];
const spin = (p, a, s = 1) => { const c = Math.cos(a * R), k = Math.sin(a * R); return [(p[0] * c - p[1] * k) * s, (p[0] * k + p[1] * c) * s]; };
const cw = (pts) => { let a = 0; pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; }); return a < 0 ? [...pts].reverse() : pts; };
/** closed smooth outline through the points; `t` 0 = straight sides */
const blob = (pts, t = 1) => { pts = cw(pts); const n = pts.length, f = (p) => p.map((v) => +v.toFixed(1)).join(' '); let d = `M${f(pts[0])}`; for (let i = 0; i < n; i++) { const a = pts[(i + n - 1) % n], b = pts[i], c = pts[(i + 1) % n], e = pts[(i + 2) % n], k = t / (n < 5 ? 3.6 : 6); d += t ? `C${f([b[0] + (c[0] - a[0]) * k, b[1] + (c[1] - a[1]) * k])} ${f([c[0] - (e[0] - b[0]) * k, c[1] - (e[1] - b[1]) * k])} ${f(c)}` : `L${f(c)}`; } return d + 'Z'; };
const disc = (c, r) => blob([0, 1, 2, 3].map((i) => [c[0] + r * Math.cos(i * 90 * R), c[1] + r * Math.sin(i * 90 * R)]));
/** tapered limb from a to b */
const limb = (a, b, ra, rb, bulge = 0) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, n = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], rm = (ra + rb) / 2 + bulge, o = (p, r) => [p[0] + n[0] * r, p[1] + n[1] * r]; return blob([o(a, ra), o(m, rm), o(b, rb), o(b, -rb), o(m, -rm), o(a, -ra)], 0.9) + disc(a, ra) + disc(b, rb); };

const UP = 46, FORE = 42, THIGH = 58, SHIN = 56, TRUNK = 96;
function draw(p) {
  let d = ''; const o = [0, 0], tr = p.trunk, T = (x, y) => spin([x, -y], tr); // trunk space: x forward, y up from the hip
  const sh = T(2, TRUNK - 10), nk = T(9, TRUNK + 4), low = [];
  const leg = ([a, b, f]) => { const k = dn(a, THIGH), an = add(k, dn(b, SHIN)); let s = limb(o, k, 23, 17, 1) + limb(k, an, 17, 17, 1.5); const F = (x, y) => add(an, spin([x, y], f));
    const shoe = [[-13, -6], [-16, 6], [-15, 15], [10, 16], [36, 16], [43, 9], [36, 0], [18, -4], [10, -10]].map(([x, y]) => F(x, y)); low.push(...shoe); return s + blob(shoe, 0.8); };
  const hands = [], arm = ([a, b, grip], i) => { const e = add(sh, dn(a, UP)), w = add(e, dn(b, FORE)), h = add(w, dn(b, 9)); hands[i] = h; let s = limb(sh, e, 17, 14, 1) + limb(e, w, 14, 13) + disc(h, 9.5);
    const fan = grip ? [] : [-34, -10, 14, 38]; for (const k of fan) s += limb(h, add(h, dn(b + k, 15)), 3.6, 2.8); if (!grip) s += limb(h, add(h, dn(b + 85, 12)), 4, 3); return s; };
  d += arm(p.armB, 1) + leg(p.legB) + leg(p.legA);
  // trunk: hunched back, proud belly, jacket tail
  const fl = p.flap ?? 0; d += blob([T(-19, TRUNK - 4), T(-27, 66), T(-25, 34), T(-30 - fl, 4), T(-34 - fl * 2, -20 + fl * 0.5), T(-8, -21), T(16, -14), T(33, 6), T(40, 26), T(33, 50), T(24, 70), T(20, TRUNK - 6), T(8, TRUNK + 6)]);
  // open jacket front, swinging
  const g = (p.flap ?? 0) * 0.7; d += blob([T(20, 78), T(36, 44), T(44 + g, 12), T(46 + g * 1.5, -16), T(28 + g, -20), T(20, 10)], 0.7);
  // head: big nose, huge moustache, headlamp, tufts behind
  const ha = tr * 0.45 + p.head, HD = (x, y) => add(nk, spin([x * 1.22, -y * 1.22], ha)); d += limb(nk, HD(3, 14), 13, 12);
  const z = p.zap ? 1 : 0;
  d += blob([HD(-10, 6), HD(-19, 20), HD(-22, 38), HD(-17, 54), HD(-2, 62), HD(13, 59), HD(21, 50), HD(23, 41), HD(20, 34), HD(23, 26), HD(22, 12), HD(20, -1), HD(12, -5), HD(2, 0)], 0.95);
  d += limb(HD(19, 36), HD(32, 27), 4, 8.5) + disc(HD(33, 27), 10); // the nose
  d += blob([HD(20, 18), HD(30, 17), HD(38, 11), HD(43, 1 + z * 22), HD(41, -9 + z * 34), HD(36, -2 + z * 14), HD(28, 6), HD(18, 8)], 0.9); // the moustache
  d += blob([HD(18, 47), HD(28, 48), HD(28, 45), HD(37, 42), HD(39, 60), HD(30, 60), HD(29, 57), HD(18, 58)], 0) + limb(HD(-21, 45), HD(22, 53), 4, 4); // headlamp and its band
  for (const [x, y, a, l] of [[-19, 40, -112, 9], [-20, 31, -98, 11], [-18, 22, -84, 9]]) d += limb(HD(x, y), add(HD(x, y), dn(a - ha, l + z * 20)), 7, z ? 1.2 : 2.5);
  if (z) for (const a of [-20, 0, 20, 40]) d += limb(HD(a * 0.35, 60), add(HD(a * 0.35, 60), dn(180 - a - ha, 26)), 5, 1);
  d += arm(p.armA, 0);
  for (const q of [T(-30, 10), T(-25, 50), HD(-20, 20), HD(43, 20), T(40, 20)]) low.push(q); for (const h of hands) low.push(add(h, [0, 8]));
  // toolbag: on the near hand, or by itself once it has flown
  let bag = p.bag; if (bag === 'hand') { const h = hands[1]; bag = [h[0], h[1] + 4, (p.armB[1] || 0) * -0.25, 1]; }
  const y = GROUND - (p.air ?? 0) - Math.max(...low.map((q) => q[1])), at = [p.x ?? 200, y];
  const held = p.bag === 'hand', bagAt = held ? add(at, bag) : [p.bag[0], GROUND - 34 - p.bag[1]], ba = bag[2], B = (x, y2) => add(bagAt, spin([x, y2], ba));
  const bagPath = blob([B(-26, 14), B(-24, 10), B(24, 10), B(27, 14), B(30, 34), B(-30, 34)], 0.35) + blob([B(-12, 12), B(-9, 1), B(9, 1), B(12, 12), B(8, 12), B(6, 5), B(-6, 5), B(-8, 12)], 0.4);
  const move = (s) => s.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, a, b) => `${Math.round((+a + at[0]) * 1) / 1} ${Math.round((+b + at[1]) * 1) / 1}`);
  const r = { d: move(d) + bagPath.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, a, b) => `${Math.round(a * 1) / 1} ${Math.round(b * 1) / 1}`), hand: add(at, hands[0]).map(Math.round) };
  if (p.zap) { // bones, to draw in a bright color over the black
    const B2 = (a, b) => { const v = [b[0] - a[0], b[1] - a[1]], q = (k) => [a[0] + v[0] * k, a[1] + v[1] * k]; return limb(q(0.14), q(0.86), 2.6, 2.6) + disc(q(0.1), 4.4) + disc(q(0.9), 4.4); }; let b = '';
    for (const l of [p.legA, p.legB]) { const k = dn(l[0], THIGH), an = add(k, dn(l[1], SHIN)); b += B2(o, k) + B2(k, an); }
    for (const l of [p.armA, p.armB]) { const e = add(sh, dn(l[0], UP)); b += B2(sh, e) + B2(e, add(e, dn(l[1], FORE))); }
    b += limb(o, nk, 3, 3); for (let i = 0; i < 5; i++) b += limb(T(-15, 44 + i * 11), T(20, 40 + i * 11), 2.3, 2.3); b += blob([T(-15, 6), T(0, -6), T(18, 6), T(8, 12), T(-6, 12)]);
    r.bones = move(b);
    r.skull = move(blob([HD(-15, 30), HD(-15, 48), HD(2, 58), HD(18, 48), HD(20, 32), HD(18, 14), HD(4, 12)])); r.eye = move(blob([HD(8, 32), HD(8, 41), HD(16, 41), HD(17, 33)]) + blob([HD(5, 15), HD(5, 21), HD(18, 21), HD(17, 15)], 0));
  }
  return r;
}
// legs [thigh, shin, foot turn (+ toe down)], arms [upper, fore, fist]
const F = [], put = (tag, hold, p) => F.push({ tag, hold, ...draw({ bag: 'hand', head: 0, flap: 0, ...p }) });
const X = 200, WALK = [ // a wide, careful, very sure walk: 8 frames, each foot four
  { trunk: 6, head: -10, legA: [32, 14, -22], legB: [-26, -44, 26], armA: [-34, -8], armB: [22, 34, 1], flap: 6 },
  { trunk: 11, head: -14, legA: [26, 10, 0], legB: [-16, -78, 60], armA: [-22, 6], armB: [14, 22, 1], flap: 9 },
  { trunk: -4, head: 4, legA: [6, -2, 0], legB: [18, -62, 28], armA: [4, 40], armB: [2, 8, 1], flap: 2, air: 0 },
  { trunk: -13, head: 12, legA: [-10, -14, 0], legB: [58, -10, -14], armA: [38, 74], armB: [-8, -4, 1], flap: -4 },
  { trunk: -6, head: 6, legB: [34, 12, -22], legA: [-26, -46, 28], armA: [46, 82], armB: [-16, -8, 1], flap: -3 },
  { trunk: 9, head: -10, legB: [26, 12, 0], legA: [-14, -80, 62], armA: [30, 60], armB: [-10, 2, 1], flap: 7 },
  { trunk: 14, head: -16, legB: [4, -2, 0], legA: [22, -58, 26], armA: [2, 28], armB: [6, 16, 1], flap: 10 },
  { trunk: 2, head: -4, legB: [-12, -16, 0], legA: [50, -6, -10], armA: [-22, 0], armB: [16, 30, 1], flap: 6 }];
WALK.forEach((p, i) => put('walk', 2, { x: X, ...p }));
put('stumble', 1, { x: 204, trunk: 26, head: -24, legA: [18, -30, 30], legB: [-30, -70, 60], armA: [50, 90], armB: [-30, -20, 1], flap: 14 });
put('stumble', 1, { x: 214, trunk: 40, head: -40, legA: [42, 6, 6], legB: [-34, -60, 55], armA: [118, 130], armB: [-62, -80, 1], flap: 24 });
put('stumble', 1, { x: 226, trunk: 34, head: -34, legA: [-14, -50, 30], legB: [58, 4, -10], armA: [96, 60], armB: [-76, -96, 1], flap: 20 });
put('stumble', 2, { x: 238, trunk: 14, head: -18, legA: [62, 22, -30], legB: [-20, -34, 20], armA: [118, 148], armB: [-40, -60, 1], flap: 2 });
put('slip', 1, { x: 236, trunk: -20, head: 24, legA: [84, 62, -48], legB: [4, -20, 0], armA: [128, 150], armB: [-70, -110, 1], flap: -10 });
put('slip', 2, { x: 228, trunk: -42, head: 40, legA: [100, 98, -76], legB: [62, 60, -40], armA: [140, 160], armB: [-110, -150], flap: -16, air: 34, bag: [120, 120, -40] });
put('slip', 1, { x: 226, trunk: -34, head: 26, legA: [84, 60, -50], legB: [40, 10, -20], armA: [138, 158], armB: [-120, -130], flap: -20, air: 42, bag: [78, 190, -130] });
const hang = (o) => ({ x: 226, air: 26, bag: [56, 60, -230], ...o });
put('wire', 1, hang({ trunk: -14, head: 14, legA: [40, 10, 0], legB: [14, -20, 20], armA: [142, 164, 1], armB: [-60, -30], flap: -8 }));
put('wire', 2, hang({ trunk: 4, head: -26, legA: [8, -14, 30], legB: [-10, -28, 34], armA: [144, 168, 1], armB: [-20, 10], flap: 4, bag: [44, 0, -360] }));
put('wire', 3, hang({ trunk: 6, head: -34, legA: [4, -10, 34], legB: [-6, -20, 38], armA: [144, 168, 1], armB: [16, 60], flap: 2, bag: [44, 0, 0] }));
const BAG = [44, 0, 0], Z = (o) => ({ x: 226, air: 26, bag: BAG, zap: true, ...o });
put('shock', 1, Z({ trunk: -8, head: -6, legA: [62, 34, -20], legB: [-62, -40, 40], armA: [140, 160, 1], armB: [-96, -120], flap: 14 }));
put('shock', 1, Z({ x: 230, trunk: 6, head: 8, legA: [34, 80, -10], legB: [-34, -86, 60], armA: [146, 166, 1], armB: [-80, -150], flap: 22 }));
put('shock', 1, Z({ x: 224, trunk: -10, head: -10, legA: [70, 26, -30], legB: [-54, -30, 30], armA: [138, 160, 1], armB: [-110, -92], flap: 10 }));
put('shock', 1, Z({ x: 229, trunk: 4, head: 6, legA: [30, 74, 0], legB: [-40, -90, 60], armA: [146, 164, 1], armB: [-84, -140], flap: 20 }));
const s = (o) => ({ x: 226, bag: BAG, ...o });
put('bow', 2, s({ trunk: -6, head: 0, legA: [12, -16, 0], legB: [-4, -30, 0], armA: [110, 150], armB: [-40, -20], flap: -4 }));
put('bow', 3, s({ trunk: -12, head: 6, legA: [6, 0, 0], legB: [-10, -6, 0], armA: [100, 128], armB: [-60, -40], flap: 0 }));
put('bow', 2, s({ trunk: 30, head: 4, legA: [10, 0, 0], legB: [-12, -8, 0], armA: [52, 108], armB: [-70, -60], flap: 8 }));
put('bow', 4, s({ trunk: 74, head: 8, legA: [6, -6, 0], legB: [-14, -14, 0], armA: [26, 96], armB: [-104, -96], flap: 14 }));
put('fall', 1, s({ x: 232, trunk: 88, head: 4, legA: [2, -18, 14], legB: [-18, -34, 26], armA: [30, 60], armB: [-120, -130], flap: 18 }));
put('fall', 1, s({ x: 246, trunk: 108, head: -30, legA: [-20, -46, 40], legB: [-36, -74, 60], armA: [80, 100], armB: [-150, -160], flap: 20 }));
put('fall', 1, s({ x: 262, trunk: 100, head: -50, legA: [-62, -96, 80], legB: [-80, -130, 100], armA: [100, 80], armB: [110, 86], flap: 14 }));
put('down', 1, s({ x: 270, trunk: 92, head: -44, legA: [-86, -120, 90], legB: [-88, -168, 130], armA: [92, 86], armB: [104, 88], flap: 4 }));
put('down', 4, s({ x: 270, trunk: 90, head: -34, legA: [-88, -90, 76], legB: [-90, -94, 80], armA: [96, 90], armB: [100, 92], flap: 0 }));
put('down', 3, s({ x: 270, trunk: 90, head: -52, legA: [-88, -90, 76], legB: [-90, -150, 120], armA: [172, 180], armB: [100, 92], flap: 0 })); // one finger: he meant to do that
put('up', 2, s({ x: 262, trunk: 78, head: -40, legA: [-30, -96, 86], legB: [-62, -100, 84], armA: [30, 12], armB: [44, 20], flap: 4 }));
put('up', 2, s({ x: 250, trunk: 58, head: -30, legA: [66, -34, 0], legB: [-14, -92, 86], armA: [40, 20], armB: [24, 6], flap: 8 }));
put('up', 2, s({ x: 238, trunk: 66, head: -20, legA: [44, -20, 0], legB: [-6, -50, 30], armA: [50, -10, 1], armB: [-20, 10], flap: 12 }));
put('up', 2, s({ x: 226, trunk: 24, head: -4, legA: [22, -10, 0], legB: [-14, -30, 14], armA: [20, 60], armB: [-10, 10], flap: 4 }));
put('up', 3, s({ x: 214, trunk: -10, head: 2, legA: [8, 0, 0], legB: [-8, -4, 0], armA: [-34, 60, 1], armB: [-30, 62, 1], flap: -2 })); // hands on his hips
put('up', 2, s({ x: 204, trunk: 40, head: -8, legA: [20, -14, 0], legB: [-10, -36, 14], armA: [-10, 10], armB: [2, -14, 1], flap: 8, bag: [212, 0, 0] })); // picks up the bag
const out = { width: W, height: H, ground: GROUND, fps: 12, order: ['walk x3', 'stumble', 'slip', 'wire', 'shock x3', 'bow', 'fall', 'down', 'up'], note: 'Each frame is one path, fill-rule nonzero. hold = frames at 12 fps. hand = the near hand (hang the wire there). bones, skull, eye: draw over the black during shock.', frames: F };
fs.writeFileSync(process.argv[2], JSON.stringify(out)); console.log(F.length, 'frames', (fs.statSync(process.argv[2]).size / 1024).toFixed(0), 'KB');
