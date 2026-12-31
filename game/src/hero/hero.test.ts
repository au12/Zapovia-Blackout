import { Gait } from './gait';
import { afterEach, describe, expect, it } from 'vitest';
import type { Side, Stage, Vec3 } from '../contract';
import * as Cam from '../camera';
import { InputState } from '../input';
import { heroRig, rhythm, type Rig } from './rig';
import { HandSpring } from './hands';
import { TUNE } from './tuning';

let rig: Rig | null = null;
const make = async (...a: Parameters<typeof heroRig>) => (rig = await heroRig(...a));
afterEach(() => { rig?.sim.dispose(); rig = null; });
const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const STAGES: Stage[] = [0, 1, 2, 3];
/** walk north for `sec`; how far, and falls */
async function walk(stage: Stage, sec: number, hold: number, gap: number, pattern = 'LR') {
  const r = await make(stage, { wall: false }); r.step(30);
  const z = r.hero.pelvis()[2];
  rhythm(r, sec, hold, gap, pattern, () => r.look([0.6, 1, r.hero.pelvis()[2] - 3]));
  return { far: z - r.hero.pelvis()[2], falls: r.count('hero:fall'), r };
}

describe('walking', () => {
  it('good rhythm walks him sober without a fall', async () => { const w = await walk(0, 7, 0.5, 0.35); expect(w.far).toBeGreaterThan(2.7); expect(w.falls).toBe(0); });
  it('stepping on the beat walks at stage 3', async () => { const w = await walk(3, 9, 0.7, 0.9); expect(w.far).toBeGreaterThan(1.8); expect(w.falls).toBe(0); });
  it('drunk, any patient tempo works, and even rushing seldom brings him down', async () => {
    const calm = await walk(2, 15, 0.5, 0.35); expect(calm.falls).toBeLessThan(2); calm.r.sim.dispose(); rig = null;
    const rush = await walk(2, 15, 0.45, -0.1 + 0.1); expect(rush.falls).toBeLessThan(3);
  });
  it('at stage 3 a good rhythm off the beat still gets him somewhere', async () => { const w = await walk(3, 15, 0.5, 0.35); expect(w.falls).toBeLessThan(3); expect(w.far).toBeGreaterThan(1.5); });
  it('both legs at once never throws him sober', async () => { const w = await walk(3, 10, 0.5, 0.2, 'B'); expect(w.falls).toBeLessThan(3); w.r.sim.dispose(); rig = null; expect((await walk(0, 8, 0.5, 0.2, 'B')).falls).toBe(0); });
  it('mashing: sober he copes, blind drunk he goes down', async () => { const a = await walk(0, 8, 0.08, 0.05); expect(a.falls).toBe(0); a.r.sim.dispose(); rig = null; const b = await walk(3, 10, 0.08, 0.05); expect(b.falls).toBeGreaterThan(0); });
  it('sober, any human tempo walks him: quick taps, slow holds, overlapping keys, the same leg twice', async () => {
    for (const [hold, gap, pattern] of [[0.1, 0.2, 'LR'], [0.15, 0.6, 'LR'], [1.4, 0.2, 'LR'], [0.4, 0.1, 'LLRR']] as const) { const w = await walk(0, 9, hold, gap, pattern); expect(w.falls, `${hold}/${gap}`).toBe(0); expect(w.far, `${hold}/${gap}`).toBeGreaterThan(1.2); w.r.sim.dispose(); rig = null; }
  });
  it('standing still never topples, at any stage', async () => {
    for (const s of STAGES) { const r = await make(s); r.step(1200); expect(r.count('hero:fall')).toBe(0); r.sim.dispose(); rig = null; }
  });
  it('turns around in a few steps, and only a little without them', async () => {
    const r = await make(0, { wall: false });
    r.input.aim = [0, -1]; r.step(120);
    expect(Math.abs(Math.abs(r.hero.heading) - Math.PI)).toBeLessThan(0.75);
    rhythm(r, 2.4, 0.45, 0.3, 'LR', () => { r.input.aim = [0, -1]; });
    expect(Math.abs(r.hero.heading)).toBeLessThan(0.6);
  });
});

