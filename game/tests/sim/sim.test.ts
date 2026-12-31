import { afterEach, describe, expect, it } from 'vitest';
import { Quaternion, Vector3 } from 'three';
import { createSim, type SimOptions, type SimX } from '../../src/sim';
import type { Contact, Vec3 } from '../../src/contract';

const DT = 1 / 60;
let sim: SimX;
const make = async (o?: SimOptions): Promise<SimX> => {
  sim = await createSim(o);
  sim.addStatic({ shape: { box: [6, 0.5, 6] }, pos: [0, -0.5, 0], tag: 'floor' });
  return sim;
};
const run = (n: number, f?: (i: number) => void): void => { for (let i = 0; i < n; i++) { f?.(i); sim.step(DT); } };
afterEach(() => sim.dispose());

describe('sim facade', () => {
  it('drops every shape on the floor and reports the hit once with tags', async () => {
    await make();
    const hits: Contact[] = []; sim.onContact((c) => hits.push(c));
    const ids = [
      sim.addDynamic({ shape: { box: [0.1, 0.05, 0.1] }, pos: [2, 1, 0], tag: 'box' }),
      sim.addDynamic({ shape: { sphere: 0.05 }, pos: [2.5, 1, 0], tag: 'ball' }),
      sim.addDynamic({ shape: { capsule: [0.1, 0.03] }, pos: [3, 1, 0], tag: 'cap' }),
      sim.addDynamic({ shape: { cylinder: [0.1, 0.04] }, pos: [3.5, 1, 0], tag: 'can' }),
    ];
    run(180);
    for (const id of ids) { expect(sim.pos(id)[1]).toBeGreaterThan(0.02); expect(sim.pos(id)[1]).toBeLessThan(0.16); expect(Math.hypot(...sim.vel(id))).toBeLessThan(0.1); }
    for (const t of ['box', 'ball', 'cap', 'can']) expect(hits.some((h) => [h.tagA, h.tagB].includes(t) && [h.tagA, h.tagB].includes('floor') && h.impulse > 0)).toBe(true);
    expect(hits.filter((h) => h.tagA === 'box' || h.tagB === 'box').length).toBeLessThan(8);
    expect(sim.touching(ids[0]!).map((b) => sim.tag(b))).toContain('floor');
  });

  it('raycasts with tags and skips ignored bodies, also from inside them', async () => {
    await make({ heroPos: [0, 0, 0], heroHeading: 0 });
    sim.addStatic({ shape: { box: [1, 1.5, 0.1] }, pos: [0, 1.5, 2], tag: 'wall' });
    expect(sim.raycast([0, 1.2, -2], [0, 0, 1], 10)!.tag.startsWith('hero:')).toBe(true);
    const h = sim.raycast([0, 1.2, -2], [0, 0, 1], 10, ['hero'])!;
    expect(h.tag).toBe('wall'); expect(h.dist).toBeCloseTo(3.9, 2);
    expect(sim.raycast(sim.pos(sim.heroCharacter.core.bodies[0]), [0, 0, 1], 10, ['hero'])!.tag).toBe('wall');
    expect(sim.raycast([0, 1.2, 1], [0, 0, 1], 10, ['wall'])).toBeNull();
  });

  it('overlapSphere measures to the surface', async () => {
    await make();
    const b = sim.addDynamic({ shape: { box: [0.5, 0.02, 0.5] }, pos: [3, 0.02, 3], tag: 'plank' });
    expect(sim.overlapSphere([3.55, 0.02, 3], 0.1)).toContain(b);
    expect(sim.overlapSphere([3.65, 0.02, 3], 0.1)).not.toContain(b);
  });

  it('hinged door swings, obeys its limits, keeps its hinge and answers its motor', async () => {
    await make();
    const door = sim.addDynamic({ shape: { box: [0.44, 1, 0.02] }, pos: [3, 1.02, 0], mass: 22, tag: 'door' });
    const j = sim.hinge(door, null, [2.56, 1, 0], [0, 1, 0], [-1.9, 0], 1);
    sim.impulse(door, [0, 0, 14], [3.4, 1, 0]);
    run(240);
    const a = sim.hingeAngle(j);
    expect(a).toBeLessThan(-0.4); expect(a).toBeGreaterThan(-1.95);
    sim.hingeMotor(j, -1.2, 60, 14, 40); run(240);
    expect(sim.hingeAngle(j)).toBeCloseTo(-1.2, 1);
    sim.hingeMotor(j, 0, 60, 14, 40); run(240);
    expect(sim.hingeAngle(j)).toBeCloseTo(0, 1);
    expect(sim.pos(door)[1]).toBeCloseTo(1.02, 2);
  });

  it('distance joint limits a wire end and snaps above its force', async () => {
    await make();
    const plug = sim.addDynamic({ shape: { capsule: [0.03, 0.012] }, pos: [2, 1.9, 0], mass: 0.1, tag: 'plug' });
    const j = sim.distanceJoint(plug, null, [2, 1.9, 0], [2, 2, 0], 0.6, 40);
    run(200);
    expect(sim.pos(plug)[1]).toBeCloseTo(1.4, 1); expect(sim.jointForce(j)).toBeGreaterThan(0.4); expect(sim.jointForce(j)).toBeLessThan(2.5);
    let broke = 0; sim.onJointBreak((k) => { if (k === j) broke++; });
    run(60, () => sim.force(plug, [0, -90, 0]));
    expect(broke).toBe(1); expect(sim.jointAlive(j)).toBe(false); expect(sim.jointForce(j)).toBe(0);
  });

  it('a chain of 14 light links under a sideways tug stretches less than 5 %', async () => {
    await make();
    let prev: number | null = null; const top = 2.2; const links: number[] = [];
    for (let i = 0; i < 14; i++) {
      const y = top - i * 0.05, id: number = sim.addDynamic({ shape: { capsule: [0.017, 0.006] }, pos: [3, y - 0.025, 0], mass: 0.05, tag: 'wire' });
      sim.pointJoint(id, prev, [3, y, 0]); links.push(id); prev = id;
    }
    let far = 0;
    run(300, (i) => { if (i < 20) sim.force(prev!, [3, 0, 0]); far = Math.max(far, Math.hypot(sim.pos(prev!)[0] - 3, sim.pos(prev!)[1] - top)); });
    expect(far).toBeLessThan(14 * 0.05 * 1.05);
    expect(sim.pos(prev!)[1]).toBeLessThan(1.6);
  });

  it('renderPose lies between the last two steps and does not smear a teleport', async () => {
    await make();
    const b = sim.addDynamic({ shape: { sphere: 0.05 }, pos: [2, 3, 0], tag: 'ball' }), p = new Vector3(), q = new Quaternion();
    run(20); const y0 = sim.pos(b)[1]; run(1); const y1 = sim.pos(b)[1];
    sim.renderPose(b, 0, p, q); expect(p.y).toBeCloseTo(y0, 4);
    sim.renderPose(b, 1, p, q); expect(p.y).toBeCloseTo(y1, 4);
    sim.renderPose(b, 0.5, p, q); expect(p.y).toBeCloseTo((y0 + y1) / 2, 4);
    sim.setPose(b, [-2, 1, 1]); sim.renderPose(b, 0.3, p, q); expect(p.x).toBeCloseTo(-2, 4);
  });

  it('returns lost props home and survives NaN on props and characters', async () => {
    await make();
    const b = sim.addDynamic({ shape: { sphere: 0.05 }, pos: [2, 0.05, 0], tag: 'ball' }); let n = 0; sim.onRescue(() => n++);
    sim.setPose(b, [9, 1, 0]); run(3); expect(sim.pos(b)[0]).toBeCloseTo(2, 1); expect(n).toBe(1);
    sim.impulse(b, [NaN, 0, 0]); sim.setVel(b, [NaN, 0, 0]); sim.force(b, [Infinity, 0, 0]); run(3); expect(Number.isFinite(sim.pos(b)[0])).toBe(true);
    const world = (sim.ragdom as any).world;
    world.backend.setBodyVelocity(b, [NaN, NaN, NaN], [0, 0, 0]); run(5); expect(Number.isFinite(sim.pos(b)[0])).toBe(true);
    world.backend.setBodyVelocity(sim.heroCharacter.core.bodies[0], [NaN, 0, 0], [0, 0, 0]); run(10);
    expect(Number.isFinite(sim.pos(sim.heroCharacter.core.bodies[0])[1])).toBe(true);
  });

  it('removing a jointed body frees its joints', async () => {
    await make();
    const a = sim.addDynamic({ shape: { sphere: 0.05 }, pos: [2, 1, 0], tag: 'a' }), b = sim.addDynamic({ shape: { sphere: 0.05 }, pos: [2, 1.2, 0], tag: 'b' });
    const j = sim.pointJoint(a, b, [2, 1.1, 0]), k = sim.distanceJoint(a, b, [2, 1, 0], [2, 1.2, 0], 0.3);
    run(5); sim.remove(b); run(30);
    expect(sim.jointAlive(j)).toBe(false); expect(sim.jointAlive(k)).toBe(false); expect(sim.has(b)).toBe(false); sim.breakJoint(j); sim.breakJoint(k);
  });

  it('60 create / play / dispose rounds do not grow the WASM heap', async () => {
    await make();
    const J = (sim.ragdom as any).world.backend.J; const heap = (): number => J.HEAP8.length; const free = (): number => J.JoltInterface.prototype.sGetFreeMemory?.() ?? 0;
    const round = async (): Promise<void> => {
      sim.dispose(); await make();
      const a = sim.addDynamic({ shape: { cylinder: [0.1, 0.03] }, pos: [2, 1, 0], tag: 'a' });
      sim.distanceJoint(a, null, [2, 1, 0], [2, 1.5, 0], 0.6); sim.pointJoint(sim.addDynamic({ shape: { sphere: 0.1 }, pos: [3, 1, 0], tag: 'b' }), a, [2.5, 1, 0]);
      (sim.ragdom as any).spawn({ position: [-2, 0, 0] }); run(8);
    };
    for (let i = 0; i < 5; i++) await round();
    const h0 = heap(), f0 = free();
    for (let i = 0; i < 60; i++) await round();
    console.log(`heap ${h0} -> ${heap()}, free ${f0} -> ${free()}`);
    expect(heap()).toBe(h0); expect(f0 - free()).toBeLessThan(200_000);
  });
});

describe('fast props against a 10 cm wall', () => {
  const thrown: [string, any][] = [['screwdriver', { cylinder: [0.1, 0.008] }], ['cap', { cylinder: [0.004, 0.014] }], ['plate', { box: [0.1, 0.006, 0.1] }], ['egg', { sphere: 0.02 }], ['kettle', { box: [0.1, 0.1, 0.1] }]];
  for (const quality of ['normal', 'low'] as const) it(`none tunnels, quality ${quality}`, async () => {
    await make({ quality });
    sim.addStatic({ shape: { box: [0.05, 3, 6] }, pos: [3, 3, 0], tag: 'wall' });
    let through = 0, n = 0;
    for (const v of [8, 14, 30]) for (const [tag, shape] of thrown) {
      for (let k = 0; k < 4; k++) {
        const pos: Vec3 = [1.2 + k * 0.11, 1 + k * 0.2, -1 + k * 0.5], id = sim.addDynamic({ shape, pos, mass: 0.3, tag });
        sim.setVel(id, [v, 1, 0.5], [k * 9, 20, 5]); run(30);
        if (sim.pos(id)[0] > 3) through++;
        n++; sim.remove(id);
      }
    }
    expect(n).toBe(60); expect(through).toBe(0);
  });
});
