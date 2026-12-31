/** The polished floor's picture: the room seen from under the floor, blurred by its own mipmaps (rough places read a small one). */
import * as THREE from 'three';
import { uLight } from './light';

export class Mirror {
  private readonly rt = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, samples: 0, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); private readonly cam = new THREE.PerspectiveCamera();
  private readonly plane = new THREE.Plane(); private readonly clip = new THREE.Vector4(); private readonly q = new THREE.Vector4(); private readonly look = new THREE.Vector3(); private readonly up = new THREE.Vector3();
  constructor() { uLight.uMirror.value = this.rt.texture; }
  size(w: number, h: number): void { this.rt.setSize(Math.max(8, w), Math.max(8, h)); }
  draw(r: THREE.WebGLRenderer, scene: THREE.Scene, from: THREE.PerspectiveCamera): void {
    const c = this.cam, e = from.matrixWorld.elements; from.updateMatrixWorld();
    c.position.set(e[12]!, -e[13]!, e[14]!); this.look.set(-e[8]!, e[9]!, -e[10]!).add(c.position); this.up.set(e[4]!, -e[5]!, e[6]!);
    c.up.copy(this.up); c.lookAt(this.look); c.updateMatrixWorld(); c.projectionMatrix.copy(from.projectionMatrix); c.layers.set(0);
    // where a floor point lies in this picture; taken before the near plane is bent to the floor
    uLight.uMirrorM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    this.plane.set(this.up.set(0, 1, 0), -0.002).applyMatrix4(c.matrixWorldInverse); const p = c.projectionMatrix.elements, k = this.clip.set(this.plane.normal.x, this.plane.normal.y, this.plane.normal.z, this.plane.constant), q = this.q;
    q.set((Math.sign(k.x) + p[8]!) / p[0]!, (Math.sign(k.y) + p[9]!) / p[5]!, -1, (1 + p[10]!) / p[14]!); k.multiplyScalar(2 / k.dot(q)); p[2] = k.x; p[6] = k.y; p[10] = k.z + 1; p[14] = k.w;
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert(); const on = uLight.uMirrorOn.value; uLight.uMirrorOn.value = 0; uLight.uMirror.value = null; r.setRenderTarget(this.rt); r.render(scene, c); uLight.uMirror.value = this.rt.texture; uLight.uMirrorOn.value = on;
  }
  dispose(): void { this.rt.dispose(); }
}
