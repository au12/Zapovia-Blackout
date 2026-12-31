/**
 * What he sees of himself from the lens on his chest. The skinned meshes and their vertices stay as they are: only the index
 * changes, so nothing can come apart. Sleeves start halfway down the upper arm, the trunk ends at the collar, behind the lens.
 * Inner sides are never drawn, and what comes closer to the lens than a hand's width dissolves instead of filling the picture.
 */
import * as THREE from 'three';
import type { FirstPerson, HeroBody } from './herobody';

/** `sleeve`: share of the upper arm left out; `near`: full dissolve and first dissolve, m from the lens; `trunk`: keep it, up to this far under the neck */
export const FP = { sleeve: 0.5, near: [0.1, 0.17] as [number, number], trunk: 0.2 as number | null };
const ARM = /upperarm|lowerarm|hand|thumb|index|middle|ring|pinky/, LEG = /thigh|calf|foot|ball|toe/, HEAD = /head|neck|jaw|eye/;

/** Fades by distance from the lens, in the pattern of a screen door: no sorting, no blending. */
export function dissolve(m: THREE.Material, near: { value: THREE.Vector2 }): void {
  const was = m.onBeforeCompile, key = m.customProgramCacheKey;
  m.onBeforeCompile = function (s, r) {
    was.call(this, s, r); s.uniforms.uNearLens = near;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLens;').replace('#include <project_vertex>', '#include <project_vertex>\nvLens = mvPosition.xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLens; uniform vec2 uNearLens;')
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n{ float d = length(vLens), k = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); if (d < mix(uNearLens.x, uNearLens.y, k)) discard; }');
  };
  m.customProgramCacheKey = function () { return `${key.call(this)}|lens`; };
}

export function firstPerson(body: HeroBody): FirstPerson {
  const { names } = body, kind = names.map((n) => (ARM.test(n) ? 1 : LEG.test(n) ? 2 : HEAD.test(n) ? 3 : 0));
  const top = body.restY('upperarm_l'), cut = top - (top - body.restY('lowerarm_l')) * FP.sleeve, neck = body.restY('neck_01');
  const near = { value: new THREE.Vector2() }, swaps: { mesh: THREE.SkinnedMesh; all: THREE.BufferGeometry; geo: THREE.BufferGeometry; mats: THREE.Material | THREE.Material[]; own: THREE.Material | THREE.Material[] }[] = [];
  for (const mesh of body.meshes) {
    const all = mesh.geometry, p = all.attributes.position!, si = all.attributes.skinIndex!, sw = all.attributes.skinWeight!, ok = new Uint8Array(p.count);
    for (let v = 0; v < p.count; v++) {
      const w = [0, 0, 0, 0]; for (let k = 0; k < 4; k++) w[kind[si.getComponent(v, k)] ?? 0]! += sw.getComponent(v, k);
      const y = p.getY(v), sum = w[0]! + w[1]! + w[2]! + w[3]! || 1, arm = w[1]! / sum;
      ok[v] = arm > 0.5 ? (y < cut ? 1 : 0) : w[3]! / sum > 0.4 ? 0 : w[2]! / sum > 0.5 ? 2 : FP.trunk !== null && y < neck - FP.trunk && arm < 0.35 ? 2 : 0;
    }
    const idx = all.index, n = idx ? idx.count : p.count, tri: number[] = [], at = (i: number) => (idx ? idx.getX(i) : i);
    for (let i = 0; i < n; i += 3) { const a = at(i), b = at(i + 1), c = at(i + 2); if (ok[a] && ok[a] === ok[b] && ok[b] === ok[c]) tri.push(a, b, c); }
    const geo = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(all.attributes)) geo.setAttribute(k, a); // the same vertices, by reference
    geo.morphAttributes = all.morphAttributes; geo.morphTargetsRelative = all.morphTargetsRelative; geo.setIndex(tri); geo.boundingSphere = all.boundingSphere; geo.boundingBox = all.boundingBox;
    const one = (m: THREE.Material) => { const c = m.clone(); c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = m.customProgramCacheKey; c.side = THREE.FrontSide; c.name = m.name; dissolve(c, near); return c; };
    swaps.push({ mesh, all, geo, mats: mesh.material, own: Array.isArray(mesh.material) ? mesh.material.map(one) : one(mesh.material) });
  }
  return {
    on(yes) { near.value.set(...FP.near); for (const s of swaps) { if (yes) s.all = s.mesh.geometry === s.geo ? s.all : s.mesh.geometry; s.mesh.geometry = yes ? s.geo : s.all; s.mesh.material = yes ? s.own : s.mats; } },
    dispose() { for (const s of swaps) { s.mesh.geometry = s.all; s.mesh.material = s.mats; s.geo.index = null; for (const k of Object.keys(s.geo.attributes)) s.geo.deleteAttribute(k); s.geo.dispose(); for (const m of [s.own].flat()) m.dispose(); } },
  };
}
