/** Bakes ragdom's get-up clips (2.5 s of solving at every start) into src/sim/getup-clips.json. Run again when ragdom changes: npx tsx scripts/bake-getup.ts */
import { writeFileSync } from 'node:fs';
import { RagdomSim, builtinLibrary } from 'ragdom';

const sim = await RagdomSim.create({ seed: 1 }), rig = sim.spawn({}).rig, kinds: Record<string, number> = {};
const pack = (a: any): unknown => {
  let max = 0; for (const x of a) max = Math.max(max, Math.abs(x));
  kinds[a.constructor.name] = (kinds[a.constructor.name] ?? 0) + a.length;
  if (a instanceof Uint8Array) return { u8: Buffer.from(a).toString('base64') };
  if (a instanceof Int16Array) return { raw: Buffer.from(a.slice().buffer).toString('base64') };
  const k = max / 32767 || 1, i = Int16Array.from(a, (x: number) => Math.round(x / k));
  return { i16: Buffer.from(i.buffer).toString('base64'), k, f64: a instanceof Float64Array };
};
const clips = (builtinLibrary as any)(rig).filter((c: any) => !c.mirrored).map((c: any) => ({ ...c, frames: Object.fromEntries(Object.entries(c.frames).map(([k, v]) => [k, ArrayBuffer.isView(v) ? pack(v) : v])) }));
const text = JSON.stringify(clips);
writeFileSync(new URL('../src/sim/getup-clips.json', import.meta.url), text);
console.log(clips.length, 'clips', (text.length / 1024).toFixed(0), 'KB', kinds, Object.fromEntries(Object.entries(clips[0]).map(([k, v]) => [k, typeof v])), Object.keys(clips[0].frames));
