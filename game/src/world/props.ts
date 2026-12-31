/** Every loose thing on the landing, as data. One system in index.ts gives them all their behavior. */
import type { ActorId, BodyOpts, FlatId, Quat, Vec3 } from '../contract';

export interface PropDef {
  id: string; label: string; shape: BodyOpts['shape']; pos: Vec3; rot?: Quat; mass: number; color: number;
  owner?: ActorId | FlatId;
  /** conducts, end to end */
  ohms?: number;
  /** long and stiff enough to be wedged across two studs */
  span?: boolean;
  /** breaks at this impulse, N s */
  breaks?: number;
  /** comes back when lost on the floor */
  needed?: boolean;
  /** held rigidly */
  tool?: boolean;
  /** where the fingers close, body space */
  grip?: Vec3;
  restitution?: number;
  friction?: number;
  /** let go at his head it stays there; `flip` = upside down */
  hat?: 'up' | 'flip';
  /** not there at the start */
  later?: boolean;
}
const TOP = 0.92, lie = (axis: 'x' | 'z'): Quat => (axis === 'x' ? [0, 0, Math.SQRT1_2, Math.SQRT1_2] : [Math.SQRT1_2, 0, 0, Math.SQRT1_2]);

export const PROPS: PropDef[] = [
  // west stand
  { id: 'test-lamp', label: 'Test lamp', shape: { capsule: [0.09, 0.022] }, pos: [-0.2, 0.844, -2.2], rot: lie('x'), mass: 0.25, color: 0xc9a227, needed: true, tool: true },
  { id: 'sign', label: 'Sign: MEN AT WORK', shape: { box: [0.13, 0.09, 0.006] }, pos: [-3.15, TOP + 0.008, -0.42], rot: lie('z'), mass: 0.3, color: 0xd8b02a, needed: true, tool: true },
  { id: 'tape', label: 'Tape', shape: { cylinder: [0.025, 0.055] }, pos: [-3.08, TOP + 0.027, -1.17], mass: 0.2, color: 0x24272b, needed: true },
  { id: 'fork', label: 'Serving fork', shape: { box: [0.15, 0.008, 0.018] }, pos: [-3.2, TOP + 0.01, -1.0], mass: 0.2, color: 0xb9bcc0, ohms: 0.01, span: true, needed: true },
  { id: 'toolbag', label: 'Toolbag', shape: { box: [0.2, 0.13, 0.1] }, pos: [-2.75, 0.14, -0.25], mass: 3, color: 0x5b4630, grip: [0, 0.13, 0] },
  // Valya's shelf
  { id: 'pan', label: 'Frying pan', shape: { box: [0.17, 0.02, 0.1] }, pos: [-3.18, 1.065, -2.12], mass: 1.1, color: 0x2a2a2c, owner: 'f11', ohms: 0.01, span: true, grip: [0.15, 0, 0] },
  { id: 'colander', label: 'Colander', shape: { cylinder: [0.05, 0.11] }, pos: [-2.93, 1.095, -2.1], mass: 0.35, color: 0x9fb3b8, owner: 'f11', ohms: 0.01, hat: 'flip' },
  // Tikhon's shelf
  { id: 'radio', label: 'Radio', shape: { box: [0.12, 0.075, 0.045] }, pos: [3.2, 0.8, -2.12], mass: 1.2, color: 0x7a4a2a, owner: 'f12', breaks: 5 },
  { id: 'sausage', label: 'Sausage', shape: { capsule: [0.12, 0.022] }, pos: [2.95, 0.745, -2.1], rot: lie('x'), mass: 0.35, color: 0x8c3b2e, owner: 'f12', ohms: 1500, span: true },
  // east table
  { id: 'bottle', label: 'Regulation bottle', shape: { cylinder: [0.13, 0.036] }, pos: [3.06, TOP + 0.132, -0.52], mass: 0.7, color: 0xa8c8c0, breaks: 9, needed: true, grip: [0, 0.03, 0] },
  { id: 'glass', label: 'Glass', shape: { cylinder: [0.045, 0.034] }, pos: [3.06, TOP + 0.047, -0.98], mass: 0.2, color: 0xcfe0e4, breaks: 0.95, needed: true },
  { id: 'plate', label: 'Plate', shape: { cylinder: [0.012, 0.11] }, pos: [3.24, TOP + 0.014, -1.14], mass: 0.4, color: 0xe6e0d2, owner: 'f12', breaks: 1.1 },
  { id: 'tea', label: 'Tea', shape: { cylinder: [0.05, 0.038] }, pos: [3.08, TOP + 0.052, -1.4], mass: 0.35, color: 0x9a4d1c, owner: 'f11', breaks: 1.3 },
  // floor
  { id: 'chair', label: 'Chair', shape: { box: [0.2, 0.22, 0.2] }, pos: [-2.7, 0.225, 1.8], mass: 3.5, color: 0x6e4a2c, owner: 'f13', grip: [0, 0.21, 0] },
  { id: 'bucket', label: 'Bucket', shape: { cylinder: [0.14, 0.14] }, pos: [-1.5, 0.145, -1.95], mass: 1.6, color: 0x7f8d90, owner: 'f11', ohms: 0.01, grip: [0, 0.14, 0], hat: 'flip' },
  { id: 'boot', label: 'Boot', shape: { box: [0.05, 0.1, 0.13] }, pos: [1.5, 0.105, -2.0], mass: 0.9, color: 0x2d2620, owner: 'f12' },
  // toys: no job needs them
  { id: 'ball', label: 'Ball', shape: { sphere: 0.11 }, pos: [2.75, 0.112, 1.55], mass: 0.35, color: 0xb23a2a, restitution: 0.7, friction: 0.4 },
  { id: 'accordion', label: 'Accordion', shape: { box: [0.17, 0.14, 0.09] }, pos: [-3.2, 0.145, 2.05], mass: 1.8, color: 0x8a1f24, owner: 'f12', grip: [0, 0.12, 0], tool: true },
  { id: 'pram', label: 'Pram', shape: { box: [0.18, 0.3, 0.3] }, pos: [3.22, 0.305, 0.4], mass: 5, color: 0x2f4858, friction: 0.05, grip: [0, 0.3, 0.26] },
  { id: 'polisher', label: 'Floor polisher', shape: { box: [0.14, 0.46, 0.14] }, pos: [-2.2, 0.465, 2.08], mass: 8, color: 0x5a6a48, friction: 0.12, grip: [0, 0.43, 0] },
  { id: 'slipper-a', label: 'Slipper', shape: { box: [0.05, 0.03, 0.13] }, pos: [-3.3, 0.032, -0.02], mass: 0.25, color: 0x7a4a68, owner: 'f13' },
  { id: 'slipper-b', label: 'Slipper', shape: { box: [0.05, 0.03, 0.13] }, pos: [-3.16, 0.032, -0.02], mass: 0.25, color: 0x7a4a68, owner: 'f13' },
  { id: 'ushanka', label: 'Fur hat', shape: { cylinder: [0.06, 0.12] }, pos: [3.05, 0.562, 1.82], mass: 0.3, color: 0x4a3a2c, hat: 'up' },
  { id: 'lampshade', label: 'Lampshade', shape: { cylinder: [0.09, 0.14] }, pos: [3.2, 0.592, 2.1], mass: 0.3, color: 0xc9a86a, hat: 'up' },
  { id: 'plate-2', label: 'Plate', shape: { cylinder: [0.012, 0.11] }, pos: [3.24, TOP + 0.04, -1.14], mass: 0.4, color: 0xe6e0d2, owner: 'f12', breaks: 1.1 },
  { id: 'plate-3', label: 'Plate', shape: { cylinder: [0.012, 0.11] }, pos: [3.24, TOP + 0.066, -1.14], mass: 0.4, color: 0xe6e0d2, owner: 'f12', breaks: 1.1 },
  { id: 'cat', label: 'Cat', shape: { box: [0.08, 0.11, 0.17] }, pos: [-2.7, 0.57, 1.8], mass: 1.4, color: 0x8a6a42, tool: true, friction: 1 },
  // flat 12's fuse: one falls out of the toolbag, one is lent by a neighbor
  { id: 'fuse-spare', label: 'Spare fuse', shape: { cylinder: [0.03, 0.02] }, pos: [-3.06, TOP + 0.032, -1.42], mass: 0.12, color: 0xe8e2d2, later: true, needed: true, tool: true },
  { id: 'fuse-lent', label: "Somebody's fuse", shape: { cylinder: [0.03, 0.02] }, pos: [3.26, TOP + 0.032, -0.75], mass: 0.12, color: 0xe8e2d2, later: true, needed: true, tool: true },
  { id: 'letter', label: 'Letter for flat 12', shape: { box: [0.09, 0.004, 0.06] }, pos: [-3.2, 1.0, 1.8], mass: 0.05, color: 0xe9e2cc, later: true, needed: true, tool: true },
];
