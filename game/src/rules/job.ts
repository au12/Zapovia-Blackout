/** What the player should do now, for the paper in the corner, the highlight and Gennady's hints. Written by the rules, read by anyone. */
import type { Ctx } from '../contract';
export interface Job {
  id: string; act: 1 | 2 | 3 | 4 | 5; title: string; tip: string;
  /** interactable the step is about */
  target: string | null;
  /** seconds without progress */
  stall: number;
  /** after 60 s: glow on this */
  highlight: string | null;
  /** after 90 s: say it plainly */
  plain: string | null;
  /** 0 none, 1 and 2: the landing goes easier on him */
  mercy: 0 | 1 | 2;
}
const jobs = new WeakMap<object, Job>();
export function job(c: Ctx): Job { let j = jobs.get(c.state); if (!j) jobs.set(c.state, (j = { id: 'bell', act: 1, title: "Ring flat 12's bell", tip: '', target: 'bell-f12', stall: 0, highlight: null, plain: null, mercy: 0 })); return j; }
