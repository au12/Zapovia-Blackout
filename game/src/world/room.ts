/** Colliders of the landing, the three vestibules and the stairs. Nothing here moves except the door leaves. */
import type { BodyId, FlatId, Sim, Vec3 } from '../contract';
import { DOORS, FURNITURE, ROOM, STAIRS, STEPS, VESTIBULE } from '../layout';

const T = 0.06; // half wall thickness
export function buildRoom(sim: Sim): Record<string, BodyId> {
  const out: Record<string, BodyId> = {}, R = ROOM, H = R.height / 2;
  const box = (tag: string, min: Vec3, max: Vec3, friction = 0.8): BodyId => sim.addStatic({ shape: { box: [(max[0] - min[0]) / 2, (max[1] - min[1]) / 2, (max[2] - min[2]) / 2] }, pos: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2], tag, friction: /^(wall|gate|door)/.test(tag) ? 0.12 : friction });
  box('floor', [-11, -0.3, -11], [11, 0, STEPS.z], 0.9); // wider than the walls: nobody ever falls out of the world
  box('ceiling', [R.minX - 2.4, R.height, R.minZ - 2.3], [R.maxX + 0.4, R.height + 0.2, R.maxZ + 0.2]);

  /** a wall along x or z with door holes, lintels above them */
  const wall = (axis: 'x' | 'z', at: number, out1: number, from: number, to: number, holes: { at: number; w: number; h: number }[]) => {
    const seg = (a: number, b: number, y0: number, y1: number) => { if (b - a > 0.01) axis === 'x' ? box('wall', [a, y0, Math.min(at, at + out1 * T * 2)], [b, y1, Math.max(at, at + out1 * T * 2)]) : box('wall', [Math.min(at, at + out1 * T * 2), y0, a], [Math.max(at, at + out1 * T * 2), y1, b]); };
    let p = from;
    for (const h of [...holes].sort((x, y) => x.at - y.at)) { seg(p, h.at - h.w / 2, 0, H * 2); seg(h.at - h.w / 2, h.at + h.w / 2, h.h, H * 2); p = h.at + h.w / 2; }
    seg(p, to, 0, H * 2);
  };
  const hole = (f: FlatId, i: 0 | 2) => ({ at: DOORS[f].pos[i], w: DOORS[f].width, h: DOORS[f].height });
  wall('x', R.minZ, -1, R.minX, R.maxX, [hole('f11', 0), hole('f12', 0)]);
  wall('x', R.maxZ, 1, R.minX, R.maxX, [{ at: STAIRS.x, w: STAIRS.width, h: 2.4 }]);
  wall('z', R.minX, -1, R.minZ, R.maxZ, [hole('f13', 2)]);
  wall('z', R.maxX, 1, R.minZ, R.maxZ, []);
  // the gate: a neighbor's walking body passes it, the hero and loose things do not
  box('gate', [STAIRS.x - STAIRS.width / 2, 0, R.maxZ + 0.04], [STAIRS.x + STAIRS.width / 2, 2.4, R.maxZ + 0.08]);

  // the same in each real doorway, chest high: the neighbors see over it and walk through, he is a guest who is not invited
  for (const f of ['f11', 'f12', 'f13'] as FlatId[]) {
    const d = DOORS[f], w = d.width / 2, a = 0.09, b = 0.13;
    if (f === 'f13') box('gate', [R.minX - b, 0, d.pos[2] - w], [R.minX - a, 1.15, d.pos[2] + w]); else box('gate', [d.pos[0] - w, 0, R.minZ - b], [d.pos[0] + w, 1.15, R.minZ - a]);
  }

  // vestibules: two side walls and a back wall, 1.4 m wide
  for (const f of ['f11', 'f12', 'f13'] as FlatId[]) {
    const d = DOORS[f], w = 0.7, deep = VESTIBULE;
    if (f === 'f13') {
      const x0 = R.minX - 2 * T - deep, x1 = R.minX - 2 * T, z = d.pos[2];
      box('wall', [x0, 0, z - w - 0.4], [x1, R.height, z - w]); box('wall', [x0, 0, z + w], [x1, R.height, z + w + 0.4]); box('wall', [x0 - 0.4, 0, z - w - 0.4], [x0, R.height, z + w + 0.4]);
    } else {
      const z0 = R.minZ - 2 * T - deep, z1 = R.minZ - 2 * T, x = d.pos[0];
      box('wall', [x - w - 0.4, 0, z0], [x - w, R.height, z1]); box('wall', [x + w, 0, z0], [x + w + 0.4, R.height, z1]); box('wall', [x - w - 0.4, 0, z0 - 0.4], [x + w + 0.4, R.height, z0]);
    }
  }
  // stairs
  const x0 = STAIRS.x - STAIRS.width / 2, x1 = STAIRS.x + STAIRS.width / 2, low = -STEPS.count * STEPS.rise;
  for (let i = 0; i < STEPS.count; i++) box('floor', [x0, low - 0.3, STEPS.z + i * STEPS.tread], [x1, -(i + 1) * STEPS.rise, i === STEPS.count - 1 ? STEPS.footZ : STEPS.z + (i + 1) * STEPS.tread], 0.9);
  box('wall', [x0 - 0.1, low - 0.3, R.maxZ + 0.2], [x0, R.height, STEPS.footZ]); box('wall', [x1, low - 0.3, R.maxZ + 0.2], [x1 + 0.1, R.height, STEPS.footZ]); box('wall', [x0, low, STEPS.footZ], [x1, R.height, STEPS.footZ + 0.1]);

  for (const [id, f] of Object.entries(FURNITURE)) out[id] = sim.addStatic({ shape: { box: f.half }, pos: f.pos, tag: id.startsWith('shelf') ? 'shelf' : 'table', friction: 0.8 });
  out.pipe = sim.addStatic({ shape: { cylinder: [R.height / 2, 0.035] }, pos: [0.95, R.height / 2, R.minZ + 0.045], tag: 'pipe' });
  return out;
}
