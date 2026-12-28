// Shared bits of the settlements (villages.ts plans villages, city.ts plans cities, vbuild.ts builds both):
// the plan's types, the building styles of each biome, and footprint helpers.

import { B, DIR4 } from '../blocks';
import type { Generator } from './gen';
import { SEA } from './gen';

/** Jobs; JOBS are the ones handed out to village and city folk at random (the hairdresser is one per settlement: salon.ts). */
export type Job = 'farmer' | 'smith' | 'librarian' | 'shepherd' | 'fisher' | 'builder' | 'hairdresser';
export const JOBS: Job[] = ['farmer', 'smith', 'librarian', 'shepherd', 'fisher', 'builder'];
export type HouseKind = 'cottage' | 'farmhouse' | 'smithy' | 'library' | 'hut' | 'fishery' | 'mansion'
  | 'apartment' | 'hotel' | 'townhall' | 'libtower' | 'tower' | 'market' | 'townhouse' | 'shop';
export type XZ = [number, number];
/** Building styles: one per overworld biome, plus the timber-framed plains style. */
export type Style = 'plains' | 'timber' | 'forest' | 'birch' | 'snowy' | 'mountains' | 'mesa' | 'swamp' | 'jungle' | 'cherry' | 'desert' | 'savanna' | 'abyss';
export const STYLES: Style[] = ['plains', 'timber', 'forest', 'birch', 'snowy', 'mountains', 'mesa', 'swamp', 'jungle', 'cherry', 'desert', 'savanna', 'abyss'];

/** Somewhere with one way in: a house's door or a farm's gate. y is its floor block. */
export interface Place {
  minX: number; maxX: number; minZ: number; maxZ: number; y: number; door: XZ; porch: XZ; inside: XZ; dir: number;
  /** Cells between the door and the porch, outward (a stilt house's landing and stairs). */
  stoop?: XZ[];
}
export interface House extends Place {
  kind: HouseKind; w: number; d: number; style: Style;
  /** The floor block of each storey (floorY[0] = y). */
  floorY: number[];
  /** Waypoints for going up a storey: climb[f] takes you from floor f to floor f + 1 (foot, top, landing). */
  climb: XZ[][];
  /** Switchback stairs (tall buildings): the first step's u and the two rows they run along. */
  stair: { a: number; r0: number; r1: number } | null;
  /** Where its owner stands at work (and the block they face there). */
  bed: XZ; work: XZ | null; face: XZ | null;
  furnace: [number, number, number] | null;
  jobs: Job[];
  /** Spots folk rest at home: [x, floor, z]. */
  rests: [number, number, number][];
  /** The hairdresser's salon (chairs and mirrors inside: world/salon.ts). */
  salon?: boolean;
  /** A tree house (jungle villages): up on a deck by a big tree, a ladder down to the ground. */
  tree?: TreeHouse;
}
/** Waypoint of a tree house's way down: cell x, z, the feet height there, and 1 = on the ladder. */
export type Rung = [number, number, number, number];
/** The parts of a tree house (planned in villages.ts treeify, built by vbuild.ts treeParts). Local (u, v) as in houseFrame:
 *  the deck runs u -2..w+1, v -3..0 in front (rails round its edge, a gap at u = mid, v = -3 over the ladder),
 *  the ladder hangs at (mid, -4) on a post at (mid, -3), the porch is on the ground at (mid, -5), the 2x2 trunks
 *  stand behind the back wall at v = d, d+1. The house's floor (h.y) is the deck's level. */
