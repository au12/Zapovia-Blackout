/** Ten minutes of random mischief. Nothing may break, nobody may get stuck, no door may lock for good. */
import { expect, it } from 'vitest';
import type { FlatId, Vec3 } from '../../src/contract';
import { createRng } from '../../src/core/rng';
import { createNpc } from '../../src/npc';
import { stage } from './rig';

it('ten minutes of shoves, thrown things, blackouts and falls', async () => {
  const S = Number(process.env.SOAK_SEED ?? 21), s = await stage(S), r = createRng(S + 56), MIN = Number(process.env.SOAK_MIN ?? 10);
  s.thing('jar', [-1, 0.1, 1.6], 'f11'); s.thing('radio', [2.6, 0.1, 0.9], 'f12', 2); s.thing('vase', [-2.9, 0.1, -0.6], 'f13');
  const n = createNpc(); await s.use(n); const w = n.town;
  const st: Record<string, { p: Vec3; t: number; worst: number; ids: Set<string>; down: number; maxV: number }> = {};
  const log: string[] = [], fast: string[] = [], ring: string[] = []; let placed = -9, braked = 0; const ms: number[] = []; let next = 2, maxLoose = 0, held = 0, nan = 0, wall = performance.now(), slow = 0, maxGrip = 0, walkStall = 0, jamDoor = 0; const doorShut: Record<string, number> = {}, stall: Record<string, number> = {};
  s.step(MIN * 60, (t) => {
    if (t > next) {
      next = t + 1.5 + r() * 4; const k = r(), m = w.minds[Math.floor(r() * 3)]!, d: Vec3 = [r() - 0.5, 0, r() - 0.5];
      if (k < 0.3) { m.lastHitBy = { who: 'hero', t: w.t }; m.body.knock(d, 20 + r() * 90); }
      else if (k < 0.5) { const id = ['jar', 'radio', 'vase'][Math.floor(r() * 3)]!; s.hurl(id, [s.hero.pelvis()[0] * 0.7, 1.4, s.hero.pelvis()[2] * 0.7], m.body.chest, 5 + r() * 3); }
      else if (k < 0.62) { const f = ['f11', 'f12', 'f13', 'f14'][Math.floor(r() * 4)] as FlatId; s.cut(f, !s.power[f]); }
      else if (k < 0.72) s.hero.body.knockDown();
      else if (k < 0.9) { const p: Vec3 = [(r() - 0.5) * 5.6, 0, (r() - 0.5) * 3.2]; if (w.bodies().every((b) => b.far(p) > 1.2 && Math.hypot(b.head[0] - p[0], b.head[2] - p[2]) > 1)) { s.place(p, r() * 6.28); placed = t; } }
      else if (w.officerHere) w.officer.knock(d, 80);
    }
    if (s.hero.fallen) { const f = Math.floor(t * 2) % 4; s.input.legL = f === 0; s.input.legR = f === 2; } else s.input.legL = s.input.legR = false;
    { const k = w.bodies().filter((b) => !b.steady).length; if (k > 2 && maxLoose < 3) fast.push(...ring, `placed three loose ${w.bodies().map((b) => `${b.id} ${b.walker.mode}`)}`); maxLoose = Math.max(maxLoose, k); } ms.push(s.sim.stats().stepMs);
    for (const v of n.list()) {
      const q = st[v.id] ??= { p: v.pos, t, worst: 0, ids: new Set(), down: 0, maxV: 0 }; if (!v.pos.every(Number.isFinite)) nan++;
      q.ids.add(v.action); if (v.body === 'walking') q.down = 0; else if (!w.bodyOf(v.id)!.touchingHero) q.down += 1 / 60; q.worst = Math.max(q.worst, q.down);
    }
    for (const m of w.minds) { // wants to walk but does not
      const tries = m.body.steady && (m.body as any).want.speed > 0, k = `${m.id}`; const moved = Math.hypot(m.body.vel[0], m.body.vel[2]) > 0.1;
      stall[k] = tries && !moved ? (stall[k] ?? 0) + 1 / 60 : 0; walkStall = Math.max(walkStall, stall[k]!);
      const f = m.p.flat, asks = w.t - m.doorAsk < 0.1 && s.ctx.world.doorOpen(f) < 0.8; doorShut[f] = asks ? (doorShut[f] ?? 0) + 1 / 60 : 0; jamDoor = Math.max(jamDoor, doorShut[f]!);
    }
    const hv = Math.hypot(...s.hero.body.velocity()); ring.push(`   ${t.toFixed(2)} ${hv.toFixed(1)} y ${s.hero.pelvis()[1].toFixed(2)} ${s.hero.body.mode} ` + w.bodies().map((b) => `${b.id} ${b.mode}/${b.walker.mode} ${b.far(s.hero.pelvis()).toFixed(2)} v${Math.hypot(...b.vel).toFixed(1)}`).join(', ')); if (ring.length > 12) ring.shift();
    if (n.brakes > braked) { braked = n.brakes; fast.push(...ring.splice(0), `placed: guard fired, placed ${(t - placed).toFixed(2)} ago`); }
    if (hv > 6 && fast.length < 60) fast.push(...ring.splice(0), `${t.toFixed(2)} placed ${(t - placed).toFixed(2)} ago, hero ${hv.toFixed(1)} fallen ${s.hero.fallen} ` + w.bodies().map((b) => `${b.id} ${b.mode} ${b.far(s.hero.pelvis()).toFixed(2)}`).join(', '));
    for (const b of w.bodies()) { const q = st[b.id]!; if (q.down > 9 && Math.abs(q.down - Math.round(q.down / 5) * 5) < 0.009 && log.length < 80) log.push(`${t.toFixed(1)} ${b.id} off feet ${q.down.toFixed(0)} ${b.mode} ${(b as any).getUp.state} ${(b as any).getUp.refusal} pinned ${b.pinned} at ${b.pos.map((x) => x.toFixed(1))}`); }
    for (const m of w.minds) if (Math.abs(stall[m.id]! - 4) < 0.009) log.push(`${t.toFixed(1)} ${m.id} stalled in ${m.task?.id} at ${m.body.pos.map((x) => x.toFixed(1))} goal ${m.goal?.map((x) => x.toFixed(1))} hero ${s.hero.pelvis().map((x) => x.toFixed(1))} blocked ${m.body.blockedFor.toFixed(1)} want ${JSON.stringify((m.body as any).want)} head ${m.body.heading.toFixed(1)} path ${m.path?.length}`);
    const g = w.police === 'here' && n.police.state === 'hold'; held = g ? held + 1 / 60 : 0; maxGrip = Math.max(maxGrip, held);
  });
  wall = performance.now() - wall;
  console.log([...log, ...fast].join('\n'));
  ms.sort((a, b) => a - b); slow = ms.at(-1)!; const p99 = ms[Math.floor(ms.length * 0.99)]!, p50 = ms[ms.length >> 1]!;
  const count: Record<string, number> = {}; for (const l of s.log) { const k = l.k === 'npc:event' ? `ev ${l.e.npc} ${l.e.kind}` : l.k === 'police' ? `police ${l.e.state}` : l.k === 'npc:bark' ? 'barks' : l.k; count[k] = (count[k] ?? 0) + 1; }
  console.log(JSON.stringify({ msPerStep: +(wall / (MIN * 3600)).toFixed(2), slowestSim: +slow.toFixed(1), maxLoose, nan, longestOffFeet: Object.fromEntries(Object.entries(st).map(([k, v]) => [k, +v.worst.toFixed(1)])), walkStall: +walkStall.toFixed(1), jamDoor: +jamDoor.toFixed(1), heroMax: +s.maxHero.toFixed(1), maxGrip: +maxGrip.toFixed(1), rescued: s.sim.stats().rescued, tasks: Object.fromEntries(w.minds.map((m) => [m.id, m.tasksRun])), count }, null, 1));
  if (process.env.SOAK_LOG) (await import('node:fs')).writeFileSync(process.env.SOAK_LOG, [...log, ...fast].join('\n') + JSON.stringify({ st: Object.fromEntries(Object.entries(st).map(([k, v]) => [k, v.worst])), maxLoose, walkStall, jamDoor, heroMax: s.maxHero, brakes: n.brakes, resets: n.resets, held: maxGrip, p50, p99, ms: wall / (MIN * 3600), slow, count }, null, 1));
  expect(n.seenResets).toBe(0); expect(s.errors).toEqual([]); expect(nan).toBe(0); expect(maxLoose).toBeLessThanOrEqual(2);
  for (const v of Object.values(st)) expect(v.worst).toBeLessThan(28);
  expect(walkStall).toBeLessThan(10); expect(jamDoor).toBeLessThan(7); expect(s.maxHero).toBeLessThan(7);
  s.dispose();
}, 900000);
