/** Runs the opening titles off the page's own thread, which is busy compiling shaders. */
import { createFilm, type Film } from './film';
const me = self as unknown as { onmessage: ((e: MessageEvent) => void) | null; postMessage(m: unknown): void; fonts?: { add(f: FontFace): void }; requestAnimationFrame?(f: () => void): number };
let film: Film | null = null, t0 = 0, part = 0, want = 0, out = -1, last = 0, stop = false;
const next = (f: () => void) => (me.requestAnimationFrame ? me.requestAnimationFrame(f) : setTimeout(f, 33));
function tick() {
  if (stop || !film) return; const now = performance.now();
  if (now - last >= 40) { last = now; part += (want - part) * 0.14; film.draw((now - t0) / 1000, out >= 0 ? 1 : part, out >= 0 ? (now - out) / 1000 : -1); }
  next(tick);
}
me.onmessage = async (e) => {
  const m = e.data;
  if (m.canvas) {
    const face = (n: string, u: string) => { const f = new FontFace(n, `url(${u})`); return f.load().then(() => me.fonts?.add(f)); };
    await Promise.race([Promise.allSettled(Object.entries(m.fonts as Record<string, string>).map(([n, u]) => face(n, u))), new Promise((r) => setTimeout(r, 1500))]);
    film = createFilm(m.canvas, (w, h) => new OffscreenCanvas(w, h), m.calm); film.size(m.w, m.h); t0 = performance.now(); me.postMessage('on'); tick();
  } else if (m.size) film?.size(m.size[0], m.size[1]); else if (m.part !== undefined) want = m.part; else if (m.end) out = performance.now(); else if (m.stop) { stop = true; }
};
