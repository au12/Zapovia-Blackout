/** The Sim facade over ragdom's Jolt world. One instance owns one world; dispose() frees all of its WASM memory. */
import { HUMANOID, RagdomSim } from 'ragdom';
import type * as THREE from 'three';
import type { BodyId, BodyOpts, Contact, Hit, Quat, Sim, Vec3 } from '../contract';
import { HERO_START, STEPS } from '../layout';
import { axisAngle, localDistance, qconj, qmul, qrot, thinness, toRagdomShape, volume, type Shape } from './shapes';

export const FIXED_DT = 1 / 60;
/** Props share the hero's collision group, so a held prop can ignore the hand that holds it. */
const HERO_GROUP = 0;
/** Gennady is rounder than ragdom's mannequin: belly, seat and thighs as thick as his overalls, so his arms stay outside them. */
const GIRTH: Record<string, any> = {
  pelvis: { halfExtents: [0.165, 0.085, 0.115] }, spine_lower: { halfExtents: [0.15, 0.09, 0.125] }, spine_upper: { halfExtents: [0.145, 0.11, 0.11] },
  thigh_l: { radius: 0.08 }, thigh_r: { radius: 0.08 },
};
const HERO = { ...HUMANOID, parts: HUMANOID.parts.map((p: any) => GIRTH[p.name] ? { ...p, shape: { ...p.shape, ...GIRTH[p.name] } } : p) } as typeof HUMANOID;
/** Loose things are put back when they leave this box (metres). Wider than the room: vestibules and stairs. */
export const BOUNDS = { min: [-6, -4, -6] as Vec3, max: [6, 6, 6] as Vec3 };
const MAX_PROP_SPEED = 14;
const HIT_SPEED = 0.35;
/** an animated neighbor weighs infinitely much to the solver: what his feet hit leaves no faster than a kick */
const KICK_SPEED = 2.2;
/** solver velocity iterations per substep (ragdom's default is 40) */
const ITERATIONS = 20;

export interface SimOptions {
  seed?: number; heroPos?: Vec3; heroHeading?: number;
  /** 'high' doubles the substep boost around impacts. Default 'normal'. */
  quality?: 'high' | 'normal' | 'low';
}
export interface SimStats { bodies: number; joints: number; characters: number; stepMs: number; substeps: number; rescued: number }

/** Extras beyond the contract. ctx.sim is always a SimX. */
export interface SimX extends Sim {
  /** the hero's ragdom character, spawned first so that he owns collision group 0 */
  readonly heroCharacter: any;
  /** name a character: its parts then carry tags such as 'valya:hand_l' */
  nameCharacter(character: any, name: string): void;
  characterName(id: BodyId): string | null;
  /** exact position of the frame between two steps for character skins */
  sample(alpha: number): void;
  /** bodies touching this one after the last step */
  touching(id: BodyId): BodyId[];
  /** no relative motion at all, for a tool held firmly */
  fixedJoint(a: BodyId, b: BodyId | null, worldPoint: Vec3): number;
  /** hinge angle now, and a spring motor on it (stiffness 0 = off) */
  hingeAngle(joint: number): number;
  hingeMotor(joint: number, angle: number, stiffness: number, damping: number, maxTorque: number): void;
  jointAlive(joint: number): boolean;
  onJointBreak(cb: (joint: number) => void): () => void;
  /** true: animated arms of neighbors pass through the hero (while he is down) */
  handsOff(on: boolean): void;
  /** switch collision between two bodies of the hero's group (props and hero parts) */
  collide(a: BodyId, b: BodyId, on: boolean): void;
  force(id: BodyId, f: Vec3, at?: Vec3): void;
  torque(id: BodyId, t: Vec3): void;
  angVel(id: BodyId): Vec3;
  mass(id: BodyId): number;
  wake(id: BodyId): void;
  onRescue(cb: (id: BodyId) => void): () => void;
  stats(): SimStats;
}

interface Rec { id: BodyId; tag: string; shape: Shape; motion: 'static' | 'dynamic' | 'kinematic'; mass: number; radius: number; homeP: Vec3; homeR: Quat; slot: number }
interface JointRec { kind: 'native' | 'distance'; handle: number; a: BodyId; b: BodyId | null; restRel?: Quat; axis?: Vec3; dist?: any; maxForce: number; over: number }

