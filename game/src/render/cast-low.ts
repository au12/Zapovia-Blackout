import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
// @ts-expect-error three ships no types for this file
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';
import { RagdomSkinSource, type RagdomSkin } from 'ragdom/three';
import type { ActorId, Ctx, FlatId, NpcView, Side } from '../contract';
import { ROOM } from '../layout';
import type { NpcViewX } from '../npc/types';
import { activeMode } from '../camera/index';
import { SHADOW } from './batch';
import { dress, type Kit } from './costume';
import { firstPersonFor, loadFirstPerson, type FirstPerson } from './herobody';

/**
 * The people at Low quality. Each body is a decimated MakeHuman character fitted to its ragdom skeleton. The physics moves the bones
 * (core calls sim.sample before the frame); here we add what the physics does not know: fingers, faces and clothes.
 */
type Model = 'gennady' | 'valya' | 'olga' | 'tikhon';
const MODEL: Record<ActorId, Model> = { hero: 'gennady', valya: 'valya', olga: 'olga', tikhon: 'tikhon', officer: 'tikhon' };
const HOME: Partial<Record<ActorId, FlatId>> = { valya: 'f11', tikhon: 'f12', olga: 'f13' };
const FINGERS = ['thumb', 'index', 'middle', 'ring', 'pinky'] as const;

interface Finger { bones: number[]; rest: THREE.Matrix4[]; pivot: THREE.Vector3[]; axis: THREE.Vector3; thumb: boolean }
interface Hand { bone: number; inv: THREE.Matrix4; fingers: Finger[]; curl: number }
interface Actor {
  id: ActorId; character: any; skin: RagdomSkin; kit: Kit; face: THREE.SkinnedMesh; hands: Record<Side, Hand>;
  fp: FirstPerson | null; full: THREE.BufferGeometry; headParts: THREE.Object3D[]; hidden: boolean;
  /** where he is, for culling */ ball: THREE.Sphere; pelvis: THREE.Matrix4; /** lighter meshes for the fisheye's wide picture */ light: { mesh: THREE.Mesh; full: THREE.BufferGeometry; less: THREE.BufferGeometry }[]; extra: THREE.BufferGeometry[]; shade: THREE.SkinnedMesh;
  talk: number; mouth: number; anger: number;
}

const m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4(), m3 = new THREE.Matrix4(), chain = new THREE.Matrix4(), hm = new THREE.Matrix4();
const ease = (a: number, b: number, k: number, dt: number) => a + (b - a) * (1 - Math.exp(-k * dt));

/** fewer triangles over the same vertices */
export function thin(index: ArrayLike<number>, pos: Float32Array, want: number, error: number): Uint32Array { return MeshoptSimplifier.simplify(Uint32Array.from(index), pos, 3, Math.floor(want) * 3, error)[0] as Uint32Array; }
export const floats = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): Float32Array => { const r = new Float32Array(a.count * 3); for (let i = 0; i < a.count; i++) { r[i * 3] = a.getX(i); r[i * 3 + 1] = a.getY(i); r[i * 3 + 2] = a.getZ(i); } return r; };
/** One light body for the lamps to see: skin, clothes and hats together, position only. */
export function shadowOf(skin: RagdomSkin, kit: Kit, want: number, collar: number): THREE.SkinnedMesh {
  const pos: number[] = [], si: number[] = [], sw: number[] = [], idx: number[] = [];
  const add = (g: THREE.BufferGeometry, bone: number) => { const at = pos.length / 3, p = g.attributes.position!, x = g.index, a = g.attributes.skinIndex, b = g.attributes.skinWeight; for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); for (let k = 0; k < 4; k++) { si.push(bone < 0 ? a!.getComponent(i, k) : k ? 0 : bone); sw.push(bone < 0 ? b!.getComponent(i, k) : k ? 0 : 1); } } for (let i = 0, n = x?.count ?? p.count; i < n; i++) idx.push(at + (x ? x.getX(i) : i)); };
  for (const o of skin.object.children) { const m = o as THREE.SkinnedMesh; if (m.isSkinnedMesh && m.visible && m.castShadow) add(m.geometry, -1); } for (const r of kit.rigid) add(r.geo, r.bone);
  // what is above the collar comes last, so that the bodycam can leave it out of the light on the panel
  const all = thin(idx, new Float32Array(pos), want, 0.02), less: number[] = [], top: number[] = []; for (let i = 0; i < all.length; i += 3) (Math.max(pos[all[i]! * 3 + 1]!, pos[all[i + 1]! * 3 + 1]!, pos[all[i + 2]! * 3 + 1]!) > collar ? top : less).push(all[i]!, all[i + 1]!, all[i + 2]!);
  const low = less.length; less.push(...top); const to = new Map<number, number>(), P: number[] = [], I: number[] = [], W: number[] = [];
  const index = less.map((i) => { let n = to.get(i); if (n === undefined) { to.set(i, (n = to.size)); P.push(pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!); for (let k = 0; k < 4; k++) { I.push(si[i * 4 + k]!); W.push(sw[i * 4 + k]!); } } return n; });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(I, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(W, 4)); g.setIndex(index);
  const o = new THREE.SkinnedMesh(g, SHADE); o.bind(skin.meshes[0]!.skeleton, new THREE.Matrix4()); o.castShadow = true; o.layers.set(SHADOW); o.name = 'shadow'; o.userData.low = low; return o;
}
const SHADE = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });

