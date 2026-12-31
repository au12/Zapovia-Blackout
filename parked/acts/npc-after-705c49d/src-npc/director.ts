/**
 * Pacing. The landing starts calm, one thing happens at a time, and after a big moment there is a rest.
 * Tasks ask `mayTalkToHim` / `mayCrisis` before they start; `end` starts the rest that follows.
 */
import { job } from '../rules/job';
import type { Neighbor } from './types';
import type { Town } from './town';

export const PACE = { calm: 60, afterTalk: 11, afterCrisis: 22 };
export class Director {
  /** who has his attention */
  lead: Neighbor | null = null;
  /** the one big thing going on: 'sneak', 'shove', 'call', 'officer', 'blackout' */
  crisis: { id: string; since: number } | null = null;
  quietUntil = 0; private provokedAt = -99; private asked = 0; private stumbles: number[] = [];
  /** when each phase began, for the log */ history: { t: number; phase: string }[] = [];
  constructor(private readonly w: Town) {}
  reset(): void { this.lead = this.crisis = null; this.quietUntil = this.asked = 0; this.provokedAt = -99; this.stumbles = []; this.history = []; this.scene = null; }

  /** 0..1: how badly it is going for him; the neighbors go easy on him */
  get mercy(): number { const n = this.stumbles.filter((t) => this.w.t - t < 75).length; return Math.max(this.asked, job(this.w.c).mercy / 2, Math.min(1, Math.max(0, n - 1) / 4)); }
  ask(level: number): void { this.asked = Math.max(0, Math.min(1, level)); }
  stumble(): void { this.stumbles.push(this.w.t); if (this.stumbles.length > 12) this.stumbles.shift(); }
  provoke(): void { this.provokedAt = this.w.t; }
  get provoked(): boolean { return this.w.t - this.provokedAt < 25; }

  get phase(): 'calm' | 'build' | 'crisis' | 'quiet' {
    if (this.crisis || this.w.police !== 'none') return 'crisis';
    if (this.w.t < this.quietUntil) return 'quiet';
    return this.w.c.state.stage === 0 && this.w.t < PACE.calm && !this.provoked ? 'calm' : 'build';
  }
  /** 0..1 for music and light */
  get tension(): number { const p = this.phase; return Math.min(1, (p === 'crisis' ? 0.65 : p === 'build' ? 0.3 : 0.08) + this.w.level * 0.07); }

  /** how many may stand about on the landing */
  get places(): number { const p = this.phase; return p === 'crisis' ? 3 : p === 'calm' ? 1 : 2; }
  /** two of them want a scene: is there room for both on top of whoever is out already? */
  roomFor(...ids: Neighbor[]): boolean { const ok = this.fits(ids); if (!ok) this.scene = { ids, until: this.w.t + 6 }; return ok; }
  /** a scene is waiting for room: whoever is not in it finds something to do at home */ private scene: { ids: Neighbor[]; until: number } | null = null;
  fits(ids: Neighbor[]): boolean { return this.w.minds.filter((m) => !ids.includes(m.id) && this.w.isOut(m)).length + ids.length <= Math.max(2, this.places); }
  mayStandAbout(id: Neighbor): boolean { return this.w.minds.filter((m) => m.id !== id && this.w.isOut(m)).length < this.places; }
  /** too many out: whoever has been out longest has had her fill */
  overstayed(id: Neighbor): boolean { if (this.scene && this.w.t < this.scene.until && !this.scene.ids.includes(id) && this.places < 3) return true; const me = this.w.mind(id)!; return this.w.minds.filter((m) => m !== me && this.w.isOut(m) && (m.outAt > me.outAt || (m.outAt === me.outAt && m.id > id))).length >= this.places; }
  mayTalkToHim(id: Neighbor): boolean { const p = this.phase; return (this.lead === null || this.lead === id) && (p === 'build' || (p === 'calm' && this.provoked)) && !this.w.officerHere; }
  mayCrisis(): boolean { return this.phase === 'build' && this.lead === null && this.mercy < 0.7; }

  begin(id: Neighbor): void { this.lead = id; }
  beginCrisis(id: string): void { this.crisis = { id, since: this.w.t }; }
  end(id: Neighbor): void { if (this.lead !== id) return; this.lead = null; this.rest(PACE.afterTalk); }
  endCrisis(id: string): void { if (this.crisis?.id !== id) return; this.crisis = null; this.rest(PACE.afterCrisis); }
  /** angry people wait less, a struggling player gets longer */
  rest(sec: number): void { this.quietUntil = Math.max(this.quietUntil, this.w.t + sec * (1.2 - this.w.level * 0.12) * (1 + this.mercy)); }

  step(): void {
    const w = this.w, dark = w.dark.size > 1;
    if (dark && !this.crisis && w.t - w.darkAt < 0.5) this.beginCrisis('blackout');
    if (this.crisis?.id === 'blackout' && (!dark || w.t - this.crisis.since > 24)) this.endCrisis('blackout');
    const p = this.phase; if (this.history.at(-1)?.phase !== p) this.history.push({ t: w.t, phase: p });
  }
}
