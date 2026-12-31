/** A 120 Hz and a 144 Hz screen over the real game: the camera must move by even amounts from picture to picture. */
import { afterAll, describe, expect, it } from 'vitest';
import type { Vec3 } from '../../src/contract';
import { activeMode, cameraPose } from '../../src/core/lens';
import { createGame } from '../../src/core/game';
import { createStepper } from '../../src/core/loop';
import { blankInput } from '../../src/input';
import { CameraBlend, PointBlend } from '../../src/render/blend';

const src = blankInput(), g = await createGame({ headless: true, seed: 1, input: src }), c = g.ctx; afterAll(() => g.dispose());
const sub = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** walk west across the landing while looking about; returns the camera's travel and turn in every picture */
function film(hz: number, blended: boolean, view: 'third' | 'bodycam') {
  g.actions.restart(); c.state.camera = view; const lens = new CameraBlend(); let n = 0; const out: { move: number; turn: number }[] = [];
  const s = createStepper(() => { const k = Math.floor(n / 27) % 2; src.legL = k === 0 && n % 27 < 18; src.legR = k === 1 && n % 27 < 18; src.aim[0] = -0.55 + 0.2 * Math.sin(n / 40); src.aim[1] = 0.1 * Math.sin(n / 55); g.step(); n++; lens.step(cameraPose(c), activeMode(c)); });
  let old = cameraPose(c); for (let i = 0; i < hz * 6; i++) { const alpha = s.advance(1 / hz), live = cameraPose(c), p = blended ? lens.at(alpha, live, activeMode(c)) : live; if (i > hz) out.push({ move: sub(p.pos, old.pos), turn: sub(p.forward, old.forward) }); old = p; }
  return out;
}
/** how much one picture's movement differs from the next one's, as a share of the average movement */
const uneven = (l: number[]) => { let d = 0, s = 0; for (let i = 1; i < l.length; i++) { d += Math.abs(l[i]! - l[i - 1]!); s += l[i]!; } return d / s; };

describe('camera between steps', () => {
  for (const view of ['third', 'bodycam'] as const) for (const hz of [120, 144]) it(`${view} moves evenly at ${hz} Hz`, () => {
    const raw = film(hz, false, view), smooth = film(hz, true, view), a = uneven(raw.map((x) => x.move)), b = uneven(smooth.map((x) => x.move)), t0 = uneven(raw.map((x) => x.turn)), t1 = uneven(smooth.map((x) => x.turn));
    console.log(`${view} ${hz} Hz: travel ${smooth.reduce((s, x) => s + x.move, 0).toFixed(2)} m, unevenness of move ${a.toFixed(2)} -> ${b.toFixed(3)}, of turn ${t0.toFixed(2)} -> ${t1.toFixed(3)}`);
    expect(smooth.reduce((s, x) => s + x.move, 0)).toBeGreaterThan(0.3); expect(a).toBeGreaterThan(0.6); expect(b).toBeLessThan(0.2); expect(t1).toBeLessThan(0.2);
  }, 120000);
  it('cuts are cuts: view change, phone cut and jumps are never blended', () => {
    const l = new CameraBlend(), p = (x: number) => ({ pos: [x, 1, 0] as Vec3, right: [1, 0, 0] as Vec3, up: [0, 1, 0] as Vec3, forward: [0, 0, -1] as Vec3, fov: 45, fisheye: 0 });
    l.step(p(0), 'third'); l.step(p(0.1), 'third'); expect(l.at(0.5, p(0.1), 'third').pos[0]).toBeCloseTo(0.05);
    expect(l.at(0.5, p(0.3), 'bodycam').pos[0]).toBe(0.3); l.step(p(0.3), 'bodycam'); expect(l.at(0.2, p(0.3), 'bodycam').pos[0]).toBe(0.3);
    l.step(p(1), 'bodycam'); expect(l.at(0.2, p(1), 'bodycam').pos[0]).toBe(1); expect(l.at(0.2, p(3), 'bodycam').pos[0]).toBe(3);
    const q = new PointBlend(); q.step('a', [0, 0, 0]); q.step('a', [0.2, 0, 0]); expect(q.at('a', 0.5, [0.2, 0, 0])[0]).toBeCloseTo(0.1); q.step('a', [2, 0, 0]); expect(q.at('a', 0.5, [2, 0, 0])[0]).toBe(2); expect(q.at('b', 0.5, [7, 0, 0])[0]).toBe(7);
  });
});
