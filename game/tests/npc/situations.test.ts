/** Emergent situations: each test sets up a cause and lets the neighbors work out the rest. */
import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../src/contract';
import { createNpc } from '../../src/npc';
import { project } from '../../src/camera';
import { atDoor } from '../../src/npc/nav';
import { stage } from './rig';

async function town(seed = 1, before?: (s: Awaited<ReturnType<typeof stage>>) => void) {
  const s = await stage(seed); before?.(s); const n = createNpc(); await s.use(n);
  s.place([0.6, 0, 1.2], Math.PI); s.step(1.5);
  const ev = (npc: string, kind: string) => s.had('npc:event', (e) => e.npc === npc && e.kind === kind), said = (npc: string, t: string) => s.had('npc:bark', (e) => e.npc === npc && e.trigger === t);
  const put = (id: 'valya' | 'tikhon' | 'olga', p: Vec3, h: number) => { const m = n.town.mind(id)!; m.body.reset(p, h); m.task = null; m.path = null; };
  const until = (sec: number, f: () => boolean) => { const t = s.step(sec, f); return f() ? t : -1; };
  const story = () => s.log.filter((l) => l.k !== 'npc:mood').map((l) => `${l.t.toFixed(1)} ${l.k} ${Object.entries(l.e).filter(([k]) => k !== 'pos').map(([, v]) => (typeof v === 'number' ? +(v as number).toFixed(2) : v)).join(' ')}`).join('\n');
  return { ...s, s, n, w: n.town, ev, said, put, until, story, end() { expect(s.errors).toEqual([]); s.dispose(); } };
}
const T = 90000;

