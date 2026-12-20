// The other worlds you reach through portals (portal.ts). Each is its own generator, a pure function
// of the seed and the position like the overworld's (gen.ts), and about as cheap per chunk: 2D noise
// per column only, no 3D noise.
//   dimension 0: the overworld (gen.ts)
//   dimension 1: the Glimmer Realm: floating islands of pale stone and crystal over a starry void
//   dimension 2: the Underglow: one huge cave with giant glowing mushrooms, glow moss and warm pools

import * as THREE from 'three';
import { B } from '../blocks';
import { Simplex, hash3 } from '../noise';
import { Biome, CS, Generator, H, idx } from './gen';
import { placeStructures } from './structures';

export interface ChunkGen {
  chunk(cx: number, cz: number, blocks: Uint8Array, meta: Uint8Array): void;
  /** The overworld's only (weather.ts asks it where rain turns to snow or stays away). */
  biome?(x: number, z: number): Biome;
}
export const REALM_NAMES = ['the Overworld', 'the Glimmer Realm', 'the Underglow'];

export function makeGen(dim: number, seed: number, flat: boolean): ChunkGen {
  if (dim === 1) return new GlimmerGen(seed);
  if (dim === 2) return new UnderglowGen(seed);
  return new Generator(seed, flat);
}

// ---------------------------------------------------------------- the Glimmer Realm
export class GlimmerGen implements ChunkGen {
  private a: Simplex; private b: Simplex; private c: Simplex; private d: Simplex;
  constructor(public seed: number) {
    this.a = new Simplex(seed + 101); this.b = new Simplex(seed + 102); this.c = new Simplex(seed + 103); this.d = new Simplex(seed + 104);
  }
  /** The islands over one column as [bottom, top] pairs (lowest first); returns how many. */
  islands(x: number, z: number, out: Int16Array): number {
    let n = 0;
    const put = (bot: number, top: number) => { top = Math.min(H - 14, top); bot = Math.max(2, bot); if (top >= bot) { out[n * 2] = bot; out[n * 2 + 1] = top; n++; } };
    // small stepping-stone islands down low
    const m3 = this.d.noise2(x / 15, z / 15);
    if (m3 > 0.7) { const k = m3 - 0.7; put(Math.round(24 - k * 20), Math.round(24 + k * 6)); }
    // the big islands: flat-ish tops, deep rocky cones underneath
    const m1 = this.a.fbm2(x / 54, z / 54, 3);
    if (m1 > 0.1) {
      const k = m1 - 0.1, top = Math.round(40 + this.b.noise2(x / 40, z / 40) * 4 + k * 12);
      put(Math.round(top - 2 - k * 44 - this.d.noise2(x / 7, z / 7) * 1.5), top);
    }
    // high, smaller islands
    const m2 = this.c.fbm2(x / 34 + 300, z / 34 - 200, 2);
    if (m2 > 0.33) {
      const k = m2 - 0.33, top = Math.round(57 + k * 12);
      put(Math.round(top - 2 - k * 30), top);
    }
    return n;
  }
  /** Height of the highest island top in a column (-1 if there's none). */
  private topAt(x: number, z: number, tmp: Int16Array) {
    const n = this.islands(x, z, tmp);
    let t = -1;
    for (let i = 0; i < n; i++) t = Math.max(t, tmp[i * 2 + 1]);
    return t;
  }

