import type { ActorId, FlatId, NpcId, NpcView, Vec3 } from '../contract';

/** What render, UI and tests can read beyond the contract. */
export interface NpcViewX extends NpcView {
  heading: number;
  /** thing in the right hand: 'phone', 'candle', 'notebook' or an interactable id */
  holding: string | null;
  hand: Vec3;
  gesture: Gesture;
  anger: number;
  /** standing under animation, knocked about, or on the floor */
  body: 'walking' | 'physical' | 'down' | 'rising';
  /** world point the eyes are on; neck and head already follow it */
  gaze: Vec3 | null;
  /** faces: each 0..1, already smoothed */
  emotion: Emotion;
  /** 1 while this one's line is being spoken, eased */
  talk: number;
  posture: 'stand' | 'lean' | 'squat';
  /** hands closed on a waistband, an arm, a person */
  grip: 'L' | 'R' | 'both' | null;
}
export interface Emotion { anger: number; fear: number; surprise: number; joy: number; sad: number }
export type Neighbor = Exclude<NpcId, 'officer'>;
export type Gesture = 'none' | 'hips' | 'wag' | 'point' | 'phone' | 'film' | 'candle' | 'reach' | 'shove' | 'carry' | 'afraid' | 'fold' | 'write' | 'fiddle' | 'throw'
  | 'gasp' | 'facepalm' | 'whisper' | 'shrug' | 'dance' | 'squat' | 'dismiss' | 'swat' | 'offer' | 'lean' | 'plead' | 'clap' | 'talk' | 'behind' | 'sip';

export type FactKind = 'bump' | 'shove' | 'hit' | 'theft' | 'blackout' | 'relight' | 'spark' | 'broke' | 'noise' | 'drink' | 'fell' | 'shock' | 'return' | 'down' | 'sabotage' | 'help' | 'toy';
/** Something that happened, before anybody has perceived it. */
export interface Incident { kind: FactKind; actor: ActorId | null; victim?: NpcId; pos: Vec3; /** how far it carries, m */ loud: number; flat?: FlatId; item?: string; /** may be seen at all; a blackout is felt, not seen */ visible?: boolean }
/** What one head believes. The culprit may be wrong. */
export interface Fact { kind: FactKind; culprit: ActorId | null; sure: boolean; sev: number; t: number; pos: Vec3; victim?: NpcId; firsthand: boolean; told: Set<NpcId> }

export const clamp = (x: number, a: number, b: number): number => Math.max(a, Math.min(b, x));
export const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
export const flat = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[2] - b[2]);
export const yawTo = (a: Vec3, b: Vec3): number => Math.atan2(b[0] - a[0], b[2] - a[2]);
