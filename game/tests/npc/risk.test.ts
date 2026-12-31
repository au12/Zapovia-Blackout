/** The stated risk: an animated body weighs infinitely much to the solver. It must never launch the hero. */
import { expect, it } from 'vitest';
import type { Vec3 } from '../../src/contract';
import { NpcBody, type Keep } from '../../src/npc/body';
import type { Gesture } from '../../src/npc/types';
import { stage } from './rig';

const keepOff = (s: Awaited<ReturnType<typeof stage>>): Keep[] => [s.hero.pelvis(), s.hero.head(), s.hero.body.foot('L'), s.hero.body.foot('R')].map((pos, i) => ({ pos, r: i ? 0.45 : 0.6, soft: i === 0 }));
async function run(o: { from: Vec3; speed?: number; safe?: boolean; gesture?: Gesture; sec?: number; before?: (s: any, n: NpcBody) => void; each?: (t: number, s: any, n: NpcBody) => void }) {
  const s = await stage(3); s.hero.body.reset([0, 0, 0], Math.PI);
  const n = new NpcBody(s.sim, 'valya', o.from, 0, 5);
  s.step(1, () => n.step(1 / 60, [])); s.maxHero = 0; o.before?.(s, n);
  let gap = 9;
  s.step(o.sec ?? 6, (t) => { if (o.gesture) n.gesture(o.gesture); o.each?.(t, s, n); n.move(o.speed ?? 1.2, n.yaw(s.hero.pelvis())); n.step(1 / 60, o.safe === false ? [] : keepOff(s)); gap = Math.min(gap, n.far(s.hero.pelvis())); });
  const r = { hero: +s.maxHero.toFixed(2), gap: +gap.toFixed(2), fallen: s.hero.fallen, npc: n.mode, err: s.errors };
  s.dispose(); return r;
}

it('measures what happens with and without the guard', async () => {
  const raw = await run({ from: [0, 0, 2], safe: false }), ok = await run({ from: [0, 0, 2] }), side = await run({ from: [-2, 0, 0.4] });
  const reach = await run({ from: [0, 0, 1.6], gesture: 'reach' }), shove = await run({ from: [0, 0, 1.6], gesture: 'shove' }), wag = await run({ from: [0, 0, 1.6], gesture: 'wag' });
  const lying = await run({ from: [0, 0, 2.2], before: (s) => { s.hero.body.knockDown(); s.step(2); s.maxHero = 0; } });
  const rising = await run({ from: [0, 0, 0.85], speed: 0, sec: 10, each: (t, _s, n) => { if (t === 0) n.knock([0, 0, -1], 90); } });
  const walked = await run({ from: [0, 0, 1.4], speed: 0, sec: 8, each: (t, s) => { if (t < 4) s.hero.pull([0, 0, 260]); } });
  console.log(JSON.stringify({ raw, ok, side, reach, shove, wag, lying, rising, walked }, null, 0).replace(/\},/g, '},\n'));
  for (const r of [ok, side, reach, shove, wag, lying]) { expect(r.hero).toBeLessThan(2.2); expect(r.err).toEqual([]); }
  for (const r of [ok, side, wag]) expect(r.fallen).toBe(false);
  expect(rising.hero).toBeLessThan(3.5); expect(walked.hero).toBeLessThan(3);
}, 120000);
