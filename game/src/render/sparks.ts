/** Sparks: one pool of glowing streaks, one draw. Hot white core, orange tail, solid enough to show against a lit wall. */
import * as THREE from 'three';
import type { Vec3 } from '../contract';

const N = 160;
export class Sparks {
  readonly mesh: THREE.Mesh;
  private readonly pos = new Float32Array(N * 12); private readonly vel = new Float32Array(N * 12); private readonly heat = new Float32Array(N * 4);
  private readonly p = new Float32Array(N * 3); private readonly v = new Float32Array(N * 3); private readonly life = new Float32Array(N); private readonly fat = new Float32Array(N); private next = 0; private live = 0;
  constructor() {
    const g = new THREE.BufferGeometry(), corner = new Float32Array(N * 8), idx = new Uint16Array(N * 6), at = (n: string, a: Float32Array, k: number, moves = true) => { const b = new THREE.BufferAttribute(a, k); if (moves) b.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, b); };
    for (let i = 0; i < N; i++) { corner.set([-1, 0, 1, 0, 1, 1, -1, 1], i * 8); const o = i * 4; idx.set([o, o + 1, o + 2, o, o + 2, o + 3], i * 6); }
    at('position', this.pos, 3); at('vel', this.vel, 3); at('heat', this.heat, 1); at('corner', corner, 2, false); g.setIndex(new THREE.BufferAttribute(idx, 1));
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `attribute vec3 vel; attribute vec2 corner; attribute float heat; varying vec2 c; varying float h;
void main(){ c = corner; h = heat; vec3 a = (viewMatrix*vec4(position,1.)).xyz, b = (viewMatrix*vec4(position-vel*.028,1.)).xyz; vec2 d = b.xy-a.xy; float l = length(d); d = l > 1e-4 ? d/l : vec2(0.,1.);
  float w = .011*min(1.,h*1.6); vec3 p = mix(a,b,corner.y); p.xy += vec2(-d.y,d.x)*corner.x*w + d*(corner.y*2.-1.)*w; gl_Position = h > 0. ? projectionMatrix*vec4(p,1.) : vec4(0.,0.,2.,1.); }`,
      fragmentShader: `varying vec2 c; varying float h;
void main(){ float y = c.y, w = 1.-abs(c.x), body = smoothstep(0.,.35,y)*(1.-y*.55)*(1.-smoothstep(.75,1.,y)), core = smoothstep(.45,.9,w)*(1.-smoothstep(.1,.75,y)), a = clamp(smoothstep(0.,.55,w)*body*1.3,0.,1.)*min(1.,h*2.);
  vec3 k = mix(vec3(2.6,.42,.03), vec3(9.,5.2,1.6), core*min(1.,h*1.4)); gl_FragColor = vec4(k*a, a); }`,
    }));
    this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.name = 'sparks';
  }
  burst(at: Vec3, power: number): void {
    const n = Math.round(16 + power * 36);
    for (let k = 0; k < n; k++) {
      const i = this.next, o = i * 3; this.next = (i + 1) % N; const a = Math.random() * 6.283, s = 0.5 + Math.random() * 2.6 * (0.5 + power);
      this.p[o] = at[0]; this.p[o + 1] = at[1]; this.p[o + 2] = at[2]; this.v[o] = Math.cos(a) * s * 0.7; this.v[o + 1] = Math.random() * 2.4; this.v[o + 2] = Math.abs(Math.sin(a)) * s; this.life[i] = 0.35 + Math.random() * 0.7; this.fat[i] = 0.6 + Math.random() * 0.6;
    }
    this.live = 1; this.mesh.visible = true;
  }
  frame(dt: number): void {
    if (!this.live) return; this.live = 0; const { p, v, life } = this;
    for (let i = 0; i < N; i++) {
      if (life[i]! > 0) {
        this.live++; life[i]! -= dt; const o = i * 3; v[o + 1]! -= 7 * dt; for (let k = 0; k < 3; k++) p[o + k]! += v[o + k]! * dt;
        if (p[o + 1]! < 0.012) { p[o + 1] = 0.012; v[o + 1]! *= -0.35; }
      }
      const h = Math.max(0, Math.min(1, life[i]! * 2.4)) * this.fat[i]!; for (let c = 0; c < 4; c++) { const j = i * 4 + c; this.heat[j] = h; for (let k = 0; k < 3; k++) { this.pos[j * 3 + k] = p[i * 3 + k]!; this.vel[j * 3 + k] = v[i * 3 + k]!; } }
    }
    const a = this.mesh.geometry.attributes; a.position!.needsUpdate = a.vel!.needsUpdate = a.heat!.needsUpdate = true; this.mesh.visible = this.live > 0;
  }
  clear(): void { this.life.fill(0); this.heat.fill(0); this.live = 0; this.mesh.visible = false; }
}

