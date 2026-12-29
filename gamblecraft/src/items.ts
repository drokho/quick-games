// Everything you can hold. Blocks are items 1..255 (see blocks.ts); these are the rest (256+).

import { BLOCKS, B, block, WOOL_COLORS } from './blocks';
import { CLOTHES, ClothSlot } from './clothesData';

export type ToolKind = 'pick' | 'axe' | 'shovel' | 'hoe' | 'sword' | 'shears' | 'bow' | 'shield';
export type ArmorSlot = 'head' | 'chest' | 'legs' | 'feet';

export interface ItemDef {
  id: number;
  key: string;
  name: string;
  /** Sprite name in textures.ts (blocks use their own textures). */
  icon: string;
  stack: number;
  tool?: { kind: ToolKind; tier: number; speed: number; damage: number; uses: number };
  food?: { hunger: number };
  armor?: { slot: ArmorSlot; points: number; uses: number };
  fuel?: number;
  /** Using it places this block (seeds, doors, beds, buckets). */
  places?: number;
  /** Meta the placed block starts with (a couch's or curtain's colour; facing is added when placed). */
  placeMeta?: number;
  /** Uses before it's empty (paint buckets): worn like a tool, shown with the same bar. */
  uses?: number;
  tint?: string;
  /** Clothing (clothesData.ts): which wardrobe slot, and its index in CLOTHES. A stack's `d` is its colour. */
  cloth?: { slot: ClothSlot; i: number };
}

export const ITEMS: ItemDef[] = [];
export const I: Record<string, number> = {};

// blocks double as items
for (const d of BLOCKS) {
  if (!d) continue;
  ITEMS[d.id] = { id: d.id, key: d.key, name: d.name, icon: 'block', stack: 64, fuel: d.fuel || undefined };
  I[d.key] = d.id;
}

let next = 256;
function item(key: string, name: string, icon: string, o: Partial<ItemDef> = {}) {
  const d: ItemDef = { id: next++, key, name, icon, stack: 64, ...o };
  ITEMS[d.id] = d;
  I[key] = d.id;
  return d.id;
}

// ---- materials
item('stick', 'Stick', 'stick', { fuel: 5 });
item('coal', 'Coal', 'coal', { fuel: 80 });
item('charcoal', 'Charcoal', 'charcoal', { fuel: 80 });
item('iron_bar', 'Iron Bar', 'bar', { tint: '#d8d8e0' });
item('gold_bar', 'Gold Bar', 'bar', { tint: '#ffd23d' });
item('glimmer', 'Diamond', 'gem', { tint: '#a8f0ff' });
item('sparkdust', 'Spark Dust', 'dust', { tint: '#ffcf4a' });
item('clay_ball', 'Clay Ball', 'ball', { tint: '#a8b0c0' });
item('brick', 'Brick', 'brick_item');
item('string', 'String', 'string');
item('feather', 'Feather', 'feather');
item('leather', 'Leather', 'leather');
item('goo', 'Gloom Goo', 'ball', { tint: '#7a5ad0' });
item('bowl', 'Bowl', 'bowl', { fuel: 5 });
item('bucket', 'Bucket', 'bucket', { stack: 16 });
item('water_bucket', 'Water Bucket', 'water_bucket', { stack: 1, places: B.water });
item('door_item', 'Oak Door', 'door_item', { places: B.door, stack: 16, fuel: 10 });
item('bed_item', 'Bed', 'bed_item', { places: B.bed, stack: 1 });
item('seeds', 'Wheat Seeds', 'seeds', { places: B.wheat });
item('wheat_item', 'Wheat', 'wheat_item');
item('book', 'Book', 'book');
item('paper', 'Paper', 'paper');
item('dye_red', 'Red Dye', 'dye', { tint: '#e0302a' });
item('dye_yellow', 'Yellow Dye', 'dye', { tint: '#ffd23d' });
item('dye_blue', 'Blue Dye', 'dye', { tint: '#3d6ae0' });
item('dye_white', 'White Dye', 'dye', { tint: '#f4f4f4' });
item('dye_black', 'Black Dye', 'dye', { tint: '#2a2a33' });
// ---- food
item('apple', 'Apple', 'apple', { food: { hunger: 4 }, tint: '#e0302a' });
item('golden_apple', 'Golden Apple', 'apple', { food: { hunger: 8 }, tint: '#ffd23d' });
item('bread', 'Bread', 'bread', { food: { hunger: 5 } });
item('raw_meat', 'Raw Meat', 'meat', { food: { hunger: 2 }, tint: '#e87a7a' });
item('cooked_meat', 'Cooked Meat', 'meat', { food: { hunger: 8 }, tint: '#a0582a' });
item('raw_chicken', 'Raw Drumstick', 'drumstick', { food: { hunger: 2 }, tint: '#f0b8a8' });
item('cooked_chicken', 'Roast Drumstick', 'drumstick', { food: { hunger: 6 }, tint: '#c07a3a' });
item('melon_slice', 'Melon Slice', 'melon_slice', { food: { hunger: 2 } });
item('mushroom_stew', 'Mushroom Stew', 'stew', { food: { hunger: 6 }, stack: 1 });
item('pumpkin_pie', 'Pumpkin Pie', 'pie', { food: { hunger: 8 } });
item('cookie', 'Cookie', 'cookie', { food: { hunger: 2 } });
item('baked_potato', 'Toasted Mushroom', 'mushroom_item', { food: { hunger: 4 } });