const finite = (v: ArrayLike<number>, o: number, n: number): boolean => { for (let i = 0; i < n; i++) if (!Number.isFinite(v[o + i])) return false; return true; };

export async function createSim(o: SimOptions = {}): Promise<SimX> {
  const q = o.quality ?? 'normal';
  const quality = q === 'high' ? {}
    : q === 'low' ? { enabled: false }
    : { impulseSubsteps: 4, impulseFrames: 8, severeSubsteps: 6, severeFrames: 4, fastSubsteps: 3, fastFrames: 2 };
  const ragdom = await RagdomSim.create({ seed: o.seed ?? 1, world: { quality } });
  const world: any = ragdom.world, backend: any = world.backend;
  backend.setVelocityIterations?.(ITERATIONS);
  const hero = ragdom.spawn({ definition: HERO, position: o.heroPos ?? HERO_START, heading: o.heroHeading ?? Math.PI, balance: false, injury: false, falls: 'old' });

  const recs = new Map<BodyId, Rec>();
  const joints = new Map<number, JointRec>();
  const names = new Map<any, string>([[hero.core, 'hero']]);
  const contactCbs = new Set<(c: Contact) => void>(), breakCbs = new Set<(j: number) => void>(), rescueCbs = new Set<(b: BodyId) => void>();
  let nextJoint = 1, disposed = false, rescued = 0, stepMs = 0;

  // An animated neighbor's arm is as strong as a crane to the solver: helping hands under a fallen man carried him to the
  // ceiling. While he is down such arms pass through him; the pull of the helper is a force, not a contact.
  const heroParts = new Set<number>(hero.core.bodies as Int32Array), arms = new Map<number, boolean>(), J = backend.J;
  let handsOff = false;
  const isArm = (id: number): boolean => { let a = arms.get(id); if (a === undefined) { const w = world.partOf(id); arms.set(id, a = !!w && /^(hand|forearm|upperarm)/.test(w.character.rig.partNames[w.part])); } return a; };
  backend.ensureListener();
  const validate = backend.listener.OnContactValidate;
  backend.listener.OnContactValidate = (p1: number, p2: number, o3: number, r4: number): number => {
    if (handsOff) {
      const a = backend.ptrToHandle.get(p1), b = backend.ptrToHandle.get(p2);
      if (a !== undefined && b !== undefined && heroParts.has(a) !== heroParts.has(b)) { const o5 = heroParts.has(a) ? b : a; if (backend.bodies[o5].motion === 'kinematic' && isArm(o5)) return J.ValidateResult_RejectAllContactsForThisBodyPair; }
    }
    return validate(p1, p2, o3, r4);
  };

  // moving bodies are read once per step into flat arrays
  let ids = new Int32Array(0), prev = new Float32Array(0), curr = new Float32Array(0), moving: Rec[] = [], dirty = false;
  const s13 = new Float32Array(13), one = new Int32Array(1);
  const state = (id: BodyId): Float32Array => { one[0] = id; backend.readStates(one, s13); return s13; };

  const rebuild = (): void => {
    const oldPrev = prev, oldCurr = curr;
    const list = [...recs.values()].filter((r) => r.motion !== 'static');
    const p = new Float32Array(list.length * 13), c = new Float32Array(list.length * 13), n = new Int32Array(list.length);
    list.forEach((r, i) => {
      n[i] = r.id;
      if (r.slot >= 0) { p.set(oldPrev.subarray(r.slot * 13, r.slot * 13 + 13), i * 13); c.set(oldCurr.subarray(r.slot * 13, r.slot * 13 + 13), i * 13); }
      else { const s = state(r.id); p.set(s, i * 13); c.set(s, i * 13); }
      r.slot = i;
    });
    prev = p; curr = c; ids = n; moving = list; dirty = false;
  };
  const snap = (r: Rec): void => {
    if (r.slot < 0) return;
    const s = state(r.id);
    prev.set(s, r.slot * 13); curr.set(s, r.slot * 13);
  };

  const add = (b: BodyOpts, motion: Rec['motion']): BodyId => {
    const mass = b.mass ?? Math.max(0.05, volume(b.shape) * 600), thin = thinness(b.shape);
    const id: BodyId = backend.createBody({
      name: b.tag, motion, layer: motion === 'static' ? 'world' : 'prop', shape: toRagdomShape(b.shape),
      position: b.pos, rotation: b.rot ?? [0, 0, 0, 1], mass, friction: b.friction ?? 0.7, restitution: b.restitution ?? (motion === 'dynamic' && mass > 0.1 ? (mass < 1.5 ? 0.22 : 0.08) : 0),
      // wire links (0.1 kg or less) swing out in a few seconds instead of half a minute
      linearDamping: motion === 'dynamic' && mass <= 0.1 ? 0.9 : 0.05, angularDamping: motion === 'dynamic' ? (mass <= 0.1 ? 1.5 : 'sphere' in b.shape || 'cylinder' in b.shape ? 0.12 : 0.25) : 0.05, // round things roll
      ...(motion === 'dynamic' ? { group: HERO_GROUP, reportContacts: true, ccd: b.ccd ?? thin < 0.09 } : {}),
    });
    const s = b.shape;
    const radius = 'box' in s ? Math.hypot(...s.box) : 'sphere' in s ? s.sphere : 'capsule' in s ? s.capsule[0] + s.capsule[1] : Math.hypot(...s.cylinder);
    recs.set(id, { id, tag: b.tag, shape: s, motion, mass: motion === 'dynamic' ? mass : 0, radius, homeP: [...b.pos], homeR: [...(b.rot ?? [0, 0, 0, 1])] as Quat, slot: -1 });
    if (motion !== 'static') dirty = true;
    return id;
  };

  const tag = (id: BodyId): string => {
    const r = recs.get(id);
    if (r) return r.tag;
    const c = world.partOf(id);
    return c ? `${names.get(c.character) ?? 'npc'}:${c.character.rig.partNames[c.part]}` : '';
  };
  const setPose = (id: BodyId, pos: Vec3, rot?: Quat): void => {
    if (!finite(pos, 0, 3) || (rot && !finite(rot, 0, 4))) return;
    let r4 = rot;
    if (!r4) { const s = state(id); r4 = [s[3]!, s[4]!, s[5]!, s[6]!]; }
    backend.setBodyPose(id, pos, r4);
    const r = recs.get(id);
    if (r) snap(r);
  };
  const setVel = (id: BodyId, lin: Vec3, ang: Vec3 = [0, 0, 0]): void => { if (finite(lin, 0, 3) && finite(ang, 0, 3)) { backend.setBodyVelocity(id, lin, ang); backend.wake(id); } };

  const addJoint = (a: BodyId, b: BodyId | null, desc: any, extra: Partial<JointRec> = {}): number => {
    const handle: number = backend.createJoint({ name: 'j', parent: b ?? -1, child: a, ...desc });
    joints.set(nextJoint, { kind: 'native', handle, a, b, maxForce: Infinity, over: 0, ...extra });
    wake(a, b);
    return nextJoint++;
  };
  const wake = (a: BodyId, b: BodyId | null): void => { for (const x of [a, b]) if (x !== null && !(recs.get(x)?.motion === 'static')) backend.wake(x); };
  const dropJoint = (id: number, native: boolean): void => {
    const j = joints.get(id);
    if (!j) return;
    joints.delete(id);
    if (!native) return;
    if (j.kind === 'distance') { backend.ps.RemoveConstraint(j.dist); }
    else backend.removeJoint(j.handle);
    wake(j.a, j.b);
  };
  const lam = new Float32Array(6);
  const jointForce = (id: number): number => {
    const j = joints.get(id);
    if (!j) return 0;
    if (j.kind === 'distance') return Math.abs(j.dist.GetTotalLambdaPosition()) * 60 * (backend.lastSubsteps || 1);
    one[0] = j.handle; backend.readJointReactions(one, lam);
    return Math.hypot(lam[0]!, lam[1]!, lam[2]!) * 60;
  };

  const rescue = (r: Rec): void => {
    backend.setBodyPose(r.id, r.homeP, r.homeR); backend.setBodyVelocity(r.id, [0, 0, 0], [0, 0, 0]);
    snap(r); rescued++;
    for (const f of rescueCbs) f(r.id);
  };

  /** props: NaN, out of bounds, too fast */
  const guard = (): void => {
    for (let i = 0; i < moving.length; i++) {
      const r = moving[i]!, k = i * 13;
      if (r.motion !== 'dynamic') continue;
      if (!finite(curr, k, 13) || curr[k]! < BOUNDS.min[0] || curr[k]! > BOUNDS.max[0] || curr[k + 1]! < BOUNDS.min[1] || curr[k + 1]! > BOUNDS.max[1] || curr[k + 2]! < BOUNDS.min[2] || curr[k + 2]! > BOUNDS.max[2]) { rescue(r); continue; }
      // squeezed through the floor by somebody's shoe: back on top of it, at rest
      if (curr[k + 1]! < -0.05 && curr[k + 2]! < STEPS.z - 0.05) {
        const p: Vec3 = [Math.max(-3.3, Math.min(3.3, curr[k]!)), thinness(r.shape) + 0.02, Math.max(-2.1, Math.min(2.1, curr[k + 2]!))];
        backend.setBodyPose(r.id, p, r.homeR); backend.setBodyVelocity(r.id, [0, 0, 0], [0, 0, 0]); snap(r); continue;
      }
      const v = Math.hypot(curr[k + 7]!, curr[k + 8]!, curr[k + 9]!);
      if (v > MAX_PROP_SPEED) { const f = MAX_PROP_SPEED / v; backend.setBodyVelocity(r.id, [curr[k + 7]! * f, curr[k + 8]! * f, curr[k + 9]! * f], [curr[k + 10]!, curr[k + 11]!, curr[k + 12]!]); }
    }
  };
  const kicks = (): void => {
    const c = backend.contacts;
    for (let i = 0; i < c.count; i++) for (const [x, y] of [[c.bodyA[i]!, c.bodyB[i]!], [c.bodyB[i]!, c.bodyA[i]!]] as const) {
      const r = recs.get(x);
      if (r?.motion !== 'dynamic' || r.slot < 0 || r.mass <= 0.1) continue;
      const w = world.partOf(y);
      if (!w || w.character === hero.core) continue;
      const k = r.slot * 13, v = Math.hypot(curr[k + 7]!, curr[k + 8]!, curr[k + 9]!);
      if (v > KICK_SPEED) { const f = KICK_SPEED / v; backend.setBodyVelocity(x, [curr[k + 7]! * f, curr[k + 8]! * f, curr[k + 9]! * f], [curr[k + 10]! * f, curr[k + 11]! * f, curr[k + 12]! * f]); }
    }
  };
  /** characters: a broken body starts again where it last was whole */
  const lastGood = new Map<any, Vec3>();
  const guardCharacters = (): void => {
    for (const c of ragdom.characters as readonly any[]) {
      const b = c.poseCurr as Float32Array;
      let ok = finite(b, 0, b.length);
      for (let i = 0; ok && i < b.length; i += 7) if (Math.abs(b[i]!) > 40 || Math.abs(b[i + 1]!) > 40 || Math.abs(b[i + 2]!) > 40) ok = false;
      if (ok) { lastGood.set(c, [b[0]!, 0, b[2]!]); continue; }
      const p = lastGood.get(c) ?? [0, 0, 0];
      rescued++;
      c.reset([p[0], 0, p[2]], 0);
      for (const f of rescueCbs) f(c.core.bodies[0]);
    }
  };

  const invMass = (id: BodyId): number => { const m = sim.mass(id); return m > 0 ? 1 / m : 0; };
  /** a gap after the step is either a hit that already sprang back, or two things that have not met yet and still close at full speed */
  const bounced = (i: number, v: number): boolean => {
    const c = backend.contacts, k = i * 9, a = velOf(c.bodyA[i]!), b = velOf(c.bodyB[i]!);
    return Math.abs((a[0] - b[0]) * c.data[k + 3]! + (a[1] - b[1]) * c.data[k + 4]! + (a[2] - b[2]) * c.data[k + 5]!) < v * 0.85;
  };
  const velOf = (id: BodyId): Vec3 => { if (recs.get(id)?.motion === 'static') return [0, 0, 0]; const s = state(id); return [s[7]!, s[8]!, s[9]!]; };
  const emitContacts = (): void => {
    if (!contactCbs.size) return;
    // Jolt's WASM build reports no solved contact impulses (always 0), so: closing speed x reduced mass of the pair
    const c = backend.contacts, best = new Map<number, { i: number; j: number }>();
    for (let i = 0; i < c.count; i++) {
      const v = c.closingSpeed[i]!;
      if (v < HIT_SPEED || c.separation[i]! > 0.004 && !bounced(i, v)) continue;
      const A = c.bodyA[i]!, B = c.bodyB[i]!, ia = invMass(A), ib = invMass(B);
      if (ia + ib === 0) continue;
      const j = v / (ia + ib), key = A * 4096 + B, e = best.get(key);
      if (!e || j > e.j) best.set(key, { i, j });
    }
    if (!best.size) return;
    const out: Contact[] = [];
    for (const { i, j } of best.values()) {
      const a = c.bodyA[i]!, b = c.bodyB[i]!, ca = world.partOf(a), cb = world.partOf(b);
      if (ca && cb && ca.character === cb.character) continue;
      const k = i * 9;
      out.push({ a, b, tagA: tag(a), tagB: tag(b), point: [c.data[k]!, c.data[k + 1]!, c.data[k + 2]!], impulse: j });
    }
    // copied first: a listener may add or remove bodies
    for (const e of out) for (const f of [...contactCbs]) f(e);
  };

  const wrapStep = (dt: number): void => {
    if (disposed) return;
    if (Math.abs(dt - FIXED_DT) > 1e-4) throw new Error('sim.step: only 1/60 s steps');
    const t0 = performance.now();
    if (dirty) rebuild();
    ragdom.step();
    prev.set(curr);
    if (ids.length) backend.readStates(ids, curr);
    guard(); kicks(); guardCharacters();
    for (const [id, j] of [...joints]) {
      if (j.maxForce === Infinity) continue;
      j.over = jointForce(id) > j.maxForce ? j.over + 1 : 0;
      if (j.over >= 2) { dropJoint(id, true); for (const f of [...breakCbs]) f(id); }
    }
    emitContacts();
    stepMs = performance.now() - t0;
  };

  const rayHit = { body: -1, userData: 0, distance: 0, point: [0, 0, 0], normal: [0, 0, 0] };
  const ignored = (t: string, list: string[]): boolean => list.some((x) => t === x || t.startsWith(x + ':'));

  const sim: SimX = {
    ragdom, heroCharacter: hero,
    get time() { return ragdom.time; },
    addStatic: (b) => add(b, 'static'), addDynamic: (b) => add(b, 'dynamic'), addKinematic: (b) => add(b, 'kinematic'),
    moveKinematic(id, pos, rot, dt) { if (finite(pos, 0, 3) && finite(rot, 0, 4)) backend.moveKinematic(id, pos, rot, dt); },
    remove(id) {
      if (!recs.has(id)) return;
      for (const [k, j] of [...joints]) if (j.a === id || j.b === id) dropJoint(k, true);
      recs.delete(id); backend.removeBody(id); dirty = true;
    },
    has: (id) => recs.has(id) || world.partOf(id) !== null,
    tag,
    pos(id) { const s = state(id); return [s[0]!, s[1]!, s[2]!]; },
    rot(id) { const s = state(id); return [s[3]!, s[4]!, s[5]!, s[6]!]; },
    vel(id) { const s = state(id); return [s[7]!, s[8]!, s[9]!]; },
    angVel(id) { const s = state(id); return [s[10]!, s[11]!, s[12]!]; },
    setPose, setVel,
    impulse(id, j, at) { if (finite(j, 0, 3)) backend.applyImpulse(id, j, at); },
    force(id, f, at) { if (finite(f, 0, 3)) { backend.wake(id); backend.addForce(id, f, at); } },
    torque(id, t) { if (finite(t, 0, 3)) { backend.wake(id); backend.addTorque(id, t); } },
    mass: (id) => { const r = recs.get(id); if (r) return r.mass; const c = world.partOf(id); return c ? c.character.rig.def.parts[c.part].mass : 0; },
    wake: (id) => backend.wake(id),
    renderPose(id, alpha, p: THREE.Vector3, qOut: THREE.Quaternion) {
      const r = recs.get(id), slot = r?.slot ?? -1;
      if (slot < 0 || r!.motion === 'static') {
        const c = r ? null : world.partOf(id), ch = c && ragdom.characterOf(c.character);
        if (ch) { // same clock as the skins
          const A = ch.posePrev, B = ch.poseCurr, k = c.part * 7;
          lerpPose(A, B, k, alpha, p, qOut); return;
        }
        const s = state(id); p.set(s[0]!, s[1]!, s[2]!); qOut.set(s[3]!, s[4]!, s[5]!, s[6]!); return;
      }
      lerpPose(prev, curr, slot * 13, alpha, p, qOut);
    },
    pointJoint: (a, b, w) => addJoint(a, b, { type: 'point', anchor: w }),
    fixedJoint: (a, b, w) => addJoint(a, b, { type: 'fixed', anchor: w }),
    hinge(a, b, w, axis, limits = [-Math.PI, Math.PI], friction = 0) {
      const ra = sim.rot(a), rb: Quat = b === null ? [0, 0, 0, 1] : sim.rot(b), l = Math.hypot(...axis), ax: Vec3 = [axis[0] / l, axis[1] / l, axis[2] / l];
      const id = addJoint(a, b, { type: 'hinge', anchor: w, axis: ax, range: limits }, { restRel: qmul(qconj(rb), ra), axis: qrot(qconj(rb), ax) });
      if (friction) backend.setJointFriction(joints.get(id)!.handle, friction);
      return id;
    },
    hingeAngle(id) {
      const j = joints.get(id);
      if (!j?.axis) return 0;
      const rb: Quat = j.b === null ? [0, 0, 0, 1] : sim.rot(j.b), d = qmul(qmul(qconj(rb), sim.rot(j.a)), qconj(j.restRel!));
      const t = 2 * Math.atan2(d[0] * j.axis[0] + d[1] * j.axis[1] + d[2] * j.axis[2], d[3]);
      return Math.atan2(Math.sin(t), Math.cos(t));
    },
    hingeMotor(id, angle, k, c, max) {
      const j = joints.get(id);
      if (!j?.axis) return;
      one[0] = j.handle;
      backend.setJointTargets(one, Float32Array.from(qmul(axisAngle(j.axis, angle), j.restRel!)));
      backend.setJointDrives(one, Float32Array.of(k, c, max));
    },
    distanceJoint(a, b, pa, pb, max, maxForce = Infinity) {
      const J = backend.J, s = new J.DistanceConstraintSettings(), v1 = new J.RVec3(...pb), v2 = new J.RVec3(...pa);
      s.mSpace = J.EConstraintSpace_WorldSpace; s.mPoint1 = v1; s.mPoint2 = v2; s.mMinDistance = 0; s.mMaxDistance = max;
      const b1 = b === null ? backend.jolt.sGetFixedToWorldBody() : backend.bodies[b].body;
      const c = J.castObject(s.Create(b1, backend.bodies[a].body), J.DistanceConstraint);
      J.destroy(s); J.destroy(v1); J.destroy(v2);
      backend.ps.AddConstraint(c);
      joints.set(nextJoint, { kind: 'distance', handle: -1, a, b, dist: c, maxForce, over: 0 });
      wake(a, b);
      return nextJoint++;
    },
    breakJoint: (id) => dropJoint(id, true),
    jointAlive: (id) => joints.has(id),
    jointForce,
    handsOff(on) { handsOff = on; },
    raycast(from, dir, max, ignoreTags = []) {
      const l = Math.hypot(...dir);
      if (!(l > 0) || !finite(from, 0, 3)) return null;
      const d: Vec3 = [dir[0] / l, dir[1] / l, dir[2] / l];
      const heroOnly = ignoreTags.includes('hero');
      let at = 0;
      // step on through ignored bodies: a ray that starts inside a solid reports it again at distance 0
      for (let n = 0; n < 96 && at < max; n++) {
        const o3: Vec3 = [from[0] + d[0] * at, from[1] + d[1] * at, from[2] + d[2] * at];
        if (!backend.raycast(o3, d, max - at, null, rayHit)) return null;
        const t = tag(rayHit.body);
        if (!((heroOnly && t.startsWith('hero:')) || ignored(t, ignoreTags))) return { body: rayHit.body, tag: t, point: [...rayHit.point] as Vec3, normal: [...rayHit.normal] as Vec3, dist: at + rayHit.distance };
        at += rayHit.distance + 0.03;
      }
      return null;
    },
    overlapSphere(c, r) {
      const out: BodyId[] = [];
      for (const e of recs.values()) {
        const s = state(e.id), dx = c[0] - s[0]!, dy = c[1] - s[1]!, dz = c[2] - s[2]!;
        if (dx * dx + dy * dy + dz * dz > (r + e.radius) ** 2) continue;
        const l = qrot([-s[3]!, -s[4]!, -s[5]!, s[6]!], [dx, dy, dz]);
        if (localDistance(e.shape, l[0], l[1], l[2]) <= r) out.push(e.id);
      }
      for (const ch of ragdom.characters as readonly any[]) for (const id of ch.core.bodies as Int32Array) {
        const s = state(id); // body parts are small: treat them as 6 cm balls
        if (Math.hypot(c[0] - s[0]!, c[1] - s[1]!, c[2] - s[2]!) <= r + 0.06) out.push(id);
      }
      return out;
    },
    touching(id) {
      const c = backend.contacts, out = new Set<BodyId>();
      for (let i = 0; i < c.count; i++) if (!c.separation || c.separation[i]! < 0.004) { if (c.bodyA[i] === id) out.add(c.bodyB[i]!); else if (c.bodyB[i] === id) out.add(c.bodyA[i]!); }
      return [...out];
    },
    collide(a, b, on) { try { backend.setPairCollision(a, b, on); } catch { /* different groups always collide */ } },
    onContact(cb) { contactCbs.add(cb); return () => contactCbs.delete(cb); },
    onJointBreak(cb) { breakCbs.add(cb); return () => breakCbs.delete(cb); },
    onRescue(cb) { rescueCbs.add(cb); return () => rescueCbs.delete(cb); },
    nameCharacter(c, name) { names.set(c.core ?? c, name); },
    characterName(id) { const c = world.partOf(id); return c ? names.get(c.character) ?? 'npc' : null; },
    sample(alpha) { for (const c of ragdom.characters as readonly any[]) c.sample(alpha); },
    stats: () => ({ bodies: recs.size, joints: joints.size, characters: ragdom.characters.length, stepMs, substeps: backend.lastSubsteps, rescued }),
    step: wrapStep,
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const id of [...joints.keys()]) if (joints.get(id)!.kind === 'distance') dropJoint(id, true);
      joints.clear(); recs.clear(); contactCbs.clear(); breakCbs.clear(); rescueCbs.clear();
      ragdom.dispose();
    },
  };
  return sim;
}

function lerpPose(A: Float32Array, B: Float32Array, k: number, t: number, p: THREE.Vector3, q: THREE.Quaternion): void {
  p.set(A[k]! + (B[k]! - A[k]!) * t, A[k + 1]! + (B[k + 1]! - A[k + 1]!) * t, A[k + 2]! + (B[k + 2]! - A[k + 2]!) * t);
  const s = A[k + 3]! * B[k + 3]! + A[k + 4]! * B[k + 4]! + A[k + 5]! * B[k + 5]! + A[k + 6]! * B[k + 6]! < 0 ? -1 : 1;
  const m = (i: number): number => A[k + i]! + (s * B[k + i]! - A[k + i]!) * t;
  q.set(m(3), m(4), m(5), m(6)).normalize();
}
