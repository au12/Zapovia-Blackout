/** The steps of level 1. Never a script to obey: each frame the first step the world has not made unnecessary is the one shown, so no order of doing things is a dead end. */
import type { Ctx } from '../contract';
import type { CircuitX } from '../circuit';
import type { WorldX } from '../world';
import { job, type Job } from './job';

type Beat = Pick<Job, 'id' | 'act' | 'title' | 'tip' | 'target'> & { plain: string };
const beat = (act: Job['act'], id: string, title: string, tip: string, target: string | null, plain: string): Beat => ({ act, id, title, tip, target, plain });
export class Beats {
  rang = false; refused = false; measured = false; lit = false; diagnosed = false; livePart = false; /** Tikhon has come out to look */ thanking = false;
  private last = ''; private stall = 0; private falls: number[] = []; private worst = 0;
  constructor(private readonly c: Ctx) {}
  reset(): void { this.rang = this.refused = this.measured = this.lit = this.diagnosed = this.livePart = this.thanking = false; this.last = ''; this.stall = this.worst = 0; this.falls = []; Object.assign(job(this.c), this.now(10), { stall: 0, highlight: null, plain: null, mercy: 0 }); }
  /** something went right */
  moved(): void { this.stall = 0; }
  fell(): void { this.falls.push(this.c.state.time); if (this.falls.length > 8) this.falls.shift(); }