// ---- tools: wood, stone, iron, gold (fast but weak), diamond (key 'glimmer', kept for saves)
export const TIERS = [
  { key: 'wood', name: 'Wooden', tier: 1, speed: 2, damage: 0, uses: 60, color: '#b08850' },
  { key: 'stone', name: 'Stone', tier: 2, speed: 4, damage: 1, uses: 130, color: '#9a9aa2' },
  { key: 'iron', name: 'Iron', tier: 3, speed: 6, damage: 2, uses: 250, color: '#e4e4ec' },
  { key: 'gold', name: 'Golden', tier: 1, speed: 12, damage: 0, uses: 32, color: '#ffd23d' },
  { key: 'glimmer', name: 'Diamond', tier: 4, speed: 8, damage: 3, uses: 1500, color: '#6ad8f0' },
];
const KINDS: { kind: ToolKind; name: string; dmg: number }[] = [
  { kind: 'pick', name: 'Pickaxe', dmg: 2 }, { kind: 'axe', name: 'Axe', dmg: 3 }, { kind: 'shovel', name: 'Shovel', dmg: 1 },
  { kind: 'sword', name: 'Sword', dmg: 4 }, { kind: 'hoe', name: 'Hoe', dmg: 1 },
];
for (const t of TIERS) for (const k of KINDS) {
  item(`${t.key}_${k.kind}`, `${t.name} ${k.name}`, k.kind, { stack: 1, tint: t.color, fuel: t.key === 'wood' ? 10 : undefined,
    tool: { kind: k.kind, tier: t.tier, speed: t.speed, damage: k.dmg + t.damage, uses: t.uses } });
}
// ---- armor
const ARMOR: { key: string; name: string; color: string; mult: number; uses: number }[] = [
  { key: 'leather', name: 'Leather', color: '#a0683b', mult: 1, uses: 60 },
  { key: 'iron', name: 'Iron', color: '#e4e4ec', mult: 2, uses: 180 },
  { key: 'gold', name: 'Golden', color: '#ffd23d', mult: 1.5, uses: 90 },
  { key: 'glimmer', name: 'Diamond', color: '#6ad8f0', mult: 3, uses: 450 },
];
const PIECES: { slot: ArmorSlot; key: string; name: string; pts: number }[] = [
  { slot: 'head', key: 'helmet', name: 'Helmet', pts: 1 }, { slot: 'chest', key: 'chestplate', name: 'Chestplate', pts: 3 },
  { slot: 'legs', key: 'leggings', name: 'Leggings', pts: 2 }, { slot: 'feet', key: 'boots', name: 'Boots', pts: 1 },
];
for (const a of ARMOR) for (const p of PIECES) {
  item(`${a.key}_${p.key}`, `${a.name} ${p.name}`, p.key, { stack: 1, tint: a.color, armor: { slot: p.slot, points: Math.round(p.pts * a.mult), uses: a.uses } });
}

// ---- from the other worlds (portal.ts, world/realms.ts). Added after everything else so older items keep their ids.
item('starlite', 'Starlite Shard', 'gem', { tint: '#f2b8ff' });
item('emberite', 'Emberite Chunk', 'gem', { tint: '#ff8a3a', fuel: 400 });
// Starlite tools: the best there are (faster, tougher and harder-hitting than Diamond), from the Glimmer Realm
for (const k of KINDS) {
  item(`starlite_${k.kind}`, `Starlite ${k.name}`, k.kind, { stack: 1, tint: '#e8a8ff',
    tool: { kind: k.kind, tier: 4, speed: 11, damage: k.dmg + 4, uses: 2600 } });
}

// ---- gear: shears (sheep, leaves, grass), a bow and its arrows, a shield. Appended last so every older id stays put.
item('shears', 'Shears', 'shears', { stack: 1, tool: { kind: 'shears', tier: 1, speed: 1, damage: 1, uses: 240 } });
item('bow', 'Bow', 'bow', { stack: 1, fuel: 10, tool: { kind: 'bow', tier: 1, speed: 1, damage: 1, uses: 300 } });
item('arrow', 'Arrow', 'arrow');
item('shield', 'Shield', 'shield', { stack: 1, tool: { kind: 'shield', tier: 1, speed: 1, damage: 1, uses: 200 } });

