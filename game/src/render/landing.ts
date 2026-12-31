/** The landing: shell, vestibules, stairs, furniture and clutter. Built from layout.ts; collides with nothing (world owns that). */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { FlatId, Vec3 } from '../contract';
import { DOORS, FURNITURE, PANEL, ROOM, STAIRS, STEPS, VESTIBULE } from '../layout';
import type { Batch } from './batch';
import { bevelBox } from './geo';
import { grimy, isNamed, material, shell, type ShellName } from './materials';

/** the stair window over the tool stand; the baked moonlight comes through it (tools/light/bake.c) */
const WINDOW = { z: -1, w: 1, y: 1.34, h: 1.08 };
const FLATS = Object.keys(DOORS) as FlatId[];
export interface Glow { position: THREE.Vector3; color: THREE.Color; intensity: number; distance: number }
export interface FlatGlow { flat: FlatId; pane: THREE.MeshStandardMaterial; crack: THREE.MeshBasicMaterial; spill: THREE.MeshBasicMaterial; /** lights whoever stands there; the renderer lends it a real lamp */ light: Glow | null; room: THREE.Group | null; shade: THREE.MeshStandardMaterial | null; base: THREE.Vector3; out: THREE.Vector3; tint: THREE.Color; now: number }
export interface Landing { root: THREE.Group; /** hidden while the camera stands outside the open south side */ south: THREE.Group; flats: FlatGlow[]; bulb: THREE.Mesh; bulbMat: THREE.MeshStandardMaterial; puddle: THREE.Mesh }

/** a rectangle from corner o along u and v, texture in metres */
function quad(o: Vec3, u: Vec3, v: Vec3, m: THREE.Material, scale = 0.5): THREE.Mesh {
  const g = new THREE.BufferGeometry(), U = new THREE.Vector3(...u), V = new THREE.Vector3(...v), n = U.clone().cross(V).normalize(), a = U.length(), b = V.length();
  const p = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([s, t]) => new THREE.Vector3(...o).addScaledVector(U, s!).addScaledVector(V, t!));
  g.setAttribute('position', new THREE.Float32BufferAttribute(p.flatMap((q) => [q.x, q.y, q.z]), 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([n, n, n, n].flatMap((q) => [q.x, q.y, q.z]), 3));
  const s = o[0] * 0.37 + o[2] * 0.61, t = o[1] * scale; g.setAttribute('uv', new THREE.Float32BufferAttribute([s, t, s + a * scale, t, s + a * scale, t + b * scale, s, t + b * scale], 2)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; return mesh;
}
/** a box with worn edges; its texture is laid on in meters, along the longer side */
export function box(w: number, h: number, d: number, p: Vec3, m: THREE.Material, yaw = 0): THREE.Mesh {
  const g = bevelBox(w, h, d, p[0] * 0.37 + p[1] * 0.71 + p[2] * 0.53);
  const o = new THREE.Mesh(g, m); o.position.set(...p); o.rotation.y = yaw; o.castShadow = o.receiveShadow = true; return o;
}
/** a piece of wall, floor or ceiling: corner, two sides, and the part of its picture */
function face(o: Vec3, u: Vec3, v: Vec3, name: ShellName, uv: [number, number, number, number]): THREE.Mesh { const q = quad(o, u, v, shell(name)); q.geometry.setAttribute('uv', new THREE.Float32BufferAttribute([uv[0], uv[1], uv[2], uv[1], uv[2], uv[3], uv[0], uv[3]], 2)); return q; }
/** a molding: a flat profile (depth, height) drawn along x */
function molding(len: number, profile: [number, number][], m: THREE.Material): THREE.Mesh { const s = new THREE.Shape(profile.map(([x, y]) => new THREE.Vector2(x, y))), g = new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: false }); g.rotateY(-Math.PI / 2); g.translate(len / 2, 0, 0); const U = g.attributes.uv!, P = g.attributes.position!; for (let i = 0; i < P.count; i++) U.setXY(i, P.getY(i) * 0.9 + 0.3, P.getX(i) * 0.9); const o = new THREE.Mesh(g, m); o.receiveShadow = true; return o; }
function tube(pts: Vec3[], r: number, m: THREE.Material): THREE.Mesh {
  const l: THREE.BufferGeometry[] = []; // straight runs that overlap at the bends
  for (let i = 1; i < pts.length; i++) { const a = new THREE.Vector3(...pts[i - 1]!), b = new THREE.Vector3(...pts[i]!), d = b.clone().sub(a).normalize().multiplyScalar(r * 0.8); if (i > 1) a.sub(d); if (i < pts.length - 1) b.add(d); l.push(new THREE.TubeGeometry(new THREE.LineCurve3(a, b), 1, r, 10)); }
  const o = new THREE.Mesh(mergeGeometries(l), m); o.castShadow = o.receiveShadow = true; return o;
}
/** a printed sheet or plate */
function sheet(w: number, h: number, bg: string, draw: (g: CanvasRenderingContext2D, W: number, H: number) => void, clear = false): THREE.Mesh {
  const c = document.createElement('canvas'); c.width = 512; c.height = Math.round((512 * h) / w); const g = c.getContext('2d')!;
  if (!clear) { g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height); } draw(g, c.width, c.height);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, roughness: 0.9, transparent: clear, polygonOffset: true, polygonOffsetFactor: -2 })); m.receiveShadow = true; m.userData.sheet = c; return m;
}
const words = (g: CanvasRenderingContext2D, lines: [string, number, number][], W: number, color: string) => { g.fillStyle = color; g.textAlign = 'center'; for (const [s, y, size] of lines) { g.font = `bold ${size}px "Arial Narrow", Arial, sans-serif`; g.fillText(s, W / 2, y, W * 0.84); } };

