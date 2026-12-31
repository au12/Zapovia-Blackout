/** The opening titles. A pure function of time and progress, so it runs in a worker while the game loads, or on the page. Text: see LICENSE-ASSETS.md. */
import { clamp, drawMan, ease, type Ink, type Key, type P, type Pose, pose, REST, walk, type Where } from './rig';
type G = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export const C = { tomato: '#cf4125', mustard: '#e6a723', petrol: '#1b6863', plum: '#43203a', cream: '#f2dfb4', ink: '#17120f', sky: '#7ba7a0', rust: '#8f2a1a', leaf: '#5d7a35' };
const FAT = '"Zapovia Fat","Arial Black",Impact,sans-serif', FORM = '"Zapovia Form","Arial Narrow",Arial,sans-serif';
const TAU = Math.PI * 2, noise = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const back = (k: number) => { k = clamp(k) - 1; return 1 + 2.4 * k ** 3 + 1.4 * k * k; };
interface View { g: G; /** half the picture's width in film units; the height is 9 */ W: number; t: number; round: number }
interface Scene { bg: string; len: number; draw(v: View): void }

/* ---- lettering: every letter is its own piece of paper ---- */
interface Type { x: number; y: number; size: number; color: string; font?: string; from?: 'drop' | 'left' | 'right' | 'rise' | 'pop'; at?: number; max?: number; jolt?: number; tilt?: number; shade?: string; align?: 'left' | 'center' }
function type(v: View, s: string, o: Type): void {
  const { g } = v; g.save(); g.textBaseline = 'alphabetic'; g.textAlign = 'left'; g.font = `${o.size}px ${o.font ?? FAT}`;
  let size = o.size; const full = g.measureText(s).width; if (o.max && full > o.max) { size *= o.max / full; g.font = `${size}px ${o.font ?? FAT}`; }
  const wide = g.measureText(s).width; let i = 0;
  for (const ch of s) {
    const x = o.x + (o.align === 'left' ? 0 : -wide / 2) + g.measureText(s.slice(0, i)).width, cw = g.measureText(ch).width, r = noise(i * 7 + s.length), k = back((v.t - (o.at ?? 0) - i * 0.045) / 0.42); i++;
    if (ch === ' ' || v.t < (o.at ?? 0) + (i - 1) * 0.045) continue;
    const far = (1 - k) * 9, dx = o.from === 'left' ? -far * 2 : o.from === 'right' ? far * 2 : 0, dy = o.from === 'drop' ? -far : o.from === 'rise' ? far : 0, j = o.jolt ?? 0;
    g.save(); g.translate(x + cw / 2 + dx + j * (noise(v.t * 31 + i) - 0.5), o.y - size * 0.35 + dy + (r - 0.5) * size * 0.05 + j * (noise(v.t * 37 + i * 3) - 0.5)); g.rotate((r - 0.5) * (o.tilt ?? 0.1) + j * (noise(v.t * 23 + i) - 0.5)); if (o.from === 'pop') g.scale(k, k);
    if (o.shade) { g.fillStyle = o.shade; g.fillText(ch, -cw / 2 + size * 0.05, size * 0.35 + size * 0.05); }
    g.fillStyle = o.color; g.fillText(ch, -cw / 2, size * 0.35); g.restore();
  }
  g.restore();
}
/** A card cut in half: the two halves slide in from either side, meet, and part again at `out`. */
function split(v: View, s: string, o: Type & { out: number }): void {
  const { g } = v, a = 1 - back((v.t - (o.at ?? 0)) / 0.5), b = ease(clamp((v.t - o.out) / 0.45)), cut = o.y - o.size * 0.36, d = (a + b) * v.W * 2.2;
  if (v.t < (o.at ?? 0)) return;
  for (const k of [-1, 1]) { g.save(); g.beginPath(); g.rect(-v.W * 3, k < 0 ? -4 : cut, v.W * 6, k < 0 ? cut + 4 : 20); g.clip(); g.translate(k * d + k * 0.07, 0); type({ ...v, t: 99 }, s, { ...o, at: 0 }); g.restore(); }
}

/* ---- helpers for the pictures ---- */
const blob = (g: G, c: string, f: () => void) => { g.fillStyle = c; g.beginPath(); f(); g.fill(); };
const shape = (g: G, c: string, p: P[]) => blob(g, c, () => { p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); });
const GROUND = 7.75;
function floor(v: View, c: string, y = GROUND) { shape(v.g, c, [[-v.W - 1, y - 0.05], [-v.W * 0.3, y + 0.04], [v.W * 0.4, y - 0.04], [v.W + 1, y + 0.03], [v.W + 1, 14], [-v.W - 1, 14]]); }
/** He stands at (x, GROUND). Returns where his hands are, in picture units. */
function man(v: View, p: Pose, ink: Partial<Ink> & { paper: string }, x = 0, size = 1, flip = 1, spin = 0, pivot: P = [0, 0], y = GROUND): Where {
  const { g } = v; g.save(); g.translate(x, y); g.scale(size * flip, -size); if (spin) { g.translate(...pivot); g.rotate(-spin); g.translate(-pivot[0], -pivot[1]); }
  const w = drawMan(g, p, { ink: C.ink, accent: C.tomato, lamp: '#ffe9a0', ...ink }); g.restore();
  const m = (q: P): P => { const a = q[0] - pivot[0], b = q[1] - pivot[1], c = Math.cos(-spin), s = Math.sin(-spin); return [x + (a * c - b * s + pivot[0]) * size * flip, y - (a * s + b * c + pivot[1]) * size]; };
  return { hand1: m(w.hand1), hand2: m(w.hand2), head: m(w.head), shoulder: m(w.shoulder) };
}
const step = (o: Partial<Pose>): Pose => ({ ...structuredClone(REST), ...o });
function box(g: G, h: P, open = 0) { // toolbox
  g.save(); g.translate(h[0], h[1]); g.fillStyle = C.ink; g.strokeStyle = C.ink; g.lineWidth = 0.1; g.beginPath(); g.arc(0, 0.2, 0.3, Math.PI, 0); g.stroke(); g.fillRect(-0.62, 0.25, 1.24, 0.62);
  if (open) { g.rotate(-open); g.fillRect(-0.62, 0.05, 1.24, 0.16); } g.restore();
}
/** something flat flying through the air */
const fly = (t: number, a: P, v0: P, g = 9): P => [a[0] + v0[0] * t, a[1] + v0[1] * t + 0.5 * g * t * t];

