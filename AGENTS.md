# Zapovia Blackout: rules for this repo

One goal: a browser game that is difficult, learnable and funny because he is so sure of himself.

## Settled by Adam
- The mandatory measures stay. He starts sober. Drink never helps or rewards him; the HUD shows insulation in volts, never a drink score.
- Third person is the default camera. The fisheye bodycam is on V: full frame, soft vignette, never black lens edges.
- Keys walk, the mouse works, everything at once, no modes. Drunk stages add fixed rules, never random input.
- Level 1 is tight: about 15 props, three full neighbors and the officer. Quality over quantity.
- Lose only when the officer holds him for three seconds. Blackouts have a cost but don't stop a win.
- Mishearing begins at stage 1. The true words are always shown.
- Zapovia is fictional: no real countries, flags or people. US English everywhere. No glassy UI.
- Mobile comes later, in landscape.
- Whether a version is 1.0.0 is Adam's call.

## How the code is laid out
- `game/src/contract.ts` is the interface between modules. Each folder under `game/src` is one module with a factory in `index.ts`.
- `core/game.ts` assembles them and owns the fixed 60 Hz step. Only it steps physics. `core/lens.ts` is the only camera math.
- Everything except `render`, `audio` and `ui` runs headless in Node. No `Math.random()` in game logic: use `ctx.rng`.
- `core/stubs` stands in for a module that fails to load. `RELEASE=1 npm test` fails if any is in use.

## Releasing
1. Bump `VERSION`, add the `CHANGELOG.md` section.
2. In `game/`: `npm run typecheck`, `RELEASE=1 npm test`, `npm run soak`, `npm run build`, `npm run smoke`.
3. Commit the source and `docs/play` together and push to `main`. Check the live `play/version.json` (or `docs/play/version.json`).

Never put GPL code, non-commercial assets or Mixamo files here. Record each asset in `game/public/CREDITS.md`.

## What comes next
The unfinished scope is in `todo/README.md`, in order. Tick items off there and add new ones to the matching list.
