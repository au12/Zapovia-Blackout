/** Mishearing begins with the first measure. Sober he hears every word as it was said, however angry the landing is. */
import { expect, it } from 'vitest';
import type { Events } from '../../src/contract';
import { createGame } from '../../src/core/game';
import type { NpcX } from '../../src/npc';

it('sober, no line is misheard; after one measure some are', async () => {
  const g = await createGame({ headless: true, seed: 6 }), c = g.ctx, n = c.npc as NpcX, said: Events['subtitle'][] = [];
  c.bus.on('subtitle', (e) => said.push(e)); g.actions.start();
  // every trigger anybody uses, anger and the officer's visit included
  const T = ['scold', 'blackout', 'shoved', 'fell', 'theft', 'spark', 'curious', 'giveback', 'broke', 'relight', 'gossip', 'doshove', 'order', 'hold', 'shield', 'haul', 'film', 'bell'], W = ['valya', 'tikhon', 'olga', 'officer'] as const;
  const round = (sec: number) => { for (let i = 0; i < sec * 60; i++) { if (i % 90 === 0) c.bus.emit('npc:bark', { npc: W[(i / 90) % 4]!, trigger: T[(i / 90) % T.length]!, anger: 0.8, pos: [0, 1.5, 0] }); g.step(); } };
  n.town.heat(100, 'test'); round(60); const sober = said.filter((e) => e.who !== 'hero'); expect(c.state.stage).toBe(0); expect(sober.length).toBeGreaterThan(8); expect(sober.filter((e) => e.heard)).toEqual([]);
  g.actions.restart(); said.length = 0; c.bus.emit('hero:drink', { total: 1 }); g.step(); expect(c.state.stage).toBe(1); round(40); expect(said.some((e) => e.heard)).toBe(true); expect(said.every((e) => !!e.truth)).toBe(true);
  g.dispose();
}, 200000);
