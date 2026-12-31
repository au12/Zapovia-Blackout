/** Five minutes on the landing as a play: who does what when, in words, with sketches. `npx tsx tests/npc/timeline.ts [sec] [outdir] [seed]` */
import { mkdirSync, writeFileSync } from 'node:fs';
import type { FlatId, Vec3 } from '../../src/contract';
import { createGame } from '../../src/core/game';
import type { NpcX } from '../../src/npc';
import { cameraPose } from '../../src/core/lens';
import { DOORS, ROOM } from '../../src/layout';
import type { HeroX } from '../../src/hero';

const SEC = Number(process.argv[2] ?? 300), OUT = process.argv[3] ?? '/home/claude/zb/npc/tl', SEED = Number(process.argv[4] ?? 1), EVERY = Number(process.argv[5] ?? 0), FROM = Number(process.argv[6] ?? 0);
const g = await createGame({ headless: true, seed: SEED }), c = g.ctx, n = c.npc as NpcX, h = c.hero as HeroX; g.actions.start(); mkdirSync(OUT, { recursive: true });
const at = (x: number, z: number, look: Vec3) => { h.release('L'); h.release('R'); h.body.reset([x, 0, z], Math.atan2(look[0] - x, look[2] - z)); };
const power = (f: FlatId, on: boolean) => { const k = c.circuit as any; k.setSwitch?.(f, on); };
const main = (on: boolean) => (c.circuit as any).setSwitch?.('main', on);
const PANEL: Vec3 = [0, 1.4, -2.3], drink = () => c.bus.emit('hero:drink', { total: c.state.measures + 1 });
/** what the player does; the neighbors do the rest */
const plot: [number, string, () => void][] = [
  [14, 'He rings flat 12.', () => { at(2.2, -1.55, [2.3, 1, -2.3]); c.bus.emit('prop:use', { id: 'bell-dead', by: 'hero' }); }], [34, 'He looks at the cabinet.', () => at(0, -1.6, PANEL)],
  [52, 'He plays with the accordion.', () => { at(1.2, 1.2, [0, 1, 0]); c.bus.emit('prop:use', { id: 'accordion', by: 'hero' }); }], [58, 'Again.', () => c.bus.emit('prop:use', { id: 'accordion', by: 'hero' })],
  [80, 'First measure.', drink], [84, 'At the cabinet.', () => at(0, -1.6, PANEL)], [100, 'Second measure.', drink], [112, 'He falls over.', () => h.body.knockDown()],
  [135, 'A spark, then everything goes dark.', () => { at(0, -1.6, PANEL); c.bus.emit('spark', { pos: PANEL, power: 0.8 }); main(false); }], [175, 'Light again.', () => main(true)],
  [190, 'He takes Valya\'s pan.', () => { const it = c.world.interactables.get('pan'); if (it) { at(1, 0.8, [0, 1, 2]); c.sim.setPose(it.body, [1.6, 0.2, 1.1]); c.bus.emit('hero:grab', { side: 'R', id: 'pan' }); c.bus.emit('hero:release', { side: 'R', id: 'pan' }); } }],
  [225, 'He throws a boot.', () => { const it = c.world.interactables.get('boot'), v = n.town.minds.find((m) => n.town.onLanding(m.body.pos)); if (it && v) { c.bus.emit('hero:grab', { side: 'R', id: 'boot' }); const p = h.head(), q = v.body.chest, d = Math.hypot(q[0] - p[0], q[2] - p[2]) || 1; c.sim.setPose(it.body, [p[0] + (q[0] - p[0]) / d * 0.7, 1.4, p[2] + (q[2] - p[2]) / d * 0.7]); c.sim.setVel(it.body, [(q[0] - p[0]) / d * 7, 1.2, (q[2] - p[2]) / d * 7]); c.bus.emit('hero:release', { side: 'R', id: 'boot' }); } }],
  [255, 'Another blackout.', () => { at(0, -1.6, PANEL); main(false); }],
];
const lines: string[] = [], say = (s: string) => lines.push(`${String(Math.floor(c.state.time / 60)).padStart(2, '0')}:${(c.state.time % 60).toFixed(1).padStart(4, '0')}  ${s}`);
const N: Record<string, string> = { valya: 'Valya', tikhon: 'Tikhon', olga: 'Olga', officer: 'Officer', hero: 'Gennady' };
c.bus.on('subtitle', (e) => say(`   ${(e as any).name ?? N[e.who]}: "${e.truth}"`)); c.bus.on('npc:event', (e) => say(`${N[e.npc]} ${e.kind}${e.about ? ` (${N[e.about]})` : ''}`)); c.bus.on('heat', (e) => say(`-- anger ${e.level}: ${e.reason}`)); c.bus.on('police', (e) => say(`-- police ${e.state}`)); c.bus.on('hero:fall', () => say('Gennady is on the floor'));
/* measures of believability */
const q: Record<string, { p: Vec3; h: number; dir: number; flips: number[]; jit: number; spin: number; jump: number; task: string; talk: string }> = {}, bad: string[] = []; const tally: Record<string, number[]> = {}; let block = 0, close = 0, steps = 0, out3 = 0, phase = '', idle = 0;
const frames: string[] = [];
function sketch(note: string) {
  const W = 420, H = 250, o: Vec3 = [0.4, 4.4, 5.6], look: Vec3 = [0, 0.6, -0.5], f = norm(sub(look, o)), r = norm(cross(f, [0, 1, 0])), u = cross(r, f), pr = (p: ArrayLike<number>) => { const d: Vec3 = [p[0]! - o[0], p[1]! - o[1], p[2]! - o[2]], z = dot(d, f); return [W / 2 + (dot(d, r) / z) * 330, H / 2 - (dot(d, u) / z) * 330, z] as const; };
  const poly = (ps: Vec3[], fill: string) => `<polygon points="${ps.map((p) => pr(p).slice(0, 2).map((v) => v.toFixed(1)).join(',')).join(' ')}" fill="${fill}" stroke="#555" stroke-width=".6"/>`, R = ROOM; let s = `<rect width="${W}" height="${H}" fill="#e9e4d8"/>` + poly([[R.minX, 0, R.minZ], [R.maxX, 0, R.minZ], [R.maxX, 0, R.maxZ], [R.minX, 0, R.maxZ]], '#cfc6b2') + poly([[R.minX, 0, R.minZ], [R.maxX, 0, R.minZ], [R.maxX, 2.4, R.minZ], [R.minX, 2.4, R.minZ]], '#b9c7bd') + poly([[-0.55, 0.95, R.minZ], [0.55, 0.95, R.minZ], [0.55, 1.85, R.minZ], [-0.55, 1.85, R.minZ]], '#7d8a80');
  for (const d of ['f11', 'f12', 'f13'] as FlatId[]) { const D0 = DOORS[d], k = c.world.doorOpen(d), sx = Math.cos(D0.yaw) * 0.45, sz = -Math.sin(D0.yaw) * 0.45; s += poly([[D0.pos[0] - sx, 0, D0.pos[2] - sz], [D0.pos[0] + sx, 0, D0.pos[2] + sz], [D0.pos[0] + sx, 2.05, D0.pos[2] + sz], [D0.pos[0] - sx, 2.05, D0.pos[2] - sz]], k > 0.05 ? '#3a2c22' : '#8a5a3a'); if (k > 0.05 && k < 0.9) { const w2 = 1 - k * 0.8; s += poly([[D0.pos[0] - sx, 0, D0.pos[2] - sz], [D0.pos[0] - sx + 2 * sx * w2, 0, D0.pos[2] - sz + 2 * sz * w2], [D0.pos[0] - sx + 2 * sx * w2, 2.05, D0.pos[2] - sz + 2 * sz * w2], [D0.pos[0] - sx, 2.05, D0.pos[2] - sz]], '#8a5a3a'); } }
  const who: [string, any, string][] = [['hero', (c.sim as any).heroCharacter, '#2b59a8'], ['valya', n.town.mind('valya')!.body.char, '#b23a48'], ['tikhon', n.town.mind('tikhon')!.body.char, '#4a7a3a'], ['olga', n.town.mind('olga')!.body.char, '#8a4fa0']]; if (n.town.officerHere) who.push(['officer', n.town.officer.char, '#333']);
  who.sort((a, b) => pr([...part(b[1], 'pelvis')])[2] - pr([...part(a[1], 'pelvis')])[2]);
  for (const [id, ch, col] of who) { const P = (k: string) => { const p = part(ch, k); return pr([p[0]!, p[1]!, p[2]!]); }; if (id !== 'hero' && id !== 'officer') { const m = n.town.mind(id as any)!; if (n.town.inside(m, m.body.pos) && c.world.doorOpen(m.p.flat) < 0.05) continue; }
    const bone = (a: string, b: string, w: number) => { const x = P(a), y = P(b); s += `<line x1="${x[0].toFixed(1)}" y1="${x[1].toFixed(1)}" x2="${y[0].toFixed(1)}" y2="${y[1].toFixed(1)}" stroke="${col}" stroke-width="${(w * 330 / x[2]).toFixed(1)}" stroke-linecap="round"/>`; };
    for (const e of ['l', 'r']) { bone('pelvis', `thigh_${e}`, 0.13); bone(`thigh_${e}`, `shin_${e}`, 0.12); bone(`shin_${e}`, `foot_${e}`, 0.1); } bone('pelvis', 'spine_upper', 0.27); bone('spine_upper', 'neck', 0.16); for (const e of ['l', 'r']) { bone('spine_upper', `upperarm_${e}`, 0.1); bone(`upperarm_${e}`, `forearm_${e}`, 0.09); bone(`forearm_${e}`, `hand_${e}`, 0.08); }
    const hd = part(ch, 'head'), c0 = pr([hd[0]!, hd[1]!, hd[2]!]), z = turn([hd[3]!, hd[4]!, hd[5]!, hd[6]!], [0, 0, 0.2]), nose = pr([hd[0]! + z[0], hd[1]! + z[1], hd[2]! + z[2]]); s += `<circle cx="${c0[0].toFixed(1)}" cy="${c0[1].toFixed(1)}" r="${(0.13 * 330 / c0[2]).toFixed(1)}" fill="#e8b48c" stroke="${col}" stroke-width="1.5"/><line x1="${c0[0].toFixed(1)}" y1="${c0[1].toFixed(1)}" x2="${nose[0].toFixed(1)}" y2="${nose[1].toFixed(1)}" stroke="#111" stroke-width="2.4"/>`;
    const v = n.list().find((x) => x.id === id); if (v) { const e = v.emotion, face = e.surprise > 0.4 ? '!' : e.anger > 0.6 ? '#' : e.fear > 0.6 ? '~' : ''; s += `<text x="${c0[0].toFixed(1)}" y="${(c0[1] - 12).toFixed(1)}" font-size="9" font-family="sans-serif" text-anchor="middle" fill="${col}">${id} ${v.action.replace(/&/g, '')}${v.holding ? ` [${v.holding}]` : ''} ${face}${v.talk > 0.5 ? ' "..."' : ''}</text>`; } }
  frames.push(`<g>${s}<text x="6" y="14" font-size="11" font-family="sans-serif">${note.replace(/[<&]/g, '')}</text></g>`);
}
function part(ch: any, k: string): Float32Array { const i = ch.rig.partIndex(k) * 7; return ch.poseCurr.subarray(i, i + 7); }
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], norm = (a: Vec3): Vec3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
function turn(r: number[], v: Vec3): Vec3 { const [x, y, z, w] = r as [number, number, number, number], t: Vec3 = [2 * (y * v[2] - z * v[1]), 2 * (z * v[0] - x * v[2]), 2 * (x * v[1] - y * v[0])]; return [v[0] + w * t[0] + y * t[2] - z * t[1], v[1] + w * t[1] + z * t[0] - x * t[2], v[2] + w * t[2] + x * t[1] - y * t[0]]; }

