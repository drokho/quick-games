// Generated structures: desert pyramids, jungle ruins, mesa mineshafts, ruined portals and old bunkers in
// the overworld, crystal shrines in the Glimmer Realm and mushroom huts in the Underglow.
//
// Each kind has its own grid of big square regions (offset from the other kinds' grids). A region holds
// at most one structure: a few spots picked from the seed are tried until one suits the kind (biome,
// ground). The spot and the layout are pure functions of the seed, so every chunk builds the whole
// structure in its head and keeps only the blocks that fall inside it: no chunk ever needs a neighbour.
//
// Loot chests are placed with a loot kind in their meta (meta >> 4; meta & 3 is the facing). Nothing is
// stored for them until someone opens or breaks one: then `fillLootChest` rolls its items from the seed
// and the position, and from then on it is an ordinary chest (world.entities, saved and shared as usual).

import { B, BLOCKS, POT_PLANTS, isSolid, torchMetaFor } from '../blocks';
import { I } from '../items';
import { CLOTH_COLORS, FANCY_CLOTHES, NORMAL_CLOTHES } from '../clothesData';
import { hash3, rng } from '../noise';
import type { Generator } from './gen';
import { CS, H, SEA, idx } from './gen';
import type { GlimmerGen, UnderglowGen, ChunkGen } from './realms';
import type { ChestState, World } from './world';
import { abyssNear } from './abyss';

export type StructureKind = 'pyramid' | 'ruins' | 'mineshaft' | 'portal' | 'shrine' | 'hut' | 'bunker';

/** A structure's spot: its centre (x, y, z) and a quarter-turn (rot) plus anything its layout needs. */
export interface Site { kind: StructureKind; x: number; y: number; z: number; rot: number; r: number; a: number; b: number; c: number }
export type Put = (x: number, y: number, z: number, id: number, meta?: number) => void;
export type Get = (x: number, y: number, z: number) => number;

export interface KindDef {
  kind: StructureKind; dim: number;
  /** Region size, grid offset and a salt for its hashes. */
  R: number; off: number; salt: number;
  /** How far blocks can reach from the centre (for which chunks to build in). */
  r: number;
  tries: number;
  find(g: ChunkGen, x: number, z: number, seed: number): Site | null;
  build(s: Site, put: Put, get: Get, g: ChunkGen): void;
}

// ---------------------------------------------------------------- helpers
/** Loot kinds kept in a generated chest's meta (>> 4, so at most 15). 8-14 are the settlements' (vbuild.ts). */
export const LOOT = {
  pyramid: 1, ruins: 2, mineshaft: 3, portal: 4, shrine: 5, hut: 6, treasure: 7,
  v_farmhouse: 8, v_smithy: 9, v_library: 10, v_cottage: 11, v_hut: 12, v_fishery: 13,
  /** A Mansion's bedroom (villages.ts / vbuild.ts): diamonds, gold, food and good things. */
  mansion_bedroom: 14,
  /** The bunker's chests: one loot kind, with which table in bits 2-3 of the meta (BL below; tables 16-19). */
  bunker: 15,
} as const;
const DIR4: [number, number][] = [[0, 1], [-1, 0], [0, -1], [1, 0]];
const dirIndex = (dx: number, dz: number) => DIR4.findIndex(([a, b]) => a === dx && b === dz);
/** Turn a local (dx, dz) by the site's quarter-turns. */
const turn = (rot: number, dx: number, dz: number): [number, number] =>
  rot === 0 ? [dx, dz] : rot === 1 ? [-dz, dx] : rot === 2 ? [-dx, -dz] : [dz, -dx];

/** Local coordinates for a site: P(dx, y, dz, id, meta) puts a block; facing helpers turn with the site. */
export function local(s: Site, put: Put, get: Get) {
  return {
    P: (dx: number, y: number, dz: number, id: number, meta = 0) => { const [a, b] = turn(s.rot, dx, dz); put(s.x + a, y, s.z + b, id, meta); },
    G: (dx: number, y: number, dz: number) => { const [a, b] = turn(s.rot, dx, dz); return get(s.x + a, y, s.z + b); },
    W: (dx: number, dz: number): [number, number] => { const [a, b] = turn(s.rot, dx, dz); return [s.x + a, s.z + b]; },
    /** Facing meta (steps, chests, doors) for a local direction. */
    face: (dx: number, dz: number) => { const [a, b] = turn(s.rot, dx, dz); return dirIndex(a, b); },
    /** Ladder / wall-torch meta: the wall is in this local direction. */
    wall: (dx: number, dz: number) => { const [a, b] = turn(s.rot, dx, dz); return torchMetaFor(a, b); },
  };
}
/** Blocks that aren't the ground: air, plants, water, tree trunks and leaves, cacti. */
let notGround: Uint8Array | null = null;
/** The top of the ground in a column of the chunk being built (reads the chunk, cheaper than the height noise). */
export function groundAt(get: Get, x: number, z: number, from: number) {
  if (!notGround) {
    notGround = new Uint8Array(256);
    for (let i = 0; i < 256; i++) {
      const d = BLOCKS[i];
      notGround[i] = !d || !isSolid[i] || /_log$|_leaves$|^cactus$/.test(d.key) ? 1 : 0;
    }
  }
  for (let y = Math.min(from, H - 1); y > 0; y--) { const id = get(x, y, z); if (id > 0 && !notGround[id]) return y; }
  return 0;
}
/** Is this local column outside the chunk being built? */
export const outside = (s: Site, get: Get, dx: number, dz: number) => { const [a, b] = turn(s.rot, dx, dz); return get(s.x + a, 1, s.z + b) === -1; };
/** A generated chest's meta: its facing (0-3) and its loot kind (filled by fillLootChest when first opened). */
export const chestMeta = (face: number, loot: number) => face | (loot << 4);
const hasKey = (k: string) => B[k] !== undefined;
const blk = (...keys: string[]) => { for (const k of keys) if (hasKey(k)) return B[k]; return B.stone; };

const bio = (g: ChunkGen, x: number, z: number) => (g.biome ? (g.biome(x, z) as string) : '');
const ow = (g: ChunkGen) => g as Generator;

// ---------------------------------------------------------------- desert pyramid
const pyramid: KindDef = {
  kind: 'pyramid', dim: 0, R: 320, off: 17, salt: 7001, r: 15, tries: 6,
  find(g, x, z, seed) {
    if (bio(g, x, z) !== 'desert') return null;
    let sum = 0, lo = 99, hi = 0;
    for (const [dx, dz] of [[0, 0], [10, 10], [-10, 10], [10, -10], [-10, -10]]) {
      if (bio(g, x + dx, z + dz) !== 'desert') return null;
      const h = ow(g).height(x + dx, z + dz); sum += h; lo = Math.min(lo, h); hi = Math.max(hi, h);
    }
    if (lo <= SEA + 1 || hi - lo > 5) return null;
    const y = Math.round(sum / 5);
    if (y + 12 >= H || y - 8 < 3) return null;
    return { kind: 'pyramid', x, y, z, rot: Math.floor(hash3(x, 1, z, seed) * 4), r: 15, a: 0, b: 0, c: 0 };
  },
  build(s, put, get) {
    const { P, face, wall } = local(s, put, get), y0 = s.y, yF = y0 - 7;
    const SS = B.sandstone, steps = blk('sandstone_steps'), rose = B.rosestone, prose = B.polished_rosestone, chalk = B.chalkstone, pchalk = B.polished_chalkstone;
    for (let dz = -11; dz <= 11; dz++) for (let dx = -11; dx <= 11; dx++) {
      const m = Math.max(Math.abs(dx), Math.abs(dz));
      if (outside(s, get, dx, dz)) continue; // not in this chunk
      const [wx, wz] = local(s, put, get).W(dx, dz);
      const ground = groundAt(get, wx, wz, s.y + 12);
      // foundation down to the sand, and nothing (old dunes, cacti) left over the pyramid
      if (m <= 10) for (let y = Math.min(ground, y0 - 1); y < y0; y++) if (y > yF + 5 || m > 4) P(dx, y, dz, SS);
      for (let y = y0 + (m === 11 ? 1 : 0); y <= Math.max(ground + 2, y0 + 11); y++) {
        const k = y - y0, sz = 10 - k;
        if (m === 11) { if (y <= ground + 2) P(dx, y, dz, 0); continue; }
        if (k < 0 || k > 10 || m > sz) { P(dx, y, dz, 0); continue; }
        // the inner hall: a pyramid-shaped room two blocks in from the outside
        if (k >= 1 && k <= 8 && m <= sz - 2) {
          if (k === 8 && dx === 0 && dz === 0) P(dx, y, dz, B.hanging_lamp, 1);
          else P(dx, y, dz, 0);
          continue;
        }
        if (k === 0) {
          // the hall floor: rosestone lines along the diagonals all point at the centre tile (the secret)
          let id = SS;
          if (m <= 8) id = pchalk;
          if (m <= 8 && Math.abs(dx) === Math.abs(dz)) id = rose;
          if (m === 8 || (m === 0)) id = m === 0 ? prose : chalk;
          P(dx, y, dz, id);
          continue;
        }
        if (k === 10) { P(dx, y, dz, B.gold_block); continue; } // a golden capstone
        const band = k % 3 === 2;
        if (m === sz && !band && Math.abs(dx) !== Math.abs(dz)) {
          // steps on the slopes, low side out
          const out = Math.abs(dx) > Math.abs(dz) ? face(Math.sign(dx), 0) : face(0, Math.sign(dz));
          P(dx, y, dz, steps, out);
        } else P(dx, y, dz, band && m === sz ? rose : SS);
      }
    }
    // the hall: four posts with torches
    for (const [dx, dz] of [[-5, -5], [5, -5], [-5, 5], [5, 5]]) { P(dx, y0 + 1, dz, pchalk); P(dx, y0 + 2, dz, B.torch); }
    // the entrance on the local -z side: a doorway through the wall and a patterned gate in front
    for (let dz = -11; dz <= -6; dz++) for (let dx = -1; dx <= 1; dx++) for (let y = y0 + 1; y <= y0 + 3; y++) P(dx, y, dz, 0);
    for (let dx = -1; dx <= 1; dx++) P(dx, y0, -10, pchalk), P(dx, y0, -9, pchalk);
    for (const dx of [-2, 2]) for (let k = 1; k <= 4; k++) P(dx, y0 + k, -10, k % 2 ? rose : chalk);
    for (let dx = -2; dx <= 2; dx++) P(dx, y0 + 4, -10, dx === 0 ? B.gold_block : Math.abs(dx) === 1 ? chalk : prose);
    for (let dx = -1; dx <= 1; dx++) P(dx, y0 + 5, -10, steps, face(0, -1));
    // the treasure room below, reached through the centre tile
    for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) for (let y = yF; y <= yF + 5; y++) {
      const m = Math.max(Math.abs(dx), Math.abs(dz));
      if (m <= 3 && y > yF && y < yF + 4) P(dx, y, dz, 0);
      else if (y === yF) P(dx, y, dz, m === 3 ? rose : m <= 1 ? prose : pchalk);
      else P(dx, y, dz, m === 4 ? SS : y === yF + 4 ? SS : SS);
    }
    for (let y = yF + 1; y < y0; y++) {
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) if (y > yF + 3) P(dx, y, dz, SS);
      P(0, y, 0, B.ladder, wall(1, 0));
      if (y <= yF + 3) P(1, y, 0, prose); // the ladder's post down in the room
    }
    // the trap: sand in the ceiling over the treasure (see springTrap), two deep
    for (const [dx, dz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { P(dx, yF + 4, dz, B.sand); P(dx, yF + 5, dz, B.sand); }
    P(0, yF + 1, 3, B.chest, chestMeta(face(0, -1), LOOT.treasure));
    P(-3, yF + 1, -1, B.chest, chestMeta(face(1, 0), LOOT.pyramid));
    P(3, yF + 1, -1, B.chest, chestMeta(face(-1, 0), LOOT.pyramid));
    P(0, yF + 3, -2, B.hanging_lamp, 1);
    for (const dx of [-1, 1]) P(dx, yF + 1, 3, B.gold_block);
  },
};

