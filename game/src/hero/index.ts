/** The hero controller: keys and cursor in, body commands out. Physics lives in body.ts, numbers in tuning.ts. */
import type { BodyId, Ctx, Hero, Interactable, Module, Side, Stage, Vec3 } from '../contract';
import { HERO_START } from '../layout';
import type { SimX } from '../sim';
import { activeMode, aimPoint, aimRay, lookYaw } from '../camera';
import { BODY, createHeroBody, type HeroBody } from './body';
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
export interface HandTarget { point: Vec3; id: string | null; label: string; /** letting go of the button now grips it */ ready: boolean }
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
}

const SIDES: Side[] = ['L', 'R'];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
const len = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
const dist = (a: Vec3, b: Vec3) => len(sub(a, b));

interface Arm { spring: HandSpring; press: number; was: boolean; held: HeroItem | null; closing: HeroItem | null; target: HandTarget | null; sip: number; dry: boolean; /** last goal from the shoulder, kept through a camera cut */ rel: Vec3 | null; recent: HeroItem | null; recentT: number }

export function createHero(): Module & HeroX {
  let c: Ctx, sim: SimX, body: HeroBody, stage: Stage = 0;
  const gait = new Gait(), still = new Still(), off: (() => void)[] = [];
  const arm = (): Arm => ({ spring: new HandSpring(), press: 0, was: false, held: null, closing: null, target: null, sip: 0, dry: false, rel: null, recent: null, recentT: 0 });
  const arms: Record<Side, Arm> = { L: arm(), R: arm() };
  const rise = { done: 0, need: 2, failed: 0 };
  let downFor = 0, lastKey: Side | null = null, keys = { L: false, R: false }, rescued = false, rising = false;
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
    a.held = null; a.sip = 0;
    it.onRelease?.('hero', s, sim.vel(body.handBody(s)));
    c.bus.emit('hero:release', { side: s, id: it.id });
  }
  /** What the cursor means for this hand: a mouth, a thing it sticks to, or a bare surface. */
  function pick(s: Side): { point: Vec3; item: HeroItem | null } {
    const ray = aimRay(c), a = arms[s], surface = aimPoint(c), depth = dist(surface, ray.origin), sh = shoulder(s);
    const perp = (p: Vec3): [number, number] => { const v = sub(p, ray.origin), t = v[0] * ray.dir[0] + v[1] * ray.dir[1] + v[2] * ray.dir[2]; return [dist(p, add(ray.origin, mul(ray.dir, t))), t]; };
    if (a.held?.drink) {
      const own = activeMode(c) === 'bodycam' ? c.input.aim[1] > TUNE.mouth.view : perp(body.head())[0] < TUNE.mouth.catch;
      if (own) return { point: mouth(), item: null };
    }
    let best: HeroItem | null = null, score = 1, at: Vec3 = surface;
    for (const i of c.world.interactables.values() as Iterable<HeroItem>) {
      if (i.snap === false || i === arms.L.held || i === arms.R.held) continue;
      const g = i.gripPoint(), [d, t] = perp(g), r = Math.max(TUNE.hand.minCatch, i.catchRadius);
      if (t < 0.1 || t > depth + 0.4 || d >= r * score || dist(g, sh) > TUNE.hand.shoulderToPalm + r) continue;
      best = i; score = d / r; at = g;
    }
    if (best) return { point: at, item: best };
    return { point: surface, item: null };
  }
  /** Fingers are long: on something bolted down the palm stops short of it, on a loose thing it closes around it. */
  function gripAt(s: Side, it: HeroItem): Vec3 {
    const g = it.gripPoint(), v = sub(shoulder(s), g), l = len(v);
    return l < 0.3 ? g : add(g, mul(v, (sim.mass(it.body) > 0 ? TUNE.hand.gripLoose : TUNE.hand.surface) / l));
  }
  function catchable(s: Side, wanted: HeroItem | null): HeroItem | null {
    // what the cursor is on gets a little more room than what the hand merely brushes
    const palm = body.hand(s), fits = (i: HeroItem | null, more = 0): i is HeroItem => !!i && i !== arms.L.held && i !== arms.R.held && i.verbs.includes('grab') && dist(i.gripPoint(), palm) <= Math.max(TUNE.hand.minCatch, i.catchRadius) + more;
    if (fits(wanted, TUNE.hand.aimed)) return wanted;
    const n = c.world.nearest(palm) as HeroItem | null;
    return fits(n) ? n : null;
  }
  function updateArm(s: Side, settled: boolean, dt: number): Vec3 | null {
    const a = arms[s], on = pressed(s) && !body.fallen;
    if (a.held && (!alive(a.held) || !body.grips[s])) letGo(s, true);
    let goal: Vec3 | null = null;
    if (on) {
      a.press = a.was ? a.press + dt : dt;
      const cut = c.state.cut === 'phone' && a.rel; // the cursor means nothing in a view he did not choose
      const p = cut ? { point: add(shoulder(s), a.rel!), item: null } : pick(s);
      goal = p.point;
      const tip = a.held?.tip && p.item ? sub(a.held.tip(), body.hand(s)) : null;
      if (tip && len(tip) < 0.6) goal = sub(goal, tip);
      // never ask for more than the arm has
      const sh = shoulder(s), back = sub(sh, goal), bl = len(back);
      if (!tip && !cut && bl > 0.3) goal = add(goal, mul(back, TUNE.hand.surface / bl)); // the palm rests on it, not in it
      const d = sub(goal, sh), l = len(d);
      if (p.item || a.held) leanIn = Math.max(leanIn, Math.min(1, Math.max(0, l - TUNE.hand.leanFrom) / TUNE.hand.leanOver)); // a thing just out of reach: he leans in for it
      if (l > TUNE.hand.reach) goal = add(sh, mul(d, TUNE.hand.reach / l));
      a.rel = sub(goal, sh);
      const got = a.held ? null : catchable(s, p.item);
      if (got) { a.recent = got; a.recentT = TUNE.hand.late; } else a.recentT -= dt;
      a.target = { point: p.point, id: (got ?? p.item)?.id ?? null, label: (got ?? p.item)?.label ?? '', ready: !!got };
    } else if (a.was && !body.fallen) { // let go of the button: a tap opens the hand, a reach closes it
      if (a.held) { if (a.press <= TUNE.hand.tap) letGo(s); }
      else {
        const late = a.recent && a.recentT > 0 && alive(a.recent) ? a.recent : null; // he had it a moment ago
        const got = catchable(s, pick(s).item) ?? (late && dist(late.gripPoint(), body.hand(s)) < TUNE.hand.lateCatch ? late : null);
        if (got) { a.closing = got; body.grip(s, got.body, gripAt(s, got), !!got.tool); }
      }
      a.target = null; a.press = 0;
    } else { a.target = null; a.press = 0; }
    a.was = on;
    if (a.closing && !body.fallen) { // the fingers are closing: keep the arm out until they have it
      goal = gripAt(s, a.closing);
      const l = dist(goal, shoulder(s));
      leanIn = Math.max(leanIn, Math.min(1, Math.max(0, l - TUNE.hand.leanFrom) / TUNE.hand.leanOver));
    }
    if (a.held) a.held.onHeld?.('hero', s, dt);
    sipping(s, dt);
    if (!goal) { a.spring.reset(); a.rel = null; return null; }
    return a.spring.step(goal, body.hand(s), stage, settled, dt);
  }
  function sipping(s: Side, dt: number): void {
    const a = arms[s], kind = a.held?.drink;
    const near = !!kind && !body.fallen && pressed(s) && dist(a.held!.gripPoint(), mouth()) < TUNE.mouth.near;
    if (!near) a.dry = false; // one lift, one measure: the glass must come down before the next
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
        if (s === lastKey || now.L && now.R) { rise.done = 0; rise.failed++; lastKey = null; sim.impulse(body.part('pelvis'), [0, 18, 0]); }
        else { rise.done++; lastKey = s; sim.impulse(body.part('spine_upper'), [0, 26, 0]); }
      }
      if (!rescued && (rise.failed >= TUNE.rise.tries || downFor > TUNE.rise.giveUp)) {
        rescued = true; c.bus.emit('npc:event', { npc: 'valya', kind: 'rescue', about: 'hero' });
      }
      body.cmd.rise = rescued || rise.done >= rise.need;
    } else rising = true;
    if (rescued) body.pull([0, TUNE.rise.rescueLift, 0]);
    keys = now;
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
        if (!ok || !alive(it)) { body.release(s, true); return; }
        a.held = it; a.sip = 0;
        it.onGrab?.('hero', s);
        c.bus.emit('hero:grab', { side: s, id: it.id });
      };
      off.push(
        // sober he understands every word, and it gets to his hands
        c.bus.on('npc:bark', (e) => {
          if (stage !== 0 || e.anger <= 0 || c.state.phase !== 'play') return;
          const h = body.heading, v = TUNE.hand.flinch;
          for (const s of SIDES) if (arms[s].was) arms[s].spring.kick([-Math.sin(h) * v * 0.5, v, -Math.cos(h) * v * 0.5]);
        }),
        // drunk he hears applause, and an artist bows
        c.bus.on('subtitle', (e) => {
          if (stage === 0 || !e.heard || e.who === 'hero' || c.state.phase !== 'play' || body.fallen || bowAgo < TUNE.bow.every || bowIn >= 0) return;
          bowIn = TUNE.bow.after;
        }));
      if (typeof location !== 'undefined' && new URLSearchParams(location.search).has('tune')) void import('./tune-panel').then((m) => m.openTunePanel(hero));
    },
    reset() {
      for (const s of SIDES) Object.assign(arms[s], arm());
      stage = 0; gait.reset(); still.t = 0; bowIn = -1; bowLeft = 0; bowAgo = 99; clock = 0; rescued = rising = false; downFor = 0; keys = { L: false, R: false };
      Object.assign(rise, { done: 0, failed: 0, need: TUNE.rise.presses[0]! });
      body.reset();
    },
    fixed(dt) {
      const i = c.input, m = body.cmd, T = TUNE;
      clock += dt; bowAgo += dt;
      const settled = still.step(i.aim, dt);
      if (bowIn >= 0 && (bowIn -= dt) < 0) { bowIn = -1; bowLeft = T.bow.sec; bowAgo = 0; c.bus.emit('hero:bow', {}); }
      bowLeft = Math.max(0, bowLeft - dt);

      const beat = stage === 3 ? Math.sin((2 * Math.PI * clock) / T.beat.period) : 0;
      if (body.fallen) { updateRise(dt); m.legL = m.legR = false; m.sway = [0, 0]; m.roll = 0; }
      else {
        if (gait.step({ L: i.legL, R: i.legR }, body.legs, stage, beat, i.lean, dt)) { gait.reset(); body.knockDown(); }
        m.legL = gait.legL; m.legR = gait.legR;
        m.heading = lookYaw(c); // standing, only his hips follow, a little; the feet turn while one is in the air
        const h = body.heading, busy = !m.legL && !m.legR && settled && (arms.L.was || arms.R.was), k = beat * (busy ? T.beat.settled : 1);
        m.sway = [-Math.cos(h) * T.beat.size * k, Math.sin(h) * T.beat.size * k];
        m.roll = -T.beat.roll * k; // the head goes where the weight goes
        keys = { L: i.legL, R: i.legR };
      }
      m.lean = bowLeft > 0 ? 1 : (i.bow ? 1 : 0) - (i.lean ? 1 : 0);
      m.assist = Math.max(0.3, T.stage.assist[stage]! - T.gait.weaken * gait.wobble);

      leanIn = 0;
      const want: Record<Side, Vec3 | null> = { L: updateArm('L', settled, dt), R: updateArm('R', settled, dt) };
      m.armL = m.armR = 1;
      if (!body.fallen) for (const s of SIDES) {
        const o: Side = s === 'L' ? 'R' : 'L';
        if (want[s]) continue;
        if (stage >= 2 && arms[o].was && want[o]) { // the idle arm copies the working one
          want[s] = add(shoulder(s), mul(sub(want[o]!, shoulder(o)), T.hand.copy)); m[s === 'L' ? 'armL' : 'armR'] = 0.6;
        } else if (gait.wobble > 0.5 && !arms[s].held) { // windmill
          const h = body.heading, side = s === 'L' ? 1 : -1, w = clock * 13 + (s === 'L' ? 0 : 1.6);
          want[s] = add(shoulder(s), [Math.cos(h) * side * 0.42 + Math.sin(h) * Math.cos(w) * 0.2, 0.12 + Math.sin(w) * 0.25, -Math.sin(h) * side * 0.42 + Math.cos(h) * Math.cos(w) * 0.2]);
          m[s === 'L' ? 'armL' : 'armR'] = 0.7;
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
    target: (s) => arms[s].target, aimPoint: () => aimPoint(c),
  };
  return hero;
}
