/** The renderer: landing, light, characters, props and one post pass, drawn with the shared camera (src/camera). */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RagdomSkin } from 'ragdom/three';
import type { BodyId, Ctx, Module, RenderApi, Vec3 } from '../contract';
import type { CircuitX } from '../circuit';
import type { HeroX } from '../hero';
import type { NpcViewX } from '../npc/types';
import type { SimX } from '../sim';
import type { WorldX } from '../world';
import { ROOM } from '../layout';
import { LENS, activeMode, aimRay, cameraPose, setAspect } from '../core/lens';
import { buildLanding, type Landing } from './landing';
import { material, texturesReady } from './materials';
import { INNER, Post } from './post';

interface Cast { frame(alpha: number, dt: number): void; dispose?(): void }
interface PropsModule { propMesh?(id: string): THREE.Object3D | null; frameProps?(c: Ctx, dt: number): void; cabinetMesh?(): THREE.Object3D }
interface CastModule { createCast?(c: Ctx, s: THREE.Scene): Cast | Promise<Cast> }
// optional neighbors: a missing or broken one never stops the picture
const parts = import.meta.glob(['./cast.ts', './props.ts']);
const optional = async <T>(f: string): Promise<T | null> => { try { return parts[f] ? ((await parts[f]!()) as T) : null; } catch (e) { console.warn(`render: ${f}`, e); return null; } };