// ---------------------------------------------------------------- jungle ruins
const ruinsBiome = (_g: ChunkGen) => 'jungle';
const ruins: KindDef = {
  kind: 'ruins', dim: 0, R: 288, off: 101, salt: 7002, r: 12, tries: 6,
  find(g, x, z, seed) {
    const want = ruinsBiome(g);
    if (bio(g, x, z) !== want) return null;
    const h = ow(g).height(x, z);
    if (h <= SEA + 1 || h + 12 >= H) return null;
    for (const [dx, dz] of [[7, 7], [-7, 7], [7, -7], [-7, -7]]) {
      const hh = ow(g).height(x + dx, z + dz);
      if (hh <= SEA || Math.abs(hh - h) > 3) return null;
    }
    return { kind: 'ruins', x, y: h, z, rot: Math.floor(hash3(x, 2, z, seed) * 4), r: 12, a: 0, b: 0, c: 0 };
  },
  build(s, put, get) {
    const { P, face } = local(s, put, get), y = s.y, sd = s.x * 31 + s.z;
    const brick = (dx: number, yy: number, dz: number) => {
      const r = hash3(s.x + dx * 7, yy, s.z + dz * 13, sd);
      return r < 0.4 ? B.mossy_stone_bricks : r < 0.65 ? B.cracked_stone_bricks : r < 0.92 ? B.stone_bricks : B.mossy_cobble;
    };
    const vine = B.vine ?? B.vines ?? B.jungle_vine ?? B.jungle_vines;
    const leaf = B.jungle_leaves ?? B.oak_leaves;
    // the courtyard: a cracked floor with bits missing, trees and bushes cleared out of it
    for (let dz = -8; dz <= 8; dz++) for (let dx = -8; dx <= 8; dx++) {
      const d = Math.max(Math.abs(dx), Math.abs(dz));
      if (outside(s, get, dx, dz)) continue; // not in this chunk
      const [wx, wz] = local(s, put, get).W(dx, dz);
      const ground = groundAt(get, wx, wz, s.y + 12);
      if (d <= 6) {
        for (let yy = Math.min(ground, y - 1); yy < y; yy++) P(dx, yy, dz, B.stone_bricks);
        if (hash3(wx, y, wz, sd + 1) < 0.85 || d <= 1) P(dx, y, dz, brick(dx, y, dz));
        else P(dx, y, dz, B.grass);
        for (let yy = y + 1; yy <= y + 9; yy++) P(dx, yy, dz, 0);
      } else if (hash3(wx, y, wz, sd + 2) < 0.25 && ground <= y + 1 && ground >= y - 1) P(dx, ground, dz, brick(dx, ground, dz));
    }
    // broken walls round the edge, with a gap for a way in on each side
    for (let dz = -6; dz <= 6; dz++) for (let dx = -6; dx <= 6; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dz)) !== 6 || Math.min(Math.abs(dx), Math.abs(dz)) <= 1) continue;
      const tall = Math.floor(hash3(s.x + dx, 3, s.z + dz, sd) * 4.5);
      for (let k = 1; k <= tall; k++) P(dx, y + k, dz, brick(dx, y + k, dz));
      if (tall >= 2 && hash3(s.x + dx, 4, s.z + dz, sd) < 0.5) P(dx, y + tall + 1, dz, leaf);
      if (vine !== undefined && tall >= 3) {
        const ox = Math.abs(dx) === 6 ? -Math.sign(dx) : 0, oz = Math.abs(dz) === 6 ? -Math.sign(dz) : 0;
        if (hash3(s.x + dx, 5, s.z + dz, sd) < 0.5) for (let k = tall; k >= 2; k--) P(dx + ox, y + k, dz + oz, vine);
      }
    }
    // tall pillars: two still standing, two fallen over
    const pil = [[-4, -4], [4, -4], [-4, 4], [4, 4]];
    pil.forEach(([px, pz], i) => {
      const fallen = (i + Math.floor(hash3(s.x, 6, s.z, sd) * 4)) % 4 < 2;
      if (!fallen) {
        for (let k = 1; k <= 6; k++) P(px, y + k, pz, brick(px, y + k, pz));
        P(px, y + 7, pz, leaf);
        if (vine !== undefined) for (let k = 6; k >= 3; k--) P(px + Math.sign(-px), y + k, pz, vine);
      } else {
        // a stump, then the rest lying on the ground pointing away from the middle
        P(px, y + 1, pz, brick(px, y + 1, pz));
        const sx = Math.sign(px), sz = Math.sign(pz);
        const along = i % 2 ? [sx, 0] : [0, sz];
        for (let k = 2; k <= 5; k++) P(px + along[0] * k, y + 1, pz + along[1] * k, brick(px + k, y + 1, pz));
        P(px + along[0] * 2, y + 2, pz + along[1] * 2, leaf);
      }
    });
    // the middle: a raised altar with the chest on it
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dz === 0) P(0, y + 1, 0, B.chiseled_stone_bricks ?? B.mossy_stone_bricks);
      else if (dx === 0 || dz === 0) P(dx, y + 1, dz, blk('stone_brick_steps'), face(dx, dz));
      else P(dx, y + 1, dz, B.mossy_stone_bricks);
    }
    P(0, y + 2, 0, B.chest, chestMeta(face(0, -1), LOOT.ruins));
    for (const [dx, dz] of [[-1, -1], [1, 1]]) P(dx, y + 2, dz, B.torch);
  },
};

// ---------------------------------------------------------------- mesa (or mountain) mineshaft
const shaftBiome = (_g: ChunkGen) => 'mesa';
const mineshaft: KindDef = {
  kind: 'mineshaft', dim: 0, R: 320, off: 203, salt: 7003, r: 44, tries: 8,
  find(g, x, z, seed) {
    const want = shaftBiome(g);
    if (bio(g, x, z) !== want) return null;
    const h = ow(g).height(x, z);
    if (h < SEA + (want === 'mesa' ? 8 : 12)) return null;
    const yT = h - 7;
    if (yT < 8 || yT + 6 >= H) return null;
    // a way out: walk each way until the hillside drops to about the tunnel's floor
    const r0 = Math.floor(hash3(x, 3, z, seed) * 4);
    for (let i = 0; i < 4; i++) {
      const d = (r0 + i) % 4, [ux, uz] = DIR4[d];
      for (let k = 6; k <= 34; k++) {
        const hh = ow(g).height(x + ux * k, z + uz * k);
        if (hh > yT + 2) continue;
        if (hh < yT - 6) break; // a cliff: try another way
        return { kind: 'mineshaft', x, y: yT, z, rot: d, r: 44, a: k + 1, b: 8 + Math.floor(hash3(x, 4, z, seed) * 9), c: 8 + Math.floor(hash3(x, 5, z, seed) * 9) };
      }
    }
    return null;
  },
  build(s, put, get) {
    // local +z is the way out (rot turns it); a = length to the hillside, b and c the side tunnels
    const { P, G, face, wall } = local(s, put, get), y = s.y, sd = s.x * 17 + s.z * 5;
    const mesa = s.r > 0 && hasKey('terracotta');
    const fence = B.fence, plank = B.oak_planks;
    const solidish = (id: number) => id !== 0 && id !== B.water && id !== B.glowshroom && id !== -1;
    const ore = (dx: number, yy: number, dz: number) => {
      const r = hash3(s.x + dx, yy, s.z + dz, sd);
      if (r > 0.14) return 0;
      return r < 0.05 ? B.coal_ore : r < 0.1 ? B.iron_ore : r < (mesa ? 0.135 : 0.125) ? B.gold_ore : B.spark_ore;
    };
    /** One straight tunnel from (0,0) along local (ux, uz), `len` long, 3 wide and 3 tall. */
    const tunnel = (ux: number, uz: number, len: number, from: number) => {
      const px = uz, pz = -ux; // sideways
      for (let k = from; k <= len; k++) {
        const cx = ux * k, cz = uz * k;
        for (let w = -2; w <= 2; w++) {
          const ax = cx + px * w, az = cz + pz * w;
          for (let yy = y; yy <= y + 4; yy++) {
            const edge = Math.abs(w) === 2 || yy === y || yy === y + 4;
            if (edge) {
              // walls, floor and roof: whatever rock is there, with ore showing here and there
              const cur = G(ax, yy, az);
              if (yy === y && Math.abs(w) < 2 && !solidish(cur)) P(ax, yy, az, plank);
              else if (cur === -1) continue;
              else if (yy !== y && solidish(cur)) { const o = ore(ax, yy, az); if (o) P(ax, yy, az, o); }
              continue;
            }
            P(ax, yy, az, 0);
          }
        }
        // a wooden frame every 4 blocks; a torch on the wall between them
        if (k % 4 === 0 && k > 0) {
          for (const w of [-1, 1]) { P(cx + px * w, y + 1, cz + pz * w, fence); P(cx + px * w, y + 2, cz + pz * w, fence); }
          for (let w = -1; w <= 1; w++) P(cx + px * w, y + 3, cz + pz * w, plank);
        } else if (k % 8 === 2) {
          P(cx + px * 2, y + 2, cz + pz * 2, plank);
          P(cx + px, y + 2, cz + pz, B.torch, wall(px, pz));
        }
      }
    };
    tunnel(0, 1, s.a, 2);
    tunnel(1, 0, s.b, 2);
    tunnel(-1, 0, s.c, 2);
    tunnel(0, -1, 10, 2);
    // the hub: a little room where the tunnels meet, with a hanging lamp
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
      P(dx, y, dz, plank);
      for (let yy = y + 1; yy <= y + 4; yy++) P(dx, yy, dz, 0);
      P(dx, y + 5, dz, plank);
    }
    for (const [dx, dz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) for (let yy = y + 1; yy <= y + 4; yy++) P(dx, yy, dz, B.peeled_oak_log ?? B.oak_log);
    P(0, y + 4, 0, B.hanging_lamp, 1);
    // the loot at the end of the -z tunnel, in a little alcove, with a lamp beside it
    P(0, y + 1, -11, B.chest, chestMeta(face(0, 1), LOOT.mineshaft));
    P(1, y + 1, -11, B.hanging_lamp, 0);
    P(-1, y + 1, -11, B.coal_block);
    // the way in on the hillside: a bigger frame
    for (const w of [-2, 2]) for (let yy = y + 1; yy <= y + 3; yy++) P(w, yy, s.a, B.peeled_oak_log ?? B.oak_log);
    for (let w = -2; w <= 2; w++) P(w, y + 4, s.a, plank);
  },
};

// ---------------------------------------------------------------- ruined portals
const portal: KindDef = {
  kind: 'portal', dim: 0, R: 384, off: 59, salt: 7004, r: 7, tries: 4,
  find(g, x, z, seed) {
    const h = ow(g).height(x, z);
    if (h <= SEA + 1 || h + 10 >= H) return null;
    for (const [dx, dz] of [[4, 4], [-4, 4], [4, -4], [-4, -4]]) {
      const hh = ow(g).height(x + dx, z + dz);
      if (hh <= SEA || Math.abs(hh - h) > 2) return null;
    }
    // which three frame blocks are broken: one cobbled, one mossy, one gone
    const pick = Math.floor(hash3(x, 9, z, seed) * 10);
    return { kind: 'portal', x, y: h, z, rot: Math.floor(hash3(x, 8, z, seed) * 4), r: 7, a: pick, b: (pick + 3 + Math.floor(hash3(x, 10, z, seed) * 3)) % 10, c: (pick + 7) % 10 };
  },
  build(s, put, get) {
    const { P, face } = local(s, put, get), y = s.y;
    const sd = s.x * 13 + s.z;
    // a ragged patch of old stone under it
    for (let dz = -5; dz <= 5; dz++) for (let dx = -5; dx <= 5; dx++) {
      const d = Math.sqrt(dx * dx + dz * dz) + hash3(s.x + dx, 1, s.z + dz, sd) * 1.6;
      if (d > 5.2) continue;
      if (outside(s, get, dx, dz)) continue; // not in this chunk
      const [wx, wz] = local(s, put, get).W(dx, dz);
      const ground = groundAt(get, wx, wz, s.y + 12);
      const r = hash3(wx, 2, wz, sd);
      const id = r < 0.45 ? B.cracked_stone_bricks : r < 0.65 ? B.stone_bricks : r < 0.8 ? B.mossy_cobble : r < 0.92 ? B.cobble : B.gravel;
      for (let yy = Math.min(ground, y - 1); yy < y; yy++) P(dx, yy, dz, B.stone);
      P(dx, y, dz, id);
      for (let yy = y + 1; yy <= Math.max(ground, y) + 6; yy++) P(dx, yy, dz, 0);
      if (d < 4.5 && r > 0.96) P(dx, y + 1, dz, B.mossy_cobble);
    }
    // the ring: 2 wide and 3 tall inside, in the local x-y plane; ten frame blocks (corners not needed)
    const frame: [number, number][] = [[0, 1], [1, 1], [-1, 2], [-1, 3], [-1, 4], [2, 2], [2, 3], [2, 4], [0, 5], [1, 5]];
    frame.forEach(([fx, fy], i) => {
      const id = i === s.a ? B.cobble : i === s.b ? B.mossy_cobble : i === s.c ? 0 : B.glimmer_block;
      P(fx, y + fy, 0, id);
    });
    P(-1, y + 1, 0, B.mossy_cobble); P(2, y + 1, 0, B.cracked_stone_bricks); P(2, y + 5, 0, B.mossy_cobble);
    // the missing one lies on the ground nearby, and the chest has the rest
    P(4, y + 1, -1, B.glimmer_block);
    P(-3, y + 1, 2, B.chest, chestMeta(face(1, 0), LOOT.portal));
  },
};

