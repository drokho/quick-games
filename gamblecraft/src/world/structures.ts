// Generated structures: desert pyramids, jungle ruins, mesa mineshafts and ruined portals in the
// overworld, crystal shrines in the Glimmer Realm and mushroom huts in the Underglow.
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

export type StructureKind = 'pyramid' | 'ruins' | 'mineshaft' | 'portal' | 'shrine' | 'hut';

/** A structure's spot: its centre (x, y, z) and a quarter-turn (rot) plus anything its layout needs. */
interface Site { kind: StructureKind; x: number; y: number; z: number; rot: number; r: number; a: number; b: number; c: number }
type Put = (x: number, y: number, z: number, id: number, meta?: number) => void;
type Get = (x: number, y: number, z: number) => number;

interface KindDef {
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
/** Loot kinds kept in a generated chest's meta (>> 4, so at most 15). 8-13 are the village houses' (villages.ts). */
export const LOOT = {
  pyramid: 1, ruins: 2, mineshaft: 3, portal: 4, shrine: 5, hut: 6, treasure: 7,
  v_farmhouse: 8, v_smithy: 9, v_library: 10, v_cottage: 11, v_hut: 12, v_fishery: 13,
} as const;
const DIR4: [number, number][] = [[0, 1], [-1, 0], [0, -1], [1, 0]];
const dirIndex = (dx: number, dz: number) => DIR4.findIndex(([a, b]) => a === dx && b === dz);
/** Turn a local (dx, dz) by the site's quarter-turns. */
const turn = (rot: number, dx: number, dz: number): [number, number] =>
  rot === 0 ? [dx, dz] : rot === 1 ? [-dz, dx] : rot === 2 ? [-dx, -dz] : [dz, -dx];

/** Local coordinates for a site: P(dx, y, dz, id, meta) puts a block; facing helpers turn with the site. */
function local(s: Site, put: Put, get: Get) {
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
function groundAt(get: Get, x: number, z: number, from: number) {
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
const outside = (s: Site, get: Get, dx: number, dz: number) => { const [a, b] = turn(s.rot, dx, dz); return get(s.x + a, 1, s.z + b) === -1; };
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

const KINDS: KindDef[] = [pyramid, ruins, mineshaft, portal, shrine, hut];
const byKind = Object.fromEntries(KINDS.map(k => [k.kind, k])) as Record<StructureKind, KindDef>;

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

/** Every structure whose blocks could reach into this box (for villages to keep clear, say). */
export function structuresNear(g: ChunkGen, seed: number, dim: number, x0: number, z0: number, x1: number, z1: number) {
  const out: { kind: StructureKind; x: number; y: number; z: number; r: number }[] = [];
  for (const def of KINDS) {
    if (def.dim !== dim) continue;
    for (const [rx, rz] of regionsAround(def, x0 - def.r, z0 - def.r, x1 + def.r, z1 + def.r)) {
      const s = siteIn(g, seed, def, rx, rz);
      if (s && s.x + def.r >= x0 && s.x - def.r <= x1 && s.z + def.r >= z0 && s.z - def.r <= z1) out.push(s);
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
  return { kind, x: best.x, y: best.y, z: best.z, rot: best.rot, a: best.a, chests, distance: Math.round(bd) };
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
  [LOOT.v_fishery]: [['cooked_meat', 1, 3, 0.7], ['string', 2, 4, 0.7], ['bucket', 1, 1, 0.25], ['bread', 1, 2, 0.5], ['lily', 1, 3, 0.4], ...CLOTHES_ROWS],
};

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
  const meta = w.getMeta(x, y, z), loot = meta >> 4;
  if (!loot || !TABLES[loot]) return undefined;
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