  chunk(cx: number, cz: number, blocks: Uint8Array, meta: Uint8Array) {
    void meta;
    const x0 = cx * CS, z0 = cz * CS, s = this.seed, tmp = new Int16Array(8);
    const tops = new Int16Array(CS * CS).fill(-1);
    for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
      const wx = x0 + x, wz = z0 + z, n = this.islands(wx, wz, tmp);
      for (let i = 0; i < n; i++) {
        const bot = tmp[i * 2], top = tmp[i * 2 + 1];
        for (let y = bot; y <= top; y++) {
          let id = B.palestone;
          // starlite: rare little clumps inside the islands
          if (y < top - 2 && hash3(wx >> 1, y >> 1, wz >> 1, s + 31) < 0.012 && hash3(wx, y, wz, s + 32) > 0.35) id = B.starlite_ore;
          blocks[idx(x, y, z)] = id;
        }
        // glow vines hanging under the islands
        if (bot > 4 && hash3(wx, 2, wz, s + 8) < 0.05) {
          const L = 1 + Math.floor(hash3(wx, 3, wz, s + 8) * 3);
          for (let k = 1; k <= L; k++) if (!blocks[idx(x, bot - k, z)]) blocks[idx(x, bot - k, z)] = B.glow_vine;
        }
      }
      // starmoss on every top open to the sky above it; crystals and spires on top
      for (let y = H - 2; y > 0; y--) {
        const i = idx(x, y, z);
        if (blocks[i] !== B.palestone || blocks[idx(x, y + 1, z)] !== 0) continue;
        blocks[i] = B.starmoss;
        if (tops[z * CS + x] < 0) tops[z * CS + x] = y;
        const r = hash3(wx, y, wz, s + 7);
        if (r < 0.05) blocks[idx(x, y + 1, z)] = B.crystal_cluster;
        else if (r < 0.054 && y + 6 < H) { const L = 2 + Math.floor(hash3(wx, 4, wz, s) * 4); for (let k = 1; k <= L; k++) blocks[idx(x, y + k, z)] = B.glimmer_crystal; }
      }
    }
    // gentle crystal trees (also from columns just outside this chunk, so trees on the edge are whole)
    for (let tz = -2; tz < CS + 2; tz++) for (let tx = -2; tx < CS + 2; tx++) {
      const wx = x0 + tx, wz = z0 + tz;
      if (hash3(wx, 5, wz, s + 11) >= 0.014 || hash3(wx >> 1, 6, wz >> 1, s) < 0.3) continue;
      const inside = tx >= 0 && tx < CS && tz >= 0 && tz < CS;
      const h = inside ? tops[tz * CS + tx] : this.topAt(wx, wz, tmp);
      if (h < 0 || h > H - 12) continue;
      if (inside && blocks[idx(tx, h, tz)] !== B.starmoss) continue;
      this.tree(blocks, tx, h + 1, tz, hash3(wx, 10, wz, s));
    }
    placeStructures(this, s, 1, cx, cz, blocks, meta); // crystal shrines (structures.ts)
  }

  private tree(blocks: Uint8Array, x: number, y: number, z: number, r: number) {
    const set = (ax: number, ay: number, az: number, id: number, force = false) => {
      if (ax < 0 || ax >= CS || az < 0 || az >= CS || ay < 0 || ay >= H) return;
      const i = idx(ax, ay, az);
      if (force || blocks[i] === 0 || blocks[i] === B.crystal_cluster) blocks[i] = id;
    };
    const th = 4 + Math.floor(r * 3);
    for (let k = 0; k < th; k++) set(x, y + k, z, B.crystalwood_log, true);
    // a round, airy crown
    for (let dy = -2; dy <= 2; dy++) for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
      const d = dx * dx + dy * dy * 1.6 + dz * dz;
      if (d > 5.2 || (d > 3 && hash3(x + dx, y + dy, z + dz, 9) < 0.4)) continue;
      set(x + dx, y + th + dy, z + dz, B.crystal_leaves);
    }
  }
}

// ---------------------------------------------------------------- the Underglow
export const POOL = 13;
export class UnderglowGen implements ChunkGen {
  private a: Simplex; private b: Simplex; private c: Simplex; private p: Simplex;
  constructor(public seed: number) {
    this.a = new Simplex(seed + 201); this.b = new Simplex(seed + 202); this.c = new Simplex(seed + 203); this.p = new Simplex(seed + 204);
  }
  floorAt(x: number, z: number) {
    return Math.round(16 + this.a.fbm2(x / 64, z / 64, 3) * 9 + this.c.noise2(x / 13, z / 13) * 1.5);
  }
  ceilAt(x: number, z: number) {
    let c = 60 + this.b.fbm2(x / 50 + 77, z / 50, 2) * 8;
    // thick stone pillars holding the roof up
    const pl = this.p.noise2(x / 24, z / 24);
    if (pl > 0.55) c -= (pl - 0.55) * 160;
    return Math.round(c);
  }

