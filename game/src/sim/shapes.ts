/** Shape helpers: contract shapes to ragdom shapes, and distance from a point to a shape (body-local). */
import type { BodyOpts, Quat, Vec3 } from '../contract';

export type Shape = BodyOpts['shape'];
const SIDES = 12;

export function toRagdomShape(s: Shape): any {
  if ('box' in s) return { kind: 'box', halfExtents: s.box };
  if ('sphere' in s) return { kind: 'sphere', radius: s.sphere };
  if ('capsule' in s) return { kind: 'capsule', halfHeight: s.capsule[0], radius: s.capsule[1] };
  const [h, r] = s.cylinder;
  const points = new Float32Array(SIDES * 6);
  for (let i = 0; i < SIDES; i++) {
    const a = (i / SIDES) * Math.PI * 2, x = Math.cos(a) * r, z = Math.sin(a) * r;
    points.set([x, -h, z, x, h, z], i * 6);
  }
  return { kind: 'convexHull', points };
}

export function volume(s: Shape): number {
  if ('box' in s) return 8 * s.box[0] * s.box[1] * s.box[2];
  if ('sphere' in s) return (4 / 3) * Math.PI * s.sphere ** 3;
  if ('capsule' in s) return Math.PI * s.capsule[1] ** 2 * (2 * s.capsule[0] + (4 / 3) * s.capsule[1]);
  return Math.PI * s.cylinder[1] ** 2 * 2 * s.cylinder[0];
}

/** Smallest half thickness: how far the body can move per substep before it may pass through a wall. */
export function thinness(s: Shape): number {
  if ('box' in s) return Math.min(...s.box);
  if ('sphere' in s) return s.sphere;
  if ('capsule' in s) return s.capsule[1];
  return Math.min(...s.cylinder);
}

/** Distance (m) from a body-local point to the surface, 0 inside. */
export function localDistance(s: Shape, x: number, y: number, z: number): number {
  if ('box' in s) {
    const [a, b, c] = s.box;
    return Math.hypot(Math.max(0, Math.abs(x) - a), Math.max(0, Math.abs(y) - b), Math.max(0, Math.abs(z) - c));
  }
  if ('sphere' in s) return Math.max(0, Math.hypot(x, y, z) - s.sphere);
  if ('capsule' in s) return Math.max(0, Math.hypot(x, y - Math.max(-s.capsule[0], Math.min(s.capsule[0], y)), z) - s.capsule[1]);
  const [h, r] = s.cylinder;
  return Math.hypot(Math.max(0, Math.hypot(x, z) - r), Math.max(0, Math.abs(y) - h));
}

export function qmul(a: Quat, b: Quat): Quat {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}
export const qconj = (q: Quat): Quat => [-q[0], -q[1], -q[2], q[3]];
export function qrot(q: Quat, v: Vec3): Vec3 {
  const [x, y, z, w] = q, tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
}
export const axisAngle = (a: Vec3, r: number): Quat => {
  const s = Math.sin(r / 2) / (Math.hypot(...a) || 1);
  return [a[0] * s, a[1] * s, a[2] * s, Math.cos(r / 2)];
};
