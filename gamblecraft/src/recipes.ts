// Crafting and smelting. Recipes are drawn as grids (rows of letters) so the recipe book can show
// the pattern, but crafting just needs the ingredients: no fiddly dragging on a tablet.
// 2x2 recipes work anywhere; bigger ones need a workbench.

import { TERRACOTTA, WOOL_COLORS } from './blocks';
import { BOAT_WOODS, I, TAGS, TIERS, itemDef } from './items';
import { CLOTHES } from './clothesData';

export interface Recipe {
  id: number;
  out: number;
  count: number;
  grid: string[];
  /** letter -> item key, or #tag */
  key: Record<string, string>;
  bench: boolean;
  group: 'Basics' | 'Tools' | 'Armor' | 'Building' | 'Food' | 'Colors' | 'Useful' | 'Home' | 'Clothes';
  /** Made at a Loom (clothes): the Loom has to be close by instead of a workbench. */
  loom?: boolean;
}
export interface Smelt { input: number; out: number }

export const RECIPES: Recipe[] = [];
let rid = 0;
function r(out: string, count: number, group: Recipe['group'], grid: string[], key: Record<string, string>) {
  const outId = I[out];
  if (outId === undefined) throw new Error('unknown recipe output ' + out);
  for (const v of Object.values(key)) if (!v.startsWith('#') && I[v] === undefined) throw new Error('unknown ingredient ' + v);
  const bench = grid.length > 2 || grid.some(row => row.length > 2);
  RECIPES.push({ id: rid++, out: outId, count, grid, key, bench, group });
}