/* ---- the scenes ---- */
const presents: Scene = { bg: C.tomato, len: 3.6, draw(v) {
  const { g, W, t } = v;
  blob(g, '#dd5a2c', () => g.arc(W * 0.5, 7.8, 5.6, 0, TAU)); blob(g, '#e6783a', () => g.arc(W * 0.5, 7.8, 4.1, 0, TAU));
  for (let b = 0; b < 3; b++) { // the housing department's proudest work
    const x = W - 3.4 - b * 3.1, h = [4.2, 3.1, 2.3][b]!, w = 2.7; shape(g, C.rust, [[x, GROUND], [x + 0.06, GROUND - h], [x + w, GROUND - h - 0.12], [x + w - 0.04, GROUND]]);
    for (let i = 0; i < 4; i++) for (let j = 0; j * 0.72 < h - 0.9; j++) { const id = b * 31 + i * 7 + j, on = noise(id) > 0.35 && t < 0.9 + noise(id + 5) * 2.2; g.fillStyle = on ? C.mustard : '#6d1f14'; g.fillRect(x + 0.24 + i * 0.6, GROUND - h + 0.34 + j * 0.72, 0.36, 0.42); }
  }
  floor(v, C.rust);
  type(v, 'ZAPOVIA', { x: 0.6, y: 2.45, size: 2.3, color: C.cream, from: 'drop', at: 0.15, max: 9.5 });
  type(v, 'HOUSING DEPT.', { x: 0.6, y: 3.75, size: 1.35, color: C.mustard, from: 'left', at: 0.55, max: 9.5 });
  type(v, 'PRESENTS, WITH REGRET', { x: 0.6, y: 4.6, size: 0.6, color: C.cream, font: FORM, from: 'rise', at: 1.2, tilt: 0.03 });
  const n = t * 1.35, w = man(v, step(walk(0, 0.92, n, 0.35)), { paper: C.tomato, accent: C.mustard }, -W - 0.4, 0.92); box(g, w.hand2);
} };

const aMan: Scene = { bg: C.mustard, len: 4.2, draw(v) {
  const { g, W, t } = v, r = v.round;
  for (let i = 0; i < 18; i++) { const a = (i / 18) * TAU + 0.05; shape(g, '#efbb45', [[-3.6, 4.4], [-3.6 + Math.cos(a) * 30, 4.4 + Math.sin(a) * 30], [-3.6 + Math.cos(a + 0.17) * 30, 4.4 + Math.sin(a + 0.17) * 30]]); }
  floor(v, C.tomato);
  const hit = t > 3.02, shake = hit ? Math.max(0, 0.5 - (t - 3.02)) * 0.5 : 0;
  g.save(); g.translate(0, Math.sin(t * 60) * shake);
  if (r) { type(v, r > 1 ? 'YES, THAT' : 'STILL', { x: 3.2, y: 2.9, size: 1.7, color: C.tomato, from: 'left', at: 0.2, max: 6 }); type(v, 'MAN', { x: 3.2, y: 5.9, size: 3.7, color: C.ink, from: 'right', at: 0.45, max: 7.4, jolt: shake }); }
  else { type(v, 'A', { x: 1.2, y: 3.6, size: 2.6, color: C.tomato, from: 'drop', at: 0.35 }); type(v, 'MAN', { x: 3.2, y: 6.5, size: 3.9, color: C.ink, from: 'right', at: 0.7, max: 7.4, jolt: shake }); }
  g.restore();
  // walks in, finds his best side, points at heaven, goes over like a plank
  if (t < 1.35) { const n = (t / 1.35) * 4; man(v, step(walk(-4.6, 1.15, n, 0.3)), { paper: C.mustard }, -3.9); return; }
  const T = t - 1.35, k: Key[] = [
    { t: 0, x: -0.05, y: 2.24, lean: 0.12, head: 0, f1: [0.3, 0.14], f2: [-0.35, 0.14], h1: [0.3, -1.4], h2: [-0.2, -1.5], wind: 0.3 },
    { t: 0.35, y: 2.36, lean: -0.16, head: -0.15, h2: [-0.1, -0.72], h1: [0.5, -0.9], wind: 0, how: 'snap' },
    { t: 0.62, h1: [0.95, 1.4], lean: -0.22, head: -0.28, how: 'snap' }, { t: 1.2, h1: [0.95, 1.42], lean: -0.22, head: -0.28 }];
  const fall = clamp((T - 1.05) / 0.62), spin = fall ** 3 * (Math.PI / 2 - 0.13) + (hit ? Math.max(0, 0.12 - (T - 1.67) * 0.4) * Math.abs(Math.sin((T - 1.67) * 14)) * -1 : 0);
  man(v, pose(k, T), { paper: C.mustard }, -3.9, 1, 1, spin, [0.5, 0.05]);
  if (hit) for (let i = 0; i < 7; i++) { const a = T - 1.67, q = fly(a, [-3 + i * 0.75, GROUND - 0.1], [(i - 3) * 1.1, -2.6 - noise(i) * 2.4], 11); if (q[1] < GROUND) blob(g, i & 1 ? C.cream : C.tomato, () => g.arc(q[0], q[1], 0.13 + noise(i + 3) * 0.12, 0, TAU)); }
} };

