/** Nodal analysis of a resistive network fed by a three-phase supply. Real conductances, complex voltages. Pure. */
export interface Edge { a: string; b: string; ohms: number }
export interface Source { node: string; re: number; im: number; ohms: number }
export interface Solution {
  /** magnitude between two nodes */
  between(a: string, b: string): number;
  current(e: Edge): number;
}
export const EARTH = 'E';
const MIN_OHMS = 1e-3, LEAK = 1e-8;

/** Voltages to EARTH. Every node leaks a little to earth, so loose ends stay solvable. */
export function solve(edges: Iterable<Edge>, sources: Source[]): Solution {
  const at = new Map<string, number>(), list = [...edges];
  const add = (n: string) => { if (n !== EARTH && !at.has(n)) at.set(n, at.size); };
  for (const s of sources) add(s.node);
  for (const e of list) { add(e.a); add(e.b); }
  const n = at.size, w = n + 2, m = new Float64Array(n * w);
  for (let i = 0; i < n; i++) m[i * w + i] = LEAK;
  for (const e of list) {
    if (e.a === e.b) continue;
    const g = 1 / Math.max(MIN_OHMS, e.ohms), i = at.get(e.a) ?? -1, j = at.get(e.b) ?? -1;
    if (i >= 0) m[i * w + i]! += g;
    if (j >= 0) m[j * w + j]! += g;
    if (i >= 0 && j >= 0) { m[i * w + j]! -= g; m[j * w + i]! -= g; }
  }
  for (const s of sources) {
    const i = at.get(s.node)!, g = 1 / Math.max(MIN_OHMS, s.ohms);
    m[i * w + i]! += g; m[i * w + n]! += g * s.re; m[i * w + n + 1]! += g * s.im;
  }
  // Gauss-Jordan with partial pivoting
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(m[r * w + c]!) > Math.abs(m[p * w + c]!)) p = r;
    if (p !== c) for (let k = c; k < w; k++) { const t = m[c * w + k]!; m[c * w + k] = m[p * w + k]!; m[p * w + k] = t; }
    const d = m[c * w + c]!;
    for (let r = 0; r < n; r++) {
      const f = r === c ? 0 : m[r * w + c]! / d;
      if (f) for (let k = c; k < w; k++) m[r * w + k]! -= f * m[c * w + k]!;
    }
  }
  const v = (node: string): [number, number] => { const i = at.get(node); return i === undefined ? [0, 0] : [m[i * w + n]! / m[i * w + i]!, m[i * w + n + 1]! / m[i * w + i]!]; };
  const between = (a: string, b: string) => { const x = v(a), y = v(b); return Math.hypot(x[0] - y[0], x[1] - y[1]); };
  return { between, current: (e) => between(e.a, e.b) / Math.max(MIN_OHMS, e.ohms) };
}
