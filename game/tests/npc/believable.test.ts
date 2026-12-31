/** What makes them people: patience at the start, room for him, no falling over a brush, an eye for toys. */
import { expect, it } from 'vitest';
import type { Vec3 } from '../../src/contract';
import { createNpc } from '../../src/npc';
import { stage } from './rig';

async function town(seed: number) { const s = await stage(seed), n = createNpc(); await s.use(n); s.place([0.6, 0, 1.2], Math.PI); return { s, n, w: n.town, end() { expect(s.errors).toEqual([]); s.dispose(); } }; }
const put = (g: Awaited<ReturnType<typeof town>>, id: 'valya' | 'tikhon' | 'olga', p: Vec3, h: number) => { const m = g.w.mind(id)!; m.body.reset(p, h); m.task = null; m.path = null; return m; };

it('the first minute is calm: nobody crowds, scolds, shoves or falls', async () => {
  const g = await town(21); let out = 0, near = 9, jump = 0; const was = new Map<string, Vec3>();
  g.s.step(45, () => { out = Math.max(out, g.w.minds.filter((m) => g.w.onLanding(m.body.pos)).length); for (const m of g.w.minds) { near = Math.min(near, m.body.far(g.s.hero.pelvis())); const p = was.get(m.id); if (p) jump = Math.max(jump, Math.hypot(p[0] - m.body.pos[0], p[2] - m.body.pos[2])); was.set(m.id, [...m.body.pos]); } });
  const barks = g.s.log.filter((l) => l.k === 'npc:bark'); expect(barks.every((l) => l.e.anger === 0)).toBe(true); expect(g.n.heat()).toBe(0);
  expect(g.s.log.some((l) => l.k === 'npc:event' && l.e.kind === 'peek')).toBe(true); expect(g.s.had('npc:event', (e) => /down|shove|blame/.test(e.kind))).toBe(false);
  expect(out).toBeLessThanOrEqual(2); expect(near).toBeGreaterThan(0.9); expect(jump).toBeLessThan(0.05); g.end();
}, 200000);

it('walked into, she gives way and stays on her feet; a hard blow does floor her', async () => {
  const g = await town(22), v = put(g, 'valya', [0.6, 0, 0.1], 0); v.sulkUntil = 0; let min = 9; g.s.maxHero = 0;
  g.s.step(5, (t) => { if (t < 3) g.s.hero.pull([0, 0, -230]); min = Math.min(min, v.body.far(g.s.hero.pelvis())); });
  console.log('brush', min.toFixed(2), 'hero', g.s.maxHero.toFixed(2)); expect(v.falls).toBe(0); expect(g.s.maxHero).toBeLessThan(3.2);
  g.s.place([2, 0, 1.4], 0); g.s.step(0.5); v.body.knock([1, 0, 0], 95); g.s.step(1.5); expect(v.falls).toBe(1); g.end();
}, 200000);

it('a toy draws a crowd of one, who wants a turn; the police stay home', async () => {
  const g = await town(23), t = g.s.thing('ball-toy', [0.6, 0.1, 0.8]); (t as { toy?: string }).toy = 'game'; put(g, 'olga', [-1.4, 0, 0.7], 1.5); g.w.mind('olga')!.nosy = 60;
  let turn = false, played = false; g.s.bus.on('prop:use', (e) => { if (e.by !== 'hero') played = true; });
  for (let i = 0; i < 5; i++) { g.s.bus.emit('prop:use', { id: 'ball-toy', by: 'hero' }); g.s.step(3); }
  g.s.step(25, () => { turn ||= g.s.had('npc:event', (e) => e.kind === 'myturn'); if (turn && !played) { if (g.s.hero.pelvis()[0] < 1.8) g.s.place([2.4, 0, 1.6], Math.PI); } return played; });
  console.log('turn', turn, 'played', played, 'heat', g.n.heat()); expect(turn).toBe(true); expect(played).toBe(true); expect(g.n.heat()).toBe(0); g.end();
}, 200000);

it('whispering stops when he comes close', async () => {
  const g = await town(24); put(g, 'olga', [-1.6, 0, 0.5], 1.5); put(g, 'valya', [-1.4, 0, 1.6], 3);
  g.w.believe(g.w.mind('olga')!, { kind: 'shove', culprit: 'hero', sure: true, sev: 12, t: g.w.t, pos: [0, 0, 0], victim: 'olga', firsthand: true, told: new Set(['olga'] as const) }, true);
  let came = false; g.s.step(40, () => { if (!came && g.s.had('npc:event', (e) => e.kind === 'gossip')) { came = true; const p = g.w.mind('valya')!.body.pos, q = g.w.nav.snap([p[0] + 1.15, 0, p[2]]); g.s.place(q, -1.5); } return g.s.had('npc:event', (e) => e.kind === 'caughtgossip'); });
  expect(came).toBe(true); expect(g.s.had('npc:event', (e) => e.kind === 'caughtgossip')).toBe(true); g.end();
}, 200000);
