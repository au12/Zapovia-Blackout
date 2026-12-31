/**
 * One neighbor's body: ragdom's animated walk while standing, real physics when knocked, an animated get-up after.
 * An animated body is kinematic: to the solver it weighs infinitely much. So `step` never lets one walk into the hero;
 * a body that ends up touching him stands still or turns physical.
 */
import { AnimatedGetUp, enableWalking } from 'ragdom';
import type { NpcId, Vec3 } from '../contract';
import type { SimX } from '../sim';
import { GestureLayer } from './gestures';
import { clamp, flat, wrap, yawTo, type Gesture } from './types';

/** Points to keep clear of, with a radius. */
export interface Keep { pos: Vec3; r: number; /** touching it at speed hands this body to physics */ soft: boolean }
export const BODY = { room: 0.6, ahead: 0.3, touch: 0.44, accel: 1.6, turn: 3.2, maxPhysical: 2, downTooLong: 14 };

export class NpcBody {
  readonly char: any; readonly walker: any; readonly gestures: GestureLayer;
  pos: Vec3; vel: Vec3 = [0, 0, 0]; hand: Vec3 = [0, 0, 0]; head: Vec3 = [0, 0, 0]; chest: Vec3 = [0, 0, 0];
  /** seconds spent on the floor this time */
  downFor = 0;
  /** a contact may still turn this body physical (shared out by the owner each step) */
  mayFall = true;
  /** asks the owner for a place among the two loose bodies; a blow asks at once */
  claim: () => boolean = () => true;
  /** keep lying: somebody stands over him */
  pinned = false;
  /** any part in contact with any part of the hero after the last step (set by the owner) */
  touchingHero = false; private clearFor = 9; private squirm = 5; /** direction off the hero */ away: Vec3 = [1, 0, 0]; private readonly roomy: any;
  blockedFor = 0;
  onDown: () => void = () => {}; onUp: () => void = () => {};
  private speed = 0; private want: { speed: number; yaw: number } = { speed: 0, yaw: 0 }; private face = 0;
  private getUp: any; private loco: any = null; private wasDown = false; private cap = true; private readonly ix: { pelvis: number; hand: number; head: number; chest: number };

  constructor(readonly sim: SimX, readonly id: NpcId, home: Vec3, heading: number, private readonly seed: number) {
    this.char = sim.ragdom.spawn({ position: home, heading, injury: false });
    sim.nameCharacter(this.char, id);
    const rig = this.char.rig, i = (n: string): number => rig.partIndex(n) * 7;
    this.ix = { pelvis: i('pelvis'), hand: i('hand_r'), head: i('head'), chest: i('spine_upper') };
    this.gestures = new GestureLayer(rig);
    this.pos = [...home]; this.face = this.want.yaw = heading;
    // walls are kept by the navigation; a sleeve brushing plaster must not knock anybody over
    this.walker = enableWalking(this.char, { startDelay: 0.05, resumeAfter: 0.8, locomotion: { seed, params: { wallDepth: 9, stepDownMax: 3, maxSlope: 85, contactImpulse: 11 } } });
    const self = this;
    this.char.use({ // same wiring as ragdom's enableGetUp, plus the pin
      afterStep() { self.getUp.update(); },
      beforeReset() { self.getUp.disable(); self.getUp.dispose(); }, reset() { self.arm(); }, dispose() { self.getUp.disable(); self.getUp.dispose(); },
    });
    const world = this.char.world, bind = (o: any, own: Record<string, unknown>) => new Proxy(o, { get: (t, k) => (k in own ? own[k as string] : typeof t[k] === 'function' ? t[k].bind(t) : t[k]) });
    this.roomy = bind(world, { backend: bind(world.backend, { sphereCast: () => false, raycast: () => false }) });
    this.arm(); this.read();
  }
  private arm(): void {
    this.getUp = new AnimatedGetUp(this.char.world, this.char.core, { anim: this.walker.loco, handleFalls: true, seed: this.seed, params: { settleSpeed: 0.35, settleTime: 0.3, blockedWait: 0.6 }, condition: () => ({ consciousness: this.pinned || this.clearFor < 0.25 ? 0 : 1 }) });
  }

  get mode(): 'walking' | 'physical' | 'down' | 'rising' {
    const m = this.walker.mode;
    return m === 'fallen' ? 'down' : m === 'clip' ? 'rising' : m === 'physical' ? 'physical' : 'walking';
  }
  get steady(): boolean { return this.mode === 'walking'; }
  get heading(): number { return this.steady ? this.walker.loco.heading : this.face; }
  gesture(g: Gesture): void { this.gestures.want = g; }
  /** asked to stand */
  get idle(): boolean { return this.want.speed === 0; }

  /** Walk toward yaw at speed (0 = stand and face it). Holds until changed. */
  move(speed: number, yaw: number): void { this.want.speed = speed; this.want.yaw = yaw; }
  stand(yaw?: number): void { this.want.speed = 0; if (yaw !== undefined) this.want.yaw = yaw; }

  /** A blow. Big ones floor him, small ones make him stagger. */
  knock(dir: Vec3, impulse: number, part = 'spine_upper'): void {
    const l = Math.hypot(...dir) || 1, j = impulse <= 14 || !this.steady || this.claim() ? impulse : 14;
    this.hook();
    this.char.push(part, [(dir[0] / l) * j, (dir[1] / l) * j, (dir[2] / l) * j]);
  }
  /** Go limp-ish now, keeping balance if possible. */
  loosen(): void { if (this.steady && this.claim()) this.walker.loco.takeOver('host'); }
  reset(pos: Vec3, heading: number): void {
    this.char.reset(pos, heading); this.gestures.reset();
    this.pos = [...pos]; this.face = heading; this.want = { speed: 0, yaw: heading };
    this.speed = this.downFor = this.blockedFor = 0; this.wasDown = this.pinned = false; this.read();
  }

