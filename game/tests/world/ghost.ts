/** Two steady hands on real physics: tests the level without the hero's balance. */
import type { BodyId, Side, Vec3 } from '../../src/contract';
import { createGame } from '../../src/core/game';
import type { CircuitX } from '../../src/circuit';
import type { WorldX } from '../../src/world';
import type { SimX } from '../../src/sim';
import type { HeroItem } from '../../src/hero';

type Ghost = Awaited<ReturnType<typeof make>>;
let one: Ghost | null = null;
/** One world for all tests, restarted each time: a restart must leave nothing behind, and WASM memory is small. */
export async function ghost(): Promise<Ghost> {
  if (!one) return (one = await make());
  one.reset(); return one;
}
async function make(opts: { seed?: number } = {}) {
  const g = await createGame({ headless: true, stubs: ['hero', 'npc', 'comedy'], strict: true, seed: opts.seed ?? 1 }), { ctx } = g, sim = ctx.sim as SimX, world = ctx.world as WorldX, circuit = ctx.circuit as CircuitX;
  const hand: Record<Side, { body: BodyId; at: Vec3; joint: number; item: HeroItem | null }> = { L: null!, R: null! };
  for (const s of ['L', 'R'] as Side[]) hand[s] = { body: sim.addKinematic({ shape: { sphere: 0.01 }, pos: [s === 'L' ? -8 : 8, 3, -8], tag: 'ghost' }), at: [0, 1.2, -1.2], joint: 0, item: null };
  const log: { k: string; e: any; t: number }[] = [];
  for (const k of ['terminal:connect', 'terminal:disconnect', 'section:open', 'section:refused', 'flat:power', 'breaker', 'tape', 'spark', 'prop:break', 'prop:use', 'hero:shock', 'game:phase'] as const) ctx.bus.on(k, (e) => log.push({ k, e, t: ctx.state.time }));
  const park = (s: Side) => sim.setPose(hand[s].body, [s === 'L' ? -8 : 8, 3, -8]);
  /** a kinematic body keeps its speed until told otherwise */
  const still = () => { for (const s of ['L', 'R'] as Side[]) sim.setVel(hand[s].body, [0, 0, 0]); };
  const drop = (s: Side) => { const h = hand[s]; if (!h.item) return; const it = h.item; h.item = null; sim.breakJoint(h.joint); it.onRelease?.('hero', s, [0, 0, 0]); park(s); };
  Object.assign(ctx.hero, { fixed() {}, held: (s: Side) => hand[s].item?.id ?? null, hand: (s: Side) => [...hand[s].at], release: drop, reset() { drop('L'); drop('R'); } });
  g.actions.start();
  const r = {
    g, ctx, sim, world, circuit, log, drop,
    had: (k: string, f: (e: any) => boolean = () => true) => log.some((l) => l.k === k && f(l.e)),
    reset() { drop('L'); drop('R'); for (const s of ['L', 'R'] as Side[]) { hand[s].at = [0, 1.2, -1.2]; park(s); } g.actions.restart(); log.length = 0; },
    run(sec: number) { still(); for (let i = 0; i < Math.round(sec * 60); i++) g.step(); },
    held: (s: Side) => hand[s].item?.id ?? null,
    grab(s: Side, id: string) {
      const it = world.interactables.get(id) as HeroItem | undefined; if (!it) throw new Error(`no "${id}"`); if (!it.verbs.includes('grab')) throw new Error(`"${id}" cannot be grabbed`);
      drop(s); hand[s].at = it.gripPoint(); sim.setPose(hand[s].body, hand[s].at); hand[s].joint = it.tool ? sim.fixedJoint(it.body, hand[s].body, hand[s].at) : sim.pointJoint(it.body, hand[s].body, hand[s].at); hand[s].item = it; it.onGrab?.('hero', s); r.run(0.05);
    },
    /** move a hand at walking pace */
    move(s: Side, to: Vec3, speed = 1) {
      const h = hand[s]; const p = h.at, d = Math.hypot(to[0] - p[0], to[1] - p[1], to[2] - p[2]), n = Math.max(1, Math.ceil((d / speed) * 60)), from: Vec3 = [...p];
      for (let i = 1; i <= n; i++) { h.at = [0, 1, 2].map((k) => from[k]! + ((to[k]! - from[k]!) * i) / n) as Vec3; if (h.item) sim.moveKinematic(h.body, h.at, [0, 0, 0, 1], 1 / 60); g.step(); }
      still();
    },
    drink(n: number) { for (let i = 0; i < n; i++) ctx.bus.emit('hero:drink', { total: ctx.state.measures + 1 }); },
    /** open the cover with the measures it needs */
    open(id: string) { r.grab('L', id); r.run(1.6); },
    flats() { r.drink(1); r.open('door-handle'); r.drink(1); r.open('cover-flats'); },
    at: (id: string): Vec3 => world.interactables.get(id)!.gripPoint(),
    /** carry something to a target, a hand's width off */
    bring(s: Side, id: string, to: string, off: Vec3 = [0, 0, 0.05]) { r.grab(s, id); const t = r.at(to); r.move(s, [t[0] + off[0], t[1] + off[1], t[2] + 0.25]); r.move(s, [t[0] + off[0], t[1] + off[1], t[2] + off[2]]); r.run(0.9); },
    lever(id: string, on: boolean) { for (let i = 0; i < 120 && !world.interactables.get(id)?.verbs.includes('grab'); i++) r.run(1 / 60); /* a lever just thrown rests 1.5 s */ r.grab('L', id); const p = r.at(id); r.move('L', [p[0], p[1] + (on ? 0.14 : -0.14), p[2]], 0.4); r.run(0.3); drop('L'); r.run(0.3); },
    main() { r.drink(2); r.open('cover-main'); r.lever('lever-main', false); r.lever('lever-main', true); },
  };
  return r;
}
