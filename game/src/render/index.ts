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
import { Adapt, LADDER, firstRung } from './adapt';
import { Batch, SHADOW, type Slot } from './batch';
import { buildLanding, type Glow, type Landing } from './landing';
import { bulbGlow, material, texturesReady } from './materials';
import { INNER, Post } from './post';
import { Sparks } from './sparks';

interface Cast { wide?(on: boolean): void; frame(alpha: number, dt: number): void; dispose?(): void }
interface PropsModule { fillProps?(b: Batch): void; frameProps?(c: Ctx, dt: number): void }
interface CastModule { createCast?(c: Ctx, s: THREE.Scene, progress?: (part: number) => void): Cast | Promise<Cast> }
// optional neighbors: a missing or broken one never stops the picture
const parts = import.meta.glob(['./cast.ts', './props.ts']);
const optional = async <T>(f: string): Promise<T | null> => { try { return parts[f] ? ((await parts[f]!()) as T) : null; } catch (e) { console.warn(`render: ${f}`, e); return null; } };

/** `cap`: the most pixels per CSS pixel */
const LEVELS = { high: { cap: 1.5, scale: 1, samples: 4, shadow: 2048 }, medium: { cap: 1, scale: 1, samples: 4, shadow: 1024 }, low: { cap: 1, scale: 0.7, samples: 0, shadow: 512 } } as const;
type Level = keyof typeof LEVELS;
/** the loading screen, while it is still there */
const boot = (part: number, what: string) => { const b = document.getElementById('boot-bar') as HTMLProgressElement | null, t = document.getElementById('boot-text'); if (b) b.value = part; if (t) t.textContent = what; };

