/**
 * A simulated person at the keyboard. He goes through the real input code (keys, pointer, sticking cursor), sees the screen
 * late, aims with a shaking hand, mistimes his keys, and on a trackpad cannot move the pointer while a key is down.
 */
import type { Ctx, Input, Module, Side, Stage, Vec3 } from '../../src/contract';
import { createGame, type Game } from '../../src/core/game';
import { project } from '../../src/core/lens';
import { createRng } from '../../src/core/rng';
import type { HeroX } from '../../src/hero';
import { InputState } from '../../src/input';
import { Cursor } from '../../src/input/cursor';

export type Skill = 'clumsy' | 'average' | 'good';
export type Device = 'trackpad' | 'mouse' | 'keys';
interface Traits { late: number; noise: number; /** key-down time and its spread, s */ hold: [number, number]; /** pause before the other key; below 0 they overlap */ gap: [number, number]; /** chance of a wrong or double press per step */ slip: number; /** pointer speed, screen half-widths a second */ speed: number }
export const SKILL: Record<Skill, Traits> = {
  clumsy: { late: 0.32, noise: 0.05, hold: [0.32, 0.2], gap: [0.1, 0.22], slip: 0.12, speed: 1.6 },
  average: { late: 0.23, noise: 0.032, hold: [0.3, 0.12], gap: [0.08, 0.13], slip: 0.05, speed: 2.4 },
  good: { late: 0.16, noise: 0.016, hold: [0.34, 0.06], gap: [0.14, 0.06], slip: 0.01, speed: 3.6 },
};
const DT = 1 / 60;
type Key = 'legL' | 'legR' | 'handL' | 'handR';

