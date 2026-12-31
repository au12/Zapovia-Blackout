/**
 * When the player last did something. ctx.input is no answer: the cursor sticks to things in the world and so moves with him,
 * and a tapped hand keeps its button down. Only real key and pointer events count. Headless too, with any input that marks itself.
 */
import type { Ctx } from '../contract';
const last = new WeakMap<object, number>();
export function markInput(c: Ctx): void { last.set(c.state, c.sim.time); }
/** sim time (ctx.sim.time) of the last real key or pointer event, or null when the input does not say (a scripted bot) */
export function lastInput(c: Ctx): number | null { return last.get(c.state) ?? null; }
