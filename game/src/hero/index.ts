/** The hero controller: keys and cursor in, body commands out. Physics lives in body.ts, numbers in tuning.ts. */
import type { BodyId, Ctx, Hero, Interactable, Module, Side, Stage, Vec3 } from '../contract';
import { HERO_START, ROOM } from '../layout';
import type { SimX } from '../sim';
import { activeMode, aimPoint, aimRay, lookYaw } from '../camera';
import { BODY, createHeroBody, type HeroBody } from './body';
import { bored } from '../comedy/bored';
import { thirsty, weight } from '../input/cursor';
import { Gait } from './gait';
import { HandSpring, Still } from './hands';
import { TUNE } from './tuning';

/** Optional fields an interactable may carry for the hero. */
export interface HeroItem extends Interactable {
  drink?: 'vodka' | 'tea' | null; onDrink?(by: 'hero'): void;
  /** working point of a tool, world space */
  tip?(): Vec3;
  /** held rigidly */
  tool?: boolean;
  /** false: the cursor does not stick to it */
  snap?: boolean;
}
export interface HandTarget { point: Vec3; id: string | null; label: string; /** the hand is there: it closes by itself, or when the button is let go */ ready: boolean; /** too far for his arm */ far?: boolean }
export interface HeroX extends Hero {
  readonly body: HeroBody;
  /** 0 steady .. 1 falling */
  readonly wobble: number;
  /** last walking mistake, for tests and tuning */
  readonly fault: string;
  target(s: Side): HandTarget | null;
  aimPoint(): Vec3;
  /** while down: get-up presses done and needed */
  readonly rise: { done: number; need: number; failed: number };
  /** 0..1 of the current sip */
  readonly sip: number;
  /** a tapped hand is on its way to this, however far: its label, or null */
  latched(s: Side): string | null;
  /** what the cursor is on right now, no key needed */
  hover(): { id: string; label: string; point: Vec3; far: boolean } | null;
}

const SIDES: Side[] = ['L', 'R'];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
const len = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
const dist = (a: Vec3, b: Vec3) => len(sub(a, b));
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

interface Arm { spring: HandSpring; press: number; was: boolean; held: HeroItem | null; closing: HeroItem | null; target: HandTarget | null; sip: number; dry: boolean; /** last goal from the shoulder, kept through a camera cut */ rel: Vec3 | null; recent: HeroItem | null; recentT: number; /** what this reach is for: the cursor stays on it */ aim: HeroItem | null; nearT: number; heldT: number;
  /** tapped: the arm goes there and stays until it has it. `free` = a bare spot, `t` seconds so far */
  latch: { item: HeroItem | null; t: number } | null; key: boolean; keyT: number;
  /** the world took the thing out of his hand: this press is used up */
  spent: boolean; /** what the label said when the key went down */ said: HeroItem | null; /** nearest the hand has come, for how long it came no nearer, and a pause to try again */ best: number; stuck: number; rest: number; face: number; /** the switch position when he took hold of a lever */ lever: string | null }

