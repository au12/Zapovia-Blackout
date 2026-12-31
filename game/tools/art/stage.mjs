// Pictures of the cast without the game's renderer: node tools/art/stage.mjs <out folder> <low|medium|high> [bodycam] [face:hero full:valya ...] [w=700]
import { createServer } from 'vite'; import { chromium } from 'playwright-core'; import fs from 'node:fs';
const [out, tier = 'high', ...jobs] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true }); const w = +(jobs.find((j) => j.startsWith('w=')) ?? 'w=560').slice(2);
const s = await createServer({ server: { port: 5243, strictPort: true, host: '127.0.0.1', hmr: false, watch: null }, cacheDir: '/tmp/cast/vite', logLevel: 'error', optimizeDeps: { entries: ['tools/art/stage.html'] } }); await s.listen();
const exe = '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome', b = await chromium.launch({ executablePath: fs.existsSync(exe) ? exe : undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), t0 = Date.now();
const put = (n, u) => fs.writeFileSync(`${out}/${n}.jpg`, Buffer.from(u.split(',')[1], 'base64'));
try {
  const p = await b.newPage({ viewport: { width: 800, height: 600 } }); p.setDefaultTimeout(200000); p.on('pageerror', (e) => console.log('ERR', e.message)); p.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/ReadPixels|GPU stall/.test(m.text())) console.log(m.text().slice(0, 900)); });
  await p.goto('http://127.0.0.1:5243/tools/art/stage.html'); await p.waitForFunction(() => window.stage); console.log('errors', JSON.stringify(await p.evaluate((t) => window.stage.boot(t), tier)).slice(0, 600), Date.now() - t0);
  let tag = '';
  for (const j of jobs) {
    if (j.startsWith('w=')) continue;
    if (j.startsWith('js:')) { console.log(JSON.stringify(await p.evaluate(j.slice(3)))); continue; }
    if (j.startsWith('mood:')) { await p.evaluate((t) => window.stage.mood(t), j.slice(5)); tag = '_' + j.slice(5).replace(/\W/g, ''); continue; }
    if (j === 'bodycam') { const r = await p.evaluate(() => window.stage.bodycam()); put('bodycam', r.url); console.log(r.rows.join('\n')); continue; }
    if (j === 'far') { const r = await p.evaluate(() => window.stage.far()); console.log(JSON.stringify(r)); const bad = Object.entries(r).filter(([, x]) => !(x[0] < 2.5)); console.log(bad.length ? `EXPLODED ${JSON.stringify(bad)}` : `ok: ${Object.keys(r).length} people, nothing beyond 2.5 m`); if (bad.length || Object.keys(r).length < 5) process.exitCode = 3; continue; }
    const [v, id] = j.split(':'), ids = id === 'all' ? ['hero', 'valya', 'olga', 'tikhon', 'officer'] : [id];
    for (const i of ids) { const u = await p.evaluate(([i, v, w]) => { window.stage.tick(1); return window.stage.portrait(i, v, w, Math.round(w * (v === 'full' || v === 'back' ? 1.6 : 1.15))); }, [i, v, w]); if (u) put(`${v}_${i}${tag}`, u); else console.log('no', i); }
    console.log(j, Date.now() - t0);
  }
} finally { await b.close(); await s.close(); }
process.exit(process.exitCode ?? 0);
