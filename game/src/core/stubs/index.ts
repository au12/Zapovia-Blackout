/** Light stand-ins, so every module can be worked on before the others exist. `stub: true` marks them. */
import type { BodyId, BodyOpts, CircuitApi, Ctx, Hero, Hit, Input, Interactable, Module, NpcApi, Quat, RenderApi, Side, Sim, Vec3, WorldApi } from '../../contract';
import { HERO_START, ROOM } from '../../layout';
import { aimRay, lookYaw } from '../lens';

export const STUB = { stub: true } as const;
export const isStub = (m: unknown) => !!(m as { stub?: boolean } | null)?.stub;

/** Bodies that keep their pose. No gravity, no collisions. */
export function stubSim(): Sim {
  let n = 0, time = 0;
  const b = new Map<BodyId, { o: BodyOpts; p: Vec3; q: Quat; v: Vec3 }>();
  const add = (o: BodyOpts) => { b.set(++n, { o, p: [...o.pos], q: o.rot ? [...o.rot] : [0, 0, 0, 1], v: [0, 0, 0] }); return n; };
  const half = (o: BodyOpts): Vec3 => {
    const s = o.shape;
    if ('box' in s) return s.box;
    if ('sphere' in s) return [s.sphere, s.sphere, s.sphere];
    const [h, r] = 'capsule' in s ? [s.capsule[0] + s.capsule[1], s.capsule[1]] : s.cylinder;
    return [r, h, r];
  };
  const s = {
    ...STUB, ragdom: null,
    get time() { return time; },
    addStatic: add, addDynamic: add, addKinematic: add,
    moveKinematic: (id: BodyId, p: Vec3, q: Quat) => s.setPose(id, p, q),
    remove: (id: BodyId) => { b.delete(id); }, has: (id: BodyId) => b.has(id), tag: (id: BodyId) => b.get(id)?.o.tag ?? '',
    pos: (id: BodyId): Vec3 => [...b.get(id)!.p], rot: (id: BodyId): Quat => [...b.get(id)!.q], vel: (id: BodyId): Vec3 => [...b.get(id)!.v],
    setPose: (id: BodyId, p: Vec3, q?: Quat) => { const x = b.get(id); if (x) { x.p = [...p]; if (q) x.q = [...q]; } },
    setVel: () => {}, impulse: () => {},
    renderPose: (id: BodyId, _a: number, p: any, q: any) => { const x = b.get(id); if (x) { p.fromArray(x.p); q.fromArray(x.q); } },
    pointJoint: () => ++n, hinge: () => ++n, distanceJoint: () => ++n, breakJoint: () => {}, jointForce: () => 0,
    raycast(from: Vec3, dir: Vec3, max: number, ignore: string[] = []): Hit | null {
      let best: Hit | null = null;
      for (const [id, x] of b) {
        if (ignore.includes(x.o.tag)) continue;
        const h = half(x.o); let t0 = 0, t1 = best ? best.dist : max, ax = -1;
        for (let i = 0; i < 3 && t0 <= t1; i++) {
          const inv = 1 / (dir[i] || 1e-9), a = (x.p[i] - h[i] - from[i]) * inv, c = (x.p[i] + h[i] - from[i]) * inv;
          if (Math.min(a, c) > t0) { t0 = Math.min(a, c); ax = i; }
          t1 = Math.min(t1, Math.max(a, c));
        }
        if (t0 <= t1 && ax >= 0) {
          const nn: Vec3 = [0, 0, 0]; nn[ax] = -Math.sign(dir[ax]);
          best = { body: id, tag: x.o.tag, dist: t0, normal: nn, point: [from[0] + dir[0] * t0, from[1] + dir[1] * t0, from[2] + dir[2] * t0] };
        }
      }
      return best;
    },
    overlapSphere: (c: Vec3, r: number) => [...b].filter(([, x]) => Math.hypot(x.p[0] - c[0], x.p[1] - c[1], x.p[2] - c[2]) < r + Math.max(...half(x.o))).map(([id]) => id),
    onContact: () => () => {}, step: (dt: number) => { time += dt; }, dispose: () => b.clear(),
  };
  return s as unknown as Sim;
}

export function stubInput(): Module & Input {
  return { ...STUB, name: 'input', init() {}, legL: false, legR: false, bow: false, lean: false, handL: false, handR: false, aim: [0, 0], toggleCamera: false, pause: false, restart: false };
}

