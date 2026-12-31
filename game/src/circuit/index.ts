/** The wiring of the landing panel. Level code links and unlinks conductors; this module turns that into volts, light and trips. See docs/circuit.md. */
import type { CircuitApi, Ctx, FlatId, Module } from '../contract';
import { EARTH, solve, type Edge, type Solution, type Source } from './solver';

export const VOLTS = 230;
export type SwitchId = 'main' | 'f11' | 'f12' | 'f13';
export type SwitchState = 'on' | 'off' | 'tripped';
export interface CircuitX extends CircuitApi {
  /** join two points through `ohms`; null takes the link away. Points are node names or stud ids. */
  link(id: string, a: string | null, b?: string, ohms?: number): void;
  linked(id: string): boolean;
  setSwitch(id: SwitchId, on: boolean): void;
  switchState(id: SwitchId): SwitchState;
  /** what the hero touches with bare or conducting hands, and how wet his feet are */
  body(points: string[], footOhms: number): void;
  /** worst current through one of his hands, A, and the volts behind it */
  readonly shock: { amps: number; volts: number };
  /** volts across a flat's supply, lamp or no lamp */
  supply(f: FlatId): number;
  bulbDead(f: FlatId): boolean;
  /** what joins flat 12's breaker to its stud: a name, or null for an empty holder */
  readonly fuse: string | null;
  setFuse(name: string | null, ohms?: number): void;
  /** amps through it */
  fuseAmps(): number;
}

/** stud and socket ids to circuit nodes */
export const NODE: Record<string, string> = {
  'stud-l11': 'L11', 'stud-l12': 'L12', 'stud-l13': 'L13', 'stud-n11': 'NB', 'stud-n12': 'X12', 'stud-n13': 'NB', 'stud-pe': 'PE', 'stud-pipe': 'PIPE', 'stud-n0': 'NR',
  'wire-n11': 'W11', 'wire-n12': 'W12', 'wire-n13': 'W13', 'wire-n0': 'NB',
};
const FLATS: FlatId[] = ['f11', 'f12', 'f13', 'f14', 'f16'];
/** live node, neutral node, lamp watts, other watts */
const LOADS: Record<FlatId, [string, string, number, number]> = {
  f11: ['L11', 'W11', 60, 2000], // Valya's kettle
  f12: ['L12', 'W12', 60, 0],
  f13: ['L13', 'W13', 60, 800], // Olga's hair dryer
  f14: ['L14', 'NB', 60, 150], // the incubator
  f16: ['L16', 'NB', 60, 40], // the aquarium
};
const RATED: Record<SwitchId, { amps: number; magnetic: number }> = { main: { amps: 63, magnetic: 8 }, f11: { amps: 16, magnetic: 5 }, f12: { amps: 16, magnetic: 5 }, f13: { amps: 16, magnetic: 5 } };
export const T = {
  source: 0.2, contact: 0.001, riser: 0.05, burnt: 600, earthBar: 0.4, pipe: 100,
  /** a flat counts as lit above this, V */ lit: 160,
  /** I²t: seconds at twice the rated current before a trip */ thermal: 40,
  /** seconds from flat 12's first light to the main dropping out */ inrush: 0.35,
  /** seconds a dead bulb stays dead */ newBulb: 14,
  hand: 750, settle: 0.15,
};
const ohmsOf = (w: number) => (VOLTS * VOLTS) / w;

