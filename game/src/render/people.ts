import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
// @ts-expect-error three ships no types for this file
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';
import { RagdomSkinSource, type RagdomSkin } from 'ragdom/three';
import type { ActorId, Ctx, FlatId, Side, Vec3 } from '../contract';
import { ROOM } from '../layout';
import type { NpcViewX } from '../npc/types';
import * as sound from '../audio/index';
import { ease, safeStep } from './ease';
import { activeMode, cameraPose } from '../camera/index';
import { floats, shadowOf, thin, type Cast } from './cast-low';
import { firstPersonFor, loadFirstPerson, type FirstPerson } from './herobody';
import { atLeast } from './quality';
import { clothMaterial, eyeMaterial, hairMaterial, skinMaterial, type Cloth, type Eyes } from './skinfx';

/**
 * The people at Medium and High. Bodies, draped clothes and strands come from tools/art/people (Blender); surfaces from skinfx.ts.
 * The physics moves the bones; here they get joints that do not collapse, fingers, faces, eyes that look at things, and breath.
 */
const MODEL: Record<ActorId, string> = { hero: 'gennady', valya: 'valya', olga: 'olga', tikhon: 'tikhon', officer: 'officer' };
const HOME: Partial<Record<ActorId, FlatId>> = { valya: 'f11', tikhon: 'f12', olga: 'f13' };
const IRIS: Record<ActorId, [number, number]> = { hero: [0x5f86a0, 1], valya: [0x6b8a72, 0.6], olga: [0x5c4326, 0.35], tikhon: [0x7a6a3a, 0.8], officer: [0x6f7f8c, 0.7] };
const FINGERS = ['thumb', 'index', 'middle', 'ring', 'pinky'] as const;
/** joints whose skin follows halfway: [parent, child] */
const JOINTS: [string, string][] = ['l', 'r'].flatMap((s) => [['clavicle', 'upperarm'], ['upperarm', 'lowerarm'], ['lowerarm', 'hand'], ['thigh', 'calf'], ['calf', 'foot']].map(([a, b]) => [`${a}_${s}`, `${b}_${s}`] as [string, string]).concat([['pelvis', `thigh_${s}`]]));

type Bend = [thumb: number, index: number, middle: number, ring: number, pinky: number];
const HANDS = { rest: [0.25, 0.16, 0.24, 0.32, 0.4], open: [0.05, 0.02, 0.03, 0.05, 0.08], reach: [0.1, 0.12, 0.16, 0.2, 0.26], ready: [0.35, 0.42, 0.48, 0.52, 0.56], fist: [0.8, 0.95, 0.97, 1, 1], point: [0.75, 0.02, 0.9, 0.95, 1], phone: [0.5, 0.5, 0.55, 0.55, 0.62], grip: [0.75, 0.78, 0.82, 0.85, 0.9], hook: [0.5, 0.72, 0.76, 0.78, 0.8], wave: [0.02, 0.0, 0.02, 0.04, 0.05] } satisfies Record<string, Bend>;

interface Finger { bones: number[]; rest: THREE.Matrix4[]; pivot: THREE.Vector3[]; axis: THREE.Vector3; thumb: boolean }
interface Hand { bone: number; inv: THREE.Matrix4; fingers: Finger[]; bend: number[] }
interface Half { parent: number; child: number; pivot: THREE.Vector3; bone: THREE.Bone }
interface Source { def: any; source: RagdomSkinSource; morphs: Map<number, { names: string[]; attrs: THREE.BufferAttribute[] }>; halves: [number, number][]; lods: Map<number, THREE.BufferGeometry> }
interface Mood { anger: number; fear: number; surprise: number; joy: number; sad: number }
interface Actor {
  id: ActorId; character: any; skin: RagdomSkin; faces: THREE.SkinnedMesh[]; hands: Record<Side, Hand>; halves: Half[]; inv: THREE.Matrix4[]; skeleton: THREE.Skeleton; head: number; chest: number;
  eyes: Eyes; dart: THREE.Vector2; dartT: number; blinkT: number; blink: number;
  headParts: THREE.Object3D[]; fp: FirstPerson | null; hidden: boolean; shade: THREE.SkinnedMesh; ball: THREE.Sphere; pelvis: THREE.Matrix4; swap: { mesh: THREE.Mesh; full: THREE.BufferGeometry; less: THREE.BufferGeometry }[]; far: boolean; mats: THREE.Material[];
  talk: number; mouth: number; e: Mood; seed: number; breath: number; /** the chest as the physics left it */ ribs: THREE.Matrix4; ribbed: THREE.Matrix4;
}
const m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4(), m3 = new THREE.Matrix4(), chain = new THREE.Matrix4(), hm = new THREE.Matrix4(), dp = new THREE.Matrix4(), dc = new THREE.Matrix4(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), v = new THREE.Vector3(), w = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1);
const clamp = THREE.MathUtils.clamp;
const PICS = ['twill', 'wool', 'knit', 'terry', 'cord', 'pores', 'strands', 'floral', 'scarf', 'suit', 'suit_n', 'shoes', 'shoes_n', 'hair_dark', 'lashes', 'teeth', 'tongue', 'boots', 'dress', 'feltboots', 'feltboots_n', 'slip_t', 'slip_t_n', 'slip_o', 'slip_o_n', 'print'];