const aLadder: Scene = { bg: C.petrol, len: 4.4, draw(v) {
  const { g, W, t } = v;
  shape(g, '#17564f', [[3.1, -6], [W + 1, -6], [W + 1, GROUND], [3.05, GROUND]]); blob(g, C.mustard, () => g.arc(3.0, 1.35, 0.42, 0, TAU)); shape(g, C.ink, [[2.75, 0.9], [3.25, 0.9], [3.2, 0.62], [2.8, 0.62]]);
  floor(v, C.plum);
  // the ladder leaves the wall, thinks, and goes the other way with him on it
  const lean0 = 0.3, go = clamp((t - 1.75) / 0.5), think = t > 2.25 ? Math.sin((t - 2.25) * 9) * 0.05 * clamp(1 - (t - 2.25)) : 0, fall = clamp((t - 2.95) / 0.75), a = lean0 * (1 - ease(go)) - 0.02 * go + think - fall ** 2.4 * 1.5, down = t > 3.7, bump = down ? Math.max(0, 0.45 - (t - 3.7)) : 0, foot: P = [0.9, 0.05];
  const L = 6.3, up = 0.5 + 2.4 * clamp(t / 1.7), rung = 0.48, hang = 0.62;
  g.save(); g.translate(0, Math.sin(t * 60) * bump * 0.4);
  const lift = fall ** 3 * 1.1; g.save(); g.translate(foot[0], GROUND - foot[1] - lift); g.rotate(a); g.strokeStyle = C.cream; g.lineWidth = 0.13; g.lineCap = 'round'; for (const s of [-0.12, 0.12]) { g.beginPath(); g.moveTo(s, 0); g.lineTo(s * 0.7, -L); g.stroke(); } g.lineWidth = 0.09; for (let i = 1; i < L / rung; i++) { g.beginPath(); g.moveTo(-0.3, -i * rung); g.lineTo(0.3, -i * rung); g.stroke(); } g.restore();
  const climb = up + Math.abs(Math.sin(t * 7)) * 0.05 * (t < 1.7 ? 1 : 0), alt = t < 1.7 ? Math.sin(t * 7) * 0.24 : 0.1, flail = t > 2.25 && t < 3.7 ? Math.sin(t * 22) : 0;
  const p = step({ x: -hang, y: climb + 1.5, lean: 0.12 - (t > 2.25 ? 0.2 : 0), head: t > 1.75 && t < 2.9 ? 0.35 : -0.2, f1: [-0.12, climb + alt + 0.1], f2: [-0.12, climb - alt], a1: 0.1, a2: 0.1, h1: [0.62, 0.35 - alt], h2: t > 2.3 ? [-0.8 - flail * 0.2, 0.9 + flail * 0.4] : [0.62, 0.35 + alt], k1: 1, k2: 1, wind: fall });
  g.save(); g.translate(foot[0], GROUND - lift); g.rotate(a); g.scale(1, -1); drawMan(g, p, { ink: C.ink, paper: C.petrol, accent: C.tomato, lamp: '#ffe9a0' }); g.restore();
  g.restore();
  if (down) for (let i = 0; i < 3; i++) { const q = t - 3.7; g.strokeStyle = C.cream; g.lineWidth = 0.09; g.beginPath(); g.arc(-4.6, GROUND, 0.6 + i * 0.6 + q * 2.6, Math.PI * 1.08, Math.PI * 1.92); if (q < 0.6) g.stroke(); }
  split(v, v.round ? 'ANOTHER' : 'A', { x: v.round ? -4 : -5.6, y: 2.4, size: v.round ? 1.5 : 2.2, color: C.mustard, at: 0.2, out: 2.95, tilt: 0.06, max: 6 });
  split(v, 'LADDER', { x: -4, y: 4.7, size: 2.3, color: C.cream, at: 0.5, out: 3.1, tilt: 0.08, max: 7.4 });
} };

