/**
 * Cameras and lens. No WebGL: the hero, the bot, the UI and the renderer all read the same pose from here.
 * Third person is a room camera on the open south side; it slides over his shoulder at the panel and never turns by itself.
 * Bodycam is a wide fisheye on his chest, pitched down so his boots and hands stay in frame.
 * Yaw 0 looks along +Z, Math.PI along -Z (the panel wall).
 */
import type { CameraMode, Ctx, Vec3 } from '../contract';
import { PANEL, ROOM } from '../layout';

const D = Math.PI / 180;
export const ASPECT = 16 / 9;
/** Live tunables. */
export const LENS = {
  third: {
    fov: 45 /* vertical, degrees */, back: 3.1, up: 2.0, lookUp: 0.95, pan: 0.35,
    /** at the panel: beside him, looking past his shoulder at the terminals */
    panelBack: 1.3, panelSide: 1.95, panelUp: 2.1, panelNear: 1.0, panelFar: 1.7,
  },
  bodycam: {
    halfDiagonal: 80 * D, /** in front of the breastbone, along the chest itself, so no pose puts it inside him */ forward: 0.25, clear: 0.21, up: 0.07, roll: 0.14, rollMax: 7 * D, follow: 9,
    pitch: -32 * D, walkPitch: -42 * D, panelPitch: -9 * D, lookUp: 24 * D, lookDown: 44 * D, yawLimit: 60 * D,
  },
  turnRate: 2.0, deadZone: 0.35, walkDead: 0.08,
  /** the picture behind the title: low, from the front */
  title: { pos: [0.3, 1.02, 3.75] as Vec3, at: [0.42, 1.3, 0] as Vec3, fov: 36 },
  /** how far the room camera steps aside when he stands between it and what he is after, m */
  aside: 2.1,
  /** seconds of third person after a drink, in bodycam mode */
  shotCut: 2, settleCut: 0.8,
};

export interface CameraPose { pos: Vec3; right: Vec3; up: Vec3; forward: Vec3; fov: number; fisheye: number }
interface Rig {
  yaw: number; pitch: number; roll: number; aspect: number;
  focus: Vec3; near: number; side: number; pan: number; panY: number;
  chest: Vec3; lens: Vec3; aside: number; want: number; intro: number; bob: number; walk: number; cut: number; aim: Vec3; look: number; wired: boolean;
}
const rigs = new WeakMap<object, Rig>();
const START_YAW = Math.PI;

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: Vec3): Vec3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => { const x = clamp(t, 0, 1); return x * x * (3 - 2 * x); };
const ok = (v: number[]) => v.every(Number.isFinite);

function rig(c: Ctx): Rig {
  let r = rigs.get(c.state);
  if (!r) rigs.set(c.state, (r = { yaw: START_YAW, pitch: LENS.bodycam.pitch, roll: 0, aspect: ASPECT, focus: [0, 1, 0], near: 0, side: 1, pan: 0, panY: 0, chest: [0, 1.3, 0], lens: [0, 1.4, 0.2], aside: 0, want: 0, intro: 0, bob: 0, walk: 0, cut: 0, aim: [0, 1.4, -2], look: START_YAW, wired: false }));
  return r;
}
export function resetLens(c: Ctx): void {
  const r = rig(c), p = c.hero.pelvis(), ch = c.hero.chest().pos;
  r.yaw = r.look = Number.isFinite(c.hero.heading) ? c.hero.heading : START_YAW;
  r.pitch = LENS.bodycam.pitch; r.roll = r.pan = r.panY = r.walk = r.cut = 0; r.side = p[0] > 0.05 ? -1 : 1;
  r.focus = [p[0], LENS.third.lookUp, p[2]]; r.near = nearPanel(p); r.chest = [...ch]; r.aside = r.want = 0; r.lens = lensAt(c);
  c.state.cut = 'none';
  r.aim = trace(c);
}
/** Where the player looks, world yaw. The feet turn toward this. */
export function lookYaw(c: Ctx): number { return rig(c).look; }
/** World point under the cursor, on the nearest surface that is not the hero. */
export function aimPoint(c: Ctx): Vec3 { return [...rig(c).aim]; }
/** The renderer sets the real window shape; headless stays 16:9. */
export function setAspect(c: Ctx, a: number): void { if (a > 0.2 && a < 8) rig(c).aspect = a; }
export function getAspect(c: Ctx): number { return rig(c).aspect; }
/** The view being drawn: a phone cut-in overrides the bodycam. */
export function activeMode(c: Ctx): CameraMode { return c.state.cut === 'phone' ? 'third' : c.state.camera; }