describe('getting up', () => {
  it.each(STAGES)('is up within 2 s of the first key at stage %i', async (s) => {
    const r = await make(s, { wall: false }); r.step(60); r.hero.body.knockDown(); r.step(120);
    expect(r.hero.fallen).toBe(true);
    const t = r.sim.time;
    r.keys('L'); r.step(8); r.keys(null); r.step(6); r.keys('R'); r.step(8); r.keys(null); r.step(150);
    const up = r.log.find((l) => l.k === 'hero:up');
    expect(up!.t - t).toBeLessThan(2.05);
  });
  it('one leg only, or one key held down, gets him up too', async () => {
    const r = await make(3, { wall: false }); r.step(60); r.hero.body.knockDown(); r.step(60);
    for (let i = 0; i < 2; i++) { r.keys('L'); r.step(8); r.keys(null); r.step(8); }
    r.step(150); expect(r.hero.fallen).toBe(false);
    r.hero.body.knockDown(); r.step(60); r.keys('R'); r.step(60); r.keys(null); r.step(150); expect(r.hero.fallen).toBe(false);
  });
  it('at full wobble he teeters: hands off the keys saves him, carrying on does not', () => {
    const legs = { L: { phase: 'stand' as const, hold: 0 }, R: { phase: 'stand' as const, hold: 0 } }, go = (keys: boolean) => { const g = new Gait(); g.add(1.05, 'test'); let fell = false; for (let i = 0; i < 180; i++) fell ||= g.step({ L: keys, R: false }, legs, 3, 0, false, 1 / 60); return fell; };
    expect(go(false)).toBe(false); expect(go(true)).toBe(false); // one slow step is no crime
    const g = new Gait(); let fell = false; for (let i = 0; i < 120; i++) { g.add(0.1, 'mashing'); fell ||= g.step({ L: i % 8 < 4, R: i % 8 >= 4 }, legs, 3, 0, false, 1 / 60); } expect(fell).toBe(true);
  });
});

