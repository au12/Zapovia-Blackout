/** What a neighbor may do next. Each task scores itself from needs, moods and memories; the highest wins. How it goes is a script. */
import type { ActorId, Ctx, FlatId, Vec3 } from '../contract';
import { DOORS, PANEL, ROOM } from '../layout';
import type { HeroX } from '../hero';
import { job } from '../rules/job';
import { bored } from '../comedy/bored';
import { atDoor } from './nav';
import { DT, face, say, scripted, wait, walkBoth, walkTo, type Script } from './script';
import type { Mind, Task, Town } from './town';
import { flat, wrap, type Gesture, type Neighbor } from './types';

export const CALL_SEC = 9;
const AT_PANEL: Vec3 = [PANEL.pos[0] + 0.25, 0, ROOM.minZ + 0.62];
/** how each one passes the time by the front door */
const IDLE: Record<Neighbor, Gesture[]> = { valya: ['hips', 'fold', 'behind', 'none'], tikhon: ['squat', 'squat', 'behind', 'lean'], olga: ['fold', 'write', 'hips', 'lean'] };
const FETCH: Record<Neighbor, string> = { valya: 'cup', tikhon: 'cup', olga: 'notebook' };
const hot = (m: Mind, a: ActorId): number => m.grudge[a] / 100;
export const heroX = (c: Ctx): HeroX => c.hero as HeroX;
export const hasPhone = (_w: Town, m: Mind): boolean => m.item === 'olga-phone';
/** can be drawn into something */
const free = (w: Town, o: Mind): boolean => o.body.steady && !o.task?.firm && (o.task?.score ?? 0) < 40 && w.t > o.sulkUntil && o.fear < 35;

