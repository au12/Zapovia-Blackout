/**
 * The hero's physical layer: a ragdom body whose muscles, legs and arms are commanded every fixed step.
 * The controls layer writes `cmd`, calls `update(dt)` before sim.step, and listens to the callbacks.
 * Held leg: hip lifts, then swings forward the longer it is held. Release: the leg reaches down and plants.
 * `assist` (0..1) is the strength of the invisible help at the pelvis: lower = softer springs = more wobble, below ~0.4 he goes down.
 */
import { createPose, setHingeAngle, setJointAngles, setPoseIdentity, solveArmIK } from 'ragdom';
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
  liftHip: 34, liftKnee: 62, strideHip: 22, strideKnee: -44, pushHip: 14, // deg
  aheadStep: 0.17, cruise: 0.95, drag: 260, // m the hips lead a full stride; m/s above which the help brakes, N s/m
  strideTime: 0.55,      // s of holding for a full stride
  overhold: 1.0,         // s after which the standing leg starts to give
  legTone: 2.1, armTone: 0.5, trunkTone: 1.5,
  liftForce: 750, uprightK: 900, uprightD: 62, yawK: 190, yawD: 30, // N, N m/rad
  holdK: 900, holdD: 95, holdMax: 230,  // horizontal pull of the pelvis over its feet, N/m
  reachK: 260, reachD: 14, reachMax: 70, reachTone: 1.5, // N/m on the hand; the muscles do the rest through IK
  gripSnap: 0.055, gripTime: 0.35,
  wobble: 0.075, twistFree: 35 * D, // m of slow idle sway at zero help; how far he can turn without lifting a foot
  fallHeight: 0.62, fallTilt: 62, riseTime: 1.15, downTime: 0.45,
};

