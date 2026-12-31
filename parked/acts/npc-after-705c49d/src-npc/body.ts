/**
 * One neighbor's body: ragdom's animated walk while standing, real physics when knocked, an animated get-up after.
 * An animated body is kinematic: to the solver it weighs infinitely much. So `step` never lets one walk into the hero;
 * a body that ends up touching him stands still or turns physical.
 */
import { AnimatedGetUp, enableWalking } from 'ragdom';
import type { NpcId, Vec3 } from '../contract';
import type { SimX } from '../sim';
import { getUpClips } from '../sim/getup';
import { GestureLayer } from './gestures';
import { clamp, flat, wrap, yawTo, type Emotion, type Gesture } from './types';

/** Points to keep clear of, with a radius. */
export interface Keep { pos: Vec3; r: number; /** touching it at speed hands this body to physics */ soft: boolean }
export const BODY = { room: 0.6, ahead: 0.3, touch: 0.4, accel: 1.5, maxPhysical: 2, downTooLong: 14, /** pelvis drop of a squat, m */ squat: 0.4 };
/** the walkable floor, see nav.ts */
export interface Floor { isFree(p: Vec3): boolean; snap(p: Vec3): Vec3 }

export class NpcBody {
  readonly char: any; readonly walker: any; readonly gestures: GestureLayer;
  pos: Vec3; vel: Vec3 = [0, 0, 0]; hand: Vec3 = [0, 0, 0]; handL: Vec3 = [0, 0, 0]; head: Vec3 = [0, 0, 0]; chest: Vec3 = [0, 0, 0];
  /** seconds spent on the floor this time */
  downFor = 0;
  /** set by the owner once the grid exists: nobody gets up into a wall, nobody is slid into one */
  floor: Floor | null = null;
  /** squatting down */
  low = false; private drop = 0;
  readonly emotion: Emotion = { anger: 0, fear: 0, surprise: 0, joy: 0, sad: 0 }; talk = 0;
  private slide: Vec3 = [0, 0, 0]; private slideFor = 0; private turning = false; private overFor = 0;
  /** asks the owner for a place among the two loose bodies; a blow asks at once */
  claim: () => boolean = () => true;
  /** keep lying: somebody stands over him */
  pinned = false;
  /** any part in contact with any part of the hero after the last step (set by the owner) */
  touchingHero = false; private clearFor = 9; private squirm = 5; /** direction off the hero */ away: Vec3 = [1, 0, 0]; private readonly roomy: any;
  blockedFor = 0;
  onDown: () => void = () => {}; onUp: () => void = () => {};
  private speed = 0; private want: { speed: number; yaw: number } = { speed: 0, yaw: 0 }; private face = 0;
  private getUp: any; private loco: any = null; private wasDown = false; private readonly ix: { pelvis: number; hand: number; handL: number; head: number; chest: number };

