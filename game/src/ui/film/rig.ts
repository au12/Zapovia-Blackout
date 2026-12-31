/** Gennady as a cut-paper silhouette. Hands and feet have targets, two-bone IK does the rest. y points up from the floor, he faces +x. */
export type P = [number, number];
type Ctx2 = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export interface Pose {
  /** pelvis */ x: number; y: number;
  /** trunk angle from upright, + is forward, radians */ lean: number; /** head on top of that */ head: number;
  /** ankles, in the world */ f1: P; f2: P; /** toe angle */ a1: number; a2: number;
  /** palms, from the shoulder, in the world frame */ h1: P; h2: P;
  /** which way elbows and knees bend: 1 normal */ e1: number; e2: number; k1: number; k2: number;
  /** tie and jacket blown back */ wind: number;
}
export const LEG = 1.12, ARM = 0.92, TRUNK = 1.42, STAND = 2.3, BIG = 1.2;
export const REST: Pose = { x: 0, y: STAND, lean: 0.03, head: 0, f1: [0.25, 0.14], f2: [-0.22, 0.14], a1: 0, a2: 0, h1: [0.18, -1.55], h2: [-0.2, -1.6], e1: 1, e2: 1, k1: 1, k2: 1, wind: 0 };

const mix = (a: number, b: number, k: number) => a + (b - a) * k;
export const ease = (k: number) => k * k * (3 - 2 * k);
export const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
/** Key poses: each names only what changes. `snap` = arrive fast, `hang` = leave late. */
export type Key = Partial<Pose> & { t: number; how?: 'snap' | 'hang' | 'line' };
export function pose(keys: Key[], t: number): Pose {
  const out = structuredClone(REST) as unknown as Record<string, number | P>;
  for (const ch of Object.keys(REST)) {
    let a: Key | undefined, b: Key | undefined;
    for (const k of keys) { if (!(ch in k)) continue; if (k.t <= t) a = k; else { b = k; break; } }
    const va = (a as unknown as Record<string, number | P>)?.[ch], vb = (b as unknown as Record<string, number | P>)?.[ch];
    if (va === undefined && vb === undefined) continue;
    if (va === undefined || vb === undefined) { out[ch] = (va ?? vb)!; continue; }
    const r = (t - a!.t) / (b!.t - a!.t), k = b!.how === 'snap' ? 1 - (1 - r) ** 3 : b!.how === 'hang' ? r ** 3 : b!.how === 'line' ? r : ease(r);
    out[ch] = Array.isArray(va) ? [mix(va[0], (vb as P)[0], k), mix(va[1], (vb as P)[1], k)] : mix(va, vb as number, k);
  }
  return out as unknown as Pose;
}
/** His walk: the leg goes up, stays up while he thinks about it, and comes down late. `n` = steps taken so far, `drunk` 0..1. */
export function walk(x0: number, stride: number, n: number, drunk = 0.4): Partial<Pose> {
  const i = Math.floor(n), r = n - i, up = clamp(r / 0.38), on = ease(clamp((r - 0.42) / 0.4)), plant = clamp((r - 0.82) / 0.18);
  const lift = Math.sin(Math.min(up, 1) * Math.PI * 0.5) * (1 - on ** 3), from = x0 + (i - 1) * stride, to = x0 + (i + 1) * stride, still = x0 + i * stride;
  const swing: P = [mix(from, to, up * 0.35 + on * 0.65) + 0.1 * lift, 0.14 + (0.75 + 0.35 * drunk) * lift], stand: P = [still, 0.14];
  const wob = Math.sin(n * 2.1) * 0.16 * drunk - 0.24 * drunk * lift, x = mix(still - stride * 0.12, still + stride * 0.62, on * 0.85 + plant * 0.15) - 0.1 * lift;
  const odd = i & 1, a = 0.15 * plant - 0.5 * lift, s = Math.sin((r - 0.2) * Math.PI) * (odd ? 1 : -1);
  return { x, y: STAND - 0.14 * on + 0.1 * plant - 0.05 * drunk, lean: 0.06 + 0.2 * on + wob, head: -0.1 * lift - wob * 0.7, f1: odd ? stand : swing, f2: odd ? swing : stand, a1: odd ? 0 : -a, a2: odd ? -a : 0,
    h1: [0.75 * s + 0.1, -1.3 + 0.25 * Math.abs(s)], h2: [-0.75 * s + 0.1, -1.3 + 0.25 * Math.abs(s)], wind: 0.35 };
}
function joint(a: P, b: P, l: number, side: number): [P, P] {
  let dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1e-3; const m = l * 1.99;
  if (d > m) { b = [a[0] + (dx / d) * m, a[1] + (dy / d) * m]; dx = b[0] - a[0]; dy = b[1] - a[1]; d = m; }
  const h = Math.sqrt(Math.max(0, l * l - (d * d) / 4)) * side;
  return [[a[0] + dx / 2 - (dy / d) * h, a[1] + dy / 2 + (dx / d) * h], b];
}
const turn = (p: P, a: number): P => [p[0] * Math.cos(a) + p[1] * Math.sin(a), -p[0] * Math.sin(a) + p[1] * Math.cos(a)]; // + leans toward +x
export interface Where { hand1: P; hand2: P; head: P; shoulder: P }