export async function createPeople(ctx: Ctx, scene: THREE.Scene, progress?: (part: number) => void): Promise<Cast & { has: Set<ActorId> }> {
  const high = atLeast('high'), base = 'models/hi/', names = Object.values(MODEL), roots = new Map<string, THREE.Object3D>(), T = new Map<string, THREE.Texture>(), tl = new THREE.TextureLoader(), gl = new GLTFLoader();
  const pics = [...PICS, ...names.flatMap((n) => [`skin_${n}`, `skin_${n}_n`])], all = pics.length + names.length; let got = 0; const tick = () => progress?.(++got / all);
  await Promise.all([MeshoptSimplifier.ready, loadFirstPerson(), ...names.map((n) => gl.loadAsync(`${base}${n}.glb`).then((g) => { roots.set(n, g.scene); }, () => console.warn(`cast: no ${n} at this quality, the light one stands in`)).then(tick)), ...pics.map((n) => tl.loadAsync(`${base}${n}.webp`).then((t) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = high ? 8 : 4; t.flipY = false; if (!/_n$|^(twill|wool|knit|terry|cord|pores)$/.test(n)) t.colorSpace = THREE.SRGBColorSpace; T.set(n, t);
  }, () => { if (!n.startsWith('skin_')) throw new Error(`missing picture ${n}`); }).then(tick))]);
  const has = new Set((Object.keys(MODEL) as ActorId[]).filter((id) => roots.has(MODEL[id]) && T.has(`skin_${MODEL[id]}`))); if (!has.size) throw new Error('no people at this quality');
  const t_ = (n: string) => T.get(n)!;
  const cloth = (color: number, weave: string, repeat: number, depth: number, rough = 0.92, more: Partial<Cloth> = {}) => clothMaterial({ color, rough, weave: t_(weave), repeat, depth, ...more, sheen: high ? more.sheen : 0 });
  const plain = (color: number, roughness: number, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness, vertexColors: true });
  const painted = (n: string, color: number, roughness: number) => new THREE.MeshStandardMaterial({ map: t_(n), normalMap: T.get(`${n}_n`) ?? null, color, roughness, vertexColors: true });
  const surface = (id: ActorId, kind: string): THREE.Material => {
    switch (kind) {
      case 'skin': return skinMaterial(t_(`skin_${MODEL[id]}`), t_(`skin_${MODEL[id]}_n`), t_('pores'), high);
      case 'lashes': { const m = new THREE.MeshStandardMaterial({ map: t_('lashes'), color: id === 'hero' || id === 'valya' ? 0x6a6258 : 0x1a1412, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.8 }); m.alphaToCoverage = true; return m; }
      case 'teeth': return new THREE.MeshPhysicalMaterial({ map: t_('teeth'), color: id === 'hero' ? 0xb99a62 : 0xcdbb94, roughness: 0.3, vertexColors: true });
      case 'tongue': return new THREE.MeshPhysicalMaterial({ map: t_('tongue'), color: 0xb87a74, roughness: 0.35, vertexColors: true });
      case 'cards:gray': return hairMaterial(t_('strands'), 0xbdb7aa, true);
      case 'cards:dark': return hairMaterial(t_('strands'), id === 'officer' ? 0x7a6b5b : 0x75645a, true);
      case 'cards:red': return hairMaterial(t_('strands'), 0x9c4a22, true);
      case 'hair:dark': return hairMaterial(t_('hair_dark'), 0x8d7a68, false);
      case 'hair:roll': return plain(0x7d3a1c, 0.5);
      case 'suit': return new THREE.MeshStandardMaterial({ map: t_('suit'), normalMap: t_('suit_n'), color: 0x93897a, roughness: 0.93, vertexColors: true });
      case 'jacket': return cloth(0x7a5a40, 'twill', 13, 0.3, 0.93, { side: THREE.DoubleSide, sheen: 0.25, bump: 0.45 });
      case 'print': return new THREE.MeshStandardMaterial({ map: t_('print'), roughness: 0.95, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      case 'wire': return plain(0x2a6a8c, 0.45);
      case 'tie': return cloth(0x6b1a1e, 'twill', 12, 0.2, 0.6);
      case 'greatcoat': return cloth(0x59605a, 'wool', 9, 0.4, 0.98, { side: THREE.DoubleSide, sheen: 0.4, bump: 1 });
      case 'capcloth': return cloth(0x59605a, 'wool', 9, 0.35, 0.95, { sheen: 0.4 });
      case 'trousers': return cloth(0x2c3036, 'twill', 6, 0.25);
      case 'vest': return cloth(0xcfc8b6, 'knit', 9, 0.3, 0.95, { side: THREE.DoubleSide });
      case 'tracksuit': return cloth(0x27405e, 'knit', 14, 0.22, 0.8, { sheen: 0.3 });
      case 'cardigan': return cloth(0x6e4a58, 'knit', 8, 0.4, 0.98, { side: THREE.DoubleSide, sheen: 0.4, bump: 0.7 });
      case 'dress': return new THREE.MeshStandardMaterial({ map: t_('dress'), color: 0x7f8896, roughness: 0.93, side: THREE.DoubleSide, vertexColors: true });
      case 'apron': return cloth(0xf2ead8, 'twill', 8, 0.16, 0.9, { map: t_('floral'), side: THREE.DoubleSide });
      case 'scarf': return cloth(0xffffff, 'twill', 9, 0.18, 0.85, { map: t_('scarf'), side: THREE.DoubleSide, sheen: 0.3 });
      case 'robe': return cloth(0xc77f96, 'terry', 8, 0.42, 1, { side: THREE.DoubleSide, sheen: 0.6, bump: 1.4 });
      case 'curler': return plain(0xe98bb0, 0.45);
      case 'shoes': return painted('shoes', 0x7d6a5c, 0.6);
      case 'boots': return painted('boots', 0x2a2624, 0.32);
      case 'feltboots': return painted('feltboots', 0x5b5551, 0.85);
      case 'slippers': return id === 'olga' ? painted('slip_o', 0xd08aa0, 0.85) : painted('slip_t', 0x7a5a46, 0.9);
      case 'gold': return plain(0xcaa040, 0.32, 0.9);
      case 'steel': return plain(0xb8bcc0, 0.3, 0.9);
      case 'red': return plain(0x8a1d20, 0.8);
      case 'black': return plain(0x1c1c1e, 0.5);
      case 'leather': return cloth(0x3a2418, 'wool', 6, 0.15, 0.45, { bump: 0.35 });
      case 'patent': return new THREE.MeshPhysicalMaterial({ color: 0x0c0c0e, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.08, side: THREE.DoubleSide });
      case 'bone': return plain(0x3a2a1c, 0.4);
      case 'white': return plain(0xe8e6de, 0.8);
      case 'lens': return new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 4.7, 4.1) });
      default: console.warn(`cast: no surface for ${kind}`); return plain(0x888888, 0.9);
    }
  };

  const sources = new Map<string, Source>(), actors = new Map<ActorId, Actor>(); let t = 0, gone = false, shock = 0, puff = 0, grimace = 0;

  /** Fit one model to the physics rig, carry its face shapes over (ragdom drops them) and give its joints half-way bones. */
  function sourceFor(name: string, def: any): Source {
    const old = sources.get(name); if (old && old.def === def) return old;
    const root = roots.get(name)!, source = RagdomSkinSource.fromModel(root, def), fit = source.makeFit(), morphs: Source['morphs'] = new Map(), list: THREE.SkinnedMesh[] = [];
    root.updateMatrixWorld(true); root.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) list.push(o as THREE.SkinnedMesh); });
    list.forEach((b, part) => {
      const g = b.geometry; if (!g.morphAttributes.position?.length) return;
      const n = g.attributes.position!.count, read = (a: any, size: number) => { const r = new Float32Array(n * size); for (let i = 0; i < n; i++) for (let k = 0; k < size; k++) r[i * size + k] = a.getComponent(i, k); return r; };
      const pos = read(g.attributes.position, 3), si = read(g.attributes.skinIndex, 4), sw = read(g.attributes.skinWeight, 4), world = (p: Float32Array) => { const r = new Float32Array(p.length); for (let i = 0; i < n; i++) v.fromArray(p, i * 3).applyMatrix4(b.bindMatrix).toArray(r, i * 3); return r; };
      const still = new Float32Array(fit.bake(world(pos), si, sw, 4).positions), dict = Object.entries(b.morphTargetDictionary ?? {});
      const attrs = g.morphAttributes.position.map((a) => { const d = read(a, 3); for (let i = 0; i < d.length; i++) d[i]! += pos[i]!; const moved = new Float32Array(fit.bake(world(d), si, sw, 4).positions); for (let i = 0; i < moved.length; i++) moved[i]! -= still[i]!; return new THREE.BufferAttribute(moved, 3); });
      morphs.set(part, { names: attrs.map((_, k) => dict.find((e) => e[1] === k)?.[0] ?? String(k)), attrs });
    });
    roundShoulders(source, fit);
    // skin near a joint turns half as far as the limb, so elbows and shoulders keep their volume
    const bone = (n: string) => source.boneNames.indexOf(n), halves = JOINTS.map(([a, b]) => [bone(a), bone(b)] as [number, number]).filter(([a, b]) => a >= 0 && b >= 0), nb = source.boneCount;
    for (const { geometry: g } of source.parts) {
      const si = g.attributes.skinIndex!, sw = g.attributes.skinWeight!, n = si.count, I = new Uint16Array(n * 4), W = new Float32Array(n * 4), sum = new Map<number, number>();
      for (let i = 0; i < n; i++) {
        sum.clear(); for (let k = 0; k < 4; k++) { const x = sw.getComponent(i, k), b = si.getComponent(i, k); if (x > 0) sum.set(b, (sum.get(b) ?? 0) + x); }
        halves.forEach(([a, b], h) => { const x = Math.min(sum.get(a) ?? 0, sum.get(b) ?? 0); if (x < 0.02) return; sum.set(a, sum.get(a)! - x); sum.set(b, sum.get(b)! - x); sum.set(nb + h, 2 * x); });
        const top = [...sum].sort((p, q) => q[1] - p[1]).slice(0, 4), tot = top.reduce((s, x) => s + x[1], 0) || 1; top.forEach(([b, x], k) => { I[i * 4 + k] = b; W[i * 4 + k] = x / tot; });
      }
      g.setAttribute('skinIndex', new THREE.BufferAttribute(I, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(W, 4));
    }
    const lods: Source['lods'] = new Map(); source.parts.forEach((p, i) => {
      const n = (p.geometry.index?.count ?? 0) / 3, m = morphs.get(i); if (m) { p.geometry.morphAttributes.position = m.attrs; p.geometry.morphTargetsRelative = true; }
      if (n < 1500 || /cards/.test((p.material as THREE.Material).name)) return;
      const less = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(p.geometry.attributes)) less.setAttribute(k, a); less.morphAttributes = p.geometry.morphAttributes; less.morphTargetsRelative = p.geometry.morphTargetsRelative;
      less.setIndex(new THREE.BufferAttribute(thin(p.geometry.index!.array, floats(p.geometry.attributes.position! as THREE.BufferAttribute), n * 0.3, 0.02), 1)); lods.set(i, less);
    });
    const made = { def, source, morphs, halves, lods }; sources.set(name, made); return made;
  }

  function make(id: ActorId, character: any): Actor {
    const s = sourceFor(MODEL[id], character.rig.def), { source } = s, skin = source.instantiate(character, { parent: scene }); skin.object.name = `cast:${id}`;
    const bone = (n: string) => source.boneNames.indexOf(n), rest = (i: number) => new THREE.Matrix4().fromArray(skin.fit.fitWorld, i * 16), at = (i: number) => new THREE.Vector3().setFromMatrixPosition(rest(i)), inv = source.boneNames.map((_, i) => new THREE.Matrix4().fromArray(skin.fit.fitInverse, i * 16));
    const halves = s.halves.map(([parent, child]): Half => { const b = new THREE.Bone(); b.matrixAutoUpdate = b.matrixWorldAutoUpdate = false; b.name = `half_${source.boneNames[child]}`; return { parent, child, pivot: at(child), bone: b }; });
    const skeleton = new THREE.Skeleton([...skin.bones, ...halves.map((h) => h.bone)], [...inv, ...halves.map(() => new THREE.Matrix4())]), ball = new THREE.Sphere(new THREE.Vector3(), 1.45), mats: THREE.Material[] = [], swap: Actor['swap'] = [], faces: THREE.SkinnedMesh[] = [], headParts: THREE.Object3D[] = [], kinds = skin.meshes.map((m) => (m.material as THREE.Material).name.replace(/\.\d+$/, ''));
    let eyes: Eyes | null = null; const collar = at(bone('neck_01')).y - 0.12;
    skin.meshes.forEach((m, i) => {
      const kind = kinds[i]!; let mat: THREE.Material;
      if (kind === 'eyes') { const e = eyeMaterial(...IRIS[id]); mat = e.material; eyes = e.eyes; const p = m.geometry.attributes.position!, b = new THREE.Box3(); for (let k = 0; k < p.count; k++) if (p.getX(k) > 0) b.expandByPoint(v.fromBufferAttribute(p, k)); b.getCenter(e.eyes.center.value); } else mat = surface(id, kind);
      mat.name = kind; mats.push(mat); m.material = mat; m.name = kind; m.bind(skeleton, new THREE.Matrix4()); m.frustumCulled = true; m.boundingSphere = ball; m.castShadow = !/eyes|lashes|teeth|tongue|cards:|lens|gold|steel/.test(kind); m.receiveShadow = kind !== 'lens';
      const mo = s.morphs.get(i); m.updateMorphTargets(); if (mo) { m.morphTargetDictionary = Object.fromEntries(mo.names.map((n, k) => [n, k])); faces.push(m); }
      const less = s.lods.get(i); if (less) swap.push({ mesh: m, full: m.geometry, less });
      const p = m.geometry.attributes.position!; let low = 1e9; for (let k = 0; k < p.count; k += 7) low = Math.min(low, p.getY(k)); if (id === 'hero' && (/^(tie|gold|red|bone|print)$/.test(kind) || (low > collar && kind !== 'skin'))) headParts.push(m);
    });
    const hand = (sd: 'l' | 'r'): Hand => {
      const b = bone(`hand_${sd}`), palm = new THREE.Vector3(sd === 'l' ? -1 : 1, 0, 0);
      const fingers = FINGERS.map((f): Finger | null => {
        const bones = [1, 2, 3].map((k) => bone(`${f}_0${k}_${sd}`)); if (bones.some((i) => i < 0)) return null;
        const dir = at(bones[2]!).sub(at(bones[0]!)).normalize(), into = f === 'thumb' ? at(bone(`middle_01_${sd}`)).addScaledVector(palm, 0.05).sub(at(bones[1]!)).normalize() : palm;
        return { bones, rest: bones.map(rest), pivot: bones.map(at), axis: dir.cross(into).normalize(), thumb: f === 'thumb' };
      }).filter((f): f is Finger => !!f);
      return { bone: b, inv: rest(b).invert(), fingers, bend: [...HANDS.rest] };
    };
    const shade = shadowOf(skin, { rigid: [] } as never, high ? 5200 : 3200, collar - 0.05); shade.bind(skeleton, new THREE.Matrix4()); shade.frustumCulled = true; shade.boundingSphere = ball; for (const m of skin.meshes) m.castShadow = false; skin.object.add(shade);
    const fp = id === 'hero' ? firstPersonFor({ meshes: skin.meshes.filter((m) => !headParts.includes(m)), headParts, names: skeleton.bones.map((b) => b.name), bones: skeleton.bones, restY: (n) => at(bone(n)).y }) : null;
    return { id, character, skin, faces, hands: { L: hand('l'), R: hand('r') }, halves, inv, skeleton, head: bone('head'), chest: bone('spine_03'), eyes: eyes ?? eyeMaterial(0, 0).eyes, dart: new THREE.Vector2(), dartT: 0, blinkT: 1 + Math.random() * 3, blink: 0, headParts, fp, hidden: false, shade, ball, pelvis: skin.bones[bone('pelvis')]!.matrixWorld, swap, far: false, mats, talk: 0, mouth: 0, e: { anger: 0, fear: 0, surprise: 0, joy: 0, sad: 0 }, seed: id.length * 1.7 + id.charCodeAt(0), breath: 0, ribs: new THREE.Matrix4(), ribbed: new THREE.Matrix4() };
  }
  function drop(a: Actor) { a.fp?.dispose(); a.shade.geometry.dispose(); a.skeleton.dispose(); a.skin.dispose(); for (const m of a.mats) m.dispose(); }

  function body(a: Actor, dt: number, effort: number) {
    const B = a.skin.bones; a.breath += dt * (1.5 + effort * 2.6); // ribs widen, more after a fall or a shout
    const k = 1 + (0.008 + 0.014 * effort) * Math.sin(a.breath), rest = m2.copy(a.inv[a.chest]!); m1.copy(rest).invert(); // scale about the chest's own rest place, in rest axes
    v.setFromMatrixPosition(m1); m3.makeTranslation(v.x, v.y, v.z).scale(w.set(k, 1, 1 + (k - 1) * 1.6)).multiply(m1.makeTranslation(-v.x, -v.y, -v.z)); m1.copy(rest).multiply(m3).multiply(hm.copy(rest).invert()); const M = B[a.chest]!.matrixWorld; if (!M.equals(a.ribbed)) a.ribs.copy(M); M.multiplyMatrices(a.ribs, m1); a.ribbed.copy(M);
    for (const h of a.halves) {
      dp.multiplyMatrices(B[h.parent]!.matrixWorld, a.inv[h.parent]!); dc.multiplyMatrices(B[h.child]!.matrixWorld, a.inv[h.child]!);
      qa.setFromRotationMatrix(dp).slerp(qb.setFromRotationMatrix(dc), 0.5); v.copy(h.pivot).applyMatrix4(dc); w.copy(h.pivot).applyQuaternion(qa); h.bone.matrixWorld.compose(v.sub(w), qa, ONE);
    }
  }
  function curl(a: Actor, side: Side, pose: Bend, dt: number, live = 0) {
    const h = a.hands[side]; hm.multiplyMatrices(a.skin.bones[h.bone]!.matrixWorld, h.inv);
    h.fingers.forEach((f, i) => {
      const want = clamp(pose[i]! + live * 0.12 * Math.sin(t * 5.1 + i * 1.3 + a.seed), 0, 1); h.bend[i] = ease(h.bend[i]!, want, 13 - i, dt); chain.copy(hm);
      for (let k = 0; k < 3; k++) { const p = f.pivot[k]!, ang = h.bend[i]! * (f.thumb ? [0.35, 0.65, 0.8][k]! : [1.15, 1.5, 0.95][k]!); m1.makeTranslation(p.x, p.y, p.z); m2.makeRotationAxis(f.axis, ang); m3.makeTranslation(-p.x, -p.y, -p.z); chain.multiply(m1).multiply(m2).multiply(m3); a.skin.bones[f.bones[k]!]!.matrixWorld.multiplyMatrices(chain, f.rest[k]!); }
    });
  }
  function set(a: Actor, name: string, x: number) { for (const m of a.faces) { const i = m.morphTargetDictionary?.[name]; if (i !== undefined && m.morphTargetInfluences) m.morphTargetInfluences[i] = x; } }

  /** eyes on a world point, both turning in on it, with the small jumps eyes make. Returns how far they look up or down. */
  function gaze(a: Actor, at: Vec3 | null, dt: number): number {
    a.dartT -= dt; if (a.dartT < 0) { a.dartT = 0.35 + Math.random() * 1.5; a.dart.set((Math.random() - 0.5) * 0.09, (Math.random() - 0.5) * 0.05); if (!at && Math.random() < 0.4) a.dart.multiplyScalar(5); }
    const c = a.eyes.center.value; hm.multiplyMatrices(a.skin.bones[a.head]!.matrixWorld, a.inv[a.head]!).invert(); let mean = 0; if (at) v.set(...at).applyMatrix4(hm); else v.set(0, c.y, 5);
    for (const [i, s] of [1, -1].entries()) {
      w.set(v.x - c.x * s, v.y - c.y, v.z - c.z).normalize(); if (w.z < 0.15) w.set(Math.sign(w.x) * 0.6, w.y, 0.8).normalize();
      const g = a.eyes.gaze.value[i]!; g.x = ease(g.x, clamp(Math.atan2(w.x, w.z) + a.dart.x, -0.52, 0.52), 32, dt); g.y = ease(g.y, clamp(Math.asin(clamp(w.y, -1, 1)) + a.dart.y, -0.42, 0.34), 32, dt); mean += g.y / 2;
    }
    return mean;
  }
  function face(a: Actor, want: Mood, down: number, heavy: number, dt: number, shocked: boolean) {
    const e = a.e; for (const k of Object.keys(e) as (keyof Mood)[]) e[k] = ease(e[k], want[k], 7, dt);
    a.talk = Math.max(0, a.talk - dt); const level = (sound as any).talkLevel?.(a.id) as number | undefined;
    const say = level !== undefined && level > 0.01 ? Math.min(1, level * 1.5) : a.talk > 0 ? 0.2 + 0.75 * Math.abs(Math.sin(t * 11.3 + a.seed) * Math.sin(t * 4.7 + a.seed * 2)) : 0; a.mouth = ease(a.mouth, say, 26, dt);
    const m = a.mouth, vowel = 0.5 + 0.5 * Math.sin(t * 6.1 + a.seed * 3), shout = m * (0.55 + 0.6 * e.anger);
    set(a, 'mouth-open', clamp(shocked ? 0.75 : shout + e.fear * 0.22 + e.surprise * 0.45, 0, 1.05)); set(a, 'mouth-pursing', m * (1 - vowel) * 0.55 * (1 - e.anger)); set(a, 'mouth-retraction', clamp(m * vowel * 0.5 + e.fear * 0.5 + (shocked ? 0.9 : 0), 0, 1));
    set(a, 'mouth-corner-puller', e.joy * 0.95); set(a, 'mouth-depression', clamp(e.anger * 0.45 + e.sad * 0.8, 0, 1)); set(a, 'mouth-elevation', m * e.anger * 0.7); set(a, 'mouth-compression', e.anger * (1 - Math.min(1, m * 2)) * 0.6);
    set(a, 'nose-compression', e.anger * 0.6 * (0.6 + 0.4 * m)); set(a, 'nose-left-elevation', e.anger * 0.5); set(a, 'nose-right-elevation', e.anger * (0.35 + 0.35 * m));
    const beat = m * 0.22 * Math.sin(t * 7.7 + a.seed); // brows talk too
    for (const s of ['left', 'right']) { set(a, `eyebrows-${s}-down`, clamp(e.anger * 1.05 - beat, 0, 1.1)); set(a, `eyebrows-${s}-inner-up`, clamp(e.fear * 0.9 + e.sad * 0.9, 0, 1)); set(a, `eyebrows-${s}-up`, clamp(e.surprise + beat + heavy * (s === 'left' ? 0.7 : 0.1), 0, 1)); }
    a.blinkT -= dt * (1 + e.fear * 1.5); if (a.blinkT < 0) { a.blinkT = 1.6 + Math.random() * 3.8; a.blink = 1; } a.blink = Math.max(0, a.blink - dt * 6.5); const shut = a.blink > 0 ? Math.sin(Math.min(1, a.blink) * Math.PI) : 0;
    const wide = clamp(e.fear * 0.7 + e.surprise * 0.9 + e.anger * 0.35 + (shocked ? 1 : 0), 0, 1), lid = clamp(Math.max(shut, (heavy * 0.42 + e.joy * 0.18 + clamp(-down, 0, 0.4) * 0.6) * (1 - wide)), 0, 1);
    for (const s of ['left', 'right']) { set(a, `eye-${s}-closure`, Math.min(1, lid * (s === 'right' && heavy > 0.5 ? 1.25 : 1))); set(a, `eye-${s}-opened-up`, wide * (1 - shut)); set(a, `eye-${s}-slit`, e.anger * 0.3 * (1 - wide)); }
    a.eyes.pupil.value = ease(a.eyes.pupil.value, 0.16 + 0.06 * e.fear + (shocked ? 0.08 : 0), 3, dt);
  }

  const off = [ctx.bus.on('subtitle', (e) => { const a = actors.get(e.who); if (a) a.talk = Math.min(4, e.sec * 0.8); }), ctx.bus.on('hero:shock', () => { shock = 0.9; }), ctx.bus.on('hero:fall', () => { puff = 1; }), ctx.bus.on('hero:drink', () => { grimace = 1.6; })];
  const indoors = (n: NpcViewX) => { const f = HOME[n.id]; return !!f && (n.pos[2] < ROOM.minZ - 0.1 || Math.abs(n.pos[0]) > ROOM.maxX + 0.1) && ctx.world.doorOpen(f) < 0.01; };
  function actor(id: ActorId, character: any, visible: boolean): Actor | null {
    if (!character || !has.has(id)) return null; let a = actors.get(id) ?? null; if (a && a.character !== character) { drop(a); actors.delete(id); a = null; } if (!a) { a = make(id, character); actors.set(id, a); character.sample?.(1); }
    a.skin.visible = visible; a.ball.center.setFromMatrixPosition(a.pelvis); return a;
  }
  /** plainer meshes far from the lens, or while the wide fisheye picture is drawn */
  const detail = (a: Actor, less: boolean) => { if (a.far === less) return; a.far = less; for (const s of a.swap) s.mesh.geometry = less ? s.less : s.full; };
  const eye = new THREE.Vector3(), FAR = high ? 9 : 4, moodOf = (n: Partial<NpcViewX>): Mood => n.emotion ?? { anger: n.mood === 'furious' ? 1 : n.mood === 'angry' ? 0.7 : 0.35 * (n.anger ?? 0), fear: n.mood === 'scared' ? 0.9 : 0, surprise: 0, joy: 0, sad: n.mood === 'pleading' ? 0.8 : 0 };

  return {
    has,
    wide(on) { for (const a of actors.values()) if (a.skin.visible && a.id !== 'hero') detail(a, on || a.ball.center.distanceTo(eye) > FAR); },
    frame(_alpha, dt) {
      if (gone) return; dt = safeStep(dt); t += dt; shock = Math.max(0, shock - dt); puff = Math.max(0, puff - dt * 0.2); grimace = Math.max(0, grimace - dt); eye.set(...cameraPose(ctx).pos);
      const h = actor('hero', (ctx.sim as any).heroCharacter, true);
      if (h) {
        const hero = ctx.hero as any, pose = (s: Side): Bend => { if (shock > 0) return HANDS.fist; if (ctx.hero.held(s)) return HANDS.grip; if (hero.target?.(s)?.ready) return HANDS.ready; if (s === 'L' ? ctx.input.handL : ctx.input.handR) return HANDS.reach; return ctx.hero.fallen ? HANDS.open : HANDS.rest; };
        body(h, dt, puff); curl(h, 'L', pose('L'), dt, 0.3); curl(h, 'R', pose('R'), dt, 0.3);
        const st = ctx.state.stage / 3, down = gaze(h, ctx.state.phase === 'play' ? hero.aimPoint?.() ?? null : null, dt);
        face(h, { anger: grimace > 0 ? 0.6 : 0.08, fear: ctx.hero.fallen ? 0.5 : 0, surprise: shock > 0 ? 1 : 0, joy: grimace > 0 ? 0 : 0.12 + st * 0.3, sad: 0 }, down, grimace > 0.8 ? 1 : st * 0.9, dt, shock > 0); if (hero.sip > 0) set(h, 'mouth-pursing', 0.9);
        const hide = activeMode(ctx) === 'bodycam'; if (hide !== h.hidden) { h.hidden = hide; h.shade.geometry.setDrawRange(0, hide ? h.shade.userData.low : Infinity); h.fp?.on(hide); for (const o of h.headParts) o.visible = !hide; }
      }
      for (const n of ctx.npc.list() as NpcViewX[]) {
        const a = actor(n.id, n.character, n.visible && !indoors(n)); if (!a || !a.skin.visible) continue;
        const mood = moodOf(n), g = n.gesture as string, closed = (s: Side) => n.grip === s || n.grip === 'both';
        const right: Bend = closed('R') ? HANDS.hook : n.holding === 'phone' || g === 'phone' || g === 'film' ? HANDS.phone : n.holding ? HANDS.grip : g === 'point' || g === 'wag' ? HANDS.point : g === 'reach' || g === 'offer' ? HANDS.reach : /gasp|dismiss|swat|clap|shove|afraid/.test(g) ? HANDS.wave : mood.anger > 0.6 ? HANDS.fist : HANDS.rest;
        const left: Bend = closed('L') ? HANDS.hook : g === 'film' ? HANDS.phone : /reach|carry|shrug|plead|gasp|clap|shove|afraid|talk/.test(g) ? HANDS.reach : mood.anger > 0.6 ? HANDS.fist : HANDS.rest;
        if (n.talk > 0.5) a.talk = Math.max(a.talk, 0.15);
        body(a, dt, clamp(mood.anger * 0.6 + mood.fear, 0, 1)); curl(a, 'R', right, dt, 0.5); curl(a, 'L', left, dt, 0.5); face(a, mood, gaze(a, n.gaze ?? ctx.hero.head(), dt), 0, dt, false); detail(a, a.ball.center.distanceTo(eye) > FAR);
      }
    },
    dispose() {
      gone = true; for (const f of off) f(); for (const a of actors.values()) drop(a); actors.clear(); for (const s of sources.values()) { for (const g of s.lods.values()) g.dispose(); s.source.dispose(); } for (const x of T.values()) x.dispose();
      for (const m of roots.values()) m.traverse((o) => { const s = o as THREE.Mesh; if (s.isMesh) { s.geometry.dispose(); (s.material as THREE.Material).dispose(); } });
    },
  };
}