// ---------------------------------------------------------------- Glimmer Realm: crystal shrines
const islandTop = (g: ChunkGen, x: number, z: number, tmp: Int16Array) => {
  const n = (g as GlimmerGen).islands(x, z, tmp);
  let t = -1;
  for (let i = 0; i < n; i++) t = Math.max(t, tmp[i * 2 + 1]);
  return t;
};
const shrine: KindDef = {
  kind: 'shrine', dim: 1, R: 224, off: 31, salt: 7005, r: 6, tries: 10,
  find(g, x, z, seed) {
    const tmp = new Int16Array(8), t = islandTop(g, x, z, tmp);
    if (t < 20 || t + 9 >= H) return null;
    for (const [dx, dz] of [[3, 3], [-3, 3], [3, -3], [-3, -3], [3, 0], [-3, 0], [0, 3], [0, -3]]) {
      const tt = islandTop(g, x + dx, z + dz, tmp);
      if (tt < 0 || Math.abs(tt - t) > 2) return null;
    }
    return { kind: 'shrine', x, y: t, z, rot: Math.floor(hash3(x, 1, z, seed) * 4), r: 6, a: 0, b: 0, c: 0 };
  },
  build(s, put, get, g) {
    const { P, face } = local(s, put, get), t = s.y, tmp = new Int16Array(8);
    const floor = B.polished_chalkstone, plank = B.crystalwood_planks;
    for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) {
      const m = Math.max(Math.abs(dx), Math.abs(dz));
      if (outside(s, get, dx, dz)) continue; // not in this chunk
      const [wx, wz] = local(s, put, get).W(dx, dz);
      for (let yy = t + 1; yy <= t + 7; yy++) P(dx, yy, dz, 0);
      if (m === 4) continue;
      const top = islandTop(g, wx, wz, tmp);
      for (let yy = Math.max(top + 1, t - 3); yy < t; yy++) P(dx, yy, dz, B.palestone);
      P(dx, t, dz, m === 3 ? B.starmoss : (dx + dz) % 2 ? floor : B.chalkstone);
    }
    for (const [dx, dz] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) {
      for (let k = 1; k <= 4; k++) P(dx, t + k, dz, B.glimmer_crystal);
      P(dx, t + 5, dz, B.starlite_block);
      P(dx, t + 6, dz, B.crystal_cluster);
    }
    for (let k = -2; k <= 2; k++) for (const e of [-3, 3]) { P(k, t + 5, e, plank); P(e, t + 5, k, plank); }
    // the pedestal
    P(0, t + 1, 0, B.polished_chalkstone);
    P(0, t + 2, 0, B.chest, chestMeta(face(0, -1), LOOT.shrine));
    for (const [dx, dz] of [[-1, 0], [1, 0], [0, 1], [0, -1]]) P(dx, t + 1, dz, B.crystal_cluster);
  },
};

// ---------------------------------------------------------------- Underglow: mushroom huts
const POOL_Y = 13;
const hut: KindDef = {
  kind: 'hut', dim: 2, R: 272, off: 77, salt: 7006, r: 8, tries: 10,
  find(g, x, z, seed) {
    const u = g as UnderglowGen;
    const f = u.floorAt(x, z);
    if (f <= POOL_Y + 1) return null;
    for (const [dx, dz] of [[0, 0], [6, 6], [-6, 6], [6, -6], [-6, -6], [4, 0], [-4, 0], [0, 4], [0, -4]]) {
      const ff = u.floorAt(x + dx, z + dz), cc = u.ceilAt(x + dx, z + dz);
      if (Math.abs(ff - f) > 2 || cc - f < 14) return null;
    }
    return { kind: 'hut', x, y: f, z, rot: Math.floor(hash3(x, 1, z, seed) * 4), r: 8, a: hash3(x, 2, z, seed) < 0.5 ? 1 : 0, b: 0, c: 0 };
  },
  build(s, put, get, g) {
    const { P, face } = local(s, put, get), f = s.y, u = g as UnderglowGen;
    const cap = s.a ? B.teal_cap : B.amber_cap;
    for (let dz = -7; dz <= 7; dz++) for (let dx = -7; dx <= 7; dx++) {
      const m = Math.max(Math.abs(dx), Math.abs(dz)), d = Math.sqrt(dx * dx + dz * dz);
      if (outside(s, get, dx, dz)) continue; // not in this chunk
      const [wx, wz] = local(s, put, get).W(dx, dz);
      if (m <= 3) {
        for (let yy = Math.min(u.floorAt(wx, wz), f - 1); yy < f; yy++) P(dx, yy, dz, B.duskstone);
        P(dx, f, dz, B.duskstone_bricks);
        for (let yy = f + 1; yy <= f + 4; yy++) P(dx, yy, dz, m === 3 ? B.shroom_stem : 0);
      } else if (d <= 6.6) for (let yy = f + 1; yy <= f + 4; yy++) P(dx, yy, dz, 0);
      // the cap: a wide dome over the hut with a rim hanging down
      if (d <= 6.4) P(dx, f + 5, dz, cap);
      if (d <= 6.4 && d > 5.2) P(dx, f + 4, dz, cap);
      if (d <= 5.2) P(dx, f + 6, dz, cap);
      if (d <= 3.6) P(dx, f + 7, dz, cap);
      if (d <= 1.5) P(dx, f + 8, dz, cap);
    }
    // a door, two round windows and a lamp
    P(0, f + 1, -3, B.door, face(0, -1));
    P(0, f + 2, -3, B.door, face(0, -1) | 8);
    P(-3, f + 2, 0, B.glass); P(3, f + 2, 0, B.glass);
    P(0, f + 4, 0, B.hanging_lamp, 1);
    P(0, f + 1, 2, B.chest, chestMeta(face(0, -1), LOOT.hut));
    P(-2, f + 1, 2, B.workbench);
    const gs = POT_PLANTS.indexOf(B.glowshroom);
    P(2, f + 1, 2, B.planter, gs > 0 ? gs : 0);
    P(2, f + 1, -2, B.planter, gs > 0 ? gs : 0);
    // a brick path to the door
    for (let k = 4; k <= 6; k++) P(0, f, -k, B.duskstone_bricks);
  },
};

// ---------------------------------------------------------------- the old bunker
// A weathered shack on high ground; a hatch in its floor opens on a ladder shaft that drops ~50 blocks to
// a maze of brick corridors and rooms on two levels near the bottom of the world (floors at y 3 and 8).
//
// The plan (rooms, maze, every block of the underground part) is worked out once per bunker from the
// seed and kept in a small cache: a 79x79x13 volume of block ids (KEEP = leave the rock as it is). Each
// chunk copies only its own columns, so its walls are built after the caves and always win.
const BN = 13, BC = 6, BS = BN * BC + 1;       // 13x13 cells of 6 blocks: 79 blocks across
const BY0 = 1, BY1 = 13, BYN = BY1 - BY0 + 1;   // the volume's y range
const LF = [3, 8];                              // floor y of the lower and upper level
const TOP = 12;                                 // ceiling of the upper level and of the tall rooms
const HC = 42;                                  // the shaft's column in plan coordinates (middle of the hall)
const KEEP = 255;
/** Loot sub-kinds of the bunker's chests (bits 2-3 of the chest meta, under loot kind LOOT.bunker). */
const BL = { storage: 0, pantry: 1, gear: 2, vault: 3 } as const;
const bchest = (face: number, sub: number) => face | (sub << 2) | (LOOT.bunker << 4);

interface BRoom {
  kind: string; lv: number; tall: boolean;
  i0: number; j0: number; i1: number; j1: number;
  x0: number; z0: number; x1: number; z1: number;
  /** Openings into the room: the boundary block and the way in (dx, dz). */
  ways: [number, number, number, number][];
}
interface BPlan { ox: number; oz: number; id: Uint8Array; meta: Uint8Array; rooms: BRoom[]; wells: number; unreached: string[] }

const plans = new Map<string, BPlan>();
function bunkerPlan(s: Site): BPlan {
  const key = `${s.x},${s.z},${s.c}`;
  const had = plans.get(key);
  if (had) return had;
  const p = makeBunker(s);
  plans.set(key, p);
  if (plans.size > 3) plans.delete(plans.keys().next().value as string); // keep the newest few
  return p;
}