const M = 40;
/** Smoke: soft gray puffs that rise, spread and thin out. One draw. */
export class Smoke {
  readonly mesh: THREE.Mesh; private readonly at = new Float32Array(M * 4); private readonly look = new Float32Array(M * 4); private readonly v = new Float32Array(M * 3); private readonly age = new Float32Array(M).fill(9); private readonly span = new Float32Array(M).fill(1); private next = 0; private owed = 0;
  readonly light = { value: new THREE.Color(0.2, 0.2, 0.2) };
  constructor() {
    const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(2, 2); g.index = q.index; g.setAttribute('position', q.attributes.position!); g.instanceCount = M;
    for (const [n, a] of [['at', this.at], ['look', this.look]] as const) g.setAttribute(n, new THREE.InstancedBufferAttribute(a, 4).setUsage(THREE.DynamicDrawUsage));
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { lit: this.light },
      vertexShader: 'attribute vec4 at, look; varying vec2 c; varying vec4 k; void main(){ c = position.xy; k = look; float s = sin(look.y), o = cos(look.y); vec4 p = viewMatrix*vec4(at.xyz,1.); p.xy += mat2(o,s,-s,o)*position.xy*at.w; gl_Position = look.x > .002 ? projectionMatrix*p : vec4(0.,0.,2.,1.); }',
      fragmentShader: `varying vec2 c; varying vec4 k; uniform vec3 lit; float h(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031); q += dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); } float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
void main(){ vec2 p = c*1.6+k.z; float s = n(p*1.3+n(p*2.1)*1.4)*.6+n(p*4.)*.4, r = length(c), a = smoothstep(1., .25, r+(s-.5)*1.5)*k.x*smoothstep(1., .75, r); gl_FragColor = vec4(lit*mix(.16, .95, smoothstep(.25,.75,s))+vec3(1.6,.6,.15)*k.w, a); }` }));
    this.mesh.frustumCulled = false; this.mesh.name = 'smoke'; this.mesh.renderOrder = 5;
  }
  puff(p: Vec3, n: number, hot = 0): void { for (let j = 0; j < n; j++) { const i = this.next; this.next = (i + 1) % M; this.at.set([p[0] + (Math.random() - 0.5) * 0.05, p[1] + (Math.random() - 0.5) * 0.04, p[2] + 0.03 + Math.random() * 0.04, 0.03], i * 4); this.look.set([0, Math.random() * 6.3, Math.random() * 50, hot], i * 4); this.v.set([(Math.random() - 0.5) * 0.12, 0.16 + Math.random() * 0.22, 0.03 + Math.random() * 0.1], i * 3); this.age[i] = 0; this.span[i] = 2 + Math.random() * 2.4; } }
  /** a joint that glows and smokes on its own */
  seep(p: Vec3, dt: number): void { this.owed += dt * 5; if (this.owed > 1) { this.owed = 0; this.puff(p, 1, 0.15); } }
  frame(dt: number): void {
    let on = false; for (let i = 0; i < M; i++) { const t = (this.age[i]! += dt) / this.span[i]!; if (t >= 1) { this.look[i * 4] = 0; continue; } on = true; for (let k = 0; k < 3; k++) this.at[i * 4 + k]! += this.v[i * 3 + k]! * dt * (1 - t * 0.6); this.at[i * 4 + 3] = 0.035 + 0.24 * Math.sqrt(t); this.look[i * 4] = 0.95 * Math.min(1, t * 9) * (1 - t) ** 1.5; this.look[i * 4 + 1]! += dt * 0.25 * (i % 2 ? 1 : -1); this.look[i * 4 + 3]! *= 1 - dt * 5; }
    this.mesh.visible = on; if (on) { this.mesh.geometry.attributes.at!.needsUpdate = true; this.mesh.geometry.attributes.look!.needsUpdate = true; }
  }
  clear(): void { this.age.fill(9); }
}