export interface LegState { phase: 'stand' | 'lift' | 'plant'; hold: number; stride: number; air: boolean }
export type LegCmd = boolean | { lift: number; swing: number; yaw?: number };
export interface BodyCmd {
  /** true = held (the body times the stride itself), or a direct command: lift 0..1, swing -1..1, yaw rad */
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
    this.startLayer();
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
    this.release('L', true); this.release('R', true);
    this.character.reset(this.start.pos, this.start.heading);
    for (const s of SIDES) Object.assign(this.legs[s], { phase: 'stand', hold: 0, stride: 0, air: false });
    Object.assign(this.cmd, { legL: false, legR: false, lean: 0, roll: 0, twist: 0, armL: 1, armR: 1, heading: this.start.heading, reachL: null, reachR: null, assist: 1, tone: 1, sway: [0, 0], rise: false });
    this.mode = 'up'; this.riseK = 1; this.modeT = this.bad = this.shockLeft = this.lean = 0; this.pulls = [0, 0, 0]; this.headingNow = this.planted = this.start.heading; this.settle = 1;
    this.read(); this.startLayer();
  }

  /** Call once per fixed step, before sim.step. */
  update(dt: number): void {
    this.read();
    if (!this.core.behaviours.isRunning('zbHero')) { this.release('L', true); this.release('R', true); this.startLayer(); } // the NaN guard reset him
    this.shockLeft = Math.max(0, this.shockLeft - dt);
    this.lean = approach(this.lean, clamp(this.cmd.lean, -1, 1), dt * 4);
    this.updateMode(dt);
    // planted feet hold the hips: beyond twistFree he must lift a foot to turn further
    const moving = this.legs.L.phase !== 'stand' || this.legs.R.phase !== 'stand';
    if (moving || this.mode !== 'up') this.planted = this.headingNow;
    const wantH = this.planted + (moving ? wrap(this.cmd.heading - this.planted) : clamp(wrap(this.cmd.heading - this.planted), -BODY.twistFree, BODY.twistFree));
    this.headingNow = wrap(this.headingNow + clamp(wrap(wantH - this.headingNow), -dt * 2.6, dt * 2.6));
    this.settle = this.mode === 'up' ? Math.min(1, this.settle + dt / 1.2) : 0;
    this.updateLeg('L', this.cmd.legL, dt); this.updateLeg('R', this.cmd.legR, dt);
    this.updateGrip('L', dt); this.updateGrip('R', dt);
    this.arm('L', this.cmd.reachL); this.arm('R', this.cmd.reachR);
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
    this.onFall(this.pelvis(), this.peakFall);
  }
  private floorY(): number { return Math.min(this.st[14]!, this.st[27]!) - this.soleY; }
  private updateMode(dt: number): void {
    this.modeT += dt;
    const h = this.st[1]! - Math.max(0, Math.min(0.5, this.floorY()));
    if (this.mode === 'up') {
      this.bad = h < this.restY * BODY.fallHeight || this.tilt > BODY.fallTilt * D ? this.bad + dt : 0;
      if (this.bad > 0.08) { this.bad = 0; this.goDown(); }
    } else if (this.mode === 'down') {
      this.riseK = 0;
      if (this.cmd.rise && this.modeT > BODY.downTime) { this.mode = 'rising'; this.modeT = 0; }
    } else {
      this.riseK = Math.min(1, this.modeT / BODY.riseTime);
      if (this.st[1]! > this.restY - 0.09 && this.tilt < 0.3 && this.riseK >= 0.8) { this.mode = 'up'; this.riseK = 1; this.modeT = 0; this.onUp(); }
      else if (this.modeT > BODY.riseTime + 1.5) { this.mode = 'down'; this.modeT = 0; }
    }
  }
  private updateLeg(s: Side, cmd: LegCmd, dt: number): void {
    const held = typeof cmd === 'boolean' ? cmd : cmd.lift > 0.05;
    const l = this.legs[s], foot = this.foot(s), other = this.foot(s === 'L' ? 'R' : 'L');
    if (this.mode !== 'up') { l.phase = 'stand'; l.hold = 0; l.air = false; return; }
    if (foot[1] - this.soleY > Math.max(0, Math.min(other[1] - this.soleY, 0.3)) + 0.035) l.air = true;
    if (held) {
      if (l.phase !== 'lift') { l.phase = 'lift'; l.hold = 0; }
      l.hold += dt; l.stride = typeof cmd === 'boolean' ? Math.min(1, l.hold / BODY.strideTime) : clamp(cmd.swing, 0, 1);
      return;
    }
    if (l.phase === 'lift') { l.phase = 'plant'; l.hold = 0; }
    if (l.phase === 'plant') {
      l.hold += dt;
      const sensor = s === 'L' ? this.core.sensors.footL : this.core.sensors.footR;
      if ((sensor.contact && l.hold > 0.05) || l.hold > 0.6) {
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
    return this.mode === 'up' ? (s === 'L' ? this.cmd.reachL : this.cmd.reachR) : null;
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

  private startLayer(): void {
    const self = this, rig = this.rig;
    this.pose ??= createPose(rig);
    this.core.behaviours.start({ id: 'zbHero', doc: 'player driven body', params: {}, create: () => ({ update: (c: any) => { self.drive(c.out, c.time, c.sensors.states); return 'running'; } }) }, {}, { priority: 0, fadeIn: 0 });
  }
  /** Joint targets and the pelvis help. Runs inside the world step, on the state read by update(). */
  private drive(out: any, time: number, states: Float32Array): void {
    const rig = this.rig, pose = this.pose, B = BODY, c = this.cmd, L = this.legs, up = this.mode === 'up', J = (n: string): number => rig.jointIndex(n);
    const limp = this.mode === 'down' ? 0.14 : 1, tone = c.tone * limp * (this.shocked ? 2.2 : 1), crouch = this.mode === 'rising' ? 1 - this.riseK : 0;
    setPoseIdentity(pose);
    const lifted = SIDES.filter((s) => L[s].phase === 'lift');
    // the standing leg pushes back while the other swings; held too long it gives
    const over = lifted.length === 1 ? clamp((L[lifted[0]!].hold - B.overhold) / 0.8, 0, 1) : 0;
    // loose muscles sway on two slow fixed beats; planted feet let the hips turn over them
    const loose = up ? 1 - clamp(c.assist, 0, 1) + 0.04 : 0, w1 = loose * Math.sin(time * 1.9), w2 = loose * Math.sin(time * 1.17 + 1);
    const turn = up && L.L.phase === 'stand' && L.R.phase === 'stand' ? clamp(wrap(this.headingNow - this.planted), -0.7, 0.7) : 0;
    for (const s of SIDES) {
      const k = s === 'L' ? '_l' : '_r', l = L[s], o = L[s === 'L' ? 'R' : 'L'];
      let hip = 9, knee = 13, ankle = 4;
      if (up && l.phase === 'lift') { hip = 9 + B.liftHip + B.strideHip * l.stride; knee = 13 + B.liftKnee + B.strideKnee * l.stride; ankle = 8; }
      else if (up && l.phase === 'plant') { hip = 9 + (B.liftHip * 0.35 + B.strideHip) * l.stride; knee = 8; ankle = 6; }
      else if (up && o.phase === 'lift') { hip = 9 - B.pushHip * o.stride; knee = 10 + over * 45; ankle = 4 + 8 * o.stride; }
      const direct = s === 'L' ? c.legL : c.legR;
      if (up && typeof direct !== 'boolean' && direct.lift > 0.05) { hip = 9 + B.liftHip * direct.lift + B.strideHip * direct.swing; knee = 13 + B.liftKnee * direct.lift + B.strideKnee * Math.max(0, direct.swing); }
      if (this.mode === 'down') { hip = 45; knee = 75; ankle = 15; } // the legs fold, so a held grip leaves him hanging
      if (crouch) { hip = 9 + 85 * crouch; knee = 13 + 95 * crouch; ankle = 20 * crouch; }
      hip += this.lean * (this.lean > 0 ? 38 : 8) * (up ? 1 : 0);
      setJointAngles(rig, pose, 'hip' + k, { flexion: hip * D, abduction: 3 * D, rotation: (s === 'L' ? turn : -turn) + (typeof direct === 'boolean' ? 0 : direct.yaw ?? 0) });
      setHingeAngle(rig, pose, J('knee' + k), knee * D);
      setJointAngles(rig, pose, 'ankle' + k, { dorsiflexion: ankle * D + w1 * 0.16, inversion: (s === 'L' ? 1 : -1) * w2 * 0.14 });
      const reach = this.aimPoint(s);
      if (reach) {
        const p = this.hand(s), h0 = this.vec(s === 'L' ? 4 : 5); // IK places the hand's centre, we want the palm
        solveArmIK(rig, s === 'L' ? 'left' : 'right', states, [reach[0] - p[0] + h0[0], reach[1] - p[1] + h0[1], reach[2] - p[2] + h0[2]], pose);
        continue;
      }
      setJointAngles(rig, pose, 'shoulder' + k, { flexion: 4 * D, abduction: 6 * D });
      setHingeAngle(rig, pose, J('elbow' + k), 14 * D);
    }
    const sp = this.lean > 0 ? 32 * this.lean : 12 * this.lean;
    setJointAngles(rig, pose, 'lumbar', { flexion: sp * D + w1 * 0.1, lateralBend: c.roll / 2 + w2 * 0.16, rotation: c.twist / 2 }); setJointAngles(rig, pose, 'thoracic', { flexion: sp * D + w1 * 0.1, lateralBend: c.roll / 2 + w2 * 0.16, rotation: c.twist / 2 });
    if (this.shocked) { // a stiff, shaking body: a fixed 11 Hz tremor
      const w = Math.sin(time * 2 * Math.PI * 11) * 9 * D;
      setJointAngles(rig, pose, 'neck', { flexion: -15 * D, lateralBend: w }); setJointAngles(rig, pose, 'thoracic', { flexion: -8 * D, rotation: w });
    }
    out.pose.set(pose); out.poseWeight.fill(1); out.toneWeight.fill(1); out.tone.fill(B.trunkTone * tone);
    for (const k of ['_l', '_r']) {
      for (const n of ['hip', 'knee', 'ankle']) out.tone[J(n + k)] = B.legTone * tone;
      const sd: Side = k === '_l' ? 'L' : 'R', on = this.aimPoint(sd), str = sd === 'L' ? c.armL : c.armR;
      const locked = this.grips[sd]?.joint != null && this.grips[sd]!.body === null && !on; // hanging from the wall: a loose arm
      for (const n of ['clavicle', 'shoulder', 'elbow', 'wrist']) out.tone[J(n + k)] = tone * (on ? B.reachTone * (0.3 + 0.7 * clamp(str, 0, 1)) : locked ? 0.2 : B.armTone);
    }
    if (over && lifted.length) for (const n of ['hip', 'knee']) out.tone[J(n + (lifted[0] === 'L' ? '_r' : '_l'))] *= 1 - 0.6 * over;

    // ---- help at the pelvis
    const sober = clamp(c.assist, 0, 1), strong = Math.max(sober, 0.95);
    // getting up always works; the stage's weakness comes back over the next second
    let a = this.mode === 'up' ? strong + (sober - strong) * this.settle : strong * this.riseK;
    a *= 1 - 0.3 * over;
    if (lifted.length === 2) a *= 0.3; // both feet off the ground: nothing to stand on
    if (a <= 0.001) return;
    const st = this.st, floor = clamp(this.floorY(), 0, 0.4), pel = rig.pelvis;
    const rise = this.mode === 'rising' ? this.riseK : 1, height = floor + 0.2 + (this.restY - 0.2) * rise - 0.10 * Math.max(0, this.lean) - 0.22 * over;
    const h = this.headingNow, fx = Math.sin(h), fz = Math.cos(h);
    const fl = this.vec(1), fr = this.vec(2);
    let wl = 0.5;
    if (up && L.L.phase === 'lift' && L.R.phase !== 'lift') wl = 0.18; else if (up && L.R.phase === 'lift' && L.L.phase !== 'lift') wl = 0.82;
    const ahead = lifted.length === 1 ? B.aheadStep * L[lifted[0]!].stride + 0.10 * over : 0.03;
    const back = -0.14 * this.lean; // hips go back when he bows
    const w = up ? B.wobble * (1 - a) + 0.004 : 0, wf = w * Math.sin(time * 1.9), wr = w * Math.sin(time * 1.17 + 1); // slow, fixed, readable
    const sx = fl[0] * wl + fr[0] * (1 - wl) + fx * (ahead + back) + fx * wf + fz * wr + c.sway[0], sz = fl[2] * wl + fr[2] * (1 - wl) + fz * (ahead + back) + fz * wf - fx * wr + c.sway[1];
    const hk = a * a; // softer than linear: the wobble shows early
    const sp0 = Math.hypot(st[7]!, st[9]!), brake = sp0 > B.cruise ? B.drag * (sp0 - B.cruise) / sp0 : 0;
    const cap = B.holdMax * a + (brake ? 120 : 0), ox = hk * B.holdK * (sx - st[0]!) - a * B.holdD * st[7]! - brake * st[7]!, oz = hk * B.holdK * (sz - st[2]!) - a * B.holdD * st[9]! - brake * st[9]!, on = Math.hypot(ox, oz), oc = on > cap ? cap / on : 1;
    const fy = clamp(a * (9000 * (height - st[1]!) - 900 * st[8]!), 0, a * B.liftForce);
    out.assists.addForce(pel, [ox * oc, fy, oz * oc]);
    // upright, pitched by the lean
    const pitch = (this.lean > 0 ? 24 * this.lean : 10 * this.lean) * D, want: Quat = qmul([0, Math.sin(h / 2), 0, Math.cos(h / 2)], [Math.sin(pitch / 2), 0, 0, Math.cos(pitch / 2)]);
    const upW = qrot(want, [0, 1, 0]), upN = qrot(this.quat(0), [0, 1, 0]);
    const tx = upN[1] * upW[2] - upN[2] * upW[1], tz = upN[0] * upW[1] - upN[1] * upW[0];
    const m = 260 * a, uk = B.uprightK * hk, ud = B.uprightD * a * Math.sqrt(a);
    out.assists.addTorque(pel, [clamp(uk * tx - ud * st[10]!, -m, m), clamp(a * (B.yawK * wrap(h - this.heading) - B.yawD * st[11]!), -70, 70), clamp(uk * tz - ud * st[12]!, -m, m)]);
  }
}
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const createHeroBody = (sim: SimX, pos: Vec3, heading: number): HeroBody => new HeroBody(sim, { pos, heading });
