/** A hard, square shove with the hand sits a neighbor down, angry; a soft one only moves her. */
import { expect, it } from 'vitest';
import { createNpc } from '../../src/npc';
import { stage } from './rig';
it('hard shoves floor about two in three, soft ones nobody', async () => {
  const s = await stage(31), n = createNpc(); await s.use(n); const w = n.town; let hard = 0, soft = 0; const N = 8; s.step(1.2);
  for (const [speed, count] of [[2.1, () => hard++], [1, () => soft++]] as const) for (let k = 0; k < N; k++) {
    const m = w.mind('valya')!; s.place([0, 0, 0.62], Math.PI); m.body.reset([0, 0, 0], 0); m.task = null; m.path = null; m.fear = 0; m.sulkUntil = 0; m.grudge.hero = 0; m.beat = null; s.step(0.7); const was = m.falls; s.input.handR = true;
    const id = s.hero.handBody('R'), c = m.body.chest; s.sim.setPose(id, [c[0], c[1], c[2] + 0.32]); for (let i = 0; i < 14; i++) { s.sim.setVel(id, [0, 0, -speed]); s.step(1 / 60); } s.input.handR = false; s.step(2.2); if (m.falls > was) count();
  }
  console.log('hard', hard, 'soft', soft, 'of', N); expect(hard).toBeGreaterThanOrEqual(3); expect(soft).toBe(0); expect(s.had('npc:bark', (e) => e.npc === 'valya' && e.trigger === 'shoved' && e.anger > 0.3)).toBe(true); expect(s.maxHero).toBeLessThan(4); expect(s.errors).toEqual([]); s.dispose();
}, 200000);
