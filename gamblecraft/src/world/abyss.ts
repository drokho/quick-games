// The Abyss: a giant round hole in the land, 60-150 blocks across, with sheer striped walls full of ore
// (more than anywhere else, and the glowing Sparkstone lights it up), hanging vines and Glow Vines, Crystal
// Clusters on the ledges, and a deep, dark pool at the bottom that catches anyone who falls. Its rim rises
// a little out of the biome round it, so the edge blends in. A floating village often hovers in the
// middle (floatvillage.ts), and a few loose floating islets with a tree or a chest.
//
// At most one abyss per 288-block settlement region (the same grid as villages.ts), about one region in
// nine, never a city region, and always well inside its region, so a column only ever asks its own region.
// Everything is a pure function of the seed and the position (chunks are made on their own, in any order).
// Cheap: a column away from an abyss pays one cached lookup; only chunks with abyss in them do any more.

import { B } from '../blocks';
import { Simplex, hash3 } from '../noise';
import { LOOT, chestMeta } from './structures';
import type { Biome, Generator } from './gen';
import { regionVillage } from './villages';

/** The settlement region size (villages.ts REGION; repeated here so the terrain code needs no village code). */
const R = 288;
/** The pool at the bottom: water up to this y, over a floor at y 1-3. */
export const ABYSS_WATER = 10;
/** How far out from the edge the land is raised toward the rim (it blends into the biome around). */
const BLEND = 22;
/** One region in about this many has an abyss (when the land there will do). */
const CHANCE = 0.18;

export interface Abyss {
  /** Centre, mean radius (the edge wobbles a few blocks either way), and the rim height. */
  x: number; z: number; r: number; lip: number;
  seed: number; rx: number; rz: number;
  /** The loose islets (no village needed): centre, top, radius, and what's on it. */
  islets: { x: number; z: number; y: number; r: number; what: 'tree' | 'chest' | 'crystal' }[];
}

// ---------------------------------------------------------------- where
const cache = new WeakMap<Generator, Map<number, Abyss | null>>();
const noises = new WeakMap<Generator, Simplex>();
/** While a region's abyss is being decided, column() must not ask about abysses (it would ask itself). */
let deciding = false;
let lastGen: Generator | null = null, lastKey = NaN, lastA: Abyss | null = null;

function isCityRegion(seed: number, rx: number, rz: number) {
  // (the same as villages.ts isCityRegion)
  const k = Math.floor(hash3(5, 77, 9, seed) * 5);
  return (((rx + 2 * rz) % 5) + 5) % 5 === k;
}

