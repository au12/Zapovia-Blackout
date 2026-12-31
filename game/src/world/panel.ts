/** The cabinet: sealed covers, levers, studs, wire ends that clamp, conductors wedged across studs, tape and the test lamp. */
import type { BodyId, Vec3 } from '../contract';
import type { HeroX } from '../hero';
import { LEVERS, PANEL, SOCKETS, STUDS } from '../layout';
import { NODE, type SwitchId } from '../circuit';
import { localDistance, qconj, qrot } from '../sim/shapes';
import { dist, type Kit } from './kit';
import { Cable, shapeMesh } from './mesh';
import type { PropDef } from './props';

export type Section = 'door' | 'flats' | 'main';
export const NEED: Record<Section, number> = { door: 1, flats: 2, main: 4 };
export const P = {
  /** a wire end this close to a stud touches it */ touch: 0.13,
  /** and this far away it has come off */ away: 0.2,
  /** seconds of touch before it clamps */ clamp: 0.5,
  /** seconds a thrown lever cannot be gripped again: after down, and after up unless the pointer left it */ rest: 1.5, restOn: 3, left: 0.4,
  tapeReach: 0.17, tapeTime: 1.5, probe: 0.11, testLamp: 6613,
};
const FACE = PANEL.pos[2] + PANEL.depth, WALL = PANEL.pos[2];
const FLAT_STUDS = ['stud-l11', 'stud-l12', 'stud-l13', 'stud-n11', 'stud-n12', 'stud-n13', 'stud-pe'], MAIN_STUDS = ['stud-n0'];

interface Cover { section: Section; handle: string; label: string; body: BodyId; hinge: number; lock: number; open: boolean; angle: number; grip: Vec3; home: Vec3; /** a fixed knob to take hold of: the palm stops on it instead of going through the thin leaf */ knob: BodyId | null }
interface Lever { id: string; sw: SwitchId; body: BodyId; hinge: number; target: number; label: string; since: number; /** seconds the pointer has been off it since the throw */ off: number; /** cannot be gripped */ rest: boolean }
/** a wire end, the lamp's clip or a plug: goes on a target and stays */
interface End { id: string; label: string; body: BodyId; home: Vec3; rest: Vec3 | null; anchor: Vec3 | null; length: number; targets: string[]; at: string | null; clamped: boolean; first: string | null; lock: number; rope: number; t: number; barred: string | null; quiet: 'L' | 'R' | null; quietT: number; color: number }
export interface Wedge { id: string; body: BodyId; studs: string[]; lock: number; volts: number }

const UP = 0.6;
export class Panel {
  covers: Cover[] = []; levers = new Map<string, Lever>(); ends = new Map<string, End>(); wedges = new Map<string, Wedge>(); taped = new Set<string>(); shown = new Set<string>();
  /** 0..~3, how bright the test lamp is */
  glow = 0; probe: string | null = null;
  /** just opened: the hand that opened the cover must not close on what is behind it */
  private fresh = 0; private free = false;
  private tapeT = 0; private tapeAt: string | null = null; private cables: [Cable, () => Vec3, () => Vec3][] = []; private bridged = new Map<string, string>(); private studBody: BodyId; private holdT = new Map<string, number>(); private burst = new Map<string, number>();

