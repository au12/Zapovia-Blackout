/** Shared PBR materials by name. `material('plastic:#b02020')` tints one. Textures are CC0 (see CREDITS.md). */
import * as THREE from 'three';

const loader = new THREE.TextureLoader(), textures = new Map<string, THREE.Texture>(), made = new Map<string, THREE.Material>();
function tex(file: string, color = false): THREE.Texture {
  let t = textures.get(file);
  if (!t) { t = loader.load(`./textures/${file}.webp`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (color) t.colorSpace = THREE.SRGBColorSpace; textures.set(file, t); }
  return t;
}
interface Def { color: number; rough: number; metal?: number; map?: string; normal?: boolean; arm?: boolean; glass?: number; coat?: number }
const DEFS: Record<string, Def> = {
  metal: { color: 0xa9adb0, rough: 0.42, metal: 0.85 },
  steel: { color: 0xd0d4d8, rough: 0.24, metal: 1 },
  rust: { color: 0xb9886a, rough: 0.9, metal: 0.25, map: 'rust', normal: true },
  greenmetal: { color: 0xb8c2a8, rough: 0.55, metal: 0.2, map: 'greenmetal', normal: true },
  wood: { color: 0xc9a27c, rough: 0.7, map: 'door', normal: true },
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
  terrazzo: { color: 0x857d72, rough: 0.42, map: 'terrazzo' },
};
export function material(name: string): THREE.Material {
  const old = made.get(name); if (old) return old;
  const [base, tint] = name.split(':') as [string, string?], d = DEFS[base] ?? DEFS.plastic!;
  const m = new THREE.MeshStandardMaterial({ color: tint ?? d.color, roughness: d.rough, metalness: d.metal ?? 0 });
  if (d.map) m.map = tex(d.map, true);
  if (d.normal) m.normalMap = tex(`${d.map}_n`);
  if (d.glass) { m.transparent = true; m.opacity = d.glass; m.depthWrite = false; m.envMapIntensity = 2.5; m.side = THREE.DoubleSide; }
  m.name = name; made.set(name, m); return m;
}

/** Wall and floor version of a material: world-space dirt, damp and chipped paint, so tiling never shows. */
export function grimy(name: string, dirt = 1, chips = 0): THREE.MeshStandardMaterial {
  const key = `grimy:${name}:${dirt}:${chips}`, old = made.get(key); if (old) return old as THREE.MeshStandardMaterial;
  const m = (material(name) as THREE.MeshStandardMaterial).clone(); m.name = key;
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGw;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGw = (modelMatrix * vec4(position, 1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vGw; float gChip = 0.;
float gh(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float gn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(gh(i),gh(i+vec2(1,0)),f.x),mix(gh(i+vec2(0,1)),gh(i+vec2(1,1)),f.x),f.y);}
float gf(vec2 p){return gn(p)*.5+gn(p*2.1+7.)*.27+gn(p*4.3+3.)*.15+gn(p*9.1)*.08;}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
{ bool fl = ${name === 'terrazzo' ? 'true' : 'false'}; vec2 q = fl ? vGw.xz : vec2(vGw.x + vGw.z * 1.37, vGw.y);
  float big = gf(q * 1.3 + 2.), fine = gf(q * 6. + 11.), drip = gf(vec2(q.x * 7., q.y * .7));
  float d = smoothstep(.45, .8, big) * .4 + smoothstep(.55, .85, fine) * .25;
  if (!fl) { d += smoothstep(.35, .0, vGw.y + (fine - .5) * .3) * .55; d += smoothstep(.5, .75, drip) * .35 * smoothstep(1.2, 2.8, vGw.y); }
  else { float ex = max(abs(vGw.x) / 3.5, abs(vGw.z) / 2.3); d += smoothstep(.78, 1.02, ex + (big - .5) * .3) * .6; }
  diffuseColor.rgb *= mix(vec3(1.), vec3(.32, .27, .2), clamp(d * ${dirt.toFixed(2)}, 0., .85));
  gChip = ${chips.toFixed(2)} * smoothstep(.7, .72, gf(q * 2.6 + 31.) + (gn(q * 23.) - .5) * .08);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.24, .23, .19) * (.7 + fine * .6), gChip); }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .95, gChip);');
  };
  m.customProgramCacheKey = () => key; made.set(key, m); return m;
}
/** wait for the first textures, so the title is never gray */
export const texturesReady = (): Promise<void> => new Promise((done) => { const t0 = performance.now(), look = () => ([...textures.values()].every((t) => t.image) || performance.now() - t0 > 8000 ? done() : setTimeout(look, 40)); look(); });
