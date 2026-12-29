// World generation: hills, biomes, caves, ores, trees and plants. Everything is a pure function of
// the seed and the block position, so any chunk can be made on its own, in any order.

import { B } from '../blocks';
import { Simplex, hash3 } from '../noise';
import { placeStructures } from './structures';
import { villageChunk, villageNoTree } from './villages';
import { castleChunk } from './castles';
import { farmGen } from '../farming';
import { OCEAN_NAMES, iceFloe, isSea, oceanBiome, oceanChunk, oceanHeight, oceanPlants, oceanWeight } from './ocean';
import { abyssChunk, abyssColumn, abyssGround, abyssOre, abyssPlants, inAbyss, isAbyss } from './abyss';

export const CS = 16;
export const H = 80;
export const SEA = 28;
export const idx = (x: number, y: number, z: number) => (y * CS + z) * CS + x;

export type Biome = 'plains' | 'forest' | 'birch' | 'desert' | 'snowy' | 'mountains' | 'mesa' | 'swamp' | 'jungle' | 'savanna' | 'cherry' | 'abyss'
  | 'ocean' | 'warm_ocean' | 'cold_ocean' | 'beach'; // the seas (world/ocean.ts)
/** What the biomes are called on screen. */
export const BIOME_NAME: Record<Biome, string> = { plains: 'Plains', forest: 'Forest', birch: 'Birch Woods', desert: 'Desert', snowy: 'Snowy Lands', mountains: 'Mountains',
  mesa: 'Mesa', swamp: 'Swamp', jungle: 'Jungle', savanna: 'Savanna', cherry: 'Cherry Grove', abyss: 'The Abyss', ...OCEAN_NAMES };

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smoothstep = (a: number, b: number, v: number) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
/** The newer biomes were carved out of the old plains and desert climates (and a hot, wet corner of the
 *  birch woods), so the older biomes stay where they always were. Each returns how far inside its climate
 *  a spot is (0 at the edge, 1 well inside), which the terrain shaping fades in with so no cliffs form. */
const MESA_M = -0.33, JUNGLE_T = 0.45, SAV_T = 0.17, SWAMP_T0 = -0.12, SWAMP_M0 = -0.04, CHERRY_T = -0.15, CHERRY_M0 = -0.14;
/** Plants a tree can grow over (new plants included; old trees keep the old rule). */
const SOFT = new Uint8Array(256);
/** Wild cotton: in patches, it takes the place of much of the tall grass (plains, savanna, forest, cherry grove and swamp). */
const COTTON_BIOMES = new Set(['plains', 'savanna', 'forest', 'birch', 'cherry', 'swamp']);
function wildCotton(blocks: Uint8Array, at: number, bio: string, wx: number, wz: number, s: number) {
  if (blocks[at] === B.tall_grass && COTTON_BIOMES.has(bio) && hash3(wx >> 3, 9, wz >> 3, s) < 0.6 && hash3(wx, 9, wz, s) < 0.95) blocks[at] = B.wild_cotton;
}
SOFT[0] = 1; SOFT[B.tall_grass] = 1; SOFT[B.wild_cotton] = 1; SOFT[B.fern] = 1; SOFT[B.pink_petals] = 1; SOFT[B.vines] = 1;
type SetFn = (x: number, y: number, z: number, id: number, force?: boolean) => void;

/** Jungle, Sunwood, Blossom and swamp trees, in world coordinates (gen.ts places them in a chunk, world.ts grows
 *  them from saplings). `set` only fills soft cells unless `force` (trunks). r is 0..1 for the tree's size. */