  step(dt: number, keep: Keep[]): void {
    this.read(); this.gestures.step(dt); this.hook();
    const down = this.mode === 'down';
    if (down && !this.wasDown) { this.wasDown = true; this.onDown(); }
    if (this.wasDown && this.steady) { this.wasDown = false; this.downFor = 0; this.onUp(); }
    if (down) this.downFor += dt;
    // the landing is narrow: when no get-up has room, let a sleeve brush the wall rather than leave her lying
    this.getUp.world = down && this.downFor > 4 ? this.roomy : this.char.world;
    if (down && this.downFor > 3.5 && this.getUp.state === 'idle') this.getUp.request(); // the fall never reported rest
    if (down && this.touchingHero && this.downFor > this.squirm) { // he is standing on her: she wriggles out
      this.squirm = this.downFor + 1.5; const h = this.away, l = Math.hypot(h[0], h[2]) || 1;
      for (const [n, j] of [['pelvis', 45], ['spine_upper', 35], ['head', 6]] as [string, number][]) this.char.push(n, [(h[0] / l) * j, j * 0.25, (h[2] / l) * j]);
    }
    if (!down) this.squirm = 5;
    // turning kinematic while touching the hero is what launches him (measured: 32 m/s), so she waits
    this.clearFor = this.touchingHero ? 0 : this.clearFor + dt;
    this.walker.loco.autoReturn = this.clearFor > 0.25;
    if (!this.steady) { this.speed = 0; return; }

    // steer: turn first, then walk; slide along whatever is in the way
    let yaw = this.want.yaw, v = this.want.speed, blocked = false, near = false;
    if (v > 0) {
      let x = Math.sin(yaw) * v, z = Math.cos(yaw) * v;
      for (const k of keep) {
        const dx = k.pos[0] - this.pos[0], dz = k.pos[2] - this.pos[2], d = Math.hypot(dx, dz) || 1e-3, nx = dx / d, nz = dz / d;
        const into = x * nx + z * nz;
        if (into > 0 && d < k.r + this.speed * BODY.ahead) { x -= into * nx; z -= into * nz; blocked = true; }
      }
      v = Math.hypot(x, z); if (v > 0.05) yaw = Math.atan2(x, z); else v = 0;
      if (v < 0.12) { v = 0; yaw = this.want.yaw; }
    }
    this.blockedFor = blocked ? this.blockedFor + dt : Math.max(0, this.blockedFor - dt * 2);
    const now = this.walker.loco.heading, off = Math.abs(wrap(yaw - now));
    v *= clamp(1.25 - off / 0.9, 0, 1);
    // what counts is where the body is really heading while it turns
    const cx = Math.sin(now), cz = Math.cos(now);
    for (const k of keep) {
      const dx = k.pos[0] - this.pos[0], dz = k.pos[2] - this.pos[2], d = Math.hypot(dx, dz) || 1e-3, closing = (cx * dx + cz * dz) / d;
      if (d < k.r + 0.1 + this.speed * BODY.ahead && closing > 0.25) { v = 0; near = true; }
      if (k.soft && d < BODY.touch && (this.vel[0] * dx + this.vel[2] * dz) / d > 0.3) this.loosen();
    }
    this.speed = near ? Math.max(0, this.speed - dt * 6) : this.speed + clamp(v - this.speed, -dt * 4, dt * BODY.accel);
    this.walker.walk(this.speed < 0.08 ? 0 : this.speed, yaw);
    this.face = now;
  }

  private read(): void {
    const p = this.char.poseCurr as Float32Array, q = this.char.posePrev as Float32Array, i = this.ix.pelvis;
    this.vel = [(p[i]! - q[i]!) * 60, (p[i + 1]! - q[i + 1]!) * 60, (p[i + 2]! - q[i + 2]!) * 60];
    this.pos = [p[i]!, p[i + 1]!, p[i + 2]!];
    this.hand = [p[this.ix.hand]!, p[this.ix.hand + 1]!, p[this.ix.hand + 2]!]; this.head = [p[this.ix.head]!, p[this.ix.head + 1]!, p[this.ix.head + 2]!]; this.chest = [p[this.ix.chest]!, p[this.ix.chest + 1]!, p[this.ix.chest + 2]!];
  }
  /** a reset gives the walker a new controller: hang the gestures on it again */
  hook(): void {
    const l = this.walker.loco;
    if (l !== this.loco) {
      this.loco = l; this.cap = true;
      const base = l.solver.additive;
      l.solver.additive = (pose: Float32Array, qh: Float64Array) => { this.gestures.apply(pose, this.sim.time); base?.(pose, qh); };
    }
    if (this.cap !== this.mayFall) { // the physical budget is spent: this one only staggers
      this.cap = this.mayFall;
      l.setParams(this.cap ? { contactImpulse: 11, gradeHeavy: [17.3, 16.6, 18.9, 22.3], takeoverImpulse: 20 } : { contactImpulse: Infinity, gradeHeavy: [1e9, 1e9, 1e9, 1e9], takeoverImpulse: 1e9 });
    }
  }
  /** distance and direction helpers */
  far(p: Vec3): number { return flat(this.pos, p); }
  yaw(p: Vec3): number { return yawTo(this.pos, p); }
}
