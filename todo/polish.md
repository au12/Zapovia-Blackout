# Controls, neighbors and polish

## Controls
- [x] Sober on a trackpad: a simulated average player managed all 8 tasks 6 of 6 (without neighbors)
- [x] Arrow keys find the bottle and the glass
- [x] No drink by accident: when no measure is due he drinks only while the hand's key is held
- [x] Drink arrives over six seconds and moves in slow round strokes. At full wobble he teeters, and letting go of the keys saves him
- [ ] Does it still feel drunk enough at stages 2 and 3? Falls from walking are rare now
- [ ] Items on shelves are partly hidden behind him in third person
- [ ] Full success table for trackpad and mouse at every drunk stage on the final build

## Neighbors
- [x] Two or three steps get him out of the officer's grip
- [ ] Olga doesn't get around to blaming Tikhon within 40 s after the kettle (test fails)
- [ ] All three are out on the landing 15 to 20% of normal play; aim for one or two, all three only in a crisis
- [ ] A hard shove should sometimes make a neighbor sit down, angrily

## Movement
- [ ] Feet slide about 4 cm per sober step, up to 13 cm after a shove and 19 cm after tripping
- [ ] After a shove he keeps his knees bent for more than a second
- [ ] Not tested: door weight, how props feel, the waistband hold

## Screens and picture
- [ ] At the largest text size, bodycam captions touch the A/D hint on 1280x720 and 844x390
- [ ] Bodycam on Low: small gaps in 3 of 44 test poses, up to 3% of the picture
- [ ] In the bodycam, his hand and glass aren't seen while he drinks
- [ ] The hint ring after 65 s without progress is discreet; check that people notice it
- [ ] Sharper wall and floor textures (only 1K sources so far), compressed textures, reflections of moving things

## Before 1.0.0
- [ ] Finish the cross-review: scene reviewed people, controls reviews the level
- [ ] README and changelog brought up to date with new screenshots
- [ ] `RELEASE=1 npm test` and `npm run soak` in full
