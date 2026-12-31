/** Headless stage for neighbor tests: real physics and the real hero in a plain copy of the landing. */
import type { ActorId, Ctx, Events, FlatId, Input, Interactable, Module, Vec3 } from '../../src/contract';
import { DOORS, ROOM } from '../../src/layout';
import { createBus } from '../../src/core/bus';
import { createRng } from '../../src/core/rng';
import { createSim } from '../../src/sim';
import { createHero, type HeroX } from '../../src/hero';
import { resetLens, stepLens } from '../../src/camera';
import { blankInput } from '../../src/input';

const DT = 1 / 60;
export async function stage(seed = 1) {
  const sim = await createSim({ seed }), input: Input = blankInput();
  sim.addStatic({ shape: { box: [40, 0.5, 40] }, pos: [0, -0.5, 0], tag: 'floor', friction: 0.9 });
  const wall = (x0: number, x1: number, z0: number, z1: number) => sim.addStatic({ shape: { box: [(x1 - x0) / 2, 1.4, (z1 - z0) / 2] }, pos: [(x0 + x1) / 2, 1.4, (z0 + z1) / 2], tag: 'wall' });
  const T = 0.12, R = ROOM, w = 0.45;
  let x = R.minX; for (const f of ['f11', 'f12'] as FlatId[]) { wall(x, DOORS[f].pos[0] - w, R.minZ - T, R.minZ); x = DOORS[f].pos[0] + w; } wall(x, R.maxX, R.minZ - T, R.minZ);
  wall(R.minX - T, R.minX, R.minZ, 0.6 - w); wall(R.minX - T, R.minX, 0.6 + w, R.maxZ); wall(R.maxX, R.maxX + T, R.minZ, R.maxZ);
  wall(R.minX, 1.25, R.maxZ, R.maxZ + T); wall(2.55, R.maxX, R.maxZ, R.maxZ + T);
  // a gate the hero cannot pass
  sim.addStatic({ shape: { box: [0.65, 0.5, 0.02] }, pos: [1.9, 0.5, R.maxZ + 0.05], tag: 'gate' });
  const leaf = {} as Record<string, number>, open: Record<string, number> = { f11: 0, f12: 0, f13: 0 }, want: Record<string, number> = { f11: 0, f12: 0, f13: 0 }, jam = new Set<string>();
  const things = new Map<string, Interactable>(), power: Record<string, boolean> = { f11: true, f12: false, f13: true, f14: true, f16: true };
  const log: { k: keyof Events; e: any; t: number }[] = [], errors: string[] = [];
  const bus = createBus(() => sim.time, (at, e) => { errors.push(`${at}: ${(e as Error).stack ?? e}`); });
  for (const k of ['npc:event', 'npc:bark', 'npc:mood', 'heat', 'police', 'hero:fall', 'hero:up', 'hero:grab', 'hero:release'] as const) bus.on(k, (e) => log.push({ k, e, t: sim.time }));
  const hero = createHero() as Module & HeroX;
  const world = {
    interactables: things, byBody: (b: number) => [...things.values()].find((i) => i.body === b) ?? null,
    nearest(p: Vec3) { let b: Interactable | null = null, bd = 0; for (const i of things.values()) { const g = i.gripPoint(), d = Math.hypot(g[0] - p[0], g[1] - p[1], g[2] - p[2]) - i.catchRadius; if (d < bd) { bd = d; b = i; } } return b; },
    doorOpen: (f: FlatId) => open[f] ?? 0, setDoor(f: FlatId, o: number) { want[f] = o; }, spawnPoints: {}, waypoints: [],
  };
  const ctx = {
    sim, bus, input, rng: createRng(seed), world, hero, render: null, npc: {},
    circuit: { flatPowered: (f: FlatId) => power[f], lamp: (f: FlatId) => (power[f] ? 1 : 0), volts: () => 0, between: () => 0, step() {} },
    state: { phase: 'play', stage: 0, measures: 0, time: 0, camera: 'third', cut: 'none' },
    settings: { quality: 'low', volume: 0, motion: 'full', flashes: true, truthAlways: true, mouse: 1 },
  } as unknown as Ctx;
  await hero.init(ctx); hero.reset!(); resetLens(ctx);
  for (const f of ['f11', 'f12', 'f13'] as FlatId[]) leaf[f] = sim.addKinematic({ shape: { box: DOORS[f].yaw === 0 ? [w, 1, 0.02] : [0.02, 1, w] }, pos: [DOORS[f].pos[0], 1, DOORS[f].pos[2]], tag: 'door' });
  let mod: Module | null = null;
  const s = {
    sim, ctx, bus, log, errors, input, hero, power, jam, things, maxHero: 0,
    async use(m: Module) { mod = m; ctx.npc = m as any; await m.init(ctx); m.reset?.(); },
    step(sec: number, each?: (t: number) => void | boolean) {
      for (let i = 0; i < Math.round(sec * 60); i++) {
        if (each?.(i * DT) === true) return i * DT;
        ctx.state.time += DT; stepLens(ctx, DT); mod?.fixed!(DT); hero.fixed!(DT);
        for (const f of Object.keys(leaf)) { // leaves slide down into the floor: same blocking, no swing
          open[f] = jam.has(f) ? 0 : open[f]! + Math.max(-DT * 1.6, Math.min(DT * 1.6, want[f]! - open[f]!));
          const p = DOORS[f as FlatId].pos; sim.moveKinematic(leaf[f]!, [p[0], 1 - open[f]! * 2.2, p[2]], [0, 0, 0, 1], DT);
        }
        sim.step(DT);
        s.maxHero = Math.max(s.maxHero, Math.hypot(...hero.body.velocity()));
      }
      return sec;
    },
    cut(f: FlatId, on = false) { power[f] = on; bus.emit('flat:power', { flat: f, on }); },
    thing(id: string, pos: Vec3, owner?: ActorId | FlatId, mass = 1.1): Interactable {
      const b = sim.addDynamic({ shape: { box: [0.07, 0.08, 0.07] }, pos, mass, tag: id });
      const t: Interactable = { id, label: id, body: b, owner, verbs: ['grab', 'throw'], catchRadius: 0.14, gripPoint: () => sim.pos(b) };
      things.set(id, t); return t;
    },
    /** put the hero somewhere, standing */
    place(p: Vec3, heading: number) { hero.body.reset([p[0], 0, p[2]], heading); },
    /** the hero lets go of a thing at speed */
    hurl(id: string, from: Vec3, at: Vec3, speed = 6) {
      const b = things.get(id)!.body, d: Vec3 = [at[0] - from[0], at[1] - from[1], at[2] - from[2]], l = Math.hypot(...d);
      bus.emit('hero:grab', { side: 'R', id }); sim.setPose(b, from); sim.setVel(b, [(d[0] / l) * speed, (d[1] / l) * speed + 4.9 * (l / speed), (d[2] / l) * speed]); bus.emit('hero:release', { side: 'R', id });
    },
    had: (k: keyof Events, f: (e: any) => boolean = () => true) => log.some((l) => l.k === k && f(l.e)),
    dispose() { mod?.dispose?.(); hero.dispose?.(); sim.dispose(); },
  };
  return s;
}
export type Stage = Awaited<ReturnType<typeof stage>>;
