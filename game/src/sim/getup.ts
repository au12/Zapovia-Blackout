/** The get-up clips of ragdom, baked: solving them at every start cost seconds. See scripts/bake-getup.ts. */
import { KeyframeClip } from 'ragdom';
import baked from './getup-clips.json';

type Packed = { u8: string } | { raw: string } | { i16: string; k: number; f64: boolean };
const bytes = (s: string): Uint8Array => { const t = atob(s), b = new Uint8Array(t.length); for (let i = 0; i < b.length; i++) b[i] = t.charCodeAt(i); return b; };
const unpack = (v: unknown): unknown => {
  if (!v || typeof v !== 'object') return v;
  const p = v as Packed;
  if ('u8' in p) return bytes(p.u8);
  if ('raw' in p) return new Int16Array(bytes(p.raw).buffer);
  if (!('i16' in p)) return v;
  const i = new Int16Array(bytes(p.i16).buffer), o = p.f64 ? new Float64Array(i.length) : new Float32Array(i.length);
  for (let n = 0; n < o.length; n++) o[n] = i[n]! * p.k;
  return o;
};
let clips: any[] | null = null;
/** for `new AnimatedGetUp(world, core, { clips: getUpClips(), ... })`; mirrored ones are made by ragdom */
export function getUpClips(): any[] {
  return clips ??= (baked as any[]).map((c) => Object.assign(Object.create(KeyframeClip.prototype), c, { frames: Object.fromEntries(Object.entries(c.frames).map(([k, v]) => [k, unpack(v)])) }));
}
