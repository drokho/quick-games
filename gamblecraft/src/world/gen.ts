// World generation: hills, biomes, caves, ores, trees and plants. Everything is a pure function of
// the seed and the block position, so any chunk can be made on its own, in any order.

import { B } from '../blocks';
import { Simplex, hash3 } from '../noise';
import { placeStructures } from './structures';

export const CS = 16;
export const H = 80;
export const SEA = 28;
export const idx = (x: number, y: number, z: number) => (y * CS + z) * CS + x;

export type Biome = 'plains' | 'forest' | 'birch' | 'desert' | 'snowy' | 'mountains';

export class Generator {
  private n1: Simplex; private n2: Simplex; private n3: Simplex; private n4: Simplex; private n5: Simplex; private cave: Simplex; private cave2: Simplex;
  constructor(public seed: number, public flat = false) {
    this.n1 = new Simplex(seed); this.n2 = new Simplex(seed + 1); this.n3 = new Simplex(seed + 2); this.n4 = new Simplex(seed + 3);
    this.n5 = new Simplex(seed + 4); this.cave = new Simplex(seed + 5); this.cave2 = new Simplex(seed + 6);
  }

  climate(x: number, z: number) {
    const t = this.n2.fbm2(x / 420, z / 420, 2);
    const m = this.n3.fbm2(x / 360 + 50, z / 360 - 30, 2);
    const mt = this.n4.fbm2(x / 260, z / 260, 2);
    return { t, m, mt };
  }
  biome(x: number, z: number): Biome {
    if (this.flat) return 'plains';
    const { t, m, mt } = this.climate(x, z);
    if (mt > 0.32) return t < -0.15 ? 'snowy' : 'mountains';
    if (t > 0.3 && m < 0.05) return 'desert';
    if (t < -0.32) return 'snowy';
    if (m > 0.12) return t > 0.12 ? 'birch' : 'forest';
    return 'plains';
  }
  height(x: number, z: number): number {
    if (this.flat) return 20;
    const { t, m, mt } = this.climate(x, z);
    let h = 31 + this.n1.fbm2(x / 150, z / 150, 4) * 11 + this.n5.fbm2(x / 40, z / 40, 2) * 2.5;
    const mount = Math.max(0, mt - 0.18);
    h += mount * mount * 160 * (0.7 + 0.3 * this.n5.noise2(x / 60, z / 60));
    if (t > 0.3 && m < 0.05) h = 31 + (h - 31) * 0.4; // deserts are flatter
    return Math.max(4, Math.min(H - 10, Math.floor(h)));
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
    for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
      const wx = x0 + x, wz = z0 + z;
      const h = this.height(wx, wz);
      const bio = this.biome(wx, wz);
      heights[z * CS + x] = h; biomes[z * CS + x] = bio;
      const beach = h <= SEA + 1 && h >= SEA - 3;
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
          else id = B.grass;
        } else if (depth < 4) {
          if (bio === 'desert' || beach) id = depth < 3 ? B.sand : B.sandstone;
          else if (h < SEA - 1) id = gravelPatch ? B.gravel : B.sand;
          else if (rocky) id = B.stone;
          else id = B.dirt;
        } else if (y < 22 && hash3(wx >> 3, y >> 3, wz >> 3, s + 77) < 0.18) id = B.slate;
        blocks[idx(x, y, z)] = id;
      }
      for (let y = h + 1; y <= SEA; y++) blocks[idx(x, y, z)] = y === SEA && bio === 'snowy' ? B.ice : B.water;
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
      const wx = x0 + x, wz = z0 + z;
      for (let y = 1; y < heights[z * CS + x] - 2; y++) {
        const i = idx(x, y, z);
        if (blocks[i] !== B.stone && blocks[i] !== B.slate) continue;
        const r = hash3(wx >> 1, y >> 1, wz >> 1, s + 31);
        const r2 = hash3(wx, y, wz, s + 32);
        if (r2 < 0.35) continue;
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
        if (blocks[above] === B.water && h === SEA - 1 && hash3(wx, 7, wz, s) < 0.02 && SEA + 1 < H) blocks[idx(x, SEA + 1, z)] = B.lily;
        continue;
      }
      const r = hash3(wx, 1, wz, s + 3);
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
    }

    // trees: look at columns around this chunk too, so trees on the edge are drawn on both sides
    for (let tz = -3; tz < CS + 3; tz++) for (let tx = -3; tx < CS + 3; tx++) {
      const wx = x0 + tx, wz = z0 + tz;
      const bio = tx >= 0 && tx < CS && tz >= 0 && tz < CS ? biomes[tz * CS + tx] : this.biome(wx, wz);
      const density = bio === 'forest' ? 0.045 : bio === 'birch' ? 0.04 : bio === 'snowy' ? 0.012 : bio === 'mountains' ? 0.008 : bio === 'plains' ? 0.003 : 0;
      if (!density || hash3(wx, 5, wz, s + 11) >= density) continue;
      // keep trees apart a little
      if (hash3(wx >> 1, 6, wz >> 1, s) < 0.3) continue;
      const h = tx >= 0 && tx < CS && tz >= 0 && tz < CS ? heights[tz * CS + tx] : this.height(wx, wz);
      if (h <= SEA || h > H - 12) continue;
      if (tx >= 0 && tx < CS && tz >= 0 && tz < CS) {
        const g = blocks[idx(tx, h, tz)];
        if (g !== B.grass && g !== B.snowy_grass) continue;
      } else if (bio === 'desert' || h <= SEA + 1) continue;
      const kind = bio === 'birch' ? 'birch' : bio === 'snowy' || bio === 'mountains' ? 'pine' : hash3(wx, 9, wz, s) < 0.15 ? 'birch' : 'oak';
      this.tree(blocks, tx, h + 1, tz, kind, hash3(wx, 10, wz, s));
    }
    placeStructures(this, s, 0, cx, cz, blocks, meta); // pyramids, ruins, mineshafts, ruined portals (structures.ts)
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
