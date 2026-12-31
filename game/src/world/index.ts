/** The landing: room, doors, cabinet and every loose thing, with one set of rules for all of them. */
import type { BodyId, Ctx, FlatId, Module, Side, Vec3, WorldApi } from '../contract';
import { DOORS, ROOM, STAIRS, STEPS } from '../layout';
import type { HeroItem, HeroX } from '../hero';
import { Kit, dist } from './kit';
import { shapeMesh } from './mesh';
import { Doors } from './doors';
import { Panel } from './panel';
import { PROPS, type PropDef } from './props';
import { buildRoom } from './room';

export interface WorldX extends WorldApi {
  readonly panel: Panel;
  /** 0 dark .. 1 mains .. 3 two phases */
  readonly testLamp: number;
  /** water on the floor, or null */
  readonly puddle: Vec3 | null;
  readonly glassFull: boolean; readonly teaFull: boolean; readonly radioOn: boolean; readonly worn: boolean;
  /** body of a loose thing, for tests and art */
  body(id: string): BodyId | null;
}
interface Prop { def: PropDef; body: BodyId; lost: number }
const LOST = 9, BACK = 6, PUDDLE = 45, WET = 800, DRY = 20000, SHOCK = 0.03;

export function createWorld(): Module & WorldX {
  let c: Ctx, k: Kit, doors: Doors, panel: Panel;
  const props = new Map<string, Prop>(), gone = new Map<string, number>(), off: (() => void)[] = [];
  let full = true, tea = true, teaT = 0, pour = 0, radio = false, worn = 0, puddle: Vec3 | null = null, puddleT = 0, spilled = false, bite = 0, calm = 0;

  function spawn(def: PropDef): void {
    const { sim } = k, body = sim.addDynamic({ shape: def.shape, pos: def.pos, rot: def.rot, mass: def.mass, restitution: def.restitution, friction: 0.7, tag: def.id });
    props.set(def.id, { def, body, lost: 0 }); gone.delete(def.id); k.bind(body, () => shapeMesh(def.id, def.shape, def.color, !!def.ohms && def.ohms < 1));
    const it: HeroItem = {
      id: def.id, label: def.label, body, owner: def.owner, verbs: ['grab', 'throw'], conducts: !!def.ohms, catchRadius: 0.13, tool: def.tool,
      gripPoint: () => k.at(body, def.grip ?? [0, 0, 0]),
      onGrab: () => { panel.unwedge(def.id); if (def.id === 'colander' && worn) { sim.breakJoint(worn); worn = 0; } if (def.id === 'radio') { radio = !radio; c.bus.emit('prop:use', { id: 'radio', by: k.held.get('radio')?.by ?? 'hero' }); } },
      onRelease: (by) => { if (def.id === 'colander' && by === 'hero') k.next(wear); },
    };
    if (def.id === 'test-lamp') it.tip = () => k.at(body, [0, 0.11, 0]);
    if (def.id === 'bottle') Object.assign(it, { drink: 'vodka' });
    if (['bottle', 'glass', 'tea'].includes(def.id)) it.tool = true; // held firmly: it does not dangle
    if (def.id === 'glass') { Object.defineProperty(it, 'drink', { get: () => (full ? 'vodka' : null) }); it.onDrink = () => { full = false; }; }
    if (def.id === 'tea') { Object.defineProperty(it, 'drink', { get: () => (tea ? 'tea' : null) }); it.onDrink = () => { tea = false; teaT = 0; }; }
    k.add(it);
    if (def.id === 'test-lamp') panel.tieLamp();
  }
  function remove(id: string, backIn: number): void {
    const p = props.get(id); if (!p) return;
    panel.unwedge(id); k.letGo(id); k.drop(id); k.unbind(p.body); k.sim.remove(p.body); props.delete(id); gone.set(id, backIn);
    if (id === 'colander') worn = 0;
  }
  function home(p: Prop): void { k.sim.setPose(p.body, p.def.pos, p.def.rot ?? [0, 0, 0, 1]); k.sim.setVel(p.body, [0, 0, 0]); p.lost = 0; }
  function wear(): void {
    const p = props.get('colander'), h = c.hero as HeroX, head = c.hero.head(); if (!p || worn || k.held.has('colander') || dist(k.sim.pos(p.body), head) > 0.32 || !h.body) return;
    const b = h.body.part('head'), at: Vec3 = [head[0], head[1] + 0.13, head[2]];
    for (const part of h.character.core.bodies as Int32Array) k.sim.collide(p.body, part, false);
    k.sim.setPose(p.body, at, [1, 0, 0, 0]); k.sim.setVel(p.body, k.sim.vel(b)); worn = k.sim.fixedJoint(p.body, b, at); c.bus.emit('prop:use', { id: 'colander', by: 'hero' });
  }
  function onContact(e: { a: BodyId; b: BodyId; tagA: string; tagB: string; point: Vec3; impulse: number }): void {
    if (e.impulse > 0.25) c.bus.emit('impact', { pos: e.point, tagA: e.tagA, tagB: e.tagB, impulse: e.impulse });
    if (c.state.time < 1) return; // things settle on their shelves
    for (const t of [e.tagA, e.tagB]) { const p = props.get(t); if (p?.def.breaks && e.impulse > p.def.breaks && !k.held.has(t)) k.next(() => { const q = props.get(t); if (!q) return; const pos = k.sim.pos(q.body); c.bus.emit('prop:break', { id: t, pos }); if (t === 'glass') full = true; if (t === 'tea') tea = true; if (t === 'radio') radio = false; remove(t, q.def.needed ? BACK : 40); }); }
  }
  /** hands on copper, feet on concrete */
  function body(on: Map<string, string[]>, dt: number): void {
    const pts: string[] = [];
    if (panel.shown.has('stud-pe') || puddle) for (const s of ['L', 'R'] as Side[]) {
      const id = c.hero.held(s), held = id ? on.get(id) : undefined;
      if (held?.length) pts.push(held[0]!);
      else if (!id && k.pressing(s) && !c.hero.fallen) { const h = c.hero.hand(s); for (const st of panel.shown) if (st.startsWith('stud') && dist(h, k.items.get(st)!.gripPoint()) < 0.095) { pts.push(st); break; } }
    }
    const p = c.hero.pelvis(), wet = !!puddle && Math.hypot(p[0] - puddle[0], p[2] - puddle[2]) < 0.75;
    k.circuit.body(pts, wet ? WET : DRY); calm = Math.max(0, calm - dt);
    const z = k.circuit.shock;
    if (pts.length && z.amps > SHOCK && calm === 0 && c.state.phase === 'play') { calm = 2.2; const s = c.hero.hand(k.pressing('R') ? 'R' : 'L'); c.hero.shock(0.8); c.bus.emit('hero:shock', { volts: Math.round(z.volts), pos: s }); c.bus.emit('spark', { pos: s, power: 0.5 }); }
  }
  function little(dt: number): void { // glass, tea, bucket, sausage
    const { sim } = k, b = props.get('bottle'), g = props.get('glass'), u = props.get('bucket'), s = props.get('sausage');
    pour = b && g && !full && (k.held.has('bottle') || k.held.has('glass')) && dist(sim.pos(b.body), sim.pos(g.body)) < 0.26 ? pour + dt : 0; if (pour > 0.4) { full = true; pour = 0; c.bus.emit('prop:use', { id: 'glass', by: 'hero' }); }
    if (!tea && (teaT += dt) > 40) tea = true;
    if (u) { const q = sim.rot(u.body), up = 1 - 2 * (q[0] * q[0] + q[2] * q[2]); if (up < 0.5 && !spilled) { spilled = true; const p = sim.pos(u.body); puddle = [p[0], 0, p[2]]; puddleT = 0; c.bus.emit('prop:use', { id: 'bucket', by: k.held.get('bucket')?.by ?? 'hero' }); } }
    if (puddle && (puddleT += dt) > PUDDLE) puddle = null;
    bite = s && k.byHero('sausage') && dist(sim.pos(s.body), c.hero.head()) < 0.26 ? bite + dt : 0; if (bite > 0.6) { bite = 0; c.bus.emit('prop:use', { id: 'sausage', by: 'hero' }); remove('sausage', 40); }
  }
  function lost(dt: number): void {
    for (const [id, t] of gone) if (t - dt <= 0) spawn(PROPS.find((p) => p.id === id)!); else gone.set(id, t - dt);
    for (const p of props.values()) {
      if (!p.def.needed || k.held.has(p.def.id) || panel.wedges.has(p.def.id)) { p.lost = 0; continue; }
      const q = k.sim.pos(p.body), out = q[2] > ROOM.maxZ || q[2] < ROOM.minZ - 0.1 || q[0] < ROOM.minX - 0.1, moved = dist(q, p.def.pos), askew = moved > 0.07 && moved < 0.45;
      p.lost = q[1] < 0.6 || out ? p.lost + dt : askew ? p.lost + dt * 2 : 0; if (p.lost > LOST) home(p); // knocked over on its own table: stood up again sooner
    }
    for (const id of ['plug-a', 'plug-b', 'lamp-clip']) { // these end up on the floor too
      const e = panel.ends.get(id)!, q = k.sim.pos(e.body); if (k.held.has(id) || e.clamped || q[1] > 0.6) { stray.delete(id); continue; }
      const t = (stray.get(id) ?? 0) + dt; stray.set(id, t); if (t > LOST) { stray.delete(id); k.sim.setPose(e.body, e.home, [0, 0, Math.SQRT1_2, Math.SQRT1_2]); k.sim.setVel(e.body, [0, 0, 0]); }
    }
  }
  const stray = new Map<string, number>();

  const world: Module & WorldX = {
    name: 'world',
    init(ctx) {
      c = ctx; k = new Kit(c); buildRoom(c.sim); doors = new Doors(k); panel = new Panel(k, (id) => props.get(id));
      for (const d of PROPS) spawn(d);
      off.push(k.sim.onContact(onContact), c.bus.on('npc:event', (e) => {
        if (e.npc !== 'tikhon' || e.kind !== 'sabotage') return;
        const lead = panel.plugIn('socket-f12'); if (k.circuit.switchState('f12') === 'on') k.circuit.setSwitch('f12', false); else if (lead) panel.pullOut(lead);
      }), c.bus.on('breaker', (e) => { if (e.tripped) c.bus.emit('spark', { pos: e.id === 'main' ? [0.4, 1.42, -2.1] : [-0.16, 1.6, -2.1], power: 0.8 }); }));
      world.reset!(); // the title screen shows it as it will be
    },
    reset() {
      k.clear(); if (worn) k.sim.breakJoint(worn); worn = 0;
      for (const id of [...gone.keys()]) spawn(PROPS.find((p) => p.id === id)!); gone.clear(); stray.clear();
      full = tea = true; teaT = pour = puddleT = bite = calm = 0; radio = spilled = false; puddle = null;
      for (const p of props.values()) home(p);
      doors.reset(); panel.reset(); panel.tieLamp();
    },
    fixed(dt) {
      k.flush(); doors.step(dt); panel.step(dt); const on = panel.stepProps(props.values(), dt); body(on, dt); little(dt); if (c.state.phase === 'play') lost(dt);
    },
    frame() { panel.frame(); },
    dispose() { off.splice(0).forEach((f) => f()); },
    get interactables() { return k?.items ?? new Map(); },
    /** nearest thing a hand could take; studs only when nothing else is there */
    nearest(p, extra = 0) {
      let best: HeroItem | null = null, bd = Infinity;
      for (const i of k.items.values()) { const d = dist(i.gripPoint(), p) - i.catchRadius - extra; if (d < 0) { const s = d + (i.verbs.includes('grab') ? 0 : 10); if (s < bd) { bd = s; best = i; } } }
      return best;
    },
    byBody(b) { for (const i of k.items.values()) if (i.body === b && !i.id.startsWith('stud')) return i; return null; },
    doorOpen: (f) => doors.leaves.get(f)?.open ?? 0,
    setDoor(f, o) { const l = doors.leaves.get(f); if (l) l.want = Math.max(0, Math.min(1, o)); },
    spawnPoints: { officer: [STAIRS.x, -STEPS.count * STEPS.rise, STEPS.footZ - 0.5], ...Object.fromEntries((Object.keys(DOORS) as FlatId[]).map((f) => [f, DOORS[f].pos])) },
    waypoints: [],
    get panel() { return panel; }, get testLamp() { return panel?.glow ?? 0; }, get puddle() { return puddle; }, get glassFull() { return full; }, get teaFull() { return tea; }, get radioOn() { return radio; }, get worn() { return worn > 0; },
    body: (id) => props.get(id)?.body ?? panel.ends.get(id)?.body ?? null,
  };
  return world;
}