export interface TreeHouse {
  /** The ladder's cell, the top ground block under it, and its meta (the wall it hangs on). */
  lx: number; lz: number; g: number; lm: number;
  /** From the door's outside cell down to the foot of the ladder (the porch comes after). */
  out: Rung[];
  /** The deck's two side ends (where bridges leave), the deck cell inside each, and the way out of each end. */
  ends: { end: XZ; via: XZ; ox: number; oz: number }[];
  /** The lowest corner (local u) of each 2x2 trunk (at v = d). */
  trunks: number[];
  /** Everything (deck, ladder, porch, trunk and crown): minX, minZ, maxX, maxZ. */
  box: [number, number, number, number];
  /** Deck, house and trunk cells (no bridge may cross them): minX, minZ, maxX, maxZ. */
  core: [number, number, number, number];
}
/** A bridge between two tree houses' decks (villages.ts bridges): from house a's end ea to house b's end eb. */
export interface Bridge { a: number; b: number; ea: number; eb: number; y: number; cells: XZ[]; rails: XZ[] }
export interface Farm extends Place { crops: XZ[] }
export interface Seg { x0: number; z0: number; x1: number; z1: number }
export interface Folk { job: Job; house: number; rest: [number, number, number]; look: number }
export interface Village {
  key: string; x: number; z: number; y: number; seed: number;
  /** The biome at its centre, and the building style that goes with it. */
  bio: string; style: Style;
  /** A sandstone village (kept for older code). */
  desert: boolean;
  city: boolean; name: string;
  houses: House[]; farms: Farm[];
  /** A dry spot by open water (or the city fountain) and the water cell it looks at: the fisher's. */
  water: { x: number; y: number; z: number; fx: number; fz: number } | null;
  /** Who lives here: their job, house, spot at home ([x, floor, z]) and looks (villagers.ts). */
  folk: Folk[];
  minX: number; maxX: number; minZ: number; maxZ: number;
  /** Routes go round the centre (well, fountain) at this radius. */
  ringR: number;
  /** Village: path lines from each porch to the centre, and lamp posts beside them. */
  paths: Seg[]; lamps: XZ[];
  /** City: street centre lines (world x of the north-south ones, z of the east-west ones) and its walls. */
  grid: { xs: number[]; zs: number[]; x0: number; z0: number; x1: number; z1: number } | null;
  /** Tree-house villages: the plank bridges between the decks. */
  bridges?: Bridge[];
}

export const SIZES: Record<HouseKind, [number, number]> = {
  cottage: [5, 5], farmhouse: [7, 5], smithy: [7, 6], library: [7, 7], hut: [5, 5], fishery: [5, 5], mansion: [13, 11],
  apartment: [13, 11], hotel: [13, 13], townhall: [15, 13], libtower: [11, 11], tower: [9, 9], market: [15, 11], townhouse: [7, 9], shop: [9, 9],
};
export const FARM_W = 9, FARM_D = 7;

