import * as THREE from 'three';

/**
 * His body as the bodycam sees it. The lens sits a hand's width in front of his chest, so chest, neck and head are cut away and every
 * opening is closed with a cap: there is no way to look into him. The arms stay whole from the shoulder. An arm
 * that comes too near the glass bends around it, and no cloth is ever drawn from its inside.
 */
export interface FirstPerson { on(v: boolean): void; dispose(): void }

const flag = { value: 0 }, away = { value: [new THREE.Vector3(), new THREE.Vector3()] };
/** the lens is the origin of view space: arms bend around it, and nothing comes nearer than a palm's width */
const BEND = `
if (uFp > 0.) {
  float fd = length(mvPosition.xyz); mvPosition.xyz += (fpSide > .5 ? uAway[0] : fpSide < -.5 ? uAway[1] : vec3(0.)) * exp(-fd * fd / .09);
  fd = max(length(mvPosition.xyz), 1e-4); mvPosition.xyz *= pow(pow(fd, 4.) + 1.2e-4, .25) / fd;
}
gl_Position = projectionMatrix * mvPosition;`;
/** Adds the bodycam behavior to a material of the hero. Call before its first use. */
export function nearFade(m: THREE.Material): void {
  if (!(m as THREE.MeshStandardMaterial).isMeshStandardMaterial) return;
  const old = m.onBeforeCompile, key = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (s, r) => {
    old.call(m, s, r); patch(s);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uFp;').replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (uFp > 0. && !gl_FrontFacing) discard;');
  };
  m.customProgramCacheKey = () => `${key()}|fp`;
}
/** the vertex half, also for test materials */
export function patch(s: { uniforms: Record<string, THREE.IUniform>; vertexShader: string }): void {
  s.uniforms.uFp = flag; s.uniforms.uAway = away;
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uFp; uniform vec3 uAway[2]; attribute float fpSide;').replace('#include <project_vertex>', `#include <project_vertex>\n${BEND}`);
}
/** Once per frame: how far each arm has to give way to the lens. `arms`: shoulder, elbow, hand in the world, left then right. */
const ab = new THREE.Vector3(), ap = new THREE.Vector3(), best = new THREE.Vector3();
export function giveWay(eye: THREE.Vector3, toView: THREE.Quaternion, arms: THREE.Vector3[][], room = 0.17): void {
  arms.forEach((a, side) => {
    let d = 1e9; for (let k = 0; k < 2; k++) { ab.subVectors(a[k + 1]!, a[k]!); ap.subVectors(eye, a[k]!); const t = THREE.MathUtils.clamp(ap.dot(ab) / Math.max(1e-6, ab.lengthSq()), 0, 1); ap.copy(a[k]!).addScaledVector(ab, t).sub(eye); if (ap.length() < d) { d = ap.length(); best.copy(ap); } }
    const v = away.value[side]!; if (d > room || d < 1e-4) { v.set(0, 0, 0); return; } v.copy(best).multiplyScalar((room - d) / d * 1.15).applyQuaternion(toView);
  });
}

const ARM = /^(upperarm|lowerarm|hand|thumb|index|middle|ring|pinky)/, TOP = /^(head|neck)/;
type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
/**
 * Every opening of the cut body is closed: a loop of open edges gets a cap that moves with it, so nothing hollow is left to look into.
 * @param lidY rest height below which the trunk is kept, @param names bone names by index, @param sleeves meshes that keep only their sleeves
 */
export function firstPerson(meshes: THREE.SkinnedMesh[], names: readonly string[], lidY: number, sleeves: (m: THREE.SkinnedMesh) => boolean = () => false, handsOnly: (m: THREE.SkinnedMesh) => boolean = () => false): FirstPerson {
  const hand = names.map((n) => /^(hand|thumb|index|middle|ring|pinky)/.test(n)), arm = names.map((n) => ARM.test(n)), top = names.map((n) => TOP.test(n));
  const cuts: { mesh: THREE.SkinnedMesh; all: THREE.BufferGeometry; cut: THREE.BufferGeometry }[] = [];
  for (const mesh of meshes) {
    const g = mesh.geometry, p = g.attributes.position!, si = g.attributes.skinIndex!, sw = g.attributes.skinWeight!, idx = g.index!, tri: number[] = [], ok = new Uint8Array(p.count), bare = handsOnly(mesh), only = bare || sleeves(mesh); let wrist = 0, wn = 0;
    for (let i = 0; i < p.count; i++) {
      let a = 0, h = 0, f = 0; for (let k = 0; k < 4; k++) { const b = si.getComponent(i, k), w = sw.getComponent(i, k); if (hand[b]) f += w; if (arm[b]) a += w; if (top[b]) h += w; }
      ok[i] = a > 0.6 || (!only && h < 0.1 && p.getY(i) < lidY) ? 1 : 0; if (f > 0.45 && f < 0.55) { wrist += p.getY(i); wn++; }
    }
    if (bare && wn) for (let i = 0; i < p.count; i++) if (p.getY(i) > wrist / wn + 0.045) ok[i] = 0;
    for (let i = 0; i < idx.count; i += 3) { const a = idx.getX(i), b = idx.getX(i + 1), c = idx.getX(i + 2); if (ok[a] && ok[b] && ok[c]) tri.push(a, b, c); }
    cuts.push({ mesh, all: g, cut: capped(g, tri, lidY, names.map((n) => (ARM.test(n) ? (/_l$/.test(n) ? 1 : -1) : 0))) });
  }
  return {
    on(v) { flag.value = v ? 1 : 0; for (const c of cuts) { c.mesh.geometry = v ? c.cut : c.all; } },
    dispose() { flag.value = 0; for (const c of cuts) c.cut.dispose(); },
  };
}

