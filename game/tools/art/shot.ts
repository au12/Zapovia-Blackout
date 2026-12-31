/** npx tsx tools/art/shot.ts <url> <outdir> [name...]: pictures of the running game from both cameras. */
import { existsSync, mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
const [url = 'http://127.0.0.1:5177/', out = '/tmp/artshots', ...only] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const exe = '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome';
const b = await chromium.launch({ executablePath: existsSync(exe) ? exe : undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const SHOTS: Record<string, string> = {
  third: '', panel: `at(0,-1.5); g.ctx.input.aim=[0,0]`,
  bodycam: `at(0,-1.5); g.ctx.state.camera='bodycam'`, room: `at(0.6,0.6,0); g.ctx.state.camera='bodycam'`,
  dark: `at(0.4,-0.3); g.ctx.circuit.setSwitch('main', false)`,
  spark: `at(0,-1.4); window.__pre = () => g.ctx.bus.emit('spark', { pos: [-0.16, 1.5, -2.1], power: 0.9 })`,
  reach: `at(0.1,-1.45); g.ctx.state.camera='bodycam'; window.__pre = () => { for (let i = 0; i < 60; i++) { g.ctx.input.handR = g.ctx.input.handL = true; g.ctx.input.aim = [0.15, 0]; g.modules.find((m) => m.name === 'hero').fixed(1/60); g.ctx.sim.step(1/60); } g.ctx.sim.sample(1); }`,
  candle: `at(0.4,0); g.ctx.circuit.setSwitch('main', false); for (let i = 0; i < 900; i++) g.step()`,
  title: `g.ctx.state.phase='title'`,
  open: `at(0,0.3); for (const f of ['f11','f12','f13']) g.ctx.world.setDoor(f,1)`,
};
try {
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  p.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !m.text().includes('ReadPixels')) console.log(m.type(), m.text().slice(0, 700)); }); p.on('response', (r) => { if (r.status() >= 400) console.log(r.status(), r.url()); }); p.on('pageerror', (e) => console.log('page', e.message));
  await p.goto(url); await p.waitForFunction(() => (window as any).__game, null, { timeout: 90000 });
  for (const [n, code] of Object.entries(SHOTS)) {
    if (only.length && !only.includes(n)) continue;
    await p.evaluate((code) => { const g = (window as any).__game; if ((window as any).__f) g.frame = (window as any).__f; g.ctx.settings.quality = 'auto'; g.ctx.state.camera = 'third'; g.actions.start(); new Function('g', 'const at = (x, z, h = Math.PI) => g.ctx.hero.body.reset([x, 0, z], h);' + code + ';for (let i = 0; i < 90; i++) g.step();')(g); }, code);
    await p.waitForTimeout(3500);
    // one sharp frame, then hold still for the picture
    await p.evaluate(() => { const g = (window as any).__game; (window as any).__f ??= g.frame; g.ctx.settings.quality = 'high'; (window as any).__f.call(g, 0.017); (window as any).__pre?.(); (window as any).__pre = null; for (let i = 0; i < 3; i++) (window as any).__f.call(g, 0.017); g.frame = () => {}; });
    await p.screenshot({ path: `${out}/${n}.jpg`, type: 'jpeg', quality: 88, timeout: 60000 });
    console.log(n, JSON.stringify(await p.evaluate(() => { const g = (window as any).__game, i = g.ctx.render.renderer.info; return { t: g.ctx.state.time, fps: g.fps.slice(-1), heavy: (() => { const l: [string, number][] = []; g.ctx.render.scene.traverse((o: any) => { if (o.isMesh && o.visible) { const n = (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3; if (n > 4000) l.push([o.name || o.parent?.name || o.material.name, n]); } }); return l.sort((a, b) => b[1] - a[1]).slice(0, 14); })(), hero: g.ctx.hero.pelvis(), draws: i.render.calls, tris: i.render.triangles, stubs: g.stubbed, errors: g.errors.map((e: any) => e.where + ': ' + e.text.slice(0, 300)) }; })));
  }
  // lose the GPU and get it back
  console.log('context', await p.evaluate(async () => { const g = (window as any).__game, gl = g.ctx.render.renderer.getContext(), x = gl.getExtension('WEBGL_lose_context'); const n = g.errors.length; g.frame = (window as any).__f; x.loseContext(); await new Promise((r) => setTimeout(r, 1500)); x.restoreContext(); await new Promise((r) => setTimeout(r, 6000)); return { lost: gl.isContextLost(), newErrors: g.errors.length - n, draws: g.ctx.render.renderer.info.render.calls }; }));
} finally { await b.close(); }
