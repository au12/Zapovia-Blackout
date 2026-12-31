# Credits

Every third-party asset and library, with its license. Each lead adds their own section.

## Code

- three.js, MIT
- ragdom, MIT, https://github.com/ariel-nathan/ragdom
- Jolt Physics and JoltPhysics.js, MIT

## Landing textures

All sources CC0 1.0 (public domain):

- Poly Haven (polyhaven.com): `teal` from blue_plaster_weathered, `plaster` from painted_plaster_wall, `door` from rough_pine_door, `greenmetal` and `cabinet` from green_metal_rust, `rust` from rusty_painted_metal, `wood` and `oldpaint` from wood_peeling_paint_weathered, `concrete` from concrete_floor_worn_001
- `wallN`, `wallS`, `wallW`, `wallE`, `ceil`, `floor` are painted by our own `tools/light/paint.py` from painted_plaster_wall, peeling_painted_wall and damaged_plaster (Poly Haven) and Terrazzo005 and Terrazzo013 (ambientCG, ambientcg.com)
- `stain` and everything in `light/` (baked by our own `tools/light/bake.c`) are original work of this project

The landing, its lights, posters and post effects are original work of this project.

## Characters (public/models)

Gennady, Valya, Olga, Tikhon and the officer (Tikhon's body in uniform). Made with MakeHuman/MPFB assets, all CC0, then posed on our own rig fit, repainted, reduced and recompressed with `tools/art/cast-models.mjs`. No MPFB code is included.

- Body, eyes, eyebrows, eyelashes, teeth, hair (short02, short04), female skins, male_worksuit01, shoes01, shoes03, shoes04: MakeHuman system assets, CC0, Data Collection AB, Joel Palmius, Jonas Hauquier
- Male skins (old and middle-aged Slavic male): Jartur, public domain, from the MakeHuman community skins pack
- Dress with tiered skirt, fisherman sweater, ballet flats, basic tucked T-shirt, wool pants: MRT (toigo), CC0
- Kimono: Mindfront, CC0
- Mustache, headlamp, jacket, tie, medal, headscarf, curlers, undershirt, uniform and cap: made in code for this game (`src/render/costume.ts`)

### Medium and High people (public/models/hi)

Built with `tools/art/people` (Blender, MPFB used as a tool only; no MPFB code is included). All assets CC0:

- Bodies, high-poly eyes, eyelashes, teeth, tongue, short01, male_worksuit01, shoes01, old and middle-aged Caucasian skins: MakeHuman system assets, CC0
- Male skins (old and middle-aged Slavic male): jartur69, CC0
- Tiered dress, T-shirt, wool pants, ankle boots, cloth shoes, ballet flats: MRT (MargaretToigo), CC0
- Kimono: Mindfront, CC0. Leather boots: culturalibre, CC0
- Skin repaint, normal and oil maps, pores, all fabric weaves, strand cards, floral prints: drawn by our own scripts
- Jacket, greatcoat, cardigan, apron, headscarf, cap, belt, headlamp, tie, medal, hair, mustaches, curlers: modeled and draped by our own scripts
- Loading-screen silhouette (`public/ui/gennady-silhouette.json`): original

## Voices (public/audio)

**All voices are computer-generated.** The language is invented: made-up words, no real sentences, no real person's voice copied. The game contains only finished audio, no speech model.

- Speech model: Supertonic 3 by Supertone Inc. (https://huggingface.co/Supertone/supertonic-3), license OpenRAIL-M, using its own preset voices: F5 Valya, M5 Tikhon, F1 Olga, M2 the officer, M4 the Professor, F4 the dispatcher, M3 Gennady. The license's use restrictions (its Attachment A) also apply to the generated audio.
- Pitch, length, tone and level were then adjusted with our own scripts and Praat through parselmouth (GPL, used as a tool only, no part of it is in the game)

## Sound and music

Every sound effect, the stairwell echo, the title cue "The Professional", the "Waltz of the Waiting List" and the "March of the Second Shift" are original: played and modeled by our own scripts (physical models of struck, scraped and blown things), rendered to `public/audio/effects.mp3`, `title.mp3`, `waltz.mp3` and `march.mp3`, with live recipes in `src/audio` as a fallback.

## Lettering and pictures on paper (public/ui, src/ui)

- `fat.woff`: subset of Erica One, renamed, (c) 2011 LatinoType Limitada, SIL Open Font License 1.1
- `form.woff`, `form-regular.woff`: subsets of National Park, renamed, (c) 2025 The National Park Project Authors, SIL Open Font License 1.1
- License text: `ui/FONTS-OFL.txt`
- The opening titles, portraits, key pictures and stamps are drawn in code for this game
