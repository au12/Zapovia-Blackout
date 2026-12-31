/**
 * The hero's physical layer: a ragdom body whose muscles, legs and arms are commanded every fixed step.
 * The controls layer writes `cmd`, calls `update(dt)` before sim.step, and listens to the callbacks.
 * Footsteps are planned in the world (`planFeet`), the hips travel over them (`planHips`), and leg IK turns both into
 * joint targets (`leg`). Held leg: the foot travels along its step, further the longer it is held. Release: it lands.
 * `assist` (0..1) is the strength of the invisible help at the pelvis: lower = softer springs = more wobble, below ~0.4 he goes down.
 */
import { clampJointToLimits, createPose, setHingeAngle, setJointAngles, setPoseIdentity, setQuat, solveArmIK } from 'ragdom';
import type { BodyId, Quat, Side, Vec3 } from '../contract';
import type { SimX } from '../sim';
import { qconj, qmul, qrot } from '../sim/shapes';

const D = Math.PI / 180;
const clamp = (x: number, a: number, b: number): number => Math.max(a, Math.min(b, x));
const approach = (x: number, to: number, step: number): number => x + clamp(to - x, -step, step);
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const SIDES: Side[] = ['L', 'R'];

/** Tunables, live: the controls lead may change any of them at run time. */
export const BODY = {
  stepLength: 0.59, strideTime: 0.42, dropTime: 0.13, minLift: 0.13, // m past the other foot; s of holding for it; s to come down; s a tap lifts it at least
  maxLead: 0.38, // m a foot may land ahead of the hips
  shift: 0.78, lead: 0.2, // part of the weight over the standing foot; m the hips get ahead of it in a full step
  catchAt: 0.16,          // m his weight may leave his feet before he takes a step to catch it
  pinMax: 1500, // N that tear a planted foot off its spot
  plantK: 5000, plantD: 160, plantMax: 260, swingK: 1500, swingD: 50, swingMax: 170, // hold of a planted foot, pull of a swinging one
  carry: 520,             // N of his 735 N the help may carry
  cruise: 1.35, drag: 260, // m/s above which the help brakes, N s/m
  overhold: 1.0,         // s after which the standing leg starts to give
  legTone: 2.1, armTone: 0.5, trunkTone: 1.5,
  liftForce: 750, uprightK: 900, uprightD: 62, yawK: 190, yawD: 30, // N, N m/rad
  holdK: 1300, holdD: 130, holdMax: 380, standMax: 230,  // horizontal pull of the pelvis over its feet, N/m
  reachK: 260, reachD: 14, reachMax: 70, reachTone: 1.5, // N/m on the hand; the muscles do the rest through IK
  gripSnap: 0.055, gripTime: 0.35,
  wobble: 0.075, twistFree: 35 * D, // m of slow idle sway at zero help; how far he can turn without lifting a foot
  fallHeight: 0.62, fallTilt: 62, riseTime: 1.1, downTime: 0.45, braceTime: 0.6,
};
/** How he carries himself, sober to blind drunk. Degrees and metres. */
export const STYLE = [
  // 0 upright and proud, 1 loose, 2 rolling shoulders and wide feet, 3 rubber
  { width: 0.17, bend: 0, clear: 0.11, slouch: 0, nod: -2, twist: 4, hips: 5, drop: 3, roll: 1.5, swing: 17, arms: 8, dangle: 0, into: 2, trunk: 1, neck: 1.2, armTone: 1.2, over: 0.35 },
  { width: 0.21, bend: 0.02, clear: 0.12, slouch: 0, nod: 2, twist: 6, hips: 7, drop: 5, roll: 4, swing: 25, arms: 10, dangle: 1, into: 3, trunk: 0.9, neck: 0.9, armTone: 0.9, over: 0.7 },
  { width: 0.31, bend: 0.035, clear: 0.13, slouch: 3, nod: 5, twist: 9, hips: 9, drop: 7, roll: 8, swing: 38, arms: 17, dangle: 3, into: 4, trunk: 0.8, neck: 0.6, armTone: 0.7, over: 1 },
  { width: 0.26, bend: 0.06, clear: 0.15, slouch: 6, nod: 10, twist: 10, hips: 12, drop: 9, roll: 9, swing: 34, arms: 13, dangle: 6, into: 5, trunk: 0.55, neck: 0.3, armTone: 0.35, over: 1 },
];
type Style = (typeof STYLE)[number];
/** the rig's legs: hip joint from the pelvis center, bone lengths, ankle above the sole */
const HIPX = 0.088, HIPY = -0.042, THIGH = 0.436, SHIN = 0.438, ANKLE = 0.069;
const BALL: Vec3 = [0, -0.035, 0.06], HEEL: Vec3 = [0, -0.035, -0.11];
interface Plan { at: Vec3; from: Vec3; to: Vec3; yaw: number; yaw0: number; turn: number; u: number; t: number; want: number; air: number; drop: number; pitch: number; since: number; busy: boolean; auto: boolean; autoYaw: number; /** last command of this step */ cmd: LegCmd; pressed: boolean; queued: boolean; wait: number; pin: { id: number; at: Vec3; ball: boolean } | null; loose: number }
const newPlan = (yaw: number): Plan => ({ at: [0, 0, 0], from: [0, 0, 0], to: [0, 0, 0], yaw, yaw0: yaw, turn: 0, u: 0, t: 0, want: 0, air: 0, drop: 0, pitch: 0, since: 9, busy: false, auto: false, autoYaw: 0, cmd: true, pressed: false, queued: false, wait: 0, pin: null, loose: 0 });

export interface LegState { phase: 'stand' | 'lift' | 'plant'; hold: number; stride: number; air: boolean }
export type LegCmd = boolean | { lift: number; swing: number; yaw?: number };
export interface BodyCmd {
  /** true = held (the body times the stride itself), or a direct command: lift 0..1, swing -1..1 (length of the step, negative = back), yaw rad */
  legL: LegCmd; legR: LegCmd;
  /** -1 leans back .. 1 bows */
  lean: number;
  /** trunk side bend and twist, rad */
  roll: number; twist: number;
  /** where the feet turn to, rad: 0 faces +Z, positive toward +X. Math.PI faces the panel */
  heading: number;
  /** world point the palm goes to, or null for a hanging arm */
  reachL: Vec3 | null; reachR: Vec3 | null;
  /** 0..1 of the arm's full pull */
  armL: number; armR: number;
  /** strength of the hidden help, 0 limp .. 1 sober */
  assist: number;
  /** muscle tone multiple, 1 normal */
  tone: number;
  /** offset of the point he balances over, metres, world x and z (the stage 3 beat) */
  sway: [number, number];
  /** while fallen: true makes him get up */
  rise: boolean;
  /** walking style, 0 sober .. 3 rubber */
  stage?: number;
  /** what he does when nobody plays (src/comedy/bored.ts); any other command wins */
  bored?: { kind: string; t: number; sec: number } | null;
}
export interface Grip { body: BodyId | null; joint: number | null; point: Vec3; t: number; fixed: boolean; local: Vec3 }

export class HeroBody {
  readonly cmd: BodyCmd;
  readonly legs: Record<Side, LegState> = { L: { phase: 'stand', hold: 0, stride: 0, air: false }, R: { phase: 'stand', hold: 0, stride: 0, air: false } };
  readonly grips: Record<Side, Grip | null> = { L: null, R: null };
  readonly character: any;
  /** 'up' standing, 'down' on the floor, 'rising' */
  mode: 'up' | 'down' | 'rising' = 'up';
  shockLeft = 0;
  onStep: (side: Side, pos: Vec3, speed: number) => void = () => {};
  onFall: (pos: Vec3, speed: number) => void = () => {};
  onUp: () => void = () => {};
  /** the palm closed on what grip() asked for (or missed it) */
  onGrip: (side: Side, ok: boolean) => void = () => {};

