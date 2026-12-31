/**
 * One full-screen pass with two looks: phone footage (third person) and the fisheye bodycam.
 * The fisheye mixes two flat renders, a sharp middle and a wide surround: one flat image cannot reach 80 degrees off axis and stay sharp.
 */
import * as THREE from 'three';

/** half diagonal of the sharp middle picture */
export const INNER = (58 * Math.PI) / 180;
const FRAG = `
precision highp float; uniform sampler2D tA, tB; uniform float fish, inner, t, grain, dark, shock; uniform vec2 asp, px; varying vec2 u;
float h(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec3 at(vec2 n){ // n: screen NDC -> color
  if (fish <= 0.) return texture2D(tA, n*.5+.5).rgb;
  vec2 p = n*asp; float r = max(length(p), 1e-4), th = r*fish; vec2 d = p/r;
  vec2 a = d*tan(min(th,1.5))/tan(inner)/asp, b = d*tan(min(th,1.5))/tan(fish)/asp;
  float e = max(abs(a.x), abs(a.y)), k = smoothstep(.98, .88, e);
  vec3 c = k < 1. ? texture2D(tB, clamp(b,-.998,.998)*.5+.5).rgb : vec3(0.);
  return k > 0. ? mix(c, texture2D(tA, a*.5+.5).rgb, k) : c; }
vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
void main(){
  vec2 n = u*2.-1.; float r = length(n*asp), ca = (fish > 0. ? .0045 : .0012)*r*r + shock*.012;
  vec3 c = at(n); c.r = at(n*(1.-ca)).r; c.b = at(n*(1.+ca*.6)).b;
  vec3 bl = at(n+vec2(px.x*2.5,0.))+at(n-vec2(px.x*2.5,0.))+at(n+vec2(0.,px.y*2.5))+at(n-vec2(0.,px.y*2.5));
  vec3 cs = c/(1.+c), bs = bl*.25/(1.+bl*.25); cs = clamp(cs + clamp(cs - bs, -.08, .08)*(fish > 0. ? .4 : .55), 0., .985); c = cs/(1.-cs); // small-sensor sharpening, without halos
  c += max(bl*.25 - 1., 0.)*.25;                                        // blown highlights bleed
  c = aces(c*1.12); c = pow(c, vec3(1./2.2));
  float l = dot(c, vec3(.3,.59,.11));
  c = mix(vec3(l), c, fish > 0. ? .84 : .96);
  c = fish > 0. ? c*vec3(.96,1.01,1.0) : c*vec3(1.01,1.,.965) + vec3(.008,.006,.01);
  c += (h(floor(u*vec2(1280.,720.)) + t)-.5)*grain*(1.1-l*.7);
  c *= 1. - (fish > 0. ? .42 : .2)*smoothstep(.55, 1.08, r);            // soft vignette, never black
  gl_FragColor = vec4(c*(1.-dark), 1.); }`;

export class Post {
  readonly a = this.target(); readonly b = this.target();
  private readonly scene = new THREE.Scene(); private readonly cam = new THREE.Camera(); private readonly mat: THREE.ShaderMaterial;
  constructor() {
    this.mat = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: FRAG,
      uniforms: { tA: { value: this.a.texture }, tB: { value: this.b.texture }, fish: { value: 0 }, inner: { value: INNER }, t: { value: 0 }, grain: { value: 0.05 }, dark: { value: 0 }, shock: { value: 0 }, asp: { value: new THREE.Vector2(1, 1) }, px: { value: new THREE.Vector2(0.001, 0.001) } } });
    const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat); q.frustumCulled = false; this.scene.add(q);
  }
  private target(): THREE.WebGLRenderTarget { return new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, samples: 4 }); }
  size(w: number, h: number, samples: number): void { for (const t of [this.a, this.b]) { t.setSize(Math.max(8, w), Math.max(8, h)); if (t.samples !== samples) { t.samples = samples; t.dispose(); } } this.mat.uniforms.px!.value.set(1 / w, 1 / h); }
  draw(r: THREE.WebGLRenderer, o: { fish: number; aspect: number; time: number; grain: number; shock: number }): void {
    const U = this.mat.uniforms, d = Math.hypot(o.aspect, 1); U.fish!.value = o.fish; U.asp!.value.set(o.aspect / d, 1 / d); U.t!.value = o.time; U.grain!.value = o.grain; U.shock!.value = o.shock;
    r.setRenderTarget(null); r.render(this.scene, this.cam);
  }
  dispose(): void { this.a.dispose(); this.b.dispose(); this.mat.dispose(); }
}
