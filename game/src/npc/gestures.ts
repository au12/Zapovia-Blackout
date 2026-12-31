/**
 * What the upper body does over the walk: arms ease from one gesture into the next, the neck and head follow a point,
 * hands can take hold of a point in the world, and nobody ever stands perfectly still. Degrees; r = right arm, l = left.
 */
import { createArmIKResult, createPose, setHingeAngle, setJointAngles, solveArmIKInto } from 'ragdom';
import type { Vec3 } from '../contract';
import { clamp, wrap, type Gesture } from './types';

const D = Math.PI / 180;
interface Arm { flex: number; abd?: number; rot?: number; elbow: number; /** motion on elbow and shoulder, deg, at `hz` */ wave?: number; hz?: number }
interface Pose { r?: Arm; l?: Arm; bow?: number; nod?: number; /** bounce of the whole body, m */ bob?: number; /** keeps moving in silence too */ busy?: boolean; /** quick, in about a tenth of a second */ fast?: boolean }
const HIP: Arm = { flex: -18, abd: 38, rot: 40, elbow: 95 }, BACK: Arm = { flex: -30, abd: 8, rot: 62, elbow: 70 };
const P: Record<Exclude<Gesture, 'none'>, Pose> = {
  hips: { r: HIP, l: HIP, bow: 4 },
  wag: { r: { flex: 62, abd: 10, elbow: 92, wave: 17, hz: 2.4 }, l: HIP, bow: 9 },
  point: { r: { flex: 78, abd: 6, elbow: 14, wave: 5, hz: 1.6 }, bow: 5 },
  talk: { r: { flex: 34, abd: 14, rot: 10, elbow: 78, wave: 20, hz: 1.35 }, l: { flex: 28, abd: 14, rot: 10, elbow: 70, wave: 15, hz: 1.05 }, bow: 3 },
  phone: { r: { flex: 48, abd: 28, rot: 20, elbow: 138 }, l: { flex: 20, abd: 25, elbow: 60, wave: 18, hz: 1.3 } },
  film: { r: { flex: 68, abd: 4, elbow: 62 }, l: { flex: 58, abd: -4, rot: 25, elbow: 78 } },
  candle: { r: { flex: 42, abd: 6, elbow: 70 } },
  reach: { r: { flex: 62, abd: 4, elbow: 25 }, l: { flex: 55, abd: 6, elbow: 32 }, bow: 10 },
  shove: { r: { flex: 74, abd: 6, elbow: 14 }, l: { flex: 74, abd: 6, elbow: 14 }, bow: 13, fast: true },
  carry: { r: { flex: 38, abd: 4, rot: 15, elbow: 82 }, l: { flex: 38, abd: 4, rot: 15, elbow: 82 } },
  afraid: { r: { flex: 82, abd: 24, elbow: 98 }, l: { flex: 82, abd: 24, elbow: 98 }, bow: -8, fast: true },
  fold: { r: { flex: 34, abd: 4, rot: 52, elbow: 100 }, l: { flex: 28, abd: 4, rot: 52, elbow: 104 } },
  lean: { r: { flex: 34, abd: 4, rot: 52, elbow: 100 }, l: { flex: 28, abd: 4, rot: 52, elbow: 104 }, bow: -7 },
  write: { r: { flex: 34, abd: 2, rot: 28, elbow: 98, wave: 5, hz: 4 }, l: { flex: 38, abd: 4, rot: 22, elbow: 88 }, nod: 18, busy: true },
  fiddle: { r: { flex: 70, abd: 4, elbow: 48, wave: 9, hz: 2.2 }, l: { flex: 62, abd: 2, elbow: 58, wave: 7, hz: 1.7 }, bow: 6, busy: true },
  throw: { r: { flex: 60, abd: 30, elbow: 40 }, fast: true },
  gasp: { r: { flex: 66, abd: 6, rot: 28, elbow: 132 }, l: { flex: 62, abd: 6, rot: 28, elbow: 134 }, bow: -7, fast: true },
  facepalm: { r: { flex: 78, abd: 8, rot: 30, elbow: 136 }, l: { flex: 26, abd: 4, rot: 48, elbow: 96 }, bow: 9, nod: 16 },
  whisper: { r: { flex: 60, abd: 26, rot: 20, elbow: 134 }, bow: 7 },
  shrug: { r: { flex: 22, abd: 30, rot: -34, elbow: 92 }, l: { flex: 22, abd: 30, rot: -34, elbow: 92 }, bow: -3 },
  dismiss: { r: { flex: 84, abd: 20, elbow: 48, wave: 30, hz: 1.5 }, busy: true, fast: true },
  swat: { r: { flex: 58, abd: 16, elbow: 48, wave: 26, hz: 3.2 }, bow: 6, busy: true, fast: true },
  offer: { r: { flex: 56, abd: 2, elbow: 40 }, l: { flex: 44, abd: 2, rot: 26, elbow: 74 }, bow: 7 },
  sip: { r: { flex: 52, abd: 12, rot: 26, elbow: 128 }, nod: -6 },
  plead: { r: { flex: 46, abd: 0, rot: 34, elbow: 104, wave: 6, hz: 1.7 }, l: { flex: 46, abd: 0, rot: 34, elbow: 104, wave: 6, hz: 1.7 }, bow: 8 },
  clap: { r: { flex: 52, abd: 0, rot: 32, elbow: 76, wave: 14, hz: 3.6 }, l: { flex: 52, abd: 0, rot: 32, elbow: 76, wave: 14, hz: 3.6 }, busy: true },
  dance: { r: { flex: 58, abd: 32, elbow: 92, wave: 24, hz: 1.05 }, l: { flex: 42, abd: 32, elbow: 88, wave: -24, hz: 1.05 }, bob: 0.045, busy: true },
  squat: { r: { flex: 62, abd: 10, rot: 14, elbow: 34 }, l: { flex: 58, abd: 8, rot: 22, elbow: 44 }, bow: 26, nod: -20 },
  behind: { r: BACK, l: BACK, bow: -3 },
};
type Side = 'r' | 'l';
interface Shown { a: number[]; wave: number; hz: number; w: number }
const spring = (x: number, to: number, k: number, dt: number): number => x + (to - x) * (1 - Math.exp(-k * dt));

