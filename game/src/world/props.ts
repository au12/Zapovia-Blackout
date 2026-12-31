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
}
const TOP = 0.92, lie = (axis: 'x' | 'z'): Quat => (axis === 'x' ? [0, 0, Math.SQRT1_2, Math.SQRT1_2] : [Math.SQRT1_2, 0, 0, Math.SQRT1_2]);

export const PROPS: PropDef[] = [
  // west stand
  { id: 'test-lamp', label: 'Test lamp', shape: { capsule: [0.09, 0.022] }, pos: [-3.08, TOP + 0.024, -1.42], rot: lie('x'), mass: 0.25, color: 0xc9a227, needed: true, tool: true },
  { id: 'tape', label: 'Tape', shape: { cylinder: [0.025, 0.055] }, pos: [-3.08, TOP + 0.027, -1.17], mass: 0.2, color: 0x24272b, needed: true },
  { id: 'fork', label: 'Serving fork', shape: { box: [0.15, 0.008, 0.018] }, pos: [-3.2, TOP + 0.01, -1.0], mass: 0.2, color: 0xb9bcc0, ohms: 0.01, span: true, needed: true },
  { id: 'toolbag', label: 'Toolbag', shape: { box: [0.2, 0.13, 0.1] }, pos: [-2.75, 0.14, -0.25], mass: 3, color: 0x5b4630, grip: [0, 0.13, 0] },
  // Valya's shelf
  { id: 'pan', label: 'Frying pan', shape: { box: [0.17, 0.02, 0.1] }, pos: [-3.18, 1.065, -2.12], mass: 1.1, color: 0x2a2a2c, owner: 'f11', ohms: 0.01, span: true, grip: [0.15, 0, 0] },
  { id: 'colander', label: 'Colander', shape: { cylinder: [0.05, 0.11] }, pos: [-2.93, 1.095, -2.1], mass: 0.35, color: 0x9fb3b8, owner: 'f11', ohms: 0.01 },
  // Tikhon's shelf
  { id: 'radio', label: 'Radio', shape: { box: [0.12, 0.075, 0.045] }, pos: [3.18, 1.12, -2.12], mass: 1.2, color: 0x7a4a2a, owner: 'f12', breaks: 5 },
  { id: 'sausage', label: 'Sausage', shape: { capsule: [0.12, 0.022] }, pos: [2.93, 1.065, -2.1], rot: lie('x'), mass: 0.35, color: 0x8c3b2e, owner: 'f12', ohms: 1500, span: true },
  // east table
  { id: 'bottle', label: 'Regulation bottle', shape: { cylinder: [0.13, 0.036] }, pos: [3.08, TOP + 0.132, -0.62], mass: 0.7, color: 0xa8c8c0, breaks: 4.5, needed: true, grip: [0, 0.03, 0] },
  { id: 'glass', label: 'Glass', shape: { cylinder: [0.045, 0.034] }, pos: [3.08, TOP + 0.047, -0.88], mass: 0.2, color: 0xcfe0e4, breaks: 0.75, needed: true },
  { id: 'plate', label: 'Plate', shape: { cylinder: [0.012, 0.11] }, pos: [3.24, TOP + 0.014, -1.14], mass: 0.4, color: 0xe6e0d2, owner: 'f12', breaks: 1.1 },
  { id: 'tea', label: 'Tea', shape: { cylinder: [0.05, 0.038] }, pos: [3.08, TOP + 0.052, -1.4], mass: 0.35, color: 0x9a4d1c, owner: 'f11', breaks: 1.3 },
  // floor
  { id: 'chair', label: 'Chair', shape: { box: [0.2, 0.22, 0.2] }, pos: [-2.7, 0.225, 1.8], mass: 3.5, color: 0x6e4a2c, owner: 'f13', grip: [0, 0.21, 0] },
  { id: 'bucket', label: 'Bucket', shape: { cylinder: [0.14, 0.14] }, pos: [-1.5, 0.145, -1.95], mass: 1.6, color: 0x7f8d90, owner: 'f11', ohms: 0.01, grip: [0, 0.14, 0] },
  { id: 'boot', label: 'Boot', shape: { box: [0.05, 0.1, 0.13] }, pos: [1.5, 0.105, -2.0], mass: 0.9, color: 0x2d2620, owner: 'f12' },
];