export function createCircuit(): Module & CircuitX {
  let c: Ctx | null = null, now: Solution, dirty = true, inrushDone = false, inrushIn = -1;
  const edges = new Map<string, Edge>(), sw = {} as Record<SwitchId, SwitchState>, heat = {} as Record<SwitchId, number>;
  const wear = {} as Record<FlatId, number>, dead = {} as Record<FlatId, number>, shown = {} as Record<FlatId, boolean>, pending = {} as Record<FlatId, number>;
  const sources: Source[] = [0, 1, 2].map((k) => ({ node: `L${k + 1}`, re: VOLTS * Math.cos((-2 * Math.PI * k) / 3), im: VOLTS * Math.sin((-2 * Math.PI * k) / 3), ohms: T.source }));
  const node = (n: string) => NODE[n] ?? n;
  const put = (id: string, a: string, b: string, ohms: number) => { edges.set(id, { a: node(a), b: node(b), ohms }); dirty = true; };
  const drop = (id: string) => { if (edges.delete(id)) dirty = true; };
  const CONTACTS: Record<SwitchId, [string, string][]> = { main: [['L1', 'S1'], ['L2', 'S2'], ['L3', 'S3']], f11: [['S1', 'L11']], f12: [['S2', 'F12']], f13: [['S3', 'L13']] };
  const ids = Object.keys(CONTACTS) as SwitchId[];
  const contacts = (id: SwitchId) => CONTACTS[id].forEach(([a, b], i) => (sw[id] === 'on' ? put(`${id}:${i}`, a, b, T.contact) : drop(`${id}:${i}`)));
  const shock = { amps: 0, volts: 0 };
  let fuse: string | null = 'old';
  const setFuse = (name: string | null, ohms = T.contact) => { fuse = name; if (name) put('fuse', 'F12', 'L12', ohms); else drop('fuse'); };
  let touched: string[] = [], bodyKey = '';

  function wire(): void {
    edges.clear(); dirty = true; inrushDone = false; inrushIn = -1; touched = []; bodyKey = ''; shock.amps = shock.volts = 0;
    for (const id of ids) { sw[id] = 'on'; heat[id] = 0; contacts(id); }
    setFuse('old'); put('riser', 'NR', EARTH, T.riser); put('earth', 'PE', EARTH, T.earthBar); put('pipe', 'PIPE', EARTH, T.pipe);
    put('burnt', 'X12', 'NB', T.burnt); put('feed14', 'S2', 'L14', T.contact); put('feed16', 'S3', 'L16', T.contact);
    for (const f of FLATS) {
      const [l, n, , other] = LOADS[f];
      wear[f] = 0; dead[f] = 0; bulb(f); if (other) put(`other:${f}`, l, n, ohmsOf(other));
    }
    put('wire-n0', 'wire-n0', 'stud-n0', T.contact); put('wire-n11', 'wire-n11', 'stud-n11', T.contact); put('wire-n13', 'wire-n13', 'stud-n13', T.contact);
    refresh();
    for (const f of FLATS) { shown[f] = lit(f); pending[f] = 0; }
  }
  const bulb = (f: FlatId) => { const [l, n, w] = LOADS[f]; if (dead[f]) drop(`bulb:${f}`); else put(`bulb:${f}`, l, n, ohmsOf(w)); };
  function refresh(): void { if (dirty) { now = solve(edges.values(), sources); dirty = false; } }
  const supply = (f: FlatId) => { refresh(); return now.between(LOADS[f][0], LOADS[f][1]); };
  const lit = (f: FlatId) => sw.main === 'on' && !dead[f] && supply(f) > T.lit;
  function trip(id: SwitchId): void { sw[id] = 'tripped'; heat[id] = 0; contacts(id); c?.bus.emit('breaker', { id, on: false, tripped: true }); }

  const api: Module & CircuitX = {
    name: 'circuit',
    init(ctx) { c = ctx; wire(); },
    reset: wire,
    fixed(dt) { api.step(dt); },
    step(dt) {
      refresh();
      for (const id of ids) {
        if (sw[id] !== 'on') continue;
        const r = RATED[id], x = Math.max(...CONTACTS[id].map((_, i) => now.current(edges.get(`${id}:${i}`)!))) / r.amps;
        // a short: every breaker in its path goes after three or four cycles, large or small
        heat[id] = Math.max(0, heat[id] + (x >= r.magnetic ? dt / 0.05 : x > 1.13 ? (x * x * dt) / (4 * T.thermal) : -dt / 30));
      }
      // all that are hot enough go together: these old breakers are not selective
      for (const id of ids) if (sw[id] === 'on' && heat[id] >= 1) trip(id);
      if (inrushIn >= 0 && (inrushIn -= dt) < 0) { inrushDone = true; if (sw.main === 'on') trip('main'); }
      for (const f of FLATS) {
        if (dead[f]) { if ((dead[f] += dt) > T.newBulb && supply(f) < VOLTS * 1.1) { dead[f] = 0; wear[f] = 0; bulb(f); c?.bus.emit('prop:use', { id: `bulb-${f}`, by: f === 'f12' ? 'tikhon' : f === 'f11' ? 'valya' : 'olga' }); } }
        else {
          const r = supply(f) / VOLTS;
          wear[f] = r > 1.1 ? wear[f] + (r ** 6 * dt) / 75 : Math.max(0, wear[f] - dt / 60);
          if (wear[f] >= 1) { dead[f] = dt; bulb(f); }
        }
        const on = lit(f);
        if (f === 'f12' && on && !inrushDone && inrushIn < 0) inrushIn = T.inrush;
        pending[f] = on === shown[f] ? 0 : pending[f] + dt;
        if (pending[f] >= T.settle) { shown[f] = on; pending[f] = 0; c?.bus.emit('flat:power', { flat: f, on }); }
      }
      refresh();
      shock.amps = shock.volts = 0;
      touched.forEach((n, i) => { const e = edges.get(`hand:${i}`); if (e) shock.amps = Math.max(shock.amps, now.current(e)); for (const m of [...touched, EARTH]) shock.volts = Math.max(shock.volts, now.between(n, m)); });
    },
    link(id, a, b, ohms = T.contact) {
      if (a === null || b === undefined) { drop(id); return; }
      const e = edges.get(id), na = node(a), nb = node(b);
      if (!e || e.a !== na || e.b !== nb || e.ohms !== ohms) put(id, na, nb, ohms);
    },
    linked: (id) => edges.has(id),
    setSwitch(id, on) {
      if (on ? sw[id] !== 'off' : sw[id] === 'off') return;
      sw[id] = on ? 'on' : 'off'; heat[id] = 0; contacts(id);
      c?.bus.emit('breaker', { id, on, tripped: false });
    },
    switchState: (id) => sw[id],
    body(points, footOhms) {
      const list = points.map(node), key = `${list.join()}|${footOhms}`;
      if (key === bodyKey) return;
      bodyKey = key; touched.forEach((_, i) => drop(`hand:${i}`)); drop('feet'); touched = list;
      list.forEach((n, i) => put(`hand:${i}`, n, 'HERO', T.hand));
      if (list.length) put('feet', 'HERO', EARTH, footOhms);
    },
    get fuse() { return fuse; }, setFuse, fuseAmps: () => { refresh(); const e = edges.get('fuse'); return e ? now.current(e) : 0; },
    shock, supply, bulbDead: (f) => dead[f] > 0,
    volts: (n) => { refresh(); return now.between(node(n), EARTH); },
    between: (a, b) => { refresh(); return now.between(node(a), node(b)); },
    flatPowered: lit,
    lamp: (f) => (dead[f] ? 0 : Math.min(2, (supply(f) / VOLTS) ** 3.4)),
  };
  return api;
}
