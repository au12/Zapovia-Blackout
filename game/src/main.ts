import { createGame } from './core/game';

const $ = (id: string) => document.getElementById(id)!;
const boot = $('boot'), text = $('boot-text'), bar = $('boot-bar') as HTMLProgressElement;

async function run() {
  const q = new URLSearchParams(location.search), canvas = $('game') as HTMLCanvasElement;
  const g = await createGame({ canvas, ui: $('ui'), seed: Number(q.get('seed')) || 1, progress: (p) => { bar.value = p; } });
  (window as any).__game = g; // for the browser test and the console
  addEventListener('error', (e) => g.errors.length < 30 && g.errors.push({ t: g.ctx.state.time, where: 'window', text: e.message, n: 1 }));
  addEventListener('unhandledrejection', (e) => g.errors.length < 30 && g.errors.push({ t: g.ctx.state.time, where: 'promise', text: String(e.reason), n: 1 }));
  addEventListener('blur', () => g.actions.pause());
  document.addEventListener('visibilitychange', () => { if (document.hidden) g.actions.pause(); });
  if (g.stubbed.includes('ui')) { // no menu yet: click to start
    text.textContent = 'Click to start'; bar.remove();
    boot.addEventListener('click', () => g.actions.start(), { once: true });
    g.bus.on('game:phase', (e) => { if (e.phase === 'play') boot.remove(); });
  } else boot.remove();

  let last = performance.now(), n = 0, mark = last;
  const tick = (now: number) => {
    requestAnimationFrame(tick);
    g.frame((now - last) / 1000); last = now; n++;
    if (now - mark >= 1000) { g.fps.push((n * 1000) / (now - mark)); if (g.fps.length > 300) g.fps.shift(); n = 0; mark = now; }
  };
  requestAnimationFrame(tick);
}
run().catch((e) => {
  console.error(e); bar.remove();
  text.textContent = `The electrician could not come.\n${e?.message ?? e}\nThis game needs a recent browser with WebGL 2.`;
});
