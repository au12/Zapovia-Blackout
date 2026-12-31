/** Small verbs for behavior scripts. A script is a generator that yields once per fixed step. */
import type { ActorId, Vec3 } from '../contract';
import type { Mind, Step, Task, Town } from './town';
import { flat, type Gesture } from './types';

/** ends with false = it did not work out */
export type Script = Generator<void, boolean | void, void>;
export const DT = 1 / 60;

/** Turns a script into a task. The script starts when the task is first stepped. */
export function scripted(o: Omit<Task, 'step'>, make: () => Script): Task {
  let run: Script | null = null;
  return { ...o, step(): Step { const r = (run ??= make()).next(); return !r.done ? 'run' : r.value === false ? 'fail' : 'done'; }, end() { run?.return(); o.end?.(); } };
}
export function* wait(sec: number, f?: () => boolean | void): Script { for (let t = 0; t < sec; t += DT) { if (f?.() === true) return; yield; } }
/** walk to a place, or after something that moves; she looks where she goes, and now and then at what interests her */
export function* walkTo(w: Town, m: Mind, to: Vec3 | (() => Vec3), near = 0.2, speed = m.p.speed, sec = 16, look?: () => ActorId | Vec3 | null): Script {
  for (let t = 0; t < sec; t += DT) {
    const p = typeof to === 'function' ? to() : to, r = w.go(m, p, near, DT, speed); m.look = look ? look() : flat(p, m.body.pos) > 0.9 ? [p[0], 1.1, p[2]] : null;
    if (r === 'there') return true; if (r === 'stuck') return false; yield;
  }
  return false;
}
export function* walkBoth(w: Town, a: Mind, b: Mind, near = 0.2, sec = 14): Script {
  let da = false, db = false;
  for (let t = 0; t < sec && !(da && db); t += DT) {
    if (!a.spot || !b.spot) return false; // one of them was called away
    for (const [m, o] of [[a, b], [b, a]] as const) { if (m === a ? da : db) { m.body.stand(m.body.yaw(o.body.pos)); continue; } const r = w.go(m, m.spot!, near, DT); m.look = o.id; if (r === 'stuck') { if (m.body.far(m.spot!) > 0.6) return false; } if (r !== 'going') { if (m === a) da = true; else db = true; } }
    yield;
  }
  return da && db;
}
/** Say something to somebody and let it finish: the gesture lives as long as the voice does. */
export function* say(w: Town, m: Mind, trigger: string, anger: number, to: ActorId | null, gesture: Gesture, after: Gesture = 'none', beat = 0.4): Script {
  if (to) m.look = to; w.pose(m, gesture); yield* wait(0.18);
  let tries = 0; while (!w.bark(m.id, trigger, anger) && tries++ < 60) yield;
  const from = w.t; while (w.t - from < 1.5 && !(w.speech.who === m.id && w.speech.from >= from - 0.02)) yield; // the comedy module may let someone finish first
  while (w.talking(m.id)) yield; w.pose(m, after); yield* wait(beat);
}
export function face(m: Mind, p: Vec3): void { m.body.stand(m.body.yaw(p)); }