export interface Cast { /** lighter people while the fisheye's wide picture is drawn */ wide(on: boolean): void; frame(alpha: number, dt: number): void; dispose(): void }

/** Resolves when the people are loaded (or failed to). */
export async function createCastLow(ctx: Ctx, scene: THREE.Scene, progress?: (part: number) => void): Promise<Cast> {
  const loader = new GLTFLoader(), models = new Map<Model, THREE.Object3D>();
  const sources = new Map<string, { def: any; source: RagdomSkinSource; morphs: THREE.BufferAttribute[]; names: string[] }>();
  const actors = new Map<ActorId, Actor>();
  let t = 0, gone = false;

  let got = 0; const names = [...new Set(Object.values(MODEL))];
  await Promise.all([MeshoptSimplifier.ready, loadFirstPerson(), ...names.map((name) => loader.loadAsync(`models/${name}.glb`).then((g) => { models.set(name, g.scene); }, (e) => console.error(`cast: ${name}`, e)).then(() => progress?.(++got / names.length)))]);

  /** Fit one model to one rig, and carry the face shapes over, which ragdom's binding drops. */
  function sourceFor(name: Model, root: THREE.Object3D, def: any) {
    const old = sources.get(name);
    if (old && old.def === def) return old;
    const source = RagdomSkinSource.fromModel(root, def), fit = source.makeFit();
    let base: THREE.SkinnedMesh | null = null;
    root.traverse((o) => { const s = o as THREE.SkinnedMesh; if (s.isSkinnedMesh && s.geometry.morphAttributes.position?.length) base = s; });
    settleShoulders(source, fit);
    const morphs: THREE.BufferAttribute[] = [], names: string[] = [];
    if (base) {
      const b = base as THREE.SkinnedMesh, g = b.geometry, n = g.attributes.position!.count, v = new THREE.Vector3();
      const read = (a: any, size: number) => { const r = new Float32Array(n * size); for (let i = 0; i < n; i++) for (let k = 0; k < size; k++) r[i * size + k] = a.getComponent(i, k); return r; };
      const pos = read(g.attributes.position, 3), si = read(g.attributes.skinIndex, 4), sw = read(g.attributes.skinWeight, 4);
      const world = (p: Float32Array) => { const r = new Float32Array(p.length); for (let i = 0; i < n; i++) v.fromArray(p, i * 3).applyMatrix4(b.bindMatrix).toArray(r, i * 3); return r; };
      const still = fit.bake(world(pos), si, sw, 4).positions;
      g.morphAttributes.position!.forEach((a, k) => {
        const d = read(a, 3); for (let i = 0; i < d.length; i++) d[i]! += pos[i]!;
        const moved = fit.bake(world(d), si, sw, 4).positions; for (let i = 0; i < moved.length; i++) moved[i]! -= still[i]!;
        morphs.push(new THREE.BufferAttribute(moved, 3));
        names.push(Object.entries(b.morphTargetDictionary ?? {}).find((e) => e[1] === k)?.[0] ?? String(k));
      });
    }
    const made = { def, source, morphs, names }; sources.set(name, made); return made;
  }

  function make(id: ActorId, character: any): Actor | null {
    const root = models.get(MODEL[id]); if (!root) return null;
    const { source, morphs, names } = sourceFor(MODEL[id], root, character.rig.def);
    const skin = source.instantiate(character, { parent: scene });
    skin.object.name = `cast:${id}`; for (const m of skin.meshes) m.skeleton = skin.meshes[0]!.skeleton; // one set of bones to upload
    const bone = (n: string) => source.boneNames.indexOf(n);
    const face = skin.meshes.find((m) => (m.material as THREE.Material).name === 'base') ?? skin.meshes[0]!;
    // own geometry, so that face shapes and the headless index belong to this actor
    const full = face.geometry.clone(); full.morphAttributes.position = morphs; full.morphTargetsRelative = true;
    face.geometry = full; face.updateMorphTargets();
    face.morphTargetDictionary = Object.fromEntries(names.map((n, i) => [n, i]));
        const kit = dress(id, skin, face); scene.add(kit.root);
    const headParts: THREE.Object3D[] = [...kit.headgear, ...skin.meshes.filter((m) => /brow|lash|low-poly|teeth|short|bob/.test((m.material as THREE.Material).name))];
    const hand = (s: 'l' | 'r'): Hand => {
      const b = bone(`hand_${s}`), rest = (i: number) => new THREE.Matrix4().fromArray(skin.fit.fitWorld, i * 16), at = (i: number) => new THREE.Vector3().setFromMatrixPosition(rest(i));
      // arms hang at rest: palms face the thighs
      const palm = new THREE.Vector3(s === 'l' ? -1 : 1, 0, 0);
      const fingers = FINGERS.map((f): Finger | null => {
        const bones = [1, 2, 3].map((k) => bone(`${f}_0${k}_${s}`)); if (bones.some((i) => i < 0)) return null;
        const dir = at(bones[2]!).sub(at(bones[0]!)).normalize(), into = f === 'thumb' ? at(bone(`middle_01_${s}`)).addScaledVector(palm, 0.05).sub(at(bones[1]!)).normalize() : palm;
        return { bones, rest: bones.map(rest), pivot: bones.map(at), axis: dir.cross(into).normalize(), thumb: f === 'thumb' };
      }).filter((f): f is Finger => !!f);
      return { bone: b, inv: rest(b).invert(), fingers, curl: 0.2 };
    };
    // culled as a ball around the pelvis; the shadow is one light mesh
    const ball = new THREE.Sphere(new THREE.Vector3(), 1.45), light: Actor['light'] = [], shade = shadowOf(skin, kit, 3200, new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().fromArray(skin.fit.fitWorld, bone('neck_01') * 16)).y - 0.17); skin.object.add(shade);
    for (const o of skin.object.children) { const m = o as THREE.SkinnedMesh; if (!m.isSkinnedMesh) continue; m.frustumCulled = true; m.boundingSphere = ball; if (m === shade) continue; m.castShadow = false;
      const n = (m.geometry.index?.count ?? 0) / 3; if (id === 'hero' || !m.visible || n < 1200) continue;
      const less = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(m.geometry.attributes)) less.setAttribute(k, a); less.morphAttributes = m.geometry.morphAttributes; less.morphTargetsRelative = m.geometry.morphTargetsRelative;
      less.setIndex(new THREE.BufferAttribute(thin(m.geometry.index!.array, floats(m.geometry.attributes.position!), n * 0.4, 0.02), 1)); light.push({ mesh: m, full: m.geometry, less }); }
    let fp: FirstPerson | null = null;
    if (id === 'hero') {
      const body = (skin.object.children as THREE.SkinnedMesh[]).filter((m) => m.isSkinnedMesh && m !== shade && m.visible && !headParts.includes(m)); for (const m of body) if (skin.meshes.includes(m)) m.name = (m.material as THREE.Material).name; else m.name = 'jacket';
      fp = firstPersonFor({ meshes: body, headParts, names: [...source.boneNames], bones: skin.bones, restY: (n) => skin.fit.fitWorld[bone(n) * 16 + 13]! });
    }
    return { fp, ball, shade, pelvis: skin.bones[bone('pelvis')]!.matrixWorld, light, extra: [shade.geometry, ...light.map((l) => l.less)], id, character, skin, kit, face, hands: { L: hand('l'), R: hand('r') }, full, headParts, hidden: false, talk: 0, mouth: 0, anger: 0 };
  }

  function drop(a: Actor) { for (const g of a.extra) g.dispose(); a.kit.dispose(); a.skin.dispose(); a.full.dispose(); a.fp?.dispose(); }

  function curl(a: Actor, h: Hand, want: number, dt: number) {
    h.curl = ease(h.curl, want, 14, dt);
    hm.multiplyMatrices(a.skin.bones[h.bone]!.matrixWorld, h.inv);
    for (const f of h.fingers) {
      chain.copy(hm);
      for (let k = 0; k < 3; k++) {
        const p = f.pivot[k]!, ang = h.curl * (f.thumb ? 0.55 : [1.15, 1.45, 0.9][k]!);
        m1.makeTranslation(p.x, p.y, p.z); m2.makeRotationAxis(f.axis, ang); m3.makeTranslation(-p.x, -p.y, -p.z);
        chain.multiply(m1).multiply(m2).multiply(m3);
        a.skin.bones[f.bones[k]!]!.matrixWorld.multiplyMatrices(chain, f.rest[k]!);
      }
    }
  }

  function set(a: Actor, name: string, v: number) { const i = a.face.morphTargetDictionary?.[name]; if (i !== undefined && a.face.morphTargetInfluences) a.face.morphTargetInfluences[i] = v; }
  function express(a: Actor, anger: number, scared: number, dt: number, seed: number) {
    a.talk = Math.max(0, a.talk - dt); a.anger = ease(a.anger, anger, 5, dt);
    const chatter = a.talk > 0 ? 0.25 + (0.35 + 0.4 * a.anger) * Math.abs(Math.sin(t * 11 + seed) * Math.sin(t * 4.3 + seed * 2)) + 0.25 * a.anger : scared * 0.3;
    a.mouth = ease(a.mouth, chatter, 25, dt);
    set(a, 'mouth-open', a.mouth); set(a, 'mouth-depression', a.anger * 0.6);
    set(a, 'eyebrows-left-down', a.anger); set(a, 'eyebrows-right-down', a.anger);
    set(a, 'eyebrows-left-inner-up', scared); set(a, 'eyebrows-right-inner-up', scared);
    const blink = (t * 0.27 + seed * 0.37) % 1 < 0.035 ? 1 : 0;
    // the hero's lids get heavy with drink
    const lid = Math.max(blink, a.id === 'hero' ? ctx.state.stage * 0.14 : 0);
    set(a, 'eye-left-closure', lid); set(a, 'eye-right-closure', lid);
  }

  const stop = ctx.bus.on('subtitle', (e) => { const a = actors.get(e.who); if (a) a.talk = Math.min(4, e.sec * 0.8); });

  /** at home behind a closed door: nobody can see them, so don't draw them */
  const indoors = (n: NpcView) => { const f = HOME[n.id]; return !!f && (n.pos[2] < ROOM.minZ - 0.1 || Math.abs(n.pos[0]) > ROOM.maxX + 0.1) && ctx.world.doorOpen(f) < 0.01; };

  function frameActor(id: ActorId, character: any, visible: boolean, dt: number): Actor | null {
    if (!character) return null;
    let a = actors.get(id) ?? null;
    if (a && a.character !== character) { drop(a); actors.delete(id); a = null; }
    if (!a) { a = make(id, character); if (!a) return null; actors.set(id, a); character.sample?.(1); }
    a.skin.visible = visible; a.kit.root.visible = visible; a.ball.center.setFromMatrixPosition(a.pelvis);
    return a;
  }

  return {
    wide(on) { for (const a of actors.values()) if (a.skin.visible) for (const l of a.light) l.mesh.geometry = on ? l.less : l.full; },
    frame(_alpha, dt) {
      if (gone) return;
      dt = Math.min(dt, 0.1); t += dt;
      const h = frameActor('hero', (ctx.sim as any).heroCharacter, true, dt);
      if (h) {
        const closed = (s: Side) => { if (ctx.hero.held(s)) return 0.9; const near = (ctx.hero as any).target?.(s); return near?.ready ? 0.55 : (s === 'L' ? ctx.input.handL : ctx.input.handR) ? 0.08 : 0.25; };
        curl(h, h.hands.L, closed('L'), dt); curl(h, h.hands.R, closed('R'), dt);
        express(h, 0, ctx.hero.fallen ? 0.6 : 0, dt, 1); h.kit.frame();
        const hide = activeMode(ctx) === 'bodycam';
        if (hide !== h.hidden) { h.hidden = hide; h.fp?.on(hide); h.shade.geometry.setDrawRange(0, hide ? h.shade.userData.low : Infinity); for (const o of h.headParts) o.visible = !hide; }
      }
      for (const n of ctx.npc.list() as (NpcView & Partial<NpcViewX>)[]) {
        const a = frameActor(n.id, n.character, n.visible && !indoors(n), dt); if (!a) continue;
        const angry = n.mood === 'furious' ? 1 : n.mood === 'angry' ? 0.75 : 0.35 * (n.anger ?? 0);
        const pointing = n.gesture === 'point' || n.gesture === 'wag';
        curl(a, a.hands.L, 0.25 + 0.4 * a.anger, dt); curl(a, a.hands.R, n.holding ? 0.8 : pointing ? 0.75 : 0.25 + 0.4 * a.anger, dt);
        express(a, angry, n.mood === 'scared' || n.mood === 'pleading' ? 0.8 : 0, dt, n.id.length * 1.7); a.kit.frame();
      }
    },
    dispose() {
      gone = true; stop();
      for (const a of actors.values()) drop(a);
      for (const s of sources.values()) s.source.dispose();
      for (const m of models.values()) m.traverse((o) => { const s = o as THREE.Mesh; if (s.isMesh) { s.geometry.dispose(); const mat = s.material as THREE.MeshStandardMaterial; mat.map?.dispose(); mat.normalMap?.dispose(); mat.dispose(); } });
      actors.clear();
    },
  };
}

