/** The whole game, headless, with every real module: win by keys and cursor, lose to the officer, start again and again. One game for the file: each new sim keeps WASM memory. */
import { afterAll, describe, expect, it } from 'vitest';
import type { Events } from '../../src/contract';
import type { CircuitX } from '../../src/circuit';
import type { NpcX } from '../../src/npc';
import { createGame } from '../../src/core/game';
import { Bot, broken, masher, type Script } from '../bot';
import { shift } from '../world/shift';

const bot = new Bot({ jitter: 0, aim: 0 }, 1), g = await createGame({ headless: true, seed: 1, input: bot }), c = g.ctx, npc = c.npc as NpcX, circuit = c.circuit as CircuitX;
bot.ctx = c;
const police: string[] = []; let result: Events['result'] | null = null;
g.bus.on('police', (e) => police.push(e.state)); g.bus.on('result', (e) => { result = e; });
const begin = (s: Script) => { bot.letGo(); bot.run(s); police.length = 0; result = null; g.actions.restart(); };
const run = (sec: number, until: () => boolean = () => false) => { for (let i = 0; i < sec * 60 && !until(); i++) { g.step(); const e = broken(g); if (e) throw new Error(e); } };
const idle = function* (): Script {};
afterAll(() => g.dispose());

describe('the whole game', () => {
  it('is won with keys and cursor, neighbors and all', () => {
    begin(shift(bot)); run(400, () => c.state.phase === 'tribunal');
    expect(result?.won, bot.note).toBe(true); expect(result!.blackouts).toBeGreaterThan(0);
  }, 240000);
  it('one main trip is one blackout and brings no police', () => {
    begin(idle()); run(2); circuit.setSwitch('main', false); run(3);
    expect(circuit.flatPowered('f11')).toBe(false); expect(npc.heat()).toBeLessThan(4);
    run(60); expect(police).toEqual([]); expect(npc.heat()).toBeLessThan(4); expect(c.state.phase).toBe('play');
    npc.town.summon(); run(90, () => c.state.phase === 'tribunal');
    expect(result).toMatchObject({ won: false, blackouts: 1 });
  }, 240000);
  it('the officer climbs up, takes hold, and three seconds later it is over', () => {
    begin(idle()); run(2); npc.town.summon(); run(90, () => c.state.phase === 'tribunal');
    expect(police).toEqual(expect.arrayContaining(['coming', 'arrived', 'holding'])); expect(result?.won).toBe(false);
  }, 240000);
  it('starts again five times from any mess, and grows by nothing', () => {
    const count = () => ({ things: c.world.interactables.size, ...bodies() }), bodies = () => { let n = 0; for (let i = 0; i < 4000; i++) if (c.sim.has(i)) n++; return { bodies: n }; };
    begin(idle()); run(1); const first = count();
    for (let i = 0; i < 5; i++) {
      begin(masher(bot, 30 + i)); run(15); begin(idle()); run(1);
      expect(count()).toEqual(first); expect(c.state).toMatchObject({ phase: 'play', stage: 0, measures: 0 }); expect(npc.heat()).toBe(0); expect(circuit.switchState('main')).toBe('on'); expect(circuit.flatPowered('f12')).toBe(false);
    }
    expect(g.errors).toEqual([]);
  }, 240000);
});
