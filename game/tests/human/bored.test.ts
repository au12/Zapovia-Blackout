import { expect, it } from 'vitest';
import { bored } from '../../src/comedy/bored';
import { lastInput } from '../../src/input/activity';
import { Player } from './player';

it('a resting pointer on a thing and a swaying hero: he gets bored, and one key ends it', async () => {
  const p = await new Player('average', 'trackpad', 1).open(); p.begin(2, [1.6, -0.6, 1.6]);
  p.look(() => p.c.world.interactables.get('bottle')!.gripPoint()); p.step(180); p.look(null); p.step(20);
  const aim = [...p.c.input.aim], at = lastInput(p.c)!; let moved = 0, began = 0;
  p.step(40 * 60, () => { moved = Math.max(moved, Math.hypot(p.c.input.aim[0] - aim[0]!, p.c.input.aim[1] - aim[1]!)); if (bored(p.c)) began = p.c.sim.time; return !!began; });
  expect(p.keys.cursor!.on).toBe('bottle'); expect(moved).toBeGreaterThan(0.004); // the case that hid the fault
  expect(began - at).toBeGreaterThan(24); expect(began - at).toBeLessThan(35);
  p.press('legL', true); p.step(1); expect(bored(p.c)).toBeNull(); p.g.dispose();
});
