/** Small seeded generator (mulberry32). The only source of chance in game logic. */
export interface Rng { (): number; seed(n: number): void }
export function createRng(seed: number): Rng {
  let a = seed >>> 0;
  const f = (() => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }) as Rng;
  f.seed = (n) => { a = n >>> 0; };
  return f;
}