describe('hands', () => {
  async function atPanel(stage: Stage, side: Side, camera: 'third' | 'bodycam') {
    const r = await make(stage, { camera }), at: Vec3 = [side === 'L' ? -0.2 : 0.2, 1.4, -2.16];
    r.hero.body.reset([0, 0, -1.65], Math.PI); Cam.resetLens(r.ctx);
    r.thing('handle', at, { fixedAt: true });
    r.step(60, () => r.look(at));
    const key = side === 'L' ? 'handL' : 'handR';
    r.input[key] = true; r.step(30, () => r.look(at));
    for (let i = 0; i < 90 && !r.hero.target(side)?.ready; i++) r.step(1, () => r.look(at)); // let go when it lights up, as a player would
    const ready = r.hero.target(side)?.ready || r.hero.held(side) === 'handle'; // the hand may already have closed by itself
    r.input[key] = false; r.step(45);
    return { r, ready, key } as const;
  }
  for (const camera of ['third', 'bodycam'] as const) it.each(STAGES)(`reaches and grips at 1.4 m in ${camera}, stage %i`, async (s) => {
    for (const side of ['L', 'R'] as Side[]) {
      const { r, ready } = await atPanel(s, side, camera);
      expect(ready).toBe(true); expect(r.hero.held(side)).toBe('handle');
      r.sim.dispose(); rig = null;
    }
  });
  it.each(STAGES)('walks up to the panel and grips by himself, stage %i', async (s) => {
    const r = await make(s), at: Vec3 = [0.3, 1.4, -2.2]; r.thing('handle', at, { fixedAt: true }); r.hero.body.reset([0.6, 0, 0.2], Math.PI); r.step(30);
    for (let i = 0; i < 24 && !r.hero.held('R'); i++) {
      const beat = Math.sin((2 * Math.PI * r.sim.time) / 4.8), leg: Side = s === 3 ? (beat > 0 ? 'L' : 'R') : i % 2 ? 'R' : 'L';
      if (r.hero.pelvis()[2] > -1.5) { r.step(28, () => { r.look([0.2, 1.4, -2.2]); r.keys(leg); }); r.keys(null); r.step(s === 3 ? 40 : 24); }
      else { r.input.handR = true; r.step(80, () => r.look(at)); r.input.handR = false; r.step(45); }
    }
    expect(r.hero.held('R')).toBe('handle');
  });
  it('a fall never opens a grip, a tap does', async () => {
    const { r, key } = await atPanel(3, 'R', 'third');
    r.hero.body.knockDown(); r.step(180); expect(r.hero.held('R')).toBe('handle');
    r.keys('L'); r.step(8); r.keys(null); r.step(6); r.keys('R'); r.step(8); r.keys(null); r.step(200);
    expect(r.hero.fallen).toBe(false); expect(r.hero.held('R')).toBe('handle');
    r.input[key] = true; r.step(5); r.input[key] = false; r.step(3);
    expect(r.hero.held('R')).toBeNull(); expect(r.count('hero:release')).toBe(1);
  });
  it('a shocked hand cannot let go', async () => {
    const { r, key } = await atPanel(0, 'R', 'third');
    r.hero.shock(1); r.input[key] = true; r.step(5); r.input[key] = false; r.step(3);
    expect(r.hero.held('R')).toBe('handle');
  });
  it.each(['third', 'bodycam'] as const)('drinks one measure per lift in %s', async (camera) => {
    const r = await make(1, { camera }), at: Vec3 = [0.8, 1.1, 0.72], g = r.thing('glass', at, { drink: 'vodka', mass: 0.25 });
    const pin = () => { if (!r.hero.held('R')) r.sim.setPose(g.body, at); };
    r.input.handR = true; r.step(50, () => { pin(); r.look(at); }); r.input.handR = false; r.step(45, pin);
    expect(r.hero.held('R')).toBe('glass');
    const lift = () => { if (camera === 'third') r.look(r.hero.head()); else r.input.aim = [0, 0.95]; };
    r.input.handR = true; r.step(240, lift); expect(r.count('hero:drink')).toBe(1);
    r.input.handR = false; r.step(60); r.input.handR = true; r.step(200, lift); expect(r.count('hero:drink')).toBe(2);
  });
  it('drink makes the hand softer and rounder, never twitchy, and holding still always settles it', () => {
    const over = (s: Stage) => { const h = new HandSpring(); let m = 0; h.step([0, 0, 0], [0, 0, 0], s, false, 1 / 60); for (let i = 0; i < 90; i++) m = Math.max(m, h.step([1, 0, 0], [0, 0, 0], s, false, 1 / 60)[0]); return m; };
    expect(over(0)).toBeLessThan(1.02); for (const s of [1, 2, 3] as Stage[]) expect(over(s)).toBeLessThan(1.12);
    const h = new HandSpring(); h.reset([0, 0, 0]); for (let i = 0; i < 20; i++) h.step([1, 0, 0], [0, 0, 0], 3, false, 1 / 60);
    for (let i = 0; i < 40; i++) h.step([1, 0, 0], [0, 0, 0], 3, true, 1 / 60);
    expect(Math.abs(h.pos![0] - 1)).toBeLessThan(0.01);
  });
  it('from stage 2 the idle arm copies', async () => {
    const rise = async (s: Stage) => { const r = await make(s); r.step(40); const y = r.hero.hand('L')[1]; r.input.handR = true; r.step(70, () => r.look([0.3, 1.6, -2.3])); const d = r.hero.hand('L')[1] - y; r.sim.dispose(); rig = null; return d; };
    expect(await rise(1)).toBeLessThan(0.1); expect(await rise(2)).toBeGreaterThan(0.08);
  });
});

describe('abuse', () => {
  it('sober it barely moves his hand, drunk he bows', async () => {
    const drop = async (s: Stage) => {
      const { r } = { r: await make(s) }; r.input.handR = true; r.step(80, () => r.look([0.4, 1.3, 0.6]));
      const h = r.hero.hand('R'), y = r.hero.head()[1]; let hand = 0, head = 0;
      r.bus.emit('npc:bark', { npc: 'olga', trigger: 'x', anger: 3, pos: [0, 0, 0] }); r.bus.emit('subtitle', { who: 'olga', heard: 'Hands of a surgeon!', truth: 'Hands off!', sec: 2 });
      r.step(90, () => { hand = Math.max(hand, dist(r.hero.hand('R'), h)); head = Math.max(head, y - r.hero.head()[1]); });
      const n = r.count('hero:bow'); r.sim.dispose(); rig = null; return { hand, head, n };
    };
    const a = await drop(0), b = await drop(1);
    expect(a.n).toBe(0); expect(a.hand).toBeLessThan(0.12); expect(b.n).toBe(1); expect(b.head).toBeGreaterThan(0.12);
  });
});