// ---------------------------------------------------------------- styles
export type RoofKind = 'hip' | 'gable' | 'steep' | 'dome' | 'leafy' | 'pagoda' | 'thatch' | 'adobe';
export interface Mats {
  wall: number; upper: number; corner: number; base: number; floor: number; steps: number; roof: number; top: number;
  trim: number; window: number; ground: number; fill: number; path: number[]; pathSteps: number; found: number;
  /** Lamp post: the post block, how tall, and what sits on top ([id, meta]). */
  post: number; postH: number; lamp: [number, number];
  roofKind: RoofKind;
  /** Floors raised this far over the ground on posts of `stilt` (swamp, jungle). */
  lift: number; stilt: number;
  /** How uneven a house spot may be, and how many of the 81 village samples may be water. */
  slope: number; wet: number;
  chimney?: boolean; snow?: boolean; garden?: boolean; petals?: boolean;
  /** Tree houses (jungle villages): every house up on a deck by its own big tree, `lift` above the centre's ground. */
  tree?: boolean;
}
const b = (k: string, fb: number) => B[k] ?? fb;
export function styleMats(style: Style, r: number): Mats {
  const base: Mats = {
    wall: B.oak_planks, upper: B.oak_planks, corner: B.oak_log, base: B.cobble, floor: B.oak_planks, steps: B.oak_steps, roof: B.oak_planks, top: B.plank_slab,
    trim: B.oak_log, window: B.window_pane, ground: B.grass, fill: B.dirt, path: [B.gravel, B.dirt, B.gravel], pathSteps: B.cobble_steps, found: B.cobble,
    post: B.fence, postH: 2, lamp: [B.hanging_lamp, 0], roofKind: 'hip', lift: 0, stilt: B.oak_log, slope: 6, wet: 8,
  };
  switch (style) {
    case 'plains': {
      // the first cottages: oak, birch or pine planks on a cobble footing, a hipped roof of steps
      const woods = [[B.oak_planks, B.oak_log, B.oak_steps], [B.birch_planks, B.birch_log, B.birch_steps], [B.pine_planks, B.pine_log, B.pine_steps]];
      const [planks, log, steps] = woods[Math.floor(r * woods.length)];
      return { ...base, wall: planks, upper: planks, corner: log, floor: planks, steps, roof: planks, top: planks === B.oak_planks ? B.plank_slab : planks, trim: log };
    }
    case 'timber':
      // white plaster between dark beams on a brick footing, under a gabled roof of dark pine
      return { ...base, wall: b('polished_chalkstone', B.sandstone), upper: b('polished_chalkstone', B.sandstone), corner: B.pine_log, base: B.bricks, floor: B.oak_planks,
        steps: B.pine_steps, roof: B.pine_planks, top: B.pine_planks, trim: B.pine_log, path: [B.cobble, B.gravel, B.cobble], found: B.bricks, roofKind: 'gable', chimney: true };
    case 'forest':
      // log cabins with steep roofs and stone chimneys
      return { ...base, wall: B.oak_log, upper: B.oak_planks, corner: b('peeled_oak_log', B.oak_log), base: B.mossy_cobble, floor: B.oak_planks, steps: B.pine_steps, roof: B.pine_planks,
        top: B.pine_planks, trim: b('peeled_oak_log', B.oak_log), path: [B.dirt, B.gravel, B.mossy_cobble], found: B.mossy_cobble, roofKind: 'steep', chimney: true, slope: 7 };
    case 'birch':
      return { ...base, wall: B.birch_log, upper: B.birch_planks, corner: b('peeled_birch_log', B.birch_log), base: B.cobble, floor: B.birch_planks, steps: B.oak_steps, roof: B.oak_planks,
        top: B.oak_planks, trim: b('peeled_birch_log', B.birch_log), path: [B.gravel, B.dirt, B.gravel], roofKind: 'steep', chimney: true, slope: 7 };
    case 'snowy':
      // pine lodges: stone below, planks above, glowing windows and snow along the ridge
      return { ...base, wall: B.pine_planks, upper: B.pine_planks, corner: B.pine_log, base: B.stone_bricks, floor: B.pine_planks, steps: B.pine_steps, roof: B.pine_planks,
        top: B.snow, trim: B.pine_log, window: b('tinted_glass_yellow', B.window_pane), ground: B.snowy_grass, path: [B.gravel, B.cobble, B.gravel], found: B.stone_bricks,
        post: B.pine_log, postH: 2, lamp: [B.lamp, 0], roofKind: 'gable', chimney: true, snow: true, slope: 7 };
    case 'mountains':
      // stone and slate, terraced into the slope on stone-brick footings
      return { ...base, wall: B.stone_bricks, upper: B.slate, corner: B.polished_slate, base: B.cobble, floor: B.pine_planks, steps: B.stone_brick_steps, roof: B.stone_bricks,
        top: B.brick_slab, trim: B.polished_slate, path: [B.cobble, B.gravel, B.stone_bricks], pathSteps: B.stone_brick_steps, found: B.stone_bricks,
        post: B.stone_bricks, postH: 2, lamp: [B.hanging_lamp, 0], roofKind: 'hip', chimney: true, slope: 14, wet: 6 };
    case 'mesa':
      // adobe: terracotta walls, flat roofs with beam ends poking out, a band of glazed tiles
      return { ...base, wall: B.terracotta, upper: B.terracotta, corner: b('terracotta_brown', B.terracotta), base: b('terracotta_red', B.terracotta), floor: b('terracotta_white', B.terracotta),
        steps: B.sandstone_steps, roof: b('terracotta_orange', B.terracotta), top: b('terracotta_red', B.terracotta), trim: b('glazed_terracotta_orange', B.terracotta),
        ground: b('red_sand', B.sand), fill: b('terracotta_orange', B.terracotta), path: [b('terracotta_white', B.terracotta), B.terracotta, b('terracotta_light_gray', B.terracotta)],
        pathSteps: B.sandstone_steps, found: b('terracotta_red', B.terracotta), post: b('terracotta_brown', B.terracotta), postH: 2, lamp: [B.torch, 0], roofKind: 'adobe', slope: 16, wet: 10 };
    case 'swamp':
      // on stilts over the water, joined by plank walkways
      return { ...base, wall: B.oak_planks, upper: B.oak_planks, corner: B.oak_log, base: B.oak_planks, floor: B.oak_planks, steps: B.oak_steps, roof: B.oak_planks, top: B.plank_slab,
        trim: B.oak_log, ground: b('swamp_grass', B.grass), fill: b('mud', B.dirt), path: [B.oak_planks, B.oak_planks, b('mud', B.dirt)], pathSteps: B.oak_steps, found: B.oak_planks,
        roofKind: 'hip', lift: 2, stilt: B.oak_log, slope: 6, wet: 45 };
    case 'jungle':
      // tree houses: huts on decks up in big jungle trees, ladders down, plank bridges between them, leafy roofs
      return { ...base, wall: b('jungle_planks', B.oak_planks), upper: b('jungle_planks', B.oak_planks), corner: b('jungle_log', B.oak_log), base: b('jungle_planks', B.oak_planks),
        floor: b('jungle_planks', B.oak_planks), steps: b('jungle_steps', B.oak_steps), roof: b('jungle_leaves', B.oak_leaves), top: b('jungle_leaves', B.oak_leaves), trim: b('jungle_log', B.oak_log),
        path: [B.dirt, b('mud', B.dirt), B.gravel], pathSteps: b('jungle_steps', B.oak_steps), found: B.mossy_cobble, post: b('jungle_log', B.oak_log), postH: 2, lamp: [B.torch, 0],
        roofKind: 'leafy', lift: 9, stilt: b('jungle_log', B.oak_log), slope: 8, wet: 14, tree: true };
    case 'cherry':
      // Blossom-wood houses with swept-up eaves, chalk garden walls, planters and petals
      return { ...base, wall: b('blossom_planks', B.birch_planks), upper: b('blossom_planks', B.birch_planks), corner: b('blossom_log', B.birch_log), base: b('polished_chalkstone', B.stone_bricks),
        floor: b('blossom_planks', B.birch_planks), steps: b('blossom_steps', B.birch_steps), roof: b('blossom_planks', B.birch_planks), top: b('blossom_planks', B.birch_planks),
        trim: b('peeled_blossom_log', B.birch_log), path: [b('polished_chalkstone', B.gravel), B.gravel, b('chalkstone', B.gravel)], pathSteps: B.stone_brick_steps,
        found: b('polished_chalkstone', B.stone_bricks), post: b('polished_chalkstone', B.stone_bricks), postH: 2, lamp: [B.hanging_lamp, 0], roofKind: 'pagoda', garden: true, petals: true, slope: 7 };
    case 'desert':
      // sandstone with white domes
      return { ...base, wall: B.sandstone, upper: B.sandstone, corner: B.sandstone, base: B.sandstone, floor: B.sandstone, steps: B.sandstone_steps, roof: B.sandstone, top: B.sandstone,
        trim: b('polished_chalkstone', B.sandstone), ground: B.sand, fill: B.sand, path: [B.sandstone, B.gravel], pathSteps: B.sandstone_steps, found: B.sandstone,
        post: B.sandstone, postH: 2, lamp: [B.torch, 0], roofKind: 'dome' };
    case 'savanna':
      // Sunwood on golden grass, under thatch (hay) roofs
      return { ...base, wall: b('sunwood_planks', B.oak_planks), upper: b('sunwood_planks', B.oak_planks), corner: b('sunwood_log', B.oak_log), floor: b('sunwood_planks', B.oak_planks),
        steps: b('sunwood_steps', B.oak_steps), roof: B.hay, top: B.hay, trim: b('sunwood_log', B.oak_log), ground: b('golden_grass', B.grass), roofKind: 'thatch', slope: 7 };
    case 'abyss':
      // the floating villages (floatvillage.ts): dark pine over mossy stone, slate roofs, cyan-glass windows, lanterns
      return { ...base, wall: B.pine_planks, upper: B.pine_planks, corner: B.polished_slate, base: b('mossy_stone_bricks', B.mossy_cobble), floor: B.pine_planks,
        steps: B.stone_brick_steps, roof: B.slate, top: B.polished_slate, trim: B.pine_log, window: b('tinted_glass_cyan', B.window_pane), path: [B.pine_planks, B.pine_planks, B.oak_planks],
        pathSteps: B.pine_steps, found: B.stone_bricks, post: B.fence, postH: 2, lamp: [B.hanging_lamp, 0], roofKind: 'gable', slope: 99, wet: 999 };
  }
}
/** The style for a biome (plains villages are cottages or timber-framed). */
export function styleFor(bio: string, r: number): Style {
  if (bio === 'plains') return r < 0.45 ? 'timber' : 'plains';
  return (STYLES as string[]).includes(bio) ? (bio as Style) : 'plains';
}

