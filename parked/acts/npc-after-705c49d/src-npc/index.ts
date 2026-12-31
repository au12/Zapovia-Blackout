/** The neighbors of the landing and the officer. See town.ts (memory), tasks.ts (choices), body.ts (physics), officer.ts. */
import { BoxGeometry, Mesh, MeshStandardMaterial } from 'three';
import type { ActorId, BodyId, Ctx, FlatId, Interactable, Module, Mood, NpcApi, NpcId, Vec3 } from '../contract';
import { DOORS, PANEL, ROOM } from '../layout';
import type { HeroX } from '../hero';
import type { SimX } from '../sim';
import { BODY, NpcBody } from './body';
import { atDoor, Nav } from './nav';
import { Officer } from './officer';
import { options } from './tasks';
import { Mind, PEOPLE, Town } from './town';
import type { Emotion, NpcViewX } from './types';
export type { NpcViewX, Gesture, Emotion } from './types';

const PARK: Vec3 = [30, 0, 0], THINK = 0.2, PHONE = 'olga-phone', REAL: FlatId[] = ['f11', 'f12', 'f13'];
export interface NpcX extends NpcApi { list(): NpcViewX[]; /** for tests and the debug report */ readonly town: Town; readonly police: Officer; /** times the hero had to be slowed */ readonly brakes: number; /** put back by hand; `seenResets` = in plain view, must stay 0 */ readonly resets: number; readonly seenResets: number;
  /** 0..1, how gently he is treated; the level raises it when the player is stuck */ mercy(level: number): void; /** 0..1 for music and light */ readonly tension: number }

