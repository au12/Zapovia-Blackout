/**
 * The simulated person of tests/human plays the whole level by reading the work order (job) and nothing else.
 * `npx tsx tests/world/human.ts <route> <skill> <device> <seed> [log]`, route: earth tape pipe neighbor fork
 */
import type { Side, Vec3 } from '../../src/contract';
import { job, type ResultX } from '../../src/rules';
import type { WorldX } from '../../src/world';
import type { CircuitX } from '../../src/circuit';
import { project } from '../../src/core/lens';
import { createRng } from '../../src/core/rng';
import { Player, type Device, type Skill } from '../human/player';

export type Route = 'earth' | 'tape' | 'pipe' | 'neighbor' | 'fork';
export interface Run { won: boolean; phase: string; time: number; falls: number; /** drinks he did not mean */ slips: number; measures: number; heat: number; stamps: string[]; beats: [string, number][]; stuck: string | null; result: ResultX | null }
export async function level(p: Player, route: Route, log = false, limit = 1100): Promise<Run> {
  const { c, h } = p, w = c.world as WorldX, x = c.circuit as CircuitX; let result: ResultX | null = null, heat = 0, slips = 0, last = '';
  const off = [c.bus.on('result', (e) => { result = e as ResultX; }), c.bus.on('hero:drink', () => { if (!last.startsWith('measure')) slips++; }), c.bus.on('heat', (e) => { heat = Math.max(heat, e.level); })];
  p.begin(0); p.falls = 0; const beats: [string, number][] = [], T = () => c.state.time;
  const at = (id: string) => () => w.interactables.get(id)?.gripPoint() ?? null, item = (id: string): Vec3 => at(id)() ?? [0, 1, -2.2];
  const say = (s: string) => { if (log) console.log(T().toFixed(1).padStart(6), s, h.pelvis().map((v) => v.toFixed(2)).join(','), 'st', c.state.stage, 'L', h.held('L'), 'R', h.held('R'), 'heat', c.npc.heat(), 'falls', p.falls, 'm', c.state.measures, 'cursor', JSON.stringify((p.keys.cursor as unknown as { anchor: unknown }).anchor), 'hover', h.hover()?.id, c.npc.list().filter((n) => n.visible && Math.hypot(n.pos[0] - h.pelvis()[0], n.pos[2] - h.pelvis()[2]) < 1.3).map((n) => `${n.id}:${n.action}@${n.pos[0].toFixed(1)},${n.pos[2].toFixed(1)}`).join(' ')); };
  const over = () => c.state.phase !== 'play';
  const near = (id: string, r = 0.82) => { const g = item(id), q = h.pelvis(); return Math.hypot(g[0] - q[0], g[2] - q[2]) < r; };
  /** what is off the screen he walks toward: a spot on the floor that way */
  const way = (id: string) => (): Vec3 => { const g = item(id), q = h.pelvis(), dx = g[0] - q[0], dz = g[2] - q[2], d = Math.hypot(dx, dz) || 1, ok = (v: Vec3) => { const s = project(c, v); return !!s && Math.abs(s[0]) < 0.93 && Math.abs(s[1]) < 0.93; }; if (ok(g)) return g; for (const f of [2.5, 2, 1.6, 1.3, 1]) if (f < d) { const v: Vec3 = [q[0] + dx / d * f, 0.02, q[2] + dz / d * f]; if (ok(v)) return v; } return [q[0] + dx / d, 0.02, q[2] + dz / d]; };
  const go = (id: string, r = 0.82) => { if (h.fallen) p.up(); if (!near(id, r) && !over()) { let k = 0; p.walk(way(id), () => { if (log && ++k % 240 === 0) say(`   walking, aim ${c.input.aim.map((v) => v.toFixed(2))} way ${way(id)().map((v) => v.toFixed(1))} on ${p.keys.cursor!.on} heading ${h.heading.toFixed(2)}`); return near(id, r) || over(); }, 45); } };
  const free = (s: Side) => { for (let i = 0; i < 3 && h.held(s); i++) { p.look(null); p.step(45); p.tap(s); p.step(20); } };
  const take = (id: string, s: Side) => { const o: Side = s === 'L' ? 'R' : 'L'; if (h.held(s) && h.held(s) !== id) free(s); go(id); if (h.fallen || over()) return false; const ok = p.take(id, s); void o; return ok; };
  /** the hand nearer to it, the other one after a miss; and after two misses he steps back to look */
  const other = (id: string): boolean => { const n = tries; let s: Side = n % 2 ? 'L' : 'R'; const o: Side = s === 'L' ? 'R' : 'L'; if (h.held(s) === 'bottle') s = o; if (n > 2 && n % 3 === 0 && !h.fallen) { const g = item(id); p.walk(() => [g[0], 0.02, g[2] + 1.0], () => Math.hypot(h.pelvis()[0] - g[0], h.pelvis()[2] - g[2] - 0.75) < 0.25 || over(), 8); } return take(id, s); };
  const bring = (s: Side, to: string, done: () => boolean, sec = 5) => { go(to); p.look(() => item(to), to); return p.step(sec * 60, () => done() || over() || h.fallen) && done(); };
  const drinkOne = () => { const m = c.state.measures, s: Side = h.held('L') === 'bottle' ? 'L' : 'R'; if (h.held(s) !== 'bottle') { if (!take('bottle', 'R')) return; } p.look(() => h.head()); p.step(240, () => c.state.measures > m || over()); p.look(() => { const q = h.pelvis(); return [q[0] * 0.6, 0, q[2] * 0.6 + 0.4]; }); p.step(50); };
  const lampHand = (): Side => (h.held('R') === 'test-lamp' ? 'R' : 'L');
  const wireAt = () => w.panel.ends.get('wire-n12')!;
  let since = 0, tries = 0, stuck: string | null = null;
  while (!over() && T() < limit) {
    const j = job(c); if (j.id !== last) { beats.push([j.id, Math.round(T())]); last = j.id; since = T(); tries = 0; } if (j.id !== 'hold' || !tries) say(`${j.id} #${++tries}`);
    if (T() - since > 300 || (tries > 14 && j.id !== 'hold')) { stuck = j.id; break; }
    if (h.fallen) { p.up(); p.step(20); continue; }
    switch (j.id) {
      case 'bell': take('bell-f12', 'R'); p.step(200); break; // he listens to Tikhon
      case 'sign': take('sign', 'L'); break;
      case 'hang': bring(h.held('R') === 'sign' ? 'R' : 'L', 'hook', () => w.signUp); break;
      case 'look': case 'door': other('door-handle'); p.step(40); break;
      case 'flats': other('cover-flats'); p.step(40); break;
      case 'cover-main': other('cover-main'); p.step(40); break;
      case 'measure1': case 'measure2': case 'measure4': drinkOne(); break;
      case 'lamp': if (h.held('L') === 'sign') free('L'); other('test-lamp'); break;
      case 'probe-live': bring(lampHand(), 'stud-l12', () => job(c).id !== 'probe-live'); break;
      case 'probe-wire': bring(lampHand(), 'wire-n12', () => job(c).id !== 'probe-wire'); break;
      case 'repair': case 'wrong': case 'burnt': case 'bulb': {
        const to = { earth: 'stud-pe', tape: 'stud-n12', pipe: 'stud-pipe', neighbor: 'stud-n13', fork: 'stud-n12' }[route];
        if (route === 'neighbor' && w.panel.ends.get('wire-n13')!.clamped) { if (take('wire-n13', 'L')) { p.look(() => { const q = h.pelvis(); return [q[0], 1, q[2] + 0.2]; }); p.step(90, () => !w.panel.ends.get('wire-n13')!.at); } free('L'); break; }
        if (wireAt().clamped && wireAt().at !== to) { if (take('wire-n12', 'L')) bring('L', to, () => wireAt().at === to && wireAt().clamped, 5); break; }
        if (!wireAt().clamped) { if (h.held('L') === 'wire-n12' || take('wire-n12', 'L')) bring('L', to, () => wireAt().clamped, 5); break; }
        if (route === 'tape') { if (h.held('L') === 'tape' || take('tape', 'L')) bring('L', 'stud-n12', () => w.panel.taped.has('stud-n12'), 6); break; }
        if (route === 'fork') { if (h.held('L') === 'fork' || take('fork', 'L')) bring('L', 'stud-n12', () => w.panel.wedges.has('fork'), 6); break; }
        p.step(30); break;
      }
      case 'main': { const was = x.switchState('main'); if (h.held('L')) free('L'); other('lever-main'); p.step(80, () => x.switchState('main') !== was); break; }
      case 'breaker': { const was = x.switchState('f12'); if (h.held('L')) free('L'); other('breaker-f12'); p.step(80, () => x.switchState('f12') !== was); break; }
      case 'lit': p.look(() => { const q = h.pelvis(); return [q[0], 1, q[2] - 0.6]; }); p.step(30); break;
      case 'fuse': {
        const got = (['L', 'R'] as Side[]).find((s) => /^fuse/.test(h.held(s) ?? '') || (route === 'fork' && h.held(s) === 'fork'));
        if (got) { bring(got, 'fuse-holder', () => !!w.fuse?.good, 6); break; }
        const id = w.interactables.has('fuse-lent') ? 'fuse-lent' : route === 'fork' ? 'fork' : 'fuse-spare', s: Side = h.held('R') === 'bottle' ? 'L' : tries % 2 ? 'L' : 'R'; if (route === 'neighbor' && !w.interactables.has('fuse-lent') && tries < 4) { if (h.held('R')) free('R'); take('bell-f11', 'R'); p.step(420, () => w.interactables.has('fuse-lent')); break; }
        if (h.held(s)) free(s); take(id, s); break;
      }
      case 'thanks': if (h.held('R')) free('R'); take('bell-f12', 'R'); p.step(200, () => job(c).id !== 'thanks' || over()); break;
      case 'hold': if (!near('stud-pe', 1.1)) go('stud-pe', 0.9); else { p.look(() => item('stud-l12')); p.step(30); } break;
      default: p.step(30);
    }
  }
  const time = T(); say(over() ? c.state.phase : `gave up at ${last}`); if (over()) p.step(300, () => !!result);
  off.forEach((f) => f());
  return { won: c.state.phase === 'won' || !!(result as ResultX | null)?.won, phase: c.state.phase, time: Math.round(time), falls: p.falls, slips, measures: c.state.measures, heat, stamps: ((result as ResultX | null)?.stamps ?? []).filter((s) => s.got).map((s) => s.id), beats, stuck: over() ? null : stuck ?? last, result };
}
if (process.argv[1]?.endsWith('human.ts')) {
  // several seeds, comma separated, share one game: that tests restarts too
  const [route = 'earth', skill = 'average', device = 'trackpad', seeds = '1', log] = process.argv.slice(2); process.env.NPC = '1'; let p: Player | null = null;
  for (const seed of seeds.split(',')) {
    if (p) (p as unknown as { r: () => number }).r = createRng(Number(seed) * 7919 + 13); else p = await new Player(skill as Skill, device as Device, Number(seed)).open();
    const t = Date.now(), r = await level(p, route as Route, !!log), { result, ...o } = r; console.log(JSON.stringify({ route, skill, device, seed, ...o, wall: Math.round((Date.now() - t) / 1000), errors: p.g.errors.length }));
    if (log && result) { const { chargeSheet } = await import('../../src/story/charges'); console.log(chargeSheet(result)); } if (p.g.errors.length) console.log(p.g.errors.slice(0, 3));
  }
  process.exit(0);
}