function makeBunker(s: Site): BPlan {
  const rnd = rng((Math.imul(s.x, 92837111) ^ Math.imul(s.z, 689287499) ^ s.c) >>> 0);
  const sd = (s.x * 7 + s.z * 13 + s.c) | 0;
  const id = new Uint8Array(BS * BS * BYN).fill(KEEP), meta = new Uint8Array(BS * BS * BYN);
  const vi = (x: number, y: number, z: number) => (y - BY0) * BS * BS + z * BS + x;
  const P = (x: number, y: number, z: number, b: number, m = 0) => {
    if (x < 0 || x >= BS || z < 0 || z >= BS || y < BY0 || y > BY1) return;
    const i = vi(x, y, z); id[i] = b; meta[i] = m;
  };
  const GV = (x: number, y: number, z: number) => (x < 0 || x >= BS || z < 0 || z >= BS || y < BY0 || y > BY1 ? KEEP : id[vi(x, y, z)]);
  const pick = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)];

  // ---- which cells exist: a rough circle, so the outline isn't a square
  const use = new Uint8Array(BN * BN);
  for (let j = 0; j < BN; j++) for (let i = 0; i < BN; i++) {
    const d = Math.hypot(i - 6.5, j - 6.5) + hash3(i, 1, j, sd) * 0.9;
    use[j * BN + i] = d < 6.9 ? 1 : 0;
  }
  // ---- rooms
  const rooms: BRoom[] = [];
  const occ = [new Int16Array(BN * BN).fill(-1), new Int16Array(BN * BN).fill(-1)];
  const fits = (lv: number, tall: boolean, i0: number, j0: number, w: number, h: number) => {
    if (i0 < 0 || j0 < 0 || i0 + w > BN || j0 + h > BN) return false;
    for (let j = j0; j < j0 + h; j++) for (let i = i0; i < i0 + w; i++) {
      const c = j * BN + i;
      if (!use[c] || occ[lv][c] >= 0 || (tall && occ[1 - lv][c] >= 0)) return false;
    }
    return true;
  };
  const add = (kind: string, lv: number, tall: boolean, i0: number, j0: number, w: number, h: number) => {
    const r: BRoom = { kind, lv, tall, i0, j0, i1: i0 + w - 1, j1: j0 + h - 1, x0: i0 * BC + 1, z0: j0 * BC + 1, x1: (i0 + w) * BC - 1, z1: (j0 + h) * BC - 1, ways: [] };
    rooms.push(r);
    for (let j = j0; j < j0 + h; j++) for (let i = i0; i < i0 + w; i++) { occ[lv][j * BN + i] = rooms.length - 1; if (tall) occ[1 - lv][j * BN + i] = rooms.length - 1; }
    return r;
  };
  const place = (kind: string, lv: number, w: number, h: number, tall = false) => {
    for (let t = 0; t < 300; t++) {
      const [ww, hh] = rnd() < 0.5 ? [w, h] : [h, w];
      const i0 = Math.floor(rnd() * (BN - ww + 1)), j0 = Math.floor(rnd() * (BN - hh + 1));
      if (fits(lv, tall, i0, j0, ww, hh)) return add(kind, lv, tall, i0, j0, ww, hh);
    }
    return null;
  };
  add('hall', 0, true, 6, 6, 2, 2); // room 0: the shaft comes down in its middle
  const lib = place('library', 0, 3, 2);
  // the vault shares a wall with the library (its only way in is the secret shelf)
  let vault: BRoom | null = null, secret: [number, number, number, number] | null = null;
  if (lib) {
    const opts: [number, number, number, number, number, number][] = []; // i0, j0, then the secret's library cell and step
    for (let k = -1; k <= lib.i1 - lib.i0; k++) {
      opts.push([lib.i0 + k, lib.j0 - 2, lib.i0 + Math.max(0, k), lib.j0, 0, -1]);
      opts.push([lib.i0 + k, lib.j1 + 1, lib.i0 + Math.max(0, k), lib.j1, 0, 1]);
    }
    for (let k = -1; k <= lib.j1 - lib.j0; k++) {
      opts.push([lib.i0 - 2, lib.j0 + k, lib.i0, lib.j0 + Math.max(0, k), -1, 0]);
      opts.push([lib.i1 + 1, lib.j0 + k, lib.i1, lib.j0 + Math.max(0, k), 1, 0]);
    }
    for (let t = opts.length; t > 1; t--) { const a = Math.floor(rnd() * t); [opts[t - 1], opts[a]] = [opts[a], opts[t - 1]]; }
    for (const [i0, j0, ci, cj, di, dj] of opts) {
      if (!fits(0, false, i0, j0, 2, 2)) continue;
      vault = add('vault', 0, false, i0, j0, 2, 2);
      secret = [ci, cj, di, dj];
      break;
    }
  }
  place('generator', 0, 2, 2, true);
  place('flooded', 0, 2, 2);
  place('armory', 0, 2, 1);
  place('infirmary', 0, 2, 1);
  place('maproom', 1, 3, 3);
  place('bunks', 1, 3, 2);
  place('mess', 1, 3, 2);
  place('storage', 1, 3, 2);
  place('pantry', 1, 2, 2);
  place('workshop', 1, 2, 2);
  place('farm', 1, 2, 2);
  const roomAt = (lv: number, i: number, j: number) => { const r = occ[lv][j * BN + i]; return r >= 0 ? rooms[r] : null; };

  // ---- the maze: a random spanning tree over each level's cells (a room counts as one node), plus a few loops
  type Edge = [lv: number, i: number, j: number, di: number, dj: number];
  const links: Edge[] = [];
  const canLink = (lv: number, i: number, j: number, di: number, dj: number) => {
    const a = j * BN + i, b = (j + dj) * BN + i + di;
    if (i + di >= BN || j + dj >= BN || !use[a] || !use[b]) return false;
    const ra = roomAt(lv, i, j), rb = roomAt(lv, i + di, j + dj);
    if (ra && ra === rb) return false;
    for (const [r, side] of [[ra, 1], [rb, -1]] as [BRoom | null, number][]) {
      if (!r) continue;
      if (r.kind === 'vault') return false;
      if (r.kind === 'generator' && lv === 1) return false;
      if (r.kind === 'hall') {
        // the way out of the hall: on the lower floor any side but behind the stairs; upstairs only onto the balcony
        const ci = side > 0 ? i : i + di, cj = side > 0 ? j : j + dj, oi = di * side, oj = dj * side;
        if (lv === 0 && ci === 6 && cj === 7 && oi === -1) return false;
        if (lv === 1 && !(cj === 6 && (oj === -1 || (ci === 6 && oi === -1) || (ci === 7 && oi === 1)))) return false;
      }
    }
    return true;
  };
  const NODES = BN * BN;
  for (let lv = 0; lv < 2; lv++) {
    const par = new Int32Array(NODES + rooms.length).map((_, k) => k);
    const find = (k: number): number => { while (par[k] !== k) { par[k] = par[par[k]]; k = par[k]; } return k; };
    const node = (i: number, j: number) => { const r = occ[lv][j * BN + i]; return r >= 0 ? NODES + r : j * BN + i; };
    const edges: Edge[] = [];
    for (let j = 0; j < BN; j++) for (let i = 0; i < BN; i++) for (const [di, dj] of [[1, 0], [0, 1]]) if (canLink(lv, i, j, di, dj)) edges.push([lv, i, j, di, dj]);
    for (let t = edges.length; t > 1; t--) { const a = Math.floor(rnd() * t); [edges[t - 1], edges[a]] = [edges[a], edges[t - 1]]; }
    const rest: Edge[] = [];
    for (const e of edges) {
      const a = find(node(e[1], e[2])), b = find(node(e[1] + e[3], e[2] + e[4]));
      if (a !== b) { par[a] = b; links.push(e); } else rest.push(e);
    }
    // loops: some extra corridor links, and a second way into some rooms
    const roomWays = new Map<BRoom, number>();
    for (const e of rest) {
      const ra = roomAt(lv, e[1], e[2]), rb = roomAt(lv, e[1] + e[3], e[2] + e[4]);
      const r = ra ?? rb;
      if (!r) { if (rnd() < 0.13) links.push(e); continue; }
      if (r.kind === 'hall' || (ra && rb)) continue;
      const n = roomWays.get(r) ?? 0;
      if (n < 1 && rnd() < 0.3) { roomWays.set(r, n + 1); links.push(e); }
    }
  }
  // ladder wells between the floors: first to reach any part the hall can't, then two more for loops
  const isCorr = (lv: number, i: number, j: number) => use[j * BN + i] === 1 && occ[lv][j * BN + i] < 0;
  const ldir = [new Uint8Array(BN * BN), new Uint8Array(BN * BN)];
  for (const [lv, i, j, di, dj] of links) { ldir[lv][j * BN + i] |= 1 << dirIndex(di, dj); ldir[lv][(j + dj) * BN + i + di] |= 1 << dirIndex(-di, -dj); }
  const wells: [number, number, number][] = []; // cell i, j and the wall the ladder is on (DIR4)
  const wellSet = new Set<number>();
  const reach = () => {
    const adj = [new Map<number, number[]>(), new Map<number, number[]>()];
    for (const [lv, i, j, di, dj] of links) {
      const nd = (a: number, b: number) => { const r = occ[lv][b * BN + a]; return r >= 0 ? NODES + r : b * BN + a; };
      const a = nd(i, j), b = nd(i + di, j + dj), m = adj[lv];
      if (!m.has(a)) m.set(a, []); if (!m.has(b)) m.set(b, []);
      m.get(a)!.push(b); m.get(b)!.push(a);
    }
    const seen = [new Set<number>(), new Set<number>()];
    const st: [number, number][] = [[0, NODES], [1, NODES]];
    while (st.length) {
      const [lv, k] = st.pop()!;
      if (seen[lv].has(k)) continue;
      seen[lv].add(k);
      for (const n of adj[lv].get(k) ?? []) st.push([lv, n]);
      if (k < NODES && wellSet.has(k)) st.push([1 - lv, k]);
    }
    return seen;
  };
  const order: number[] = [];
  for (let c = 0; c < NODES; c++) order.push(c);
  for (let t = order.length; t > 1; t--) { const a = Math.floor(rnd() * t); [order[t - 1], order[a]] = [order[a], order[t - 1]]; }
  const wellSide = (c: number) => { for (let d = 0; d < 4; d++) if (!(ldir[0][c] & (1 << d)) && !(ldir[1][c] & (1 << d))) return d; return -1; };
  const okWell = (c: number) => {
    const i = c % BN, j = (c / BN) | 0;
    return i > 0 && j > 0 && i < BN - 1 && j < BN - 1 && isCorr(0, i, j) && isCorr(1, i, j) && Math.abs(i - 6.5) + Math.abs(j - 6.5) >= 3
      && wellSide(c) >= 0 && wells.every(([a, b]) => Math.abs(a - i) + Math.abs(b - j) > 3);
  };
  for (let pass = 0; pass < 8; pass++) {
    const seen = reach();
    const c = order.find(c => okWell(c) && seen[0].has(c) !== seen[1].has(c));
    if (c === undefined) break;
    wells.push([c % BN, (c / BN) | 0, wellSide(c)]); wellSet.add(c);
  }
  for (let extra = 0; extra < 2; extra++) {
    const seen = reach();
    const c = order.find(c => okWell(c) && seen[0].has(c) && seen[1].has(c) && wells.every(([a, b]) => Math.abs(a - c % BN) + Math.abs(b - ((c / BN) | 0)) > 5));
    if (c === undefined) break;
    wells.push([c % BN, (c / BN) | 0, wellSide(c)]); wellSet.add(c);
  }
  const seenAll = reach();
  const unreached = rooms.filter((r, k) => !seenAll[r.lv].has(NODES + k)).map(r => r.kind);

  // ---- paint each level's plan: 0 rock, 1 corridor, 2 room, 3 doorway with a door, 4 wide opening, 5 a tall room seen from upstairs
  const code = [new Uint8Array(BS * BS), new Uint8Array(BS * BS)];
  const rid = [new Int16Array(BS * BS).fill(-1), new Int16Array(BS * BS).fill(-1)];
  const node = [new Uint8Array(BS * BS), new Uint8Array(BS * BS)];
  rooms.forEach((r, k) => {
    for (let z = r.z0; z <= r.z1; z++) for (let x = r.x0; x <= r.x1; x++) {
      code[r.lv][z * BS + x] = 2; rid[r.lv][z * BS + x] = k;
      if (r.tall) code[1 - r.lv][z * BS + x] = 5;
    }
  });
  const deg = [new Uint8Array(BN * BN), new Uint8Array(BN * BN)];
  for (let lv = 0; lv < 2; lv++) for (let j = 0; j < BN; j++) for (let i = 0; i < BN; i++) {
    if (!isCorr(lv, i, j)) continue;
    for (let z = j * BC + 2; z <= j * BC + 4; z++) for (let x = i * BC + 2; x <= i * BC + 4; x++) { code[lv][z * BS + x] = 1; node[lv][z * BS + x] = 1; }
  }
  for (const [lv, i, j, di, dj] of links) {
    const ra = roomAt(lv, i, j), rb = roomAt(lv, i + di, j + dj);
    deg[lv][j * BN + i]++; deg[lv][(j + dj) * BN + i + di]++;
    const room = ra ?? rb;
    const door = room ? room.kind !== 'hall' && rnd() < 0.45 : rnd() < 0.07;
    const bx = (i + di) * BC, bz = (j + dj) * BC; // the boundary line
    for (let k = 2; k <= BC + 4; k++) for (let w = 2; w <= 4; w++) {
      const x = di ? i * BC + k : i * BC + w, z = di ? j * BC + w : j * BC + k;
      const onB = di ? x === bx : z === bz;
      if (onB) {
        if (door && w !== 3) continue;
        code[lv][z * BS + x] = door ? 3 : 4;
        for (const [r, sgn] of [[ra, -1], [rb, 1]] as [BRoom | null, number][]) if (r) r.ways.push([x, z, di * sgn, dj * sgn]);
      } else if (code[lv][z * BS + x] === 0) code[lv][z * BS + x] = 1;
    }
  }
  // ---- build it: floors, air and ceilings where it's open, brick walls round the open parts
  const wallId = (x: number, y: number, z: number) => {
    const r = hash3(x, y, z, sd + 5);
    return r < 0.56 ? B.stone_bricks : r < 0.8 ? B.cracked_stone_bricks : r < 0.97 ? B.mossy_stone_bricks : B.mossy_cobble;
  };
  const roomFloor: Record<string, number[]> = {
    hall: [B.polished_slate, B.polished_slate, B.slate], vault: [B.polished_chalkstone], library: [B.oak_planks], generator: [B.polished_ashstone],
    flooded: [B.mossy_stone_bricks, B.mossy_cobble, B.stone_bricks], armory: [B.polished_slate], infirmary: [B.polished_chalkstone, B.chalkstone],
    maproom: [B.polished_slate], bunks: [B.pine_planks], mess: [B.oak_planks, B.birch_planks], storage: [B.slate, B.polished_slate],
    pantry: [B.cobble, B.stone_bricks], workshop: [B.stone_bricks, B.cobble], farm: [B.dirt],
  };
  const isOpen = (lv: number, x: number, z: number) => x >= 0 && z >= 0 && x < BS && z < BS && code[lv][z * BS + x] !== 0;
  const tallAt = (x: number, z: number) => { if (x < 0 || z < 0 || x >= BS || z >= BS) return false; const k = rid[0][z * BS + x]; return k >= 0 && rooms[k].tall; };
  for (let lv = 0; lv < 2; lv++) {
    const F = LF[lv];
    for (let z = 0; z < BS; z++) for (let x = 0; x < BS; x++) {
      const c = code[lv][z * BS + x];
      if (c === 5) continue;
      let nearTall = false;
      if (lv === 0) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (tallAt(x + dx, z + dz)) nearTall = true;
      if (c === 0) {
        let near = false;
        for (let dz = -1; dz <= 1 && !near; dz++) for (let dx = -1; dx <= 1; dx++) if (isOpen(lv, x + dx, z + dz)) { near = true; break; }
        if (!near) continue;
        for (let y = F; y <= (nearTall ? TOP : F + 4); y++) P(x, y, z, wallId(x, y, z));
        continue;
      }
      const k = rid[lv][z * BS + x], room = k >= 0 ? rooms[k] : null, tall = !!room?.tall;
      const fl = room ? pick(roomFloor[room.kind] ?? [B.slate]) : node[lv][z * BS + x] ? (hash3(x, 2, z, sd) < 0.85 ? B.polished_slate : B.slate) : (hash3(x, 3, z, sd) < 0.9 ? B.slate : B.cobble);
      P(x, F, z, fl);
      const top = tall ? TOP : F + 4;
      for (let y = F + 1; y < top; y++) P(x, y, z, 0);
      P(x, top, z, hash3(x, 4, z, sd) < 0.85 ? B.stone_bricks : B.cracked_stone_bricks);
      if (c === 3) {
        const along = isOpen(lv, x + 1, z) && isOpen(lv, x - 1, z);
        const f = along ? 3 : 0;
        P(x, F + 1, z, B.door, f); P(x, F + 2, z, B.door, f | 8); P(x, F + 3, z, wallId(x, F + 3, z));
      }
      if (nearTall && !tall) for (let y = F + 5; y <= TOP; y++) P(x, y, z, wallId(x, y, z));
    }
  }
  // ---- corridor dressing: lamps (some broken), trim at crossings, odd chests in dead ends
  for (let lv = 0; lv < 2; lv++) for (let j = 0; j < BN; j++) for (let i = 0; i < BN; i++) {
    if (!isCorr(lv, i, j)) continue;
    const F = LF[lv], cx = i * BC + 3, cz = j * BC + 3, d = deg[lv][j * BN + i], r = hash3(i, lv, j, sd + 11);
    if (r < 0.3) P(cx, F + 3, cz, B.hanging_lamp, 1);
    else if (r < 0.42) P(cx, F + 3, cz, B.fence); // a lamp that fell off long ago
    if (d >= 3) {
      for (const [a, b] of [[1, 1], [1, 5], [5, 1], [5, 5]]) for (let y = F + 1; y <= F + 3; y++) if (GV(i * BC + a, y, j * BC + b) !== 0) P(i * BC + a, y, j * BC + b, B.polished_ashstone);
      if (r >= 0.3) P(cx, F + 4, cz, B.iron_block);
      P(cx, F, cz, B.polished_rosestone);
    }
    if (d === 1 && !wellSet.has(j * BN + i) && hash3(i, lv, j, sd + 12) < 0.1) {
      // a dead end with something in it: a chest against the far wall
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ox = cx + di * 2, oz = cz + dj * 2;
        if (isOpen(lv, ox, oz)) continue;
        P(cx + di, F + 1, cz + dj, B.chest, bchest(dirIndex(-di, -dj), hash3(i, 5, j, sd) < 0.3 ? BL.pantry : BL.storage));
        break;
      }
    }
  }
  // ---- ladder wells between the levels (a hatch in the upper floor) and the hay-pit surprise
  for (const [i, j, d] of wells) {
    // the ladder hangs on a wall the cell has on both floors; a shut hatch in the upper floor over it
    const [dx, dz] = DIR4[d], x = i * BC + 3 + dx, z = j * BC + 3 + dz, wm = torchMetaFor(dx, dz);
    for (let y = LF[0] + 1; y <= LF[1]; y++) P(x, y, z, B.ladder, wm);
    P(x + dx, LF[0] + 4, z + dz, B.stone_bricks);
    P(x, LF[1] + 1, z, B.hatch, dirIndex(dz, -dx)); // lying shut on the upper floor over the hole
    P(i * BC + 3, LF[1] + 3, j * BC + 3, B.hanging_lamp, 1);
    P(i * BC + 3, LF[0] + 3, j * BC + 3, B.hanging_lamp, 1);
  }
  {
    // a corridor end on the lower floor: a hatch drops you two blocks onto hay, next to a little stash
    let done = false;
    for (let j = 1; j < BN - 1 && !done; j++) for (let i = 1; i < BN - 1 && !done; i++) {
      if (!isCorr(0, i, j) || deg[0][j * BN + i] !== 1 || wellSet.has(j * BN + i) || hash3(i, 9, j, sd) < 0.5) continue;
      const cx = i * BC + 3, cz = j * BC + 3;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (isOpen(0, cx + di * 2, cz + dj * 2)) continue;
        // the pit is at the end wall's foot; the ladder clings to that wall
        const px = cx + di, pz = cz + dj, sx = -dj, sz = di; // sideways
        for (let a = -2; a <= 2; a++) for (let b = -1; b <= 1; b++) for (let y = 1; y <= 2; y++) P(px + sx * a + di * b, y, pz + sz * a + dj * b, B.stone_bricks);
        P(px, 1, pz, B.hay); P(px + sx, 1, pz + sz, B.hay);
        P(px, 2, pz, B.ladder, torchMetaFor(di, dj)); P(px + sx, 2, pz + sz, 0);
        P(px + sx, LF[0], pz + sz, B.stone_bricks);
        P(px - sx, 2, pz - sz, B.chest, bchest(dirIndex(sx, sz), BL.pantry));
        P(px, LF[0], pz, B.ladder, torchMetaFor(di, dj)); // the way back up: one rung in the floor
        P(px, LF[0] + 1, pz, B.hatch, dirIndex(-sx, -sz)); // lying shut on the floor
        done = true; break;
      }
    }
  }
  // ---- the rooms
  const ctx: RoomCtx = { P, GV, rnd, sd, pick };
  for (const r of rooms) if (r.kind !== 'library') ROOMS[r.kind]?.(r, ctx);
  if (lib) ROOMS.library(lib, ctx, vault && secret ? secret : null);
  // ---- the shaft comes down inside a brick pillar in the middle of the hall
  const [lx, lz] = s.a ? DIR4[s.a] : [-1, 0];
  for (let y = LF[0] + 1; y < TOP; y++) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    if (dx === 0 && dz === 0) P(HC, y, HC, B.ladder, torchMetaFor(lx, lz));
    else P(HC + dx, y, HC + dz, (Math.abs(dx) + Math.abs(dz) === 2) && y === LF[1] ? B.lamp : wallId(HC + dx, y, HC + dz));
  }
  P(HC - lx, LF[0] + 1, HC - lz, 0); P(HC - lx, LF[0] + 2, HC - lz, 0); // the way out at the bottom
  return { ox: s.x - HC, oz: s.z - HC, id, meta, rooms, wells: wells.length, unreached: unreached.filter(k => k !== 'vault') };
}