// ---- basics
r('oak_planks', 4, 'Basics', ['L'], { L: 'oak_log' });
r('birch_planks', 4, 'Basics', ['L'], { L: 'birch_log' });
r('pine_planks', 4, 'Basics', ['L'], { L: 'pine_log' });
r('oak_planks', 4, 'Basics', ['L'], { L: 'peeled_oak_log' });
r('birch_planks', 4, 'Basics', ['L'], { L: 'peeled_birch_log' });
r('pine_planks', 4, 'Basics', ['L'], { L: 'peeled_pine_log' });
r('stick', 4, 'Basics', ['P', 'P'], { P: '#planks' });
r('workbench', 1, 'Basics', ['PP', 'PP'], { P: '#planks' });
r('torch', 4, 'Basics', ['C', 'S'], { C: 'coal', S: 'stick' });
r('torch', 4, 'Basics', ['C', 'S'], { C: 'charcoal', S: 'stick' });
r('furnace', 1, 'Basics', ['CCC', 'C C', 'CCC'], { C: '#cobbles' });
r('chest', 1, 'Basics', ['PPP', 'P P', 'PPP'], { P: '#planks' });
r('bed_item', 1, 'Basics', ['WWW', 'PPP'], { W: '#wool', P: '#planks' });
// ---- tools and armor
const TOOL_GRIDS: Record<string, string[]> = {
  pick: ['MMM', ' S ', ' S '], axe: ['MM', 'MS', ' S'], shovel: ['M', 'S', 'S'], sword: ['M', 'M', 'S'], hoe: ['MM', ' S', ' S'],
};
const TOOL_MAT: Record<string, string> = { wood: '#planks', stone: '#cobbles', iron: 'iron_bar', gold: 'gold_bar', glimmer: 'glimmer' };
for (const t of TIERS) for (const [kind, grid] of Object.entries(TOOL_GRIDS)) r(`${t.key}_${kind}`, 1, 'Tools', grid, { M: TOOL_MAT[t.key], S: 'stick' });
r('bucket', 1, 'Tools', ['I I', ' I '], { I: 'iron_bar' });
const ARMOR_GRIDS: Record<string, string[]> = {
  helmet: ['MMM', 'M M'], chestplate: ['M M', 'MMM', 'MMM'], leggings: ['MMM', 'M M', 'M M'], boots: ['M M', 'M M'],
};
const ARMOR_MAT: Record<string, string> = { leather: 'leather', iron: 'iron_bar', gold: 'gold_bar', glimmer: 'glimmer' };
for (const [mat, ing] of Object.entries(ARMOR_MAT)) for (const [piece, grid] of Object.entries(ARMOR_GRIDS)) r(`${mat}_${piece}`, 1, 'Armor', grid, { M: ing });
// ---- building
r('stone_bricks', 4, 'Building', ['SS', 'SS'], { S: 'stone' });
r('polished_slate', 4, 'Building', ['SS', 'SS'], { S: 'slate' });
r('sandstone', 1, 'Building', ['SS', 'SS'], { S: 'sand' });
r('bricks', 1, 'Building', ['BB', 'BB'], { B: 'brick' });
r('clay', 1, 'Building', ['CC', 'CC'], { C: 'clay_ball' });
r('mossy_cobble', 1, 'Building', ['CG'], { C: 'cobble', G: 'tall_grass' });
r('cobble_slab', 6, 'Building', ['CCC'], { C: 'cobble' });
r('plank_slab', 6, 'Building', ['PPP'], { P: '#planks' });
r('brick_slab', 6, 'Building', ['SSS'], { S: 'stone_bricks' });
r('fence', 3, 'Building', ['PSP', 'PSP'], { P: '#planks', S: 'stick' });
r('door_item', 3, 'Building', ['PP', 'PP', 'PP'], { P: '#planks' });
r('bookshelf', 1, 'Building', ['PPP', 'BBB', 'PPP'], { P: '#planks', B: 'book' });
r('lamp', 1, 'Building', [' D ', 'DGD', ' D '], { D: 'sparkdust', G: 'glass' });
r('sparkstone', 1, 'Building', ['DD', 'DD'], { D: 'sparkdust' });
r('bounce', 1, 'Building', ['GG', 'GG'], { G: 'goo' });
r('hay', 1, 'Building', ['WWW', 'WWW', 'WWW'], { W: 'wheat_item' });
r('iron_block', 1, 'Building', ['III', 'III', 'III'], { I: 'iron_bar' });
r('gold_block', 1, 'Building', ['III', 'III', 'III'], { I: 'gold_bar' });
r('glimmer_block', 1, 'Building', ['III', 'III', 'III'], { I: 'glimmer' });
r('coal_block', 1, 'Building', ['III', 'III', 'III'], { I: 'coal' });
r('melon', 1, 'Building', ['MMM', 'MMM', 'MMM'], { M: 'melon_slice' });
r('wool_white', 1, 'Building', ['SS', 'SS'], { S: 'string' });
// ---- useful bits
r('iron_bar', 9, 'Useful', ['B'], { B: 'iron_block' });
r('gold_bar', 9, 'Useful', ['B'], { B: 'gold_block' });
r('glimmer', 9, 'Useful', ['B'], { B: 'glimmer_block' });
r('coal', 9, 'Useful', ['B'], { B: 'coal_block' });
r('wheat_item', 9, 'Useful', ['B'], { B: 'hay' });
r('paper', 3, 'Useful', ['WWW'], { W: 'wheat_item' });
r('book', 1, 'Useful', ['PP', 'PL'], { P: 'paper', L: 'leather' });
r('bowl', 4, 'Useful', ['P P', ' P '], { P: '#planks' });
// ---- the other worlds (portal.ts): a frame of Glowcap Bricks opens the way to the Underglow
r('glowcap_bricks', 4, 'Building', [' S ', 'SGS', ' S '], { S: 'polished_slate', G: 'glowshroom' });
r('crystalwood_planks', 4, 'Basics', ['L'], { L: 'crystalwood_log' });
r('duskstone_bricks', 4, 'Building', ['SS', 'SS'], { S: 'duskstone' });
r('starlite_block', 1, 'Building', ['III', 'III', 'III'], { I: 'starlite' });
r('starlite', 9, 'Useful', ['B'], { B: 'starlite_block' });
r('emberite_block', 1, 'Building', ['III', 'III', 'III'], { I: 'emberite' });
r('emberite', 9, 'Useful', ['B'], { B: 'emberite_block' });
for (const [kind, grid] of Object.entries(TOOL_GRIDS)) r(`starlite_${kind}`, 1, 'Tools', grid, { M: 'starlite', S: 'stick' });
// ---- food
r('bread', 1, 'Food', ['WWW'], { W: 'wheat_item' });
r('cookie', 4, 'Food', ['WAW'], { W: 'wheat_item', A: 'apple' });
r('pumpkin_pie', 1, 'Food', ['PW'], { P: 'pumpkin', W: 'wheat_item' });
r('mushroom_stew', 1, 'Food', ['RB', 'O '], { R: 'red_mushroom', B: 'brown_mushroom', O: 'bowl' });
r('golden_apple', 1, 'Food', ['GGG', 'GAG', 'GGG'], { G: 'gold_bar', A: 'apple' });
// ---- colours: dyes from flowers, then dye white wool
r('dye_red', 2, 'Colors', ['F'], { F: 'red_flower' });
r('dye_yellow', 2, 'Colors', ['F'], { F: 'yellow_flower' });
r('dye_blue', 2, 'Colors', ['F'], { F: 'blue_flower' });
r('dye_white', 2, 'Colors', ['C'], { C: 'clay_ball' });
r('dye_black', 2, 'Colors', ['C'], { C: 'coal' });
const MIX: Record<string, string[]> = {
  red: ['dye_red'], yellow: ['dye_yellow'], blue: ['dye_blue'], black: ['dye_black'],
  orange: ['dye_red', 'dye_yellow'], green: ['dye_yellow', 'dye_blue'], purple: ['dye_red', 'dye_blue'], pink: ['dye_red', 'dye_white'],
  lime: ['dye_yellow', 'dye_white'], cyan: ['dye_blue', 'dye_white'], brown: ['dye_red', 'dye_black'],
};
for (const c of WOOL_COLORS) {
  const dyes = MIX[c];
  if (!dyes) continue;
  const key: Record<string, string> = { W: 'wool_white' };
  const row = dyes.map((d, i) => { key[String.fromCharCode(65 + i)] = d; return String.fromCharCode(65 + i); }).join('');
  r(`wool_${c}`, 1, 'Colors', ['W' + row], key);
}

