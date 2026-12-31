/** Shared state of the landing's residents: who they are, what they remember, how they walk and talk. */
import type { ActorId, BodyId, Ctx, FlatId, Interactable, Mood, NpcId, Side, Vec3 } from '../contract';
import { DOORS, PANEL, ROOM } from '../layout';
import type { SimX } from '../sim';
import { activeMode, cameraPose } from '../core/lens';
import { BODY, NpcBody, type Keep } from './body';
import { Director } from './director';
import { atDoor, doorOut, Nav } from './nav';
import { flat, wrap, yawTo, type Fact, type Gesture, type Incident, type Neighbor } from './types';

export interface Persona { id: Neighbor; flat: FlatId; name: string; speed: number; /** how fast insults add up */ temper: number; bold: number; nosy: number; kind: number; /** standing dislikes, 0..100 */ dislikes: Partial<Record<ActorId, number>>; trust: Partial<Record<ActorId, number>> }
export const PEOPLE: Persona[] = [
  { id: 'valya', flat: 'f11', name: 'Valya', speed: 0.85, temper: 0.75, bold: 0.7, nosy: 0.6, kind: 1, dislikes: { olga: 14 }, trust: { hero: 35, tikhon: 15, olga: -5 } },
  { id: 'tikhon', flat: 'f12', name: 'Tikhon', speed: 0.8, temper: 1, bold: 0.55, nosy: 0.4, kind: 0.35, dislikes: { olga: 22 }, trust: { hero: 0, valya: 20, olga: -10 } },
  { id: 'olga', flat: 'f13', name: 'Olga', speed: 1.05, temper: 1.2, bold: 1, nosy: 1, kind: 0.4, dislikes: { tikhon: 24, valya: 8 }, trust: { hero: -10, valya: 5, tikhon: -10 } },
];

/** victim, witness: grudge; heat: points on the landing's patience; fear; curiosity */
const WEIGHT: Record<Fact['kind'], { victim: number; witness: number; heat: number; fear: number; nosy: number; every: number }> = {
  bump: { victim: 5, witness: 0, heat: 2, fear: 1, nosy: 0, every: 3 },
  shove: { victim: 18, witness: 5, heat: 7, fear: 8, nosy: 15, every: 1.5 },
  hit: { victim: 24, witness: 7, heat: 9, fear: 12, nosy: 20, every: 1 },
  down: { victim: 12, witness: 7, heat: 7, fear: 12, nosy: 30, every: 1 },
  theft: { victim: 20, witness: 5, heat: 7, fear: 0, nosy: 15, every: 2 },
  blackout: { victim: 26, witness: 4, heat: 14, fear: 5, nosy: 40, every: 0 },
  relight: { victim: -30, witness: -4, heat: -14, fear: -20, nosy: 10, every: 0 },
  spark: { victim: 3, witness: 3, heat: 4, fear: 16, nosy: 30, every: 2.5 },
  broke: { victim: 22, witness: 5, heat: 7, fear: 3, nosy: 25, every: 0 },
  noise: { victim: 2, witness: 2, heat: 1.5, fear: 0, nosy: 25, every: 5 },
  drink: { victim: 0, witness: 3, heat: 2, fear: 0, nosy: 10, every: 2 },
  fell: { victim: 0, witness: 0, heat: 1, fear: 0, nosy: 45, every: 2 },
  shock: { victim: 0, witness: -4, heat: 1, fear: 14, nosy: 45, every: 2 },
  return: { victim: -18, witness: -3, heat: -9, fear: 0, nosy: 0, every: 0 },
  sabotage: { victim: 25, witness: 14, heat: 0, fear: 0, nosy: 10, every: 0 },
  toy: { victim: 0, witness: 0, heat: 0, fear: 0, nosy: 14, every: 1 },
  help: { victim: -20, witness: -6, heat: -4, fear: -10, nosy: 0, every: 0 },
};
const FLAT_NAME: Record<FlatId, string> = { f11: "Valya's flat", f12: "Tikhon's flat", f13: "Olga's flat", f14: "The Professor's flat", f16: 'Flat 16' };

export type Step = 'run' | 'done' | 'fail';
export interface Task { id: string; mood: Mood; score: number; max: number; /** no other task may take over */ firm?: boolean; about?: ActorId; step(dt: number, t: number): Step; end?(): void }

