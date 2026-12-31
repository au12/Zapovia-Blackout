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
import { Toys } from './toys';
import { Fuse } from './fuse';

export interface WorldX extends WorldApi {
  readonly panel: Panel;
  /** flat 12's plug fuse */
  readonly fuse?: Fuse;
  /** 0 dark .. 1 mains .. 3 two phases */
  readonly testLamp: number;
  /** water on the floor, or null */
  readonly puddle: Vec3 | null;
  readonly glassFull: boolean; readonly teaFull: boolean; readonly radioOn: boolean; readonly worn: boolean;
  /** 0 off, 1..4 */
  readonly station: number;
  /** the switch of the landing's own lamp; it burns only while the main is on */
  readonly landingLamp: boolean;
  /** 0..1, the push button timer */
  readonly stairLight: number;
  /** Tikhon got his unpaid bill: he is ashamed and leaves the breaker alone */
  readonly letterGiven: boolean;
  /** this bell rings by itself */
  readonly tapedBell: FlatId | null;
  /** on his head, lowest first */
  readonly hats: readonly string[];
  readonly signUp: boolean;
  /** body of a loose thing, for tests and art */
  body(id: string): BodyId | null;
}
interface Prop { def: PropDef; body: BodyId; lost: number; /** where it was put last */ rest: Vec3 }
/** what the neighbors make of it */
export const TOY: Record<string, string> = { ball: 'ball', accordion: 'music', radio: 'music', pram: 'game', polisher: 'game', 'slipper-a': 'ball', 'slipper-b': 'ball', ushanka: 'wear', lampshade: 'wear', colander: 'wear', bucket: 'wear', cat: 'pet', chute: 'mess', mailbox: 'game', housephone: 'game', calendar: 'game', 'switch-landing': 'game', 'stair-button': 'game' };
const LOST = 9, BACK = 6, PUDDLE = 45, WET = 800, DRY = 20000, SHOCK = 0.03;

