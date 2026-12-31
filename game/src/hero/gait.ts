/**
 * Turns two leg keys into steps, and mistakes into wobble. Pure, no physics.
 * Rules the player can learn: hold, let go, let it land, then the other leg. Stamping, rushing, both legs at once,
 * the same leg twice and holding too long each add a fixed amount of wobble. At 1 he goes down.
 */
import type { Side, Stage } from '../contract';
import { TUNE } from './tuning';

export interface LegRead { phase: 'stand' | 'lift' | 'plant'; hold: number }
export class Gait {
  wobble = 0;
  legL = false; legR = false;
  /** last mistake, for tests and the tune panel */
  fault = '';
  private last: Side | null = null;
  private held = { L: 0, R: 0 }; private want = { L: -1, R: -1 }; private key = { L: false, R: false };
  private stillFor = 0;

  reset() { this.wobble = 0; this.legL = this.legR = false; this.last = null; this.held = { L: 0, R: 0 }; this.want = { L: -1, R: -1 }; this.key = { L: false, R: false }; this.fault = ''; this.stillFor = 0; }
  add(w: number, why: string) { this.wobble = Math.min(1.2, this.wobble + w); this.fault = why; }
  /**
   * `beat` is -1..1: how far he leans to his right right now (0 below stage 3).
   * Returns true when he should fall.
   */
  step(keys: { L: boolean; R: boolean }, legs: Record<Side, LegRead>, stage: Stage, beat: number, leaning: boolean, dt: number): boolean {
    const G = TUNE.gait, k = TUNE.stage.clumsy[stage]!;
    for (const s of ['L', 'R'] as Side[]) {
      const o: Side = s === 'L' ? 'R' : 'L', on = s === 'L' ? this.legL : this.legR;
      if (keys[s] && !this.key[s]) this.want[s] = 0;
      if (!keys[s] && this.want[s] >= 0 && !on) { this.want[s] = -1; this.last = null; this.add(G.stamp * k, 'stamp'); } // let go before it ever left the floor
      let lift = on && keys[s];
      if (on && !keys[s]) { // released
        if (this.held[s] < G.minHold) this.add(G.stamp * k, 'stamp');
        this.last = s; this.want[s] = -1;
      }
      if (!on && this.want[s] >= 0) {
        this.want[s] += dt;
        const landed = legs[o].phase === 'stand' && !(o === 'L' ? this.legL : this.legR);
        // the foot waits for the other one to land; insist and he goes up with nothing under him
        if (landed && legs[s].phase === 'stand' || this.want[s] > G.buffer && keys[o]) {
          if (this.want[s] > G.rush) this.add(G.hurried * k, 'hurried');
          lift = true; this.held[s] = 0; this.want[s] = -1;
          if (this.last === s) this.add(G.sameLeg * k, 'same leg');
          // beat > 0 loads the right leg
          if (Math.abs(beat) > 0.25 && (beat > 0) === (s === 'R')) this.add(G.offBeat, 'off beat');
        }
      }
      if (lift) {
        this.held[s] += dt;
        if (this.held[s] > G.overholdAt) this.add(G.overhold * k * dt, 'held too long');
        if (leaning) this.add(G.leanStep * k * dt, 'leaning back on one leg');
      }
      if (s === 'L') this.legL = lift; else this.legR = lift;
      this.key[s] = keys[s];
    }
    if (this.legL && this.legR) this.add(G.bothLegs * k * dt, 'both legs');
    this.stillFor = this.legL || this.legR ? 0 : this.stillFor + dt;
    const fall = this.wobble >= 1;
    this.wobble = Math.max(0, this.wobble - (this.stillFor > 0.4 ? G.recoverStill : G.recover[stage]!) * dt);
    return fall;
  }
}
