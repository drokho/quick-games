// Every block in GambleCraft. A block id is also its item id (1..255); other items start at 256.
// Add a block: give it the next id, a texture (drawn in textures.ts) and its rules here.

export type Shape = 'cube' | 'cross' | 'slab' | 'torch' | 'door' | 'fence' | 'crop' | 'cactus' | 'liquid' | 'bed'
  | 'steps' | 'ladder' | 'pane' | 'hatch' | 'lantern' | 'pot' | 'tall' | 'portal'
  | 'table' | 'chair' | 'couch' | 'nightstand' | 'desk' | 'curtain' | 'cake' | 'rail';
export type Tool = 'pick' | 'axe' | 'shovel' | 'hoe' | 'sword' | null;
export type Tex = string | { t: string; s: string; b?: string; f?: string };

export interface BlockDef {
  id: number;
  key: string;
  name: string;
  tex: Tex;
  shape: Shape;
  /** Players and mobs bump into it. */
  solid: boolean;
  /** Fills its whole cube and hides the faces behind it (and blocks light). */
  opaque: boolean;
  /** Drawn with see-through pixels (leaves, glass, plants). */
  cutout: boolean;
  /** Light it gives off, 0..15. */
  light: number;
  /** Seconds to break by hand; -1 can't be broken. */
  hardness: number;
  tool: Tool;
  /** Lowest tool tier that gets a drop (0 = anything, 1 wood, 2 stone, 3 iron, 4 diamond; keys still say glimmer). */
  tier: number;
  /** What breaking it gives: an item key (or keys with counts / chance), or 'self'. */
  drop: string | null;
  /** Plants, water and the like: placing a block here just replaces them. */
  replaceable: boolean;
  /** Falls when nothing is under it. */
  gravity: boolean;
  /** Turns to face the player when placed (furnace, chest, pumpkin, door, bed). */
  facing: boolean;
  /** Needs a solid block under it (plants, torches, crops). */
  needsFloor: boolean;
  /** Shown in the creative inventory. */
  creative: boolean;
  /** Seconds it burns in a furnace. */
  fuel: number;
  /** Grows under water (kelp, sea grass, coral fans: world/ocean.ts): its cell counts as water, and breaking it leaves water. */
  wet?: boolean;
}

const defaults: Omit<BlockDef, 'id' | 'key' | 'name' | 'tex'> = {
  shape: 'cube', solid: true, opaque: true, cutout: false, light: 0, hardness: 1, tool: null, tier: 0,
  drop: 'self', replaceable: false, gravity: false, facing: false, needsFloor: false, creative: true, fuel: 0,
};

export const BLOCKS: BlockDef[] = [];
export const B: Record<string, number> = {};

function def(id: number, key: string, name: string, tex: Tex, o: Partial<BlockDef> = {}) {
  const d: BlockDef = { ...defaults, id, key, name, tex, ...o };
  if (d.shape !== 'cube' && d.shape !== 'slab' && o.opaque === undefined) d.opaque = false;
  BLOCKS[id] = d;
  B[key] = id;
}
const plant = { shape: 'cross' as Shape, solid: false, opaque: false, cutout: true, hardness: 0, replaceable: true, needsFloor: true };
const wood = { hardness: 3, tool: 'axe' as Tool, fuel: 15 };
const ore = (h: number, tier: number) => ({ hardness: h, tool: 'pick' as Tool, tier });
const wool = { hardness: 1.2, fuel: 5 };