  constructor(private readonly k: Kit, private readonly prop: (id: string) => { body: BodyId; def: PropDef } | undefined) {
    const { sim } = k, w = PANEL.width / 2, h = PANEL.height / 2;
    this.studBody = sim.addStatic({ shape: { box: [w, h, 0.01] }, pos: [PANEL.pos[0], PANEL.pos[1], WALL - 0.005], tag: 'panel' });
    k.bind(this.studBody, () => shapeMesh('cabinet', { box: [w, h, 0.01] }, 0x4c4a42, true));
    // studs are seen, not felt: a 1 cm collider would only snag wires
    for (const [id, p] of Object.entries(STUDS)) { const r = k.c.render; if (r) { const m = shapeMesh(id, { box: [0.022, 0.022, 0.03] }, id.startsWith('stud-l') ? 0xb0662f : id === 'stud-pe' ? 0x5f8f3a : 0xb8a45a, true); m.position.set(p[0], p[1], p[2] - 0.03); r.scene.add(m); } }
    this.cover('door', 'door-handle', 'Cabinet door', [-w, PANEL.pos[1], FACE + 0.012], [w, h, 0.008], 1, -2.8);
    this.cover('flats', 'cover-flats', '230 V cover', [-0.53, PANEL.pos[1], FACE - 0.012], [0.385, 0.42, 0.006], 1, -2.7);
    this.cover('main', 'cover-main', '400 V cover', [0.53, PANEL.pos[1], FACE - 0.012], [0.135, 0.42, 0.006], -1, 2.7);
    for (const a of this.covers) for (const b of this.covers) if (a !== b) sim.collide(a.body, b.body, false);
    for (const [id, p] of Object.entries(LEVERS)) this.lever(id, p);
    const y = PANEL.pos[1] - h + 0.02, wire = (id: string, x: number, rest: Vec3, length: number, at: string | null, color: number) => this.end({ id, label: id === 'wire-n0' ? 'Main neutral' : `Neutral, flat ${id.slice(-2)}`, home: rest, rest, anchor: [x, y, WALL + 0.06], length, targets: [...FLAT_STUDS, ...MAIN_STUDS, 'stud-pipe'], first: at, color });
    wire('wire-n11', -0.42, [-0.29, 1.15, -2.175], 0.8, 'stud-n11', 0x2f5fa8); wire('wire-n12', -0.03, [-0.03, 1.09, -2.175], 1.15, null, 0x4f8fe0); wire('wire-n13', 0.1, [0.21, 1.12, -2.175], 0.8, 'stud-n13', 0x2f5fa8); wire('wire-n0', 0.4, [0.5, 1.0, -2.175], 0.8, 'stud-n0', 0x23406e);
    this.end({ id: 'lamp-clip', label: 'Test lamp clip', home: [STUDS['stud-pe']![0], 1.0, -2.175], rest: null, anchor: null, length: 4.5, targets: [...FLAT_STUDS, ...MAIN_STUDS, 'stud-pipe'], first: 'stud-pe', color: 0x202020 });
    for (const [id, z] of [['plug-a', -0.82], ['plug-b', -0.6]] as const) this.end({ id, label: 'Lead with two plugs', home: [-3.08, 0.98, z], rest: null, anchor: null, length: 4.4, targets: Object.keys(SOCKETS), first: null, color: 0xd8d2c2 });
    for (const [id, p] of Object.entries(SOCKETS)) {
      const b = sim.addStatic({ shape: { box: [0.05, 0.05, 0.02] }, pos: [p[0], p[1], WALL + 0.02], tag: 'socket' }); k.bind(b, () => shapeMesh(id, { box: [0.05, 0.05, 0.02] }, 0xd9d3c0));
      this.target(id, `Socket, flat ${id.slice(-2)}`, p, b); this.shown.add(id);
    }
    this.show('stud-pipe');
  }

