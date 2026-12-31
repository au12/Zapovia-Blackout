/** npx tsx scripts/headless.ts [seconds=10]: build the game in Node, stand still, print what is real and what is a stand-in. */
import { play } from '../tests/bot';
const r = await play(function* (b) { yield* b.wait(Number(process.argv[2] ?? 10)); });
console.log({ fault: r.fault, simulated: r.seconds, msPerStep: r.msPerStep, standIns: r.g.stubbed, hero: r.g.ctx.hero.pelvis(), fallen: r.g.ctx.hero.fallen });
process.exit(r.fault ? 1 : 0);