/** The abyss planned for a settlement region, or null. Cached per generator. */
export function regionAbyss(gen: Generator, rx: number, rz: number): Abyss | null {
  const key = rx * 100003 + rz;
  if (gen === lastGen && key === lastKey) return lastA;
  let m = cache.get(gen);
  if (!m) { m = new Map(); cache.set(gen, m); }
  let a = m.get(key);
  if (a === undefined) {
    a = decide(gen, rx, rz);
    m.set(key, a);
    if (m.size > 2000) m.delete(m.keys().next().value as number);
  }
  lastGen = gen; lastKey = key; lastA = a;
  return a;
}
function decide(gen: Generator, rx: number, rz: number): Abyss | null {
  const s = gen.seed;
  if (gen.flat || hash3(rx, 1777, rz, s) >= CHANCE || isCityRegion(s, rx, rz)) return null;
  const r = 36 + Math.floor(hash3(rx, 1778, rz, s) * 38); // 72-146 across
  // well inside the region: the rim blend and the village's long bridges stay in it
  const M = r + BLEND + 4, span = R - 2 * M;
  // on land, not in the mountains, and mostly land (not sea) round it: a few spots are tried
  const saved = [gen.colH, gen.colBio, gen.colRise] as const;
  let x = 0, z = 0, hc = 0, ok = false;
  deciding = true;
  try {
    for (let t = 0; t < 6 && !ok; t++) {
      x = rx * R + M + Math.floor(hash3(rx, 1779 + t * 7, rz, s) * span); z = rz * R + M + Math.floor(hash3(rx, 1780 + t * 7, rz, s) * span);
      gen.column(x, z);
      hc = gen.colH;
      if (gen.colH <= 29 || gen.colBio === 'mountains' || gen.colH > 52) continue;
      let wet = 0;
      ok = true;
      for (let k = 0; k < 8 && ok; k++) {
        const ang = (k / 8) * Math.PI * 2;
        gen.column(Math.round(x + Math.cos(ang) * (r + 10)), Math.round(z + Math.sin(ang) * (r + 10)));
        if ((gen.colH <= 26 && ++wet > 3) || (gen.colBio as Biome) === 'mountains') ok = false;
      }
    }
  } finally {
    deciding = false;
    [gen.colH, gen.colBio, gen.colRise] = saved as [number, Biome, number];
  }
  if (!ok) return null;
  const lip = Math.max(42, Math.min(54, hc + 6));
  const a: Abyss = { x, z, r, lip, seed: Math.floor(hash3(rx, 1781, rz, s) * 0x7fffffff), rx, rz, islets: [] };
  // loose islets round the hole (floatvillage.ts keeps its own islands clear of them)
  const n = 3 + Math.floor(hash3(rx, 1782, rz, s) * 4);
  for (let i = 0; i < n; i++) {
    const ang = hash3(rx, 1783 + i, rz, s) * Math.PI * 2, ir = 2 + Math.floor(hash3(rx, 1790 + i, rz, s) * 3);
    const d = (0.45 + hash3(rx, 1800 + i, rz, s) * 0.35) * (r - 12 - ir);
    const r3 = hash3(rx, 1810 + i, rz, s);
    a.islets.push({ x: Math.round(x + Math.cos(ang) * d), z: Math.round(z + Math.sin(ang) * d), y: lip - 8 - Math.floor(hash3(rx, 1820 + i, rz, s) * 20), r: ir,
      what: r3 < 0.45 ? 'tree' : r3 < 0.75 ? 'chest' : 'crystal' });
  }
  return a;
}
const noiseOf = (gen: Generator) => { let n = noises.get(gen); if (!n) { n = new Simplex(gen.seed + 1777); noises.set(gen, n); } return n; };

/** The abyss whose area (with its rim) holds this column, if any. */
export function abyssAt(gen: Generator, x: number, z: number, pad = BLEND): Abyss | null {
  if (deciding) return null;
  const a = regionAbyss(gen, Math.floor(x / R), Math.floor(z / R));
  return a && Math.abs(x - a.x) <= a.r + 8 + pad && Math.abs(z - a.z) <= a.r + 8 + pad ? a : null;
}
/** Any abyss whose hole (plus pad) reaches into this box? (structures.ts, castles.ts keep clear.) */
export function abyssNear(gen: Generator, x0: number, z0: number, x1: number, z1: number, pad = 8): Abyss | null {
  if (gen.flat || !gen.height) return null;
  for (let rz = Math.floor((z0 - pad) / R); rz <= Math.floor((z1 + pad) / R); rz++) for (let rx = Math.floor((x0 - pad) / R); rx <= Math.floor((x1 + pad) / R); rx++) {
    const a = regionAbyss(gen, rx, rz);
    if (!a) continue;
    const reach = a.r + 8 + pad;
    if (a.x + reach >= x0 && a.x - reach <= x1 && a.z + reach >= z0 && a.z - reach <= z1) return a;
  }
  return null;
}
/** How far inside the edge a column is (negative: outside), with the edge's wobble. */
export function edgeDepth(gen: Generator, a: Abyss, x: number, z: number) {
  const dx = x - a.x, dz = z - a.z, d = Math.sqrt(dx * dx + dz * dz);
  if (d > a.r + 8 + BLEND) return -99;
  const n = noiseOf(gen), ang = Math.atan2(dz, dx);
  const re = a.r + 5 * n.noise2(Math.cos(ang) * 1.6 + 7, Math.sin(ang) * 1.6 - 3) + 1.6 * n.noise2(x / 7, z / 7);
  return re - d;
}