/** Fitted to the physics rig the shoulders come out square and high. Press them down into a slope, normals too. */
function roundShoulders(source: RagdomSkinSource, fit: { fitWorld: Float64Array }) {
  const at = source.boneNames.indexOf('upperarm_l') * 16, sx = Math.abs(fit.fitWorld[at + 12]!), sy = fit.fitWorld[at + 13]!, y0 = sy - 0.06, S = THREE.MathUtils.smoothstep, skip = new Set(['head', 'neck_01'].map((n) => source.boneNames.indexOf(n)));
  for (const { geometry: g } of source.parts) {
    const p = g.attributes.position!, n = g.attributes.normal!, si = g.attributes.skinIndex!, sw = g.attributes.skinWeight!;
    for (let i = 0; i < p.count; i++) {
      let neck = 0; for (let k = 0; k < 4; k++) if (skip.has(si.getComponent(i, k))) neck += sw.getComponent(i, k); if (neck > 0.9) continue;
      const x = p.getX(i), y = p.getY(i), out = Math.abs(x), k = 0.6 * S(out, 0.05, 0.19) * (1 - neck);
      if (y > y0 && k > 0) { p.setY(i, y0 + (y - y0) * (1 - k)); w.set(n.getX(i) + Math.sign(x) * 0.35 * k, n.getY(i) / (1 - k * 0.7), n.getZ(i)).normalize(); n.setXYZ(i, w.x, w.y, w.z); }
      if (y > sy - 0.24 && out > sx) p.setX(i, Math.sign(x) * (sx + (out - sx) * (1 - 0.28 * S(y, sy - 0.24, sy - 0.05))));
    }
    p.needsUpdate = n.needsUpdate = true;
  }
}
