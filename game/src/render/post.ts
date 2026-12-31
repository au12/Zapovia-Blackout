/**
 * From light to picture. resolve(): contact shadows, the headlamp's beam in the dust, all in half size. Then bloom, exposure and one last pass
 * with two looks: phone footage (third person) and the fisheye bodycam. The fisheye mixes two flat renders, a sharp middle and a wide surround.
 */
import * as THREE from 'three';
import type { Tier } from './quality';

/** half diagonal of the sharp middle picture */
export const INNER = (58 * Math.PI) / 180;
const VERT = 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}';
const HASH = 'float ign(vec2 p){return fract(52.9829189*fract(dot(floor(p),vec2(.06711056,.00583715))));}';

/** r: openness, g: view depth / 16, ba: light in the air (warm bulb haze, headlamp beam) */
const AIR = `precision highp float; varying vec2 u; uniform highp sampler2D tD; uniform mat4 iproj, cam; uniform vec2 px, proj; uniform vec4 lampA, bulb; uniform vec3 lampD; uniform float near, far, t; ${HASH}
float dep(vec2 q){ float z = texture2D(tD, q).r*2.-1.; return 2.*near*far/(far+near-z*(far-near)); }
vec3 at(vec2 q, float d){ return vec3((q*2.-1.)/proj*d, -d); }
float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); vec4 a = fract(sin(vec4(0.,1.,57.,58.)+dot(i,vec3(1.,57.,113.)))*43758.5453), b = fract(sin(vec4(113.,114.,170.,171.)+dot(i,vec3(1.,57.,113.)))*43758.5453); vec4 m = mix(a,b,f.z); vec2 n = mix(m.xy,m.zw,f.y); return mix(n.x,n.y,f.x); }
void main(){ float d = dep(u); vec3 p = at(u, d);
  vec3 r = at(u+vec2(px.x,0.), dep(u+vec2(px.x,0.)))-p, l = p-at(u-vec2(px.x,0.), dep(u-vec2(px.x,0.))), a = at(u+vec2(0.,px.y), dep(u+vec2(0.,px.y)))-p, b = p-at(u-vec2(0.,px.y), dep(u-vec2(0.,px.y)));
  vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(a.z) < abs(b.z) ? a : b)); float j = ign(gl_FragCoord.xy), occ = 0.;
  for (int k = 0; k < 2; k++) { float R = k == 0 ? .10 : .42; vec2 s = proj*R/d*.5; s = min(s, vec2(.22)); // a tight one for edges and a wide one for corners
    for (int i = 0; i < SAMPLES; i++) { float f = (float(i)+j)/float(SAMPLES), g = 6.2832*(float(i)*.618034+j); vec2 q = u+vec2(cos(g),sin(g))*sqrt(f)*s; if (q.x < 0. || q.y < 0. || q.x > 1. || q.y > 1.) continue; vec3 v = at(q, dep(q))-p; float m = dot(v,v); occ += max(0., dot(v,n)/sqrt(m+1e-5)-.09)*smoothstep(R*R*2.2, R*R*.25, m)*(k == 0 ? .7 : 1.15); } }
  float open = pow(max(0., 1.-occ/float(SAMPLES)*1.35), 1.25);
  // march through the dust
  vec3 o = cam[3].xyz, w = (cam*vec4(p, 0.)).xyz; float L = min(length(w), 7.); w = normalize(w); float beam = 0., haze = 0., h = L/float(STEPS);
  for (int i = 0; i < STEPS; i++) { vec3 q = o+w*(float(i)+j)*h, v = q-lampA.xyz; float m = length(v), c = dot(v/m, lampD); beam += smoothstep(.845, .985, c)*exp(-m*.28)/(.22+m*m*.8)*(.55+.9*n3(q*3.1+vec3(t*.05,-t*.03,t*.04))); vec3 e = q-bulb.xyz; haze += step(q.z, 2.35)/(.05+dot(e,e)); }
  gl_FragColor = vec4(open, d/16., haze*h*bulb.w*.0008, beam*h*lampA.w*.012); }`;
const BLUR = `precision highp float; varying vec2 u; uniform sampler2D tA; uniform vec2 px; void main(){ vec4 c = texture2D(tA, u), s = c; float w = 1.; vec2 ab = c.ba; float ww = 1.;
  for (int i = -3; i <= 3; i++) { if (i == 0) continue; vec4 q = texture2D(tA, u+px*float(i)*1.3); float g = exp(-float(i*i)*.16), k = g*step(abs(q.g-c.g), .004+c.g*.03); s.r += q.r*k; w += k; ab += q.ba*g; ww += g; } gl_FragColor = vec4(s.r/w, c.g, ab/ww); }`;