export interface Beat { from: number; until: number; pos: Vec3; gesture: Gesture | null; bark?: [trigger: string, anger: number, every: number]; barkAt: number; surprise: number }

export class Mind {
  grudge = {} as Record<ActorId, number>; trust = {} as Record<ActorId, number>;
  fear = 0; nosy = 0; facts: Fact[] = [];
  seen: Partial<Record<ActorId, { t: number; pos: Vec3 }>> = {};
  task: Task | null = null; taskT = 0; mood: Mood = 'calm';
  /** what the eyes are on; null = idle glances */
  look: ActorId | Vec3 | null = null; private glance: { at: ActorId | Vec3 | null; until: number } = { at: null, until: 0 };
  /** the moment between something happening and doing something about it */
  beat: Beat | null = null;
  /** a place on the landing kept for this one */ spot: Vec3 | null = null; /** out on the landing since */ outAt = 0;
  /** borrowed from home for the look of it: 'cup', 'notebook' */ prop: string | null = null; joy = 0;
  item: string | null = null; candle = false; sulkUntil = 0; falls = 0;
  cool = new Map<string, number>(); path: Vec3[] | null = null; pathT = 0; goal: Vec3 | null = null; doorT = 0; squeeze = 0; doorAsk = -9; ajarAt = -9;
  lastBark = -9; lastHitBy: { who: ActorId; t: number } | null = null; tasksRun: Record<string, number> = {};
  constructor(readonly p: Persona, readonly body: NpcBody) { this.clear(); }
  /** nobody stares at one thing for ever */
  idleLook(w: Town): ActorId | Vec3 | null {
    if (w.t < this.glance.until) return this.glance.at;
    const r = w.c.rng(), others = w.minds.filter((o) => o !== this && w.onLanding(o.body.pos) && o.body.far(this.body.pos) < 4), h = this.body.heading, b = this.body, seesHero = w.sees(this, w.c.hero.pelvis());
    const at: ActorId | Vec3 | null = r < 0.42 && seesHero ? 'hero' : r < 0.6 && others.length ? others[Math.floor(w.c.rng() * others.length)]!.id : r < 0.85 ? [b.pos[0] + Math.sin(h + (r - 0.72) * 6) * 2, 0.4 + w.c.rng() * 1.4, b.pos[2] + Math.cos(h + (r - 0.72) * 6) * 2] : null;
    this.glance = { at, until: w.t + 1.2 + w.c.rng() * 2.6 }; return at;
  }
  get id(): Neighbor { return this.p.id; }
  clear(): void {
    for (const a of ['hero', 'valya', 'tikhon', 'olga', 'officer'] as ActorId[]) { this.grudge[a] = this.p.dislikes[a] ?? 0; this.trust[a] = this.p.trust[a] ?? 0; }
    this.fear = this.nosy = this.taskT = this.sulkUntil = this.falls = this.pathT = this.doorT = this.squeeze = 0; this.doorAsk = this.ajarAt = -9; this.facts = []; this.seen = {}; this.task = null; this.mood = 'calm';
    this.outAt = 0; this.look = this.beat = this.spot = this.prop = null; this.joy = 0; this.glance = { at: null, until: 0 }; this.item = null; this.candle = false; this.cool.clear(); this.path = this.goal = null; this.lastBark = -9; this.lastHitBy = null; this.tasksRun = {};
  }
}

export class Town {
  readonly sim: SimX; nav!: Nav; minds: Mind[] = []; officer!: NpcBody; officerHere = false;
  t = 0; points = 0; level = 0; quiet = 0; police: 'none' | 'call' | 'coming' | 'here' = 'none';
  dark = new Set<FlatId>();
  /** who last had a thing, and where things belong */
  hands = new Map<string, { who: ActorId; t: number; held: boolean }>(); homes = new Map<string, Vec3>();
  battery = 6; sabotages = 0; litAt = -99; lastFall = -99; rescue = 0; touched = -99; toucher: ActorId = 'hero';
  /** a shove on the hero in progress */
  push: { f: Vec3; t: number } | null = null; onSummon: () => void = () => {};
  private last = new Map<string, number>();
  readonly director: Director;
  /** whose voice is in the air, and until when. The comedy module decides; without it every bark counts as spoken */
  speech: { who: ActorId; from: number; until: number } = { who: 'hero', from: -9, until: -9 }; voiced = false;
  /** the pointless thing he is playing with */
  toy: { id: string; kind: string; line: string; pos: Vec3; t: number; n: number; at?: Vec3 } | null = null; rings = new Map<FlatId, { n: number; t: number }>();
  /** the last act: a fuse was offered, Olga heard the hum, Tikhon is admiring his lamp */
  lent = false; hummed = false; thanking = false;
  constructor(readonly c: Ctx) { this.sim = c.sim as SimX; this.director = new Director(this); }

