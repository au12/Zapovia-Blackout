import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RagdomSkinSource, type RagdomSkin } from 'ragdom/three';
import type { ActorId, Ctx, FlatId, NpcView, Side } from '../contract';
import { ROOM } from '../layout';
import type { NpcViewX } from '../npc/types';
import { activeMode } from '../camera/index';
import { dress, type Kit } from './costume';

/**
 * The people. Each body is a decimated MakeHuman character fitted to its ragdom skeleton. The physics moves the bones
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
  full: THREE.BufferGeometry; headless: THREE.BufferGeometry; headParts: THREE.Object3D[]; hidden: boolean;
  talk: number; mouth: number; anger: number;
}

const m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4(), m3 = new THREE.Matrix4(), chain = new THREE.Matrix4(), hm = new THREE.Matrix4();
const ease = (a: number, b: number, k: number, dt: number) => a + (b - a) * (1 - Math.exp(-k * dt));

export interface Cast { frame(alpha: number, dt: number): void; dispose(): void }

/** Resolves when the people are loaded (or failed to). */
export async function createCast(ctx: Ctx, scene: THREE.Scene): Promise<Cast> {
  const loader = new GLTFLoader(), models = new Map<Model, THREE.Object3D>();
  const sources = new Map<string, { def: any; source: RagdomSkinSource; morphs: THREE.BufferAttribute[]; names: string[] }>();
  const actors = new Map<ActorId, Actor>();
  let t = 0, gone = false;

  await Promise.all([...new Set(Object.values(MODEL))].map((name) => loader.loadAsync(`models/${name}.glb`).then((g) => { models.set(name, g.scene); }, (e) => console.error(`cast: ${name}`, e))));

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
    skin.object.name = `cast:${id}`;
    const bone = (n: string) => source.boneNames.indexOf(n);
    const face = skin.meshes.find((m) => (m.material as THREE.Material).name === 'base') ?? skin.meshes[0]!;
    // own geometry, so that face shapes and the headless index belong to this actor
    const full = face.geometry.clone(); full.morphAttributes.position = morphs; full.morphTargetsRelative = true;
    face.geometry = full; face.updateMorphTargets();
    face.morphTargetDictionary = Object.fromEntries(names.map((n, i) => [n, i]));
    const head = bone('head'), si = full.attributes.skinIndex!, sw = full.attributes.skinWeight!;
    const onHead = (i: number) => { let w = 0; for (let k = 0; k < 4; k++) if (si.getComponent(i, k) === head) w += sw.getComponent(i, k); return w > 0.5; };
    const kit = dress(id, skin, face); scene.add(kit.root);
    const headless = full.clone(), idx = full.index!, keep: number[] = [];
    for (let i = 0; i < idx.count; i += 3) { const a = idx.getX(i), b = idx.getX(i + 1), c = idx.getX(i + 2); if (!(onHead(a) && onHead(b) && onHead(c))) keep.push(a, b, c); }
    headless.setIndex(keep);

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
    return { id, character, skin, kit, face, hands: { L: hand('l'), R: hand('r') }, full, headless, headParts, hidden: false, talk: 0, mouth: 0, anger: 0 };
  }

  function drop(a: Actor) { a.kit.dispose(); a.skin.dispose(); a.full.dispose(); a.headless.dispose(); }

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
    a.skin.visible = visible; a.kit.root.visible = visible;
    return a;
  }

  return {
    frame(_alpha, dt) {
      if (gone) return;
      dt = Math.min(dt, 0.1); t += dt;
      const h = frameActor('hero', (ctx.sim as any).heroCharacter, true, dt);
      if (h) {
        const closed = (s: Side) => { if (ctx.hero.held(s)) return 0.9; const near = (ctx.hero as any).target?.(s); return near?.ready ? 0.55 : (s === 'L' ? ctx.input.handL : ctx.input.handR) ? 0.08 : 0.25; };
        curl(h, h.hands.L, closed('L'), dt); curl(h, h.hands.R, closed('R'), dt);
        express(h, 0, ctx.hero.fallen ? 0.6 : 0, dt, 1); h.kit.frame();
        const hide = activeMode(ctx) === 'bodycam';
        if (hide !== h.hidden) { h.hidden = hide; h.kit.bodycam(hide); h.face.geometry = hide ? h.headless : h.full; for (const o of h.headParts) o.visible = !hide; }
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
