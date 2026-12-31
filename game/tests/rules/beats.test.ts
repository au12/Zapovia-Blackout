/** The work order: always a next step, whatever he does first; hints that come in time; an honest results form. */
import { describe, expect, it } from 'vitest';
import type { Ctx, Events } from '../../src/contract';
import { job, type ResultX } from '../../src/rules';
import { Bored } from '../../src/comedy/bored';
import { GENNADY } from '../../src/story/lines';
import { chargeSheet } from '../../src/story/charges';
import { STAMPS } from '../../src/story/stamps';
import { ghost } from '../world/ghost';

describe('the work order', () => {
  it('leads from the dead bell to the tribunal, and pays with stamps', async () => {
    const r = await ghost(), id = () => { r.run(0.05); return job(r.ctx).id; }; let res: Events['result'] | null = null; const off = r.ctx.bus.on('result', (e) => { res = e; });
    expect(id()).toBe('bell'); r.grab('L', 'bell-f12'); expect(id()).toBe('sign'); r.grab('L', 'sign'); expect(id()).toBe('hang');
    r.move('L', [-1.05, 1.5, -1.7], 3); r.move('L', [-1.05, 1.5, -2.2]); r.run(0.4); expect(id()).toBe('look'); r.grab('L', 'door-handle'); expect(id()).toBe('measure1');
    r.drink(1); expect(id()).toBe('door'); r.open('door-handle'); expect(id()).toBe('measure2'); r.drink(1); expect(id()).toBe('flats'); r.open('cover-flats'); expect(id()).toBe('lamp');
    const probe = (t: string) => { const tip = (r.world.interactables.get('test-lamp') as any).tip(), h = r.ctx.hero.hand('R'), q = r.at(t); r.move('R', [q[0] + h[0] - tip[0], q[1] + h[1] - tip[1], q[2] + h[2] - tip[2] + 0.03]); r.run(0.3); };
    r.grab('R', 'test-lamp'); expect(id()).toBe('probe-live'); r.move('R', [-0.1, 1.2, -1.6]); probe('stud-l12'); expect(id()).toBe('probe-wire'); probe('wire-n12'); expect(id()).toBe('repair'); r.drop('R');
    r.bring('R', 'wire-n12', 'stud-n12'); expect(id()).toBe('burnt'); r.grab('R', 'wire-n12'); r.move('R', [0, 1.1, -1.8]); r.drop('R');
    r.bring('R', 'wire-n12', 'stud-pe'); r.run(1); expect(id()).toBe('measure4'); r.drink(2); expect(id()).toBe('cover-main'); r.open('cover-main'); expect(id()).toBe('main'); r.lever('lever-main', false); expect(id()).toBe('main'); r.lever('lever-main', true); expect(id()).toBe('lit');
    r.run(6); expect(id()).toBe('fuse'); expect(r.circuit.flatPowered('f12')).toBe(false); r.bring('R', 'fuse-spare', 'fuse-holder'); r.run(0.5); expect(id()).toBe('thanks');
    r.ctx.bus.emit('npc:event', { npc: 'olga', kind: 'sabotage' }); r.run(0.3); expect(id()).toBe('breaker'); r.lever('breaker-f12', true); expect(id()).toBe('thanks');
    r.ctx.bus.emit('npc:event', { npc: 'tikhon', kind: 'thanking' }); expect(id()).toBe('hold'); r.run(2); expect(r.ctx.state.phase).toBe('play'); r.ctx.bus.emit('npc:event', { npc: 'tikhon', kind: 'thanked' }); r.run(6); off();
    const x = res as unknown as ResultX; expect(x.won).toBe(true); expect(x.route).toBe('earth'); const got = x.stamps.filter((s) => s.got).map((s) => s.id); expect(got).toEqual(expect.arrayContaining(['announced', 'upright', 'insulated', 'fish'])); expect(got).not.toContain('proper');
    const s = chargeSheet(x); expect(s.finding).toContain('earth'); expect(s.witnesses.length).toBe(3); expect(s.total).toBeGreaterThan(0); expect(s.stamps.every((q) => q.got || !q.secret)).toBe(true);
  });
  it('skips ahead for somebody who already knows', async () => { const r = await ghost(); r.drink(1); r.run(0.1); expect(job(r.ctx).id).toBe('door'); r.open('door-handle'); r.drink(1); r.open('cover-flats'); r.bring('R', 'wire-n12', 'stud-pe'); r.run(1); expect(job(r.ctx).id).toBe('measure4'); });
  it('glows after a minute, says it plainly after ninety seconds, then shows mercy', async () => { const r = await ghost(); r.run(50); expect(job(r.ctx).highlight).toBeNull(); r.run(12); expect(job(r.ctx).highlight).toBe('bell-f12'); expect(job(r.ctx).plain).toBeNull(); r.run(32); expect(job(r.ctx).plain).toBeTruthy(); r.run(32); expect(job(r.ctx).mercy).toBe(1); });
  it('a borrowed fuse, a fork and a sausage each do what they would', async () => {
    const r = await ghost(), blow = () => { r.flats(); r.bring('R', 'wire-n12', 'stud-pe'); r.run(1); r.main(); r.run(7); expect(job(r.ctx).id).toBe('fuse'); };
    blow(); r.ctx.bus.emit('npc:event', { npc: 'valya', kind: 'lendfuse' }); r.run(0.1); expect(r.world.body('fuse-lent')).not.toBeNull(); r.bring('R', 'fuse-lent', 'fuse-holder'); r.run(0.5); expect(r.circuit.flatPowered('f12')).toBe(true); expect(r.world.interactables.get('fuse-lent')!.verbs).not.toContain('grab');
    r.reset(); expect(r.world.body('fuse-lent')).toBeNull(); blow(); r.bring('R', 'fork', 'fuse-holder'); r.run(0.5); expect(r.circuit.flatPowered('f12')).toBe(true); r.run(13); expect(job(r.ctx).id).toBe('breaker'); r.lever('breaker-f12', true); r.run(20); expect(r.circuit.flatPowered('f12')).toBe(true);
    r.reset(); blow(); r.bring('R', 'sausage', 'fuse-holder'); r.run(0.5); expect(r.world.fuse!.inside).toBe('sausage'); expect(job(r.ctx).id).toBe('fuse'); r.run(20); expect(r.world.fuse!.inside).toBeNull();
  }, 60000);
  it('nobody has to fetch Tikhon: a minute of steady light is enough', async () => { const r = await ghost(); r.flats(); r.bring('R', 'wire-n12', 'stud-pe'); r.run(1); r.main(); r.run(7); r.bring('R', 'fuse-spare', 'fuse-holder'); r.run(66); expect(r.ctx.state.phase).not.toBe('play'); }, 60000);
  it('every step has a hint, no stamp pays for drinking', () => { for (const k of ['bell', 'sign', 'hang', 'look', 'measure1', 'measure2', 'measure4', 'door', 'flats', 'cover-main', 'lamp', 'probe-live', 'probe-wire', 'repair', 'burnt', 'wrong', 'breaker', 'main', 'bulb', 'hold', 'lit', 'fuse', 'thanks']) expect(GENNADY[`hint_${k}`]?.length, k).toBeGreaterThan(0); expect(STAMPS.some((s) => /drunk|drink|measure|bottle/i.test(s.how + s.name))).toBe(false); });
});
describe('bored Gennady', () => {
  it('waits 25 s, never repeats himself, stops the moment a key is touched', () => {
    const input = { aim: [0, 0], legL: false } as any, said: string[] = [];
    const c = { state: { stage: 0 }, input, rng: () => 0.4, hero: { fallen: false, held: () => null }, npc: { heat: () => 0, list: () => [] }, world: { radioOn: false }, circuit: { flatPowered: () => false } } as unknown as Ctx;
    const b = new Bored(); b.init(c, (k) => said.push(k)); const run = (s: number) => { for (let i = 0; i < s * 60; i++) b.step(1 / 60, false); };
    run(24); expect(b.now).toBeNull(); run(2); expect(b.now).not.toBeNull(); const first = b.now!.kind; input.legL = true; b.step(1 / 60, false); expect(b.now).toBeNull(); input.legL = false;
    const seen: string[] = [first]; for (let i = 0; i < 6; i++) { while (!b.now) run(0.5); seen.push(b.now.kind); while (b.now) run(0.5); } for (let i = 1; i < seen.length; i++) expect(seen[i]).not.toBe(seen[i - 1]); expect(seen).not.toContain('conduct'); expect(said.length).toBeGreaterThan(4);
  });
});
