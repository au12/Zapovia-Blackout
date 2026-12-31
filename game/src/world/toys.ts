/** Things that have nothing to do with the job. Nothing here may block it: no toy is an objective, and every toy comes home again. */
import type { ActorId, BodyId, FlatId, Quat, Side, Vec3 } from '../contract';
import { DOORS, FIXTURES, FURNITURE, STAIRS } from '../layout';
import type { HeroItem, HeroX } from '../hero';
import { job } from '../rules/job';
import { dist, type Kit } from './kit';
import { shapeMesh } from './mesh';
import type { PropDef } from './props';

interface Thing { def: PropDef; body: BodyId }
interface Host { get(id: string): Thing | undefined; all(): Iterable<Thing>; remove(id: string, backIn: number): void; spawn(id: string): void }
const HOP = 0.5, G = 9.81, STAIR = 60, HOLD_CAT = 5;
/** where the cat likes to sit; the chair first */
const PERCH: Vec3[] = [[-2.7, 0.57, 1.8], [3.15, 0.62, 1.95], [-2.9, 0.12, 1.35], [-1.9, 0.12, 0.9], [2.6, 0.12, 0.9], [1.0, 0.12, 2.0]];

export class Toys {
  landingLamp = true; station = 0; letterGiven = false; tapedBell: FlatId | null = null; hats: string[] = []; signUp = false;
  private stair = 0; private hatJoint = new Map<string, number>(); private hang = 0; private signT = 0; private signQuiet = 0; private duel = 0; private flipBack = -1;
  private held = 0; private leaps = 0; private catT = 0; private perch = 0; private seen = 0; private mail = 0;
  private squeeze = 0; private notes = 0; private motor = false; private dir = 0; private phone = 0; private eat = new Map<string, number>(); private crash: { t: number; id: string }[] = [];
  private tapeT = 0; private ring = 0; private out = new Map<string, number>(); private headT = new Map<string, number>(); private near = 0; private rung = -9;
  constructor(private readonly k: Kit, private readonly host: Host) {
    for (const [id, f] of Object.entries(FIXTURES)) {
      const rot: Quat = [0, Math.sin(f.yaw / 2), 0, Math.cos(f.yaw / 2)], body = k.sim.addStatic({ shape: { box: f.half }, pos: f.pos, rot, tag: 'fixture' });
      k.bind(body, () => shapeMesh(id, { box: f.half }, { hook: 0x8a8a86, chute: 0x5b6258, mailbox: 0x3d5a72, housephone: 0x7d2b22, calendar: 0xe6dfc8 }[id] ?? 0xd8d2bf));
      k.add(this.fixture(id, body, [f.pos[0] + Math.sin(f.yaw) * f.half[2], f.pos[1], f.pos[2] + Math.cos(f.yaw) * f.half[2]]));
    }
  }
  get stairLight(): number { return this.stair <= 0 || this.k.circuit.switchState('main') !== 'on' ? 0 : Math.min(1, this.stair / 1.5); }
  private use(id: string, by: ActorId = 'hero'): void { this.k.c.bus.emit('prop:use', { id, by }); }
  private fixture(id: string, body: BodyId, at: Vec3): HeroItem {
    const { k } = this, label: Record<string, string> = { hook: 'Hook', 'switch-landing': 'Light switch', calendar: 'Calendar', chute: 'Garbage chute', 'stair-button': 'Stair light', housephone: 'House phone', mailbox: 'Mailboxes' };
    const press = (f: () => void) => () => k.next(() => { k.letGo(id); if (k.once(id)) f(); });
    const act: Record<string, () => void> = {
      'switch-landing': press(() => { if (this.k.circuit.switchState('main') !== 'on') { this.use('switch-dead'); return; } this.landingLamp = !this.landingLamp; this.use('switch-landing'); this.flipBack = !this.landingLamp && this.duel < 6 ? Math.max(0.5, 4 - this.duel * 0.7) : -1; if (!this.landingLamp && this.duel >= 6) this.use('duel-won'); }),
      calendar: press(() => this.use('calendar')), chute: press(() => this.use('chute-flap')),
      'stair-button': press(() => { if (this.k.circuit.switchState('main') !== 'on') { this.use('switch-dead'); return; } this.stair = STAIR; this.use('stair-button'); }),
      mailbox: press(() => { this.use('mailbox'); if (++this.mail === 1) { this.host.spawn('letter'); this.use('letter-found'); } }),
      housephone: () => { this.phone = 3.2; },
    };
    return { id, label: label[id] ?? id, body, fixed: true, verbs: id === 'hook' ? ['use'] : ['grab', 'use'], catchRadius: id === 'hook' ? 0.18 : id === 'chute' || id === 'mailbox' ? 0.17 : 0.12, gripPoint: () => [...at], onGrab: act[id], ...(id === 'hook' ? {} : { toy: id === 'chute' ? 'mess' : 'game' }) } as HeroItem;
  }