const noPlan: Scene = { bg: C.cream, len: 4.4, draw(v) {
  const { g, W, t } = v;
  for (let i = 5; i > 0; i--) blob(g, [C.tomato, C.mustard, C.petrol, C.plum, C.cream][i - 1]!, () => g.arc(4.1, GROUND, 1.1 + i * 0.95, Math.PI, 0)); // half a sunset
  floor(v, C.plum);
  type(v, v.round ? 'STILL' : 'NO', { x: -4.3, y: 3.5, size: 2.9, color: C.tomato, from: 'drop', at: 0.25, max: 6.8 }); type(v, 'PLAN', { x: -4.3, y: 6.4, size: 2.9, color: C.ink, from: 'rise', at: 0.6, max: 6.8 });
  if (v.round) type(v, 'no', { x: -7, y: 4.4, size: 0.9, color: C.petrol, font: FORM, from: 'pop', at: 0.9 });
  const slip = 2.35, T = t - slip;
  if (T < 0) { // reads it, turns it, turns it again
    const q = t < 0.9 ? 0 : t < 1.7 ? ease(clamp((t - 0.9) / 0.25)) : 1 + ease(clamp((t - 1.7) / 0.25)), k: Key[] = [{ t: 0, h1: [1.05, -0.35], h2: [0.95, -0.55], head: 0.22 }, { t: 0.9, head: 0.22 }, { t: 1.15, head: -0.12, how: 'snap' }, { t: 1.7, head: -0.12 }, { t: 1.95, head: 0.42, how: 'snap' }, { t: 2.2, head: 0.42, lean: 0.03, f1: [0.25, 0.14] }, { t: slip, head: 0.1, lean: -0.12, f1: [0.75, 0.4] }];
    const w = man(v, pose(k, t), { paper: C.mustard }, 3.2); plan(g, [w.hand1[0] + 0.45, w.hand1[1] - 0.1], -0.15 + q * Math.PI * 0.5, 1);
    blob(g, C.tomato, () => g.ellipse(4.15, GROUND - 0.05, 0.42, 0.09, 0, 0, TAU)); return;
  }
  const k: Key[] = [{ t: 0, x: 0, y: 2.3, lean: -0.12, head: 0, f1: [0.75, 0.4], f2: [-0.2, 0.14], h1: [1, -0.3], h2: [0.9, -0.5], a1: 0.4, a2: 0 },
    { t: 0.28, x: 0.1, y: 2.75, lean: -1.15, head: 0.5, f1: [2.0, 3.6], f2: [1.6, 3.0], h1: [0.3, 1.5], h2: [-1, 1], a1: 1.4, a2: 1.2, wind: 1, how: 'snap' },
    { t: 0.62, x: 0, y: 0.52, lean: -1.52, head: 0.25, f1: [1.95, 1.5], f2: [1.8, 1.0], h1: [0.9, 0.9], h2: [-0.6, 0.4], a1: 1.5, a2: 1.3, wind: 0.2, how: 'hang' },
    { t: 0.8, y: 0.62, f1: [2.1, 0.85], f2: [2.05, 0.6] }, { t: 1.0, y: 0.42, x: 0, f1: [2.1, 0.2], f2: [1.7, 0.2], a1: 1.2, a2: 1.35, h1: [0.75, -0.6], h2: [-0.4, -0.25], wind: 0 }, { t: 1.55, h1: [0.75, -0.6] }, { t: 1.75, h1: [0.35, 1.55], how: 'snap' }, { t: 2.05, h1: [0.35, 1.5] }];
  const w = man(v, pose(k, T), { paper: C.mustard }, 3.2);
  const drop = clamp(T / 1.35), px = 4.4 - 2.9 * drop + Math.sin(T * 6) * 0.7 * (1 - drop), py = 3.6 - Math.sin(Math.min(1, T * 2) * 1.57) * 1.5 + drop ** 2 * 4.6; // the plan comes home
  if (drop < 1) plan(g, [px, py], Math.sin(T * 5) * 0.7, 1); else plan(g, [w.head[0], w.head[1] - 0.42], 0.04, 0.3);
} };
function plan(g: G, at: P, a: number, h: number) { // blueprint of nothing in particular
  g.save(); g.translate(at[0], at[1]); g.rotate(a); g.scale(1, h); g.fillStyle = C.petrol; g.fillRect(-1, -0.72, 2, 1.44); g.strokeStyle = C.cream; g.lineWidth = 0.06; g.strokeRect(-0.85, -0.57, 1.7, 1.14);
  g.beginPath(); g.moveTo(-0.65, 0.1); g.lineTo(-0.3, 0.1); g.lineTo(-0.2, -0.2); g.lineTo(0, 0.4); g.lineTo(0.15, -0.3); g.lineTo(0.25, 0.1); g.lineTo(0.6, 0.1); g.moveTo(0.42, -0.4); g.arc(0.3, -0.4, 0.12, 0, TAU); g.stroke(); g.restore();
}

const oneWire: Scene = { bg: C.plum, len: 4.6, draw(v) {
  const { g, W, t } = v, on = t > 1.95 && t < 3.0, f = Math.floor(t * 12) & 1, bg = on ? (f ? C.mustard : C.cream) : C.plum;
  if (on) { g.fillStyle = bg; g.fillRect(-W - 1, -9, W * 2 + 2, 30); for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU + f * 0.2; shape(g, f ? C.cream : C.mustard, [[-3.3, 3.2], [-3.3 + Math.cos(a) * 30, 3.2 + Math.sin(a) * 30], [-3.3 + Math.cos(a + 0.2) * 30, 3.2 + Math.sin(a + 0.2) * 30]]); } }
  else { blob(g, '#552a4a', () => g.arc(-3.6, 5, 4.4, 0, TAU)); }
  floor(v, on ? C.tomato : '#2c1426');
  const word = on ? C.ink : C.cream, j = on ? 0.35 : 0;
  type(v, v.round ? 'THE SAME' : 'ONE', { x: 3.7, y: 3.2, size: 2.3, color: on ? C.tomato : C.mustard, from: 'right', at: 0.2, jolt: j, max: 6.8 }); type(v, 'WIRE', { x: 3.7, y: 6.1, size: 3.0, color: word, from: 'left', at: 0.5, jolt: j, max: 7.2 });
  const s = Math.sin(t * 34) * 0.13, k: Key[] = [{ t: 0, h1: [0.3, -1.4], head: -0.35, f1: [0.3, 0.14] }, { t: 0.45, head: -0.4 }, { t: 0.75, h1: [0.95, 0.75], head: -0.3, how: 'snap' }, { t: 1.0, h1: [0.95, 0.75] }, { t: 1.2, h1: [0.45, -0.1], head: 0.15, how: 'snap' }, { t: 1.55, h1: [0.45, -0.1], head: 0.15, y: 2.3 }, { t: 1.95, h1: [1.0, 1.25], head: -0.3, y: 2.38, how: 'hang' }];
  let p = pose(k, t), hair = 0;
  if (on) { hair = 1; p = step({ x: s, y: 2.75 + Math.abs(s), lean: s, head: -s * 2, h1: [1.0, 1.05], h2: [-1.35, 0.5 + s * 4], f1: [0.95 + s, 0.55 + s * 2], f2: [-0.95 - s, 0.6 - s * 2], a1: 0.5, a2: -0.4 }); }
  if (t >= 3) { hair = 1; p = pose([{ t: 0, y: 2.6, h1: [0.9, 1], h2: [-1, 0.4], f1: [0.7, 0.3], f2: [-0.6, 0.3] }, { t: 0.2, y: 2.2, h1: [0.35, -1.5], h2: [-0.3, -1.5], f1: [0.25, 0.14], f2: [-0.25, 0.14], how: 'snap' }, { t: 0.6, h1: [0.35, -1.5], head: 0 }, { t: 0.85, h1: [0.95, 1.1], head: -0.2, how: 'snap' }, { t: 1.6, h1: [0.95, 1.1] }], t - 3); }
  const w = man(v, p, { paper: on ? C.cream : C.plum, accent: C.mustard, bones: on, hair }, -3.8);
  const free: P = [-2.2 + Math.sin(t * 2) * 0.12, 2.2], e: P = t > 1.92 && t < 3.03 ? w.hand1 : free; // the wire
  g.strokeStyle = on ? C.tomato : C.mustard; g.lineWidth = 0.13; g.lineCap = 'round'; g.beginPath(); g.moveTo(-1.2, -6); g.bezierCurveTo(-1.2, 0, e[0] + 1.1, e[1] - 1.6, e[0], e[1]); g.stroke();
  if (on) star(g, e, 0.55 + f * 0.3, C.tomato, t * 9);
  if (t >= 3.05) for (let i = 0; i < 4; i++) { const a = t - 3.05 - i * 0.22; if (a > 0) { g.strokeStyle = '#8a6a86'; g.lineWidth = 0.13; g.beginPath(); for (let y = 0; y < 8; y++) { const q = w.head[1] - 1.1 - a * 1.1 - y * 0.11; g.lineTo(w.head[0] + (i - 1.5) * 0.28 + Math.sin(y * 0.9 + a * 5 + i) * 0.13, q); } g.stroke(); } }
} };
function star(g: G, at: P, r: number, c: string, spin: number) { shape(g, c, Array.from({ length: 16 }, (_, i) => { const a = (i / 16) * TAU + spin, q = i & 1 ? r * 0.4 : r * (0.8 + noise(i + Math.floor(spin)) * 0.5); return [at[0] + Math.cos(a) * q, at[1] + Math.sin(a) * q] as P; })); }