def(0, 'air', 'Air', 'air', { solid: false, opaque: false, hardness: -1, drop: null, replaceable: true, creative: false });
// ---- ground
def(1, 'grass', 'Grass Block', { t: 'grass_top', s: 'grass_side', b: 'dirt' }, { hardness: 0.9, tool: 'shovel', drop: 'dirt' });
def(2, 'dirt', 'Dirt', 'dirt', { hardness: 0.75, tool: 'shovel' });
def(3, 'stone', 'Stone', 'stone', { hardness: 7.5, tool: 'pick', tier: 1, drop: 'cobble' });
def(4, 'cobble', 'Cobblestone', 'cobble', { hardness: 10, tool: 'pick', tier: 1 });
def(5, 'sand', 'Sand', 'sand', { hardness: 0.75, tool: 'shovel', gravity: true });
def(6, 'gravel', 'Gravel', 'gravel', { hardness: 0.9, tool: 'shovel', gravity: true });
def(7, 'clay', 'Clay', 'clay', { hardness: 0.9, tool: 'shovel', drop: 'clay_ball*4' });
def(8, 'snow', 'Snow Block', 'snow', { hardness: 0.6, tool: 'shovel' });
def(9, 'ice', 'Ice', 'ice', { hardness: 0.75, tool: 'pick', cutout: true, opaque: false, drop: null });
def(10, 'water', 'Water', 'water', { shape: 'liquid', solid: false, opaque: false, hardness: -1, drop: null, replaceable: true, creative: false });
def(11, 'deepstone', 'Deepstone', 'deepstone', { hardness: -1, drop: null, creative: false });
def(12, 'snowy_grass', 'Snowy Grass', { t: 'snow', s: 'snowy_side', b: 'dirt' }, { hardness: 0.9, tool: 'shovel', drop: 'dirt' });
def(13, 'slate', 'Slate', 'slate', { hardness: 9, tool: 'pick', tier: 1 });
def(14, 'mossy_cobble', 'Mossy Cobblestone', 'mossy_cobble', { hardness: 10, tool: 'pick', tier: 1 });
def(15, 'sandstone', 'Sandstone', { t: 'sandstone_top', s: 'sandstone' }, { hardness: 4, tool: 'pick', tier: 1 });
def(16, 'farmland', 'Farmland', { t: 'farmland', s: 'dirt' }, { hardness: 0.75, tool: 'shovel', drop: 'dirt', creative: false });
// ---- farming (farming.ts): crops keep their growth stage in meta (0-3); 'farm' drops are worked out in farming.ts
const farmCrop = { shape: 'crop' as Shape, solid: false, opaque: false, cutout: true, hardness: 0, needsFloor: true, drop: 'farm', creative: false };
def(17, 'carrots', 'Carrot Crop', 'carrots_3', farmCrop);
def(18, 'potatoes', 'Potato Crop', 'potatoes_3', farmCrop);
// Stems: meta & 7 = stage (0-3), & 8 = a fruit grows next to it, toward DIR4[(meta >> 4) & 3].
def(19, 'pumpkin_stem', 'Pumpkin Stem', 'stem_3', farmCrop);
// ---- trees
def(20, 'oak_log', 'Oak Log', { t: 'oak_log_top', s: 'oak_log' }, wood);
def(21, 'oak_leaves', 'Oak Leaves', 'oak_leaves', { hardness: 0.3, cutout: true, opaque: false, drop: 'leaves:oak', fuel: 0 });
def(22, 'oak_planks', 'Oak Planks', 'oak_planks', wood);
def(23, 'birch_log', 'Birch Log', { t: 'birch_log_top', s: 'birch_log' }, wood);
def(24, 'birch_leaves', 'Birch Leaves', 'birch_leaves', { hardness: 0.3, cutout: true, opaque: false, drop: 'leaves:birch' });
def(25, 'birch_planks', 'Birch Planks', 'birch_planks', wood);
def(26, 'pine_log', 'Pine Log', { t: 'pine_log_top', s: 'pine_log' }, wood);
def(27, 'pine_leaves', 'Pine Needles', 'pine_leaves', { hardness: 0.3, cutout: true, opaque: false, drop: 'leaves:pine' });
def(28, 'pine_planks', 'Pine Planks', 'pine_planks', wood);
def(29, 'oak_sapling', 'Oak Sapling', 'oak_sapling', { ...plant, fuel: 5 });
def(30, 'birch_sapling', 'Birch Sapling', 'birch_sapling', { ...plant, fuel: 5 });
def(31, 'pine_sapling', 'Pine Sapling', 'pine_sapling', { ...plant, fuel: 5 });
// logs with the bark peeled off by tapping them with an axe
def(32, 'peeled_oak_log', 'Peeled Oak Log', { t: 'peeled_oak_log_top', s: 'peeled_oak_log' }, wood);
def(33, 'peeled_birch_log', 'Peeled Birch Log', { t: 'peeled_birch_log_top', s: 'peeled_birch_log' }, wood);
def(34, 'peeled_pine_log', 'Peeled Pine Log', { t: 'peeled_pine_log_top', s: 'peeled_pine_log' }, wood);
// ---- ores and minerals
def(35, 'coal_ore', 'Coal Ore', 'coal_ore', { ...ore(10, 1), drop: 'coal' });
def(36, 'iron_ore', 'Iron Ore', 'iron_ore', ore(10, 2));
def(37, 'gold_ore', 'Gold Ore', 'gold_ore', ore(10, 3));
def(38, 'glimmer_ore', 'Diamond Ore', 'glimmer_ore', { ...ore(12, 3), drop: 'glimmer' });
def(39, 'spark_ore', 'Sparkstone Ore', 'spark_ore', { ...ore(10, 2), drop: 'sparkdust*3', light: 6 });
def(40, 'iron_block', 'Block of Iron', 'iron_block', ore(15, 2));
def(41, 'gold_block', 'Block of Gold', 'gold_block', ore(15, 3));
def(42, 'glimmer_block', 'Block of Diamond', 'glimmer_block', ore(15, 3));
def(43, 'coal_block', 'Block of Coal', 'coal_block', { ...ore(15, 1), fuel: 800 });
def(44, 'sparkstone', 'Sparkstone', 'sparkstone', { hardness: 1.5, light: 15, drop: 'sparkdust*4' });
// ---- more farming (farming.ts)
def(45, 'melon_stem', 'Melon Stem', 'stem_3', farmCrop);
def(46, 'sugar_cane', 'Sugar Cane', 'sugar_cane', { ...plant, replaceable: false, drop: 'self' });
// Berry bush: meta = stage, 3 is ripe (tap to pick). Slows you down a little (game.ts).
def(47, 'berry_bush', 'Berry Bush', 'berry_bush_3', { ...plant, replaceable: false, hardness: 0.3, drop: 'farm', creative: false });
// Cake: meta = slices eaten (0-5); tap to eat one.
def(48, 'cake', 'Cake', { t: 'cake_top', s: 'cake_side', b: 'cake_side' }, { shape: 'cake', hardness: 0.5, drop: 'farm', needsFloor: true });
// ---- building
def(50, 'bricks', 'Bricks', 'bricks', { hardness: 10, tool: 'pick', tier: 1 });
def(51, 'stone_bricks', 'Stone Bricks', 'stone_bricks', { hardness: 7.5, tool: 'pick', tier: 1 });
def(52, 'glass', 'Glass', 'glass', { hardness: 0.45, cutout: true, opaque: false, drop: null });
def(53, 'bookshelf', 'Bookshelf', { t: 'oak_planks', s: 'bookshelf' }, { hardness: 2.25, tool: 'axe', fuel: 15 });
def(54, 'cobble_slab', 'Cobblestone Slab', 'cobble', { shape: 'slab', opaque: false, hardness: 10, tool: 'pick', tier: 1 });
def(55, 'plank_slab', 'Oak Slab', 'oak_planks', { shape: 'slab', opaque: false, ...wood });
def(56, 'brick_slab', 'Stone Brick Slab', 'stone_bricks', { shape: 'slab', opaque: false, hardness: 7.5, tool: 'pick', tier: 1 });
def(57, 'fence', 'Oak Fence', 'oak_planks', { shape: 'fence', ...wood });
def(58, 'door', 'Oak Door', { t: 'door_top', s: 'door_bottom' }, { shape: 'door', ...wood, facing: true, drop: 'door_item', creative: false, needsFloor: true });
def(59, 'lamp', 'Spark Lamp', 'lamp', { hardness: 0.9, light: 15 });
def(60, 'bounce', 'Bounce Block', 'bounce', { hardness: 0.3 });
def(61, 'hay', 'Hay Bale', { t: 'hay_top', s: 'hay' }, { hardness: 1, tool: 'hoe', fuel: 30 });
def(62, 'polished_slate', 'Polished Slate', 'polished_slate', { hardness: 9, tool: 'pick', tier: 1 });
// ---- the wardrobe (ids 63-69): cotton grows like wheat (meta 0-3); clothes are made at the Loom and dyed at the Sink
def(63, 'cotton_plant', 'Cotton Plant', 'cotton_3', { shape: 'crop', solid: false, opaque: false, cutout: true, hardness: 0, replaceable: false, needsFloor: true, drop: 'cotton_crop', creative: false });
def(64, 'wild_cotton', 'Wild Cotton', 'wild_cotton', { ...plant, drop: 'wild_cotton' });
def(65, 'loom', 'Loom', { t: 'loom_top', s: 'loom_side', b: 'oak_planks', f: 'loom_front' }, { ...wood, facing: true });
def(66, 'sink', 'Sink', { t: 'sink_top', s: 'sink_side', b: 'cobble', f: 'sink_front' }, { hardness: 6, tool: 'pick', tier: 1, facing: true });
// ---- things you use
def(70, 'workbench', 'Workbench', { t: 'bench_top', s: 'bench_side', b: 'oak_planks' }, { ...wood });
def(71, 'furnace', 'Furnace', { t: 'furnace_top', s: 'furnace_side', b: 'furnace_top', f: 'furnace_front' }, { hardness: 10, tool: 'pick', tier: 1, facing: true });
def(72, 'furnace_lit', 'Lit Furnace', { t: 'furnace_top', s: 'furnace_side', b: 'furnace_top', f: 'furnace_lit' }, { hardness: 10, tool: 'pick', tier: 1, facing: true, light: 13, drop: 'furnace', creative: false });
def(73, 'chest', 'Chest', { t: 'chest_top', s: 'chest_side', b: 'chest_top', f: 'chest_front' }, { ...wood, facing: true });
def(74, 'torch', 'Torch', 'torch', { shape: 'torch', solid: false, opaque: false, cutout: true, hardness: 0, light: 14, needsFloor: true });
def(75, 'bed', 'Bed', { t: 'bed_top', s: 'bed_side', b: 'oak_planks' }, { shape: 'bed', opaque: false, hardness: 0.3, facing: true, drop: 'bed_item', creative: false });
// ---- home furniture (ids 76-79 and 92-99; see "Home" in CLAUDE.md). Facing ones: meta & 3 = which way the front
// points (0 +z, 1 -x, 2 -z, 3 +x: toward whoever placed it, like a furnace).
def(76, 'table', 'Table', { t: 'table_top', s: 'furn_oak' }, { shape: 'table', ...wood, hardness: 2 });
def(77, 'chair', 'Chair', { t: 'chair_seat', s: 'furn_oak' }, { shape: 'chair', ...wood, hardness: 1.5, facing: true });
// Two blocks tall (cupboard, refrigerator): meta & 8 = the top half. Their storage is kept at the bottom half.
def(78, 'cupboard', 'Cupboard', { t: 'furn_oak_top', s: 'cupboard_side', f: 'cupboard_front_low' }, { ...wood, hardness: 2.5, facing: true });
def(79, 'night_stand', 'Night Stand', { t: 'nightstand_top', s: 'nightstand_side', f: 'nightstand_front' }, { shape: 'nightstand', ...wood, hardness: 1.5, facing: true, light: 9 });
// ---- wool
const WOOL: [string, string][] = [['white', 'White'], ['red', 'Red'], ['orange', 'Orange'], ['yellow', 'Yellow'], ['lime', 'Lime'], ['green', 'Green'], ['cyan', 'Cyan'], ['blue', 'Blue'], ['purple', 'Purple'], ['pink', 'Pink'], ['brown', 'Brown'], ['black', 'Black']];
WOOL.forEach(([k, n], i) => def(80 + i, `wool_${k}`, `${n} Wool`, `wool_${k}`, wool));
export const WOOL_COLORS = WOOL.map(w => w[0]);
// Couch: meta & 3 facing, (meta >> 2) & 15 = colour (a WOOL_COLORS index). Curtain: meta & 3 facing (its front, away
// from the wall or window it hangs on), & 4 = open, meta >> 4 = colour. Painted Wall: meta = colour. Wallpaper: meta & 15
// colour, meta >> 4 = pattern (WALLPAPER). The coloured ones are placed by their own items (items.ts, `placeMeta`).
def(92, 'couch', 'Couch', 'couch_white', { shape: 'couch', hardness: 1.5, fuel: 10, facing: true, creative: false });
def(93, 'fridge', 'Refrigerator', { t: 'fridge_top', s: 'fridge_side', f: 'fridge_front_low' }, { hardness: 4, tool: 'pick', facing: true });
def(94, 'stove', 'Stove', { t: 'stove_top', s: 'stove_side', b: 'stove_side', f: 'stove_front' }, { hardness: 4, tool: 'pick', facing: true });
def(95, 'stove_lit', 'Lit Stove', { t: 'stove_top_lit', s: 'stove_side', b: 'stove_side', f: 'stove_front_lit' }, { hardness: 4, tool: 'pick', facing: true, light: 10, drop: 'stove', creative: false });
def(96, 'desk', 'Desk', { t: 'table_top', s: 'furn_oak', f: 'desk_front' }, { shape: 'desk', ...wood, hardness: 2, facing: true });
def(97, 'curtain', 'Curtain', 'curtain_white', { shape: 'curtain', solid: false, cutout: true, hardness: 0.4, fuel: 5, creative: false });
def(98, 'painted_wall', 'Painted Wall', 'paint_white', { hardness: 2, tool: 'axe', creative: false });
def(99, 'wallpaper', 'Wallpaper Wall', 'wp_0_white', { hardness: 2, tool: 'axe', creative: false });
/** Wallpaper patterns (meta >> 4 of a Wallpaper Wall). */
export const WALLPAPER = ['Stripes', 'Flowers', 'Stars', 'Polka Dots', 'Diamonds', 'Waves', 'Hearts', 'Checks'];
/** Furniture with storage, and how many slots (cupboard and fridge: at the bottom half). */
export const STORAGE: Record<number, number> = { [B.cupboard]: 27, [B.fridge]: 27, [B.night_stand]: 9, [B.desk]: 9 };
/** Two-block-tall furniture (meta & 8 = top half). */
export const isTwoTall = (id: number) => id === B.cupboard || id === B.fridge;
/** Things you sit on, and how high the seat is. */
export const SEAT_Y: Record<number, number> = { [B.chair]: 9 / 16, [B.couch]: 7 / 16 };
// ---- plants and food blocks
def(100, 'tall_grass', 'Tall Grass', 'tall_grass', { ...plant, drop: 'seeds?0.15' });
def(101, 'red_flower', 'Red Tulip', 'red_flower', { ...plant, drop: 'self' });
def(102, 'yellow_flower', 'Buttercup', 'yellow_flower', { ...plant, drop: 'self' });
def(103, 'blue_flower', 'Bluebell', 'blue_flower', { ...plant, drop: 'self' });
def(104, 'red_mushroom', 'Red Mushroom', 'red_mushroom', { ...plant, drop: 'self' });
def(105, 'brown_mushroom', 'Brown Mushroom', 'brown_mushroom', { ...plant, drop: 'self' });
def(106, 'glowshroom', 'Glowshroom', 'glowshroom', { ...plant, drop: 'self', light: 9 });
def(107, 'cactus', 'Cactus', { t: 'cactus_top', s: 'cactus' }, { shape: 'cactus', opaque: false, cutout: true, hardness: 0.4, needsFloor: true });
def(108, 'pumpkin', 'Pumpkin', { t: 'pumpkin_top', s: 'pumpkin', f: 'pumpkin_face' }, { hardness: 1, tool: 'axe', facing: true });
def(109, 'melon', 'Melon', { t: 'melon_top', s: 'melon' }, { hardness: 1, tool: 'axe', drop: 'melon_slice*4' });
def(110, 'wheat', 'Wheat Crop', 'wheat_3', { shape: 'crop', solid: false, opaque: false, cutout: true, hardness: 0, replaceable: false, needsFloor: true, drop: 'crop', creative: false });
def(111, 'dead_bush', 'Dry Bush', 'dead_bush', { ...plant, drop: 'stick?0.5', fuel: 5 });
def(112, 'lily', 'Lily Pad', 'lily', { ...plant, needsFloor: false });
// ---- more building blocks (ids 120-179)
// Steps: meta & 3 = the low side's direction (0 +z, 1 -x, 2 -z, 3 +x, toward whoever placed it), meta & 4 = upside down.
const steps = (id: number, key: string, name: string, tex: Tex, o: Partial<BlockDef>) => def(id, key, name, tex, { shape: 'steps', facing: true, ...o });
steps(120, 'cobble_steps', 'Cobblestone Steps', 'cobble', { hardness: 10, tool: 'pick', tier: 1 });
steps(121, 'oak_steps', 'Oak Steps', 'oak_planks', wood);
steps(122, 'birch_steps', 'Birch Steps', 'birch_planks', wood);
steps(123, 'pine_steps', 'Pine Steps', 'pine_planks', wood);
steps(124, 'stone_brick_steps', 'Stone Brick Steps', 'stone_bricks', { hardness: 7.5, tool: 'pick', tier: 1 });
steps(125, 'brick_steps', 'Brick Steps', 'bricks', { hardness: 10, tool: 'pick', tier: 1 });
steps(126, 'sandstone_steps', 'Sandstone Steps', { t: 'sandstone_top', s: 'sandstone' }, { hardness: 4, tool: 'pick', tier: 1 });
// Ladder: meta 1-4 = the wall it hangs on, like wall torches (TORCH_WALL).
def(127, 'ladder', 'Ladder', 'ladder', { shape: 'ladder', solid: false, cutout: true, hardness: 0.6, tool: 'axe', fuel: 5 });
def(128, 'window_pane', 'Window Pane', 'window_pane', { shape: 'pane', cutout: true, hardness: 0.45, drop: null });
// Tinted glass in the wool colours (ids 130-141)
WOOL.forEach(([k, n], i) => def(130 + i, `tinted_glass_${k}`, `${n} Tinted Glass`, `tinted_glass_${k}`, { hardness: 0.45, cutout: true, opaque: false, drop: null }));
// Hatch: meta & 3 = hinge side (same directions as steps), & 4 open, & 8 sits in the top half.
def(142, 'hatch', 'Hatch', 'hatch', { shape: 'hatch', cutout: true, ...wood });
// Hanging Lamp: meta 0 stands on a block, 1 hangs under one.
def(143, 'hanging_lamp', 'Hanging Lamp', { t: 'lantern_top', s: 'lantern' }, { shape: 'lantern', cutout: true, hardness: 0.9, tool: 'pick', light: 14 });
def(144, 'pink_tulip', 'Pink Tulip', 'pink_tulip', { ...plant, drop: 'self' });
def(145, 'orange_tulip', 'Orange Tulip', 'orange_tulip', { ...plant, drop: 'self' });
def(146, 'daisy', 'Daisy', 'daisy', { ...plant, drop: 'self' });
def(147, 'sunflower', 'Sunflower', { t: 'sunflower_top', s: 'sunflower_bottom' }, { ...plant, shape: 'tall', drop: 'self' });
// Planter: meta = which plant is in it (POT_PLANTS index, 0 = empty).
def(148, 'planter', 'Planter', { t: 'planter_top', s: 'planter_side', b: 'planter_side' }, { shape: 'pot', cutout: true, hardness: 0.3 });
// ---- decorative stones
const deco = { hardness: 7.5, tool: 'pick' as Tool, tier: 1 };
def(150, 'rosestone', 'Rosestone', 'rosestone', deco);
def(151, 'polished_rosestone', 'Polished Rosestone', 'polished_rosestone', deco);
def(152, 'ashstone', 'Ashstone', 'ashstone', deco);
def(153, 'polished_ashstone', 'Polished Ashstone', 'polished_ashstone', deco);
def(154, 'chalkstone', 'Chalkstone', 'chalkstone', deco);
def(155, 'polished_chalkstone', 'Polished Chalkstone', 'polished_chalkstone', deco);
def(156, 'cracked_stone_bricks', 'Cracked Stone Bricks', 'cracked_stone_bricks', deco);
def(157, 'mossy_stone_bricks', 'Mossy Stone Bricks', 'mossy_stone_bricks', deco);
// a clock face for the Town Halls of cities (world/vbuild.ts)
def(158, 'clock_face', 'Clock Face', 'clock_face', { hardness: 2, tool: 'pick', tier: 1 });
// ---- the other worlds (ids 180-229): portals, the Glimmer Realm and the Underglow (see world/realms.ts, portal.ts)
const portalBlock = { shape: 'portal' as Shape, solid: false, opaque: false, cutout: true, light: 11, hardness: -1, drop: null, creative: false };
def(180, 'glimmer_portal', 'Glimmer Portal', 'glimmer_portal', portalBlock);
def(181, 'underglow_portal', 'Underglow Portal', 'underglow_portal', portalBlock);
def(182, 'glowcap_bricks', 'Glowcap Bricks', 'glowcap_bricks', { hardness: 7.5, tool: 'pick', tier: 1, light: 6 });
def(183, 'palestone', 'Palestone', 'palestone', { hardness: 5, tool: 'pick', tier: 1 });
def(184, 'starmoss', 'Starmoss', { t: 'starmoss_top', s: 'starmoss_side', b: 'palestone' }, { hardness: 5, tool: 'pick', tier: 1, drop: 'palestone' });
def(185, 'crystal_cluster', 'Crystal Cluster', 'crystal_cluster', { ...plant, drop: 'self', light: 10 });
def(186, 'crystalwood_log', 'Crystalwood Log', { t: 'crystalwood_log_top', s: 'crystalwood_log' }, wood);
def(187, 'crystal_leaves', 'Crystal Leaves', 'crystal_leaves', { hardness: 0.3, cutout: true, opaque: false, light: 5, drop: 'sparkdust?0.12' });
def(188, 'crystalwood_planks', 'Crystalwood Planks', 'crystalwood_planks', wood);
def(189, 'starlite_ore', 'Starlite Ore', 'starlite_ore', { ...ore(12, 3), drop: 'starlite', light: 4 });
def(190, 'starlite_block', 'Block of Starlite', 'starlite_block', { ...ore(15, 3), light: 12 });
def(191, 'glimmer_crystal', 'Glimmer Crystal', 'glimmer_crystal', { hardness: 2, tool: 'pick', light: 9 });
def(192, 'duskstone', 'Duskstone', 'duskstone', { hardness: 6, tool: 'pick', tier: 1 });
def(193, 'glowmoss', 'Glow Moss', { t: 'glowmoss_top', s: 'glowmoss_side', b: 'duskstone' }, { hardness: 6, tool: 'pick', tier: 1, light: 4, drop: 'duskstone' });
def(194, 'shroom_stem', 'Giant Shroom Stem', { t: 'shroom_stem_top', s: 'shroom_stem' }, { hardness: 2, tool: 'axe' });
def(195, 'teal_cap', 'Teal Glowcap', 'teal_cap', { hardness: 1, tool: 'axe', light: 12 });
def(196, 'amber_cap', 'Amber Glowcap', 'amber_cap', { hardness: 1, tool: 'axe', light: 12 });
def(197, 'glow_vine', 'Glow Vine', 'glow_vine', { ...plant, drop: 'self', light: 7, needsFloor: false });
def(198, 'emberite_ore', 'Emberite Ore', 'emberite_ore', { ...ore(10, 2), drop: 'emberite', light: 3 });
def(199, 'emberite_block', 'Block of Emberite', 'emberite_block', { ...ore(12, 1), light: 13, fuel: 600 });
def(200, 'duskstone_bricks', 'Duskstone Bricks', 'duskstone_bricks', { hardness: 7.5, tool: 'pick', tier: 1 });