export function createHero(): Module & HeroX {
  let c: Ctx, sim: SimX, body: HeroBody, stage: Stage = 0, /** the stage as his body feels it: a measure takes a while to arrive */ level = 0, help = 1, flail = 0, heldKey = 0;
  const gait = new Gait(), still = new Still(), off: (() => void)[] = [];
  const arm = (): Arm => ({ spring: new HandSpring(), press: 0, was: false, held: null, closing: null, target: null, sip: 0, dry: false, rel: null, recent: null, recentT: 0, aim: null, nearT: 0, heldT: 0, latch: null, key: false, keyT: 0, spent: false, said: null, best: 9, stuck: 0, rest: 0, face: 0, lever: null });
  const arms: Record<Side, Arm> = { L: arm(), R: arm() };
  const rise = { done: 0, need: 2, failed: 0 };
  let downFor = 0, lastKey: Side | null = null, keys = { L: false, R: false }, rescued = false, rising = false;
  let lastHand: Side = 'R', autoLeg: { s: Side; t: number } | null = null, autoWait = 0, ahead = 9;
  let leanIn = 0, bowIn = -1, bowLeft = 0, bowAgo = 99, clock = 0;

  const shoulder = (s: Side): Vec3 => sim.pos(body.part(s === 'L' ? 'upperarm_l' : 'upperarm_r'));
  const pressed = (s: Side) => (s === 'L' ? c.input.handL : c.input.handR);
  const alive = (i: HeroItem) => c.world.interactables.get(i.id) === i;
  const mouth = (): Vec3 => { const h = body.head(), y = body.heading; return [h[0] + Math.sin(y) * TUNE.mouth.forward, h[1] - TUNE.mouth.down, h[2] + Math.cos(y) * TUNE.mouth.forward]; };

  /* ---- hands ---- */
  function letGo(s: Side, force = false): void {
    const a = arms[s], it = a.held;
    a.closing = null;
    if (!body.release(s, force) || !it) return;
    a.held = null; a.sip = 0; a.latch = null; a.spent = a.key; a.lever = null;
    if (loose(it) && alive(it)) ghost(s, it);
    it.onRelease?.('hero', s, sim.vel(body.handBody(s)));
    c.bus.emit('hero:release', { side: s, id: it.id });
  }
  const loose = (i: HeroItem | null) => !!i && !i.fixed && sim.mass(i.body) > 0;
  /** remember what he is after, and keep his own arm from knocking it over */
  function after(s: Side, it: HeroItem | null): void {
    const a = arms[s]; if (a.aim === it) return;
    a.aim = it; a.nearT = 0; a.best = 9; a.stuck = 0; a.rest = 0;
    if (it && loose(it)) ghost(s, it);
  }
  /** things his arm passes through for now; solid again only once the arm is clear, or it would fling them */
  const ghosts: Record<Side, Set<HeroItem>> = { L: new Set(), R: new Set() };
  function ghost(s: Side, it: HeroItem): void { body.reachPast(s, it.body, true); ghosts[s].add(it); }
  function solid(s: Side): void {
    const a = arms[s], hand = body.hand(s), elbow = sim.pos(body.part(s === 'L' ? 'forearm_l' : 'forearm_r'));
    for (const it of ghosts[s]) {
      if (!alive(it)) { ghosts[s].delete(it); continue; }
      if (it === a.aim || it === a.held || it === a.closing) continue;
      const p = sim.pos(it.body); if (Math.min(dist(p, hand), dist(p, elbow)) < 0.3) continue;
      body.reachPast(s, it.body, false); ghosts[s].delete(it);
    }
  }
  /** What the cursor means for this hand: a mouth, a thing it sticks to, or a bare surface. */
  function pick(s: Side): { point: Vec3; item: HeroItem | null; far?: HeroItem; face?: boolean } {
    const lock = arms[s].latch?.item;
    if (lock && !arms[s].held && alive(lock)) return { point: lock.gripPoint(), item: lock };
    const ray = aimRay(c), a = arms[s], surface = aimPoint(c), depth = dist(surface, ray.origin), sh = shoulder(s);
    const perp = (p: Vec3): [number, number] => { const v = sub(p, ray.origin), t = v[0] * ray.dir[0] + v[1] * ray.dir[1] + v[2] * ray.dir[2]; return [dist(p, add(ray.origin, mul(ray.dir, t))), t]; };
    if (a.held?.drink || (a.held as { wear?: boolean } | null)?.wear) {
      const own = activeMode(c) === 'bodycam' ? c.input.aim[1] > TUNE.mouth.view : perp(body.head())[0] < TUNE.mouth.catch * (thirsty(c) ? 1 : 0.75);
      if (own) return { point: a.held!.drink ? mouth() : add(body.head(), [0, 0.16, 0]), item: null, face: true };
    }
    let best: HeroItem | null = null, score = 1, at: Vec3 = surface, far: HeroItem | null = null, farScore = 1;
    for (const i of c.world.interactables.values() as Iterable<HeroItem>) {
      if (i.snap === false || i === arms.L.held || i === arms.R.held || (a.held && !takes(a.held, i))) continue;
      const g = i.gripPoint(), [d, t] = perp(g), own = Math.max(TUNE.hand.minCatch, i.catchRadius);
      // an empty hand is drawn to things; a full one only to where its load can go
      const r = (!a.held && i.verbs.includes('grab') && loose(i) ? Math.max(own, TUNE.hand.stick) : own) * (i === a.aim ? TUNE.hand.keep : 1);
      if (t < 0.1 || t > depth + 0.5 || d >= r) continue;
      const away = dist(g, sh);
      if (away > TUNE.hand.shoulderToPalm + own + (i === a.aim ? 0.1 : 0)) { if (away < TUNE.hand.far && d / r < farScore) { far = i; farScore = d / r; } continue; }
      const k = (d / r) * (i === a.aim ? 0.75 : weight(c, i));
      if (k >= score) continue;
      best = i; score = k; at = g;
    }
    if (best && !(far && !a.held && farScore < score * 0.6)) return { point: at, item: best };
    if (far && !a.held) return { point: far.gripPoint(), item: null, far };
    return { point: surface, item: null };
  }
  /** Is there any point in bringing this load to that thing? */
  function takes(load: HeroItem, to: HeroItem): boolean {
    const stud = to.id.startsWith('stud') || to.id.startsWith('socket');
    if (to.id === 'hook') return load.id === 'sign';
    if (to.id === 'chute') return true;
    if (/^(wire|plug|lamp-clip)/.test(load.id)) return stud;
    if (load.id === 'tape' || load.id === 'test-lamp' || load.conducts) return stud || to.id.startsWith('wire');
    return load.id === 'bottle' ? to.id === 'glass' : load.id === 'glass' ? to.id === 'bottle' : false;
  }
  /** -1 pull it down, 1 push it up, 0 not a lever */
  function throwDir(it: HeroItem): number { const sw = switchOf(it); return sw === null ? 0 : sw === 'off' ? 1 : -1; }
  function switchOf(it: HeroItem): string | null { const id = it.id === 'lever-main' ? 'main' : it.id.startsWith('breaker-') ? it.id.slice(8) : null; return id === null ? null : ((c.circuit as { switchState?(s: string): string }).switchState?.(id) ?? null); }
  /** Fingers are long: on something bolted down the palm stops short of it, on a loose thing it closes around it. */
  function gripAt(s: Side, it: HeroItem): Vec3 {
    const g = it.gripPoint(), v = sub(shoulder(s), g), l = len(v);
    return l < 0.3 ? g : add(g, mul(v, (sim.mass(it.body) > 0 ? TUNE.hand.gripLoose : TUNE.hand.surface) / l));
  }
  /** Things stand on tables: the hand comes up first, then over the edge, then down. */
  function over(s: Side, it: HeroItem, goal: Vec3): Vec3 {
    const g = it.gripPoint(), p = body.hand(s), far = Math.hypot(g[0] - p[0], g[2] - p[2]), low = g[1] + 0.06 - p[1];
    if (far < 0.1 || g[1] < 0.6) return goal;
    const y = g[1] + Math.min(0.18, far * 0.9), sh = shoulder(s), k = low > 0 ? Math.max(0.35, 1 - low * 3) : 1; // still under the edge: pull back while it rises
    return [sh[0] + (goal[0] - sh[0]) * k, Math.max(goal[1], y), sh[2] + (goal[2] - sh[2]) * k];
  }
  function catchable(s: Side, wanted: HeroItem | null): HeroItem | null {
    // what the cursor is on gets a little more room than what the hand merely brushes
    const palm = body.hand(s), fits = (i: HeroItem | null, more = 0): i is HeroItem => !!i && i !== arms.L.held && i !== arms.R.held && i.verbs.includes('grab') && dist(i.gripPoint(), palm) <= Math.max(TUNE.hand.minCatch, i.catchRadius) + more;
    if (fits(wanted, wanted && loose(wanted) ? TUNE.hand.autoCatch - 0.12 : TUNE.hand.aimed)) return wanted;
    if (wanted) return null; // near something else: he does not take what he did not point at
    const n = c.world.nearest(palm) as HeroItem | null;
    return fits(n) ? n : null;
  }
  /** Keys to intent: a tap arms the hand or opens it, a hold reaches for as long as it lasts. */
  function readKey(s: Side, dt: number): boolean {
    const a = arms[s], down = pressed(s), mode = (c.settings as { hands?: string }).hands ?? 'auto';
    if (down && !a.key) { a.keyT = 0; a.spent = false; lastHand = s; a.said = a.held || body.fallen ? null : across(); }
    if (down) a.keyT += dt;
    const tapped = !down && a.key && (a.keyT <= TUNE.hand.tap || mode === 'latch') && !a.spent, let_ = !down && a.key;
    a.key = down;
    if (let_) a.spent = false;
    if (body.fallen) { return false; }
    if (tapped && a.held) { if (a.heldT > TUNE.hand.keepHold) letGo(s); }
    else if (tapped && !a.closing) {
      if (a.latch) a.latch = null;
      else if (mode !== 'hold') { const it = a.said && alive(a.said) ? a.said : across(); // whatever the label said when he pressed, near or far
        a.latch = { item: it?.verbs.includes('grab') ? it : null, t: 0 }; }
    }
    if (a.latch && ((a.latch.t += dt) > (a.latch.item ? 25 : TUNE.hand.freeReach) || (a.latch.item && !alive(a.latch.item)))) a.latch = null;
    if (a.latch?.item && [arms.L.held, arms.R.held].includes(a.latch.item)) a.latch = null;
    if (down && !a.spent && a.keyT > TUNE.hand.tap && a.latch) a.latch = null; // it became a hold
    return down && !a.spent;
  }
  /** the thing under the cursor, at any distance */
  function across(): HeroItem | null {
    const ray = aimRay(c), depth = dist(aimPoint(c), ray.origin); let best: HeroItem | null = null, bd = 1;
    for (const i of c.world.interactables.values() as Iterable<HeroItem>) {
      if (i.snap === false || i === arms.L.held || i === arms.R.held) continue;
      const v = sub(i.gripPoint(), ray.origin), t = v[0] * ray.dir[0] + v[1] * ray.dir[1] + v[2] * ray.dir[2], k = dist(v, mul(ray.dir, t)) / Math.max(TUNE.hand.stick, i.catchRadius) * weight(c, i); // other people's things give way to his own
      if (t > 0.1 && t < depth + 0.5 && k < bd) { bd = k; best = i; }
    }
    return best;
  }
  /** Where a full hand goes: to a use for its load, to his face, along a table, or it just carries. No button needed. */
  function carrying(s: Side, on: boolean, dt: number): { goal: Vec3; p: ReturnType<typeof pick> } | null {
    const a = arms[s], it = a.held!, o = arms[s === 'L' ? 'R' : 'L'], sh = shoulder(s), h = body.heading, dir = throwDir(it);
    if (a.lever !== null) {
      if (switchOf(it) !== a.lever) { letGo(s); return null; } // thrown
      const g = it.gripPoint(), t = Math.max(0, a.heldT - TUNE.hand.throwAfter);
      return { goal: add(g, [0, dir * Math.min(0.3, t * 0.9), 0.02]), p: { point: g, item: null } };
    }
    if (!loose(it)) return { goal: it.gripPoint(), p: { point: it.gripPoint(), item: null } };
    const p = pick(s);
    a.face = p.face && (on || !(c.input.legL || c.input.legR)) ? a.face + dt : 0; // the pointer crossing his face on the way somewhere is not a drink
    if ((!p.face && c.state.cut === 'none') || (on && a.press <= dt)) a.dry = false; // one lift, one measure: look away, or press again, for the next
    if (p.face && !a.dry && (on || (it.drink !== 'vodka' || thirsty(c)) && a.face > TUNE.mouth.dwell)) return { goal: p.point, p };
    const reach = dist(p.point, sh);
    if (p.item && reach < TUNE.hand.shoulderToPalm + 0.12) return { goal: p.point, p };
    const walking = gait.legL || gait.legR, fx = Math.sin(h), fz = Math.cos(h);
    // over a table or a floor the hand that worked last follows the pointer, so a tap puts the thing down there
    if (!p.face && (on || (!walking && (lastHand === s || !o.held))) && !a.dry && reach < TUNE.hand.reach + 0.12 && (p.point[0] - sh[0]) * fx + (p.point[2] - sh[2]) * fz > 0.15) return { goal: add(p.point, [0, 0.1, 0]), p };
    const side = s === 'L' ? 1 : -1;
    return { goal: add(sh, [fx * TUNE.hand.carry + fz * side * 0.05, -0.34, fz * TUNE.hand.carry - fx * side * 0.05]), p: { point: p.point, item: null } };
  }
  function updateArm(s: Side, settled: boolean, dt: number): Vec3 | null {
    const a = arms[s], down = readKey(s, dt);
    solid(s);
    if (a.held && (!alive(a.held) || !body.grips[s])) letGo(s, true);
    // an armed hand waits at his side until the thing is near
    const armed = !!a.latch && !body.fallen && (!a.latch.item || dist(a.latch.item.gripPoint(), shoulder(s)) < TUNE.hand.armed), on = (down || armed) && !body.fallen;
    let goal: Vec3 | null = null, use = false;
    if (a.held && !body.fallen) {
      a.press = down ? a.press + dt : 0; after(s, null);
      const w = carrying(s, down, dt), it = a.held;
      if (w && it) {
        goal = w.goal; use = !!w.p.item || !!w.p.face || a.lever !== null;
        const tip = it.tip && w.p.item ? sub(it.tip(), body.hand(s)) : null;
        if (tip && len(tip) < 0.6) goal = sub(goal, tip);
        const d = sub(goal, shoulder(s)), l = len(d);
        if (use && !w.p.face) leanIn = Math.max(leanIn, Math.min(1, Math.max(0, l - TUNE.hand.leanFrom) / TUNE.hand.leanOver));
        if (l > TUNE.hand.reach) goal = add(shoulder(s), mul(d, TUNE.hand.reach / l));
        a.rel = sub(goal, shoulder(s));
        a.target = { point: w.p.point, id: w.p.item?.id ?? null, label: w.p.item?.label ?? '', ready: false };
      } else a.target = null;
    } else if (on) {
      a.press = a.was ? a.press + dt : dt;
      const cut = c.state.cut === 'phone' && a.rel && !a.latch?.item; // the cursor means nothing in a view he did not choose
      const p: ReturnType<typeof pick> = cut ? { point: add(shoulder(s), a.rel!), item: null } : pick(s);
      goal = p.point;
      after(s, p.item);
      for (const i of c.world.interactables.values() as Iterable<HeroItem>) // an empty hand slips past the other small things on the table
        if (loose(i) && !ghosts[s].has(i) && i !== arms.L.held && i !== arms.R.held && sim.mass(i.body) < 1.5 && dist(sim.pos(i.body), body.hand(s)) < 0.45) ghost(s, i);
      if (a.aim && loose(a.aim)) { const v = sim.vel(a.aim.body); if (len(v) < 1.5) sim.setVel(a.aim.body, [v[0] * 0.6, Math.min(v[1], 0.2), v[2] * 0.6], [0, 0, 0]); } // it waits for him
      // never ask for more than the arm has
      const sh = shoulder(s), back = sub(sh, goal), bl = len(back);
      if (!cut && bl > 0.3) goal = add(goal, mul(back, TUNE.hand.surface / bl)); // the palm rests on it, not in it
      const d = sub(goal, sh), l = len(d);
      if (p.item) leanIn = Math.max(leanIn, Math.min(1, Math.max(0, l - TUNE.hand.leanFrom) / TUNE.hand.leanOver)); // a thing just out of reach: he leans in for it
      if (l > TUNE.hand.reach) goal = add(sh, mul(d, TUNE.hand.reach / l));
      a.rel = sub(goal, sh);
      if (p.item && loose(p.item)) goal = over(s, p.item, goal);
      if (p.item) { // caught on the cabinet door or on himself: let the arm drop, then come up in front again
        const far = dist(p.item.gripPoint(), body.hand(s));
        if (far < a.best - 0.02) { a.best = far; a.stuck = 0; } else if (far > 0.2) a.stuck += dt;
        if (a.stuck > TUNE.hand.stuck) { a.stuck = 0; a.best = 9; a.rest = 0.45; if (loose(p.item) || p.item.fixed || a.latch) place(p.item, s); }
        if (a.rest > 0) { a.rest -= dt; const h = body.heading; goal = add(sh, [Math.sin(h) * 0.22, -0.5, Math.cos(h) * 0.22]); a.spring.reset(body.hand(s)); }
      }
      const got = catchable(s, p.item);
      if (got) { a.recent = got; a.recentT = TUNE.hand.late; } else a.recentT -= dt;
      const seen = got ?? p.item ?? p.far ?? null;
      a.target = { point: p.point, id: seen?.id ?? null, label: seen?.label ?? '', ready: !!got, far: !got && !p.item && !!p.far };
      // the fingers close by themselves on what he was reaching for
      a.nearT = got && got === a.aim && !a.closing ? a.nearT + dt : 0;
      if (got && a.nearT > TUNE.hand.autoAfter && (armed || a.press > TUNE.hand.tap) && !a.closing) { a.closing = got; a.nearT = 0; body.grip(s, got.body, gripAt(s, got), !!got.tool); }
    } else if (a.was && !body.fallen && !a.key && !a.latch && !a.closing && a.press > TUNE.hand.tap) { // a hold let go: close on what is there
      const late = a.recent && a.recentT > 0 && alive(a.recent) ? a.recent : null; // he had it a moment ago
      const got = catchable(s, pick(s).item) ?? (late && dist(late.gripPoint(), body.hand(s)) < TUNE.hand.lateCatch ? late : null);
      if (got) { a.closing = got; body.grip(s, got.body, gripAt(s, got), !!got.tool); }
      a.target = null; a.press = 0; after(s, null);
    } else {
      const l = a.latch?.item; a.press = 0; after(s, null);
      a.target = l && !body.fallen ? { point: l.gripPoint(), id: l.id, label: l.label, ready: false, far: true } : null;
    }
    a.was = on && !a.held;
    // the rest of the game asks the input whether a hand is at work
    if (!body.fallen && (a.latch && armed || a.held && use)) { if (s === 'L') c.input.handL = true; else c.input.handR = true; }
    if (a.closing && !body.fallen) { // the fingers are closing: keep the arm out until they have it
      goal = gripAt(s, a.closing);
      const l = dist(goal, shoulder(s));
      leanIn = Math.max(leanIn, Math.min(1, Math.max(0, l - TUNE.hand.leanFrom) / TUNE.hand.leanOver));
    }
    a.heldT = a.held ? a.heldT + dt : 0;
    if (a.held) a.held.onHeld?.('hero', s, dt);
    sipping(s, dt);
    if (!goal) { a.spring.reset(); a.rel = null; return null; }
    // wild on the way, calm on arrival: near what he wants the hand always settles
    const dock = !!a.closing || a.lever !== null || (!!a.aim && dist(a.aim.gripPoint(), body.hand(s)) < TUNE.hand.dock) || (!!a.held && use && dist(goal, body.hand(s)) < TUNE.hand.dock);
    return a.spring.step(goal, body.hand(s), dock ? 0 : level, settled || dock, dt);
  }
  function sipping(s: Side, dt: number): void {
    const a = arms[s], kind = a.held?.drink;
    const near = !!kind && !body.fallen && a.face > 0 && dist(a.held!.gripPoint(), mouth()) < TUNE.mouth.near;
    a.sip = near && !a.dry ? a.sip + dt : 0;
    if (a.sip < TUNE.mouth.sip) return;
    a.sip = 0; a.dry = true;
    a.held!.onDrink?.('hero');
    if (kind === 'tea') c.bus.emit('hero:tea', {}); else c.bus.emit('hero:drink', { total: c.state.measures + 1 });
  }

  /* ---- down on the floor ---- */
  function updateRise(dt: number): void {
    const now = { L: c.input.legL, R: c.input.legR };
    if (body.mode === 'down') {
      if (rising) { rising = false; rise.done = 0; rise.failed++; lastKey = null; } // the body could not make it
      downFor += dt;
      for (const s of SIDES) if (now[s] && !keys[s]) {
        rise.done++; lastKey = s; sim.impulse(body.part('spine_upper'), [0, 26, 0]);
      }
      // holding a key works as well as tapping
      heldKey = now.L || now.R ? heldKey + dt : 0; if (heldKey > TUNE.rise.push) { heldKey = 0; rise.done++; }
      if (!rescued && (rise.failed >= TUNE.rise.tries || downFor > TUNE.rise.giveUp)) {
        rescued = true; c.bus.emit('npc:event', { npc: 'valya', kind: 'rescue', about: 'hero' });
      }
      body.cmd.rise = rescued || rise.done >= rise.need;
    } else rising = true;
    if (rescued) body.pull([0, TUNE.rise.rescueLift, 0]);
    keys = now;
  }

  const atWork = (s: Side) => arms[s].was || !!arms[s].closing || !!arms[s].held;
  /* ---- feet: what the player gets for free ---- */
  /** the thing a tapped hand waits for */
  function armedFor(): HeroItem | null { for (const s of [lastHand, lastHand === 'L' ? 'R' : 'L'] as Side[]) { const l = arms[s].latch?.item; if (l && !arms[s].held) return l; } return null; }
  /** Almost there and nobody on the keys: he turns and takes the last short steps by himself. */
  function shuffle(goal: HeroItem | null, busy: boolean, dt: number): Side | null {
    if (busy) move = null;
    if (move && ((move.t += dt) > 5 || body.fallen || !alive(move.item) || !armedFor() || Math.hypot(move.to[0] - body.pelvis()[0], move.to[2] - body.pelvis()[2]) < 0.14)) move = null;
    if (!move && goal && !busy && !body.fallen && tooClose(goal)) place(goal, arms.L.latch?.item === goal ? 'L' : 'R');
    if (busy || !goal || body.fallen) { autoLeg = null; autoWait = 0; return null; }
    if (autoLeg) { if ((autoLeg.t += dt) < 0.28) return autoLeg.s; autoWait = 0.12; lastAuto = autoLeg.s; autoLeg = null; return null; }
    if ((autoWait -= dt) > 0 || body.legs.L.phase !== 'stand' || body.legs.R.phase !== 'stand') return null;
    const g = goal.gripPoint(), p = body.pelvis(), d = Math.hypot(g[0] - p[0], g[2] - p[2]), turn = Math.abs(wrap(Math.atan2(g[0] - p[0], g[2] - p[2]) - body.heading));
    const sh = Math.min(dist(g, shoulder('L')), dist(g, shoulder('R')));
    if (!move && (d > TUNE.hand.shuffle || (turn < 0.5 && (sh < TUNE.hand.reach + 0.1 || clearance() < TUNE.gait.stop + 0.06)))) return null;
    autoLeg = { s: lastAuto === 'L' ? 'R' : 'L', t: 0 }; return autoLeg.s;
  }
  let lastAuto: Side = 'R';
  /** A reach that failed, or a start from too near: he finds himself a better spot, back or sideways, and tries again from there. */
  let move: { item: HeroItem; to: Vec3; t: number } | null = null;
  const atWall = (z: number) => z < ROOM.minZ + 0.3;
  function place(it: HeroItem, s: Side): void {
    const g = it.gripPoint(), p = body.pelvis();
    if (atWall(g[2])) move = { item: it, to: [Math.max(ROOM.minX + 0.45, Math.min(ROOM.maxX - 0.45, g[0] + (s === 'L' ? -0.12 : 0.12))), 0, TUNE.gait.wall + 0.02], t: 0 };
    else { const x = p[0] - g[0], z = p[2] - g[2], l = Math.hypot(x, z) || 1; move = { item: it, to: [g[0] + x / l * 0.6, 0, g[2] + z / l * 0.6], t: 0 }; }
  }
  function tooClose(it: HeroItem): boolean {
    const g = it.gripPoint(), p = body.pelvis(); if (g[1] < 0.6 || Math.hypot(g[0] - p[0], g[2] - p[2]) > TUNE.hand.shuffle) return false;
    return atWall(g[2]) ? p[2] < TUNE.gait.wall - 0.14 || Math.abs(p[0] - g[0]) > 0.55 : Math.hypot(g[0] - p[0], g[2] - p[2]) < 0.34;
  }
  /** which way he faces and how far each step goes while he finds that spot */
  function moving(): { heading: number; swing: number } | null {
    if (!move) return null;
    const p = body.pelvis(), g = move.item.gripPoint(), dx = move.to[0] - p[0], dz = move.to[2] - p[2], d = Math.hypot(dx, dz), dir = Math.atan2(dx, dz), face = Math.atan2(g[0] - p[0], g[2] - p[2]), len = Math.min(0.8, d / BODY.stepLength + 0.15);
    if (d < 0.3 || Math.abs(wrap(dir - face)) > 1.9) return { heading: face, swing: Math.cos(wrap(dir - face)) * len };
    return { heading: dir, swing: Math.abs(wrap(dir - body.heading)) < 0.6 ? len : 0 };
  }
  /** metres of free floor in front of his belly */
  function clearance(): number {
    const p = body.pelvis(), h = body.heading, dir: Vec3 = [Math.sin(h), 0, Math.cos(h)]; let near = 9;
    for (const side of [-0.16, 0.16]) for (const y of [0.62, 0.86]) {
      const hit = sim.raycast([p[0] + dir[2] * side, y, p[2] - dir[0] * side], dir, 1.2, ['hero']);
      if (!hit || hit.body === arms.L.held?.body || hit.body === arms.R.held?.body) continue;
      const still = sim.mass(hit.body) === 0;
      near = Math.min(near, still ? hit.dist : hit.tag.includes(':') ? hit.dist + 0.12 : 9);
    }
    return near;
  }
  function stride(s: Side): { lift: number; swing: number } {
    const G = TUNE.gait, t = Math.min(1, gait.up[s] / G.strideTime[stage]!), room = Math.max(0, Math.min(1, (ahead - G.stop) / (G.brake - G.stop)));
    const mv = moving(); if (mv) return { lift: 1, swing: mv.swing };
    // the wall with the cabinet: his toes keep their distance, but along it and away from it he walks freely
    const z = body.pelvis()[2], north = -Math.cos(body.heading), left = z - G.wall;
    if (north > 0.25) return { lift: 1, swing: left < -0.08 ? Math.max(-0.5, left * 2) : Math.min(room * (0.6 + 0.4 * t), Math.max(0, left / (BODY.stepLength * north))) };
    return { lift: 1, swing: room * (0.6 + 0.4 * t) };
  }

  const hero: Module & HeroX = {
    name: 'hero',
    init(ctx) {
      c = ctx; sim = c.sim as SimX;
      BODY.riseTime = TUNE.rise.time;
      body = createHeroBody(sim, HERO_START, Math.PI);
      body.onStep = (side, pos, speed) => c.bus.emit('hero:step', { side, pos, speed });
      body.onFall = (pos, speed) => {
        gait.reset(); rise.done = 0; rise.failed = 0; rise.need = TUNE.rise.presses[stage]!; downFor = 0; lastKey = null; rescued = false; rising = false; bowLeft = 0; bowIn = -1;
        body.cmd.rise = false;
        c.bus.emit('hero:fall', { pos, speed });
      };
      body.onUp = () => { gait.reset(); rescued = rising = false; body.cmd.rise = false; body.cmd.heading = body.heading; c.bus.emit('hero:up', {}); };
      body.onGrip = (s, ok) => {
        const a = arms[s], it = a.closing;
        a.closing = null;
        if (!it) return;
        if (!ok || !alive(it)) { body.release(s, true); if (alive(it) && loose(it)) ghost(s, it); return; }
        a.held = it; a.sip = 0; a.latch = null; a.heldT = 0; a.face = 0; a.lever = switchOf(it);
        it.onGrab?.('hero', s);
        c.bus.emit('hero:grab', { side: s, id: it.id });
      };
      off.push(
        // on the title he shows his face
        c.bus.on('game:phase', (e) => { if (e.phase === 'title') { body.reset(HERO_START, 0.12); } }),
        // sober he understands every word, and it gets to his hands
        c.bus.on('npc:bark', (e) => {
          if (stage !== 0 || e.anger <= 0 || c.state.phase !== 'play') return;
          const h = body.heading, v = TUNE.hand.flinch;
          for (const s of SIDES) if (arms[s].was && !arms[s].closing && !(arms[s].aim && dist(arms[s].aim!.gripPoint(), body.hand(s)) < TUNE.hand.dock)) arms[s].spring.kick([-Math.sin(h) * v * 0.5, v, -Math.cos(h) * v * 0.5]);
        }),
        // drunk he hears applause, and an artist bows
        c.bus.on('subtitle', (e) => {
          if (stage === 0 || !e.heard || e.who === 'hero' || c.state.phase !== 'play' || body.fallen || bowAgo < TUNE.bow.every || bowIn >= 0) return;
          bowIn = TUNE.bow.after;
        }));
      if (typeof location !== 'undefined' && new URLSearchParams(location.search).has('tune')) void import('./tune-panel').then((m) => m.openTunePanel(hero));
    },
    reset() {
      for (const s of SIDES) { Object.assign(arms[s], arm()); ghosts[s].clear(); }
      stage = 0; level = 0; help = 1; flail = heldKey = 0; gait.reset(); still.t = 0; autoLeg = null; move = null; autoWait = 0; ahead = 9; lastHand = 'R'; bowIn = -1; bowLeft = 0; bowAgo = 99; clock = 0; rescued = rising = false; downFor = 0; keys = { L: false, R: false };
      Object.assign(rise, { done: 0, failed: 0, need: TUNE.rise.presses[0]! });
      body.reset(HERO_START, Math.PI);
    },
    fixed(dt) {
      const i = c.input, m = body.cmd, T = TUNE;
      clock += dt; bowAgo += dt; level += Math.max(-dt, Math.min(dt, stage - level)) / T.stage.seep; if (Math.abs(stage - level) < 0.01) level = stage;
      const settled = still.step(i.aim, dt);
      if (bowIn >= 0 && (bowIn -= dt) < 0) { bowIn = -1; bowLeft = T.bow.sec; bowAgo = 0; c.bus.emit('hero:bow', {}); }
      bowLeft = Math.max(0, bowLeft - dt);

      const beat = level > 2 ? Math.sin((2 * Math.PI * clock) / T.beat.period) * Math.min(1, level - 2) : 0;
      if (body.fallen) { updateRise(dt); m.legL = m.legR = false; m.sway = [0, 0]; m.roll = 0; }
      else {
        const goal = armedFor(), g = goal?.gripPoint(), p = body.pelvis();
        m.heading = g && dist([g[0], 0, g[2]], [p[0], 0, p[2]]) < T.hand.shuffle ? Math.atan2(g[0] - p[0], g[2] - p[2]) : lookYaw(c); // the feet turn while one is in the air
        const mv = moving(); if (mv) m.heading = mv.heading;
        else if ((i.legL || i.legR || gait.legL || gait.legR) && p[2] < T.gait.wall + 0.15 && Math.cos(m.heading) < 0 && Math.abs(Math.sin(m.heading)) > 0.42) m.heading = Math.sign(Math.sin(m.heading)) * (1.5 - Math.max(0, Math.min(0.8, (T.gait.wall - p[2]) * 3))); // at the wall and what he wants is further along: he goes along it
        const own = shuffle(goal, i.legL || i.legR, dt);
        if (gait.step({ L: i.legL || own === 'L', R: i.legR || own === 'R' }, body.legs, mv ? 0 : stage, mv ? 0 : beat, i.lean, dt)) { gait.reset(); body.knockDown(); }
        const leg = (s: Side) => ((s === 'L' ? gait.legL : gait.legR) ? stride(s) : false);
        if (gait.legL || gait.legR) ahead = clearance(); else ahead = 9;
        m.legL = leg('L'); m.legR = leg('R');
        const h = body.heading, busy = !m.legL && !m.legR && settled && SIDES.some(atWork), k = beat * (busy ? T.beat.settled : 1);
        m.sway = [-Math.cos(h) * T.beat.size * k, Math.sin(h) * T.beat.size * k];
        m.roll = -T.beat.roll * k; // the head goes where the weight goes
        keys = { L: i.legL, R: i.legR };
      }
      m.stage = level; m.bored = bored(c);
      m.lean = bowLeft > 0 ? 1 : (i.bow ? 1 : 0) - (i.lean ? 1 : 0);
      // both feet down and a hand at work: he braces, and the swaying waits
      const working = !m.legL && !m.legR && !body.fallen && body.legs.L.phase === 'stand' && body.legs.R.phase === 'stand' && SIDES.some(atWork);
      m.assist = Math.max(working ? T.hand.steady : 0.3, T.stage.assist[stage]! - T.gait.weaken * gait.wobble);
      help += (m.assist - help) * Math.min(1, dt * (m.assist > help ? 8 : 3)); m.assist = help;
      if (move) m.assist = Math.max(m.assist, T.hand.steady); // finding his spot is housekeeping, not a test
      if (working && SIDES.some((s) => arms[s].aim || arms[s].closing || arms[s].held?.drink)) { m.sway = [m.sway[0] * T.beat.settled, m.sway[1] * T.beat.settled]; m.roll *= T.beat.settled; }

      leanIn = 0;
      const want: Record<Side, Vec3 | null> = { L: updateArm('L', settled, dt), R: updateArm('R', settled, dt) };
      m.armL = m.armR = 1; flail += ((gait.wobble > 0.55 || gait.teeter > 0 ? 1 : 0) - flail) * Math.min(1, dt * 4);
      if (!body.fallen) for (const s of SIDES) {
        const o: Side = s === 'L' ? 'R' : 'L';
        if (want[s]) continue;
        if (stage >= 2 && (arms[o].was || c.input[o === 'L' ? 'handL' : 'handR']) && want[o]) { // the idle arm copies the working one
          want[s] = add(shoulder(s), mul(sub(want[o]!, shoulder(o)), T.hand.copy)); m[s === 'L' ? 'armL' : 'armR'] = 0.6;
        } else if (flail > 0.03 && !arms[s].held) { // windmill, in slow round strokes
          const h = body.heading, side = s === 'L' ? 1 : -1, w = clock * 6.5 + (s === 'L' ? 0 : 1.6);
          want[s] = add(shoulder(s), [Math.cos(h) * side * 0.42 + Math.sin(h) * Math.cos(w) * 0.2, 0.12 + Math.sin(w) * 0.25, -Math.sin(h) * side * 0.42 + Math.cos(h) * Math.cos(w) * 0.2]);
          m[s === 'L' ? 'armL' : 'armR'] = 0.7 * flail;
        }
      }
      if (m.lean === 0 && !body.fallen) m.lean = leanIn * T.hand.leanIn;
      m.reachL = want.L; m.reachR = want.R;
      body.update(dt);
    },
    dispose() { off.splice(0).forEach((f) => f()); },

    get body() { return body; }, get character() { return body?.character ?? null; },
    get heading() { return body.heading; }, get fallen() { return body.fallen; },
    get wobble() { return gait.wobble; }, get fault() { return gait.fault; }, get rise() { return rise; },
    get sip() { return Math.max(arms.L.sip, arms.R.sip) / TUNE.mouth.sip; },
    pelvis: () => body.pelvis(), chest: () => body.chest(), head: () => body.head(), hand: (s) => body.hand(s),
    handBody: (s): BodyId => body.handBody(s), held: (s) => arms[s].held?.id ?? null,
    release: (s) => letGo(s), shock: (sec) => body.shock(sec), setStage(s) { stage = s; }, pull: (f) => body.pull(f),
    latched: (s) => arms[s].latch?.item?.label ?? null,
    hover() { const i = across(); if (!i) return null; const g = i.gripPoint(); return { id: i.id, label: i.label, point: g, far: Math.min(dist(g, shoulder('L')), dist(g, shoulder('R'))) > TUNE.hand.shoulderToPalm }; },
    target: (s) => arms[s].target, aimPoint: () => aimPoint(c),
  };
  return hero;
}