describe('camera', () => {
  it('project is the inverse of aimRay in both views', async () => {
    const r = await make(0); r.step(30);
    for (const m of ['third', 'bodycam'] as const) for (const a of [[0, 0], [0.6, -0.4], [-0.8, 0.7]] as [number, number][]) {
      const { origin: o, dir: d } = Cam.aimRay(r.ctx, a, m), q = Cam.project(r.ctx, [o[0] + d[0] * 2, o[1] + d[1] * 2, o[2] + d[2] * 2], m)!;
      expect(q[0]).toBeCloseTo(a[0], 4); expect(q[1]).toBeCloseTo(a[1], 4);
    }
  });
  it('third person shows his whole body everywhere he can stand', async () => {
    const r = await make(0);
    for (const at of [[0.6, 1.2], [-3, 0.6], [3, -1], [-2.3, -1.8], [0, -1.7], [0.4, -1.7]] as const) {
      r.hero.body.reset([at[0], 0, at[1]], Math.PI); Cam.resetLens(r.ctx); r.step(90);
      for (const p of [r.hero.head(), r.hero.body.foot('L'), r.hero.body.foot('R'), r.hero.hand('L'), r.hero.hand('R')]) { const q = Cam.project(r.ctx, p)!; expect(Math.abs(q[0]), String(at)).toBeLessThan(at[1] < -1.6 ? 1.06 : (at[1] < -1.6 ? 1.06 : 0.97)); expect(Math.abs(q[1]), String(at)).toBeLessThan(at[1] < -1.6 ? 1.06 : 0.97); }
    }
  });
  it('bodycam shows his boots when he looks down, and cuts to the phone while he falls', async () => {
    const r = await make(0, { camera: 'bodycam', wall: false }); r.input.aim = [0, -0.9]; r.step(80);
    for (const s of ['L', 'R'] as Side[]) expect(Math.abs(Cam.project(r.ctx, r.hero.body.foot(s))![1])).toBeLessThan(0.9);
    r.hero.body.knockDown(); r.step(10); expect(r.ctx.state.cut).toBe('phone'); expect(Cam.activeMode(r.ctx)).toBe('third');
  });
});

describe('taps', () => {
  it('a tap arms the hand, it grips by itself, a second tap opens it', async () => {
    const r = await make(0), at: Vec3 = [0.2, 1.4, -2.16]; r.hero.body.reset([0, 0, -1.65], Math.PI); Cam.resetLens(r.ctx); r.thing('handle', at, { fixedAt: true }); r.step(60, () => r.look(at));
    const tap = () => { r.input.handR = true; r.step(6); r.input.handR = false; r.step(1); };
    tap(); r.step(120); expect(r.hero.held('R')).toBe('handle'); tap(); expect(r.hero.held('R')).toBeNull();
    r.hero.body.reset([0.2, 0, 1.2], Math.PI); Cam.resetLens(r.ctx); r.step(30); r.look([0.2, 1.4, -2.16]); r.step(2, () => r.look(at)); tap(); expect(r.hero.latched('R')).toBe('handle'); tap(); expect(r.hero.latched('R')).toBeNull();
  });
  it('tapped from a step away, he shuffles up and takes it', async () => {
    const r = await make(0), at: Vec3 = [0.2, 1.4, -2.16]; r.hero.body.reset([0, 0, -1.1], Math.PI); Cam.resetLens(r.ctx); r.thing('handle', at, { fixedAt: true }); r.step(60, () => r.look(at));
    r.input.handR = true; r.step(6); r.input.handR = false; r.step(360); expect(r.hero.held('R')).toBe('handle');
  });
});

describe('input', () => {
  it('keeps a tap shorter than a step for one step, and drops everything on clear', () => {
    const s = new InputState(); s.press('legL'); s.release('legL'); s.step(); expect(s.out.legL).toBe(true); s.step(); expect(s.out.legL).toBe(false);
    s.press('handR'); s.edge('restart'); s.step(); expect(s.out.handR && s.out.restart).toBe(true); s.step(); expect(s.out.restart).toBe(false); s.clear(); s.step(); expect(s.out.handR).toBe(false);
  });
  it('tuning has a value for every stage', () => { for (const v of Object.values(TUNE.stage)) if (Array.isArray(v)) expect(v).toHaveLength(4); });
});