// ---- steps, ladders, windows, hatches, lamps, planters, flowers and decorative stones
for (const [out, mat] of [['cobble_steps', 'cobble'], ['oak_steps', 'oak_planks'], ['birch_steps', 'birch_planks'], ['pine_steps', 'pine_planks'],
  ['stone_brick_steps', 'stone_bricks'], ['brick_steps', 'bricks'], ['sandstone_steps', 'sandstone']]) r(out, 4, 'Building', ['M ', 'MM'], { M: mat });
r('ladder', 4, 'Useful', ['S S', 'SPS', 'S S'], { S: 'stick', P: '#planks' });
r('window_pane', 4, 'Building', ['GSG'], { G: 'glass', S: 'stick' });
for (const c of WOOL_COLORS) {
  const dyes = c === 'white' ? ['dye_white'] : MIX[c];
  const key: Record<string, string> = { G: 'glass' };
  const row = dyes.map((d, i) => { key[String.fromCharCode(65 + i)] = d; return String.fromCharCode(65 + i); }).join('');
  r(`tinted_glass_${c}`, 2, 'Colors', ['GG', row], key);
}
r('hatch', 2, 'Building', ['SPS', 'PPP'], { S: 'stick', P: '#planks' });
r('hanging_lamp', 2, 'Useful', ['I', 'T', 'I'], { I: 'iron_bar', T: 'torch' });
r('planter', 2, 'Useful', ['B B', 'BBB'], { B: 'brick' });
r('dye_red', 2, 'Colors', ['F'], { F: 'pink_tulip' });
r('dye_yellow', 2, 'Colors', ['F'], { F: 'orange_tulip' });
r('dye_white', 2, 'Colors', ['F'], { F: 'daisy' });
r('dye_yellow', 4, 'Colors', ['F'], { F: 'sunflower' });
r('polished_rosestone', 4, 'Building', ['SS', 'SS'], { S: 'rosestone' });
r('polished_ashstone', 4, 'Building', ['SS', 'SS'], { S: 'ashstone' });
r('polished_chalkstone', 4, 'Building', ['SS', 'SS'], { S: 'chalkstone' });
r('mossy_stone_bricks', 1, 'Building', ['SL'], { S: 'stone_bricks', L: 'oak_leaves' });
r('mossy_stone_bricks', 1, 'Building', ['SG'], { S: 'stone_bricks', G: 'tall_grass' });

