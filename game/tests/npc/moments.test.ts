/** Three small stories with the real landing: the duel over the light switch, the unpaid bill, the lecture. */
import { afterAll, expect, it } from 'vitest';
import type { Events, Vec3 } from '../../src/contract';
import { createGame } from '../../src/core/game';
import { bored } from '../../src/comedy/bored';
import { DOORS, FIXTURES } from '../../src/layout';
import type { NpcX } from '../../src/npc';
import type { WorldX } from '../../src/world';

const g = await createGame({ headless: true, seed: 3 }), c = g.ctx, n = c.npc as NpcX, w = c.world as WorldX;
const log: { k: string; e: any; t: number }[] = []; for (const k of ['npc:event', 'npc:bark', 'prop:use'] as const) c.bus.on(k, (e: Events[typeof k]) => log.push({ k, e, t: c.state.time }));
const had = (k: string, f: (e: any) => boolean) => log.some((l) => l.k === k && f(l.e)), run = (sec: number, f?: () => boolean) => { for (let i = 0; i < sec * 60; i++) { g.step(); if (f?.()) return i / 60; } return -1; };
const start = () => { g.actions.restart(); log.length = 0; run(1); }, hero = (x: number, z: number, look: Vec3) => (c.hero as any).body.reset([x, 0, z], Math.atan2(look[0] - x, look[2] - z));
const put = (id: 'valya' | 'tikhon' | 'olga', x: number, z: number, h: number) => { const m = n.town.mind(id)!; m.body.reset([x, 0, z], h); m.task = null; m.path = null; m.spot = null; return m; };
afterAll(() => { expect(g.errors).toEqual([]); g.dispose(); });

it('Olga walks to the switch, puts her hand on it and stands guard; a second flip she answers faster', () => {
  start(); const at = FIXTURES['switch-landing']!.pos, press = () => w.interactables.get('switch-landing')!.onGrab!('hero', 'R'); hero(2.2, 0.6, at); const o = put('olga', -0.6, 0.6, 1.5);
  let nearest = 9; press(); const a = run(14, () => { nearest = Math.min(nearest, Math.hypot(o.body.hand[0] - at[0], o.body.hand[1] - at[1], o.body.hand[2] - at[2])); return had('npc:event', (e) => e.npc === 'olga' && e.kind === 'lights'); });
  expect(a).toBeGreaterThan(0); run(0.5, () => { nearest = Math.min(nearest, Math.hypot(o.body.hand[0] - at[0], o.body.hand[1] - at[1], o.body.hand[2] - at[2])); return false; }); expect(nearest).toBeLessThan(0.25);
  run(4.5, () => w.landingLamp); expect(w.landingLamp).toBe(true); expect(o.body.far(at)).toBeLessThan(1);
  log.length = 0; press(); run(0.1); expect(w.landingLamp).toBe(false); const b = run(6, () => had('npc:event', (e) => e.kind === 'lights')); expect(b).toBeGreaterThan(0); expect(b).toBeLessThan(Math.max(2, a));
}, 200000);

it('the letter makes Tikhon read, ashamed, and he leaves the breaker alone', () => {
  start(); hero(1.4, 0.4, [2.3, 1, -2.3]); const m = put('tikhon', 2.3, -1.2, 0); m.grudge.hero = 40;
  w.interactables.get('mailbox')!.onGrab!('hero', 'R'); run(0.5); for (let i = 0; i < 6 && !w.interactables.has('letter'); i++) { w.interactables.get('mailbox')!.onGrab!('hero', 'R'); run(1); } const l = w.interactables.get('letter'); expect(l).toBeTruthy();
  c.sim.setPose(l!.body, [DOORS.f12.pos[0], 0.3, DOORS.f12.pos[2] + 0.2]); c.sim.setVel(l!.body, [0, 0, 0]); expect(run(3, () => w.letterGiven)).toBeGreaterThanOrEqual(0);
  expect(run(3, () => m.body.gestures.want === 'write')).toBeGreaterThanOrEqual(0); expect(run(2, () => had('npc:bark', (e) => e.npc === 'tikhon' && e.trigger === 'letter'))).toBeGreaterThanOrEqual(0); expect(m.grudge.hero).toBeLessThan(20);
  const real = c.circuit.flatPowered; c.circuit.flatPowered = (f) => f === 'f12' || real.call(c.circuit, f); try { run(7); } finally { c.circuit.flatPowered = real; } expect(had('npc:event', (e) => e.kind === 'sneak' || e.kind === 'sabotage')).toBe(false);
}, 200000);

it('a lecture holds one polite listener, who then escapes', () => {
  start(); hero(0, 0.6, [-1, 1, 0.6]);
  expect(run(170, () => bored(c)?.kind === 'lecture')).toBeGreaterThan(20); // nobody touches the keys: a lecture comes in its turn
  put('valya', -1.5, 0.6, 1.5); put('olga', 0.6, 1.9, 3); const t = run(4, () => n.town.minds.some((m) => m.task?.id === 'listen')); expect(t).toBeGreaterThanOrEqual(0); 
  let most = 0; const out = run(26, () => { const k = n.town.minds.filter((m) => m.task?.id === 'listen').length; most = Math.max(most, k); return had('npc:bark', (e) => e.trigger === 'bye'); }); expect(most).toBe(1); expect(out).toBeGreaterThan(3);
}, 200000);
