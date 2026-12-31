/**
 * What he sees of himself from the lens on his chest. The skinned meshes and their vertices stay as they are: only the index
 * changes, so nothing can come apart. He is whole below the neck, so there is no cut edge to look into; the lens rides in front of him.
 * A chest that catches up with its own camera is pressed flat just behind the lens, so the lens can never be inside it.
 * An arm that would pass through the lens bends around it. Inner sides are never drawn.
 */
import * as THREE from 'three';
import type { FirstPerson, HeroBody } from './herobody';
import { lit } from './light';

/** `trunk` ends this far under the neck, behind the lens; the chest stays `press` behind it; an arm's middle never comes closer than `arm`, m */
export const FP = { trunk: 0.02, press: 0.07, arm: 0.17 };
const ARM = /upperarm|lowerarm|hand|thumb|index|middle|ring|pinky/, LEG = /thigh|calf|foot|ball|toe/, HEAD = /head|neck|jaw|eye/;

const V4 = () => ({ value: new THREE.Vector4(0, 0, 0, 0) });
/** in the camera's frame. front: his front, w = `press`; spine; at: the arm's point nearest the lens; by: where it has to go */
export const lens = { front: V4(), spine: V4(), atL: V4(), byL: V4(), atR: V4(), byR: V4() };
/** Makes a material keep out of the lens. `armSide`: how much a vertex belongs to an arm, + left, - right. */
export function clearLens(m: THREE.Material): void {
  const was = m.onBeforeCompile, key = m.customProgramCacheKey;
  m.onBeforeCompile = function (s, r) {
    was.call(this, s, r); Object.assign(s.uniforms, { uFront: lens.front, uSpine: lens.spine, uAtL: lens.atL, uByL: lens.byL, uAtR: lens.atR, uByR: lens.byR });
    if (s.uniforms.uThin) s.uniforms.uThin = { value: 0 }; // light through the fingers: sparks at the rim when the lamp is this near
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float armSide; uniform vec4 uFront, uSpine, uAtL, uByL, uAtR, uByR;').replace('#include <project_vertex>', `#include <project_vertex>
{ vec3 v = mvPosition.xyz; float arm = abs(armSide), over = max(0., dot(v, uFront.xyz) + uFront.w), h = abs(dot(v, uSpine.xyz));
  vec4 at = armSide > 0. ? uAtL : uAtR, by = armSide > 0. ? uByL : uByR;
  mvPosition.xyz += by.xyz * (1. - smoothstep(0.1, 0.34, distance(v, at.xyz))) * smoothstep(0.2, 0.7, arm) - uFront.xyz * 0.9 * over * (1. - smoothstep(0.24, 0.5, h)) * (1. - smoothstep(0.3, 0.9, arm));
  gl_Position = projectionMatrix * mvPosition; }`);
    // his own headlamp sits a hand above the lens: without a floor on its distance it burns belly and sleeves to pastel
    s.fragmentShader = s.fragmentShader.replace('#include <lights_pars_begin>', THREE.ShaderChunk.lights_pars_begin.replace('pow( lightDistance, decayExponent )', 'pow( max( lightDistance, 2.4 ), decayExponent )'))
      .replace('#include <opaque_fragment>', 'outgoingLight = min( outgoingLight, ( reflectedLight.directDiffuse + reflectedLight.indirectDiffuse ) * 1.8 + 0.01 ); // no white sparks along the fingers\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = function () { return `${key.call(this)}|lens7`; };
}

export function firstPerson(body: HeroBody): FirstPerson {
  const { names } = body, tuned = () => JSON.stringify(FP), kind = names.map((n) => (ARM.test(n) ? 1 : LEG.test(n) ? 2 : HEAD.test(n) ? 3 : 0));
  const neck = body.restY('neck_01');
  const bone = (n: string) => body.bones[names.indexOf(n)]!, parts = ['upperarm_l', 'upperarm_r', 'neck_01', 'pelvis', 'lowerarm_l', 'lowerarm_r', 'hand_l', 'hand_r'].map(bone), P = parts.map(() => new THREE.Vector3()), F = new THREE.Vector3(), U = new THREE.Vector3(), M = new THREE.Matrix4(), A = new THREE.Vector3(), B = new THREE.Vector3(), E = new THREE.Vector3();
  /** the point of a bone nearest the lens, which sits at 0 */
  const near = (a: THREE.Vector3, b: THREE.Vector3, out: THREE.Vector3) => { E.copy(b).sub(a); out.copy(a).addScaledVector(E, THREE.MathUtils.clamp(-a.dot(E) / (E.lengthSq() || 1), 0, 1)); };
  /** just before drawing: which way his chest faces, seen from this camera */
  const aim = (_r: unknown, _s: unknown, cam: THREE.Camera) => {
    parts.forEach((b, i) => P[i]!.setFromMatrixPosition(b.matrixWorld)); U.copy(P[2]!).sub(P[3]!).normalize(); F.copy(P[0]!).sub(P[1]!).cross(U).normalize(); M.copy(cam.matrixWorldInverse);
    for (const q of P) q.applyMatrix4(M); F.transformDirection(M); U.transformDirection(M); lens.front.value.set(F.x, F.y, F.z, FP.press); lens.spine.value.set(U.x, U.y, U.z, 0);
    for (const [i, at, by] of [[0, lens.atL.value, lens.byL.value], [1, lens.atR.value, lens.byR.value]] as const) {
      near(P[i]!, P[4 + i]!, A); near(P[4 + i]!, P[6 + i]!, B); if (B.lengthSq() < A.lengthSq()) A.copy(B);
      const d = A.length(); at.set(A.x, A.y, A.z, 0); by.set(0, 0, 0, 0); if (d >= FP.arm) continue;
      B.copy(P[i]!).sub(P[1 - i]!).normalize().multiplyScalar(0.5).add(F).normalize().multiplyScalar(0.12).add(A).normalize(); // away from the lens; right on top of it, forward and out
      const k = A.dot(B), t = -k + Math.sqrt(Math.max(0, k * k - d * d + FP.arm * FP.arm)); by.set(B.x * t, B.y * t, B.z * t, 0);
    }
  };
  /** share of the way from shoulder (0) to wrist (1) of a point at rest, by side */
  const inv = body.meshes[0]!.skeleton.boneInverses, rest = (n: string) => new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().copy(inv[names.indexOf(n)]!).invert());
  const limb = (['l', 'r'] as const).map((x) => { const a = rest(`upperarm_${x}`), d = rest(`hand_${x}`).sub(a); return { a, d, l2: d.lengthSq() }; }), along = (p: THREE.Vector3) => { const q = limb[p.x >= 0 ? 0 : 1]!; return E.copy(p).sub(q.a).dot(q.d) / q.l2; };
  /** where the sleeves end: his skin starts there, so none can show through the cloth */
  const cuff = [0, 0];
  for (const m of body.meshes) { if (/^(base|skin)/.test(m.name)) continue; const p = m.geometry.attributes.position!, si = m.geometry.attributes.skinIndex!, sw = m.geometry.attributes.skinWeight!;
    for (let v = 0; v < p.count; v++) { let w = 0; for (let k = 0; k < 4; k++) if (kind[si.getComponent(v, k)] === 1) w += sw.getComponent(v, k); if (w > 0.6) { A.fromBufferAttribute(p, v); const i = A.x >= 0 ? 0 : 1; cuff[i] = Math.max(cuff[i]!, along(A)); } } }
  const swaps: { shaded: boolean; mesh: THREE.SkinnedMesh; all: THREE.BufferGeometry; geo: THREE.BufferGeometry; mats: THREE.Material | THREE.Material[]; own: THREE.Material | THREE.Material[] }[] = [];
  let made = tuned();
  /** which triangles stay */
  function keep(mesh: THREE.SkinnedMesh, all: THREE.BufferGeometry, geo: THREE.BufferGeometry): void {
    const skin = /^(base|skin)/.test(mesh.name), fade = new Float32Array(all.attributes.position!.count);
    const p = all.attributes.position!, si = all.attributes.skinIndex!, sw = all.attributes.skinWeight!, nor = all.attributes.normal, ok = new Uint8Array(p.count);
    for (let v = 0; v < p.count; v++) {
      const w = [0, 0, 0, 0]; for (let k = 0; k < 4; k++) w[kind[si.getComponent(v, k)] ?? 0]! += sw.getComponent(v, k);
      const y = p.getY(v), sum = w[0]! + w[1]! + w[2]! + w[3]! || 1, arm = w[1]! / sum;
      if (arm > 0.5 && nor && /jacket/.test(mesh.name)) { // the jacket is one closed skin with a lining: the lining only gets in the way here
        A.fromBufferAttribute(p, v); const q = limb[A.x >= 0 ? 0 : 1]!, t = along(A); B.copy(q.d).multiplyScalar(t).add(q.a); A.sub(B); B.fromBufferAttribute(nor, v); if (A.dot(B) < -0.2 * A.length()) { ok[v] = 0; continue; }
      }
      fade[v] = p.getX(v) >= 0 ? arm : -arm;
      ok[v] = arm > 0.5 ? (skin && along(A.fromBufferAttribute(p, v)) < cuff[A.x >= 0 ? 0 : 1]! - 0.1 ? 0 : 1) : w[3]! / sum > 0.4 ? 0 : w[2]! / sum > 0.5 || (!skin && y < neck - FP.trunk) ? 1 : 0;
    }
    const idx = all.index, n = idx ? idx.count : p.count, tri: number[] = [], at = (i: number) => (idx ? idx.getX(i) : i);
    for (let i = 0; i < n; i += 3) { const a = at(i), b = at(i + 1), c = at(i + 2); if (ok[a] && ok[b] && ok[c]) tri.push(a, b, c); }
    geo.setIndex(tri); geo.setAttribute('armSide', new THREE.BufferAttribute(fade, 1));
  }
  for (const mesh of body.meshes) {
    const all = mesh.geometry, geo = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(all.attributes)) geo.setAttribute(k, a); // the same vertices, by reference
    geo.morphAttributes = all.morphAttributes; geo.morphTargetsRelative = all.morphTargetsRelative; keep(mesh, all, geo); geo.boundingSphere = all.boundingSphere; geo.boundingBox = all.boundingBox;
    const one = (m: THREE.Material) => { const c = m.clone(); c.defines = m.defines && { ...m.defines }; /* clone() forgets them */ c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = m.customProgramCacheKey; c.side = THREE.FrontSide; c.name = m.name; clearLens(c); return c; };
    swaps.push({ shaded: mesh.receiveShadow, mesh, all, geo, mats: mesh.material, own: Array.isArray(mesh.material) ? mesh.material.map(one) : one(mesh.material) });
  }
  return {
    on(yes) { if (yes && made !== tuned()) { made = tuned(); for (const s of swaps) keep(s.mesh, s.all, s.geo); } for (const s of swaps) { if (yes) { const m = [s.mats].flat(); [s.own].flat().forEach((o, i) => { if (m[i]!.userData.lit) lit(o); }); } // the same baked light as the rest of him
      if (yes) s.all = s.mesh.geometry === s.geo ? s.all : s.mesh.geometry; s.mesh.geometry = yes ? s.geo : s.all; s.mesh.material = yes ? s.own : s.mats; s.mesh.onBeforeRender = yes ? aim : () => {}; s.mesh.receiveShadow = !yes && s.shaded; /* a shadow map is too coarse at 30 cm: stripes and black patches */ } },
    dispose() { for (const s of swaps) { s.mesh.geometry = s.all; s.mesh.material = s.mats; s.geo.index = null; for (const k of Object.keys(s.geo.attributes)) s.geo.deleteAttribute(k); s.geo.dispose(); for (const m of [s.own].flat()) m.dispose(); } },
  };
}