  mind(id: ActorId): Mind | undefined { return this.minds.find((m) => m.id === id); }
  bodyOf(a: ActorId): NpcBody | null { return a === 'hero' ? null : a === 'officer' ? this.officer : this.mind(a)!.body; }
  where(a: ActorId): Vec3 { return a === 'hero' ? this.c.hero.pelvis() : this.bodyOf(a)!.pos; }
  /** when the lights last went out */ darkAt = -99;
  /** out on the landing, or on the way */
  isOut(m: Mind): boolean { return !this.inside(m, m.body.pos) || (!!m.spot && this.onLanding(m.spot)); }
  play(): boolean { return this.c.state.phase === 'play'; }
  powered(f: FlatId): boolean { return this.c.circuit.flatPowered(f); }
  neighborOf(f: FlatId): Mind | undefined { return this.minds.find((m) => m.p.flat === f); }

  clearTimers(): void { this.last.clear(); this.lent = this.hummed = this.thanking = false; this.rings.clear(); this.toy = null; this.speech = { who: 'hero', from: -9, until: -9 }; this.director.reset(); }
  drain(dt: number): void { if (!this.powered('f13')) this.battery = Math.max(0, this.battery - dt); }
  shoveHero(dir: Vec3): void { this.push = { f: [dir[0] * 330, 0, dir[2] * 330], t: 0.2 }; }
  lastHolder(...ids: BodyId[]): ActorId | null { for (const b of ids) { const i = this.c.world.byBody(b), h = i && this.hands.get(i.id); if (h && (h.held || this.t - h.t < 4)) return h.who; } return null; }
  summon(): void { this.points = 100; this.quiet = 0; this.police = 'coming'; this.c.bus.emit('police', { state: 'coming' }); this.show('Olga got through to the police'); this.onSummon(); }
  farewell(): void { this.officerHere = false; this.police = 'none'; this.officer.reset([30, 0, 0], 0); this.points = Math.min(this.points, 45); this.show('The officer has gone'); }

  /* ---- talk ---- */
  bark(id: NpcId, trigger: string, anger = 0, every = 0): boolean {
    const m = this.mind(id), k = `${id}:${trigger}`;
    if (this.t - (this.last.get(k) ?? -99) < every || (m && this.t - m.lastBark < 0.9)) return false;
    this.last.set(k, this.t); if (m) m.lastBark = this.t;
    const b = this.bodyOf(id)!;
    if (!this.voiced && id !== 'officer') this.speech = { who: id, from: this.t, until: this.t + 1.5 };
    this.c.bus.emit('npc:bark', { npc: id, trigger, anger: Math.max(0, Math.min(1, anger)), pos: [...b.head] });
    return true;
  }
  /** She notices (a moment late, as people do), her face changes, then she says something. The task waits meanwhile. */
  notice(m: Mind, pos: Vec3, o: { gesture?: Gesture; bark?: string; anger?: number; every?: number; surprise?: number; hold?: number } = {}): void {
    if (!m.body.steady || (m.beat && m.beat.surprise > (o.surprise ?? 0.4) && this.t < m.beat.until)) return;
    const from = this.t + 0.16 + this.c.rng() * 0.24 + Math.min(0.2, m.body.far(pos) * 0.03), hold = o.hold ?? 1.1;
    m.beat = { from, until: from + hold, pos: [...pos], gesture: o.gesture ?? null, barkAt: from + 0.3 + this.c.rng() * 0.25, surprise: o.surprise ?? 0.4, ...(o.bark ? { bark: [o.bark, o.anger ?? 0, o.every ?? 0] as [string, number, number] } : {}) };
  }
  headOf(a: ActorId): Vec3 { return a === 'hero' ? this.c.hero.head() : this.bodyOf(a)!.head; }
  talking(a: ActorId): boolean { return this.speech.who === a && this.t < this.speech.until; }
  tell(id: NpcId, kind: string, about?: ActorId): void { this.c.bus.emit('npc:event', { npc: id, kind, ...(about ? { about } : {}) }); }