export function treeShape(set: SetFn, x: number, y: number, z: number, kind: string, r: number) {
  const h = (a: number, b: number, c: number, k: number) => hash3(a, b, c, 7000 + k);
  const blob = (cx: number, cy: number, cz: number, rx: number, ry: number, leaf: number, holes = 0.12) => {
    for (let dy = -Math.ceil(ry); dy <= Math.ceil(ry); dy++) for (let dz = -Math.ceil(rx); dz <= Math.ceil(rx); dz++) for (let dx = -Math.ceil(rx); dx <= Math.ceil(rx); dx++) {
      const d = (dx * dx + dz * dz) / (rx * rx) + (dy * dy) / (ry * ry);
      if (d > 1.05 || (d > 0.6 && h(cx + dx, cy + dy, cz + dz, 1) < holes)) continue;
      set(cx + dx, cy + dy, cz + dz, leaf);
    }
  };
  /** Vines hanging from the bottom of a canopy (world-position hashed, so both sides of a chunk edge agree). */
  const vines = (cx: number, cy: number, cz: number, rad: number, chance: number) => {
    for (let dz = -rad; dz <= rad; dz++) for (let dx = -rad; dx <= rad; dx++) {
      if (Math.abs(dx) < rad && Math.abs(dz) < rad) continue;
      if (h(cx + dx, cy, cz + dz, 2) > chance) continue;
      const n = 1 + Math.floor(h(cx + dx, cy, cz + dz, 3) * 3);
      for (let k = 1; k <= n; k++) set(cx + dx, cy - k, cz + dz, B.vines);
    }
  };
  if (kind === 'jungle') {
    // tall straight trunk, a wide two-layer crown and a couple of side tufts
    const th = 8 + Math.floor(r * 5);
    for (let k = 0; k < th; k++) set(x, y + k, z, B.jungle_log, true);
    blob(x, y + th, z, 3, 1.6, B.jungle_leaves);
    blob(x, y + th + 1, z, 2, 1.2, B.jungle_leaves);
    for (let b = 0; b < 2; b++) {
      const by = y + 4 + Math.floor(h(x, y, z, 10 + b) * (th - 6)), dir = Math.floor(h(x, y, z, 12 + b) * 4);
      const [dx, dz] = [[1, 0], [-1, 0], [0, 1], [0, -1]][dir];
      set(x + dx, by, z + dz, B.jungle_log, true);
      blob(x + dx * 2, by + 1, z + dz * 2, 1.5, 1, B.jungle_leaves, 0.2);
    }
    vines(x, y + th - 1, z, 3, 0.3);
    return;
  }
  if (kind === 'jungle_bush') {
    set(x, y, z, B.jungle_log, true);
    blob(x, y + 1, z, 2, 1.3, B.jungle_leaves, 0.25);
    return;
  }
  if (kind === 'sunwood') {
    // a crooked trunk leaning one way, then a flat, wide umbrella of leaves
    const th = 4 + Math.floor(r * 2), dir = Math.floor(h(x, y, z, 20) * 4);
    const [dx, dz] = [[1, 0], [-1, 0], [0, 1], [0, -1]][dir];
    let tx = x, tz = z;
    for (let k = 0; k < th; k++) {
      if (k >= 2 && k <= 3) { tx += dx; tz += dz; }
      set(tx, y + k, tz, B.sunwood_log, true);
    }
    const top = y + th;
    for (let ddz = -3; ddz <= 3; ddz++) for (let ddx = -3; ddx <= 3; ddx++) {
      const d = ddx * ddx + ddz * ddz;
      if (d <= 8.5 && !(d > 6 && h(tx + ddx, top, tz + ddz, 21) < 0.5)) set(tx + ddx, top, tz + ddz, B.sunwood_leaves);
      if (d <= 2.5) set(tx + ddx, top + 1, tz + ddz, B.sunwood_leaves);
    }
    // a second, smaller branch going the other way on bigger trees
    if (r > 0.5) {
      const bx = x - dx, bz = z - dz;
      set(bx, y + 2, bz, B.sunwood_log, true);
      for (let ddz = -2; ddz <= 2; ddz++) for (let ddx = -2; ddx <= 2; ddx++) if (ddx * ddx + ddz * ddz <= 4.5) set(bx - dx + ddx, y + 3, bz - dz + ddz, B.sunwood_leaves);
      set(bx - dx, y + 3, bz - dz, B.sunwood_log, true);
    }
    return;
  }
  if (kind === 'blossom') {
    // a short dark trunk that forks, under a big round cloud of pink
    const th = 4 + Math.floor(r * 2);
    for (let k = 0; k < th; k++) set(x, y + k, z, B.blossom_log, true);
    const dir = Math.floor(h(x, y, z, 30) * 4), [dx, dz] = [[1, 0], [-1, 0], [0, 1], [0, -1]][dir];
    set(x + dx, y + th - 1, z + dz, B.blossom_log, true);
    blob(x, y + th + 1, z, 3, 2, B.blossom_leaves, 0.18);
    blob(x + dx * 2, y + th, z + dz * 2, 1.6, 1.2, B.blossom_leaves, 0.2);
    return;
  }
  if (kind === 'swamp') {
    // oak wood, a low flat droopy crown dripping with vines
    const th = 4 + Math.floor(r * 2);
    for (let k = 0; k < th; k++) set(x, y + k, z, B.oak_log, true);
    for (let dy = th - 2; dy <= th; dy++) {
      const rad = dy === th ? 1.6 : 3;
      for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
        const d = Math.sqrt(dx * dx + dz * dz);
        if (d > rad || (dy === th - 2 && d < 2)) continue;
        if (d > rad - 0.8 && h(x + dx, y + dy, z + dz, 40) < 0.3) continue;
        set(x + dx, y + dy, z + dz, B.oak_leaves);
      }
    }
    vines(x, y + th - 2, z, 3, 0.45);
  }
}


