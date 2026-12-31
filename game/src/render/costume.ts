import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { RagdomSkin } from 'ragdom/three';
import type { ActorId } from '../contract';

/** Clothes and hats made in code. Everything is modeled in the rest pose (facing +Z, feet at 0) and follows one bone, or is skinned. */
export interface Kit { root: THREE.Group; /** true while the camera is on his collar */ bodycam(on: boolean): void; headgear: THREE.Object3D[]; /** hats and buttons, each on one bone, for the shadow */ rigid: { geo: THREE.BufferGeometry; bone: number }[]; frame(): void; dispose(): void }

const std = (color: number, roughness = 0.8, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness: 0, ...extra });
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** a tube with a radius per point, optionally flattened, for hair, knots and ribbons */
function taper(points: THREE.Vector3[], radii: number[], flat = 1, ridges = 0, ring = 12): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points), n = 20, g = new THREE.TubeGeometry(curve, n, 1, ring), p = g.attributes.position!, c = v3(0, 0, 0), q = v3(0, 0, 0);
  for (let i = 0; i <= n; i++) {
    const u = i / n, f = u * (radii.length - 1), k = Math.min(radii.length - 2, Math.floor(f)), r = radii[k]! + (radii[k + 1]! - radii[k]!) * (f - k); curve.getPointAt(u, c);
    for (let j = 0; j <= ring; j++) { const o = i * (ring + 1) + j; q.fromBufferAttribute(p, o).sub(c).multiplyScalar(r * (ridges && j % 2 ? 1 - ridges : 1)); q.z *= flat; q.add(c); p.setXYZ(o, q.x, q.y, q.z); }
  }
  g.computeVertexNormals(); return g;
}

/** a skull-shaped shell with a hole for the face */
function hood(c: THREE.Vector3, r: THREE.Vector3, open: (d: THREE.Vector3) => boolean, fit?: THREE.Vector3[], pad = 0.01): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, 48, 36), p = g.attributes.position!, idx = g.index!, keep: number[] = [], d = v3(0, 0, 0);
  const cut = (i: number) => open(d.fromBufferAttribute(p, i));
  for (let i = 0; i < idx.count; i += 3) { const a = idx.getX(i), b = idx.getX(i + 1), e = idx.getX(i + 2); if (!(cut(a) || cut(b) || cut(e))) keep.push(a, b, e); }
  g.setIndex(keep);
  if (fit) { // as far out as the head itself reaches in each direction
    const rel = fit.map((q) => { const l = q.clone().sub(c), n = l.length(); return { u: l.divideScalar(n), n }; });
    for (let i = 0; i < p.count; i++) {
      d.fromBufferAttribute(p, i).normalize(); let far = 0; for (const q of rel) if (q.u.dot(d) > 0.988 && q.n > far) far = q.n;
      if (!far) far = 1 / Math.hypot(d.x / r.x, d.y / r.y, d.z / r.z) - pad; d.multiplyScalar(far + pad); p.setXYZ(i, d.x, d.y, d.z);
    }
    g.translate(c.x, c.y, c.z); g.computeVertexNormals(); return g;
  }
  g.scale(r.x, r.y, r.z); g.translate(c.x, c.y, c.z); g.computeVertexNormals(); return g;
}