// ---- new biomes (ids 201-242): mesa terracotta, swamp, jungle, savanna and cherry grove (see world/gen.ts)
def(201, 'red_sand', 'Red Sand', 'red_sand', { hardness: 0.75, tool: 'shovel', gravity: true });
const clayFired = { hardness: 6, tool: 'pick' as Tool, tier: 1 };
def(202, 'terracotta', 'Terracotta', 'terracotta', clayFired);
/** Terracotta colours, in the order of their ids (203-209); glazed ones follow at 210-217 (plain first). */
export const TERRACOTTA: [string, string][] = [['red', 'Red'], ['orange', 'Orange'], ['yellow', 'Yellow'], ['white', 'White'], ['brown', 'Brown'], ['light_gray', 'Light Gray'], ['pink', 'Pink']];
TERRACOTTA.forEach(([k, n], i) => def(203 + i, `terracotta_${k}`, `${n} Terracotta`, `terracotta_${k}`, clayFired));
// Glazed: meta & 3 turns the pattern (it faces whoever placed it), so four blocks can make one big picture.
def(210, 'glazed_terracotta', 'Glazed Terracotta', 'glazed_plain', { ...clayFired, facing: true });
TERRACOTTA.forEach(([k, n], i) => def(211 + i, `glazed_terracotta_${k}`, `${n} Glazed Terracotta`, `glazed_${k}`, { ...clayFired, facing: true }));
def(218, 'mud', 'Mud', 'mud', { hardness: 0.75, tool: 'shovel' });
def(219, 'reed', 'Reed', { t: 'reed_top', s: 'reed_bottom' }, { ...plant, shape: 'tall', drop: 'self' });
def(220, 'vines', 'Vines', 'vines', { ...plant, drop: 'self', needsFloor: false });
def(221, 'swamp_grass', 'Swamp Grass', { t: 'swamp_grass_top', s: 'swamp_grass_side', b: 'dirt' }, { hardness: 0.9, tool: 'shovel', drop: 'dirt' });
def(222, 'golden_grass', 'Golden Grass', { t: 'golden_grass_top', s: 'golden_grass_side', b: 'dirt' }, { hardness: 0.9, tool: 'shovel', drop: 'dirt' });
def(223, 'fern', 'Fern', 'fern', { ...plant, drop: 'seeds?0.1' });
// three new woods: Jungle, Sunwood (savanna) and Blossom (cherry grove)
const NEW_WOODS: [string, string, number][] = [['jungle', 'Jungle', 224], ['sunwood', 'Sunwood', 229], ['blossom', 'Blossom', 234]];
for (const [k, n, id] of NEW_WOODS) {
  def(id, `${k}_log`, `${n} Log`, { t: `${k}_log_top`, s: `${k}_log` }, wood);
  def(id + 1, `${k}_leaves`, k === 'blossom' ? 'Blossom Leaves' : `${n} Leaves`, `${k}_leaves`, { hardness: 0.3, cutout: true, opaque: false, drop: `leaves:${k}` });
  def(id + 2, `${k}_planks`, `${n} Planks`, `${k}_planks`, wood);
  def(id + 3, `${k}_sapling`, `${n} Sapling`, `${k}_sapling`, { ...plant, fuel: 5 });
  def(id + 4, `peeled_${k}_log`, `Peeled ${n} Log`, { t: `peeled_${k}_log_top`, s: `peeled_${k}_log` }, wood);
}
def(239, 'pink_petals', 'Pink Petals', 'pink_petals', { ...plant, drop: 'self' });
steps(240, 'jungle_steps', 'Jungle Steps', 'jungle_planks', wood);
steps(241, 'sunwood_steps', 'Sunwood Steps', 'sunwood_planks', wood);
steps(242, 'blossom_steps', 'Blossom Steps', 'blossom_planks', wood);
// ---- the Good Witch's candy house (ids 243-255; world/candyhouse.ts, witch.ts). Breaking one sometimes gives a candy too.
const candy = { hardness: 1.2, tool: 'pick' as Tool };
def(243, 'candy_gingerbread', 'Gingerbread Block', { t: 'candy_gingerbread_top', s: 'candy_gingerbread' }, { hardness: 1.5, tool: 'axe' });
def(244, 'candy_frosting', 'Frosting Block', { t: 'candy_frosting_top', s: 'candy_frosting' }, { hardness: 0.8, tool: 'shovel' });
def(245, 'candy_cane_block', 'Candy Cane Block', { t: 'candy_cane_top', s: 'candy_cane' }, candy);
def(246, 'candy_chocolate', 'Chocolate Block', 'candy_chocolate', { hardness: 1.2, tool: 'axe' });
def(247, 'candy_gumdrop', 'Gumdrop Block', 'candy_gumdrop', { hardness: 0.6 });
def(248, 'candy_lollipop', 'Lollipop Plant', 'candy_lollipop', { ...plant, replaceable: false, drop: 'self' });
def(249, 'candy_cotton', 'Cotton Candy', 'candy_cotton', { hardness: 0.4, fuel: 5 });
def(250, 'candy_pot', 'Bubbling Pot', { t: 'candy_pot_top', s: 'candy_pot', b: 'candy_chocolate' }, { hardness: 4, tool: 'pick', light: 12 });
def(251, 'candy_jar_shelf', 'Candy Jar Shelf', { t: 'blossom_planks', s: 'candy_jar_shelf' }, { hardness: 2, tool: 'axe' });
def(252, 'candy_peppermint', 'Peppermint Block', 'candy_peppermint', candy);
def(253, 'candy_wafer', 'Wafer Block', { t: 'candy_wafer_top', s: 'candy_wafer' }, { hardness: 1, tool: 'axe' });
// ---- the sea (ids 159-168; world/ocean.ts, sea.ts): kelp, sea grass, reef corals and sea fans. Wet plants stand in water:
// their cell counts as water (swimming, the water mesh) and breaking one leaves water behind (world.ts set).
const seaPlant = { ...plant, drop: 'self', wet: true, replaceable: false };
def(159, 'kelp', 'Kelp', 'kelp', seaPlant);
def(160, 'sea_grass', 'Sea Grass', 'sea_grass', seaPlant);
/** Reef coral colours: blocks 161-164, sea fans 165-168 (the same order). */
export const CORALS: [string, string][] = [['pink', 'Rose'], ['yellow', 'Sun'], ['blue', 'Sky'], ['purple', 'Plum']];
CORALS.forEach(([k, n], i) => def(161 + i, `coral_${k}`, `${n} Coral`, `coral_${k}`, { hardness: 1.5, tool: 'pick' }));
// sea fans glow softly, so the reefs down in the deep blue still show their colours
CORALS.forEach(([k, n], i) => def(165 + i, `sea_fan_${k}`, `${n} Sea Fan`, `sea_fan_${k}`, { ...seaPlant, light: 7 }));
// ---- rails (rails.ts, carts.ts): track on floors, walls and ceilings. meta = mount | shape << 3 (see rails.ts).
// Zoom Track speeds carts up, Stop Track stops them; tapping one with an empty hand swaps it for the other.
const railDef = { shape: 'rail' as Shape, solid: false, opaque: false, cutout: true, hardness: 0.7, tool: 'pick' as Tool };
def(169, 'rail', 'Rail Track', 'rail', railDef);
def(170, 'boost_rail', 'Zoom Track', 'rail_boost', railDef);
def(171, 'brake_rail', 'Stop Track', 'rail_brake', railDef);
/** Every sapling, and the tree kind it grows into (world.ts growTree, gen.ts growTreeShape). */
export const SAPLING_KIND: Record<number, string> = {
  [B.oak_sapling]: 'oak', [B.birch_sapling]: 'birch', [B.pine_sapling]: 'pine',
  [B.jungle_sapling]: 'jungle', [B.sunwood_sapling]: 'sunwood', [B.blossom_sapling]: 'blossom',
};
/** Grass-topped ground blocks (saplings, flowers and animals like them). */
export const isGrassy = (id: number) => id === B.grass || id === B.snowy_grass || id === B.swamp_grass || id === B.golden_grass;