/** candidate tasks with their scores, best first */
export function options(w: Town, m: Mind): Task[] {
  const c = w.c, hero = heroX(c), b = m.body, out: Task[] = [], f = m.p.flat, lvl = w.level, hp = hero.pelvis(), dir = w.director, id = m.id;
  const ready = (k: string) => w.t > (m.cool.get(k) ?? 0), rest = (k: string, sec: number) => { m.cool.set(k, w.t + sec); };
  const add = (o: Omit<Task, 'step'>, s: () => Script) => { if (o.score > 0 && ready(o.id)) out.push(scripted(o, s)); };
  const rnd = (a: number, z: number) => a + c.rng() * (z - a), pick = <T>(l: readonly T[]): T => l[Math.floor(c.rng() * l.length)]!;
  const others = w.minds.filter((o) => o !== m), inside = w.inside(m, b.pos), full = !inside && dir.overstayed(id), roam = inside ? dir.mayStandAbout(id) : !full, sober = c.state.stage === 0;
  const idle = () => { m.look = m.idleLook(w); }, hands = () => (m.candle ? 'candle' : 'none') as Gesture;
  /** task about him: one neighbor at a time, and a rest after */
  const his = (o: Omit<Task, 'step'>, s: () => Script) => { if (dir.mayTalkToHim(id)) { const e = o.end; add({ ...o, end() { e?.(); dir.end(id); } }, function* () { dir.begin(id); return yield* s(); }); } };

  const y0 = w.toy?.id === 'switch-landing' ? w.toy : null;
  /* life goes on behind the door */
  add({ id: 'home', mood: 'calm', score: full ? 46.5 : 10, max: rnd(12, 22) }, function* () {
    if (!(yield* walkTo(w, m, w.home(m, 1.25), 0.2))) return false;
    for (;;) { b.stand(DOORS[f].yaw + rnd(-1.3, 1.3)); w.pose(m, m.candle ? 'candle' : pick(['none', 'fiddle', 'fold', 'none'] as const)); if (lvl >= 1 && m.grudge.hero > 12) w.bark(id, 'mutter', hot(m, 'hero') * 0.6, 22); yield* wait(rnd(3, 7), idle); }
  });

  /* the door opens a crack, an eye, then either a step out or the door again */
  if (inside && m.fear < 45) add({ id: 'peek', mood: 'curious', score: 17 + m.nosy * 0.3, max: 16 }, function* () {
    rest('peek', rnd(22, 38)); if (!(yield* walkTo(w, m, atDoor(f, -0.62, 0.12), 0.16))) return false;
    face(m, DOORS[f].pos); yield* wait(rnd(0.3, 0.8), idle); w.ajar(m, 0.5); w.tell(id, 'peek');
    yield* walkTo(w, m, atDoor(f, -0.4, 0.15), 0.1, 0.5, 2, () => 'hero'); b.stand(DOORS[f].yaw); w.pose(m, m.candle ? 'candle' : 'none');
    yield* wait(rnd(1.4, 2.4), () => { m.look = 'hero'; }); if (!sober || w.t > 20) w.bark(id, 'curious', 0, 25); m.nosy = Math.max(0, m.nosy - 12);
    yield* wait(rnd(1.5, 3), () => { m.look = 'hero'; }); if (roam && w.t > 12) m.cool.set('hang', 0);
  });

  /* standing about by her own door, the way she does it */
  if (roam && lvl < 5 && m.fear < 25) add({ id: 'hang', mood: 'calm', score: (w.t > 8 ? 15 : 0) + (w.dark.size > 1 && m.candle ? 20 : 0) + m.nosy * 0.08, max: rnd(22, 38) }, function* () {
    const side = pick([-0.72, 0.72]), at = w.spot(m, atDoor(f, 0.36, side), 1.5); w.pose(m, hands()); if (inside) { w.ajar(m, 0.45); yield* wait(0.8, () => { m.look = 'hero'; }); }
    if (!(yield* walkTo(w, m, at, 0.16))) return false; m.nosy = Math.max(0, m.nosy - 15);
    for (let n = 0; n < 5; n++) {
      const g = m.candle ? 'candle' : pick(IDLE[id]); b.stand(DOORS[f].yaw + rnd(-0.4, 0.4)); yield* wait(0.9, idle); w.pose(m, g); b.low = g === 'squat';
      yield* wait(rnd(4, 8), idle); if (g === 'squat') yield* wait(rnd(3, 7), idle); b.low = false; if (b.far(hero.pelvis()) < 1.15 || w.inView(b.pos)) { const q = w.spot(m, atDoor(f, 0.4, side), 1.5); if (flat(q, b.pos) > 0.4) { w.pose(m, hands()); yield* walkTo(w, m, q, 0.16); } }
    }
    w.pose(m, hands());
  });
  /* goes in for something and comes back with it */
  if (roam && !m.candle && lvl < 4 && m.fear < 20 && w.t > 25) add({ id: 'fetch', mood: 'calm', score: 15.5, max: 60 }, function* () {
    rest('fetch', rnd(55, 90)); w.tell(id, 'fetch'); if (!(yield* walkTo(w, m, w.home(m, 1.3), 0.2))) return false; b.stand(DOORS[f].yaw + 2.6); w.pose(m, 'fiddle'); yield* wait(rnd(2.5, 4));
    m.prop = FETCH[id]; w.pose(m, m.prop === 'cup' ? 'offer' : 'carry'); const to = w.spot(m, atDoor(f, 0.5, pick([-0.6, 0.6])), 1.4); if (!(yield* walkTo(w, m, to, 0.16))) return false; b.stand(DOORS[f].yaw);
    const o = others.find((x) => free(w, x) && w.onLanding(x.body.pos) && m.grudge[x.id] < 20 && x.task?.id === 'hang');
    if (id === 'valya' && o) { w.pair(m, o, 0.95, o.body.pos); const s = join(w, m, o, 34); if (yield* walkTo(w, m, m.spot!, 0.18, undefined, 9, () => o.id)) { face(m, o.body.pos); face(o, b.pos); o.look = id; yield* say(w, m, 'offer', 0, o.id, 'offer', 'offer', 0.5); m.prop = null; o.prop = 'cup'; w.pose(m, 'none'); w.pose(o, 'offer'); o.trust[id] += 6; yield* say(w, o, 'thanks', 0, id, 'offer', 'sip', 0.8); yield* wait(3, () => { m.look = o.id; o.look = null; }); o.prop = null; w.pose(o, 'none'); } s(); return; }
    if (id === 'valya' && sober && dir.mayTalkToHim(id) && m.grudge.hero < 25) { dir.begin(id); yield* walkTo(w, m, () => near(w, m, hero.pelvis(), 1.25), 0.25, undefined, 9, () => 'hero'); face(m, hero.pelvis()); yield* say(w, m, 'offer', 0, 'hero', 'offer', 'offer', 1.6); w.tell(id, 'offer', 'hero'); yield* say(w, m, 'bye', 0, 'hero', 'shrug'); dir.end(id); return; }
    for (let n = 0; n < 3; n++) { w.pose(m, m.prop === 'cup' ? 'sip' : 'write'); yield* wait(rnd(1.4, 2.4), idle); w.pose(m, m.prop === 'cup' ? 'offer' : 'write'); yield* wait(rnd(3, 5), idle); }
  });

  /* curiosity: come out and look */
  if (m.nosy > 26 && m.fear < 40 && roam) add({ id: 'watch', mood: 'curious', score: 18 + Math.min(20, m.nosy * 0.3), max: 20 }, function* () {
    rest('watch', rnd(20, 30)); w.pose(m, hands()); const at = w.spot(m, near(w, m, hero.pelvis(), 2.1), 1.8); if (inside) { w.ajar(m, 0.5); yield* wait(rnd(0.5, 1), () => { m.look = 'hero'; }); }
    if (!(yield* walkTo(w, m, at, 0.2, undefined, 12, () => 'hero'))) return false; face(m, hero.pelvis()); w.pose(m, m.candle ? 'candle' : 'fold');
    yield* wait(1, () => { m.look = 'hero'; }); w.bark(id, hero.fallen ? 'fell' : 'curious', 0, 12); if (hero.fallen && m.p.kind > 0.8) w.pose(m, 'gasp');
    yield* wait(rnd(4, 7), () => { m.look = 'hero'; m.nosy = Math.max(0, m.nosy - DT * 9); }); w.pose(m, m.candle ? 'candle' : 'shrug'); yield* wait(0.9);
  });

  /* the last act. A fuse can be had from a neighbor: Valya gives hers for a kind face, Olga wants something for it */
  const act = job(c), ringing = w.rings.get(f), rang = !!ringing && w.t - ringing.t < 8;
  if (id !== 'tikhon' && act.id === 'fuse' && !w.lent && !heldFuse(w) && m.fear < 45 && (rang || (id === 'valya' && act.stall > 45))) add({ id: 'lend', mood: 'helping', score: 58, max: 55, firm: true, about: 'hero', end() { if (m.item === 'fuse-lent') w.drop(m); w.pose(m, 'none'); } }, function* () {
    w.lent = true; w.rings.delete(f); if (inside) { yield* walkTo(w, m, atDoor(f, -0.62, 0.05), 0.16, undefined, 6); w.c.world.setDoor(f, 1); m.doorAsk = w.t; yield* wait(0.5, () => { m.look = 'hero'; m.doorAsk = w.t; }); yield* walkTo(w, m, atDoor(f, 0.4), 0.18, 0.7, 7, () => 'hero'); }
    face(m, hero.pelvis()); yield* say(w, m, id === 'olga' ? 'wantsfor' : 'lend', 0, 'hero', 'offer', 'offer', 0.2); w.tell(id, 'lendfuse', 'hero'); yield; yield; yield;
    if (!c.world.interactables.has('fuse-lent')) return; w.take(m, 'fuse-lent'); w.pose(m, 'offer'); let paid = id !== 'olga';
    yield* wait(26, () => {
      m.look = 'hero'; if (Math.abs(wrap(b.yaw(hero.pelvis()) - b.heading)) > 0.4) face(m, hero.pelvis()); w.pose(m, 'offer'); if (m.item !== 'fuse-lent') return true;
      if (!paid && b.far(hero.pelvis()) < 1.5) for (const s of ['L', 'R'] as const) { const x = hero.held(s); if (x && !KEEPS.test(x)) { hero.release(s); paid = true; m.joy = 3; w.bark(id, 'traded', 0); w.tell(id, 'traded', 'hero'); break; } }
      return false;
    });
    if (m.item === 'fuse-lent') { yield* say(w, m, 'bye', 0, 'hero', 'dismiss'); return; } // it ends up on the east table
    if (!paid) { m.grudge.hero = Math.min(100, m.grudge.hero + 18); w.heat(5, "Took Olga's fuse"); yield* say(w, m, 'stolen', 0.7, 'hero', 'point', 'hips'); } else yield* say(w, m, 'bye', 0, 'hero', 'shrug');
  });
  /* he rings, and Tikhon sees his light */
  if (id === 'tikhon' && act.id === 'thanks' && rang) add({ id: 'thank', mood: 'curious', score: 74, max: 60, firm: true, about: 'hero', end() { w.thanking = false; } }, function* () {
    w.thanking = true; w.rings.delete(f); w.tell(id, 'thanking', 'hero'); const lamp: Vec3 = [DOORS[f].pos[0], 2.6, DOORS[f].pos[2] - 0.9];
    if (inside) { yield* walkTo(w, m, atDoor(f, -0.62, 0.05), 0.16, undefined, 6); w.c.world.setDoor(f, 1); m.doorAsk = w.t; yield* wait(0.5, () => { m.doorAsk = w.t; }); yield* walkTo(w, m, atDoor(f, 0.42), 0.18, 0.7, 7, () => 'hero'); }
    face(m, lamp); w.pose(m, 'gasp'); yield* wait(1.6, () => { m.look = lamp; }); face(m, hero.pelvis());
    for (let n = 0; n < 2 && w.powered('f12'); n++) { yield* say(w, m, 'thanked', 0, 'hero', n ? 'talk' : 'clap', 'none', 1); m.look = lamp; yield* wait(0.8); }
    if (w.powered('f12')) { m.joy = 6; w.pose(m, 'clap'); w.tell(id, 'thanked', 'hero'); yield* wait(3, () => { m.look = 'hero'; }); return; }
    w.pose(m, 'facepalm'); w.tell(id, 'notlit', 'hero'); yield* say(w, m, 'notlit', 0.4, 'hero', 'shrug', 'hips');
  });
  /* and Olga, who hears every hum, goes to end it. Slowly; standing in her way or looking at her is enough */
  if (id === 'olga' && (act.id === 'thanks' || act.id === 'hold') && (c.world as { fuse?: unknown }).fuse && !w.hummed && w.powered('f12') && w.t - w.litAt > 6 && m.fear < 45 && w.police === 'none') {
    const seen = () => !hero.fallen && (flat(hero.pelvis(), b.pos) < 1 || (flat(hero.pelvis(), b.pos) < 2 && lookedAt(w, b.pos)));
    add({ id: 'hum', mood: 'angry', score: 64, max: 30, end() { dir.endCrisis('sneak'); b.gestures.hold = {}; } }, function* () {
      w.hummed = true; dir.beginCrisis('sneak'); w.pose(m, 'hips'); yield* say(w, m, 'hum', 0.2, 'tikhon', 'point', 'none', 0.2); let hit = false;
      for (let t = 0; b.far(AT_PANEL) > 0.75 && t < 16; t += DT) { m.look = PANEL.pos; if (seen() && b.far(AT_PANEL) < 1.8) { hit = true; break; } if (w.go(m, w.nav.snap(AT_PANEL), 0.3, DT, 0.55) === 'stuck') { hit = true; break; } yield; }
      if (!hit) { b.stand(Math.PI); w.pose(m, 'reach'); yield* wait(2.4, () => { m.look = PANEL.pos; return (hit = seen()); }); }
      if (hit) { w.tell(id, 'caught', 'hero'); m.look = 'hero'; yield* say(w, m, 'humcaught', 0.2, 'hero', 'shrug', 'fold'); return; }
      w.tell(id, 'sabotage'); w.report({ kind: 'sabotage', actor: 'olga', pos: [...b.pos], loud: 0 }); w.pose(m, 'dismiss'); yield* wait(1);
    });
  }

  /* somebody rang: she answers her own door */
  { const ring = w.rings.get(f); if (ring && w.t - ring.t < 6 && ready('answer')) add({ id: 'answer', mood: ring.n >= 3 ? 'angry' : 'curious', score: 41, max: 18 }, function* () {
    const many = ring.n >= 3; w.rings.delete(f); if (!inside) { m.look = DOORS[f].pos; yield* wait(0.7); yield* say(w, m, 'curious', 0, 'hero', 'shrug'); return; }
    yield* walkTo(w, m, atDoor(f, -0.62, 0.05), 0.16); w.c.world.setDoor(f, 1); m.doorAsk = w.t; w.tell(id, 'answer', 'hero'); yield* wait(0.7, () => { m.look = 'hero'; m.doorAsk = w.t; });
    yield* walkTo(w, m, atDoor(f, 0.2), 0.16, 0.6, 5, () => 'hero'); b.stand(DOORS[f].yaw); yield* say(w, m, many ? 'bellagain' : id === 'tikhon' && act.id === 'fuse' ? 'advice' : 'bell', many ? 0.2 : 0, 'hero', many ? 'wag' : 'hips', 'fold', 2); if (many) { yield* say(w, m, 'bye', 0.1, 'hero', 'dismiss'); m.cool.set('answer', w.t + 25); }
    else yield* wait(2.5, () => { m.look = 'hero'; });
  }); }

  /* dark flat: candle first */
  if (!w.powered(f) && f !== 'f12' && !m.candle) add({ id: 'candle', mood: 'pleading', score: 44, max: 18 }, function* () {
    rest('candle', 5); if (!(yield* walkTo(w, m, w.home(m, 1.2), 0.25))) return false; w.pose(m, 'fiddle'); b.stand(DOORS[f].yaw + 2.4); yield* wait(2.1);
    m.candle = true; w.pose(m, 'candle'); w.tell(id, 'candle'); m.look = null; w.bark(id, 'candle', 0.1); yield* wait(0.8);
  });

  /* fear */
  if (m.fear > 42) add({ id: 'flee', mood: 'scared', score: 50 + m.fear * 0.4, max: 25 }, function* () {
    rest('flee', 4); w.bark(id, 'flee', 0); w.tell(id, 'flee', 'hero'); w.pose(m, 'afraid'); if (!(yield* walkTo(w, m, w.home(m, 1.3), 0.25, m.p.speed * 1.35, 14))) return false;
    w.pose(m, 'gasp'); b.stand(DOORS[f].yaw); while (m.fear > 15) { m.look = null; yield; } w.ajar(m, 0.4); w.pose(m, hands()); yield* wait(2, () => { m.look = 'hero'; });
  });
  if (w.t < m.sulkUntil) add({ id: 'sulk', mood: 'resigned', score: 46, max: 22 }, function* () {
    rest('sulk', 10); w.bark(id, 'sulk', 0.2); w.pose(m, 'fold'); if (!(yield* walkTo(w, m, w.home(m, 1.3), 0.2))) return false; b.stand(DOORS[f].yaw + Math.PI); while (w.t < m.sulkUntil) { m.look = null; yield; }
  });

  /* anger: at each other */
  for (const o of others) {
    const g = m.grudge[o.id], base = m.p.dislikes[o.id] ?? 0; if (g < base + 18 || m.fear > 45 || !free(w, o) || dir.crisis?.id === 'sneak' || !ready(`blame:${o.id}`) || !dir.roomFor(id, o.id)) continue;
    const push = g > 78 && m.p.bold > 0.5 && dir.mayCrisis() && ready('shove:any');
    add({ id: `blame:${o.id}`, mood: g > 65 ? 'furious' : 'angry', score: 26 + (g - base) * 0.5, max: 38, about: o.id }, function* () {
      rest(`blame:${o.id}`, rnd(28, 40)); const stop = join(w, m, o, 39);
      try {
        w.pair(m, o, 1.0, w.inside(o, o.body.pos) ? w.stoop(o) : o.body.pos); w.pose(m, hands()); if (!(yield* walkBoth(w, m, o))) return false;
        for (let n = 0; n < 3; n++) {
          face(m, o.body.pos); face(o, b.pos); o.look = id; w.pose(o, n ? 'fold' : 'none'); if (!n) w.tell(id, 'blame', o.id);
          yield* say(w, m, n ? 'argue' : 'blame', hot(m, o.id), o.id, n % 2 ? 'wag' : 'point', 'hips', 0.35); m.grudge[o.id] = Math.max(base, m.grudge[o.id] - 9); // shouting helps
          if (n === 1) { m.look = 'hero'; w.pose(m, 'point'); o.look = 'hero'; yield* wait(0.7); }
          o.grudge[id] = Math.min(100, o.grudge[id] + 4 * o.p.temper); yield* say(w, o, 'argueback', hot(o, id) * 0.8, id, n === 1 ? 'shrug' : 'talk', 'fold', 0.35);
        }
        if (push && m.grudge[o.id] > 45 && dir.mayCrisis()) {
          dir.beginCrisis('shove'); rest('shove:any', 70); w.pose(m, 'reach'); m.look = o.id; yield* wait(0.45); if (b.far(o.body.pos) < 1.3 && o.body.steady) { w.pose(m, 'shove'); yield* wait(0.14); const d: Vec3 = [o.body.pos[0] - b.pos[0], 0, o.body.pos[2] - b.pos[2]]; w.bark(id, 'doshove', 0.9); w.tell(id, 'shove', o.id); o.lastHitBy = { who: id, t: w.t }; o.body.knock(d, 58); w.report({ kind: 'shove', actor: id, victim: o.id, pos: [...o.body.pos], loud: 5 }); m.grudge[o.id] = Math.max(base, m.grudge[o.id] - 26); w.pose(m, 'gasp'); yield* wait(1.4); }
          dir.endCrisis('shove'); return;
        }
        w.pose(m, 'dismiss'); m.look = null; w.pose(o, 'hips'); yield* wait(0.9); w.bark(id, 'bye', 0.2);
      } finally { stop(); dir.endCrisis('shove'); }
    });
  }
  /* anger: at him. Polite distance, at his side, three sentences, and off */
  { const g = m.grudge.hero; if (g > (m.p.dislikes.hero ?? 0) + 22 && lvl >= 1 && m.fear < 45) {
    his({ id: 'scold:hero', mood: g > 65 ? 'furious' : 'angry', score: 24 + g * 0.5, max: 24, about: 'hero' }, function* () {
      rest('scold:hero', rnd(24, 36)); w.pose(m, hands()); if (inside) { w.ajar(m, 0.5); yield* wait(0.6, () => { m.look = 'hero'; }); }
      const at = w.spot(m, near(w, m, hero.pelvis(), 1.45), 1.3); if (!(yield* walkTo(w, m, at, 0.2, m.p.speed * 1.1, 12, () => 'hero'))) return false;
      const n = lvl >= 3 ? 3 : 2; for (let i = 0; i < n; i++) { if (b.far(hero.pelvis()) > 3 || hero.fallen) break; face(m, hero.pelvis()); yield* say(w, m, 'scold', hot(m, 'hero') * (sober ? 0.6 : 1), 'hero', i % 2 ? 'point' : 'wag', 'hips', 0.7); m.grudge.hero = Math.max(0, m.grudge.hero - 10); }
      if (hero.fallen) { w.pose(m, m.p.kind > 0.8 ? 'gasp' : 'facepalm'); yield* wait(1.4, () => { m.look = 'hero'; }); } else { w.pose(m, 'dismiss'); m.look = null; yield* wait(0.8); }
    });
    if (g > 50 && m.p.bold > 0.5 && lvl >= 3 && !sober && !hero.fallen && dir.mayCrisis() && dir.mercy < 0.4) add({ id: 'shove:hero', mood: 'furious', score: 32 + g * 0.55, max: 11, about: 'hero', end() { dir.endCrisis('shove'); } }, function* () {
      rest('shove:hero', 60); dir.beginCrisis('shove'); w.pose(m, 'hips'); if (!(yield* walkTo(w, m, () => near(w, m, hero.pelvis(), 0.88), 0.16, m.p.speed * 1.15, 8, () => 'hero')) && b.far(hero.pelvis()) > 1.15) return false;
      if (hero.fallen) return; face(m, hero.pelvis()); m.look = 'hero'; w.bark(id, 'doshove', 0.9); w.pose(m, 'reach'); yield* wait(0.75, () => { m.look = 'hero'; }); // the raised hands are the warning
      const p = hero.pelvis(), d: Vec3 = [p[0] - b.pos[0], 0, p[2] - b.pos[2]], l = Math.hypot(d[0], d[2]) || 1; w.pose(m, 'shove'); yield* wait(0.1); if (l < 1.12 && !hero.fallen) { w.tell(id, 'shove', 'hero'); w.shoveHero([d[0] / l, 0.05, d[2] / l]); }
      m.grudge.hero = Math.max(0, g - 30); yield* wait(0.5); w.pose(m, 'hips'); yield* wait(1.6, () => { m.look = 'hero'; });
    });
  } }

  /* her things */
  for (const it of c.world.interactables.values()) {
    if (w.ownerOf(it) !== m || m.item || it.fixed || !w.sim.has(it.body)) continue;
    const home = w.homes.get(it.id), at = w.sim.pos(it.body), side = w.heldByHero(it.id), phone = it.id === 'olga-phone';
    if (!home || others.some((o) => o.item === it.id) || (!phone && !side && flat(at, home) < 0.9) || (!side && flat(at, PANEL.pos) < 0.7 && at[1] > 0.8)) continue;
    if (!w.onLanding(at) && !w.inside(m, at)) continue;
    if (!phone && !m.facts.some((x) => x.kind === 'theft' && w.t - x.t < 60)) continue;
    // a borrowed pan is only fetched back from his hand when he is on speaking terms with nobody else
    if (side && !phone && (!dir.mayTalkToHim(id) || (sober && w.t - (w.hands.get(it.id)?.t ?? 0) < 12))) continue;
    add({ id: `retrieve:${it.id}`, mood: 'angry', score: phone ? 62 : 38 + m.grudge.hero * 0.2, max: 30, about: side ? 'hero' : undefined, end() { if (m.item === it.id && !phone) w.drop(m); b.low = false; b.gestures.hold = {}; dir.end(id); rest(`retrieve:${it.id}`, 16); } }, function* () {
      if (side) dir.begin(id); const pos = (): Vec3 => (w.heldByHero(it.id) ? hero.pelvis() : w.sim.pos(it.body)); w.pose(m, 'none');
      for (let t = 0; ; t += DT) { const s = w.heldByHero(it.id), p = pos(); if (t > 14 || !w.sim.has(it.body)) return false; m.look = it.gripPoint(); const r = w.go(m, w.nav.snap(p), s ? 0.98 : 0.55, DT); if (b.far(p) < (s ? 1.1 : 0.75) || (r !== 'going' && b.far(p) < 1.2)) break; if (r === 'stuck') return false; yield; }
      face(m, pos()); const s = w.heldByHero(it.id); w.bark(id, 'giveback', sober ? 0.2 : 0.5); w.pose(m, 'reach');
      if (s) yield* wait(2.2, () => { m.look = 'hero'; b.gestures.hold.r = b.far(hero.pelvis()) < 1.2 ? it.gripPoint() : null; return !w.heldByHero(it.id); }); else { b.low = it.gripPoint()[1] < 0.6; yield* wait(0.9, () => { m.look = it.gripPoint(); b.gestures.hold.r = it.gripPoint(); }); }
      const now = w.heldByHero(it.id); if (now) { if (b.far(hero.pelvis()) > 1.35) return false; c.hero.release(now); } if (w.heldByHero(it.id) || flat(w.sim.pos(it.body), b.pos) > 1.4) return false; // his hand is locked
      b.gestures.hold = {}; w.take(m, it.id); w.pose(m, phone ? 'phone' : 'carry'); yield* wait(0.2); b.low = false; w.bark(id, 'gotback', 0.2); w.tell(id, 'retrieve', 'hero'); m.facts = m.facts.filter((x) => x.kind !== 'theft'); m.grudge.hero = Math.max(0, m.grudge.hero - 10); yield* wait(0.7);
      if (phone) return; if (!(yield* walkTo(w, m, w.nav.snap(home), 0.4)) && b.far(home) > 1) return; m.look = home; face(m, home); w.pose(m, 'reach'); yield* wait(0.5); w.drop(m); w.sim.setPose(it.body, home); w.sim.setVel(it.body, [0, 0, 0]); w.pose(m, 'none'); yield* wait(0.4);
    });
  }

  /* kindness */
  for (const o of others) if (o.body.mode === 'down' && w.sees(m, o.body.pos) && m.grudge[o.id] < 45 && m.p.kind * 40 + m.trust[o.id] > 8 && !others.some((x) => x !== o && x.task?.id === `helpup:${o.id}`)) add({ id: `helpup:${o.id}`, mood: 'helping', score: 40 + m.p.kind * 14, max: 18, about: o.id, end() { b.low = false; b.gestures.hold = {}; rest(`helpup:${o.id}`, 6); } }, function* () {
    if (!(yield* walkTo(w, m, () => { const v = w.nav.snap(o.body.pos), d = b.far(v) || 1, k = 0.85 / d; return [v[0] + (b.pos[0] - v[0]) * k, 0, v[2] + (b.pos[2] - v[2]) * k]; }, 0.28, m.p.speed * 1.2, 9, () => o.id)) && b.far(o.body.pos) > 1.4) return false;
    face(m, o.body.pos); m.look = o.id; w.bark(id, 'helpup', 0); w.tell(id, 'helpup', o.id); w.pose(m, 'reach'); b.low = true;
    yield* wait(11, () => { m.look = o.id; const h = o.body.chest, near2 = b.far(h) < 1.0; b.gestures.hold.r = near2 ? [h[0], Math.max(0.35, h[1]), h[2]] : null; if (o.body.mode === 'rising' && h[1] > 0.7) b.low = false; return o.body.steady; }); b.low = false;
    if (!o.body.steady) return false; b.gestures.hold = {}; w.pose(m, 'none'); face(o, b.pos); o.look = id; m.look = o.id;
    o.trust[id] += 15; o.grudge[id] = Math.max(0, o.grudge[id] - 15); m.trust[o.id] += 5; const stop = join(w, m, o, 39); try { yield* say(w, o, 'thanks', 0, id, 'talk'); yield* wait(0.8); } finally { stop(); }
  });
  /* a frightened or sulking neighbor gets an arm around the shoulder */
  if (m.p.kind > 0.8 && w.onLanding(b.pos)) for (const o of others) if (free(w, o) && w.onLanding(o.body.pos) && (o.fear > 14 || o.body.emotion.sad > 0.3 || (w.t - (o.lastHitBy?.t ?? -99) < 25)) && m.grudge[o.id] < 40) add({ id: `comfort:${o.id}`, mood: 'helping', score: 33, max: 24, about: o.id, end() { b.gestures.hold = {}; } }, function* () {
    rest(`comfort:${o.id}`, 60); const stop = join(w, m, o, 38);
    try { w.pair(m, o, 0.8, o.body.pos); if (!(yield* walkBoth(w, m, o, 0.15))) return false; w.pose(o, 'facepalm'); w.pose(m, 'none'); m.look = o.id; o.look = [o.body.pos[0], 0.3, o.body.pos[2]]; w.tell(id, 'comfort', o.id);
      const pat = () => { const h = o.body.chest; m.look = o.id; b.gestures.hold.l = [h[0] + (b.pos[0] - h[0]) * 0.2, h[1] + 0.12 + 0.02 * Math.sin(w.t * 9), h[2] + (b.pos[2] - h[2]) * 0.2]; };
      yield* wait(0.8, pat); w.bark(id, 'comfort', 0); yield* wait(3.2, pat); o.look = id; w.pose(o, 'none'); w.bark(o.id, 'comforted', 0); o.fear = Math.max(0, o.fear - 25); o.trust[id] += 8; yield* wait(2.2, pat); b.gestures.hold = {}; yield* wait(0.6);
    } finally { stop(); }
  });
  /* Valya and the waistband of his trousers */
  if (id === 'valya' && w.powered(f) && m.trust.hero > 5 && m.grudge.hero < 45 && w.onLanding(hp) && (dir.lead === null || dir.lead === id)) {
    const need = hero.fallen ? 34 : c.state.stage >= 1 ? (hero.wobble ?? 0) * 40 : 0, called = w.t < w.rescue;
    if (need > 12 || called) add({ id: 'steady', mood: 'helping', score: 24 + need + (called ? 40 : 0) + dir.mercy * 15, max: 24, about: 'hero', end() { b.gestures.hold = {}; b.low = false; dir.end(id); rest('steady', 8); } }, function* () {
      dir.begin(id); w.pose(m, 'reach'); let calm = 0, on = 0;
      const back = (d: number): Vec3 => { const p = hero.pelvis(), h = hero.heading; return [p[0] - Math.sin(h) * d, 0, p[2] - Math.cos(h) * d]; };
      for (let t = 0; ; t += DT) { const p = hero.pelvis(), q = back(0.72), at = hero.fallen ? near(w, m, p, 0.68) : w.nav.isFree(q) ? q : near(w, m, p, 0.72); m.look = 'hero'; if (t > 11) return false; const r = w.go(m, at, 0.14, DT, 1.1); if (r === 'there' || (b.far(p) < 0.95 && r !== 'going')) break; if (r === 'stuck') return false; yield; }
      w.bark(id, 'haul', 0); w.tell(id, 'haul', 'hero');
      for (;;) {
        const p = hero.pelvis(), h = hero.heading, d = b.far(p), sx = Math.cos(h), sz = -Math.sin(h); on += DT; m.look = calm > 1 ? 'hero' : [p[0], p[1], p[2]];
        if (!w.powered(f)) { b.gestures.hold = {}; w.pose(m, 'gasp'); w.bark(id, 'letgo', 0.5); w.tell(id, 'letgo', 'hero'); yield* wait(1.2, () => { m.look = DOORS[f].pos; }); return; }
        if (d > 1.5) return; // he walked out of her hands
        // both fists on the waistband, one each side of the spine
        const k = 0.13, y = p[1] + 0.05, bk = 0.17; b.low = p[1] < 0.55;
        if (b.low) { const u = b.yaw(p), lx = Math.cos(u) * k, lz = -Math.sin(u) * k, nx = -Math.sin(u) * 0.1, nz = -Math.cos(u) * 0.1; b.gestures.hold.l = [p[0] + nx + lx, p[1] + 0.13, p[2] + nz + lz]; b.gestures.hold.r = [p[0] + nx - lx, p[1] + 0.13, p[2] + nz - lz]; }
        else b.gestures.hold.l = [p[0] - Math.sin(h) * bk - sx * k, y, p[2] - Math.cos(h) * bk - sz * k]; if (!b.low) b.gestures.hold.r = [p[0] - Math.sin(h) * bk + sx * k, y, p[2] - Math.cos(h) * bk + sz * k];
        const v = w.sim.vel(hero.body.part('pelvis')), sp = Math.hypot(v[0], v[2]); // she goes where he goes, a step behind
        if (d > 0.92) b.move(Math.min(1, 0.35 + sp), b.yaw(back(0.7))); else b.stand(b.yaw(p));
        const s = Math.min(1, 130 / (90 * sp + 1e-3)) * b.gestures.held('r'); hero.pull([-v[0] * 90 * s, (hero.fallen ? 230 : 150) * b.gestures.held('r'), -v[2] * 90 * s]);
        calm = hero.fallen || (hero.wobble ?? 0) > 0.25 ? 0 : calm + DT; if (calm > 4) break; yield;
      }
      b.gestures.hold = {}; w.pose(m, 'dismiss'); yield* wait(0.9);
    });
  }
  if (id === 'valya' && w.officerHere && m.trust.hero > 10 && m.grudge.hero < 40) add({ id: 'shield', mood: 'pleading', score: 48, max: 14, about: 'officer' }, function* () {
    rest('shield', 24); w.pose(m, 'afraid'); if (!(yield* walkTo(w, m, () => { const o = w.officer.pos, p = hero.pelvis(), a = Math.atan2(p[0] - o[0], p[2] - o[2]) + 0.75; return w.nav.snap([o[0] + Math.sin(a) * 1.0, 0, o[2] + Math.cos(a) * 1.0]); }, 0.3, 1.1, 9, () => 'officer'))) return false;
    w.tell(id, 'shield', 'officer'); w.officer.gestures.gaze = [...b.head]; for (let i = 0; i < 2; i++) { face(m, w.officer.pos); yield* say(w, m, 'shield', 0, 'officer', 'plead', 'hips', 0.6); }
  });

  /* whispering: spreads grudges, never exactly right. They stop when he looks */
  { const fact = m.facts.filter((x) => x.culprit && Math.abs(x.sev) >= 3 && w.t - x.t < 80 && others.some((o) => !x.told.has(o.id) && o.id !== x.culprit)).pop();
    const o = others.filter((x) => (!fact || (!fact.told.has(x.id) && x.id !== fact.culprit)) && free(w, x) && m.grudge[x.id] < (m.p.dislikes[x.id] ?? 0) + 30 && x.grudge[id] < (x.p.dislikes[id] ?? 0) + 18 && (fact || w.onLanding(x.body.pos))).sort((x, y) => b.far(x.body.pos) - b.far(y.body.pos))[0];
    if (o && m.fear < 35 && ready('gossip') && dir.fits([id, o.id]) && (fact || (w.t > 30 && roam)) && dir.phase !== 'crisis') add({ id: 'gossip', mood: 'curious', score: (fact ? 21 : 13) + m.p.nosy * 12, max: 34, about: o.id }, function* () {
      rest('gossip', rnd(34, 50)); o.cool.set('gossip', w.t + 25); const stop = join(w, m, o, 38);
      try {
        w.pair(m, o, 0.78, w.inside(o, o.body.pos) ? w.stoop(o) : o.body.pos); w.pose(m, hands()); if (!(yield* walkBoth(w, m, o))) return false; w.tell(id, 'gossip', fact?.culprit ?? 'hero');
        const told = () => { if (!fact) return; fact.told.add(o.id); w.believe(o, { ...fact, sev: fact.sev * (m.trust[o.id] < 0 ? 0.5 : 0.8) * 1.3, firsthand: false, sure: false, t: w.t, told: new Set([...fact.told]) }, false); };
        for (let n = 0; n < 2; n++) {
          m.look = 'hero'; o.look = id; yield* wait(0.7); if (heard()) break; yield* say(w, m, n ? 'whisper' : 'gossip', 0, o.id, m.candle ? 'candle' : 'whisper', 'fold', 0.3); if (!n) told();
          o.look = 'hero'; w.pose(o, n ? 'fold' : 'gasp'); yield* wait(0.8); if (heard()) break; yield* say(w, o, n ? 'whisperback' : 'gossipback', 0, id, o.candle ? 'candle' : 'whisper', 'fold', 0.4);
        }
        function heard(): boolean { const p = hero.pelvis(); return Math.min(b.far(p), o!.body.far(p)) < 1.5; }
        if (heard()) { for (const x of [m, o]) { w.pose(x, 'behind'); x.look = [x.body.pos[0] + 1, 2.7, x.body.pos[2]]; } w.tell(id, 'caughtgossip', 'hero'); yield* wait(2.6); } // very interested in the ceiling
      } finally { stop(); }
    }); }

  /* Gennady's toys: pointless, and therefore interesting */
  { const y = w.toy, k = y?.kind; if (y && w.t - y.t < 9 && m.fear < 25 && m.grudge.hero < 55 && dir.phase !== 'crisis' && roam) {
    const at = y.at ?? y.pos, song = k === 'music', likes = song || m.p.nosy * 40 + y.n * 6 + m.trust.hero > 30;
    if (song) add({ id: 'dance', mood: 'calm', score: 31, max: 22 }, function* () {
      rest('dance', 40); w.pose(m, 'none'); if (!(yield* walkTo(w, m, w.spot(m, inside ? w.stoop(m) : b.pos, 1.5), 0.2))) return false; face(m, y.pos); m.look = y.pos; yield* wait(1.2);
      if (id === 'olga') { w.pose(m, 'fold'); yield* say(w, m, 'music', 0, 'hero', 'wag', 'fold', 1.5); } else yield* say(w, m, 'toyjoin', 0, 'hero', 'clap');
      // Olga only dances while nobody looks
      yield* wait(rnd(8, 13), () => { const shy = id === 'olga' && lookedAt(w, b.pos); w.pose(m, shy ? 'fold' : 'dance'); m.joy = shy ? 0 : 2; m.look = shy ? [b.pos[0], 2.6, b.pos[2] + 1] : m.idleLook(w); return !w.toy || w.t - y.t > 30; });
    });
    else if (likes) add({ id: 'toy', mood: 'curious', score: 30 + Math.min(8, y.n), max: 32 }, function* () {
      rest('toy', 34); w.pose(m, 'none'); const s = w.spot(m, near(w, m, at, 1.5), 1.3); if (!(yield* walkTo(w, m, s, 0.2, undefined, 10, () => y.pos))) return false; face(m, y.pos); w.pose(m, 'behind'); yield* wait(rnd(1.5, 2.5), () => { m.look = y.pos; });
      yield* say(w, m, y.n < 3 ? y.line : id === 'olga' ? 'toy' : 'toyjoin', 0, 'hero', id === 'olga' ? 'fold' : 'clap'); m.joy = 2; if (w.toy?.id !== y.id || m.p.nosy + m.p.bold < 0.9 || !c.world.interactables.get(y.id)) return;
      yield* say(w, m, 'myturn', 0, 'hero', 'point', 'hips'); w.tell(id, 'myturn', 'hero'); yield* wait(9, () => { m.look = w.t % 3 < 1.6 ? 'hero' : y.pos; return flat(hero.pelvis(), at) > 1.25 && !w.heldByHero(y.id); });
      if (flat(hero.pelvis(), at) <= 1.15 || w.heldByHero(y.id)) { w.pose(m, 'shrug'); yield* say(w, m, 'bye', 0, 'hero', 'dismiss'); return; }
      const it = c.world.interactables.get(y.id); if (!it || !(yield* walkTo(w, m, w.nav.snap(near(w, m, at, 0.55)), 0.2, undefined, 6, () => y.pos))) return; face(m, y.pos); w.pose(m, 'fiddle'); yield* wait(0.7, () => { m.look = it.gripPoint(); b.gestures.hold.r = b.far(it.gripPoint()) < 0.75 ? it.gripPoint() : null; });
      c.bus.emit('prop:use', { id: y.id, by: id }); w.tell(id, 'plays'); m.joy = 4; b.gestures.hold = {}; yield* wait(0.8); yield* say(w, m, 'toyjoin', 0, null, 'clap', 'none', 1.2);
    });
  } }
  /* the duel over the light switch: she walks over, turns it back on, and stands guard */
  if (id === 'olga' && y0 && w.t - y0.t < 5 && m.fear < 30 && dir.phase !== 'crisis') add({ id: 'lights', mood: 'angry', score: 43, max: 26, end() { b.gestures.hold = {}; } }, function* () {
    const sw = y0.pos, seen = y0.t; w.pose(m, 'none'); if (!(yield* walkTo(w, m, () => w.nav.snap(near(w, m, sw, 0.62)), 0.22, m.p.speed * 1.25, 10, () => sw))) return false;
    for (let last = seen - 1, t = 0; t < 12; t += DT) {
      const d = w.toy; if (d?.id === 'switch-landing' && d.t > last) { last = d.t; t = 0; face(m, sw); yield* wait(0.35, () => { m.look = sw; b.gestures.hold.r = sw; }); w.tell(id, 'lights'); yield* wait(0.3); b.gestures.hold = {}; w.pose(m, 'hips'); }
      m.look = Math.sin(t * 1.3) > -0.2 ? 'hero' : sw; yield;
    }
    yield* say(w, m, 'bye', 0, 'hero', 'dismiss');
  });
  /* he explains electricity */
  { const x = bored(c); if (x && /lect|explain/.test(x.kind) && w.onLanding(b.pos) && b.far(hp) < 2.6 && !others.some((o) => o.task?.id === 'listen')) add({ id: 'listen', mood: 'resigned', score: 37, max: 24 }, function* () {
    rest('listen', 60); face(m, hero.pelvis()); w.pose(m, 'behind'); yield* wait(4.5, () => { m.look = 'hero'; }); w.pose(m, 'fold'); yield* wait(3, () => { m.look = m.idleLook(w); }); m.look = DOORS[f].pos; yield* wait(1.2); yield* say(w, m, 'bye', 0, 'hero', 'dismiss'); m.cool.set('hang', w.t + 25);
  }); }

  /* Tikhon has grown to like the dark */
  if (id === 'tikhon' && w.powered('f12') && act.id !== 'lit' && !w.thanking && w.sabotages < ((c.world as { fuse?: { good: boolean } }).fuse?.good ? 1 : 2) && !(c.world as { letterGiven?: boolean }).letterGiven && w.t - w.litAt > 1.5 && m.fear < 40 && w.police === 'none' && (dir.crisis === null || dir.crisis.id === 'sneak') && dir.mercy < 0.8) {
    const watched = () => !hero.fallen && flat(hero.pelvis(), b.pos) < 1.7 && (flat(hero.pelvis(), b.pos) < 1 || lookedAt(w, b.pos));
    add({ id: 'sneak', mood: 'calm', score: 47, max: 20, end() { dir.endCrisis('sneak'); rest('sneak', 12); } }, function* () {
      dir.beginCrisis('sneak'); w.bark(id, 'sneak', 0, 6); w.pose(m, 'behind'); w.tell(id, 'sneak'); // hands behind his back, humming, looking everywhere but there
      for (let t = 0; b.far(AT_PANEL) > 0.72; t += DT) { m.look = Math.sin(t * 1.4) > 0.3 ? 'hero' : [b.pos[0], 2.5, b.pos[2] + 1]; if (watched() && b.far(AT_PANEL) < 1.4) return yield* caught(); if (w.go(m, w.nav.snap(AT_PANEL), 0.3, DT, 0.62) === 'stuck') return yield* caught(); yield; }
      b.stand(Math.PI); w.pose(m, 'fiddle'); let hit = false; yield* wait(3, () => { m.look = PANEL.pos; return (hit = watched()); }); if (hit) return yield* caught();
      w.sabotages++; w.bark(id, 'sabotage', 0); w.tell(id, 'sabotage'); m.joy = 3; w.report({ kind: 'sabotage', actor: 'tikhon', pos: [...b.pos], loud: 0 }); w.pose(m, 'behind'); yield* wait(0.8);
      function* caught(): Script { w.pose(m, 'afraid'); m.look = 'hero'; w.tell(id, 'caught', 'hero'); yield* wait(0.5); w.pose(m, 'shrug'); w.bark(id, 'caught', 0); yield* wait(1.8, () => { m.look = 'hero'; }); }
    }); }

  /* Olga and her phone */
  if (id === 'olga') {
    const phone = hasPhone(w, m), show = hero.fallen || w.t - w.lastFall < 3 || others.some((o) => o.body.mode === 'down');
    if (phone && w.battery > 0.5 && lvl < 4 && (show || (lvl >= 2 && m.nosy > 30)) && w.onLanding(hp) && roam) add({ id: 'film', mood: 'curious', score: show ? 40 : 23, max: 18, about: 'hero' }, function* () {
      rest('film', 26); const who: ActorId = others.find((o) => o.body.mode === 'down')?.id ?? 'hero'; const at = w.spot(m, near(w, m, w.where(who), 1.9), 1.7); if (!(yield* walkTo(w, m, at, 0.25, undefined, 10, () => who))) return false;
      face(m, w.where(who)); w.pose(m, 'film'); yield* wait(0.5, () => { m.look = who; }); w.bark(id, 'film', 0); w.tell(id, 'film', who); m.joy = 3;
      yield* wait(6, () => { m.look = who; if (Math.abs(wrap(b.yaw(w.where(who)) - b.heading)) > 0.5) face(m, w.where(who)); w.drain(DT); m.nosy = Math.max(0, m.nosy - DT * 6); return !hasPhone(w, m) || w.battery <= 0; }); if (!hasPhone(w, m) || w.battery <= 0) w.bark(id, 'phonecut', 0.4, 5);
    });
    if (lvl >= 4 && w.police === 'none') {
      const own = phone && (w.powered(f) || w.battery > 0.5);
      if (own) add(...call(w, m, false)); else if (!phone) w.bark(id, 'phonetaken', 0.6, 12);
      if (!own && w.mind('valya')!.grudge.olga < 60) add(...call(w, m, true));
    }
  }
  return out.sort((x, y) => y.score - x.score);
}

