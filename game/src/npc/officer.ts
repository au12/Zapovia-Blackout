/** The officer: climbs the stairs, follows at a walk, takes hold. Three seconds in his grip end the job (rules module). */
import type { Vec3 } from '../contract';
import { STAIRS } from '../layout';
import type { HeroX } from '../hero';
import { STAIR_FOOT } from './nav';
import type { Town } from './town';
import { flat } from './types';

export const OFFICER = { delay: 12, speed: 0.7, reach: 0.95, windup: 1.1, slip: 1.03, pull: 48, rest: 4, notesEvery: 9, notes: 2.4, leaveAt: 48, grace: 2 };
export class Officer {
  state: 'away' | 'coming' | 'climb' | 'chase' | 'reach' | 'hold' | 'rest' | 'notes' | 'wait' | 'warn' | 'listen' | 'leave' = 'away'; private heard = -99; private grabs = 0; private steps = 0;
  /** every step he takes in the grip loosens it: walking on always gets him out in time */
  stepped(): void { if (this.state === 'hold' && this.t - this.keyT < 0.9) this.steps++; }
  private keyT = -9;
  t = 0; private walked = 0; private path: Vec3[] | null = null; private pathT = 0; private upFor = 9; private slipT = 0;
  constructor(private readonly w: Town) {}
  reset(): void { this.state = 'away'; this.t = this.walked = this.slipT = 0; this.path = null; this.upFor = 9; this.heard = -99; this.grabs = 0; }
  start(): Vec3 { return this.w.c.world.spawnPoints.officer ?? [STAIRS.x, 0, STAIRS.z + STAIR_FOOT - 0.3]; }
  private set(s: Officer['state']): void { if (s !== 'hold') this.w.officer.gestures.hold = {}; this.state = s; this.t = 0; }
  private say(s: string, anger = 0.4, every = 0): void { this.w.bark('officer', s, anger, every); }
  private walk(to: Vec3, near: number, dt: number, speed = OFFICER.speed): boolean {
    const w = this.w, b = w.officer; if (b.far(to) < near) { b.stand(b.yaw(to)); return true; }
    if ((this.pathT -= dt) <= 0 || !this.path) { this.path = w.nav.path(b.pos, to, [w.c.hero.pelvis(), ...w.minds.map((m) => m.body.pos)]); this.pathT = 0.5; }
    while (this.path && this.path.length > 1 && b.far(this.path[0]!) < 0.2) this.path.shift();
    const p = this.path?.[0]; if (p) b.move(speed, b.yaw(p)); else b.stand(); return false;
  }
  letGo(shaken: boolean): void {
    if (this.state !== 'hold') return;
    this.w.c.bus.emit('police', { state: 'released' }); if (shaken) this.say('shaken', 0.6);
    this.set('rest'); this.upFor = 0;
  }
  step(dt: number): void {
    const w = this.w, c = w.c, b = w.officer, hero = c.hero as HeroX, O = OFFICER;
    if (this.state === 'away') return;
    this.t += dt;
    if (this.state === 'coming') {
      if (this.t < O.delay) return;
      const s = this.start(), hit = w.sim.raycast([s[0], s[1] + 1.6, s[2]], [0, -1, 0], 5, ['hero']);
      b.reset([s[0], hit ? hit.point[1] : s[1], s[2]], Math.PI); w.officerHere = true; this.set('climb'); return;
    }
    this.upFor = hero.fallen ? 0 : this.upFor + dt;
    const p = hero.pelvis(), d = flat(p, b.pos), valya = w.mind('valya')!; b.gestures.gaze = this.state === 'leave' ? null : this.state === 'notes' ? [b.pos[0] + Math.sin(b.heading) * 0.4, 1.0, b.pos[2] + Math.cos(b.heading) * 0.4] : this.state === 'listen' ? valya.body.head : hero.head();
    if (!b.steady) { b.gestures.hold = {}; if (this.state === 'hold') this.letGo(true); if (this.state !== 'climb' && this.state !== 'leave') this.set('rest'); return; }
    if (w.police === 'here' && w.points < O.leaveAt && this.state !== 'hold' && this.state !== 'leave') { this.say('leave', 0); w.tell('officer', 'leave'); this.set('leave'); this.path = null; }
    switch (this.state) {
      case 'climb':
        b.gesture('none'); if (b.pos[2] > STAIRS.z - 0.5) { b.move(O.speed, b.yaw([STAIRS.x, 0, STAIRS.z - 0.9])); if (this.t < 25) return; }
        w.police = 'here'; c.bus.emit('police', { state: 'arrived' }); this.say('arrive', 0.5); w.tell('officer', 'arrive', 'hero'); this.set('warn'); break;
      case 'warn': // he takes in the scene, adjusts his belt, points: time enough to get moving
        b.stand(b.yaw(p)); b.gesture(this.t < 1.8 ? 'hips' : 'point'); if (this.t > 2) this.say('order', 0.4, 5); if (this.t > 3.8 + 1.5 * w.director.mercy) this.set('chase'); break;
      case 'chase':
        b.gesture('none'); this.walked += dt; this.say('order', 0.4, 5);
        if (valya.task?.id === 'shield' && b.far(valya.body.pos) < 1.5 && w.t - this.heard > 25) { this.heard = w.t; this.set('listen'); break; } // she buys him a few seconds
        if (hero.fallen) { if (this.walk(p, 1.15, dt)) this.set('wait'); break; }
        if (this.walked > O.notesEvery && d > 1.3) { this.walked = 0; this.say('notes', 0); w.tell('officer', 'notes'); this.set('notes'); break; }
        if (this.walk(p, O.reach - 0.05, dt) && this.upFor > O.grace) { this.say('reach', 0.7); w.tell('officer', 'reach', 'hero'); this.set('reach'); }
        break;
      case 'listen': b.stand(b.yaw(valya.body.pos)); b.gesture('behind'); if (this.t > 4.5) this.set('chase'); break;
      case 'notes': b.stand(b.yaw(p)); b.gesture('write'); if (this.t > O.notes * (1 + w.director.mercy)) this.set('chase'); break;
      case 'wait': b.stand(b.yaw(p)); b.gesture('write'); this.say('getup', 0.2, 4); if (!hero.fallen && this.upFor > O.grace) this.set('chase'); break;
      case 'reach':
        b.stand(b.yaw(p)); b.gesture('reach'); if (hero.fallen) { this.set('wait'); break; } if (d > O.reach + 0.3) { this.set('chase'); break; }
        if (this.t > O.windup * (this.grabs ? 1 : 1.45) * (1 + 0.5 * w.director.mercy) && d < O.reach + 0.12) { this.set('hold'); this.grabs++; this.steps = 0; this.slipT = 0; this.say('hold', 0.8); w.tell('officer', 'hold', 'hero'); c.bus.emit('police', { state: 'holding' }); }
        break;
      case 'hold': {
        if (this.t < dt * 1.5) this.keyT = -9; if (c.input.legL || c.input.legR) this.keyT = this.t;
        if (d > 0.86 && this.t < 0.45) b.move(0.4, b.yaw(p)); else b.stand(b.yaw(p)); // he leans in; only walking on gets away
        b.gesture('reach'); { const c0 = hero.chest().pos, q: Vec3 = [c0[0] - Math.sin(b.heading) * 0.19, c0[1], c0[2] - Math.cos(b.heading) * 0.19], h = b.gestures.hold, sx = Math.cos(b.heading) * 0.13, sz = -Math.sin(b.heading) * 0.13; if (d < 1.05) { h.l = [q[0] + sx, q[1] + 0.12, q[2] + sz]; h.r = [q[0] - sx, q[1] + 0.12, q[2] - sz]; } else b.gestures.hold = {}; }
        if (hero.fallen) { this.letGo(false); this.set('wait'); break; } // slid out of his jacket
        this.slipT = this.t > 0.5 && d > O.slip ? this.slipT + dt : 0; if (this.slipT > 0.1 || (this.t > 0.8 && this.steps >= (this.grabs > 1 ? 3 : 2))) { this.letGo(true); break; }
        const f = Math.min(O.pull * (this.grabs > 1 ? 1 : 0.4) * Math.min(1, 0.45 + this.t * 0.25), Math.max(0, (d - 0.72) * 260)), k = f / (d || 1); hero.pull([(b.pos[0] - p[0]) * k, 0, (b.pos[2] - p[2]) * k]); break;
      }
      case 'rest': b.stand(b.yaw(p)); b.gesture('hips'); if (this.t > O.rest) this.set('chase'); break;
      case 'leave': {
        b.gesture('none'); const e = this.start(); if (b.pos[2] < STAIRS.z - 0.3 ? (this.walk([STAIRS.x, 0, STAIRS.z - 0.55], 0.25, dt) ? (b.move(O.speed, 0), false) : false) : (b.move(O.speed, b.yaw(e)), b.far(e) < 0.4 || this.t > 30)) w.farewell();
        break;
      }
    }
  }
}