interface RoomCtx {
  P: (x: number, y: number, z: number, b: number, m?: number) => void;
  GV: (x: number, y: number, z: number) => number;
  rnd: () => number; sd: number; pick: <T>(a: readonly T[]) => T;
}
/** Is (x, z) clear of the room's ways in (not right in front of one)? */
const clearOf = (r: BRoom, x: number, z: number, d = 1) => r.ways.every(([wx, wz, dx, dz]) => Math.max(Math.abs(x - (wx + dx)), Math.abs(z - (wz + dz))) > d);
/** The cells along the inside of a room's walls, with the way to face (into the room). */
function rim(r: BRoom, inset = 0) {
  const out: [number, number, number, number][] = [];
  const x0 = r.x0 + inset, x1 = r.x1 - inset, z0 = r.z0 + inset, z1 = r.z1 - inset;
  for (let x = x0; x <= x1; x++) { out.push([x, z0, 0, 1]); out.push([x, z1, 0, -1]); }
  for (let z = z0 + 1; z < z1; z++) { out.push([x0, z, 1, 0]); out.push([x1, z, -1, 0]); }
  return out;
}
const GLAZED = ['glazed_terracotta_red', 'glazed_terracotta_orange', 'glazed_terracotta_yellow', 'glazed_terracotta_white',
  'glazed_terracotta_pink', 'glazed_terracotta_light_gray', 'glazed_terracotta_brown', 'glazed_terracotta'];

