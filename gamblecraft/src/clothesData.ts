// Clothes, hair and looks: plain data (no imports), shared by items.ts (the clothing items), recipes.ts
// (Loom recipes), textures.ts (their icons), avatar.ts (how they look on you) and the wardrobe menus.
//
// One item per design (a T-Shirt, a Top Hat...); its colour is data: the stack's `d` field holds the
// colour's index in CLOTH_COLORS (clothes don't wear out and don't stack, so `d` is free). No `d` means
// the design's own colour. Clothing is only for looks: armour still protects, and is drawn over it.

export type ClothSlot = 'hat' | 'shirt' | 'jacket' | 'pants' | 'gloves' | 'shoes';
/** The wardrobe's slots, in the order of `inv.wear`. */
export const WEAR_SLOTS: ClothSlot[] = ['hat', 'shirt', 'jacket', 'pants', 'gloves', 'shoes'];
export const WEAR_NAMES: Record<ClothSlot, string> = { hat: 'Hat', shirt: 'Top', jacket: 'Jacket', pants: 'Bottoms', gloves: 'Gloves', shoes: 'Shoes' };
export const WEAR_ICONS: Record<ClothSlot, string> = { hat: '🎩', shirt: '👕', jacket: '🧥', pants: '👖', gloves: '🧤', shoes: '👟' };

/** Fabric colours, the same twelve as wool (index = colour in a clothing stack's `d`). */
export const CLOTH_COLORS: { key: string; name: string; hex: number }[] = [
  { key: 'white', name: 'White', hex: 0xf2f0ec }, { key: 'red', name: 'Red', hex: 0xd8343a }, { key: 'orange', name: 'Orange', hex: 0xf08a2a },
  { key: 'yellow', name: 'Yellow', hex: 0xf8d038 }, { key: 'lime', name: 'Lime', hex: 0x8ad83a }, { key: 'green', name: 'Green', hex: 0x3a8a3e },
  { key: 'cyan', name: 'Cyan', hex: 0x3ab8c8 }, { key: 'blue', name: 'Blue', hex: 0x3a5ad8 }, { key: 'purple', name: 'Purple', hex: 0x8a4ac8 },
  { key: 'pink', name: 'Pink', hex: 0xf08ab8 }, { key: 'brown', name: 'Brown', hex: 0x8a5a34 }, { key: 'black', name: 'Black', hex: 0x2c2c36 },
];
export const C = Object.fromEntries(CLOTH_COLORS.map((c, i) => [c.key, i])) as Record<string, number>;
/** The dyes a colour takes at the Sink (the same mixes as dyed wool). */
export const DYE_MIX: string[][] = [
  ['dye_white'], ['dye_red'], ['dye_red', 'dye_yellow'], ['dye_yellow'], ['dye_yellow', 'dye_white'], ['dye_yellow', 'dye_blue'],
  ['dye_blue', 'dye_white'], ['dye_blue'], ['dye_red', 'dye_blue'], ['dye_red', 'dye_white'], ['dye_red', 'dye_black'], ['dye_black'],
];

export interface ClothDef {
  key: string; name: string; slot: ClothSlot;
  /** The design (how avatar.ts draws it; also the item's icon in textures.ts). */
  look: string;
  /** Its colour when made (index into CLOTH_COLORS). */
  color: number;
  /** Mansion clothes: gold trim and sparkle. */
  fancy: boolean;
  /** Made at a Loom: rows of letters and what each letter is (an item key, or #tag). */
  grid: string[]; ing: Record<string, string>;
}
const c = (key: string, name: string, slot: ClothSlot, look: string, color: number, fancy: boolean, grid: string[], ing: Record<string, string>): ClothDef =>
  ({ key: `cl_${key}`, name, slot, look, color, fancy, grid, ing });
const CO = 'cotton', ST = 'string', LE = 'leather', GO = 'gold_bar', WO = '#wool', SP = 'sparkdust';

