/**
 * The contract every module builds against. Owned by the orchestrator: propose changes in /home/claude/zb/NOTES.md, don't edit.
 * Units SI, Y up, right-handed. The panel wall is north (-Z). All sim is fixed step, 60 Hz. No Math.random() in game logic: use ctx.rng.
 */
import type * as THREE from 'three';

export type Vec3 = [number, number, number];
export type Quat = [number, number, number, number];
export type BodyId = number;
export type FlatId = 'f11' | 'f12' | 'f13' | 'f14' | 'f16';
export type NpcId = 'valya' | 'tikhon' | 'olga' | 'officer';
export type ActorId = 'hero' | NpcId;
export type Stage = 0 | 1 | 2 | 3;
export type Side = 'L' | 'R';
export type CameraMode = 'third' | 'bodycam';

/* ---------- physics facade (src/sim, engine lead) ---------- */
export interface BodyOpts {
  shape: { box: Vec3 /* half extents */ } | { sphere: number } | { capsule: [halfHeight: number, radius: number] } | { cylinder: [halfHeight: number, radius: number] };
  pos: Vec3; rot?: Quat; mass?: number; friction?: number; restitution?: number; tag: string; ccd?: boolean;
}
export interface Hit { body: BodyId; tag: string; point: Vec3; normal: Vec3; dist: number }
export interface Contact { a: BodyId; b: BodyId; tagA: string; tagB: string; point: Vec3; impulse: number }
export interface Sim {
  readonly ragdom: any; // RagdomSim, for hero and npc only
  readonly time: number;
  addStatic(o: BodyOpts): BodyId;
  addDynamic(o: BodyOpts): BodyId;
  addKinematic(o: BodyOpts): BodyId;
  moveKinematic(id: BodyId, pos: Vec3, rot: Quat, dt: number): void;
  remove(id: BodyId): void;
  has(id: BodyId): boolean;
  tag(id: BodyId): string;
  pos(id: BodyId): Vec3; rot(id: BodyId): Quat; vel(id: BodyId): Vec3;
  setPose(id: BodyId, pos: Vec3, rot?: Quat): void;
  setVel(id: BodyId, lin: Vec3, ang?: Vec3): void;
  impulse(id: BodyId, j: Vec3, at?: Vec3): void;
  /** interpolated pose for rendering */
  renderPose(id: BodyId, alpha: number, p: THREE.Vector3, q: THREE.Quaternion): void;
  pointJoint(a: BodyId, b: BodyId | null, worldPoint: Vec3): number;
  hinge(a: BodyId, b: BodyId | null, worldPoint: Vec3, axis: Vec3, limits?: [number, number], friction?: number): number;
  distanceJoint(a: BodyId, b: BodyId | null, pa: Vec3, pb: Vec3, max: number, maxForce?: number): number;
  breakJoint(id: number): void;
  jointForce(id: number): number;
  raycast(from: Vec3, dir: Vec3, max: number, ignoreTags?: string[]): Hit | null;
  overlapSphere(c: Vec3, r: number): BodyId[];
  onContact(cb: (c: Contact) => void): () => void;
  step(dt: number): void;
  dispose(): void;
}

/* ---------- input (src/input, controls lead). A human or the test bot fills it. ---------- */
export interface Input {
  /** held state. A/D lift left/right leg, W bow, S lean back, handL/handR = mouse buttons */
  legL: boolean; legR: boolean; bow: boolean; lean: boolean;
  handL: boolean; handR: boolean;
  /** cursor in NDC, -1..1 */
  aim: [number, number];
  /** true only on the fixed step where it was pressed */
  toggleCamera: boolean; pause: boolean; restart: boolean;
}

/* ---------- hero (src/hero, controls + engine leads) ---------- */
export interface Hero {
  readonly character: any; // ragdom character
  readonly heading: number;
  pelvis(): Vec3; chest(): { pos: Vec3; rot: Quat }; head(): Vec3; hand(s: Side): Vec3;
  handBody(s: Side): BodyId;
  held(s: Side): string | null;          // interactable id in that hand
  readonly fallen: boolean;
  /** attach / release. World calls these through the grab rules in Interactables. */
  release(s: Side): void;
  /** a jolt that locks the hands shut for `sec` and stiffens the body */
  shock(sec: number): void;
  setStage(s: Stage): void;
  /** external pull such as Valya's waistband hold: world-space force on the pelvis for this step */
  pull(force: Vec3): void;
}

/* ---------- interactables (src/world, level lead) ---------- */
export type Verb = 'grab' | 'use' | 'throw' | 'push';
export interface Interactable {
  id: string; label: string; body: BodyId; owner?: ActorId | FlatId;
  verbs: Verb[]; conducts?: boolean; fixed?: boolean; // fixed = handle on something static
  /** radius in which a reaching hand snaps to it. Terminals and handles 0.12 or more */
  catchRadius: number;
  gripPoint(): Vec3;
  onGrab?(by: ActorId, s: Side): void;
  onRelease?(by: ActorId, s: Side, vel: Vec3): void;
  /** called every fixed step while held */
  onHeld?(by: ActorId, s: Side, dt: number): void;
}
export interface WorldApi {
  interactables: Map<string, Interactable>;
  nearest(p: Vec3, extra?: number): Interactable | null;
  byBody(b: BodyId): Interactable | null;
  doorOpen(f: FlatId): number;           // 0..1
  setDoor(f: FlatId, open: number): void;
  spawnPoints: Record<string, Vec3>;
  waypoints: { id: string; pos: Vec3; links: string[] }[];
}