/** The models stand with arms out. Hanging them down for the rig bunches the shoulders up to the ears, so press them back. */
function settleShoulders(source: RagdomSkinSource, fit: { fitWorld: Float64Array }) {
  const i = source.boneNames.indexOf('upperarm_l'), sx = Math.abs(fit.fitWorld[i * 16 + 12]!), sy = fit.fitWorld[i * 16 + 13]!, y0 = sy - 0.05;
  const skip = new Set(['head', 'neck_01'].map((n) => source.boneNames.indexOf(n)));
  for (const part of source.parts) {
    const g = part.geometry, p = g.attributes.position!, si = g.attributes.skinIndex!, sw = g.attributes.skinWeight!;
    for (let v = 0; v < p.count; v++) {
      let neck = 0; for (let k = 0; k < 4; k++) if (skip.has(si.getComponent(v, k))) neck += sw.getComponent(v, k);
      const x = p.getX(v), y = p.getY(v), out = Math.abs(x); if (neck > 0.9) continue;
      const w = THREE.MathUtils.smoothstep(out, 0.07, 0.15) * (1 - neck);
      if (y > y0) p.setY(v, y - (y - y0) * 0.52 * w);
      if (y > sy - 0.25 && out > sx) p.setX(v, Math.sign(x) * (sx + (out - sx) * (1 - 0.3 * THREE.MathUtils.smoothstep(y, sy - 0.25, sy - 0.05))));
    }
    p.needsUpdate = true;
  }
}