  private readonly core: any; private readonly rig: any; private readonly backend: any;
  private readonly ids: Int32Array; private readonly st = new Float32Array(13 * 6);
  private pose: any; private modeT = 0; private riseK = 1; private bad = 0; private headingNow: number;
  private readonly restY: number; private readonly soleY: number;
  private pulls: Vec3 = [0, 0, 0]; private lean = 0; private planted = 0; private settle = 1; private peakFall = 0;
  /** the planned footsteps and the planned hips */
  readonly plan: Record<Side, Plan> = { L: newPlan(0), R: newPlan(0) };
  private hip: Vec3 = [0, 0, 0]; private hipV: Vec3 = [0, 0, 0]; private front: Side = 'L'; private riseFails = 0; private quiet = 0; private ground = 0; private idle = 0; private stridePhase = 0; private list = 0;
  private fallDir: Vec3 = [0, 0, 1]; private fallFwd = 1; private riseFront = true; private riseAt: Vec3 = [0, 0, 0]; private riseFrom: Vec3 = [0, 0, 0]; private riseFeet: Record<Side, Vec3> = { L: [0, 0, 0], R: [0, 0, 0] }; private riseMove = { L: 0, R: 0 };
  private readonly start: { pos: Vec3; heading: number };

  constructor(readonly sim: SimX, start: { pos: Vec3; heading: number }) {
    this.start = { pos: [...start.pos], heading: start.heading };
    this.character = sim.heroCharacter; this.core = this.character.core; this.rig = this.core.rig; this.backend = (sim.ragdom as any).world.backend;
    const P = (n: string): number => this.core.bodies[this.rig.partIndex(n)];
    this.ids = Int32Array.of(P('pelvis'), P('foot_l'), P('foot_r'), P('spine_upper'), P('hand_l'), P('hand_r'));
    this.cmd = { legL: false, legR: false, lean: 0, roll: 0, twist: 0, armL: 1, armR: 1, heading: start.heading, reachL: null, reachR: null, assist: 1, tone: 1, sway: [0, 0], rise: false };
    this.headingNow = this.planted = start.heading;
    this.character.reset(start.pos, start.heading);
    this.read();
    this.restY = this.st[1]! - start.pos[1] - 0.03; this.soleY = this.st[14]! - start.pos[1];
    this.replan(); this.startLayer();
  }

  /* ---- reads ---- */
  private vec(i: number): Vec3 { const k = i * 13; return [this.st[k]!, this.st[k + 1]!, this.st[k + 2]!]; }
  private quat(i: number): Quat { const k = i * 13 + 3; return [this.st[k]!, this.st[k + 1]!, this.st[k + 2]!, this.st[k + 3]!]; }
  pelvis(): Vec3 { return this.vec(0); }
  velocity(): Vec3 { return [this.st[7]!, this.st[8]!, this.st[9]!]; }
  chest(): { pos: Vec3; rot: Quat } { return { pos: this.vec(3), rot: this.quat(3) }; }
  foot(s: Side): Vec3 { return this.vec(s === 'L' ? 1 : 2); }
  /** palm, 5 cm down the hand from the wrist side */
  hand(s: Side): Vec3 { const i = s === 'L' ? 4 : 5, p = this.vec(i), d = qrot(this.quat(i), [0, -0.04, 0]); return [p[0] + d[0], p[1] + d[1], p[2] + d[2]]; }
  handBody(s: Side): BodyId { return this.ids[s === 'L' ? 4 : 5]!; }
  part(name: string): BodyId { return this.core.bodies[this.rig.partIndex(name)]; }
  head(): Vec3 { return this.sim.pos(this.part('head')); }
  /** facing of the pelvis now, rad */
  get heading(): number { const [x, y, z, w] = this.quat(0); return Math.atan2(2 * (x * z + w * y), 1 - 2 * (x * x + y * y)); }
  /** tilt of the pelvis from upright, rad */
  get tilt(): number { const [x, , z] = this.quat(0); return Math.acos(clamp(1 - 2 * (x * x + z * z), -1, 1)); }
  get fallen(): boolean { return this.mode !== 'up'; }
  get shocked(): boolean { return this.shockLeft > 0; }

  /* ---- actions ---- */
  /** external force on the pelvis for the next step, world N */
  pull(f: Vec3): void { this.pulls = [this.pulls[0] + f[0], this.pulls[1] + f[1], this.pulls[2] + f[2]]; }
  shock(sec: number): void { this.shockLeft = Math.max(this.shockLeft, sec); }
  /**
   * Close the hand on a point of a body (null = the world). The palm is drawn there for up to gripTime, then the joint
   * locks. `fixed` keeps the thing's angle in the hand (tools); otherwise it can swing (bottles, bags, wires, handles).
   */
  grip(s: Side, body: BodyId | null, point: Vec3, fixed = false): void {
    this.release(s, true);
    const local: Vec3 = body === null ? point : qrot(qconj(this.sim.rot(body)), sub(point, this.sim.pos(body)));
    this.grips[s] = { body, joint: null, point: [...point], t: 0, fixed, local };
    if (body !== null) this.noCollide(s, body, false);
  }
  /** While he reaches for a thing his arm passes it instead of knocking it away. */
  reachPast(s: Side, body: BodyId, on: boolean): void { if (this.sim.has(body) && this.grips.L?.body !== body && this.grips.R?.body !== body) this.noCollide(s, body, !on); }
  /** Open the hand. Refused while a shock locks it, unless forced. Returns whether the hand is now empty. */
  release(s: Side, force = false): boolean {
    const g = this.grips[s];
    if (!g) return true;
    if (this.shocked && !force) return false;
    if (g.joint !== null) this.sim.breakJoint(g.joint);
    if (g.body !== null && this.sim.has(g.body) && this.grips[s === 'L' ? 'R' : 'L']?.body !== g.body) this.noCollide(s, g.body, true);
    this.grips[s] = null;
    return true;
  }
  /** Knock him over now. */
  knockDown(): void { if (this.mode === 'up') this.goDown(); }
  grounded(s: Side): boolean { return (s === 'L' ? this.core.sensors.footL : this.core.sensors.footR).contact; }
  reset(pos?: Vec3, heading?: number): void {
    if (pos) this.start.pos = [...pos];
    if (heading !== undefined) this.start.heading = heading;
    this.release('L', true); this.release('R', true); this.unpin('L'); this.unpin('R');
    this.character.reset(this.start.pos, this.start.heading);
    for (const s of SIDES) Object.assign(this.legs[s], { phase: 'stand', hold: 0, stride: 0, air: false });
    Object.assign(this.cmd, { legL: false, legR: false, lean: 0, roll: 0, twist: 0, armL: 1, armR: 1, heading: this.start.heading, reachL: null, reachR: null, assist: 1, tone: 1, sway: [0, 0], rise: false });
    this.mode = 'up'; this.riseK = 1; this.modeT = this.bad = this.shockLeft = this.lean = 0; this.pulls = [0, 0, 0]; this.headingNow = this.planted = this.start.heading; this.settle = 1;
    this.read(); this.replan(); this.startLayer();
  }
  /** plans start from where he is */
  private replan(): void { for (const s of SIDES) { this.unpin(s); const g = this.groundOf(s); Object.assign(this.plan[s], newPlan(this.headingNow), { at: g, from: [...g], to: [...g] }); } this.hip = this.pelvis(); this.hipV = [0, 0, 0]; this.quiet = this.idle = this.stridePhase = this.list = 0; }
  private get stage(): number { return clamp(Math.round(this.cmd.stage ?? 0), 0, 3); }
  /** how he moves right now, between two stages while a measure is still arriving */
  private get style(): Style {
    const x = clamp(this.cmd.stage ?? 0, 0, 3); if (x === this.styleAt) return this.styleNow; this.styleAt = x; const i = Math.min(2, Math.floor(x)), a = STYLE[i]!, b = STYLE[i + 1]!;
    for (const k of Object.keys(a) as (keyof Style)[]) this.styleNow[k] = a[k] + (b[k] - a[k]) * (x - i); return this.styleNow;
  }
  private styleAt = -1; private styleNow: Style = { ...STYLE[0]! };