// ---- the Good Witch's candy house (witch.ts): candy to eat, an empty bottle and her boost potions (boosts.ts).
// Appended last so every older id stays put. Potions are drunk by holding, like eating (game.ts).
item('candy_cane', 'Candy Cane', 'candy_cane', { food: { hunger: 2 } });
item('lollipop', 'Lollipop', 'lollipop', { food: { hunger: 2 } });
item('chocolate_bar', 'Chocolate Bar', 'chocolate_bar', { food: { hunger: 3 } });
item('gumdrop', 'Gumdrop', 'gumdrop', { food: { hunger: 1 }, tint: '#5ac850' });
item('cupcake', 'Cupcake', 'cupcake', { food: { hunger: 4 } });
item('glass_bottle', 'Empty Bottle', 'bottle', { stack: 16 });
item('potion_speed', 'Speedy Feet Potion', 'potion', { stack: 8, tint: '#ffb020' });
item('potion_gills', 'Fishgills Potion', 'potion', { stack: 8, tint: '#30a8f0' });
item('potion_jump', 'Springy Jump Potion', 'potion', { stack: 8, tint: '#60e050' });
item('potion_feather', 'Feather Fall Potion', 'potion', { stack: 8, tint: '#b8a0ff' });
item('potion_hearty', 'Hearty Potion', 'potion', { stack: 8, tint: '#ff4a6a' });
item('potion_tough', 'Toughskin Potion', 'potion', { stack: 8, tint: '#b07a3a' });
item('potion_star', 'Starshine Potion', 'potion', { stack: 8, tint: '#ffe040' });
// ---- home (furniture in blocks.ts ids 76-79 and 92-99): coloured couches, curtains and painted walls, paint and
// wallpaper. Appended last so every older id stays put. One item per colour, in WOOL_COLORS order.
export const PAINT_HEX: Record<string, string> = {
  white: '#f4f1ea', red: '#d0383e', orange: '#f0902e', yellow: '#f4d440', lime: '#8ed44a', green: '#3e9048',
  cyan: '#30b4bc', blue: '#3e60d0', purple: '#8e46c4', pink: '#f4a0c4', brown: '#8a5a36', black: '#34343c',
};
const cname = (c: string) => c[0].toUpperCase() + c.slice(1);
WOOL_COLORS.forEach((c, i) => item(`painted_wall_${c}`, `${cname(c)} Painted Wall`, 'block', { places: B.painted_wall, placeMeta: i }));
WOOL_COLORS.forEach((c, i) => item(`couch_${c}`, `${cname(c)} Couch`, 'block', { places: B.couch, placeMeta: i << 2, fuel: 10 }));
WOOL_COLORS.forEach((c, i) => item(`curtain_${c}`, `${cname(c)} Curtains`, 'block', { places: B.curtain, placeMeta: i << 4, fuel: 5 }));
WOOL_COLORS.forEach(c => item(`paint_${c}`, `${cname(c)} Paint`, 'paint_bucket', { stack: 1, uses: 24, tint: PAINT_HEX[c] }));
WOOL_COLORS.forEach(c => item(`wallpaper_${c}`, `${cname(c)} Wallpaper`, 'wallpaper_roll', { tint: PAINT_HEX[c] }));
/** The item a placed block gives back (coloured furniture and walls have one item per colour). */
export function itemOfBlock(id: number, meta: number): number {
  const c = WOOL_COLORS[id === B.couch ? (meta >> 2) & 15 : id === B.curtain ? meta >> 4 : meta & 15] ?? 'white';
  if (id === B.couch) return I[`couch_${c}`];
  if (id === B.curtain) return I[`curtain_${c}`];
  if (id === B.painted_wall || id === B.wallpaper) return I[`painted_wall_${c}`];
  if (id === B.stove_lit) return B.stove;
  return id;
}
// ---- farming (farming.ts): vegetables, seeds, sugar, berries and eggs. Appended so every older id stays put.
// Carrots, potatoes and berries are food you can also plant (tap farmland or grass with them; hold to eat).
item('carrot', 'Carrot', 'carrot', { food: { hunger: 3 } });
item('potato', 'Potato', 'potato', { food: { hunger: 1 } });
item('pumpkin_seeds', 'Pumpkin Seeds', 'pumpkin_seeds');
item('melon_seeds', 'Melon Seeds', 'melon_seeds');
item('sugar', 'Sugar', 'sugar');
item('berries', 'Berries', 'berries', { food: { hunger: 2 } });
item('egg', 'Egg', 'egg', { stack: 16 });
item('toasted_mushroom', 'Toasted Mushroom', 'mushroom_item', { food: { hunger: 4 } });
// the old 'baked_potato' item was a toasted mushroom; now that potatoes grow it's a real Baked Potato
// (mushrooms smelt into the new Toasted Mushroom instead, recipes.ts)
ITEMS[I.baked_potato].name = 'Baked Potato';
ITEMS[I.baked_potato].icon = 'baked_potato';
ITEMS[I.baked_potato].food = { hunger: 6 };
// ---- horses (horses.ts): a saddle to ride a tamed horse, and iron armour for it. Appended last so every older id stays put.
item('saddle', 'Saddle', 'saddle', { stack: 1 });
item('horse_armor', 'Horse Armour', 'horse_armor', { stack: 1 });
// ---- the wardrobe (clothesData.ts, avatar.ts, ui/wardrobe.ts): cotton, and clothes made from it at the Loom.
// Appended last so every older id stays put. Clothes don't stack: `d` holds each one's colour.
item('cotton_seeds', 'Cotton Seeds', 'cotton_seeds', { places: B.cotton_plant });
item('cotton', 'Cotton', 'cotton_ball');
CLOTHES.forEach((c, i) => item(c.key, c.name, `cloth_${c.look}`, { stack: 1, cloth: { slot: c.slot, i } }));
// ---- pets (pets.ts): a bone (Mudlumps drop them) tames puppies. Appended last so every older id stays put.
item('bone', 'Bone', 'bone');
// ---- the sea (sea.ts, fishing.ts, boats.ts): fish to catch and cook, a fishing rod, and a boat of each wood.
// Appended last so every older id stays put. `raw_fish` is what tames a cat (pets.ts).
item('raw_fish', 'Raw Fish', 'fish_item', { food: { hunger: 2 }, tint: '#8aa8c0' });
item('cooked_fish', 'Cooked Fish', 'fish_cooked', { food: { hunger: 6 } });
item('tropical_fish', 'Reef Darter', 'fish_tropical', { food: { hunger: 1 } });
item('fishing_rod', 'Fishing Rod', 'fishing_rod', { stack: 1, uses: 64, fuel: 10 });
/** Boats: one item per wood, in BOAT_WOODS order (boats.ts keeps the index as the boat's wood). */
export const BOAT_WOODS: [string, string, string][] = [['oak', 'Oak', '#b08850'], ['birch', 'Birch', '#e0cf98'], ['pine', 'Pine', '#7a5a34'],
  ['jungle', 'Jungle', '#b0703e'], ['sunwood', 'Sunwood', '#c8743a'], ['blossom', 'Blossom', '#e8a8b0']];
