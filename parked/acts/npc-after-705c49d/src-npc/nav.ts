/** Walkable grid from the shared layout, A* on it, then the corners cut. */
import { DOORS, ROOM, STAIRS, VESTIBULE } from '../layout';
import type { FlatId, Vec3 } from '../contract';
import type { SimX } from '../sim';
import { flat } from './types';

export const doorOut = (f: FlatId): Vec3 => [Math.sin(DOORS[f].yaw), 0, Math.cos(DOORS[f].yaw)];
/** a point `d` metres in front of a door (negative = inside the flat) and `side` metres along the wall */
export const atDoor = (f: FlatId, d: number, side = 0): Vec3 => { const o = doorOut(f), p = DOORS[f].pos; return [p[0] + o[0] * d + o[2] * side, 0, p[2] + o[2] * d - o[0] * side]; };
export const STAIR_FOOT = 3.4;

const C = 0.15, X0 = -5.7, Z0 = -4.5, NX = 76, NZ = 72, EDGE = 0.32;
export class Nav {
  readonly free = new Uint8Array(NX * NZ);
  constructor(sim: SimX) {
    const rects: [number, number, number, number][] = [[ROOM.minX + EDGE, ROOM.maxX - EDGE, ROOM.minZ + EDGE, ROOM.maxZ - EDGE]];
    for (const f of Object.keys(DOORS) as FlatId[]) if (DOORS[f].real) {
      const a = atDoor(f, EDGE + 0.1, 0.17), b = atDoor(f, -VESTIBULE + 0.3, -0.17);
      rects.push([Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[2], b[2]), Math.max(a[2], b[2])]);
    }
    rects.push([STAIRS.x - 0.3, STAIRS.x + 0.3, STAIRS.z - 0.5, STAIRS.z + STAIR_FOOT]);
    for (let i = 0; i < NX * NZ; i++) {
      const [x, , z] = this.center(i);
      if (!rects.some((r) => x >= r[0] && x <= r[1] && z >= r[2] && z <= r[3])) continue;
      const inside = z < ROOM.maxZ && z > ROOM.minZ && x > ROOM.minX;
      this.free[i] = inside && this.solid(sim, x, z) ? 0 : 1;
    }
  }
  private solid(sim: SimX, x: number, z: number): boolean {
    for (const y of [0.3, 0.75, 1.2]) for (const b of sim.overlapSphere([x, y, z], 0.28)) {
      const t = sim.tag(b);
      if (/floor|ground|ceiling|door|gate|rail/.test(t) || t.includes(':')) continue;
      const m = sim.mass(b);
      if (m === 0 || m > 12) return true;
    }
    return false;
  }
  private center(i: number): Vec3 { return [X0 + (i % NX) * C, 0, Z0 + Math.floor(i / NX) * C]; }
  private cell(p: Vec3): number { return Math.max(0, Math.min(NX - 1, Math.round((p[0] - X0) / C))) + NX * Math.max(0, Math.min(NZ - 1, Math.round((p[2] - Z0) / C))); }
  isFree(p: Vec3): boolean { return this.free[this.cell(p)] === 1; }
  /** nearest walkable point */
  snap(p: Vec3): Vec3 {
    if (this.isFree(p)) return [p[0], 0, p[2]];
    let best: Vec3 = [0, 0, 0], bd = Infinity;
    for (let i = 0; i < this.free.length; i++) if (this.free[i]) { const c = this.center(i), d = flat(c, p); if (d < bd) { bd = d; best = c; } }
    return best;
  }
  private clear(a: Vec3, b: Vec3, avoid: Vec3[]): boolean {
    const n = Math.ceil(flat(a, b) / 0.08);
    for (let i = 0; i <= n; i++) {
      const p: Vec3 = [a[0] + ((b[0] - a[0]) * i) / (n || 1), 0, a[2] + ((b[2] - a[2]) * i) / (n || 1)];
      if (!this.isFree(p) || (i > 0 && i < n && avoid.some((o) => flat(o, p) < 0.88))) return false;
    }
    return true;
  }
  /** Way points from a to b, going round `avoid` when there is room. Null when no way exists. */
  path(a: Vec3, b: Vec3, avoid: Vec3[]): Vec3[] | null {
    const from = this.snap(a), to = this.snap(b), S = this.cell(from), G = this.cell(to);
    if (this.clear(from, to, avoid)) return [to];
    const g = new Float32Array(NX * NZ).fill(Infinity), came = new Int32Array(NX * NZ).fill(-1), open: [number, number][] = [[0, S]], goal = this.center(G);
    const done = new Uint8Array(NX * NZ); g[S] = 0;
    while (open.length) {
      const cur = pop(open); if (done[cur]) continue; done[cur] = 1;
      if (cur === G) break;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue;
        const n = cur + dx + dz * NX;
        if (n < 0 || n >= this.free.length || !this.free[n] || !this.free[cur + dx] || !this.free[cur + dz * NX]) continue;
        const c = this.center(n);
        let cost = Math.hypot(dx, dz) * C;
        for (const o of avoid) { const d = flat(o, c); if (d < 0.95) cost += (0.95 - d) * 3; }
        const t = g[cur]! + cost;
        if (t < g[n]! - 1e-6) { g[n] = t; came[n] = cur; push(open, [t + flat(c, goal), n]); }
      }
    }
    if (g[G] === Infinity) return null;
    const raw: Vec3[] = []; for (let i = G; i !== S && i >= 0; i = came[i]!) raw.push(this.center(i));
    raw.reverse(); if (raw.length) raw[raw.length - 1] = to;
    const out: Vec3[] = []; let at = from;
    for (let i = 0; i < raw.length;) { let j = raw.length - 1; while (j > i && !this.clear(at, raw[j]!, avoid)) j--; out.push(raw[j]!); at = raw[j]!; i = j + 1; }
    return out;
  }
}
/** binary heap, cheapest first */
function push(h: [number, number][], x: [number, number]): void { let i = h.length; h.push(x); while (i) { const p = (i - 1) >> 1; if (h[p]![0] <= x[0]) break; h[i] = h[p]!; i = p; } h[i] = x; }
function pop(h: [number, number][]): number {
  const top = h[0]!, x = h.pop()!; if (h.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= h.length) break; if (c + 1 < h.length && h[c + 1]![0] < h[c]![0]) c++; if (h[c]![0] >= x[0]) break; h[i] = h[c]!; i = c; } h[i] = x; } return top[1];
}