export class Player {
  readonly keys = new InputState(); readonly src: Input & Partial<Module>;
  g!: Game; c!: Ctx; h!: HeroX; t = 0; falls = 0;
  private r: () => number; private at: [number, number] = [0, 0]; private seen: { p: [number, number] | null }[] = []; private busyKey = 0; private err: [number, number] = [0, 0]; private down = new Set<Key>(); private goal: (() => Vec3 | null) | null = null; private goalId: string | null = null; private wrong = 0;
  constructor(readonly skill: Skill, readonly device: Device, seed: number) {
    this.r = createRng(seed * 7919 + 13);
    this.src = Object.assign(this.keys.out, { name: 'input', fixed: () => this.keys.step(1) });
  }
  /** he has worked out the stage 3 sway */ beat = true;
  get T() { return SKILL[this.skill]; }
  private n() { return (this.r() + this.r() + this.r() - 1.5) / 0.75; } // about -2..2, mostly within 1
  async open(g?: Game) {
    this.g = g ?? await createGame({ headless: true, seed: 1, input: this.src, stubs: process.env.NPC ? [] : ['npc'] }); this.c = this.g.ctx; this.h = this.c.hero as HeroX; this.keys.cursor = new Cursor(this.c);
    this.c.bus.on('hero:fall', () => this.falls++); return this;
  }
  /** a fresh start with a drunk stage, standing somewhere */
  begin(stage: Stage, at?: [number, number, number]) {
    this.keys.clear(); this.down.clear(); this.goal = null; this.seen = []; this.g.actions.start(); this.keys.cursor!.reset(); this.step(5);
    this.h.setStage(stage); (this.c.state as { stage: Stage }).stage = stage; this.falls = 0;
    if (at) this.h.body.reset([at[0], 0, at[1]], at[2]); this.step(30); this.falls = 0;
  }
  press(k: Key, on: boolean) { if (on) { this.down.add(k); this.keys.press(k); } else { this.down.delete(k); this.keys.release(k); } }
  /** where the eyes send the pointer */
  look(f: (() => Vec3 | null) | null, id: string | null = null) { this.goal = f; this.goalId = id; this.err = [this.n() * this.T.noise, this.n() * this.T.noise * 1.6]; }
  step(n = 1, each?: () => boolean | void): boolean {
    for (let i = 0; i < n; i++) {
      this.t += DT; this.busyKey = this.down.size ? 0.25 : this.busyKey - DT;
      const p = this.goal?.() ?? null; this.seen.push({ p: p ? project(this.c, p) : null }); if (this.seen.length > 40) this.seen.shift();
      if (this.device === 'keys') this.arrows(); else this.pointer();
      this.g.step(); if (each?.()) return true;
    }
    return false;
  }
  private pointer() {
    if (this.device === 'trackpad' && (this.busyKey > 0 || this.down.size)) return; // palm rejection
    const s = this.seen[Math.max(0, this.seen.length - 1 - Math.round(this.T.late * 60))]?.p; if (!s) return;
    const cur = this.c.input.aim, tx = s[0] + this.err[0], ty = s[1] + this.err[1], dx = tx - cur[0], dy = ty - cur[1], d = Math.hypot(dx, dy);
    // he reads the label at the cursor: the wrong name makes him aim again
    const on = this.h.hover()?.id ?? null; this.wrong = this.goalId && on && on !== this.goalId ? this.wrong + DT : 0;
    if (this.wrong > this.T.late + 0.15) { this.wrong = 0; this.err = [this.n() * this.T.noise * 0.6, this.n() * this.T.noise]; }
    if (d < (this.wrong ? 0.012 : 0.035)) return; // good enough: people stop moving
    if (this.r() < 0.04) this.err = [this.n() * this.T.noise, this.n() * this.T.noise * 1.6];
    const v = Math.min(d, this.T.speed * DT * Math.min(1, d * 3 + 0.15)); this.at = [Math.max(-1, Math.min(1, this.at[0] + dx / d * v)), Math.max(-1, Math.min(1, this.at[1] + dy / d * v))];
    this.keys.move(this.at[0], this.at[1]);
  }
  private nextArrow = 0;
  private arrows() {
    const s = this.seen[Math.max(0, this.seen.length - 1 - Math.round(this.T.late * 60))]?.p; if (!s || this.t < this.nextArrow || this.down.size) return;
    const cur = this.c.input.aim, dx = (s[0] - cur[0]) * 16 / 9, dy = s[1] - cur[1]; if (Math.hypot(dx, dy) < 0.09) return;
    const k = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'ArrowRight' : 'ArrowLeft') : dy > 0 ? 'ArrowUp' : 'ArrowDown'; this.keys.arrow(k, true); this.keys.arrow(k, false); this.nextArrow = this.t + this.T.late + 0.12;
  }
  /** seconds, with a person's spread */
  private about([m, sd]: [number, number], least: number) { return Math.max(least, m + this.n() * sd); }

  /** walk by alternating keys until `there`, as he would: aim first, then left, right, left */
  walk(to: () => Vec3, at: () => boolean, sec = 40, id: string | null = null): boolean {
    let been = false; const there = () => (been ||= at());
    this.look(to, id); this.step(Math.round((0.7 + this.T.late) * 60)); let left = true, until = this.t + sec;
    while (this.t < until) {
      if (this.h.fallen) { this.up(); continue; }
      const k: Key = left ? 'legL' : 'legR'; if (this.r() >= this.T.slip) left = !left; // now and then the same key twice
      let hold = this.about(this.T.hold, 0.05), gap = this.about(this.T.gap, -0.15);
      if (this.c.state.stage === 3 && this.beat) { hold = this.about([0.6, this.T.hold[1] / 2], 0.2); gap = this.about([0.95, this.T.gap[1] / 2], 0.3); const s = () => Math.sin((2 * Math.PI * this.c.state.time) / 4.8); this.step(260, () => (k === 'legL' ? s() > 0.15 : s() < -0.15)); } // he has learned the beat
      else if (this.c.state.stage === 2) gap = Math.max(0.12, gap + 0.12);
      this.press(k, true); const over = gap < 0 ? -gap : 0;
      if (this.step(Math.round((hold - over) * 60), there)) { this.press(k, false); break; }
      if (over) { const o: Key = left ? 'legL' : 'legR'; if (o !== k) { this.press(o, true); this.step(Math.round(over * 60)); this.press(k, false); this.step(Math.round(hold * 40)); this.press(o, false); left = o === 'legR'; this.step(Math.round(this.T.late * 30)); continue; } }
      this.press(k, false); if (this.step(Math.round(Math.max(0, gap) * 60), there)) break;
      if (this.device === 'mouse' || Math.abs(this.miss()) > 0.15) this.step(this.device === 'mouse' ? 1 : 30); // a trackpad player stops to aim again when he is far off
      if (there()) break;
    }
    for (const k of ['legL', 'legR'] as Key[]) this.press(k, false); this.step(Math.round((this.T.late + 0.2) * 60));
    return there();
  }
  private miss() { const p = this.goal?.(), q = p && project(this.c, p); return q ? Math.hypot(q[0] - this.c.input.aim[0], q[1] - this.c.input.aim[1]) : p ? 1 : 0; }
  up() { let s = false; for (let n = 0; n < 24 && this.h.fallen; n++, s = !s) { const k: Key = s ? 'legR' : 'legL'; this.press(k, true); this.step(8 + Math.round(this.r() * 8)); this.press(k, false); this.step(10 + Math.round(this.r() * 14)); } }
  /** press a hand key the way this device does */
  tap(s: Side) { const k: Key = s === 'L' ? 'handL' : 'handR'; this.press(k, true); this.step(Math.round((0.06 + this.r() * 0.12) * 60)); this.press(k, false); this.step(1); }
  /** point at a thing and tap: true if this one tap got it */
  take(id: string, s: Side, wait = 3.2): boolean {
    const it = () => this.c.world.interactables.get(id)?.gripPoint() ?? null; this.look(it, id); this.step(Math.round((0.55 + this.T.late + this.r() * 0.4) * 60));
    for (let i = 0; i < 90 && this.h.hover()?.id !== id; i++) this.step(1); // patience: a second and a half to get the right name
    let got = false; const off = this.c.bus.on('hero:grab', (e) => { if (e.id === id) got = true; });
    this.tap(s); this.step(Math.round(wait * 60), () => got); off(); this.step(Math.round(this.T.late * 60)); return got;
  }
}