const neighbors: Scene = { bg: C.sky, len: 4.4, draw(v) {
  const { g, W, t } = v, hit = 2.75;
  shape(g, C.tomato, [[-0.6, -6], [8.6, -6], [8.6, GROUND], [-0.6, GROUND]]); floor(v, C.petrol);
  for (let i = 0; i < 6; i++) { // each window opens on an opinion
    const x = 0.2 + (i % 3) * 2.75, y = 1.05 + (i > 2 ? 3.3 : 0), at = [0.7, 0.35, 1.2, 1.5, 0.95, 1.8][i]!, o = back((t - at) / 0.3); g.fillStyle = C.rust; g.fillRect(x - 0.1, y - 0.1, 2.3, 2.5); g.fillStyle = t > at ? C.mustard : '#6d1f14'; g.fillRect(x, y, 2.1, 2.3);
    if (t < at || i === 3) continue; g.save(); g.beginPath(); g.rect(x, y - 0.6, 2.1, 2.9); g.clip(); const yell = Math.sin(t * (13 + i * 2) + i) > 0 ? 1 : 0; g.translate(x + 1.05, y + 2.35 + (1 - o) * 2.4 - yell * 0.1); face(g, i, yell); g.restore();
  }
  type(v, v.round ? 'THE SAME' : 'THE', { x: -4.5, y: 0.95, size: 1.0, color: C.cream, from: 'left', at: 0.2, max: 6.4 }); type(v, 'NEIGHBORS', { x: -4.55, y: 2.12, size: 1.6, color: C.ink, from: 'left', at: 0.4, max: 6.7 });
  // he takes it for applause
  const k: Key[] = [{ t: 0, h1: [0.3, -1.5], h2: [-0.2, -1.5] }, { t: 1.1, head: -0.35 }, { t: 1.3, h1: [0.75, 0.1], head: -0.3, how: 'snap' }, { t: 1.7, lean: 0, h2: [-0.2, -1.5], head: -0.2 }, { t: 2.05, lean: 1.05, head: 0.1, h1: [0.1, -0.9], h2: [-1.1, 0.7], x: -0.2, how: 'snap' }, { t: 2.45, lean: 1.05, head: 0.1, h2: [-1.1, 0.7], x: -0.2 }, { t: hit, lean: 0.05, head: -0.1, h1: [0.9, 1.1], h2: [-0.9, 1.1], x: 0 }, { t: hit + 0.12, lean: -0.35, head: -0.3, y: 2.2, how: 'snap' }, { t: hit + 0.55, lean: 0.05, head: 0, y: 2.3, h1: [0.9, 1.1] }, { t: hit + 0.8, h1: [0.5, 0.15], how: 'snap' }, { t: 4.4, h1: [0.5, 0.15] }];
  const w = man(v, pose(k, t), { paper: C.sky }, -4.6, 0.75), T = t - 2.05; // a pot, from the fourth window, with regards
  if (T > 0 && t < hit) { const q = T / (hit - 2.05), px = 1.2 + (w.head[0] - 1.2) * q, py = 5.2 - Math.sin(q * Math.PI) * 3.4 + (w.head[1] - 5.2) * q; pot(g, [px, py], T * 9); }
  if (t >= hit) { pot(g, [w.head[0] - 0.05, w.head[1] - 0.84], 0.1); star(g, [w.head[0] + 0.7, w.head[1] - 1], Math.max(0, 0.5 - (t - hit)) * 1.6, C.mustard, 1); }
} };
function pot(g: G, p: P, a: number) { g.save(); g.translate(p[0], p[1]); g.rotate(a); g.scale(0.85, 0.85); shape(g, C.rust, [[-0.42, -0.3], [0.42, -0.3], [0.3, 0.35], [-0.3, 0.35]]); g.fillRect(-0.48, -0.42, 0.96, 0.2); g.strokeStyle = C.leaf; g.lineWidth = 0.12; g.lineCap = 'round'; for (const s of [-1, 0, 1]) { g.beginPath(); g.moveTo(0, -0.4); g.quadraticCurveTo(s * 0.1, -0.8, s * 0.4, -1); g.stroke(); } blob(g, C.cream, () => g.arc(0.02, -1.05, 0.18, 0, TAU)); g.restore(); }
function face(g: G, i: number, yell: number) {
  const n = i % 3; g.fillStyle = C.ink; g.beginPath(); g.ellipse(0, 0.1, 1.0, 1.0, 0, Math.PI, 0); g.fill(); g.beginPath(); g.ellipse(0, -1.25, 0.5, 0.6, 0, 0, TAU); g.fill();
  if (n === 0) shape(g, C.ink, [[-0.62, -0.6], [-0.66, -1.5], [0, -2.05], [0.66, -1.5], [0.62, -0.6], [0, -0.35]]); // scarf
  if (n === 1) for (let k = 0; k < 6; k++) { g.beginPath(); g.arc(-0.55 + k * 0.22, -1.72 - Math.sin((k / 5) * Math.PI) * 0.18, 0.2, 0, TAU); g.fill(); } // curlers
  if (n === 2) { g.fillRect(-0.52, -1.95, 1.04, 0.34); shape(g, C.ink, [[-0.75, -1.62], [0.75, -1.62], [0.6, -1.5], [-0.6, -1.5]]); }
  g.fillStyle = C.mustard; g.beginPath(); g.ellipse(0, -0.98, 0.2, 0.05 + yell * 0.17, 0, 0, TAU); g.fill(); g.strokeStyle = C.mustard; g.lineWidth = 0.07; g.beginPath(); g.moveTo(-0.32, -1.46); g.lineTo(-0.1, -1.34); g.moveTo(0.32, -1.46); g.lineTo(0.1, -1.34); g.stroke();
  g.fillStyle = C.ink; g.save(); g.translate(0.75, -0.55); g.rotate(-0.5 + yell * 0.35); g.beginPath(); g.ellipse(0, -0.5, 0.17, 0.6, 0, 0, TAU); g.arc(0, -1.1, 0.24, 0, TAU); g.fill(); g.restore();
}

