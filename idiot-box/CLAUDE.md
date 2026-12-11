# Idiot Box (prototype)

A 3D puzzle game for kids: every box opens with a trick, usually a pun on its label. Inspired by
trick-question games; "idiot box" is slang for a TV, and the last box of the channel is one.
Three.js + Vite + TypeScript, RUN SDK for saves. On F12 Games (kids); not yet registered on RUN.

## How it works

- **src/levels.ts**: the boxes (Channel 1: Push, Boxing, This Way Up, Shoebox, Handle with Care,
  Think Outside the Box, Do Not Open, Jack-in-the-Box, The Idiot Box). Each is a `LevelDef`: name, icon, sky colours,
  Telly's intro line, three hints, win text, and `build(game)`, which makes the 3D box and returns
  input handlers (`onTap`, `onDrag`/`onDragEnd` for `dragParts`, `onHold` for `holdParts`,
  `onSwipe`, `onSpin`, `onTouch`, `update`). Call `game.win(worldPos)` once the box is open.
- **src/main.ts**: input (tap, drag a part, drag the box to turn it, drag the background to walk
  around the table, fast swipes, press-and-hold), Telly the host, hints and stars (3 stars with no
  hints, 2 with one, 1 otherwise), win screen, the TV remote overlay, the menu, saving.
- **src/box.ts**: cardboard box with a hinged lid (`lidPivot.rotation.x` negative opens it), labels,
  tape, the gold star prize. **src/stage.ts**: renderer, toon lighting, table, orbiting camera,
  label textures. **src/audio.ts**: synthesized sound effects (no music yet).
- Parts are meshes tagged with `part(mesh, 'name')`; taps report the nearest tagged ancestor
  (untagged box meshes report `'box'`, the background `null`). Small parts get an invisible
  `hitbox` so they're easy to touch.
- Saves: `progress.stars` on `RundotGameAPI.appStorage` (key `progress`). No localStorage.
- Dev: `window.__ib` exposes `loadLevel(i)`, `stage`, `run`, `solved` for test bots. Headless
  browsers move the mouse slowly, so test swipes by dispatching pointer events in one burst.
- Kids' platform rules apply (F12): no microphone or camera tricks; anything that needs phone
  tilt must also work by touch.

## F12 Games

On F12 Games (https://games.f12crowd.com/games/idiot-box/), built with `npm run build:pwa` (the RUN SDK
is swapped for `../f12-games/platform/run-shim.ts`). Kids' game. Merging to `main` releases it
(GitHub workflow); `npm run release -- --pwa` does it from a PC. After adding a RundotGameAPI call,
run `node ../f12-games/tools/check-sdk.mjs .` and fill any gap in the shim.
