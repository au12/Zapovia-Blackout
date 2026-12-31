/** npx tsx scripts/smoke.ts: serve the built site under /Zapovia-Blackout/ and play it in Chromium for a few seconds. Pictures go to game/shots/. */
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const repo = fileURLToPath(new URL("../../", import.meta.url)), root = process.env.SITE ? join(repo, process.env.SITE) : repo, shots = join(repo, "game/shots"), SUB = '/Zapovia-Blackout';
mkdirSync(shots, { recursive: true });
const MIME: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm', '.css': 'text/css', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.webp': 'image/webp' };
const problems: string[] = []; let bytes = 0;
const server = createServer((q, a) => {
  const path = decodeURIComponent(new URL(q.url!, 'http://x').pathname);
  if (path === '/favicon.ico') return void a.writeHead(204).end();
  let f = normalize(join(root, path.startsWith(SUB) ? path.slice(SUB.length) : '/missing'));
  if (f.startsWith(root) && existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
  if (!f.startsWith(root) || !existsSync(f)) { problems.push(`404 ${path}`); return void a.writeHead(404).end(); }
  const b = readFileSync(f); bytes += b.length; a.writeHead(200, { 'content-type': MIME[extname(f)] ?? 'application/octet-stream' }).end(b);
});
await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
// SITE=docs serves docs/ as the site root, like the /docs and Actions modes of Pages
const url = `http://127.0.0.1:${(server.address() as { port: number }).port}${SUB}/`;
const exe = ['/opt/pw-browsers/chromium-1243/chrome-linux64/chrome'].find(existsSync);
const browser = await chromium.launch({ executablePath: exe, channel: exe ? undefined : 'chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`page: ${e.message}`));
  page.on('request', (r) => { if (!r.url().startsWith('http://127.0.0.1') && !/^(data|blob):/.test(r.url())) problems.push(`outside request: ${r.url()}`); });
  await page.goto(url);
  await page.waitForFunction(() => (window as any).__game, null, { timeout: 90000 });
  const shot = (n: string) => page.screenshot({ path: join(shots, `${n}.jpg`), type: 'jpeg', quality: 85, timeout: 60000 });
  const read = () => page.evaluate(() => { const g = (window as any).__game; return { phase: g.ctx.state.phase, camera: g.ctx.state.camera, time: g.ctx.state.time, fps: g.fps.slice(-5), standIns: g.stubbed, errors: g.errors, info: g.ctx.render?.renderer?.info?.render, hero: g.ctx.hero.pelvis() }; });
  await shot('1-title');
  await page.evaluate(() => (window as any).__game.actions.start());
  await page.waitForTimeout(3000); await shot('2-third');
  const a = await read(); if (a.phase !== 'play' || !(a.time > 0)) problems.push(`did not start: ${a.phase} ${a.time}`);
  if (!a.standIns.includes('input')) {
    await page.keyboard.down('a'); await page.waitForTimeout(500); await page.keyboard.up('a');
    await page.keyboard.press('v'); await page.waitForTimeout(1500); await shot('3-bodycam');
    if ((await read()).camera !== 'bodycam') problems.push('V did not switch the camera');
    await page.keyboard.press('v'); await page.keyboard.press('Escape'); await page.waitForTimeout(1000); await shot('4-pause');
    if ((await read()).phase !== 'paused') problems.push('Esc did not pause');
  }
  const end = await read(); for (const e of end.errors) problems.push(`game: ${e.where}: ${e.text}`);
  const rep = await page.evaluate(() => (window as any).__game.actions.report()); if (!rep.startsWith('ZAPOVIA BLACKOUT REPORT')) problems.push('no report');
  console.log(JSON.stringify({ ...end, errors: end.errors.length, servedMB: +(bytes / 1e6).toFixed(1) }, null, 1));
} finally { await browser.close(); server.close(); }
console.log(problems.length ? `PROBLEMS\n${[...new Set(problems)].join('\n')}` : 'smoke: ok');
process.exit(problems.length ? 1 : 0);
