/** Flat 12's plug fuse: it blows once, and then something else has to go into the holder. */
import type { BodyId, NpcId, Side, Vec3 } from '../contract';
import { FUSE } from '../layout';
import { dist, type Kit } from './kit';
import { shapeMesh } from './mesh';

interface Host { body(id: string): BodyId | null; spawn(id: string, at: Vec3): void; remove(id: string, backIn: number): void; flatsOpen(): boolean }
/** what fits, and its resistance */
const FITS: Record<string, number> = { 'fuse-spare': 0.001, 'fuse-lent': 0.001, fork: 0.01, sausage: 1500 };
export const F = { /** seconds of light before the old one gives up */ blow: 5, reach: 0.16, dwell: 0.3, /** the fork: seconds until the unprotected breaker drops, once */ fork: 12, sausage: 15 };

export class Fuse {
  /** the thing in the holder; null = empty, 'old' = the first one */
  inside: string | null = 'old'; blown = false;
  private lock = 0; private t = 0; private lit = 0; private hot = 0; private tripped = false; private quiet = 0; private bag = false; private shown = false;
  private readonly holder: BodyId;
  constructor(private readonly k: Kit, private readonly host: Host) {
    this.holder = k.sim.addStatic({ shape: { box: [0.04, 0.045, 0.02] }, pos: [FUSE[0], FUSE[1], FUSE[2] - 0.03], tag: 'panel' });
    k.bind(this.holder, () => shapeMesh('fuse-holder', { box: [0.04, 0.045, 0.02] }, 0xe4dcc8));
  }
  reset(): void {
    if (this.lock) this.k.sim.breakJoint(this.lock);
    this.lock = this.t = this.lit = this.hot = this.quiet = 0; this.blown = this.tripped = this.bag = this.shown = false; this.inside = 'old'; this.k.items.delete('fuse-holder');
  }
  /** a working replacement is in */
  get good(): boolean { return this.blown && !!this.inside && this.inside !== 'sausage'; }
  /** may a hand close on this? A real fuse stays where it was put. */
  loose(id: string): boolean { return this.inside !== id || (!id.startsWith('fuse') && this.quiet <= 0); }
  private use(id: string): void { this.k.c.bus.emit('prop:use', { id, by: 'hero' }); }
  private free(): void { if (this.lock) this.k.sim.breakJoint(this.lock); this.lock = 0; this.inside = null; this.k.circuit.setFuse(null); }

  /** somebody takes a thing in hand */
  grabbed(id: string, side: Side): void {
    if (id === 'toolbag' && !this.bag) { this.bag = true; this.k.next(() => { const b = this.host.body('toolbag'); if (!b) return; const p = this.k.sim.pos(b); this.host.spawn('fuse-spare', [Math.max(-2.85, p[0] + 0.05), p[1] + 0.2, p[2] + 0.18]); this.use('bag-open'); }); }
    if (id !== this.inside) return;
    const live = this.k.circuit.volts('F12') > 50; this.free();
    if (id === 'fork' && live) this.k.next(() => { const { c } = this.k, pos = c.hero.hand(side); c.hero.shock(0.8); c.bus.emit('hero:shock', { volts: 230, pos }); c.bus.emit('spark', { pos, power: 0.6 }); });
  }
  dropped(id: string): void { if (id === this.inside) this.free(); }
  lend(npc: NpcId): void { const v = this.k.c.npc.list().find((n) => n.id === npc) as { hand?: Vec3; pos: Vec3 } | undefined; if (v) this.host.spawn('fuse-lent', v.hand ? [...v.hand] : [v.pos[0], 1.1, v.pos[2]]); }

  step(dt: number): void {
    const { k } = this, x = k.circuit; this.quiet = Math.max(0, this.quiet - dt);
    if (!this.shown && this.host.flatsOpen()) { this.shown = true; k.items.set('fuse-holder', { id: 'fuse-holder', label: 'Fuse holder, flat 12', body: this.holder, verbs: ['use'], fixed: true, catchRadius: 0.13, gripPoint: () => [...FUSE] }); }
    const on = x.flatPowered('f12') && x.fuseAmps() > 0.05;
    if (!this.blown) { // his stabilizer warms up, hums, and takes the old fuse with it
      this.lit = on ? this.lit + dt : 0; if (this.lit < F.blow) return;
      this.blown = true; this.free(); k.c.bus.emit('spark', { pos: [...FUSE], power: 0.7 }); k.c.bus.emit('prop:use', { id: 'fuse-blown', by: 'tikhon' }); return;
    }
    if (this.inside === 'fork') { this.hot = on ? this.hot + dt : this.hot; if (this.hot > F.fork && !this.tripped) { this.tripped = true; k.c.bus.emit('spark', { pos: [...FUSE], power: 0.9 }); x.trip('f12'); } }
    if (this.inside === 'sausage' && x.fuseAmps() > 0.02 && (this.hot += dt) > F.sausage) { this.use('sausage-cooked'); k.next(() => this.host.remove('sausage', 25)); this.hot = 0; }
    if (this.inside) { this.t = 0; return; }
    let near: string | null = null; for (const id of Object.keys(FITS)) { const b = this.host.body(id); if (b && k.byHero(id) && dist(k.sim.pos(b), FUSE) < F.reach) near = id; }
    this.t = near && this.shown ? this.t + dt : 0; if (!near || this.t < F.dwell) return;
    const id = near; this.t = 0; k.next(() => this.put(id));
  }
  private put(id: string): void {
    const { k } = this; k.letGo(id); const b = this.host.body(id); if (!b || k.held.has(id) || this.inside) return;
    const at: Vec3 = [FUSE[0], FUSE[1], FUSE[2] + 0.02]; k.sim.setPose(b, at, id === 'sausage' ? [0, 0, Math.SQRT1_2, Math.SQRT1_2] : id === 'fork' ? [0, 0, 0, 1] : [Math.SQRT1_2, 0, 0, Math.SQRT1_2]); k.sim.setVel(b, [0, 0, 0], [0, 0, 0]);
    this.lock = k.sim.fixedJoint(b, null, at); this.inside = id; this.quiet = 1.5; this.hot = 0; k.circuit.setFuse(id, FITS[id]); this.use(id.startsWith('fuse') ? 'fuse-in' : `${id}-in`);
    if (id === 'fork') k.c.bus.emit('spark', { pos: at, power: 0.4 });
  }
}