const theFloor: Scene = { bg: C.leaf, len: 4.6, draw(v) {
  const { g, W, t } = v;
  blob(g, '#6d8c40', () => g.arc(-1, 9.4, 7.2, 0, TAU)); blob(g, '#80a04c', () => g.arc(-1, 9.4, 5.2, 0, TAU)); floor(v, C.mustard);
  type(v, 'SPECIAL APPEARANCE BY', { x: 0, y: 1.55, size: 0.72, color: C.cream, font: FORM, from: 'drop', at: 0.2, tilt: 0.02 });
  const met = 2.3; type(v, v.round ? 'THE FLOOR AGAIN' : 'THE FLOOR', { x: 0, y: 3.9, size: 2.7, color: C.ink, from: 'rise', at: met - 0.15, max: 13.4, jolt: t < met + 0.5 && t > met ? 0.15 : 0 });
  if (t < 1.7) { man(v, step(walk(-W - 0.6, (W + 0.2) / 5, (t / 1.7) * 5, 0.9)), { paper: C.leaf }); return; }
  const T = t - 1.7, slide = 1 - (1 - clamp((T - 0.6) / 1.1)) ** 3, k: Key[] = [{ t: 0, x: 0, y: 2.3, lean: 0.3, f1: [0.3, 0.14], f2: [-0.5, 0.3], h1: [0.6, -1], h2: [-0.6, -1] },
    { t: 0.3, y: 2.35, lean: 0.75, head: -0.4, f1: [0.1, 0.2], f2: [-1.5, 1.1], a2: -0.9, h1: [1.4, 0.5], h2: [0.6, 1.2], wind: 0.6 }, { t: 0.6, x: 0.9, y: 0.52, lean: 1.5, head: -0.55, f1: [-1.2, 0.3], f2: [-1.2, 0.9], a1: -1.4, a2: -1.9, h1: [1.5, 0.1], h2: [1.3, 0.05], wind: 1, how: 'hang' },
    { t: 1.7, y: 0.45, f1: [-1.3, 0.2], f2: [-1.25, 0.3], wind: 0.2, h1: [1.5, 0.05] }, { t: 2.15, h1: [1.4, 0.05], head: -0.55 }, { t: 2.3, h1: [0.6, 1.3], head: -0.8, how: 'snap' }, { t: 2.9, h1: [0.6, 1.3] }];
  man(v, pose(k, T), { paper: C.leaf }, -0.9 + slide * 2.2);
  if (T > 0.6 && T < 1.7) { g.strokeStyle = C.cream; g.lineWidth = 0.08; for (let i = 0; i < 3; i++) { const x = -1.9 + slide * 2.2 - i * 0.5; g.beginPath(); g.moveTo(x, GROUND - 0.25 - i * 0.3); g.lineTo(x - 0.9 * (1 - slide) - 0.2, GROUND - 0.25 - i * 0.3); g.stroke(); } }
} };