/** The other one plays along until the first one is done. Returns the end of it. */
function join(w: Town, m: Mind, o: Mind, score: number): () => void {
  const was = o.task; o.task = null; was?.end?.(); if (was?.id === 'fetch') o.prop = null; let over = false;
  const t: Task = { id: `with:${m.id}`, mood: m.mood === 'helping' ? 'resigned' : 'curious', score, max: 45, firm: true, about: m.id, step: () => (over || !m.body.steady || !m.task ? 'done' : 'run'), end() { over = true; o.body.low = false; } };
  o.task = t; o.taskT = 0; o.path = null; o.body.low = false; o.body.stand(); w.pose(o, o.candle ? 'candle' : 'none'); return () => { over = true; };
}
/** a free place `d` from p, on the side she comes from */
export function near(w: Town, m: Mind, p: Vec3, d: number): Vec3 {
  const from = w.inside(m, m.body.pos) ? atDoor(m.p.flat, 0.5) : m.body.pos, a = Math.atan2(from[0] - p[0], from[2] - p[2]);
  for (const k of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.3, -2.3, Math.PI]) { const q: Vec3 = [p[0] + Math.sin(a + k) * d, 0, p[2] + Math.cos(a + k) * d]; if (w.nav.isFree(q) && w.onLanding(q)) return q; }
  return w.nav.snap(p);
}
/** what he does not trade away: the job, and the bottle the regulation asks for */
const KEEPS = /^(bottle|glass|fuse|tape|wire|test-lamp|lamp-clip|plug|toolbag|fork)/;
const heldFuse = (w: Town): boolean => (['L', 'R'] as const).some((s) => /^fuse/.test(w.c.hero.held(s) ?? '')) || !!(w.c.world as { fuse?: { good: boolean } }).fuse?.good;
function lookedAt(w: Town, p: Vec3): boolean { const h = heroX(w.c), q = h.pelvis(); return Math.abs(wrap(Math.atan2(p[0] - q[0], p[2] - q[2]) - h.heading)) < 1.1; }

