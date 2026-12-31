import { createGame } from './core/game';
import { playOpening } from './ui/film';

const $ = (id: string) => document.getElementById(id)!;
const boot = $('boot'), text = $('boot-text');

async function run() {
  const q = new URLSearchParams(location.search), canvas = $('game') as HTMLCanvasElement;
  // robots and people who came to look at something else skip the film's minimum length
  const film = playOpening(boot, navigator.webdriver || q.has('fast') ? 0 : undefined);
  const g = await createGame({ canvas, ui: $('ui'), seed: Number(q.get('seed')) || 1, progress: (p) => { film.progress(p); boot.setAttribute('aria-valuenow', String(Math.round(p * 100))); } })
    .catch((e) => { film.remove(); throw e; });
  (window as any).__game = g; // for the browser test and the console
  addEventListener('error', (e) => g.errors.length < 30 && g.errors.push({ t: g.ctx.state.time, where: 'window', text: e.message, n: 1 }));
  addEventListener('unhandledrejection', (e) => g.errors.length < 30 && g.errors.push({ t: g.ctx.state.time, where: 'promise', text: String(e.reason), n: 1 }));
  addEventListener('blur', () => g.actions.pause());
  document.addEventListener('visibilitychange', () => { if (document.hidden) g.actions.pause(); });

  let last = -1, n = 0, mark = 0;
  const tick = (now: number) => {
    requestAnimationFrame(tick);
    if (last < 0) last = mark = now; // the browser's clock for frames, never our own: that one can lie ahead of it
    if (now < last) return;
    g.frame((now - last) / 1000); last = now; n++;
    if (now - mark >= 1000) { g.fps.push((n * 1000) / (now - mark)); if (g.fps.length > 300) g.fps.shift(); n = 0; mark = now; }
  };
  requestAnimationFrame(tick); // the first frames compile shaders behind the film

  await film.end(); film.remove();
  if (g.stubbed.includes('ui')) { // no menu: click to start
    text.textContent = 'Click to start'; boot.className = 'plain';
    boot.addEventListener('click', () => g.actions.start(), { once: true });
    g.bus.on('game:phase', (e) => { if (e.phase === 'play') boot.hidden = true; });
  } else boot.hidden = true;
  dispatchEvent(new Event('zapovia:open')); // the sign lights up now, not behind the film
  addEventListener('zapovia:film', () => { // the opening again, from the credits: a whole reel, or until a key
    boot.hidden = false; const again = playOpening(boot, 32); let p = 0;
    const t = setInterval(() => again.progress((p += 0.0078)), 250);
    setTimeout(() => void again.end().then(() => { clearInterval(t); again.remove(); boot.hidden = true; }), 400);
  });
}
run().catch((e) => {
  console.error(e); boot.className = 'plain'; boot.hidden = false;
  text.textContent = `The electrician could not come.\n${e?.message ?? e}\nThis game needs a recent browser with WebGL 2.`;
});
