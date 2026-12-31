// node ppl.mjs <outdir> <who> view... : people in the real built game at High. Views: front back side face walk reach
import { chromium } from '/home/claude/zapovia-blackout/game/node_modules/playwright-core/index.mjs'; import { mkdirSync } from 'node:fs';
const [out, whos, ...views] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const p = await b.newPage({ viewport: { width: 620, height: 900 } }); const seen = new Set(); p.setDefaultTimeout(150000);
  p.on('console', (m) => { const t = m.text().slice(0, 500); if (['error', 'warning'].includes(m.type()) && !/ReadPixels|GPU stall|preload|KHR_par/.test(t) && !seen.has(t)) { seen.add(t); console.log(m.type(), t); } }); p.on('pageerror', (e) => console.log('page', e.message));
  await p.route(/textures\/(wall.|floor|ceil)_[cn]\.webp/, (r) => r.abort());
  await p.goto('http://127.0.0.1:5186/?quality=high&fast'); await p.waitForFunction(() => window.__game?.ctx?.state.phase === 'title'); await p.evaluate(() => { window.__f = window.__game.frame; window.__game.frame = () => {}; }); await p.addStyleTag({ content: '#ui{display:none!important}' });
  for (const who of whos.split(',')) for (const v of views) {
    const r = await p.evaluate(([who, v]) => { const g = window.__game, T = g.ctx.npc.town, F = (d) => window.__f.call(g, d); g.ctx.settings.quality = 'high'; g.ctx.state.camera = 'third'; g.actions.start(); g.ctx.hero.body.reset([3, 0, 1.6], Math.PI);
      T.minds.forEach((m) => { m.__t ??= Object.getOwnPropertyDescriptor(m, 'task'); m.task = null; }); const npc = g.modules.find((m) => m.name === 'npc'), fixed = npc.fixed, M = T.minds.find((m) => m.id === who), B = M.body;
      T.minds.filter((m) => m !== M).forEach((m, i) => m.body.reset([-3 + i * 0.7, 0, -3.6], 0)); const s0 = v === 'walk' ? [-1.1, 0, 0.5] : [-0.2, 0, 0.5]; B.reset(s0, v === 'walk' ? Math.PI / 2 : 0); if (v === 'reach') B.gesture('reach');
      for (let i = 0; i < (v === 'walk' ? 78 : 50); i++) { M.beat = { until: 1e9 }; M.task = null; if (v === 'walk') B.move(0.9, Math.PI / 2); else B.stand(0); if (v === 'reach') B.gesture('reach'); else B.gesture('none'); g.step(); }
      const q = B.pos, a = { front: 0.35, face: 0.5, back: 2.75, side: 1.6, walk: 0.55, reach: 0.6, walkback: 2.6 }[v], h = B.heading + a, face = v === 'face', d = face ? 0.85 : 2.55, y = face ? 1.6 : 0.95; globalThis.__cam = { pos: [q[0] + Math.sin(h) * d, y + (face ? 0.05 : 0.35), q[2] + Math.cos(h) * d], to: [q[0], y, q[2]], fov: face ? 30 : 42 };
      for (let i = 0; i < 3; i++) F(0.02); return { pos: q.map((x) => +x.toFixed(2)), g: B.gestures?.want, err: g.errors.map((e) => e.text.slice(0, 120)) }; }, [who, v]);
    await p.screenshot({ path: `${out}/${who}_${v}.jpg`, type: 'jpeg', quality: 92 }); console.log(who, v, JSON.stringify(r));
  }
} finally { await b.close(); }