function floral(ground: string): THREE.Texture {
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d')!; x.fillStyle = ground; x.fillRect(0, 0, 256, 256);
  let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 26; i++) {
    const px = r() * 256, py = r() * 256, z = 9 + r() * 12;
    x.fillStyle = ['#3f6b3a', '#5a7f3c'][i % 2]!; for (let k = 0; k < 3; k++) { x.beginPath(); x.ellipse(px + Math.cos(k * 2.1) * z, py + Math.sin(k * 2.1) * z, z * 0.6, z * 0.22, k * 2.1, 0, 7); x.fill(); }
    x.fillStyle = ['#e8b23a', '#f0e6d0', '#d9527a'][i % 3]!; for (let k = 0; k < 5; k++) { x.beginPath(); x.arc(px + Math.cos(k * 1.257) * z * 0.5, py + Math.sin(k * 1.257) * z * 0.5, z * 0.36, 0, 7); x.fill(); }
    x.fillStyle = '#5b1a1a'; x.beginPath(); x.arc(px, py, z * 0.24, 0, 7); x.fill();
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 1.4); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/** skin and cloth of the loaded models: [color, roughness] by material name */
const LOOK: Record<ActorId, [RegExp, number, number][]> = {
  hero: [[/base/, 0xdabca8, 0.72], [/worksuit/, 0xa39880, 0.9], [/shoes/, 0x4a352a, 0.6], [/short/, 0xd2cfc8, 0.85]],
  valya: [[/base/, 0xdcc3b6, 0.75], [/sweater/, 0x9a8a70, 0.95], [/dress/, 0xb9a9a0, 0.92], [/shoes/, 0x5a4a44, 0.7]],
  olga: [[/base/, 0xe4cabd, 0.68], [/kimono/, 0xb06a80, 0.8], [/flats/, 0xc77a92, 0.8]],
  tikhon: [[/base/, 0xdab9a4, 0.7], [/shirt/, 0xe6e0d2, 0.92], [/pants/, 0x54607a, 0.95], [/shoes/, 0x5d4a3c, 0.75], [/short/, 0x9a8f86, 0.9]],
  officer: [[/base/, 0xe0c8ba, 0.68], [/shirt/, 0x2b3448, 0.85], [/pants/, 0x2b3448, 0.85], [/shoes/, 0x15151a, 0.35], [/short/, 0x8a7a6a, 0.9]],
};