export class GestureLayer {
  want: Gesture = 'none';
  /** where the eyes are (world), eased by the head; null = straight ahead */
  gaze: Vec3 | null = null;
  /** hands on a point in the world */
  hold: Partial<Record<Side, Vec3 | null>> = {};
  /** 0..1, moves the talking hand */
  talk = 0;
  /** standing slouch of this person, deg */ slouch = 0;
  bob = 0;
  /** how far the point is beyond what the neck reaches, rad: the body should follow */
  over = 0;
  private readonly tmp: any; private readonly j: Record<Side, number[]>; private readonly ik = createArmIKResult();
  private readonly arm: Record<Side, Shown> = { r: { a: [0, 6, 0, 0], wave: 0, hz: 1, w: 0 }, l: { a: [0, 6, 0, 0], wave: 0, hz: 1, w: 0 } };
  private bow = 0; private nod = 0; private yaw = 0; private pitch = 0; private vy = 0; private vp = 0; private beat = 0; private readonly grip: Record<Side, { p: Vec3; w: number }> = { r: { p: [0, 0, 0], w: 0 }, l: { p: [0, 0, 0], w: 0 } };
  constructor(private readonly rig: any, private readonly seed = 0) {
    this.tmp = createPose(rig); const j = (n: string): number => rig.jointIndex(n);
    this.j = { r: ['clavicle_r', 'shoulder_r', 'elbow_r', 'wrist_r'].map(j), l: ['clavicle_l', 'shoulder_l', 'elbow_l', 'wrist_l'].map(j) };
  }
  reset(): void { this.want = 'none'; this.gaze = null; this.hold = {}; this.talk = this.bow = this.nod = this.yaw = this.pitch = this.vy = this.vp = this.bob = this.over = 0; for (const s of ['r', 'l'] as const) { this.arm[s].w = this.arm[s].wave = this.grip[s].w = 0; } }
  /** 0..1 how far a hand has closed on its point */
  held(s: Side): number { return this.grip[s].w; }

  step(dt: number, head: Vec3, heading: number): void {
    const g = this.want === 'none' ? null : P[this.want], k = g?.fast ? 13 : 5.5;
    for (const s of ['r', 'l'] as const) {
      const to = g?.[s], q = this.arm[s];
      if (to) { const v = [to.flex, to.abd ?? 6, to.rot ?? 0, to.elbow]; if (q.w < 0.05) q.a = v; else for (let i = 0; i < 4; i++) q.a[i] = spring(q.a[i]!, v[i]!, k, dt); q.hz = to.hz ?? q.hz; }
      q.w = spring(q.w, to ? 1 : 0, k, dt); q.wave = spring(q.wave, (to?.wave ?? 0) * (g?.busy ? 1 : 0.12 + 0.88 * this.talk), 7, dt);
      const h = this.hold[s], r = this.grip[s]; if (h) { if (r.w < 0.05) r.p = [...h]; else for (let i = 0; i < 3; i++) r.p[i] = spring(r.p[i]!, h[i]!, 18, dt); }
      r.w = clamp(r.w + (h ? dt / 0.35 : -dt / 0.3), 0, 1);
    }
    this.bow = spring(this.bow, (g?.bow ?? 0) + this.slouch, g?.fast ? 10 : 4, dt); this.nod = spring(this.nod, g?.nod ?? 0, 4, dt); this.beat += dt;
    this.bob = g?.bob ? g.bob * Math.abs(Math.sin(this.beat * Math.PI * 2.1)) : spring(this.bob, 0, 8, dt);
    // the head: a damped spring, fast enough to be curious and too slow to twitch
    let y = 0, p = 0; this.over = 0;
    if (this.gaze) {
      const dx = this.gaze[0] - head[0], dz = this.gaze[2] - head[2], d = Math.hypot(dx, dz), raw = d > 0.15 ? wrap(Math.atan2(dx, dz) - heading) : 0;
      y = clamp(raw, -1.2, 1.2); if (Math.abs(raw) > 2.5) y = clamp(this.yaw * 9, -1.2, 1.2); // behind her: stay on the side the head is on
      this.over = Math.abs(raw) > 0.95 ? raw : 0; p = clamp(Math.atan2(head[1] - this.gaze[1], Math.max(0.3, d)), -0.45, 0.6);
    }
    const W = 9, Z = 2 * W; this.vy += ((y - this.yaw) * W * W - this.vy * Z) * dt; this.vp += ((p - this.pitch) * W * W - this.vp * Z) * dt;
    this.vy = clamp(this.vy, -5, 5); this.yaw += this.vy * dt; this.pitch += this.vp * dt;
  }