  /* ---- building ---- */
  private target(id: string, label: string, p: Vec3, body: BodyId): void { this.k.items.set(id, { id, label, body, verbs: ['use'], fixed: true, catchRadius: 0.13, gripPoint: () => [...p] }); }
  private show(id: string): void {
    const n = id.slice(-2), label = id === 'stud-pe' ? 'Earth' : id === 'stud-pipe' ? 'Heating pipe' : id === 'stud-n0' ? 'Main neutral stud' : id === 'stud-n12' ? 'Burnt neutral stud, flat 12' : id.startsWith('stud-l') ? `Live, flat ${n}` : `Neutral stud, flat ${n}`;
    this.shown.add(id); this.target(id, label, STUDS[id]!, this.studBody);
  }
  private cover(section: Section, handle: string, label: string, hingeAt: Vec3, half: Vec3, dir: 1 | -1, angle: number): void {
    const { sim } = this.k, home: Vec3 = [hingeAt[0] + dir * half[0], hingeAt[1], hingeAt[2]];
    const body = sim.addDynamic({ shape: { box: half }, pos: home, mass: 2, friction: 0.05, tag: 'panel-door' });
    const c: Cover = { section, handle, label, body, hinge: sim.hinge(body, null, hingeAt, [0, 1, 0], angle < 0 ? [angle - 0.05, 0.02] : [-0.02, angle + 0.05], 0.4), lock: 0, open: false, angle, home, knob: null, grip: [section === 'door' ? 0.22 : dir * (half[0] - 0.06), section === 'main' ? 0 : -0.08, half[2]] };
    this.covers.push(c); this.k.bind(body, () => shapeMesh(handle, { box: half }, section === 'door' ? 0x6f6a58 : 0x8a8672, true));
  }
  private lever(id: string, p: Vec3): void {
    const { sim } = this.k, main = id === 'lever-main', len = main ? 0.06 : 0.045, half: Vec3 = [main ? 0.045 : 0.03, main ? 0.02 : 0.014, len];
    const body = sim.addDynamic({ shape: { box: half }, pos: [p[0], p[1], p[2] + len], mass: 0.4, tag: 'lever' });
    const l: Lever = { id, sw: main ? 'main' : (id.slice(8) as SwitchId), body, hinge: sim.hinge(body, null, p, [-1, 0, 0], [-0.75, 0.75], 0.02), target: UP, since: 9, off: 9, rest: false, label: main ? 'Main switch' : `Breaker, flat ${id.slice(-2)}` };
    this.levers.set(id, l); for (const c of this.covers) sim.collide(body, c.body, false);
    this.k.bind(body, () => shapeMesh(id, { box: half }, main ? 0xa62b1f : 0x1d1d1f));
  }
  private end(o: Pick<End, 'id' | 'label' | 'home' | 'rest' | 'anchor' | 'length' | 'targets' | 'first' | 'color'>): void {
    const { sim } = this.k, shape = { capsule: [0.055, 0.015] as [number, number] };
    const body = sim.addDynamic({ shape, pos: o.home, mass: 0.15, tag: 'wire' });
    const e: End = { ...o, body, at: null, clamped: false, lock: 0, rope: 0, t: 0, barred: null, quiet: null, quietT: 0 };
    for (const c of this.covers) sim.collide(body, c.body, false);
    for (const l of this.levers.values()) sim.collide(body, l.body, false);
    for (const x of this.ends.values()) sim.collide(body, x.body, false);
    this.ends.set(o.id, e); this.k.bind(body, () => shapeMesh(o.id, shape, o.color));
    const here = () => sim.pos(body);
    if (o.anchor) this.cables.push([new Cable(o.id, o.length * 0.6, 0.006, o.color), () => o.anchor!, here]);
    else if (o.id === 'lamp-clip') this.cables.push([new Cable(o.id, 1.6, 0.004, o.color), here, () => { const t = this.prop('test-lamp'); return t ? this.k.at(t.body, [0, -0.1, 0]) : here(); }]);
    else if (o.id === 'plug-b') this.cables.push([new Cable('lead', o.length, 0.007, o.color), here, () => sim.pos(this.ends.get('plug-a')!.body)]);
    for (const [c] of this.cables.slice(-1)) this.k.c.render?.scene.add(c.mesh);
  }
  private item(e: End): void {
    const it = this.k.add({
      id: e.id, label: e.label, body: e.body, verbs: ['grab'], catchRadius: 0.13, gripPoint: () => this.k.sim.pos(e.body), snap: true,
      onGrab: () => { if (e.lock) { this.k.sim.breakJoint(e.lock); e.lock = 0; } e.clamped = false; e.barred = e.at; e.t = 0; },
    });
    // right after it clamps, the same button release must not take it off again
    Object.defineProperty(it, 'verbs', { get: () => (e.quiet || e.quietT > 0 || (this.fresh > 0 && !this.k.held.has(e.id)) ? ['use'] : ['grab']) });
  }