// ---------------------------------------------------------------- terrain (gen.ts column / chunk hooks)
/** Set by abyssColumn: is the column inside the hole? */
export let inAbyss = false;
/** The height of a column after the abyss (the hole, or the raised rim round it); sets `inAbyss`. */
export function abyssColumn(gen: Generator, x: number, z: number, h: number): number {
  inAbyss = false;
  const a = abyssAt(gen, x, z);
  if (!a) return h;
  const e = edgeDepth(gen, a, x, z);
  if (e < -BLEND) return h;
  const rim = Math.max(h, a.lip);
  if (e <= 0) {
    const t = 1 + e / BLEND, w = t * t * (3 - 2 * t);
    return h + (rim - h) * w;
  }
  inAbyss = true;
  // sheer walls in rough steps, down to the floor of the pool
  const n = noiseOf(gen).noise2(x / 6 + 30, z / 6 - 30);
  const floor = 1 + Math.floor(hash3(x >> 2, 3, z >> 2, gen.seed + 1777) * 3);
  return Math.max(floor, rim - Math.floor(e * 6.5 + 2 + n * 3));
}
/** Is (x, z) inside an abyss? (gen.biome) */
export function isAbyss(gen: Generator, x: number, z: number) {
  const a = abyssAt(gen, x, z, 0);
  return !!a && edgeDepth(gen, a, x, z) > 0;
}

const BANDS = (() => [B.stone, B.stone, B.slate, B.stone, B.ashstone, B.stone, B.stone, B.slate, B.slate, B.stone, B.chalkstone, B.stone, B.ashstone, B.stone, B.slate, B.stone])();
/** The striped stone of the walls, by height (the bands wave a little round the hole). */
function bandAt(y: number, off: number) { return BANDS[(((y + off) >> 1) % BANDS.length + BANDS.length) % BANDS.length]; }

/** Blocks of one abyss column (gen.ts chunk(), like newGround). `lip` is the rim height. */
export function abyssGround(gen: Generator, blocks: Uint8Array, i0: number, wx: number, wz: number, h: number) {
  const at = (y: number) => i0 + y * 256; // (gen.ts idx: a column's blocks are 256 apart)
  const s = gen.seed, a = abyssAt(gen, wx, wz), lip = a ? a.lip : 44;
  const off = Math.floor(noiseOf(gen).noise2(wx / 40, wz / 40) * 3);
  for (let y = 0; y <= h; y++) {
    const depth = h - y;
    let id: number;
    if (y === 0 || (y < 3 && hash3(wx, y, wz, s) < 0.5) || (y < 7 && hash3(wx, y, wz, s + 5) < 0.3)) id = B.deepstone;
    else if (depth === 0 && h <= ABYSS_WATER) id = hash3(wx >> 2, 1, wz >> 2, s) < 0.3 ? B.clay : hash3(wx, 2, wz, s) < 0.5 ? B.gravel : B.deepstone;
    else if (depth === 0 && h >= lip - 3) id = B.grass;
    else if (depth < 3 && h >= lip - 3) id = B.dirt;
    else if (depth === 0) id = hash3(wx, 4, wz, s) < 0.35 ? B.mossy_cobble : bandAt(y, off);
    else id = bandAt(y, off);
    blocks[at(y)] = id;
  }
  for (let y = h + 1; y <= ABYSS_WATER; y++) blocks[at(y)] = B.water;
}
/** Ores in the abyss walls: about three times as many as anywhere else (r, r2 as in gen.ts's ore pass). */
export function abyssOre(r: number, y: number): number {
  if (y < 18 && r < 0.012) return B.glimmer_ore;
  if (y < 34 && r > 0.982) return B.gold_ore;
  if (y < 46 && r > 0.012 && r < 0.03) return B.spark_ore; // it glows: the walls twinkle
  if (r > 0.05 && r < 0.095) return B.iron_ore;
  if (r > 0.1 && r < 0.16) return B.coal_ore;
  return 0;
}
/** Plants on top of an abyss column (the grassy rim ledges, the stone ledges, the pool's shallows). */
export function abyssPlants(gen: Generator, blocks: Uint8Array, i0: number, wx: number, wz: number, h: number, top: number) {
  const at = (y: number) => i0 + y * 256;
  if (h + 2 >= 79 || h < ABYSS_WATER) return;
  const r = hash3(wx, 1, wz, gen.seed + 1779);
  if (top === B.grass) { if (r < 0.2) blocks[at(h + 1)] = B.tall_grass; else if (r < 0.24) blocks[at(h + 1)] = B.fern; return; }
  if (r < 0.05) blocks[at(h + 1)] = B.crystal_cluster;
  else if (r < 0.09) blocks[at(h + 1)] = B.glowshroom;
}