export const isOpaque = new Uint8Array(256);
export const isSolid = new Uint8Array(256);
export const lightOf = new Uint8Array(256);
export const isCutout = new Uint8Array(256);
/** Portal surfaces: the block-picking ray goes through them (tap the frame behind). */
export const isPortal = new Uint8Array(256);
/** Underwater plants (BlockDef.wet): their cell is water too. */
export const isWet = new Uint8Array(256);
/** Water, or a plant growing in it (swimming, fishing, boats). */
export const isWaterish = (id: number) => id === B.water || isWet[id] === 1;
for (let i = 0; i < 256; i++) {
  const d = BLOCKS[i];
  if (!d) continue;
  isOpaque[i] = d.opaque ? 1 : 0;
  isSolid[i] = d.solid ? 1 : 0;
  lightOf[i] = d.light;
  isCutout[i] = d.cutout ? 1 : 0;
  isPortal[i] = d.shape === 'portal' ? 1 : 0;
  isWet[i] = d.wet ? 1 : 0;
}

export const block = (id: number) => BLOCKS[id] ?? BLOCKS[0];

/** Collision boxes of a block in its own 0..1 space ([minX,minY,minZ,maxX,maxY,maxZ]). */
/** Torch meta: 0 stands on the floor; 1-4 hang on a wall, which is in this direction (dx, dz). */
export const TORCH_WALL: [number, number][] = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]];
export const torchMetaFor = (dx: number, dz: number) => TORCH_WALL.findIndex(([a, b], i) => i > 0 && a === dx && b === dz);