const officer: Scene = { bg: C.tomato, len: 4.6, draw(v) {
  const { g, W, t } = v;
  for (let i = 0; i < 9; i++) shape(g, i & 1 ? '#c23a20' : '#dc5030', [[-W + i * W * 0.25, -6], [-W + (i + 1) * W * 0.25, -6], [-W + (i + 1) * W * 0.25, GROUND], [-W + i * W * 0.25, GROUND]]);
  floor(v, C.ink);
  type(v, 'AND', { x: 4.2, y: 2.1, size: 1.3, color: C.ink, from: 'drop', at: 0.3 }); type(v, v.round ? 'THE OTHER' : 'ONE', { x: 4.2, y: 4.1, size: 2.1, color: C.mustard, from: 'right', at: 0.5, max: 6.8 }); type(v, 'OFFICER', { x: 4.0, y: 6.0, size: 2.1, color: C.cream, from: 'left', at: 0.8, max: 6.6 });
  const come = ease(clamp((t - 0.7) / 1.3)), x = -W - 2.5 + come * (W - 3.2), bob = Math.abs(Math.sin(t * 6)) * 0.1 * (come < 1 ? 1 : 0); // he does not hurry
  const grab = back((t - 2.1) / 0.3) * (t > 2.1 ? 1 : 0), run = clamp((t - 3.1) / 0.9);
  if (run > 0) { const n = run * 6; man(v, step({ ...walk(0, 1.35, n, 0.1), lean: 0.4, wind: 0.9 }), { paper: C.tomato, accent: C.mustard }, -2.9 + 0, 1); }
  else man(v, pose([{ t: 0, h1: [0.9, 0.9], h2: [-0.2, -0.7], head: -0.2 }, { t: 1.2, h1: [0.9, 0.9] }, { t: 1.4, h1: [0.9, 0.4], how: 'snap' }, { t: 1.6, h1: [0.9, 0.9], how: 'snap' }, { t: 2.1, y: 2.3, h1: [0.9, 0.9] }, { t: 2.2, y: 2.12, h1: [0.3, -1.2], head: -0.1, how: 'snap' }, { t: 2.55, lean: 0.03, head: -0.1, x: 0 }, { t: 2.75, lean: -0.1, head: -0.35, how: 'snap' }, { t: 3.1, lean: 0.35, x: 0.05 }], t), { paper: C.tomato, accent: C.mustard }, -3.4);
  g.save(); g.translate(x, GROUND - bob); shape(g, C.plum, [[-1.5, 0], [-1.35, -3], [-1.0, -5.3], [0.7, -5.4], [1.15, -3], [1.35, 0]]); shape(g, C.plum, [[-0.55, -5.2], [-0.6, -6.6], [0.45, -6.6], [0.62, -6.15], [0.9, -5.95], [0.55, -5.8], [0.5, -5.2]]); shape(g, C.plum, [[-0.85, -6.5], [-1, -7.15], [0.2, -7.45], [0.95, -7.1], [0.6, -6.55], [1.05, -6.35], [1.0, -6.25]]); blob(g, C.mustard, () => g.arc(0.35, -6.95, 0.14, 0, TAU));
  for (let i = 0; i < 4; i++) blob(g, C.mustard, () => g.arc(0.55 + i * 0.09, -4.6 + i * 0.85, 0.09, 0, TAU));
  const hx = 0.4 + grab * 1.15, hy = -3.1 - grab * 1.1; g.strokeStyle = C.tomato; g.lineCap = 'round'; for (const [c, lw] of [[C.tomato, 0.85], [C.plum, 0.72]] as const) { g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); g.moveTo(-0.15, -4.8); g.quadraticCurveTo(0.2, -3.2, hx, hy); g.stroke(); } blob(g, C.ink, () => g.arc(hx + 0.12, hy, 0.38, 0, TAU));
  if (run > 0) { g.fillStyle = C.cream; shape(g, C.cream, [[hx - 0.1, hy - 0.1], [hx + 0.55, hy], [hx + 0.75, hy + 1.6], [hx + 0.35, hy + 1.3], [hx - 0.1, hy + 1.7]]); type({ ...v, t: t - 3.1 }, 'his good sleeve', { x: hx + 0.4, y: hy + 2.3, size: 0.42, color: C.cream, font: FORM, from: 'pop', tilt: 0 }); }
  g.restore();
} };

const REEL: Scene[] = [presents, aMan, aLadder, noPlan, oneWire, neighbors, theFloor, officer], LOOP = REEL.slice(1);
const SUM = (a: Scene[]) => a.reduce((s, x) => s + x.len, 0);
export const FIRST = REEL[0]!.len, STARTS = REEL.map((_, i) => SUM(REEL.slice(0, i)));
function sceneAt(t: number): [Scene, number, number, Scene | null] {
  let round = 0; if (t >= SUM(REEL)) { t -= SUM(REEL); round = 1 + Math.floor(t / SUM(LOOP)); t %= SUM(LOOP); }
  const list = round ? LOOP : REEL; let i = 0; while (t >= list[i]!.len) t -= list[i++]!.len;
  return [list[i]!, t, round, i ? list[i - 1]! : round ? LOOP[LOOP.length - 1]! : null];
}