  /* ---- start and restart ---- */
  reset(): void {
    const { sim, circuit } = this.k; this.fresh = 0;
    for (const w of [...this.wedges.keys()]) this.unwedge(w);
    for (const [id] of this.bridged) circuit.link(`prop:${id}`, null); this.bridged.clear(); this.holdT.clear(); this.burst.clear();
    for (const s of this.taped) circuit.link(`tape:${s}`, null); this.taped.clear(); this.tapeT = 0; this.tapeAt = null; this.glow = 0; this.probe = null;
    for (const c of this.covers) {
      if (c.lock) sim.breakJoint(c.lock);
      sim.hingeMotor(c.hinge, 0, 0, 0, 0); sim.setPose(c.body, c.home, [0, 0, 0, 1]); sim.setVel(c.body, [0, 0, 0]);
      c.lock = sim.fixedJoint(c.body, null, c.home); c.open = false; this.dropKnob(c);
    }
    for (const l of this.levers.values()) { this.k.drop(l.id); l.target = 9; l.since = l.off = 9; l.rest = false; }
    for (const id of [...FLAT_STUDS, ...MAIN_STUDS]) { this.k.items.delete(id); this.shown.delete(id); }
    for (const e of this.ends.values()) {
      this.k.drop(e.id); if (e.lock) sim.breakJoint(e.lock); if (e.rope) sim.breakJoint(e.rope);
      Object.assign(e, { lock: 0, rope: 0, at: null, clamped: false, t: 0, barred: null, quiet: null, quietT: 0 });
      sim.setPose(e.body, e.home, e.anchor ? [0, 0, 0, 1] : [0, 0, Math.SQRT1_2, Math.SQRT1_2]); sim.setVel(e.body, [0, 0, 0]);
      if (e.anchor) e.rope = sim.distanceJoint(e.body, null, e.home, e.anchor, e.length);
      if (e.id === 'plug-b') { const a = this.ends.get('plug-a')!; e.rope = sim.distanceJoint(e.body, a.body, e.home, a.home, e.length); }
      if (e.first) this.fasten(e, e.first, true);
    }
    for (const p of ['plug-a', 'plug-b']) { this.item(this.ends.get(p)!); circuit.link(`${p}:l`, null); circuit.link(`${p}:n`, null); }
    circuit.link('test-lamp', null); this.offerCover('door');
  }
  /** the test lamp was put back: tie its clip to the new body */
  tieLamp(): void { const e = this.ends.get('lamp-clip')!, t = this.prop('test-lamp'), { sim } = this.k; if (e.rope) sim.breakJoint(e.rope); e.rope = t ? sim.distanceJoint(e.body, t.body, sim.pos(e.body), sim.pos(t.body), e.length) : 0; }
  private offerCover(s: Section): void {
    const c = this.covers.find((x) => x.section === s)!, { k } = this, at: Vec3 = [c.home[0] + c.grip[0], c.home[1] + c.grip[1], c.home[2] + c.grip[2] + 0.012];
    c.knob = k.sim.addStatic({ shape: { box: [0.05, 0.02, 0.012] }, pos: at, tag: 'panel-knob' });
    k.add({ id: c.handle, label: c.label, body: c.knob, fixed: true, verbs: ['grab', 'use'], catchRadius: 0.16, gripPoint: () => [...at], onGrab: (by) => {
      if (by !== 'hero') return;
      const have = k.c.state.measures, need = NEED[s];
      k.next(() => { k.letGo(c.handle); if (have < need) k.c.bus.emit('section:refused', { section: s, owed: need - have }); else this.open(c); });
    } });
  }
  private dropKnob(c: Cover): void { this.k.drop(c.handle); if (c.knob !== null) this.k.sim.remove(c.knob); c.knob = null; }
  open(c: Cover): void {
    if (c.open) return;
    const { sim } = this.k; c.open = true; sim.breakJoint(c.lock); c.lock = 0; this.dropKnob(c);
    const hero = this.k.c.hero.character; if (hero?.core) for (const b of hero.core.bodies as Int32Array) sim.collide(c.body, b, false); // it swings past him, never through his balance
    sim.hingeMotor(c.hinge, c.angle, 14, 5, 9);
    if (c.section === 'door') { this.offerCover('flats'); this.offerCover('main'); }
    else {
      for (const id of c.section === 'flats' ? FLAT_STUDS : MAIN_STUDS) this.show(id);
      for (const l of this.levers.values()) if ((l.sw === 'main') === (c.section === 'main')) {
        const it = this.k.add({ id: l.id, label: l.label, body: l.body, verbs: ['grab'], catchRadius: 0.12, gripPoint: () => this.k.at(l.body, [0, 0, l.sw === 'main' ? 0.05 : 0.035]) });
        // his hand opens by itself after a throw: a second tap, meant as letting go, must not throw it back
        Object.defineProperty(it, 'verbs', { get: () => (l.rest && !this.k.held.has(l.id) ? ['use'] : ['grab']) });
      }
      for (const e of this.ends.values()) if (e.id === 'wire-n0' ? c.section === 'main' : c.section === 'flats' && !e.id.startsWith('plug')) this.item(e);
    }
    this.fresh = 1.3; this.k.c.bus.emit('section:open', { section: c.section });
  }