export function createNpc(): Module & NpcX {
  let c: Ctx, w: Town, cop: Officer, sim: SimX, phone: BodyId = -1, moods = new Map<NpcId, Mood>(), think = 0;
  const outFor = new Map<NpcBody, number>();
  const off: (() => void)[] = [];

  /* ---- what the bus and the contacts report ---- */
  const inc = (e: Parameters<Town['report']>[0]) => w.report(e);
  function onGrab(id: string) {
    const it = c.world.interactables.get(id); w.hands.set(id, { who: 'hero', t: w.t, held: true });
    const had = w.minds.find((m) => m.item === id); if (had) had.item = null;
    const o = it && w.ownerOf(it);
    if (o && !it!.fixed) { inc({ kind: 'theft', actor: 'hero', victim: o.id, item: id, pos: it!.gripPoint(), loud: 0 }); if (had) o.facts.push({ kind: 'theft', culprit: 'hero', sure: true, sev: 0, t: w.t, pos: it!.gripPoint(), firsthand: true, told: new Set() }); }
  }
  function onPower(f: FlatId, on: boolean) {
    if (!w.play() || w.t < 0.5) return;
    const m = w.neighborOf(f), pos: Vec3 = [...DOORS[f].pos], up: Vec3 = [pos[0], 2.6, pos[2]];
    if (f === 'f12') { if (on) w.litAt = w.t; if (m && on) { m.joy = 5; w.notice(m, up, { gesture: 'gasp', bark: 'relight', surprise: 0.8, hold: 1.6 }); } return; }
    if (on) {
      if (!w.dark.delete(f)) return;
      inc({ kind: 'relight', actor: 'hero', flat: f, pos, loud: 6, visible: false }); if (m) { m.candle = false; m.joy = 4; w.notice(m, up, { gesture: 'clap', bark: 'relight', surprise: 0.6 }); }
    } else { w.dark.add(f); if (w.dark.size === 2) w.darkAt = w.t; inc({ kind: 'blackout', actor: w.t - w.touched < 5 && w.toucher !== 'hero' ? w.toucher : 'hero', flat: f, pos, loud: 4, visible: false }); if (m) { w.notice(m, up, { gesture: 'gasp', bark: 'blackout', anger: 0.6, surprise: 1, hold: 1.7 }); } }
  }
  /** bells, toys and other pointless things */
  const WORK = /^(breaker|lever|cover|door-handle|wire|stud|socket|plug|knob|section|test|lamp-clip|tape|bulb|sign|hook|found|glass|sausage|bottle|letter|switch-dead|tape-bell|housephone)/, SONG = /radio|accordion|music/, LINE: [RegExp, string][] = [[SONG, 'music'], [/^cat/, 'cat'], [/ball|trick|slipper/, 'ball'], [/chute/, 'chute'], [/polisher/, 'polisher'], [/light|switch|timer/, 'lights'], [/hat|ushanka|lampshade|colander|bucket/, 'hat']];
  function onUse(id: string, by: ActorId) {
    if (!w.play() || by !== 'hero') return;
    if (id === 'letter') { const m = w.mind('tikhon')!; m.sulkUntil = 0; m.grudge.hero = Math.max(0, m.grudge.hero - 25); w.notice(m, m.body.hand, { gesture: 'write', bark: 'letter', surprise: 0.7, hold: 3.5 }); return; } // the bill he never paid
    const bell = /^bell-(f\d+|dead)/.exec(id);
    if (bell) { const f = (bell[1] === 'dead' ? 'f12' : bell[1]) as FlatId, r = w.rings.get(f); w.rings.set(f, { n: r && w.t - r.t < 20 ? r.n + 1 : 1, t: w.t }); return; }
    if (WORK.test(id) || /-off$/.test(id)) return;
    const it = c.world.interactables.get(id) as (Interactable & { toy?: string; playAt?: Vec3 }) | undefined, pos: Vec3 = it ? it.gripPoint() : c.hero.chest().pos, old = w.toy;
    if (!it?.toy && id === 'tea') return;
    w.toy = { id, kind: it?.toy ?? (SONG.test(id) ? 'music' : 'noise'), line: LINE.find(([k]) => k.test(id))?.[1] ?? 'toy', pos, t: w.t, n: old && old.id === id && w.t - old.t < 20 ? old.n + 1 : 1, ...(it?.playAt ? { at: it.playAt } : {}) };
    inc({ kind: 'toy', actor: 'hero', pos, loud: 6 });
    for (const m of w.minds) if (w.onLanding(m.body.pos) && m.body.far(pos) < 5 && w.toy.n % 3 === 1) w.notice(m, pos, { surprise: 0.35, hold: 0.9 });
  }
  const npcTag = (t: string): NpcId | null => { const i = t.indexOf(':'), n = i > 0 ? t.slice(0, i) : ''; return n === 'valya' || n === 'tikhon' || n === 'olga' || n === 'officer' ? n : null; };
  function onContact(k: { a: BodyId; b: BodyId; tagA: string; tagB: string; point: Vec3; impulse: number }) {
    if (!w.play()) return;
    const A = npcTag(k.tagA), B = npcTag(k.tagB);
    if (!A && !B) { if (k.impulse > 7 && !k.tagA.startsWith('hero:') && !k.tagB.startsWith('hero:')) inc({ kind: 'noise', actor: w.lastHolder(k.a, k.b), pos: k.point, loud: 7 }); return; }
    if (A && B) return; // neighbors brushing past each other
    const v = (A ?? B)!, body = w.bodyOf(v)!, m = w.mind(v), mine = A ? k.a : k.b, other = A ? k.b : k.a, ot = A ? k.tagB : k.tagA;
    if (ot.startsWith('hero:')) {
      const hv = sim.vel(other), d: Vec3 = [body.pos[0] - k.point[0], 0, body.pos[2] - k.point[2]], l = Math.hypot(d[0], d[2]) || 1, toward = (hv[0] * d[0] + hv[2] * d[2]) / l - (body.vel[0] * d[0] + body.vel[2] * d[2]) / l;
      const reaching = /hand|forearm/.test(ot) && (ot.endsWith('_l') ? c.input.handL : c.input.handR), at: Vec3 = [...c.hero.head()];
      if (w.t - (touched.get(v) ?? -9) < 0.5) return;
      const arm = /hand|forearm/.test(ot);
      if (arm && toward > (reaching ? 1.4 : 2.2) && body.steady && !c.hero.fallen && c.state.time > 1) { // a real shove, with the hand
        touched.set(v, w.t); hitBy(v, 'hero'); body.knock([d[0] / l, 0, d[2] / l], toward > 1.7 && (toward > 2.4 || c.rng() < 0.65) ? 62 : 13); inc({ kind: 'shove', actor: 'hero', victim: v, pos: k.point, loud: 4 }); if (m) w.notice(m, at, { gesture: 'gasp', bark: 'shoved', anger: 0.6, surprise: 0.9 });
      } else if (toward > 0.35 && body.steady) { // brushed: she makes room, and only a hard bump gets a slap on the arm
        touched.set(v, w.t); const hard = toward > 1.1; body.sidestep(d, hard ? 0.75 : 0.5, 0.4); if (!hard) { if (m) m.look = 'hero'; return; }
        hitBy(v, 'hero'); inc({ kind: 'bump', actor: 'hero', victim: v, pos: k.point, loud: 2 }); if (m) w.notice(m, at, { gesture: m.p.temper > 0.9 ? 'swat' : 'hips', bark: 'bump', anger: c.state.stage ? 0.25 : 0, every: 4, surprise: 0.5 });
      }
      return;
    }
    const it = c.world.byBody(other);
    if (!it || it.id === PHONE || sim.mass(other) === 0 || w.minds.some((m) => m.item === it.id)) return;
    const s = sim.vel(other), sp = Math.hypot(...s), h = w.hands.get(it.id);
    if (k.impulse < 2.2 || !h || (!h.held && w.t - h.t > 4)) return;
    hitBy(v, h.who); const dir: Vec3 = sp > 0.5 ? [s[0], 0, s[2]] : [body.pos[0] - k.point[0], 0, body.pos[2] - k.point[2]];
    // the thing already bounced off: give her what a real body would have felt
    if (/:head|:neck/.test(sim.tag(mine)) || k.impulse > 4) { body.knock(dir, 46); } else body.knock(dir, 13);
    inc({ kind: 'hit', actor: h.who, victim: v, item: it.id, pos: k.point, loud: 6 }); if (m) w.notice(m, w.where(h.who), { gesture: 'gasp', bark: 'hit', anger: 0.7, surprise: 0.9 });
  }
  const hitBy = (v: NpcId, who: ActorId) => { const m = w.mind(v); if (m) m.lastHitBy = { who, t: w.t }; };

  const touched = new Map<NpcId, number>(), lastClear = new Map<NpcBody, number>();
  /** at most two are off their feet at a time */
  const share = (): boolean => w.bodies().filter((b) => !b.steady).length < BODY.maxPhysical;
  /** can the player see this place? */
  const unseen = (p: Vec3): boolean => !w.onLanding(p) && REAL.every((f) => { const m = w.neighborOf(f)!; return !w.inside(m, p) || c.world.doorOpen(f) < 0.02; });

  let heroIds: Set<number> | null = null, brakes = 0, resets = 0, seen = 0;
  /** Outside the free floor: on her feet she walks back in, lying she crawls (body.ts). Only behind a closed door she may simply be put right. */
  function keepIn(b: NpcBody, dt: number) {
    const p = b.pos; if ((b === w.officer && p[2] > ROOM.maxZ - 0.6) || w.nav.isFree(p)) { outFor.delete(b); return; }
    const s = w.nav.snap(p), d = flat2(s, p); if (d < 0.1) { outFor.delete(b); return; }
    const t = (outFor.get(b) ?? 0) + dt; outFor.set(b, t);
    if (b.steady && d > 0.12) b.sidestep([s[0] - p[0], 0, s[2] - p[2]], Math.min(0.8, 0.3 + d), 0.15);
    if (t > 3 && d > 0.45 && (unseen(p) || t > 20)) putBack(b);
  }
  function putBack(b: NpcBody) { outFor.delete(b); resets++; if (!unseen(b.pos)) seen++; const s = w.nav.snap(b.pos); b.reset([s[0], 0, s[2]], b.heading); }
  /** who touches him, and a last guard: next to a neighbor no part of him may fly */
  function touch() {
    const h = c.hero.character; if (!h) return;
    const ids: ArrayLike<number> = h.core.bodies; heroIds ??= new Set(Array.from(ids));
    const k = sim.ragdom.world.backend.contacts, all = [...w.bodies()], hit = new Set<unknown>();
    for (let i = 0; i < k.count; i++) { const a = k.bodyA[i], b = k.bodyB[i], x = heroIds.has(a) ? b : heroIds.has(b) ? a : -1; if (x >= 0) { const o = sim.ragdom.world.partOf(x); if (o) hit.add(o.character); } }
    const hp = c.hero.pelvis(); for (const b of all) { b.touchingHero = hit.has(b.char.core); b.away = [b.pos[0] - hp[0], 0, b.pos[2] - hp[2]]; }
    if (Math.hypot(...sim.vel(ids[0]!)) < 6.5 || !all.some((b) => b.far(c.hero.pelvis()) < 1.5)) return;
    brakes++; for (let i = 0; i < ids.length; i++) { const v = sim.vel(ids[i]!), s = Math.hypot(...v); if (s > 2.5) sim.setVel(ids[i]!, [(v[0] / s) * 2.5, (v[1] / s) * 2.5, (v[2] / s) * 2.5]); }
  }

  /* ---- a head thinks five times a second ---- */
  function decide(m: Mind) {
    w.look(m);
    // she misses her things
    for (const it of c.world.interactables.values()) {
      if (w.ownerOf(it) !== m || it.fixed || it.id === PHONE) continue;
      const home = w.homes.get(it.id); if (!home || !sim.has(it.body) || flat2(sim.pos(it.body), home) < 0.9 || m.item === it.id) continue;
      if (w.hands.get(it.id)?.who !== 'hero') { w.homes.set(it.id, sim.pos(it.body)); continue; } // a neighbor kicked it: it lives here now
      if (m.facts.some((f) => f.kind === 'theft' && w.t - f.t < 60)) continue;
      const held = w.heldByHero(it.id) && w.sees(m, c.hero.pelvis());
      if (held || w.sees(m, home)) { const who = held ? 'hero' : w.enemy(m); w.believe(m, { kind: 'theft', culprit: who, sure: !!held, sev: c.state.stage ? 20 : 7, t: w.t, pos: home, firsthand: true, told: new Set([m.id]) }, true); w.bark(m.id, 'theft', 0.5); if (who === 'hero') w.heat(c.state.stage ? 5 : 1.5, `${m.p.name} misses something`); }
    }
    if (!m.body.steady || (m.beat && w.t < m.beat.until) || (m.task?.firm && m.taskT < m.task.max)) return;
    const best = options(w, m)[0], now = m.task;
    if (!best || (now && (best.id === now.id || best.score < now.score + (now.id === 'home' ? 1.5 : best.id === 'home' ? 0 : 12)))) return;
    finish(m); m.task = best; m.taskT = 0; m.spot = null; m.path = null; m.doorT = 0; m.body.blockedFor = 0; m.tasksRun[best.id] = (m.tasksRun[best.id] ?? 0) + 1;
  }
  function finish(m: Mind, failed = false) { const t = m.task; m.task = null; t?.end?.(); if (t && failed) m.cool.set(t.id, Math.max(m.cool.get(t.id) ?? 0, w.t + 3)); m.body.gesture(m.candle ? 'candle' : 'none'); m.body.stand(); m.body.low = false; m.body.gestures.hold = {}; m.look = m.spot = null; if (t?.id === 'fetch') m.prop = null; }
  const flat2 = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[2] - b[2]);

  function doors(m: Mind) {
    const f = m.p.flat, p = DOORS[f].pos, at = w.inside(m, m.body.pos), busy = [c.hero.pelvis(), ...w.bodies().map((b) => b.pos)].some((q) => flat2(q, p) < 0.65);
    const wants = w.t - m.doorAsk < 1;
    if (at && !wants && w.t - m.ajarAt > 1.5 && !busy && !/^(peek|answer|flee)$/.test(m.task?.id ?? '') && !w.minds.some((o) => o.task?.id === 'borrow' && f === 'f11')) c.world.setDoor(f, 0);
  }
  function emitMood(id: NpcId, m: Mood) { if (moods.get(id) !== m) { moods.set(id, m); c.bus.emit('npc:mood', { npc: id, mood: m }); } }
  const copMood = (): Mood => cop.state === 'hold' || cop.state === 'reach' ? 'furious' : cop.state === 'leave' ? 'resigned' : 'angry';

  /** eyes, face, voice: what the audience reads first */
  function feel(m: Mind, dt: number) {
    const b = m.body, e = b.emotion, g = b.gestures, beat = m.beat && w.t >= m.beat.from && w.t < m.beat.until ? m.beat : null; m.joy = Math.max(0, m.joy - dt);
    const about = beat ? beat.pos : m.look ?? (m.task ? null : m.idleLook(w)), at = about === null ? null : typeof about === 'string' ? w.headOf(about) : about;
    g.gaze = b.steady && at && flat2(at, b.head) > 0.12 ? at : null;
    const hidden = Math.max(0, m.grudge.hero / 100 - 0.1), k = 1 - Math.exp(-(beat ? 14 : 3) * dt), want: Emotion = { anger: m.mood === 'furious' ? 1 : m.mood === 'angry' ? 0.7 : hidden * 0.5, fear: m.mood === 'scared' ? 0.95 : Math.min(1, m.fear / 70), surprise: beat ? beat.surprise : b.steady ? 0 : 0.7, joy: m.joy > 0 ? 0.8 : m.mood === 'helping' ? 0.3 : 0, sad: m.mood === 'resigned' ? 0.6 : m.mood === 'pleading' ? 0.5 : 0 };
    for (const n of Object.keys(e) as (keyof Emotion)[]) e[n] += (want[n] - e[n]) * k;
    b.talk += ((w.talking(m.id) ? 1 : 0) - b.talk) * (1 - Math.exp(-12 * dt));
  }
  /** The moment of noticing: true while she only looks. */
  function beatStep(m: Mind): boolean {
    const x = m.beat; if (!x) return false; if (w.t >= x.until) { m.beat = null; m.body.gesture(m.candle ? 'candle' : 'none'); return false; } if (w.t < x.from) return false;
    if (x.bark && w.t >= x.barkAt) { const [k, a, every] = x.bark; delete x.bark; w.bark(m.id, k, a, every); }
    const urgent = /^(steady|flee|call|borrow|helpup|retrieve)/.test(m.task?.id ?? ''); if (urgent && x.surprise < 0.95) return false;
    m.body.stand(m.body.heading); if (x.gesture && !m.candle) m.body.gesture(x.gesture); return true;
  }
  function carry(m: Mind) {
    if (!m.item) return;
    const it = c.world.interactables.get(m.item); if (!it || !sim.has(it.body)) { m.item = null; return; }
    if (w.heldByHero(m.item)) { m.item = null; return; }
    const h = m.body.hand, y = m.body.heading, k = m.item === PHONE ? 0.05 : 0.14;
    sim.setPose(it.body, [h[0] + Math.sin(y) * k, h[1] + 0.02, h[2] + Math.cos(y) * k], [0, Math.sin(y / 2), 0, Math.cos(y / 2)]); sim.setVel(it.body, m.body.steady ? m.body.vel : [0, 0, 0]);
  }
  function drawPhone() { // body and picture of the one prop this module owns
    phone = sim.addDynamic({ shape: { box: [0.037, 0.075, 0.006] }, pos: [0, -2, 0], mass: 0.2, tag: PHONE });
    const it: Interactable = { id: PHONE, label: "Olga's phone", body: phone, owner: 'olga', verbs: ['grab', 'throw'], catchRadius: 0.15, gripPoint: () => sim.pos(phone) };
    c.world.interactables.set(PHONE, it);
    c.render?.bind(phone, new Mesh(new BoxGeometry(0.074, 0.15, 0.012), new MeshStandardMaterial({ color: 0x15171c, roughness: 0.3, emissive: 0x5f7f9f, emissiveIntensity: 0.6 })));
  }

  function reset() {
    w.t = w.points = w.level = w.quiet = 0; w.police = 'none'; w.officerHere = false; w.dark.clear(); w.hands.clear(); w.homes.clear(); w.battery = 6;
    touched.clear(); lastClear.clear(); w.darkAt = -99; w.sabotages = 0; w.litAt = w.lastFall = w.touched = -99; w.rescue = 0; w.toucher = 'hero'; w.push = null; w.clearTimers(); moods.clear(); outFor.clear(); think = 0; cop.reset();
    for (const m of w.minds) { m.clear(); m.body.reset(w.home(m), DOORS[m.p.flat].yaw); m.body.pinned = false; m.nosy = 6; m.cool.set('peek', m.id === 'valya' ? 3 : m.id === 'olga' ? 11 : 24); m.cool.set('hang', m.id === 'valya' ? 16 : m.id === 'olga' ? 34 : 48); }
    w.officer.reset(PARK, 0);
    for (const f of REAL) c.world.setDoor(f, 0);
    if (!c.world.interactables.has(PHONE) || !sim.has(phone)) drawPhone();
    w.mind('olga')!.item = PHONE; carry(w.mind('olga')!);
  }

  const api: Module & NpcX = {
    name: 'npc',
    init(ctx) {
      c = ctx; sim = c.sim as SimX; w = new Town(c); w.nav = new Nav(sim); cop = new Officer(w); w.onSummon = () => { cop.reset(); cop.state = 'coming'; };
      w.minds = PEOPLE.map((p, i) => new Mind(p, new NpcBody(sim, p.id, atDoor(p.flat, -1.3), DOORS[p.flat].yaw, 11 + i * 7)));
      for (const m of w.minds) { m.body.floor = w.nav; m.body.gestures.slouch = m.id === 'tikhon' ? 6 : m.id === 'valya' ? 4 : -1; }
      sim.addStatic({ shape: { box: [1.5, 0.1, 1.5] }, pos: [PARK[0], -0.1, 0], tag: 'floor' });
      w.officer = new NpcBody(sim, 'officer', PARK, 0, 41); w.officer.gestures.slouch = -5; // chest out
      for (const b of [...w.minds.map((m) => m.body), w.officer]) b.claim = share;
      for (const m of w.minds) {
        m.body.onDown = () => { finish(m); w.drop(m); m.falls++; m.path = null; w.tell(m.id, 'down', m.lastHitBy?.who); w.bark(m.id, 'down', 0.5); const by = m.lastHitBy && w.t - m.lastHitBy.t < 2.5 ? m.lastHitBy.who : null; inc({ kind: 'down', actor: by, victim: m.id, pos: [...m.body.pos], loud: 5 }); if (m.falls % 2 === 0) m.sulkUntil = w.t + 16;
          for (const o of w.minds) if (o !== m && w.sees(o, m.body.pos)) w.notice(o, m.body.pos, { gesture: 'gasp', surprise: 0.8, bark: 'gasp', every: 5 }); };
        m.body.onUp = () => { w.tell(m.id, 'up'); const who = m.lastHitBy; if (who && w.t - who.t < 25) w.notice(m, w.headOf(who.who), { gesture: m.fear > 40 ? 'afraid' : 'hips', bark: 'up', anger: m.grudge.hero / 100, surprise: 0.4, hold: 1.4 }); };
      }
      w.officer.onDown = () => { cop.letGo(true); w.tell('officer', 'down', 'hero'); w.bark('officer', 'down', 0.6); w.heat(8, 'The officer was knocked down'); }; w.officer.onUp = () => { w.tell('officer', 'up'); w.bark('officer', 'up', 0.7); };
      const b = c.bus;
      off.push(sim.onContact(onContact), b.on('hero:grab', (e) => onGrab(e.id)), b.on('hero:release', (e) => { if (w.heldByHero(e.id) === null) w.hands.set(e.id, { who: 'hero', t: w.t, held: false }); }),
        b.on('flat:power', (e) => onPower(e.flat, e.on)), b.on('hero:fall', (e) => { w.lastFall = w.t; w.director.stumble(); inc({ kind: 'fell', actor: 'hero', pos: e.pos, loud: 6 }); for (const m of w.minds) if (w.sees(m, e.pos)) { w.notice(m, e.pos, { gesture: m.p.kind > 0.8 ? 'gasp' : 'facepalm', surprise: 0.7, bark: 'fell', every: 14 }); if (m.p.kind < 0.8) m.joy = 2; } }),
        b.on('prop:use', (e) => onUse(e.id, e.by)), b.on('subtitle', (e) => { w.voiced = true; w.speech = { who: (e as { name?: string }).name ? 'hero' : e.who, from: w.t, until: w.t + e.sec * 0.82 }; }),
        b.on('hero:step', () => cop.stepped()), b.on('hero:shock', (e) => { w.director.stumble(); inc({ kind: 'shock', actor: 'hero', pos: e.pos, loud: 7 }); for (const m of w.minds) if (w.sees(m, e.pos)) w.notice(m, c.hero.head(), { gesture: 'afraid', surprise: 1, bark: 'gasp', every: 4, hold: 1.5 }); }), b.on('spark', (e) => { inc({ kind: 'spark', actor: 'hero', pos: e.pos, loud: 3 + 4 * Math.min(1, e.power) }); for (const m of w.minds) if (e.power > 0.15 && w.onLanding(m.body.pos) && m.body.far(e.pos) < 5) w.notice(m, e.pos, { gesture: 'afraid', surprise: 0.85, bark: 'spark', every: 8, hold: 0.9 }); }),
        b.on('hero:drink', () => inc({ kind: 'drink', actor: 'hero', pos: c.hero.head(), loud: 0 })),
        b.on('prop:break', (e) => { const it = c.world.interactables.get(e.id), o = it && w.ownerOf(it); inc({ kind: 'broke', actor: w.hands.get(e.id)?.who ?? null, victim: o?.id, pos: e.pos, loud: 7 }); for (const m of w.minds) if (m === o || w.sees(m, e.pos)) w.notice(m, e.pos, { gesture: m === o ? 'facepalm' : 'gasp', surprise: 0.8, hold: 1.6, ...(m === o ? { bark: 'broke', anger: 0.6 } : {}) }); }),
        b.on('npc:event', (e) => { if (e.npc === 'valya' && e.kind === 'rescue') w.rescue = w.t + 6; if (e.kind === 'sabotage') { w.touched = w.t; w.toucher = e.npc; } }));
    },
    reset,
    fixed(dt) {
      if (!w.minds.length || w.minds[0]!.body.char.isDisposed) return;
      const live = w.play(); if (live) w.t += dt;
      if (live && w.homes.size === 0 && w.t > 1) for (const it of c.world.interactables.values()) if (sim.has(it.body)) w.homes.set(it.id, sim.pos(it.body));
      if (w.push) { const p = w.push; c.hero.pull(p.f); if ((p.t -= dt) <= 0) w.push = null; }
      touch(); if (live) w.director.step();
      const all = [...w.bodies().map((b) => ({ b, m: w.minds.find((m) => m.body === b) }))];
      think += dt; const turn = Math.floor(w.t / (THINK / 3)) % 3;
      w.minds.forEach((m, i) => {
        m.squeeze = Math.max(0, m.squeeze - dt); m.fear = Math.max(0, m.fear - dt * 3); m.nosy = Math.max(0, m.nosy - dt * 0.8);
        for (const a of Object.keys(m.grudge) as ActorId[]) { const base = m.p.dislikes[a] ?? 0; if (m.grudge[a] > base) m.grudge[a] = Math.max(base, m.grudge[a] - dt * 0.35); }
        if (live && i === turn && think >= THINK / 3) decide(m);
        if (live && m.body.steady && beatStep(m)) { /* she only looks */ }
        else if (m.task && m.body.steady && live) {
          m.taskT += dt; m.mood = m.task.mood; const r = m.taskT > m.task.max ? 'done' : m.task.step(dt, m.taskT);
          if (r !== 'run') finish(m, r === 'fail');
        } else if (!live) m.body.stand();
        if (live) { w.makeRoom(m); feel(m, dt); const o = !w.inside(m, m.body.pos); m.outAt = o ? m.outAt || w.t : 0; }
        if (!m.task) m.mood = m.body.steady ? 'calm' : 'resigned';
        emitMood(m.id, m.mood); doors(m);
      });
      if (think >= THINK / 3) think = 0;
      if (live) cop.step(dt); else if (w.officerHere) w.officer.stand();
      if (w.officerHere) { emitMood('officer', copMood()); const o = w.officer, e = o.emotion; o.talk += ((w.talking('officer') ? 1 : 0) - o.talk) * 0.2; e.anger += ((/hold|reach|chase/.test(cop.state) ? 0.8 : 0.3) - e.anger) * 0.05; }
      for (const { b, m } of all) {
        // nobody stands up through the hero; after a while she insists
        b.pinned = !b.steady && b.downFor < BODY.downTooLong && Math.min(b.far(c.hero.pelvis()), flat2(b.head, c.hero.pelvis()), flat2(b.chest, c.hero.pelvis())) < 0.62;
        if (b.downFor > BODY.downTooLong + (unseen(b.pos) ? 0 : 14) && !b.touchingHero && b.far(c.hero.pelvis()) > 1.2) putBack(b); // wedged in a corner
        keepIn(b, dt); b.step(dt, w.keep(b, 0, !!m && m.squeeze > 0));
      }
      if (!w.officerHere) w.officer.step(dt, []);
      for (const m of w.minds) carry(m);
      if (live) {
        w.quiet += dt; if (w.powered('f13')) w.battery = Math.min(6, w.battery + dt * 0.5);
        const floor = w.dark.size ? 14 : 0; // a dark flat is not forgotten
        if (w.quiet > 7 && w.points > floor) { w.points = Math.max(floor, w.points - dt * 0.45); w.show('They are calming down'); }
      }
    },
    dispose() { off.splice(0).forEach((f) => f()); },
    list(): NpcViewX[] {
      if (!w) return [];
      const view = (b: NpcBody, m?: Mind): NpcViewX => ({
        id: b.id, character: b.char, mood: m ? m.mood : copMood(), action: m ? (b.steady ? m.task?.id ?? 'idle' : b.mode) : cop.state, visible: m ? true : w.officerHere, pos: m || w.officerHere ? b.pos : cop.start(),
        heading: b.heading, hand: b.hand, gesture: b.gestures.want, anger: m ? m.grudge.hero / 100 : 0.5, body: b.mode, gaze: b.gestures.gaze, emotion: b.emotion, talk: b.talk,
        posture: b.low ? 'squat' : b.gestures.want === 'lean' ? 'lean' : 'stand', grip: b.gestures.held('l') > 0.8 ? (b.gestures.held('r') > 0.8 ? 'both' : 'L') : b.gestures.held('r') > 0.8 ? 'R' : null,
        holding: !m ? (b.gestures.want === 'write' ? 'notebook' : null) : m.item === PHONE ? 'phone' : m.item ?? (m.candle ? 'candle' : m.prop),
      });
      return [...w.minds.map((m) => view(m.body, m)), view(w.officer)];
    },
    heat: () => w?.level ?? 0,
    get town() { return w; }, get police() { return cop; }, get brakes() { return brakes; }, get resets() { return resets; }, get seenResets() { return seen; }, mercy(l) { w?.director.ask(l); }, get tension() { return w?.director.tension ?? 0; },
  };
  return api;
}