/** Forty years of neighbors: nothing here can be touched, and none of it stands where he walks. */
function clutter(root: THREE.Group, stick: (m: THREE.Mesh, p: Vec3, roll?: number, yaw?: number) => void, paper: typeof sheet): void {
  const R = ROOM, add = (...o: THREE.Object3D[]) => root.add(...o), iron = material('metal:#3a3d3c'), glass = material('glass:#cfe0cf'), tin = material('metal:#9a9a92');
  const turned = (p: [number, number][], m: THREE.Material, at: Vec3, n = 24) => { const o = new THREE.Mesh(new THREE.LatheGeometry(p.map(([x, y]) => new THREE.Vector2(x, y)), n), m); o.position.set(...at); o.castShadow = o.receiveShadow = true; add(o); return o; };
  // under the tool stand: pickles, paint, old papers
  for (const [i, z] of [-1.5, -1.27, -1.06].entries()) { const at: Vec3 = [-3.24 + (i % 2) * 0.06, 0.265, z]; turned([[0, 0], [0.074, 0], [0.078, 0.01], [0.078, 0.17], [0.055, 0.205], [0.05, 0.225]], glass, at); turned([[0, 0.004], [0.072, 0.004], [0.075, 0.15 - i * 0.03], [0, 0.15 - i * 0.03]], material(['plastic:#6d7a35', 'plastic:#8e2f1c', 'plastic:#a9762c'][i]!), at); turned([[0, 0.236], [0.052, 0.236], [0.054, 0.222]], tin, at); }
  turned([[0, 0], [0.085, 0], [0.085, 0.17], [0.088, 0.175], [0.08, 0.176], [0.08, 0.15], [0, 0.15]], tin, [-3.19, 0.265, -0.72]); turned([[0, 0.151], [0.079, 0.151]], material('plastic:#2f7d6c'), [-3.19, 0.266, -0.72]); for (let i = 0; i < 7; i++) add(box(0.2 - (i % 3) * 0.008, 0.011, 0.27, [-3.2, 0.272 + i * 0.0115, -0.46], material(i % 2 ? 'paper:#cbbf9d' : 'paper:#b9ac88'), 0.04 * Math.sin(i * 3)));
  // under the drinks table: empties, a mousetrap
  for (let i = 0; i < 9; i++) turned([[0, 0], [0.034, 0], [0.036, 0.006], [0.036, 0.155], [0.029, 0.18], [0.014, 0.21], [0.013, 0.24], [0.0155, 0.243], [0.0155, 0.25]], material(i % 3 ? 'glass:#cfe4d6' : 'glass:#5a8a4a'), [3.12 + (i % 2) * 0.13 + 0.01 * Math.sin(i * 5), 0.265, -1.55 + i * 0.115], 20);
  add(box(0.05, 0.008, 0.1, [3.2, 0.008, -0.9], material('wood')), box(0.03, 0.006, 0.02, [3.2, 0.015, -0.88], material('plastic:#e0c04a')));
  // window sill: ashtray tin, a plant that gave up
  const sill = WINDOW.y + 0.008; turned([[0, 0], [0.036, 0], [0.036, 0.045], [0.033, 0.045], [0.033, 0.02], [0, 0.02]], tin, [-3.44, sill, -0.66]); for (let i = 0; i < 6; i++) { const o = new THREE.Mesh(new THREE.CylinderGeometry(0.0038, 0.0038, 0.045, 6), material(i % 2 ? 'paper' : 'plastic:#b87a3a')); o.position.set(-3.44 + Math.sin(i * 2) * 0.014, sill + 0.035, -0.66 + Math.cos(i * 2) * 0.014); o.rotation.set(Math.sin(i * 3) * 0.6, 0, Math.cos(i * 3) * 0.6); add(o); }
  turned([[0, 0], [0.045, 0], [0.062, 0.095], [0.068, 0.097], [0.068, 0.112], [0.058, 0.112], [0.056, 0.095], [0, 0.095]], material('plastic:#9a5a3a'), [-3.435, sill, -1.3]); const twig = material('wood:#5a4632'), leaf = material('cloth:#77672f'); for (let i = 0; i < 7; i++) { const a = i * 2.4, r = 0.05 + (i % 3) * 0.03, top: Vec3 = [-3.435 + Math.cos(a) * r * 0.6, sill + 0.2 + (i % 4) * 0.055, -1.3 + Math.sin(a) * r]; add(tube([[-3.435, sill + 0.09, -1.3], [-3.435 + Math.cos(a) * 0.01, sill + 0.15, -1.3 + Math.sin(a) * 0.02], top], 0.0022, twig)); for (let k = 0; k < 2; k++) { const o = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 5).scale(1, 0.14, 0.7), leaf); o.position.set(top[0], top[1] - k * 0.045, top[2] + k * 0.012); o.rotation.set(a, a * 2, 0.9 + k); add(o); } }
  // a sled on the west wall, over the house phone
  const slat = material('wood:#b5884f'), run = material('metal:#6e2f28'); for (let i = 0; i < 5; i++) add(box(0.018, 0.045, 0.66, [-3.43, 2.02 + i * 0.066, 1.72], slat)); for (const s of [-1, 1]) add(tube([[-3.475, 1.96, 1.42 + s * 0.02 + (s > 0 ? 0.56 : 0)], [-3.475, 2.36, 1.42 + (s > 0 ? 0.58 : 0)], [-3.41, 2.41, 1.42 + (s > 0 ? 0.58 : 0)]], 0.008, run)); add(tube([[-3.41, 2.38, 1.42], [-3.4, 2.3, 1.72], [-3.41, 2.38, 2.0]], 0.004, material('cloth:#8a7a55')));
  // boxes and clamps on the pipes and conduits, a gas pipe along the east wall
  for (const [x, y] of [[-1.55, R.height - 0.16], [1.55, R.height - 0.2], [-2.95, R.height - 0.16]] as const) add(box(0.09, 0.09, 0.045, [x, y, R.minZ + 0.024], material('bakelite')), box(0.03, 0.004, 0.004, [x, y, R.minZ + 0.048], tin));
  for (let i = 0; i < 9; i++) add(box(0.022, 0.17, 0.012, [-3.1 + i * 0.76, R.height - 0.19, R.minZ + 0.036], iron)); const gas = material('enamel:#b8902a'); add(tube([[R.maxX - 0.035, 2.52, R.minZ], [R.maxX - 0.035, 2.52, 1.2], [R.maxX - 0.035, 2.4, 1.32], [R.maxX - 0.035, 2.4, R.maxZ]], 0.016, gas)); for (const z of [-1.8, -0.7, 0.5, 2]) add(box(0.04, 0.05, 0.018, [R.maxX - 0.02, z > 1.3 ? 2.4 : 2.52, z], iron));
  // paper
  stick(paper(0.32, 0.45, '#c7a56a', (g, w, h) => { g.fillStyle = '#7d1f18'; g.fillRect(0, 0, w, h * 0.68); g.fillStyle = '#e8c98a'; g.beginPath(); g.moveTo(w * 0.62, h * 0.05); g.lineTo(w * 0.28, h * 0.36); g.lineTo(w * 0.48, h * 0.36); g.lineTo(w * 0.36, h * 0.64); g.lineTo(w * 0.74, h * 0.29); g.lineTo(w * 0.53, h * 0.29); g.closePath(); g.fill(); words(g, [['A CALM HAND', h * 0.8, 62], ['IS AN INSULATED HAND', h * 0.91, 44]], w, '#2a1410'); }), [R.maxX - 0.005, 1.86, -1.75], 0.02, -Math.PI / 2);
  stick(paper(0.21, 0.3, '#ddd6c0', (g, w, h) => { words(g, [['LOST CAT', 80, 82], ['Answers to nobody.', 400, 40], ['Do not return.', 455, 40]], w, '#26221e'); g.fillStyle = '#4b4238'; g.beginPath(); g.ellipse(w / 2, 230, 105, 78, 0, 0, 7); g.fill(); for (const s of [-1, 1]) { g.beginPath(); g.moveTo(w / 2 + s * 95, 200); g.lineTo(w / 2 + s * 88, 105); g.lineTo(w / 2 + s * 30, 162); g.fill(); } g.fillStyle = '#d8cf5a'; for (const s of [-1, 1]) { g.beginPath(); g.ellipse(w / 2 + s * 42, 215, 20, 14, 0, 0, 7); g.fill(); } g.strokeStyle = '#8a8270'; g.lineWidth = 3; for (let i = 1; i < 8; i++) { g.beginPath(); g.moveTo((i * w) / 8, h * 0.82); g.lineTo((i * w) / 8, h); g.stroke(); } }), [-1.42, 1.72, R.minZ + 0.004], 0.04);
  stick(paper(0.26, 0.36, '#d5ccb0', (g, w, h) => { words(g, [['STAIR CLEANING', 70, 56], ['ROTA', 125, 50]], w, '#2b2a3a'); g.strokeStyle = '#55507a'; g.lineWidth = 3; for (let i = 0; i < 9; i++) { g.beginPath(); g.moveTo(40, 165 + i * 58); g.lineTo(w - 40, 165 + i * 58); g.stroke(); } g.font = 'italic 38px Georgia, serif'; g.textAlign = 'left'; ['11  V.', '12  sick', '13  busy', '14  thinking', '11  V.', '11  V. again', '11  V.!!'].forEach((s, i) => { g.fillStyle = i > 3 ? '#8a1f1a' : '#2b2a5a'; g.fillText(s, 60, 208 + i * 58); }); }), [R.maxX - 0.005, 1.62, -1.32], -0.03, -Math.PI / 2);
  stick(paper(0.24, 0.12, '#e8e2d0', (g, w, h) => { g.strokeStyle = '#a02a20'; g.lineWidth = 12; g.strokeRect(14, 14, w - 28, h - 28); words(g, [['NO SMOKING', h * 0.48, 74], ['except when thinking', h * 0.78, 40]], w, '#a02a20'); }), [R.minX + 0.005, 1.2, -0.62], -0.01, Math.PI / 2);
  // cobwebs where wall meets ceiling
  const web = () => paper(0.55, 0.55, '', (g, w, h) => { g.strokeStyle = 'rgba(200,200,190,.42)'; for (let i = 0; i <= 7; i++) { const a = (i / 7) * (Math.PI / 2); g.lineWidth = 1.6; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * w * (0.75 + 0.2 * Math.sin(i * 3)), Math.sin(a) * h * (0.75 + 0.2 * Math.sin(i * 3))); g.stroke(); } for (let k = 1; k < 10; k++) { g.lineWidth = 1.1; g.beginPath(); for (let i = 0; i <= 7; i++) { const a = (i / 7) * (Math.PI / 2), r = (k / 10) * w * (0.78 + 0.05 * Math.sin(i * 5 + k)); if (i) g.quadraticCurveTo(Math.cos(a - 0.11) * r * 0.9, Math.sin(a - 0.11) * r * 0.9, Math.cos(a) * r, Math.sin(a) * r); else g.moveTo(r, 0); } g.stroke(); } }, true);
  const w1 = web(); w1.rotation.y = Math.PI / 4; w1.position.set(R.minX + 0.21, R.height - 0.28, R.minZ + 0.2); add(w1); const w2 = web(); w2.scale.x = -1; w2.position.set(R.maxX - 0.28, R.height - 0.28, R.minZ + 0.006); add(w2);
}
/** a slatted bottle crate */
function crate(root: THREE.Group, [x, y, z]: Vec3, [a, b, c]: Vec3): void {
  const m = material('wood:#b08a5c'); for (const s of [-1, 1]) for (const u of [-1, 1]) root.add(box(0.035, b * 2, 0.035, [x + s * (a - 0.03), y, z + u * (c - 0.03)], m));
  for (let i = 0; i < 4; i++) { const h = y - b + 0.06 + i * ((b * 2 - 0.09) / 3); for (const s of [-1, 1]) root.add(box(a * 2, 0.075, 0.012, [x, h, z + s * (c - 0.006)], m), box(0.012, 0.075, c * 2, [x + s * (a - 0.006), h, z], m)); } for (let i = 0; i < 5; i++) root.add(box(a * 2, 0.014, (c * 2) / 5 - 0.008, [x, y + b - 0.007, z - c + ((i + 0.5) * c * 2) / 5], m));
}
/** An old double window with flaking white paint, frost in the corners, and a winter night behind it. */
function windowUnit(root: THREE.Group): void {
  const x = ROOM.minX, { z, w, y, h } = WINDOW, white = material('oldpaint'), z0 = z - w / 2, y1 = y + h, d = 0.13;
  root.add(quad([x - d, y, z0], [0, 0, w], [d, 0, 0], white), quad([x, y1, z0], [0, 0, w], [-d, 0, 0], white), quad([x, y, z0], [-d, 0, 0], [0, h, 0], white), quad([x - d, y, z0 + w], [d, 0, 0], [0, h, 0], white));
  root.add(box(0.22, 0.035, w + 0.14, [x + 0.045, y - 0.01, z], white)); // sill
  const bar = (yy: number, zz: number, hh: number, ww: number, t = 0.045, dx = -0.055) => root.add(box(t, hh, ww, [x + dx, yy, zz], white));
  for (const s of [-1, 1]) bar(y + h / 2, z + s * (w / 2 - 0.03), h, 0.06); bar(y + 0.03, z, 0.06, w); bar(y1 - 0.03, z, 0.06, w); bar(y + h / 2, z, h, 0.075, 0.055); bar(2.04, z, 0.055, w, 0.05);
  for (const s of [-1, 1]) { const o = box(0.02, 0.09, 0.016, [x - 0.018, 1.72, z + s * 0.022], material('brass')); root.add(o); }
  for (const [a, b, hh, ww] of [[y + h / 2, z0 - 0.045, h + 0.18, 0.09], [y + h / 2, z0 + w + 0.045, h + 0.18, 0.09], [y1 + 0.045, z, 0.09, w]] as const) root.add(box(0.026, hh, ww, [x + 0.012, a, b], white));
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.ShaderMaterial({ uniforms: nightU, vertexShader: 'varying vec3 p; varying vec2 u; void main(){ u = uv; vec4 w = modelMatrix*vec4(position,1.); p = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }', fragmentShader: NIGHT }));
  pane.name = 'night'; pane.rotation.y = Math.PI / 2; pane.position.set(x - 0.075, y + h / 2, z); root.add(pane);
}
/** time, and how bright the room behind the viewer is (the pane mirrors it a little) */
export const nightU = { t: { value: 0 }, room: { value: 1 } };
const NIGHT = `varying vec3 p; varying vec2 u; uniform float t, room;
float h1(vec2 q){ vec3 a = fract(vec3(q.xyx)*.1031); a += dot(a, a.yzx+33.33); return fract((a.x+a.y)*a.z); }
float no(vec2 q){ vec2 i = floor(q), f = fract(q); f = f*f*(3.-2.*f); return mix(mix(h1(i),h1(i+vec2(1,0)),f.x), mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x), f.y); }
void main(){ vec3 d = normalize(p-cameraPosition); float far = 26./max(-d.x, .05); vec2 q = p.zy + d.zy*far; // the block across the yard
  vec3 c = mix(vec3(.030,.045,.085), vec3(.012,.02,.045), smoothstep(-2., 12., q.y)); vec2 w = q*vec2(.42,.36)+vec2(3.,2.); float roof = step(q.y, 9.6);
  if (roof > 0.) { vec2 i = floor(w), f = fract(w); float win = step(.24,f.x)*step(f.x,.76)*step(.25,f.y)*step(f.y,.8), on = step(.80, h1(i+7.)); c = vec3(.016,.021,.032)*(1.+.5*no(q*.8)); vec3 l = mix(vec3(1.3,.72,.26), vec3(.5,.75,1.1), step(.7,h1(i+3.))); c += win*mix(vec3(.01,.015,.026), l*(.5+.5*h1(i)), on); c = mix(c, vec3(.10,.14,.21), smoothstep(.9,1.,f.y)*step(.24,f.x)*step(f.x,.76)*.6); }
  c += vec3(.26,.33,.44)*exp(-pow(distance(q, vec2(-6., 3.4))*.33, 2.))*1.4; // a street lamp in the snow
  for (int k = 0; k < 4; k++) { float z = 1.2+float(k)*1.7; vec2 s = (p.zy + d.zy*(z*1.4/max(-d.x,.1)))*(3.4); s += vec2(sin(t*.5+float(k)*2.+s.y*.3)*.5+t*.25, t*(1.15-.13*float(k))); vec2 i = floor(s), f = fract(s)-.5; float r = h1(i+float(k)*31.); vec2 o = vec2(r-.5, fract(r*17.)-.5)*.6; c += step(.45, r)*vec3(.42,.5,.62)*smoothstep(.12, .0, length(f-o))*(.95-.18*float(k)); }
  float e = min(min(u.x, 1.-u.x), min(u.y, 1.-u.y)*1.1), fr = no(u*vec2(26.,28.))*.5+no(u*70.)*.35+no(u*150.)*.25; float ice = smoothstep(.30, .0, e+(fr-.5)*.30); c = mix(c, vec3(.17,.235,.33)*(.55+.8*fr), ice*.85);
  c *= .8+.2*no(u*9.); gl_FragColor = vec4(c*2.6 + vec3(.05,.042,.03)*room*(.2+fr*.3), 1.);
  #include <colorspace_fragment>
}`;

