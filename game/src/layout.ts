/** Level 1 geometry, shared by world colliders, art and navigation. Metres. Owned by the level lead. */
import type { FlatId, Vec3 } from './contract';
export const ROOM = { minX: -3.5, maxX: 3.5, minZ: -2.3, maxZ: 2.3, height: 2.8 };
/** Panel cabinet on the north wall; centre of the opening. It stands `depth` proud of the wall. */
export const PANEL = { pos: [0, 1.4, -2.3] as Vec3, width: 1.1, height: 0.9, depth: 0.16 };
export const DOORS: Record<FlatId, { pos: Vec3; yaw: number; width: number; height: number; real: boolean }> = {
  f11: { pos: [-2.3, 0, -2.3], yaw: 0, width: 0.9, height: 2.05, real: true },   // Valya, north wall, left of panel
  f12: { pos: [2.3, 0, -2.3], yaw: 0, width: 0.9, height: 2.05, real: true },    // Tikhon, north wall, right of panel
  f13: { pos: [-3.5, 0, 0.6], yaw: Math.PI / 2, width: 0.9, height: 2.05, real: true }, // Olga, west wall
  f14: { pos: [3.5, 0, 0.6], yaw: -Math.PI / 2, width: 0.9, height: 2.05, real: false }, // Professor, voice behind a door
  f16: { pos: [-1.2, 0, 2.3], yaw: Math.PI, width: 0.9, height: 2.05, real: false },     // a dark gap, eyes, aquarium glow
};
/** Behind each real door: a lit vestibule this deep, where that neighbor lives. */
export const VESTIBULE = 1.8;
/** Stairs down through the south wall; scenery for the hero (blocked by a gate), the officer comes up them. */
export const STAIRS = { x: 1.9, width: 1.3, z: 2.3 };
export const HERO_START: Vec3 = [0.6, 0, 1.2];
/** Eight steps from here down to the foot, where the officer starts. */
export const STEPS = { z: 2.5, count: 8, tread: 0.3, rise: 0.17, footZ: 5.9 };
/** Studs, wire rests and levers inside the cabinet: face coordinates, z = tip of the stud. */
const Z = PANEL.pos[2] + 0.08, COL = [-0.42, -0.16, 0.1] as const;
export const STUDS: Record<string, Vec3> = {
  'stud-l11': [COL[0], 1.48, Z], 'stud-l12': [COL[1], 1.48, Z], 'stud-l13': [COL[2], 1.48, Z],
  'stud-n11': [COL[0], 1.26, Z], 'stud-n12': [COL[1], 1.26, Z], 'stud-n13': [COL[2], 1.26, Z],
  'stud-pe': [COL[0], 1.05, Z], 'stud-n0': [0.4, 1.12, Z], 'stud-pipe': [0.95, 1.25, Z],
};
export const LEVERS: Record<string, Vec3> = { 'breaker-f11': [COL[0], 1.7, PANEL.pos[2] + 0.02], 'breaker-f12': [COL[1], 1.7, PANEL.pos[2] + 0.02], 'breaker-f13': [COL[2], 1.7, PANEL.pos[2] + 0.02], 'lever-main': [0.4, 1.42, PANEL.pos[2] + 0.02] };
export const SOCKETS: Record<string, Vec3> = { 'socket-f11': [-1.72, 1.2, PANEL.pos[2] + 0.05], 'socket-f12': [1.72, 1.2, PANEL.pos[2] + 0.05] };
/** Holder of flat 12's plug fuse, in the flats section. */
export const FUSE: Vec3 = [-0.16, 1.03, PANEL.pos[2] + 0.06];
/** Furniture that never moves: box centre and half extents. */
export const FURNITURE: Record<string, { pos: Vec3; half: Vec3 }> = {
  'tool-stand': { pos: [-3.2, 0.46, -1.0], half: [0.22, 0.46, 0.7] },
  'drink-table': { pos: [3.2, 0.46, -1.0], half: [0.22, 0.46, 0.7] },
  'shelf-f11': { pos: [-3.1, 1.02, -2.12], half: [0.3, 0.02, 0.16] },
  'shelf-f12': { pos: [3.1, 0.7, -2.12], half: [0.3, 0.02, 0.16] },
  /** under the cabinet: whatever he puts down or loses at work ends up here */
  'shelf-panel': { pos: [0.05, 0.8, -2.23], half: [0.5, 0.02, 0.07] },
  crate: { pos: [3.15, 0.25, 1.95], half: [0.24, 0.25, 0.28] },
};
/** Small things fixed to the walls: middle of each, and the way it faces. */
export const FIXTURES: Record<string, { pos: Vec3; yaw: number; half: Vec3 }> = {
  hook: { pos: [-1.05, 1.5, -2.27], yaw: 0, half: [0.012, 0.02, 0.03] },
  'switch-landing': { pos: [1.35, 1.35, -2.28], yaw: 0, half: [0.04, 0.04, 0.02] },
  calendar: { pos: [3.48, 1.5, -0.1], yaw: -Math.PI / 2, half: [0.11, 0.15, 0.012] },
  chute: { pos: [3.44, 0.95, 1.6], yaw: -Math.PI / 2, half: [0.19, 0.17, 0.06] },
  'stair-button': { pos: [3.48, 1.3, 2.08], yaw: -Math.PI / 2, half: [0.03, 0.03, 0.02] },
  housephone: { pos: [-3.45, 1.35, 1.32], yaw: Math.PI / 2, half: [0.08, 0.12, 0.05] },
  mailbox: { pos: [-3.42, 1.3, 1.8], yaw: Math.PI / 2, half: [0.2, 0.22, 0.08] },
};
