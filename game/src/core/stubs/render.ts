import * as THREE from 'three';
import { RagdomSkin } from 'ragdom/three';
import type { BodyId, Ctx, Module, RenderApi } from '../../contract';
import { ROOM } from '../../layout';
import { LENS, aimRay, cameraPose, setAspect } from '../lens';

/** Gray-box view through the shared camera, until the real renderer is in. */
export function stubRender(canvas: HTMLCanvasElement): Module & RenderApi {
  const renderer = new THREE.WebGLRenderer({ canvas }), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(LENS.third.fov, 1, 0.05, 40);
  const bound = new Map<BodyId, THREE.Object3D>(), gray = new THREE.MeshLambertMaterial({ color: 0x9a968c });
  let c: Ctx;
  const size = () => { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); setAspect(c, camera.aspect); };
  const room = new THREE.Mesh(new THREE.BoxGeometry(ROOM.maxX - ROOM.minX, ROOM.height, ROOM.maxZ - ROOM.minZ), new THREE.MeshLambertMaterial({ color: 0x3f7f78, side: THREE.BackSide }));
  room.position.y = ROOM.height / 2; scene.add(room, new THREE.HemisphereLight(0xffffff, 0x555044, 2.5));
  const skins = new Map<any, any>();
  const skin = (ch: any, color: number) => {
    if (!ch) return null;
    let k = skins.get(ch);
    if (!k) { k = RagdomSkin.create(ch, undefined, { parent: scene }); const m = new THREE.MeshLambertMaterial({ color }); for (const x of k.meshes) x.material = m; skins.set(ch, k); }
    k.update?.(); return k;
  };
  const tip = document.createElement('div');
  tip.style.cssText = 'position:fixed;left:16px;bottom:14px;font:15px/1.5 system-ui;color:#fff;text-shadow:0 1px 3px #000;pointer-events:none;white-space:pre';
  tip.textContent = 'GRAY TEST ROOM, no art or sound yet\nHold A, wait for the foot to land, then hold D. He turns toward the cursor.\nHold a mouse button to reach, let go to grip, tap to drop. W bow, S lean back, V bodycam, R restart.';
  const dot = document.createElement('div');
  dot.style.cssText = 'position:fixed;width:10px;height:10px;margin:-5px;border-radius:50%;border:2px solid #fff;box-shadow:0 0 2px #000;pointer-events:none';
  document.body.append(tip, dot);
  const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(2, 4, 5); scene.add(sun);
  return {
    stub: true, name: 'render', scene, camera, renderer,
    init(ctx: Ctx) { c = ctx; size(); addEventListener('resize', size); },
    frame(alpha: number) {
      for (const [id, m] of bound) if (c.sim.has(id)) c.sim.renderPose(id, alpha, m.position, m.quaternion);
      skin((c.sim as any).heroCharacter, 0x3355aa);
      const tint: Record<string, number> = { valya: 0xc08a5a, tikhon: 0xe8e2d0, olga: 0x8a2a44, officer: 0x2a2f38 };
      for (const n of c.npc.list()) { const k = skin(n.character, tint[n.id] ?? 0x888888); if (k) k.object.visible = n.visible; }
      const v = cameraPose(c); camera.position.set(...v.pos); camera.up.set(...v.up);
      camera.lookAt(v.pos[0] + v.forward[0], v.pos[1] + v.forward[1], v.pos[2] + v.forward[2]);
      const [ax, ay] = c.input.aim, t: any = (c.hero as any).target?.('R') ?? (c.hero as any).target?.('L');
      dot.style.left = `${(ax + 1) * 50}%`; dot.style.top = `${(1 - ay) * 50}%`; dot.style.background = t?.ready ? '#ffd24a' : 'transparent';
      renderer.render(scene, camera);
    },
    bind(b: BodyId, m: THREE.Object3D) { bound.set(b, m); scene.add(m); },
    unbind(b: BodyId) { const m = bound.get(b); if (m) scene.remove(m); bound.delete(b); },
    material: () => gray, aimRay: (a: [number, number]) => aimRay(c, a),
    dispose() { tip.remove(); dot.remove(); removeEventListener('resize', size); renderer.dispose(); },
  } as Module & RenderApi;
}