export interface Ink { ink: string; paper: string; accent: string; lamp: string; /** x-ray frame */ bones?: boolean; hair?: number }
/** Draws in the current transform: x right, y UP. */
export function drawMan(g: Ctx2, p: Pose, c: Ink): Where {
  const hip: P = [p.x, p.y], at = (q: P): P => { const r = turn(q, p.lean); return [hip[0] + r[0], hip[1] + r[1]]; };
  const sh = at([0.02, TRUNK]), neck = at([0.06, TRUNK + 0.16]), ha = p.lean + p.head;
  const H = (q: P): P => { const r = turn([q[0] * BIG, q[1] * BIG], ha); return [neck[0] + r[0], neck[1] + r[1]]; };
  const [k1, a1] = joint([hip[0] + 0.05, hip[1]], p.f1, LEG, p.k1), [k2, a2] = joint([hip[0] - 0.05, hip[1]], p.f2, LEG, p.k2);
  const [e1, w1] = joint(sh, [sh[0] + p.h1[0], sh[1] + p.h1[1]], ARM, -p.e1), [e2, w2] = joint(sh, [sh[0] + p.h2[0], sh[1] + p.h2[1]], ARM, -p.e2);
  const tube = (pts: [P, number][], fat = 0) => { // round, tapered
    for (let i = 0; i + 1 < pts.length; i++) {
      const [a, ra] = pts[i]!, [b, rb] = pts[i + 1]!, t = Math.atan2(b[1] - a[1], b[0] - a[0]);
      g.beginPath(); g.arc(a[0], a[1], ra + fat, t + Math.PI / 2, t - Math.PI / 2); g.arc(b[0], b[1], rb + fat, t - Math.PI / 2, t + Math.PI / 2); g.closePath(); g.fill();
    }
  };
  const poly = (q: (p: P) => P, d: (number | P)[][]) => { // [x,y] line, [cx,cy,x,y] curve
    g.beginPath(); d.forEach((s, i) => { const n = s as number[], a = q([n[0]!, n[1]!]); if (n.length === 2) i ? g.lineTo(a[0], a[1]) : g.moveTo(a[0], a[1]); else { const b = q([n[2]!, n[3]!]); g.quadraticCurveTo(a[0], a[1], b[0], b[1]); } }); g.closePath(); g.fill();
  };
  const boot = (a: P, ang: number, fat = 0) => {
    const q = (v: P): P => { const c0 = Math.cos(ang), s0 = Math.sin(ang); return [a[0] + v[0] * c0 - v[1] * s0, a[1] + v[0] * s0 + v[1] * c0]; };
    poly(q, [[-0.2 - fat, -0.14 - fat], [-0.22 - fat, 0.16], [0.13, 0.2 + fat], [0.2, 0.1, 0.44, 0.09 + fat], [0.66 + fat, 0.05, 0.64 + fat, -0.14 - fat]]);
  };
  const leg = (k: P, a: P, ang: number, fat = 0) => { tube([[[hip[0], hip[1] + 0.02], 0.35], [k, 0.235], [a, 0.17]], fat); // baggy hem
    const t = Math.atan2(a[1] - k[1], a[0] - k[0]), q = (v: P): P => [a[0] + v[0] * Math.cos(t) - v[1] * Math.sin(t), a[1] + v[0] * Math.sin(t) + v[1] * Math.cos(t)];
    poly(q, [[-0.4, 0.17 + fat], [0.05, 0.25 + fat], [0.05, -0.25 - fat], [-0.4, -0.17 - fat]]); boot(a, ang, fat); };
  const arm = (e: P, w: P, fat = 0) => { tube([[sh, 0.26], [e, 0.19], [w, 0.14]], fat); const t = Math.atan2(w[1] - e[1], w[0] - e[0]);
    g.beginPath(); g.ellipse(w[0] + Math.cos(t) * 0.1, w[1] + Math.sin(t) * 0.1, 0.22 + fat, 0.16 + fat, t, 0, 7); g.fill();
    if (!fat) tube([[[w[0] + Math.cos(t) * 0.1, w[1] + Math.sin(t) * 0.1], 0.055], [[w[0] + Math.cos(t - 0.0) * 0.36, w[1] + Math.sin(t) * 0.36], 0.045]]); // one finger always points
  };
  const head = () => {
    poly(H, [[-0.26, -0.2], [-0.3, 0.3], [-0.52, 0.5, -0.42, 0.82], [-0.3, 1.12, 0.08, 1.1], [0.36, 1.06, 0.38, 0.76], [0.4, 0.7], [0.52, 0.72, 0.68, 0.56], [0.74, 0.4, 0.54, 0.38], [0.4, 0.38], [0.36, 0.1, 0.14, 0.04], [0.2, -0.24]]); // skull, brow, a big nose, chin
    const mo: (number | P)[][] = [[0.3, 0.4], [0.62, 0.48, 0.78, 0.24], [0.86, 0.06, 1.02, 0.2], [0.96, -0.1, 0.62, -0.06], [0.3, -0.02, 0.2, 0.16], [0.18, 0.34, 0.3, 0.4]]; // the moustache enters rooms first
    poly(H, mo); g.lineJoin = 'round'; g.lineWidth = 0.1; g.strokeStyle = c.ink; g.stroke(); g.fillStyle = c.hair ? '#6d6257' : '#cfc3a9'; g.fill(); g.fillStyle = c.ink;
    const up = c.hair ?? 0; // hair: a tuft behind, or all of it straight up
    if (up) for (let i = 0; i < 7; i++) { const a = -0.36 + i * 0.12; poly(H, [[a - 0.08, 0.95], [a * 1.7 - 0.02, 1.2 + up * (0.35 + 0.16 * ((i * 5) % 3))], [a + 0.09, 0.95]]); }
    else poly(H, [[-0.4, 0.62], [-0.66, 0.66, -0.62, 0.42], [-0.5, 0.5, -0.38, 0.34]]);
    const s = H([-0.44, 0.78]), m = H([0.0, 0.84]), f = H([0.42, 0.88]); g.strokeStyle = c.paper; g.lineWidth = 0.055; g.beginPath(); g.moveTo(s[0], s[1]); g.quadraticCurveTo(m[0], m[1], f[0], f[1]); g.stroke(); // lamp strap
    tube([[H([0.34, 0.88]), 0.13], [H([0.5, 0.9]), 0.13]]); g.fillStyle = c.lamp; const l = H([0.56, 0.9]); g.beginPath(); g.ellipse(l[0], l[1], 0.055, 0.125, -ha, 0, 7); g.fill(); g.fillStyle = c.ink;
  };
  const trunk = () => poly(at, [[-0.36, -0.16], [-0.5, 0.5, -0.36, 1.2], [-0.32, 1.6, 0.05, 1.62], [0.32, 1.56, 0.34, 1.24], [0.46, 1.0, 0.6, 0.55], [0.66, 0.1, 0.34, -0.2]]);
  if (c.bones) { // the wire greets him
    g.fillStyle = c.ink; leg(k2, a2, p.a2, 0.05); arm(e2, w2, 0.05); trunk(); leg(k1, a1, p.a1, 0.05); arm(e1, w1, 0.05); g.fillStyle = c.ink; head();
    g.strokeStyle = g.fillStyle = c.paper; g.lineCap = 'round';
    const bone = (a: P, b: P, r = 0.05) => { g.lineWidth = r * 1.5; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); for (const q of [a, b]) { g.beginPath(); g.arc(q[0], q[1], r * 1.5, 0, 7); g.fill(); } };
    bone(hip, k1); bone(k1, a1); bone(hip, k2); bone(k2, a2); bone(sh, e1); bone(e1, w1); bone(sh, e2); bone(e2, w2);
    bone(hip, at([0, 1.5]), 0.045);
    g.lineWidth = 0.06; for (let i = 0; i < 5; i++) { const a = at([-0.27, 0.6 + i * 0.18]), b = at([0.38, 0.56 + i * 0.18]), m = at([0.05, 0.75 + i * 0.18]); g.beginPath(); g.moveTo(a[0], a[1]); g.quadraticCurveTo(m[0], m[1], b[0], b[1]); g.stroke(); }
    const eye = H([0.18, 0.62]), jaw = H([0.2, 0.22]); g.beginPath(); g.arc(eye[0], eye[1], 0.12, 0, 7); g.fill(); g.lineWidth = 0.05; g.beginPath(); g.arc(jaw[0], jaw[1], 0.14, 0, 7); g.stroke();
    return { hand1: w1, hand2: w2, head: H([0.1, 0.5]), shoulder: sh };
  }
  const cut = 0.045; // the paper edge that keeps a near limb readable against the body
  g.fillStyle = c.ink; arm(e2, w2); leg(k2, a2, p.a2);
  poly(at, [[-0.3, 0.7], [-0.52 - 0.5 * p.wind, 0.1, -0.56 - 0.6 * p.wind, -0.5 + 0.25 * p.wind], [-0.2, -0.42], [0.2, -0.2], [0.2, 0.6]]); // jacket tail
  g.fillStyle = c.paper; leg(k1, a1, p.a1, cut); g.fillStyle = c.ink; leg(k1, a1, p.a1); trunk(); head();
  g.fillStyle = c.accent; poly(at, [[0.27, 1.36], [0.42, 1.3], [0.6 + 0.35 * p.wind, 0.95 + 0.25 * p.wind, 0.72 + 0.55 * p.wind, 0.5 + 0.6 * p.wind], [0.52 + 0.4 * p.wind, 0.5 + 0.35 * p.wind], [0.4, 0.9, 0.27, 1.36]]); // the tie
  g.fillStyle = c.paper; arm(e1, w1, cut); g.fillStyle = c.ink; arm(e1, w1); g.fillStyle = c.accent; const md = at([-0.02, 1.0]); g.beginPath(); g.arc(md[0], md[1], 0.001, 0, 7); g.fill();
  return { hand1: w1, hand2: w2, head: H([0.1, 0.5]), shoulder: sh };
}