let k = 0, shot = FROM; const wall = performance.now();
for (let i = 0; i < SEC * 60 && c.state.phase === 'play'; i++) {
  const t = c.state.time; while (k < plot.length && plot[k]![0] <= t) { say(`*** ${plot[k]![1]}`); plot[k++]![2](); }
  if (h.fallen) { const f = Math.floor(t * 2) % 4; c.input.legL = f === 0; c.input.legR = f === 2; (g as any); } g.step(); steps++;
  const d = n.town.director; if (d.phase !== phase) { phase = d.phase; say(`== ${phase}${d.crisis ? ` (${d.crisis.id})` : ''}`); }
  let out = 0; const cam = cameraPose(c).pos, hp = h.pelvis(); let cover = false;
  for (const m of n.town.minds) {
    const b = m.body, s = q[m.id] ??= { p: b.pos, h: b.heading, dir: 0, flips: [], jit: 0, spin: 0, jump: 0, task: '', talk: '' }, id = m.task?.id ?? '', move = Math.hypot(b.pos[0] - s.p[0], b.pos[2] - s.p[2]), dh = Math.atan2(Math.sin(b.heading - s.h), Math.cos(b.heading - s.h));
    if (move > 0.12 && b.steady) { s.jump++; bad.push(`${t.toFixed(1)} ${m.id} jumped ${move.toFixed(2)} m in ${id}`); } if (Math.abs(dh) > 0.004) { const sg = Math.sign(dh); if (s.dir && sg !== s.dir) s.flips.push(t); s.dir = sg; } while (s.flips.length && t - s.flips[0]! > 2) s.flips.shift(); if (s.flips.length > 5) { s.jit++; bad.push(`${t.toFixed(1)} ${m.id} jitters in ${id}`); s.flips = []; }
    if (move < 0.004 && n.town.onLanding(b.pos)) s.spin += Math.abs(dh); if (n.town.onLanding(b.pos)) { out++; if (b.steady && !b.idle) idle++; const l = Math.hypot(hp[0] - cam[0], hp[2] - cam[2]) || 1, px = b.pos[0] - cam[0], pz = b.pos[2] - cam[2], al = (px * (hp[0] - cam[0]) + pz * (hp[2] - cam[2])) / l; if (al > 0 && al < l - 0.2 && Math.abs(px * (hp[2] - cam[2]) - pz * (hp[0] - cam[0])) / l < 0.4) cover = true; if (b.far(hp) < 0.6) close++; }
    if (id !== s.task) { if (id && !id.startsWith('with:')) say(`${N[m.id]} -> ${id}`); s.task = id; } s.p = [...b.pos]; s.h = b.heading;
  }
  (tally[d.phase === 'crisis' ? 'crisis' : d.phase === 'calm' ? 'calm' : 'normal'] ??= [0, 0, 0, 0])[out]!++; if (cover) block++; if (out === 3) out3++;
  if (EVERY && t >= shot && frames.length < 24) { shot += EVERY; sketch(`${t.toFixed(1)} s`); }
}
const mins = steps / 3600, sum = { min: +mins.toFixed(2), covers_view: `${((100 * block) / steps).toFixed(1)}%`, closer_than_60cm: `${((100 * close) / steps / 3).toFixed(1)}%`, out_0123_percent: Object.fromEntries(Object.entries(tally).map(([k, v]) => [k, v.map((x) => Math.round((100 * x) / v.reduce((a, b) => a + b, 0)))])), all_three_out: `${((100 * out3) / steps).toFixed(0)}%`, jitter: Object.fromEntries(Object.entries(q).map(([a, s]) => [a, s.jit])), jumps: Object.values(q).reduce((a, s) => a + s.jump, 0), spinTurns: Object.fromEntries(Object.entries(q).map(([a, s]) => [a, +(s.spin / 6.283).toFixed(1)])), resets: n.resets, seenResets: n.seenResets, brakes: n.brakes, falls: Object.fromEntries(n.town.minds.map((m) => [m.id, m.falls])), tasks: Object.fromEntries(n.town.minds.map((m) => [m.id, m.tasksRun])), msPerStep: +((performance.now() - wall) / steps).toFixed(2), errors: g.errors.map((e) => `${e.where} ${e.text.slice(0, 300)} x${e.n}`) };
writeFileSync(`${OUT}/timeline-${SEED}.txt`, lines.join('\n') + '\n\n' + bad.join('\n') + '\n' + JSON.stringify(sum, null, 1)); console.log(process.env.QUIET ? '' : lines.join('\n')); console.log(bad.slice(0, 40).join('\n')); console.log(JSON.stringify(sum));
if (frames.length) { const cols = 4, rows = Math.ceil(frames.length / cols), svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${cols * 424}" height="${rows * 254}"><rect width="100%" height="100%" fill="#222"/>${frames.map((f, i) => `<svg x="${(i % cols) * 424 + 2}" y="${Math.floor(i / cols) * 254 + 2}" width="420" height="250">${f}</svg>`).join('')}</svg>`; writeFileSync(`${OUT}/sheet.svg`, svg); }
g.dispose(); process.exit(0);
