/** Plain stand-in meshes and the cables. The art module replaces meshes by name (= interactable id). */
import * as THREE from 'three';
import type { BodyOpts, Vec3 } from '../contract';

const mats = new Map<number, THREE.Material>();
export function paint(color: number, metal = false): THREE.Material {
  const k = color * 2 + (metal ? 1 : 0); let m = mats.get(k);
  if (!m) mats.set(k, (m = new THREE.MeshStandardMaterial({ color, roughness: metal ? 0.45 : 0.75, metalness: metal ? 0.7 : 0 })));
  return m;
}
export function shapeMesh(id: string, s: BodyOpts['shape'], color: number, metal = false): THREE.Mesh {
  const g = 'box' in s ? new THREE.BoxGeometry(s.box[0] * 2, s.box[1] * 2, s.box[2] * 2)
    : 'sphere' in s ? new THREE.SphereGeometry(s.sphere, 16, 12)
    : 'capsule' in s ? new THREE.CapsuleGeometry(s.capsule[1], s.capsule[0] * 2, 6, 12)
    : new THREE.CylinderGeometry(s.cylinder[1], s.cylinder[1], s.cylinder[0] * 2, 20);
  const m = new THREE.Mesh(g, paint(color, metal)); m.name = id; m.castShadow = m.receiveShadow = true; return m;
}

const SEG = 18, SIDES = 5;
/** A hanging cable between two moving points. Drawn only: the physics is a distance limit. */
export class Cable {
  readonly mesh: THREE.Mesh; private readonly pos: Float32Array; private readonly at = Array.from({ length: SEG + 1 }, () => new THREE.Vector3());
  private readonly t = new THREE.Vector3(); private readonly u = new THREE.Vector3(); private readonly v = new THREE.Vector3();
  constructor(id: string, private readonly length: number, private readonly radius: number, color: number) {
    const g = new THREE.BufferGeometry(), n = (SEG + 1) * SIDES, idx: number[] = [];
    this.pos = new Float32Array(n * 3);
    for (let i = 0; i < SEG; i++) for (let k = 0; k < SIDES; k++) { const a = i * SIDES + k, b = i * SIDES + ((k + 1) % SIDES); idx.push(a, a + SIDES, b, b, a + SIDES, b + SIDES); }
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, paint(color)); this.mesh.name = `cable:${id}`; this.mesh.frustumCulled = false; this.mesh.castShadow = true;
  }
  update(a: Vec3, b: Vec3, floor = 0.012): void {
    const d = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), slack = Math.max(0, this.length - d), sag = Math.sqrt(slack * (d + slack * 0.5) * 0.375);
    for (let i = 0; i <= SEG; i++) { const s = i / SEG; this.at[i]!.set(a[0] + (b[0] - a[0]) * s, Math.max(Math.min(floor, a[1], b[1]), a[1] + (b[1] - a[1]) * s - 4 * sag * s * (1 - s)), a[2] + (b[2] - a[2]) * s); }
    for (let i = 0; i <= SEG; i++) {
      this.t.copy(this.at[Math.min(SEG, i + 1)]!).sub(this.at[Math.max(0, i - 1)]!).normalize();
      this.u.set(Math.abs(this.t.y) > 0.9 ? 1 : 0, Math.abs(this.t.y) > 0.9 ? 0 : 1, 0).cross(this.t).normalize(); this.v.crossVectors(this.t, this.u);
      for (let k = 0; k < SIDES; k++) { const w = (k / SIDES) * Math.PI * 2, c = Math.cos(w) * this.radius, e = Math.sin(w) * this.radius, o = (i * SIDES + k) * 3, p = this.at[i]!; this.pos[o] = p.x + this.u.x * c + this.v.x * e; this.pos[o + 1] = p.y + this.u.y * c + this.v.y * e; this.pos[o + 2] = p.z + this.u.z * c + this.v.z * e; }
    }
    const g = this.mesh.geometry; g.attributes.position!.needsUpdate = true; g.computeVertexNormals();
  }
}