export interface Film { /** seconds since the first frame, loaded part 0..1, seconds since the spark got home or -1 */ draw(t: number, part: number, out: number): void; size(w: number, h: number): void }
export function createFilm(canvas: HTMLCanvasElement | OffscreenCanvas, tile: (w: number, h: number) => HTMLCanvasElement | OffscreenCanvas, calm = false): Film {
  const g = canvas.getContext('2d', { alpha: false }) as G, grain: (HTMLCanvasElement | OffscreenCanvas)[] = [];
  for (let k = 0; k < 3; k++) { const c = tile(256, 256), q = c.getContext('2d') as G, d = q.createImageData(256, 256); for (let i = 0; i < d.data.length; i += 4) { const n = noise(i * 0.013 + k * 91.7); d.data[i] = d.data[i + 1] = d.data[i + 2] = n > 0.5 ? 255 : 0; d.data[i + 3] = Math.abs(n - 0.5) * 58; } q.putImageData(d, 0, 0); grain.push(c); }
  let w = 1, h = 1;
  function wire(v: View, part: number, out: number): void { // the fuse is a wire, naturally
    const a = -v.W + 0.7, b = v.W - 1.7, y = (x: number) => 8.42 + Math.sin(x * 0.9) * 0.05 + Math.sin(x * 0.31 + 1) * 0.07, at = a + (b - a) * part;
    const line = (x0: number, x1: number, c: string, lw: number) => { if (x1 - x0 < 0.02) return; g.strokeStyle = c; g.lineWidth = lw; g.lineCap = 'round'; g.beginPath(); for (let x = x0; x < x1; x += 0.2) g.lineTo(x, y(x)); g.lineTo(x1, y(x1)); g.stroke(); };
    line(a, b + 0.5, C.ink, 0.27); line(at, b + 0.5, C.mustard, 0.13); line(a, at, C.tomato, 0.07);
    for (let i = 0; i < 9; i++) { const x = a + ((i + 0.5) / 9) * (b - a); g.fillStyle = C.ink; g.fillRect(x - 0.09, y(x) - 0.2, 0.18, 0.44); g.fillStyle = C.cream; g.fillRect(x - 0.05, y(x) - 0.13, 0.1, 0.26); }
    const lx = b + 0.85, ly = 8.36, lit = out >= 0; blob(g, C.ink, () => g.arc(lx, ly, 0.5, 0, TAU)); blob(g, lit ? '#fff3c4' : C.cream, () => g.arc(lx, ly, 0.39, 0, TAU)); g.strokeStyle = lit ? C.tomato : C.ink; g.lineWidth = 0.06; g.beginPath(); g.moveTo(lx - 0.3, ly); g.lineTo(lx - 0.12, ly - 0.14); g.lineTo(lx, ly + 0.12); g.lineTo(lx + 0.12, ly - 0.14); g.lineTo(lx + 0.3, ly); g.stroke();
    if (!lit) { const f = Math.floor(v.t * 12); star(g, [at, y(at)], 0.42 + noise(f) * 0.2, C.ink, f); star(g, [at, y(at)], 0.32 + noise(f) * 0.16, '#fff3c4', f); for (let i = 0; i < 4; i++) { const n = noise(f + i * 9), q = 0.4 + n * 0.7, an = -Math.PI * noise(f * 3 + i); blob(g, C.mustard, () => g.arc(at + Math.cos(an) * q, y(at) + Math.sin(an) * q, 0.05, 0, TAU)); } }
  }
  return {
    size(a, b) { w = canvas.width = Math.max(1, Math.round(a)); h = canvas.height = Math.max(1, Math.round(b)); },
    draw(time, part, out) {
      const fr = Math.floor(time * 24), t = fr / 24, n = noise(fr), u = Math.min(h / 9, w / 15.4), W = w / 2 / u; // 24 pictures a second
      const [s, local, round, was] = sceneAt(t), weave = calm ? 0 : 1;
      g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = s.bg; g.fillRect(0, 0, w, h);
      g.setTransform(u, 0, 0, u, w / 2 + weave * u * 0.018 * (noise(fr * 3) - 0.5 + Math.sin(t * 1.7)), h / 2 - 4.5 * u + weave * u * 0.02 * (noise(fr * 5) - 0.5 + Math.sin(t * 2.3)));
      const v: View = { g, W, t: local, round }; g.save(); s.draw(v); g.restore();
      if (was && local < 0.36) { // the old card tears into bands and leaves
        for (let i = 0; i < 5; i++) { const k = ease(clamp((local - i * 0.03) / 0.24)), top = -6 + i * 4.2, d = (i & 1 ? 1 : -1) * k * (W * 2 + 3); shape(g, i % 2 ? was.bg : C.ink, [[-W - 1 + d, top], [W + 1 + d, top + 0.25], [W + 1 + d, top + 4.4], [-W - 1 + d, top + 4.2]]); }
      }
      wire(v, clamp(part), out);
      g.setTransform(1, 0, 0, 1, 0, 0);
      const px = Math.max(1, Math.round(u / 62)); // grain the size of film, whatever the screen
      g.globalAlpha = 0.62; const gr = grain[fr % 3]!, ox = Math.floor(noise(fr + 1) * 256) * px, oy = Math.floor(noise(fr + 2) * 256) * px; g.imageSmoothingEnabled = false;
      for (let y = -oy; y < h; y += 256 * px) for (let x = -ox; x < w; x += 256 * px) g.drawImage(gr, x, y, 256 * px, 256 * px); g.globalAlpha = 1;
      if (!calm) {
        g.fillStyle = `rgba(20,10,0,${(0.035 * n).toFixed(3)})`; g.fillRect(0, 0, w, h);
        if (noise(Math.floor(fr / 17)) > 0.45) { const x = (noise(Math.floor(fr / 17) + 7) + Math.sin(fr) * 0.0006) * w; g.fillStyle = 'rgba(255,245,215,.34)'; g.fillRect(x, 0, Math.max(1, u * 0.018), h); }
        for (let i = 0; i < 3; i++) if (noise(fr * 2 + i) > 0.72) { g.fillStyle = noise(fr + i * 5) > 0.5 ? 'rgba(20,12,6,.7)' : 'rgba(255,248,225,.75)'; g.beginPath(); g.ellipse(noise(fr * 7 + i) * w, noise(fr * 11 + i) * h, u * 0.05 * (0.5 + noise(fr + i)), u * 0.022, noise(fr) * 6, 0, TAU); g.fill(); }
      }
      if (out >= 0) { const f = clamp(out / 0.16), d = clamp((out - 0.2) / 0.3); g.fillStyle = calm ? `rgba(20,16,12,${d})` : out < 0.2 ? `rgba(255,243,196,${f})` : `rgb(${Math.round(255 - 235 * d)},${Math.round(243 - 227 * d)},${Math.round(196 - 184 * d)})`; g.fillRect(0, 0, w, h); }
    },
  };
}
