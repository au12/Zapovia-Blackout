/** Arm poses laid over the walk. Degrees; r = right arm, l = left arm. Slow blends, so a hand never swats anybody. */
import { createPose, setHingeAngle, setJointAngles } from 'ragdom';
import type { Gesture } from './types';

const D = Math.PI / 180;
interface ArmPose { flex: number; abd?: number; rot?: number; elbow: number; /** motion on the elbow and shoulder, deg, at `hz` */ wave?: number; hz?: number }
interface Pose { r?: ArmPose; l?: ArmPose; bow?: number; nod?: number }
const P: Record<Exclude<Gesture, 'none'>, Pose> = {
  hips: { r: { flex: -18, abd: 38, rot: 40, elbow: 95 }, l: { flex: -18, abd: 38, rot: 40, elbow: 95 }, bow: 6 },
  wag: { r: { flex: 55, abd: 12, elbow: 85, wave: 16, hz: 2.6 }, l: { flex: -18, abd: 38, rot: 40, elbow: 95 }, bow: 9 },
  point: { r: { flex: 78, abd: 6, elbow: 12, wave: 4, hz: 1.7 }, bow: 5 },
  phone: { r: { flex: 48, abd: 28, rot: 20, elbow: 138 }, l: { flex: 20, abd: 25, elbow: 60, wave: 18, hz: 1.3 } },
  film: { r: { flex: 68, abd: 4, elbow: 62 }, l: { flex: 58, abd: -4, rot: 25, elbow: 78 } },
  candle: { r: { flex: 42, abd: 6, elbow: 70 } },
  reach: { r: { flex: 62, abd: 4, elbow: 25 }, l: { flex: 55, abd: 6, elbow: 32 }, bow: 10 },
  shove: { r: { flex: 74, abd: 6, elbow: 14 }, l: { flex: 74, abd: 6, elbow: 14 }, bow: 13 },
  carry: { r: { flex: 38, abd: 4, rot: 15, elbow: 82 }, l: { flex: 38, abd: 4, rot: 15, elbow: 82 } },
  afraid: { r: { flex: 82, abd: 24, elbow: 98 }, l: { flex: 82, abd: 24, elbow: 98 }, bow: -10 },
  fold: { r: { flex: 34, abd: 4, rot: 52, elbow: 100 }, l: { flex: 28, abd: 4, rot: 52, elbow: 104 } },
  write: { r: { flex: 34, abd: 2, rot: 28, elbow: 98, wave: 5, hz: 4 }, l: { flex: 38, abd: 4, rot: 22, elbow: 88 }, nod: 18 },
  fiddle: { r: { flex: 70, abd: 4, elbow: 48, wave: 9, hz: 2.2 }, l: { flex: 62, abd: 2, elbow: 58, wave: 7, hz: 1.7 }, bow: 6 },
  throw: { r: { flex: 60, abd: 30, elbow: 40 } },
};

export class GestureLayer {
  want: Gesture = 'none';
  private shown: Gesture = 'none'; private w = 0; private readonly tmp: any;
  private readonly arms: Record<'r' | 'l', number[]>; private readonly trunk: number[];
  constructor(private readonly rig: any) {
    this.tmp = createPose(rig);
    const j = (n: string): number => rig.jointIndex(n);
    this.arms = { r: [j('shoulder_r'), j('elbow_r')], l: [j('shoulder_l'), j('elbow_l')] };
    this.trunk = [j('lumbar'), j('thoracic')];
  }
  reset(): void { this.want = this.shown = 'none'; this.w = 0; }
  step(dt: number): void {
    if (this.shown !== this.want) { this.w -= dt / 0.3; if (this.w <= 0) { this.w = 0; this.shown = this.want; } }
    else if (this.shown !== 'none') this.w = Math.min(1, this.w + dt / 0.45);
  }
  /** Runs inside ragdom's pose solver: 4 floats per joint, relative to rest. */
  apply(pose: Float32Array, time: number): void {
    if (this.shown === 'none' || this.w <= 0) return;
    const g = P[this.shown], k = this.w * this.w * (3 - 2 * this.w), rig = this.rig;
    for (const s of ['r', 'l'] as const) {
      const a = g[s];
      if (!a) continue;
      const wave = a.wave ? a.wave * Math.sin(time * 2 * Math.PI * (a.hz ?? 1)) : 0;
      setJointAngles(rig, this.tmp, `shoulder_${s}`, { flexion: (a.flex + wave * 0.3) * D, abduction: (a.abd ?? 6) * D, rotation: (a.rot ?? 0) * D });
      setHingeAngle(rig, this.tmp, this.arms[s][1]!, (a.elbow + wave) * D);
      for (const j of this.arms[s]) this.mix(pose, j, k);
    }
    if (g.bow) { for (const n of ['lumbar', 'thoracic']) setJointAngles(rig, this.tmp, n, { flexion: (g.bow / 2) * D }); for (const j of this.trunk) this.mix(pose, j, k); }
    if (g.nod) { setJointAngles(rig, this.tmp, 'neck', { flexion: g.nod * D }); this.mix(pose, rig.jointIndex('neck'), k); }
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
