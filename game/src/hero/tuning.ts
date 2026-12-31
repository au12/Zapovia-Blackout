/** Every number that shapes the feel. All are live: open the game with ?tune for sliders. SI units, seconds. */
export const TUNE = {
  gait: {
    /** per stage: a tap still becomes a step this long (0 would mean he does exactly what the keys do) */
    minStep: [0.3, 0.28, 0.26, 0.24],
    /** a leg held longer than this comes down by itself */
    autoPlant: [0.9, 1, 1.15, 1.3],
    /** walking mistakes alone cannot take the wobble past this; below 1 he never falls from walking */
    cap: [0.5, 0.8, 1.1, 1.1],
    /** what a tap costs, and the share of `hurried` while he is helped */
    tapped: 0.045, patience: [0.4, 0.7, 1, 1.1],
    /** seconds of lift for a full stride */
    strideTime: [0.4, 0.45, 0.5, 0.55],
    /** he shortens his steps this far before something solid, m, and marks time at `stop` */
    brake: 0.85, stop: 0.45, /** he stands no nearer the cabinet wall than this z */ wall: -1.65,
    /** a leg let go sooner than this is a stamp, not a step */
    minHold: 0.2,
    /** the other key pressed this soon before the foot lands is remembered, not punished */
    buffer: 0.26,
    /** ...but waiting longer than this for the other foot means he is rushing */
    rush: 0.14,
    /** what each mistake adds to the wobble, 0..1; at 1 he goes down */
    stamp: 0.17, hurried: 0.16, sameLeg: 0.12, bothLegs: 1.5 /* per second */, overhold: 0.8 /* per second */, offBeat: 0.2, leanStep: 0.3 /* per second */, pushed: 0.9,
    /** seconds of holding before it counts as too long */
    overholdAt: 1.05,
    /** wobble lost per second, and while standing still */
    recover: [0.34, 0.28, 0.2, 0.16], recoverStill: 0.8,
    /** seconds he teeters at full wobble before he goes down: let the keys go and he saves himself */
    teeter: 1.5, save: 1.3,
    /** how much help full wobble takes away */
    weaken: 0.24,
  },
  /** per drunk stage 0..3 */
  stage: {
    assist: [1, 0.95, 0.91, 0.87],
    /** mistakes count this much more */
    clumsy: [0.4, 0.7, 1.15, 1.5],
    /** hand target spring: frequency Hz, damping ratio (below 1 overshoots) */
    handHz: [4.5, 2.6, 2.1, 1.7], handDamp: [1, 0.85, 0.78, 0.72],
    /** seconds for a measure to arrive in his legs, hands and shoulders */
    seep: 6,
  },
  /** stage 3: he leans left, then right, on this beat; lift the leg he is not leaning on */
  beat: { period: 4.8, size: 0.07, roll: 0.075, settled: 0.25 },
  hand: {
    tap: 0.28, reach: 0.62, shoulderToPalm: 0.85, leanIn: 0.6, leanFrom: 0.48, leanOver: 0.12, minCatch: 0.12, aimed: 0.04, late: 0.25, lateCatch: 0.25, surface: 0.07, gripLoose: 0.02,
    /** hold the cursor still this long and the hand always settles */
    still: 0.6, stillMove: 0.02, settleHz: 3.2, restLeft: 0.35,
    /** stage 2: the idle arm copies this much */
    copy: 0.35,
    /** sober: a shout throws the hand this fast, m/s */
    flinch: 2.5,
    loseDist: 0.35,
    /** Grabbing is meant to be easy; walking is the hard part.
     *  stick: the cursor finds a loose thing from this far off; keep: and stays on it until this much further.
     *  dock: this close to it the drink leaves his hand alone; autoCatch, autoAfter: near enough for this long and the fingers close by themselves.
     *  steady: help while he works with his hands; keepHold: a tap this soon after a grip does not open the hand.
     *  armed: a tapped hand starts reaching this far from the thing; shuffle: and he steps closer by himself when it is this near */
    armed: 1.1, shuffle: 2.3, freeReach: 3, carry: 0.34, throwAfter: 0.25, stuck: 0.9,
    stick: 0.28, keep: 1.6, dock: 0.4, autoCatch: 0.25, autoAfter: 0.08, steady: 0.97, keepHold: 0.7, far: 1.7,
  },
  mouth: { catch: 0.34, dwell: 0.4 /* the pointer rests on his face this long before the hand goes up; when no measure is due he only drinks while the hand's key is held */, near: 0.34, sip: 0.3, forward: 0.13, down: 0.05, view: 0.8 /* aim.y in bodycam that means "my face" */ },
  bow: { after: 0.35, sec: 0.9, every: 4 },
  rise: { presses: [2, 2, 2, 2], time: 1.08, bothHeld: 0.3, /** seconds of holding any leg key that count as one push */ push: 0.45, tries: 3, giveUp: 7, rescueLift: 260 },
};
export type Tuning = typeof TUNE;