/** Every piece of clothing. Append only: the order is part of the multiplayer look message. */
export const CLOTHES: ClothDef[] = [
  // ---- hats
  c('cap', 'Baseball Cap', 'hat', 'cap', C.red, false, ['CCC', 'C  '], { C: CO }),
  c('sunhat', 'Sun Hat', 'hat', 'sunhat', C.yellow, false, [' C ', 'CSC'], { C: CO, S: ST }),
  c('beanie', 'Woolly Beanie', 'hat', 'beanie', C.blue, false, ['WWW', 'W W'], { W: WO }),
  c('flowercrown', 'Flower Crown', 'hat', 'flowercrown', C.pink, false, ['FFF', 'C C'], { F: '#flower', C: CO }),
  c('tophat', 'Top Hat', 'hat', 'tophat', C.black, true, [' W ', ' W ', 'WGW'], { W: WO, G: GO }),
  c('tiara', 'Sparkly Tiara', 'hat', 'tiara', C.pink, true, ['GDG', 'G G'], { G: GO, D: 'glimmer' }),
  c('crown', 'Royal Crown', 'hat', 'crown', C.red, true, ['GDG', 'GGG', ' W '], { G: GO, D: 'glimmer', W: WO }),
  // ---- tops
  c('tshirt', 'T-Shirt', 'shirt', 'tshirt', C.white, false, ['C C', 'CCC'], { C: CO }),
  c('striped', 'Striped Top', 'shirt', 'striped', C.red, false, ['C C', 'CWC', 'CCC'], { C: CO, W: WO }),
  c('blouse', 'Frilly Blouse', 'shirt', 'blouse', C.pink, false, ['C C', 'CSC', 'CCC'], { C: CO, S: ST }),
  c('sweater', 'Cozy Sweater', 'shirt', 'sweater', C.green, false, ['W W', 'WWW', 'WWW'], { W: WO }),
  c('sundress', 'Sundress', 'shirt', 'sundress', C.yellow, false, ['S S', 'CCC', 'CCC'], { C: CO, S: ST }),
  c('silkshirt', 'Silk Shirt', 'shirt', 'silkshirt', C.white, true, ['S S', 'SGS', 'SSS'], { S: ST, G: GO }),
  c('gown', 'Ball Gown', 'shirt', 'gown', C.purple, true, ['SGS', 'CPC', 'CCC'], { S: ST, G: GO, C: CO, P: SP }),
  // ---- jackets
  c('hoodie', 'Hoodie', 'jacket', 'hoodie', C.blue, false, ['C C', 'CCC', 'CSC'], { C: CO, S: ST }),
  c('denim', 'Denim Jacket', 'jacket', 'denim', C.blue, false, ['C C', 'CBC', 'CCC'], { C: CO, B: 'dye_blue' }),
  c('raincoat', 'Raincoat', 'jacket', 'raincoat', C.yellow, false, ['C C', 'CLC', 'CLC'], { C: CO, L: LE }),
  c('cardigan', 'Cardigan', 'jacket', 'cardigan', C.pink, false, ['W W', 'WWW', 'W W'], { W: WO }),
  c('tuxedo', 'Tuxedo Jacket', 'jacket', 'tuxedo', C.black, true, ['W W', 'WGW', 'WWW'], { W: WO, G: GO }),
  c('cape', 'Velvet Cape', 'jacket', 'cape', C.red, true, ['WGW', 'WWW', 'WWW'], { W: WO, G: GO }),
  // ---- bottoms
  c('jeans', 'Jeans', 'pants', 'jeans', C.blue, false, ['CBC', 'C C', 'C C'], { C: CO, B: 'dye_blue' }),
  c('shorts', 'Shorts', 'pants', 'shorts', C.brown, false, ['CCC', 'C C'], { C: CO }),
  c('overalls', 'Overalls', 'pants', 'overalls', C.blue, false, ['C C', 'CCC', 'C C'], { C: CO }),
  c('skirt', 'Twirly Skirt', 'pants', 'skirt', C.pink, false, [' S ', 'CCC'], { C: CO, S: ST }),
  c('leggings', 'Leggings', 'pants', 'leggings', C.purple, false, ['CSC', 'C C', 'C C'], { C: CO, S: ST }),
  c('tuxpants', 'Tuxedo Trousers', 'pants', 'tuxpants', C.black, true, ['WGW', 'W W', 'W W'], { W: WO, G: GO }),
  c('tutu', 'Sparkle Tutu', 'pants', 'tutu', C.pink, true, ['SPS', 'SSS'], { S: ST, P: SP }),
  // ---- shoes
  c('sneakers', 'Sneakers', 'shoes', 'sneakers', C.white, false, ['C C', 'L L'], { C: CO, L: LE }),
  c('boots', 'Rain Boots', 'shoes', 'boots', C.red, false, ['L L', 'L L'], { L: LE }),
  c('sandals', 'Sandals', 'shoes', 'sandals', C.brown, false, ['LSL'], { L: LE, S: ST }),
  c('ballet', 'Ballet Slippers', 'shoes', 'ballet', C.pink, true, ['S S', 'CPC'], { S: ST, C: CO, P: SP }),
  c('dressshoes', 'Dress Shoes', 'shoes', 'dressshoes', C.black, true, ['L L', 'LGL'], { L: LE, G: GO }),
  // ---- gloves
  c('mittens', 'Mittens', 'gloves', 'mittens', C.red, false, ['W W', 'W W'], { W: WO }),
  c('workgloves', 'Garden Gloves', 'gloves', 'workgloves', C.green, false, ['C C', 'L L'], { C: CO, L: LE }),
  c('satin', 'Satin Gloves', 'gloves', 'satin', C.white, true, ['S S', 'SGS', 'S S'], { S: ST, G: GO }),
];
export const CLOTH_BY_KEY: Record<string, ClothDef> = Object.fromEntries(CLOTHES.map(d => [d.key, d]));
/** Village chests: everyday clothes, any colour (rolled per chest). */
export const NORMAL_CLOTHES = CLOTHES.filter(d => !d.fancy).map(d => d.key);
export const FANCY_CLOTHES = CLOTHES.filter(d => d.fancy).map(d => d.key);