const ROOMS: Record<string, (r: BRoom, c: RoomCtx, secret?: [number, number, number, number] | null) => void> = {
  hall(r, { P }) {
    const F = LF[0];
    // stairs up the west side to a balcony along the north wall (the upper floor's way in)
    for (let k = 0; k <= 4; k++) for (const x of [r.x0, r.x0 + 1]) {
      const z = r.z1 - 1 - k;
      for (let y = F + 1; y < F + 1 + k; y++) P(x, y, z, B.stone_bricks);
      P(x, F + 1 + k, z, B.stone_brick_steps, dirIndex(0, 1));
      P(r.x0 + 2, F + 2 + k, z, B.fence);
    }
    for (let z = r.z0; z <= r.z0 + 4; z++) for (let x = r.x0; x <= r.x1; x++) {
      if (z === r.z0 + 4 && x > r.x0 + 1) continue;
      P(x, LF[1], z, hash3(x, 8, z, 3) < 0.8 ? B.polished_slate : B.slate);
    }
    for (let x = r.x0 + 2; x <= r.x1; x++) P(x, LF[1] + 1, r.z0 + 3, B.fence);
    P(r.x0 + 2, LF[1] + 1, r.z0 + 4, B.fence);
    for (const [x, z] of [[r.x0 + 4, r.z0 + 3], [r.x1, r.z0 + 3]]) for (let y = F + 1; y < LF[1]; y++) P(x, y, z, B.polished_ashstone);
    // lamps, trim and a welcome chest
    for (const [x, z] of [[r.x0 + 2, r.z1 - 1], [r.x1 - 1, r.z1 - 1], [r.x1 - 1, r.z0 + 6]]) P(x, TOP - 1, z, B.hanging_lamp, 1);
    P(r.x1 - 2, LF[1] - 1, r.z0 + 1, B.hanging_lamp, 1);
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) if (Math.max(Math.abs(dx), Math.abs(dz)) === 2) P(HC + dx, F, HC + dz, B.polished_rosestone);
    if (clearOf(r, r.x1, r.z1)) P(r.x1, F + 1, r.z1, B.chest, bchest(dirIndex(-1, 0), BL.storage));
    if (clearOf(r, r.x1, r.z1 - 2)) P(r.x1, F + 1, r.z1 - 2, B.workbench);
  },
  vault(r, { P }) {
    const F = LF[0];
    // polished walls with iron posts, a gold-chequered floor, crystals, and the treasure on plinths
    for (let z = r.z0 - 1; z <= r.z1 + 1; z++) for (let x = r.x0 - 1; x <= r.x1 + 1; x++) {
      const edge = x < r.x0 || x > r.x1 || z < r.z0 || z > r.z1;
      if (edge) { for (let y = F; y <= F + 4; y++) P(x, y, z, (x + z) % 4 === 0 || y === F + 4 ? B.iron_block : B.polished_ashstone); continue; }
      P(x, F, z, (x + z) % 2 ? B.polished_chalkstone : B.gold_block);
    }
    const cx = (r.x0 + r.x1) >> 1, cz = (r.z0 + r.z1) >> 1;
    for (const [x, z] of [[r.x0, r.z0], [r.x1, r.z0], [r.x0, r.z1], [r.x1, r.z1]]) { P(x, F + 1, z, B.glimmer_crystal); P(x, F + 2, z, B.glimmer_crystal); P(x, F + 3, z, B.crystal_cluster); }
    P(cx, F + 3, cz, B.hanging_lamp, 1);
    for (const [dx, dz] of [[-2, 0], [2, 0], [0, -2], [0, 2]]) P(cx + dx, F + 1, cz + dz, B.gold_block);
    P(cx - 2, F + 2, cz, B.chest, bchest(dirIndex(1, 0), BL.vault));
    P(cx + 2, F + 2, cz, B.chest, bchest(dirIndex(-1, 0), BL.vault));
    P(cx, F + 2, cz - 2, B.chest, bchest(dirIndex(0, 1), BL.gear));
    P(cx, F + 2, cz + 2, B.chest, bchest(dirIndex(0, -1), BL.gear));
    P(cx, F + 1, cz, B.glimmer_block);
  },
  library(r, { P, rnd }, secret) {
    const F = LF[0];
    let sx = -99, sz = -99, sdx = 0, sdz = 0;
    if (secret) {
      // the secret: two shelves in the wall with the vault right behind them; a gold block above, a rose tile in front
      const [ci, cj, di, dj] = secret;
      sx = di ? (di > 0 ? r.x1 + 1 : r.x0 - 1) : ci * BC + 3;
      sz = dj ? (dj > 0 ? r.z1 + 1 : r.z0 - 1) : cj * BC + 3;
      sdx = di; sdz = dj;
    }
    for (const [x, z, dx, dz] of rim(r)) {
      if (!clearOf(r, x, z) || ((x === r.x0 || x === r.x1) && (z === r.z0 || z === r.z1))) continue;
      if (x - dx === sx && z - dz === sz) continue; // a little alcove in front of the secret shelves
      for (let y = F + 1; y <= F + 3; y++) P(x, y, z, B.bookshelf);
    }
    if (secret) {
      P(sx, F + 1, sz, B.bookshelf); P(sx, F + 2, sz, B.bookshelf); P(sx, F + 3, sz, B.gold_block);
      P(sx - sdx, F, sz - sdz, B.polished_rosestone);
    }
    // reading tables with lamps over them
    const cx = (r.x0 + r.x1) >> 1, cz = (r.z0 + r.z1) >> 1, alongX = r.x1 - r.x0 > r.z1 - r.z0;
    for (let k = -3; k <= 3; k++) {
      const x = alongX ? cx + k : cx, z = alongX ? cz : cz + k;
      if (k === 0) continue;
      P(x, F + 1, z, B.plank_slab);
    }
    for (const k of [-3, 3]) P(alongX ? cx + k : cx, F + 3, alongX ? cz : cz + k, B.hanging_lamp, 1);
    P(cx, F + 1, cz, B.chest, bchest(rnd() < 0.5 ? 0 : 2, BL.storage));
  },
  generator(r, { P }) {
    const F = LF[0], cx = (r.x0 + r.x1) >> 1, cz = (r.z0 + r.z1) >> 1;
    for (let z = r.z0; z <= r.z1; z++) for (let x = r.x0; x <= r.x1; x++) if (x === r.x0 || x === r.x1 || z === r.z0 || z === r.z1) P(x, F, z, B.iron_block);
    // the glowing core in an iron cage
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const corner = dx && dz, mid = !dx && !dz;
      for (let y = F + 1; y <= F + 7; y++) {
        const end = y === F + 1 || y === F + 6;
        P(cx + dx, y, cz + dz, y === F + 7 ? (mid ? B.iron_block : corner ? B.fence : 0) : mid ? (end ? B.iron_block : B.sparkstone) : corner || end ? B.iron_block : y === F + 3 ? B.fence : 0);
      }
    }
    for (let y = F + 8; y < TOP; y++) { P(cx, y, cz, B.fence); }
    // lamps round the walls up high, lit furnaces and coal along one wall
    for (const [x, z, dx, dz] of rim(r)) {
      if ((x + z) % 3 === 0) P(x - dx, F + 6, z - dz, B.lamp);
      if (!clearOf(r, x, z) || dz !== 1) continue;
      P(x, F + 1, z, (x % 3 === 0) ? B.coal_block : B.furnace_lit, dirIndex(dx, dz));
    }
    for (const [x, z] of [[r.x0 + 1, r.z1 - 1], [r.x1 - 1, r.z1 - 1]]) { P(x, F + 1, z, B.iron_block); P(x, F + 2, z, B.sparkstone); }
    P(r.x1 - 1, F + 1, r.z1 - 2, B.chest, bchest(dirIndex(-1, 0), BL.storage));
    P(cx, TOP - 1, r.z0 + 1, B.hanging_lamp, 1);
  },
  flooded(r, { P, sd }) {
    const F = LF[0], cx = (r.x0 + r.x1) >> 1, cz = (r.z0 + r.z1) >> 1;
    for (let z = r.z0 - 1; z <= r.z1 + 1; z++) for (let x = r.x0 - 1; x <= r.x1 + 1; x++) {
      const pool = x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1;
      if (!pool) { for (let y = F - 2; y < F; y++) P(x, y, z, B.mossy_stone_bricks); continue; }
      P(x, F - 2, z, hash3(x, 1, z, sd) < 0.5 ? B.gravel : B.clay);
      const island = Math.abs(x - cx) <= 1 && Math.abs(z - cz) <= 1;
      if (island) { P(x, F - 1, z, B.mossy_stone_bricks); P(x, F, z, B.mossy_stone_bricks); continue; }
      P(x, F - 1, z, B.water); P(x, F, z, B.water);
      if (hash3(x, 7, z, sd) < 0.3) P(x, F + 1, z, B.lily);
    }
    P(cx, F + 1, cz, B.chest, bchest(0, BL.storage));
    P(cx + 1, F + 1, cz + 1, B.glowshroom); P(cx - 1, F + 1, cz - 1, B.glowshroom);
    P(r.x0, F + 3, r.z0, B.hanging_lamp, 1);
  },
  armory(r, { P }) {
    const F = LF[0], alongX = r.x1 - r.x0 > r.z1 - r.z0;
    for (const [x, z, dx, dz] of rim(r)) {
      if (!clearOf(r, x, z)) continue;
      const long = alongX ? dx === 0 : dz === 0;
      if (!long) { P(x, F + 1, z, B.hay); P(x, F + 2, z, B.wool_red); continue; } // targets at the ends
      if ((x + z) % 4 === 0) { P(x, F + 1, z, B.iron_block); P(x, F + 2, z, B.iron_block); }
      else if ((x + z) % 4 === 2) { P(x, F + 1, z, B.chest, bchest(dirIndex(dx, dz), BL.gear)); }
      else { P(x, F + 1, z, B.fence); P(x, F + 2, z, B.fence); }
    }
    P((r.x0 + r.x1) >> 1, F + 3, (r.z0 + r.z1) >> 1, B.hanging_lamp, 1);
  },
  infirmary(r, { P }) {
    const F = LF[0];
    let n = 0;
    const alongX = r.x1 - r.x0 > r.z1 - r.z0;
    for (const [x, z, dx, dz] of rim(r)) {
      if (!clearOf(r, x, z) || (alongX ? dx !== 0 : dz !== 0)) continue;
      if ((x + n) % 2 === 0) P(x, F + 1, z, B.bed, dirIndex(dx, dz));
      else P(x, F + 1, z, B.planter, POT_PLANTS.indexOf(B.red_flower) > 0 ? POT_PLANTS.indexOf(B.red_flower) : 0);
      n++;
    }
    const ex = alongX ? r.x1 : (r.x0 + r.x1) >> 1, ez = alongX ? (r.z0 + r.z1) >> 1 : r.z1;
    if (clearOf(r, ex, ez)) P(ex, F + 1, ez, B.chest, bchest(alongX ? dirIndex(-1, 0) : dirIndex(0, -1), BL.pantry));
    P((r.x0 + r.x1) >> 1, F + 3, (r.z0 + r.z1) >> 1, B.hanging_lamp, 1);
  },
  maproom(r, { P }) {
    const F = LF[1], cx = (r.x0 + r.x1) >> 1, cz = (r.z0 + r.z1) >> 1;
    // the big floor picture: rings of glazed tiles, each quarter turned, so they make one pinwheel
    for (let z = r.z0 + 1; z <= r.z1 - 1; z++) for (let x = r.x0 + 1; x <= r.x1 - 1; x++) {
      const dx = x - cx, dz = z - cz, ring = Math.max(Math.abs(dx), Math.abs(dz));
      const f = dx >= 0 ? (dz >= 0 ? 0 : 3) : (dz >= 0 ? 1 : 2);
      const k = GLAZED[(ring + (ring > 4 ? 1 : 0)) % GLAZED.length];
      P(x, F, z, B[k] ?? B.glazed_terracotta, f);
    }
    for (const [x, z, dx, dz] of rim(r)) {
      if (!clearOf(r, x, z)) continue;
      const corner = (x === r.x0 || x === r.x1) && (z === r.z0 || z === r.z1);
      if (corner) { P(x, F + 1, z, B.polished_ashstone); P(x, F + 2, z, B.lamp); continue; }
      P(x - dx, F + 2, z - dz, B.bookshelf); // shelves set into the walls, above
      if ((x + z) % 9 === 0) P(x, F + 1, z, B.chest, bchest(dirIndex(dx, dz), BL.storage));
    }
    for (const [dx, dz] of [[-4, -4], [4, -4], [-4, 4], [4, 4]]) P(cx + dx, F + 3, cz + dz, B.hanging_lamp, 1);
    P(cx, F + 3, cz, B.hanging_lamp, 1);
  },
  bunks(r, { P }) {
    const F = LF[1], alongX = r.x1 - r.x0 > r.z1 - r.z0;
    for (const [x, z, dx, dz] of rim(r)) {
      const side = alongX ? dz !== 0 : dx !== 0;
      if (!side || !clearOf(r, x, z) || (x === r.x0 || x === r.x1) && (z === r.z0 || z === r.z1)) continue;
      const k = alongX ? x - r.x0 : z - r.z0;
      if (k % 3 === 1) P(x, F + 1, z, B.bed, dirIndex(dx, dz));
      else if (k % 6 === 2) P(x, F + 1, z, B.chest, bchest(dirIndex(dx, dz), k % 4 ? BL.storage : BL.pantry));
      else if (k % 3 === 2) P(x, F + 1, z, B.plank_slab);
    }
    // a long rug down the middle
    const cx = (r.x0 + r.x1) >> 1, cz = (r.z0 + r.z1) >> 1;
    for (let k = -6; k <= 6; k++) P(alongX ? cx + k : cx, F, alongX ? cz : cz + k, k % 2 ? B.wool_red : B.wool_yellow);
    for (const k of [-5, 0, 5]) P(alongX ? cx + k : cx, F + 3, alongX ? cz : cz + k, B.hanging_lamp, 1);
  },
  mess(r, { P }) {
    const F = LF[1], alongX = r.x1 - r.x0 > r.z1 - r.z0, cx = (r.x0 + r.x1) >> 1, cz = (r.z0 + r.z1) >> 1;
    for (const off of [-2, 2]) for (let k = -5; k <= 5; k++) {
      const x = alongX ? cx + k : cx + off, z = alongX ? cz + off : cz + k;
      P(x, F + 1, z, B.plank_slab);
      if (k % 2 === 0) for (const s of [-1, 1]) {
        const sx = alongX ? x : x + s, sz = alongX ? z + s : z;
        P(sx, F + 1, sz, B.oak_steps, alongX ? dirIndex(0, -s) : dirIndex(-s, 0));
      }
    }
    for (const k of [-4, 0, 4]) P(alongX ? cx + k : cx, F + 3, alongX ? cz : cz + k, B.hanging_lamp, 1);
  },
  storage(r, { P }) {
    const F = LF[1], alongX = r.x1 - r.x0 > r.z1 - r.z0, cx = (r.x0 + r.x1) >> 1, cz = (r.z0 + r.z1) >> 1;
    let n = 0;
    for (const off of [-3, 3]) for (let k = -6; k <= 6; k++) {
      const x = alongX ? cx + k : cx + off, z = alongX ? cz + off : cz + k;
      if (!clearOf(r, x, z) || k === 0) continue;
      if (Math.abs(k) % 3 === 1 && n < 8) { P(x, F + 1, z, B.chest, bchest(alongX ? dirIndex(0, -Math.sign(off)) : dirIndex(-Math.sign(off), 0), BL.storage)); n++; }
      else { P(x, F + 1, z, k % 2 ? B.oak_planks : B.pine_planks); if (Math.abs(k) % 3 === 0) P(x, F + 2, z, B.hay); }
    }
    for (const k of [-4, 4]) P(alongX ? cx + k : cx, F + 3, alongX ? cz : cz + k, B.hanging_lamp, 1);
  },
  pantry(r, { P }) {
    const F = LF[1], cx = (r.x0 + r.x1) >> 1, cz = (r.z0 + r.z1) >> 1;
    let n = 0;
    for (const [x, z, dx, dz] of rim(r)) {
      if (!clearOf(r, x, z)) continue;
      const corner = (x === r.x0 || x === r.x1) && (z === r.z0 || z === r.z1);
      if (corner) { P(x, F + 1, z, B.hay); P(x, F + 2, z, B.hay); continue; }
      if (dz === 1) P(x, F + 1, z, n++ % 3 === 0 ? B.furnace_lit : B.furnace, dirIndex(dx, dz));
      else if (dz === -1) P(x, F + 1, z, (x % 3 === 0) ? B.chest : B.cobble_slab, (x % 3 === 0) ? bchest(dirIndex(dx, dz), BL.pantry) : 0);
      else if ((z % 3) === 0) P(x, F + 1, z, z % 2 ? B.pumpkin : B.melon);
    }
    P(cx, F + 1, cz, B.workbench);
    P(cx, F + 3, cz, B.hanging_lamp, 1);
  },
  workshop(r, { P }) {
    const F = LF[1], cx = (r.x0 + r.x1) >> 1, cz = (r.z0 + r.z1) >> 1;
    const things = [B.workbench, B.furnace, B.iron_block, B.coal_block, B.workbench, B.chest, B.iron_block, B.cobble, B.furnace, B.chest];
    let n = 0;
    for (const [x, z, dx, dz] of rim(r)) {
      if (!clearOf(r, x, z) || (x + z) % 2) continue;
      const t = things[n++ % things.length];
      P(x, F + 1, z, t, t === B.chest ? bchest(dirIndex(dx, dz), n % 2 ? BL.gear : BL.storage) : dirIndex(dx, dz));
      if (t === B.iron_block) P(x, F + 2, z, B.iron_block);
    }
    P(cx, F + 1, cz, B.iron_block); P(cx, F + 2, cz, B.plank_slab);
    P(cx, F + 3, cz, B.hanging_lamp, 1);
  },
  farm(r, { P, sd }) {
    const F = LF[1], cx = (r.x0 + r.x1) >> 1;
    const gs = POT_PLANTS.indexOf(B.glowshroom);
    for (let z = r.z0 + 1; z <= r.z1 - 1; z++) for (let x = r.x0 + 1; x <= r.x1 - 1; x++) {
      if (x === cx) { P(x, F, z, B.water); continue; }
      if (Math.abs(x - cx) <= 3) { P(x, F, z, B.farmland); P(x, F + 1, z, B.wheat, Math.floor(hash3(x, 13, z, sd) * 4)); continue; }
      const h = hash3(x, 14, z, sd);
      P(x, F + 1, z, h < 0.25 ? B.red_mushroom : h < 0.5 ? B.brown_mushroom : h < 0.65 ? B.glowshroom : 0);
    }
    for (const [x, z] of [[r.x0, r.z0], [r.x1, r.z0], [r.x0, r.z1], [r.x1, r.z1]]) P(x, F + 1, z, B.planter, gs > 0 ? gs : 0);
    for (let z = r.z0 + 1; z <= r.z1 - 1; z += 4) P(cx, F + 3, z, B.hanging_lamp, 1);
  },
};