const JOIN = `precision highp float; varying vec2 u; uniform sampler2D tC, tA; uniform float airOn; uniform vec3 warm, cold;
void main(){ vec3 c = min(texture2D(tC, u).rgb, vec3(60.)); if (airOn > 0.) { vec4 a = texture2D(tA, u); float l = dot(c, vec3(.3,.59,.11)), o = mix(a.r, 1., smoothstep(1.2, 5., l)); c *= mix(vec3(o), pow(vec3(max(o,.001)), vec3(.8,.95,1.05)), .6); c += warm*a.b + cold*a.a; } gl_FragColor = vec4(c, 1.); }`;
const DOWN = `precision highp float; varying vec2 u; uniform sampler2D tA; uniform vec2 px; uniform float first; vec3 g(vec2 o){ vec3 c = texture2D(tA, u+o*px).rgb; if (first > 0.) { float l = max(c.r, max(c.g, c.b)); c *= max(l-1.05, 0.)/max(l, 1e-3); c = min(c, vec3(24.))/(1.+dot(c, vec3(.03))); } return c; }
void main(){ gl_FragColor = vec4(g(vec2(0.))*.25 + (g(vec2(1.,1.))+g(vec2(-1.,1.))+g(vec2(1.,-1.))+g(vec2(-1.,-1.)))*.125 + (g(vec2(2.,0.))+g(vec2(-2.,0.))+g(vec2(0.,2.))+g(vec2(0.,-2.)))*.0625, 1.); }`;
const UP = `precision highp float; varying vec2 u; uniform sampler2D tA, tB; uniform vec2 px; uniform float k; void main(){ vec3 s = texture2D(tB, u).rgb*4.; s += (texture2D(tB,u+px*vec2(1.,0.)).rgb+texture2D(tB,u-px*vec2(1.,0.)).rgb+texture2D(tB,u+px*vec2(0.,1.)).rgb+texture2D(tB,u-px*vec2(0.,1.)).rgb)*2.+texture2D(tB,u+px).rgb+texture2D(tB,u-px).rgb+texture2D(tB,u+px*vec2(1.,-1.)).rgb+texture2D(tB,u+px*vec2(-1.,1.)).rgb; gl_FragColor = vec4(texture2D(tA, u).rgb+s/16.*k, 1.); }`;
/** one pixel: how bright the middle of the picture is, easing toward the new value */
const METER = `precision highp float; varying vec2 u; uniform sampler2D tA, tB; uniform float k; void main(){ float s = 0., w = 0.; for (int y = 0; y < 8; y++) for (int x = 0; x < 12; x++) { vec2 q = (vec2(float(x), float(y))+.5)/vec2(12.,8.); float g = 1.2-length(q-.5); s += log(max(dot(texture2D(tA, q).rgb, vec3(.3,.59,.11)), .004))*g; w += g; } float now = s/w, old = texture2D(tB, vec2(.5)).r; gl_FragColor = vec4(mix(old, now, k), 0., 0., 1.); }`;
const FRAG = `
precision highp float; uniform sampler2D tA, tB, tG, tE; uniform float fish, inner, t, grain, shock, bloom, sharp, meter; uniform vec2 asp, px; varying vec2 u;
float h(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec2 A, B, D; float K, gr, gt; // where this pixel lies in the sharp and in the wide picture, and how much of each
void find(vec2 n){ // n: screen NDC
  if (fish <= 0.) { A = n*.5+.5; B = A; K = 1.; return; }
  vec2 p = n*asp; float r = max(length(p), 1e-4), th = min(r*fish, 1.5), t = tan(th); D = p/r; vec2 d = D/asp;
  gr = fish/(cos(th)*cos(th)); gt = t/r;
  vec2 a = d*(t/tan(inner)); B = clamp(d*(t/tan(fish)), -.985, .985)*.5+.5;
  A = a*.5+.5; K = smoothstep(.98, .82, max(abs(a.x), abs(a.y))); }
vec3 at(vec2 o){ // o: a small step in NDC, so near that the lens is flat
  if (fish <= 0.) return texture2D(tA, A+o*.5).rgb;
  vec2 q = o*asp; q = (D*dot(q, D)*(gr-gt) + q*gt)/asp*.5;
  vec3 c = K < 1. ? texture2D(tB, clamp(B+q/tan(fish), .004, .996)).rgb : vec3(0.);
  return K > 0. ? mix(c, texture2D(tA, clamp(A+q/tan(inner), .002, .998)).rgb, K) : c; }
vec3 film(vec3 x){ // a soft toe and a long shoulder, and bright colors bleach the way film does
  mat3 a = mat3(.59719,.07600,.02840, .35458,.90834,.13383, .04823,.01566,.83777), b = mat3(1.60475,-.10208,-.00327, -.53108,1.10813,-.07276, -.07367,-.00605,1.07602);
  x = a*x; x = (x*(x+.0245786)-.000090537)/(x*(.983729*x+.4329510)+.238081); return clamp(b*x, 0., 1.); }
void main(){
  vec2 n = u*2.-1.; float r = length(n*asp), ca = (fish > 0. ? .0026 : .0007)*r*r + shock*.012; find(n);
  if (shock > 0.) { float row = floor(u.y*90.); n.x += (h(vec2(row, t))-.5)*step(.82, h(vec2(row*.13, t+3.)))*shock*.12; find(n); }
  vec3 c = at(vec2(0.)); c.r = at(-n*ca).r; c.b = at(n*ca*.6).b;
  vec3 bl = at(vec2(px.x*2.,0.))+at(-vec2(px.x*2.,0.))+at(vec2(0.,px.y*2.))+at(-vec2(0.,px.y*2.));
  vec3 cs = c/(1.+c), bs = bl*.25/(1.+bl*.25); cs = clamp(cs + clamp(cs - bs, -.06, .06)*sharp, 0., .985); c = cs/(1.-cs);
  vec2 g = fish > 0. ? clamp(A, 0., 1.) : A; vec3 glow = texture2D(tG, g).rgb*(fish > 0. ? mix(.4, 1., K) : 1.);
  float dirt = smoothstep(.62, .9, h(floor(u*vec2(23.,13.)))*.35+.65*(.5+.5*sin(u.x*31.+sin(u.y*17.)*2.)*sin(u.y*23.+sin(u.x*13.)*2.)));
  c += glow*bloom*(1.+dirt*(fish > 0. ? 2.2 : .8));
  float m = exp(texture2D(tE, vec2(.5)).r), ex = clamp(.115/max(m, .006), fish > 0. ? .42 : .55, fish > 0. ? 2.2 : 1.9); c *= mix(1., ex, meter)*1.55;
  c = film(c); c = mix(c, c*c*(3.-2.*c), .35); c = pow(c, vec3(1./2.2));
  float l = dot(c, vec3(.3,.59,.11));
  c += (vec3(-.010,.004,.014)*(1.-smoothstep(.0,.45,l)) + vec3(.020,.006,-.022)*smoothstep(.35,.9,l)); // cold shadows, warm lights
  c = mix(vec3(l), c, fish > 0. ? .90 : 1.08);
  if (fish > 0.) c = c*vec3(.97,1.012,1.0);
  c += (h(gl_FragCoord.xy + t*17.)-.5)*grain*(1.15-l*.8);
  c *= 1. - (fish > 0. ? .46 : .26)*smoothstep(.5, 1.08, r);            // soft vignette, never black
  gl_FragColor = vec4(c, 1.); }`;

