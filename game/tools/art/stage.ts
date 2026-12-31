/** A plain photo studio for the cast: the real bodies and the real hero code, none of the game's renderer. Driven by stage.mjs. */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createGame } from '../../src/core/game';
import { cameraPose, stepLens } from '../../src/camera/index';
import { createCast } from '../../src/render/cast';
import { setTier, type Tier } from '../../src/render/quality';

const R = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }), scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, 1, 0.04, 40);
R.toneMapping = THREE.ACESFilmicToneMapping; R.shadowMap.enabled = true; document.body.append(R.domElement);
const pm = new THREE.PMREMGenerator(R); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.35; scene.background = new THREE.Color(0x55585c);
const key = new THREE.SpotLight(0xffe2c0, 60, 0, 0.6, 0.5), rim = new THREE.DirectionalLight(0xbcd4ff, 1.6), floor = new THREE.Mesh(new THREE.PlaneGeometry(12, 12).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x6b655c, roughness: 0.95 }));
key.castShadow = true; key.shadow.mapSize.setScalar(1024); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02; key.shadow.camera.layers.enable(1); floor.receiveShadow = true; scene.add(key, key.target, rim, rim.target, floor);
let g: any, cast: any;
const S = {
  async boot(tier: Tier) { setTier(tier); g = await createGame({ canvas: document.createElement('canvas'), seed: 1, stubs: ['render', 'ui', 'audio'] as any, settings: { quality: tier } }); cast = await createCast(g.ctx, scene); g.actions.start?.(); { const l = g.ctx.npc.list.bind(g.ctx.npc); g.ctx.npc.list = () => l().map((n: any) => ({ ...n, visible: true })); g.ctx.world.doorOpen = () => 1; } g.ctx.state.phase = 'play'; for (let i = 0; i < 30; i++) g.step(); return g.errors; },
  look(bg: number) { scene.background = new THREE.Color(bg); },
  tick(n: number) { for (let i = 0; i < n; i++) g.step(); g.ctx.sim.sample?.(1); cast.frame(1, 0.016); },
  draw(w: number, h: number) { R.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); R.render(scene, cam); },
  /** force a face on everybody: 'anger=1,talk=1' */
  mood(text: string) { const m: any = { anger: 0, fear: 0, surprise: 0, joy: 0, sad: 0 }; let talk = 0; for (const p of text.split(',')) { const [k, v] = p.split('='); if (k === 'talk') talk = +v!; else m[k!] = +v!; } const l = g.ctx.npc.list; g.ctx.npc.list = () => l().map((n: any) => ({ ...n, emotion: m, talk })); for (let i = 0; i < 40; i++) cast.frame(1, 0.03); },
  /** the bodies' ids that can be photographed */
  ids: () => ['hero', ...g.ctx.npc.list().map((n: any) => n.id)],
  portrait(id: string, view: 'face' | 'full' | 'hand' | 'side' | 'back', w: number, h: number) {
    const o = scene.getObjectByName(`cast:${id}`); if (!o) return null; const was: [THREE.Object3D, boolean][] = [];
    for (const x of scene.children) if (/^(cast|costume):/.test(x.name)) { was.push([x, x.visible]); x.visible = x.name.endsWith(`:${id}`); }
    let bones: THREE.Bone[] = []; o.traverse((m: any) => { if (!bones.length && m.isSkinnedMesh) bones = m.skeleton.bones; }); const at = (n: string) => new THREE.Vector3().setFromMatrixPosition(bones.find((b) => b.name === n)!.matrixWorld);
    const head = at('head'), pel = at('pelvis'), side = at('upperarm_l').sub(at('upperarm_r')).setY(0).normalize(), fw = side.clone().cross(new THREE.Vector3(0, 1, 0)).normalize(), turn = { face: 0.45, full: 0.35, hand: 0.6, side: 1.55, back: 2.7 }[view];
    const dir = fw.clone().multiplyScalar(Math.cos(turn)).addScaledVector(side, Math.sin(turn)), t = view === 'full' || view === 'back' ? pel.clone().setY(pel.y - 0.06) : view === 'hand' ? at('middle_01_l') : head.clone().add(new THREE.Vector3(0, 0.065, 0)).addScaledVector(fw, 0.03), d = view === 'full' || view === 'back' ? 4.1 : view === 'hand' ? 0.62 : 0.78;
    cam.fov = 26; cam.up.set(0, 1, 0); cam.position.copy(t).addScaledVector(dir, d); cam.position.y += d * 0.06; cam.lookAt(t);
    key.position.copy(head).addScaledVector(fw, 1.6).addScaledVector(side, -1.5).add(new THREE.Vector3(0, 1.3, 0)); key.target.position.copy(t); rim.position.copy(head).addScaledVector(fw, -2).addScaledVector(side, 1.4).add(new THREE.Vector3(0, 1, 0)); rim.target.position.copy(head); floor.visible = view !== 'face';
    S.draw(w, h); const url = R.domElement.toDataURL('image/jpeg', 0.93); for (const [x, v] of was) x.visible = v; return url;
  },
  /** poses x look directions from the lens on his chest; `back` = share of the picture where a back side would face the lens */
  bodycam() {
    const c = g.ctx, zero = { legL: false, legR: false, bow: false, lean: false, handL: false, handR: false } as any, hero = g.modules.find((m: any) => m.name === 'hero');
    const POSES: Record<string, any> = { stand: {}, 'reach up': { handL: true, handR: true, up: 0.75 }, 'reach fwd': { handL: true, handR: true }, 'reach down': { handL: true, handR: true, up: -0.7 }, 'cross L': { handL: true, x: 0.6 }, 'cross R': { handR: true, x: -0.6 }, lean: { lean: true }, bow: { bow: true }, 'walk L': { legL: true }, 'walk R': { legR: true }, drink: { drink: true }, fall: { fall: true }, 'get up': { fall: true, up2: true } };
    const small = new THREE.WebGLRenderTarget(240, 135), px = new Uint8Array(240 * 135 * 4), mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), cells: { url: HTMLCanvasElement; label: string }[] = [], rows: string[] = [];
