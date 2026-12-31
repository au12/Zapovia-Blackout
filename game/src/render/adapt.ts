/**
 * Picks the picture size while playing. Pure: feed it frame times, it answers with a rung of the ladder.
 * It drops within two seconds, climbs slowly, and tries a rung that failed only once more.
 */
import { strength } from './quality';

export interface Rung { /** share of CSS pixels, before the screen's own density caps it */ scale: number; tier: 'low' | 'medium' | 'high' }
export const LADDER: readonly Rung[] = [
  { scale: 0.62, tier: 'low' }, { scale: 0.8, tier: 'low' }, { scale: 0.9, tier: 'medium' }, { scale: 1, tier: 'medium' }, { scale: 1.2, tier: 'medium' }, { scale: 1.25, tier: 'high' }, { scale: 1.5, tier: 'high' }, { scale: 1.75, tier: 'high' }, { scale: 2, tier: 'high' },
];
/** first guess from the graphics card's name: a strong one starts at High and only leaves it when it proves too slow */
export function firstRung(gpu: string): number { return [0, 3, 6][strength(gpu)]!; }
const WINDOW = 0.5, SLOW = 0.0195, FAST = 0.0178, SETTLE = 0.35;
export class Adapt {
  private sum = 0; private n = 0; private min = 9; private max = 0; private slow = 0; private good = 0; private wait = 0.5; private capped = false; private readonly fails = LADDER.map(() => 0);
  /** `top`: the highest rung that this screen can show */
  constructor(public rung: number, public top = LADDER.length - 1) { this.rung = Math.min(rung, top); }
  private go(to: number): boolean { to = Math.max(0, Math.min(this.top, to)); this.slow = this.good = 0; this.wait = SETTLE; if (to === this.rung) return false; this.rung = to; return true; }
  /** loading in the background made it stutter: that was not the picture's fault */
  forgive(): void { this.fails.fill(0); this.slow = this.good = 0; this.sum = this.n = this.max = 0; this.min = 9; this.wait = 1; }
  /** true when the rung changed */
  add(dt: number): boolean {
    if (dt <= 0) return false; if (dt > 0.6) dt = 0.6; // a stall or a hidden tab
    if (this.wait > 0) { this.wait -= dt; return false; }
    this.sum += dt; this.n++; this.min = Math.min(this.min, dt); this.max = Math.max(this.max, dt); if (this.sum < WINDOW || this.n < 2) return false;
    const avg = (this.sum - (this.n > 8 ? this.max : 0)) / (this.n - (this.n > 8 ? 1 : 0)), steady = this.max - this.min < 0.004; this.sum = this.n = this.max = 0; this.min = 9;
    const slow = this.capped ? 0.038 : SLOW, fast = this.capped ? 0.0345 : FAST;
    if (avg > slow) {
      this.good = 0; if (++this.slow < 2 && avg < 0.05) return false;
      // still an even 30 with the fewest pixels: the display or a battery saver holds it there, so aim for a steady 30 instead
      if (this.rung === 0) { if (!this.capped && steady && avg > 0.032 && avg < 0.035) { this.capped = true; this.fails.fill(0); return this.go(2); } this.slow = 0; return false; }
      for (let i = this.rung; i <= this.top; i++) this.fails[i]!++;
      return this.go(this.rung - (avg > 0.045 ? 3 : avg > 0.028 ? 2 : 1));
    }
    this.slow = 0; if (avg > fast) { this.good = 0; return false; }
    const next = this.rung + 1; if (next > this.top || this.fails[next]! >= 2) return false;
    return ++this.good * WINDOW >= (this.fails[next] ? 30 : 2) && this.go(next);
  }
}