const half = (depthBuffer = false, filter: THREE.MagnificationTextureFilter = THREE.LinearFilter) => new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, depthBuffer, minFilter: filter, magFilter: filter });
export interface Air { lamp: THREE.Vector3; dir: THREE.Vector3; beam: number; bulb: THREE.Vector3; haze: number; warm: THREE.Color; cold: THREE.Color }
export class Post {
  readonly a = this.target(); readonly b = this.target();
  private readonly ca = half(); private readonly cb = half(); private readonly air = [half(), half()] as const; private readonly down = [0, 1, 2, 3, 4, 5].map(() => half()); private readonly up = [0, 1, 2, 3, 4].map(() => half()); private meters = [half(false, THREE.NearestFilter), half(false, THREE.NearestFilter)] as [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  private readonly scene = new THREE.Scene(); private readonly cam = new THREE.Camera(); private readonly quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); private readonly mats = new Map<string, THREE.ShaderMaterial>(); private tier: Tier = 'medium'; private w = 8; private h = 8; private first = true;
  constructor() { this.quad.frustumCulled = false; this.scene.add(this.quad); for (const m of this.meters) m.setSize(1, 1); }
  private target(): THREE.WebGLRenderTarget { const t = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, samples: 4, resolveDepthBuffer: true }); t.depthTexture = new THREE.DepthTexture(8, 8, THREE.UnsignedIntType); return t; }
  private pass(r: THREE.WebGLRenderer, name: string, frag: string, to: THREE.WebGLRenderTarget | null, u: Record<string, unknown>, defines: Record<string, number> = {}): void {
    let m = this.mats.get(name); if (!m) { m = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, vertexShader: VERT, fragmentShader: frag, defines, uniforms: Object.fromEntries(Object.keys(u).map((k) => [k, { value: null }])) }); this.mats.set(name, m); }
    for (const [k, x] of Object.entries(u)) m.uniforms[k]!.value = x; this.quad.material = m; r.setRenderTarget(to); r.render(this.scene, this.cam);
  }
  size(w: number, h: number, samples: number, surround: number, tier: Tier): void {
    this.tier = tier; this.w = w = Math.max(8, w); this.h = h = Math.max(8, h); this.first = true;
    for (const t of [this.a, this.b]) { const k = t === this.b ? surround : 1; t.setSize(Math.round(w * k), Math.round(h * k)); if (t.samples !== samples) { t.samples = samples; t.dispose(); } }
    this.ca.setSize(w, h); this.cb.setSize(this.b.width, this.b.height); for (const t of this.air) t.setSize(w >> 1, h >> 1); this.down.forEach((t, i) => t.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1)))); this.up.forEach((t, i) => t.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1))));
  }
  private readonly px = new THREE.Vector2(); private readonly pr = new THREE.Vector2(); private readonly lampA = new THREE.Vector4(); private readonly bulbA = new THREE.Vector4();
  /** contact shadows and dusty air for one flat render */
  private resolve(r: THREE.WebGLRenderer, from: THREE.WebGLRenderTarget, to: THREE.WebGLRenderTarget, cam: THREE.PerspectiveCamera, air: Air): void {
    const p = cam.projectionMatrix.elements, [x, y] = this.air, w = x.width, h = x.height, n = this.tier === 'high' ? 12 : 6;
    this.pass(r, `air${n}`, AIR, x, { tD: from.depthTexture, cam: cam.matrixWorld, px: this.px.set(1 / w, 1 / h), proj: this.pr.set(p[0]!, p[5]!), lampA: this.lampA.set(air.lamp.x, air.lamp.y, air.lamp.z, air.beam), lampD: air.dir, bulb: this.bulbA.set(air.bulb.x, air.bulb.y, air.bulb.z, air.haze), near: cam.near, far: cam.far, t: performance.now() / 1000 % 1000 }, { SAMPLES: n, STEPS: n });
    this.pass(r, 'blur', BLUR, y, { tA: x.texture, px: new THREE.Vector2(1 / w, 0) }); this.pass(r, 'blur', BLUR, x, { tA: y.texture, px: new THREE.Vector2(0, 1 / h) });
    this.pass(r, 'join', JOIN, to, { tC: from.texture, tA: x.texture, airOn: 1, warm: air.warm, cold: air.cold });
  }
  draw(r: THREE.WebGLRenderer, o: { fish: number; aspect: number; time: number; grain: number; shock: number; dt: number; cam: THREE.PerspectiveCamera; wide: THREE.PerspectiveCamera; air: Air }): void {
    const plain = this.tier === 'low', A = plain ? this.a : this.ca, B = plain ? this.b : this.cb, d = Math.hypot(o.aspect, 1);
    if (!plain) {
      this.resolve(r, this.a, this.ca, o.cam, o.air); if (o.fish) this.resolve(r, this.b, this.cb, o.wide, o.air);
      let from = A; this.down.forEach((t, i) => { this.pass(r, 'down', DOWN, t, { tA: from.texture, px: new THREE.Vector2(1 / from.width, 1 / from.height), first: i ? 0 : 1 }); from = t; });
      let low = this.down[5]!; for (let i = 4; i >= 0; i--) { this.pass(r, 'up', UP, this.up[i]!, { tA: this.down[i]!.texture, tB: low.texture, px: new THREE.Vector2(1 / low.width, 1 / low.height), k: 0.85 }); low = this.up[i]!; }
    }
    const [x, y] = this.meters; this.pass(r, 'meter', METER, y, { tA: A.texture, tB: x.texture, k: this.first ? 1 : 1 - Math.exp(-o.dt * (o.fish ? 2.6 : 1.4)) }); this.meters = [y, x]; this.first = false;
    this.pass(r, 'film', FRAG, null, { tA: A.texture, tB: B.texture, tG: this.up[0]!.texture, tE: y.texture, fish: o.fish, inner: INNER, asp: new THREE.Vector2(o.aspect / d, 1 / d), px: new THREE.Vector2(1 / this.w, 1 / this.h), t: o.time, grain: o.grain, shock: o.shock, bloom: plain ? 0 : 0.055, sharp: o.fish ? 0.5 : 0.35, meter: 1 });
  }
  dispose(): void { for (const t of [this.a, this.b, this.ca, this.cb, ...this.air, ...this.down, ...this.up, ...this.meters]) { t.depthTexture?.dispose(); t.dispose(); } for (const m of this.mats.values()) m.dispose(); this.quad.geometry.dispose(); }
}