  /* ---- wire ends ---- */
  private place(id: string): Vec3 { return STUDS[id] ?? SOCKETS[id]!; }
  private taken(id: string, by: End): boolean { return id !== 'stud-pe' && id !== 'stud-pipe' && by.id !== 'lamp-clip' && [...this.ends.values()].some((e) => e !== by && e.id !== 'lamp-clip' && e.at === id); }
  private join(e: End, id: string | null): void {
    const { circuit } = this.k;
    if (e.id === 'lamp-clip') return;
    if (e.id.startsWith('plug')) { const n = id?.slice(-2); circuit.link(`${e.id}:l`, n ? 'PL' : null, `L${n}`, 0.1); circuit.link(`${e.id}:n`, n ? 'PN' : null, `W${n}`, 0.1); }
    else circuit.link(e.id, id ? e.id : null, id ?? undefined);
  }
  private touchOn(e: End, id: string): void {
    const live = e.id.startsWith('wire') ? this.k.circuit.between(e.id, id) : 0;
    e.at = id; e.t = 0; this.join(e, id); if (live > 50) this.k.c.bus.emit('spark', { pos: [...this.place(id)], power: Math.min(1, live / 400) });
  }
  private touchOff(e: End): void {
    const at = e.at!; e.at = null; e.t = 0; this.join(e, null);
    if (this.taped.has(at) && ![...this.ends.values()].some((x) => x.at === at)) { this.taped.delete(at); this.k.circuit.link(`tape:${at}`, null); this.k.c.bus.emit('tape', { state: 'peel', joint: at }); }
    this.k.c.bus.emit('terminal:disconnect', { a: e.id, b: at });
  }
  private fasten(e: End, id: string, silent = false): void {
    const { sim } = this.k, p = this.place(id), clip = e.id === 'lamp-clip', q: Vec3 = [p[0] + (clip ? 0.03 : 0), p[1] - 0.045, p[2] + 0.03];
    if (e.at !== id) this.touchOn(e, id);
    if (e.lock) sim.breakJoint(e.lock);
    sim.setPose(e.body, q, [0, 0, 0, 1]); sim.setVel(e.body, [0, 0, 0]); e.lock = sim.fixedJoint(e.body, null, q); e.clamped = true;
    if (!silent) this.k.c.bus.emit('terminal:connect', { a: e.id, b: id, via: e.id.startsWith('plug') ? 'plug' : 'clamp' });
  }
  private stepEnds(dt: number): void {
    const { k } = this, { sim } = k;
    for (const e of this.ends.values()) {
      if (e.quiet) { if (!k.pressing(e.quiet)) { e.quiet = null; e.quietT = 0.3; } } else e.quietT = Math.max(0, e.quietT - dt);
      const h = k.held.get(e.id), p = sim.pos(e.body);
      if (e.clamped) continue;
      if (e.at && dist(p, this.place(e.at)) > P.away) this.touchOff(e);
      if (e.barred && dist(p, this.place(e.barred)) > P.away) e.barred = null;
      if (h && !e.at) {
        let best: string | null = null, bd = P.touch;
        // the stud he points at wins over the ones the wire brushes on the way there
        const want = h.by === 'hero' ? (k.c.hero as Partial<HeroX>).target?.(h.side)?.id : null, only = want && e.targets.includes(want) && this.shown.has(want) && want !== e.barred && !this.taken(want, e) ? want : null;
        for (const id of e.targets) if ((!only || id === only) && this.shown.has(id) && id !== e.barred && !this.taken(id, e)) { const d = dist(p, this.place(id)); if (d < bd) { bd = d; best = id; } }
        if (best) this.touchOn(e, best);
      }
      if (e.at && e.barred !== e.at) {
        e.t += dt;
        if (e.t >= P.clamp || !h) { const at = e.at; if (h?.by === 'hero') { k.letGo(e.id); if (k.held.has(e.id)) continue; for (const x of this.ends.values()) if (!k.held.has(x.id)) x.quiet = h.side; } this.fasten(e, at); } // a shocked hand does not open: try again next step
      } else if (e.at && !h) this.fasten(e, e.at, true); // taken hold of and let go again: still on
      else if (!h && e.rest) { // stiff copper stands where it was bent
        const v = sim.vel(e.body); sim.force(e.body, [(e.rest[0] - p[0]) * 14 - v[0] * 1.2, (e.rest[1] - p[1]) * 14 - v[1] * 1.2 + 1.45, (e.rest[2] - p[2]) * 14 - v[2] * 1.2]);
      }
    }
  }
  /** back to its place: lost plugs, or Tikhon pulling the lead out */
  pullOut(id: string): void { const e = this.ends.get(id); if (!e) return; if (e.lock) { this.k.sim.breakJoint(e.lock); e.lock = 0; } e.clamped = false; if (e.at) this.touchOff(e); }
  plugIn(socket: string): string | null { for (const e of this.ends.values()) if (e.at === socket) return e.id; return null; }

