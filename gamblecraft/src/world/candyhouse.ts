// The Good Witch's candy house: a cosy gingerbread cottage that only grows in cherry groves. Frosting
// on the roof edges, candy-cane pillars round the door, sugar-glass (pink tinted glass) windows, a
// chocolate path, gumdrop bushes, a lollipop garden and cotton-candy trees. Inside: her Bubbling Pot,
// shelves of sweet jars, a bed and a chest of candy you can eat. The witch herself lives in witch.ts.
//
// It's one more kind for structures.ts (added with addStructureKind, so it keeps clear of every other
// structure, and villages keep clear of it): the spot and the layout come from the seed alone and each
// chunk builds only its own part. The candy chest is marked in its meta (bits 4 and 8 set, no loot kind)
// and fills the first time someone opens or breaks it (fillCandyChest).

import { B, POT_PLANTS } from '../blocks';
import { I } from '../items';
import { hash3, rng } from '../noise';
import type { Generator } from './gen';
import { SEA, H } from './gen';
import { addStructureKind, findStructure, groundAt, KindDef, local, outside, Site, structuresNear, StructureKind } from './structures';
import type { ChunkGen } from './realms';
import type { ChestState, World } from './world';

export const CANDY = 'candy' as StructureKind;
/** A candy chest's meta: its facing plus bits 4 and 8 (no loot kind, so fillLootChest leaves it alone). */
const CANDY_MARK = 12;
const isCandyMeta = (meta: number) => (meta & 0xfc) === CANDY_MARK;

/** Region size: with cherry groves where they are, about one house every 500-800 blocks of grove. */
const R = 224;

