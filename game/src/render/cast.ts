import * as THREE from 'three';
import type { Ctx } from '../contract';
import { createCastLow, type Cast } from './cast-low';
import { createPeople } from './people';
import { ceiling, onTier, type Tier } from './quality';
export type { Cast };

/** Picks the people for this machine: small and light at Low, the full ones above. Swaps them when the setting changes while playing. */
export async function createCast(ctx: Ctx, scene: THREE.Scene, progress?: (part: number) => void): Promise<Cast> {
  const build = async (rich: boolean, p?: (part: number) => void): Promise<Cast> => { if (rich) try {
    const full = await createPeople(ctx, scene, p); if (full.has.size >= 5) return full;
    const light = await createCastLow(ctx, scene, undefined, full.has); return { wide(on) { full.wide(on); light.wide(on); }, frame(a, dt) { full.frame(a, dt); light.frame(a, dt); }, dispose() { full.dispose(); light.dispose(); } };
  } catch (e) { console.error('cast: falling back to the light people', e); } return createCastLow(ctx, scene, p); };
  let rich = ceiling(ctx.settings.quality) !== 'low', cast = await build(rich, progress), gone = false, busy = false;
  const change = async (t: Tier) => {
    const want = t !== 'low' && ceiling(ctx.settings.quality) !== 'low'; if (want === rich || busy || gone) return; busy = true;
    const next = await build(want); busy = false; if (gone) { next.dispose(); return; } cast.dispose(); cast = next; rich = want;
  };
  const stop = onTier((t) => { if (ctx.settings.quality !== 'auto') void change(t); }); // 'auto' may dip for a moment: no reason to change people
  return { wide: (on) => cast.wide(on), frame: (a, dt) => cast.frame(a, dt), dispose() { gone = true; stop(); cast.dispose(); } };
}
