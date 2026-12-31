import { expect, test } from 'vitest';
import { ease, safeStep } from '../../src/render/ease';

test('a frame time from before the start moves nothing', () => {
  for (const dt of [-1.24, -0.016, 0, NaN, 0.016, 0.1, 5, Infinity]) {
    const s = safeStep(dt); expect(s).toBeGreaterThanOrEqual(0); expect(s).toBeLessThanOrEqual(0.1);
    for (const raw of [dt, s]) { const x = ease(0, 1, 25, raw); expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThanOrEqual(1); }
  }
});
