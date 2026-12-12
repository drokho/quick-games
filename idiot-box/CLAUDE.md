# Mystery Box (prototype; folder and F12 slug are still `idiot-box`)

A 3D puzzle game for kids: every box opens with a trick, usually a pun on its label. Inspired by
trick-question games. Renamed from "Idiot Box" (owner 2026-12-12: too harsh); keep player-facing
text kind: no "idiot". The folder, package name and F12 slug stay `idiot-box` so the URL and saves
don't change.
Three.js + Vite + TypeScript, RUN SDK for saves. On F12 Games (kids); not yet registered on RUN.

## How it works

- **100 boxes in 10 channels of 10** (`src/levels/ch1.ts` … `ch10.ts`, listed in `src/levels/index.ts`):
  Basics, Wordplay, Opposite Day, Patience, Look Around, Kitchen, Sports, Music, Nature, Behind the
  Scenes (tricks that use the HUD: hint button, Telly, the title, mute). Box 100 is the Ultimate Mystery
  Box (remote: 1-0-0-OK). Each box is a `LevelDef`: name, icon, sky colours, Telly's intro line, three
  hints, win text, `build(game)` and `test` (the robot's solution). `build` makes the 3D box and returns
  input handlers (`onTap`, `onDrag`/`onDragEnd` for `dragParts`, `onHold` for `holdParts`, `onSwipe`,
  `onSpin`, `onSpinDrag`, `onOrbit`, `onTouch`, `onHint`, `onTelly`, `onTitle`, `onMute`, `update`).
  Call `game.win(worldPos)` once the box is open.
- **src/kit.ts**: shared building blocks for boxes: `boxOn`, `openAndWin`, props (`sign`, `button`,
  `key`, `face`, `display`, ...) and mechanics (`dragTo` with a screen-space drop radius, `rubber`,
  `twister`, `masher`, `sequence`). Use it for new boxes.
- **src/devplay.ts** (dev server only): `window.__ib.playLevel(i)` plays a box's `test` recipe with
  synthetic touch events and reports whether it was solved. Run every box after changes; all 100 pass.
- **src/main.ts**: input (tap, drag a part, drag the box to turn it, drag the background to walk
  around the table, fast swipes, press-and-hold), Telly the host, hints and stars (3 stars with no
  hints, 2 with one, 1 otherwise), win screen, the TV remote overlay (power + number keys), the
  channel menu (boxes unlock in order), saving.
- **src/box.ts**: cardboard box with a hinged lid (`lidPivot.rotation.x` negative opens it), labels,
  tape, the gold star prize. **src/stage.ts**: renderer, toon lighting, table, orbiting camera,
  label textures. **src/audio.ts**: synthesized sound effects (no music yet).
- Parts are meshes tagged with `part(mesh, 'name')`; taps report the nearest tagged ancestor
  (untagged box meshes report `'box'`, the background `null`). Small parts get an invisible
  `hitbox` so they're easy to touch.
- Saves: `progress.stars` on `RundotGameAPI.appStorage` (key `progress`). No localStorage.
- Dev: `window.__ib` exposes `loadLevel(i)`, `playLevel(i)`, `step`, `stage`, `run`, `solved` for test
  bots. Headless browsers move the mouse slowly and their timers are coarse, so the robot dispatches
  swipes as one burst of pointer events.
- Kids' platform rules apply (F12): no microphone or camera tricks; anything that needs phone
  tilt must also work by touch.

## F12 Games

On F12 Games (https://games.f12crowd.com/games/idiot-box/), built with `npm run build:pwa` (the RUN SDK
is swapped for `../f12-games/platform/run-shim.ts`). Kids' game. Merging to `main` releases it
(GitHub workflow); `npm run release -- --pwa` does it from a PC. After adding a RundotGameAPI call,
run `node ../f12-games/tools/check-sdk.mjs .` and fill any gap in the shim.