  /* ---- patience ---- */
  heat(pts: number, reason: string): void {
    if (!this.play() || !pts) return;
    this.points = Math.max(0, Math.min(100, this.points + pts));
    if (pts > 0) this.quiet = 0;
    this.show(reason);
  }
  show(reason: string): void {
    const up = [10, 30, 52, 76], p = this.points;
    let l = this.police === 'coming' || this.police === 'here' ? 5 : up.filter((x) => p >= x).length;
    if (l < this.level && l < 5 && this.level < 5 && p > up[this.level - 1]! - 5) l = this.level; // no flicker at the edge
    if (l === this.level) return;
    this.level = l; this.c.bus.emit('heat', { level: l, reason });
  }

  /* ---- senses ---- */
  blocked(a: Vec3, b: Vec3): boolean {
    const d: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d);
    if (l < 0.3) return false;
    const h = this.sim.raycast(a, d, l, ['hero', 'valya', 'tikhon', 'olga', 'officer', 'npc', 'floor', 'olga-phone']);
    return !!h && h.dist < l - 0.25 && this.sim.mass(h.body) === 0;
  }
  sees(m: Mind, p: Vec3): boolean {
    const at: Vec3 = [p[0], Math.max(0.5, p[1]), p[2]], d = m.body.far(p);
    if (m.body.mode === 'down') return d < 1.2;
    if (d > 1 && Math.abs(wrap(m.body.yaw(p) - m.body.heading)) > 1.4) return false;
    // with every flat out, only what is close can be made out
    const range = this.minds.some((n) => this.powered(n.p.flat)) || m.candle ? 9 : 3;
    return d < range && !this.blocked(m.body.head, at);
  }
  look(m: Mind): void { for (const a of ['hero', 'valya', 'tikhon', 'olga'] as ActorId[]) if (a !== m.id && this.sees(m, this.where(a))) m.seen[a] = { t: this.t, pos: this.where(a) }; }

  /** Tell everyone near enough. Each head decides alone who did it. */
  report(i: Incident): void {
    if (!this.play()) return;
    const w = WEIGHT[i.kind], key = `${i.kind}:${i.actor}:${i.victim ?? i.flat ?? ''}`;
    if (w.every && this.t - (this.last.get(key) ?? -99) < w.every) return;
    this.last.set(key, this.t);
    let onHero = false, noticed = false;
    for (const m of this.minds) {
      if (m.id === i.actor) continue;
      const mine = i.victim === m.id || (i.flat !== undefined && i.flat === m.p.flat);
      const saw = i.visible !== false && this.sees(m, i.pos), actorSeen = i.actor !== null && this.sees(m, this.where(i.actor));
      const d = m.body.far(i.pos), heard = d < i.loud * (this.blocked(m.body.head, [i.pos[0], Math.max(1, i.pos[1]), i.pos[2]]) ? 0.5 : 1);
      if (!mine && !saw && !heard) continue;
      const sure = actorSeen && (saw || mine), culprit = sure ? i.actor : this.guess(m, i);
      this.believe(m, { kind: i.kind, culprit, sure, sev: mine ? w.victim : w.witness, t: this.t, pos: i.pos, victim: i.victim, firsthand: true, told: new Set([m.id]) }, mine);
      m.fear += w.fear * (mine ? 1 : 0.5) * (1.3 - m.p.bold); m.nosy = Math.min(100, m.nosy + w.nosy * (0.5 + m.p.nosy));
      noticed = true; if (culprit === 'hero') { onHero = true; if (mine && w.victim >= 12) this.director.provoke(); }
    }
    // a main trip darkens every flat inside one second: each owner is cross, the landing's patience pays once
    if (i.kind === 'blackout' || i.kind === 'relight') { const k = `wave:${i.kind}`, same = this.t - (this.last.get(k) ?? -99) < 1; this.last.set(k, this.t); if (same) return; }
    // before the first measure the landing is patient with him: messing about is allowed
    const kind = this.c.state.stage === 0 && w.heat > 0 && i.kind !== 'blackout' ? 0.35 : 1 - 0.4 * this.director.mercy;
    if (noticed || i.kind === 'blackout') this.heat(w.heat * (w.heat > 0 ? kind : 1) * (onHero || w.heat < 0 ? 1 : i.kind === 'blackout' ? 0.6 : 0), this.reason(i));
  }
  private guess(m: Mind, i: Incident): ActorId | null {
    if (i.kind === 'relight' || i.kind === 'return' || i.kind === 'help') return i.actor;
    const spot = i.kind === 'blackout' ? PANEL.pos : i.pos, reach = i.kind === 'hit' ? 6 : 1.6;
    let best: ActorId | null = null, bs = 0;
    for (const a of ['hero', 'valya', 'tikhon', 'olga'] as ActorId[]) {
      const s = m.seen[a];
      if (a === m.id || !s || this.t - s.t > 6 || flat(s.pos, spot) > reach) continue;
      const v = 10 + m.grudge[a] - m.trust[a] * 0.3 - flat(s.pos, spot) * 3 - (this.t - s.t) + (a === 'hero' && i.kind !== 'hit' ? 25 : 0);
      if (v > bs) { bs = v; best = a; }
    }
    if (best) return best;
    if (i.kind === 'blackout' || i.kind === 'spark') return this.c.rng() < 0.75 ? 'hero' : this.enemy(m);
    return this.c.rng() < 0.5 ? this.enemy(m) : null;
  }
  /** whoever she would like it to be */
  enemy(m: Mind): ActorId { return (['hero', 'valya', 'tikhon', 'olga'] as ActorId[]).filter((a) => a !== m.id).sort((a, b) => m.grudge[b] - m.trust[b] - m.grudge[a] + m.trust[a])[0]!; }
  believe(m: Mind, f: Fact, mine: boolean): void {
    m.facts.push(f); if (m.facts.length > 14) m.facts.shift();
    if (!f.culprit) return;
    const k = f.sev * (f.sev > 0 ? m.p.temper * (1 - Math.min(0.4, Math.max(0, m.trust[f.culprit]) / 120)) : 1);
    m.grudge[f.culprit] = Math.max(0, Math.min(100, m.grudge[f.culprit] + k));
    m.trust[f.culprit] = Math.max(-60, Math.min(80, m.trust[f.culprit] - (mine ? k * 0.5 : k * 0.2)));
  }
  private reason(i: Incident): string {
    const v = i.victim && i.victim !== 'officer' ? PEOPLE.find((p) => p.id === i.victim)!.name : 'someone';
    switch (i.kind) {
      case 'bump': return `Walked into ${v}`; case 'shove': return `Shoved ${v}`; case 'hit': return `Something hit ${v}`; case 'down': return `${v} was knocked down`;
      case 'theft': return `Took something of ${v}'s`; case 'blackout': return `${FLAT_NAME[i.flat!]} went dark`; case 'relight': return `${FLAT_NAME[i.flat!]} has light again`;
      case 'spark': return 'Sparks at the panel'; case 'broke': return 'Something was broken'; case 'noise': return 'A lot of noise'; case 'drink': return 'Seen drinking on duty';
      case 'fell': return 'He fell over'; case 'shock': return 'He was electrocuted, loudly'; case 'return': return `${v} has it back`; case 'help': return `${v} was helped`; case 'sabotage': return 'Someone was at the panel'; case 'toy': return 'He is playing';
    }
  }

  /* ---- walking ---- */
  inside(m: Mind, p: Vec3): boolean { const o = doorOut(m.p.flat), d = DOORS[m.p.flat].pos; return (p[0] - d[0]) * o[0] + (p[2] - d[2]) * o[2] < 0; }
  home(m: Mind, d = 1.3, side = 0): Vec3 { return atDoor(m.p.flat, -d, side); }
  stoop(m: Mind): Vec3 { return this.nav.snap(atDoor(m.p.flat, 0.6)); }
  /** Points a body must not walk into. */
  keep(self: NpcBody, extra = 0, ignorePeople = false): Keep[] {
    const h = this.c.hero, out: Keep[] = [{ pos: h.pelvis(), r: BODY.room + extra, soft: true }, { pos: h.head(), r: 0.42, soft: false }];
    const hb = (h as { body?: { foot(s: Side): Vec3 } }).body;
    if (hb) out.push({ pos: hb.foot('L'), r: 0.42, soft: false }, { pos: hb.foot('R'), r: 0.42, soft: false });
    for (const b of this.bodies()) if (b !== self) {
      if (b.steady) { if (!ignorePeople) out.push({ pos: b.pos, r: 0.52, soft: false }); }
      else out.push({ pos: b.pos, r: 0.6, soft: true }, { pos: b.head, r: 0.4, soft: false });
    }
    return out;
  }
  bodies(): NpcBody[] { return [...this.minds.map((m) => m.body), ...(this.officerHere ? [this.officer] : [])]; }
  /** Walk to a point through the own front door if needed. 'stuck' = give this up. */
  go(m: Mind, to: Vec3, near: number, dt: number, speed = m.p.speed): 'there' | 'going' | 'stuck' {
    const b = m.body, d = b.far(to);
    if (d < near) { b.stand(); m.path = null; m.doorT = 0; return 'there'; }
    const inA = this.inside(m, b.pos), inB = this.inside(m, to), f = m.p.flat;
    let target = to;
    if (inA !== inB) {
      this.c.world.setDoor(f, 1); m.doorAsk = this.t;
      if (this.c.world.doorOpen(f) < 0.8) {
        m.doorT += dt;
        if (m.doorT > 3.5) { this.bark(m.id, 'doorstuck', 0.3, 5); if (m.doorT > 6) { m.doorT = 0; b.stand(); return 'stuck'; } }
        target = atDoor(f, inA ? -0.75 : 0.75);
        if (b.far(target) < 0.25) { b.stand(this.facing(DOORS[f].pos, b)); return 'going'; }
      } else m.doorT = 0;
    }
    m.pathT -= dt;
    if (!m.path || m.pathT <= 0 || !m.goal || flat(m.goal, target) > 0.3) {
      m.path = this.nav.path(b.pos, target, [this.c.hero.pelvis(), ...this.bodies().filter((x) => x !== b).map((x) => x.pos)]); m.goal = [...target]; m.pathT = (b.blockedFor > 0.3 ? 0.5 : 1.1) + this.c.rng() * 0.4;
      if (!m.path) { b.stand(); return 'stuck'; }
    }
    while (m.path.length > 1 && b.far(m.path[0]!) < 0.2) m.path.shift();
    const p = m.path[0];
    if (!p || (m.path.length === 1 && b.far(p) < 0.12)) { b.stand(); return 'there'; }
    b.move(speed * Math.max(0.42, Math.min(1, d / 0.6)), b.yaw(p));
    if (b.blockedFor > 1.4) m.squeeze = 1.6; // two neighbors in one gap: breathe in and pass
    if (b.blockedFor > 5) { b.blockedFor = 0; b.stand(); return 'stuck'; }
    return 'going';
  }
  private cam: { t: number; pos: Vec3 } = { t: -1, pos: [0, 0, 0] };
  /** would somebody standing here hide him from the player, or be in his way? */
  inView(p: Vec3, half = 0.7): boolean {
    if (activeMode(this.c) !== 'third') return false;
    if (this.cam.t !== this.t) this.cam = { t: this.t, pos: [...cameraPose(this.c).pos] as Vec3 };
    const h = this.c.hero.pelvis(), o = this.cam.pos, dx = h[0] - o[0], dz = h[2] - o[2], l = Math.hypot(dx, dz) || 1, px = p[0] - o[0], pz = p[2] - o[2], along = (px * dx + pz * dz) / l;
    return along > -0.4 && along < l - 0.2 && Math.abs(px * dz - pz * dx) / l < half;
  }
  /** cost of standing at p; Infinity = not possible */
  private spotCost(m: Mind, p: Vec3, wish: Vec3, room: number, friend?: ActorId): number {
    if (!this.nav.isFree(p) || !this.onLanding(p)) return Infinity;
    const h = this.c.hero.pelvis(); let c = flat(p, wish) * 1.2;
    const dh = flat(p, h); if (dh < room) c += (room - dh) * 9;
    if (this.inView(p)) c += 3.5; if (Math.abs(p[0]) < 1.05 && p[2] < -0.7) c += 4; // the cabinet is his
    if (p[0] > 1.2 && p[2] > 1.6) c += 1.5; // the officer's stairs
    for (const f of ['f11', 'f12', 'f13'] as FlatId[]) if (f !== m.p.flat && flat(p, DOORS[f].pos) < 0.75) c += 2;
    for (const o of this.minds) if (o !== m) { const q = o.spot ?? o.body.pos, d = flat(p, q); if (this.onLanding(q) && o.id !== friend && d < 1.4) c += (1.4 - d) * 9; }
    if (this.officerHere) { const d = flat(p, this.officer.pos); if (d < 1.2) c += (1.2 - d) * 9; }
    return c;
  }
  /** A place to stand near `wish`, out of his way and out of the picture's way. Kept until the task ends. */
  spot(m: Mind, wish: Vec3, room = 1.35, friend?: ActorId): Vec3 {
    let best: Vec3 = this.nav.snap(wish), bc = this.spotCost(m, best, wish, room, friend);
    for (let r = 0.3; r < 2.2; r += 0.3) for (let k = 0; k < 14; k++) { const a = (k / 14) * Math.PI * 2 + r, p: Vec3 = [wish[0] + Math.sin(a) * r, 0, wish[2] + Math.cos(a) * r], c = this.spotCost(m, p, wish, room, friend); if (c < bc) { bc = c; best = p; } }
    return (m.spot = best);
  }
  /** two places face to face */
  pair(a: Mind, b: Mind, gap: number, wish: Vec3): void {
    let best: [Vec3, Vec3] = [this.nav.snap(wish), this.nav.snap(wish)], bc = Infinity;
    for (let r = 0; r < 1.9; r += 0.35) for (let k = 0; k < (r ? 8 : 1); k++) { const u = (k / 8) * Math.PI * 2, p: Vec3 = [wish[0] + Math.sin(u) * r, 0, wish[2] + Math.cos(u) * r], cp = this.spotCost(b, p, wish, 1.5, a.id); if (cp >= bc) continue;
      for (let n = 0; n < 12; n++) { const v = (n / 12) * Math.PI * 2, q: Vec3 = [p[0] + Math.sin(v) * gap, 0, p[2] + Math.cos(v) * gap], c = cp + this.spotCost(a, q, q, 1.5, b.id) + flat(q, a.body.pos) * 0.25; if (c < bc) { bc = c; best = [q, p]; } } }
    a.spot = best[0]; b.spot = best[1];
  }
  /** He comes through, or the lens turns: whoever only stands about makes room. */
  makeRoom(m: Mind): boolean {
    const b = m.body, h = this.c.hero.pelvis(), d = b.far(h); if (!b.steady || !b.idle || !this.onLanding(b.pos)) return false;
    if (d < 0.78 && !/^(steady|retrieve|shield)/.test(m.task?.id ?? '')) { const v = this.c.hero.fallen ? 0.45 : 0.6, dx = b.pos[0] - h[0], dz = b.pos[2] - h[2]; let n: Vec3 = [dx, 0, dz]; for (const k of [0, 0.8, -0.8, 1.6, -1.6]) { const a = Math.atan2(dx, dz) + k, q: Vec3 = [b.pos[0] + Math.sin(a) * 0.35, 0, b.pos[2] + Math.cos(a) * 0.35]; if (this.nav.isFree(q) && this.minds.every((o) => o === m || flat(o.body.pos, q) > 0.6)) { n = [Math.sin(a), 0, Math.cos(a)]; break; } } b.sidestep(n, v, 0.3); return true; }
    return false;
  }
  private facing(p: Vec3, b: NpcBody): number { return yawTo(b.pos, p); }
  /** stand and look at somebody */
  watch(m: Mind, a: ActorId): void { m.body.stand(m.body.yaw(this.where(a))); }
  pose(m: Mind, g: Gesture): void { m.body.gesture(g); }

  /** her door a hand's width open */
  ajar(m: Mind, open: number): void { this.c.world.setDoor(m.p.flat, Math.max(open, this.c.world.doorOpen(m.p.flat) > 0.9 && !this.inside(m, m.body.pos) ? 1 : 0)); m.ajarAt = this.t; }

  /* ---- things ---- */
  ownerOf(i: Interactable): Mind | undefined { return this.minds.find((m) => i.owner === m.id || i.owner === m.p.flat); }
  heldByHero(id: string): Side | null { return this.c.hero.held('L') === id ? 'L' : this.c.hero.held('R') === id ? 'R' : null; }
  take(m: Mind, id: string): void { m.item = id; this.hands.set(id, { who: m.id, t: this.t, held: true }); this.c.world.interactables.get(id)?.onGrab?.(m.id, 'R'); }
  drop(m: Mind): void {
    if (!m.item) return;
    const it = this.c.world.interactables.get(m.item); this.hands.set(m.item, { who: m.id, t: this.t, held: false });
    m.item = null; it?.onRelease?.(m.id, 'R', m.body.vel);
  }
  
  onLanding(p: Vec3): boolean { return p[0] > ROOM.minX && p[2] > ROOM.minZ && p[2] < ROOM.maxZ; }
}