/** After the ores (gen.ts chunk, before the villages): vines and Glow Vines down the walls, and the loose
 *  floating islets. Only chunks with some abyss in them come here. */
export function abyssChunk(gen: Generator, cx: number, cz: number, blocks: Uint8Array, meta: Uint8Array, heights: Int16Array, inside: Uint8Array,
  idx: (x: number, y: number, z: number) => number, CS: number, H: number) {
  const x0 = cx * CS, z0 = cz * CS, s = gen.seed;
  // heights round the chunk too (the walls of the next chunk hang vines into this one)
  const E = CS + 2, eh = new Int16Array(E * E);
  for (let z = -1; z <= CS; z++) for (let x = -1; x <= CS; x++) {
    const ins = x >= 0 && x < CS && z >= 0 && z < CS;
    let h: number;
    if (ins) h = heights[z * CS + x]; else { gen.column(x0 + x, z0 + z); h = gen.colH; }
    eh[(z + 1) * E + x + 1] = h;
  }
  for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
    if (!inside[z * CS + x]) continue;
    const h = eh[(z + 1) * E + x + 1], wx = x0 + x, wz = z0 + z;
    // the air in this column beside a taller neighbour is the face of a wall: vines hang down it
    let wallTop = 0;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) wallTop = Math.max(wallTop, eh[(z + 1 + dz) * E + x + 1 + dx]);
    if (wallTop <= h + 2) continue;
    for (let y = wallTop; y > Math.max(h + 1, ABYSS_WATER); y--) {
      const r = hash3(wx, y, wz, s + 1785);
      if (r > 0.045) continue;
      const glow = r < 0.012, n = 2 + Math.floor(hash3(wx, y, wz, s + 1786) * (glow ? 4 : 7));
      for (let k = 0; k < n && y - k > Math.max(h, ABYSS_WATER); k++) {
        const i = idx(x, y - k, z);
        if (blocks[i] !== 0) break;
        blocks[i] = glow ? B.glow_vine : B.vines;
      }
    }
  }
  // the loose islets
  const a = abyssAt(gen, x0 + 8, z0 + 8, 40);
  if (!a) return;
  for (const it of a.islets) {
    if (it.x + it.r + 2 < x0 || it.x - it.r - 2 >= x0 + CS || it.z + it.r + 2 < z0 || it.z - it.r - 2 >= z0 + CS) continue;
    if (isletBlocked(gen, a, it)) continue;
    islet(gen, it, x0, z0, blocks, meta, idx, CS, H, s);
  }
}
/** Islets keep out of a floating village's way (floatvillage.ts). */
function isletBlocked(gen: Generator, a: Abyss, it: Abyss['islets'][number]) {
  const v = regionVillage(gen, a.rx, a.rz);
  if (!v) return false;
  return it.x + it.r + 6 >= v.minX && it.x - it.r - 6 <= v.maxX && it.z + it.r + 6 >= v.minZ && it.z - it.r - 6 <= v.maxZ;
}
function islet(gen: Generator, it: Abyss['islets'][number], x0: number, z0: number, blocks: Uint8Array, meta: Uint8Array,
  idx: (x: number, y: number, z: number) => number, CS: number, H: number, s: number) {
  void gen;
  const set = (x: number, y: number, z: number, id: number, m = 0) => {
    const lx = x - x0, lz = z - z0;
    if (lx < 0 || lx >= CS || lz < 0 || lz >= CS || y < 1 || y >= H - 1) return;
    const i = idx(lx, y, lz); blocks[i] = id; meta[i] = m;
  };
  for (let dz = -it.r - 1; dz <= it.r + 1; dz++) for (let dx = -it.r - 1; dx <= it.r + 1; dx++) {
    const x = it.x + dx, z = it.z + dz, d = Math.hypot(dx, dz);
    if (d > it.r + 0.4 + hash3(x, 5, z, s + 1787) * 0.8) continue;
    const dep = Math.max(1, Math.round((it.r + 0.8 - d) * 1.6 + hash3(x, 6, z, s + 1787) * 1.5));
    for (let k = 0; k <= dep; k++) set(x, it.y - k, z, k === 0 ? B.grass : k < 2 ? B.dirt : hash3(x, it.y - k, z, s) < 0.3 ? B.mossy_cobble : B.stone);
    if (hash3(x, 7, z, s + 1787) < 0.3) { const n = 1 + Math.floor(hash3(x, 8, z, s + 1787) * 4); for (let k = 1; k <= n; k++) set(x, it.y - dep - k, z, hash3(x, 9, z, s) < 0.25 ? B.glow_vine : B.vines); }
    else if (d < it.r - 0.5 && hash3(x, 10, z, s + 1787) < 0.25 && !(dx === 0 && dz === 0)) set(x, it.y + 1, z, B.tall_grass);
  }
  const y = it.y;
  if (it.what === 'tree') {
    for (let k = 1; k <= 4; k++) set(it.x, y + k, it.z, B.oak_log);
    for (let dy = 3; dy <= 6; dy++) for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
      const rr = Math.abs(dx) + Math.abs(dz) + (dy === 6 ? 2 : dy === 3 ? 1 : 0);
      if (rr > 3 || (dx === 0 && dz === 0 && dy < 5)) continue;
      if (rr === 3 && hash3(it.x + dx, y + dy, it.z + dz, s) < 0.5) continue;
      set(it.x + dx, y + dy, it.z + dz, B.oak_leaves);
    }
  } else if (it.what === 'chest') {
    set(it.x, y + 1, it.z, B.chest, chestMeta(Math.floor(hash3(it.x, 11, it.z, s) * 4), LOOT.ruins));
    set(it.x + 1, y + 1, it.z, B.torch);
  } else {
    set(it.x, y + 1, it.z, B.crystal_cluster);
    set(it.x + 1, y + 1, it.z - 1, B.glowshroom);
  }
}

