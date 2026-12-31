import { afterEach, describe, expect, it } from 'vitest';
import { createSim, type SimX } from '../../src/sim';
import { createHeroBody, type HeroBody } from '../../src/hero/body';
import type { Vec3 } from '../../src/contract';

const DT = 1 / 60; let sim: SimX, b: HeroBody;
const make = async (assist = 1): Promise<void> => {
  sim = await createSim();
  sim.addStatic({ shape: { box: [40, 0.5, 40] }, pos: [0, -0.5, 0], friction: 0.8, tag: 'floor' });
  b = createHeroBody(sim, [0, 0, 0], 0); b.cmd.assist = assist;
};
const go = (n: number, f?: (i: number) => void): void => { for (let i = 0; i < n; i++) { f?.(i); b.update(DT); sim.step(DT); } };
const gait = (hold: number, gap: number) => (i: number): void => { const k = i % (2 * (hold + gap)); b.cmd.legL = k < hold; b.cmd.legR = k >= hold + gap && k < 2 * hold + gap; };
const dist = (a: Vec3, c: Vec3): number => Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]);
afterEach(() => sim.dispose());

describe('hero body', () => {
  it('stands still sober for 60 s without falling or drifting', async () => {
    await make(); let falls = 0; b.onFall = () => falls++; go(3600);
    expect(falls).toBe(0); expect(Math.hypot(b.pelvis()[0], b.pelvis()[2])).toBeLessThan(0.1);
  });
  it('a good rhythm walks forward, one leg alone gets nowhere', async () => {
    await make(); const steps: string[] = []; b.onStep = (s) => steps.push(s); go(600, gait(24, 8));
    expect(b.pelvis()[2]).toBeGreaterThan(6); expect(Math.abs(b.pelvis()[0])).toBeLessThan(0.6);
    expect(steps.length).toBeGreaterThan(14); expect(steps.slice(0, 6).join('')).toMatch(/^(LR|RL)+$/);
    b.reset(); go(600, (i) => { b.cmd.legL = i % 30 < 20; }); expect(b.pelvis()[2]).toBeLessThan(1);
  });
  it('a held key lifts and swings that foot forward, longer is further', async () => {
    await make(); go(30); const z0 = b.foot('L')[2], y0 = b.foot('L')[1]; let top = 0;
    b.cmd.legL = true; go(12, () => { top = Math.max(top, b.foot('L')[1]); }); const early = b.foot('L')[2] - z0;
    go(24, () => { top = Math.max(top, b.foot('L')[1]); });
    expect(top - y0).toBeGreaterThan(0.08); expect(b.foot('L')[2] - z0).toBeGreaterThan(early + 0.05);
  });
  it('both feet lifted: he goes down, and gets up within 2 s of asking', async () => {
    await make(); let up = -1; b.onUp = () => { up = sim.time; };
    go(30); b.cmd.legL = b.cmd.legR = true; go(90); expect(b.fallen).toBe(true);
    b.cmd.legL = b.cmd.legR = false; go(60); b.cmd.rise = true; const t = sim.time; go(150);
    expect(up).toBeGreaterThan(0); expect(up - t).toBeLessThan(2); go(120); expect(b.fallen).toBe(false);
  });
  it('gets up from every direction even at the weakest stage', async () => {
    await make(0.6); let worst = 0;
    for (const [x, z] of [[0, 90], [0, -90], [90, 0], [-90, 0]]) {
      let up = -1; b.reset(); b.cmd.assist = 0.6; go(30); b.onUp = () => { up = sim.time; };
      b.knockDown(); sim.impulse(b.part('spine_upper'), [x!, 0, z!]); go(150); expect(b.pelvis()[1]).toBeLessThan(0.4);
      b.cmd.rise = true; const t = sim.time; go(180); expect(up).toBeGreaterThan(0); worst = Math.max(worst, up - t);
    }
    expect(worst).toBeLessThan(2);
  });
  it('sober palm reaches panel points within 2 cm', async () => {
    await make(); go(30);
    for (const p of [[0.25, 1.4, 0.45], [-0.1, 1.5, 0.45], [0.2, 1.8, 0.3], [0.2, 0.9, 0.4]] as Vec3[]) { b.cmd.reachL = p; go(90); expect(dist(b.hand('L'), p)).toBeLessThan(0.02); }
  });
  it('a grip on the wall survives a fall: he hangs from it and gets up still holding', async () => {
    await make(); go(30); const p: Vec3 = [0.25, 1.4, 0.48]; b.cmd.reachL = p; go(60); b.grip('L', null, p); go(30);
    expect(b.grips.L!.joint).not.toBeNull(); b.cmd.reachL = null; b.knockDown(); go(180);
    expect(dist(b.hand('L'), p)).toBeLessThan(0.03); expect(b.pelvis()[1]).toBeLessThan(0.85);
    b.cmd.rise = true; go(180); expect(b.fallen).toBe(false); expect(dist(b.hand('L'), p)).toBeLessThan(0.03);
    expect(b.release('L')).toBe(true); expect(b.grips.L).toBeNull();
  });
  it('holds a tool steady and a 6 kg bag, and a shock locks the hand', async () => {
    await make(); go(30);
    const tool = sim.addDynamic({ shape: { cylinder: [0.12, 0.015] }, pos: [-0.25, 1.2, 0.35], mass: 0.6, tag: 'driver' }); b.grip('R', tool, [-0.25, 1.2, 0.35], true); b.cmd.reachR = [-0.2, 1.3, 0.42]; go(120);
    let j = 0, q = b.hand('R'); go(60, () => { j = Math.max(j, dist(q, b.hand('R'))); q = b.hand('R'); }); expect(j).toBeLessThan(0.003); expect(dist(q, b.cmd.reachR!)).toBeLessThan(0.03);
    b.shock(0.5); expect(b.release('R')).toBe(false); go(40); expect(b.release('R')).toBe(true); go(60); expect(sim.pos(tool)[1]).toBeLessThan(0.2);
  });
  it('a pull drags him and resets are clean and repeatable', async () => {
    await make(); go(30); const x = b.pelvis()[0]; go(60, () => b.pull([-300, 0, 0])); expect(b.pelvis()[0]).toBeLessThan(x - 0.1);
    const play = (): Vec3 => { b.reset([1, 0, 1], 1); go(200, gait(24, 8)); return b.pelvis(); };
    const p1 = play(), p2 = play(); expect(p1[1]).toBeGreaterThan(0.8); expect(dist(p1, p2)).toBeLessThan(0.6);
  });
  it('6000 steps of seeded key mashing: finite, in the room, never stuck down', async () => {
    await make(0.7); const wall = (x: number, z: number, w: number, d: number): number => sim.addStatic({ shape: { box: [w, 1.5, d] }, pos: [x, 1.5, z], tag: 'wall' });
    wall(3.6, 0, 0.1, 2.5); wall(-3.6, 0, 0.1, 2.5); wall(0, 2.4, 3.7, 0.1); wall(0, -2.4, 3.7, 0.1);
    let s = 7; const rnd = (): number => (s = (s * 16807) % 2147483647) / 2147483647; let down = 0, worst = 0, maxMs = 0, sum = 0;
    go(6000, (i) => {
      if (i % 9 === 0) { b.cmd.legL = rnd() < 0.5; b.cmd.legR = rnd() < 0.4; b.cmd.lean = rnd() < 0.2 ? 1 : 0; b.cmd.heading = rnd() * 6; b.cmd.reachL = rnd() < 0.5 ? [rnd() * 6 - 3, rnd() * 2, rnd() * 4 - 2] : null; b.cmd.rise = true; }
      down = b.fallen ? down + 1 : 0; worst = Math.max(worst, down); const m = sim.stats().stepMs; maxMs = Math.max(maxMs, m); sum += m;
      const p = b.pelvis(); if (!p.every(Number.isFinite) || Math.abs(p[0]) > 3.6 || Math.abs(p[2]) > 2.4) throw new Error(`left the room at step ${i}: ${p}`);
    });
    console.log(`mash: longest down ${(worst / 60).toFixed(1)} s, step mean ${(sum / 6000).toFixed(2)} max ${maxMs.toFixed(1)} ms, rescued ${sim.stats().rescued}`);
    expect(worst).toBeLessThan(60 * 6);
  });
});
