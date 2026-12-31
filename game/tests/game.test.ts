/** Checks on the real modules. Each block switches itself on when the modules it needs are in. */
import { describe, expect, it } from 'vitest';
import { createGame } from '../src/core/game';
import { broken, masher, play } from './bot';

const probe = await createGame({ headless: true });
const missing = probe.stubbed.filter((s) => s !== 'input');
probe.dispose();
const has = (...s: string[]) => s.every((x) => !missing.includes(x as never));

describe.skipIf(!has('sim', 'hero'))('hero', () => {
  it('stands still for 20 s when nobody presses anything', async () => {
    const r = await play(function* (b) { yield* b.wait(20); }, { seconds: 21 });
    expect(r.fault).toBeNull(); expect(r.g.ctx.hero.fallen).toBe(false); expect(r.g.bus.log.some((l) => l.k === 'hero:fall')).toBe(false);
  });
  it('crosses the landing', async () => {
    const r = await play(function* (b) { yield* b.walkTo(-1, 0.3, 0.4, 60); }, { seconds: 65 });
    const p = r.g.ctx.hero.pelvis(); expect(r.fault).toBeNull(); expect(Math.hypot(p[0] + 1, p[2] - 0.3)).toBeLessThan(0.7);
  });
});

describe('mashing', () => {
  it('a minute of random keys breaks nothing', async () => {
    const r = await play((b) => masher(b, 7), { seconds: 60 });
    expect(r.fault).toBeNull();
  });
  it('restart puts everything back', async () => {
    const r = await play((b) => masher(b, 9), { seconds: 10 });
    r.g.actions.restart(); r.bot.letGo(); r.bot.run((function* () {})()); r.g.step();
    expect(broken(r.g)).toBeNull(); expect(r.g.ctx.hero.held('L')).toBeNull(); expect(r.g.ctx.hero.held('R')).toBeNull(); expect(r.g.ctx.state.measures).toBe(0);
  });
});

describe('release', () => { it.skipIf(!process.env.RELEASE)('has no stand-ins', () => expect(missing).toEqual([])); });