/* ---------- circuit (src/circuit, level lead): pure, no three.js ---------- */
export interface CircuitApi {
  volts(node: string): number;           // magnitude to earth
  between(a: string, b: string): number;
  flatPowered(f: FlatId): boolean;
  lamp(f: FlatId): number;               // 0..~2 relative brightness, 0 when dead
  step(dt: number): void;
}

/* ---------- npc (src/npc, NPC lead) ---------- */
export type Mood = 'calm' | 'curious' | 'pleading' | 'angry' | 'furious' | 'scared' | 'helping' | 'phoning' | 'resigned';
export interface NpcView { id: NpcId; character: any; mood: Mood; action: string; pos: Vec3; visible: boolean }
export interface NpcApi { list(): NpcView[]; heat(): number /* 0..5, five visible levels */ }

/* ---------- events ---------- */
export interface Events {
  'game:phase': { phase: Phase };
  'hero:step': { side: Side; pos: Vec3; speed: number };
  'hero:fall': { pos: Vec3; speed: number };
  'hero:up': {};
  'hero:grab': { side: Side; id: string };
  'hero:release': { side: Side; id: string };
  'hero:drink': { total: number };       // measures so far
  'hero:tea': {};
  'hero:bow': {};                        // he took a bow to abuse he misheard
  'hero:shock': { volts: number; pos: Vec3 };
  'stage': { stage: Stage };
  'spark': { pos: Vec3; power: number };
  'impact': { pos: Vec3; tagA: string; tagB: string; impulse: number };
  'prop:break': { id: string; pos: Vec3 };
  'prop:use': { id: string; by: ActorId };
  'section:open': { section: 'door' | 'flats' | 'main' };
  'section:refused': { section: 'door' | 'flats' | 'main'; owed: number };
  'terminal:connect': { a: string; b: string; via: string };
  'terminal:disconnect': { a: string; b: string };
  'flat:power': { flat: FlatId; on: boolean };
  'breaker': { id: string; on: boolean; tripped: boolean };
  'tape': { state: 'start' | 'done' | 'peel'; joint: string };
  'npc:event': { npc: NpcId; kind: string; about?: ActorId };
  'npc:mood': { npc: NpcId; mood: Mood };
  /** an NPC opens her mouth. Comedy picks the line and answers with 'subtitle'. */
  'npc:bark': { npc: NpcId; trigger: string; anger: number; pos: Vec3 };
  'heat': { level: number; reason: string };
  'police': { state: 'call' | 'cancelled' | 'coming' | 'arrived' | 'holding' | 'released' };
  'subtitle': { who: ActorId; heard?: string; truth: string; sec: number };
  'result': Result;
}
export type Phase = 'loading' | 'title' | 'play' | 'paused' | 'won' | 'lost' | 'tribunal';
export interface Result { won: boolean; time: number; measures: number; blackouts: number; falls: number; shocks: number; flatsLit: FlatId[]; charges: string[] }
export interface Bus {
  on<K extends keyof Events>(k: K, f: (e: Events[K]) => void): () => void;
  emit<K extends keyof Events>(k: K, e: Events[K]): void;
}

/* ---------- game context ---------- */
export interface Settings { quality: 'auto' | 'high' | 'medium' | 'low'; volume: number; motion: 'full' | 'reduced'; flashes: boolean; truthAlways: boolean; mouse: number }
export interface GameState { phase: Phase; stage: Stage; measures: number; time: number; camera: CameraMode; cut: 'none' | 'phone' }
export interface Ctx {
  sim: Sim; bus: Bus; input: Input; rng: () => number; state: GameState; settings: Settings;
  hero: Hero; world: WorldApi; circuit: CircuitApi; npc: NpcApi;
  /** null in headless tests. Modules other than src/render must run without it. */
  render: RenderApi | null;
}
export interface Module { name: string; init(c: Ctx): void | Promise<void>; fixed?(dt: number): void; frame?(alpha: number, dt: number): void; reset?(): void; dispose?(): void }

/* ---------- render (src/render, art lead) ---------- */
export interface RenderApi {
  scene: THREE.Scene; camera: THREE.PerspectiveCamera; renderer: THREE.WebGLRenderer;
  /** world module registers prop meshes; the mesh follows the body every frame */
  bind(body: BodyId, mesh: THREE.Object3D): void; unbind(body: BodyId): void;
  material(name: string): THREE.Material;
  /** unproject aim NDC through the lens (accounts for the fisheye) */
  aimRay(aim: [number, number]): { origin: Vec3; dir: Vec3 };
}