  chunk(cx: number, cz: number, blocks: Uint8Array, meta: Uint8Array) {
    void meta;
    const x0 = cx * CS, z0 = cz * CS, s = this.seed;
    const floors = new Int16Array(CS * CS);
    for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
      const wx = x0 + x, wz = z0 + z;
      let f = this.floorAt(wx, wz);
      const c = Math.min(H - 2, this.ceilAt(wx, wz));
      if (c <= f + 2) f = c; // a pillar: solid all the way
      floors[z * CS + x] = f;
      const solid = (y: number) => {
        // emberite: little clumps in the rock
        const r = hash3(wx >> 1, y >> 1, wz >> 1, s + 31);
        return r < 0.008 && hash3(wx, y, wz, s + 32) > 0.4 ? B.emberite_ore : B.duskstone;
      };
      blocks[idx(x, 0, z)] = B.deepstone;
      for (let y = 1; y <= f; y++) blocks[idx(x, y, z)] = solid(y);
      for (let y = Math.max(f + 1, c); y < H - 1; y++) blocks[idx(x, y, z)] = solid(y);
      blocks[idx(x, H - 1, z)] = B.deepstone;
      if (f === c) continue;
      if (f < POOL) { for (let y = f + 1; y <= POOL; y++) blocks[idx(x, y, z)] = B.water; continue; }
      blocks[idx(x, f, z)] = B.glowmoss;
      const r = hash3(wx, 1, wz, s + 3);
      if (r < 0.03) blocks[idx(x, f + 1, z)] = B.glowshroom;
      // the roof: glow vines and little stone drips
      const r2 = hash3(wx, 2, wz, s + 4);
      if (r2 < 0.07) {
        const L = 1 + Math.floor(hash3(wx, 3, wz, s + 4) * 4);
        for (let k = 1; k <= L && c - k > f + 3; k++) blocks[idx(x, c - k, z)] = B.glow_vine;
      } else if (r2 < 0.1) {
        const L = 1 + Math.floor(hash3(wx, 3, wz, s + 5) * 3);
        for (let k = 1; k <= L && c - k > f + 4; k++) blocks[idx(x, c - k, z)] = B.duskstone;
      }
    }
    // giant glowing mushrooms (columns just outside the chunk too, so caps on the edge are whole)
    for (let tz = -4; tz < CS + 4; tz++) for (let tx = -4; tx < CS + 4; tx++) {
      const wx = x0 + tx, wz = z0 + tz;
      if (hash3(wx, 5, wz, s + 11) >= 0.012 || hash3(wx >> 2, 6, wz >> 2, s) < 0.35) continue;
      const inside = tx >= 0 && tx < CS && tz >= 0 && tz < CS;
      const f = inside ? floors[tz * CS + tx] : this.floorAt(wx, wz);
      const c = this.ceilAt(wx, wz);
      if (f < POOL || c - f < 13) continue;
      if (inside && blocks[idx(tx, f, tz)] !== B.glowmoss) continue;
      const h = Math.min(c - f - 6, 5 + Math.floor(hash3(wx, 7, wz, s) * 7));
      this.shroom(blocks, tx, f + 1, tz, h, hash3(wx, 8, wz, s) < 0.5 ? B.teal_cap : B.amber_cap, hash3(wx, 9, wz, s) < 0.4 ? 2 : 3);
    }
    placeStructures(this, s, 2, cx, cz, blocks, meta); // mushroom huts (structures.ts)
  }

  private shroom(blocks: Uint8Array, x: number, y: number, z: number, h: number, cap: number, R: number) {
    const set = (ax: number, ay: number, az: number, id: number, force = false) => {
      if (ax < 0 || ax >= CS || az < 0 || az >= CS || ay < 0 || ay >= H - 1) return;
      const i = idx(ax, ay, az);
      if (force || blocks[i] === 0 || blocks[i] === B.glow_vine || blocks[i] === B.glowshroom) blocks[i] = id;
    };
    for (let k = 0; k < h; k++) set(x, y + k, z, B.shroom_stem, true);
    const top = y + h;
    // a dome: wide at the bottom with a rim hanging down, round on top
    for (let dy = -1; dy <= 2; dy++) {
      const rad = dy === -1 ? R + 0.5 : R + 0.6 - dy * 0.9;
      for (let dz = -R - 1; dz <= R + 1; dz++) for (let dx = -R - 1; dx <= R + 1; dx++) {
        const d = Math.sqrt(dx * dx + dz * dz);
        if (d > rad) continue;
        if (dy === -1 && d < rad - 1.2) continue; // only the rim hangs down
        set(x + dx, top + dy, z + dz, cap);
      }
    }
  }
}

// ---------------------------------------------------------------- how each world looks (render.ts setRealmSky)
export interface RealmSky {
  zenith: THREE.Color; horizon: THREE.Color; amb: THREE.Color; light: THREE.Color; lightDir: THREE.Vector3;
  daylight: number; stars: number; minLight: THREE.Color; spin: number;
}
const sky: RealmSky = {
  zenith: new THREE.Color(), horizon: new THREE.Color(), amb: new THREE.Color(), light: new THREE.Color(),
  lightDir: new THREE.Vector3(0.45, 0.8, 0.3).normalize(), daylight: 1, stars: 0, minLight: new THREE.Color(), spin: 0,
};
/** The light of a realm `t` seconds in: a fixed palette that drifts slowly, and no sun. */
export function realmSky(dim: number, t: number): RealmSky {
  const w = Math.sin(t * 0.02) * 0.5 + 0.5; // a slow drift, about five minutes round
  if (dim === 1) {
    // deep purple above, a teal glow at the horizon, soft starlight
    sky.zenith.setRGB(0.09 + w * 0.03, 0.04, 0.22 + w * 0.05);
    sky.horizon.setRGB(0.14, 0.34 + w * 0.08, 0.42 - w * 0.04);
    sky.amb.setRGB(0.66, 0.64, 0.92);
    sky.light.setRGB(0.3, 0.28, 0.4);
    sky.daylight = 0.86; sky.stars = 0.9; sky.minLight.setRGB(0.07, 0.06, 0.1); sky.spin = t * 0.004;
  } else {
    // a warm glow everywhere, deep brown haze in the distance
    sky.zenith.setRGB(0.06, 0.035, 0.03);
    sky.horizon.setRGB(0.15 + w * 0.03, 0.085, 0.06);
    sky.amb.setRGB(0.9, 0.7, 0.5);
    sky.light.setRGB(0, 0, 0);
    sky.daylight = 0.6; sky.stars = 0; sky.minLight.setRGB(0.36 + w * 0.03, 0.27, 0.21); sky.spin = 0;
  }
  return sky;
}
/** Brightness used for creatures and items in a realm (like daylight in the overworld). */
export const realmDaylight = (dim: number) => (dim === 1 ? 0.86 : 0.6);
