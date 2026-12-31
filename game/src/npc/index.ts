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
import type { NpcViewX } from './types';
export type { NpcViewX, Gesture } from './types';

const PARK: Vec3 = [30, 0, 0], THINK = 0.2, PHONE = 'olga-phone', REAL: FlatId[] = ['f11', 'f12', 'f13'];
export interface NpcX extends NpcApi { list(): NpcViewX[]; /** for tests and the debug report */ readonly town: Town; readonly police: Officer; /** times the hero had to be slowed */ readonly brakes: number; readonly resets: number }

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
    const m = w.neighborOf(f), pos: Vec3 = [...DOORS[f].pos];
    if (f === 'f12') { if (on) w.litAt = w.t; if (m && on) w.bark('tikhon', 'relight', 0, 5); return; }
    if (on) {
      if (!w.dark.delete(f)) return;
      inc({ kind: 'relight', actor: 'hero', flat: f, pos, loud: 6, visible: false }); if (m) { m.candle = false; w.bark(m.id, 'relight', 0); }
    } else { w.dark.add(f); inc({ kind: 'blackout', actor: w.t - w.touched < 5 && w.toucher !== 'hero' ? w.toucher : 'hero', flat: f, pos, loud: 4, visible: false }); if (m) w.bark(m.id, 'blackout', 0.6); }
  }
  const npcTag = (t: string): NpcId | null => { const i = t.indexOf(':'), n = i > 0 ? t.slice(0, i) : ''; return n === 'valya' || n === 'tikhon' || n === 'olga' || n === 'officer' ? n : null; };
  function onContact(k: { a: BodyId; b: BodyId; tagA: string; tagB: string; point: Vec3; impulse: number }) {
    if (!w.play()) return;
    const A = npcTag(k.tagA), B = npcTag(k.tagB);
    if (!A && !B) { if (k.impulse > 7 && !k.tagA.startsWith('hero:') && !k.tagB.startsWith('hero:')) inc({ kind: 'noise', actor: w.lastHolder(k.a, k.b), pos: k.point, loud: 7 }); return; }
    if (A && B) { // a falling neighbor takes another along: she blames whoever landed on her
      for (const [v, o] of [[A, B], [B, A]] as [NpcId, NpcId][]) if (w.bodyOf(v)!.steady && !w.bodyOf(o)!.steady && k.impulse > 9) { hitBy(v, o); inc({ kind: 'bump', actor: o, victim: v, pos: k.point, loud: 3 }); }
      return;
    }
    const v = (A ?? B)!, body = w.bodyOf(v)!, mine = A ? k.a : k.b, other = A ? k.b : k.a, ot = A ? k.tagB : k.tagA;
    if (ot.startsWith('hero:')) {
      const hv = sim.vel(other), d: Vec3 = [body.pos[0] - k.point[0], 0, body.pos[2] - k.point[2]], l = Math.hypot(d[0], d[2]) || 1, toward = (hv[0] * d[0] + hv[2] * d[2]) / l - (body.vel[0] * d[0] + body.vel[2] * d[2]) / l;
      const reaching = /hand|forearm/.test(ot) && (ot.endsWith('_l') ? c.input.handL : c.input.handR);
      if (reaching && toward > 1.3 && body.steady && !c.hero.fallen) { hitBy(v, 'hero'); body.knock([d[0] / l, 0, d[2] / l], toward > 2 ? 58 : 34); inc({ kind: 'shove', actor: 'hero', victim: v, pos: k.point, loud: 4 }); if (v !== 'officer') w.bark(v, 'shoved', 0.6); }
      else if (k.impulse > 3 && toward > 0.4) { hitBy(v, 'hero'); inc({ kind: 'bump', actor: 'hero', victim: v, pos: k.point, loud: 2 }); if (v !== 'officer') w.bark(v, 'bump', 0.25, 3); }
      return;
    }
    const it = c.world.byBody(other);
    if (!it || it.id === PHONE || sim.mass(other) === 0 || w.minds.some((m) => m.item === it.id)) return;
    const s = sim.vel(other), sp = Math.hypot(...s), h = w.hands.get(it.id);
    if (k.impulse < 2.2 || !h || (!h.held && w.t - h.t > 4)) return;
    hitBy(v, h.who); const dir: Vec3 = sp > 0.5 ? [s[0], 0, s[2]] : [body.pos[0] - k.point[0], 0, body.pos[2] - k.point[2]];
    // the thing already bounced off: give her what a real body would have felt
    if (/:head|:neck/.test(sim.tag(mine)) || k.impulse > 4) body.knock(dir, 46); else body.knock(dir, 15);
    inc({ kind: 'hit', actor: h.who, victim: v, item: it.id, pos: k.point, loud: 6 }); if (v !== 'officer') w.bark(v, 'hit', 0.7);
  }
  const hitBy = (v: NpcId, who: ActorId) => { const m = w.mind(v); if (m) m.lastHitBy = { who, t: w.t }; };

  /** contacts may only loosen as many more as there is room for: whoever is nearest to him */
  function share(first?: NpcBody): boolean {
    const all = w.bodies(), room = BODY.maxPhysical - all.filter((b) => !b.steady).length, near = all.filter((b) => b.steady).sort((a, b) => (a === first ? -1 : b === first ? 1 : a.far(c.hero.pelvis()) - b.far(c.hero.pelvis())));
    near.forEach((b, i) => { b.mayFall = i < room; b.hook(); }); return room > 0;
  }

  let heroIds: Set<number> | null = null, brakes = 0, resets = 0;
  /** a get-up clip or a hard shove can carry somebody through a wall: put them back on the nearest free floor */
  function keepIn(b: NpcBody, dt: number) {
    const p = b.pos; if ((b === w.officer && p[2] > ROOM.maxZ - 0.6) || w.nav.isFree(p)) { outFor.delete(b); return; }
    const s = w.nav.snap(p); if (flat2(s, p) < 0.45) { outFor.delete(b); return; }
    const t = (outFor.get(b) ?? 0) + dt; outFor.set(b, t);
    if (t < (b.mode === 'down' || b.mode === 'physical' ? 2 : 0.1) || flat2(s, c.hero.pelvis()) < 0.75) return;
    outFor.delete(b); resets++; b.reset([s[0], 0, s[2]], b.heading);
  }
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
      if (m.facts.some((f) => f.kind === 'theft' && w.t - f.t < 60)) continue;
      const held = w.heldByHero(it.id) && w.sees(m, c.hero.pelvis());
      if (held || w.sees(m, home)) { const who = held ? 'hero' : w.enemy(m); w.believe(m, { kind: 'theft', culprit: who, sure: !!held, sev: 20, t: w.t, pos: home, firsthand: true, told: new Set([m.id]) }, true); w.bark(m.id, 'theft', 0.5); if (who === 'hero') w.heat(5, `${m.p.name} misses something`); }
    }
    if (!m.body.steady || (m.task?.firm && m.taskT < m.task.max)) return;
    const best = options(w, m)[0];
    if (!best || (m.task && (best.id === m.task.id || best.score < m.task.score + 12))) return;
    finish(m); m.task = best; m.taskT = 0; m.path = null; m.doorT = 0; m.body.blockedFor = 0; m.tasksRun[best.id] = (m.tasksRun[best.id] ?? 0) + 1;
  }
  function finish(m: Mind, failed = false) { const t = m.task; m.task = null; t?.end?.(); if (t && failed) m.cool.set(t.id, Math.max(m.cool.get(t.id) ?? 0, w.t + 3)); m.body.gesture(m.candle ? 'candle' : 'none'); m.body.stand(); }
  const flat2 = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[2] - b[2]);

  function doors(m: Mind) {
    const f = m.p.flat, p = DOORS[f].pos, at = w.inside(m, m.body.pos), busy = [c.hero.pelvis(), ...w.bodies().map((b) => b.pos)].some((q) => flat2(q, p) < 0.65);
    const wants = w.t - m.doorAsk < 1;
    if (at && !wants && !busy && !(m.task?.id === 'watch') && !w.minds.some((o) => o.task?.id === 'borrow' && f === 'f11')) c.world.setDoor(f, 0);
  }
  function emitMood(id: NpcId, m: Mood) { if (moods.get(id) !== m) { moods.set(id, m); c.bus.emit('npc:mood', { npc: id, mood: m }); } }
  const copMood = (): Mood => cop.state === 'hold' || cop.state === 'reach' ? 'furious' : cop.state === 'leave' ? 'resigned' : 'angry';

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
    w.sabotages = 0; w.litAt = w.lastFall = w.touched = -99; w.rescue = 0; w.toucher = 'hero'; w.push = null; w.clearTimers(); moods.clear(); outFor.clear(); think = 0; cop.reset();
    for (const m of w.minds) { m.clear(); m.body.reset(w.home(m), DOORS[m.p.flat].yaw); m.body.pinned = false; }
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
      sim.addStatic({ shape: { box: [1.5, 0.1, 1.5] }, pos: [PARK[0], -0.1, 0], tag: 'floor' });
      w.officer = new NpcBody(sim, 'officer', PARK, 0, 41);
      for (const b of [...w.minds.map((m) => m.body), w.officer]) b.claim = () => share(b);
      for (const m of w.minds) {
        m.body.onDown = () => { finish(m); w.drop(m); m.falls++; m.path = null; w.tell(m.id, 'down', m.lastHitBy?.who); w.bark(m.id, 'down', 0.5); const by = m.lastHitBy && w.t - m.lastHitBy.t < 2.5 ? m.lastHitBy.who : null; inc({ kind: 'down', actor: by, victim: m.id, pos: [...m.body.pos], loud: 5 }); if (m.falls % 2 === 0) m.sulkUntil = w.t + 16; };
        m.body.onUp = () => { w.tell(m.id, 'up'); w.bark(m.id, 'up', m.grudge.hero / 100); };
      }
      w.officer.onDown = () => { cop.letGo(true); w.tell('officer', 'down', 'hero'); w.bark('officer', 'down', 0.6); w.heat(8, 'The officer was knocked down'); }; w.officer.onUp = () => { w.tell('officer', 'up'); w.bark('officer', 'up', 0.7); };
      const b = c.bus;
      off.push(sim.onContact(onContact), b.on('hero:grab', (e) => onGrab(e.id)), b.on('hero:release', (e) => { if (w.heldByHero(e.id) === null) w.hands.set(e.id, { who: 'hero', t: w.t, held: false }); }),
        b.on('flat:power', (e) => onPower(e.flat, e.on)), b.on('hero:fall', (e) => { w.lastFall = w.t; inc({ kind: 'fell', actor: 'hero', pos: e.pos, loud: 6 }); }),
        b.on('hero:shock', (e) => inc({ kind: 'shock', actor: 'hero', pos: e.pos, loud: 7 })), b.on('spark', (e) => inc({ kind: 'spark', actor: 'hero', pos: e.pos, loud: 3 + 4 * Math.min(1, e.power) })),
        b.on('hero:drink', () => inc({ kind: 'drink', actor: 'hero', pos: c.hero.head(), loud: 0 })),
        b.on('prop:break', (e) => { const it = c.world.interactables.get(e.id), o = it && w.ownerOf(it); inc({ kind: 'broke', actor: w.hands.get(e.id)?.who ?? null, victim: o?.id, pos: e.pos, loud: 7 }); if (o) w.bark(o.id, 'broke', 0.6); }),
        b.on('npc:event', (e) => { if (e.npc === 'valya' && e.kind === 'rescue') w.rescue = w.t + 6; if (e.kind === 'sabotage') { w.touched = w.t; w.toucher = e.npc; } }));
    },
    reset,
    fixed(dt) {
      if (!w.minds.length || w.minds[0]!.body.char.isDisposed) return;
      const live = w.play(); if (live) w.t += dt;
      if (live && w.homes.size === 0 && w.t > 1) for (const it of c.world.interactables.values()) if (sim.has(it.body)) w.homes.set(it.id, sim.pos(it.body));
      if (w.push) { const p = w.push; c.hero.pull(p.f); if ((p.t -= dt) <= 0) w.push = null; }
      // only two may be thrown about at once
      touch(); share();
      const all = [...w.bodies().map((b) => ({ b, m: w.minds.find((m) => m.body === b) }))];
      think += dt; const turn = Math.floor(w.t / (THINK / 3)) % 3;
      w.minds.forEach((m, i) => {
        m.squeeze = Math.max(0, m.squeeze - dt); m.fear = Math.max(0, m.fear - dt * 3); m.nosy = Math.max(0, m.nosy - dt * 0.8);
        for (const a of Object.keys(m.grudge) as ActorId[]) { const base = m.p.dislikes[a] ?? 0; if (m.grudge[a] > base) m.grudge[a] = Math.max(base, m.grudge[a] - dt * 0.35); }
        if (live && i === turn && think >= THINK / 3) decide(m);
        if (m.task && m.body.steady && live) {
          m.taskT += dt; const r = m.taskT > m.task.max ? 'done' : m.task.step(dt, m.taskT);
          if (r !== 'run') finish(m, r === 'fail'); else m.mood = m.task.mood;
          w.clearView(m);
        } else if (!live) m.body.stand();
        if (!m.task) m.mood = m.body.steady ? 'calm' : 'resigned';
        emitMood(m.id, m.mood); doors(m);
      });
      if (think >= THINK / 3) think = 0;
      if (live) cop.step(dt); else if (w.officerHere) w.officer.stand();
      if (w.officerHere) emitMood('officer', copMood());
      for (const { b, m } of all) {
        // nobody stands up through the hero; after a while she insists
        b.pinned = !b.steady && b.downFor < BODY.downTooLong && Math.min(b.far(c.hero.pelvis()), flat2(b.head, c.hero.pelvis()), flat2(b.chest, c.hero.pelvis())) < 0.62;
        if (b.downFor > BODY.downTooLong + 6 && !b.touchingHero && b.far(c.hero.pelvis()) > 1.2) { resets++; const s = w.nav.snap(b.pos); b.reset([s[0], 0, s[2]], b.heading); } // wedged in a corner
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
        heading: b.heading, hand: b.hand, gesture: b.gestures.want, anger: m ? m.grudge.hero / 100 : 0.5, body: b.mode,
        holding: !m ? (b.gestures.want === 'write' ? 'notebook' : null) : m.item === PHONE ? 'phone' : m.item ?? (m.candle ? 'candle' : null),
      });
      return [...w.minds.map((m) => view(m.body, m)), view(w.officer)];
    },
    heat: () => w?.level ?? 0,
    get town() { return w; }, get police() { return cop; }, get brakes() { return brakes; }, get resets() { return resets; },
  };
  return api;
}
