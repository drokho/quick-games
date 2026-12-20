# GambleCraft

An original voxel sandbox (survival + creative) for the owner's kids, released on F12 Games only
(`npm run release -- --pwa`, or merge to `main`). Three.js 0.162 (kept for WebGL1 / old Kindle Fire
tablets), no Phaser. All blocks, items, recipes and creatures are GambleCraft's own: don't copy
Minecraft names, textures, mobs or exact recipes.

## Files (src/)

- **main.ts**: boot, title, `startWorld` (own worlds), `joinWorld` (a friend's world), `runWorld`, `quit`.
- **game.ts**: the `Game` class: player physics, mining/placing (`use`, `breakBlock`), combat, hunger,
  day/night (`DAY_LEN`), chunk streaming, other players' avatars, `persist` (skipped for guests).
- **world/**: `gen.ts` (terrain, caves, ores, trees; 16x16x80 chunks, `SEA=28`; 11 biomes from `pick()`: the newer mesa,
  swamp, jungle, savanna and cherry grove are carved from the old plains/desert climates, `column()` gives height + biome), `world.ts` (blocks,
  edits as diffs, water, falling, crops, furnaces), `mesher.ts` (faces, AO, flood-fill light).
- **Other worlds:** `world/realms.ts` (Glimmer Realm = dim 1, Underglow = dim 2: generators and sky palettes) and
  `portal.ts` (rings, opening, travel, arrival portals). `World.dim` says which world a World is; `world.reset(dim)`
  switches. In multiplayer everyone travels on their own: messages carry the dim (none = overworld), the host
  keeps friends' other worlds as edit-only "side" worlds (net.ts) and saves them. Dev: `__gc.game.goDimension(n)`.
- **Villages and cities:** `world/villages.ts` plans at most one settlement per 288-block region from the seed
  (about one every 300 blocks; villages alone ~335 apart). One region in five is a city region,
  `isCityRegion`: `(rx + 2 rz) mod 5` = a seeded k, so cities never touch; that gives ~1 city per 4 villages
  (a city region whose land won't do stays empty; villages keep 150 from cities). Settlements stay inside their
  region, skip spots `structuresNear` reports, and each chunk builds only the pieces whose box reaches into it
  (`world/vbuild.ts drawSettlement`, hook at the end of `Generator.chunk` before `placeStructures`; trees skip
  settlement areas). Every overworld biome has a style (`world/vcommon.ts styleMats`: materials, roof kind,
  stilts `lift`, allowed slope/water; plains villages are cottages or timber-framed); paths cut slopes with steps
  and cross water on planks. Every village has a two-storey **Mansion** (4 bedrooms upstairs, each with a bed
  and a `LOOT.mansion_bedroom` chest). **Cities** (`world/city.ts`): walled, 6x6 lots on a street grid, the 4
  middle lots a plaza with a fountain; ~38 buildings (Town Hall with a `clock_face` block (id 158), Library
  Tower, Hotel, apartment blocks, towers: 4-5 storeys, switchback stairs `House.stair`/`climb`), ~95 folk, a
  name and a "Welcome to ..." toast. Loot kinds 8-14 in the chest meta (tables in structures.ts, filled by
  `fillLootChest`). `villagers.ts`: the folk (one creature kind per job, `brain` called by entities.ts on the
  host). Only folk within 44 blocks are brought out, nearest first, at most 16 (weak devices) or 20 at once
  (`Villagers.cap`); the rest are their saved spots in `save.villagers` (keys `s<rx>,<rz>`; older keys are
  dropped). Routes: stairs, door, stoop, then village paths round the well or city streets round the fountain.
  `folklooks.ts`: each folk's look number (`Folk.look`, from the seed and their home: woman or man about half
  and half in every job, hair style and colour, skin tone, dress versions) is a kit per look
  (`entities.ts LOOK_KITS`, same meshes); it goes to guests as a 9th number in the host's mob list.
  Dev: `__gc.game.villagers.goVillage(dx, dy, dz, want)` (want: a style, 'city', 'village', 'water'),
  `.nearest(want)`, `.plan()`, `.stats(x, z, regions)`, `.debug()`.
- **blocks.ts / items.ts / recipes.ts**: the content tables. Add a block in blocks.ts and its tile in
  `textures.ts` (procedural 16 px art); add a recipe in recipes.ts.
- **render.ts** (shaders, sky), **physics.ts**, **inventory.ts**, **entities.ts** (creatures, dropped
  items), **input.ts** (keyboard/mouse, touch, gamepad), **audio.ts** (synthesized sounds), **save.ts**,
  **arrows.ts** (the bow's arrows: flight, sticking, pickup; only your own are simulated and drawn).
- **Gear (game.ts):** shears (`shear`, sheep `shorn`/`regrow` in entities.ts, sent as an 8th number in the
  host's mob list and a `shear` message from guests), the bow (`bowDraw`, `shoot`, `arrowHit`: a guest's
  arrow hits go through `net.hitMob` like melee) and the shield (in `hurtBy`: blows from the front take 25%).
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
  region `w:<id>:r:<rx>,<rz>`. Realm edits use `w:<id>:d<dim>:r:<rx>,<rz>` (their region lists and chests in
  `save.realms[dim]`); `info.dim` is the world the player is in.
- Keep tablets smooth: weak devices default to render distance 3, fast leaves and 0.75 scale
  (`defaultSettings`), and the renderer drops resolution when FPS stays low. Menus are big-button DOM.
- **Rendering tiers (render.ts):** all light, fog and water reflection is worked out per corner in the
  vertex shader, so a pixel only does `colour * vMul + vAdd` (cheaper than the old per-pixel light).
  The sky is a per-corner gradient; sun, moon and stars are sprites/points. "Fancy" graphics add see-
  through leaves, wind sway and soft light patches (`WIND` define). "Shadows & glow" (`settings.effects`,
  on by default only without touch) adds a sun shadow map, per-pixel water ripples and a glow pass that
  reads the alpha channel (alpha < 1 = glows); auto-smooth turns it off first when FPS stays low.
  Mesh light bytes: sky, block, AO, then `kind * 7 + face` (face 0-5, 6 = plant card; kinds in mesher.ts).
- **Glass** (glass, window pane, tinted glass: `isGlass` in mesher.ts) goes in its own `glass` mesh per chunk,
  blended like water (`glassMat`, after water, depthWrite off, keeps the glow mark); the tile's alpha is how
  much of the glass shows. Faces between two glass blocks of the same kind aren't drawn.
- **Diamond:** the gem, ore, block, tools and armour are called Diamond on screen, but their keys still say
  `glimmer` (`glimmer`, `glimmer_ore`, `glimmer_block`, `glimmer_pick`...) so saves and multiplayer keep
  working. The portal world is still the Glimmer Realm (a ring of Blocks of Diamond + Spark Dust).
- Creatures, friends' avatars and your arm (entities.ts `Skin`/`Shape`, net.ts `avatar`) are merged
  boxes with a small procedural texture per kind and face shading baked into vertex colours.
- Dev: `npx vite`; `window.__gc` holds `{game, menus}` in dev builds. Room calls go to `/api/room.php`,
  so to test multiplayer locally, route that path to https://games.f12crowd.com/api/room.php.
