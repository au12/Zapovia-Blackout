/** Detailed meshes for everything a hand can touch, built from simple shapes. Body space: origin and axes match the colliders in src/world. */
import * as THREE from 'three';
import type { Ctx, FlatId, Vec3 } from '../contract';
import { DOORS, LEVERS, PANEL, STUDS } from '../layout';
import type { WorldX } from '../world';
import type { Batch, Slot } from './batch';
import { bevelBox } from './geo';
import { print } from './materials';
import { TOYS, line } from './toys';

type V = Vec3;
const Q = Math.PI / 2, TAU = Math.PI * 2;
// the look of each part, in the art module's names
const STEEL = 'steel', IRON = 'metal:#2c2c2e', RUST = 'rust:#c9935f', PAINT = 'cabinet', COPPER = 'copper', BRASS = 'brass', BLACK = 'bakelite:#1c1b1a', BROWN = 'bakelite', WOOD = 'wood', RUBBER = 'rubber', LEATHER = 'leather', CLOTH = 'cloth:#6b6038', PAPER = 'paper', WHITE = 'ceramic', ENAMEL = 'enamel', GLASS = 'glass', RED = 'plastic:#a62b1f', BLUE = 'plastic:#3f78c8', CREAM = 'plastic:#d9d3c0', GRAY = 'plastic:#77766c', TEA = 'plastic:#9a4d1c', VODKA = 'glass:#e4f4f6', SOOT = 'plastic:#15120f', AMBER = 'plastic:#e0a32e', MEAT = 'plastic:#8c3b2e', GREEN = 'plastic:#5f8f3a';

/** corners for a round thing of this radius: enough to look round from a nose away, no more */
const round = (r: number) => (r < 0.004 ? 6 : r < 0.012 ? 12 : r < 0.03 ? 20 : r < 0.06 ? 28 : 40);
const SMALL = 0.03;
/** Collects shapes and hands them to the batch. */
export class Maker {
  private readonly slot: Slot;
  constructor(readonly id: string, private readonly batch: Batch, private readonly cast: boolean, on = false) { this.slot = batch.slot(id, null, on); }
  private give(geo: THREE.BufferGeometry, m: string, slot: Slot) { geo.computeBoundingSphere(); this.batch.add(geo, m, slot, this.cast && !m.startsWith('stain') && m !== SOOT && geo.boundingSphere!.radius > SMALL); }
  put(geo: THREE.BufferGeometry, m: string, at: V = [0, 0, 0], rot: V = [0, 0, 0], slot = this.slot): this { this.give(geo.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot)).setPosition(...at)), m, slot); return this; }
  /** a part that moves or changes on its own: it gets slot `id:name` */
  lone(name: string, geo: THREE.BufferGeometry, m: string, at: V = [0, 0, 0]): Slot { const s = this.batch.slot(`${this.id}:${name}`, this.slot); s.position.set(...at); this.batch.add(geo, m, s, false); return s; }
  box(w: number, h: number, d: number, m: string, at?: V, rot?: V) { return this.put(bevelBox(w, h, d), m, at, rot); }
  /** cylinder along Y; `z` = along Z instead */
  tube(top: number, bottom: number, h: number, m: string, at?: V, z = false, sides = round(Math.max(top, bottom))) { return this.put(new THREE.CylinderGeometry(top, bottom, h, sides), m, at, z ? [Q, 0, 0] : [0, 0, 0]); }
  shell(top: number, bottom: number, h: number, m: string, at?: V, sides = round(Math.max(top, bottom))) { return this.put(new THREE.CylinderGeometry(top, bottom, h, sides, 1, true), m, at); }
  ring(r: number, t: number, m: string, at?: V, rot?: V, arc = TAU) { return this.put(new THREE.TorusGeometry(r, t, t < 0.002 ? 4 : 6, Math.max(6, Math.round((round(r) * 1.2 * arc) / TAU)), arc), m, at, rot); }
  ball(r: number, m: string, at?: V) { return this.put(new THREE.SphereGeometry(r, round(r), Math.max(4, round(r) - 4)), m, at); }
  turned(m: string, ...p: [number, number][]) { return this.put(new THREE.LatheGeometry(p.map(([x, y]) => new THREE.Vector2(x, y)), 40), m); }
  wire(r: number, m: string, ...p: V[]) { return this.put(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p.map((v) => new THREE.Vector3(...v))), (p.length - 1) * (r < 0.0025 ? 4 : 10), r, r < 0.0025 ? 4 : 8), m); }
  /** a printed plate facing +Z, `px` pixels wide */
  print(w: number, h: number, at: V, px: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, rot?: V) { const r = print(px, Math.round((px * h) / w), draw), g = new THREE.PlaneGeometry(w, h), U = g.attributes.uv!; for (let i = 0; i < 4; i++) U.setXY(i, r[0] + U.getX(i) * (r[2] - r[0]), r[1] + U.getY(i) * (r[3] - r[1])); return this.put(g, 'print', at, rot); }
  /** a slotted screw facing +Z */
  screw(x: number, y: number, z: number, r = 0.007) { this.tube(r, r, 0.004, STEEL, [x, y, z], true, 8); return this.box(r * 1.6, r * 0.3, 0.001, SOOT, [x, y, z + 0.0021], [0, 0, x * 40 + y * 17]); }
}
type Make = (m: Maker) => void;
/** a soft ragged stain facing +Z, `n` smaller ones around it; same seed, same stain */
const stain = (m: Maker, mat: string, x: number, y: number, z: number, w: number, h: number, seed: number, n = 9, edge: [number, number] = [9, 9]) => {
  if (w > h * 2.6) { const k = Math.ceil(w / (h * 1.9)); for (let i = 0; i < k; i++) stain(m, mat, x - w / 2 + ((i + 0.5) * w) / k, y, z, (w / k) * 1.15, h * (0.7 + 0.5 * Math.abs(Math.sin(seed + i * 2.2))), seed + i, 1, edge); return; }
  const c = mat === SOOT ? 'stain:#080605' : 'stain:#54260f', one = (W: number, H: number, X: number, Y: number, k: number) => { const g = new THREE.PlaneGeometry(W, H), U = g.attributes.uv!, P = g.attributes.position!, a = k * 2.1, o = Math.cos(a), s = Math.sin(a); for (let i = 0; i < 4; i++) { P.setXY(i, Math.max(-edge[0] - X, Math.min(edge[0] - X, P.getX(i))), Math.max(-edge[1] - Y, Math.min(edge[1] - Y, P.getY(i)))); const u = P.getX(i) / W, v = P.getY(i) / H; U.setXY(i, 0.5 + (u * o - v * s) * 0.72, 0.5 + (u * s + v * o) * 0.72); } m.put(g, c, [X, Y, z]); };
  one(w * 1.9, h * 1.9, x, y, seed); for (let i = 0; i < Math.min(3, n); i++) { const a = seed + i * 2.4; one(w * 0.7, h * 0.8, x + Math.cos(a) * w * 0.5, y + Math.sin(a) * h * 0.5, i + seed); }
};