export class Generator {
  private n1: Simplex; private n2: Simplex; private n3: Simplex; private n4: Simplex; private n5: Simplex; private cave: Simplex; private cave2: Simplex;
  constructor(public seed: number, public flat = false) {
    this.n1 = new Simplex(seed); this.n2 = new Simplex(seed + 1); this.n3 = new Simplex(seed + 2); this.n4 = new Simplex(seed + 3);
    this.n5 = new Simplex(seed + 4); this.cave = new Simplex(seed + 5); this.cave2 = new Simplex(seed + 6);
    // mesa bands: mostly plain terracotta and orange, with thin stripes of the other colours
    const pal = [B.terracotta, B.terracotta, B.terracotta_orange, B.terracotta_orange, B.terracotta_red, B.terracotta_yellow,
      B.terracotta_white, B.terracotta_brown, B.terracotta_light_gray, B.terracotta, B.terracotta_red, B.terracotta_white, B.terracotta_pink];
    for (let y = 0; y < 40;) {
      const c = pal[Math.floor(hash3(y, 1, 2, seed + 200) * pal.length)];
      const n = c === B.terracotta || c === B.terracotta_orange ? 2 + Math.floor(hash3(y, 3, 4, seed + 201) * 3) : 1 + Math.floor(hash3(y, 5, 6, seed + 202) * 2);
      for (let k = 0; k < n && y < 40; k++) this.bands[y++] = c;
    }
  }

  climate(x: number, z: number) {
    const t = this.n2.fbm2(x / 420, z / 420, 2);
    const m = this.n3.fbm2(x / 360 + 50, z / 360 - 30, 2);
    const mt = this.n4.fbm2(x / 260, z / 260, 2);
    return { t, m, mt };
  }
  /** Mesa bands: terracotta colours by height (seeded), see bandAt. */
  private bands = new Uint8Array(40);
  biome(x: number, z: number): Biome {
    if (this.flat) return 'plains';
    if (isAbyss(this, x, z)) return 'abyss'; // (abyss.ts: a giant hole, cut into whatever biome it's in)
    if (oceanWeight(this, x, z) > 0) {
      // the seas depend on the height (ocean.ts): ask the whole column, leaving column()'s results as they were
      const saved = [this.colH, this.colBio, this.colRise] as const;
      this.column(x, z);
      const b = this.colBio;
      [this.colH, this.colBio, this.colRise] = saved as [number, Biome, number];
      return b;
    }
    const { t, m, mt } = this.climate(x, z);
    return this.pick(t, m, mt);
  }
  private pick(t: number, m: number, mt: number): Biome {
    if (mt > 0.32) return t < -0.15 ? 'snowy' : 'mountains';
    if (t > 0.3 && m < 0.05) return m < MESA_M ? 'mesa' : 'desert';
    if (t < -0.32) return 'snowy';
    if (m > 0.12) return t > JUNGLE_T ? 'jungle' : t > 0.12 ? 'birch' : 'forest';
    // what was all plains: hot and wet is jungle, hot and dry savanna, mild and damp swamp, cool cherry groves
    if (t > 0.22 && m >= 0) return 'jungle';
    if (t > SAV_T && m < 0) return 'savanna';
    if (t > SWAMP_T0 && t <= SAV_T && m > SWAMP_M0) return 'swamp';
    if (t <= CHERRY_T && m > CHERRY_M0) return 'cherry';
    return 'plains';
  }
  height(x: number, z: number): number {
    if (this.flat) return 20;
    this.column(x, z);
    return this.colH;
  }
  /** Set by column(): the ground height, the biome and (mesa only) how far a plateau rises above the low ground. */
  colH = 0; colBio: Biome = 'plains'; colRise = 0;
  /** Height and biome of one column from one climate lookup (chunk() and trees call this, not height + biome). */
  column(x: number, z: number) {
    const { t, m, mt } = this.climate(x, z);
    const local = this.n5.fbm2(x / 40, z / 40, 2);
    let h = 31 + this.n1.fbm2(x / 150, z / 150, 4) * 11 + local * 2.5;
    const mount = Math.max(0, mt - 0.18);
    h += mount * mount * 160 * (0.7 + 0.3 * this.n5.noise2(x / 60, z / 60));
    if (t > 0.3 && m < 0.05) h = 31 + (h - 31) * 0.4; // deserts are flatter
    this.colRise = 0;
    const bio = this.pick(t, m, mt);
    if (bio === 'mesa') {
      // flat-topped hills with steep sides, in two steps
      const w = clamp01((t - 0.3) / 0.06) * clamp01((MESA_M - m) / 0.06) * clamp01((0.32 - mt) / 0.06);
      const p = this.n5.fbm2(x / 64 + 40, z / 64 - 40, 2);
      const rise = w * (smoothstep(0, 0.06, p) * 12 + smoothstep(0.32, 0.37, p) * 9);
      h += rise; this.colRise = rise;
    } else if (bio === 'swamp') {
      // pulled down flat to the water line: puddles and pools between low muddy banks
      const w = clamp01(Math.min((t - SWAMP_T0) / 0.05, (SAV_T - t) / 0.05, (m - SWAMP_M0) / 0.05, (0.12 - m) / 0.03)) * clamp01((0.3 - mt) / 0.1);
      h += (SEA + 0.7 + local * 2.6 - h) * w;
    } else if (bio === 'cherry') {
      // gentle round hills
      const w = clamp01(Math.min((CHERRY_T - t) / 0.05, (t + 0.32) / 0.05, (m - CHERRY_M0) / 0.05, (0.12 - m) / 0.03));
      h += w * (this.n5.noise2(x / 30 + 9, z / 30 - 9) + 1) * 3.2;
    } else if (bio === 'savanna') {
      const w = clamp01(Math.min((t - SAV_T) / 0.06, -m / 0.06));
      h = h + (33 + (h - 31) * 0.75 - h) * w; // a little flatter and drier (fewer lakes), like the desert next door
    }
    const ow = oceanWeight(this, x, z); // the seas (ocean.ts): the land sinks to a sea floor 20-27 down
    h = oceanHeight(this, x, z, h, ow);
    h = abyssColumn(this, x, z, h); // the Abyss (abyss.ts): the hole, and the land raised round its rim
    this.colH = inAbyss ? Math.floor(h) : Math.max(ow > 0 ? 2 : 4, Math.min(H - 10, Math.floor(h)));
    this.colBio = inAbyss ? 'abyss' : oceanBiome(ow, this.colH, t) ?? bio;
  }
  /** Mesa terracotta for height y (the bands wave up and down a little across the land). */
  private bandAt(y: number, off: number) {
    return this.bands[((y + off) % 40 + 40) % 40];
  }

