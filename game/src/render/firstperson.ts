/**
 * What he sees of himself from the lens on his chest. The skinned meshes and their vertices stay as they are: only the index
 * changes, so nothing can come apart. He is whole below the neck, so there is no cut edge to look into; the lens rides in front of him.
 * A chest that catches up with its own camera is pressed flat just behind the lens, so the lens can never be inside it.
 * Inner sides are never drawn, and a sleeve that comes closer to the lens than a hand's width dissolves instead of filling the picture.
 */
import * as THREE from 'three';
import type { FirstPerson, HeroBody } from './herobody';

/** `sleeve`: share of the upper arm left out; `near`: sleeve gone and sleeve whole, m from the lens; `trunk`: ends this far under the neck, null = no trunk; `press`: the chest stays this far behind the lens */
export const FP = { sleeve: 0, near: [0.05, 0.09] as [number, number], trunk: 0.02 as number | null, press: 0.07 };
const ARM = /upperarm|lowerarm|hand|thumb|index|middle|ring|pinky/, LEG = /thigh|calf|foot|ball|toe/, HEAD = /head|neck|jaw|eye/;

/** Fades by distance from the lens, in the pattern of a screen door: no sorting, no blending. */
export interface Lens { near: { value: THREE.Vector2 }; /** his front and his spine, in the camera's frame; w of front = `press` */ front: { value: THREE.Vector4 }; spine: { value: THREE.Vector3 } }
export const lens: Lens = { near: { value: new THREE.Vector2() }, front: { value: new THREE.Vector4(0, 0, 0, -9) }, spine: { value: new THREE.Vector3(0, 1, 0) } };
export function dissolve(m: THREE.Material): void {
  const was = m.onBeforeCompile, key = m.customProgramCacheKey;
  m.onBeforeCompile = function (s, r) {
    was.call(this, s, r); s.uniforms.uNearLens = lens.near; s.uniforms.uFront = lens.front; s.uniforms.uSpine = lens.spine;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float lensFade; varying vec4 vLens; uniform vec4 uFront; uniform vec3 uSpine;').replace('#include <project_vertex>', '#include <project_vertex>\n{ float over = dot(mvPosition.xyz, uFront.xyz) + uFront.w, h = abs(dot(mvPosition.xyz, uSpine)); mvPosition.xyz -= uFront.xyz * 0.9 * max(0., over) * (1. - smoothstep(0.24, 0.5, h)) * (1. - smoothstep(0.3, 0.9, lensFade)); gl_Position = projectionMatrix * mvPosition; }\nvLens = vec4(mvPosition.xyz, lensFade);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vLens; uniform vec2 uNearLens;')
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n{ float d = length(vLens.xyz), k = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); if (vLens.w > 0.3 && d < mix(uNearLens.x, uNearLens.y, k)) discard; }');
  };
  m.customProgramCacheKey = function () { return `${key.call(this)}|lens3`; };
}