BOAT_WOODS.forEach(([k, n, c]) => item(`boat_${k}`, `${n} Boat`, 'boat', { stack: 1, tint: c, fuel: 20 }));

// ---- carts (carts.ts): ride the Rail Track. Appended last so every older id stays put.
item('cart', 'Cart', 'cart', { stack: 1 });
item('chest_cart', 'Chest Cart', 'chest_cart', { stack: 1 });
item('engine_cart', 'Puffer Engine', 'engine_cart', { stack: 1 });

export const itemDef = (id: number): ItemDef => ITEMS[id] ?? ITEMS[0];
export const isBlockItem = (id: number) => id > 0 && id < 256;
export const itemName = (id: number) => itemDef(id).name;
export const maxStack = (id: number) => itemDef(id).stack;
export const fuelOf = (id: number) => itemDef(id).fuel ?? (isBlockItem(id) ? block(id).fuel : 0);

/** Item ids for a "tag" used in recipes: any planks, any log, any wool. */
export const TAGS: Record<string, number[]> = {
  planks: [B.oak_planks, B.birch_planks, B.pine_planks, B.crystalwood_planks, B.jungle_planks, B.sunwood_planks, B.blossom_planks],
  log: [B.oak_log, B.birch_log, B.pine_log, B.peeled_oak_log, B.peeled_birch_log, B.peeled_pine_log, B.crystalwood_log,
    B.jungle_log, B.sunwood_log, B.blossom_log, B.peeled_jungle_log, B.peeled_sunwood_log, B.peeled_blossom_log],
  wool: BLOCKS.filter(b => b && b.key.startsWith('wool_')).map(b => b.id),
  cobbles: [B.cobble, B.mossy_cobble],
  meat_raw: [I.raw_meat, I.raw_chicken],
  fish: [I.raw_fish, I.cooked_fish, I.tropical_fish],
  flower: [B.red_flower, B.yellow_flower, B.blue_flower, B.pink_tulip, B.orange_tulip, B.daisy],
};
/** Clothing items, by their index in CLOTHES. */
export const CLOTH_ITEMS: number[] = CLOTHES.map(c => I[c.key]);