export function buildLanding(batch: Batch): Landing {
  const root = new THREE.Group(), south = new THREE.Group(), flats: FlatGlow[] = []; root.add(south);
  const R = ROOM, H = R.height, W = R.maxX - R.minX, D = R.maxZ - R.minZ;
  const teal = grimy('teal', 1, 1), plaster = grimy('plaster', 1.1, 0.5), conc = grimy('concrete', 0.8), trim = material('plastic:#3d1f17'), stripe = material('plastic:#6b2a20');

  root.add(face([R.minX, 0, STEPS.z], [W, 0, 0], [0, 0, -(STEPS.z - R.minZ)], 'floor', [0, 0, 1, 1]));
  root.add(quad([R.minX, -0.3, STEPS.z + 0.001], [W, 0, 0], [0, 0.3, 0], conc));
  root.add(face([R.minX, H, R.minZ], [W, 0, 0], [0, 0, D], 'ceil', [0, 0, 1, 1]));

  /** one wall: left end, direction along it seen from the room, holes in metres from the left end */
  const skirt: [number, number][] = [[0, 0], [0.022, 0], [0.022, 0.075], [0.017, 0.088], [0.012, 0.092], [0.012, 0.106], [0.004, 0.114], [0, 0.114]];
  const wall = (g: THREE.Group, name: ShellName, o: Vec3, dir: Vec3, len: number, holes: { at: number; w: number; h: number; y?: number }[]) => {
    const seg = (a: number, b: number, y0: number, y1: number) => { if (b - a > 0.002 && y1 - y0 > 0.002) g.add(face([o[0] + dir[0] * a, y0, o[2] + dir[2] * a], [dir[0] * (b - a), 0, dir[2] * (b - a)], [0, y1 - y0, 0], name, [a / len, y0 / H, b / len, y1 / H])); };
    const board = (a: number, b: number) => { if (b - a < 0.02) return; const m = molding(b - a, skirt, trim); m.position.set(o[0] + dir[0] * (a + b) / 2, 0, o[2] + dir[2] * (a + b) / 2); m.rotation.y = Math.atan2(-dir[2], dir[0]); g.add(m); };
    let p = 0, q = 0; for (const h of [...holes].sort((x, y) => x.at - y.at)) { const l = h.at - h.w / 2, r = h.at + h.w / 2; seg(p, l, 0, H); seg(l, r, 0, h.y ?? 0); seg(l, r, (h.y ?? 0) + h.h, H); if (!h.y) { board(q, l - 0.07); q = r + 0.07; } p = r; }
    seg(p, len, 0, H); board(q, len);
  };
  const hole = (f: FlatId, at: number) => ({ at, w: DOORS[f].width, h: DOORS[f].height });
  wall(root, 'wallN', [R.minX, 0, R.minZ], [1, 0, 0], W, [hole('f11', DOORS.f11.pos[0] - R.minX), hole('f12', DOORS.f12.pos[0] - R.minX)]);
  wall(root, 'wallW', [R.minX, 0, R.maxZ], [0, 0, -1], D, [hole('f13', R.maxZ - DOORS.f13.pos[2]), { at: R.maxZ - WINDOW.z, w: WINDOW.w, h: WINDOW.h, y: WINDOW.y }]);
  wall(root, 'wallE', [R.maxX, 0, R.minZ], [0, 0, 1], D, [hole('f14', DOORS.f14.pos[2] - R.minZ)]);
  wall(south, 'wallS', [R.maxX, 0, R.maxZ], [-1, 0, 0], W, [{ at: R.maxX - STAIRS.x, w: STAIRS.width, h: 2.4 }, hole('f16', R.maxX - DOORS.f16.pos[0])]);
  windowUnit(root);
  // the walls' cut top edge, so the open doll's house reads as a section
  const cut = new THREE.MeshBasicMaterial({ color: 0x0a0908 });
  root.add(box(0.12, H + 0.3, 0.2, [R.minX - 0.07, H / 2 - 0.15, R.maxZ + 0.1], cut), box(0.12, H + 0.3, 0.2, [R.maxX + 0.07, H / 2 - 0.15, R.maxZ + 0.1], cut));

  // doorways: frame, reveal, plate, glowing transom, light under the door, vestibule
  const papers: Partial<Record<FlatId, string>> = { f11: '#b98d62', f12: '#7d8a5a', f13: '#a8677a' }, tints: Record<FlatId, number> = { f11: 0xffb765, f12: 0xffd9a0, f13: 0xff9fb0, f14: 0xffe2a8, f16: 0x7fd8ff };
  for (const f of FLATS) {
    const d = DOORS[f], g = new THREE.Group(), w = d.width, h = d.height, t = new THREE.Color(tints[f]); g.position.set(...d.pos); g.rotation.y = d.yaw; (f === 'f16' ? south : root).add(g);
    g.add(box(0.08, h + 0.08, 0.07, [-w / 2 - 0.035, h / 2 + 0.04, 0.012], trim), box(0.08, h + 0.08, 0.07, [w / 2 + 0.035, h / 2 + 0.04, 0.012], trim), box(w, 0.08, 0.07, [0, h + 0.035, 0.012], trim), box(w, 0.015, 0.14, [0, 0.007, -0.05], material('wood')));
    g.add(box(w + 0.14, 0.06, 0.06, [0, 2.45, 0.01], trim));
    const pane = new THREE.MeshStandardMaterial({ color: 0x4a4f4c, roughness: 0.25, emissive: t, emissiveIntensity: 0 }), glass = new THREE.Mesh(new THREE.PlaneGeometry(w, 0.3), pane); glass.position.set(0, 2.27, 0.012); g.add(glass);
    for (const x of [-w / 2 - 0.035, -0.15, 0.15, w / 2 + 0.035]) g.add(box(x > -0.2 && x < 0.2 ? 0.025 : 0.08, 0.36, 0.05, [x, 2.27, 0.02], trim));
    const crack = new THREE.MeshBasicMaterial({ color: t, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }), line = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.02, 0.022), crack); line.position.set(0, 0.014, 0.05); g.add(line);
    const spill = new THREE.MeshBasicMaterial({ color: t, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, map: fadeTex() }), pool = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.5, 1.1), spill); pool.rotation.x = -Math.PI / 2; pool.position.set(0, 0.004, 0.55); g.add(pool);
    const plate = sheet(0.11, 0.08, '#24406b', (c, cw, ch) => { c.strokeStyle = '#e8e4d4'; c.lineWidth = 14; c.strokeRect(20, 20, cw - 40, ch - 40); words(c, [[f.slice(1), ch * 0.7, 240]], cw, '#f0ecdc'); }); plate.position.set(w / 2 + 0.14, 1.56, 0.006); g.add(plate);
    const mat = box(0.62, 0.015, 0.36, [0, 0.008, 0.3], material(f === 'f13' ? 'cloth:#6b3a44' : 'cloth:#4a4234')); mat.castShadow = false; g.add(mat);
    let light: Glow | null = null, room: THREE.Group | null = null, shadeMat: THREE.MeshStandardMaterial | null = null;
    if (d.real) {
      const pm = (material(`cloth:${papers[f]}`) as THREE.MeshStandardMaterial).clone(); pm.name = `wallpaper:${f}`; room = new THREE.Group(); g.add(room); pm.map = wallpaper(); pm.color.set(papers[f]!);
      const z1 = -0.12, z0 = z1 - VESTIBULE, s = 0.7;
      room.add(quad([-s, 0, z0], [2 * s, 0, 0], [0, H, 0], pm, 1.6), quad([-s, 0, z1], [0, 0, z0 - z1], [0, H, 0], pm, 1.6), quad([s, 0, z0], [0, 0, z1 - z0], [0, H, 0], pm, 1.6));
      g.add(quad([-s, 0, z1 + 0.12], [2 * s, 0, 0], [0, 0, z0 - z1 - 0.12], material('wood'), 1), quad([-s, H, z0], [2 * s, 0, 0], [0, 0, z1 - z0], material('plaster')));
      const rug = box(0.6, 0.012, 1.2, [0, 0.006, -1], material(f === 'f12' ? 'cloth:#4c5a3a' : 'cloth:#7a2a24')); g.add(rug);
      shadeMat = new THREE.MeshStandardMaterial({ color: t, side: THREE.DoubleSide, emissive: t, emissiveIntensity: 0.4 }); const shade = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.16, 28, 1, true), shadeMat); shade.position.set(0, 2.35, -1.1); room.add(shade);
      const frame = sheet(0.34, 0.44, '#5a4630', (c, cw, ch) => { c.fillStyle = f === 'f12' ? '#3b5d73' : '#b89a6a'; c.fillRect(40, 40, cw - 80, ch - 80); c.fillStyle = '#2a2420'; c.beginPath(); c.arc(cw / 2, ch * 0.42, 90, 0, 7); c.fill(); c.fillRect(cw * 0.25, ch * 0.6, cw / 2, ch * 0.28); }); frame.position.set(0.1, 1.6, z0 + 0.01); g.add(frame);
      light = { position: new THREE.Vector3(), color: t, intensity: 0, distance: 1.9 };
    }
    g.updateMatrixWorld(true);
    flats.push({ flat: f, pane, crack, spill, light, room, shade: shadeMat, base: g.localToWorld(new THREE.Vector3(0, 2.0, -1.0)), out: new THREE.Vector3(Math.sin(d.yaw), 0, Math.cos(d.yaw)), tint: t, now: 0 });
    light?.position.copy(flats.at(-1)!.base);
  }

  // stairs
  const x0 = STAIRS.x - STAIRS.width / 2, x1 = STAIRS.x + STAIRS.width / 2, low = -STEPS.count * STEPS.rise;
  for (let i = 0; i < STEPS.count; i++) { const last = i === STEPS.count - 1, d = last ? STEPS.footZ - STEPS.z - i * STEPS.tread : STEPS.tread; root.add(box(STAIRS.width, 0.3, d, [STAIRS.x, -(i + 1) * STEPS.rise - 0.15, STEPS.z + i * STEPS.tread + d / 2], conc)); root.add(box(STAIRS.width, 0.012, 0.04, [STAIRS.x, -(i + 1) * STEPS.rise + 0.002, STEPS.z + (i + 1) * STEPS.tread - 0.02], stripe)); }
  south.add(quad([x0, low, STEPS.footZ], [0, 0, R.maxZ + 0.2 - STEPS.footZ], [0, H - low, 0], teal), quad([x1, low, R.maxZ + 0.2], [0, 0, STEPS.footZ - R.maxZ - 0.2], [0, H - low, 0], teal), quad([x0, H, R.maxZ + 0.1], [STAIRS.width, 0, 0], [0, 0, STEPS.footZ - R.maxZ], plaster), quad([x1, low, STEPS.footZ], [x0 - x1, 0, 0], [0, H - low, 0], plaster));
  const iron = material('metal:#3a3d3c'); // gate bars
  for (let i = 0; i <= 8; i++) south.add(box(0.016, 2.3, 0.016, [x0 + (i / 8) * STAIRS.width, 1.15, R.maxZ + 0.06], iron)); for (const y of [0.1, 1.1, 2.25]) south.add(box(STAIRS.width, 0.035, 0.02, [STAIRS.x, y, R.maxZ + 0.06], iron));

  // furniture
  const wood = material('wood:#a07850'), dark = material('wood:#6a4c34');
  for (const [id, f] of Object.entries(FURNITURE)) {
    const [px, py, pz] = f.pos, [a, b, c] = f.half, top = py + b;
    if (id.startsWith('shelf')) { root.add(box(a * 2, 0.035, c * 2, [px, top - 0.0175, pz], wood)); for (const s of [-0.7, 0.7]) root.add(box(0.025, 0.16, 0.22, [px + a * s, top - 0.115, pz - 0.03], iron)); continue; }
    if (id === 'crate') { crate(root, f.pos, f.half); continue; }
    root.add(box(a * 2, 0.04, c * 2, [px, top - 0.02, pz], wood), box(a * 2 - 0.05, 0.1, c * 2 - 0.05, [px, top - 0.09, pz], dark), box(a * 2 - 0.08, 0.025, c * 2 - 0.08, [px, 0.25, pz], dark));
    for (const s of [-1, 1]) for (const u of [-1, 1]) root.add(box(0.05, top - 0.04, 0.05, [px + s * (a - 0.035), (top - 0.04) / 2, pz + u * (c - 0.035)], dark));
    const cloth = sheet(a * 2.04, c * 1.5, id === 'drink-table' ? '#c9c0a4' : '#8d8a78', (g, w, h) => { if (id === 'drink-table') { g.strokeStyle = '#a5473a'; g.lineWidth = 10; for (let i = 0; i < w; i += 64) { g.globalAlpha = 0.5; g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke(); } for (let i = 0; i < h; i += 64) { g.beginPath(); g.moveTo(0, i); g.lineTo(w, i); g.stroke(); } } else { g.fillStyle = '#5d584a'; g.font = '30px serif'; for (let y = 40; y < h; y += 38) g.fillRect(30, y, w - 60 - ((y * 7) % 90), 9); } g.globalAlpha = 0.25; g.strokeStyle = '#4a3420'; g.lineWidth = 9; g.beginPath(); g.arc(w * 0.4, h * 0.3, 42, 0, 7); g.stroke(); });
    cloth.rotation.x = -Math.PI / 2; cloth.position.set(px, top + 0.001, pz); root.add(cloth);
  }

  // pipes, radiator, conduits
  const pipe = material('rust:#c8b49a'), zinc = material('metal:#8d8f8a');
  root.add(tube([[0.95, 0, R.minZ + 0.045], [0.95, H, R.minZ + 0.045]], 0.035, pipe)); for (const y of [0.35, 1.9]) root.add(box(0.1, 0.03, 0.1, [0.95, y, R.minZ + 0.05], iron));
  root.add(tube([[0.95, 1.25, R.minZ + 0.07], [0.95, 1.25, R.minZ + 0.09]], 0.05, material('brass')));
  root.add(tube([[R.maxX - 0.06, 0, 1.55], [R.maxX - 0.06, H, 1.55]], 0.03, pipe), tube([[R.maxX - 0.06, 0, 1.68], [R.maxX - 0.06, H, 1.68]], 0.022, pipe));
  const rad = material('enamel:#b9b4a2'); for (let i = 0; i < 9; i++) { const o = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.52, 3, 9), rad); o.scale.x = 1.5; o.position.set(R.minX + 0.12, 0.42, 1.35 + i * 0.085); o.castShadow = o.receiveShadow = true; root.add(o); }
  root.add(tube([[R.minX + 0.12, 0.7, 1.3], [R.minX + 0.12, 0.7, 2.2]], 0.02, rad), tube([[R.minX + 0.12, 0.14, 1.3], [R.minX + 0.12, 0.14, 2.2]], 0.02, rad));
  for (const [i, x] of [-0.35, -0.29, -0.23, 0.2].entries()) root.add(tube([[x, PANEL.pos[1] + PANEL.height / 2, R.minZ + 0.03], [x, H - 0.14 - i * 0.035, R.minZ + 0.03], [i < 2 ? -3.4 : 3.4, H - 0.14 - i * 0.035, R.minZ + 0.03]], 0.011, zinc));

  // paper on the walls. US English, fictional committee
  const stick = (m: THREE.Mesh, p: Vec3, roll = 0, yaw = 0) => { m.position.set(...p); m.rotation.set(0, yaw, roll); root.add(m); };
  stick(sheet(0.3, 0.42, '#d9cfae', (g, w, h) => { words(g, [['HOUSING COMMITTEE', 80, 44], ['REGULATION 40', 170, 66], ['ONE MEASURE', 290, 58], ['PER FULL 100 VOLTS', 350, 48], ['No exceptions.', 450, 38], ['No tea.', 500, 38]], w, '#3a1a14'); g.strokeStyle = '#7a2a20'; g.lineWidth = 8; g.strokeRect(22, 22, w - 44, h - 44); }), [-1.12, 1.78, R.minZ + 0.004], -0.03);
  stick(sheet(0.24, 0.3, '#cfc8b4', (g, w) => words(g, [['NOTICE', 90, 80], ['The lift is', 190, 52], ['being considered.', 250, 52], ['since 1974', 380, 44]], w, '#22221f')), [1.3, 1.74, R.minZ + 0.004], 0.05);

  clutter(root, stick, sheet);
  // bulb on a wire
  const bulbMat = new THREE.MeshStandardMaterial({ color: 0xfff2d8, emissive: 0xffc98a, emissiveIntensity: 0, roughness: 0.2 }), bulb = new THREE.Mesh(new THREE.SphereGeometry(0.045, 20, 14), bulbMat); bulb.position.set(0.35, 2.32, 0.25); root.add(bulb);
  root.add(tube([[0.35, H, 0.25], [0.35, 2.4, 0.25]], 0.005, material('rubber')), tube([[0.35, 2.41, 0.25], [0.35, 2.36, 0.25]], 0.022, material('bakelite')));
  const hood = new THREE.Mesh(new THREE.LatheGeometry([[0.024, 0.105], [0.034, 0.1], [0.04, 0.075], [0.075, 0.045], [0.15, 0.0], [0.155, -0.004], [0.152, -0.008]].map(([x, y]) => new THREE.Vector2(x, y)), 40), new THREE.MeshStandardMaterial({ color: 0x3c5a4c, roughness: 0.35, side: THREE.DoubleSide })); hood.position.set(0.35, 2.335, 0.25); hood.rotation.z = 0.07; hood.castShadow = false; root.add(hood);
  const puddle = new THREE.Mesh(new THREE.CircleGeometry(0.7, 40), new THREE.MeshStandardMaterial({ color: 0x1c2426, roughness: 0.04, metalness: 0.1, transparent: true, opacity: 0.6, depthWrite: false })); (puddle.material as THREE.MeshStandardMaterial).defines = { STANDARD: '', MIRROR: 1 }; puddle.rotation.x = -Math.PI / 2; puddle.visible = false; root.add(puddle);
  const rooms = flats.flatMap((f) => (f.room ? [f.room] : [])), keep = new Set<THREE.Object3D>([bulb, puddle, south, ...rooms, ...flats.flatMap((f) => (['pane', 'crack', 'spill'] as const).map((k) => find(root, f[k])))]);
  root.updateMatrixWorld(true); atlas(root);
  merge(root, keep, batch, batch.slot('landing')); merge(south, keep, batch, batch.slot('south')); for (const m of rooms) merge(m, keep);
  root.traverse((o) => { o.updateMatrix(); o.matrixAutoUpdate = o === puddle; });
  return { root, south, flats, bulb, bulbMat, puddle };
}
const find = (g: THREE.Object3D, m: THREE.Material): THREE.Object3D => { let r: THREE.Object3D = g; g.traverse((o) => { if ((o as THREE.Mesh).material === m) r = o; }); return r; };
/** one mesh per material; whatever has a named material goes to the batch instead */
function merge(g: THREE.Group, keep: Set<THREE.Object3D>, batch?: Batch, slot = batch?.slot('landing')): void {
  g.updateMatrixWorld(true); const inv = g.matrixWorld.clone().invert(), by = new Map<string, THREE.Mesh[]>();
  const walk = (o: THREE.Object3D) => { for (const k of o.children) { if (keep.has(k)) continue; const m = k as THREE.Mesh; if (m.isMesh && !Array.isArray(m.material)) { const key = m.material.uuid; by.set(key, [...(by.get(key) ?? []), m]); } walk(k); } };
  walk(g);
  for (const l of by.values()) {
    const mat = l[0]!.material as THREE.Material;
    if (batch && slot && isNamed(mat.name)) { for (const m of l) { batch.add(m.geometry.clone().applyMatrix4(m.matrixWorld), mat.name, slot, m.castShadow); m.removeFromParent(); m.geometry.dispose(); } continue; }
    if (l.length < 2) continue;
    const parts = l.map((m) => { let q = m.geometry.clone(); if (q.index) q = q.toNonIndexed(); for (const a of Object.keys(q.attributes)) if (!['position', 'normal', 'uv'].includes(a)) q.deleteAttribute(a); return q.applyMatrix4(inv.clone().multiply(m.matrixWorld)); });
    const out = new THREE.Mesh(mergeGeometries(parts), mat); out.receiveShadow = true; for (const m of l) { m.removeFromParent(); m.geometry.dispose(); } g.add(out);
  }
}
/** every printed sheet on one page, so that all of them are one draw */
function atlas(root: THREE.Group): void {
  const l: THREE.Mesh[] = []; root.traverse((o) => { if (o.userData.sheet) l.push(o as THREE.Mesh); }); const S = 2048, W = 512, pad = 6, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d')!;
  const high = (m: THREE.Mesh) => { const q = m.userData.sheet as HTMLCanvasElement, w = q.height < 400 && q.height > 250 ? W / 2 : W; return { w, h: Math.round((q.height * w) / W) }; }, free = [0, 0, 0, 0].map((_, i) => ({ x: i * W, y: 0, w: W })), parts: THREE.BufferGeometry[] = [];
  for (const m of l.sort((a, b) => high(b).w - high(a).w || high(b).h - high(a).h)) {
    const q = m.userData.sheet as HTMLCanvasElement, { w, h } = high(m); if (w < W && free.length === 4) for (const f of [...free]) { f.w = w; free.push({ x: f.x + w, y: f.y, w }); }
    const f = free.reduce((a, b) => (b.y < a.y ? b : a)); if (f.y + h > S) continue; // no room: it keeps its own texture
    g.drawImage(q, f.x, f.y, w, h); const geo = m.geometry.clone().applyMatrix4(m.matrixWorld), uv = geo.attributes.uv!;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (f.x + pad / 2 + uv.getX(i) * (w - pad)) / S, 1 - (f.y + pad / 2 + (1 - uv.getY(i)) * (h - pad)) / S);
    f.y += h; parts.push(geo); m.removeFromParent(); m.geometry.dispose(); const mat = m.material as THREE.MeshStandardMaterial; mat.map?.dispose(); mat.dispose();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const one = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshStandardMaterial({ map: t, roughness: 0.9, transparent: true, polygonOffset: true, polygonOffsetFactor: -2 })); one.receiveShadow = true; one.renderOrder = -1; root.add(one); // before the glass that stands on it
}
let fade: THREE.Texture | null = null, paperTex: THREE.Texture | null = null;
function fadeTex(): THREE.Texture {
  if (fade) return fade; const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!, im = g.createImageData(64, 64);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) { const u = Math.abs(x / 31.5 - 1), v = y / 63, k = Math.pow(1 - v, 1.6) * Math.max(0, 1 - Math.pow(u, 3)) * 255, i = (y * 64 + x) * 4; im.data[i] = im.data[i + 1] = im.data[i + 2] = k; im.data[i + 3] = 255; }
  g.putImageData(im, 0, 0); return (fade = new THREE.CanvasTexture(c));
}
function wallpaper(): THREE.Texture {
  if (paperTex) return paperTex; const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!; g.fillStyle = '#ddd'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#bbb'; g.fillRect(0, 0, 18, 128); g.fillRect(64, 0, 18, 128);
  g.fillStyle = '#fff'; for (const [x, y] of [[41, 32], [105, 96]] as const) for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(x + Math.cos(i * 1.257) * 9, y + Math.sin(i * 1.257) * 9, 6, 0, 7); g.fill(); }
  paperTex = new THREE.CanvasTexture(c); paperTex.wrapS = paperTex.wrapT = THREE.RepeatWrapping; paperTex.colorSpace = THREE.SRGBColorSpace; return paperTex;
}
