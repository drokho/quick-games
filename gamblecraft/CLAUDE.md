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
- **Villages:** `world/villages.ts` plans at most one village per 384-block region from the seed (flat plains,
  savanna or desert; about one every 400-600 blocks) and each chunk builds its own part (hook at the end of
  `Generator.chunk`, before `placeStructures`; trees skip village areas; a spot that `structuresNear` reports a
  structure at is skipped, so villages never overlap structures). Savanna villages are Sunwood on golden grass.
  Village chests are loot chests like the structures' (house loot kinds 8-13 in the chest meta, tables in
  structures.ts, filled by `fillLootChest`). `villagers.ts`: the folk (one creature kind per job, `brain` called by entities.ts on the
  host), their outfits, daily trades (`openTrade` in menus.ts, existing items only) and `save.villagers`.
  Dev: `__gc.game.villagers.goVillage(dx, dy, dz, 'desert'|'plains'|'savanna'|'water')`, `.debug()`.
- **Horses (`horses.ts`):** wild herds (2-5, some foals) on plains and savanna, sometimes in cherry groves (the host spawns
  them every 6 s, at most 7 wild ones near you). `HorseState` on `Mob.horse`; the `seed` picks the coat (9), the marking (6),
  the name and how many treats it takes (5-8). Taming: tap with a treat (`treatValue`: apple/wheat 1, hay 2, golden apple 4,
  any food item whose key says candy/sweet...) and the trust hearts over it fill up. Shy: running at a wild horse makes it
  flee, and hits never hurt horses (`Game.attack`/`arrowHit`/`mobDamaged` hand them to `horses.hit`). Tamed horses follow
  their owner ('' = the world's owner, else a friend's name) and are kept in `save.horses` (respawned near you from it).
  Saddle (347) and Horse Armour (348, halves fall damage) are tapped on; shears take them off. Riding: `Game.updatePlayer`
  calls `horses.ride` and returns early (then `vitals(dt, 0.6)`: hunger drains slower); `Mob.ridden` horses are skipped by
  entities.ts and posed by horses.ts. Get off: Shift / B / the touch "Get off" button (action `dismount`, sits where the
  sneak button is). Multiplayer: the mob list carries 3 more numbers (`MOB_SYNC`: seed, flags, trust), guests' taps go in
  `horse` messages ([op, id, value]), and the rider's position message adds [horse id, heading]: every game seats that
  horse under the rider's avatar (`horses.seat` from `updateOthers`). Dev: `__gc.game.horses.debugHerd(n)`, `.debug()`.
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