  /** Call once per fixed step, before sim.step. */
  update(dt: number): void {
    this.read();
    if (!this.core.behaviours.isRunning('zbHero')) { this.release('L', true); this.release('R', true); this.replan(); this.startLayer(); } // the NaN guard reset him
    this.shockLeft = Math.max(0, this.shockLeft - dt);
    this.lean = approach(this.lean, clamp(this.cmd.lean, -1, 1), dt * 4);
    this.updateMode(dt);
    this.sim.handsOff?.(this.mode !== 'up' || this.modeT < 0.6);
    // planted feet hold the hips: beyond twistFree he must lift a foot to turn further
    const moving = this.legs.L.phase !== 'stand' || this.legs.R.phase !== 'stand';
    if (moving || this.mode !== 'up') this.planted = this.headingNow;
    const wantH = this.planted + (moving ? wrap(this.cmd.heading - this.planted) : clamp(wrap(this.cmd.heading - this.planted), -BODY.twistFree, BODY.twistFree));
    this.headingNow = wrap(this.headingNow + clamp(wrap(wantH - this.headingNow), -dt * 2.6, dt * 2.6));
    this.settle = this.mode === 'up' ? Math.min(1, this.settle + dt / 1.2) : 0;
    this.updateLeg('L', this.cmd.legL, dt); this.updateLeg('R', this.cmd.legR, dt);
    this.planFeet(dt); this.planHips(dt);
    this.updateGrip('L', dt); this.updateGrip('R', dt);
    this.arm('L', this.cmd.reachL); this.arm('R', this.cmd.reachR);
    // nobody and nothing lifts a fallen man off the floor: over the height he should have now, upward help stops and he comes down
    if (this.mode !== 'up') {
      const top = this.ground + (this.mode === 'rising' ? this.riseCurve().height : 0.5), high = this.st[1]! - top - 0.12;
      if (high > 0) { this.pulls[1] = Math.min(0, this.pulls[1]); if (this.st[8]! > -0.6) this.pulls[1] -= Math.min(900, 2500 * high + 500 * Math.max(0, this.st[8]!)); }
    }
    if (this.pulls[0] || this.pulls[1] || this.pulls[2]) { this.sim.force(this.ids[0]!, this.pulls); this.pulls = [0, 0, 0]; }
  }

  /* ---- internals ---- */
  private read(): void { this.backend.readStates(this.ids, this.st); }
  private noCollide(s: Side, body: BodyId, on: boolean): void {
    const k = s === 'L' ? '_l' : '_r';
    for (const n of ['hand', 'forearm', 'upperarm', 'thigh', 'shin']) this.sim.collide(this.part(n + k), body, on);
    for (const n of ['pelvis', 'spine_lumbar', 'spine_lower']) this.sim.collide(this.part(n), body, on);
  }
  private goDown(): void {
    this.mode = 'down'; this.modeT = 0; this.peakFall = Math.hypot(...this.velocity());
    this.legs.L.phase = this.legs.R.phase = 'stand';
    const v = this.velocity(), u = qrot(this.quat(0), [0, 1, 0]), x = v[0] * 0.5 + u[0], z = v[2] * 0.5 + u[2], l = Math.hypot(x, z) || 1; // he goes where he leans and where he was going
    this.fallDir = [x / l, 0, z / l]; this.fallFwd = this.fallDir[0] * Math.sin(this.headingNow) + this.fallDir[2] * Math.cos(this.headingNow);
    this.onFall(this.pelvis(), this.peakFall);
  }
  /** the floor he stands on; once he is down his feet may be in the air, so the last good value counts */
  private floorY(): number { if (this.mode === 'up') for (const s of SIDES) if (this.legs[s].phase === 'stand' && this.grounded(s)) { const y = this.foot(s)[1] - this.soleY; if (y < this.ground + 0.02 || this.plan[s].pin) this.ground = clamp(y, 0, this.ground + 0.01); } return this.ground; }
  private updateMode(dt: number): void {
    this.modeT += dt;
    const h = this.st[1]! - Math.max(0, Math.min(0.5, this.floorY()));
    if (this.mode === 'up') {
      this.bad = h < this.restY * BODY.fallHeight || this.tilt > BODY.fallTilt * D ? this.bad + dt : 0;
      if (this.bad > 0.08) { this.bad = 0; this.goDown(); }
    } else if (this.mode === 'down') {
      this.riseK = 0;
      if (this.cmd.rise && this.modeT > BODY.downTime) { this.mode = 'rising'; this.modeT = 0; this.startRise(); }
    } else {
      // nobody stands up upside down: the climb waits (a while) until he has turned the right way
      const wrong = this.tilt - Math.abs(this.riseCurve().pitch) * D; this.riseK = Math.min(1, this.riseK + dt / BODY.riseTime * (wrong < 0.8 || this.modeT > BODY.riseTime ? 1 : 0.65));
      const k = this.riseFront ? 0 : ROCK * smooth((this.riseK - 0.3) / 0.35); this.riseAt = [this.riseFrom[0] + Math.sin(this.headingNow) * k, 0, this.riseFrom[2] + Math.cos(this.headingNow) * k];
      const p = this.pelvis(), under = (s: Side): boolean => { const f = this.foot(s); return this.grounded(s) && Math.hypot(f[0] - p[0], f[2] - p[2]) < 0.45; };
      if (this.st[1]! > this.restY - 0.12 + this.ground && this.tilt < 0.32 && this.riseK >= 0.8 && Math.hypot(...this.velocity()) < 1 && (under('L') || under('R'))) { this.mode = 'up'; this.riseK = 1; this.modeT = this.riseFails = 0; this.replan(); this.onUp(); }
      else if (this.modeT > BODY.riseTime + 1.8) { this.mode = 'down'; this.modeT = 0; if (++this.riseFails >= 2) { this.release('L', true); this.release('R', true); } } // whatever he hangs on keeps him down
    }
  }
  private updateLeg(s: Side, cmd: LegCmd, dt: number): void {
    const held = typeof cmd === 'boolean' ? cmd : cmd.lift > 0.05;
    const l = this.legs[s], foot = this.foot(s), other = this.foot(s === 'L' ? 'R' : 'L');
    if (this.mode !== 'up') { l.phase = 'stand'; l.hold = 0; l.air = false; this.plan[s].queued = false; this.plan[s].pressed = held; return; }
    if (foot[1] - this.soleY > Math.max(0, Math.min(other[1] - this.soleY, 0.3)) + 0.035) l.air = true;
    // a foot waits for the other one to land (the press is remembered); only two legs held together for a while lift him off both
    const o = this.legs[s === 'L' ? 'R' : 'L'], p = this.plan[s];
    if (held && l.phase !== 'lift' && !p.pressed) p.queued = true;
    p.pressed = held;
    p.wait = p.queued ? p.wait + dt : 0;
    if (p.queued && l.phase === 'stand' && (o.phase === 'stand' || o.phase === 'lift' && this.plan[s === 'L' ? 'R' : 'L'].pressed && held && p.wait > 0.3)) { p.queued = false; l.phase = 'lift'; l.hold = 0; }
    if (l.phase === 'lift' && (held || l.hold < BODY.minLift)) {
      l.hold += dt; if (held) l.stride = typeof cmd === 'boolean' ? Math.min(1, l.hold / BODY.strideTime) : clamp(cmd.swing, -1, 1);
      if (held || typeof cmd === 'boolean') p.cmd = held ? cmd : true;
      return;
    }
    if (l.phase === 'lift') { l.phase = 'plant'; l.hold = 0; }
    if (l.phase === 'plant') {
      l.hold += dt;
      const p = this.plan[s], down = this.grounded(s) && (p.auto ? p.u > 0.8 : l.hold > BODY.dropTime * 0.35);
      if (down || l.hold > 0.6) {
        l.phase = 'stand'; l.hold = 0;
        const k = s === 'L' ? 13 : 26;
        if (l.air) this.onStep(s, foot, Math.abs(this.st[k + 8]!) + Math.hypot(this.st[k + 7]!, this.st[k + 9]!) * 0.3);
        l.air = false;
      }
    }
  }
  private updateGrip(s: Side, dt: number): void {
    const g = this.grips[s];
    if (!g) return;
    if (g.body !== null && !this.sim.has(g.body)) { this.grips[s] = null; return; }
    if (g.joint !== null) { if (!this.sim.jointAlive(g.joint)) this.grips[s] = null; return; }
    if (g.body !== null) g.point = add(this.sim.pos(g.body), qrot(this.sim.rot(g.body), g.local));
    g.t += dt;
    const palm = this.hand(s), d = Math.hypot(...sub(palm, g.point));
    if (d < BODY.gripSnap || (g.t > BODY.gripTime && d < 0.13)) {
      const hb = this.handBody(s);
      g.joint = g.fixed ? this.sim.fixedJoint(hb, g.body, palm) : this.sim.pointJoint(hb, g.body, g.point);
      this.onGrip(s, true);
    } else if (g.t > BODY.gripTime * 2) { this.release(s, true); this.onGrip(s, false); }
  }
  /** where this palm is going now, or null when the arm hangs */
  private aimPoint(s: Side): Vec3 | null {
    const g = this.grips[s];
    if (g && g.joint === null) return g.point;
    return this.mode === 'up' ? (s === 'L' ? this.cmd.reachL : this.cmd.reachR) : this.helpHand(s);
  }
  /** Pull the palm to a point with a capped force; the chest takes the reaction, so nothing is added from outside. */
  private arm(s: Side, want: Vec3 | null): void {
    const g = this.grips[s], closing = g && g.joint === null ? g.point : null, to = closing ?? want;
    if (!to || this.mode !== 'up' && !closing) return;
    const i = s === 'L' ? 4 : 5, k = i * 13, palm = this.hand(s);
    const sh = this.sim.pos(this.part(s === 'L' ? 'upperarm_l' : 'upperarm_r'));
    let t = to; // never ask for more than the arm has
    const d = sub(to, sh), len = Math.hypot(...d);
    if (len > 0.62) t = [sh[0] + d[0] / len * 0.62, sh[1] + d[1] / len * 0.62, sh[2] + d[2] / len * 0.62];
    const kk = closing ? BODY.reachK * 1.6 : BODY.reachK, v0 = this.st[39 + 7]!, v1 = this.st[39 + 8]!, v2 = this.st[39 + 9]!;
    const f: Vec3 = [
      kk * (t[0] - palm[0]) - BODY.reachD * (this.st[k + 7]! - v0),
      kk * (t[1] - palm[1]) - BODY.reachD * (this.st[k + 8]! - v1) + 8, // helps with the arm's own weight
      kk * (t[2] - palm[2]) - BODY.reachD * (this.st[k + 9]! - v2)];
    if (g?.joint != null && g.body !== null) { const m = Math.min(6, this.sim.mass(g.body)); if (m > 0) f[1] += m * 9.81 * 0.9; }
    const max = BODY.reachMax * (closing ? 1 : clamp(s === 'L' ? this.cmd.armL : this.cmd.armR, 0, 1)), m = Math.hypot(...f), c = m > max ? max / m : 1;
    const F: Vec3 = [f[0] * c, f[1] * c, f[2] * c];
    this.sim.force(this.ids[i]!, F, palm); this.sim.force(this.ids[3]!, [-F[0], -F[1], -F[2]], sh);
  }