export function createWorld(): Module & WorldX {
  let c: Ctx, k: Kit, doors: Doors, panel: Panel, toys: Toys, fuse: Fuse;
  const props = new Map<string, Prop>(), gone = new Map<string, number>(), off: (() => void)[] = [];
  let full = true, tea = true, teaT = 0, pour = 0, puddle: Vec3 | null = null, puddleT = 0, spilled = false, bite = 0, calm = 0;

  function spawn(def: PropDef): void {
    const { sim } = k, body = sim.addDynamic({ shape: def.shape, pos: def.pos, rot: def.rot, mass: def.mass, restitution: def.restitution, friction: def.friction ?? 0.7, tag: def.id });
    props.set(def.id, { def, body, lost: 0, rest: def.pos }); gone.delete(def.id); k.bind(body, () => shapeMesh(def.id, def.shape, def.color, !!def.ohms && def.ohms < 1));
    const it: HeroItem = {
      id: def.id, label: def.label, body, owner: def.owner, verbs: ['grab', 'throw'], conducts: !!def.ohms, catchRadius: 0.13, tool: def.tool,
      gripPoint: () => k.at(body, def.grip ?? [0, 0, 0]),
      onGrab: (by, s) => { panel.unwedge(def.id); if (by === 'hero') fuse.grabbed(def.id, s); toys.grabbed(def.id, by); },
    };
    const kind = TOY[def.id]; if (kind) Object.assign(it, { toy: kind });
    if (def.hat) Object.assign(it, { wear: true });
    if (def.id === 'sign') Object.defineProperty(it, 'verbs', { get: () => (toys.signBusy ? ['use'] : ['grab', 'throw']) });
    if (def.id.startsWith('fuse') || def.id === 'fork' || def.id === 'sausage') Object.defineProperty(it, 'verbs', { get: () => (fuse.loose(def.id) ? ['grab', 'throw'] : ['use']) }); // a fuse in its holder stays there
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
    panel.unwedge(id); fuse.dropped(id); k.letGo(id); k.drop(id); k.unbind(p.body); k.sim.remove(p.body); props.delete(id); gone.set(id, backIn); toys.dropped(id);
  }
  function home(p: Prop, near = false): void { const at = near ? toys.slot(p.def.id, panel.covers.some((x) => x.open)) : null, h = 'cylinder' in p.def.shape ? p.def.shape.cylinder[0] : 'capsule' in p.def.shape ? p.def.shape.capsule[1] : 0.01; k.sim.setPose(p.body, at ? [at[0], at[1] + h + 0.002, at[2]] : p.def.pos, p.def.rot ?? [0, 0, 0, 1]); k.sim.setVel(p.body, [0, 0, 0], [0, 0, 0]); p.lost = 0; p.rest = k.sim.pos(p.body); }
  function onContact(e: { a: BodyId; b: BodyId; tagA: string; tagB: string; point: Vec3; impulse: number }): void {
    if (e.impulse > 0.25) c.bus.emit('impact', { pos: e.point, tagA: e.tagA, tagB: e.tagB, impulse: e.impulse });
    if (e.impulse > 0.12 && (e.tagA === 'bell' || e.tagB === 'bell')) { const t = e.tagA === 'bell' ? e.tagB : e.tagA; if (props.has(t)) toys.hitBell(e.point, t); }
    if (c.state.time < 1) return; // things settle on their shelves
    for (const t of [e.tagA, e.tagB]) { const p = props.get(t); if (p?.def.breaks && e.impulse > p.def.breaks && !k.held.has(t)) k.next(() => { const q = props.get(t); if (!q) return; const pos = k.sim.pos(q.body); c.bus.emit('prop:break', { id: t, pos }); if (t === 'glass') full = true; if (t === 'tea') tea = true; remove(t, q.def.needed ? BACK : 40); }); }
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
      if (!p.def.needed || (p.def.id === 'sign' && toys.signUp) || k.held.has(p.def.id) || panel.wedges.has(p.def.id) || fuse.inside === p.def.id) { p.lost = 0; continue; }
      const q = k.sim.pos(p.body), out = q[2] > ROOM.maxZ || q[2] < ROOM.minZ - 0.1 || q[0] < ROOM.minX - 0.1, moved = dist(q, p.rest), askew = moved > 0.07 && moved < 0.45;
      if (q[1] > 0.6 && !out && moved >= 0.45 && Math.hypot(...k.sim.vel(p.body)) < 0.05) { p.rest = q; p.lost = 0; continue; } // put down somewhere on purpose
      p.lost = q[1] < 0.6 || out ? p.lost + dt : askew ? p.lost + dt * 2 : 0; if (p.lost > LOST) home(p, true); // knocked over on its own table: stood up again sooner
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
      toys = new Toys(k, { get: (id) => props.get(id), all: () => props.values(), remove, spawn: (id) => { gone.delete(id); if (!props.has(id)) spawn(PROPS.find((p) => p.id === id)!); } });
      fuse = new Fuse(k, { body: (id) => props.get(id)?.body ?? null, remove, flatsOpen: () => !!panel.covers[1]?.open, spawn: (id, at) => { gone.delete(id); if (!props.has(id)) spawn(PROPS.find((p) => p.id === id)!); const p = props.get(id); if (p && at) k.sim.setPose(p.body, at); } });
      doors.untape = (f) => toys.untape(f);
      for (const d of PROPS) if (!d.later) spawn(d);
      off.push(k.sim.onContact(onContact), c.bus.on('npc:event', (e) => {
        if (e.kind === 'lendfuse') { const who = e.npc; k.next(() => fuse.lend(who)); return; }
        if (e.kind !== 'sabotage' || (e.npc === 'tikhon' && toys.letterGiven)) return;
        const lead = panel.plugIn('socket-f12'); if (k.circuit.switchState('f12') === 'on') k.circuit.setSwitch('f12', false); else if (lead) panel.pullOut(lead);
      }), c.bus.on('breaker', (e) => { if (e.tripped) c.bus.emit('spark', { pos: e.id === 'main' ? [0.4, 1.42, -2.1] : [-0.16, 1.6, -2.1], power: 0.8 }); }));
      world.reset!(); // the title screen shows it as it will be
    },
    reset() {
      k.clear(); fuse.reset(); toys.reset(); for (const d of PROPS) if (d.later) remove(d.id, Infinity);
      for (const id of [...gone.keys()]) { const d = PROPS.find((p) => p.id === id)!; if (!d.later) spawn(d); } gone.clear(); stray.clear();
      full = tea = true; teaT = pour = puddleT = bite = calm = 0; spilled = false; puddle = null;
      for (const p of props.values()) home(p);
      doors.reset(); panel.reset(); panel.tieLamp();
    },
    fixed(dt) {
      k.flush(); doors.step(dt); panel.step(dt); fuse.step(dt); const on = panel.stepProps(props.values(), dt); body(on, dt); little(dt); toys.step(dt); if (c.state.phase === 'play') lost(dt);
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
    get panel() { return panel; }, get fuse() { return fuse; }, get testLamp() { return panel?.glow ?? 0; }, get puddle() { return puddle; }, get glassFull() { return full; }, get teaFull() { return tea; }, get radioOn() { return toys?.station > 0; }, get worn() { return !!toys?.hats.includes('colander'); },
    get station() { return toys?.station ?? 0; }, get landingLamp() { return toys?.landingLamp ?? true; }, get stairLight() { return toys?.stairLight ?? 0; }, get letterGiven() { return !!toys?.letterGiven; }, get tapedBell() { return toys?.tapedBell ?? null; }, get hats() { return toys?.hats ?? []; }, get signUp() { return !!toys?.signUp; },
    body: (id) => props.get(id)?.body ?? panel.ends.get(id)?.body ?? null,
  };
  return world;
}
