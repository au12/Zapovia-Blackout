/** npx tsx src/audio/measure.ts: renders every sound offline in Chromium, dry and through the limiter, and prints its numbers. */
import { existsSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const vite = await createServer({ server: { port: 5197, host: '127.0.0.1', hmr: false }, logLevel: 'error' }); await vite.listen();
const exe = ['/opt/pw-browsers/chromium-1243/chrome-linux64/chrome'].find(existsSync), browser = await chromium.launch({ executablePath: exe, channel: exe ? undefined : 'chrome' });
let bad = 0;
try {
  const page = await browser.newPage(); page.on('pageerror', (e) => console.log('page:', e.message));
  await page.route('**/blank', (q) => q.fulfill({ contentType: 'text/html', body: '<!doctype html>' })); await page.goto('http://127.0.0.1:5197/blank');
  const rows = await page.evaluate(`(async () => {
    const S = await import('/src/audio/synth.ts'), R = 48000, out = [];
    const spectrum = (x) => { // mean power by band over 2048-point frames
      const N = 2048, P = new Float64Array(N / 2);
      for (let o = 0; o + N <= Math.max(N, x.length); o += N) { const re = new Float64Array(N), im = new Float64Array(N);
        for (let i = 0; i < N; i++) re[i] = (x[o + i] || 0) * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / N));
        for (let i = 1, j = 0; i < N; i++) { let b = N >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { const q = re[i]; re[i] = re[j]; re[j] = q; } }
        for (let l = 2; l <= N; l <<= 1) for (let i = 0; i < N; i += l) for (let k = 0; k < l / 2; k++) { const a = -2 * Math.PI * k / l, c = Math.cos(a), s = Math.sin(a), u = i + k, v = u + l / 2, xr = re[v] * c - im[v] * s, xi = re[v] * s + im[v] * c; re[v] = re[u] - xr; im[v] = im[u] - xi; re[u] += xr; im[u] += xi; }
        for (let i = 0; i < N / 2; i++) P[i] += re[i] ** 2 + im[i] ** 2; }
      let sum = 0, mid = 0, hi = 0, harsh = 0; P.forEach((p, i) => { const f = i * R / N; sum += p; mid += p * f; if (f > 5000) hi += p; if (f > 2500 && f <= 5000) harsh += p; });
      return { centroid: Math.round(mid / sum), bite: +(100 * harsh / sum).toFixed(1), hiss: +(100 * hi / sum).toFixed(1) }; };
    const run = async (name, sec, build, viaMaster = true) => { const ac = new OfflineAudioContext(1, Math.ceil(sec * R), R), s = new S.Synth(ac), dest = viaMaster ? S.master(ac).input : ac.destination; let len = build(s, dest, ac) || sec; const x = (await ac.startRendering()).getChannelData(0); let pk = 0, e = 0, nan = 0; const n = Math.min(x.length, Math.ceil(len * R)); for (const v of x) { pk = Math.max(pk, Math.abs(v)); if (v !== v) nan++; } for (let i = 0; i < n; i++) e += x[i] ** 2; let tail = 0; for (let i = n + 2400; i < x.length; i++) tail = Math.max(tail, Math.abs(x[i])); out.push({ name, len: +len.toFixed(2), peak: +pk.toFixed(3), rmsDb: +(10 * Math.log10(e / n + 1e-12)).toFixed(1), ...spectrum(x.subarray(0, n)), tail: +tail.toFixed(4), nan }); };
    const one = (n, p = {}, label = n) => run(label, 4, (s, d) => S.SOUNDS[n](s, d, 0.01, p) + 0.01);
    for (const n of Object.keys(S.SOUNDS)) if (!['speak', 'hit', 'bell', 'smash'].includes(n)) await one(n, { power: 0.8 });
    for (const material of ['metal', 'glass', 'china', 'wood', 'soft']) for (const power of [0.1, 1]) await one('hit', { material, power }, 'hit ' + material + ' ' + power);
    for (const material of ['glass', 'china', 'wood']) await one('smash', { material }, 'smash ' + material);
    for (const which of [0, 1, 2, 3, 4]) await one('bell', { which }, 'bell ' + which);
    for (const voice of ['hero', 'valya', 'tikhon', 'olga', 'officer', 'professor', 'dispatcher']) for (const anger of voice === 'hero' ? [0] : [0, 1]) await one('speak', { voice, anger, sec: 3.5, text: "He'll burn the whole building down, I'm calling the police!" }, voice + ' anger ' + anger);
    await run('hum x1', 2, (s, d) => { S.hum(s, d).level.gain.value = 0.03; }); await run('siren near', 4, (s, d) => { S.siren(s, d).level.gain.value = 0.12; });
    const tune = (label, dies) => run(label, 6, (s, d) => { const r = new S.Radio(s, d); r.set(true, 0, 0.5); for (let t = 0; t < (dies || 6); t += 0.1) r.pump(t); if (dies) { r.set(false, dies); } return dies ? dies + 1.2 : 0; });
    await tune('radio', 0); await tune('radio dies', 3);
    await run('everything at once', 3, (s, d) => { let i = 0; for (const n of ['fall', 'main', 'smash', 'shock', 'step', 'doorShut', 'arc', 'stamp', 'cover', 'bell', 'splash']) S.SOUNDS[n](s, d, 0.01 + 0.02 * i++, { power: 1 }); for (const voice of ['valya', 'tikhon', 'olga']) S.speak(s, d, 0.05, { voice, anger: 1, text: 'What have you done to the electricity now!' }); });
    return out;
  })()`) as { name: string; peak: number; rmsDb: number; hiss: number; bite: number; nan: number; tail: number }[];
  for (const x of rows) { const why = [x.nan && 'NaN', x.peak < 0.02 && 'SILENT', x.peak > 0.95 && 'CLIPS', x.hiss > 12 && 'HISS', x.bite + x.hiss > 55 && 'HARSH', x.tail > 0.01 && 'TAIL'].filter(Boolean); if (why.length) bad++; Object.assign(x, { note: why.join(' ') }); }
  console.table(rows);
} finally { await browser.close(); await vite.close(); }
console.log(bad ? `${bad} to fix` : 'audio: ok'); process.exit(bad ? 1 : 0);