  reset(): void {
    const { sim } = this.k; for (const j of this.hatJoint.values()) sim.breakJoint(j); this.hatJoint.clear(); if (this.hang) sim.breakJoint(this.hang);
    this.landingLamp = true; this.station = this.stair = this.hang = this.signT = this.signQuiet = this.duel = this.held = this.leaps = this.catT = this.perch = this.mail = this.squeeze = this.notes = this.phone = this.tapeT = this.ring = this.near = this.dir = 0;
    this.flipBack = -1; this.rung = -9; this.letterGiven = this.signUp = this.motor = false; this.tapedBell = null; this.hats = []; this.eat.clear(); this.out.clear(); this.headT.clear(); this.crash = [];
  }
  /** world tells us when a thing is taken or let go */
  grabbed(id: string, by: ActorId): void {
    const { sim } = this.k, j = this.hatJoint.get(id); if (j) { sim.breakJoint(j); this.hatJoint.delete(id); this.hats = this.hats.filter((h) => h !== id); this.headT.set(id, -1.2); }
    if (id === 'sign' && this.hang) { sim.breakJoint(this.hang); this.hang = 0; this.signUp = false; this.signT = -1; }
    if (by !== 'hero') return;
    if (id === 'cat') { this.held = 0; if (this.leaps) this.k.next(() => this.leap(true)); else this.use('cat'); }
    if (id === 'accordion') this.squeeze = 0.4;
    if (id === 'radio') { this.station = (this.station + 1) % 5; this.use('radio'); }
  }
  dropped(id: string): void { this.hatJoint.delete(id); this.hats = this.hats.filter((h) => h !== id); this.eat.delete(id); this.out.delete(id); this.headT.delete(id); if (id === 'sign') { this.hang = 0; this.signUp = false; } }
  /** a thing hit a doorbell */
  hitBell(at: Vec3, thing: string): void {
    if (this.k.c.state.time - this.rung < 0.8 || this.k.held.has(thing)) return; this.rung = this.k.c.state.time;
    let best: FlatId = 'f11', bd = 9; for (const f of Object.keys(DOORS) as FlatId[]) { const p = this.k.items.get(`bell-${f}`)?.gripPoint(); if (p && dist(p, at) < bd) { bd = dist(p, at); best = f; } }
    this.use(this.k.c.circuit.flatPowered(best) ? `bell-${best}` : 'bell-dead'); this.use('trick-shot');
  }

