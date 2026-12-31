/** Boxes with worn edges and texture laid on in meters. */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export function bevelBox(w: number, h: number, d: number, off = 0): THREE.BufferGeometry {
  const least = Math.min(w, h, d), g = least > 0.0095 ? new RoundedBoxGeometry(w, h, d, least > 0.05 ? 2 : 1, Math.min(0.005, least * 0.22)) : new THREE.BoxGeometry(w, h, d), P = g.attributes.position!, N = g.attributes.normal!, U = g.attributes.uv!;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), a = Math.abs(N.getX(i)), b = Math.abs(N.getY(i)), c = Math.abs(N.getZ(i)); let u = x, v = y; if (a > b && a > c) u = z; else if (b > c) { u = x; v = z; }
    if ((w > h && w > d) || (d > h && b > c && d > w)) { const t = u; u = v; v = t; } U.setXY(i, u * 0.9 + off, v * 0.9 + off * 0.3); // the grain runs along the longer side
  }
  return g;
}
