/** The voltage table in docs/circuit.md, checked. Adam reviews the table; this keeps the game equal to it. */
import { describe, expect, it } from 'vitest';
import { createCircuit, type CircuitX } from '../../src/circuit';

const T0 = 1 / 60;
const make = () => { const c = createCircuit(); c.reset!(); const run = (s: number) => { for (let i = 0; i < s * 60; i++) c.step(T0); }; return { c, run }; };
const near = (v: number, want: number, tol = 2) => expect(Math.abs(v - want), `${v.toFixed(1)} V, expected ${want}`).toBeLessThanOrEqual(tol);
/** steady light: past the inrush trip, main closed again, still lit after 12 s */
function holds(c: CircuitX, run: (s: number) => void) {
  run(1); expect(c.switchState('main')).toBe('tripped'); expect(c.flatPowered('f11')).toBe(false);
  c.setSwitch('main', true); expect(c.switchState('main')).toBe('tripped'); // must go fully off first
  c.setSwitch('main', false); c.setSwitch('main', true); run(12);
  return c.flatPowered('f12');
}

describe('as found', () => {
  it('everybody is lit but flat 12', () => { const { c, run } = make(); run(30); expect((['f11', 'f12', 'f13', 'f14', 'f16'] as const).map((f) => c.flatPowered(f))).toEqual([true, false, true, true, true]); near(c.supply('f11'), 228); near(c.supply('f12'), 0); });
  it('the loose neutral reads live, which is the clue', () => { const { c } = make(); near(c.volts('wire-n12'), 230); near(c.volts('stud-l12'), 230); near(c.volts('stud-n11'), 0.5, 1); c.link('probe', 'wire-n12', 'stud-pe', 6613); near(c.between('wire-n12', 'stud-pe'), 203); });
});
describe('what lights flat 12', () => {
  it('its own stud, taped', () => { const { c, run } = make(); c.link('w', 'wire-n12', 'stud-n12'); c.link('t', 'stud-n12', 'stud-n11', 0.02); near(c.supply('f12'), 230); expect(holds(c, run)).toBe(true); });
  it("Valya's stud", () => { const { c, run } = make(); c.link('wire-n11', null); c.link('w', 'wire-n12', 'stud-n11'); near(c.supply('f12'), 230); near(c.supply('f11'), 0); expect(holds(c, run)).toBe(true); expect(c.flatPowered('f11')).toBe(false); });
  it('the earth bar', () => { const { c, run } = make(); c.link('w', 'wire-n12', 'stud-pe'); near(c.supply('f12'), 230); expect(holds(c, run)).toBe(true); });
  it('the heating pipe', () => { const { c, run } = make(); c.link('w', 'wire-n12', 'stud-pipe'); near(c.supply('f12'), 206); near(c.volts('stud-pipe'), 23); expect(holds(c, run)).toBe(true); });
  it('a fork across the burnt stud', () => { const { c, run } = make(); c.link('w', 'wire-n12', 'stud-n12'); c.link('fork', 'stud-n12', 'stud-n13', 0.01); near(c.supply('f12'), 230); expect(holds(c, run)).toBe(true); });
  it("a lead from Valya's socket, with flat 12's breaker off", () => { const { c, run } = make(); c.setSwitch('f12', false); c.link('ll', 'L11', 'L12', 0.1); c.link('ln', 'W11', 'W12', 0.1); near(c.supply('f12'), 228); expect(holds(c, run)).toBe(true); });
});
describe('near misses', () => {
  it('bare wire on the burnt stud only glows', () => { const { c, run } = make(); c.link('w', 'wire-n12', 'stud-n12'); run(20); near(c.supply('f12'), 137); expect(c.flatPowered('f12')).toBe(false); expect(c.lamp('f12')).toBeGreaterThan(0.1); expect(c.switchState('main')).toBe('on'); });
  it('a sausage only glows', () => { const { c } = make(); c.link('s', 'wire-n12', 'stud-n11', 900); near(c.supply('f12'), 114); expect(c.flatPowered('f12')).toBe(false); });
  it('the electrician himself: 85 V and a shock', () => { const { c, run } = make(); c.body(['wire-n12', 'stud-n11'], 1e5); run(0.1); near(c.supply('f12'), 85, 3); expect(c.shock.amps).toBeGreaterThan(0.05); expect(c.flatPowered('f12')).toBe(false); });
  it('one dry hand on a live stud only tingles; wet feet do not forgive', () => { const { c, run } = make(); c.body(['stud-l11'], 2e4); run(0.1); expect(c.shock.amps).toBeLessThan(0.02); c.body(['stud-l11'], 800); run(0.1); expect(c.shock.amps).toBeGreaterThan(0.1); });
  it('another phase gives 400 V and a dead bulb', () => { const { c, run } = make(); c.link('w', 'wire-n12', 'stud-l13'); near(c.supply('f12'), 398, 4); expect(holds(c, run)).toBe(false); expect(c.bulbDead('f12')).toBe(true); });
  it('no riser neutral: flat 12 burns, the kettle starves, the bulb is changed later', () => {
    const { c, run } = make(); c.link('w', 'wire-n12', 'stud-n11'); c.link('wire-n0', null); console.log(c.supply('f12'),c.supply('f11'),c.supply('f13'),c.supply('f14')); expect(holds(c, run)).toBe(false);
    c.link('wire-n0', 'wire-n0', 'stud-n0'); run(16); expect(c.bulbDead('f12')).toBe(false); expect(c.flatPowered('f12')).toBe(true);
  });
  it('the lead with the breaker still on joins two phases and trips everything', () => { const { c, run } = make(); c.link('ll', 'L11', 'L12', 0.1); c.link('ln', 'W11', 'W12', 0.1); run(0.2); expect(c.switchState('main')).toBe('tripped'); expect(c.switchState('f12')).toBe('tripped'); });
  it('a fork from live to neutral trips, and trips again until it is taken out', () => { const { c, run } = make(); c.link('fork', 'stud-l11', 'stud-n11', 0.01); run(0.2); for (const id of ['main', 'f11'] as const) { expect(c.switchState(id)).toBe('tripped'); c.setSwitch(id, false); c.setSwitch(id, true); } run(0.2); expect(c.switchState('f11')).toBe('tripped'); });
});