export function dress(id: ActorId, skin: RagdomSkin, body: THREE.SkinnedMesh): Kit {
  const lens: { mesh: THREE.Mesh; all: THREE.BufferGeometry; cut: THREE.BufferGeometry }[] = [];
  const root = new THREE.Group(), headgear: THREE.Object3D[] = [], made: THREE.Material[] = [], rigid: Kit['rigid'] = [], geos: THREE.BufferGeometry[] = [], follow: { o: THREE.Object3D; bone: THREE.Bone; inv: THREE.Matrix4 }[] = [];
  root.name = `costume:${id}`;
  const names = skin.bones.map((b) => b.name), bi = (n: string) => names.indexOf(n);
  const rest = (n: string) => new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().fromArray(skin.fit.fitWorld, bi(n) * 16));
  for (const m of skin.meshes) {
    const mat = (m.material as THREE.MeshStandardMaterial).clone(); made.push(mat); mat.metalness = 0; mat.envMapIntensity = 0.6;
    const l = LOOK[id].find((x) => x[0].test(mat.name)); if (l) { mat.color.setHex(l[1]); mat.roughness = l[2]; mat.roughnessMap = null; }
    if (/teeth|lash|brow|low-poly/.test(mat.name)) m.castShadow = false;
    if (/teeth/.test(mat.name)) mat.color.setHex(0xb8a27c);
    m.material = mat;
  }
  const named = (re: RegExp) => skin.meshes.find((m) => re.test((m.material as THREE.Material).name));

  const on = (bone: string, ...parts: THREE.Mesh[]) => {
    const g = new THREE.Group(); g.matrixAutoUpdate = false; const by = new Map<THREE.Material, THREE.BufferGeometry[]>();
    for (const p of parts) { p.updateMatrix(); const k = p.material as THREE.Material; by.set(k, [...(by.get(k) ?? []), p.geometry.applyMatrix4(p.matrix)]); }
    for (const [m, list] of by) { const one = mergeGeometries(list), o = new THREE.Mesh(one, m); o.castShadow = o.receiveShadow = true; g.add(o); rigid.push({ geo: one, bone: bi(bone) }); geos.push(one, ...list); made.push(m); }
    root.add(g); follow.push({ o: g, bone: skin.bones[bi(bone)]!, inv: new THREE.Matrix4().fromArray(skin.fit.fitInverse, bi(bone) * 16) }); return g;
  };
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); return o; };
  const weight = (g: THREE.BufferGeometry, i: number, bones: Set<number>) => { let w = 0; const a = g.attributes.skinIndex!, b = g.attributes.skinWeight!; for (let k = 0; k < 4; k++) if (bones.has(a.getComponent(i, k))) w += b.getComponent(i, k); return w; };
  /** drops loose scraps such as buckles, which look like lumps when blown up */
  const whole = (g: THREE.BufferGeometry, tri: number[]): number[] => {
    const p = g.attributes.position!, ids = new Map<string, number>(), id: number[] = [], up: number[] = [];
    for (let i = 0; i < p.count; i++) { const k = `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`; if (!ids.has(k)) { ids.set(k, up.length); up.push(up.length); } id.push(ids.get(k)!); }
    const find = (a: number) => { while (up[a] !== a) a = up[a] = up[up[a]!]!; return a; };
    for (let i = 0; i < tri.length; i += 3) { const a = find(id[tri[i]!]!); up[find(id[tri[i + 1]!]!)] = a; up[find(id[tri[i + 2]!]!)] = find(a); }
    const n = new Map<number, number>(); for (let i = 0; i < tri.length; i += 3) { const a = find(id[tri[i]!]!); n.set(a, (n.get(a) ?? 0) + 1); }
    const out: number[] = []; for (let i = 0; i < tri.length; i += 3) if (n.get(find(id[tri[i]!]!))! >= 260) out.push(tri[i]!, tri[i + 1]!, tri[i + 2]!);
    return out;
  };
  /** removes skin that clothes cover, so that it cannot show through */
  const bare = (gone: (w: (...b: string[]) => number, p: THREE.Vector3) => boolean, from: THREE.Mesh = body) => {
    if (from !== body) { from.geometry = from.geometry.clone(); geos.push(from.geometry); }
    const g = from.geometry, idx = g.index!, tri: number[] = [], v = v3(0, 0, 0), off: boolean[] = [];
    for (let i = 0; i < g.attributes.position!.count; i++) off.push(gone((...b) => weight(g, i, new Set(b.map(bi))), v.fromBufferAttribute(g.attributes.position!, i)));
    for (let i = 0; i < idx.count; i += 3) { const a = idx.getX(i), b = idx.getX(i + 1), c = idx.getX(i + 2); if (!(off[a] && off[b] && off[c])) tri.push(a, b, c); } g.setIndex(tri);
  };
  /** a second layer of cloth: the part of `from` that passes `keep`, blown up by `off` meters and skinned to the same bones */
  const shell = (from: THREE.SkinnedMesh, off: number | ((w: (...b: string[]) => number) => number), mat: THREE.Material, keep: (p: THREE.Vector3, w: (...b: string[]) => number) => boolean, clip?: (p: THREE.Vector3) => void) => {
    const src = from.geometry, p = src.attributes.position!, n = src.attributes.normal!, g = new THREE.BufferGeometry(), out = new Float32Array(p.count * 3), ok: boolean[] = [], v = v3(0, 0, 0), k = v3(0, 0, 0);
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const w = (...b: string[]) => weight(src, i, new Set(b.map(bi))); ok.push(keep(v, w)); k.fromBufferAttribute(n, i); v.addScaledVector(k, typeof off === 'number' ? off : off(w)); if (!ok[i]) clip?.(v); v.toArray(out, i * 3); }
    g.setAttribute('position', new THREE.BufferAttribute(out, 3)); for (const a of ['normal', 'uv', 'skinIndex', 'skinWeight']) if (src.attributes[a]) g.setAttribute(a, a === 'normal' ? src.attributes[a]!.clone() as THREE.BufferAttribute : src.attributes[a]!);
    const idx = src.index!, tri: number[] = []; for (let i = 0; i < idx.count; i += 3) { const a = idx.getX(i), b = idx.getX(i + 1), c = idx.getX(i + 2); if (clip ? ok[a] || ok[b] || ok[c] : ok[a] && ok[b] && ok[c]) tri.push(a, b, c); }
    g.setIndex(whole(src, tri)); const o = new THREE.SkinnedMesh(g, mat); o.bind(from.skeleton, new THREE.Matrix4()); o.frustumCulled = false; o.castShadow = o.receiveShadow = true; skin.object.add(o); geos.push(g); made.push(mat); return o;
  };

  // landmarks of this head, from its own vertices
  const bp = body.geometry.attributes.position!, headSet = new Set([bi('head')]), hv: THREE.Vector3[] = [];
  for (let i = 0; i < bp.count; i++) if (weight(body.geometry, i, headSet) > 0.6) hv.push(new THREE.Vector3().fromBufferAttribute(bp, i));
  const box = new THREE.Box3().setFromPoints(hv), nose = hv.reduce((a, b) => (b.z > a.z ? b : a)), top = box.max.y;
  const skull = hv.filter((p) => p.y > nose.y + 0.055), sb = new THREE.Box3().setFromPoints(skull), c = v3(0, nose.y + 0.04, (sb.min.z + sb.max.z) / 2), r = v3((sb.max.x - sb.min.x) / 2 + 0.002, top - c.y, (sb.max.z - sb.min.z) / 2);
  const scalp = hv.filter((q) => Math.abs(q.x) < sb.max.x + 0.004 || q.y > nose.y + 0.055);
  /** the frontmost point of a mesh near (x, y) */
  const front = (m: THREE.Mesh, x: number, y: number, rad = 0.03) => { const p = m.geometry.attributes.position!; let z = -1; for (let i = 0; i < p.count; i++) if (Math.hypot(p.getX(i) - x, p.getY(i) - y) < rad) z = Math.max(z, p.getZ(i)); return v3(x, y, z); };
  const chest = rest('spine_03'), neck = rest('neck_01'), hip = rest('pelvis');

  const cuffY = rest('hand_l').y + 0.012, sleeve = (p: THREE.Vector3, w: (...b: string[]) => number) => p.y > cuffY && w('upperarm_l', 'lowerarm_l', 'upperarm_r', 'lowerarm_r') > 0.4, cuff = (p: THREE.Vector3) => { p.y = Math.max(p.y, cuffY); };

  if (id === 'hero') {
    const hair = std(0x9b968c, 0.95), lip = nose.y - 0.018;
    const z0 = front(body, 0, lip - 0.004, 0.012).z, z1 = front(body, 0.035, lip - 0.012, 0.012).z;
    const half = (s: number) => mesh(taper([v3(0, lip, z0 + 0.004), v3(s * 0.018, lip - 0.001, z0 + 0.006), v3(s * 0.038, lip - 0.012, z1 + 0.006), v3(s * 0.053, lip - 0.034, z1 - 0.004)], [0.0105, 0.0135, 0.0115, 0.002], 0.8, 0.22, 16), hair);
    headgear.push(on('head', half(1), half(-1)));
    // headlamp on an elastic band
    const y = c.y + r.y * 0.3, k = Math.sqrt(1 - 0.09), band = new THREE.TorusGeometry(1, 0.07, 6, 48).rotateX(Math.PI / 2).scale(r.x * k + 0.013, 0.17, r.z * k + 0.013);
    const lampZ = c.z + r.z * k + 0.022, lamp = new THREE.CylinderGeometry(0.026, 0.022, 0.03, 20).rotateX(Math.PI / 2);
    headgear.push(on('head', mesh(band, std(0x7a1f1a, 0.9), 0, y, c.z), mesh(new THREE.BoxGeometry(0.06, 0.042, 0.018), std(0x222222, 0.5), 0, y, lampZ - 0.004), mesh(lamp, std(0x2b2b2b, 0.4, { metalness: 0.5 }), 0, y, lampZ + 0.012),
      mesh(new THREE.CircleGeometry(0.021, 20), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.3, 2) }), 0, y, lampZ + 0.0275)));
    // brown jacket, open in front: the overalls' chest plus his own arms, one layer out
    const suit = named(/worksuit/)!, cloth = std(0x5b3d28, 0.92, { side: THREE.DoubleSide }), hem = hip.y - 0.06;
    const gap = (p: THREE.Vector3) => 0.07 + Math.max(0, chest.y + 0.05 - p.y) * 0.09;
    const coat = shell(suit, (w) => 0.022 - 0.009 * Math.max(0, w('upperarm_l', 'upperarm_r', 'lowerarm_l', 'lowerarm_r') - 0.5) * 2, cloth, (p, w) => p.y > hem && w('head', 'neck_01') < 0.5 && !(p.z > chest.z && Math.abs(p.x) < gap(p)), (p) => { if (p.y < hem) p.y = hem; if (p.z > chest.z && Math.abs(p.x) < gap(p)) p.x = (p.x < 0 ? -1 : 1) * gap(p); });
    shell(body, 0.024, cloth, sleeve, cuff);
    bare((w) => w('upperarm_l', 'upperarm_r') > 0.5 || w('lowerarm_l', 'lowerarm_r') > 0.95);
    bare((w) => w('upperarm_l', 'upperarm_r', 'lowerarm_l', 'lowerarm_r') > 0.35, suit);
    // the bodycam sits at his collar: what would fill the lens is left out there
    for (const m of [coat, suit]) { const all = m.geometry, cut = all.clone(); geos.push(cut); const near = (i: number) => all.attributes.position!.getY(i) > neck.y - 0.17; const idx = all.index!, tri: number[] = []; for (let i = 0; i < idx.count; i += 3) { const a = idx.getX(i), b = idx.getX(i + 1), e = idx.getX(i + 2); if (!near(a) && !near(b) && !near(e)) tri.push(a, b, e); } cut.setIndex(tri); lens.push({ mesh: m, all, cut }); }
    // tie
    const ty = neck.y - 0.03, red = std(0x5e151a, 0.75), pts = [0, 0.09, 0.18, 0.27].map((d) => { const f = front(suit, 0, ty - d, 0.035); return v3(0, f.y, f.z + 0.012); });
    headgear.push(on('spine_03', mesh(taper(pts, [0.013, 0.02, 0.028, 0.03], 0.22, 0, 14), red), mesh(new THREE.SphereGeometry(0.015, 12, 10).scale(1.15, 1, 0.8), red, 0, ty + 0.006, pts[0]!.z + 0.004))); // left out of the bodycam: the knot sits in its lens
    // medal, on his left
    const at = front(suit, 0.115, chest.y + 0.03, 0.03), mz = at.z + 0.03;
    headgear.push(on('spine_03', mesh(new THREE.BoxGeometry(0.03, 0.034, 0.004), std(0x9c2a2a, 0.7), 0.115, at.y, mz), mesh(new THREE.BoxGeometry(0.008, 0.035, 0.005), std(0xd8c05a, 0.6), 0.115, at.y, mz),
      mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.005, 10).rotateX(Math.PI / 2), std(0xd9a531, 0.3, { metalness: 0.85 }), 0.115, at.y - 0.036, mz + 0.001)));
  }
  if (id === 'valya') {
    const cloth = std(0xffffff, 0.9, { side: THREE.DoubleSide, map: floral('#9c2430') }), R = v3(box.max.x, r.y + 0.014, r.z + 0.018);
    const chin = v3(0, box.min.y + 0.012, front(body, 0, box.min.y + 0.03, 0.02).z);
    const g = hood(c, R, (d) => (d.z > 0.4 && d.y < 0.66) || d.y < -0.9, hv, 0.013);
    const strap = (s: number) => mesh(taper([v3(s * R.x * 0.95, c.y - 0.02, c.z + R.z * 0.25), v3(s * R.x * 0.86, c.y - 0.085, c.z + R.z * 0.38), v3(s * 0.03, chin.y - 0.008, chin.z - 0.005), v3(0, chin.y - 0.014, chin.z + 0.004)], [0.03, 0.026, 0.014, 0.01], 0.45), cloth);
    const tail = (s: number) => mesh(taper([v3(0, chin.y - 0.012, chin.z + 0.008), v3(s * 0.025, chin.y - 0.035, chin.z + 0.016), v3(s * 0.045, chin.y - 0.075, chin.z + 0.012)], [0.007, 0.014, 0.019], 0.3), cloth);
    headgear.push(on('head', mesh(g, cloth), strap(1), strap(-1), tail(1), tail(-1), mesh(new THREE.SphereGeometry(0.014, 12, 10), cloth, 0, chin.y - 0.012, chin.z + 0.008)));
    // the sweater under the dress: thinner on the trunk, so it does not poke through
    const knit = named(/sweater/); if (knit) { shell(knit, (w) => (w('upperarm_l', 'lowerarm_l', 'upperarm_r', 'lowerarm_r', 'clavicle_l', 'clavicle_r', 'hand_l', 'hand_r') > 0.4 ? 0.004 : -0.012), knit.material as THREE.Material, () => true, undefined); knit.visible = false; }
    const gown = named(/dress/); if (gown) { shell(gown, 0.008, gown.material as THREE.Material, () => true); gown.visible = false; }
    bare((w) => w('upperarm_l', 'upperarm_r', 'clavicle_l', 'clavicle_r', 'spine_03', 'spine_02', 'spine_01') > 0.5 || w('lowerarm_l', 'lowerarm_r') > 0.93);
    // gray fringe
    headgear.push(on('head', mesh(hood(c, v3(r.x + 0.008, r.y + 0.008, r.z + 0.009), (d) => !(d.z > 0.3 && d.y > 0.52), hv, 0.006), std(0xa9a59c, 0.95))));
  }
  if (id === 'olga') {
    bare((w, p) => w('upperarm_l', 'upperarm_r', 'clavicle_l', 'clavicle_r') > 0.6 || (w('spine_03', 'spine_02', 'spine_01') > 0.5 && (p.z < chest.z + 0.03 || Math.abs(p.x) > 0.11)));
    const hair = std(0x6d3a22, 0.9), R = v3(r.x + 0.01, r.y + 0.01, r.z + 0.012), pink = std(0xe77fa6, 0.55), pin = std(0xc9c4bd, 0.35, { metalness: 0.8 });
    const parts: THREE.Mesh[] = [mesh(hood(c, R, (d) => (d.z > 0.3 + 0.3 * d.x * d.x && d.y < 0.6) || (d.z > 0.02 && d.y < -0.12) || d.y < -0.7, scalp, 0.013), hair)];
    const put = (theta: number, phi: number, len: number) => { // theta over the crown front to back, phi sideways
      const d = v3(Math.sin(phi), Math.cos(theta) * Math.cos(phi), Math.sin(theta) * Math.cos(phi)), pos = v3(d.x * (R.x + 0.012), d.y * (R.y + 0.012), d.z * (R.z + 0.012)).add(c);
      const along = v3(Math.cos(phi), -Math.sin(phi) * Math.cos(theta), -Math.sin(phi) * Math.sin(theta)), q = new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), along);
      for (const [g, m] of [[new THREE.CylinderGeometry(0.0165, 0.0165, len, 14, 1), pink], [new THREE.CylinderGeometry(0.0185, 0.0185, len * 0.55, 14, 1), hair], [new THREE.CylinderGeometry(0.0195, 0.0195, 0.004, 14, 1), pin]] as const) { const o = mesh(g, m, pos.x, pos.y, pos.z); o.quaternion.copy(q); parts.push(o); }
    };
    for (const th of [0.95, 0.5, 0.05, -0.42, -0.9, -1.4]) { put(th, 0, 0.062); if (th < 0.9) { put(th, 0.72, 0.052); put(th, -0.72, 0.052); } }
    headgear.push(on('head', ...parts));
  }
  if (id === 'tikhon') {
    // the T-shirt becomes an undershirt: no sleeves
    const shirt = named(/shirt/); if (shirt) { const o = shell(shirt, 0.002, shirt.material as THREE.Material, (_p, w) => w('upperarm_l', 'upperarm_r', 'clavicle_l', 'clavicle_r') < 0.62); shirt.visible = false; o.name = 'undershirt';
      // a belly that hangs over the belt
      const p = o.geometry.attributes.position!, n = o.geometry.attributes.normal!, by = hip.y + 0.13;
      for (let i = 0; i < p.count; i++) { const k = Math.max(0, n.getZ(i)) * Math.exp(-(((p.getY(i) - by) / 0.1) ** 2)); p.setZ(i, p.getZ(i) + 0.075 * k); p.setY(i, p.getY(i) - 0.02 * k); } o.geometry.computeVertexNormals(); }
  }
  if (id === 'officer') {
    const navy = std(0x2b3448, 0.85, { side: THREE.DoubleSide }), shirt = named(/shirt/)!, gold = std(0xc9a23c, 0.35, { metalness: 0.8 }), black = std(0x141416, 0.35);
    shell(shirt, 0.02, navy, (_p, w) => w('head', 'neck_01') < 0.7);
    shell(body, 0.012, navy, sleeve, cuff).castShadow = false;
    bare((w) => w('upperarm_l', 'upperarm_r', 'clavicle_l', 'clavicle_r', 'spine_03', 'spine_02', 'spine_01') > 0.6 || w('lowerarm_l', 'lowerarm_r') > 0.93); shirt.visible = false;
    const y = c.y + r.y * 0.5, crown = new THREE.CylinderGeometry(1.32, 1, 0.055, 40).scale(r.x + 0.008, 1, r.z + 0.008), lid = new THREE.SphereGeometry(1.32, 40, 8, 0, 6.3, 0, Math.PI / 2).scale(r.x + 0.008, 0.02, r.z + 0.008);
    const hatBand = new THREE.CylinderGeometry(1, 1, 0.04, 40, 1, true).scale(r.x + 0.01, 1, r.z + 0.01), visor = new THREE.CylinderGeometry(1, 1.0, 0.006, 32, 1, false, -1.15, 2.3).scale(r.x + 0.006, 1, r.z + 0.055);
    const peak = mesh(visor, black, 0, y - 0.018, c.z + 0.002); peak.rotation.x = 0.16;
    headgear.push(on('head', mesh(hatBand, std(0x8c1f24, 0.8), 0, y, c.z), mesh(crown, navy, 0, y + 0.045, c.z - 0.004), mesh(lid, navy, 0, y + 0.072, c.z - 0.004), peak, mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.008, 8).rotateX(Math.PI / 2), gold, 0, y + 0.035, c.z + r.z * 1.16 + 0.014)));
    const buttons = [0, 1, 2, 3].map((k) => { const f = front(shirt, 0, chest.y + 0.06 - k * 0.085, 0.03); return mesh(new THREE.SphereGeometry(0.011, 10, 8), gold, 0, f.y, f.z + 0.026); });
    on('spine_03', ...buttons);
    const sh = (s: 'l' | 'r') => { const a = rest(`upperarm_${s}`), o = mesh(new THREE.BoxGeometry(0.105, 0.01, 0.045), gold, a.x * 0.8, a.y + 0.045, a.z); o.rotation.z = s === 'l' ? -0.18 : 0.18; return o; };
    on('clavicle_l', sh('l')); on('clavicle_r', sh('r'));
  }

  return {
    root, headgear, rigid,
    bodycam(on) { for (const l of lens) l.mesh.geometry = on ? l.cut : l.all; },
    frame() { for (const f of follow) { f.o.matrix.multiplyMatrices(f.bone.matrixWorld, f.inv); f.o.matrixWorldNeedsUpdate = true; } },
    dispose() { root.removeFromParent(); for (const g of geos) g.dispose(); for (const m of new Set(made)) m.dispose(); },
  };
}