// ---------------------------------------------------------------- hair, skin, boy or girl
export const HAIR_STYLES: { key: string; name: string; icon: string }[] = [
  { key: 'short', name: 'Short', icon: '🙂' }, { key: 'spiky', name: 'Spiky', icon: '⚡' }, { key: 'buzz', name: 'Buzz Cut', icon: '🪒' },
  { key: 'bob', name: 'Bob', icon: '💁' }, { key: 'ponytail', name: 'Ponytail', icon: '🎀' }, { key: 'pigtails', name: 'Pigtails', icon: '👧' },
  { key: 'braids', name: 'Braids', icon: '🧶' }, { key: 'bun', name: 'Bun', icon: '🍩' }, { key: 'long', name: 'Long & Straight', icon: '💇' },
  { key: 'curly', name: 'Long & Curly', icon: '🌀' }, { key: 'afro', name: 'Afro', icon: '☁️' }, { key: 'mohawk', name: 'Mohawk', icon: '🦔' },
];
export const HAIR_COLORS: { name: string; hex: number }[] = [
  { name: 'Black', hex: 0x231c1e }, { name: 'Dark Brown', hex: 0x4a3020 }, { name: 'Brown', hex: 0x7a4e2c }, { name: 'Auburn', hex: 0x8e3a24 },
  { name: 'Ginger', hex: 0xd0702c }, { name: 'Blonde', hex: 0xe8c060 }, { name: 'Platinum', hex: 0xf0e6c8 }, { name: 'Silver', hex: 0xc4c8d0 },
  { name: 'Bubblegum', hex: 0xf07ab8 }, { name: 'Sky Blue', hex: 0x5aa8f0 }, { name: 'Lavender', hex: 0xa880e0 }, { name: 'Mint', hex: 0x6ad8b0 },
];
export const SKIN_TONES = [0xf6d6bc, 0xf0c8a0, 0xd8a47a, 0xb87a50, 0x8d5a3b, 0x5e3a26];
/** Your looks (kept in settings, so they're the same in every world). hair -1: the default for boy or girl. */
export interface Look { girl: boolean; skin: number; hair: number; hc: number }
export const defaultLook = (): Look => ({ girl: false, skin: 1, hair: -1, hc: 2 });
export const hairOf = (l: Look) => (l.hair >= 0 && l.hair < HAIR_STYLES.length ? l.hair : l.girl ? 8 : 0);

