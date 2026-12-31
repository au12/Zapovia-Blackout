/** Plays the way a person does: it only fills Input. It reads the game state as its eyes. */
import type { Ctx, Input, Side, Vec3 } from '../src/contract';
import { createGame, type Game, type GameOptions } from '../src/core/game';
import { DT } from '../src/core/loop';
import { lookYaw, project } from '../src/core/lens';
import { createRng } from '../src/core/rng';

export type Script = Generator<void, void, void>;
export interface BotSkill { /** key timing error, seconds */ jitter: number; /** cursor error, NDC */ aim: number }

export class Bot implements Input {
  legL = false; legR = false; bow = false; lean = false; handL = false; handR = false;
  aim: [number, number] = [0, 0]; toggleCamera = false; pause = false; restart = false;
  ctx!: Ctx; note = ''; private script: Script | null = null; private rand: () => number; private wob: [number, number] = [0, 0]; private t = 0;
  constructor(public skill: BotSkill = { jitter: 0, aim: 0 }, seed = 1) { this.rand = createRng(seed ^ 0x5bd1e995); }
  run(s: Script) { this.script = s; }
  get done() { return !this.script; }
  fixed() {
    this.toggleCamera = this.pause = this.restart = false;
    if ((this.t += DT) > 0.25) { this.t = 0; this.wob = [(this.rand() * 2 - 1) * this.skill.aim, (this.rand() * 2 - 1) * this.skill.aim]; }
    if (this.script?.next().done) this.script = null;
  }
  letGo() { this.legL = this.legR = this.bow = this.lean = this.handL = this.handR = false; }
  *wait(sec: number): Script { for (let t = Math.max(0, sec + (this.rand() * 2 - 1) * this.skill.jitter); t > 0; t -= DT) yield; }
  *until(ok: () => boolean, sec: number): Script { for (let t = sec; t > 0 && !ok(); t -= DT) yield; }
  private point(p: Vec3) {
    const a = project(this.ctx, p);
    const lim = (v: number) => Math.max(-0.98, Math.min(0.98, v));
    this.aim = a ? [lim(a[0] + this.wob[0]), lim(a[1] + this.wob[1])] : [0.9, 0];
  }
  private off(yaw: number) { const d = yaw - lookYaw(this.ctx); return Math.atan2(Math.sin(d), Math.cos(d)); }
  /** steer the view with the cursor */
  private steer(yaw: number) { const d = this.off(yaw); this.aim = [Math.abs(d) < 0.04 ? 0 : -Math.sign(d) * Math.min(0.95, 0.42 + Math.abs(d) * 0.6), 0]; }
  *face(yaw: number, sec = 6): Script { for (let t = sec; t > 0 && Math.abs(this.off(yaw)) > 0.05; t -= DT) { this.steer(yaw); yield; } this.aim = [0, 0]; }
  *walkTo(x: number, z: number, near = 0.25, sec = 40): Script {
    this.note = `walk to ${x.toFixed(1)},${z.toFixed(1)}`;
    let left = true, hold = 0, rest = 0;
    for (let t = sec; t > 0; t -= DT) {
      const p = this.ctx.hero.pelvis(), dx = x - p[0], dz = z - p[2], d = Math.hypot(dx, dz);
      if (d < near) break;
      const yaw = Math.atan2(dx, dz); this.steer(yaw);
      const go = Math.abs(this.off(yaw)) < 0.35 && !this.ctx.hero.fallen;
      if (hold > 0) { hold -= DT; if (hold <= 0) { this.legL = this.legR = false; rest = 0.12 + this.rand() * this.skill.jitter; } }
      else if (rest > 0) rest -= DT;
      else if (go || this.ctx.hero.fallen) { left = !left; hold = Math.min(0.34, 0.12 + d * 0.3) + (this.rand() * 2 - 1) * this.skill.jitter; if (left) this.legL = true; else this.legR = true; }
      yield;
    }
    this.legL = this.legR = false; yield* this.wait(0.4);
  }
  /** hold the hand toward a moving point, then release (which grips) */
  *reach(side: Side, at: () => Vec3, sec = 2.5, near = 0.1): Script {
    const set = (v: boolean) => { if (side === 'L') this.handL = v; else this.handR = v; };
    let close = 0; set(true);
    for (let t = sec; t > 0 && close < 0.15; t -= DT) {
      const p = at(), h = this.ctx.hero.hand(side); this.point(p);
      close = Math.hypot(p[0] - h[0], p[1] - h[1], p[2] - h[2]) < near ? close + DT : 0; yield;
    }
    yield* this.wait(0.1); set(false); yield; yield;
  }
  *grab(side: Side, id: string, tries = 5): Script {
    for (let i = 0; i < tries && this.ctx.hero.held(side) !== id; i++) {
      const it = this.ctx.world.interactables.get(id); if (!it) throw new Error(`no interactable "${id}"`);
      this.note = `grab ${id} (${side}), try ${i + 1}`;
      if (this.ctx.hero.held(side)) yield* this.tap(side);
      yield* this.reach(side, () => it.gripPoint(), 2.5, it.catchRadius * 0.8);
      yield* this.wait(0.2);
    }
    if (this.ctx.hero.held(side) !== id) throw new Error(`could not grab "${id}" with ${side}`);
  }
  *tap(side: Side): Script { if (side === 'L') this.handL = true; else this.handR = true; for (let i = 0; i < 4; i++) yield; if (side === 'L') this.handL = false; else this.handR = false; yield* this.wait(0.15); }
}