/** A gliding hero: each released leg moves him, each released hand grips what it touches. */
export function stubHero(): Module & Hero {
  let c: Ctx, p: Vec3 = [...HERO_START], yaw = Math.PI, hold = { L: 0, R: 0 }, was = { L: false, R: false }, press = { L: 0, R: 0 };
  const hand: Record<Side, Vec3> = { L: [0, 0, 0], R: [0, 0, 0] }, got: Record<Side, Interactable | null> = { L: null, R: null };
  const body: Record<Side, BodyId> = { L: 0, R: 0 };
  const rest = (s: Side): Vec3 => { const k = s === 'L' ? 1 : -1; return [p[0] + Math.cos(yaw) * 0.25 * k, 0.85, p[2] - Math.sin(yaw) * 0.25 * k]; };
  const drop = (s: Side) => { const g = got[s]; if (!g) return; got[s] = null; g.onRelease?.('hero', s, [0, 0, 0]); c.bus.emit('hero:release', { side: s, id: g.id }); };
  return {
    ...STUB, name: 'hero', character: null, fallen: false,
    get heading() { return yaw; },
    init(ctx) { c = ctx; for (const s of ['L', 'R'] as Side[]) body[s] = c.sim.addKinematic({ shape: { sphere: 0.05 }, pos: rest(s), tag: 'hero-hand' }); },
    reset() { drop('L'); drop('R'); p = [...HERO_START]; yaw = Math.PI; hold = { L: 0, R: 0 }; was = { L: false, R: false }; },
    fixed(dt) {
      let d = lookYaw(c) - yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); yaw += Math.max(-dt * 2.5, Math.min(dt * 2.5, d));
      for (const s of ['L', 'R'] as Side[]) {
        const leg = s === 'L' ? c.input.legL : c.input.legR;
        if (leg) hold[s] = Math.min(0.6, hold[s] + dt);
        else if (hold[s]) {
          const len = hold[s] * 0.9; hold[s] = 0;
          p = [Math.max(ROOM.minX + 0.3, Math.min(ROOM.maxX - 0.3, p[0] + Math.sin(yaw) * len)), 0, Math.max(ROOM.minZ + 0.4, Math.min(ROOM.maxZ - 0.3, p[2] + Math.cos(yaw) * len))];
          c.bus.emit('hero:step', { side: s, pos: [...p], speed: len });
        }
        const on = s === 'L' ? c.input.handL : c.input.handR;
        if (on) {
          press[s] += dt;
          const r = aimRay(c), sh: Vec3 = [rest(s)[0], 1.4, rest(s)[2]], hit = c.sim.raycast(r.origin, r.dir, 8, ['hero-hand', 'wall', 'hero']);
          const t = hit ? hit.dist : (sh[0] - r.origin[0]) * r.dir[0] + (sh[1] - r.origin[1]) * r.dir[1] + (sh[2] - r.origin[2]) * r.dir[2] + 0.4;
          const w = r.dir.map((v, i) => r.origin[i] + v * t - sh[i]) as Vec3, l = Math.hypot(...w), k = Math.min(1, 0.75 / (l || 1));
          hand[s] = [sh[0] + w[0] * k, sh[1] + w[1] * k, sh[2] + w[2] * k];
        } else {
          if (was[s]) {
            if (press[s] < 0.18 && got[s]) drop(s);
            else if (!got[s]) { const i = c.world.nearest(hand[s], 0.1); if (i && i.verbs.includes('grab')) { got[s] = i; i.onGrab?.('hero', s); c.bus.emit('hero:grab', { side: s, id: i.id }); } }
          }
          press[s] = 0; if (!got[s]?.fixed) hand[s] = rest(s);
        }
        was[s] = on;
        c.sim.setPose(body[s], hand[s]);
        const g = got[s];
        if (g) { if (!g.fixed) c.sim.setPose(g.body, hand[s]); g.onHeld?.('hero', s, dt); }
      }
    },
    pelvis: () => [p[0], 0.95, p[2]], head: () => [p[0], 1.7, p[2]],
    chest: () => ({ pos: [p[0], 1.3, p[2]], rot: [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)] }),
    hand: (s) => [...hand[s]], handBody: (s) => body[s], held: (s) => got[s]?.id ?? null,
    release: drop, shock() {}, setStage() {}, pull() {},
  } as Module & Hero;
}

export function stubWorld(): Module & WorldApi {
  const interactables = new Map<string, Interactable>(), doors: Record<string, number> = {};
  let c: Ctx;
  return {
    ...STUB, name: 'world', interactables,
    init(ctx) { c = ctx; c.sim.addStatic({ shape: { box: [6, 0.1, 6] }, pos: [0, -0.1, 0], tag: 'floor' }); },
    nearest(p, extra = 0) {
      let best: Interactable | null = null, bd = Infinity;
      for (const i of interactables.values()) { const g = i.gripPoint(), d = Math.hypot(g[0] - p[0], g[1] - p[1], g[2] - p[2]) - i.catchRadius - extra; if (d < 0 && d < bd) { bd = d; best = i; } }
      return best;
    },
    byBody: (b) => [...interactables.values()].find((i) => i.body === b) ?? null,
    doorOpen: (f) => doors[f] ?? 0, setDoor: (f, o) => { doors[f] = o; }, spawnPoints: {}, waypoints: [],
  } as Module & WorldApi;
}

export function stubCircuit(): Module & CircuitApi {
  return { ...STUB, name: 'circuit', init() {}, volts: () => 0, between: () => 0, flatPowered: (f) => f !== 'f12', lamp: (f) => (f === 'f12' ? 0 : 1), step() {} } as Module & CircuitApi;
}
export function stubNpc(): Module & NpcApi { return { ...STUB, name: 'npc', init() {}, list: () => [], heat: () => 0 } as Module & NpcApi; }
export function stubModule(name: string): Module { return { ...STUB, name, init() {} } as Module; }
export type StubRender = Module & RenderApi;