/** Nine seconds on the phone. Shove her, take the phone or cut the power and nobody comes. */
function call(w: Town, m: Mind, borrowed: boolean): [Omit<Task, 'step'>, () => Script] {
  const host = w.mind('valya')!, f: FlatId = m.p.flat, b = m.body; let ok = false;
  return [{ id: borrowed ? 'borrow' : 'call', mood: 'phoning', score: borrowed ? 60 : 72, max: 38, firm: true, about: 'hero', end() {
    m.cool.set('call', w.t + 14 + w.director.mercy * 20); m.cool.set('borrow', w.t + 14 + w.director.mercy * 20);
    if (!ok && w.police === 'call') { w.police = 'none'; w.c.bus.emit('police', { state: 'cancelled' }); w.heat(-12, 'The call was cut off'); w.director.rest(18); }
  } }, function* () {
    const at = w.nav.snap(borrowed ? atDoor(host.p.flat, 0.6, 0.3) : atDoor(f, 0.45)); if (!(yield* walkTo(w, m, at, 0.3, m.p.speed * 1.15, 14, () => 'hero'))) return false;
    if (borrowed) { b.stand(b.yaw(DOORS[host.p.flat].pos)); w.bark(m.id, 'borrow', 0.3); w.tell(m.id, 'borrow', 'valya'); w.c.world.setDoor(host.p.flat, 1); w.pose(m, 'reach'); yield* wait(2.2, () => { m.look = 'valya'; }); }
    w.police = 'call'; w.c.bus.emit('police', { state: 'call' }); w.pose(m, 'fiddle'); w.bark(m.id, 'dial', 0.4); w.tell(m.id, 'phoning', 'hero'); let bad = false, on = 0;
    yield* wait(CALL_SEC, () => {
      on += DT; w.pose(m, on < 1 ? 'fiddle' : 'phone'); m.look = Math.sin(on * 1.1) > -0.4 ? 'hero' : null; if (Math.abs(wrap(b.yaw(w.where('hero')) - b.heading)) > 0.8) face(m, w.where('hero')); w.bark(m.id, 'phoning', 0.3, 2.6);
      if (borrowed ? b.far(at) > 0.9 : !hasPhone(w, m)) return (bad = true); if (!borrowed) { w.drain(DT); if (w.battery <= 0) { w.bark(m.id, 'phonecut', 0.6); return (bad = true); } } return false;
    });
    if (bad) return false; ok = true; w.summon(); w.bark(m.id, 'called', 0.5); w.pose(m, 'hips'); m.joy = 2; yield* wait(1.2, () => { m.look = 'hero'; });
  }];
}