const bunker: KindDef = {
  kind: 'bunker', dim: 0, R: 704, off: 331, salt: 7007, r: HC + 2, tries: 1,
  find(g, x, z, seed) {
    // a fairly flat spot in the hills, as near y 54 as the region has (a ~50-block ladder), higher before lower
    const R = 704, off = 331, rx = Math.floor((x - off) / R), rz = Math.floor((z - off) / R);
    const m = HC + 10, x0 = rx * R + off + m, z0 = rz * R + off + m, span = R - m * 2;
    const cand: [number, number, number][] = [];
    for (let a = 0; a < span; a += 16) for (let b = 0; b < span; b += 16) {
      const jx = Math.floor(hash3(a, rx, b, seed + 7008) * 12), jz = Math.floor(hash3(b, rz, a, seed + 7009) * 12);
      const px = x0 + a + jx, pz = z0 + b + jz, h = ow(g).height(px, pz);
      if (h > SEA + 2) cand.push([h, px, pz]);
    }
    const WANT = LF[0] + 50; // the ladder runs from just over the hall floor up to the shack's floor
    const score = (h: number) => (h >= WANT ? h - WANT : (WANT - h) * 4);
    cand.sort((p, q) => score(p[0]) - score(q[0]));
    for (const [h, px, pz] of cand.slice(0, 40)) {
      if (h + 8 >= H) continue;
      let ok = true;
      for (const [dx, dz] of [[-1, -3], [5, -3], [-1, 3], [5, 3], [2, 0]]) {
        const hh = ow(g).height(px + dx, pz + dz);
        if (hh < h - 3 || hh > h + 3 || hh <= SEA) { ok = false; break; }
      }
      for (const [dx, dz] of [[-40, -40], [35, -40], [-40, 35], [35, 35], [0, -40], [0, 35], [-40, 0], [35, 0]]) {
        if (!ok) break;
        if (ow(g).height(px + dx, pz + dz) < TOP + 6) ok = false; // deep sea over it: no
      }
      if (!ok) continue;
      const rot = Math.floor(hash3(px, 1, pz, seed) * 4);
      // a: which way the ladder's wall is (DIR4), b: the ladder's length, c: a salt for the maze
      const [lx, lz] = turn(rot, -1, 0);
      return { kind: 'bunker', x: px, y: h, z: pz, rot, r: 8, a: dirIndex(lx, lz), b: h - LF[0], c: Math.floor(hash3(px, 2, pz, seed) * 1e6) };
    }
    return null;
  },
  build(s, put, get) {
    const plan = bunkerPlan(s);
    // the underground part: copy this chunk's columns of the plan
    for (let z = 0; z < BS; z++) for (let x = 0; x < BS; x++) {
      const wx = plan.ox + x, wz = plan.oz + z;
      if (get(wx, 0, wz) === -1) continue;
      for (let y = BY0; y <= BY1; y++) {
        const i = (y - BY0) * BS * BS + z * BS + x, b = plan.id[i];
        if (b !== KEEP) put(wx, y, wz, b, plan.meta[i]);
      }
    }
    // the shaft: a brick-lined 1x1 hole with a ladder, a resting nook with a lamp every 16 blocks
    const { P, face, wall } = local(s, put, get), yS = s.y;
    const brick = (dx: number, y: number, dz: number) => { const r = hash3(s.x + dx, y, s.z + dz, 77); return r < 0.6 ? B.stone_bricks : r < 0.85 ? B.cracked_stone_bricks : B.mossy_stone_bricks; };
    for (let y = TOP; y < yS; y++) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (dx || dz) P(dx, y, dz, brick(dx, y, dz));
      else P(0, y, 0, B.ladder, wall(-1, 0));
    }
    for (let y = yS - 16; y >= TOP + 4; y -= 16) {
      P(1, y, 0, 0); P(1, y + 1, 0, 0);
      for (let k = -1; k <= 2; k++) P(2, y + k, 0, k === 1 ? B.lamp : brick(2, y + k, 0));
    }
    // the shack: 7x7 outside, the shaft at its west side
    const sd = s.x * 5 + s.z * 3;
    for (let dz = -4; dz <= 4; dz++) for (let dx = -2; dx <= 6; dx++) {
      if (outside(s, get, dx, dz)) continue;
      const [wx, wz] = local(s, put, get).W(dx, dz);
      const ground = groundAt(get, wx, wz, yS + 14);
      const inner = dx >= -1 && dx <= 5 && dz >= -3 && dz <= 3;
      if (inner && !(Math.abs(dx) <= 1 && Math.abs(dz) <= 1)) for (let y = Math.min(ground, yS - 1); y < yS; y++) P(dx, y, dz, B.cobble);
      for (let y = yS + 1; y <= Math.max(ground, yS) + 9; y++) P(dx, y, dz, 0); // clear trees and hillside over it
      if (!inner) { if (ground < yS - 1) for (let y = ground + 1; y < yS; y++) P(dx, y, dz, B.dirt); if (ground < yS) P(dx, yS, dz, hash3(wx, 1, wz, sd) < 0.3 ? B.gravel : B.cobble); continue; }
      const wallC = dx === -1 || dx === 5 || dz === -3 || dz === 3, corner = (dx === -1 || dx === 5) && (dz === -3 || dz === 3);
      P(dx, yS, dz, wallC ? B.cobble : hash3(wx, 2, wz, sd) < 0.2 ? B.birch_planks : B.oak_planks);
      if (wallC) for (let y = yS + 1; y <= yS + 3; y++) {
        const r = hash3(wx, y, wz, sd);
        P(dx, y, dz, corner ? B.oak_log : y === yS + 1 ? (r < 0.35 ? B.mossy_cobble : B.cobble) : r < 0.15 ? B.pine_planks : r < 0.25 ? B.birch_planks : B.oak_planks);
      }
    }
    // roof: a sagging layer of slabs with an overhang
    for (let dz = -4; dz <= 4; dz++) for (let dx = -2; dx <= 6; dx++) {
      const [wx, wz] = local(s, put, get).W(dx, dz);
      if (hash3(wx, 9, wz, sd) < 0.04 && dx > 0 && dx < 4 && Math.abs(dz) < 2) continue; // a hole in the roof
      P(dx, yS + 4, dz, Math.abs(dz) === 4 || dx === -2 || dx === 6 ? B.plank_slab : B.oak_planks);
    }
    // the ladder's top rung is in the floor, and the hatch lies shut on the floor over it: climbing up, your
    // feet come out at floor height, so you can step off (a hatch set into the floor would leave you short)
    P(0, yS, 0, B.ladder, wall(-1, 0));
    P(0, yS + 1, 0, B.hatch, face(0, -1));
    // door, windows, lamp and clutter
    P(2, yS + 1, 3, B.door, face(0, 1)); P(2, yS + 2, 3, B.door, face(0, 1) | 8);
    P(5, yS + 2, 0, B.glass); P(2, yS + 2, -3, B.glass);
    P(2, yS + 3, 0, B.hanging_lamp, 1);
    P(0, yS + 1, -2, B.workbench);
    P(4, yS + 1, -2, B.chest, bchest(face(-1, 0), BL.storage));
    P(4, yS + 1, 2, B.hay); P(4, yS + 2, 2, B.hay); P(3, yS + 1, 2, B.hay);
    P(4, yS + 1, -1, B.oak_planks); P(4, yS + 1, 0, B.furnace, face(-1, 0));
  },
};

const KINDS: KindDef[] = [pyramid, ruins, mineshaft, portal, shrine, hut, bunker];
const byKind = Object.fromEntries(KINDS.map(k => [k.kind, k])) as Record<StructureKind, KindDef>;
/** A structure kind made in its own file (world/candyhouse.ts): it goes last, so it keeps clear of all the others. */
export function addStructureKind(def: KindDef) { KINDS.push(def); byKind[def.kind] = def; }

// ---------------------------------------------------------------- where they are
const memo = new WeakMap<ChunkGen, Map<string, Site | null>>();
function siteIn(g: ChunkGen, seed: number, def: KindDef, rx: number, rz: number): Site | null {
  let m = memo.get(g);
  if (!m) { m = new Map(); memo.set(g, m); }
  const key = `${def.kind}${rx},${rz}`;
  const had = m.get(key);
  if (had !== undefined) return had;
  if (m.size > 4000) m.clear();
  let site: Site | null = null;
  const margin = def.r + 4, span = def.R - margin * 2;
  for (let t = 0; t < def.tries && !site; t++) {
    const x = rx * def.R + def.off + margin + Math.floor(hash3(rx, t, rz, seed + def.salt) * span);
    const z = rz * def.R + def.off + margin + Math.floor(hash3(rx, t + 50, rz, seed + def.salt) * span);
    site = def.find(g, x, z, seed);
  }
  // not in (or right by) an abyss (abyss.ts); a bunker's maze reaches far under its shack
  if (site && def.dim === 0 && abyssNear(g as Generator, site.x, site.z, site.x, site.z, def.kind === 'bunker' ? 48 : site.r + 8)) site = null;
  // keep clear of the kinds that come before this one in KINDS
  if (site) {
    for (const other of KINDS) {
      if (other === def) break;
      if (other.dim !== def.dim) continue;
      const reach = site.r + other.r + 8;
      for (const [ox, oz] of regionsAround(other, site.x - reach, site.z - reach, site.x + reach, site.z + reach)) {
        const o = siteIn(g, seed, other, ox, oz);
        if (o && Math.abs(o.x - site.x) < reach && Math.abs(o.z - site.z) < reach) site = null;
        if (!site) break;
      }
      if (!site) break;
    }
  }
  m.set(key, site);
  return site;
}
function regionsAround(def: KindDef, x0: number, z0: number, x1: number, z1: number): [number, number][] {
  const out: [number, number][] = [];
  const a = Math.floor((x0 - def.off) / def.R), b = Math.floor((x1 - def.off) / def.R);
  const c = Math.floor((z0 - def.off) / def.R), d = Math.floor((z1 - def.off) / def.R);
  for (let rz = c; rz <= d; rz++) for (let rx = a; rx <= b; rx++) out.push([rx, rz]);
  return out;
}

/** Every structure whose surface part reaches into this box (for villages to keep clear, say). A bunker counts
 *  only its shack (site r): its maze is at y 3-12, under anything built on the ground. */
export function structuresNear(g: ChunkGen, seed: number, dim: number, x0: number, z0: number, x1: number, z1: number) {
  const out: { kind: StructureKind; x: number; y: number; z: number; r: number }[] = [];
  for (const def of KINDS) {
    if (def.dim !== dim) continue;
    for (const [rx, rz] of regionsAround(def, x0 - def.r, z0 - def.r, x1 + def.r, z1 + def.r)) {
      const s = siteIn(g, seed, def, rx, rz);
      if (s && s.x + s.r >= x0 && s.x - s.r <= x1 && s.z + s.r >= z0 && s.z - s.r <= z1) out.push(s);
    }
  }
  return out;
}

/** Build the parts of any structures that fall in this chunk (called at the end of each generator's chunk()). */
export function placeStructures(g: ChunkGen, seed: number, dim: number, cx: number, cz: number, blocks: Uint8Array, meta: Uint8Array) {
  const x0 = cx * CS, z0 = cz * CS;
  for (const def of KINDS) {
    if (def.dim !== dim) continue;
    for (const [rx, rz] of regionsAround(def, x0 - def.r, z0 - def.r, x0 + CS - 1 + def.r, z0 + CS - 1 + def.r)) {
      const s = siteIn(g, seed, def, rx, rz);
      if (!s || s.x + def.r < x0 || s.x - def.r >= x0 + CS || s.z + def.r < z0 || s.z - def.r >= z0 + CS) continue;
      const put: Put = (x, y, z, id, m = 0) => {
        x -= x0; z -= z0;
        if (x < 0 || x >= CS || z < 0 || z >= CS || y < 1 || y >= H - 1) return;
        const i = idx(x, y, z);
        blocks[i] = id; meta[i] = m;
      };
      const get: Get = (x, y, z) => {
        x -= x0; z -= z0;
        if (x < 0 || x >= CS || z < 0 || z >= CS || y < 0 || y >= H) return -1;
        return blocks[idx(x, y, z)];
      };
      def.build(s, put, get, g);
    }
  }
}

