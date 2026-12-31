/** The one place that knows how much picture this machine gets. Cast, props and landing read it; only render/index.ts sets it. */
export type Tier = 'low' | 'medium' | 'high';
const ORDER: Tier[] = ['low', 'medium', 'high'];
let now: Tier = 'medium', best: Tier | null = null; const calls = new Set<(t: Tier) => void>();
/** the level being drawn right now; it can change while playing */
export const tier = (): Tier => now;
/** is it at least this level? */
export const atLeast = (t: Tier): boolean => ORDER.indexOf(now) >= ORDER.indexOf(t);
/** called now and at every change; returns "stop" */
export function onTier(f: (t: Tier) => void): () => void { calls.add(f); f(now); return () => { calls.delete(f); }; }
export function setTier(t: Tier): void { if (t === now) return; now = t; for (const f of calls) f(t); }
function card(): string { try { const g = document.createElement('canvas').getContext('webgl2')!, x = g.getExtension('WEBGL_debug_renderer_info'), n = String(g.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : g.RENDERER)); g.getExtension('WEBGL_lose_context')?.loseContext(); return n; } catch { return ''; } }
/** The best level this machine will ever be asked for: decides what is worth downloading. ?quality=high forces it. */
export function ceiling(setting?: string): Tier {
  const q = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('quality'), ask = q ?? setting;
  if (ask === 'low' || ask === 'medium' || ask === 'high') return ask;
  return (best ??= strength(card()) === 0 ? 'low' : strength(card()) === 1 ? 'medium' : 'high');
}
/** 0 no graphics card, 1 weak or unknown, 2 strong */
export function strength(gpu: string): 0 | 1 | 2 {
  if (!gpu || /swiftshader|llvmpipe|softpipe|basic render|software/i.test(gpu)) return 0;
  return /apple m\d|apple gpu|rtx|gtx 1[06]|radeon (rx|pro)|arc\W+[ab]\d/i.test(gpu) ? 2 : 1;
}
