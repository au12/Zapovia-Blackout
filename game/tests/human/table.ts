/** Every task, by skill, device and drunk stage. `npx tsx tests/human/table.ts [n] [stages] [devices] [skills]` prints success rates. */
import type { Side, Stage, Vec3 } from '../../src/contract';
import type { WorldX } from '../../src/world';
import { Player, type Device, type Skill } from './player';

export const TASKS = ['walk table', 'grab bottle', 'grab glass', 'drink', 'walk panel', 'open door', 'wire on stud', 'main switch'] as const;
export type Task = (typeof TASKS)[number];
export type Row = Record<Task, [ok: number, n: number]> & { falls: number; sec: number };
const flat = (p: Vec3, x: number, z: number) => Math.hypot(p[0] - x, p[2] - z);
const debug = !!process.env.TRACE;

export async function trial(o: { skill: Skill; device: Device; stage: Stage; n: number; only?: Task[] }): Promise<Row> {
  const row = Object.fromEntries(TASKS.map((t) => [t, [0, 0]])) as unknown as Row; row.falls = 0; row.sec = 0;
  const p = await new Player(o.skill, o.device, 1 + o.stage).open();
  const want = (t: Task) => !o.only || o.only.includes(t), mark = (t: Task, ok: boolean) => { row[t][1]++; if (ok) row[t][0]++; else if (debug) console.log(`  FAIL ${t} ${o.skill}/${o.device}/${o.stage}: pelvis ${p.h.pelvis().map((v) => v.toFixed(2))} aim ${p.c.input.aim.map((v) => v.toFixed(2))} on ${p.keys.cursor!.on} latched ${p.h.latched('R')}/${p.h.latched('L')} hands ${p.h.held('L')}/${p.h.held('R')} handR ${p.h.hand('R').map((v) => v.toFixed(2))} falls ${p.falls} fallen ${p.h.fallen} ${p.h.fault} heading ${p.h.heading.toFixed(2)}`); };
  const item = (id: string) => () => p.c.world.interactables.get(id)?.gripPoint() ?? [0, 1, 0] as Vec3;
  const w = () => p.c.world as WorldX;
  for (let k = 0; k < o.n; k++) {
    if (want('walk table')) {
      p.begin(o.stage); const b = item('bottle')(), t0 = p.t;
      const ok = p.walk(item('bottle'), () => flat(p.h.pelvis(), b[0], b[2]) < 0.72, 30, 'bottle'); mark('walk table', ok && p.falls === 0); row.falls += p.falls; row.sec += p.t - t0;
    }
    if (want('grab bottle')) {
      if (!want('walk table')) p.begin(o.stage, [2.5 + (k % 3) * 0.06, -0.55 - (k % 4) * 0.1, Math.PI / 2]);
      if (p.h.fallen) p.up(); const got = p.take('bottle', 'R'); mark('grab bottle', got); if (!got) p.take('bottle', 'R', 5);
    }
    if (want('drink')) {
      if (p.h.held('R') !== 'bottle') { p.begin(o.stage, [2.6, -0.6, Math.PI / 2]); p.take('bottle', 'R', 5); }
      let drank = false; const off = p.c.bus.on('hero:drink', () => { drank = true; });
      p.look(() => p.h.head()); p.step(210, () => drank); off(); mark('drink', drank); p.h.setStage(o.stage); (p.c.state as { stage: Stage }).stage = o.stage;
    }
    if (want('grab glass')) { p.begin(o.stage, [2.55 + (k % 3) * 0.06, -0.8 - (k % 4) * 0.1, Math.PI / 2]); mark('grab glass', p.take('glass', 'R')); }
    if (want('walk panel')) {
      p.begin(o.stage, [2.5, -0.6, -2]); const t0 = p.t; void t0;
      const ok = p.walk(item('door-handle'), () => Math.abs(p.h.pelvis()[0]) < 0.6 && p.h.pelvis()[2] < -1.45, 34, 'door-handle'); mark('walk panel', ok && p.falls === 0); row.falls += p.falls;
    }
    const s: Side = 'L';
    if (want('open door')) {
      if (!want('walk panel')) p.begin(o.stage, [0.15, -1.6, Math.PI]); if (p.h.fallen) p.up();
      p.c.state.measures = 1; let open = false; const off = p.c.bus.on('section:open', () => { open = true; }); p.take('door-handle', s); p.step(40, () => open); off(); mark('open door', open);
    }
    if (want('wire on stud') || want('main switch')) {
      p.begin(o.stage, [0.05 + (k % 3) * 0.08, -1.66, Math.PI]); p.c.state.measures = 4; for (const c of w().panel.covers) w().panel.open(c); p.step(60);
      if (want('wire on stud')) {
        let on = ''; const off = p.c.bus.on('terminal:connect', (e) => { if (e.a === 'wire-n12') on = e.b; });
        for (let i = 0; i < 2 && p.h.held(s) !== 'wire-n12'; i++) p.take('wire-n12', s);
        if (p.h.held(s) === 'wire-n12') { p.look(item('stud-pe')); p.step(240, () => !!on); } off(); mark('wire on stud', on === 'stud-pe');
      }
      if (want('main switch')) {
        p.begin(o.stage, [0.1 + (k % 3) * 0.08, -1.66, Math.PI]); p.c.state.measures = 4; for (const c of w().panel.covers) w().panel.open(c); p.step(60);
        const sw = () => (p.c.circuit as unknown as { switchState(s: string): string }).switchState('main'), was = sw(); p.take('lever-main', 'R', 3); p.step(80, () => sw() !== was); mark('main switch', sw() !== was);
      }
    }
  }
  p.g.dispose(); return row;
}
if (process.argv[1]?.endsWith('table.ts')) {
  const [n = '4', st = '0123', dev = 'trackpad,mouse', sk = 'clumsy,average,good'] = process.argv.slice(2), only = process.env.ONLY?.split(',') as Task[] | undefined;
  const list = only ?? [...TASKS]; console.log(['skill', 'device', 'st', ...list, 'falls'].join(' | '));
  for (const skill of sk.split(',') as Skill[]) for (const device of dev.split(',') as Device[]) for (const s of st) {
    const r = await trial({ skill, device, stage: Number(s) as Stage, n: Number(n), only });
    console.log([skill, device, s, ...list.map((t) => `${r[t][0]}/${r[t][1]}`), r.falls, r['walk table'][1] ? `${(r.sec / r['walk table'][1]).toFixed(1)}s` : ''].join(' | '));
  }
}