/** Presses everything at random. Must never break the game. */
export function* masher(b: Bot, seed: number): Script {
  const r = createRng(seed), t = { legL: 0, legR: 0, bow: 0, lean: 0, handL: 0, handR: 0 };
  const goal: [number, number] = [0, 0];
  for (let n = 0; ; n++) {
    for (const k of Object.keys(t) as (keyof typeof t)[]) if ((t[k] -= DT) <= 0) { b[k] = k === 'bow' || k === 'lean' ? r() < 0.15 : !b[k]; t[k] = 0.05 + r() * 0.7; }
    if (n % 40 === 0) { goal[0] = r() * 2 - 1; goal[1] = r() * 2 - 1; }
    b.aim[0] += (goal[0] - b.aim[0]) * 0.1; b.aim[1] += (goal[1] - b.aim[1]) * 0.1;
    if (r() < 0.0005) b.toggleCamera = true;
    yield;
  }
}

/** Everything that must hold at every moment, whatever the player does. */
export function broken(g: Game): string | null {
  const { hero, world, sim, npc } = g.ctx;
  const bad = (p: Vec3, r: number) => !p.every(Number.isFinite) ? 'not a number' : Math.abs(p[0]) > r || Math.abs(p[2]) > r || p[1] < -4 || p[1] > 6 ? `outside the level at ${p.map((v) => v.toFixed(1))}` : null;
  for (const [n, p] of [['pelvis', hero.pelvis()], ['chest', hero.chest().pos], ['head', hero.head()], ['left hand', hero.hand('L')], ['right hand', hero.hand('R')]] as [string, Vec3][]) { const e = bad(p, 6); if (e) return `hero ${n} ${e}`; }
  for (const i of world.interactables.values()) {
    if (!sim.has(i.body)) continue;
    const e = bad(sim.pos(i.body), 9), v = Math.hypot(...sim.vel(i.body));
    if (e) return `${i.id} ${e}`;
    if (v > 40) return `${i.id} moves at ${v.toFixed(0)} m/s`;
  }
  for (const n of npc.list()) { const e = bad(n.pos, 12); if (e) return `${n.id} ${e}`; }
  return g.errors.length ? `error in ${g.errors[0].where}: ${g.errors[0].text}` : null;
}

export async function play(script: (b: Bot) => Script, o: { seed?: number; skill?: BotSkill; seconds?: number; until?: (g: Game) => boolean; every?: (g: Game, b: Bot) => void; game?: GameOptions } = {}) {
  const bot = new Bot(o.skill, o.seed), g = await createGame({ headless: true, seed: o.seed ?? 1, input: bot, ...o.game });
  bot.ctx = g.ctx; g.actions.start(); bot.run(script(bot));
  let fault: string | null = null, steps = 0; const t0 = performance.now();
  try {
    for (; steps < (o.seconds ?? 60) / DT; steps++) {
      g.step(); o.every?.(g, bot);
      if ((fault = broken(g))) break;
      if (o.until ? o.until(g) : bot.done) break;
    }
  } catch (e) { fault = `bot: ${(e as Error).message}`; }
  return { g, bot, fault, seconds: steps * DT, msPerStep: (performance.now() - t0) / Math.max(1, steps) };
}