  /* ---- where the feet and the hips want to be ---- */
  /** ground point of a foot (ball of the foot) from the sole's center */
  private groundOf(s: Side): Vec3 { const f = this.foot(s), y = f[1] - this.soleY; return [f[0], this.grounded(s) && y < this.ground + 0.12 ? Math.max(0, y) : this.ground, f[2]]; }
  /** where this foot would land for a step of length k (1 = full), beside and ahead of the other */
  private landing(s: Side, k: number, yaw: number): Vec3 {
    const o = this.plan[s === 'L' ? 'R' : 'L'].at, h = this.headingNow + yaw * 0.5, w = this.style.width * (s === 'L' ? 1 : -1), p = this.pelvis(), v = this.velocity(), sx = Math.sin(h), sz = Math.cos(h);
    const at = (p[0] - o[0] + v[0] * 0.2) * sx + (p[2] - o[2] + v[2] * 0.2) * sz; // where the hips will be, ahead of the standing foot
    const l = clamp(BODY.stepLength * k, at - BODY.maxLead, at + BODY.maxLead);
    return [o[0] + Math.cos(h) * w + Math.sin(h) * l, o[1], o[2] - Math.sin(h) * w + Math.cos(h) * l];
  }
  /** A planted sole does not creep: it is pinned where it stands, by the heel until it is flat, then by the ball. A hard shove tears it loose. */
  private pin(s: Side): void {
    const p = this.plan[s], id = this.ids[s === 'L' ? 1 : 2]!, q = this.quat(s === 'L' ? 1 : 2), f = this.foot(s);
    const flat = Math.abs(qrot(q, [0, 0, 1])[1]) < 0.09, at = p.pin?.ball ?? flat ? BALL : HEEL, w = add(f, qrot(q, at));
    if (p.pin) {
      const force = this.sim.jointForce(p.pin.id);
      if (force > BODY.pinMax || Math.hypot(...sub(w, p.pin.at)) > 0.05 && p.pin.ball) { this.unpin(s); p.since = Math.max(p.since, 0); p.loose = 0.25; return; }
      if (p.pin.ball || !flat) return;
      this.unpin(s);
    }
    if (p.loose > 0) { p.loose -= dtStep; return; }
    if (w[1] - this.ground > (this.grounded(s) ? 0.03 : 0.015)) return;
    p.pin = { id: this.sim.pointJoint(id, null, w), at: w, ball: flat };
  }
  private unpin(s: Side): void { const p = this.plan[s]; if (p.pin) { this.sim.breakJoint(p.pin.id); p.pin = null; } }
  private planFeet(dt: number): void {
    const P = this.plan, L = this.legs, S = this.style;
    if (this.mode !== 'up') { for (const s of SIDES) { this.unpin(s); const p = P[s], g = this.groundOf(s); p.at = g; p.from = [...g]; p.to = [...g]; p.yaw = this.headingNow; p.air = 0; p.pitch = 0; p.auto = false; } return; }
    for (const s of SIDES) {
      const l = L[s], p = P[s], c = p.cmd, hurry = P[s === 'L' ? 'R' : 'L'].queued ? 1.7 : 1;
      if (l.phase === 'lift') {
        if (!p.busy) { p.busy = true; p.auto = false; p.from = [...p.at]; p.u = 0; p.yaw0 = p.yaw; }
        p.t = l.hold; p.want = typeof c === 'boolean' ? 1 : clamp(c.swing, -1, 1); p.turn = typeof c === 'boolean' ? 0 : c.yaw ?? 0;
        p.u = Math.min(1, p.u + dt / BODY.strideTime);
        // up on the toes first, a short high arc past the other leg, then the toe comes up and the leg reaches out
        p.air = S.clear * (0.55 + 0.45 * Math.sin(Math.PI * Math.min(1, p.u * 1.15))) * smooth(p.u / 0.32); p.pitch = p.u < 0.35 ? 0.5 * Math.sin(Math.PI * p.u / 0.35) : -0.3 * smooth((p.u - 0.5) / 0.5);
        p.drop = p.air;
      } else if (l.phase === 'plant') {
        // momentum carries it a little further on the way down
        p.u = Math.min(1, p.u + dt / BODY.strideTime * 1.4 * hurry);
        const d = clamp(l.hold * hurry / BODY.dropTime, 0, 1);
        p.air = p.auto ? 0.06 * Math.sin(Math.PI * Math.min(1, p.u)) : p.drop * (1 - d * d) - 0.03 * d; if (!p.auto) p.pitch = approach(p.pitch, p.u > 0.6 && p.want > 0.3 ? -0.26 : 0, dt * 4);
      } else {
        if (p.busy) { p.busy = p.auto = false; p.at = this.groundOf(s); p.since = 0; this.front = s; } // it stays exactly where it touched
        p.since += dt; p.air = 0; p.pitch = approach(p.pitch, 0, dt * 5); // the sole rolls down after the heel
        this.pin(s);
        const g = this.groundOf(s), off = Math.hypot(g[0] - p.at[0], g[2] - p.at[2]);
        if (off > 0.05) { const k = (off - 0.05) / off; p.at = [p.at[0] + (g[0] - p.at[0]) * k, p.at[1], p.at[2] + (g[2] - p.at[2]) * k]; } // a real shove drags it
        p.at[1] = approach(p.at[1], this.grounded(s) ? g[1] : p.at[1], dt * 0.5);
        continue;
      }
      this.unpin(s);
      if (!p.auto) p.to = this.landing(s, p.want, p.turn);
      const e = smooth(p.u); p.at = [p.from[0] + (p.to[0] - p.from[0]) * e, p.to[1], p.from[2] + (p.to[2] - p.from[2]) * e];
      p.yaw = p.yaw0 + wrap((p.auto ? p.autoYaw : this.headingNow + p.turn) - p.yaw0) * smooth(p.u * 1.3);
    }
    // nobody asked, but he is a biped: catch a shove with a step, and bring the trailing foot up after a walk
    if (L.L.phase !== 'stand' || L.R.phase !== 'stand') { this.quiet = 0; return; }
    this.quiet += dt;
    const h = this.headingNow, a = P.L.at, b = P.R.at, pel = this.pelvis(), v = this.velocity();
    const mx = (a[0] + b[0]) / 2, mz = (a[2] + b[2]) / 2, ox = pel[0] + v[0] * 0.12 - mx, oz = pel[2] + v[2] * 0.12 - mz, sx = a[0] - b[0], sz = a[2] - b[2], sl = Math.hypot(sx, sz) || 1;
    // distance outside the line between the feet
    const t = clamp((ox * sx + oz * sz) / (sl * sl), -0.5, 0.5), ex = ox - sx * t, ez = oz - sz * t, out = Math.hypot(ex, ez), busy = !!(this.aimPoint('L') || this.aimPoint('R') || this.grips.L || this.grips.R);
    const go = (s: Side, to: Vec3, yaw: number): void => { const p = P[s]; p.busy = p.auto = true; p.from = [...p.at]; p.to = to; p.u = 0; p.yaw0 = p.yaw; p.autoYaw = yaw; p.want = 0; L[s].phase = 'plant'; L[s].hold = 0; this.quiet = 0; };
    if (out > BODY.catchAt && Math.hypot(pel[0] - this.hip[0], pel[2] - this.hip[2]) > 0.07 && this.cmd.lean === 0 && this.quiet > 0.12) {
      const s: Side = (ox * Math.cos(h) - oz * Math.sin(h)) > 0.05 ? 'L' : (ox * Math.cos(h) - oz * Math.sin(h)) < -0.05 ? 'R' : this.front === 'L' ? 'R' : 'L', w = S.width * (s === 'L' ? 0.5 : -0.5), k = 1.5;
      go(s, [mx + ex * k + Math.cos(h) * w, P[s].at[1], mz + ez * k - Math.sin(h) * w], h);
    } else if (!busy && this.quiet > 0.8 + 0.15 * this.stage) {
      const ahead = sx * Math.sin(h) + sz * Math.cos(h), side = sx * Math.cos(h) - sz * Math.sin(h);
      if (Math.abs(ahead) > 0.24 || side < 0.08 || side > S.width + 0.22) { const s: Side = ahead > 0 ? 'R' : 'L'; go(s, this.landing(s, 0.06, 0), h); }
    }
  }
  /** The hips lead: over the standing foot before the other one leaves the floor, then ahead of it; between steps onto the new foot. */
  private planHips(dt: number): void {
    const P = this.plan, L = this.legs, c = this.cmd, B = BODY, S = this.style, h = this.headingNow, fx = Math.sin(h), fz = Math.cos(h), rx = Math.cos(h), rz = -Math.sin(h);
    if (this.mode !== 'up') { const p = this.pelvis(); this.hip = [p[0], p[1], p[2]]; this.hipV = [0, 0, 0]; return; }
    const liftL = L.L.phase === 'lift' || L.L.phase === 'plant' && !P.L.auto, liftR = L.R.phase === 'lift' || L.R.phase === 'plant' && !P.R.auto, one = liftL !== liftR;
    let wl = 0.5, ahead = -0.02;
    if (one) { const s: Side = liftL ? 'L' : 'R', p = P[s], land = L[s].phase === 'plant' ? clamp(L[s].hold / B.dropTime, 0, 1) : 0, k = (1 - B.shift) + land * 0.2; wl = liftL ? k : 1 - k; ahead = B.lead * p.u * p.want - 0.02 + 0.12 * land * Math.sign(p.want) * Math.min(1, Math.abs(p.want) * 2); }
    else if (!liftL && !liftR && !P.L.auto && !P.R.auto) { const s = this.front, k = 1 - smooth((P[s].since - 0.12) / 0.6); wl = 0.5 + (s === 'L' ? 1 : -1) * 0.24 * k * (P[s].want ? 1 : 0);
      const ax = (P.L.at[0] - P.R.at[0]) * fx + (P.L.at[2] - P.R.at[2]) * fz; // before the trailing foot comes up the weight goes forward
      if (Math.abs(ax) > 0.24 && this.quiet > 0.35 && !this.aimPoint('L') && !this.aimPoint('R')) wl = ax > 0 ? 0.85 : 0.15;
    } else { const s: Side = P.L.auto ? 'R' : 'L'; wl = s === 'L' ? 0.8 : 0.2; }
    const still = !liftL && !liftR && !this.aimPoint('L') && !this.aimPoint('R') && c.lean === 0;
    this.idle = approach(this.idle, still ? 1 : 0, dt * (still ? 0.6 : 4));
    // he stands on one leg for a while, then on the other: a slow, squared-off swing
    const t = this.sim.time, side = Math.tanh(2.2 * Math.sin(t * 0.62)) * 0.026 * this.idle;
    const a = P.L.at, b = P.R.at, back = (this.lean > 0 ? -0.14 : -0.07) * this.lean;
    const loose = 1 - clamp(c.assist, 0, 1), w = B.wobble * loose + 0.003, wf = w * Math.sin(t * 1.9) + ahead + back, wr = w * Math.sin(t * 1.17 + 1) + side; // slow, fixed, readable
    const X = a[0] * wl + b[0] * (1 - wl) + fx * wf + rx * wr + c.sway[0], Z = a[2] * wl + b[2] * (1 - wl) + fz * wf + rz * wr + c.sway[1];
    // as high as the standing legs reach
    let H = this.restY - S.bend - 0.10 * Math.max(0, this.lean) - 0.004 * this.idle * Math.sin(t * 1.24) ** 2;
    for (const s of SIDES) if (L[s].phase !== 'lift') { const q = L[s].phase === 'plant' ? P[s].to : P[s].at, d = Math.hypot(this.hip[0] - q[0], this.hip[2] - q[2]) - 0.05, reach = Math.sqrt(Math.max(0.3, 0.855 ** 2 - Math.max(0, d - (s === this.front || L[s].phase === 'plant' ? 0 : 0.12)) ** 2)) + 0.112; H = Math.min(H, reach); }
    for (const s of SIDES) if (L[s].phase === 'plant' && !P[s].auto && L[s].hold > B.dropTime) H -= Math.min(0.12, (L[s].hold - B.dropTime) * 0.6); // still no floor under it: sink onto it
    const over = this.overheld(); H -= 0.2 * over;
    const floor = Math.min(a[1], b[1]), wn = one ? 8.5 : 7.5, to = [X, H + floor, Z];
    for (let i = 0; i < 3; i++) { const k = i === 1 ? 14 : wn; this.hipV[i] = this.hipV[i]! + (k * k * (to[i]! - this.hip[i]!) - 2 * k * this.hipV[i]!) * dt; this.hip[i] = this.hip[i]! + this.hipV[i]! * dt; }
    // pushed away for real: the plan follows, or it would snap back like a rubber band
    const p = this.pelvis(), dx = p[0] - this.hip[0], dz = p[2] - this.hip[2], off = Math.hypot(dx, dz);
    if (off > 0.15) { const k = (off - 0.15) / off; this.hip[0] += dx * k; this.hip[2] += dz * k; }
  }
  private overheld(): number {
    const l = this.legs.L, r = this.legs.R, one = (l.phase === 'lift') !== (r.phase === 'lift');
    return one ? clamp((Math.max(l.phase === 'lift' ? l.hold : 0, r.phase === 'lift' ? r.hold : 0) - BODY.overhold) / 0.8, 0, 1) * this.style.over : 0;
  }
  /**
   * Leg joints that put the ankle under a foot flat at `at` (ground point below the sole's center), `air` above it,
   * pitched (+ toe down), with the pelvis at `P`,`Q`. A leg too short for it goes up on its toes.
   */
  private leg(s: Side, P: Vec3, Q: Quat, at: Vec3, air: number, yaw: number, pitch: number, stand: boolean): void {
    const rig = this.rig, pose = this.pose, k = s === 'L' ? '_l' : '_r', side = s === 'L' ? 1 : -1, qi = qconj(Q), qy: Quat = [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)];
    let d: Vec3 = [0, 0, 0], F: Quat = qy, ph = pitch;
    for (let n = 0; n < 7; n++) {
      F = qmul(qy, [Math.sin(ph / 2), 0, 0, Math.cos(ph / 2)]);
      // the foot turns about the ball when the heel is up, about the heel when the toe is up
      const piv: Vec3 = ph > 0 ? [0, 0, 0.06] : [0, 0, -0.11], an = qrot(F, sub([0, ANKLE, -0.07], piv)), pw = qrot(qy, piv);
      const ank: Vec3 = [at[0] + pw[0] + an[0], at[1] + air + an[1], at[2] + pw[2] + an[2]];
      d = sub(qrot(qi, sub(ank, P)), [side * HIPX, HIPY, 0]);
      if (!stand || Math.hypot(...d) < 0.866 || ph > 0.95) break;
      ph = Math.max(0, ph) + 0.16;
    }
    const D = clamp(Math.hypot(...d), 0.3, 0.8725), kn = Math.PI - Math.acos(clamp((THIGH * THIGH + SHIN * SHIN - D * D) / (2 * THIGH * SHIN), -1, 1)), al = Math.acos(clamp((THIGH * THIGH + D * D - SHIN * SHIN) / (2 * THIGH * D), -1, 1));
    const l = Math.hypot(...d) || 1, u: Vec3 = [-d[0] / l, -d[1] / l, -d[2] / l]; // from the ankle up to the hip
    const fw = qrot(qi, [Math.sin(yaw + side * 0.1), 0, Math.cos(yaw + side * 0.1)]); // knees point a little out
    let n: Vec3 = cross(u, fw); const nl = Math.hypot(...n) || 1; n = [n[0] / nl, n[1] / nl, n[2] / nl];
    const y = qrot([n[0] * Math.sin(-al / 2), n[1] * Math.sin(-al / 2), n[2] * Math.sin(-al / 2), Math.cos(al / 2)], u), T = fromAxes(n, y, cross(n, y));
    setQuat(pose, rig.jointIndex('hip' + k), T); setHingeAngle(rig, pose, rig.jointIndex('knee' + k), kn);
    setQuat(pose, rig.jointIndex('ankle' + k), qmul(qconj(qmul(qmul(Q, T), [Math.sin(kn / 2), 0, 0, Math.cos(kn / 2)])), F));
    clampJointToLimits(rig, pose, rig.jointIndex('hip' + k)); clampJointToLimits(rig, pose, rig.jointIndex('ankle' + k));
  }

  private startLayer(): void {
    const self = this, rig = this.rig;
    this.pose ??= createPose(rig);
    this.core.behaviours.start({ id: 'zbHero', doc: 'player driven body', params: {}, create: () => ({ update: (c: any) => { self.drive(c.out, c.time, c.sensors.states); return 'running'; } }) }, {}, { priority: 0, fadeIn: 0 });
  }
  /** Joint targets and the pelvis help. Runs inside the world step, on the state read by update(). */
  private drive(out: any, time: number, states: Float32Array): void {
    const rig = this.rig, pose = this.pose, B = BODY, c = this.cmd, L = this.legs, P = this.plan, up = this.mode === 'up', S = this.style, st = this.st, J = (n: string): number => rig.jointIndex(n);
    const down = this.mode === 'down', rising = this.mode === 'rising', bracing = down && this.modeT < B.braceTime;
    const tone = c.tone * (bracing ? 0.4 : down ? 0.14 : 1) * (this.shocked ? 2.2 : 1);
    setPoseIdentity(pose);
    const pel = this.pelvis(), Q = this.quat(0), h = this.headingNow, fx = Math.sin(h), fz = Math.cos(h);
    const lifted = SIDES.filter((s) => L[s].phase === 'lift'), over = this.overheld();
    // how far the left foot is ahead of the right, -1..1: hips, chest and arms all follow it
    const la = this.foot('L'), ra = this.foot('R'), str = up ? clamp(((la[0] - ra[0]) * fx + (la[2] - ra[2]) * fz) / 0.6, -1, 1) : 0;
    this.stridePhase += (str - this.stridePhase) * 0.25; const sw = this.stridePhase;
    const loose = up ? 1 - clamp(c.assist, 0, 1) : 0, w1 = loose * Math.sin(time * 1.9), w2 = loose * Math.sin(time * 1.17 + 1);
    const liftL = L.L.phase !== 'stand', liftR = L.R.phase !== 'stand', list = up ? (liftL === liftR ? 0 : liftL ? 1 : -1) : 0;
    this.list += (list - this.list) * 0.12;

    // ---- legs
    const rk = rising ? this.riseK : 0;
    for (const s of SIDES) {
      const k = s === 'L' ? '_l' : '_r', p = P[s], stand = L[s].phase === 'stand';
      if (up) {
        // a standing leg pushes from where the hips should be, so it carries him and moves him; a swinging leg hangs from where they are
        const from: Vec3 = stand ? [pel[0] + clamp(this.hip[0] - pel[0], -0.05, 0.05), pel[1] + clamp(this.hip[1] + 0.02 - pel[1] + (this.hipV[1] - st[8]!) * 0.05, -0.08, 0.06), pel[2] + clamp(this.hip[2] - pel[2], -0.05, 0.05)] : pel;
        this.leg(s, from, Q, p.at, p.air, p.yaw, p.pitch, stand);
        if (over && stand) setHingeAngle(rig, pose, J('knee' + k), (18 + over * 40) * D);
      } else if (rising && rk > 0.3) this.leg(s, [pel[0], pel[1] + clamp(this.ground + this.riseCurve().height - pel[1] - st[8]! * 0.06, -0.12, 0.05), pel[2]], Q, this.riseFoot(s, dtStep), this.riseAir(s), h, 0, false);
      else {
        // falling: knees give and take the blow; lying: loosely folded; on the way to his knees: both tucked
        const hip = bracing ? 38 : rising ? (this.riseFront ? 80 : 95) : s === 'L' ? 34 : 22, knee = bracing ? 62 : rising ? (this.riseFront ? 88 : 100) : s === 'L' ? 58 : 36;
        setJointAngles(rig, pose, 'hip' + k, { flexion: hip * D, abduction: 8 * D }); setHingeAngle(rig, pose, J('knee' + k), knee * D); setJointAngles(rig, pose, 'ankle' + k, { dorsiflexion: 5 * D });
      }
    }
    // ---- trunk: chest against the hips, a lean into the walk, breath, and the stage's own way of moving
    const breath = Math.sin(time * (down ? 2.6 : 1.55)) * (down ? 2.2 : 1.3), sp = this.lean > 0 ? 32 * this.lean : 12 * this.lean, speed = Math.min(1, Math.hypot(st[7]!, st[9]!));
    let flex = sp + S.slouch + speed * 2, bend = c.roll / 2 + w2 * 0.16 - this.list * S.roll * D, nod = up ? S.nod - sp * 0.35 : 0;
    if (rising) { const r = this.riseCurve(); flex = r.flex; nod = -r.flex * 0.5; bend = 0; }
    if (bracing) { flex = this.fallFwd > 0 ? 4 : 24; nod = this.fallFwd > 0 ? -25 : 34; } // chin away from the floor
    const act = this.act();
    if (act?.kind === 'sleep') { // sinks, sways, and wakes with a start
      const start = clamp((act.t - act.sec + 0.7) / 0.12, 0, 1) * clamp((act.sec - act.t) / 0.4, 0, 1), k = smooth(act.t / 2.5) * (1 - start), snore = Math.sin(act.t * 2.03);
      flex += k * (13 + 2 * snore) - start * 9; nod += k * (44 + 5 * snore) - start * 18; bend += k * 0.13 * Math.sin(act.t * 1.1);
    } else if (act) { nod += act.in * (act.kind === 'medal' ? 26 : act.kind === 'count' ? 22 : act.kind === 'lecture' ? -5 + 4 * Math.sin(act.t * 5.2) : -4); bend += act.in * (act.kind === 'conduct' ? 0.07 * Math.sin(act.t * 3.3) : 0); if (act.kind === 'lecture' || act.kind === 'conduct') flex -= 4 * act.in; }
    const twist = c.twist / 2 + sw * S.twist * D;
    setJointAngles(rig, pose, 'lumbar', { flexion: flex * D + w1 * 0.1, lateralBend: bend, rotation: twist });
    setJointAngles(rig, pose, 'thoracic', { flexion: flex * D + w1 * 0.1 - breath * D, lateralBend: bend, rotation: twist });
    setJointAngles(rig, pose, 'neck', { flexion: (nod * 0.5 + breath * 0.5) * D, lateralBend: -bend, rotation: -twist }); setJointAngles(rig, pose, 'head', { flexion: nod * 0.5 * D, lateralBend: -bend * 0.7, rotation: -twist * 0.8 });
    // ---- arms
    for (const s of SIDES) {
      const k = s === 'L' ? '_l' : '_r', sg = s === 'L' ? 1 : -1, reach = this.aimPoint(s) ?? this.actHand(s);
      if (reach) {
        const p = this.hand(s), h0 = this.vec(s === 'L' ? 4 : 5); // IK places the hand's centre, we want the palm
        solveArmIK(rig, s === 'L' ? 'left' : 'right', states, [reach[0] - p[0] + h0[0], reach[1] - p[1] + h0[1], reach[2] - p[2] + h0[2]], pose);
        continue;
      }
      const f = -sg * sw * S.swing, fwd = Math.max(0, f); // the arm goes with the other leg
      setJointAngles(rig, pose, 'shoulder' + k, { flexion: (-2 + (rising ? this.riseCurve().pitch * 0.9 : Math.max(0, this.lean) * 55) + f * 0.9 + S.dangle * Math.sin(time * 2.3 + sg)) * D, abduction: (S.arms + Math.abs(this.list) * S.roll * 0.4) * D, rotation: 6 * D });
      setHingeAngle(rig, pose, J('elbow' + k), (17 + fwd * 0.75) * D);
    }
    if (this.shocked) { // a stiff, shaking body: a fixed 11 Hz tremor
      const w = Math.sin(time * 2 * Math.PI * 11) * 9 * D;
      setJointAngles(rig, pose, 'neck', { flexion: -15 * D, lateralBend: w }); setJointAngles(rig, pose, 'thoracic', { flexion: -8 * D, rotation: w });
    }
    out.pose.set(pose); out.poseWeight.fill(1); out.toneWeight.fill(1); out.tone.fill(B.trunkTone * tone * (up ? S.trunk : 1));
    for (const n of ['neck', 'head']) out.tone[J(n)] = tone * (up ? S.neck : 1);
    for (const k of ['_l', '_r']) {
      const sd: Side = k === '_l' ? 'L' : 'R', on = this.aimPoint(sd), str1 = sd === 'L' ? c.armL : c.armR;
      for (const n of ['hip', 'knee', 'ankle']) out.tone[J(n + k)] = B.legTone * tone * (n === 'ankle' ? 1.2 : 1);
      const locked = this.grips[sd]?.joint != null && this.grips[sd]!.body === null && !on; // hanging from the wall: a loose arm
      const arm = bracing || rising ? 1.1 : !on && act && this.actHand(sd) ? 0.8 : on ? B.reachTone * (0.3 + 0.7 * clamp(str1, 0, 1)) : locked ? 0.2 : B.armTone * S.armTone;
      for (const n of ['clavicle', 'shoulder', 'elbow', 'wrist']) out.tone[J(n + k)] = arm * (bracing || rising ? 1 : tone);
    }
    out.minVelocityIterations = 8;

    if (up) for (const s of SIDES) if (P[s].pin) out.frictionScale[rig.partIndex(s === 'L' ? 'foot_l' : 'foot_r')] = 0.3; // pinned: free to turn on the ball

    // ---- a planted foot has a grip on the floor: the sole's own friction plus a capped hold on the spot it chose
    if (up) for (const s of SIDES) {
      const i = s === 'L' ? 1 : 2, k = i * 13, p = P[s], fp = this.vec(i);
      if (L[s].phase === 'stand') {
        if (!this.grounded(s)) continue;
        const gx = B.plantK * (p.at[0] - fp[0]) - B.plantD * st[k + 7]!, gz = B.plantK * (p.at[2] - fp[2]) - B.plantD * st[k + 9]!, g = Math.hypot(gx, gz), m = g > B.plantMax ? B.plantMax / g : 1;
        out.assists.addForce(rig.partIndex(s === 'L' ? 'foot_l' : 'foot_r'), [gx * m, 0, gz * m]);
      } else { // the swinging foot is drawn along its path; the hips take the reaction
        const T: Vec3 = [p.at[0], p.at[1] + p.air + this.soleY, p.at[2]], f: Vec3 = [B.swingK * (T[0] - fp[0]) - B.swingD * (st[k + 7]! - st[7]!), B.swingK * (T[1] - fp[1]) - B.swingD * st[k + 8]!, B.swingK * (T[2] - fp[2]) - B.swingD * (st[k + 9]! - st[9]!)];
        const n = Math.hypot(...f), m = n > B.swingMax ? B.swingMax / n : 1;
        out.assists.addForce(rig.partIndex(s === 'L' ? 'foot_l' : 'foot_r'), [f[0] * m, f[1] * m, f[2] * m]); out.assists.addForce(rig.pelvis, [-f[0] * m, -f[1] * m, -f[2] * m]);
      }
    }

    // ---- help at the pelvis
    if (down) { // the fall is slowed a little, as arms and knees would
      if (bracing && st[8]! < -1.3) out.assists.addForce(rig.pelvis, [0, Math.min(420, 380 * (-1.3 - st[8]!)), 0]);
      return;
    }
    const sober = clamp(c.assist, 0, 1), strong = Math.max(sober, 0.95);
    // getting up always works; the stage's weakness comes back over the next second
    let a = up ? strong + (sober - strong) * this.settle : strong;
    a *= 1 - 0.3 * over;
    if (lifted.length === 2) a *= 0.3; // both feet off the ground: nothing to stand on
    if (a <= 0.001) return;
    const hk = a * a, r = rising ? this.riseCurve() : null; // softer than linear: the wobble shows early
    const T: Vec3 = r ? [this.riseAt[0], clamp(this.floorY(), 0, 0.4) + r.height, this.riseAt[2]] : [this.hip[0], this.hip[1], this.hip[2]], V = r ? [0, 0, 0] : this.hipV;
    const sp0 = Math.hypot(st[7]!, st[9]!), brake = sp0 > B.cruise ? B.drag * (sp0 - B.cruise) / sp0 : 0;
    const cap = (L.L.phase === 'stand' && L.R.phase === 'stand' && this.quiet > 0.25 ? B.standMax : B.holdMax) * a + (brake ? 120 : 0), ox = hk * B.holdK * (T[0] - pel[0]) - a * B.holdD * (st[7]! - V[0]!) - brake * st[7]!, oz = hk * B.holdK * (T[2] - pel[2]) - a * B.holdD * (st[9]! - V[2]!) - brake * st[9]!, on = Math.hypot(ox, oz), oc = on > cap ? cap / on : 1;
    // his legs carry most of him; the help carries the rest, and more while one leg is in the air
    const fy = clamp(a * (9000 * (T[1] - pel[1]) - 900 * (st[8]! - V[1]!)) + (up ? 200 * a : 0), up ? -300 * a : -650, a * (r ? B.liftForce : B.carry));
    out.assists.addForce(rig.pelvis, [ox * oc, fy, oz * oc]);
    // upright, pitched by the lean, turned a little with the stride, the free side dropping
    const pitch = r ? r.pitch * D : (this.lean > 0 ? 24 * this.lean : 10 * this.lean) * D + speed * S.into * D, yaw = h - sw * S.hips * D, roll = this.list * S.drop * D;
    const want: Quat = qmul(qmul([0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)], [Math.sin(pitch / 2), 0, 0, Math.cos(pitch / 2)]), [0, 0, Math.sin(-roll / 2), Math.cos(roll / 2)]);
    const upW = qrot(want, [0, 1, 0]), upN = qrot(Q, [0, 1, 0]);
    const tx = upN[1] * upW[2] - upN[2] * upW[1], tz = upN[0] * upW[1] - upN[1] * upW[0];
    const late = r ? clamp((this.modeT - B.riseTime * 0.8) / 0.5, 0, 1) : 0; // an awkward landing gets more help at the end
    const m = (r ? 420 + 300 * late : 260) * a, uk = B.uprightK * hk * (r ? 1.5 + late : 1), ud = B.uprightD * a * Math.sqrt(a) * (r ? 1.3 : 1);
    if (r) { // from the floor any axis may be the wrong one: turn the short way about all of them
      const e = qmul(want, qconj(Q)), g = e[3] < 0 ? -2 : 2, t: Vec3 = [uk * g * e[0] - ud * st[10]!, uk * 0.6 * g * e[1] - ud * st[11]!, uk * g * e[2] - ud * st[12]!], n = Math.hypot(...t), q = n > m ? m / n : 1;
      out.assists.addTorque(rig.pelvis, [t[0] * q, t[1] * q, t[2] * q]); return;
    }
    out.assists.addTorque(rig.pelvis, [clamp(uk * tx - ud * st[10]!, -m, m), clamp(a * (B.yawK * wrap(yaw - this.heading) - B.yawD * st[11]!), -70, 70), clamp(uk * tz - ud * st[12]!, -m, m)]);
  }

  /* ---- getting up: over onto hands and knees (or sit up), one foot under him, a hand on that knee, stand ---- */
  private startRise(): void {
    const f = qrot(this.quat(0), [0, 0, 1]), u = qrot(this.quat(0), [0, 1, 0]);
    this.riseFront = f[1] < 0.25;
    // lying on his face or back the spine points where he will look (or away from it)
    const x = Math.hypot(f[0], f[2]) > 0.5 ? f : this.riseFront ? u : [-u[0], 0, -u[2]];
    this.headingNow = this.planted = Math.atan2(x[0]!, x[2]!);
    const p = this.pelvis(), hit = this.sim.raycast([p[0], p[1] + 0.05, p[2]], [0, -1, 0], 2, ['hero']); this.ground = hit?.tag === 'floor' ? Math.max(0, hit.point[1]) : Math.min(this.ground, 0.02);
    this.riseK = 0; this.riseAt = this.pelvis(); this.riseFrom = this.pelvis(); this.riseFeet = { L: this.groundOf('L'), R: this.groundOf('R') }; this.riseFeet.L[1] = this.riseFeet.R[1] = this.floorY();
  }
  /** pelvis height above the floor, its pitch and the bend of the spine through the get-up */
  private riseCurve(): { height: number; pitch: number; flex: number } {
    const t = this.riseK, k = (a: number[], b: number[]): number => { let i = 0; while (i < a.length - 2 && t > a[i + 1]!) i++; return b[i]! + (b[i + 1]! - b[i]!) * smooth((t - a[i]!) / (a[i + 1]! - a[i]!)); };
    const T = [0, 0.3, 0.6, 1];
    return this.riseFront ? { height: k(T, [0.2, 0.52, 0.64, this.restY]), pitch: k(T, [80, 52, 26, 0]), flex: k(T, [0, -4, 10, 2]) }
      : { height: k(T, [0.14, 0.24, 0.52, this.restY]), pitch: k(T, [-55, -5, 40, 0]), flex: k(T, [12, 20, 16, 2]) };
  }
  private riseFoot(s: Side, dt: number): Vec3 {
    const h = this.headingNow, lead = s === 'L', w = lead ? 0.12 : -0.12, f = this.riseFeet[s], v = dt * 2.2, last = this.riseK > (this.riseFront ? 0.5 : 0.72), o = last ? this.pelvis() : this.riseFrom; // at the end the feet go where he really is
    const l = last ? (lead ? 0.12 : -0.06) : this.riseFront ? (lead ? 0.16 : -0.3) : ROCK + (lead ? 0.05 : -0.05);
    const tx = o[0] + Math.cos(h) * w + Math.sin(h) * l, tz = o[2] - Math.sin(h) * w + Math.cos(h) * l, dx = tx - f[0], dz = tz - f[2], d = Math.hypot(dx, dz), m = d > v ? v / d : 1;
    f[0] += dx * m; f[2] += dz * m; this.riseMove[s] = d; return f;
  }
  private riseAir(s: Side): number { return Math.min(0.09, this.riseMove[s] * 0.5); }
  /** the bored act of this step, or null: any command, grip or stumble ends it at once */
  private act(): { kind: string; t: number; sec: number; in: number } | null {
    const b = this.cmd.bored, c = this.cmd;
    if (!b || this.mode !== 'up' || c.reachL || c.reachR || c.lean || this.legs.L.phase !== 'stand' || this.legs.R.phase !== 'stand') return null;
    return { ...b, in: smooth(b.t / 0.7) * smooth((b.sec - b.t) / 0.5) };
  }
  /** where a hand goes in a bored act, from the chest: left, up, forward */
  private actHand(s: Side): Vec3 | null {
    const a = this.act(); if (!a || this.grips[s] || a.in < 0.15) return null;
    const t = a.t, R = s === 'R'; let p: Vec3 | null = null;
    if (a.kind === 'medal') p = R ? [0.075 + 0.022 * Math.cos(t * 9), 0.02 + 0.022 * Math.sin(t * 9), 0.17] : null;
    else if (a.kind === 'lecture') { const beat = Math.max(0, Math.sin(t * 5.2)); p = R ? [-0.24, 0.2 + 0.09 * beat, 0.33 + 0.04 * beat] : Math.sin(t * 0.9) > 0.2 ? [0.3, -0.12, 0.3 + 0.05 * Math.sin(t * 2.6)] : null; }
    else if (a.kind === 'conduct') { const w = t * 6.6, x = 0.27 + 0.1 * Math.sin(w / 2); p = [R ? -x : x, 0.14 + 0.13 * Math.cos(w), 0.33]; }
    else if (a.kind === 'count') { const n = Math.floor(t / 0.75) % 5, tap = Math.abs(Math.sin(t * Math.PI / 0.75)); p = R ? [0.05 + n * 0.016, -0.02 + 0.07 * tap, 0.3] : [0.09, -0.06, 0.3]; }
    if (!p) return null;
    const c = this.chest(), q = qrot(c.rot, p); return add(c.pos, q);
  }
  /** what a hand does by itself while he falls or gets up */
  private helpHand(s: Side): Vec3 | null {
    if (this.grips[s]) return null;
    const c = this.vec(3), h = this.headingNow, sg = s === 'L' ? 1 : -1, y = this.floorY() + 0.05;
    if (this.mode === 'down' && this.modeT < BODY.braceTime) { const d = this.fallDir; return [c[0] + d[0] * 0.34 + d[2] * sg * 0.2, y, c[2] + d[2] * 0.34 - d[0] * sg * 0.2]; }
    if (this.mode !== 'rising') return null;
    const t = this.riseK;
    if (t < (this.riseFront && s === 'R' ? 0.55 : 0.36)) { const f = this.riseFront ? 0.16 : -0.06, w = sg * (this.riseFront ? 0.22 : 0.32); return [c[0] + Math.sin(h) * f + Math.cos(h) * w, y, c[2] + Math.cos(h) * f - Math.sin(h) * w]; }
    if (t < 0.8 && s === 'L') { const kn = this.sim.pos(this.part('shin_l')), th = this.sim.pos(this.part('thigh_l')), q = 0.42; return [kn[0] + (th[0] - kn[0]) * q + Math.sin(h) * 0.06, kn[1] + (th[1] - kn[1]) * q + 0.13, kn[2] + (th[2] - kn[2]) * q + Math.cos(h) * 0.06]; }
    return null;
  }
}
const dtStep = 1 / 60, ROCK = 0.42; // m from his seat to his feet when he sits up
const smooth = (x: number): number => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** rotation whose columns are the axes x, y, z */
function fromAxes(x: Vec3, y: Vec3, z: Vec3): Quat {
  const t = x[0] + y[1] + z[2];
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; return [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4]; }
  if (x[0] > y[1] && x[0] > z[2]) { const s = Math.sqrt(1 + x[0] - y[1] - z[2]) * 2; return [s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s]; }
  if (y[1] > z[2]) { const s = Math.sqrt(1 + y[1] - x[0] - z[2]) * 2; return [(y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s, (z[0] - x[2]) / s]; }
  const s = Math.sqrt(1 + z[2] - x[0] - y[1]) * 2; return [(z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4, (x[1] - y[0]) / s];
}
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const createHeroBody = (sim: SimX, pos: Vec3, heading: number): HeroBody => new HeroBody(sim, { pos, heading });
