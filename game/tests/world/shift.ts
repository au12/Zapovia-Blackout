/** A whole shift played with keys and cursor only: real body, real neighbors, real wires. */
import type { Side, Vec3 } from '../../src/contract';
import type { HeroX } from '../../src/hero';
import type { WorldX } from '../../src/world';
import { Bot, type Script } from '../bot';
import { project } from '../../src/core/lens';

const DT = 1 / 60;
const hero = (b: Bot) => b.ctx.hero as HeroX;
export const look = (b: Bot, p: Vec3) => { const a = project(b.ctx, p); if (a) b.aim = [Math.max(-0.98, Math.min(0.98, a[0])), Math.max(-0.98, Math.min(0.98, a[1]))]; };
export function* up(b: Bot): Script { // A then D until he stands
  for (let n = 0, s = false; hero(b).fallen && n < 60; n++, s = !s) { b.letGo(); if (s) b.legR = true; else b.legL = true; for (let i = 0; i < 14; i++) yield; b.legL = b.legR = false; for (let i = 0; i < 16; i++) yield; }
}
/** the way the controls lead describes: hold a leg half a second, wait for both feet, then the other */
export function* walk(b: Bot, x: number, z: number, near = 0.25, sec = 60): Script {
  b.note = `walk to ${x},${z}`; let left = true;
  for (let t = sec; t > 0;) {
    if (hero(b).fallen) yield* up(b);
    const p = b.ctx.hero.pelvis(), dx = x - p[0], dz = z - p[2], d = Math.hypot(dx, dz); if (d < near) break;
    const to: Vec3 = d > 0.6 ? [x, 0.02, z] : [p[0] + (dx / d) * 0.9, 0.02, p[2] + (dz / d) * 0.9]; /* the floor there: a point in the air lands behind him when he walks toward the camera */ look(b, to);
    const hold = Math.min(0.5, 0.22 + d * 0.4), beat = b.ctx.state.stage === 3;
    if (beat) { for (let i = 0; i < 200; i++) { const s = Math.sin((2 * Math.PI * b.ctx.state.time) / 4.8); if (left ? s > 0.1 : s < -0.1) break; yield; t -= DT; } }
    for (let h = hold; h > 0; h -= DT, t -= DT) { look(b, to); if (left) b.legL = true; else b.legR = true; yield; }
    b.legL = b.legR = false; left = !left;
    for (let i = 0; i < 90; i++, t -= DT) { look(b, to); yield; const l = hero(b).body.legs; if (i > 4 && l.L.phase === 'stand' && l.R.phase === 'stand') break; }
  }
  b.letGo(); yield* b.wait(0.3);
}
/** shuffle on the spot until he faces a point */
export function* face(b: Bot, p: Vec3): Script {
  b.note = 'turn'; let left = true;
  for (let n = 0; n < 10; n++) {
    if (hero(b).fallen) yield* up(b);
    const q = b.ctx.hero.pelvis(), d = Math.atan2(p[0] - q[0], p[2] - q[2]) - b.ctx.hero.heading; if (Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) < 0.3) break;
    if (b.ctx.state.stage === 3) for (let i = 0; i < 200; i++) { const s = Math.sin((2 * Math.PI * b.ctx.state.time) / 4.8); if (left ? s > 0.1 : s < -0.1) break; yield; }
    for (let h = 0.26; h > 0; h -= DT) { look(b, p); if (left) b.legL = true; else b.legR = true; yield; }
    b.legL = b.legR = false; left = !left; for (let i = 0; i < 45; i++) { look(b, p); yield; }
  }
  b.letGo(); yield* b.wait(0.3);
}
/** back to the cabinet when somebody has pushed him off it */
let post: { x: number; z: number; look: Vec3 } | null = null;
const PANEL_AT = { x: 0.05, z: -1.65, look: [0, 1.3, -2.3] as Vec3 }, TABLE = { x: 2.62, z: -0.7, look: [3.1, 1, -0.7] as Vec3 }, STAND = { x: -2.62, z: -1.15, look: [-3.1, 1, -1.17] as Vec3 };
function* backTo(b: Bot): Script { if (hero(b).fallen) yield* up(b); if (!post) return; const p = b.ctx.hero.pelvis(); if (Math.hypot(p[0] - post.x, p[2] - post.z) > 0.45) { b.letGo(); yield* walk(b, post.x, post.z, 0.22); } yield* face(b, post.look); }
function* at(b: Bot, p: typeof PANEL_AT): Script { post = p; yield* backTo(b); }
const btn = (b: Bot, s: Side, v: boolean) => { if (s === 'L') b.handL = v; else b.handR = v; };
export function* take(b: Bot, s: Side, id: string, tries = 6): Script {
  for (let n = 0; n < tries && b.ctx.hero.held(s) !== id; n++) {
    yield* backTo(b); if (n > 1 && post) { b.letGo(); yield* walk(b, post.x, post.z, 0.12, 12); yield* face(b, post.look); } // out of reach: step closer, as anyone would
    if (b.ctx.hero.held(s)) yield* b.tap(s); b.note = `take ${id} with ${s}, try ${n + 1}`;
    btn(b, s, true); let ok = 0;
    for (let t = 0; t < 3.5 && ok < 0.12; t += DT) { const it = b.ctx.world.interactables.get(id); if (!it) throw new Error(`no "${id}"`); look(b, it.gripPoint()); yield; ok = hero(b).target(s)?.ready && hero(b).target(s)?.id === id ? ok + DT : 0; }
    btn(b, s, false); for (let i = 0; i < 40; i++) yield;
  }
  if (b.ctx.hero.held(s) !== id) throw new Error(`could not take "${id}" (${s}); shoulder at ${b.ctx.hero.chest().pos.map((v) => v.toFixed(2))}, hand ${b.ctx.hero.hand(s).map((v) => v.toFixed(2))}`);
}
/** press a handle until it has answered */
export function* pull(b: Bot, s: Side, id: string, done: () => boolean, tries = 6): Script {
  for (let n = 0; n < tries && !done(); n++) {
    yield* backTo(b); b.note = `pull ${id}`; if (b.ctx.hero.held(s)) yield* b.tap(s); btn(b, s, true); let ok = 0;
    for (let t = 0; t < 3.5 && ok < 0.12 && !done(); t += DT) { const it = b.ctx.world.interactables.get(id); if (!it) break; look(b, it.gripPoint()); yield; ok = hero(b).target(s)?.ready ? ok + DT : 0; }
    btn(b, s, false); for (let i = 0; i < 50 && !done(); i++) yield;
  }
  if (!done()) throw new Error(`"${id}" did not answer; hand ${b.ctx.hero.hand(s).map((v) => v.toFixed(2))}`);
}
export function* drinkTo(b: Bot, s: Side, total: number): Script {
  for (let n = 0; n < 10 && b.ctx.state.measures < total; n++) {
    b.note = `drink to ${total}`; if (hero(b).fallen) yield* up(b); const was = b.ctx.state.measures; btn(b, s, true);
    for (let t = 0; t < 4 && b.ctx.state.measures === was; t += DT) { look(b, b.ctx.hero.head()); yield; }
    for (let t = 0; t < 0.8; t += DT) { const c = b.ctx.hero.chest().pos; look(b, [c[0], c[1] - 0.3, c[2] - 0.4]); yield; }
    btn(b, s, false); yield* b.wait(0.3);
  }
  if (b.ctx.state.measures < total) throw new Error(`only ${b.ctx.state.measures} of ${total} measures`);
}
export function* carry(b: Bot, s: Side, to: string, done: () => boolean, sec = 6): Script {
  for (let n = 0; n < 4 && !done(); n++) {
    yield* backTo(b); b.note = `carry to ${to}`; btn(b, s, true);
    for (let t = 0; t < sec && !done(); t += DT) { look(b, b.ctx.world.interactables.get(to)!.gripPoint()); yield; }
    btn(b, s, false); yield* b.wait(0.4);
  }
  if (!done()) throw new Error(`nothing joined at ${to}; hand ${b.ctx.hero.hand(s).map((v) => v.toFixed(2))}`);
}
export function* drag(b: Bot, s: Side, id: string, dy: number, done: () => boolean): Script {
  for (let n = 0; n < 6 && !done(); n++) {
    yield* take(b, s, id); btn(b, s, true); const p = b.ctx.world.interactables.get(id)!.gripPoint(); b.note = `drag ${id} ${dy}`;
    for (let t = 0; t < 2.5 && !done(); t += DT) { look(b, [p[0], p[1] + dy * Math.min(1, t * 2), p[2]]); yield; }
    btn(b, s, false); yield* b.wait(0.25); yield* b.tap(s);
  }
  if (!done()) throw new Error(`lever ${id} did not move`);
}
export function* shift(b: Bot, proper = false): Script {
  const w = b.ctx.world as WorldX, has = (id: string) => w.interactables.has(id), c = b.ctx.circuit as any, to = proper ? 'stud-n12' : 'stud-pe';
  yield* at(b, TABLE); yield* take(b, 'R', 'bottle'); yield* drinkTo(b, 'R', 1);
  yield* at(b, PANEL_AT); yield* pull(b, 'L', 'door-handle', () => has('cover-flats'));
  yield* drinkTo(b, 'R', 2); yield* pull(b, 'L', 'cover-flats', () => has('stud-n12'));
  yield* take(b, 'L', 'wire-n12'); yield* carry(b, 'L', to, () => w.panel.ends.get('wire-n12')!.clamped);
  if (proper) { yield* at(b, STAND); yield* take(b, 'L', 'tape'); yield* at(b, PANEL_AT); yield* carry(b, 'L', to, () => w.panel.taped.has(to), 8); yield* b.tap('L'); }
  yield* b.until(() => c.switchState('main') === 'tripped', 3);
  yield* drinkTo(b, 'R', 4); yield* pull(b, 'L', 'cover-main', () => has('lever-main'));
  yield* drag(b, 'L', 'lever-main', -0.2, () => c.switchState('main') === 'off'); yield* drag(b, 'L', 'lever-main', 0.2, () => c.switchState('main') === 'on');
  // act 5: the light burns, the fuse blows, a spare goes in, Tikhon comes to look
  const f = w.fuse!, over = () => b.ctx.state.phase !== 'play'; if (b.ctx.hero.held('L')) yield* b.tap('L');
  yield* b.until(() => f.blown, 25);
  for (let n = 0; n < 3 && !f.good; n++) { yield* at(b, STAND); yield* take(b, 'L', 'fuse-spare'); yield* at(b, PANEL_AT); yield* carry(b, 'L', 'fuse-holder', () => f.good, 8); }
  for (let n = 0; n < 4 && !over(); n++) {
    if (c.switchState('f12') !== 'on') { yield* at(b, PANEL_AT); if (b.ctx.hero.held('L')) yield* b.tap('L'); yield* drag(b, 'L', 'breaker-f12', 0.2, () => c.switchState('f12') === 'on'); }
    const rung: string[] = [], off = b.ctx.bus.on('prop:use', (e) => { if (e.id.startsWith('bell-')) rung.push(e.id); }); yield* at(b, { x: 2.75, z: -1.6, look: w.interactables.get('bell-f12')!.gripPoint() }); if (b.ctx.hero.held('L')) yield* b.tap('L'); yield* pull(b, 'L', 'bell-f12', () => rung.length > 0 || over()); off(); b.note = 'waiting for Tikhon'; yield* b.wait(0.2);
    yield* b.until(() => over() || c.switchState('f12') !== 'on', 45);
  }
}
