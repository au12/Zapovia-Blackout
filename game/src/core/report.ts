import type { Game } from './game';

declare const __VERSION__: string | undefined;
export const VERSION = typeof __VERSION__ === 'string' ? __VERSION__ : 'dev';

/** One text file for bug reports. It holds no names, addresses or page URL. */
export function buildReport(g: Game): string {
  const { ctx } = g, s = ctx.state, out: string[] = [];
  const gl = ctx.render?.renderer?.getContext?.();
  let gpu = 'none';
  if (gl) { const x = gl.getExtension('WEBGL_debug_renderer_info'); gpu = String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); }
  const last = g.fps.slice(-60), avg = last.length ? last.reduce((a, b) => a + b, 0) / last.length : 0;
  const verdict = g.errors.length ? `${g.errors.length} different error(s); the first came from ${g.errors[0].where}`
    : g.stubbed.length ? `parts missing: ${g.stubbed.join(', ')}`
    : last.length && avg < 30 ? `runs slowly here (${avg.toFixed(0)} frames a second)` : 'nothing looks wrong';
  out.push(`ZAPOVIA BLACKOUT REPORT`, `Summary: ${verdict}.`, ``, `Version: ${VERSION}`);
  if (typeof window !== 'undefined') out.push(`Browser: ${navigator.userAgent}`, `Window: ${innerWidth}x${innerHeight} at ${devicePixelRatio}`, `Cores: ${navigator.hardwareConcurrency}`);
  out.push(`GPU: ${gpu}`, `Frames per second, last ${last.length} s: ${last.map((f) => f.toFixed(0)).join(' ') || 'none'}`);
  const r = ctx.render?.renderer?.info; if (r) out.push(`Draw calls: ${r.render.calls}, triangles: ${r.render.triangles}, textures: ${r.memory.textures}`);
  out.push(``, `State: ${JSON.stringify(s)}`, `Settings: ${JSON.stringify(ctx.settings)}`);
  try { out.push(`Hero: at ${ctx.hero.pelvis().map((v) => v.toFixed(2))}, fallen ${ctx.hero.fallen}, holds ${ctx.hero.held('L')} and ${ctx.hero.held('R')}`); } catch { out.push('Hero: unreadable'); }
  out.push(`Last input: ${JSON.stringify(ctx.input)}`, ``, `ERRORS`, ...(g.errors.length ? g.errors.map((e) => `${e.t.toFixed(2)}s ${e.where} x${e.n}: ${e.text}`) : ['none']));
  out.push(``, `LAST EVENTS`, ...g.bus.log.slice(-80).map((l) => `${l.t.toFixed(2)}s ${l.k} ${JSON.stringify(l.e)}`));
  // error text can hold the address the page was served from
  return out.join('\n').replace(/(?:https?|file):\/\/[^\s)]*\/([^\s/)]+)/g, '$1');
}

/** Saves the report as one text file. The pause menu's button calls this with actions.report(). */
export function downloadReport(text: string): void {
  const a = document.createElement('a'), url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  a.href = url; a.download = `zapovia-blackout-report-${new Date().toISOString().slice(0, 10)}.txt`; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
