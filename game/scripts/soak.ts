/** npx tsx scripts/soak.ts [minutes=5] [seeds=3]: random keys on the real modules. Exit 1 on any fault. */
import { masher, play } from '../tests/bot';
const minutes = Number(process.argv[2] ?? 5), seeds = Number(process.argv[3] ?? 3); let bad = 0;
for (let s = 1; s <= seeds; s++) {
  const n: Record<string, number> = {};
  let hooked = false;
  // a lost round goes on: start again so the whole time is played
  const r = await play((b) => masher(b, s), { seed: s, seconds: minutes * 60, until: () => false, every: (g) => {
    if (!hooked) { hooked = true; for (const k of ['hero:fall', 'hero:grab', 'hero:shock', 'spark', 'police', 'prop:break', 'hero:drink'] as const) g.bus.on(k, () => { n[k] = (n[k] ?? 0) + 1; }); }
    if (g.ctx.state.phase === 'tribunal') { n[g.ctx.state.phase] = (n.tribunal ?? 0) + 1; g.actions.restart(); }
  } });
  if (r.fault) { bad++; console.log(r.g.actions.report()); }
  console.log(`seed ${s}: ${(r.seconds / 60).toFixed(1)} min, ${r.msPerStep.toFixed(2)} ms/step, ${r.fault ? `FAULT ${r.fault}` : 'ok'}, ${JSON.stringify(n)}, stand-ins: ${r.g.stubbed.join(',') || 'none'}`);
  r.g.dispose();
}
process.exit(bad ? 1 : 0);