  /* ---- levers ---- */
  private stepLevers(dt: number): void {
    const { k } = this, { sim, circuit } = k;
    for (const l of this.levers.values()) {
      const s = circuit.switchState(l.sw), a = sim.hingeAngle(l.hinge);
      l.since += dt; if (l.off < P.left) l.off = (k.c.hero as Partial<HeroX>).hover?.()?.id === l.id ? 0 : l.off + dt;
      // a tap on a resting lever leaves the hand reaching for a while: it stays locked until that hand is down again
      if (l.rest && !this.due(l) && !k.pressing('L') && !k.pressing('R')) l.rest = false;
      // one throw at a time: a shaking hand must not chatter the contacts
      if (k.byHero(l.id) && l.since > 0.8) {
        if (s === 'on' && a < -0.1) this.flip(l, false); else if (s === 'tripped' && a < -0.3) this.flip(l, false); else if (s === 'off' && a > 0.1) this.flip(l, true);
      }
      const now = circuit.switchState(l.sw), t = now === 'on' ? UP : now === 'off' ? -UP : 0;
      if (t !== l.target) { l.target = t; sim.hingeMotor(l.hinge, t, l.sw === 'main' ? 5 : 3, 0.12, l.sw === 'main' ? 2.2 : 1.4); sim.wake(l.body); }
    }
  }
  private due(l: Lever): boolean { return l.since < P.rest || (this.k.circuit.switchState(l.sw) === 'on' && l.since < P.restOn && l.off < P.left); }
  private flip(l: Lever, on: boolean): void { l.since = l.off = 0; l.rest = true; this.k.circuit.setSwitch(l.sw, on); if (l.sw === 'main') this.k.c.bus.emit('spark', { pos: [...LEVERS[l.id]!], power: 0.3 }); }
  leverAngle(id: string): number { const l = this.levers.get(id); return l ? this.k.sim.hingeAngle(l.hinge) : 0; }