const SPARKS = 160;
const spot = () => { const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d')!, r = g.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, '#fff'); r.addColorStop(0.35, '#999'); r.addColorStop(1, '#000'); g.fillStyle = r; g.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(c); };
const LEVELS = { high: { scale: 1.5, samples: 4, shadow: 2048 }, medium: { scale: 1, samples: 4, shadow: 1024 }, low: { scale: 0.7, samples: 0, shadow: 512 } } as const;

export async function createRender(canvas: HTMLCanvasElement): Promise<Module & RenderApi> {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(LENS.third.fov, 16 / 9, 0.04, 40), wide = camera.clone();
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.NoToneMapping; renderer.info.autoReset = false;
  scene.background = new THREE.Color(0x070605);
  const props = await optional<PropsModule>('./props.ts'), post = new Post(), bound = new Map<BodyId, THREE.Object3D>(), off: (() => void)[] = [], land: Landing = buildLanding();
  scene.add(land.root);
  try { const c = props?.cabinetMesh?.(); if (c) scene.add(c); } catch (e) { console.warn('render: cabinet', e); }
  let c: Ctx, cast: Cast | null = null, dead = false, lost = false, time = 0, frames = 0, scale = 1, slow = 0, quick = 0, bulb = 0, power = 1, shockT = 0, sparkT = 0, level: (typeof LEVELS)[keyof typeof LEVELS] = LEVELS.medium;
  const dummies = new Map<string, RagdomSkin>();

  const environment = () => { const g = new THREE.PMREMGenerator(renderer); scene.environment = g.fromScene(new RoomEnvironment(), 0.05).texture; g.dispose(); };
  environment(); scene.environmentIntensity = 0.2;

  // light: always the same number of lamps, so shaders never rebuild mid-game
  const sky = new THREE.HemisphereLight(0xb9cdd2, 0x5a4a38, 0.5); scene.add(sky);
  const lamp = new THREE.SpotLight(0xffc48a, 0, 9, 1.35, 0.6, 1.3); lamp.position.copy(land.bulb.position); lamp.target.position.set(0.35, 0, 0.1); lamp.castShadow = true; lamp.shadow.bias = -0.0006; lamp.shadow.normalBias = 0.025; lamp.shadow.camera.near = 0.12; lamp.shadow.radius = 3; scene.add(lamp, lamp.target);
  const glow = new THREE.PointLight(0xffc48a, 0, 6, 1.4); glow.position.copy(land.bulb.position); scene.add(glow);
  const head = new THREE.SpotLight(0xeaf2ff, 0, 9, 0.62, 0.75, 1.4); head.castShadow = true; head.shadow.bias = -0.0006; head.shadow.normalBias = 0.02; head.shadow.camera.near = 0.1; scene.add(head, head.target);
  const candles = [0, 1].map(() => { const l = new THREE.PointLight(0xff9a3c, 0, 4.5, 1.6); scene.add(l); return l; });
  const flash = new THREE.PointLight(0x9fc4ff, 0, 7, 1.5); scene.add(flash);

  // sparks: one pool of points
  const sp = { p: new Float32Array(SPARKS * 3), v: new Float32Array(SPARKS * 3), life: new Float32Array(SPARKS), col: new Float32Array(SPARKS * 3), next: 0 }, sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(sp.p, 3)); sg.setAttribute('color', new THREE.BufferAttribute(sp.col, 3)); sp.p.fill(-50);
  const dots = new THREE.Points(sg, new THREE.PointsMaterial({ size: 0.03, vertexColors: true, map: spot(), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })); dots.frustumCulled = false; scene.add(dots);
  const burst = (pos: Vec3, power: number) => {
    const n = Math.round(14 + power * 34);
    for (let k = 0; k < n; k++) { const i = sp.next, o = i * 3; sp.next = (i + 1) % SPARKS; const a = Math.random() * 6.283, s = 0.5 + Math.random() * 2.6 * (0.5 + power); sp.p.set(pos, o); sp.v[o] = Math.cos(a) * s * 0.7; sp.v[o + 1] = Math.random() * 2.4; sp.v[o + 2] = Math.abs(Math.sin(a)) * s; sp.life[i] = 0.35 + Math.random() * 0.7; }
    flash.position.set(pos[0], pos[1], pos[2] + 0.15); sparkT = Math.max(sparkT, 0.12 + power * 0.18);
  };

  // what a hand is about to take
  const rings = [0, 1].map(() => { const m = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 40), new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })); m.renderOrder = 50; m.visible = false; scene.add(m); return m; });

  const size = () => {
    const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight, k = Math.min(devicePixelRatio || 1, level.scale) * scale; renderer.setPixelRatio(1); renderer.setSize(Math.round(w * Math.min(devicePixelRatio || 1, 2)), Math.round(h * Math.min(devicePixelRatio || 1, 2)), false);
    post.size(Math.round(w * k), Math.round(h * k), level.samples); camera.aspect = wide.aspect = w / h; if (c) setAspect(c, w / h);
  };
  const quality = () => { const q = c.settings.quality, l = LEVELS[q === 'auto' ? 'medium' : q]; if (l === level && lamp.shadow.map) return; level = l; for (const s of [lamp, head]) { s.shadow.mapSize.setScalar(l.shadow); s.shadow.map?.dispose(); s.shadow.map = null; } size(); };
  let wanted = '';
  const onLost = (e: Event) => { e.preventDefault(); lost = true; }, onBack = () => { lost = false; environment(); };

  const v = new THREE.Vector3(), q = new THREE.Quaternion(), m4 = new THREE.Matrix4(), R = new THREE.Vector3(), U = new THREE.Vector3(), F = new THREE.Vector3();
  function lights(dt: number): void {
    const cx = c.circuit as CircuitX, w = c.world as WorldX, calm = c.settings.motion === 'reduced', soft = !c.settings.flashes, ease = (a: number, b: number, k: number) => a + (b - a) * Math.min(1, dt * k);
    const on = !cx.switchState || cx.switchState('main') === 'on', flick = calm || soft ? 1 : 1 - 0.05 * Math.sin(time * 13) * Math.sin(time * 4.1) - (Math.sin(time * 0.9) > 0.985 ? 0.35 : 0);
    power = ease(power, on ? 1 : 0, on ? 9 : 16); bulb = power * flick;
    lamp.intensity = 13 * bulb; glow.intensity = 2.6 * bulb; land.bulbMat.emissiveIntensity = 7 * bulb;
    sky.intensity = 0.3 + 0.55 * power; sky.color.setHex(0x8fb0d0).lerp(new THREE.Color(0xd6cbb4), power); scene.environmentIntensity = 0.1 + 0.16 * power;
    for (const f of land.flats) {
      const open = w.doorOpen(f.flat); f.now = ease(f.now, Math.min(1.7, c.circuit.lamp(f.flat)), 14); const k = f.now * (calm || soft ? 1 : 1 - 0.04 * Math.sin(time * 17 + f.base.x));
      f.pane.emissiveIntensity = 1.9 * k; f.crack.opacity = Math.min(1, k * 1.3) * (1 - open); f.spill.opacity = Math.min(0.7, k * (0.16 + 0.3 * open));
      if (f.light) { f.light.intensity = 5 * k + 0.12 * open; f.light.distance = 1.5 + 2.6 * open; f.light.position.copy(f.base).addScaledVector(f.out, open * 0.35); }
    }
    // headlamp: from his brow to where he looks
    const h = c.hero.head(), aim = (c.hero as HeroX).aimPoint?.() ?? [h[0], 1.3, ROOM.minZ]; F.set(aim[0] - h[0], aim[1] - h[1], aim[2] - h[2]); if (F.lengthSq() < 0.04) F.set(0, 0, -1); F.normalize();
    head.position.set(h[0] + F.x * 0.17, h[1] + 0.09, h[2] + F.z * 0.17); head.target.position.lerp(v.copy(head.position).addScaledVector(F, 2), Math.min(1, dt * 14)); head.intensity = 5 + 13 * (1 - power);
    sparkT = Math.max(0, sparkT - dt); shockT = Math.max(0, shockT - dt); flash.intensity = sparkT > 0 ? (soft ? 2 : 5 + 22 * sparkT * (calm ? 1 : 0.6 + 0.4 * Math.random())) : 0;
    const pd = w.puddle ?? null; land.puddle.visible = !!pd; if (pd) land.puddle.position.set(pd[0], 0.006, pd[2]);
  }
  function sparks(dt: number): void {
    let live = false;
    for (let i = 0; i < SPARKS; i++) { if (sp.life[i]! <= 0) continue; live = true; const o = i * 3; sp.life[i]! -= dt; if (sp.life[i]! <= 0) { sp.p[o + 1] = -50; continue; } sp.v[o + 1]! -= 7 * dt; for (let k = 0; k < 3; k++) sp.p[o + k]! += sp.v[o + k]! * dt; if (sp.p[o + 1]! < 0.01) { sp.p[o + 1] = 0.01; sp.v[o + 1]! *= -0.35; } const g = Math.min(1, sp.life[i]! * 2.4); sp.col.set([5 * g, 2.1 * g * g, 0.7 * g * g * g], o); }
    if (live) { sg.attributes.position!.needsUpdate = true; sg.attributes.color!.needsUpdate = true; }
  }
  const gear = new Map<string, { root: THREE.Group; candle: THREE.Group; book: THREE.Mesh; flame: THREE.Mesh }>();
  function carried(): void { // candles with their light, and the officer's notebook
    let n = 0;
    for (const x of c.npc.list() as NpcViewX[]) {
      let g = gear.get(x.id);
      if (!g) {
        const root = new THREE.Group(), candle = new THREE.Group(), wax = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.015, 0.13, 14), material('ceramic:#efe2c0')), dish = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.035, 0.012, 18), material('brass')); dish.position.y = -0.065;
        const flame = new THREE.Mesh(new THREE.SphereGeometry(0.011, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 2.9, 0.8) })); flame.position.y = 0.09; candle.add(wax, dish, flame);
        const book = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.14, 0.012), material('paper')); root.add(candle, book); scene.add(root); gear.set(x.id, (g = { root, candle, book, flame }));
      }
      g.root.visible = x.visible && (x.holding === 'candle' || x.holding === 'notebook'); if (!g.root.visible) continue;
      g.root.position.set(x.hand[0], x.hand[1] + 0.05, x.hand[2]); g.root.rotation.y = x.heading; g.candle.visible = x.holding === 'candle'; g.book.visible = !g.candle.visible;
      if (!g.candle.visible) continue;
      const f = c.settings.motion === 'reduced' ? 1 : 0.88 + 0.12 * Math.sin(time * 11 + n) * Math.sin(time * 7.3); g.flame.scale.y = 2.3 * f;
      if (n < candles.length) { const l = candles[n++]!; l.position.set(x.hand[0], x.hand[1] + 0.2, x.hand[2]); l.intensity = 1.7 * f * (0.5 + 0.5 * (1 - power)); }
    }
    for (; n < candles.length; n++) candles[n]!.intensity = 0;
  }
  function mannequins(): void {
    const put = (id: string, ch: any, vis: boolean) => { if (!ch) return; let s = dummies.get(id); if (!s) dummies.set(id, (s = RagdomSkin.create(ch, undefined, { parent: scene }))); if (s.character !== ch) { s.dispose(); dummies.delete(id); return; } s.visible = vis; s.update(ch.frame); };
    put('hero', (c.sim as SimX).heroCharacter, activeMode(c) !== 'bodycam'); for (const x of c.npc.list()) put(x.id, x.character, x.visible);
  }
  function hands(): void {
    const h = c.hero as HeroX; if (!h.target) return;
    (['L', 'R'] as const).forEach((s, i) => { const t = c.state.phase === 'play' ? h.target(s) : null, r = rings[i]!; r.visible = !!t?.id; if (!t?.id) return; const d = camera.position.distanceTo(v.set(...t.point)); r.position.copy(v); r.quaternion.copy(camera.quaternion); r.scale.setScalar((t.ready ? 0.016 : 0.024 + (c.settings.motion === 'reduced' ? 0 : 0.002 * Math.sin(time * 9))) * Math.max(1, d * 0.85)); const m = r.material as THREE.MeshBasicMaterial; m.color.setHex(t.ready ? 0x9dff8a : 0xffd27a); m.opacity = t.ready ? 1 : 0.65; });
  }
  function adapt(dt: number): void { // slow machine: fewer pixels
    if (c.settings.quality !== 'auto' || c.state.phase !== 'play') return; if (dt > 0.024) { slow += dt; quick = 0; } else { quick += dt; slow = Math.max(0, slow - dt); }
    if (slow > 1.2 && scale > 0.6) { scale = Math.max(0.6, scale - 0.15); slow = 0; size(); } else if (quick > 12 && scale < 1) { scale = Math.min(1, scale + 0.1); quick = 0; size(); }
  }
  const aim2 = (cam: THREE.PerspectiveCamera, halfDiag: number) => { cam.fov = (2 * Math.atan(Math.tan(halfDiag) / Math.hypot(cam.aspect, 1)) * 180) / Math.PI; cam.updateProjectionMatrix(); };

  const unbind = (b: BodyId) => { const m = bound.get(b); if (m) scene.remove(m); bound.delete(b); };
  return {
    name: 'render', scene, camera, renderer,
    async init(ctx: Ctx) {
      c = ctx; quality(); size(); addEventListener('resize', size); canvas.addEventListener('webglcontextlost', onLost); canvas.addEventListener('webglcontextrestored', onBack);
      off.push(c.bus.on('spark', (e) => burst(e.pos, e.power)), c.bus.on('hero:shock', () => { shockT = 0.5; }));
      const m = await optional<CastModule>('./cast.ts');
      const ready = m?.createCast && Promise.resolve().then(() => m.createCast!(c, scene)).then((x) => { if (dead) x.dispose?.(); else { cast = x; for (const s of dummies.values()) s.dispose(); dummies.clear(); } }).catch((e) => console.warn('render: cast', e));
      if (ready) await Promise.race([ready, new Promise((r) => setTimeout(r, 15000))]);
      await texturesReady();
    },
    reset() { sp.life.fill(0); sp.p.fill(-50); sg.attributes.position!.needsUpdate = true; sparkT = shockT = 0; },
    frame(alpha: number, dt: number) {
      if (lost) return; const step = Math.min(dt, 0.1); time += step;
      if (wanted !== c.settings.quality) { wanted = c.settings.quality; scale = 1; quality(); }
      for (const [id, m] of bound) if (c.sim.has(id)) c.sim.renderPose(id, alpha, m.position, m.quaternion);
      if (cast) try { cast.frame(alpha, step); } catch (e) { console.warn('render: cast.frame', e); cast = null; } else mannequins();
      try { props?.frameProps?.(c, step); } catch (e) { console.warn('render: props', e); if (props) props.frameProps = undefined; }
      const p = cameraPose(c), fish = p.fisheye > 0.5 ? LENS.bodycam.halfDiagonal : 0;
      R.set(...p.right); U.set(...p.up); F.set(...p.forward).negate(); q.setFromRotationMatrix(m4.makeBasis(R, U, F)); camera.position.set(...p.pos); camera.quaternion.copy(q); wide.position.copy(camera.position); wide.quaternion.copy(q);
      if (fish) { aim2(camera, INNER); aim2(wide, fish); } else { camera.fov = p.fov; camera.updateProjectionMatrix(); }
      const outside = p.pos[2] > ROOM.maxZ - 0.05; land.south.visible = !outside; for (const m of bound.values()) if (/-f16$/.test(m.name)) m.visible = !outside;
      lights(step); sparks(step); carried(); hands();
      // shadows cost most: the weaker of the two lamps is refreshed less often
      frames++; const lit = power > 0.5; lamp.shadow.autoUpdate = head.shadow.autoUpdate = false; lamp.shadow.needsUpdate = lit || frames % 8 === 0; head.shadow.needsUpdate = !lit || frames % 4 === 0;
      renderer.info.reset(); renderer.setRenderTarget(post.a); renderer.render(scene, camera);
      if (fish) { const s = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false; renderer.setRenderTarget(post.b); renderer.render(scene, wide); renderer.shadowMap.autoUpdate = s; }
      const calm = c.settings.motion === 'reduced'; post.draw(renderer, { fish, aspect: camera.aspect, time: calm ? 1 : Math.floor(time * 24) % 97, grain: fish ? 0.05 : 0.035, shock: calm || !c.settings.flashes ? 0 : shockT });
      adapt(dt);
    },
    bind(b, mesh) {
      let m: THREE.Object3D = mesh; try { m = props?.propMesh?.(mesh.name) ?? mesh; } catch (e) { console.warn(`render: mesh ${mesh.name}`, e); }
      if (m !== mesh && !m.name) m.name = mesh.name;
      // screws and door leaves cast no shadow worth its price
      m.traverse((o) => { const g = (o as THREE.Mesh).geometry; if (!g) return; if (!g.boundingSphere) g.computeBoundingSphere(); if (/^door-f/.test(mesh.name) || g.boundingSphere!.radius < 0.02) o.castShadow = false; }); unbind(b); bound.set(b, m); scene.add(m);
    },
    unbind,
    material, aimRay: (a) => aimRay(c, a),
    dispose() { dead = true; off.forEach((f) => f()); removeEventListener('resize', size); canvas.removeEventListener('webglcontextlost', onLost); canvas.removeEventListener('webglcontextrestored', onBack); cast?.dispose?.(); for (const s of dummies.values()) s.dispose(); post.dispose(); renderer.dispose(); },
  };
}