export function boxesOf(id: number, meta: number): number[][] {
  const d = BLOCKS[id];
  if (!d || !d.solid) return [];
  switch (d.shape) {
    case 'slab': return [[0, 0, 0, 1, 0.5, 1]];
    case 'bed': return [[0, 0, 0, 1, 0.56, 1]];
    case 'cactus': return [[1 / 16, 0, 1 / 16, 15 / 16, 1, 15 / 16]];
    case 'fence': return [[0.375, 0, 0.375, 0.625, 1.5, 0.625]];
    case 'door': {
      if (meta & 4) return []; // open doors don't block
      const f = meta & 3, t = 3 / 16;
      return [f === 0 ? [0, 0, 1 - t, 1, 1, 1] : f === 1 ? [0, 0, 0, t, 1, 1] : f === 2 ? [0, 0, 0, 1, 1, t] : [1 - t, 0, 0, 1, 1, 1]];
    }
    case 'steps': {
      const top = (meta & 4) !== 0, f = meta & 3;
      // the tall half sits on the side away from the low front
      const half = f === 0 ? [0, 0, 1, 0.5] : f === 1 ? [0.5, 0, 1, 1] : f === 2 ? [0, 0.5, 1, 1] : [0, 0, 0.5, 1];
      return top
        ? [[0, 0.5, 0, 1, 1, 1], [half[0], 0, half[1], half[2], 0.5, half[3]]]
        : [[0, 0, 0, 1, 0.5, 1], [half[0], 0.5, half[1], half[2], 1, half[3]]];
    }
    case 'pane': return [[7 / 16, 0, 7 / 16, 9 / 16, 1, 9 / 16]];
    case 'hatch': return [hatchBox(meta)];
    case 'lantern': return [meta ? [5 / 16, 2 / 16, 5 / 16, 11 / 16, 1, 11 / 16] : [5 / 16, 0, 5 / 16, 11 / 16, 9 / 16, 11 / 16]];
    case 'pot': return [[5 / 16, 0, 5 / 16, 11 / 16, 6 / 16, 11 / 16]];
    case 'table': return [[0, 13 / 16, 0, 1, 1, 1]];
    case 'desk': return [[0, 13 / 16, 0, 1, 1, 1], rotBox([1 / 16, 0, 1 / 16, 6 / 16, 13 / 16, 15 / 16], meta)];
    case 'chair': return [[2 / 16, 0, 2 / 16, 14 / 16, 9 / 16, 14 / 16], rotBox([2 / 16, 9 / 16, 2 / 16, 14 / 16, 1, 4 / 16], meta)];
    case 'couch': return [rotBox([0, 0, 4 / 16, 1, 7 / 16, 1], meta), rotBox([0, 0, 0, 1, 13 / 16, 4 / 16], meta)];
    case 'nightstand': return [[1 / 16, 0, 1 / 16, 15 / 16, 10 / 16, 15 / 16]];
    case 'cake': return [[1 / 16 + (meta & 7) * 2 / 16, 0, 1 / 16, 15 / 16, 0.5, 15 / 16]];
    default: return [[0, 0, 0, 1, 1, 1]];
  }
}

