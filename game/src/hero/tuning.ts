/** Every number that shapes the feel. All are live: open the game with ?tune for sliders. SI units, seconds. */
export const TUNE = {
  gait: {
    /** a leg let go sooner than this is a stamp, not a step */
    minHold: 0.2,
    /** the other key pressed this soon before the foot lands is remembered, not punished */
    buffer: 0.26,
    /** ...but waiting longer than this for the other foot means he is rushing */
    rush: 0.14,
    /** what each mistake adds to the wobble, 0..1; at 1 he goes down */
    stamp: 0.17, hurried: 0.16, sameLeg: 0.12, bothLegs: 1.5 /* per second */, overhold: 0.8 /* per second */, offBeat: 0.5, leanStep: 0.3 /* per second */, pushed: 0.9,
    /** seconds of holding before it counts as too long */
    overholdAt: 1.05,
    /** wobble lost per second, and while standing still */
    recover: [0.22, 0.17, 0.12, 0.2], recoverStill: 0.55,
    /** how much help full wobble takes away */
    weaken: 0.42,
  },
  /** per drunk stage 0..3 */
  stage: {
    assist: [1, 0.9, 0.82, 0.74],
    /** mistakes count this much more */
    clumsy: [1, 1.3, 1.6, 1.3],
    /** hand target spring: frequency Hz, damping ratio (below 1 overshoots) */
    handHz: [4, 1.6, 1.3, 1.0], handDamp: [1, 0.35, 0.4, 0.45],
  },
  /** stage 3: he leans left, then right, on this beat; lift the leg he is not leaning on */
  beat: { period: 3.2, size: 0.1, roll: 0.1, settled: 0.25 },
  hand: {
    tap: 0.18, reach: 0.62, shoulderToPalm: 0.85, leanIn: 0.6, leanFrom: 0.48, leanOver: 0.12, minCatch: 0.12, aimed: 0.04, late: 0.25, lateCatch: 0.25, surface: 0.07, gripLoose: 0.02,
    /** hold the cursor still this long and the hand always settles */
    still: 0.6, stillMove: 0.02, settleHz: 3.2, restLeft: 0.35,
    /** stage 2: the idle arm copies this much */
    copy: 0.6,
    /** sober: a shout throws the hand this fast, m/s */
    flinch: 11,
    loseDist: 0.35,
    /** Grabbing is meant to be easy; walking is the hard part.
     *  stick: the cursor finds a loose thing from this far off; keep: and stays on it until this much further.
     *  dock: this close to it the drink leaves his hand alone; autoCatch, autoAfter: near enough for this long and the fingers close by themselves.
     *  steady: help while he works with his hands; keepHold: a tap this soon after a grip does not open the hand */
    stick: 0.22, keep: 1.35, dock: 0.32, autoCatch: 0.2, autoAfter: 0.14, steady: 0.97, keepHold: 0.7, far: 1.7,
  },
  mouth: { catch: 0.42, near: 0.3, sip: 0.4, forward: 0.13, down: 0.05, view: 0.8 /* aim.y in bodycam that means "my face" */ },
  bow: { after: 0.35, sec: 0.9, every: 4 },
  rise: { presses: [2, 2, 2, 2], time: 1.0, bothHeld: 0.3, tries: 3, giveUp: 14, rescueLift: 260 },
};
export type Tuning = typeof TUNE;
