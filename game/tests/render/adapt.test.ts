import { expect, test } from 'vitest';
import { Adapt, LADDER, firstRung } from '../../src/render/adapt';

const M4 = 'ANGLE (Apple, ANGLE Metal Renderer: Apple M4 Pro, Unspecified Version)', play = (a: Adapt, sec: number, ms: number) => { for (let t = 0; t < sec; t += ms / 1000) a.add(ms / 1000); };
test('a strong machine starts on High, climbs to the top and stays there', () => {
  const a = new Adapt(firstRung(M4)); expect(LADDER[a.rung]!.tier).toBe('high'); play(a, 12, 16.7); expect(a.rung).toBe(LADDER.length - 1); play(a, 60, 16.7); expect(a.rung).toBe(LADDER.length - 1);
});
test('one stutter does not lower the picture', () => { const a = new Adapt(firstRung(M4)); play(a, 8, 16.7); const r = a.rung; a.add(0.4); play(a, 5, 16.7); expect(a.rung).toBeGreaterThanOrEqual(r); });
test('a slow machine drops within three seconds', () => { const a = new Adapt(firstRung(M4)); play(a, 3, 60); expect(LADDER[a.rung]!.tier).not.toBe('high'); });
test('loading in the background is forgiven', () => { const a = new Adapt(firstRung(M4)); play(a, 3, 40); a.forgive(); play(a, 30, 16.7); expect(LADDER[a.rung]!.tier).toBe('high'); });
