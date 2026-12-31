/** The landing: shell, vestibules, stairs, furniture and clutter. Built from layout.ts; collides with nothing (world owns that). */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { FlatId, Vec3 } from '../contract';
import { DOORS, FURNITURE, PANEL, ROOM, STAIRS, STEPS, VESTIBULE } from '../layout';
import type { Batch } from './batch';
import { grimy, isNamed, material } from './materials';

const PAINT = 1.5, FLATS = Object.keys(DOORS) as FlatId[];
export interface Glow { position: THREE.Vector3; color: THREE.Color; intensity: number; distance: number }
export interface FlatGlow { flat: FlatId; pane: THREE.MeshStandardMaterial; crack: THREE.MeshBasicMaterial; spill: THREE.MeshBasicMaterial; /** lights whoever stands there; the renderer lends it a real lamp */ light: Glow | null; room: THREE.Group | null; base: THREE.Vector3; out: THREE.Vector3; tint: THREE.Color; now: number }
export interface Landing { root: THREE.Group; /** hidden while the camera stands outside the open south side */ south: THREE.Group; flats: FlatGlow[]; bulb: THREE.Mesh; bulbMat: THREE.MeshStandardMaterial; puddle: THREE.Mesh }

/** a rectangle from corner o along u and v, texture in metres */
function quad(o: Vec3, u: Vec3, v: Vec3, m: THREE.Material, scale = 0.5): THREE.Mesh {
  const g = new THREE.BufferGeometry(), U = new THREE.Vector3(...u), V = new THREE.Vector3(...v), n = U.clone().cross(V).normalize(), a = U.length(), b = V.length();
  const p = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([s, t]) => new THREE.Vector3(...o).addScaledVector(U, s!).addScaledVector(V, t!));
  g.setAttribute('position', new THREE.Float32BufferAttribute(p.flatMap((q) => [q.x, q.y, q.z]), 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([n, n, n, n].flatMap((q) => [q.x, q.y, q.z]), 3));
  const s = o[0] * 0.37 + o[2] * 0.61, t = o[1] * scale; g.setAttribute('uv', new THREE.Float32BufferAttribute([s, t, s + a * scale, t, s + a * scale, t + b * scale, s, t + b * scale], 2)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; return mesh;
}
export function box(w: number, h: number, d: number, p: Vec3, m: THREE.Material, yaw = 0): THREE.Mesh {
  const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(...p); o.rotation.y = yaw; o.castShadow = o.receiveShadow = true; return o;
}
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

export function buildLanding(batch: Batch): Landing {
  const root = new THREE.Group(), south = new THREE.Group(), flats: FlatGlow[] = []; root.add(south);
  const R = ROOM, H = R.height, W = R.maxX - R.minX, D = R.maxZ - R.minZ;
  const teal = grimy('teal', 1, 1), plaster = grimy('plaster', 1.1, 0.5), terr = grimy('terrazzo', 1), conc = grimy('concrete', 0.8), trim = material('plastic:#3d1f17'), stripe = material('plastic:#6b2a20');

  root.add(quad([R.minX, 0, STEPS.z], [W, 0, 0], [0, 0, -(STEPS.z - R.minZ)], terr, 1.1)); // floor
  root.add(quad([R.minX, -0.3, STEPS.z + 0.001], [W, 0, 0], [0, 0.3, 0], conc));
  south.add(quad([R.minX, H, R.minZ], [W, 0, 0], [0, 0, D], plaster)); // ceiling

  /** one wall: left end, direction along it seen from the room, holes in metres from the left end */
  const wall = (g: THREE.Group, o: Vec3, dir: Vec3, len: number, holes: { at: number; w: number; h: number }[]) => {
    const seg = (a: number, b: number, y0: number, y1: number) => { if (b - a < 0.01) return; for (const [m, lo, hi] of [[teal, 0, PAINT], [plaster, PAINT, H]] as const) { const p = Math.max(lo, y0), q = Math.min(hi, y1); if (q > p) g.add(quad([o[0] + dir[0] * a, p, o[2] + dir[2] * a], [dir[0] * (b - a), 0, dir[2] * (b - a)], [0, q - p, 0], m)); } };
    const nrm: Vec3 = [-dir[2], 0, dir[0]], bar = (a: number, b: number, y: number, h: number, t: number, m: THREE.Material) => { if (b - a > 0.02) g.add(box(b - a, h, t, [o[0] + dir[0] * (a + b) / 2 + nrm[0] * t / 2, y, o[2] + dir[2] * (a + b) / 2 + nrm[2] * t / 2], m, Math.atan2(-dir[2], dir[0]))); };
    let p = 0; for (const h of [...holes].sort((x, y) => x.at - y.at)) { seg(p, h.at - h.w / 2, 0, H); bar(p, h.at - h.w / 2 - 0.07, 0.05, 0.1, 0.018, trim); bar(p, h.at - h.w / 2 - 0.07, PAINT, 0.022, 0.003, stripe); seg(h.at - h.w / 2, h.at + h.w / 2, h.h, H); p = h.at + h.w / 2; }
    seg(p, len, 0, H); bar(p + (p ? 0.07 : 0), len, 0.05, 0.1, 0.018, trim); bar(p + (p ? 0.07 : 0), len, PAINT, 0.022, 0.003, stripe);
  };
  const hole = (f: FlatId, at: number) => ({ at, w: DOORS[f].width, h: DOORS[f].height });
  wall(root, [R.minX, 0, R.minZ], [1, 0, 0], W, [hole('f11', DOORS.f11.pos[0] - R.minX), hole('f12', DOORS.f12.pos[0] - R.minX)]);
  wall(root, [R.minX, 0, R.maxZ], [0, 0, -1], D, [hole('f13', R.maxZ - DOORS.f13.pos[2])]);
  wall(root, [R.maxX, 0, R.minZ], [0, 0, 1], D, [hole('f14', DOORS.f14.pos[2] - R.minZ)]);
  wall(south, [R.maxX, 0, R.maxZ], [-1, 0, 0], W, [{ at: R.maxX - STAIRS.x, w: STAIRS.width, h: 2.4 }, hole('f16', R.maxX - DOORS.f16.pos[0])]);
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
    let light: Glow | null = null, room: THREE.Group | null = null;
    if (d.real) {
      const pm = (material(`cloth:${papers[f]}`) as THREE.MeshStandardMaterial).clone(); pm.name = `wallpaper:${f}`; room = new THREE.Group(); g.add(room); pm.map = wallpaper(); pm.color.set(papers[f]!);
      const z1 = -0.12, z0 = z1 - VESTIBULE, s = 0.7;
      room.add(quad([-s, 0, z0], [2 * s, 0, 0], [0, H, 0], pm, 1.6), quad([-s, 0, z1], [0, 0, z0 - z1], [0, H, 0], pm, 1.6), quad([s, 0, z0], [0, 0, z1 - z0], [0, H, 0], pm, 1.6));
      g.add(quad([-s, 0, z1 + 0.12], [2 * s, 0, 0], [0, 0, z0 - z1 - 0.12], material('wood'), 1), quad([-s, H, z0], [2 * s, 0, 0], [0, 0, z1 - z0], material('plaster')));
      const rug = box(0.6, 0.012, 1.2, [0, 0.006, -1], material(f === 'f12' ? 'cloth:#4c5a3a' : 'cloth:#7a2a24')); g.add(rug);
      const shade = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.16, 20, 1, true), new THREE.MeshStandardMaterial({ color: t, side: THREE.DoubleSide, emissive: t, emissiveIntensity: 0.4 })); shade.position.set(0, 2.35, -1.1); room.add(shade);
      const frame = sheet(0.34, 0.44, '#5a4630', (c, cw, ch) => { c.fillStyle = f === 'f12' ? '#3b5d73' : '#b89a6a'; c.fillRect(40, 40, cw - 80, ch - 80); c.fillStyle = '#2a2420'; c.beginPath(); c.arc(cw / 2, ch * 0.42, 90, 0, 7); c.fill(); c.fillRect(cw * 0.25, ch * 0.6, cw / 2, ch * 0.28); }); frame.position.set(0.1, 1.6, z0 + 0.01); g.add(frame);
      light = { position: new THREE.Vector3(), color: t, intensity: 0, distance: 1.9 };
    }
    g.updateMatrixWorld(true);
    flats.push({ flat: f, pane, crack, spill, light, room, base: g.localToWorld(new THREE.Vector3(0, 2.0, -1.0)), out: new THREE.Vector3(Math.sin(d.yaw), 0, Math.cos(d.yaw)), tint: t, now: 0 });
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
  stick(sheet(0.9, 0.34, '', (g, w, h) => words(g, [['FLOOR 4', h * 0.75, 130]], w, 'rgba(110,42,32,.75)'), true), [R.maxX - 0.004, 2.0, -0.6], 0, -Math.PI / 2);
  const boxes = material('greenmetal:#9fb0a0'); for (let i = 0; i < 6; i++) root.add(box(0.05, 0.2, 0.26, [R.minX + 0.03, 1.72 - Math.floor(i / 3) * 0.23, -0.55 + (i % 3) * 0.29 - 0.3], boxes), box(0.004, 0.02, 0.17, [R.minX + 0.057, 1.78 - Math.floor(i / 3) * 0.23, -0.55 + (i % 3) * 0.29 - 0.3], cut));

  // bulb on a wire
  const bulbMat = new THREE.MeshStandardMaterial({ color: 0xfff2d8, emissive: 0xffc98a, emissiveIntensity: 0, roughness: 0.2 }), bulb = new THREE.Mesh(new THREE.SphereGeometry(0.045, 20, 14), bulbMat); bulb.position.set(0.35, 2.32, 0.25); root.add(bulb);
  root.add(tube([[0.35, H, 0.25], [0.35, 2.4, 0.25]], 0.005, material('rubber')), tube([[0.35, 2.41, 0.25], [0.35, 2.36, 0.25]], 0.022, material('bakelite')));
  const puddle = new THREE.Mesh(new THREE.CircleGeometry(0.7, 40), new THREE.MeshStandardMaterial({ color: 0x1c2426, roughness: 0.04, metalness: 0.1, transparent: true, opacity: 0.6, depthWrite: false })); puddle.rotation.x = -Math.PI / 2; puddle.visible = false; root.add(puddle);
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