/** Armour drawn over clothes: index + 1 in an appearance (0 = none). */
export const ARMOR_LOOKS: { key: string; hex: number; trim: number }[] = [
  { key: 'leather', hex: 0xa0683b, trim: 0x6a4020 }, { key: 'iron', hex: 0xd4d6de, trim: 0x8a8e9a },
  { key: 'gold', hex: 0xf8cc3a, trim: 0xb88a18 }, { key: 'glimmer', hex: 0x6ad8f0, trim: 0x2a8ab0 },
];

// ---------------------------------------------------------------- item icons (16 x 16; m = the colour, M darker, L lighter)
// g gold, G dark gold, s sparkle, k near-black, w white, e skin-free details. Drawn with an outline in textures.ts.
export const CLOTH_ART: Record<string, { rows: string[]; pal?: Record<string, string> }> = {
  cap: { rows: ['', '', '', '', '.....LLLLL', '....LmmmmmM', '...LmmmwmmmM', '...mmmmmmmmM', '...mmmmmmmmMmmm', '...MMMMMMMMMMMM'] },
  sunhat: { rows: ['', '', '', '', '.....LLLLLL', '....LmmmmmmM', '....mmmmmmmM', '....rrrrrrrr', '.LLLmmmmmmmmMMM', 'LmmmmmmmmmmmmmmM', '.MMMMMMMMMMMMMM'], pal: { r: '#e05a6a' } },
  beanie: { rows: ['', '', '.......ww', '......wwww', '.......ww', '.....LLLLL', '....LmmmmmM', '...LmMmMmMmM', '...mmMmMmMmM', '...mmMmMmMmM', '...LLLLLLLLL', '...MMMMMMMMM'] },
  flowercrown: { rows: ['', '', '', '', '', '', '..m.....y.....m', '.mym...mym...mym', '..mf.f.fmf.f.fm', '...ffffffffffff', '....fffffffff'], pal: { y: '#ffe060', f: '#4a9a3a' } },
  tophat: { rows: ['', '....kkkkkkk', '....kKKkkkk', '....kKkkkkk', '....kKkkkkk', '....kkkkkkk', '....kkkkkkk', '....ggggggg', '....GGGGGGG', '.kkkkkkkkkkkkk', '..kkkkkkkkkkk'], pal: { k: '#2a2a34', K: '#52526a', g: '#ffd23d', G: '#c89820' } },
  tiara: { rows: ['', '', '', '', '.......s', '......gmg', '..s..gmLmg..s', '..g.gmmmmmg.g', '.ggggggggggggg', '.GGGGGGGGGGGGG'], pal: { g: '#ffd23d', G: '#c89820', s: '#ffffff' } },
  crown: { rows: ['', '', '', '..g...g...g', '..gg.ggg.gg', '..ggggggggg', '..gmgggmggg', '..gLmgmLmgg', '..ggggggggg', '..GGGGGGGGG', '...mmmmmmm'], pal: { g: '#ffd23d', G: '#c89820' } },
  tshirt: { rows: ['', '', '..LLL..LLL', '.LmmmwwmmmM', 'LmmmmmmmmmmM', 'mmmmmmmmmmmM', '.M.mmmmmmM.M', '...mmmmmmM', '...mmmmmmM', '...mmmmmmM', '...MMMMMMM'] },
  striped: { rows: ['', '', '..LLL..LLL', '.LmmmwwmmmM', 'Lwwwwwwwwwww', 'mmmmmmmmmmmM', '.M.wwwwwwM.M', '...mmmmmmM', '...wwwwwwM', '...mmmmmmM', '...MMMMMMM'] },
  blouse: { rows: ['', '', '..LLwwwwLL', '.LmmwmmwmmM', 'LmmmmwwmmmmM', 'mmmmmwwmmmmM', 'mM.mmwwmmM.Mm', 'w..mmwwmmM..w', '...mmwwmmM', '...wwwwwwM', '...wMwMwMw'] },
  sweater: { rows: ['', '', '..LLLLLLLL', '.LmMmMmMmmM', 'LmMmMmMmMmmM', 'mmMmMmMmMmmM', 'mm.mMmMmmM.mm', 'MM.mMmMmmM.MM', '...mMmMmmM', '...MMMMMMM', '...MMMMMMM'] },
  sundress: { rows: ['', '', '...m....m', '...m....m', '...mmmmmm', '...mwmmwmM', '...mmmmmmM', '..mmmwmmmmM', '.mmwmmmmwmmM', 'mmmmmmwmmmmmM', 'MMMMMMMMMMMMM'] },
  silkshirt: { rows: ['', '', '..LLLggLLL', '.LmmLkkLmmM', 'LmmmLkkLmmmM', 'mmmmmgmmmmmM', 'mM.mLmmLmM.Mm', 'g..mmgmmmM..g', '...mLmmLmM', '...mmgmmmM', '...MMMMMMM'], pal: { g: '#ffd23d', k: '#2a2a34' } },
  gown: { rows: ['', '...g....g', '...m.s..m', '...gggggg', '...mmLmmm', '...mmmmsM', '..mmLmmmmM', '.mmsmmLmmmM', 'mmmmmmmmsmmM', 'mmLmmsmmmmmmM', 'ggggggggggggg'], pal: { g: '#ffd23d', s: '#ffffff' } },
  hoodie: { rows: ['', '...MMMMMM', '..MmLLLLmM', '.LmmmkkmmmM', 'LmmmmkkmmmmM', 'mmmmmkkmmmmM', 'mM.mmkkmmM.Mm', 'mM.mLLLLmM.Mm', 'LL.mmmmmmM.LL', '...mmmmmmM', '...MMMMMMM'], pal: { k: '#2a2a34' } },
  denim: { rows: ['', '', '..LLL..LLL', '.LmmLwwLmmM', 'LmmmLwwLmmmM', 'mmMmmwwmmMmM', 'mM.mmwwmmM.Mm', 'mM.mmwwmmM.Mm', 'LL.mmwwmmM.LL', '...mmwwmmM', '...MM..MMM'] },
  raincoat: { rows: ['', '', '..LLLLLLLL', '.LmmmkmmmmM', 'LmmmmmmmmmmM', 'mmmmmkmmmmmM', 'mM.mmmmmmM.Mm', 'mM.mmkmmmM.Mm', 'kk.mmmmmmM.kk', '...mmkmmmM', '...MMMMMMM'], pal: { k: '#5a4a20' } },
  cardigan: { rows: ['', '', '..LLL..LLL', '.LmMm..mMmM', 'LmMmMw.MmMmM', 'mMmMw..wMmMM', 'mM.Mm..mMM.Mm', 'mM.mMw.MmM.Mm', 'LL.Mm..mMM.LL', '...mMw.MmM', '...MMM.MMM'] },
  tuxedo: { rows: ['', '', '..mmm..mmm', '.mmmLwwLmmm', 'mmmmLwkLmmmm', 'mmmmmLwmmmmm', 'mm.mmmgmmm.mm', 'mm.mmmmmmm.mm', 'ww.mmmgmmm.ww', '...mmmmmmm', '...mmm.mmm'], pal: { g: '#ffd23d', k: '#d03040' } },
  cape: { rows: ['', '....gg.gg', '...mggggggm', '..mmmmmmmmmm', '..mmmmmmmmmm', '.mmmmmmmmmmmm', '.mmmmmmmmmmmm', '.mmmmmmmmmmmm', 'mmmmmmmmmmmmmm', 'mmmmmmmmmmmmmm', 'gggggggggggggg'], pal: { g: '#ffd23d' } },
  jeans: { rows: ['', '...kkkkkkkk', '...mmmmmmmm', '...mmmmmmmm', '...mmmMmmmm', '...mmmMMmmm', '...mmmM.mmm', '...mmm..mmm', '...mmm..mmm', '...mmm..mmm', '...LLL..LLL'], pal: { k: '#5a3a22' } },
  shorts: { rows: ['', '', '', '...kkkkkkkk', '...mmmmmmmm', '...mmmmmmmm', '...mmmMMmmm', '...mmmM.mmm', '...mmmm.mmmm', '...LLLL.LLLL'], pal: { k: '#5a3a22' } },
  overalls: { rows: ['', '...m....m', '...m....m', '...mmmmmm', '...mmwwmm', '...mmmmmmmm', '..mmmmmmmmm', '..mmmmMmmmm', '..mmmM.mmmm', '..mmmm.mmmm', '..LLLL.LLLL'] },
  skirt: { rows: ['', '', '', '', '....LLLLLL', '....mmmmmm', '...mmmMmmmm', '...mmMmmMmm', '..mmmMmmMmmm', '..mmMmmmmMmm', '.LLLLLLLLLLLL'] },
  leggings: { rows: ['', '...LLLLLLLL', '...mmmmmmmm', '...mmmmmmmm', '...mmmMmmmm', '...mmm.mmm', '...mmm.mmm', '...mmm.mmm', '...mmm.mmm', '...mmm.mmm', '...LLL.LLL'] },
  tuxpants: { rows: ['', '...kkkkkkkk', '...mmmmmmmm', '...mmmmmmmm', '...gmmMmmmg', '...gmmM.mmg', '...gmm..mmg', '...gmm..mmg', '...gmm..mmg', '...gmm..mmg', '...kkk..kkk'], pal: { g: '#ffd23d', k: '#14141a' } },
  tutu: { rows: ['', '', '', '', '', '....LLLLLL', '..sLmmsmmLs', '.mmmLmmmLmmm', 'mmsmmmsmmmsmm', '.mLmLmLmLmLm', '..s...s...s'], pal: { s: '#ffffff' } },
  sneakers: { rows: ['', '', '', '', '', '', '...mmmmm', '...mLLLmm', '...mrrrmmmmm', '..mmmmmmmmmmm', '..wwwwwwwwwww'], pal: { r: '#3a5ad8', w: '#ffffff' } },
  boots: { rows: ['', '', '', '...mmmmm', '...mLmmM', '...mLmmM', '...mLmmM', '...mLmmM', '...mmmmmmmmm', '..mmmmmmmmmmM', '..kkkkkkkkkkk'], pal: { k: '#3a2a22' } },
  sandals: { rows: ['', '', '', '', '', '', '', '...eemeee', '...emeeeeem', '..mmmmmmmmmmm', '..kkkkkkkkkkk'], pal: { e: '#e8b48a', k: '#5a3a22' } },
  ballet: { rows: ['', '', '', '', '...m.m', '....m', '...m.m', '....m', '...mmmmmmm', '..mmmmLLmmmm', '..MMMMMMMMMM'] },
  dressshoes: { rows: ['', '', '', '', '', '', '', '...mmmmmm', '...mLLmmmmmm', '..mmmmmmmmmmm', '..gggggggggggg'], pal: { g: '#ffd23d' } },
  mittens: { rows: ['', '', '', '...LLL', '..mmmmm', '..mmmmm.mm', '..mmmmmmmm', '..mmmmmmm', '..mmmmmm', '...wwww', '...wwww'] },
  workgloves: { rows: ['', '', '', '..m.m.m', '..m.m.m.m', '..mmmmmmm', '..mmmmmmm.mm', '..mmmmmmmmm', '..mmmmmmm', '...kkkkk', '...kkkkk'], pal: { k: '#8a5a34' } },
  satin: { rows: ['', '..m.m.m', '..m.m.m.m', '..mmmmmmm', '..mmmmmmm.mm', '..mmmmmmmmm', '..mLmmmmm', '..mLmmmm', '...mLmmm', '...ggggg', '...mmmmm', '...mmmmm', '...mmmmm'], pal: { g: '#ffd23d' } },
};