// ---------------------------------------------------------------- footprints
/** The DIR4 index closest to a direction. */
export function facing(dx: number, dz: number): number {
  return Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 3 : 1) : (dz > 0 ? 0 : 2);
}
/** A w x d footprint centred near (hx, hz) whose front (v = 0) faces DIR4[dir]: local (u, v) to world. */
export function frame(hx: number, hz: number, dir: number, w: number, d: number) {
  const [nx, nz] = DIR4[dir];
  const ix = -nx, iz = -nz, tx = nz !== 0 ? 1 : 0, tz = nx !== 0 ? 1 : 0;
  const ox = hx - tx * Math.floor((w - 1) / 2) - ix * Math.floor((d - 1) / 2);
  const oz = hz - tz * Math.floor((w - 1) / 2) - iz * Math.floor((d - 1) / 2);
  const at = (u: number, v: number): XZ => [ox + tx * u + ix * v, oz + tz * u + iz * v];
  const a = at(0, 0), c = at(w - 1, d - 1);
  return { at, nx, nz, minX: Math.min(a[0], c[0]), maxX: Math.max(a[0], c[0]), minZ: Math.min(a[1], c[1]), maxZ: Math.max(a[1], c[1]) };
}
/** Local (u, v) -> world for a house: u along the front wall, v from the front (0) to the back. */
export function houseFrame(h: { dir: number; w: number; door: XZ }): (u: number, v: number) => XZ {
  const [nx, nz] = DIR4[h.dir];
  const ix = -nx, iz = -nz, tx = nz !== 0 ? 1 : 0, tz = nx !== 0 ? 1 : 0;
  // the door is at u = w/2 on the front wall
  const mid = Math.floor(h.w / 2), ox = h.door[0] - tx * mid, oz = h.door[1] - tz * mid;
  return (u: number, v: number): XZ => [ox + tx * u + ix * v, oz + tz * u + iz * v];
}
/** The floor level for a footprint: the middle of the ground heights at its corners and centre. */
export function floorOf(gen: Generator, minX: number, minZ: number, maxX: number, maxZ: number) {
  const hs = [[minX, minZ], [maxX, minZ], [minX, maxZ], [maxX, maxZ], [(minX + maxX) >> 1, (minZ + maxZ) >> 1]].map(([x, z]) => gen.height(x, z)).sort((a, c) => a - c);
  return Math.max(SEA + 1, hs[2]);
}
/** The highest ground (or the water's surface) under a footprint's corners and centre. */
export function topOf(gen: Generator, minX: number, minZ: number, maxX: number, maxZ: number) {
  let hi = SEA;
  for (const [x, z] of [[minX, minZ], [maxX, minZ], [minX, maxZ], [maxX, maxZ], [(minX + maxX) >> 1, (minZ + maxZ) >> 1]]) hi = Math.max(hi, gen.height(x, z));
  return hi;
}
/** Steps meta whose low side faces DIR4[dir] (and upside down with flip). */
export const stepMeta = (dir: number, flip = false) => (dir & 3) | (flip ? 4 : 0);