  now(left: number): Beat {
    const { c } = this, m = c.state.measures, w = c.world as WorldX, x = c.circuit as CircuitX, p = w.panel, fuse = w.fuse, items = w.interactables, held = (id: string) => c.hero.held('L') === id || c.hero.held('R') === id;
    if (!p) return c.circuit.flatPowered('f12') ? beat(5, 'hold', 'Keep flat 12 lit', '', null, '') : beat(1, 'bell', "Ring flat 12's bell", '', 'bell-f12', ''); // a stand-in world
    if (fuse && c.circuit.flatPowered('f12')) {
      if (!fuse.good && !p.plugIn('socket-f12')) return beat(5, 'lit', 'Flat 12 has light', 'Stand back. Admire.', null, 'Nothing to do for a moment. Enjoy it.');
      if (this.thanking) return beat(5, 'hold', 'Keep it lit while he looks', 'Watch the breakers. Trust nobody.', 'breaker-f12', 'Stay near the cabinet and face whoever walks up to it.');
      return beat(5, 'thanks', "Ring flat 12's bell", 'He should see this himself.', 'bell-f12', 'Walk to the right-hand door in the back wall and press the white button beside it.');
    }
    if (c.circuit.flatPowered('f12')) return beat(5, 'hold', `Keep flat 12 lit: ${Math.max(0, Math.ceil(left))} s`, 'Watch the breakers. Trust nobody.', 'breaker-f12', 'Stay in front of the cabinet and face it. Tikhon will try to switch flat 12 off.');
    const measure = (act: Job['act'], n: number, what: string): Beat => {
      const has = held('bottle') || held('glass');
      return beat(act, `measure${n}`, `${n} ${n === 1 ? 'measure' : 'measures'} for ${what}`, has ? 'Regulation 40. Lift it to his face.' : 'Regulation 40. The bottle is on the east table.', has ? null : 'bottle', has ? 'Point at his face and reach with the hand that holds it. Lower it, then again.' : 'Walk to the table on the right and reach for the bottle.');
    };
    if (!items.has('cover-flats') && !p.covers[0]?.open) {
      if (m < 1) {
        if (!this.rang && !w.signUp && !this.refused) return beat(1, 'bell', "Ring flat 12's bell", 'North wall, the door on the right.', 'bell-f12', 'Walk to the right-hand door in the back wall. Point at the white button beside it and reach.');
        if (!w.signUp && !this.refused) return held('sign') ? beat(1, 'hang', 'Hang the sign on its hook', 'Left of the cabinet.', 'hook', 'Carry it to the hook in the back wall, left of the gray cabinet. Hold it there.') : beat(1, 'sign', 'Fetch the MEN AT WORK sign', 'West table. A professional announces himself.', 'sign', 'Walk to the table on the left and reach for the yellow sign.');
        if (!this.refused) return beat(1, 'look', 'Look inside the cabinet', 'Take its handle.', 'door-handle', 'The gray cabinet in the middle of the back wall. Reach for the handle.');
        return measure(2, 1, '110 volts');
      }
      return beat(2, 'door', 'Open the cabinet', 'Now it is allowed.', 'door-handle', 'Reach for the handle of the gray cabinet.');
    }
    const flats = p.covers[1]?.open, main = p.covers[2]?.open, sw = x.switchState('main');
    if (sw !== 'on') {
      if (!main) return m < 4 ? measure(4, 4, 'the main, 400 volts') : beat(4, 'cover-main', 'Open the main cover', 'Right side. Everybody is waiting, in the dark.', 'cover-main', 'The narrow cover on the right half of the cabinet. Reach for it.');
      return beat(4, 'main', sw === 'tripped' ? 'Reset the main: all the way down' : 'Now push the main up', sw === 'tripped' ? 'A tripped switch must go down first.' : 'Everybody is holding a candle.', 'lever-main', sw === 'tripped' ? 'Take the red lever and pull it down until it clicks.' : 'Take the red lever and push it up.');
    }
    if (!flats) return m < 2 ? measure(2, 2, 'the flats, 230 volts') : beat(2, 'flats', 'Open the flats cover', 'The wide one, left.', 'cover-flats', 'Reach for the wide cover inside the cabinet.');
    const wire = p.ends.get('wire-n12'), lead = p.plugIn('socket-f12'), at = wire?.clamped ? wire.at : null, b = x.switchState('f12');
    if (x.bulbDead('f12')) return beat(3, 'bulb', 'Too many volts: the bulb died', 'Take the wire off. Tikhon has another bulb.', 'wire-n12', 'Pull the blue wire away from the live stud, then wait for Tikhon to change his bulb.');
    if (at?.startsWith('stud-l')) return beat(3, 'wrong', 'That stud is live', 'Two lives do not make a neutral.', 'wire-n12', 'Pull the blue wire off and try a stud in the lower row.');
    if (b !== 'on' && !lead) return beat(this.lit ? 5 : 3, 'breaker', "Flat 12's breaker is down", b === 'tripped' ? 'Down first, then up.' : 'Push it up. Somebody helped.', 'breaker-f12', 'The middle small lever in the top row. Take it and push it up.');
    if (main && p.ends.get('wire-n0') && !p.ends.get('wire-n0')!.at) return beat(3, 'riser', 'Put the main neutral back', 'The lamps are getting ideas.', held('wire-n0') ? 'stud-n0' : 'wire-n0', 'The dark blue wire, bottom right. Take it and hold it on the stud above it.');
    if (fuse?.blown && !fuse.good && !lead) {
      const got = ['fuse-lent', 'fuse-spare', 'fork', 'sausage'].find(held), there = ['fuse-lent', 'fuse-spare'].find((i) => items.has(i));
      if (fuse.inside === 'sausage') return beat(5, 'fuse', 'A sausage is not a fuse', 'It is, however, cooking.', 'fuse-holder', 'Take it out again and look for something made of metal.');
      return got ? beat(5, 'fuse', "Put it into flat 12's fuse holder", 'Under the burnt stud.', 'fuse-holder', 'Hold it on the white holder in the cabinet, left half, below the studs.')
        : beat(5, 'fuse', 'The fuse blew. Find another', 'A spare, a neighbor, or something metal.', there ?? 'fuse-spare', 'There is a spare on the left table. Or ring flat 11 or 13 and ask. Or use the fork.');
    }
    if (at === 'stud-n12' && !p.taped.has('stud-n12')) return beat(3, 'burnt', 'It glows. It does not shine', held('tape') ? 'Hold the tape on that stud.' : 'That stud is burnt. Tape, or a better stud.', held('tape') ? 'stud-n12' : 'tape', held('tape') ? 'Hold the tape against the wire for two seconds.' : 'Tape is on the left table. Or pull the wire off and put it on the green earth stud.');
    if (!at && !this.diagnosed && !held('wire-n12') && !this.lit && !lead) {
      if (!held('test-lamp')) return beat(2, 'lamp', 'Take the test lamp', 'On the shelf under the cabinet.', 'test-lamp', 'Reach for the yellow lamp on the little shelf below the cabinet.');
      return this.livePart ? beat(2, 'probe-wire', 'Now touch the loose blue wire', 'If it lights, it is missing its other half.', 'wire-n12', 'Hold the test lamp against the end of the blue wire that hangs free.') : beat(2, 'probe-live', 'Touch the middle copper stud', 'Upper row. Does power arrive?', 'stud-l12', 'Hold the test lamp against the middle stud of the upper row.');
    }
    if (at && !held('wire-n12')) return beat(3, 'other', 'Wire on, light still off', 'Try another stud.', 'wire-n12', 'Pull the blue wire off and hold it on the green earth stud, bottom left.');
    return beat(3, 'repair', this.lit ? 'Flat 12 came loose again' : 'Find the blue wire a home', held('wire-n12') ? 'Hold it on a stud. Any good ground.' : 'The loose one, in the middle.', held('wire-n12') ? 'stud-pe' : 'wire-n12', held('wire-n12') ? 'Hold it on the green earth stud, bottom left, until it clamps.' : 'Reach for the loose blue wire. Then hold it on the green earth stud, bottom left.');
  }
  step(left: number, dt: number): void {
    const w = this.c.world as WorldX, p = w.panel, j = job(this.c), b = this.now(left);
    if (p && w.testLamp > 0.5) { if (p.probe === 'stud-l12') { if (!this.livePart) this.c.bus.emit('prop:use', { id: 'found-live', by: 'hero' }); this.livePart = true; } else if (p.probe === 'wire-n12' && !this.diagnosed) { this.diagnosed = true; this.c.bus.emit('prop:use', { id: 'found-fault', by: 'hero' }); } }
    if (p?.ends.get('wire-n12')?.clamped) this.diagnosed = true;
    const key = b.id; this.stall = key === this.last && b.id !== 'hold' ? this.stall + dt : 0; this.last = key; this.worst = Math.max(this.worst, this.stall);
    const t = this.c.state.time, bad = this.falls.filter((f) => t - f < 120).length;
    const mercy = this.worst > 240 || bad >= 6 ? 2 : this.worst > 120 || bad >= 3 ? 1 : 0;
    Object.assign(j, b, { stall: this.stall, highlight: this.stall > 60 ? b.target : null, plain: this.stall > 90 ? b.plain : null, mercy: Math.max(j.mercy, mercy) });
  }
}