/** Dev/testing: the nearest abyss to (x, z) (searching n regions round), with its floating village's centre if any. */
export function nearestAbyss(gen: Generator, x: number, z: number, n = 12): Abyss | null {
  let best: Abyss | null = null, bd = 1e12;
  const rx = Math.floor(x / R), rz = Math.floor(z / R);
  for (let dz = -n; dz <= n; dz++) for (let dx = -n; dx <= n; dx++) {
    const a = regionAbyss(gen, rx + dx, rz + dz);
    if (!a) continue;
    const d = (a.x - x) ** 2 + (a.z - z) ** 2;
    if (d < bd) { bd = d; best = a; }
  }
  return best;
}
/** Dev/testing: how many abysses in a square of regions. */
export function abyssStats(gen: Generator, n = 10) {
  let k = 0, sizes: number[] = [];
  for (let rz = -n; rz <= n; rz++) for (let rx = -n; rx <= n; rx++) { const a = regionAbyss(gen, rx, rz); if (a) { k++; sizes.push(a.r * 2); } }
  return { regions: (2 * n + 1) ** 2, abysses: k, sizes };
}

/** A toast the first time (each time you play) you come to the rim of an abyss. game.ts calls this every frame. */
const welcomed = new Set<number>();
let noticeT = 0;
export function abyssNotice(g: { dim: number; world: { gen: unknown }; body: { x: number; z: number }; ui: { toast(t: string): void } }, dt: number) {
  noticeT -= dt;
  if (noticeT > 0 || g.dim !== 0) return;
  noticeT = 1;
  const gen = g.world.gen as Generator;
  if (!gen || gen.flat || typeof gen.column !== 'function') return;
  const x = Math.floor(g.body.x), z = Math.floor(g.body.z), a = abyssAt(gen, x, z, 0);
  if (!a || welcomed.has(a.seed) || edgeDepth(gen, a, x, z) < -6) return;
  welcomed.add(a.seed);
  g.ui.toast('You found The Abyss! 🕳️ Mind the edge...');
}
