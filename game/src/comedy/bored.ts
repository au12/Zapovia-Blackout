/** Nobody touches the keys: Gennady entertains himself. Any input ends it in the same step. */
import type { Ctx } from '../contract';
import type { WorldX } from '../world';
import { lastInput } from '../input/activity';
import { job } from '../rules/job';

export const BORED = ['medal', 'sleep', 'lecture', 'conduct', 'count'] as const;
export type BoredKind = (typeof BORED)[number];
export interface BoredState { kind: BoredKind; /** seconds into it */ t: number; /** how long it lasts */ sec: number }
const states = new WeakMap<object, BoredState | null>();
export function bored(c: Ctx): BoredState | null { return states.get(c.state) ?? null; }
const SEC: Record<BoredKind, number> = { medal: 6, sleep: 11, lecture: 9, conduct: 9, count: 6 }, FIRST = 25, AGAIN = 12;

export class Bored {
  private c!: Ctx; private still = 0; private aim: [number, number] = [0, 0]; private bag: BoredKind[] = []; private wait = FIRST; private last: BoredKind | null = null; private said = 0;
  private say: (kind: BoredKind, key: string, delay: number) => void = () => {};
  init(c: Ctx, say: Bored['say']): void { this.c = c; this.say = say; states.set(c.state, null); }
  get now(): BoredState | null { return this.c ? bored(this.c) : null; }
  stop(): void { if (this.c) states.set(this.c.state, null); this.still = 0; this.wait = FIRST; }
  private input(): boolean {
    const at = lastInput(this.c); if (at !== null) return Math.abs(this.c.sim.time - at) < 0.03; // real events only: the sticking cursor moves with him
    const i = this.c.input, moved = Math.hypot(i.aim[0] - this.aim[0], i.aim[1] - this.aim[1]) > 0.004; if (moved) this.aim = [i.aim[0], i.aim[1]];
    return moved || i.legL || i.legR || i.bow || i.lean || i.handL || i.handR || i.toggleCamera;
  }
  private danger(): boolean {
    const { c } = this, id = job(c).id;
    return c.hero.fallen || c.npc.heat() >= 4 || id === 'hold' || (['L', 'R'] as const).some((s) => /^(wire|plug|lamp-clip|lever|breaker|polisher|cat|housephone)/.test(c.hero.held(s) ?? '')) || c.npc.list().some((n) => n.id === 'officer' && n.visible);
  }
  step(dt: number, busy: boolean): void {
    const { c } = this; let b = bored(c);
    if (this.input() || this.danger()) { this.stop(); return; }
    this.still += dt;
    if (b) {
      b.t += dt; const long = b.kind === 'lecture' ? 3 : 1;
      if (b.kind !== 'sleep' && this.said < long && b.t > 0.8 + this.said * 3) { this.said++; this.say(b.kind, `bored_${b.kind}`, 0); }
      if (b.t < b.sec) return;
      if (b.kind === 'sleep') this.say('sleep', 'bored_sleep', 0);
      states.set(c.state, null); this.still = 0; this.wait = AGAIN; return;
    }
    if (busy || this.still < this.wait) return;
    const w = c.world as WorldX, can = (k: BoredKind) => k !== 'conduct' || (w.radioOn && c.circuit.flatPowered('f12'));
    if (!this.bag.some(can)) { this.bag = [...BORED]; for (let i = this.bag.length - 1; i > 0; i--) { const j = Math.floor(c.rng() * (i + 1)); [this.bag[i], this.bag[j]] = [this.bag[j]!, this.bag[i]!]; } if (this.bag.find(can) === this.last) this.bag.reverse(); }
    const kind = this.bag.find(can)!; this.bag.splice(this.bag.indexOf(kind), 1); this.last = kind; this.said = 0;
    b = { kind, t: 0, sec: SEC[kind] * (1 + 0.25 * c.state.stage) }; states.set(c.state, b);
  }
}
