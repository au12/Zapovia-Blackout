/** The first minute: watches what the player does and says one short thing about it. See LICENSE-ASSETS.md for the wording. */
import type { Ctx, Side } from '../contract';
import type { HeroX } from '../hero';
import { cap } from './art';
export interface Coach { step(side: Side): void; grab(): void; drop(): void; fixed(dt: number): void; reset(old: boolean): void; /** html, or '' when there is nothing to say */ readonly say: string; /** which lesson, for the look */ readonly done: boolean }
export function createCoach(c: () => Ctx): Coach {
  let at = 0, steps = 0, last: Side | null = null, same = false, held = 0, flash = 0, praise = '', idle = 0, old = false, view = -1, legs = false;
  const next = (s: string) => { at++; praise = s; flash = 2.2; idle = 0; };
  return {
    step(side) { idle = 0; same = side === last; last = side; if (++steps >= 5 && at === 0) next('That is walking. Do not tell him.'); },
    grab() { idle = 0; if (at <= 1) { at = 1; next('He has it. It was his idea.'); } },
    drop() { if (at === 2) next('Good. Now you know everything he knows.'); },
    fixed(dt) { const i = c().input; const on = i.legL || i.legR; held = on ? held + dt : 0; legs = i.legL && i.legR; flash -= dt; idle += dt; if (view >= 0) view += dt; if (c().state.camera === 'bodycam') view = 99; },
    reset(o) { at = steps = held = idle = 0; flash = 0; last = null; same = false; old = o; view = -1; legs = false; },
    get done() { return flash > 0; },
    get say() {
      const x = c(), hero = x.hero as HeroX, h = hero.held('L') ? 'L' : hero.held('R') ? 'R' : null, sip = h && /bottle|glass|tea/.test(hero.held(h)!);
      if (flash > 0) return `<b>${praise}</b>`;
      if (hero.fallen) return '';
      if (at === 0) {
        if (old && idle < 7) return ''; // he has worked here before
        if (legs) return `${cap('A')}${cap('D')}<b>One at a time. He is not a bird.</b>`;
        if (held > 0.85) return `${cap(x.input.legL ? 'A' : 'D')}<b>And down.</b>`;
        if (same) return `${cap(last === 'L' ? 'D' : 'A')}<b>Now the other one.</b>`;
        if (steps > 0) return `${cap(last === 'L' ? 'D' : 'A')}<b>${steps > 2 ? 'Keep going.' : 'Now this one.'}</b>`;
        return `${cap('A')}${cap('D')}<b>Hold one, let go. Then the other.</b>`;
      }
      if (at === 1) {
        if (hero.latched?.('L') || hero.latched?.('R')) return '<b>Wait. He is concentrating.</b>';
        const v = hero.hover?.(); if (v) return `${cap('Q')}${cap('E')}<b>Tap one. That hand takes it.</b>`;
        return idle > 3 ? '<b>Point at something you want.</b><small>He turns that way when he walks.</small>' : '';
      }
      if (sip && x.state.measures === 0) return '<b>Point at his face to drink.</b><small>Regulation 40. One measure per 100 volts.</small>';
      if (at === 2 && h && idle > 5) return `${cap(h === 'L' ? 'Q' : 'E')}<b>Tap again to let go.</b>`;
      if (view < 0 && x.hero.pelvis()[2] < -1.1 && x.state.time > 60) view = 0;
      return view >= 0 && view < 9 ? `${cap('V')}<b>Bodycam, for close work.</b>` : '';
    },
  };
}