describe('neighbors', () => {
  it('1. a kettle from behind knocks Olga off balance and she blames Tikhon', async () => {
    const g = await town(2, (s) => s.thing('kettle', [2.5, 0.1, 0.8]));
    g.put('olga', [-0.4, 0, 0], -Math.PI / 2); g.put('tikhon', [-1.6, 0, -0.3], Math.PI / 2); g.step(0.35);
    const o = g.w.mind('olga')!, before = o.grudge.tikhon; g.hurl('kettle', [1.4, 1.45, 0], [...o.body.chest] as Vec3, 6.5);
    expect(g.until(3, () => !o.body.steady)).toBeGreaterThanOrEqual(0);
    const hit = o.facts.find((f) => f.kind === 'hit'); console.log('1', hit?.culprit, hit?.sure, before.toFixed(0), o.grudge.tikhon.toFixed(0));
    expect(hit?.culprit).toBe('tikhon'); expect(o.grudge.tikhon).toBeGreaterThan(before + 10);
    const t = g.until(40, () => g.s.had('npc:event', (e) => e.npc === 'olga' && e.kind === 'blame' && e.about === 'tikhon')); console.log('1 blames after', t); if (t < 0) console.log(g.story()); expect(t).toBeGreaterThan(0);
    g.end();
  }, T);
  it('2. Valya holds him up until her flat goes dark', async () => {
    const g = await town(3); g.put('valya', [-0.6, 0, 1.4], 0); g.ctx.state.stage = 2; g.hero.setStage(2); g.hero.body.knockDown();
    expect(g.until(15, () => g.ev('valya', 'haul'))).toBeGreaterThanOrEqual(0); g.step(0.5);
    g.cut('f11'); expect(g.until(1, () => g.ev('valya', 'letgo'))).toBeGreaterThanOrEqual(0);
    expect(g.until(25, () => g.w.mind('valya')!.candle)).toBeGreaterThan(0); g.end();
  }, T);
  it('3. blackouts climb to a call; the officer comes, holds him, is shaken off', async () => {
    const g = await town(4); g.cut('f11'); g.step(4); expect(g.n.heat()).toBeGreaterThanOrEqual(1);
    for (const f of ['f14', 'f16'] as const) { g.cut(f); g.step(3); }
    g.w.heat(60, 'test: more mischief'); expect(g.n.heat()).toBe(4);
    const t = g.until(60, () => g.w.police === 'coming'); console.log('3 call done after', t); if (t < 0) console.log(g.story()); expect(t).toBeGreaterThan(8);
    const a = g.until(40, () => g.s.had('police', (e) => e.state === 'arrived')); console.log('3 officer up after', a); expect(a).toBeGreaterThan(10);
    const h = g.until(40, () => g.s.had('police', (e) => e.state === 'holding')); console.log('3 holding after', h); if (h < 0) console.log(g.story()); expect(h).toBeGreaterThan(0);
    // he strides off, the way a player does
    let t2 = 0; const r = g.until(3, () => {
      const o = g.w.officer.pos, p = g.hero.pelvis(), d = Math.hypot(p[0] - o[0], p[2] - o[2]) || 1, a = project(g.ctx, [p[0] + ((p[0] - o[0]) / d) * 2, 1, p[2] + ((p[2] - o[2]) / d) * 2]);
      if (a) { g.input.aim[0] = Math.max(-1, Math.min(1, a[0])); g.input.aim[1] = Math.max(-1, Math.min(1, a[1])); }
      const k = Math.floor(t2 / 0.6) % 2, on = t2 % 0.6 < 0.5; g.input.legL = on && !k; g.input.legR = on && !!k; t2 += 1 / 60;
      if (Math.round(t2 * 60) % 30 === 0) console.log('3 gap', d.toFixed(2), g.hero.fallen, g.hero.heading.toFixed(1));
      return g.s.had('police', (e) => e.state === 'released'); });
    console.log('3 free after', r); expect(r).toBeGreaterThan(0.4);
    // standing still does not help
    g.input.legL = g.input.legR = false; const k = g.until(40, () => g.n.police.state === 'hold'); expect(k).toBeGreaterThan(0); g.step(3); expect(g.n.police.state).toBe('hold'); g.end();
  }, T);
  it('4. cutting her power kills the call; she borrows Valya\'s phone', async () => {
    const g = await town(5); g.w.heat(80, 'test'); expect(g.until(40, () => g.w.police === 'call')).toBeGreaterThan(0); g.step(1); g.cut('f13');
    const t = g.until(8, () => g.s.had('police', (e) => e.state === 'cancelled')); console.log('4 dead after', t); expect(t).toBeGreaterThanOrEqual(0);
    g.w.heat(40, 'test'); const b = g.until(70, () => g.ev('olga', 'borrow')); console.log('4 borrows after', b); if (b < 0) console.log(g.story()); expect(b).toBeGreaterThan(0); g.end();
  }, T);
  it('5. taking the phone stops the call and she comes for it', async () => {
    const g = await town(6); g.w.heat(80, 'test'); expect(g.until(40, () => g.w.police === 'call')).toBeGreaterThan(0);
    g.bus.emit('hero:grab', { side: 'R', id: 'olga-phone' }); g.sim.setPose(g.things.get('olga-phone')!.body, [1.2, 0.1, 1.2]); g.bus.emit('hero:release', { side: 'R', id: 'olga-phone' });
    expect(g.until(2, () => g.s.had('police', (e) => e.state === 'cancelled'))).toBeGreaterThanOrEqual(0);
    const t = g.until(30, () => g.w.mind('olga')!.item === 'olga-phone'); console.log('5 has it back after', t); if (t < 0) console.log(g.story()); expect(t).toBeGreaterThan(0); g.end();
  }, T);
  it('6. Tikhon creeps out to switch his light off; standing there stops him', async () => {
    const g = await town(7); g.place([-1.8, 0, 1.4], Math.PI); g.cut('f12', true);
    const t = g.until(25, () => g.ev('tikhon', 'sabotage')); console.log('6 sabotage after', t); if (t < 0) console.log(g.story()); expect(t).toBeGreaterThan(4); g.end();
    const k = await town(7); k.place([0.9, 0, -1.2], Math.PI / 2); k.cut('f12', true); const c = k.until(20, () => k.ev('tikhon', 'caught')); console.log('6 caught after', c); if (c < 0) console.log(k.story()); expect(c).toBeGreaterThan(0); expect(k.ev('tikhon', 'sabotage')).toBe(false); k.end();
  }, T);
  it('7. gossip gives a neighbor a grudge over something she never saw', async () => {
    const g = await town(8); g.put('olga', [-1, 0, 0.6], 0); g.step(0.5);
    g.w.believe(g.w.mind('olga')!, { kind: 'shove', culprit: 'hero', sure: true, sev: 18, t: g.w.t, pos: [0, 0, 0], victim: 'olga', firsthand: true, told: new Set(['olga'] as const) }, true);
    const t = g.until(60, () => g.w.minds.some((m) => m.facts.some((f) => !f.firsthand))); console.log('7 told after', t); if (t < 0) console.log(g.story()); expect(t).toBeGreaterThan(0);
    expect(g.w.minds.some((m) => m.id !== 'olga' && m.grudge.hero > 3)).toBe(true); g.end();
  }, T);
  it('8. she comes to get her kettle out of his hands and carries it home', async () => {
    const home: Vec3 = [-1.55, 0.09, -1.75], g = await town(9, (s) => s.thing('valya-pot', home, 'f11')); g.put('valya', atDoor('f11', 0.7), 0); g.step(0.6);
    g.bus.emit('hero:grab', { side: 'R', id: 'valya-pot' }); g.sim.setPose(g.things.get('valya-pot')!.body, [1, 0.1, 0.9]); g.sim.setVel(g.things.get('valya-pot')!.body, [0, 0, 0]); g.bus.emit('hero:release', { side: 'R', id: 'valya-pot' });
    const t = g.until(30, () => g.ev('valya', 'retrieve')); if (t < 0) console.log(g.story()); expect(t).toBeGreaterThan(0);
    const b = g.until(20, () => { const p = g.sim.pos(g.things.get('valya-pot')!.body); return Math.hypot(p[0] - home[0], p[2] - home[2]) < 0.25 && !g.w.mind('valya')!.item; }); console.log('8 took', t, 'home', b); expect(b).toBeGreaterThan(0); g.end();
  }, T);
  it('9. helping a floored neighbor', async () => {
    const g = await town(10); g.put('tikhon', [0, 0, 0.3], 0); g.put('valya', [-1.4, 0, 0.6], Math.PI / 2); g.step(0.8); g.w.mind('tikhon')!.lastHitBy = { who: 'hero', t: g.w.t }; g.w.mind('tikhon')!.body.knock([0, 0, -1], 95);
    const t = g.until(12, () => g.ev('valya', 'helpup')); const u = g.until(20, () => g.ev('tikhon', 'up')); console.log('9 help', t, 'up', u); if (t < 0) console.log(g.story()); expect(t).toBeGreaterThanOrEqual(0); expect(u).toBeGreaterThanOrEqual(0); g.end();
  }, T);
  it('10. a neighbor shut in by the hero gives up and stays in', async () => {
    const g = await town(11); g.jam.add('f13'); g.put('olga', atDoor('f13', -1), 0); g.w.mind('olga')!.nosy = 90; g.w.points = 35; const t = g.until(30, () => g.said('olga', 'doorstuck')); console.log('10 door', t); expect(t).toBeGreaterThan(0); g.step(10); expect(g.w.inside(g.w.mind('olga')!, g.w.mind('olga')!.body.pos)).toBe(true); g.end();
  }, T);
});
