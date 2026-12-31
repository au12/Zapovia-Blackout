import { existsSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Clip, Voice } from './voices';

const dir = new URL('../../public/audio/', import.meta.url), book = JSON.parse(readFileSync(new URL('voices.json', dir), 'utf8')) as Record<Voice, Clip[]>;
describe('recorded voices', () => {
  it('has a file and enough clips for every mouth', () => {
    let size = 0; for (const [w, clips] of Object.entries(book)) { const f = new URL(`${w}.mp3`, dir); expect(existsSync(f)).toBe(true); size += statSync(f).size; expect(clips.length).toBeGreaterThanOrEqual(7); }
    expect(Object.keys(book).length).toBe(7); expect(size).toBeLessThan(10e6);
  });
  it('clips do not overlap and carry a mouth curve of their own length', () => {
    for (const clips of Object.values(book)) clips.forEach((c, i) => { expect(Math.abs(c.e.length / 25 - c.d)).toBeLessThan(0.05); if (i) expect(c.t).toBeGreaterThan(clips[i - 1]!.t + clips[i - 1]!.d + 0.1); });
  });
  it('has every noise Gennady is asked for', () => {
    const src = readFileSync(new URL('./index.ts', import.meta.url), 'utf8'), ids = new Set(book.hero.map((c) => c.id));
    for (const m of src.matchAll(/noise\(([^;]*?)\)/g)) for (const n of m[1]!.matchAll(/'([a-z]+-?[a-z]*\d?)'/g)) if (/\d$|^shout/.test(n[1]!)) expect(ids.has(n[1]!), n[1]).toBe(true);
  });
});
