/**
 * Everything rigid in one mesh per surface. Each vertex belongs to a slot (a bone), so a hundred props cost a handful of draws.
 * Colors, roughness and metal sit in the vertices; only the few textured surfaces need a mesh of their own.
 * Shadows come from one plain copy on layer SHADOW, with small parts left out.
 */
import * as THREE from 'three';
import { material, surface } from './materials';

/** layer seen by the lamps' shadow cameras only */
export const SHADOW = 1;
export class Slot { readonly position = new THREE.Vector3(); readonly quaternion = new THREE.Quaternion(); readonly bone = new THREE.Bone(); on = true; constructor(readonly id: string, readonly parent: Slot | null) {} }
interface Part { geo: THREE.BufferGeometry; mat: string; slot: number; cast: boolean; seen: boolean }
const ONE = new THREE.Vector3(1, 1, 1), NONE = new THREE.Vector3(0, 0, 0);

export class Batch {
  readonly root = new THREE.Group(); private readonly slots: Slot[] = []; private readonly by = new Map<string, Slot>(); private parts: Part[] = []; private readonly made: THREE.Material[] = [];
  slot(id: string, parent: Slot | null = null, on = true): Slot { let s = this.by.get(id); if (!s) { s = new Slot(id, parent); s.on = on; this.slots.push(s); this.by.set(id, s); } return s; }
  get(id: string): Slot | undefined { return this.by.get(id); }
  /** `seen` false: throws a shadow but is never drawn */
  add(geo: THREE.BufferGeometry, mat: string, slot: Slot, cast: boolean, seen = true): void { this.parts.push({ geo, mat, slot: this.slots.indexOf(slot), cast, seen }); }

  build(): void {
    const buckets = new Map<string, Part[]>(), shade: Part[] = [], skeleton = new THREE.Skeleton(this.slots.map((s) => s.bone), this.slots.map(() => new THREE.Matrix4()));
    for (const p of this.parts) { if (p.cast) shade.push(p); if (!p.seen) continue; const k = surface(p.mat).bucket, l = buckets.get(k); if (l) l.push(p); else buckets.set(k, [p]); }
    const mesh = (g: THREE.BufferGeometry, m: THREE.Material, name: string) => { const o = new THREE.SkinnedMesh(g, m); o.bind(skeleton, new THREE.Matrix4()); o.frustumCulled = false; o.name = name; this.root.add(o); return o; };
    for (const [k, l] of buckets) { const m = this.look(k, l[0]!.mat), o = mesh(join(l, true), m, `batch:${k}`); o.receiveShadow = true; }
    const s = mesh(join(shade, false), new THREE.MeshBasicMaterial(), 'batch:shadow'); s.layers.set(SHADOW); s.castShadow = true;
    for (const p of this.parts) p.geo.dispose(); this.parts = []; this.root.matrixAutoUpdate = false;
  }
  private look(bucket: string, mat: string): THREE.Material {
    const m = (material(mat) as THREE.MeshStandardMaterial).clone(); m.color.set(0xffffff); m.vertexColors = true; m.name = `batch:${bucket}`; this.made.push(m);
    m.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 rm; varying vec2 vRm;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRm = rm;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vRm;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vRm.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vRm.y;');
    };
    m.customProgramCacheKey = () => 'batch'; return m;
  }
  /** move the bones; a slot that is off shrinks to nothing */
  update(): void { for (const s of this.slots) { const w = s.bone.matrixWorld; if (!s.on) { w.compose(s.position, s.quaternion, NONE); continue; } w.compose(s.position, s.quaternion, ONE); if (s.parent) w.premultiply(s.parent.bone.matrixWorld); } }
  dispose(): void { this.root.traverse((o) => { const m = o as THREE.SkinnedMesh; if (m.isSkinnedMesh) { m.geometry.dispose(); m.skeleton.dispose(); } }); for (const m of this.made) m.dispose(); }
}

function join(l: Part[], full: boolean): THREE.BufferGeometry {
  let nv = 0, ni = 0; for (const p of l) { nv += p.geo.attributes.position!.count; ni += p.geo.index?.count ?? p.geo.attributes.position!.count; }
  const pos = new Float32Array(nv * 3), skin = new Uint8Array(nv * 4), wt = new Uint8Array(nv * 4), idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  const nor = new Float32Array(full ? nv * 3 : 0), uv = new Float32Array(full ? nv * 2 : 0), col = new Float32Array(full ? nv * 3 : 0), rm = new Float32Array(full ? nv * 2 : 0);
  let v = 0, i = 0;
  for (const p of l) {
    const a = p.geo.attributes, n = a.position!.count, x = p.geo.index, s = surface(p.mat); pos.set(a.position!.array as Float32Array, v * 3);
    for (let k = 0; k < n; k++) { skin[(v + k) * 4] = p.slot; wt[(v + k) * 4] = 255; }
    if (full) { nor.set(a.normal!.array as Float32Array, v * 3); if (a.uv) uv.set(a.uv.array as Float32Array, v * 2); for (let k = 0; k < n; k++) { s.color.toArray(col, (v + k) * 3); rm[(v + k) * 2] = s.rough; rm[(v + k) * 2 + 1] = s.metal; } }
    if (x) for (let k = 0; k < x.count; k++) idx[i++] = v + x.getX(k); else for (let k = 0; k < n; k++) idx[i++] = v + k;
    v += n;
  }
  const g = new THREE.BufferGeometry(), set = (name: string, arr: Float32Array | Uint8Array, size: number, unit = false) => g.setAttribute(name, new THREE.BufferAttribute(arr, size, unit));
  set('position', pos, 3); set('skinIndex', skin, 4); set('skinWeight', wt, 4, true); if (full) { set('normal', nor, 3); set('uv', uv, 2); set('color', col, 3); set('rm', rm, 2); }
  g.setIndex(new THREE.BufferAttribute(idx, 1)); return g;
}