function capped(g: THREE.BufferGeometry, tri: number[], lidY: number, sideOf: number[]): THREE.BufferGeometry {
  const p = g.attributes.position!, key = new Map<string, number>(), id = new Int32Array(p.count).fill(-1);
  const of = (i: number) => { if (id[i]! >= 0) return id[i]!; const k = `${Math.round(p.getX(i) * 2e4)},${Math.round(p.getY(i) * 2e4)},${Math.round(p.getZ(i) * 2e4)}`; let n = key.get(k); if (n === undefined) key.set(k, (n = i)); return (id[i] = n); };
  // an edge walked in one direction only is open
  const open = new Map<string, [number, number]>();
  for (let i = 0; i < tri.length; i += 3) for (let k = 0; k < 3; k++) { const a = of(tri[i + k]!), b = of(tri[i + ((k + 1) % 3)]!); if (a === b) continue; if (!open.delete(`${b},${a}`)) open.set(`${a},${b}`, [a, b]); }
  const next = new Map<number, number[]>(); for (const [a, b] of open.values()) { const l = next.get(a); if (l) l.push(b); else next.set(a, [b]); }
  const loops: number[][] = [];
  for (const start of [...next.keys()]) while (next.get(start)?.length) { const loop = [start]; let at = next.get(start)!.pop()!; for (let n = 0; at !== start && n < 5000; n++) { loop.push(at); const l = next.get(at); if (!l?.length) break; at = l.pop()!; } if (loop.length > 2) loops.push(loop); }
  const names = Object.keys(g.attributes), out: Record<string, number[]> = {}; for (const n of names) out[n] = [];
  let count = p.count; const push = (from: (n: string, k: number) => number) => { for (const n of names) for (let k = 0; k < g.attributes[n]!.itemSize; k++) out[n]!.push(from(n, k)); return count++; };
  const V0 = (i: number) => new THREE.Vector3().fromBufferAttribute(p, i), V = (i: number) => moved.get(i) ?? V0(i), index = [...tri];
  // the cut follows whole triangles: iron its zigzag out
  const moved = new Map<number, THREE.Vector3>();
  for (const loop of loops) { let q = loop.map(V0); for (let n = 0; n < 8; n++) q = q.map((v, k) => v.clone().multiplyScalar(0.5).addScaledVector(q[(k + 1) % q.length]!, 0.25).addScaledVector(q[(k + q.length - 1) % q.length]!, 0.25)); loop.forEach((i, k) => moved.set(i, q[k]!)); }
  // the big one is the trunk: seen from above it is the top of his belly, so it is laid out by angle and cannot fold over itself
  const trunk = loops.filter((l) => l.every((i) => Math.abs(p.getY(i) - lidY) < 0.06)).flat();
  for (const loop of loops) {
    if (trunk.includes(loop[0]!)) continue;
    const mid = new THREE.Vector3(), nor = new THREE.Vector3(); for (const i of loop) mid.add(V(i)); mid.divideScalar(loop.length);
    let rad = 0; loop.forEach((i, k) => { const a = V(i).sub(mid), b = V(loop[(k + 1) % loop.length]!).sub(mid); nor.add(b.cross(a)); rad += a.length() / loop.length; }); if (nor.lengthSq() < 1e-14) continue; nor.normalize();
    // bone weights of the middle: the average of the rim
    const si = g.attributes.skinIndex!, sw = g.attributes.skinWeight!, sum = new Map<number, number>(); for (const i of loop) for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w) sum.set(si.getComponent(i, k), (sum.get(si.getComponent(i, k)) ?? 0) + w); }
    const best = [...sum].sort((a, b) => b[1] - a[1]).slice(0, 4), tot = best.reduce((s, b) => s + b[1], 0), rise = rad > 0.07 ? 0.3 * rad : 0.12 * rad, rings = rad > 0.07 ? 4 : 1, rows: number[][] = [loop.map((i) => push((n, k) => (n === 'normal' ? V(i).sub(mid).normalize().multiplyScalar(0.6).add(nor).normalize().getComponent(k) : g.attributes[n]!.getComponent(i, k))))];
    for (let r = 1; r <= rings; r++) {
      const f = r / rings, c = Math.cos((f * Math.PI) / 2), s = Math.sin((f * Math.PI) / 2), row: number[] = [];
      for (const i of r === rings ? [loop[0]!] : loop) { const q = V(i).sub(mid).multiplyScalar(r === rings ? 0 : c), at = q.clone().add(mid).addScaledVector(nor, rise * s), nn = q.normalize().multiplyScalar(c * 0.6).add(nor).normalize();
        row.push(push((n, k) => { if (n === 'position') return at.getComponent(k); if (n === 'normal') return nn.getComponent(k); if (n === 'uv') return k ? at.z * 4 : at.x * 4; if (n === 'skinIndex') return r === rings ? best[k]?.[0] ?? 0 : si.getComponent(i, k); if (n === 'skinWeight') return r === rings ? (best[k]?.[1] ?? 0) / tot : sw.getComponent(i, k); return g.attributes[n]!.getComponent(i, k); })); }
      rows.push(row);
    }
    for (let r = 1; r <= rings; r++) loop.forEach((_, k) => { const n = (k + 1) % loop.length, a = rows[r - 1]![k]!, b = rows[r - 1]![n]!; if (r === rings) index.push(b, a, rows[r]![0]!); else index.push(b, a, rows[r]![k]!, b, rows[r]![k]!, rows[r]![n]!); });
  }
  if (trunk.length) {
    const N = 48, RINGS = 6, mid = new THREE.Vector3(); for (const i of trunk) mid.add(V0(i)); mid.divideScalar(trunk.length); mid.y = lidY - 0.02;
    const rim: (number | undefined)[] = new Array(N).fill(undefined), far = new Float32Array(N); for (const i of trunk) { const v = V0(i).sub(mid), k = (Math.round((Math.atan2(v.z, v.x) / (2 * Math.PI)) * N) + N) % N, d = Math.hypot(v.x, v.z); if (d > far[k]!) { far[k] = d; rim[k] = i; } }
    for (let n = 0; n < N; n++) for (let k = 0; k < N; k++) if (rim[k] === undefined && rim[(k + N - 1) % N] !== undefined) { rim[k] = rim[(k + N - 1) % N]; far[k] = far[(k + N - 1) % N]!; }
    const wide = [...far].map((_, k) => (far[(k + N - 1) % N]! + 2 * far[k]! + far[(k + 1) % N]!) / 4), rows: number[][] = [];
    for (let r = 0; r <= RINGS; r++) rows.push(wide.map((d, k) => { const a = (k / N) * 2 * Math.PI, f = r / RINGS, c = Math.cos((f * Math.PI) / 2), at = new THREE.Vector3(Math.cos(a) * d * c * 0.99, 0.055 * Math.sin((f * Math.PI) / 2), Math.sin(a) * d * c * 0.99).add(mid), nn = new THREE.Vector3(Math.cos(a) * c, 0.35 + f, Math.sin(a) * c).normalize(), i = rim[k]!, o = rim[(k + N / 2) % N]!;
      return push((n, q) => { if (n === 'position') return at.getComponent(q); if (n === 'normal') return nn.getComponent(q); if (n === 'uv') return g.attributes.uv!.getComponent(i, q) + (q ? -f * 0.04 : 0); return g.attributes[n]!.getComponent(n === 'color' || f < 0.5 ? i : o, q); }); }));
    for (let r = 0; r < RINGS; r++) for (let k = 0; k < N; k++) { const n = (k + 1) % N, a = rows[r]![k]!, b = rows[r]![n]!, c = rows[r + 1]![k]!, d = rows[r + 1]![n]!; index.push(a, c, b, b, c, d); }
  }
  const cut = new THREE.BufferGeometry(); // no face in it, so no face shapes either
  for (const n of names) { const a = g.attributes[n]! as Attr, whole = new Float32Array(p.count * a.itemSize + out[n]!.length); for (let i = 0; i < p.count; i++) for (let k = 0; k < a.itemSize; k++) whole[i * a.itemSize + k] = n === 'position' && moved.has(of(i)) ? moved.get(of(i))!.getComponent(k) : a.getComponent(i, k); whole.set(out[n]!, p.count * a.itemSize); cut.setAttribute(n, n === 'skinIndex' ? new THREE.Uint16BufferAttribute(whole, 4) : new THREE.BufferAttribute(whole, a.itemSize)); }
  const side = new Float32Array(count), si = cut.attributes.skinIndex!, sw = cut.attributes.skinWeight!; for (let i = 0; i < count; i++) for (let k = 0; k < 4; k++) side[i]! += sideOf[si.getComponent(i, k)]! * sw.getComponent(i, k);
  cut.setAttribute('fpSide', new THREE.BufferAttribute(side, 1));
  cut.setIndex(index); cut.boundingSphere = g.boundingSphere; return cut;
}