mat.onBeforeCompile = (h) => { h.fragmentShader = h.fragmentShader.replace('#include <opaque_fragment>', 'gl_FragColor = gl_FrontFacing ? vec4(0.,1.,0.,1.) : vec4(1.,0.,0.,1.);'); };
    key.position.set(0, 2.7, 0.5); key.target.position.set(0, 0, -0.5); floor.visible = true; R.setSize(480, 270, false);
    for (const [name, o] of Object.entries(POSES)) for (const near of name === 'stand' || name.startsWith('reach') ? [0.3, -1.45] : [0.3]) {
      c.hero.body.reset([0.1, 0, near], Math.PI);
      if (o.fall) c.hero.body.knockDown();
      for (const [lx, ly] of [[0, 0], [0, -0.9], [-0.9, -0.2], [0.9, -0.2]] as [number, number][]) {
        c.state.camera = 'bodycam';
        for (let i = 0; i < (o.fall ? 25 : 50); i++) {
          Object.assign(c.input, zero); for (const k of Object.keys(zero)) if (o[k]) c.input[k] = true; if (o.up2) { c.input.legL = i % 24 < 12; c.input.legR = !c.input.legL; } if (o.legL || o.legR) { const k = Math.floor(i / 25) % 2; c.input.legL = !k; c.input.legR = !!k; }
          c.input.aim[0] = o.x ?? lx; c.input.aim[1] = o.up ?? ly; stepLens(c, 1 / 60); hero.fixed(1 / 60);
          if (o.drink) { const h = c.hero.head(); c.hero.body.cmd.reachR = [h[0], h[1] - 0.08, h[2] - 0.14]; c.hero.body.cmd.armR = 1; } c.sim.step(1 / 60);
        }
        c.sim.sample?.(1); cast.frame(1, 0.3); const cutTo = c.state.cut === 'phone', p = cameraPose(c), v = (a: number[]) => new THREE.Vector3(a[0], a[1], a[2]);
        cam.position.set(...(p.pos as [number, number, number])); cam.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(v(p.right), v(p.up), v(p.forward).negate())); cam.aspect = 16 / 9; cam.fov = cutTo ? p.fov : (2 * Math.atan(Math.tan((74 * Math.PI) / 180) / Math.hypot(16 / 9, 1)) * 180) / Math.PI; cam.updateProjectionMatrix();
        R.render(scene, cam); const k = document.createElement('canvas'); k.width = 318; k.height = 178; k.getContext('2d')!.drawImage(R.domElement, 0, 0, 318, 178);
        const hid: THREE.Object3D[] = []; for (const x of scene.children) if (x.visible && !/^(cast|costume):hero/.test(x.name) && !(x as any).isLight) { hid.push(x); x.visible = false; }
        const bg = scene.background; scene.background = null; scene.overrideMaterial = mat; R.setRenderTarget(small); R.setClearColor(0, 1); R.clear(); R.render(scene, cam); R.readRenderTargetPixels(small, 0, 0, 240, 135, px); R.setRenderTarget(null); scene.overrideMaterial = null; scene.background = bg; for (const x of hid) x.visible = true;
        let red = 0, green = 0; for (let i = 0; i < px.length; i += 4) if (px[i]! > 128) red++; else if (px[i + 1]! > 128) green++;
        const label = `${name}${near < 0 ? ' panel' : ''}${cutTo ? ' (cuts to third person)' : ''} [${lx},${ly}] back ${(red / 324).toFixed(1)}% body ${(green / 324).toFixed(0)}%`; cells.push({ url: k, label }); rows.push(label);
      }
    }
    const k = document.createElement('canvas'); k.width = 8 * 320; k.height = Math.ceil(cells.length / 8) * 180; const x = k.getContext('2d')!; x.font = '13px sans-serif';
    cells.forEach((e, i) => { const X = (i % 8) * 320, Y = Math.floor(i / 8) * 180; x.drawImage(e.url, X, Y); x.fillStyle = '#ff0'; x.fillText(e.label, X + 4, Y + 14); }); c.state.camera = 'third'; return { rows, url: k.toDataURL('image/jpeg', 0.88) };
  },
  /** farthest vertex from each one's pelvis (m) over many poses, moods and bad frame times; the first number is before any bad time */
  far() {
    const c = g.ctx, worst: Record<string, [number, string, string]> = {}, p = new THREE.Vector3(), o3 = new THREE.Vector3();
    const look = (when: string) => { for (const x of scene.children) if (/^cast:/.test(x.name) && x.visible) { x.updateMatrixWorld(true); x.traverse((m: any) => { if (!m.isSkinnedMesh || !m.visible) return; o3.setFromMatrixPosition(m.skeleton.bones.find((b: any) => b.name === 'pelvis').matrixWorld); const n = m.geometry.attributes.position.count, idx = m.geometry.index; m.skeleton.update(); for (let i = 0; i < idx.count; i += Math.max(1, Math.floor(idx.count / 2500))) { m.getVertexPosition(idx.getX(i), p); const d = p.applyMatrix4(m.matrixWorld).distanceTo(o3); if (!(d <= (worst[x.name]?.[0] ?? 0))) worst[x.name] = [d, m.name || m.material.name, when]; } void n; }); } };
    const step = (n: number, when: string, dt = 0.016) => { for (let i = 0; i < n; i++) g.step(); c.sim.sample?.(1); cast.frame(1, dt); cast.frame(1, dt); look(when); };
    step(1, 'start'); step(0, 'negative frame time', -1.24); step(0, 'after it'); step(0, 'NaN frame time', NaN); step(0, 'long frame', 9);
    for (const who of ['valya', 'olga', 'tikhon', 'officer']) c.bus.emit('subtitle', { who, truth: 'x', sec: 9 });
    for (let k = 0; k < 40; k++) { Object.assign(c.input, { legL: k % 4 === 0, legR: k % 4 === 2, bow: k % 11 === 5, lean: k % 13 === 7, handL: k % 5 < 2, handR: k % 7 < 3 }); c.input.aim[0] = Math.sin(k); c.input.aim[1] = Math.cos(k * 1.7); if (k === 15 || k === 30) c.hero.body.knockDown(); if (k === 20) { c.state.camera = 'bodycam'; } if (k === 32) c.state.camera = 'third'; step(14, `pose ${k}${c.hero.fallen ? ' (down)' : ''}`); }
    return worst;
  },
  get game() { return g; }, get cast() { return cast; }, scene, cam, R, THREE,
};
(window as any).stage = S;
