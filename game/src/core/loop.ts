export const DT = 1 / 60;
/** Most steps in one frame. A slower machine gets slow motion, never a spiral. */
const MAX_STEPS = 4;

export function createStepper(step: () => void) {
  let acc = 0;
  return {
    /** runs the fixed steps that fit; returns the blend factor for drawing */
    advance(frameDt: number): number {
      acc += Math.min(Math.max(frameDt, 0), 0.25);
      let n = 0;
      while (acc >= DT - 1e-6) {
        if (n++ === MAX_STEPS) { acc = 0; break; }
        acc = Math.max(0, acc - DT);
        step();
      }
      return Math.min(1, acc / DT);
    },
    reset() { acc = 0; },
  };
}