/** specks and scratches of whatever is under the print */
const worn = (g: CanvasRenderingContext2D, w: number, h: number, n: number) => { for (let i = 0; i < n; i++) { const a = Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1, b = Math.abs(Math.sin(i * 78.233) * 12543.123) % 1; g.fillStyle = i % 3 ? 'rgba(70,45,28,.35)' : 'rgba(175,185,165,.55)'; g.fillRect(a * w, b * h, 1 + ((i * 7) % 9), 1 + (i % 4)); } };
const label = (m: Maker, s: string, w: number, h: number, at: V, bg: string, ink: string, rot?: V) => m.print(w, h, at, Math.round(w * 2600), (g, W, H) => { g.fillStyle = bg; g.fillRect(0, 0, W, H); g.fillStyle = ink; line(g, s, W / 2, H * 0.8, H * 0.82); worn(g, W, H, 12); }, rot);

/* ---------- loose things ---------- */
const bottle: Make = (m) => {
  m.turned(GLASS, [0, -0.13], [0.034, -0.13], [0.036, -0.125], [0.036, 0.025], [0.03, 0.05], [0.015, 0.078], [0.0135, 0.112], [0.016, 0.114], [0.016, 0.12]);
  m.lone('fill', new THREE.CylinderGeometry(0.0325, 0.0325, 0.125, 20), VODKA, [0, -0.064, 0]);
  m.shell(0.0368, 0.0368, 0.085, PAPER, [0, -0.05, 0]).shell(0.0371, 0.0371, 0.018, RED, [0, -0.03, 0]).shell(0.0371, 0.0371, 0.005, RED, [0, -0.082, 0]).box(0.004, 0.022, 0.002, RED, [0, -0.06, 0.0368]).box(0.022, 0.004, 0.002, RED, [0, -0.06, 0.0368]);
  m.tube(0.0165, 0.0165, 0.016, STEEL, [0, 0.122, 0]);
};
const glass: Make = (m) => {
  const geo = (t: number, b: number, h: number) => new THREE.CylinderGeometry(t, b, h, 12, 1, true).toNonIndexed(); const f = geo(0.034, 0.026, 0.07); f.computeVertexNormals(); // hard facets
  m.lone('facets', f, GLASS, [0, -0.01, 0]); m.shell(0.034, 0.034, 0.02, GLASS, [0, 0.035, 0]).ring(0.0335, 0.0012, GLASS, [0, 0.045, 0], [Q, 0, 0]).tube(0.026, 0.026, 0.008, GLASS, [0, -0.041, 0], false, 12);
  m.lone('fill', new THREE.CylinderGeometry(0.0305, 0.0245, 0.06, 12), VODKA, [0, -0.007, 0]);
};
const testLamp: Make = (m) => {
  m.tube(0.02, 0.018, 0.1, BLACK, [0, -0.045, 0]); for (const y of [-0.08, -0.06, -0.04, -0.02]) m.ring(0.0195, 0.002, BLACK, [0, y, 0], [Q, 0, 0]);
  m.tube(0.019, 0.02, 0.014, BRASS, [0, 0.01, 0]); m.lone('bulb', new THREE.SphereGeometry(0.0175, 14, 10), AMBER, [0, 0.032, 0]);
  for (let i = 0; i < 4; i++) { const a = i * Q; m.wire(0.0014, STEEL, [Math.cos(a) * 0.019, 0.014, Math.sin(a) * 0.019], [Math.cos(a) * 0.0215, 0.034, Math.sin(a) * 0.0215], [Math.cos(a) * 0.006, 0.056, Math.sin(a) * 0.006]); }
  m.tube(0.006, 0.008, 0.02, BLACK, [0, 0.062, 0]).tube(0.0008, 0.003, 0.04, COPPER, [0, 0.092, 0]);
};
const tape: Make = (m) => { m.turned(RUBBER, [0.034, -0.024], [0.053, -0.025], [0.055, -0.022], [0.055, 0.022], [0.053, 0.025], [0.034, 0.024]).turned(PAPER, [0.034, 0.0245], [0.031, 0.0245], [0.031, -0.0245], [0.034, -0.0245]); for (const r of [0.039, 0.044, 0.049]) m.ring(r, 0.0006, GRAY, [0, 0.0247, 0], [Q, 0, 0]); m.box(0.024, 0.044, 0.0012, RUBBER, [0.012, 0, 0.0552], [0, 0.12, 0]); };
const tea: Make = (m) => {
  m.shell(0.031, 0.029, 0.1, GLASS); m.lone('fill', new THREE.CylinderGeometry(0.029, 0.0275, 0.075, 20), TEA, [0, -0.008, 0]);
  m.tube(0.034, 0.034, 0.004, STEEL, [0, -0.048, 0]).ring(0.033, 0.002, STEEL, [0, 0.012, 0], [Q, 0, 0]).ring(0.033, 0.002, STEEL, [0, -0.03, 0], [Q, 0, 0]);
  for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU, b = a + 0.45; m.wire(0.0013, STEEL, [Math.cos(a) * 0.033, -0.046, Math.sin(a) * 0.033], [Math.cos((a + b) / 2) * 0.034, -0.018, Math.sin((a + b) / 2) * 0.034], [Math.cos(b) * 0.033, 0.012, Math.sin(b) * 0.033]); }
  m.ring(0.021, 0.0032, STEEL, [0.034, -0.014, 0], [0, 0, -Q], Math.PI); m.wire(0.0016, STEEL, [0.012, -0.035, 0], [0.018, 0.03, 0], [0.026, 0.075, 0.004]).ball(0.004, STEEL, [0.026, 0.076, 0.004]);
};
const fork: Make = (m) => { m.box(0.08, 0.007, 0.018, STEEL, [-0.11, 0, 0]).box(0.12, 0.006, 0.009, STEEL, [-0.02, 0, 0]).box(0.03, 0.006, 0.036, STEEL, [0.052, 0, 0]); for (const z of [-0.0155, 0, 0.0155]) m.box(0.078, 0.005, 0.0055, STEEL, [0.103, 0, z]).put(new THREE.ConeGeometry(0.0032, 0.012, 6), STEEL, [0.147, 0, z], [0, 0, -Q]); m.ring(0.005, 0.0015, STEEL, [-0.145, 0, 0], [Q, 0, 0]); };
const pan: Make = (m) => { m.put(new THREE.LatheGeometry([[0, -0.018], [0.08, -0.018], [0.1, 0.018], [0.103, 0.018], [0.083, -0.021], [0, -0.021]].map(([x, y]) => new THREE.Vector2(x, y)), 32), IRON, [-0.067, 0, 0]).put(new THREE.CylinderGeometry(0.076, 0.076, 0.001, 24), SOOT, [-0.067, -0.0172, 0]).box(0.05, 0.008, 0.02, IRON, [0.05, 0.01, 0]).put(new THREE.CapsuleGeometry(0.011, 0.085, 4, 10), WOOD, [0.115, 0.012, 0], [0, 0, Q]).ring(0.007, 0.0018, STEEL, [0.17, 0.012, 0], [Q, 0, 0]); };
const colander: Make = (m) => {
  m.turned(ENAMEL, [0, -0.042], [0.05, -0.04], [0.085, -0.02], [0.102, 0.02], [0.106, 0.047], [0.11, 0.049], [0.106, 0.05], [0.099, 0.02], [0.082, -0.018], [0.048, -0.037], [0, -0.039]).ring(0.045, 0.003, ENAMEL, [0, -0.046, 0], [Q, 0, 0]);
  for (let j = 0; j < 3; j++) for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU + j * 0.2, r = [0.0665, 0.0895, 0.0985][j]!, y = [-0.0305, -0.009, 0.012][j]!; m.put(new THREE.SphereGeometry(0.0042, 6, 3), SOOT, [Math.cos(a) * r, y, Math.sin(a) * r]); }
  for (const x of [-1, 1]) m.ring(0.02, 0.0035, ENAMEL, [x * 0.107, 0.043, 0], [Q, 0, x > 0 ? -Q : Q], Math.PI);
};
/** the lead's plug: pins up, cable down */
const plug: Make = (m) => { m.tube(0.02, 0.017, 0.022, BLACK, [0, 0.022, 0]).tube(0.013, 0.007, 0.05, BLACK, [0, -0.014, 0]).tube(0.0055, 0.006, 0.03, RUBBER, [0, -0.052, 0]); for (const x of [-0.0095, 0.0095]) m.tube(0.0024, 0.0024, 0.032, BRASS, [x, 0.049, 0], false, 10); for (const y of [-0.005, -0.014, -0.023]) m.ring(0.0125 - (0.005 + -y) * 0.1, 0.0012, BLACK, [0, y, 0], [Q, 0, 0]); };
const radio: Make = (m) => {
  m.box(0.236, 0.142, 0.08, BROWN).box(0.24, 0.008, 0.088, BROWN, [0, 0.071, 0]).box(0.24, 0.008, 0.088, BROWN, [0, -0.071, 0]).box(0.128, 0.112, 0.003, CLOTH, [-0.045, 0, 0.0405]);
  for (let i = 0; i < 7; i++) m.box(0.126, 0.004, 0.005, BROWN, [-0.045, -0.045 + i * 0.015, 0.0425]);
  m.box(0.076, 0.036, 0.003, PAPER, [0.07, 0.04, 0.041]).box(0.0015, 0.032, 0.002, RED, [0.082, 0.04, 0.0435]); for (let i = 0; i < 9; i++) m.box(0.001, i % 2 ? 0.006 : 0.011, 0.001, SOOT, [0.038 + i * 0.008, 0.032, 0.043]);
  for (const x of [0.05, 0.092]) m.tube(0.013, 0.014, 0.012, BLACK, [x, -0.02, 0.045], true).box(0.002, 0.01, 0.002, PAPER, [x, -0.015, 0.0515]); m.box(0.05, 0.008, 0.003, BRASS, [0.07, -0.05, 0.041]);
  m.wire(0.0014, STEEL, [0.105, 0.072, -0.03], [0.108, 0.12, -0.032], [0.112, 0.19, -0.035]).ball(0.004, STEEL, [0.112, 0.19, -0.035]);
};
const bucket: Make = (m) => { m.turned(STEEL, [0, -0.13], [0.1, -0.13], [0.103, -0.14], [0.106, -0.13], [0.136, 0.135], [0.14, 0.138], [0.136, 0.14], [0.132, 0.135], [0.102, -0.126], [0, -0.126]).ring(0.119, 0.002, STEEL, [0, 0.0, 0], [Q, 0, 0]).ring(0.129, 0.002, STEEL, [0, 0.08, 0], [Q, 0, 0]).ring(0.136, 0.0028, STEEL, [0, 0.13, 0], [0.5, 0, 0], Math.PI).put(new THREE.CapsuleGeometry(0.009, 0.08, 4, 10), WOOD, [0, 0.249, 0.0652], [0, 0, Q]); for (const x of [-1, 1]) m.box(0.006, 0.03, 0.026, STEEL, [x * 0.137, 0.125, 0]); m.lone('fill', new THREE.CylinderGeometry(0.126, 0.126, 0.002, 28), 'glass:#7fa8b0', [0, 0.08, 0]); };
const chair: Make = (m) => {
  m.box(0.4, 0.022, 0.4, WOOD, [0, 0.209, 0]).box(0.34, 0.012, 0.34, 'leather:#6a2f26', [0, 0.219, 0]); for (const x of [-0.175, 0.175]) for (const z of [-0.175, 0.175]) m.tube(0.017, 0.012, 0.42, WOOD, [x, -0.01, z], false, 10);
  const rung = () => new THREE.CylinderGeometry(0.008, 0.008, 0.34, 8);
  for (const s of [-0.175, 0.175]) m.put(rung(), WOOD, [0, -0.09, s], [0, 0, Q]).box(0.35, 0.04, 0.016, WOOD, [0, 0.175, s]).put(rung(), WOOD, [s, -0.05, 0], [Q, 0, 0]).box(0.016, 0.04, 0.35, WOOD, [s, 0.175, 0]);
};
const boot: Make = (m) => {
  m.put(new THREE.CapsuleGeometry(0.044, 0.15, 5, 12), LEATHER, [0, -0.047, 0.006], [Q, 0, 0]).put(new THREE.SphereGeometry(0.047, 14, 9), LEATHER, [0, -0.044, 0.078]).tube(0.048, 0.043, 0.16, LEATHER, [0, 0.02, -0.075]).ring(0.046, 0.004, CLOTH, [0, 0.099, -0.075], [Q, 0, 0]).tube(0.043, 0.043, 0.002, SOOT, [0, 0.0985, -0.075]);
  m.put(new THREE.CapsuleGeometry(0.047, 0.09, 4, 14).scale(1, 1, 0.16), RUBBER, [0, -0.092, 0.035], [Q, 0, 0]).box(0.084, 0.03, 0.07, RUBBER, [0, -0.085, -0.088]); for (let i = 0; i < 4; i++) m.wire(0.0022, PAPER, [-0.02, 0.0 + i * 0.022, -0.029 - i * 0.001], [0, 0.006 + i * 0.022, -0.024], [0.02, 0.0 + i * 0.022, -0.029]);
};
const plate: Make = (m) => { m.turned(WHITE, [0, -0.008], [0.055, -0.008], [0.07, -0.002], [0.11, 0.01], [0.109, 0.012], [0.07, 0.001], [0.054, -0.005], [0, -0.005]).ring(0.04, 0.0025, WHITE, [0, -0.0095, 0], [Q, 0, 0]).ring(0.099, 0.0012, BLUE, [0, 0.0095, 0], [Q, 0, 0]).ring(0.093, 0.0006, BLUE, [0, 0.008, 0], [Q, 0, 0]); };
const sausage: Make = (m) => { m.put(new THREE.CapsuleGeometry(0.021, 0.23, 5, 12), MEAT); for (const y of [-1, 1]) m.tube(0.004, 0.009, 0.012, MEAT, [0, y * 0.139, 0]).ring(0.007, 0.0022, PAPER, [0, y * 0.137, 0], [Q, 0, 0]); for (const y of [-0.06, 0, 0.06]) m.ring(0.0211, 0.0014, PAPER, [0, y, 0], [Q, 0, 0]); };
const toolbag: Make = (m) => {
  m.box(0.39, 0.19, 0.18, CLOTH, [0, -0.035, 0]).box(0.4, 0.03, 0.19, LEATHER, [0, -0.115, 0]).put(new THREE.CylinderGeometry(0.09, 0.09, 0.386, 20, 1, false, 0, Math.PI), CLOTH, [0, 0.058, 0], [0, 0, Q]); // rounded top
  for (const x of [-0.11, 0.11]) m.box(0.03, 0.2, 0.19, LEATHER, [x, -0.03, 0]).box(0.02, 0.024, 0.004, BRASS, [x, 0.0, 0.097]);
  for (const z of [-0.05, 0.05]) m.ring(0.075, 0.007, LEATHER, [0, 0.062, z], [z * 3, 0, 0], Math.PI); m.box(0.12, 0.08, 0.014, CLOTH, [0, -0.04, 0.095]).box(0.12, 0.012, 0.016, LEATHER, [0, 0.0, 0.095]).tube(0.008, 0.008, 0.09, RED, [-0.03, 0.0, 0.1]).tube(0.007, 0.007, 0.08, AMBER, [0.02, 0.0, 0.1]);
};

