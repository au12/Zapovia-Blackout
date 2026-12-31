/** Shared PBR materials by name. `material('plastic:#b02020')` tints one. Textures are CC0 (see CREDITS.md). */
import * as THREE from 'three';

const loader = new THREE.TextureLoader(), textures = new Map<string, THREE.Texture>(), made = new Map<string, THREE.Material>();
function tex(file: string, color = false): THREE.Texture {
  let t = textures.get(file);
  if (!t && file === 'print') { t = new THREE.CanvasTexture(page()); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; textures.set(file, t); }
  if (!t) { t = loader.load(`./textures/${file}.webp`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (color) t.colorSpace = THREE.SRGBColorSpace; textures.set(file, t); }
  return t;
}
interface Def { color: number; rough: number; metal?: number; map?: string; normal?: boolean; arm?: boolean; glass?: number; /** a see-through stain */ decal?: boolean }
const DEFS: Record<string, Def> = {
  metal: { color: 0xa9adb0, rough: 0.42, metal: 0.85 },
  steel: { color: 0xd0d4d8, rough: 0.24, metal: 1 },
  rust: { color: 0xb9886a, rough: 0.9, metal: 0.25, map: 'rust', normal: true },
  greenmetal: { color: 0xb8c2a8, rough: 0.55, metal: 0.2, map: 'greenmetal', normal: true },
  stain: { color: 0x0a0807, rough: 0.95, map: 'stain', decal: true },
  print: { color: 0xffffff, rough: 0.6, map: 'print' },
  cabinet: { color: 0xffffff, rough: 0.42, metal: 0.05, map: 'cabinet', normal: true },
  wood: { color: 0xc9a27c, rough: 0.7, map: 'door', normal: true },
  oldpaint: { color: 0xcfcbbb, rough: 0.6, map: 'oldpaint', normal: true },
  oldwood: { color: 0xffffff, rough: 0.8, map: 'wood', normal: true },
  door: { color: 0xd8b9a0, rough: 0.6, map: 'door', normal: true },
  cloth: { color: 0x8a8274, rough: 0.95 },
  leather: { color: 0x4a3222, rough: 0.6 },
  plastic: { color: 0x8c8a84, rough: 0.45 },
  bakelite: { color: 0x1b1614, rough: 0.28 },
  glass: { color: 0xe4f1ee, rough: 0.05, glass: 0.28 },
  ceramic: { color: 0xeee9dc, rough: 0.22 },
  enamel: { color: 0xe8e6da, rough: 0.3 },
  paper: { color: 0xe6dcc0, rough: 0.95 },
  rubber: { color: 0x1d1d1e, rough: 0.85 },
  copper: { color: 0xd07a48, rough: 0.32, metal: 1 },
  brass: { color: 0xc9a24a, rough: 0.34, metal: 1 },
  plaster: { color: 0xc4bfae, rough: 0.95, map: 'plaster', normal: true },
  teal: { color: 0x8aa79d, rough: 0.55, map: 'teal', normal: true },
  concrete: { color: 0xc8c2b6, rough: 0.95, map: 'concrete', normal: true },
};
export function material(name: string): THREE.Material {
  const old = made.get(name); if (old) return old;
  const [base, tint] = name.split(':') as [string, string?], d = DEFS[base] ?? DEFS.plastic!;
  const m = new THREE.MeshStandardMaterial({ color: tint ?? d.color, roughness: d.rough, metalness: d.metal ?? 0 });
  if (d.map) m.map = tex(d.map, true);
  if (d.normal) m.normalMap = tex(`${d.map}_n`);
  if (d.glass) { m.transparent = true; m.opacity = d.glass; m.depthWrite = false; m.envMapIntensity = 2.5; m.side = THREE.DoubleSide; }
  if (d.decal) { m.transparent = true; m.depthWrite = false; m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -2; }
  m.name = name; made.set(name, m); return m;
}

/** Printed things that sit on props: one page for all of them. Returns the part of the page as u0, v0, u1, v1. */
let sheet: HTMLCanvasElement | null = null, penX = 4, penY = 4, rowH = 0; const PAGE = 2048;
function page(): HTMLCanvasElement { if (!sheet) { sheet = document.createElement('canvas'); sheet.width = sheet.height = PAGE; } return sheet; }
export function print(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void): [number, number, number, number] {
  if (penX + w + 4 > PAGE) { penX = 4; penY += rowH + 6; rowH = 0; } const g = page().getContext('2d')!; g.save(); g.translate(penX, penY); g.beginPath(); g.rect(0, 0, w, h); g.clip(); draw(g, w, h); g.restore();
  const r: [number, number, number, number] = [(penX + 1) / PAGE, 1 - (penY + h - 1) / PAGE, (penX + w - 1) / PAGE, 1 - (penY + 1) / PAGE]; penX += w + 6; rowH = Math.max(rowH, h); const t = textures.get('print'); if (t) t.needsUpdate = true; return r;
}

/** What the batch needs to know about a named material: which mesh it goes in, and its look per vertex. */
export function surface(name: string): { bucket: string; color: THREE.Color; rough: number; metal: number } {
  const old = looks.get(name); if (old) return old;
  const [base, tint] = name.split(':') as [string, string?], d = DEFS[base] ?? DEFS.plastic!;
  const s = { bucket: d.glass ? 'glass' : d.map ?? 'plain', color: new THREE.Color(tint ?? d.color), rough: d.rough, metal: d.metal ?? 0 }; looks.set(name, s); return s;
}
const looks = new Map<string, ReturnType<typeof surface>>();
export const isNamed = (name: string) => name.split(':')[0]! in DEFS;

/** Tiling noise, baked once: red = four octaves, green = one. Reading it is far cheaper than computing it per pixel. */
let noise: THREE.DataTexture | null = null;
export function noiseTex(): THREE.DataTexture {
  if (noise) return noise; const N = 512, L = 32, out = new Uint8Array(N * N * 4), fr = (x: number) => x - Math.floor(x), sum = new Float32Array(N * N), one = new Float32Array(N * N);
  for (const [m, amp, off] of [[1, 0.5, 0], [2, 0.27, 7], [4, 0.15, 3], [9, 0.08, 0]] as const) {
    const n = L * m, h = new Float32Array(n * n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let a = fr((x + off + 0.5) * 123.34), b = fr((y + off + 0.5) * 456.21); const d = a * (a + 45.32) + b * (b + 45.32); a += d; b += d; h[y * n + x] = fr(a * b); }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = (x / N) * n, v = (y / N) * n, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, s = a * a * (3 - 2 * a), t = b * b * (3 - 2 * b), i1 = (i + 1) % n, j1 = (j + 1) % n;
      const top = h[j * n + i]! * (1 - s) + h[j * n + i1]! * s, low = h[j1 * n + i]! * (1 - s) + h[j1 * n + i1]! * s, k = top * (1 - t) + low * t; sum[y * N + x]! += k * amp; if (m === 1) one[y * N + x] = k;
    }
  }
  for (let i = 0; i < N * N; i++) { out[i * 4] = Math.round(sum[i]! * 255); out[i * 4 + 1] = Math.round(one[i]! * 255); out[i * 4 + 3] = 255; }
  noise = new THREE.DataTexture(out, N, N); noise.wrapS = noise.wrapT = THREE.RepeatWrapping; noise.magFilter = THREE.LinearFilter; noise.minFilter = THREE.LinearMipmapLinearFilter; noise.generateMipmaps = true; noise.needsUpdate = true; return noise;
}
/** The bare bulb's soft light on walls and ceiling: position, and strength in `value.w`. Part of the walls' own shader, so it costs no lamp. */
export const bulbGlow = { value: new THREE.Vector4(0, 2, 0, 0) }; const bulbColor = { value: new THREE.Color(0xffc48a) };

