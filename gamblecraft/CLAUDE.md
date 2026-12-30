# GambleCraft

An original voxel sandbox (survival + creative) for the owner's kids, released on F12 Games only
(`npm run release -- --pwa`, or merge to `main`). Three.js 0.162 (kept for WebGL1 / old Kindle Fire
tablets), no Phaser. All blocks, items, recipes and creatures are GambleCraft's own: don't copy
Minecraft names, textures, mobs or exact recipes.

## Files (src/)

- **main.ts**: boot, title, `startWorld` (own worlds), `joinWorld` (a friend's world), `runWorld`, `quit`.
- **game.ts**: the `Game` class: player physics, mining/placing (`use`, `breakBlock`), combat, hunger,
  day/night (`DAY_LEN`), chunk streaming, other players' avatars, `persist` (skipped for guests).
- **world/**: `gen.ts` (terrain, caves, ores, trees; 16x16x80 chunks, `SEA=28`; 16 biomes (with the 4 sea ones from world/ocean.ts): 11 from `pick()` (the newer mesa,
  swamp, jungle, savanna and cherry grove are carved from the old plains/desert climates) plus the Abyss, `column()` gives height + biome;
  `BIOME_NAME` has the names on screen), `world.ts` (blocks,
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
  and a `LOOT.mansion_bedroom` chest). **Jungle villages are tree-house villages** (`Mats.tree`): every house (Mansion, salon and
  workshops too) is planned at one deck level, `v.y + lift` (9; 5-13 over its own ground: tree houses take spots within 4
  of the centre's height), and `treeify` (villages.ts) adds a `House.tree` (vcommon.ts `TreeHouse`): a railed deck in
  front (local u -2..w+1, v -3..0), a ladder at (mid, -4) on a log post under a gap in the front rail, the porch on the
  ground at the ladder's foot, one 2x2 jungle-log trunk behind the back wall (two for the Mansion) with a leafy crown and
  vines, torches on the deck's corner posts. `bridges` joins each tree house to the next one round the village with a
  level plank bridge (`Village.bridges`: cells and fence rails, only where it's short, clear of every house/deck/trunk
  (`TreeHouse.core`) and 3+ over the ground). vbuild.ts `treeParts` / `drawBridges` build them; farms, paths, lamps and
  the totem stay on the ground. Jungle cities are unchanged. Fences now join in collision too (physics.ts
  `blockBoxes`, like panes), so a rail can't be slipped through. **Cities** (`world/city.ts`): walled, 6x6 lots on a street grid, the 4
  middle lots a plaza with a fountain; ~38 buildings (Town Hall with a `clock_face` block (id 158), Library
  Tower, Hotel, apartment blocks, towers: 4-5 storeys, switchback stairs `House.stair`/`climb`), ~95 folk, a
  name and a "Welcome to ..." toast. Loot kinds 8-14 in the chest meta (tables in structures.ts, filled by
  `fillLootChest`; every house table has the everyday `CLOTHES_ROWS`, the Mansion bedroom table `FANCY_CLOTHES_ROWS`;
  `lootKeyProblems()` lists any table key that isn't an item, and dev builds warn about them at start). `villagers.ts`: the folk (one creature kind per job, `brain` called by entities.ts on the
  host; `FOLK` is exported for castle.ts, whose conquered towns get random looks). Every village and city has one
  **hairdresser** (`world/salon.ts addHairdresser`, called last when planning): a village's lives in a cottage made into a
  salon (`furnishSalon`: chair + mirror), a city's in a shop whose ground floor is a salon (`furnishCitySalon`: two chairs,
  two mirrors); `House.salon`, and its `work`/`face` are behind the first chair. Only folk within 44 blocks are brought out, nearest first, at most 16 (weak devices) or 20 at once
  (`Villagers.cap`); the rest are their saved spots in `save.villagers` (keys `s<rx>,<rz>`; older keys are
  dropped). Routes: stairs, door, stoop, then village paths round the well or city streets round the fountain.
  **Ladders:** a waypoint (`Pt`) can carry a height and a ladder flag; tree houses' ways down are `TreeHouse.out`
  (front deck, rail gap, ladder top, ladder foot), and tree house to tree house goes over a bridge (`bridgeWay`); folk
  up on a deck or bridge start from there (`aloft`). On a ladder waypoint `Villagers.climb` walks into the ladder's cell,
  faces its wall and sets `Mob.climbY`; entities.ts moves any `Mob.climbs` creature (the folk) inside a ladder toward
  climbY at `CLIMB` (2) blocks/s, holds on when it has none, hops off the top onto the ledge, and sets `Mob.climbing`
  (arms up, hand over hand, in `folkAnim`). Folk never step off a drop of 4+ blocks (`dropAhead`); unstick handles the rest.
  `folklooks.ts`: each folk's look number (`Folk.look`, from the seed and their home: woman or man about half
  and half in every job, hair style and colour, skin tone, dress versions) is a kit per look
  (`entities.ts LOOK_KITS`, same meshes); it goes to guests as the 14th number (index 13) in the host's mob list (see **Mob list** below).
  Faces: `faceStyle` in `folklooks.ts` picks the face painter (0 = the old face, 1-5 early tries, 6-8 the kids'-skin look:
  hair over the top half, low lash-and-iris eyes, no mouth). The default is **7** (fine 16px), chosen by the user's kids.
  Dev: `__gc.setFaceStyle(n)` repaints the folk who are out.
  Dev: `__gc.game.villagers.goVillage(dx, dy, dz, want)` (want: a style, 'city', 'village', 'water'),
  `.nearest(want)`, `.plan()`, `.stats(x, z, regions)`, `.debug()`.
- **The Abyss (`world/abyss.ts`) and floating villages (`world/floatvillage.ts`):** biome `'abyss'` ("The Abyss"), a round hole
  72-146 across cut into whatever biome is there: at most one per 288-block settlement region (the villages' grid), about one
  region in 15 (`CHANCE` 0.18, never a city region, on land, not mountains; a few spots tried), centred so the hole, its rim and
  the bridges stay inside the region (`regionAbyss`, cached; `abyssAt`/`abyssNear`/`isAbyss`). Hooks in gen.ts: `column()` calls
  `abyssColumn` last (the land within 22 of the edge is raised to the rim height `lip` 42-54 and keeps its own biome; inside, sheer
  stepped walls drop ~6.5 a block to a floor at y 1-3, `colH` unclamped), `biome()` asks `isAbyss` first, `chunk()` uses
  `abyssGround` (striped stone/slate/ashstone/chalkstone walls, grassy top ledges), `abyssOre` (about three times the ore, lots of
  glowing Sparkstone), `abyssPlants` (Crystal Clusters and glowshrooms on ledges) and `abyssChunk` (vines and Glow Vines down
  the walls, the loose islets: a tree, a `LOOT.ruins` chest or crystals). The pool is water up to `ABYSS_WATER` (10), 7-9 deep:
  landing in water already cancels fall damage (game.ts resets `fallStart` in water). No new blocks (glow_vine, crystal_cluster,
  glowshroom are reused). structures.ts `siteIn` and castles.ts `findAt` drop sites near an abyss (`abyssNear`; bunkers 48 out).
  A toast "You found The Abyss!" the first time you come near one each session (`abyssNotice`, from game.ts). **Floating
  village:** villages.ts `plan()` asks `planFloating` first (undefined = no abyss here; null = too small, r < 40, or nothing fit).
  It's an ordinary `Village` with style `'abyss'` (vcommon.ts: pine and mossy stone, slate gable roofs, cyan glass, lanterns),
  18 under the rim: a round middle island (r 7) with a slate lantern pillar (the "well"), one or two long rim bridges (stepped,
  climbing to the land, lamp posts, ropes of vines under them), and an island per house/farm (core = footprint + porch + 2, a
  ragged edge, a fence round it except at bridges, an underside tapering to a point with roots and Glow Vines) joined to the
  middle by a 3-wide plank bridge with fence rails, straight from its porch (ramped with steps when the island sits a block or two
  higher or lower). The Mansion, a farm and a cottage (the salon) go first; houses spread round, then anywhere there's room.
  Islands and bridges are kept in a WeakMap beside the plan (`floatPlan(v)` in dev); `drawFloatingVillage` (from `villageChunk`)
  builds islands, bridges, then the houses and farms through vbuild.ts `drawPlaces` (the island tops as the ground).
  Folk (villagers.ts hooks): outdoor routes go `hubLeg` (in along their bridge, round the pillar, out along the other), they stop
  at any edge with no ground within 2 below (`floatEdge`), and one who falls anyway (a push) is put back home (`fellOff`); their
  unstick search starts from the village height, not the pool floor. Dev: `__gc.game.villagers.goVillage(0, 20, 0, 'abyss')`;
  in the console `(await import('/src/world/abyss.ts')).nearestAbyss(__gc.game.world.gen, x, z)`, `abyssStats(gen, n)`.
- **Candy house + Good Witch:** `world/candyhouse.ts` is one more structure kind (`addStructureKind` in structures.ts puts it
  last, so it keeps clear of the rest; cherry grove only, region 224, about 300-450 blocks of grove per house). Its blocks
  are ids 243-253 (`candy_*`; sugar glass is pink tinted glass); breaking one sometimes drops a candy (`candyCrumb`). The
  candy chest is marked by chest meta bits 4|8 with no loot kind and filled by `fillCandyChest` (next to `fillLootChest`
  in game.ts). `witch.ts`: the 'witch' creature (appended to MOB_KINDS at load; never hurt, like folk), her brain (pot,
  shelves, garden; indoors at night), her swap menu (`witchTrade`, opened by menus.ts `openWitch`) and daily stock
  (`save.witch`). `boosts.ts`: the potion boosts (speed, gills, jump, feather, hearty golden hearts, tough, star, and a
  chocolate sugar rush): timers in `game.boosts`, saved as `PlayerSave.boosts`, cleared on fainting, HUD badges under the
  hearts. Potions are drunk by holding them like food (`drink` in game.ts). Dev: `__gc.game.witches.goCandy()`,
  `.debug()`, `.survey()`, `__gc.game.findStructure('candy')`.
- **Castles:** `world/castles.ts` plans at most one castle per 544-block region on flat plains (about one
  per 1200-1600 blocks of plains), clear of villages (`villageAt`) and structures (`structuresNear`). The
  layout (a 77 x 77 curtain wall with towers, gatehouse, moat and drawbridge, a town of 9 houses, market,
  well, smithy, stable, Lantern Hall and gardens, and a 4-floor keep with the great hall and treasure room) is
  worked out once per castle into per-chunk block lists (`castlePlan`), copied in by `castleChunk` (hook after
  `placeStructures`), which also flattens the ground, digs the moat and slopes back to the land. The plan
  also gives raider posts, banner blocks, the claim banner, the gate and the keep's chests in world coords.
  `castle.ts` (`game.castles`): the Grimwood Raiders (footman, archer, captain: `RaiderKind`, looks in
  `KITS`, minds through `Mob.brain` with `keep` so entities.ts doesn't drop them), only within 48 blocks of a
  player and at most 16 out; their arrows (`addBolt`, only whole blocks stop them; they hurt guests through
  `net.hurtOther`, guests just draw them from a `castle` message). Beat the Captain, then tap the great
  banner behind the throne (`tap`): `conquer` turns every banner your colour, opens the gate, unlocks the
  treasure chests (`locked`, `fillChest`, own loot tables) and brings village folk (plain wanderers, the
  villagers.ts kinds). `save.castles[key]` = `{ name, dead: [post indexes], by, color }`; it's in the world
  head for guests, and `castle` messages carry arrows, a guest's claim (the host decides), the Captain's
  fall and the win. Peaceful: empty castles. Dev: `__gc.game.castles.go('gate'|'moat'|'town'|'hall'|'roof'|'sky')`,
  `__gc.game.findCastle()`.
- **Structures:** `world/structures.ts` (pyramids, jungle ruins, mesa mineshafts, ruined portals, old bunkers; shrines
  and mushroom huts in the realms): one per region of each kind's own grid, built chunk by chunk from the seed.
  **Old bunkers** (one per 704-block region, on hill/mountain ground near y 53): a shack whose hatch lies on the floor
  over a 1x1 brick shaft with a 50-block ladder (a lamp nook every 16) down to a 79x79 maze on two floors (y 3 and 8;
  hall with stairs to a balcony, two ladder wells, a hay-pit hatch) with 14 rooms; the vault is behind two library
  shelves under a gold block. The plan is a cached volume (`bunkerPlan`, 3 kept) copied per chunk after the caves.
  Its chests use loot kind 15 with the table in meta bits 2-3 (storage, pantry, gear, vault = tables 16-19).
  `structuresNear` reports a bunker by its shack only (r 8), so villages may sit over its deep maze.
  Dev: `__gc.game.findStructure('bunker')` (rooms, ladder length, chests).
- **Horses (`horses.ts`):** wild herds (2-5, some foals) on plains and savanna, sometimes in cherry groves (the host spawns
  them every 6 s, at most 7 wild ones near you). `HorseState` on `Mob.horse`; the `seed` picks the coat (9), the marking (6),
  the name and how many treats it takes (5-8). Taming: tap with a treat (`treatValue`: apple/wheat 1, hay 2, golden apple 4,
  any food item whose key says candy/sweet...) and the trust hearts over it fill up. Shy: running at a wild horse makes it
  flee, and hits never hurt horses (`Game.attack`/`arrowHit`/`mobDamaged` hand them to `horses.hit`). Tamed horses follow
  their owner ('' = the world's owner, else a friend's owner key: see **Player keys** under net.ts) and are kept in `save.horses` (respawned near you from it).
  Saddle (item 428) and Horse Armour (429, halves fall damage) are tapped on; shears take them off. Riding: `Game.updatePlayer`
  calls `horses.ride` and returns early (then `vitals(dt, 0.6)`: hunger drains slower); `Mob.ridden` horses are skipped by
  entities.ts and posed by horses.ts. Get off: Shift / B / the touch "Get off" button (action `dismount`, sits where the
  sneak button is). Multiplayer: the mob list carries 3 more numbers at indexes 10-12, after farming's baby and love (`MOB_SYNC`: seed, flags, trust), guests' taps go in
  `horse` messages ([op, id, value]), and the rider's position message adds [horse id, heading]: every game seats that
  horse under the rider's avatar (`horses.seat` from `updateOthers`). Dev: `__gc.game.horses.debugHerd(n)`, `.debug()`.
- **Pets (`pets.ts`):** GambleCraft's own puppy **Pupkin** (kind `'dog'`), kitten **Whiskit** (`'cat'`) and little bird
  **Peeplet** (`'bird'`): `MOB_KINDS` indexes 20-22, appended after `hairdresser`; `PetState` on `Mob.pet`, the `seed` picks
  the coat (6 per kind, `COATS`) and how many feeds it takes (2-4). Wild ones: the host tries every 7 s (40% skip, at most 4
  wild near you), dogs in forest/birch/snowy, cats on plains and in villages (`villageAt`), birds in jungle/cherry; wild
  ones despawn like other creatures. Taming: tap with its food (`DOG_FOOD` raw meat / bone / cooked meat, `CAT_FOOD` raw
  drumstick until the ocean adds `raw_fish` (it switches by itself if `I.raw_fish` exists), `BIRD_FOOD` seeds); each feed
  fills a trust heart (label over it), a grey puff until it's yours, then hearts (`farming.burst`, now public), a random
  collar colour and name, and the **name picker** (`.petnames`: 4 preset names from `PET_NAMES` + 🎲, no free text;
  sneak-tap your pet to reopen it). Tapping with a dye recolours the collar (red/yellow/blue/white/black). Empty-hand tap
  toggles sit / follow. Tamed pets follow their owner ('' = the world's owner, else a friend's owner key, like horses), hop
  next to them past 20 blocks (`hopTo`) and come through portals with you (`travel`, from portal.ts: their save record gets
  `d` = the new dim and `p` null = "arrive by the owner"). Players never hurt pets (`attack`/`arrowHit`/`mobDamaged` hand
  them to `pets.hit`; a wild one runs off), and pets never faint (hp stays >= 1). **Dogs** go for hostile creatures near
  their owner or that hit them (`attacked`, wired into game.ts's onAttack callback; `nearFoe`, `bite` 4 dmg, kills go
  through `mobDamaged` at the end of the frame); a fighting dog is a target (`targets()`, ids `pet:<mobId>`) so the monster
  fights back; under 30% hp it runs back to you (`scared`). **Cats** purr and sometimes (70%, once per in-game day) drop a
  present by you in the morning (`second`; host's own cats only). **Birds** fly to your right shoulder (`birdFly`: mode 0
  ground, 1 flying, 2 shoulder; `Mob.ridden` while flying/perched so entities.ts leaves it alone), flap above you while you
  fall, hop down while you sneak, and are hidden on your own shoulder in first person. Feeding a tamed pet heals it, then
  (full health) puts it in love 30 s: two of a kind meet and a baby is born (tamed, same owner, a parent's coat, grows up in
  10 min, 5 min cooldown; pets.ts has its own breeding, not farming's). Animations in `petAnim` (`EXTRA_ANIM`): idle, walk,
  sit (back legs folded), happy (`joy`: hop, fast wag, tongue out), bird flapping. Looks: fur, faces and eyes are painted on a
  master canvas 8x the texture size and shrunk by halves with smoothing (`master`); the collar is its own white mesh tinted
  by its material colour (`m.mats[1]`), with a gold tag in the kit. Sounds in code (`petSfx`: bark, yip, whimper, pant, meow,
  purr, chirp, song, flap) and `IDLE_CALLS`. Saves: `save.pets` (`PetSave`: kind, seed, where, dim, owner, name index,
  collar, sit, baby, cooldown, hp, gift day), recorded each second; sitting pets are dropped past 72 and come back within 56,
  following pets are `keep`. Multiplayer: the row stays 15 numbers; pet state is the kind's `MOB_SYNC` at 10-12
  (`[seed, flags 1 tamed|2 sit|4 baby|8 love|16 happy|32 shoulder|64 flying, collar | name << 4 | trust << 11]`), owners and
  guests' taps go in `pet` messages (`[op, id, value]`: 1 food, 2 sit, 3 name, 4 dye to the host; 5 yours now to a guest;
  6 owners list to everyone: `[mob id, owner's name on screen, owner's player id if here]`, never the key; guests know
  their own by the player id, or by name from older hosts), and every game draws a shoulder bird on its owner's shoulder itself. Item: **Bone** (item 467,
  after the clothes; Mudlumps drop 0-2). Dev: `__gc.game.pets.debugSpawn(kind, n, coat)`, `.debug()`.
- **The sea (`world/ocean.ts`, `sea.ts`, `fishing.ts`, `boats.ts`, art in `oceanArt.ts`):** oceans come from one slow noise of
  their own (`oceanWeight`, seed + 4242, scale 900, `COAST` 0.3; none within ~200 of 0,0 so spawn stays on land): `column()`
  sinks the land to a floor 20-27 down (`oceanHeight`, before the abyss) and `oceanBiome` names it: `'warm_ocean'` (Coral Sea:
  reefs of coral blocks 161-164 with sea fans 165-168, which glow a little), `'ocean'` (Deep Blue Sea: kelp forests), `'cold_ocean'`
  (Frosty Sea: ice floes) and `'beach'` (Sandy Beach) where the floor meets the water line. Floors are sand/gravel/clay with sea
  grass (160) and kelp (159); `oceanPlants` in the surface pass, `oceanChunk` adds the odd shipwreck (one per 160-block cell, a
  `LOOT.ruins` chest; dev `nearestWreck(gen, x, z)`). **Wet plants** (`BlockDef.wet`, `isWet`, `isWaterish` in blocks.ts) stand in
  water: the mesher draws water round them and no water face against them, game.ts/entities.ts count them as water, and
  `World.set(…, 0)` on one leaves water. Creatures (`sea.ts`, MOB_KINDS 23-29 (after the pets' 20-22): Silverfin `fish`, Rosefin `salmon`, Reef Darter
  `reef_fish` (32 looks = colour * 4 + pattern, LOOK_KITS), Puffball `puffer`, Bubblefin `dolphin`, Sandshell Turtle `turtle`,
  Inkpuff `squid`) move themselves through `Mob.own` (entities.ts calls it instead of walking them; `brain` is a stub so they
  don't count as farm animals): schools, fleeing, flopping on land (gone after 45 s), puffing, ink clouds, a Bubblefin within 6
  makes you swim 2.1x (`sea.swimBoost`); Bubblefins and turtles are never hurt (`sea.hit`/`gentle`). The host spawns them every
  1.5 s by biome and depth (at most ~15 fish, 3 squid, 2 dolphins, 2-3 turtles) and drops them past 80 blocks; never saved. Their
  mob row's index 10 is flags (1 flopping, 2 puffed, 4 inking). **Fishing rod** (471): tap to cast (a float on a line), a bite dips
  and splashes after 5-17 s, tap within 1.4 s; fish, junk or treasure fly to you as a drop (all local). Raw Fish 468 (it tames a Whiskit),
  Cooked Fish 469 (furnace), Reef Darter item 470; the Fisher trades fish. **Boats** (472-477, one per wood in `BOAT_WOODS`, five
  planks): MOB_KINDS 30 `'boat'`, the wood is its look (index 13), moved by `Mob.own`; tap water to put one down, tap it to get in,
  row with the horse's controls (camera-relative), Get off / Shift climbs out, 3 hits make it an item. `save.boats`
  (`BoatSave`, `r: 1` = you were in it: you're seated again on load); riders send [boat id, heading] like horses (`boats.seat`),
  guests' puts/breaks are `boat` messages. Dev: `__gc.game.sea.debug()`, `.debugSpawn(kind, n)`, `__gc.game.boats.debug()`.
- **Rails and carts (`rails.ts`, `carts.ts`):** blocks 169 Rail Track (`rail`), 170 Zoom Track (`boost_rail`, speeds carts to
  16 b/s), 171 Stop Track (`brake_rail`, stops and holds them); tapping Zoom/Stop with an empty hand swaps one for the
  other (`Carts.tapBlock`; no Redstone). Shape `'rail'`, not solid; picking uses thin plates (`railPickBoxes`, physics.ts
  `blockBoxes`). **Meta = `mount | shape << 3`**: mount (0-5, mesher face order) is the direction to the block it's fixed to
  (3 floor, 2 ceiling, others walls); shape 0-21 is counted round `PERP[mount]`: 0-1 straights, 2-5 flat curves, 6-9 slopes
  (floor only), 10-13 inner corners (floor->wall, wall->ceiling... the corners of a loop; they need the second block too),
  14-21 twists (a quarter barrel roll onto the next face). Each end has a port (`portOf`: R = 0.5 - 1/16 in from its face);
  pieces join where ports meet (`neighbour`: straight on, a slope's step, or over a block's edge, a sharp bend). `buildPath`
  turns a piece into a short polyline with normals (cached by cell in `pathAt`). Placing (`placeRail` from game.ts
  `placeMeta`): the mount is the face you tap (`mountFor`), the shape the one joining the most neighbours (ties: straight,
  the way you look), and neighbours with a free end are turned toward it (a floor rail under a new wall rail becomes an
  inner corner, a flat end under a rail one higher becomes a slope). Rails whose block goes fall off (`railsLosingSupport`,
  from a `World.onEdit` listener). The mesher draws them (`drawRail`): a cut-out sleeper strip plus two raised rails along
  the path; tiles `rail`, `rail_boost`, `rail_brake` (painted by `paintRailTile`, registered last in textures.ts).
  **Carts** (items 478 Cart, 479 Chest Cart, 480 Puffer Engine; `KINDS` 0-2) are not mobs: `Carts` keeps `trains` (cars front
  to back + one speed). Physics in fixed 1/120 s steps (max 12 a frame): gravity along the track (G 20, averaged over the
  cars), rolling drag, Zoom/Stop, engines; the first car is moved along the track (`advance`) and the rest are placed
  `GAP` (1.3) behind each other along it (`lineUp`), so trains follow loops. Track end: a bump back. Upside down
  (normal.y < -0.25) slower than `GRIP` (4 b/s): the train `derail`s, each car flies as a `Body` (physics.ts `move`), turns
  upright and gets back on any floor rail it lands on; slow on a wall it just rolls back. End cars that touch along the
  track couple (`couple`/`merge`, momentum kept, `flip` = a car facing against its train); shears tap = unhook behind it.
  Tap = ride / fuel an engine with coal or charcoal (90 s each, a block of coal 810 s) / open a chest cart (host only);
  hold = a shove, 4 quick hits break it into its item. Walking into a cart pushes it. Riding: `Game.updatePlayer` calls
  `carts.ride` (controls: engine throttle on forward/back, -0.4..1 of 13 b/s, jump stops; a plain cart gets a little push,
  3 b/s² up to 4 b/s) and returns early. Forward/back are **the way you look along the track** (`lookSign`: your look,
  built like the camera's, dotted with the car's `fwd`; nearly across it keeps the last sign), so `c.push` (+1 = toward
  the car's front) and the throttle are resolved on the rider's side and guests send the result in `'thr'`. Pushing (or
  driving) for 1.2 s without moving 0.3 shows "Look the other way along the track and push!" once a ride. A pushed train
  gets off Stop Track at up to 2.5 b/s (the brake doesn't hold or slow it then). Tapping a cart: `Game.target` compares
  the cart with the block's real shape (`Hit.bd`), so the rail under a cart doesn't hide it; `seatRider` puts your body on the seat (the engine's is in the cab), Get off / Shift / B = `dismount`
  (hud `riding` class). Camera (`Carts.camera` from `updateCamera`): eye on the seat, all 3 views; `settings.coasterCam`
  'roll' (default) turns with the cart (smoothed, `camQ`; your yaw is then relative to the cart) or 'level' keeps it
  upright (Settings > Coaster camera). Your third-person body and friends' avatars sit in the cart (`seatSelf`,
  `seatOther` from `updateOthers`). Engine smoke puffs are pooled sprites. Saves: `save.carts.t` = trains `{ v, d?, c: [{ k,
  c: cell, s, dir, f?, fu?, th?, it?, r? (you were riding), free? }] }`; other worlds' trains are parked until you go back.
  Multiplayer: the host simulates; `'cart'` messages: host -> all `['s', dim, rows]` every 0.1 s (row: id, kind, x, y, z,
  quaternion, velocity, rider player id, fuel, throttle, speed; guests ease toward it, ahead by its velocity); guests ->
  host `['in'|'out'|'thr'|'hit'|'fuel'|'cut', id, ...]` and `['place', kind, x, y, z, dir]`; a cart a guest breaks comes
  back as `['drop', items, x, y, z]`. Net adds `myId`. Recipes (Useful): 8 track (iron, sticks), 6 Zoom (gold, spark dust),
  4 Stop (iron, cobble), Cart, Chest Cart, Puffer Engine; creative tab **Rides**, with a **🎢 Build a coaster here** button
  (creative, host or single player; hidden for guests) -> menus.ts `coasterConfirm`: `Carts.checkHere` (a dry run,
  `buildCoaster(..., dry)`) counts what it would knock down; blocks someone built (anything not in `NATURAL`: terrain,
  ores, trees, plants, snow, water) open a "The coaster needs room!" panel (Build it / Cancel; no undo), natural ones
  are cleared without asking -> `Carts.buildHere` -> `buildCoaster(X, Z, rot, Y?)`: the test
  coaster (99 joined cells: a hilltop station with a Cart waiting, a ladder up its back and oak steps down beside the drop,
  Zoom runway, a vertical loop, a corkscrew loop, Stop Track, an iron buffer) plus a 13-cell siding with a Puffer Engine and
  2 Carts. `coasterSpot()` puts its start 6 ahead, turned to the nearest of 4 ways you look (`FWD4`; the ride lies to the
  right). It lays the local plan through `turn()` (local dirs/mounts -> world) and picks each meta by matching `railEnds`,
  clears a box (local x -3..66, z -2..6, 14 high; plus sand/gravel above, and tree blocks on the way to the ladder),
  puts stone under the track filled down to the ground (`fillDown`, max 40), and gives up with a toast for chests,
  furnaces, stoves, beds, storage furniture, unbreakable blocks, >40 water cells, a friend or a cart in the box. Every
  block goes through `World.set` (so saved and sent to friends like any edit; `net.flush()` every 800). Dev:
  `__gc.game.carts.demo(at?, rot?)` builds it beside you and returns its spots; `.walkTrack(x, y, z)` counts joined
  cells and loose ends; `.spawn(kind, x, y, z, dir)`, `.board(id)`, `.setSpeed(id, v)`, `.frozen`, `.debug()`.
- **blocks.ts / items.ts / recipes.ts**: the content tables. Add a block in blocks.ts and its tile in
  `textures.ts` (procedural art, see **Block textures** below); add a recipe in recipes.ts.
- **render.ts** (shaders, sky), **physics.ts**, **inventory.ts**, **entities.ts** (creatures, dropped
  items), **input.ts** (keyboard/mouse, touch, gamepad), **audio.ts** (synthesized sounds), **save.ts**,
  **arrows.ts** (the bow's arrows: flight, sticking, pickup; only your own are simulated and drawn).
- **Gear (game.ts):** shears (`shear`, sheep `shorn`/`regrow` in entities.ts, sent as an 8th number in the
  host's mob list and a `shear` message from guests), the bow (`bowDraw`, `shoot`, `arrowHit`: a guest's
  arrow hits go through `net.hitMob` like melee) and the shield (in `hurtBy`: blows from the front take 25%).
- **Home (furniture, paint, wallpaper):** blocks 76-79 and 92-99 (table, chair, cupboard, night stand, couch, fridge,
  stove, lit stove, desk, curtain, painted wall, wallpaper). Furniture shapes are a few boxes each (`furniture()` in
  mesher.ts, drawn facing +z and turned by meta & 3 with `rotBox`/`rotFace` from blocks.ts; the same boxes in
  `boxesOf` and `drawShapeIcon`). Tables join (legs only at outer corners), couches and open curtains join side by side.
  Colour lives in meta (couch `(meta >> 2) & 15`, curtain `meta >> 4` with `& 4` = open, painted wall `meta`,
  wallpaper `meta & 15` + pattern `meta >> 4`); `metaTiles`/`VARIES` in textures.ts pick their tiles. Each colour has
  its own item (`couch_<c>`, `curtain_<c>`, `painted_wall_<c>`) that places the block with `placeMeta`;
  `itemOfBlock` maps a block back to its item (drops, pick block). Cupboard and fridge are two tall (meta & 8 = top),
  like doors; `STORAGE` (blocks.ts) gives their slots, kept as ordinary `chest` entities at the bottom half (synced
  and saved like chests; `openChest(key, e, id)` titles them, the fridge's screen is light blue). The stove is a
  furnace entity with `stove: true` (`cookOf`/`cookTime` in recipes.ts: food only, twice as fast) and swaps to
  `stove_lit` while cooking (`furnaceLook`). Sitting (`Game.seat`, `sitOn`, `standUp`): the body is pinned at the
  seat and the eye drops to 1.05; jump or move stands you up. Paint buckets (`paint_<c>`, `uses` worn like a tool,
  an empty bucket when done) and wallpaper rolls (`wallpaper_<c>`) work on `PAINTABLE` walls (game.ts `decorate`) and
  change **only the side you tap** (`hit.face`); the block itself (id, meta, drops) stays. A roll on a side papered in
  its own colour cycles that side's pattern (`WALLPAPER`) for free; paint over paper (or the other way) replaces that
  side's decoration. **Per-face decorations** (world.ts `DECO`): kept in `World.edits` beside the block edits under
  `d:<cx>,<cz>`, a Map of cell index * 8 + face (0-5 = mesher order +x -x +y -y +z -z) -> `decoValue` (kind 1 paint /
  2 wallpaper << 8 | pattern << 4 | colour); `getDeco`/`setDeco`. Because they ride in `edits`, saving (same region
  record, packed by `packChunk`/`unpackChunk`: 3-byte key + 2-byte value), sending the world to friends and the host's
  side worlds carry them as they are; old saves simply have none. Any change of block id at a cell (`set`, `applyEdit`)
  clears all six sides; placing a block against a decorated side just hides it. The mesher looks the chunk's map up
  once and swaps the face's tile for `paint_<c>` / `wp_<p>_<c>` (same light and AO). Multiplayer: a `deco` message
  `[x, y, z, face, value, dim]` (pending edits are flushed first); older games ignore it. Whole painted-wall /
  wallpaper blocks (98/99, crafted `painted_wall_<c>`, old saves) still draw from their meta; painting one gives
  that side its own decoration. The atlas has room for 32x32 tiles.
- **Camera views (game.ts `updateCamera`):** `settings.view` 0 first person, 1 over the shoulder, 2 front view (camera
  looking at you); cycled by the 📷 touch button (hud.ts, beside pause), V / F5, or the right stick click (`cycleView`).
  The third-person camera is pulled in by solid blocks (`camRoom`: a grid ray from the eyes plus a small box check).
  Your own body is `avatar(myAppearance(game))` (your wardrobe look) built in `selfModel()`, re-dressed with `restyle`
  when the look changes, and animated in `updateSelf` (on horseback `horses.seatSelf` sits it astride); it's local only (never sent) and hidden in first person, where `renderer.hand` shows instead.
  Over the shoulder, `rayFrom` casts through the crosshair from the point on that ray nearest your eyes and `target`
  drops hits farther than `reach` from your eyes, so you aim at the crosshair but reach no farther than in first person.
  The front view turns off mining, placing and the crosshair (the HUD shows how to go back).
- **Farming (farming.ts):** crops on farmland keep their stage in meta 0-3: wheat (110), carrots (17), potatoes (18),
  pumpkin / melon stems (19 / 45: meta & 7 stage, & 8 a fruit is attached toward `DIR4[(meta >> 4) & 3]`; a grown
  stem puts a pumpkin or melon on empty grass, dirt or farmland beside it). Also sugar cane (46, up to 3 tall next to
  water), berry bushes (47, meta 3 ripe: tap to pick, they slow you) and cake (48, meta = slices eaten, tap to eat).
  Farmland meta 1 = wet (water within 4 blocks, or rain on it; `WET_FARMLAND` tiles): crops there grow twice as fast;
  bare dry farmland goes back to dirt. Everything grows only through world.ts's crop tick (`growing` set ->
  `farmTick`; `farmScan` adds wild cane and bushes when a chunk loads, `unload` drops a chunk's entries), so water is
  looked for only when a crop ticks. Dev: `__gc.game.world.boost = 50` speeds all growing up. Wild carrot/potato
  patches, cane and bushes come from `farmGen` (gen.ts, before trees). Block drops `'farm'` -> `farmDrops`; planting
  goes through `plantWhat` (game.ts `use`, before the food hint).
  **Animals:** `Mob.farm` (`FarmState`): feed two of a kind their food (cows/sheep wheat, pigs carrots/potatoes,
  chickens seeds) -> 30 s in love, they meet, a baby after 3 s (hearts), 5 min cooldown; babies are small with a big
  head, follow a parent and grow up in 10 min. Animals follow you while you hold their food (`Entities.steer`). Hens lay
  an egg every 5-10 min. Breeding stops with a puff at 30 animals within 16 blocks or 60 about. Fed and born animals
  are `keep`: they don't despawn; farming.ts puts them away past 60 blocks (or through a portal) and back within 48,
  saved as `save.farm.a`. Multiplayer: the host's mobs list adds baby and in-love as the 9th and 10th numbers; guests
  send `feed` [mobId, item].
- **Wardrobe and clothes:** `clothesData.ts` (plain data: the six slots `WEAR_SLOTS` hat/shirt/jacket/pants/gloves/shoes,
  `CLOTHES` (one item per design, keys `cl_*`, appended last in items.ts with `cloth: { slot, i }`), the 12 `CLOTH_COLORS`,
  Sink dye mixes, `HAIR_STYLES`/`HAIR_COLORS`/`SKIN_TONES`, item icon art). A clothing stack has `stack: 1` and its colour
  index in `d` (no `d` = the design's own colour); `iconURL(id, d)` tints the icon. Worn clothes are `inv.wear` (saved with
  the inventory, kept on death); boy/girl, skin and hair are `settings.look` (the same in every world). Clothes are
  cosmetic: armour still protects and is drawn over them. **Cotton**: wild cotton (block 64, patches in the tall grass of
  plains/savanna/forest/cherry/swamp, `wildCotton` in gen.ts) drops cotton seeds like tall grass drops wheat seeds;
  seeds grow on farmland into the cotton crop (block 63, meta 0-3 like wheat). The **Loom** (65) opens the recipe book
  on the Clothes group (recipes with `loom: true` need a Loom within 4 blocks); the **Sink** (66) dyes clothes
  (ui/wardrobe.ts `openSink`). Village and city house chests roll `@clothes` rows (structures.ts); the Mansion bedroom
  table (`LOOT.mansion_bedroom`, also a hotel's top floor) adds `FANCY_CLOTHES_ROWS` (`@fancy`). Block ids 67-69 are still free. Items: cotton seeds 430,
  cotton 431, clothes 432-466 (after the horses' 428-429).
- **avatar.ts**: everyone's body. `avatar(appearance | colour)` → a group of six meshes (head, body, armL/R, legL/R,
  `userData.mat`); hair, hats, skirts, capes and feet are extra boxes merged into those meshes, painted into one 256 px
  texture per look, cached by the appearance key. An appearance is 22 numbers (`appearanceOf(look, colour, wear, armor)`,
  `cleanAppearance` for ones from the network); `restyle(group, a)` re-dresses a model in place.
  `ui/wardrobe.ts myAppearance(game)` is your own look. Friends get it in the `me` message (`look`, sent again when it changes).
- **ui/wardrobe.ts**: the bag's 👗 Wardrobe tab (a small separate three.js preview that only runs while shown; boy/girl,
  skin, six slots; tap clothes to wear them; `wardrobeTop` is the half shared with creative). In creative the
  panel's last chip is 👗 Wardrobe (menus.ts `openCreative`, `.cwd` hides the block grid and hotbar) and
  `creativeCloset` lists every design in the colour picked on its colour row (✨ = own colours) plus all armour,
  free: tapping puts it straight into `inv.wear` / `inv.armor`, tapping it again or its slot clears it (nothing goes
  to the bag), so it saves and shows to friends like survival's. The Sink, and the hairdresser's chair (`openSalon`: 12 styles, 12 colours,
  free). Every village and city has a **hairdresser** (job `hairdresser`, `MOB_KINDS` index 19, after `horse`; a woman
  or a man like the other folk; conquered castle towns get one too, as castle.ts spawns every `FOLK` kind): `world/salon.ts`
  `addHairdresser` (planning, called from villages.ts and city.ts) and `furnishSalon` / `furnishCitySalon` (called from
  vbuild.ts); `openTrade` sends hairdressers to `openSalon`.
- **Mob list (host -> guests, entities.ts `mobList` / `mobRow`, read by `applyMobs`):** every row is 15 numbers
  `[id, kind, x, y, z, yaw, fade, shorn, baby, love, x10, x11, x12, look, climbing]` (14: 1 while on a ladder, for the
  climbing pose; older guests read only the first 14). 10-12 are the kind's `MOB_SYNC` extras
  (horses: seed, flags, trust; pets: seed, flags, collar/name/trust) and zeros for every other kind, so the folk look is always at 13. Guests unpack
  `r.slice(10, 13)` only for kinds with a `MOB_SYNC` entry (horses), so older guests (which read `r.slice(10)` for horses
  only) still work, and rows from older hosts (7, 8, 10 or 13 numbers) give no look (default outfit). Only creatures within
  64 blocks of a player are sent (`Game.playerSpots()`). `MOB_KINDS` is append-only (guests get kinds by index).
- **net.ts**: playing with friends through the F12 relay (`RundotGameAPI.realtime`, rooms of `MAX_PLAYERS` = 10, a
  6-letter code). The host owns the world and sends it to joiners; guests' things are kept in the
  host's save (`save.guests`) under their player key (below). No free text anywhere: names are preset words and talking is
  `PHRASES` only (kids' platform rules). **Worlds on your Wi-Fi:** an open world is announced to the
  relay (`room.announce`, F12-only shim call) and the title screen polls `realtime.nearbyRooms()`; the
  relay matches devices by a hashed public IP (same internet connection). Joins from that list need
  the host's ✓ (`Net.onAsk`, `letIn`/`refuse`; Y/N keys on PC), and the host ignores messages from
  anyone it hasn't let in. When the relay lacks the `nearby` action, the list and toggle just hide.
  **Ten players:** `MAX_PLAYERS` (net.ts) is the room size everywhere (createRoom, the nearby list's default, the
  join "full" message, the Friends panel text). The live F12 relay takes 10 (it allows up to 16 a room and locks the
  room when full: "This playdate is full"); on RUN, `createOptions.maxPlayers` can only lower a room type's cap
  (default 10). `COLORS` has 12 player colours (append only; castle.ts `COLOR_WOOL` matches them, `COLOR_NAMES` for
  toasts). Colours are each player's own pick, so `Net.fixColor` settles clashes: the host keeps theirs, otherwise the
  player whose id sorts first does, and the other takes the first free colour for that visit (`settings.color` is
  lent and given back on `leave`). The Friends panel list goes to two columns from 6 players (`.plist.many`).
  **Player keys** (names are only for showing): each device makes a random 16-character base36 key on first launch
  (`save.ts playerKey`, `settings.key`, saved with the settings through appStorage; never shown, not personal data). A
  guest's `hello` (sent to everyone) only says `k: 1`; a newer host answers with a private `kq`, and the guest sends the
  key to the host alone (`key`, `to` = host; only while joining or to `hostId`). The host waits up to 5 s for it, then
  goes on (`admit`: the Wi-Fi ✓ question or `letIn`). The key is never sent on: not in `me`, `pos`, the owners lists or
  the world head. The host's `keyOf(id)` is a player's **owner key**: '' for the host, their key, or their name for older
  games without one (and a key another player here already uses is refused, so that guest is kept by name). It keys
  `save.guests` (each record also keeps `nm`, the name they had, for labels while they're away), horses' and pets'
  `owner` (live and in `save.horses` / `save.pets`). `idForKey` / `nameForKey` turn an owner key back into the player
  here or a name to show. Carts' and boats' riders are session player ids (live only; the save's `r` is the host's own
  ride), and a castle's `by` is just the conqueror's name to show. **Moving old saves** (`adopt`, on a keyed guest's
  first `letIn` of a visit): no record under their key yet, and they're the only guest here with their name: the record
  under that name moves to the key, and `Horses.rekey` / `Pets.rekey` move horses and pets owned by that name. Two
  with the same name at once: neither takes it; the first who comes alone later does. Older guests (no `k`) and older
  hosts (no `kq`) work as before, by name. **Same name twice:** `refreshNames` tells them apart on screen
  ("Sunny Fox", "Sunny Fox 2"): the host first, then the room's player list in order, so every screen agrees; display
  only (`nameOf` = shown name, `rawName` = picked name, `myName` = yours). Used by name tags, the Friends list,
  toasts, the Wi-Fi ✓ card, castles and pets'/horses' owner labels (an older guest's own pets show its plain name).
  **Network load** (everything regular is one broadcast, never per guest): host `mobs` 4/s (~55 bytes a creature,
  ~1.7 KB in a city), `cart` 10/s only while carts are near someone (an empty list once, then every 2 s), `time`
  every 4 s, `pos` from everyone up to ~6/s (the shim keeps only the latest `pos`/`me`/`state` per send, one send per
  180 ms). Per guest only on joining or a portal: the world in 40 KB parts. The relay takes at most 40 messages per
  send, and a single message much over 40 KB fails the whole send ("Can't reach the game database"), so keep
  messages under 40 KB (the world head with every chest in it is the one to watch). With 10 players the relay gets
  about 40-55 polls a second for one room.
- **ui/**: `hud.ts`, `menus.ts` (bag + recipe book, chests, furnace, pause, friends, emotes),
  `title.ts` (worlds, new world, join keypad), `settingsPanel.ts`.
  Tapping any menu slot (or a wardrobe/sink tile) also shows a fading "what is this?" popup (`Menus.info`, text from
  `iteminfo.ts itemInfo`: name, count and a one-liner), above the panel or over its title bar, never over slots.
  Bag layout: `Menus.sizeSlots` sets `--slot` (32-66px) and `--sg` (slot gap) from the measured panel body (again on
  resize, e.g. a Fold opening); 820px and wider puts the recipe book beside the bag, whose column is exactly 9 slots
  wide (about 55% of the row), narrower screens use Craft / Bag tabs. 480px and narrower thins the edges so 9 slots of
  40px fit a 412-wide phone.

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
- **Block textures (textures.ts):** every tile is registered in atlas order (`tile`/`ptile`, never reorder or rename
  them) and painted when the atlas is built, not when the file loads. `TILE_RES` (32) is the detail: tiles registered
  with `hdtile` (or `hd = true`) are painted at 32 x 32 by size-independent code (`T` is the size being painted,
  `u = T / 16` px per old pixel); the rest are 16 px art scaled up 2x. "High" block detail keeps 32 px tiles (a 1024 px
  atlas); "Normal" shrinks every tile to 16 px (a 512 px atlas, the old memory and speed). `settings.texDetail`
  ('auto' / 'normal' / 'high', Settings > Block detail; `save.ts texHigh`): auto = High with Fancy graphics on a
  device that isn't a weak tablet (`weakDevice`), and auto-smooth drops it to Normal for the visit when the game
  is still slow at the lowest sharpness. `setAtlasRes` builds or rebuilds it (in 12 ms slices at boot so the title
  shows at once; `ensureAtlas` finishes it on demand) and calls `atlasListeners` (render.ts re-uploads the texture
  and cracks, entities.ts drops its item textures). Tile canvases (icons, title, cracks) are at the atlas cell size;
  item sprites stay 16 px grids; icons are `2 x` the cell size. Dev: `tileDetail()` lists which tiles have 32 px art.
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