// ---- gear (game.ts: shearing, the bow, blocking; arrows.ts: arrows in flight)
r('shears', 1, 'Tools', [' I', 'I '], { I: 'iron_bar' });
r('bow', 1, 'Tools', [' SW', 'S W', ' SW'], { S: 'stick', W: 'string' });
r('arrow', 4, 'Tools', ['C', 'S', 'F'], { C: 'cobble', S: 'stick', F: 'feather' });
r('shield', 1, 'Tools', ['PIP', 'PPP', ' P '], { P: '#planks', I: 'iron_bar' });
// ---- new biomes: the three new woods, and terracotta dyed in the mesa's colours
for (const k of ['jungle', 'sunwood', 'blossom']) {
  r(`${k}_planks`, 4, 'Basics', ['L'], { L: `${k}_log` });
  r(`${k}_planks`, 4, 'Basics', ['L'], { L: `peeled_${k}_log` });
  r(`${k}_steps`, 4, 'Building', ['M ', 'MM'], { M: `${k}_planks` });
}
const CLAY_DYES: Record<string, string[]> = {
  red: ['dye_red'], orange: ['dye_red', 'dye_yellow'], yellow: ['dye_yellow'], white: ['dye_white'],
  brown: ['dye_red', 'dye_black'], light_gray: ['dye_white', 'dye_black'], pink: ['dye_red', 'dye_white'],
};
for (const [c] of TERRACOTTA) {
  const key: Record<string, string> = { T: 'terracotta' };
  const row = CLAY_DYES[c].map((d, i) => { key[String.fromCharCode(65 + i)] = d; return String.fromCharCode(65 + i); }).join('');
  r(`terracotta_${c}`, 4, 'Colors', ['TT', 'TT', row], key);
}
// ---- horses (horses.ts): a saddle to ride a tamed horse, iron armour padded with wool
r('saddle', 1, 'Useful', ['LLL', ' I '], { L: 'leather', I: 'iron_bar' });
r('horse_armor', 1, 'Useful', ['  I', 'IWI', 'III'], { I: 'iron_bar', W: '#wool' });

// ---- home: furniture, paint and wallpaper (game.ts: sitting, storage, painting; world.ts: the stove)
r('table', 1, 'Home', ['PPP', 'S S'], { P: '#planks', S: 'stick' });
r('chair', 2, 'Home', ['S  ', 'PPP', 'S S'], { P: '#planks', S: 'stick' });
r('cupboard', 1, 'Home', ['PSP', 'PCP', 'PSP'], { P: '#planks', S: 'stick', C: 'chest' });
r('night_stand', 1, 'Home', [' T ', 'PPP', 'P P'], { P: '#planks', T: 'torch' });
r('desk', 1, 'Home', ['PPP', 'B S'], { P: '#planks', B: 'book', S: 'stick' });
r('fridge', 1, 'Home', ['II', 'IC', 'II'], { I: 'iron_bar', C: 'chest' });
r('stove', 1, 'Home', ['III', 'CFC'], { I: 'iron_bar', C: '#cobbles', F: 'furnace' });
/** The dyes for each colour (white wool and paper need White Dye too). */
const dyesFor = (c: string) => (c === 'white' ? ['dye_white'] : MIX[c]);
const dyeRow = (c: string, key: Record<string, string>) => dyesFor(c).map((d, i) => { key[String.fromCharCode(65 + i)] = d; return String.fromCharCode(65 + i); }).join('');
for (const c of WOOL_COLORS) {
  r(`couch_${c}`, 2, 'Home', ['W W', 'WWW', 'S S'], { W: `wool_${c}`, S: 'stick' });
  r(`curtain_${c}`, 2, 'Home', ['S', 'W', 'W'], { W: `wool_${c}`, S: 'stick' });
  const pw: Record<string, string> = { P: '#planks' };
  r(`painted_wall_${c}`, 6, 'Home', ['PPP', 'PPP', dyeRow(c, pw)], pw);
  const pb: Record<string, string> = { U: 'bucket' };
  r(`paint_${c}`, 1, 'Home', ['U', dyeRow(c, pb)], pb);
  const wp: Record<string, string> = { P: 'paper' };
  r(`wallpaper_${c}`, 6, 'Home', ['PPP', dyeRow(c, wp)], wp);
}
// ---- farming (farming.ts): seeds from pumpkins and melons, sugar and paper from sugar cane, cake and cookies
r('pumpkin_seeds', 4, 'Food', ['P'], { P: 'pumpkin' });
r('melon_seeds', 1, 'Food', ['M'], { M: 'melon_slice' });
r('sugar', 1, 'Food', ['C'], { C: 'sugar_cane' });
r('paper', 3, 'Useful', ['CCC'], { C: 'sugar_cane' });
r('cake', 1, 'Food', ['SES', 'WWW'], { S: 'sugar', E: 'egg', W: 'wheat_item' });
r('cookie', 8, 'Food', ['WSW', ' E '], { W: 'wheat_item', S: 'sugar', E: 'egg' });