const candy: KindDef = {
  kind: CANDY, dim: 0, R, off: 141, salt: 7301, r: 11, tries: 14,
  find(g, x, z, seed) {
    const gen = g as Generator;
    if (!gen.height || gen.flat || gen.biome(x, z) !== 'cherry') return null; // the overworld only (realm generators have no height())
    const h = gen.height(x, z);
    if (h <= SEA + 1 || h + 16 >= H) return null;
    for (const [dx, dz] of [[8, 8], [-8, 8], [8, -8], [-8, -8], [0, -10], [9, 0], [-9, 0]]) {
      if (gen.biome(x + dx, z + dz) !== 'cherry') return null;
      const hh = gen.height(x + dx, z + dz);
      if (hh <= SEA || Math.abs(hh - h) > 3) return null;
    }
    return { kind: CANDY, x, y: h, z, rot: Math.floor(hash3(x, 11, z, seed) * 4), r: 11, a: 0, b: 0, c: 0 };
  },
  build(s, put, get) {
    const { P, W, face, wall } = local(s, put, get), y0 = s.y;
    const GB = B.candy_gingerbread, CANE = B.candy_cane_block, FROST = B.candy_frosting, WAFER = B.candy_wafer;
    const glass = B.tinted_glass_pink ?? B.glass;
    // ---- the garden: level ground round the house, trees and bushes cleared away
    for (let dz = -10; dz <= 10; dz++) for (let dx = -10; dx <= 10; dx++) {
      if (dx * dx + dz * dz > 110 || outside(s, get, dx, dz)) continue;
      const [wx, wz] = W(dx, dz);
      const ground = groundAt(get, wx, wz, y0 + 16);
      for (let y = Math.min(ground, y0 - 1); y < y0; y++) P(dx, y, dz, y < y0 - 3 ? B.stone : B.dirt);
      P(dx, y0, dz, B.grass);
      for (let y = y0 + 1; y <= y0 + 15; y++) P(dx, y, dz, 0);
    }
    // ---- the house: 9 wide (x -4..4), 8 deep (z -3..4), the door on the -z side
    for (let dz = -3; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) {
      const wallX = Math.abs(dx) === 4, wallZ = dz === -3 || dz === 4;
      P(dx, y0, dz, (dx + dz) % 2 ? B.blossom_planks : B.candy_peppermint);
      for (let y = y0 + 1; y <= y0 + 4; y++) {
        if (wallX && wallZ) P(dx, y, dz, CANE); // candy-cane corner pillars
        else if (wallX || wallZ) P(dx, y, dz, y === y0 + 4 ? B.candy_chocolate : GB);
      }
    }
    // the door: a candy-cane frame, left open (the witch walks in and out)
    for (let y = y0 + 1; y <= y0 + 3; y++) { P(-1, y, -3, CANE); P(1, y, -3, CANE); }
    P(0, y0 + 3, -3, CANE);
    P(0, y0 + 1, -3, B.door, face(0, -1) | 4);
    P(0, y0 + 2, -3, B.door, face(0, -1) | 4 | 8);
    // sugar-glass windows
    for (const dz of [0, 1]) for (const dx of [-4, 4]) { P(dx, y0 + 2, dz, glass); P(dx, y0 + 3, dz, glass); }
    for (const dx of [-3, 3]) P(dx, y0 + 2, -3, glass);
    P(-2, y0 + 2, 4, glass); P(-2, y0 + 3, 4, glass);
    // the roof: wafer slopes from the long walls up to a frosting ridge, frosting all round the edges
    for (let k = 0; k <= 5; k++) {
      const w = 5 - k, y = y0 + 5 + k;
      for (let dz = -4; dz <= 5; dz++) {
        const end = dz === -4 || dz === 5;
        for (let dx = -w; dx <= w; dx++) {
          const edge = Math.abs(dx) >= w - 1;
          if (edge) P(dx, y, dz, k === 0 || k === 5 || end ? FROST : WAFER);
          else if (dz === -3 || dz === 4) P(dx, y, dz, GB); // the gable ends
        }
      }
    }
    P(0, y0 + 7, -3, glass); // a round little window up in the front gable
    // a candy-cane chimney with a puff of cotton candy for smoke
    for (let y = y0 + 6; y <= y0 + 10; y++) P(2, y, 2, CANE);
    P(2, y0 + 11, 2, B.candy_cotton); P(2, y0 + 12, 2, B.candy_cotton); P(3, y0 + 12, 2, B.candy_cotton);
    // ---- inside
    P(-2, y0 + 1, 2, B.candy_pot); // the Bubbling Pot
    for (const dx of [0, 1, 2]) { P(dx, y0 + 1, 3, B.candy_jar_shelf); P(dx, y0 + 2, 3, B.candy_jar_shelf); }
    P(-3, y0 + 1, 3, B.candy_jar_shelf); P(-3, y0 + 2, 3, B.candy_gumdrop);
    P(3, y0 + 1, 3, B.chest, face(0, -1) | CANDY_MARK); // the candy chest
    P(3, y0 + 1, -1, B.bed, face(-1, 0));
    P(3, y0 + 1, 0, B.candy_cotton); // a fluffy bedside table
    const lolly = POT_PLANTS.indexOf(B.candy_lollipop);
    P(-3, y0 + 1, -2, B.planter, lolly > 0 ? lolly : 0);
    P(3, y0 + 1, -2, B.planter, lolly > 0 ? lolly : 0);
    P(1, y0 + 3, 3, B.planter, lolly > 0 ? lolly : 0);
    P(0, y0 + 8, 0, B.hanging_lamp, 1); // hangs from the roof ridge
    P(-3, y0 + 3, -1, B.torch, wall(-1, 0));
    // ---- outside: a chocolate path with candy-cane lamp posts
    for (let dz = -10; dz <= -4; dz++) P(0, y0, dz, B.candy_chocolate);
    for (const dx of [-2, 2]) { P(dx, y0 + 1, -7, CANE); P(dx, y0 + 2, -7, CANE); P(dx, y0 + 3, -7, B.hanging_lamp, 0); }
    // gumdrop bushes
    const sd = s.x * 7 + s.z;
    for (const [dx, dz] of [[-6, -4], [6, -5], [-6, 3], [-7, 0], [5, 6], [-3, 7], [2, -6]]) {
      P(dx, y0 + 1, dz, B.candy_gumdrop);
      if (hash3(s.x + dx, 1, s.z + dz, sd) < 0.5) P(dx, y0 + 2, dz, B.candy_gumdrop);
    }
    // the lollipop garden, in rows on the +x side
    for (let dz = -2; dz <= 3; dz++) for (let dx = 6; dx <= 8; dx++) if ((dx + dz) % 2 === 0) P(dx, y0 + 1, dz, B.candy_lollipop);
    // two cotton-candy trees
    for (const [dx, dz] of [[-7, -7], [7, 7]]) {
      for (let y = y0 + 1; y <= y0 + 3; y++) P(dx, y, dz, CANE);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = 0; c <= 1; c++) if (Math.abs(a) + Math.abs(b) + c < 3) P(dx + a, y0 + 4 + c, dz + b, B.candy_cotton);
      P(dx, y0 + 6, dz, B.candy_cotton);
    }
  },
};
addStructureKind(candy);