  /** Runs inside ragdom's pose solver: 4 floats per joint, relative to rest. `states` = last part poses, 7 floats each. */
  apply(pose: Float32Array, time: number, states: Float32Array): void {
    const rig = this.rig, t = time + this.seed * 1.7;
    for (const s of ['r', 'l'] as const) {
      const q = this.arm[s]; if (q.w < 0.01) continue;
      const wave = q.wave * (Math.sin(t * 2 * Math.PI * q.hz + (s === 'l' ? 0.9 : 0)) + 0.35 * Math.sin(t * 2 * Math.PI * q.hz * 0.43));
      setJointAngles(rig, this.tmp, `shoulder_${s}`, { flexion: (q.a[0]! + wave * 0.35) * D, abduction: q.a[1]! * D, rotation: q.a[2]! * D });
      setHingeAngle(rig, this.tmp, this.j[s][2]!, (q.a[3]! + wave) * D);
      this.mix(pose, this.j[s][1]!, q.w); this.mix(pose, this.j[s][2]!, q.w);
    }
    // breath, a slow shift of weight, and the bow of the gesture
    const breath = Math.sin(t * 1.5) * 1.1, sway = Math.sin(t * 0.53) * 1.6 + Math.sin(t * 0.31 + 2) * 1.2;
    this.add(pose, 'lumbar', (this.bow * 0.5) * D, sway * D, this.yaw * 0.12); this.add(pose, 'thoracic', (this.bow * 0.5 - breath) * D, -sway * 0.6 * D, this.yaw * 0.16);
    const nod = this.nod * D + this.talk * 0.05 * Math.sin(t * 6.1), up = (this.bow * 0.7) * D; // the face stays on what she looks at
    this.add(pose, 'neck', this.pitch * 0.45 + nod * 0.5 - up * 0.5, sway * 0.4 * D, this.yaw * 0.34); this.add(pose, 'head', this.pitch * 0.55 + nod * 0.5 - up * 0.5, 0, this.yaw * 0.38);
    for (const s of ['r', 'l'] as const) {
      const r = this.grip[s]; if (r.w <= 0) continue;
      for (const j of this.j[s]) for (let i = 0; i < 4; i++) this.tmp[4 * j + i] = pose[4 * j + i];
      solveArmIKInto(rig, s === 'l' ? 'left' : 'right', states, r.p, this.tmp, { clavicle: 0.5, avoidBody: false, searchSwivel: false }, this.ik, 7);
      const w = r.w * r.w * (3 - 2 * r.w); for (const j of this.j[s]) this.mix(pose, j, w);
    }
  }
  /** turns a joint on from where the walk has it */
  private add(pose: Float32Array, name: string, flexion: number, lateralBend: number, rotation: number): void {
    const j = this.rig.jointIndex(name), o = 4 * j, t = this.tmp; setJointAngles(this.rig, t, name, { flexion, lateralBend, rotation });
    const ax = pose[o]!, ay = pose[o + 1]!, az = pose[o + 2]!, aw = pose[o + 3]!, bx = t[o], by = t[o + 1], bz = t[o + 2], bw = t[o + 3];
    pose[o] = aw * bx + ax * bw + ay * bz - az * by; pose[o + 1] = aw * by - ax * bz + ay * bw + az * bx; pose[o + 2] = aw * bz + ax * by - ay * bx + az * bw; pose[o + 3] = aw * bw - ax * bx - ay * by - az * bz;
  }
  private mix(pose: Float32Array, j: number, k: number): void {
    const o = 4 * j, t = this.tmp;
    const s = pose[o]! * t[o] + pose[o + 1]! * t[o + 1] + pose[o + 2]! * t[o + 2] + pose[o + 3]! * t[o + 3] < 0 ? -k : k;
    let n = 0;
    for (let i = 0; i < 4; i++) { pose[o + i] = pose[o + i]! * (1 - k) + t[o + i] * s; n += pose[o + i]! ** 2; }
    n = 1 / Math.sqrt(n || 1);
    for (let i = 0; i < 4; i++) pose[o + i]! *= n;
  }
}