/** Dev: the nearest structure of a kind (and its loot chests), searching outwards region by region. */
export function findStructure(g: ChunkGen, seed: number, kind: StructureKind, x: number, z: number, rings = 10) {
  const def = byKind[kind];
  if (!def) return null;
  const rx0 = Math.floor((x - def.off) / def.R), rz0 = Math.floor((z - def.off) / def.R);
  let best: Site | null = null, bd = Infinity;
  for (let ring = 0; ring <= rings; ring++) {
    for (let rz = rz0 - ring; rz <= rz0 + ring; rz++) for (let rx = rx0 - ring; rx <= rx0 + ring; rx++) {
      if (Math.max(Math.abs(rx - rx0), Math.abs(rz - rz0)) !== ring) continue;
      const s = siteIn(g, seed, def, rx, rz);
      if (!s) continue;
      const d = Math.hypot(s.x - x, s.z - z);
      if (d < bd) { bd = d; best = s; }
    }
    if (best && ring >= 1) break;
  }
  if (!best) return null;
  const chests: number[][] = [];
  def.build(best, (cx, cy, cz, id) => { if (id === B.chest) chests.push([cx, cy, cz]); }, () => 0, g);
  const extra = kind === 'bunker' ? (() => { const p = bunkerPlan(best); return { ladder: best.b, rooms: p.rooms.map(r => ({ kind: r.kind, y: LF[r.lv] + 1, x: p.ox + ((r.x0 + r.x1) >> 1), z: p.oz + ((r.z0 + r.z1) >> 1), box: [p.ox + r.x0, p.oz + r.z0, p.ox + r.x1, p.oz + r.z1] })), wells: p.wells, unreached: p.unreached, origin: [p.ox, p.oz] }; })() : {};
  return { kind, x: best.x, y: best.y, z: best.z, rot: best.rot, a: best.a, chests, distance: Math.round(bd), ...extra };
}

// ---------------------------------------------------------------- loot
export type Roll = [key: string, min: number, max: number, chance?: number];
/** Clothes in chests: '@clothes' is a random everyday piece, '@fancy' a random mansion piece, each in a random colour. */
const CLOTHES_ROWS: Roll[] = [['@clothes', 1, 2, 0.8], ['@clothes', 1, 1, 0.35]];
/** For the mansion bedrooms' table: fancy clothes with gold trim and sparkle (and the odd everyday piece). */
export const FANCY_CLOTHES_ROWS: Roll[] = [['@fancy', 1, 2, 0.9], ['@fancy', 1, 1, 0.45], ['@clothes', 1, 1, 0.3]];
const TABLES: Record<number, Roll[]> = {
  [LOOT.pyramid]: [['gold_bar', 1, 4], ['iron_bar', 2, 6], ['glimmer', 1, 2, 0.5], ['bread', 1, 4], ['golden_apple', 1, 1, 0.3], ['sparkdust', 2, 5, 0.6], ['sandstone', 4, 12, 0.4], ['book', 1, 2, 0.3]],
  [LOOT.treasure]: [['glimmer', 2, 4], ['gold_bar', 4, 8], ['iron_bar', 3, 7], ['golden_apple', 1, 2], ['bread', 3, 5], ['gold_block', 1, 1, 0.4], ['glimmer_sword', 1, 1, 0.12]],
  [LOOT.ruins]: [['iron_bar', 1, 4], ['gold_bar', 1, 3, 0.6], ['glimmer', 1, 1, 0.3], ['apple', 2, 4], ['melon_slice', 2, 5, 0.5], ['sparkdust', 2, 5, 0.5], ['book', 1, 3, 0.4], ['iron_pick', 1, 1, 0.15], ['golden_apple', 1, 1, 0.1]],
  [LOOT.mineshaft]: [['coal', 4, 10], ['iron_bar', 2, 5], ['gold_bar', 2, 5], ['torch', 6, 14], ['bread', 2, 4], ['iron_pick', 1, 1, 0.3], ['glimmer', 1, 2, 0.35], ['sparkdust', 3, 6, 0.5]],
  [LOOT.portal]: [['glimmer_block', 2, 2], ['glimmer', 2, 4], ['sparkdust', 3, 6], ['gold_bar', 1, 3, 0.5], ['iron_bar', 1, 3, 0.4], ['bread', 1, 3, 0.5]],
  [LOOT.shrine]: [['sparkdust', 5, 12], ['starlite', 2, 5], ['glimmer', 1, 3], ['crystal_cluster', 2, 4, 0.5], ['starlite_block', 1, 1, 0.2]],
  [LOOT.hut]: [['emberite', 3, 8], ['glowshroom', 3, 6], ['bread', 1, 3, 0.6], ['mushroom_stew', 1, 2, 0.5], ['glimmer', 1, 1, 0.25], ['emberite_block', 1, 1, 0.2]],
  // village chests (villages.ts puts these loot kinds in the chests of its houses)
  [LOOT.v_farmhouse]: [['bread', 1, 4, 0.9], ['seeds', 3, 8, 0.9], ['wheat_item', 2, 6, 0.7], ['apple', 1, 3, 0.6], ['pumpkin', 1, 1, 0.25], ['stone_hoe', 1, 1, 0.3], ['melon_slice', 2, 4, 0.4], ['cotton_seeds', 2, 5, 0.5], ...CLOTHES_ROWS],
  [LOOT.v_smithy]: [['iron_bar', 1, 4, 0.9], ['coal', 2, 6, 0.85], ['bread', 1, 2, 0.5], ['iron_pick', 1, 1, 0.2], ['stone_pick', 1, 1, 0.3], ['iron_sword', 1, 1, 0.15], ['iron_helmet', 1, 1, 0.12], ['iron_ore', 1, 3, 0.4], ...CLOTHES_ROWS],
  [LOOT.v_library]: [['paper', 2, 6, 0.9], ['book', 1, 3, 0.8], ['apple', 1, 2, 0.4], ['feather', 1, 3, 0.5], ['torch', 2, 5, 0.4], ...CLOTHES_ROWS],
  [LOOT.v_cottage]: [['bread', 1, 3, 0.7], ['apple', 1, 3, 0.6], ['seeds', 2, 5, 0.5], ['torch', 2, 6, 0.5], ['stick', 2, 6, 0.4], ['wool_white', 1, 3, 0.3], ['stone_axe', 1, 1, 0.15], ['cookie', 2, 4, 0.3], ...CLOTHES_ROWS],
  [LOOT.v_hut]: [['wool_white', 2, 4, 0.9], ['wheat_item', 2, 5, 0.6], ['string', 1, 3, 0.5], ['bread', 1, 2, 0.4], ['cotton', 1, 3, 0.5], ...CLOTHES_ROWS],
  // the bunker (LOOT.bunker; the table is 16 + the sub-kind in meta bits 2-3)
  16: [['coal', 3, 8, 0.8], ['torch', 4, 10, 0.7], ['iron_bar', 1, 4, 0.7], ['bread', 1, 3, 0.6], ['arrow', 4, 12, 0.4], ['string', 1, 4, 0.4],
    ['sparkdust', 2, 5, 0.3], ['gold_bar', 1, 2, 0.3], ['book', 1, 2, 0.25], ['glimmer', 1, 1, 0.12], ['iron_pick', 1, 1, 0.08]],
  17: [['bread', 2, 6], ['cooked_meat', 2, 5, 0.8], ['apple', 2, 5, 0.7], ['cookie', 3, 8, 0.5], ['pumpkin_pie', 1, 3, 0.4], ['mushroom_stew', 1, 1, 0.35],
    ['cooked_chicken', 1, 3, 0.4], ['melon_slice', 2, 5, 0.3], ['golden_apple', 1, 1, 0.1]],
  18: [['iron_bar', 2, 6], ['arrow', 8, 20, 0.7], ['bow', 1, 1, 0.35], ['shield', 1, 1, 0.3], ['iron_sword', 1, 1, 0.35], ['iron_pick', 1, 1, 0.3],
    ['iron_helmet', 1, 1, 0.25], ['iron_chestplate', 1, 1, 0.2], ['iron_boots', 1, 1, 0.25], ['gold_bar', 1, 4, 0.5], ['glimmer', 1, 2, 0.3]],
  19: [['glimmer', 4, 9], ['gold_bar', 6, 14], ['golden_apple', 2, 4], ['starlite', 1, 3, 0.5], ['gold_block', 1, 2, 0.5], ['glimmer_block', 1, 1, 0.35],
    ['glimmer_pick', 1, 1, 0.5], ['glimmer_sword', 1, 1, 0.5], ['glimmer_axe', 1, 1, 0.3], ['glimmer_chestplate', 1, 1, 0.2], ['bread', 3, 6]],
  [LOOT.mansion_bedroom]: [['glimmer', 1, 3], ['gold_bar', 2, 6], ['bread', 2, 5], ['cooked_meat', 1, 3, 0.6], ['apple', 1, 3, 0.5], ['cookie', 2, 6, 0.4],
    ['golden_apple', 1, 1, 0.25], ['book', 1, 3, 0.6], ['iron_bar', 2, 5, 0.7], ['torch', 4, 10, 0.7], ['iron_pick', 1, 1, 0.25], ['iron_sword', 1, 1, 0.2], ['arrow', 4, 10, 0.3], ...FANCY_CLOTHES_ROWS],
  [LOOT.v_fishery]: [['cooked_meat', 1, 3, 0.7], ['string', 2, 4, 0.7], ['bucket', 1, 1, 0.25], ['bread', 1, 2, 0.5], ['lily', 1, 3, 0.4], ...CLOTHES_ROWS],
};

/** Loot table keys that aren't items (a typo like 'iron_pickaxe' just never rolls): "table: key" each.
 *  Dev builds warn about these at start (main.ts); the merge test calls it too. */
export function lootKeyProblems(): string[] {
  const out: string[] = [];
  for (const [t, rows] of Object.entries(TABLES)) for (const [key] of rows) {
    if (key === '@clothes' || key === '@fancy') continue;
    if (I[key] === undefined) out.push(`${t}: ${key}`);
  }
  for (const k of [...NORMAL_CLOTHES, ...FANCY_CLOTHES]) if (I[k] === undefined) out.push(`clothes: ${k}`);
  return out;
}

function rollLoot(loot: number, seed: number, x: number, y: number, z: number): ChestState {
  const items: ChestState['items'] = new Array(27).fill(null);
  const rand = rng((Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791) ^ seed) >>> 0);
  for (const [key, min, max, chance] of TABLES[loot] ?? []) {
    if (key[0] === '@') {
      // clothes: each piece its own design and colour, in its own slot
      if (chance !== undefined && rand() > chance) continue;
      const pool = key === '@fancy' ? FANCY_CLOTHES : NORMAL_CLOTHES, n = min + Math.floor(rand() * (max - min + 1));
      for (let k = 0; k < n; k++) {
        const id = I[pool[Math.floor(rand() * pool.length)]], d = Math.floor(rand() * CLOTH_COLORS.length);
        let slot = Math.floor(rand() * 27);
        for (let q = 0; q < 27 && items[slot]; q++) slot = (slot + 1) % 27;
        if (!items[slot]) items[slot] = { id, n: 1, d };
      }
      continue;
    }
    const id = I[key];
    if (id === undefined || (chance !== undefined && rand() > chance)) continue;
    const n = min + Math.floor(rand() * (max - min + 1));
    if (n <= 0) continue;
    let slot = Math.floor(rand() * 27);
    for (let k = 0; k < 27 && items[slot]; k++) slot = (slot + 1) % 27;
    if (!items[slot]) items[slot] = { id, n };
  }
  return { kind: 'chest', items };
}

/**
 * A generated loot chest that nobody has opened yet: roll its items now (the same for everyone, from
 * the seed), keep them in world.entities like any chest, and spring the pyramid's trap. Undefined for
 * any other block, or a chest that already has its items.
 */
export function fillLootChest(w: World, x: number, y: number, z: number, toast?: (t: string) => void): ChestState | undefined {
  const key = `${x},${y},${z}`;
  if (w.entities.has(key) || w.get(x, y, z) !== B.chest) return undefined;
  const meta = w.getMeta(x, y, z), kind = meta >> 4, loot = kind === LOOT.bunker ? 16 + ((meta >> 2) & 3) : kind;
  if (!kind || !TABLES[loot]) return undefined;
  const e = rollLoot(loot, w.seed + w.dim * 7919, x, y, z);
  w.entities.set(key, e);
  if (loot === LOOT.treasure) springTrap(w, x, y, z, meta & 3, toast);
  return e;
}

/** The pyramid's trap: the sand over the treasure room pours down. Only sand, and it misses you. */
function springTrap(w: World, x: number, y: number, z: number, f: number, toast?: (t: string) => void) {
  const [fx, fz] = DIR4[f], rx = -fz, rz = fx; // forward (into the room) and sideways
  let any = false;
  for (const k of [2, 4]) for (const s of [-1, 1]) {
    const sx = x + fx * k + rx * s, sz = z + fz * k + rz * s, sy = y + 3;
    if (w.get(sx, sy, sz) !== B.sand) continue;
    w.set(sx, sy, sz, 0); w.set(sx, sy, sz, B.sand); // a change makes the sand notice there's nothing under it
    any = true;
  }
  if (any) toast?.('Whoosh! An old sand trap! Good thing it\'s only sand. 🏜️');
}
