/** Headless stage for hero tests: a floor, a wall at the panel, a few grabbable things and a scripted player. */
import type { Ctx, Input, Interactable, Side, Stage, Vec3 } from '../contract';
import { ROOM } from '../layout';
import { createBus } from '../core/bus';
import { createSim } from '../sim';
import { resetLens, stepLens, project } from '../camera';
import { blankInput } from '../input';
import { createHero, type HeroItem, type HeroX } from './index';

const DT = 1 / 60;
export async function heroRig(stage: Stage = 0, opts: { camera?: 'third' | 'bodycam'; wall?: boolean } = {}) {
  const sim = await createSim({ seed: 1 }), input: Input = blankInput(), things = new Map<string, Interactable>();
  sim.addStatic({ shape: { box: [40, 0.5, 40] }, pos: [0, -0.5, 0], tag: 'floor', friction: 0.9 });
  if (opts.wall !== false) sim.addStatic({ shape: { box: [ROOM.maxX, 1.4, 0.1] }, pos: [0, 1.4, ROOM.minZ - 0.1], tag: 'wall' });
  const hero = createHero() as ReturnType<typeof createHero>, log: { k: string; e: any; t: number }[] = [];
  const bus = createBus(() => sim.time, (w, e) => { throw new Error(`${w}: ${e}`); });
  for (const k of ['hero:step', 'hero:fall', 'hero:up', 'hero:grab', 'hero:release', 'hero:drink', 'hero:tea', 'hero:bow', 'npc:event'] as const) bus.on(k, (e) => log.push({ k, e, t: sim.time }));
  const world = {
    interactables: things,
    nearest(p: Vec3) { let b: Interactable | null = null, bd = 0; for (const i of things.values()) { const g = i.gripPoint(), d = Math.hypot(g[0] - p[0], g[1] - p[1], g[2] - p[2]) - i.catchRadius; if (d < bd) { bd = d; b = i; } } return b; },
    byBody: () => null, doorOpen: () => 0, setDoor() {}, spawnPoints: {}, waypoints: [],
  };
  const ctx = {
    sim, bus, input, rng: () => 0.5, world, hero, render: null, circuit: {}, npc: {},
    state: { phase: 'play', stage, measures: 0, time: 0, camera: opts.camera ?? 'third', cut: 'none' },
    settings: { quality: 'low', volume: 0, motion: 'full', flashes: true, truthAlways: true, mouse: 1 },
  } as unknown as Ctx;
  await hero.init(ctx); hero.reset!(); hero.setStage(stage); resetLens(ctx);
  const rig = {
    sim, ctx, input, hero: hero as HeroX, log, bus,
    step(n = 1, each?: (i: number) => void) { for (let i = 0; i < n; i++) { each?.(i); ctx.state.time += DT; const { handL, handR } = input; stepLens(ctx, DT); hero.fixed!(DT); input.handL = handL; input.handR = handR; /* the core copies the input fresh each step */ sim.step(DT); } },
    /** put the cursor on a world point */
    look(p: Vec3) { const a = project(ctx, p); if (a) { input.aim[0] = Math.max(-1, Math.min(1, a[0])); input.aim[1] = Math.max(-1, Math.min(1, a[1])); } return a; },
    count: (k: string) => log.filter((l) => l.k === k).length,
    /** a dynamic or fixed thing with one grip point at its center */
    thing(id: string, pos: Vec3, o: Partial<HeroItem> & { mass?: number; fixedAt?: boolean } = {}): HeroItem {
      const shape = { box: [0.03, 0.03, 0.03] as Vec3 };
      const b = o.fixedAt ? sim.addStatic({ shape, pos, tag: id }) : sim.addDynamic({ shape, pos, mass: o.mass ?? 0.3, tag: id });
      const t = { id, label: id, body: b, verbs: ['grab'], catchRadius: 0.12, gripPoint: () => sim.pos(b), ...o } as HeroItem;
      things.set(id, t); return t;
    },
    keys(s: Side | null, both = false) { input.legL = s === 'L' || both; input.legR = s === 'R' || both; },
  };
  return rig;
}
export type Rig = Awaited<ReturnType<typeof heroRig>>;

/** Alternate the legs: `hold` seconds up, `gap` seconds between. Stops after `sec`. */
export function rhythm(r: Rig, sec: number, hold: number, gap: number, pattern = 'LR', each?: () => void) {
  const per = Math.round((hold + gap) * 60), h = Math.round(hold * 60);
  r.step(Math.round(sec * 60), (i) => { const s = pattern[Math.floor(i / per) % pattern.length], on = i % per < h; r.keys(on ? (s === 'B' ? null : (s as Side)) : null, on && s === 'B'); each?.(); });
  r.keys(null);
}