/* ---------- things on the panel and the walls ---------- */
/** a stripped copper end in a crimp, insulation below; grips and touches at the top */
const wireEnd = (color: string): Make => (m) => { m.tube(0.007, 0.007, 0.06, color, [0, -0.035, 0], false, 10).tube(0.009, 0.0085, 0.03, STEEL, [0, 0.008, 0], false, 10); for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; m.wire(0.0016, COPPER, [Math.cos(a) * 0.004, 0.02, Math.sin(a) * 0.004], [Math.cos(a + 1) * 0.0045, 0.045, Math.sin(a + 1) * 0.0045], [Math.cos(a + 2) * 0.007, 0.068 + (i % 3) * 0.003, Math.sin(a + 2) * 0.007]); } };
const clip: Make = (m) => { for (const s of [-1, 1]) { m.box(0.004, 0.055, 0.014, STEEL, [s * 0.006, 0.032, 0], [0, 0, s * 0.1]).box(0.005, 0.045, 0.016, RUBBER, [s * 0.01, -0.025, 0], [0, 0, -s * 0.2]); for (let i = 0; i < 4; i++) m.box(0.005, 0.003, 0.012, STEEL, [s * 0.004, 0.038 + i * 0.006, 0]); } m.put(new THREE.CylinderGeometry(0.0045, 0.0045, 0.018, 10), BRASS, [0, 0, 0], [Q, 0, 0]); };
/** hinge at the back (z = -len), handle toward the player */
const lever = (main: boolean): Make => (m) => { const l = main ? 0.06 : 0.045; if (main) m.box(0.05, 0.012, 0.075, COPPER, [0, 0, -0.022]).put(new THREE.CapsuleGeometry(0.018, 0.056, 4, 12), RED, [0, 0, l - 0.018], [0, 0, Q]).tube(0.007, 0.007, 0.03, STEEL, [0, 0, 0.022], true, 10); else m.box(0.034, 0.014, 0.06, BLACK, [0, 0, -0.015]).box(0.044, 0.024, 0.026, BLACK, [0, 0, l - 0.013]).box(0.03, 0.003, 0.002, PAPER, [0, 0, l + 0.0005]); };
const socket: Make = (m) => { m.box(0.1, 0.1, 0.012, BLACK, [0, 0, -0.014]).tube(0.045, 0.047, 0.028, CREAM, [0, 0, 0.004], true, 28).tube(0.022, 0.022, 0.002, GRAY, [0, 0, 0.0185], true); for (const x of [-0.0095, 0.0095]) m.tube(0.0036, 0.0036, 0.002, SOOT, [x, 0, 0.0195], true, 10); m.screw(0, 0.034, 0.018, 0.005); m.wire(0.005, CREAM, [0, 0.045, -0.006], [0.002, 0.3, -0.012], [-0.002, 0.8, -0.012], [0, 1.55, -0.012]); };
const bell: Make = (m) => { m.box(0.06, 0.08, 0.016, CREAM, [0, 0, -0.004]).box(0.054, 0.074, 0.006, CREAM, [0, 0, 0.007]).tube(0.015, 0.015, 0.006, BLACK, [0, 0, 0.011], true).tube(0.0105, 0.0115, 0.01, RED, [0, 0, 0.014], true).screw(0, 0.031, 0.01, 0.004).screw(0, -0.031, 0.01, 0.004); m.wire(0.002, CREAM, [0, 0.04, -0.008], [0.006, 0.7, -0.012], [0, 1.46, -0.012]); };

