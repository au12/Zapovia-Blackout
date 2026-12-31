/** What the parts of the world share: the registry of interactables, who holds what, and work put off to the next step. */
import type { ActorId, BodyId, Ctx, Side, Vec3 } from '../contract';
import type { HeroItem } from '../hero';
import type { SimX } from '../sim';
import type { CircuitX } from '../circuit';
import type * as THREE from 'three';
import { qrot } from '../sim/shapes';

export const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export interface Holder { by: ActorId; side: Side }

export class Kit {
  readonly items = new Map<string, HeroItem>();
  readonly held = new Map<string, Holder>();
  private later: (() => void)[] = [];
  constructor(readonly c: Ctx) {}
  get sim(): SimX { return this.c.sim as SimX; }
  get circuit(): CircuitX { return this.c.circuit as CircuitX; }
  /** register a thing; holding is tracked for everybody */
  add(it: HeroItem): HeroItem {
    const grab = it.onGrab, let_ = it.onRelease;
    it.onGrab = (by, s) => { this.held.set(it.id, { by, side: s }); grab?.(by, s); };
    it.onRelease = (by, s, v) => { this.held.delete(it.id); let_?.(by, s, v); };
    this.items.set(it.id, it); return it;
  }
  drop(id: string): void { this.items.delete(id); this.held.delete(id); }
  byHero(id: string): Side | null { const h = this.held.get(id); return h?.by === 'hero' ? h.side : null; }
  private pressed = new Map<string, number>();
  /** a button answers once per press: the hand may close on it twice */
  once(id: string): boolean { const t = this.c.state.time, ok = t - (this.pressed.get(id) ?? -9) > 0.7; if (ok) this.pressed.set(id, t); return ok; }
  /** open the hero's hand if it holds this. Never from inside onGrab: use `next`. */
  letGo(id: string): void { for (const s of ['L', 'R'] as Side[]) if (this.c.hero.held(s) === id) this.c.hero.release(s); }
  next(f: () => void): void { this.later.push(f); }
  flush(): void { const l = this.later; this.later = []; for (const f of l) f(); }
  clear(): void { this.later = []; this.pressed.clear(); this.held.clear(); }
  /** a point given in body space, in the world */
  at(b: BodyId, p: Vec3): Vec3 { const o = this.sim.pos(b), r = qrot(this.sim.rot(b), p); return [o[0] + r[0], o[1] + r[1], o[2] + r[2]]; }
  bind(b: BodyId, m: () => THREE.Object3D): void { this.c.render?.bind(b, m()); }
  unbind(b: BodyId): void { this.c.render?.unbind(b); }
  /** the hero's hand is reaching: his mouse button is down */
  pressing(s: Side): boolean { return s === 'L' ? this.c.input.handL : this.c.input.handR; }
}
