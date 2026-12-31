/** Where a hand wants to be: a spring the drink makes looser. Pure, no physics. */
import type { Vec3 } from '../contract';
import { TUNE } from './tuning';

export class HandSpring {
  pos: Vec3 | null = null;
  private vel: Vec3 = [0, 0, 0];
  reset(at: Vec3 | null = null) { this.pos = at ? [...at] : null; this.vel = [0, 0, 0]; }
  kick(v: Vec3) { for (let i = 0; i < 3; i++) this.vel[i]! += v[i]!; }
  /** `settled` = the cursor has been still long enough: the hand always comes to rest */
  step(target: Vec3, from: Vec3, stage: number, settled: boolean, dt: number): Vec3 {
    if (!this.pos) { this.pos = [...from]; this.vel = [0, 0, 0]; }
    const S = TUNE.stage, at = (l: number[]) => { const i = Math.min(l.length - 2, Math.floor(stage)); return l[i]! + (l[i + 1]! - l[i]!) * (stage - i); }, hz = settled ? TUNE.hand.settleHz : at(S.handHz), z = settled ? 1 : at(S.handDamp), w = 2 * Math.PI * hz;
    for (let i = 0; i < 3; i++) {
      // semi-implicit, two substeps: stable at every setting
      for (let n = 0; n < 2; n++) {
        this.vel[i]! += (w * w * (target[i]! - this.pos[i]!) - 2 * z * w * this.vel[i]!) * dt / 2;
        this.pos[i]! += this.vel[i]! * dt / 2;
      }
    }
    return this.pos;
  }
}
/** Seconds the cursor has stayed put. */
export class Still {
  t = 0; private at: [number, number] = [9, 9];
  step(aim: [number, number], dt: number): boolean {
    if (Math.hypot(aim[0] - this.at[0], aim[1] - this.at[1]) > TUNE.hand.stillMove) { this.at = [aim[0], aim[1]]; this.t = 0; } else this.t += dt;
    return this.t >= TUNE.hand.still;
  }
}