/** 0 in the room .. 1 working at the panel */
function nearPanel(p: Vec3): number {
  const L = LENS.third, dx = Math.max(0, Math.abs(p[0] - PANEL.pos[0]) - PANEL.width / 2), dz = p[2] - PANEL.pos[2];
  return ease((L.panelFar - Math.hypot(dx, dz)) / (L.panelFar - L.panelNear));
}
/** The cursor looks past him and past what he carries, or his full hand would chase itself. */
function ignored(c: Ctx): string[] { const out = ['hero']; for (const s of ['L', 'R'] as const) { const h = c.hero.held?.(s); if (h) out.push(/^(wire|plug|lamp-clip)/.test(h) ? 'wire' : h); } return out; }
/** Cursor ray into the room. It starts inside the cut-away walls, so they are never hit from behind. */
export function trace(c: Ctx, aim: [number, number] = c.input.aim, ignore: string[] = ignored(c)): Vec3 {
  const { origin: o, dir: d } = aimRay(c, aim);
  let t0 = 0;
  const lim: [number, number, number][] = [[0, ROOM.minX, ROOM.maxX], [1, 0, ROOM.height], [2, ROOM.minZ, ROOM.maxZ]];
  for (const [i, a, b] of lim) {
    if (o[i]! > b - 0.12 && d[i]! < -1e-6) t0 = Math.max(t0, (b - 0.12 - o[i]!) / d[i]!);
    if (o[i]! < a && d[i]! > 1e-6) t0 = Math.max(t0, (a - o[i]!) / d[i]!);
  }
  const from: Vec3 = [o[0] + d[0] * t0, o[1] + d[1] * t0, o[2] + d[2] * t0], hit = c.sim.raycast(from, d, 9, ignore);
  const t = hit ? hit.dist : 3;
  return [from[0] + d[0] * t, from[1] + d[1] * t, from[2] + d[2] * t];
}

function wire(c: Ctx, r: Rig): void {
  r.wired = true;
  c.bus.on('hero:drink', () => { if (c.state.camera === 'bodycam') r.cut = Math.max(r.cut, LENS.shotCut); });
  c.bus.on('hero:step', () => { r.walk = 1.6; });
}

/** The bodycam's place: ahead of the breastbone along the chest, never inside him, never in a wall. */
function lensAt(c: Ctx): Vec3 {
  const B = LENS.bodycam, { pos: p, rot: q } = c.hero.chest();
  const f: Vec3 = [2 * (q[0] * q[2] + q[3] * q[1]), 2 * (q[1] * q[2] - q[3] * q[0]), 1 - 2 * (q[0] * q[0] + q[1] * q[1])], u: Vec3 = [2 * (q[0] * q[1] - q[3] * q[2]), 1 - 2 * (q[0] * q[0] + q[2] * q[2]), 2 * (q[1] * q[2] + q[3] * q[0])];
  let d = B.forward; const hit = c.sim.raycast(p, f, d + 0.08, ['hero']); if (hit && c.sim.vel(hit.body).every((v) => Math.abs(v) < 0.01)) d = Math.max(0.1, hit.dist - 0.08);
  return [p[0] + f[0] * d + u[0] * B.up, Math.max(0.12, p[1] + f[1] * d + u[1] * B.up), p[2] + f[2] * d + u[2] * B.up];
}

