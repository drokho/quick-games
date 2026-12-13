# GambleCraft

An original voxel sandbox (survival + creative) for the owner's kids, released on F12 Games only
(`npm run release -- --pwa`, or merge to `main`). Three.js 0.162 (kept for WebGL1 / old Kindle Fire
tablets), no Phaser. All blocks, items, recipes and creatures are GambleCraft's own: don't copy
Minecraft names, textures, mobs or exact recipes.

## Files (src/)

- **main.ts**: boot, title, `startWorld` (own worlds), `joinWorld` (a friend's world), `runWorld`, `quit`.
- **game.ts**: the `Game` class: player physics, mining/placing (`use`, `breakBlock`), combat, hunger,
  day/night (`DAY_LEN`), chunk streaming, other players' avatars, `persist` (skipped for guests).
- **world/**: `gen.ts` (terrain, caves, ores, trees; 16x16x80 chunks, `SEA=28`), `world.ts` (blocks,
  edits as diffs, water, falling, crops, furnaces), `mesher.ts` (faces, AO, flood-fill light).
- **blocks.ts / items.ts / recipes.ts**: the content tables. Add a block in blocks.ts and its tile in
  `textures.ts` (procedural 16 px art); add a recipe in recipes.ts.
- **render.ts** (shaders, sky), **physics.ts**, **inventory.ts**, **entities.ts** (creatures, dropped
  items), **input.ts** (keyboard/mouse, touch, gamepad), **audio.ts** (synthesized sounds), **save.ts**.
- **net.ts**: playing with friends through the F12 relay (`RundotGameAPI.realtime`, rooms of 4, a
  6-letter code). The host owns the world and sends it to joiners; guests' things are kept in the
  host's save under their name. No free text anywhere: names are preset words and talking is
  `PHRASES` only (kids' platform rules). **Worlds on your Wi-Fi:** an open world is announced to the
  relay (`room.announce`, F12-only shim call) and the title screen polls `realtime.nearbyRooms()`; the
  relay matches devices by a hashed public IP (same internet connection). Joins from that list need
  the host's ✓ (`Net.onAsk`, `letIn`/`refuse`; Y/N keys on PC), and the host ignores messages from
  anyone it hasn't let in. When the relay lacks the `nearby` action, the list and toggle just hide.
- **ui/**: `hud.ts`, `menus.ts` (bag + recipe book, chests, furnace, pause, friends, emotes),
  `title.ts` (worlds, new world, join keypad), `settingsPanel.ts`.

## Rules

- Storage only through `RundotGameAPI.appStorage` (save.ts). Worlds are `w:<id>`, edits per 8x8-chunk
  region `w:<id>:r:<rx>,<rz>`.
- Keep tablets smooth: weak devices default to render distance 3, fast leaves and 0.75 scale
  (`defaultSettings`), and the renderer drops resolution when FPS stays low. Menus are big-button DOM.
- Dev: `npx vite`; `window.__gc` holds `{game, menus}` in dev builds. Room calls go to `/api/room.php`,
  so to test multiplayer locally, route that path to https://games.f12crowd.com/api/room.php.