// ---------------------------------------------------------------- where things are (for the witch)
export interface CandyHome {
  key: string; x: number; y: number; z: number;
  /** World cells (x, z) on the floor level y + 1: by the pot, the shelves, the bed, the door (in, out) and the garden. */
  pot: [number, number]; potLook: [number, number]; shelf: [number, number]; shelfLook: [number, number]; bed: [number, number];
  doorIn: [number, number]; door: [number, number]; doorOut: [number, number];
  /** Ways from doorOut to spots in the garden (cells; the last is where she stands) and what she looks at there. */
  garden: { route: [number, number][]; look: [number, number] }[];
  /** Every cell inside the house (for "is she indoors?"). */
  minX: number; maxX: number; minZ: number; maxZ: number;
}
const homes = new Map<string, CandyHome>();
function homeOf(s: Site): CandyHome {
  const key = `${s.x},${s.z}`;
  const had = homes.get(key);
  if (had) return had;
  const { W } = local(s, () => {}, () => 0);
  const a = W(-3, -3), b = W(3, 4);
  const h: CandyHome = {
    key, x: s.x, y: s.y, z: s.z,
    pot: W(-2, 1), potLook: W(-2, 2), shelf: W(1, 2), shelfLook: W(1, 3), bed: W(2, -1),
    doorIn: W(0, -2), door: W(0, -3), doorOut: W(0, -5),
    garden: [
      { route: [W(5, -4), W(5, -1)], look: W(6, -1) }, { route: [W(5, -4), W(5, 2)], look: W(6, 2) },
      { route: [W(-5, -4), W(-5, 0)], look: W(-7, 0) }, { route: [W(0, -8), W(3, -8)], look: W(2, -7) }, { route: [W(0, -8), W(-3, -8)], look: W(-2, -7) },
    ],
    minX: Math.min(a[0], b[0]), maxX: Math.max(a[0], b[0]), minZ: Math.min(a[1], b[1]), maxZ: Math.max(a[1], b[1]),
  };
  homes.set(key, h);
  return h;
}
/** Candy houses whose middle is within `r` blocks of (x, z). */
export function candyHomesNear(g: ChunkGen, seed: number, x: number, z: number, r: number): CandyHome[] {
  return structuresNear(g, seed, 0, x - r, z - r, x + r, z + r).filter(s => s.kind === CANDY).map(s => homeOf(s as Site));
}
/** Dev: the nearest candy house. */
export function findCandy(g: ChunkGen, seed: number, x: number, z: number) { return findStructure(g, seed, CANDY, x, z, 14); }

// ---------------------------------------------------------------- the candy chest and candy crumbs
type Roll = [key: string, min: number, max: number, chance?: number];
const CANDY_LOOT: Roll[] = [['candy_cane', 2, 5], ['lollipop', 2, 4], ['chocolate_bar', 1, 3], ['gumdrop', 3, 8], ['cupcake', 1, 3],
  ['cookie', 2, 5, 0.6], ['glass_bottle', 1, 2, 0.5], ['candy_cotton', 1, 2, 0.3], ['potion_speed', 1, 1, 0.2]];

/** The witch's candy chest, the first time it's opened or broken (the same for everyone, from the seed). */
export function fillCandyChest(w: World, x: number, y: number, z: number): ChestState | undefined {
  const key = `${x},${y},${z}`;
  if (w.entities.has(key) || w.get(x, y, z) !== B.chest || !isCandyMeta(w.getMeta(x, y, z))) return undefined;
  const items: ChestState['items'] = new Array(27).fill(null);
  const rand = rng((Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791) ^ (w.seed + 4242)) >>> 0);
  for (const [k, min, max, chance] of CANDY_LOOT) {
    const id = I[k];
    if (id === undefined || (chance !== undefined && rand() > chance)) continue;
    let slot = Math.floor(rand() * 27);
    for (let i = 0; i < 27 && items[slot]; i++) slot = (slot + 1) % 27;
    items[slot] = { id, n: min + Math.floor(rand() * (max - min + 1)) };
  }
  const e: ChestState = { kind: 'chest', items };
  w.entities.set(key, e);
  return e;
}

/** Breaking a candy block now and then knocks a candy off it too (item id, or 0). */
const CRUMB: Record<number, [string, number]> = {
  [B.candy_gingerbread]: ['cookie', 0.2], [B.candy_frosting]: ['cupcake', 0.15], [B.candy_cane_block]: ['candy_cane', 0.3],
  [B.candy_chocolate]: ['chocolate_bar', 0.25], [B.candy_gumdrop]: ['gumdrop', 0.4], [B.candy_lollipop]: ['lollipop', 0.35],
  [B.candy_cotton]: ['cupcake', 0.1], [B.candy_peppermint]: ['candy_cane', 0.2], [B.candy_wafer]: ['cookie', 0.2],
};
export function candyCrumb(id: number): number {
  const c = CRUMB[id];
  return c && Math.random() < c[1] ? I[c[0]] ?? 0 : 0;
}