export async function createRender(canvas: HTMLCanvasElement): Promise<Module & RenderApi> {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(LENS.third.fov, 16 / 9, 0.04, 40), wide = camera.clone();
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.NoToneMapping; renderer.info.autoReset = false;
  scene.background = new THREE.Color(0x070605);
  const props = await optional<PropsModule>('./props.ts'), post = new Post(), bound = new Map<BodyId, THREE.Object3D | Slot>(), off: (() => void)[] = [], batch = new Batch(), land: Landing = buildLanding(batch);
  scene.add(land.root);
  try { props?.fillProps?.(batch); } catch (e) { console.warn('render: props', e); }
  batch.build(); scene.add(batch.root);
  let c: Ctx, cast: Cast | null = null, dead = false, lost = false, time = 0, frames = 0, bulb = 0, power = 1, shockT = 0, sparkT = 0, level: Level = 'medium', auto: Adapt | null = null, fresh = true;
  const dummies = new Map<string, RagdomSkin>();

  const environment = () => { const g = new THREE.PMREMGenerator(renderer); scene.environment = g.fromScene(new RoomEnvironment(), 0.05).texture; g.dispose(); };
  environment(); scene.environmentIntensity = 0.2;

  // Light: a sky, the bulb, his headlamp and two loose lamps lent to whatever glows most. Never more, so shaders stay small and never rebuild.
  const sky = new THREE.HemisphereLight(0xb9cdd2, 0x5a4a38, 0.5); scene.add(sky); const night = new THREE.Color(0x8fb0d0), day = new THREE.Color(0xd6cbb4);
  const lamp = new THREE.SpotLight(0xffc48a, 0, 9, 1.35, 0.6, 1.3); lamp.position.copy(land.bulb.position); lamp.target.position.set(0.35, 0, 0.1); lamp.castShadow = true; lamp.shadow.bias = -0.0006; lamp.shadow.normalBias = 0.025; lamp.shadow.camera.near = 0.12; lamp.shadow.radius = 3; scene.add(lamp, lamp.target);
  const head = new THREE.SpotLight(0xeaf2ff, 0, 9, 0.62, 0.75, 1.4); head.castShadow = true; head.shadow.bias = -0.0006; head.shadow.normalBias = 0.02; head.shadow.camera.near = 0.1; scene.add(head, head.target);
  for (const l of [lamp, head]) { l.shadow.camera.layers.set(SHADOW); l.shadow.autoUpdate = false; } bulbGlow.value.set(land.bulb.position.x, land.bulb.position.y, land.bulb.position.z, 0);
  const glow = (color: number, distance: number): Glow => ({ position: new THREE.Vector3(), color: new THREE.Color(color), intensity: 0, distance });
  const candles = [glow(0xff9a3c, 4.5), glow(0xff9a3c, 4.5)], flash = glow(0x9fc4ff, 7), glows: Glow[] = [flash, ...candles, ...land.flats.flatMap((f) => (f.light ? [f.light] : []))];
  const loose = [0, 1].map(() => { const l = new THREE.PointLight(0xffffff, 0, 5, 1.55); scene.add(l); return { l, of: null as Glow | null, k: 0 }; });
  function lend(dt: number): void {
    let a: Glow | null = null, b: Glow | null = null; const rank = (g: Glow) => (g === flash ? 100 : 1) * g.intensity;
    for (const g of glows) { if (g.intensity < 0.02) continue; if (!a || rank(g) > rank(a)) { b = a; a = g; } else if (!b || rank(g) > rank(b)) b = g; }
    for (const s of loose) if (s.of !== a && s.of !== b) s.of = null;
    for (const g of [a, b]) { if (!g || loose[0]!.of === g || loose[1]!.of === g) continue; const s = loose[0]!.of ? loose[1]! : loose[0]!; s.of = g; s.k = g === flash ? 1 : 0; }
    for (const s of loose) { const g = s.of; if (!g) { s.l.intensity = 0; continue; } s.k = Math.min(1, s.k + dt * 6); s.l.position.copy(g.position); s.l.color.copy(g.color); s.l.distance = g.distance; s.l.intensity = g.intensity * s.k; }
  }

  const sparks = new Sparks(); scene.add(sparks.mesh);
  const burst = (pos: Vec3, power: number) => { sparks.burst(pos, power); flash.position.set(pos[0], pos[1], pos[2] + 0.3); sparkT = Math.max(sparkT, 0.12 + power * 0.18); };
  const testGlow = new THREE.Mesh(new THREE.SphereGeometry(0.0179, 14, 10), new THREE.MeshBasicMaterial({ color: 0xffa030 })); testGlow.matrixAutoUpdate = false; testGlow.visible = false; testGlow.frustumCulled = false; scene.add(testGlow);

  // what a hand is about to take
  const rings = [0, 1].map(() => { const m = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 40), new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })); m.renderOrder = 50; m.visible = false; scene.add(m); return m; });

  const size = () => {
    const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight, l = LEVELS[level], dpr = Math.min(devicePixelRatio || 1, l.cap), k = auto ? Math.min(devicePixelRatio || 1, LADDER[auto.rung]!.scale) : dpr * l.scale;
    renderer.setPixelRatio(1); renderer.setSize(Math.round(w * dpr), Math.round(h * dpr), false); post.size(Math.round(w * k), Math.round(h * k), l.samples, level === 'high' ? 1 : 0.8); camera.aspect = wide.aspect = w / h; if (c) setAspect(c, w / h);
  };
  const setLevel = (l: Level) => { if (l !== level || !lamp.shadow.map) { level = l; for (const s of [lamp, head]) { s.shadow.mapSize.setScalar(LEVELS[l].shadow); s.shadow.map?.depthTexture?.dispose(); s.shadow.map?.dispose(); s.shadow.map = null; } fresh = true; } size(); };
  const gpu = () => { try { const g = renderer.getContext(), x = g.getExtension('WEBGL_debug_renderer_info'); return String(g.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : g.RENDERER)); } catch { return ''; } };
  const quality = () => { const q = c.settings.quality; if (q !== 'auto') { auto = null; setLevel(q); return; } auto = new Adapt(firstRung(gpu()), (devicePixelRatio || 1) >= 1.4 ? LADDER.length - 1 : LADDER.length - 2); setLevel(LADDER[auto.rung]!.tier); };
  let wanted = '';
  const onLost = (e: Event) => { e.preventDefault(); lost = true; }, onBack = () => { lost = false; fresh = true; environment(); };

  const v = new THREE.Vector3(), q = new THREE.Quaternion(), m4 = new THREE.Matrix4(), R = new THREE.Vector3(), U = new THREE.Vector3(), F = new THREE.Vector3();
  function lights(dt: number): void {
    const cx = c.circuit as CircuitX, w = c.world as WorldX, calm = c.settings.motion === 'reduced', soft = !c.settings.flashes, ease = (a: number, b: number, k: number) => a + (b - a) * Math.min(1, dt * k);
    const on = !cx.switchState || cx.switchState('main') === 'on', flick = calm || soft ? 1 : 1 - 0.05 * Math.sin(time * 13) * Math.sin(time * 4.1) - (Math.sin(time * 0.9) > 0.985 ? 0.35 : 0);
    power = ease(power, on ? 1 : 0, on ? 9 : 16); bulb = power * flick;
    lamp.intensity = 14 * bulb; bulbGlow.value.w = 2.6 * bulb; land.bulbMat.emissiveIntensity = 7 * bulb;
    sky.intensity = 0.3 + 0.6 * power; sky.color.copy(night).lerp(day, power); scene.environmentIntensity = 0.1 + 0.16 * power;
    for (const f of land.flats) {
      const open = w.doorOpen(f.flat); f.now = ease(f.now, Math.min(1.7, c.circuit.lamp(f.flat)), 14); const k = f.now * (calm || soft ? 1 : 1 - 0.04 * Math.sin(time * 17 + f.base.x));
      f.pane.emissiveIntensity = 1.9 * k; f.crack.opacity = Math.min(1, k * 1.3) * (1 - open); f.spill.opacity = Math.min(0.7, k * (0.16 + 0.3 * open)); f.crack.visible = f.crack.opacity > 0.01; f.spill.visible = f.spill.opacity > 0.01; if (f.room) f.room.visible = open > 0.005;
      if (f.light) { f.light.intensity = open > 0.005 ? 5 * k + 0.12 * open : 0; f.light.distance = 1.5 + 2.6 * open; f.light.position.copy(f.base).addScaledVector(f.out, open * 0.35); }
    }
    // headlamp: from his brow to where he looks
    const h = c.hero.head(), aim = (c.hero as HeroX).aimPoint?.() ?? [h[0], 1.3, ROOM.minZ]; F.set(aim[0] - h[0], aim[1] - h[1], aim[2] - h[2]); if (F.lengthSq() < 0.04) F.set(0, 0, -1); F.normalize();
    head.position.set(h[0] + F.x * 0.17, h[1] + 0.09, h[2] + F.z * 0.17); head.target.position.lerp(v.copy(head.position).addScaledVector(F, 2), Math.min(1, dt * 14)); head.intensity = 5 + 13 * (1 - power);
    sparkT = Math.max(0, sparkT - dt); shockT = Math.max(0, shockT - dt); flash.intensity = sparkT > 0 ? (soft ? 1.5 : 2.5 + 9 * sparkT * (calm ? 1 : 0.6 + 0.4 * Math.random())) : 0;
    const pd = w.puddle ?? null; land.puddle.visible = !!pd; if (pd) land.puddle.position.set(pd[0], 0.006, pd[2]);
  }
  function testLamp(): void { const s = batch.get('test-lamp:bulb'), v = Math.min(4, (c.world as WorldX).testLamp * 2.5); testGlow.visible = !!s && v > 0.05; if (s && testGlow.visible) { testGlow.matrixWorld.copy(s.bone.matrixWorld); testGlow.matrix.copy(s.bone.matrixWorld); (testGlow.material as THREE.MeshBasicMaterial).color.setRGB(1.2 * v, 0.42 * v, 0.04 * v); } }
  const gear = new Map<string, { root: THREE.Group; candle: THREE.Group; book: THREE.Mesh; flame: THREE.Mesh }>();
  /** a candle behind a closed door lights nothing out here */
  const seen = (p: Vec3) => { if (p[2] > ROOM.minZ - 0.05 && Math.abs(p[0]) < ROOM.maxX + 0.05) return 1; let near = land.flats[0]!, d = 1e9; for (const f of land.flats) { const e = Math.hypot(f.base.x - p[0], f.base.z - p[2]); if (e < d) { d = e; near = f; } } return Math.min(1, c.world.doorOpen(near.flat) * 3); };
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
      if (n < candles.length) { const l = candles[n++]!; l.position.set(x.hand[0], x.hand[1] + 0.2, x.hand[2]); l.intensity = 1.7 * f * (0.5 + 0.5 * (1 - power)) * seen(x.hand); }
    }
    for (; n < candles.length; n++) candles[n]!.intensity = 0;
  }
  function mannequins(): void {
    const put = (id: string, ch: any, vis: boolean) => { if (!ch) return; let s = dummies.get(id); if (!s) dummies.set(id, (s = RagdomSkin.create(ch, undefined, { parent: scene }))); if (s.character !== ch) { s.dispose(); dummies.delete(id); return; } s.visible = vis; s.update(ch.frame); };
    put('hero', (c.sim as SimX).heroCharacter, activeMode(c) !== 'bodycam'); for (const x of c.npc.list()) put(x.id, x.character, x.visible);
  }
  function hands(): void {
    const h = c.hero as HeroX; if (!h.target) return;
    for (let i = 0; i < 2; i++) { const t = c.state.phase === 'play' ? h.target(i ? 'R' : 'L') : null, r = rings[i]!; r.visible = !!t?.id; if (!t?.id) continue; const d = camera.position.distanceTo(v.set(...t.point)); r.position.copy(v); r.quaternion.copy(camera.quaternion); r.scale.setScalar((t.ready ? 0.016 : 0.024 + (c.settings.motion === 'reduced' ? 0 : 0.002 * Math.sin(time * 9))) * Math.max(1, d * 0.85)); const m = r.material as THREE.MeshBasicMaterial; m.color.setHex(t.ready ? 0x9dff8a : 0xffd27a); m.opacity = t.ready ? 1 : 0.65; }
  }
  const aim2 = (cam: THREE.PerspectiveCamera, halfDiag: number) => { cam.fov = (2 * Math.atan(Math.tan(halfDiag) / Math.hypot(cam.aspect, 1)) * 180) / Math.PI; cam.updateProjectionMatrix(); };

  const unbind = (b: BodyId) => { const m = bound.get(b); if (!m) return; bound.delete(b); if (m instanceof THREE.Object3D) scene.remove(m); else m.on = false; };
  const f16 = (['door-f16', 'bell-f16', 'south'] as const).map((id) => batch.get(id));
  const api: Module & RenderApi & { frame(alpha: number, dt: number): void } = {
    name: 'render', scene, camera, renderer,
    async init(ctx: Ctx) {
      c = ctx; quality(); size(); addEventListener('resize', size); canvas.addEventListener('webglcontextlost', onLost); canvas.addEventListener('webglcontextrestored', onBack);
      off.push(c.bus.on('spark', (e) => burst(e.pos, e.power)), c.bus.on('hero:shock', () => { shockT = 0.5; }));
      const m = await optional<CastModule>('./cast.ts');
      const ready = m?.createCast && Promise.resolve().then(() => m.createCast!(c, scene, (p) => boot(0.1 + p * 0.6, 'Dressing the electrician...'))).then((x) => { if (dead) x.dispose?.(); else { cast = x; for (const s of dummies.values()) s.dispose(); dummies.clear(); } }).catch((e) => console.warn('render: cast', e));
      if (ready) await Promise.race([ready, new Promise((r) => setTimeout(r, 15000))]);
      boot(0.75, 'Painting the walls...'); await texturesReady();
      // draw the first picture from both cameras behind the loading screen, so that nothing is built in front of the player
      boot(0.85, 'Checking his lamp...'); const cam = c.state.camera, paint = () => new Promise((r) => setTimeout(r, 20)); await paint();
      try { cast?.frame(1, 0); batch.update(); carried(); renderer.setRenderTarget(post.a); await renderer.compileAsync(scene, camera); if (!dead) { api.frame(1, 0); boot(0.95, 'He is ready. He says so.'); await paint(); c.state.camera = 'bodycam'; fresh = true; api.frame(1, 0); } } catch (e) { console.warn('render: first picture', e); }
      c.state.camera = cam; fresh = true;
    },
    reset() { sparks.clear(); sparkT = shockT = 0; },
    frame(alpha: number, dt: number) {
      if (lost) return; const step = Math.min(dt, 0.1); time += step;
      if (wanted !== c.settings.quality) { wanted = c.settings.quality; quality(); }
      if (auto && auto.add(dt)) setLevel(LADDER[auto.rung]!.tier); // before drawing: resizing clears the canvas
      for (const [id, m] of bound) if (c.sim.has(id)) c.sim.renderPose(id, alpha, m.position, m.quaternion);
      if (cast) try { cast.frame(alpha, step); } catch (e) { console.warn('render: cast.frame', e); cast = null; } else mannequins();
      try { props?.frameProps?.(c, step); } catch (e) { console.warn('render: props', e); if (props) props.frameProps = undefined; }
      batch.update(); testLamp();
      const p = cameraPose(c), fish = p.fisheye > 0.5 ? LENS.bodycam.halfDiagonal : 0;
      R.set(...p.right); U.set(...p.up); F.set(...p.forward).negate(); q.setFromRotationMatrix(m4.makeBasis(R, U, F)); camera.position.set(...p.pos); camera.quaternion.copy(q); wide.position.copy(camera.position); wide.quaternion.copy(q);
      if (fish) { aim2(camera, INNER); aim2(wide, fish); } else { camera.fov = p.fov; camera.updateProjectionMatrix(); }
      const outside = p.pos[2] > ROOM.maxZ - 0.05; land.south.visible = !outside; for (const s of f16) if (s) s.bone.matrixWorld.multiplyScalar(outside ? 0 : 1);
      carried(); lights(step); lend(step); sparks.frame(step); hands();
      // one shadow map a frame at most: the lamp that matters gets the turns
      frames++; const l = power > 0.02 && (power > 0.5 ? frames % 2 === 0 : frames % 3 === 0); lamp.shadow.needsUpdate = fresh || l; head.shadow.needsUpdate = fresh || (!l && (power <= 0.5 || frames % 4 === 1)); fresh = false;
      renderer.info.reset(); renderer.setRenderTarget(post.a); renderer.render(scene, camera);
      if (fish) { cast?.wide?.(true); renderer.setRenderTarget(post.b); renderer.render(scene, wide); cast?.wide?.(false); }
      const calm = c.settings.motion === 'reduced'; post.draw(renderer, { fish, aspect: camera.aspect, time: calm ? 1 : Math.floor(time * 24) % 97, grain: fish ? 0.05 : 0.035, shock: calm || !c.settings.flashes ? 0 : shockT });
    },
    bind(b, mesh) {
      unbind(b); const s = batch.get(mesh.name); if (s) { s.on = true; bound.set(b, s); } else { bound.set(b, mesh); scene.add(mesh); }
    },
    unbind,
    material, aimRay: (a) => aimRay(c, a),
    dispose() { dead = true; off.forEach((f) => f()); removeEventListener('resize', size); canvas.removeEventListener('webglcontextlost', onLost); canvas.removeEventListener('webglcontextrestored', onBack); cast?.dispose?.(); for (const s of dummies.values()) s.dispose(); post.dispose(); batch.dispose(); renderer.dispose(); },
  };
  return api;
}
