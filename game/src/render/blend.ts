/** The game moves in 60 steps a second, the screen may show 120 pictures. Everything drawn lies between the last two steps; bodies do that in the sim, camera and followers here. */
import type { Vec3 } from '../contract';
import type { CameraPose } from '../camera/index';

/** farther than this in one step is a cut or a restart, not a movement */
const JUMP = 0.5;
const far = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > JUMP, mix = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a: Vec3): Vec3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export class CameraBlend {
  private a: CameraPose | null = null; private b: CameraPose | null = null; private mode = '';
  /** after every fixed step; `mode` names the view, and a new name is a cut */
  step(p: CameraPose, mode: string): void { const same = this.b && mode === this.mode && !far(this.b.pos, p.pos); this.a = same ? this.b : p; this.b = p; this.mode = mode; }
  /** the pose to draw. `live` is what the camera says now: it wins when the view changed without a step (pause menu, restart) */
  at(alpha: number, live: CameraPose, mode: string): CameraPose {
    const { a, b } = this, t = Math.max(0, Math.min(1, alpha)); if (!a || !b || mode !== this.mode || far(b.pos, live.pos)) return live; if (a === b) return b;
    const forward = unit(mix(a.forward, b.forward, t)), right = unit(cross(forward, mix(a.up, b.up, t)));
    return { pos: mix(a.pos, b.pos, t), forward, right, up: cross(right, forward), fov: a.fov + (b.fov - a.fov) * t, fisheye: b.fisheye };
  }
  clear(): void { this.a = this.b = null; }
}
/** the same for single points: his brow, a hand with a candle */
export class PointBlend {
  private readonly m = new Map<string, [Vec3, Vec3]>();
  step(id: string, p: Vec3): void { const old = this.m.get(id)?.[1]; this.m.set(id, [old && !far(old, p) ? old : [...p], [...p]]); }
  at(id: string, alpha: number, live: Vec3): Vec3 { const l = this.m.get(id); return l && !far(l[1], live) ? mix(l[0], l[1], Math.max(0, Math.min(1, alpha))) : live; }
  clear(): void { this.m.clear(); }
}
