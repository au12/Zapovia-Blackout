/**
 * Baked bounce light. tools/light/bake.c traces each lamp once; here the results are mixed by how bright each lamp is right now.
 * Walls, floor and ceiling read a picture (`map`); everything else, people included, reads a grid of probes (`volume`).
 */
import * as THREE from 'three';

/** the lamps, in the order of the baked files */
export const BULB = 0, OUTSIDE = 1, FLAT = { f11: 2, f12: 3, f13: 4 } as const, PANE = { f11: 5, f12: 6, f13: 7 } as const;
const G = 8, W = 576, H = 756, NX = 38, NY = 18, NZ = 42, N = NX * NY * NZ;
const gl = `precision highp float; varying vec2 u; uniform sampler2D ao; uniform vec3 k[8]; ${Array.from({ length: G }, (_, i) => `uniform sampler2D t${i};`).join('')}
void main(){ vec3 s = vec3(0.), c; ${Array.from({ length: G }, (_, i) => `c = texture2D(t${i}, u).rgb; s += c*c*k[${i}];`).join(' ')} gl_FragColor = vec4(s, texture2D(ao, u).r); }`;
const tint = (): THREE.Color => new THREE.Color(0, 0, 0);

/** the same objects go to every material */
export const uLight = {
  uVolA: { value: null as THREE.Data3DTexture | null }, uVolB: { value: null as THREE.Data3DTexture | null }, uMap: { value: null as THREE.Texture | null },
  /** share of the mirror room: how bright the captured reflections are at 1 */ uRoom: { value: 1 },
  uBulbPos: { value: new THREE.Vector3(0.35, 2.32, 0.25) }, uBulbCol: { value: new THREE.Color(0, 0, 0) },
  /** the spot where the headlamp lands, thrown back as soft light */ uHitPos: { value: new THREE.Vector3() }, uHitCol: { value: new THREE.Color(0, 0, 0) },
  /** people between camera and hero: the hero's view position and how much to thin them */ uHero: { value: new THREE.Vector4(0, 0, -3, 0) },
  /** the floor's mirror picture */ uMirror: { value: null as THREE.Texture | null }, uMirrorM: { value: new THREE.Matrix4() }, uMirrorOn: { value: 0 },
};
const BASE = `
uniform highp sampler3D uVolA, uVolB; uniform sampler2D uMap, uMirror; uniform float uRoom, uMirrorOn; uniform vec3 uBulbPos, uBulbCol, uHitPos, uHitCol; uniform vec4 uHero; uniform mat4 uMirrorM;
vec3 zWorld(){ return cameraPosition + (vec4(-vViewPosition, 0.)*viewMatrix).xyz; }
const vec3 LUM = vec3(.3,.59,.11);
/** what a white wall facing n shows here */
vec3 zProbe(vec3 p, vec3 n){ vec3 q = (p + n*.14 - vec3(-5.75,-1.45,-4.25))/.25; q = (q+.5)/vec3(${NX}.,${NY}.,${NZ}.); vec3 a = texture(uVolA, q).rgb, b = texture(uVolB, q).rgb; float l = max(dot(a, LUM), 1e-5); return a*max(.06, 1.+dot(b, n)/l*.92); }
vec2 zAtlas(vec3 p, vec3 n){ vec2 t; vec3 a = abs(n);
  if (a.y > .7) t = n.y > 0. ? vec2(p.x+3.5, 2.5-p.z)*48.+vec2(4.,4.) : vec2(p.x+3.5, p.z+2.3)*48.+vec2(4.,240.);
  else if (a.z > .7) t = n.z > 0. ? vec2(p.x+3.5, p.y)*48.+vec2(4.,467.) : vec2(3.5-p.x, p.y)*48.+vec2(4.,607.);
  else t = n.x > 0. ? vec2(2.3-p.z, p.y)*48.+vec2(346.,4.) : vec2(p.z+2.3, p.y)*48.+vec2(346.,144.);
  return t/vec2(${W}.,${H}.); }
vec3 zNear(vec3 p, vec3 n, vec3 at, vec3 c, float r){ vec3 L = at-p; float d2 = dot(L,L), d = sqrt(d2); return c*max(dot(L,n)/max(d,1e-3)*.75+.25, 0.)/max(d2, r); }
`;
const done = new WeakSet<THREE.Material>();
/** put the baked light into a material's shader. `shell`: it is one of the walls the atlas knows. `person`: thins out when in the way */
export function lit(m: THREE.Material, shell = false, person = false): void {
  const s = m as THREE.MeshStandardMaterial; if (!s.isMeshStandardMaterial || done.has(s)) return; done.add(s);
  const first = m.onBeforeCompile, key = m.customProgramCacheKey.call(m);
  m.onBeforeCompile = (sh, r) => {
    first.call(m, sh, r); Object.assign(sh.uniforms, uLight);
    sh.fragmentShader = sh.fragmentShader.replace(/void main\(\) ?\{/, (w) => `${BASE}\n${w}`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
{ vec3 zp = zWorld(), zn = inverseTransformDirection(normal, viewMatrix), zg = inverseTransformDirection(nonPerturbedNormal, viewMatrix), e = zProbe(zp, zn); float zo = 1.;
  ${shell ? `bool in_ = zp.x > -3.52 && zp.x < 3.52 && zp.z > -2.32 && zp.z < (abs(zg.y) > .7 ? 2.5 : 2.32) && zp.y > -.02;
  if (in_) { vec4 a = texture2D(uMap, zAtlas(zp, zg)); vec3 b = texture(uVolB, ((zp+zg*.14-vec3(-5.75,-1.45,-4.25))/.25+.5)/vec3(${NX}.,${NY}.,${NZ}.)).rgb; float l = max(dot(e, LUM), 1e-4); e = a.rgb*clamp(1.+dot(b, zn-zg)/l*.8, .45, 1.7); zo = a.a; e *= mix(.35, 1., smoothstep(.15, .95, zo)); }` : ''}
  e += zNear(zp, zn, uHitPos, uHitCol, .12)*zo;
  irradiance += 3.14159*e;
  // shiny things show a picture of this very room, as bright as the light that really reaches them
  float zl = dot(e, LUM); radiance *= clamp(zl*uRoom, 0., 1.6)*mix(1., zo, .7); iblIrradiance *= 0.;
  #ifdef MIRROR
  if (uMirrorOn > 0.) { vec4 c = uMirrorM*vec4(zp, 1.); vec2 q = c.xy/c.w + (zn.xz-zg.xz)*vec2(.22,-.22); vec2 g = smoothstep(vec2(0.), vec2(.04), q)*smoothstep(vec2(1.), vec2(.96), q); float k = uMirrorOn*g.x*g.y*step(0., c.w);
    float ro = material.roughness; vec3 m = textureLod(uMirror, q, clamp(ro*9., 0., 6.)).rgb; radiance = mix(radiance, min(m, vec3(14.)), k*smoothstep(.8, .45, ro))*2.4; } // old wax: more shine than bare stone
  #endif
}`);
    // the bare bulb lights what its shadow lamp below does not reach
    sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
{ vec3 zp = zWorld(), zn = inverseTransformDirection(normal, viewMatrix), L = uBulbPos-zp; float d2 = dot(L,L), side = (1.-smoothstep(.15, .315, L.y/sqrt(d2)))*mix(.30, 1., smoothstep(-.05, .30, L.y/sqrt(d2))); // outside the lamp's cone; an old enamel shade keeps the upper walls dim
  if (zp.z > -2.45 && abs(zp.x) < 3.6) reflectedLight.directDiffuse += uBulbCol*side*max(dot(L,zn),0.)/(max(d2,.03)*sqrt(max(d2,1e-4)))*BRDF_Lambert(material.diffuseColor); }`);
    // edge pixels of thin skin and hair can catch a wild highlight; none is brighter than this
    if (/^(skin|cards)/.test(m.name)) sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.rgb = min(gl_FragColor.rgb, vec3(1.7));');
    if (person) sh.fragmentShader = sh.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
if (uHero.w > 0.) { float t = -vViewPosition.z/uHero.z; vec2 o = -vViewPosition.xy - uHero.xy*t; float in_ = smoothstep(.62, .34, abs(o.x)/max(t,.2))*smoothstep(1.75, 1.45, abs(o.y)/max(t,.2))*smoothstep(.93, .8, t)*uHero.w; if (fract(52.9829189*fract(dot(floor(gl_FragCoord.xy), vec2(.06711056,.00583715)))) < in_*.82) discard; }`);
  };
  m.customProgramCacheKey = () => `${key}|lit${+shell}${+person}${+/^(skin|cards)/.test(m.name)}`; m.needsUpdate = true;
}

export class BakedLight {
  /** light of each lamp in candela, as a color */
  readonly now = Array.from({ length: G }, tint); private readonly drawn = Array.from({ length: G }, () => new THREE.Color(-1, -1, -1)); private readonly inVolume = Array.from({ length: G }, () => new THREE.Color(-9, -9, -9));
  private scale: number[] = []; private src: Float32Array | null = null; private readonly a = new Uint16Array(N * 4); private readonly b = new Uint16Array(N * 4); private readonly va = new THREE.Data3DTexture(this.a, NX, NY, NZ); private readonly vb = new THREE.Data3DTexture(this.b, NX, NY, NZ);
  private readonly rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, depthBuffer: false }); private readonly scene = new THREE.Scene(); private readonly cam = new THREE.Camera(); private mat: THREE.ShaderMaterial | null = null; private readonly textures: THREE.Texture[] = [];
  constructor() { for (const t of [this.va, this.vb]) { t.type = THREE.HalfFloatType; t.format = THREE.RGBAFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; } uLight.uVolA.value = this.va; uLight.uVolB.value = this.vb; uLight.uMap.value = this.rt.texture; }
  async load(base = './light/'): Promise<void> {
    const l = new THREE.TextureLoader(), get = async (f: string) => { const t = await l.loadAsync(base + f); t.flipY = false; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.needsUpdate = true; this.textures.push(t); return t; };
    const [j, v, ao, ...maps] = await Promise.all([fetch(`${base}light.json`).then((r) => r.json()), fetch(`${base}volume.bin`).then((r) => r.arrayBuffer()), get('ao.webp'), ...Array.from({ length: G }, (_, i) => get(`lm${i}.webp`))]);
    this.scale = j.scale; const h = new Uint16Array(v), f = new Float32Array(h.length); for (let i = 0; i < h.length; i++) f[i] = THREE.DataUtils.fromHalfFloat(h[i]!); this.src = f;
    this.mat = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: gl, uniforms: { ao: { value: ao }, k: { value: Array.from({ length: G }, () => new THREE.Vector3()) }, ...Object.fromEntries(maps.map((t, i) => [`t${i}`, { value: t }])) } });
    const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat); q.frustumCulled = false; this.scene.add(q);
  }
  lost(): void { for (const c of this.drawn) c.setRGB(-1, -1, -1); for (const c of this.inVolume) c.setRGB(-9, -9, -9); }
  private far(old: THREE.Color[], share: number): boolean { let d = 0, s = 0.02; for (let i = 0; i < G; i++) { const a = this.now[i]!, b = old[i]!; d += Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b); s += a.r + a.g + a.b; } return d > s * share; }
  /** mix again if a lamp changed. The caller restores its own render target. */
  update(r: THREE.WebGLRenderer): void {
    if (!this.mat || !this.src) return;
    if (this.far(this.drawn, 0.004)) { const k = this.mat.uniforms.k!.value as THREE.Vector3[]; for (let i = 0; i < G; i++) { const c = this.now[i]!; k[i]!.set(c.r, c.g, c.b).multiplyScalar(this.scale[i]!); this.drawn[i]!.copy(c); } r.setRenderTarget(this.rt); r.render(this.scene, this.cam); }
    if (this.far(this.inVolume, 0.03)) this.mix();
  }
  /** what a white ball shows at a place, per candela of one lamp */
  level(g: number, x: number, y: number, z: number): number { if (!this.src) return 0.02; const i = Math.round((x + 5.75) * 4), j = Math.round((y + 1.45) * 4), k = Math.round((z + 4.25) * 4), o = (g * N + (k * NY + j) * NX + i) * 6; return this.src[o]! * 0.3 + this.src[o + 1]! * 0.59 + this.src[o + 2]! * 0.11; }
  private mix(): void {
    const S = this.src!, on: [number, THREE.Color, number][] = []; for (let g = 0; g < G; g++) { const c = this.now[g]!; this.inVolume[g]!.copy(c); if (c.r + c.g + c.b > 1e-4) on.push([g * N * 6, c, c.r * 0.3 + c.g * 0.59 + c.b * 0.11]); }
    for (let i = 0; i < N; i++) {
      let r = 0, g = 0, b = 0, x = 0, y = 0, z = 0; const o = i * 6, p = i * 4;
      for (const [at, c, l] of on) { const q = at + o; r += S[q]! * c.r; g += S[q + 1]! * c.g; b += S[q + 2]! * c.b; x += S[q + 3]! * l; y += S[q + 4]! * l; z += S[q + 5]! * l; }
      this.a[p] = half(r); this.a[p + 1] = half(g); this.a[p + 2] = half(b); this.b[p] = half(x); this.b[p + 1] = half(y); this.b[p + 2] = half(z);
    }
    this.va.needsUpdate = this.vb.needsUpdate = true;
  }
  dispose(): void { this.va.dispose(); this.vb.dispose(); this.rt.dispose(); this.mat?.dispose(); for (const t of this.textures) t.dispose(); }
}
const F = new Float32Array(1), I = new Uint32Array(F.buffer);
function half(v: number): number { F[0] = v; const x = I[0]!, s = (x >>> 16) & 0x8000, e = ((x >>> 23) & 255) - 112; return e <= 0 ? s : e > 30 ? s | 0x7bff : s | (e << 10) | ((x >>> 13) & 0x3ff); }