/** A box drawn with its front toward +z, turned to face meta & 3 (0 +z, 1 -x, 2 -z, 3 +x). */
export function rotBox(bx: number[], meta: number): number[] {
  let [x0, y0, z0, x1, y1, z1] = bx;
  for (let k = meta & 3; k > 0; k--) {
    // a quarter turn: +z -> -x, +x -> +z
    const nx0 = 1 - z1, nx1 = 1 - z0, nz0 = x0, nz1 = x1;
    x0 = nx0; x1 = nx1; z0 = nz0; z1 = nz1;
  }
  return [x0, y0, z0, x1, y1, z1];
}
/** Which world face (0 +x, 1 -x, 2 +y, 3 -y, 4 +z, 5 -z) a turned box's face f (as drawn facing +z) ends up on. */
export function rotFace(f: number, meta: number): number {
  for (let k = meta & 3; k > 0; k--) f = f === 0 ? 4 : f === 1 ? 5 : f === 4 ? 1 : f === 5 ? 0 : f;
  return f;
}

/** Directions for steps and hatches (meta & 3): 0 +z, 1 -x, 2 -z, 3 +x (the same as a furnace's front). */
export const DIR4: [number, number][] = [[0, 1], [-1, 0], [0, -1], [1, 0]];
/** The hatch's board: closed it lies flat (bottom or top half), open it stands against its hinge side. */
export function hatchBox(meta: number): number[] {
  const t = 3 / 16;
  if (meta & 4) {
    const [dx, dz] = DIR4[meta & 3];
    return dx > 0 ? [1 - t, 0, 0, 1, 1, 1] : dx < 0 ? [0, 0, 0, t, 1, 1] : dz > 0 ? [0, 0, 1 - t, 1, 1, 1] : [0, 0, 0, 1, 1, t];
  }
  return meta & 8 ? [0, 1 - t, 0, 1, 1, 1] : [0, 0, 0, 1, t, 1];
}
/** Window panes join panes, glass and solid blocks next to them. Bits: 1 +x, 2 -x, 4 +z, 8 -z (a lone pane runs along x). */
export function paneArms(get: (x: number, y: number, z: number) => number, x: number, y: number, z: number): number {
  const joins = (id: number) => id !== 0 && (BLOCKS[id]?.shape === 'pane' || isOpaque[id] === 1 || id === B.glass || (BLOCKS[id]?.key.startsWith('tinted_glass') ?? false));
  let m = 0;
  if (joins(get(x + 1, y, z))) m |= 1;
  if (joins(get(x - 1, y, z))) m |= 2;
  if (joins(get(x, y, z + 1))) m |= 4;
  if (joins(get(x, y, z - 1))) m |= 8;
  return m || 3;
}
/** Plants that fit in a planter (meta = index; 0 is empty). */
export const POT_PLANTS: number[] = [0, B.red_flower, B.yellow_flower, B.blue_flower, B.pink_tulip, B.orange_tulip, B.daisy,
  B.oak_sapling, B.birch_sapling, B.pine_sapling, B.red_mushroom, B.brown_mushroom, B.dead_bush, B.glowshroom,
  B.jungle_sapling, B.sunwood_sapling, B.blossom_sapling, B.fern, B.candy_lollipop];
