/** Starts the opening titles at once and cuts them when the game is ready. */
import { createFilm, type Film } from './film';
export interface Opening { progress(p: number): void; /** resolves when the picture has gone dark */ end(): Promise<void>; remove(): void }
const SEEN = 'zapovia-opening-seen';
/** `least`: seconds shown even when loading is quicker, unless a key or a click cuts it short. */
export function playOpening(host: HTMLElement, least = seen() ? 0 : 7.6): Opening {
  const canvas = document.createElement('canvas'), calm = matchMedia('(prefers-reduced-motion:reduce)').matches; canvas.className = 'film'; host.prepend(canvas);
  const fonts = Object.fromEntries([['Zapovia Fat', 'fat'], ['Zapovia Form', 'form']].map(([n, f]) => [n, new URL(`ui/${f}.woff`, document.baseURI).href]));
  const size = (): [number, number] => { const d = Math.min(devicePixelRatio || 1, 2), k = Math.min(1, 1920 / (innerWidth * d)); return [innerWidth * d * k, innerHeight * d * k]; };
  let worker: Worker | null = null, film: Film | null = null, began = 0, part = 0, want = 0, out = -1, raf = 0, last = 0, cut = false, skip: (() => void) | null = null;
  const local = async (c: HTMLCanvasElement) => { // no worker canvas here: draw on the page and accept some stutter
    await Promise.race([Promise.allSettled(Object.entries(fonts).map(([n, u]) => new FontFace(n, `url(${u})`).load().then((f) => document.fonts.add(f)))), new Promise((r) => setTimeout(r, 1500))]);
    film = createFilm(c, (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h }), calm); film.size(...size()); began = performance.now();
    const tick = () => { raf = requestAnimationFrame(tick); const now = performance.now(); if (now - last < 40) return; last = now; part += (want - part) * 0.14; film!.draw((now - began) / 1000, out >= 0 ? 1 : part, out >= 0 ? (now - out) / 1000 : -1); }; tick();
  };
  try {
    if (!canvas.transferControlToOffscreen || typeof Worker === 'undefined') throw 0;
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = () => { began = performance.now(); };
    worker.onerror = () => { worker?.terminate(); worker = null; if (began) return; const c = document.createElement('canvas'); c.className = 'film'; canvas.replaceWith(c); void local(c); };
    const off = canvas.transferControlToOffscreen(), [w, h] = size(); worker.postMessage({ canvas: off, fonts, w, h, calm }, [off]);
  } catch { worker = null; void local(canvas); }
  const resize = () => { const s = size(); worker ? worker.postMessage({ size: s }) : film?.size(...s); }, hurry = () => { cut = true; skip?.(); };
  addEventListener('resize', resize); addEventListener('keydown', hurry); addEventListener('pointerdown', hurry);
  const wait = (ms: number) => new Promise<void>((r) => { if (cut || ms <= 0) return r(); skip = r; setTimeout(r, ms); });
  return {
    progress(p) { want = p; worker?.postMessage({ part: p }); },
    async end() {
      this.progress(1); await wait(least * 1000 - (began ? performance.now() - began : 0)); await new Promise((r) => setTimeout(r, 160));
      out = performance.now(); worker?.postMessage({ end: true }); await new Promise((r) => setTimeout(r, 520)); try { localStorage.setItem(SEEN, '1'); } catch { /* private window */ }
    },
    remove() { worker?.postMessage({ stop: true }); worker?.terminate(); cancelAnimationFrame(raf); removeEventListener('resize', resize); removeEventListener('keydown', hurry); removeEventListener('pointerdown', hurry); host.querySelector('.film')?.remove(); },
  };
}
function seen(): boolean { try { return !!localStorage.getItem(SEEN); } catch { return false; } }