// ---- the wardrobe: a Loom weaves clothes from cotton (and wool, leather, string, gold for the fancy ones); the Sink dyes them
r('loom', 1, 'Useful', ['SSS', 'WWW', 'PPP'], { S: 'stick', W: 'string', P: '#planks' });
r('sink', 1, 'Useful', ['CIC', 'CCC'], { C: '#cobbles', I: 'iron_bar' });
r('string', 2, 'Basics', ['CC'], { C: 'cotton' });
for (const c of CLOTHES) {
  r(c.key, 1, 'Clothes', c.grid, c.ing);
  RECIPES[RECIPES.length - 1].loom = true;
}

// ---- the sea (fishing.ts, boats.ts): a fishing rod, and a boat from five planks of one wood
r('fishing_rod', 1, 'Tools', ['  S', ' SL', 'S L'], { S: 'stick', L: 'string' });
for (const [k] of BOAT_WOODS) r(`boat_${k}`, 1, 'Useful', ['P P', 'PPP'], { P: `${k}_planks` });
// ---- rails and carts (rails.ts, carts.ts)
r('rail', 8, 'Useful', ['ISI', 'ISI'], { I: 'iron_bar', S: 'stick' });
r('boost_rail', 6, 'Useful', ['GDG', 'GSG'], { G: 'gold_bar', D: 'sparkdust', S: 'stick' });
r('brake_rail', 4, 'Useful', ['ICI', 'ISI'], { I: 'iron_bar', C: '#cobbles', S: 'stick' });
r('cart', 1, 'Useful', ['IPI', 'III'], { I: 'iron_bar', P: '#planks' });
r('chest_cart', 1, 'Useful', ['C', 'K'], { C: 'chest', K: 'cart' });
r('engine_cart', 1, 'Useful', ['IFI', ' K '], { I: 'iron_bar', F: 'furnace', K: 'cart' });

export const SMELTS: Smelt[] = [
  ['iron_ore', 'iron_bar'], ['gold_ore', 'gold_bar'], ['sand', 'glass'], ['cobble', 'stone'], ['clay_ball', 'brick'],
  ['oak_log', 'charcoal'], ['birch_log', 'charcoal'], ['pine_log', 'charcoal'],
  ['peeled_oak_log', 'charcoal'], ['peeled_birch_log', 'charcoal'], ['peeled_pine_log', 'charcoal'], ['raw_meat', 'cooked_meat'],
  ['raw_chicken', 'cooked_chicken'], ['red_mushroom', 'toasted_mushroom'], ['brown_mushroom', 'toasted_mushroom'], ['potato', 'baked_potato'],
  ['clay', 'terracotta'], ['stone', 'slate'], ['crystalwood_log', 'charcoal'],
  ['jungle_log', 'charcoal'], ['sunwood_log', 'charcoal'], ['blossom_log', 'charcoal'],
  ['peeled_jungle_log', 'charcoal'], ['peeled_sunwood_log', 'charcoal'], ['peeled_blossom_log', 'charcoal'], ['red_sand', 'glass'],
  ['terracotta', 'glazed_terracotta'], ...TERRACOTTA.map(([c]) => [`terracotta_${c}`, `glazed_terracotta_${c}`]),
].map(([a, b]) => ({ input: I[a], out: I[b] }));
SMELTS.push({ input: I.stone_bricks, out: I.cracked_stone_bricks });
SMELTS.push({ input: I.raw_fish, out: I.cooked_fish }, { input: I.tropical_fish, out: I.cooked_fish }); // the sea (fishing.ts)
export const smeltOf = (id: number) => SMELTS.find(s => s.input === id);

/** Seconds to smelt one item. */
export const SMELT_TIME = 4;
/** The stove (blocks.ts) only cooks food, and twice as fast as a furnace. */
export const STOVE_SPEED = 2;
export const cookOf = (id: number, stove?: boolean) => { const s = smeltOf(id); return s && (!stove || itemDef(s.out).food) ? s : undefined; };
export const cookTime = (stove?: boolean) => (stove ? SMELT_TIME / STOVE_SPEED : SMELT_TIME);

/** The item ids a recipe letter accepts. */
export function accepts(v: string): number[] {
  return v.startsWith('#') ? TAGS[v.slice(1)] : [I[v]];
}
/** Total ingredients of a recipe: list of [accepted ids, count]. */
export function needs(rc: Recipe): { ids: number[]; n: number; label: string }[] {
  const counts: Record<string, number> = {};
  for (const row of rc.grid) for (const ch of row) if (ch !== ' ') counts[ch] = (counts[ch] ?? 0) + 1;
  return Object.entries(counts).map(([ch, n]) => ({ ids: accepts(rc.key[ch]), n, label: rc.key[ch] }));
}
