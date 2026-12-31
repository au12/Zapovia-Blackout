import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../src/contract';
import { createGame } from '../src/core/game';
import { aimRay, project } from '../src/core/lens';
import { createStepper, DT } from '../src/core/loop';
import { createRules, WIN_HOLD } from '../src/rules';
import { masher, play } from './bot';

const ALL = ['sim', 'hero', 'world', 'circuit', 'npc', 'comedy'] as const;
const gray = { stubs: [...ALL], strict: true };

describe('loop', () => {
  it('runs the same number of steps at any frame rate', () => {
    for (const hz of [30, 60, 144]) { let n = 0; const s = createStepper(() => n++); for (let i = 0; i < hz * 2; i++) s.advance(1 / hz); expect(Math.abs(n - 120)).toBeLessThanOrEqual(1); }
  });
  it('slows down instead of spiraling after a long stall', () => { let n = 0; createStepper(() => n++).advance(9); expect(n).toBeLessThanOrEqual(4); });
});

describe('lens', () => {
  it('project undoes aimRay in both cameras', async () => {
    const g = await createGame({ headless: true, ...gray }); g.actions.start();
    for (const mode of ['third', 'bodycam'] as const) for (const a of [[0, 0], [0.7, -0.4], [-0.95, 0.9]] as [number, number][]) {
      const r = aimRay(g.ctx, a, mode), p = r.origin.map((v, i) => v + r.dir[i] * 2) as Vec3, b = project(g.ctx, p, mode)!;
      expect(b[0]).toBeCloseTo(a[0], 5); expect(b[1]).toBeCloseTo(a[1], 5);
    }
  });
  it('the hero starts in view, head to feet', async () => {
    const g = await createGame({ headless: true, ...gray }); g.actions.start();
    const p = g.ctx.hero.pelvis();
    for (const y of [0, 1.85]) { const a = project(g.ctx, [p[0], y, p[2]])!; expect(Math.abs(a[1])).toBeLessThan(0.95); expect(Math.abs(a[0])).toBeLessThan(0.6); }
  });
});

describe('rules', () => {
  const make = async () => { const g = await createGame({ headless: true, ...gray }); g.actions.start(); return g; };
  const run = (g: Awaited<ReturnType<typeof make>>, sec: number) => { for (let i = 0; i < sec / DT; i++) g.step(); };
  it('passes after ten steady seconds of light, and not before', async () => {
    const g = await make(); let on = true; g.ctx.circuit.flatPowered = (f) => f === 'f12' && on;
    run(g, WIN_HOLD - 1); on = false; run(g, 0.1); on = true; run(g, WIN_HOLD - 1); expect(g.ctx.state.phase).toBe('play');
    run(g, 1.2); expect(g.ctx.state.phase).toBe('won');
    let won = false; g.bus.on('result', (r) => { won = r.won; }); run(g, 5); expect(won).toBe(true); expect(g.ctx.state.phase).toBe('tribunal');
  });
  it('fails only when the officer holds on for three seconds', async () => {
    const g = await make();
    g.bus.emit('police', { state: 'arrived' }); run(g, 5); expect(g.ctx.state.phase).toBe('play');
    g.bus.emit('police', { state: 'holding' }); run(g, 2); g.bus.emit('police', { state: 'released' }); run(g, 2); expect(g.ctx.state.phase).toBe('play');
    g.bus.emit('police', { state: 'holding' }); run(g, 3.1); expect(g.ctx.state.phase).toBe('lost');
  });
  it('drink raises the stage up to 3, tea lowers it by one, restart clears it', async () => {
    const g = await make();
    for (let i = 1; i <= 4; i++) g.bus.emit('hero:drink', { total: i });
    expect(g.ctx.state).toMatchObject({ stage: 3, measures: 4 });
    g.bus.emit('hero:tea', {}); expect(g.ctx.state).toMatchObject({ stage: 2, measures: 4 });
    g.actions.restart(); expect(g.ctx.state).toMatchObject({ stage: 0, measures: 0, time: 0, phase: 'play' });
  });
  it('is a module', () => expect(createRules().name).toBe('rules'));
});

describe('gray-box game', () => {
  it('the bot can walk and turn with keys and cursor only', async () => {
    const r = await play(function* (b) { yield* b.walkTo(-2, 0); yield* b.walkTo(2, -1); }, { game: gray, seconds: 60 });
    expect(r.fault).toBeNull(); expect(r.bot.done).toBe(true); expect(r.g.ctx.hero.pelvis()[0]).toBeGreaterThan(1.6);
  });
  it('gives the same run for the same seed', async () => {
    const go = () => play((b) => masher(b, 3), { game: gray, seconds: 20 }).then((r) => JSON.stringify([r.g.ctx.hero.pelvis(), r.g.ctx.hero.hand('L')]));
    expect(await go()).toBe(await go());
  });
  it('the report names the part that failed and holds no address', async () => {
    const g = await createGame({ headless: true, stubs: [...ALL] }); g.actions.start();
    const old = console.error; console.error = () => {};
    g.ctx.circuit.step = () => {}; (g.modules.find((m) => m.name === 'circuit') as any).fixed = () => { throw new Error('fuse at https://someone.example.com/a/b.js'); };
    g.step(); console.error = old;
    const t = g.actions.report(); expect(t).toContain('came from circuit.fixed'); expect(t).not.toContain('someone.example');
  });
});