  /* ---- anything that conducts ---- */
  private points(): [string, Vec3][] {
    const out: [string, Vec3][] = [...this.shown].filter((s) => s.startsWith('stud')).map((s) => [s, this.place(s)]);
    for (const e of this.ends.values()) if (e.id.startsWith('wire') && this.k.items.has(e.id) && !e.at) { const p = this.k.sim.pos(e.body); out.push([e.id, [p[0], p[1] + 0.06, p[2]]]); }
    return out;
  }
  /** nodes a prop touches */
  private contacts(body: BodyId, def: PropDef, pts: [string, Vec3][]): string[] {
    const o = this.k.sim.pos(body); if (Math.abs(o[0] - 0.2) > 1.3 || o[2] > WALL + 0.6) return [];
    const inv = qconj(this.k.sim.rot(body));
    return pts.filter(([, p]) => { const l = qrot(inv, [p[0] - o[0], p[1] - o[1], p[2] - o[2]]); return localDistance(def.shape, ...l) < 0.045; }).map(([id]) => id);
  }
  stepProps(list: Iterable<{ body: BodyId; def: PropDef }>, dt: number): Map<string, string[]> {
    const pts = this.points(), all = new Map<string, string[]>(), { k } = this;
    for (const { body, def } of list) {
      if (!def.ohms) continue;
      const w = this.wedges.get(def.id), on = w ? w.studs : this.contacts(body, def, pts), nodes = [...new Set(on.map((s) => NODE[s] ?? s))];
      all.set(def.id, on);
      const key = nodes.length > 1 ? `${nodes[0]}|${nodes[1]}` : '', was = this.bridged.get(def.id) ?? '';
      if (key !== was) {
        const volts = key ? k.circuit.between(nodes[0]!, nodes[1]!) : 0;
        if (key) { this.bridged.set(def.id, key); k.circuit.link(`prop:${def.id}`, nodes[0]!, nodes[1]!, def.ohms); } else { this.bridged.delete(def.id); k.circuit.link(`prop:${def.id}`, null); }
        if (w) w.volts = volts;
        if (volts > 50) k.c.bus.emit('spark', { pos: k.sim.pos(body), power: def.ohms < 1 ? Math.min(1, volts / 230) : 0.3 });
        if (volts > 100 && def.ohms < 1) this.burst.set(def.id, 0.12);
      }
      const fuse = this.burst.get(def.id);
      if (fuse !== undefined) { // a dead short: the breakers get their few cycles, then it is thrown back at him
        if (fuse > 0) this.burst.set(def.id, fuse - dt);
        else { this.burst.delete(def.id); this.holdT.set(def.id, -1.5); k.next(() => { this.unwedge(def.id); k.letGo(def.id); if (k.sim.has(body)) k.sim.setVel(body, [(k.c.rng() - 0.5) * 2, 2, 2.6], [6, 2, 3]); }); }
      }
      const s = k.byHero(def.id);
      if (def.span && s && !w) {
        const p = k.sim.pos(body), g = k.at(body, def.grip ?? [0, 0, 0]);
        let near: string | null = null, bd = 0.15;
        for (const [id, q] of pts) if (id.startsWith('stud') && id !== 'stud-pipe') { const d = Math.min(dist(p, q), dist(g, q)); if (d < bd) { bd = d; near = id; } }
        const t = near ? (this.holdT.get(def.id) ?? 0) + dt : 0; this.holdT.set(def.id, t);
        if (near && t > 0.6) { const n = near, x = g[0]; this.holdT.set(def.id, 0); k.next(() => this.wedge(def, body, n, x)); }
      }
    }
    return all;
  }
  /** lay it across this stud and the one beside it, on the side it was offered from */
  private wedge(def: PropDef, body: BodyId, stud: string, x: number): void {
    const { k } = this, a = this.place(stud), row = [...this.shown].filter((s) => s.startsWith('stud') && s !== stud && Math.abs(this.place(s)[1] - a[1]) < 0.05 && Math.abs(this.place(s)[0] - a[0]) < 0.3);
    if (!row.length) return;
    const b = row.sort((p, q) => Math.abs(this.place(p)[0] - x) - Math.abs(this.place(q)[0] - x))[0]!, B = this.place(b);
    k.letGo(def.id); if (k.held.has(def.id)) return;
    const long = 'box' in def.shape, pos: Vec3 = [(a[0] + B[0]) / 2, a[1] + 0.03, a[2] + 0.035];
    k.sim.setPose(body, pos, long ? [0, 0, 0, 1] : [0, 0, Math.SQRT1_2, Math.SQRT1_2]); k.sim.setVel(body, [0, 0, 0]);
    this.wedges.set(def.id, { id: def.id, body, studs: [stud, b], lock: k.sim.fixedJoint(body, null, pos), volts: 0 });
    k.c.bus.emit('terminal:connect', { a: stud, b, via: def.id });
  }
  unwedge(id: string): void { const w = this.wedges.get(id); if (!w) return; this.wedges.delete(id); if (this.k.sim.has(w.body)) this.k.sim.breakJoint(w.lock); this.k.c.bus.emit('terminal:disconnect', { a: w.studs[0]!, b: w.studs[1]! }); }