/** Wall and floor version of a material: world-space dirt, damp and chipped paint, so tiling never shows. */
export function grimy(name: string, dirt = 1, chips = 0): THREE.MeshStandardMaterial {
  const key = `grimy:${name}:${dirt}:${chips}`, old = made.get(key); if (old) return old as THREE.MeshStandardMaterial;
  const m = (material(name) as THREE.MeshStandardMaterial).clone(); m.name = key;
  m.onBeforeCompile = (s) => {
    s.uniforms.tNoise = { value: noiseTex() }; s.uniforms.uBulb = bulbGlow; s.uniforms.uBulbC = bulbColor;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGw;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGw = (modelMatrix * vec4(position, 1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vGw; float gChip = 0.;
uniform sampler2D tNoise; uniform vec4 uBulb; uniform vec3 uBulbC;
float gn(vec2 p){return texture2D(tNoise, p/32.).g;}
float gf(vec2 p){return texture2D(tNoise, p/32.).r;}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
{ bool fl = ${name === 'terrazzo' ? 'true' : 'false'}; vec2 q = fl ? vGw.xz : vec2(vGw.x + vGw.z * 1.37, vGw.y);
  float big = gf(q * 1.3 + 2.), fine = gf(q * 6. + 11.), drip = gf(vec2(q.x * 7., q.y * .7));
  float d = smoothstep(.45, .8, big) * .4 + smoothstep(.55, .85, fine) * .25;
  if (!fl) { d += smoothstep(.35, .0, vGw.y + (fine - .5) * .3) * .55; d += smoothstep(.5, .75, drip) * .35 * smoothstep(1.2, 2.8, vGw.y); }
  else { float ex = max(abs(vGw.x) / 3.5, abs(vGw.z) / 2.3); d += smoothstep(.78, 1.02, ex + (big - .5) * .3) * .6; }
  diffuseColor.rgb *= mix(vec3(1.), vec3(.32, .27, .2), clamp(d * ${dirt.toFixed(2)}, 0., .85));
  gChip = ${chips.toFixed(2)} * smoothstep(.712, .732, gf(q * 2.6 + 31.) + (gn(q * 23.) - .5) * .08);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.24, .23, .19) * (.7 + fine * .6), gChip); }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .95, gChip);')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
{ vec3 L = uBulb.xyz - vGw; float d = length(L), k = 1. - pow(d / 6., 4.); k = max(k, 0.); reflectedLight.directDiffuse += uBulbC * uBulb.w * k * k / max(pow(d, 1.4), .01) * max(dot(L / d, inverseTransformDirection(normal, viewMatrix)), 0.) * BRDF_Lambert(diffuseColor.rgb); }`);
  };
  m.customProgramCacheKey = () => key; made.set(key, m); return m;
}
/** One painted picture per wall, floor and ceiling (tools/light/paint.py): color, and normal x, normal y, roughness in one file. */
export type ShellName = 'wallN' | 'wallS' | 'wallW' | 'wallE' | 'floor' | 'ceil';
const shells = new Map<ShellName, THREE.MeshStandardMaterial>();
export function shell(name: ShellName): THREE.MeshStandardMaterial {
  const old = shells.get(name); if (old) return old; const m = new THREE.MeshStandardMaterial({ roughness: 1 }); m.name = `shell:${name}`; shells.set(name, m);
  m.map = shellTex(name, 'c', '_s'); m.normalMap = shellTex(name, 'n', '_s'); if (name === 'floor') m.defines = { ...m.defines, MIRROR: 1 };
  m.onBeforeCompile = (s) => {
    s.uniforms.tNoise = { value: noiseTex() };
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tNoise; vec3 zN;')
      .replace('#include <roughnessmap_fragment>', 'zN = texture2D(normalMap, vNormalMapUv).rgb; vec2 zd = texture2D(tNoise, vNormalMapUv*37.).rg-.5; float zc = smoothstep(2.6, .7, length(vViewPosition)); float roughnessFactor = clamp(zN.b + zd.x*.16*zc, .04, 1.); diffuseColor.rgb *= 1.+zd.x*.22*zc;')
      .replace('vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;', '')
      .replace('#include <normal_fragment_maps>', `vec3 mapN = vec3(zN.xy*2.-1., 0.); if (zc > 0.) { vec2 e = vec2(1./512., 0.), q = vNormalMapUv*37.; float h = texture2D(tNoise, q).r; mapN.xy += zc*.9*vec2(h-texture2D(tNoise, q+e).r, h-texture2D(tNoise, q+e.yx).r); }
mapN.xy *= normalScale; mapN.z = sqrt(max(.05, 1.-dot(mapN.xy, mapN.xy))); normal = normalize(tbn*mapN);`);
  };
  m.customProgramCacheKey = () => 'shell'; return m;
}
function shellTex(name: ShellName, k: 'c' | 'n', small: string): THREE.Texture { const f = `${name}_${k}${small}`; let t = textures.get(f); if (!t) { t = loader.load(`./textures/${f}.webp`); t.anisotropy = 8; if (k === 'c') t.colorSpace = THREE.SRGBColorSpace; textures.set(f, t); } return t; }
/** the full-size wall pictures, fetched behind the small ones; swapped in one by one so that no frame stalls */
export async function sharpenShells(upload: (t: THREE.Texture) => void, alive: () => boolean): Promise<void> {
  for (const [name, m] of shells) for (const k of ['c', 'n'] as const) {
    for (let go = 0; go < 3; go++) try { const t = await loader.loadAsync(`./textures/${name}_${k}.webp`); if (!alive()) { t.dispose(); return; } t.anisotropy = 16; if (k === 'c') t.colorSpace = THREE.SRGBColorSpace; upload(t); if (k === 'c') m.map = t; else m.normalMap = t; await new Promise((r) => setTimeout(r, 60)); break; } catch { await new Promise((r) => setTimeout(r, 1500)); if (go === 2) console.warn(`render: wall picture ${name}`); }
  }
}
/** wait for the first textures, so the title is never gray */
export const texturesReady = (): Promise<void> => new Promise((done) => { const t0 = performance.now(), look = () => ([...textures.values()].every((t) => t.image) || performance.now() - t0 > 8000 ? done() : setTimeout(look, 40)); look(); });