/** Core calls this once per fixed step, before the hero moves. */
export function stepLens(c: Ctx, dt: number): void {
  const r = rig(c), L = LENS.third, B = LENS.bodycam, calm = c.settings.motion === 'reduced', shake = (c.settings as { shake?: number }).shake ?? 1;
  r.intro += ((c.state.phase === 'title' ? 1 : 0) - r.intro) * (c.state.phase === 'title' ? 1 : 1 - Math.exp(-dt * 3));
  if (!r.wired) wire(c, r);
  const p = c.hero.pelvis(), ch = c.hero.chest(), [ax, ay] = c.input.aim;
  const k = (rate: number) => 1 - Math.exp(-dt * rate);
  // cut-ins: only bodycam needs them, because only bodycam cannot see him fall
  if (c.state.camera === 'bodycam' && c.hero.fallen) r.cut = Math.max(r.cut, LENS.settleCut);
  r.cut = c.state.camera === 'bodycam' ? Math.max(0, r.cut - dt) : 0;
  c.state.cut = r.cut > 0 ? 'phone' : 'none';
  r.walk = Math.max(0, r.walk - dt);

  if (ok(p) && ok(ch.pos)) {
    // third person
    r.near += (nearPanel(p) - r.near) * k(3);
    const fy = clamp(p[1] * 0.45 + 0.52, 0.55, 1.05);
    const hd = c.hero.head(), lie = c.hero.fallen && ok(hd) ? 0.5 : 0; // lying down he is long: frame the middle of him
    p[0] = mix(p[0], hd[0], lie); p[2] = mix(p[2], hd[2], lie);
    r.focus[0] += (p[0] - r.focus[0]) * k(4); r.focus[1] += (fy - r.focus[1]) * k(3); r.focus[2] += (p[2] - r.focus[2]) * k(4);
    // stand on the side that leaves the panel open: he must not be between the lens and the terminals
    // the flats' studs sit left of center and the main switch right of it, so the middle moves with the work
    const it = c.world?.interactables, off = p[0] - PANEL.pos[0] - (it?.has('lever-main') ? 0.2 : it?.has('stud-n12') ? -0.16 : 0);
    const want = off > 0.12 ? -1 : off < -0.12 ? 1 : Math.sign(r.side) || 1;
    r.side += (want - r.side) * k(2.5);
    r.pan += (ax * L.pan - r.pan) * k(2); r.panY += (ay * 0.18 - r.panY) * k(2);
    // bodycam
    const heading = c.hero.heading, dead = c.input.legL || c.input.legR ? LENS.walkDead : LENS.deadZone; // with a foot up he turns where the cursor is
    const over = Math.max(0, Math.abs(ax) - dead) / (1 - dead), pace = dead === LENS.walkDead ? over : over * over;
    if (activeMode(c) === 'bodycam') r.yaw -= Math.sign(ax) * pace * LENS.turnRate * dt; else r.yaw += wrap(heading - r.yaw) * k(4);
    r.yaw = wrap(heading + clamp(wrap(r.yaw - heading), -B.yawLimit, B.yawLimit));
    const base = mix(r.walk > 0 && !calm ? B.walkPitch : B.pitch, B.panelPitch, r.near);
    r.pitch += (base + ay * (ay > 0 ? B.lookUp : B.lookDown) - r.pitch) * k(calm ? 4 : 6);
    const f = k(calm ? 4 : B.follow);
    const at = lensAt(c), q0 = ch.rot, F: Vec3 = [2 * (q0[0] * q0[2] + q0[3] * q0[1]), 2 * (q0[1] * q0[2] - q0[3] * q0[0]), 1 - 2 * (q0[0] * q0[0] + q0[1] * q0[1])];
    for (let i = 0; i < 3; i++) r.lens[i]! += (at[i]! - r.lens[i]!) * (i === 1 ? f : k(20));
    const gap = Math.min(B.clear, dot(sub(at, ch.pos), F)) - dot(sub(r.lens, ch.pos), F); // smoothing must not let him catch up with his own camera
    if (gap > 0) for (let i = 0; i < 3; i++) r.lens[i]! += F[i]! * gap;
    // step aside when he covers what he is after: the place with the clearest line, but only if it is worth the move
    const ox = r.aim[0] - p[0], oz = r.aim[2] - p[2];
    if (r.near < 0.5 && oz < 0.1 && Math.hypot(ox, oz) < 1.4 && !(c.input.legL || c.input.legR)) {
      const clear = (a: number) => { const x = clamp(r.focus[0] * 0.92 + a, ROOM.minX + 0.6, ROOM.maxX - 0.6) - p[0], l = Math.hypot(x, L.back); return Math.min(0.5, Math.abs((ox * L.back + oz * x) / l)) - Math.abs(a) * 0.05 + (a === r.want ? 0.1 : 0); };
      let best = r.want; for (const a of [-1, -0.5, 0, 0.5, 1]) if (clear(a * LENS.aside) > clear(best) + 1e-6) best = a * LENS.aside;
      r.want = best;
    } else r.want = 0;
    r.aside += (r.want - r.aside) * k(2.2);
    const q = ch.rot, h = r.yaw; // chest up vector against the view's right gives his roll
    const ux = 2 * (q[0] * q[1] - q[3] * q[2]), uz = 2 * (q[1] * q[2] + q[3] * q[0]);
    const lean = ux * -Math.cos(h) + uz * Math.sin(h);
    r.roll += ((calm ? 0 : shake * clamp(lean * B.roll * (Math.PI / 2), -B.rollMax, B.rollMax)) - r.roll) * k(5);
  }
  r.aim = trace(c);
  if (c.state.camera === 'bodycam') r.look = r.yaw; // also during a cut, when it follows his chest: nothing turns him
  else {
    const dx = r.aim[0] - p[0], dz = r.aim[2] - p[2];
    if (Math.hypot(dx, dz) > 0.3) r.look = Math.atan2(dx, dz); // too close to say which way
  }
}