  /* ---- tape and test lamp ---- */
  private stepTape(dt: number): void {
    const { k } = this, t = this.prop('tape'), h = t && k.byHero('tape'); let at: string | null = null;
    if (t && h) { const p = k.sim.pos(t.body); let bd = P.tapeReach; for (const e of this.ends.values()) if (e.clamped && e.id.startsWith('wire') && !this.taped.has(e.at!)) { const d = Math.min(dist(p, this.place(e.at!)), dist(p, k.sim.pos(e.body))); if (d < bd) { bd = d; at = e.at; } } }
    if (at !== this.tapeAt) { this.tapeAt = at; this.tapeT = 0; if (at) k.c.bus.emit('tape', { state: 'start', joint: at }); }
    if (!at || (this.tapeT += dt) < P.tapeTime) return;
    this.taped.add(at); this.tapeAt = null; this.tapeT = 0;
    if (at === 'stud-n12') k.circuit.link(`tape:${at}`, at, 'stud-n11', 0.02); // it presses the wire onto sound copper
    k.c.bus.emit('tape', { state: 'done', joint: at });
  }
  private stepLamp(): void {
    const { k } = this, t = this.prop('test-lamp'), clip = this.ends.get('lamp-clip')!; let at: string | null = null;
    if (t && k.held.has('test-lamp')) { const tip = k.at(t.body, [0, 0.11, 0]), mid = k.sim.pos(t.body); let bd = P.probe; for (const [id, p] of this.points()) { const d = Math.min(dist(tip, p), dist(mid, p) + 0.02); if (d < bd) { bd = d; at = id; } } for (const e of this.ends.values()) if (!at && e.id.startsWith('wire') && this.shown.has('stud-pe') && dist(tip, k.sim.pos(e.body)) < P.probe) at = e.id; }
    this.probe = at; const ok = at && clip.at; k.circuit.link('test-lamp', ok ? at : null, clip.at ?? undefined, P.testLamp);
    this.glow = ok ? (k.circuit.between(at!, clip.at!) / 230) ** 2 : 0;
  }
  get tapeProgress(): number { return this.tapeT / P.tapeTime; }

  /** his trailing arm must not hook the edge of the closed door as he walks along it; his body still leans on it */
  private freeArms(): void {
    const b = (this.k.c.hero as Partial<HeroX>).body; if (this.free || !b) return; this.free = true;
    for (const c of this.covers) for (const n of ['clavicle', 'upperarm', 'forearm', 'hand']) for (const e of ['_l', '_r']) this.k.sim.collide(c.body, b.part(n + e), false);
  }
  step(dt: number): void { this.freeArms(); this.fresh = Math.max(0, this.fresh - dt); this.stepEnds(dt); this.stepLevers(dt); this.stepTape(dt); this.stepLamp(); }
  frame(): void { for (const [c, a, b] of this.cables) c.update(a(), b()); }
}
