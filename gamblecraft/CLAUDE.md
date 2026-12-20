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
- **blocks.ts / items.ts / recipes.ts**: the content tables. Add a block in blocks.ts and its tile in
  `textures.ts` (procedural 16 px art); add a recipe in recipes.ts.
- **render.ts** (shaders, sky), **physics.ts**, **inventory.ts**, **entities.ts** (creatures, dropped
  items), **input.ts** (keyboard/mouse, touch, gamepad), **audio.ts** (synthesized sounds), **save.ts**,
  **arrows.ts** (the bow's arrows: flight, sticking, pickup; only your own are simulated and drawn).
- **Gear (game.ts):** shears (`shear`, sheep `shorn`/`regrow` in entities.ts, sent as an 8th number in the
  host's mob list and a `shear` message from guests), the bow (`bowDraw`, `shoot`, `arrowHit`: a guest's
  arrow hits go through `net.hitMob` like melee) and the shield (in `hurtBy`: blows from the front take 25%).
- **Wardrobe and clothes:** `clothesData.ts` (plain data: the six slots `WEAR_SLOTS` hat/shirt/jacket/pants/gloves/shoes,
  `CLOTHES` (one item per design, keys `cl_*`, appended last in items.ts with `cloth: { slot, i }`), the 12 `CLOTH_COLORS`,
  Sink dye mixes, `HAIR_STYLES`/`HAIR_COLORS`/`SKIN_TONES`, item icon art). A clothing stack has `stack: 1` and its colour
  index in `d` (no `d` = the design's own colour); `iconURL(id, d)` tints the icon. Worn clothes are `inv.wear` (saved with
  the inventory, kept on death); boy/girl, skin and hair are `settings.look` (the same in every world). Clothes are
  cosmetic: armour still protects and is drawn over them. **Cotton**: wild cotton (block 64, patches in the tall grass of
  plains/savanna/forest/cherry/swamp, `wildCotton` in gen.ts) drops cotton seeds like tall grass drops wheat seeds;
  seeds grow on farmland into the cotton crop (block 63, meta 0-3 like wheat). The **Loom** (65) opens the recipe book
  on the Clothes group (recipes with `loom: true` need a Loom within 4 blocks); the **Sink** (66) dyes clothes
  (ui/wardrobe.ts `openSink`). Village chests roll `@clothes` rows (structures.ts); `FANCY_CLOTHES_ROWS` (`@fancy`) is
  for mansion bedrooms. Block ids 67-69 are still free.
- **avatar.ts**: everyone's body. `avatar(appearance | colour)` → a group of six meshes (head, body, armL/R, legL/R,
  `userData.mat`); hair, hats, skirts, capes and feet are extra boxes merged into those meshes, painted into one 256 px
  texture per look, cached by the appearance key. An appearance is 22 numbers (`appearanceOf(look, colour, wear, armor)`,
  `cleanAppearance` for ones from the network); `restyle(group, a)` re-dresses a model in place.
  `ui/wardrobe.ts myAppearance(game)` is your own look. Friends get it in the `me` message (`look`, sent again when it changes).
- **ui/wardrobe.ts**: the bag's 👗 Wardrobe tab (a small separate three.js preview that only runs while shown; boy/girl,
  skin, six slots; tap clothes to wear them), the Sink, and the hairdresser's chair (`openSalon`: 12 styles, 12 colours,
  free). Every village has a **hairdresser** (job `hairdresser`, last in `MOB_KINDS`): `world/salon.ts` `addHairdresser`
  (planning) and `furnishSalon` (a cottage with a chair facing a mirror), hooked in villages.ts; `openTrade` sends
  hairdressers to `openSalon`.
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
- Creatures, friends' avatars and your arm (entities.ts `Skin`/`Shape`, avatar.ts `avatar`) are merged
  boxes with a small procedural texture per kind and face shading baked into vertex colours.
- Dev: `npx vite`; `window.__gc` holds `{game, menus}` in dev builds. Room calls go to `/api/room.php`,
  so to test multiplayer locally, route that path to https://games.f12crowd.com/api/room.php.
