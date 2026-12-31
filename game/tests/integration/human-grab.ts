/** Grabbing as a person does it: a shaky cursor, a guess at the timing, no peeking at "ready". Prints success rates. */
import type { Stage, Vec3 } from '../../src/contract';
import { createGame } from '../../src/core/game';
import { project } from '../../src/core/lens';
import type { HeroX } from '../../src/hero';
import { createRng } from '../../src/core/rng';
import { blankInput } from '../../src/input';

export async function humanGrab(o: { stage: Stage; id: string; n: number; noise?: number; seed?: number }) {
  const src = Object.assign(blankInput(), {}); const g = await createGame({ headless: true, seed: o.seed ?? 1, input: src }), c = g.ctx, h = c.hero as HeroX, rnd = createRng((o.seed ?? 1) * 77 + o.stage), noise = o.noise ?? 0.045;
  const out = { first: 0, three: 0, kept: 0, drank: 0, lost: 0, fell: 0, n: o.n, why: {} as Record<string, number> };
  const put = (x: number, z: number, yaw: number) => { h.release('L'); h.release('R'); h.body.reset([x, 0, z], yaw); };
  for (let k = 0; k < o.n; k++) {
    g.actions.start(); for (let i = 0; i < 10; i++) g.step();
    h.setStage(o.stage); (c.state as any).stage = o.stage;
    const it = () => c.world.interactables.get(o.id), p0 = it()!.gripPoint();
    const away = Math.sign(p0[0]) || 1, d = 0.5 + rnd() * 0.35, x = p0[0] - away * d, z = p0[2] + (rnd() * 2 - 1) * 0.3;
    put(x, z, Math.atan2(p0[0] - x, p0[2] - z) + (rnd() * 2 - 1) * 0.5);
    let nx = 0, nz = 0, tx = 0, tz = 0, t = 0; const start = [rnd() - 0.5, rnd() - 0.5];
    const aim = (p: Vec3, k2 = 1) => { if (t++ % 14 === 0) { tx = (rnd() * 2 - 1) * noise; tz = (rnd() * 2 - 1) * noise * 1.6; } nx += (tx - nx) * 0.15; nz += (tz - nz) * 0.15; const a = project(c, p) ?? [0, 0]; src.aim[0] = start[0]! * (1 - k2) + (a[0] + nx) * k2; src.aim[1] = start[1]! * (1 - k2) + (a[1] + nz) * k2; };
    const hold = (sec: number, side: 'handL' | 'handR', on: boolean, at: () => Vec3, ease = false) => { const N = Math.round(sec * 60); for (let i = 0; i < N; i++) { raw(side, on); aim(at(), ease ? Math.min(1, i / 24) : 1); g.step(); } };
    const raw = (s: 'handL' | 'handR', on: boolean) => { src.handL = src.handR = false; src[s] = on; };
    const last = () => { const i = it(); return i ? i.gripPoint() : p0; };
    hold(0.5, 'handR', false, last);
    let got = 0;
    for (let a = 1; a <= 3 && !got; a++) { hold(0.9 + rnd() * 0.8, 'handR', true, last, true); hold(0.7, 'handR', false, last); if (h.held('R') === o.id) got = a; }
    if (got === 1) out.first++; if (got) out.three++; else { const q = it(); if (process.env.TRACE) console.log(o.id, 'stage', o.stage, 'try', k, 'item', q?.gripPoint().map((v) => +v.toFixed(2)), 'was', p0.map((v) => +v.toFixed(2)), 'hand', h.hand('R').map((v) => +v.toFixed(2)), 'shoulder', h.chest().pos.map((v) => +v.toFixed(2)), 'held', h.held('R')); const w = !q ? 'broken' : q.gripPoint()[1] < 0.7 ? 'knocked off' : h.fallen ? 'fell' : h.held('R') ? `took ${h.held('R')}` : 'missed'; out.why[w] = (out.why[w] ?? 0) + 1; }
    if (h.fallen) out.fell++;
    if (got) {
      hold(4, 'handR', false, () => { const p = h.pelvis(); return [p[0] + away * 0.4, 1, p[2]]; });
      if (h.held('R') === o.id) out.kept++; else out.lost++;
      const m = c.state.measures; let ok = false; const off = c.bus.on('hero:drink', () => { ok = true; });
      hold(2.2, 'handR', true, () => h.head(), true); hold(0.4, 'handR', false, () => h.head()); off(); if (ok || c.state.measures > m) out.drank++;
    }
  }
  return out;
}
if (process.argv[1]?.endsWith('human-grab.ts')) {
  for (const id of ['bottle', 'glass']) for (const s of [0, 1, 2, 3] as Stage[]) console.log(id, 'stage', s, JSON.stringify(await humanGrab({ stage: s, id, n: Number(process.argv[2]) || 12 })));
}