  /** Fill one chunk's blocks (and metadata for crops etc). */
  chunk(cx: number, cz: number, blocks: Uint8Array, meta: Uint8Array) {
    const x0 = cx * CS, z0 = cz * CS, s = this.seed;
    void meta;
    if (this.flat) {
      for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
        blocks[idx(x, 0, z)] = B.deepstone;
        for (let y = 1; y < 16; y++) blocks[idx(x, y, z)] = B.stone;
        for (let y = 16; y < 20; y++) blocks[idx(x, y, z)] = B.dirt;
        blocks[idx(x, 20, z)] = B.grass;
      }
      return;
    }
    const heights = new Int16Array(CS * CS);
    const biomes: Biome[] = [];
    let hasAbyss = false;
    for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
      const wx = x0 + x, wz = z0 + z;
      this.column(wx, wz);
      const h = this.colH, bio = this.colBio;
      heights[z * CS + x] = h; biomes[z * CS + x] = bio;
      if (bio === 'mesa' || bio === 'swamp') { this.newGround(blocks, x, z, wx, wz, h, bio); continue; }
      if (bio === 'abyss') { abyssGround(this, blocks, idx(x, 0, z), wx, wz, h); hasAbyss = true; continue; }
      const beach = bio === 'beach' || (h <= (bio === 'savanna' ? SEA : SEA + 1) && h >= SEA - 3);
      const gravelPatch = h < SEA - 3 && hash3(wx >> 2, 0, wz >> 2, s + 9) < 0.3;
      const rocky = bio === 'mountains' && h > 52;
      for (let y = 0; y <= h; y++) {
        let id = B.stone;
        const depth = h - y;
        if (y === 0 || (y < 3 && hash3(wx, y, wz, s) < 0.5)) id = B.deepstone;
        else if (depth === 0) {
          if (bio === 'desert' || beach) id = B.sand;
          else if (h < SEA - 1) id = gravelPatch ? B.gravel : hash3(wx >> 3, 1, wz >> 3, s) < 0.25 ? B.clay : B.sand;
          else if (rocky) id = h > 62 ? B.snow : B.stone;
          else if (bio === 'snowy' || (bio === 'mountains' && h > 48)) id = B.snowy_grass;
          else id = bio === 'savanna' ? B.golden_grass : B.grass;
        } else if (depth < 4) {
          if (bio === 'desert' || beach) id = depth < 3 ? B.sand : B.sandstone;
          else if (h < SEA - 1) id = gravelPatch ? B.gravel : B.sand;
          else if (rocky) id = B.stone;
          else id = B.dirt;
        } else if (y < 22 && hash3(wx >> 3, y >> 3, wz >> 3, s + 77) < 0.18) id = B.slate;
        blocks[idx(x, y, z)] = id;
      }
      for (let y = h + 1; y <= SEA; y++) blocks[idx(x, y, z)] = y === SEA && (bio === 'snowy' || (bio === 'cold_ocean' && iceFloe(this, wx, wz))) ? B.ice : B.water;
    }

    // caves: worm-like tunnels where two noises are both near zero
    for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
      const h = heights[z * CS + x], wx = x0 + x, wz = z0 + z;
      const top = h <= SEA + 1 ? h - 5 : h;
      for (let y = 4; y <= top; y++) {
        const a = this.cave.noise3(wx / 28, y / 18, wz / 28);
        if (a > 0.09 || a < -0.09) continue;
        const b = this.cave2.noise3(wx / 28, y / 18, wz / 28);
        if (b > 0.09 || b < -0.09) continue;
        const i = idx(x, y, z);
        if (blocks[i] === B.deepstone || blocks[i] === B.water) continue;
        blocks[i] = 0;
      }
      // fix grass left hanging over a cave: no problem, but dirt with nothing above becomes grass
    }

    // rosestone, ashstone and chalkstone: round blobs in the stone, one per 8x8x8 cell at most
    const DECO = [B.rosestone, B.ashstone, B.chalkstone];
    for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
      const wx = x0 + x, wz = z0 + z;
      for (let y = 2; y < heights[z * CS + x] - 4; y++) {
        const i = idx(x, y, z);
        if (blocks[i] !== B.stone) continue;
        const gx = wx >> 3, gy = y >> 3, gz = wz >> 3;
        if (hash3(gx, gy, gz, s + 90) > 0.3) continue;
        const cx = gx * 8 + 2 + hash3(gx, gy, gz, s + 91) * 4, cy = gy * 8 + 2 + hash3(gx, gy, gz, s + 92) * 4, cz = gz * 8 + 2 + hash3(gx, gy, gz, s + 93) * 4;
        const rad = 1.8 + hash3(gx, gy, gz, s + 95) * 1.8 + (hash3(wx, y, wz, s + 96) - 0.5) * 1.2;
        const dx = wx + 0.5 - cx, dy = (y + 0.5 - cy) * 1.3, dz = wz + 0.5 - cz;
        if (dx * dx + dy * dy + dz * dz < rad * rad) blocks[i] = DECO[Math.floor(hash3(gx, gy, gz, s + 94) * 3)];
      }
    }

    // ores
    for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
      const wx = x0 + x, wz = z0 + z, rich = biomes[z * CS + x] === 'abyss';
      for (let y = 1; y < heights[z * CS + x] - 2; y++) {
        const i = idx(x, y, z);
        if (blocks[i] !== B.stone && blocks[i] !== B.slate) continue;
        const r = hash3(wx >> 1, y >> 1, wz >> 1, s + 31);
        const r2 = hash3(wx, y, wz, s + 32);
        if (r2 < 0.35) continue;
        if (rich) { const o = abyssOre(r, y); if (o) blocks[i] = o; continue; } // the abyss walls: three times the ore
        if (y < 14 && r < 0.004) blocks[i] = B.glimmer_ore;
        else if (y < 24 && r > 0.994) blocks[i] = B.gold_ore;
        else if (y < 32 && r > 0.004 && r < 0.0085) blocks[i] = B.spark_ore;
        else if (y < 48 && r > 0.02 && r < 0.035) blocks[i] = B.iron_ore;
        else if (r > 0.1 && r < 0.125) blocks[i] = B.coal_ore;
      }
    }

    // cave floors: the odd glowshroom
    for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
      const wx = x0 + x, wz = z0 + z, h = heights[z * CS + x];
      for (let y = 5; y < h - 6; y++) {
        if (blocks[idx(x, y, z)] !== 0) continue;
        const below = blocks[idx(x, y - 1, z)];
        if ((below === B.stone || below === B.slate) && hash3(wx, y, wz, s + 50) < 0.012) blocks[idx(x, y, z)] = B.glowshroom;
      }
    }

    // surface plants
    for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
      const wx = x0 + x, wz = z0 + z, h = heights[z * CS + x], bio = biomes[z * CS + x];
      if (h + 1 >= H) continue;
      const top = blocks[idx(x, h, z)], above = idx(x, h + 1, z);
      if (blocks[above] !== 0) {
        if (isSea(bio)) { oceanPlants(this, blocks, idx(x, 0, z), wx, wz, h, bio); continue; } // kelp, sea grass, reefs (ocean.ts)
        if (blocks[above] === B.water && h === SEA - 1 && hash3(wx, 7, wz, s) < 0.02 && SEA + 1 < H) blocks[idx(x, SEA + 1, z)] = B.lily;
        else if (bio === 'swamp' && blocks[above] === B.water && h >= SEA - 3 && hash3(wx, 7, wz, s) < 0.1) blocks[idx(x, SEA + 1, z)] = B.lily;
        continue;
      }
      const r = hash3(wx, 1, wz, s + 3);
      if (bio === 'abyss') { abyssPlants(this, blocks, idx(x, 0, z), wx, wz, h, top); continue; }
      if (bio === 'mesa' || bio === 'swamp' || bio === 'jungle' || bio === 'savanna' || bio === 'cherry') {
        this.newPlants(blocks, heights, x, z, wx, wz, h, bio, top, r);
        wildCotton(blocks, above, bio, wx, wz, s);
        continue;
      }
      if (top === B.grass) {
        if (bio === 'plains') {
          if (r < 0.14) blocks[above] = B.tall_grass;
          else if (r < 0.17) blocks[above] = [B.red_flower, B.yellow_flower, B.blue_flower][Math.floor(hash3(wx >> 3, 0, wz >> 3, s) * 3)];
          else if (r < 0.1715) blocks[above] = B.pumpkin;
          else if (r < 0.1725) blocks[above] = B.melon;
          else if (r < 0.19) this.newFlower(blocks, x, h, z, wx, wz, s);
        } else if (bio === 'forest' || bio === 'birch') {
          if (r < 0.08) blocks[above] = B.tall_grass;
          else if (r < 0.09) blocks[above] = hash3(wx, 2, wz, s) < 0.5 ? B.red_mushroom : B.brown_mushroom;
          else if (r < 0.1) blocks[above] = B.yellow_flower;
          else if (r < 0.106) this.newFlower(blocks, x, h, z, wx, wz, s);
        } else if (r < 0.06) blocks[above] = B.tall_grass;
      } else if (top === B.sand && bio === 'desert') {
        if (r < 0.006 && h + 3 < H) { const n = 1 + Math.floor(hash3(wx, 3, wz, s) * 3); for (let k = 1; k <= n; k++) blocks[idx(x, h + k, z)] = B.cactus; }
        else if (r < 0.012) blocks[above] = B.dead_bush;
      }
      wildCotton(blocks, above, bio, wx, wz, s);
    }

    farmGen(s, x0, z0, blocks, meta, heights, biomes); // wild carrots, potatoes, sugar cane, berry bushes (farming.ts)

    // trees: look at columns around this chunk too, so trees on the edge are drawn on both sides
    // (the new trees reach up to 5 blocks out from their trunk, the old ones 3)
    for (let tz = -5; tz < CS + 5; tz++) for (let tx = -5; tx < CS + 5; tx++) {
      const wx = x0 + tx, wz = z0 + tz;
      const tr = hash3(wx, 5, wz, s + 11);
      if (tr >= 0.11) continue; // no biome has more trees than this: skip the rest early
      const inside = tx >= 0 && tx < CS && tz >= 0 && tz < CS;
      const far = tx < -3 || tx >= CS + 3 || tz < -3 || tz >= CS + 3;
      let bio: Biome, h: number;
      if (inside) { bio = biomes[tz * CS + tx]; h = heights[tz * CS + tx]; } else { this.column(wx, wz); bio = this.colBio; h = this.colH; }
      const density = bio === 'forest' ? 0.045 : bio === 'birch' ? 0.04 : bio === 'snowy' ? 0.012 : bio === 'mountains' ? 0.008 : bio === 'plains' ? 0.003
        : bio === 'jungle' ? 0.11 : bio === 'cherry' ? 0.022 : bio === 'swamp' ? 0.02 : bio === 'savanna' ? 0.007 : 0;
      if (!density || tr >= density) continue;
      if (villageNoTree(this, wx, wz)) continue; // no trees in villages
      if (bio === 'jungle' || bio === 'cherry' || bio === 'swamp' || bio === 'savanna') {
        const kind = bio === 'jungle' ? (hash3(wx, 9, wz, s) < 0.45 ? 'jungle' : 'jungle_bush') : bio === 'cherry' ? 'blossom' : bio === 'savanna' ? 'sunwood' : 'swamp';
        if (far && (kind === 'jungle_bush' || kind === 'swamp')) continue;
        if (kind !== 'jungle_bush' && hash3(wx >> 1, 6, wz >> 1, s) < 0.3) continue;
        // decided from the height alone, so the chunks on both sides of an edge agree
        if (bio === 'swamp' ? h < SEA : h <= SEA + 1) continue;
        if (h > H - 16) continue;
        treeShape((ax, ay, az, id, force) => {
          const lx = ax - x0, lz = az - z0;
          if (lx < 0 || lx >= CS || lz < 0 || lz >= CS || ay < 0 || ay >= H) return;
          const i = idx(lx, ay, lz);
          if (force || SOFT[blocks[i]]) blocks[i] = id;
        }, wx, h + 1, wz, kind, hash3(wx, 10, wz, s));
        continue;
      }
      if (far) continue;
      // keep trees apart a little
      if (hash3(wx >> 1, 6, wz >> 1, s) < 0.3) continue;
      if (h <= SEA || h > H - 12) continue;
      if (inside) {
        const g = blocks[idx(tx, h, tz)];
        if (g !== B.grass && g !== B.snowy_grass) continue;
      } else if (bio === 'desert' || h <= SEA + 1) continue;
      const kind = bio === 'birch' ? 'birch' : bio === 'snowy' || bio === 'mountains' ? 'pine' : hash3(wx, 9, wz, s) < 0.15 ? 'birch' : 'oak';
      this.tree(blocks, tx, h + 1, tz, kind, hash3(wx, 10, wz, s));
    }
    if (hasAbyss) abyssChunk(this, cx, cz, blocks, meta, heights, Uint8Array.from(biomes, b => (b === 'abyss' ? 1 : 0)), idx, CS, H); // vines down the walls, islets
    oceanChunk(this, cx, cz, blocks, meta, idx, CS); // shipwrecks on the sea floor (ocean.ts)
    villageChunk(this, cx, cz, blocks, meta); // villages (villages.ts), which keep clear of the structures
    placeStructures(this, s, 0, cx, cz, blocks, meta); // pyramids, ruins, mineshafts, ruined portals (structures.ts)
    castleChunk(this, cx, cz, blocks, meta); // castles on the plains (castles.ts; they keep clear of villages and structures)
  }

  /** Ground of a mesa or swamp column (the other biomes use the shared rules in chunk()). */
  private newGround(blocks: Uint8Array, x: number, z: number, wx: number, wz: number, h: number, bio: Biome) {
    const s = this.seed;
    if (bio === 'mesa') {
      // striped terracotta: the whole of a plateau, and a few blocks under the red sand of the low ground
      const raised = this.colRise >= 3, off = Math.floor(this.n1.noise2(wx / 70, wz / 70) * 2.5);
      const sandTop = !raised || hash3(wx >> 2, 3, wz >> 2, s + 12) < 0.12;
      const bottom = raised ? Math.max(0, h - Math.floor(this.colRise) - 6) : h - 9;
      for (let y = 0; y <= h; y++) {
        const depth = h - y;
        let id = B.stone;
        if (y === 0 || (y < 3 && hash3(wx, y, wz, s) < 0.5)) id = B.deepstone;
        else if (h <= SEA - 1 && depth < 3) id = B.red_sand;
        else if (sandTop && depth < (raised ? 1 : 3)) id = B.red_sand;
        else if (y >= bottom) id = this.bandAt(y, off);
        blocks[idx(x, y, z)] = id;
      }
    } else {
      // swamp: mud under the pools and in patches along the banks, swamp grass on the rest
      const wet = h < SEA, patch = hash3(wx >> 1, 2, wz >> 1, s + 13) < 0.2;
      for (let y = 0; y <= h; y++) {
        const depth = h - y;
        let id = B.stone;
        if (y === 0 || (y < 3 && hash3(wx, y, wz, s) < 0.5)) id = B.deepstone;
        else if (depth === 0) id = wet ? (hash3(wx >> 2, 1, wz >> 2, s) < 0.15 ? B.clay : B.mud) : h === SEA && patch ? B.mud : B.swamp_grass;
        else if (depth < 4) id = wet && depth < 2 ? B.mud : B.dirt;
        else if (y < 22 && hash3(wx >> 3, y >> 3, wz >> 3, s + 77) < 0.18) id = B.slate;
        blocks[idx(x, y, z)] = id;
      }
    }
    for (let y = h + 1; y <= SEA; y++) blocks[idx(x, y, z)] = B.water;
  }

  /** Plants of the newer biomes; `above` is empty air when this is called. */
  private newPlants(blocks: Uint8Array, heights: Int16Array, x: number, z: number, wx: number, wz: number, h: number, bio: Biome, top: number, r: number) {
    const s = this.seed, above = idx(x, h + 1, z);
    const room2 = h + 2 < H && blocks[idx(x, h + 2, z)] === 0;
    const grassy = top === B.grass || top === B.swamp_grass || top === B.golden_grass;
    if (bio === 'mesa') {
      if (top === B.red_sand && r < 0.007 && h + 3 < H) { const n = 1 + Math.floor(hash3(wx, 3, wz, s) * 3); for (let k = 1; k <= n; k++) blocks[idx(x, h + k, z)] = B.cactus; }
      else if (r < 0.025) blocks[above] = B.dead_bush;
      return;
    }
    if (bio === 'swamp') {
      // reeds where the bank meets the water
      if ((grassy || top === B.mud) && h === SEA && room2 && r < 0.45) {
        const near = (dx: number, dz: number) => { const ax = x + dx, az = z + dz; return ax >= 0 && ax < CS && az >= 0 && az < CS && heights[az * CS + ax] < SEA; };
        if (near(1, 0) || near(-1, 0) || near(0, 1) || near(0, -1)) { blocks[above] = B.reed; return; }
      }
      if (!grassy) return;
      if (r < 0.12) blocks[above] = B.tall_grass;
      else if (r < 0.16) blocks[above] = B.fern;
      else if (r < 0.17) blocks[above] = B.blue_flower;
      else if (r < 0.18) blocks[above] = hash3(wx, 2, wz, s) < 0.5 ? B.red_mushroom : B.brown_mushroom;
      return;
    }
    if (!grassy) return;
    if (bio === 'jungle') {
      if (r < 0.16) blocks[above] = B.fern;
      else if (r < 0.3) blocks[above] = B.tall_grass;
      else if (r < 0.306) blocks[above] = B.melon;
      else if (r < 0.312) blocks[above] = B.orange_tulip;
    } else if (bio === 'savanna') {
      if (r < 0.16) blocks[above] = B.tall_grass;
      else if (r < 0.17) blocks[above] = B.dead_bush;
      else if (r < 0.175) blocks[above] = B.orange_tulip;
    } else if (bio === 'cherry') {
      if (r < 0.12) blocks[above] = B.pink_petals;
      else if (r < 0.2) blocks[above] = B.tall_grass;
      else if (r < 0.215) blocks[above] = [B.pink_tulip, B.daisy, B.blue_flower][Math.floor(hash3(wx >> 3, 0, wz >> 3, s) * 3)];
    }
  }

  /** Tulips, daisies and sunflowers, in patches like the other flowers (sunflowers are two blocks tall). */
  private newFlower(blocks: Uint8Array, x: number, h: number, z: number, wx: number, wz: number, s: number) {
    const k = [B.pink_tulip, B.orange_tulip, B.daisy, B.sunflower][Math.floor(hash3(wx >> 3, 4, wz >> 3, s) * 4)];
    if (k === B.sunflower && (h + 2 >= H || blocks[idx(x, h + 2, z)] !== 0)) return;
    blocks[idx(x, h + 1, z)] = k;
  }

  private tree(blocks: Uint8Array, x: number, y: number, z: number, kind: string, r: number) {
    const log = kind === 'birch' ? B.birch_log : kind === 'pine' ? B.pine_log : B.oak_log;
    const leaf = kind === 'birch' ? B.birch_leaves : kind === 'pine' ? B.pine_leaves : B.oak_leaves;
    const set = (ax: number, ay: number, az: number, id: number, force = false) => {
      if (ax < 0 || ax >= CS || az < 0 || az >= CS || ay < 0 || ay >= H) return;
      const i = idx(ax, ay, az);
      if (force || blocks[i] === 0 || blocks[i] === B.tall_grass) blocks[i] = id;
    };
    if (kind === 'pine') {
      const th = 6 + Math.floor(r * 3);
      for (let k = 0; k < th; k++) set(x, y + k, z, log, true);
      for (let k = 2; k <= th; k++) {
        const rad = k === th ? 0 : (th - k) % 2 === 0 ? 1 : 2;
        const rr = Math.min(rad, Math.floor((th - k) / 2) + 1);
        for (let dz = -rr; dz <= rr; dz++) for (let dx = -rr; dx <= rr; dx++) if (Math.abs(dx) + Math.abs(dz) <= rr + 0.5) set(x + dx, y + k, z + dz, leaf);
      }
      set(x, y + th, z, leaf);
      return;
    }
    const th = 4 + Math.floor(r * 3);
    for (let k = 0; k < th; k++) set(x, y + k, z, log, true);
    for (let dy = th - 3; dy <= th; dy++) {
      const rad = dy >= th - 1 ? 1 : 2;
      for (let dz = -rad; dz <= rad; dz++) for (let dx = -rad; dx <= rad; dx++) {
        if (rad === 2 && Math.abs(dx) === 2 && Math.abs(dz) === 2 && hash3(x + dx, y + dy, z + dz, 4) < 0.6) continue;
        if (dy === th && Math.abs(dx) + Math.abs(dz) > 1) continue;
        set(x + dx, y + dy, z + dz, leaf);
      }
    }
  }
}