  step(dt: number): void {
    const { k } = this, { sim } = k, hero = k.c.hero as HeroX; if (k.c.state.phase === 'paused') return;
    this.stair = Math.max(0, this.stair - dt); this.signQuiet = Math.max(0, this.signQuiet - dt);
    if (this.flipBack > 0 && (this.flipBack -= dt) <= 0) { this.landingLamp = true; this.duel++; this.use('switch-landing', 'olga'); }
    for (const c of this.crash) if ((c.t -= dt) <= 0) this.use(c.id); this.crash = this.crash.filter((c) => c.t > 0);
    if (k.byHero('housephone') && (this.phone += dt) > 4) { this.phone = 0; this.use('housephone'); }
    this.sign(dt); this.wear(dt); this.cat(dt, hero); this.polish(dt); this.bellTape(dt);

    const a = this.host.get('accordion');
    if (a && k.byHero('accordion')) { const v = Math.hypot(...sim.vel(a.body)); this.squeeze += v > 0.3 ? dt * Math.min(2, v * 1.6) : 0; if (this.squeeze > 0.5) { this.squeeze = 0; this.notes++; this.use('accordion'); if (this.notes === 12) this.use('accordion-song'); } }

    // the letter finds its flat
    const l = this.host.get('letter');
    if (l && !this.letterGiven) { const p = sim.pos(l.body), d = DOORS.f12.pos, t = k.c.npc.list().find((n) => n.id === 'tikhon'); if (dist(p, [d[0], Math.max(0.1, Math.min(1.5, p[1])), d[2]]) < 0.55 || (k.byHero('letter') && t?.visible && Math.hypot(t.pos[0] - p[0], t.pos[2] - p[2]) < 0.5)) { this.letterGiven = true; this.use('letter'); k.next(() => this.host.remove('letter', Infinity)); } }

    // the chute eats, the stairs take
    const m = FIXTURES.chute!.pos;
    for (const t of [...this.host.all()]) {
      const id = t.def.id, p = sim.pos(t.body), by = k.byHero(id), r = 0.34;
      const mouth = p[0] > 2.95 && dist(p, [m[0] - 0.12, m[1], m[2]]) < r;
      if (mouth && (by || !k.held.has(id)) && !this.hatJoint.has(id)) {
        const n = (this.eat.get(id) ?? 0) + dt; this.eat.set(id, n);
        if (n > (by ? 0.35 : 0.08)) { this.eat.delete(id); if (id === 'cat') { k.next(() => this.leap(true)); continue; } this.use('chute'); this.crash.push({ t: 1.6, id: 'chute-crash' }); k.next(() => this.host.remove(id, t.def.needed ? 5 : 30)); continue; }
      } else this.eat.delete(id);
      if (!by && ['pram', 'ball', 'slipper-a', 'slipper-b'].includes(id) && p[2] > (id === 'pram' ? 1.9 : 2.12) && p[2] < 2.4 && Math.abs(p[0] - STAIRS.x) < STAIRS.width / 2 - 0.1 && sim.vel(t.body)[2] > 0.12) {
        const v = sim.vel(t.body); sim.setPose(t.body, [Math.max(STAIRS.x - 0.4, Math.min(STAIRS.x + 0.4, p[0])), p[1] + 0.03, 2.72], sim.rot(t.body)); sim.setVel(t.body, [v[0] * 0.3, 0.3, Math.max(1.6, v[2])]);
        this.use(id === 'pram' ? 'pram-stairs' : 'down-stairs'); this.crash.push({ t: 1.9, id: 'pram-crash' });
      }
      // whatever left the room comes back when nobody looks
      const away = p[1] < -0.12 || p[2] > 2.45 || p[2] < -2.6 || Math.abs(p[0]) > 3.7, o = away && !k.held.has(id) ? (this.out.get(id) ?? 0) + dt : 0; this.out.set(id, o); if (o > 20) { this.out.set(id, 0); sim.setPose(t.body, t.def.pos, t.def.rot ?? [0, 0, 0, 1]); sim.setVel(t.body, [0, 0, 0], [0, 0, 0]); }
    }
  }
  private sign(dt: number): void {
    const { k } = this, t = this.host.get('sign'); if (!t || this.hang) return;
    const h = FIXTURES.hook!.pos, p = k.sim.pos(t.body);
    this.signT = k.byHero('sign') && dist(p, h) < 0.24 ? this.signT + dt : Math.min(0, this.signT + dt); if (this.signT < 0.15) return;
    this.signT = 0; k.next(() => {
      k.letGo('sign'); const s = this.host.get('sign'); if (!s || k.held.has('sign')) return;
      const at: Vec3 = [h[0], h[1] - 0.08, h[2] + 0.045]; k.sim.setPose(s.body, at, [0, 0, 0, 1]); k.sim.setVel(s.body, [0, 0, 0], [0, 0, 0]);
      this.hang = k.sim.fixedJoint(s.body, null, at); this.signUp = true; this.signQuiet = 1.2; this.use('sign');
    });
  }
  /** right after it was hung, the same press must not take it down */
  get signBusy(): boolean { return this.signQuiet > 0; }
  private wear(dt: number): void {
    const { k } = this, { sim } = k, h = k.c.hero as HeroX; if (!h.body) return; const head = h.head();
    for (const t of this.host.all()) {
      const id = t.def.id; if (!t.def.hat || this.hatJoint.has(id)) continue;
      const by = k.byHero(id), close = dist(sim.pos(t.body), head) < 0.36, was = this.headT.get(id) ?? 0;
      const n = was < 0 ? Math.min(0, was + dt) : by && close ? was + dt : 0; this.headT.set(id, n); if (n < 0.35) continue;
      this.headT.set(id, 0); k.next(() => {
        k.letGo(id); const q = this.host.get(id); if (!q || k.held.has(id) || this.hatJoint.has(id)) return;
        const b = h.body.part('head'), c = h.head(), at: Vec3 = [c[0], c[1] + 0.13 + this.hats.length * 0.09, c[2]], y = h.heading;
        for (const part of h.character.core.bodies as Int32Array) sim.collide(q.body, part, false);
        for (const o of this.hats) { const x = this.host.get(o); if (x) sim.collide(q.body, x.body, false); }
        sim.setPose(q.body, at, t.def.hat === 'flip' ? [Math.cos(y / 2), 0, -Math.sin(y / 2), 0] : [0, Math.sin(y / 2), 0, Math.cos(y / 2)]); sim.setVel(q.body, sim.vel(b)); this.hatJoint.set(id, sim.fixedJoint(q.body, b, at)); this.hats.push(id);
        this.use(id); if (this.hats.length === 3) this.use('three-hats');
      });
    }
  }
  /** stands a body up again without stopping it */
  private upright(b: BodyId, k1: number, d: number): void { const { sim } = this.k, q = sim.rot(b), w = sim.angVel(b), ux = 2 * (q[0] * q[1] - q[3] * q[2]), uz = 2 * (q[1] * q[2] + q[3] * q[0]); sim.torque(b, [-uz * k1 - w[0] * d, -w[1] * d, ux * k1 - w[2] * d]); }
  private cat(dt: number, hero: HeroX): void {
    const { k } = this, { sim } = k, t = this.host.get('cat'); if (!t) return;
    if (!this.seen && hero.character?.core) this.seen = 1;
    if (this.seen === 1 && k.c.state.time > 0) { for (const part of hero.character.core.bodies as Int32Array) sim.collide(t.body, part, false); this.seen = 2; } // never underfoot
    if (k.byHero('cat')) { const was = this.held; this.held += dt; if (Math.floor(was / 2) < Math.floor(this.held / 2)) this.use('cat'); if (this.held > HOLD_CAT) this.leap(true); return; }
    if (k.held.has('cat')) return;
    const p = sim.pos(t.body), v = sim.vel(t.body), slow = Math.hypot(...v) < 0.25; this.upright(t.body, 1.6, 0.06); this.catT += dt; this.near = Math.max(0, this.near - dt);
    if (this.leaps && this.near === 0) for (const s of ['L', 'R'] as Side[]) if (k.pressing(s) && !hero.held(s) && dist(hero.hand(s), p) < 0.42) { this.leap(true); return; }
    const to = PERCH[this.perch]!, far = Math.hypot(to[0] - p[0], to[2] - p[2]);
    if (slow && far > 0.3 && this.catT > 1.1) this.hop(p, to, t.body); else if (this.catT > 26 + 10 * this.perch) { this.catT = 0; this.perch = Math.floor(k.c.rng() * PERCH.length); }
  }
  private hop(p: Vec3, to: Vec3, b: BodyId): void {
    this.catT = 0; const dx = to[0] - p[0], dz = to[2] - p[2], d = Math.hypot(dx, dz), part = Math.min(1, 0.9 / d), up = part === 1 ? to[1] - p[1] + 0.06 : 0.02 - Math.max(0, p[1] - 0.12), y = Math.atan2(dx, dz);
    this.k.sim.setPose(b, [p[0], p[1] + 0.01, p[2]], [0, Math.sin(y / 2), 0, Math.cos(y / 2)]); this.k.sim.setVel(b, [(dx * part) / HOP, up / HOP + (G * HOP) / 2, (dz * part) / HOP], [0, 0, 0]);
  }
  private leap(cross: boolean): void {
    const t = this.host.get('cat'); if (!t) return; this.k.letGo('cat'); if (this.k.held.has('cat')) return;
    this.leaps++; this.near = 1.2; const p = this.k.sim.pos(t.body); this.perch = PERCH.map((q, i) => [Math.hypot(q[0] - p[0], q[2] - p[2]), i] as const).sort((a, b) => b[0] - a[0])[Math.floor(this.k.c.rng() * 3)]![1]!;
    this.hop([p[0], p[1], p[2]], PERCH[this.perch]!, t.body); if (cross) this.use('cat-leap');
  }
  private polish(dt: number): void {
    const { k } = this, { sim } = k, t = this.host.get('polisher'); if (!t) return;
    const on = !!k.byHero('polisher') && k.circuit.switchState('main') === 'on' && !k.c.hero.fallen;
    if (on !== this.motor) { this.motor = on; if (on) this.dir = k.c.hero.heading; this.use(on ? 'polisher' : 'polisher-off'); }
    if (!on) return; this.dir += dt * 0.55; this.upright(t.body, 60, 4); sim.force(t.body, [Math.sin(this.dir) * 48, 0, Math.cos(this.dir) * 48]);
  }
  private bellTape(dt: number): void {
    const { k } = this, t = this.host.get('tape'); let at: FlatId | null = null;
    if (t && k.byHero('tape')) for (const f of Object.keys(DOORS) as FlatId[]) if (dist(k.sim.pos(t.body), k.items.get(`bell-${f}`)!.gripPoint()) < 0.17) at = f;
    this.tapeT = at && at !== this.tapedBell ? this.tapeT + dt : 0; if (at && this.tapeT > 1.2) { this.tapedBell = at; this.tapeT = this.ring = 0; this.use('tape-bell'); }
    if (this.tapedBell && (this.ring += dt) > 2.4) { this.ring = 0; if (k.circuit.flatPowered(this.tapedBell)) this.use(`bell-${this.tapedBell}`); }
  }
  /** pressing a taped bell takes the tape off */
  untape(f: FlatId): boolean { if (this.tapedBell !== f || this.k.byHero('tape')) return false; this.tapedBell = null; return true; }
  /** where a lost tool turns up: near the work once the cabinet is open */
  slot(id: string, open: boolean): Vec3 | null {
    const i = ['test-lamp', 'tape', 'fork', 'bottle'].indexOf(id), s = FURNITURE['shelf-panel']!, m = job(this.k.c).mercy; if (i < 0 || !open || (id === 'bottle' && m < 1)) return null;
    return [s.pos[0] + [-0.33, 0.05, 0.3, 0.54][i]!, s.pos[1] + 0.02, s.pos[2] + 0.02];
  }
}
