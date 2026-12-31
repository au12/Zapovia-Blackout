/** Level 1 geometry, shared by world colliders, art and navigation. Metres. Owned by the level lead. */
import type { FlatId, Vec3 } from './contract';
export const ROOM = { minX: -3.5, maxX: 3.5, minZ: -2.3, maxZ: 2.3, height: 2.8 };
/** Panel cabinet on the north wall; centre of the opening. */
export const PANEL = { pos: [0, 1.4, -2.3] as Vec3, width: 1.1, height: 0.9, depth: 0.22 };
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