export function firstPerson(body: HeroBody): FirstPerson {
  const { names } = body, tuned = () => JSON.stringify(FP), kind = names.map((n) => (ARM.test(n) ? 1 : LEG.test(n) ? 2 : HEAD.test(n) ? 3 : 0));
  const top = body.restY('upperarm_l'), neck = body.restY('neck_01');
  const bone = (n: string) => body.bones[names.indexOf(n)]!, parts = ['upperarm_l', 'upperarm_r', 'neck_01', 'pelvis'].map(bone), P = parts.map(() => new THREE.Vector3()), F = new THREE.Vector3(), U = new THREE.Vector3(), M = new THREE.Matrix4();
  /** just before drawing: which way his chest faces, seen from this camera */
  const aim = (_r: unknown, _s: unknown, cam: THREE.Camera) => {
    parts.forEach((b, i) => P[i]!.setFromMatrixPosition(b.matrixWorld)); U.copy(P[2]!).sub(P[3]!).normalize(); F.copy(P[0]!).sub(P[1]!).cross(U).normalize(); M.copy(cam.matrixWorldInverse);
    F.transformDirection(M); U.transformDirection(M); lens.front.value.set(F.x, F.y, F.z, FP.press); lens.spine.value.copy(U);
  };
  const swaps: { mesh: THREE.SkinnedMesh; all: THREE.BufferGeometry; geo: THREE.BufferGeometry; mats: THREE.Material | THREE.Material[]; own: THREE.Material | THREE.Material[] }[] = [];
  let made = tuned();
  /** which triangles stay */
  function keep(mesh: THREE.SkinnedMesh, all: THREE.BufferGeometry, geo: THREE.BufferGeometry): void {
    const skin = /^(base|skin)/.test(mesh.name), fade = new Float32Array(all.attributes.position!.count);
    const cut = top - (top - body.restY('lowerarm_l')) * FP.sleeve, p = all.attributes.position!, si = all.attributes.skinIndex!, sw = all.attributes.skinWeight!, ok = new Uint8Array(p.count);
    for (let v = 0; v < p.count; v++) {
      const w = [0, 0, 0, 0]; for (let k = 0; k < 4; k++) w[kind[si.getComponent(v, k)] ?? 0]! += sw.getComponent(v, k);
      const y = p.getY(v), sum = w[0]! + w[1]! + w[2]! + w[3]! || 1, arm = w[1]! / sum;
      fade[v] = arm;
      ok[v] = arm > 0.5 ? (y <= cut || !FP.sleeve ? 1 : 0) : w[3]! / sum > 0.4 ? 0 : w[2]! / sum > 0.5 ? 2 : !skin && FP.trunk !== null && y < neck - FP.trunk && (arm < 0.35 || !FP.sleeve) ? 2 : 0;
    }
    const idx = all.index, n = idx ? idx.count : p.count, tri: number[] = [], at = (i: number) => (idx ? idx.getX(i) : i);
    for (let i = 0; i < n; i += 3) { const a = at(i), b = at(i + 1), c = at(i + 2); if (ok[a] && ok[b] && ok[c] && (!FP.sleeve || (ok[a] === ok[b] && ok[b] === ok[c]))) tri.push(a, b, c); }
    geo.setIndex(tri); geo.setAttribute('lensFade', new THREE.BufferAttribute(fade, 1));
  }
  for (const mesh of body.meshes) {
    const all = mesh.geometry, geo = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(all.attributes)) geo.setAttribute(k, a); // the same vertices, by reference
    geo.morphAttributes = all.morphAttributes; geo.morphTargetsRelative = all.morphTargetsRelative; keep(mesh, all, geo); geo.boundingSphere = all.boundingSphere; geo.boundingBox = all.boundingBox;
    const one = (m: THREE.Material) => { const c = m.clone(); c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = m.customProgramCacheKey; c.side = THREE.FrontSide; c.name = m.name; dissolve(c); return c; };
    swaps.push({ mesh, all, geo, mats: mesh.material, own: Array.isArray(mesh.material) ? mesh.material.map(one) : one(mesh.material) });
  }
  return {
    on(yes) { if (yes && made !== tuned()) { made = tuned(); for (const s of swaps) keep(s.mesh, s.all, s.geo); } lens.near.value.set(...FP.near); for (const s of swaps) { if (yes) s.all = s.mesh.geometry === s.geo ? s.all : s.mesh.geometry; s.mesh.geometry = yes ? s.geo : s.all; s.mesh.material = yes ? s.own : s.mats; s.mesh.onBeforeRender = yes ? aim : () => {}; } },
    dispose() { for (const s of swaps) { s.mesh.geometry = s.all; s.mesh.material = s.mats; s.geo.index = null; for (const k of Object.keys(s.geo.attributes)) s.geo.deleteAttribute(k); s.geo.dispose(); for (const m of [s.own].flat()) m.dispose(); } },
  };
}