  constructor(readonly sim: SimX, readonly id: NpcId, home: Vec3, heading: number, private readonly seed: number) {
    this.char = sim.ragdom.spawn({ position: home, heading, injury: false });
    sim.nameCharacter(this.char, id);
    const rig = this.char.rig, i = (n: string): number => rig.partIndex(n) * 7;
    this.ix = { pelvis: i('pelvis'), hand: i('hand_r'), handL: i('hand_l'), head: i('head'), chest: i('spine_upper') };
    this.gestures = new GestureLayer(rig, seed);
    this.pos = [...home]; this.face = this.want.yaw = heading;
    // walls are kept by the navigation; a sleeve brushing plaster must not knock anybody over
    this.walker = enableWalking(this.char, { startDelay: 0.05, resumeAfter: 0.8, locomotion: { seed, shadowContacts: 'ignore', params: { wallDepth: 9, stepDownMax: 3, maxSlope: 85, contactImpulse: Infinity, turnRateMax: 2.4 } } });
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
    this.getUp = new AnimatedGetUp(this.char.world, this.char.core, { clips: getUpClips(), anim: this.walker.loco, handleFalls: true, seed: this.seed, params: { settleSpeed: 0.35, settleTime: 0.3, blockedWait: 0.6 }, condition: () => ({ consciousness: this.pinned || this.clearFor < 0.25 ? 0 : 1 }) });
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

  /** A blow. Only a real one floors anybody; the rest is a stagger on the feet. */
  knock(dir: Vec3, impulse: number, part = 'spine_upper'): void {
    const l = Math.hypot(...dir) || 1, floor = impulse >= 30 && (!this.steady || this.claim()), j = floor || !this.steady ? impulse : Math.min(14, impulse);
    this.hook(); if (floor && this.steady) this.walker.loco.takeOver('host'); if (!floor) this.sidestep(dir, 0.5, 0.35);
    this.char.push(part, [(dir[0] / l) * j, (dir[1] / l) * j, (dir[2] / l) * j]);
  }
  /** Go limp-ish now, keeping balance if possible. */
  loosen(): void { if (this.steady && this.claim()) this.walker.loco.takeOver('host'); }
  /** Give way: the feet follow the body for a moment. */
  sidestep(dir: Vec3, speed = 0.55, sec = 0.5): void { const l = Math.hypot(dir[0], dir[2]) || 1; this.slide = [(dir[0] / l) * speed, 0, (dir[2] / l) * speed]; this.slideFor = sec; }
  reset(pos: Vec3, heading: number): void {
    this.char.reset(pos, heading); this.gestures.reset(); this.low = this.turning = false;
    this.pos = [...pos]; this.face = heading; this.want = { speed: 0, yaw: heading }; for (const k of Object.keys(this.emotion) as (keyof Emotion)[]) this.emotion[k] = 0;
    this.speed = this.downFor = this.blockedFor = this.drop = this.slideFor = this.overFor = this.talk = 0; this.wasDown = this.pinned = false; this.read();
  }

  step(dt: number, keep: Keep[]): void {
    this.read(); this.gestures.talk = this.talk; this.gestures.step(dt, this.head, this.heading); this.hook();
    this.drop += clamp((this.low && this.steady && this.speed < 0.1 ? BODY.squat : 0) - this.drop, -dt * 0.75, dt * 0.6); this.slideFor = Math.max(0, this.slideFor - dt);
    const down = this.mode === 'down';
    if (down && !this.wasDown) { this.wasDown = true; this.onDown(); }
    if (this.wasDown && this.steady) { this.wasDown = false; this.downFor = 0; this.onUp(); }
    if (down) this.downFor += dt;
    // the landing is narrow: with no room to rise she crawls toward the open floor, and only much later a sleeve may brush the wall
    this.getUp.world = down && this.downFor > 7 ? this.roomy : this.char.world;
    if (down && this.floor && this.downFor > 2.5 && this.getUp.state === 'blocked' && Math.floor(this.downFor * 60) % 50 === 0) this.crawl(26);
    if (this.mode === 'rising') this.keepRising(dt);
    if (down && this.downFor > 3.5 && this.getUp.state === 'idle') this.getUp.request(); // the fall never reported rest
    if (down && this.touchingHero && this.downFor > this.squirm) { // he is standing on her: she wriggles out
      this.squirm = this.downFor + 1.5; const h = this.away, l = Math.hypot(h[0], h[2]) || 1;
      for (const [n, j] of [['pelvis', 45], ['spine_upper', 35], ['head', 6]] as [string, number][]) this.char.push(n, [(h[0] / l) * j, j * 0.25, (h[2] / l) * j]);
    }
    if (!down) this.squirm = 5;
    // turning kinematic while touching the hero is what launches him (measured: 32 m/s), so she waits
    this.clearFor = this.touchingHero ? 0 : this.clearFor + dt;
    this.walker.loco.autoReturn = this.clearFor > 0.25;
    if (!this.steady) { this.speed = 0; this.turning = false; return; }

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
    // on the spot: the head goes first, the feet follow only when it is worth a step, and then all the way
    if (v === 0) {
      this.overFor = Math.abs(this.gestures.over) > 0 && this.want.speed === 0 ? this.overFor + dt : 0;
      if (this.overFor > 0.55) { this.want.yaw = wrap(this.walker.loco.heading + this.gestures.over); yaw = this.want.yaw; this.overFor = 0; }
      const e = Math.abs(wrap(yaw - this.walker.loco.heading)); this.turning = this.turning ? e > 0.1 : e > 0.55; if (!this.turning) yaw = this.walker.loco.heading;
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
    this.handL = [p[this.ix.handL]!, p[this.ix.handL + 1]!, p[this.ix.handL + 2]!]; this.hand = [p[this.ix.hand]!, p[this.ix.hand + 1]!, p[this.ix.hand + 2]!]; this.head = [p[this.ix.head]!, p[this.ix.head + 1]!, p[this.ix.head + 2]!]; this.chest = [p[this.ix.chest]!, p[this.ix.chest + 1]!, p[this.ix.chest + 2]!];
  }
  /** a pull along the floor toward open ground */
  private crawl(j: number): void { const q = this.floor!.snap(this.pos), c: Vec3 = this.floor!.isFree(this.pos) ? [0, 0, 0.3] : q, dx = c[0] - this.pos[0], dz = c[2] - this.pos[2], l = Math.hypot(dx, dz) || 1; for (const n of ['pelvis', 'spine_upper']) this.char.push(n, [(dx / l) * j, j * 0.2, (dz / l) * j]); }
  /** the get-up clip carries its own steps; near a wall the whole clip is led back over the floor while it plays */
  private keepRising(dt: number): void {
    const f = this.floor, p = this.getUp.player?.placement; if (!f || !p || f.isFree(this.pos)) return;
    const s = f.snap(this.pos), dx = s[0] - this.pos[0], dz = s[2] - this.pos[2], l = Math.hypot(dx, dz); if (l < 0.02) return;
    const k = Math.min(l, dt * 0.9) / l; p.ox += dx * k; p.oz += dz * k;
  }
  /** a reset gives the walker a new controller: hang the gestures on it again */
  hook(): void {
    const l = this.walker.loco; if (l === this.loco) return;
    this.loco = l; const v = l.solver, base = v.additive, step = v.step.bind(v), world = v.world, low = [0, 0, 0];
    // feet look for the ground from knee height: from the hip they would find the top edge of a door, or a table
    v.world = new Proxy(world, { get: (t, k) => (k === 'raycast' ? (o: number[], d: number[], max: number, out: any, f: unknown) => { const top = v.gref[0] + 0.32, y = d[1]! < -0.5 && o[1]! > top ? top : o[1]!; low[0] = o[0]!; low[1] = y; low[2] = o[2]!; const hit = t.raycast(low, d, max - (o[1]! - y), out, f);
        if (hit && d[1]! < -0.5 && out.normal[1] < 0.3) { out.point[1] = v.gref[0]; out.normal[0] = out.normal[2] = 0; out.normal[1] = 1; } // the ray began inside a door leaf
        return hit; } : typeof t[k] === 'function' ? t[k].bind(t) : t[k]) });
    v.additive = (pose: Float32Array, qh: Float64Array) => { this.gestures.apply(pose, this.sim.time, this.char.poseCurr); base?.(pose, qh); };
    v.step = (s: unknown, dt: number) => {
      v.extraDrop += this.drop + this.gestures.bob;
      if (this.slideFor > 0) { const k = Math.min(1, this.slideFor / 0.2), n: Vec3 = [this.pos[0] + this.slide[0] * 0.3, 0, this.pos[2] + this.slide[2] * 0.3]; if (!this.floor || this.floor.isFree(n)) { v.rootOffset[0] += this.slide[0] * k; v.rootOffset[1] += this.slide[2] * k; } }
      step(s, dt);
    };
    l.setParams({ contactImpulse: Infinity });
  }
  /** distance and direction helpers */
  far(p: Vec3): number { return flat(this.pos, p); }
  yaw(p: Vec3): number { return yawTo(this.pos, p); }
}
