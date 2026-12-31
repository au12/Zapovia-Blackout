/** Front doors that open inward, their knobs, and the doorbells. */
import type { BodyId, FlatId, Quat, Vec3 } from '../contract';
import { DOORS } from '../layout';
import type { Kit } from './kit';
import { shapeMesh } from './mesh';

const SPEED = 1.6, SWING = 1.7;
interface Leaf { f: FlatId; body: BodyId; want: number; open: number }
export class Doors {
  untape: (f: FlatId) => boolean = () => false;
  readonly leaves = new Map<FlatId, Leaf>();
  constructor(private readonly k: Kit) {
    const { sim, c } = k;
    for (const f of Object.keys(DOORS) as FlatId[]) {
      const d = DOORS[f], half: Vec3 = [d.width / 2 - 0.005, d.height / 2 - 0.005, 0.022], o: Vec3 = [Math.sin(d.yaw), 0, Math.cos(d.yaw)], at = (side: number, out: number, y: number): Vec3 => [d.pos[0] + o[0] * out + o[2] * side, y, d.pos[2] + o[2] * out - o[0] * side];
      const rot: Quat = [0, Math.sin(d.yaw / 2), 0, Math.cos(d.yaw / 2)];
      if (d.real) {
        const l: Leaf = { f, body: sim.addKinematic({ shape: { box: half }, pos: this.pose(f, 0).pos, rot, tag: 'door' }), want: 0, open: 0 };
        this.leaves.set(f, l); k.bind(l.body, () => shapeMesh(`door-${f}`, { box: half }, 0x5a3a26));
        k.add({ id: `knob-${f}`, label: `Door, flat ${f.slice(1)}`, body: l.body, fixed: true, verbs: ['grab'], catchRadius: 0.12, gripPoint: () => k.at(l.body, [d.width / 2 - 0.1, -0.02, 0.05]) });
      } else { const b = sim.addStatic({ shape: { box: half }, pos: at(0, 0.01, d.height / 2), rot, tag: 'door' }); k.bind(b, () => shapeMesh(`door-${f}`, { box: half }, 0x4a3324)); }
      const p = at(d.width / 2 + 0.14, 0.015, 1.3), id = `bell-${f}`, b = sim.addStatic({ shape: { box: [0.03, 0.04, 0.015] }, pos: p, rot, tag: 'bell' });
      k.bind(b, () => shapeMesh(id, { box: [0.03, 0.04, 0.015] }, 0xe8e2cf));
      k.add({ id, label: `Doorbell, flat ${f.slice(1)}`, body: b, fixed: true, owner: f, verbs: ['grab', 'use'], catchRadius: 0.12, gripPoint: () => [...p], onGrab: (by) => k.next(() => { k.letGo(id); if (!k.once(id)) return; if (this.untape(f)) return; const e = { id: c.circuit.flatPowered(f) ? id : 'bell-dead', by, flat: f }; c.bus.emit('prop:use', e); }) });
    }
  }
  /** hinge on the left side as seen from the landing, swinging into the flat */
  private pose(f: FlatId, open: number): { pos: Vec3; rot: Quat } {
    const d = DOORS[f], w = d.width / 2, a = d.yaw + open * SWING, s = Math.sin(d.yaw), c = Math.cos(d.yaw), hx = d.pos[0] - c * w - s * 0.03, hz = d.pos[2] + s * w - c * 0.03;
    return { pos: [hx + Math.cos(a) * w, d.height / 2, hz - Math.sin(a) * w], rot: [0, Math.sin(a / 2), 0, Math.cos(a / 2)] };
  }
  private blocked(l: Leaf, next: number): boolean {
    if (this.k.held.has(`knob-${l.f}`)) return true;
    const { sim } = this.k, d = DOORS[l.f], { pos, rot } = this.pose(l.f, next), a = 2 * Math.atan2(rot[1], rot[3]);
    // a neighbor on her feet steps aside; one lying in the way would be crushed through the wall
    const loose = new Set(this.k.c.npc.list().filter((n) => (n as { body?: string }).body !== 'walking').map((n) => n.id as string));
    for (const x of [-0.35, -0.18, 0, 0.18, 0.38]) for (const y of [0.12, 0.6, 1.2]) for (const b of sim.overlapSphere([pos[0] + Math.cos(a) * x * d.width / 0.9, y, pos[2] - Math.sin(a) * x * d.width / 0.9], 0.05)) {
      const t = sim.tag(b); if (t.startsWith('hero:') || loose.has(t.split(':')[0]!) && t.includes(':') || (!t.includes(':') && t !== 'wire' && sim.mass(b) > 0.3)) return true;
    }
    return false;
  }
  reset(): void { for (const l of this.leaves.values()) { l.want = l.open = 0; const p = this.pose(l.f, 0); this.k.sim.setPose(l.body, p.pos, p.rot); } }
  step(dt: number): void {
    for (const l of this.leaves.values()) {
      const n = l.open + Math.max(-dt * SPEED, Math.min(dt * SPEED, l.want - l.open)); if (n !== l.open && !this.blocked(l, n)) l.open = n;
      const p = this.pose(l.f, l.open); // every step: a kinematic body keeps its speed until told otherwise
      this.k.sim.moveKinematic(l.body, p.pos, p.rot, dt);
    }
  }
}