/** a sheet of old steel with a folded rim, rust at the bottom edge, a pull handle at `grip` */
const sheet = (w: number, h: number, d: number, m: Maker, grip: [number, number], hinge: 1 | -1, flat = false) => {
  m.box(w * 2, h * 2, d * 2, PAINT); for (const s of [-1, 1]) m.box(w * 2, 0.014, d * 2 + 0.006, PAINT, [0, s * (h - 0.007), 0]).box(0.014, h * 2, d * 2 + 0.006, PAINT, [s * (w - 0.007), 0, 0]);
  for (let i = 0, n = Math.round(w * 14); i < n; i++) stain(m, RUST, -w + 0.05 + (i / Math.max(1, n - 1)) * (w * 2 - 0.1), -h + 0.03, d + 0.0005 + i * 0.00004, 0.16, 0.045 + 0.03 * Math.abs(Math.sin(i * 2.7)), i * 1.9, 4, [w - 0.016, h - 0.016]); for (const y of [-0.6, 0.6]) m.tube(0.008, 0.008, 0.07, STEEL, [-hinge * (w - 0.002), y * h, 0.004], false, 10);
  if (flat) { m.box(0.03, 0.1, 0.003, STEEL, [grip[0], grip[1], d + 0.001]).box(0.014, 0.076, 0.002, SOOT, [grip[0], grip[1], d + 0.003]); return; } // a finger slot: the outer door closes 1 cm in front of it
  m.tube(0.006, 0.006, 0.02, STEEL, [grip[0], grip[1] + 0.03, d + 0.01], true, 10).tube(0.006, 0.006, 0.02, STEEL, [grip[0], grip[1] - 0.03, d + 0.01], true, 10).put(new THREE.CapsuleGeometry(0.0075, 0.07, 3, 8), BLACK, [grip[0], grip[1], d + 0.022]);
};
/** yellow triangle, black bolt */
const danger = (m: Maker, x: number, y: number, z: number, r: number) => { const t = (k: number) => new THREE.CylinderGeometry(r * k, r * k, 0.001, 3); m.put(t(1), SOOT, [x, y, z], [-Q, 0, 0]).put(t(0.86), AMBER, [x, y, z + 0.0006], [-Q, 0, 0]).box(r * 0.12, r * 0.5, 0.001, SOOT, [x + r * 0.08, y + r * 0.1, z + 0.0014], [0, 0, -0.45]).box(r * 0.12, r * 0.5, 0.001, SOOT, [x - r * 0.08, y - r * 0.14, z + 0.0014], [0, 0, -0.45]); };
const doorHandle: Make = (m) => {
  sheet(0.55, 0.45, 0.008, m, [0.22, -0.08], 1); danger(m, -0.1, 0.1, 0.0092, 0.11);
  for (const [x, y, w, h] of [[-0.42, -0.3, 0.16, 0.07], [0.43, -0.34, 0.12, 0.1], [0.4, 0.36, 0.2, 0.04], [-0.47, 0.33, 0.07, 0.13], [0.1, -0.39, 0.3, 0.05]] as const) stain(m, RUST, x, y, 0.0087 + Math.abs(x) * 0.0006, w, h, x * 31 + y * 7, 12, [0.53, 0.43]); // rust blooms
  m.print(1.04, 0.062, [0, 0.378, 0.0088], 1400, (g, w, h) => { g.fillStyle = '#8f2318'; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(214,206,184,.95)'; line(g, 'ELECTRICAL SWITCHBOARD No. 4', w * 0.04, h * 0.76, h * 0.72, 'left'); line(g, '400 V', w * 0.97, h * 0.76, h * 0.72, 'right'); worn(g, w, h, 90); });
  m.print(0.21, 0.13, [0.33, 0.21, 0.0096], 420, (g, w, h) => { g.fillStyle = '#d9d0b2'; g.fillRect(0, 0, w, h); g.fillStyle = '#7d1f18'; line(g, 'REGULATION 40', w / 2, h * 0.24, 46); g.fillStyle = '#2a2420'; line(g, 'Open only when rated.', w / 2, h * 0.45, 32); line(g, 'If it hums, hum back.', w / 2, h * 0.62, 32); line(g, 'Do not lick.', w / 2, h * 0.79, 32); worn(g, w, h, 40); }, [0, 0, -0.05]);
  for (let i = 0; i < 6; i++) m.box(0.11, 0.005, 0.003, SOOT, [-0.4, 0.12 - i * 0.016, 0.0085]); m.tube(0.013, 0.013, 0.006, BRASS, [0.22, 0.02, 0.011], true).box(0.003, 0.01, 0.002, SOOT, [0.22, 0.02, 0.0145]);
};
const coverFlats: Make = (m) => { sheet(0.385, 0.42, 0.006, m, [0.325, -0.08], 1, true); danger(m, -0.03, 0.03, 0.0072, 0.09); m.box(0.2, 0.05, 0.001, PAPER, [-0.03, -0.12, 0.0068]).box(0.15, 0.007, 0.001, RED, [-0.03, -0.112, 0.0075]).box(0.11, 0.005, 0.001, SOOT, [-0.03, -0.128, 0.0075]); for (const x of [-0.36, 0.36]) for (const y of [-0.39, 0.39]) m.screw(x, y, 0.0105, 0.009); m.tube(0.014, 0.014, 0.003, RED, [0.325, 0.0, 0.007], true); };
const coverMain: Make = (m) => { sheet(0.135, 0.42, 0.006, m, [-0.075, 0], -1, true); danger(m, 0.03, 0.2, 0.0072, 0.075); m.box(0.17, 0.04, 0.001, RED, [0.01, 0.31, 0.0068]).box(0.12, 0.006, 0.001, PAPER, [0.01, 0.31, 0.0075]); for (const y of [-0.39, 0.39]) m.screw(-0.11, y, 0.0105, 0.009).screw(0.11, y, 0.0105, 0.009); m.tube(0.014, 0.014, 0.004, RED, [-0.075, 0.075, 0.008], true); };

/** front doors: +Z faces the landing, hinge on the left */
const DOOR: Record<FlatId, [string, 'pad' | 'panels' | 'planks']> = { f11: ['leather:#5b2a22', 'pad'], f12: ['door', 'panels'], f13: ['leather:#3d4a35', 'pad'], f14: ['door:#6d5138', 'panels'], f16: ['door:#4a4038', 'planks'] };
const frontDoor = (f: FlatId): Make => (m) => {
  const w = DOORS[f].width / 2 - 0.005, h = DOORS[f].height / 2 - 0.005, z = 0.022, [skin, kind] = DOOR[f];
  m.box(w * 2, h * 2, z * 2, kind === 'pad' ? 'door' : skin);
  if (kind === 'pad') { // quilted leatherette, brass nails
    m.box(w * 2 - 0.06, h * 2 - 0.06, 0.014, skin, [0, 0, z + 0.005]); const p = (x: number, y: number) => m.put(new THREE.ConeGeometry(0.0075, 0.007, 6, 1, true), BRASS, [x, y, z + 0.0145], [Q, 0, 0]);
    for (let j = -4; j <= 4; j++) for (let i = -1; i <= 1; i++) { const x = i * 0.24 + (j % 2 ? 0.12 : 0), y = j * 0.21; if (Math.abs(x) < w - 0.05) { p(x, y); for (const s of [-1, 1]) if (j < 4 && Math.abs(x + s * 0.12) < w - 0.03) m.put(new THREE.CylinderGeometry(0.0022, 0.0022, 0.242, 4, 1, true), skin, [x + s * 0.06, y + 0.105, z + 0.0125], [0, 0, -s * 0.519]); } }
    for (let i = 0; i <= 10; i++) for (const s of [-1, 1]) p(-w + 0.04 + (i / 10) * (w * 2 - 0.08), s * (h - 0.04)); for (let i = 1; i < 22; i++) for (const s of [-1, 1]) p(s * (w - 0.04), -h + 0.04 + (i / 22) * (h * 2 - 0.08));
  } else if (kind === 'panels') for (const [y, t] of [[0.62, 0.3], [0.08, 0.16], [-0.55, 0.36]] as const) for (const s of [-1, 1]) { const c = s * 0.2; m.box(0.27, t * 2, 0.008, skin, [c, y, z + 0.004]).box(0.2, t * 2 - 0.07, 0.008, skin, [c, y, z + 0.01]); }
  else for (let i = 0; i < 6; i++) m.box(0.135, h * 2 - 0.02, 0.008, skin, [-w + 0.075 + i * 0.146, 0, z + 0.004]);
  m.box(0.05, 0.17, 0.006, BRASS, [w - 0.1, -0.03, z + 0.013]).tube(0.009, 0.009, 0.04, BRASS, [w - 0.1, -0.02, z + 0.028], true).ball(0.024, BRASS, [w - 0.1, -0.02, z + 0.05]).box(0.004, 0.018, 0.002, SOOT, [w - 0.1, -0.085, z + 0.017]);
  m.box(0.11, 0.07, 0.004, ENAMEL, [0, 0.62, z + 0.02]).tube(0.011, 0.011, 0.006, BRASS, [0, 0.5, z + 0.016], true).tube(0.007, 0.007, 0.002, SOOT, [0, 0.5, z + 0.02], true);
  label(m, f.slice(1), 0.104, 0.064, [0, 0.62, z + 0.0225], '#e6e2d2', '#1f3f78'); for (const y of [-0.7, 0.7]) m.tube(0.009, 0.009, 0.1, STEEL, [-w, y, z], false, 10);
};

const MAKE: Record<string, Make> = {
  bottle, glass, 'test-lamp': testLamp, tape, tea, fork, pan, colander, 'plug-a': plug, 'plug-b': plug, radio, bucket, chair, boot, plate, sausage, toolbag,
  'wire-n11': wireEnd('plastic:#2f5fa8'), 'wire-n12': wireEnd('plastic:#5b9bf0'), 'wire-n13': wireEnd('plastic:#2f5fa8'), 'wire-n0': wireEnd('plastic:#23406e'), 'lamp-clip': clip,
  'breaker-f11': lever(false), 'breaker-f12': lever(false), 'breaker-f13': lever(false), 'lever-main': lever(true), 'socket-f11': socket, 'socket-f12': socket,
  'plate-2': plate, 'plate-3': plate, ...TOYS,
  'door-handle': doorHandle, 'cover-flats': coverFlats, 'cover-main': coverMain, cabinet: () => {},
};
for (const f of Object.keys(DOORS) as FlatId[]) { MAKE[`bell-${f}`] = bell; MAKE[`door-${f}`] = frontDoor(f); }
export const PROP_IDS = Object.keys(MAKE);

/** what throws a shadow worth its price */
const CASTS = new Set(['bottle', 'glass', 'tea', 'pan', 'colander', 'radio', 'bucket', 'chair', 'boot', 'plate', 'plate-2', 'plate-3', 'toolbag', 'door-handle', 'ball', 'accordion', 'pram', 'polisher', 'ushanka', 'lampshade', 'cat', 'sign', 'chute', 'mailbox', 'housephone', 'slipper-a', 'slipper-b']);
let rig: Batch | null = null; const discs: { flat: FlatId; slot: Slot }[] = [];
/** build everything into the batch: one hidden slot per id, shown when the world binds a body to it */
export function fillProps(batch: Batch): void {
  rig = batch; discs.length = 0; for (const [id, make] of Object.entries(MAKE)) make(new Maker(id, batch, CASTS.has(id))); cabinet(batch);
}

/** The fixed part, in world space: open box, insulators, studs, breaker housings, three meters above it, forty years of wires. */
function cabinet(batch: Batch): void {
  const m = new Maker('cabinet-shell', batch, false, true), [cx, cy, wall] = PANEL.pos, w = PANEL.width / 2, h = PANEL.height / 2, d = PANEL.depth, face = wall + d, mid = wall + d / 2;
  batch.add(new THREE.BoxGeometry(w * 2 + 0.024, h * 2 + 0.024, d).translate(cx, cy, mid), PAINT, batch.slot('cabinet-shade'), true, false); batch.add(new THREE.BoxGeometry(1, 0.3, 0.1).translate(0, cy + h + 0.2, wall + 0.05), WOOD, batch.slot('cabinet-shade'), true, false); // shadows only
  m.box(w * 2, h * 2, 0.008, 'enamel:#c9c6b2', [cx, cy, wall + 0.004]); for (const s of [-1, 1]) m.box(0.012, h * 2 + 0.024, d, PAINT, [cx + s * (w + 0.006), cy, mid]).box(w * 2, 0.012, d, PAINT, [cx, cy + s * (h + 0.006), mid]);
  m.box(0.006, h * 2, d - 0.03, PAINT, [0.25, cy, wall + (d - 0.03) / 2]); for (const [x, s] of [[-0.35, 0.2], [0.2, 0.3], [0.42, 0.14]] as const) stain(m, RUST, x, cy - h - 0.004, face + 0.0008, s, 0.016, x * 9, 0); // rust on the lip
  // studs on porcelain
  for (const [id, p] of Object.entries(STUDS)) {
    const back = p[2] - 0.075, n12 = id === 'stud-n12', metal = id === 'stud-pe' ? BRASS : n12 ? RUST : COPPER;
    if (id === 'stud-pipe') { const pz = wall + 0.045; m.shell(0.039, 0.039, 0.035, STEEL, [p[0], p[1], pz]).box(0.03, 0.03, 0.012, BRASS, [p[0], p[1], p[2] - 0.004]).tube(0.007, 0.007, 0.02, BRASS, [p[0], p[1], p[2] + 0.004], true, 10); continue; }
    m.box(0.085, 0.06, 0.022, WHITE, [p[0], p[1], back + 0.011]).box(0.05, 0.034, 0.006, metal, [p[0], p[1], back + 0.025]).tube(0.007, 0.007, 0.055, metal, [p[0], p[1], p[2] - 0.0275], true, 12).tube(0.015, 0.015, 0.01, metal, [p[0], p[1], p[2] - 0.034], true, 6).tube(0.017, 0.017, 0.002, STEEL, [p[0], p[1], p[2] - 0.041], true);
    for (let i = 0; i < 4; i++) m.ring(0.0071, 0.0007, metal, [p[0], p[1], p[2] - 0.004 - i * 0.005]); m.screw(p[0] - 0.034, p[1], back + 0.024, 0.005).screw(p[0] + 0.034, p[1], back + 0.024, 0.005);
    m.box(0.05, 0.016, 0.001, PAPER, [p[0], p[1] - 0.042, wall + 0.009]).box(0.03, 0.005, 0.001, id.startsWith('stud-l') ? RED : id === 'stud-pe' ? GREEN : BLUE, [p[0], p[1] - 0.042, wall + 0.01]);
    if (n12) { stain(m, SOOT, p[0], p[1] + 0.05, wall + 0.0085, 0.1, 0.17, 2, 16); stain(m, SOOT, p[0] + 0.012, p[1] + 0.01, back + 0.0225, 0.075, 0.05, 5, 6); } // what is left of a bad joint
  }
  // what is what, for whoever comes next
  (['11', '12', '13'] as const).forEach((n, i) => { const x = [-0.42, -0.16, 0.1][i]!; label(m, n, 0.062, 0.034, [x + 0.085, 1.70, wall + 0.0094], '#ddd4b8', '#231f1b', [0, 0, 0.03 * (i - 1)]); }); for (const [t, y, c] of [['L', 1.48, '#a62b1f'], ['N', 1.26, '#2f5fa8']] as const) label(m, t, 0.034, 0.034, [-0.5, y, wall + 0.0094], '#ddd4b8', c);
  label(m, 'MAIN', 0.1, 0.034, [0.4, 1.60, wall + 0.0094], '#8f2318', '#e2dac2');
  // housings the levers come out of
  for (const [id, p] of Object.entries(LEVERS)) if (id === 'lever-main') { m.box(0.16, 0.24, 0.014, WHITE, [p[0], p[1], wall + 0.015]); for (const x of [-0.035, 0.035]) for (const y of [-0.08, 0.08]) m.box(0.02, 0.03, 0.03, COPPER, [p[0] + x, p[1] + y, wall + 0.03]); m.box(0.012, 0.03, 0.02, COPPER, [p[0] - 0.05, p[1], wall + 0.028]).box(0.012, 0.03, 0.02, COPPER, [p[0] + 0.05, p[1], wall + 0.028]); }
    else { m.box(0.1, 0.13, 0.012, BLACK, [p[0], p[1], wall + 0.014]); for (const s of [-1, 1]) m.box(0.022, 0.13, 0.03, BLACK, [p[0] + s * 0.039, p[1], wall + 0.03]).screw(p[0] + s * 0.039, p[1] + 0.05, wall + 0.046, 0.005); m.box(0.06, 0.014, 0.001, PAPER, [p[0], p[1] + 0.078, wall + 0.009]); }
  // the wiring as each electrician left it
  const top = cy + h, z = wall + 0.018, r = 0.0045; let k = 0; const j = () => Math.sin(++k * 12.9898) * 0.03; // the same tangle every time
  (['f11', 'f12', 'f13'] as const).forEach((f, i) => {
    const b = LEVERS[`breaker-${f}`]!, l = STUDS[`stud-l${f.slice(1)}`]!, n = STUDS[`stud-n${f.slice(1)}`]!;
    m.wire(r, RED, [-0.25 + i * 0.25, top + 0.06, wall + 0.03], [b[0] + j(), top - 0.03, z], [b[0] + 0.01, b[1] + 0.06, z]).wire(r, 'plastic:#7a3b20', [b[0], b[1] - 0.06, z], [b[0] + 0.05 + j(), 1.6, z + 0.01], [l[0] + 0.02, l[1] + 0.03, z]).wire(r, BLACK, [l[0] - 0.02, l[1] - 0.03, z], [l[0] - 0.07 + j(), 1.37, z + 0.012], [n[0] + 0.06 + j(), 1.2, z + 0.006], [n[0] + 0.03 + j(), 0.96, z]);
  });
  for (const c of [GRAY, CLOTH, BLACK, 'plastic:#7a3b20', GRAY, CLOTH]) m.wire(r - 0.001, c, [0.2 + j(), top - 0.004, z], [0.18 + j(), 1.62 + j(), z + 0.012 + j() * 0.3], [0.2 + j(), 1.36 + j(), z + 0.014], [0.02 + j() * 3, 1.13 + j(), z + 0.006], [0.18 + j(), 1.04 + j(), z + 0.01], [0.2 + j(), cy - h, z]);
  for (const [x, y] of [[0.19, 1.36], [0.18, 1.05]] as const) m.shell(0.04, 0.04, 0.03, RUBBER, [x, y, z + 0.012]); // bundled with tape
  m.wire(0.009, BLACK, [0.4, top, z + 0.01], [0.42, 1.68, z + 0.012], [0.4, 1.54, z + 0.008]).wire(0.009, BLACK, [0.4, 1.3, z + 0.008], [0.47, 1.22, z + 0.012], [0.46, 1.05, z + 0.01], [0.45, cy - h, z]);
  // three meters on a board above
  const my = top + 0.2; m.box(1.0, 0.3, 0.02, WOOD, [0, my, wall + 0.012]); for (const x of [-0.47, 0.47]) for (const s of [-1, 1]) m.screw(x, my + s * 0.12, wall + 0.024);
  (['f11', 'f12', 'f13'] as const).forEach((flat, i) => {
    const x = -0.31 + i * 0.31, f0 = wall + 0.1; m.tube(0.105, 0.112, 0.08, BLACK, [x, my, wall + 0.06], true, 32).ring(0.1, 0.007, STEEL, [x, my, f0]).tube(0.096, 0.096, 0.002, PAPER, [x, my, f0 + 0.001], true, 32).box(0.05, 0.05, 0.05, BLACK, [x, my - 0.115, wall + 0.045]);
    m.box(0.108, 0.026, 0.003, BLACK, [x, my + 0.035, f0 + 0.003]); for (let q = 0; q < 5; q++) m.box(0.015, 0.019, 0.002, q === 4 ? RED : PAPER, [x - 0.04 + q * 0.02, my + 0.035, f0 + 0.005]).box(0.003, 0.012, 0.001, q === 4 ? PAPER : SOOT, [x - 0.04 + q * 0.02, my + 0.035, f0 + 0.0065]);
    m.box(0.1, 0.02, 0.002, SOOT, [x, my - 0.02, f0 + 0.002]); const at: V = [x, my - 0.02, f0 - 0.03]; // seen edge on through its slot
    discs.push({ flat, slot: m.lone(`meter-${flat}`, new THREE.CylinderGeometry(0.042, 0.042, 0.004, 28), STEEL, at) }); m.lone(`meter-${flat}`, new THREE.BoxGeometry(0.014, 0.0045, 0.004).translate(0, 0, 0.0415), RED, at);
    m.box(0.05, 0.006, 0.001, SOOT, [x, my - 0.05, f0 + 0.002]).box(0.034, 0.004, 0.001, SOOT, [x, my - 0.062, f0 + 0.002]); m.wire(r, BLACK, [x - 0.015, my - 0.13, wall + 0.04], [x - 0.02 + j(), my - 0.17, wall + 0.05], [x * 0.8, top, wall + 0.04]).wire(r, RED, [x + 0.015, my - 0.13, wall + 0.04], [x + 0.03 + j(), my - 0.17, wall + 0.05], [x * 0.8 + 0.02, top, wall + 0.04]);
  });
  // one lead seal still in place, copper bars along the top, and what the last man left behind
  for (const [i, y] of [[0, 1.805], [1, 1.785]] as const) m.box(0.66, 0.012, 0.004, COPPER, [-0.16, y, wall + 0.03 + i * 0.014]); for (const x of [-0.47, 0.15]) m.tube(0.011, 0.013, 0.03, WHITE, [x, 1.795, wall + 0.022], true, 16).ring(0.0125, 0.002, WHITE, [x, 1.795, wall + 0.028]);
  stain(m, SOOT, -0.42, 1.78, wall + 0.0088, 0.08, 0.1, 8, 10); stain(m, SOOT, 0.4, 1.3, wall + 0.0089, 0.12, 0.09, 4, 12); m.box(0.075, 0.05, 0.001, PAPER, [-0.02, 1.02, wall + 0.0095], [0, 0, 0.06]); for (let i = 0; i < 4; i++) m.box(0.05 - i * 0.006, 0.003, 0.001, BLUE, [-0.022, 1.034 - i * 0.009, wall + 0.0102], [0, 0, 0.06]);
  m.wire(0.001, STEEL, [0.31, my - 0.1, wall + 0.1], [0.325, my - 0.13, wall + 0.1], [0.315, my - 0.155, wall + 0.095]).tube(0.008, 0.008, 0.004, STEEL, [0.315, my - 0.16, wall + 0.095], true, 12);
}

const UP = new THREE.Vector3(0, 1, 0), turn = new THREE.Quaternion(), show = (id: string, on: boolean) => { const s = rig?.get(id); if (s) s.on = on; };
let cleaned: THREE.Scene | null = null, spilled = false;
/** every frame: meters turn while a flat draws current, drinks run out */
export function frameProps(c: Ctx, dt: number): void {
  const w = c.world as WorldX, scene = c.render?.scene;
  if (scene && cleaned !== scene) { cleaned = scene; for (const o of scene.children) if (o.name.startsWith('stud-')) o.visible = false; } // cabinetMesh draws them
  if (c.state.phase !== 'paused') for (const d of discs) d.slot.quaternion.multiply(turn.setFromAxisAngle(UP, Math.min(dt, 0.1) * Math.min(2, c.circuit.lamp(d.flat)) * 2.4)).normalize();
    show('glass:fill', w.glassFull); show('tea:fill', w.teaFull);
  spilled = c.state.time > 1 && (spilled || !!w.puddle); show('bucket:fill', !spilled);
}
