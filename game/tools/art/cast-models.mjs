// Turns the raw character exports into the small files the game loads. Run from a folder that has
// @gltf-transform/core, /extensions, /functions, meshoptimizer and sharp:
//   node cast-models.mjs <raw folder> <game/public/models>
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
const req = createRequire(process.cwd() + '/x.js');
const imp = async (n) => { const m = await import(pathToFileURL(req.resolve(n))); return m.NodeIO || m.weld || m.ALL_EXTENSIONS || m.MeshoptSimplifier ? m : m.default; };
const { NodeIO } = await imp('@gltf-transform/core');
const { ALL_EXTENSIONS } = await imp('@gltf-transform/extensions');
const F = await imp('@gltf-transform/functions');
const { MeshoptSimplifier } = await imp('meshoptimizer');
const sharp = await imp('sharp');
await MeshoptSimplifier.ready;
const [raw, out] = process.argv.slice(2);

// triangles kept per mesh, by the start of its name
const KEEP = { base: 8600, eyebrow: 192, eyelashes: 200, 'low-poly': 172, teeth: 700, male_worksuit: 4600, shoes: 900, short0: 1500, f_kimono: 4600, flats: 900, dresstierskirt: 5200, sweater: 2600, 'T-shirt': 2600, tshirt: 2600 };
const DROP = { valya: /^bob/, olga: /^bob/ };
const SIZE = { eyebrow001: 256, eyelashes01: 256, brown_eye: 256, teeth: 256 };

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
for (const who of ['gennady', 'valya', 'olga', 'tikhon']) {
  const doc = await io.read(`${raw}/${who}.glb`), root = doc.getRoot();
  for (const n of root.listNodes()) { const m = n.getMesh(); if (m && DROP[who]?.test(m.getName())) { m.dispose(); n.dispose(); } }
  await doc.transform(F.weld());
  let tris = 0;
  for (const m of root.listMeshes()) for (const p of m.listPrimitives()) {
    const n = p.getIndices().getCount() / 3, k = Object.keys(KEEP).find((k) => m.getName().startsWith(k)), want = KEEP[k] ?? 2500;
    if (n > want) F.simplifyPrimitive(p, { simplifier: MeshoptSimplifier, ratio: want / n, error: 0.02, lockBorder: false });
    const mat = p.getMaterial(), cut = /brow|lash|short0/.test(m.getName());
    mat.setAlphaMode(cut ? 'MASK' : 'OPAQUE').setAlphaCutoff(cut ? 0.4 : 0.5).setDoubleSided(cut || /kimono|dress/.test(m.getName()));
    mat.setName(m.getName().replace(/\.\d+$/, ''));
    const got = p.getIndices().getCount() / 3; tris += got; console.log(who, m.getName(), n, '->', got);
  }
  for (const t of root.listTextures()) {
    const name = t.getName(), size = SIZE[name] ?? (/^short/.test(name) ? 512 : /normal|Norm|NRM/.test(name) ? 512 : 1024);
    let s = sharp(Buffer.from(t.getImage()));
    if (/slavic_male/i.test(name)) { // clothed characters: that part of the body map becomes plain skin
      const w = (await s.metadata()).width, q = (v) => Math.round((v / 800) * w);
      const patch = await sharp({ create: { width: q(150), height: q(166), channels: 3, background: { r: 200, g: 174, b: 148 } } }).png().toBuffer();
      s = sharp(await s.composite([{ input: patch, left: q(200), top: q(507) }]).png().toBuffer());
    }
    if (/^short02/.test(name)) s = s.modulate({ saturation: 0.1 }).linear([1.5, 1.5, 1.5, 1], [70, 70, 70, 0]);
    if (/^eyebrow/.test(name) && who !== 'olga') s = s.modulate({ saturation: 0.1 }).linear([1.2, 1.2, 1.2, 1.6], [who === 'tikhon' ? 25 : 95, who === 'tikhon' ? 22 : 92, who === 'tikhon' ? 20 : 88, 0]);
    s = s.resize(size, size, { fit: 'fill' }).webp({ quality: 82, alphaQuality: 90 });
    t.setImage(new Uint8Array(await s.toBuffer())).setMimeType('image/webp');
  }
  await doc.transform(F.prune(), F.dedup(), F.sparse());
  for (const e of [...root.listMaterials()]) e.setMetallicFactor(0);
  await io.write(`${out}/${who}.glb`, doc);
  console.log('==', who, tris, 'triangles', (fs.statSync(`${out}/${who}.glb`).size / 1e6).toFixed(2), 'MB');
}
