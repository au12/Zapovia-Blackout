/**
 * Turns two leg keys into steps, and mistakes into wobble. Pure, no physics.
 * At every stage he finishes what the player starts: a tap becomes a whole short step, the next key waits for the foot to land,
 * a leg held too long comes down by itself. Each of those costs a little more wobble per stage, and at
 * stage 3 there is a slow beat to walk on. At full wobble he teeters: standing still saves him, carrying on puts him down.
 */
import type { Side, Stage } from '../contract';
import { TUNE } from './tuning';

export interface LegRead { phase: 'stand' | 'lift' | 'plant'; hold: number }
export class Gait {
  wobble = 0;
  legL = false; legR = false;
  /** seconds this leg has been up, for the stride */
  up = { L: 0, R: 0 };
  /** last mistake, for tests and the tune panel */
  fault = '';
  private last: Side | null = null;
  private want = { L: -1, R: -1 }; private key = { L: false, R: false }; private letUp = { L: false, R: false };
  private stillFor = 0;
  /** seconds at full wobble */ teeter = 0;

  reset() { this.wobble = 0; this.legL = this.legR = false; this.last = null; this.up = { L: 0, R: 0 }; this.want = { L: -1, R: -1 }; this.key = { L: false, R: false }; this.letUp = { L: false, R: false }; this.fault = ''; this.stillFor = this.teeter = 0; }
  add(w: number, why: string, cap = 1.2) { this.wobble = Math.max(this.wobble, Math.min(cap, this.wobble + w)); this.fault = why; }
  /**
   * `beat` is -1..1: how far he leans to his right right now (0 below stage 3).
   * Returns true when he should fall.
   */
  step(keys: { L: boolean; R: boolean }, legs: Record<Side, LegRead>, stage: Stage, beat: number, leaning: boolean, dt: number): boolean {
    const G = TUNE.gait, k = TUNE.stage.clumsy[stage]!, min = G.minStep[stage]!, helped = min > 0, cap = G.cap[stage]!;
    const isUp = (s: Side) => (s === 'L' ? this.legL : this.legR);
    const oops = (w: number, why: string) => this.add(w * k, why, cap);
    for (const s of ['L', 'R'] as Side[]) {
      const o: Side = s === 'L' ? 'R' : 'L', on = isUp(s);
      if (keys[s] && !this.key[s]) { if (helped && on) oops(G.stamp * 0.5, 'double tap'); else this.want[s] = 0; }
      if (!keys[s]) {
        this.letUp[s] = true;
        if (!helped && this.want[s] >= 0 && !on) { this.want[s] = -1; this.last = null; oops(G.stamp, 'stamp'); } // let go before it ever left the floor
      }
      let lift = on;
      if (on) {
        this.up[s] += dt;
        if (this.letUp[s] && this.up[s] >= min) { lift = false; if (!helped && this.up[s] < G.minHold) oops(G.stamp, 'stamp'); else if (helped && this.up[s] < min + 0.02) oops(G.tapped, 'short step'); }
        else if (helped && this.want[o] >= 0 && this.up[s] >= min) lift = false; // the newer key wins
        else if (helped && this.up[s] > G.autoPlant[stage]!) { lift = false; oops(G.overhold * 0.3, 'held too long'); }
        else if (this.up[s] > G.overholdAt) oops(G.overhold * dt, 'held too long');
        if (lift && leaning) oops(G.leanStep * dt, 'leaning back on one leg');
        if (!lift) this.last = s;
      } else if (this.want[s] >= 0) {
        this.want[s] += dt;
        const landed = legs[o].phase === 'stand' && !isUp(o);
        // the foot waits for the other one to land; at stage 3, insist and he goes up with nothing under him
        if (landed && legs[s].phase === 'stand' || (!helped && this.want[s] > G.buffer && keys[o])) {
          if (this.want[s] > G.rush) oops(G.hurried * G.patience[stage]!, 'hurried');
          lift = true; this.up[s] = 0; this.want[s] = -1; this.letUp[s] = !keys[s];
          if (this.last === s) oops(G.sameLeg, 'same leg');
          // beat > 0 loads the right leg
          if (Math.abs(beat) > 0.25 && (beat > 0) === (s === 'R')) this.add(G.offBeat, 'off beat');
        } else if (helped && !keys[s] && this.want[s] > 0.8) this.want[s] = -1;
      }
      if (s === 'L') this.legL = lift; else this.legR = lift;
      this.key[s] = keys[s];
    }
    if (this.legL && this.legR) oops(G.bothLegs * dt, 'both legs');
    this.stillFor = this.legL || this.legR ? 0 : this.stillFor + dt;
    if (this.wobble >= 1) this.teeter = Math.max(this.teeter, 1e-3);
    if (this.teeter > 0) this.teeter = this.wobble < 0.82 ? 0 : keys.L || keys.R ? this.teeter + dt : this.teeter;
    const fall = this.teeter > G.teeter, saving = this.teeter > 0 && !keys.L && !keys.R;
    this.wobble = Math.max(0, this.wobble - (saving ? G.save : this.stillFor > 0.4 ? G.recoverStill : G.recover[stage]!) * dt);
    return fall;
  }
}