export function cameraPose(c: Ctx, mode: CameraMode = activeMode(c)): CameraPose {
  const r = rig(c), L = LENS.third;
  let pos: Vec3, forward: Vec3, roll = 0, fov = L.fov;
  if (mode === 'third') {
    const n = r.near, f = r.focus, room = ROOM;
    pos = [
      mix(clamp(f[0] * 0.92 + r.aside, room.minX + 0.6, room.maxX - 0.6), f[0] + r.side * L.panelSide, n),
      mix(L.up + Math.abs(r.aside) * 0.2, L.panelUp, n),
      f[2] + mix(L.back, L.panelBack, n)];
    const at: Vec3 = [
      mix(f[0], (f[0] + PANEL.pos[0]) / 2, n) + r.pan * mix(1, 0.4, n),
      mix(f[1], f[1] + 0.2, n) + r.panY,
      mix(f[2] - 0.5, (f[2] + PANEL.pos[2]) / 2, n)];
    if (r.intro > 0.001) { const T = LENS.title, t = ease(r.intro); for (let i = 0; i < 3; i++) { pos[i] = mix(pos[i]!, T.pos[i]!, t); at[i] = mix(at[i]!, T.at[i]!, t); } fov = mix(fov, T.fov, t); }
    forward = norm(sub(at, pos));
  } else {
    const B = LENS.bodycam, s = Math.sin(r.yaw), k = Math.cos(r.yaw), cp = Math.cos(r.pitch);
    pos = [...r.lens];
    forward = [s * cp, Math.sin(r.pitch), k * cp];
    roll = r.roll;
  }
  let right = norm(cross(forward, [0, 1, 0])), up = cross(right, forward);
  if (roll) {
    const cr = Math.cos(roll), sr = Math.sin(roll);
    const a: Vec3 = [right[0] * cr + up[0] * sr, right[1] * cr + up[1] * sr, right[2] * cr + up[2] * sr];
    up = cross(a, forward); right = a;
  }
  return { pos, right, up, forward, fov, fisheye: mode === 'bodycam' ? 1 : 0 };
}

/** World ray through a cursor position (NDC, -1..1, y up). */
export function aimRay(c: Ctx, aim: [number, number] = c.input.aim, mode: CameraMode = activeMode(c)): { origin: Vec3; dir: Vec3 } {
  const cam = cameraPose(c, mode), asp = rig(c).aspect;
  let x: number, y: number, z: number;
  if (mode === 'third') {
    const t = Math.tan((cam.fov * D) / 2);
    x = aim[0] * t * asp; y = aim[1] * t; z = 1;
  } else { // equidistant fisheye: angle grows linearly with distance from the center; the corner is halfDiagonal
    const d = Math.hypot(asp, 1), px = (aim[0] * asp) / d, py = aim[1] / d, r = Math.hypot(px, py);
    const th = r * LENS.bodycam.halfDiagonal, k = r > 1e-6 ? Math.sin(th) / r : LENS.bodycam.halfDiagonal;
    x = px * k; y = py * k; z = Math.cos(th);
  }
  const dir = norm([0, 1, 2].map((i) => cam.right[i]! * x + cam.up[i]! * y + cam.forward[i]! * z) as Vec3);
  return { origin: cam.pos, dir };
}

/** Cursor position of a world point, or null when it is behind the camera. Inverse of aimRay. */
export function project(c: Ctx, p: Vec3, mode: CameraMode = activeMode(c)): [number, number] | null {
  const cam = cameraPose(c, mode), v = sub(p, cam.pos), asp = rig(c).aspect;
  const x = dot(v, cam.right), y = dot(v, cam.up), z = dot(v, cam.forward);
  if (mode === 'third') {
    if (z < 0.01) return null;
    const t = Math.tan((cam.fov * D) / 2);
    return [x / z / t / asp, y / z / t];
  }
  const h = Math.hypot(x, y), th = Math.atan2(h, z);
  if (th > Math.PI * 0.6) return null;
  const r = th / LENS.bodycam.halfDiagonal, d = Math.hypot(asp, 1);
  return h < 1e-6 ? [0, 0] : [((x / h) * r * d) / asp, (y / h) * r * d];
}
