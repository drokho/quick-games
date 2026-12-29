// Oceans: big, deep seas cut into the land by one slow noise of their own (the climates and every older biome stay
// where they were; the sea just drowns some of them). Three seas by temperature: the Coral Sea (warm: bright coral
// reefs, sea fans, reef fish, turtles), the Deep Blue Sea (kelp forests, silverfins, squid, Bubblefins) and the
// Frosty Sea (ice floes, rosefins, squid). Where the sea floor rises to the water line there's a Sandy Beach.
// The floor is 20-27 blocks down (SEA is 28 and the world starts at 0): sand, gravel and clay with sea grass, kelp
// and reefs. Shipwrecks lie on the floor now and then, with a loot chest.
//
// Everything is a pure function of the seed and the position (chunks are made on their own, in any order), and
// cheap: one 3-octave noise per column decides it all (gen.ts column()), the plants are one hash per column.

import { B, CORALS } from '../blocks';
import { Simplex, hash3 } from '../noise';
import type { Biome, Generator } from './gen';
import { LOOT, chestMeta } from './structures';

const SEA = 28;
/** The sea biomes (Biome strings in gen.ts). */
export type OceanBiome = 'ocean' | 'warm_ocean' | 'cold_ocean' | 'beach';
export const OCEAN_NAMES: Record<OceanBiome, string> = { ocean: 'Deep Blue Sea', warm_ocean: 'Coral Sea', cold_ocean: 'Frosty Sea', beach: 'Sandy Beach' };
export const isSea = (b: string) => b === 'ocean' || b === 'warm_ocean' || b === 'cold_ocean';

/** Where the sea starts, and where it is fully deep (the noise value). */
const COAST = 0.3, DEEP = 0.42;
/** Land is kept round the world's centre (the spawn search looks 200 out). */
const HOME = 300;

const noises = new WeakMap<Generator, Simplex>();
const noiseOf = (gen: Generator) => { let n = noises.get(gen); if (!n) { n = new Simplex(gen.seed + 4242); noises.set(gen, n); } return n; };
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a: number, b: number, v: number) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };

/** How much sea a column is in: 0 dry land, 1 open sea (and the raw noise in `oceanRaw`). */
export let oceanRaw = 0;
export function oceanWeight(gen: Generator, x: number, z: number): number {
  if (gen.flat) return 0;
  let o = noiseOf(gen).fbm2(x / 900 + 17.3, z / 900 - 9.1, 3);
  const d = Math.hypot(x, z);
  if (d < HOME) o -= (1 - d / HOME) * 0.45;
  oceanRaw = o;
  return smooth(COAST - 0.08, COAST + 0.05, o);
}

/** Lowers a column toward the sea floor (gen.ts column(), before the abyss); `w` from oceanWeight. */
export function oceanHeight(gen: Generator, x: number, z: number, h: number, w: number): number {
  if (w <= 0) return h;
  const n = noiseOf(gen);
  const deep = smooth(COAST, DEEP, oceanRaw);
  // the floor: 21 down at the edge of the deep, 26-27 in the middle, with dunes and a few rocky rises
  const dunes = n.noise2(x / 24 + 3, z / 24 - 5) * 1.6 + n.noise2(x / 9, z / 9) * 0.6;
  const floor = SEA - 21 - deep * 5.5 + dunes;
  const t = w * w * (3 - 2 * w);
  return Math.min(h, h + (floor - h) * t);
}

/** The biome of a sea column, or null when it isn't one (`h` the final height, `t` the temperature). */
export function oceanBiome(w: number, h: number, t: number): OceanBiome | null {
  if (w <= 0) return null;
  if (h < SEA - 2 && w > 0.4) return t > 0.18 ? 'warm_ocean' : t < -0.22 ? 'cold_ocean' : 'ocean';
  if (h >= SEA - 2 && h <= SEA + 2 && w > 0.02) return 'beach';
  return null;
}

/** Ice floes on the Frosty Sea (gen.ts puts ice at the water line). */
export const iceFloe = (gen: Generator, x: number, z: number) => noiseOf(gen).noise2(x / 14 + 40, z / 14) > 0.25;

// ---------------------------------------------------------------- the sea floor's plants (gen.ts chunk, surface pass)
/** Kelp, sea grass and coral on one sea column; `top` is the floor block, `h` its height. i0 is the column's index at y 0
 *  (blocks of a column are 256 apart). */
export function oceanPlants(gen: Generator, blocks: Uint8Array, i0: number, wx: number, wz: number, h: number, bio: Biome) {
  const at = (y: number) => i0 + y * 256, s = gen.seed;
  if (h >= SEA - 1 || blocks[at(h + 1)] !== B.water) return;
  const r = hash3(wx, 41, wz, s + 4243), room = SEA - 1 - h; // water cells over the floor, keeping the top one clear
  if (bio === 'warm_ocean') {
    // reefs: patches of coral mounds, each patch mostly one or two colours
    const reef = noiseOf(gen).noise2(wx / 11 + 70, wz / 11 - 70);
    if (reef > 0.05 && room > 4) {
      const pick = Math.floor(hash3(wx >> 3, 42, wz >> 3, s) * 4), alt = (pick + 1 + Math.floor(hash3(wx, 43, wz, s) * 3)) % 4;
      const k = hash3(wx, 44, wz, s) < 0.7 ? pick : alt;
      const tall = reef > 0.3 ? 1 + Math.floor(hash3(wx, 45, wz, s) * 3) : r < 0.5 ? 1 : 0;
      for (let y = 1; y <= tall; y++) blocks[at(h + y)] = B[`coral_${CORALS[k][0]}`];
      const tip = h + tall + 1;
      if (hash3(wx, 46, wz, s) < 0.55) blocks[at(tip)] = B[`sea_fan_${CORALS[(k + (r < 0.3 ? 2 : 0)) % 4][0]}`];
      else if (hash3(wx, 47, wz, s) < 0.3) blocks[at(tip)] = B.sea_grass;
      return;
    }
    if (r < 0.25) blocks[at(h + 1)] = B.sea_grass;
    else if (r < 0.29) blocks[at(h + 1)] = B[`sea_fan_${CORALS[Math.floor(hash3(wx, 48, wz, s) * 4)][0]}`];
    return;
  }
  // kelp forests in the open sea (fewer in the cold), sea grass meadows nearer the shore
  const forest = noiseOf(gen).noise2(wx / 30 - 20, wz / 30 + 20);
  const kelpChance = bio === 'cold_ocean' ? 0.06 : forest > 0.25 ? 0.15 : 0.02;
  if (r < kelpChance && room > 3) {
    const n = Math.max(2, Math.floor(room * (0.3 + hash3(wx, 49, wz, s) * 0.55)));
    for (let y = 1; y <= n && y < room; y++) blocks[at(h + y)] = B.kelp;
    return;
  }
  if (r < kelpChance + (bio === 'cold_ocean' ? 0.12 : 0.3)) blocks[at(h + 1)] = B.sea_grass;
}

// ---------------------------------------------------------------- shipwrecks (optional, cheap): a broken hull on the floor
/** One possible wreck per 160-block cell, on deep floor in any sea. */
const WRECK = 160;
interface Wreck { x: number; z: number; y: number; dir: number; len: number; seed: number }
const wrecks = new WeakMap<Generator, Map<number, Wreck | null>>();
function wreckIn(gen: Generator, gx: number, gz: number): Wreck | null {
  let m = wrecks.get(gen);
  if (!m) { m = new Map(); wrecks.set(gen, m); }
  const key = gx * 100003 + gz;
  let w = m.get(key);
  if (w !== undefined) return w;
  w = null;
  const s = gen.seed;
  if (hash3(gx, 4250, gz, s) < 0.55) {
    const x = gx * WRECK + 24 + Math.floor(hash3(gx, 4251, gz, s) * (WRECK - 48)), z = gz * WRECK + 24 + Math.floor(hash3(gx, 4252, gz, s) * (WRECK - 48));
    const saved = [gen.colH, gen.colBio, gen.colRise] as const;
    gen.column(x, z);
    const ok = isSea(gen.colBio) && gen.colH <= SEA - 15, y = gen.colH;
    // the hull's ends must be deep sea too
    const dir = hash3(gx, 4253, gz, s) < 0.5 ? 0 : 1, len = 13;
    let ends = ok;
    if (ok) for (const e of [-8, 8]) { gen.column(x + (dir ? 0 : e), z + (dir ? e : 0)); if (!isSea(gen.colBio) || gen.colH > SEA - 12) ends = false; }
    [gen.colH, gen.colBio, gen.colRise] = saved as [number, Biome, number];
    if (ends) w = { x, z, y, dir, len, seed: Math.floor(hash3(gx, 4254, gz, s) * 1e9) };
  }
  m.set(key, w);
  if (m.size > 500) m.delete(m.keys().next().value as number);
  return w;
}
/** Is a shipwreck within r of (x, z)? (For the dev finder.) */
export function nearestWreck(gen: Generator, x: number, z: number, cells = 6) {
  let best: Wreck | null = null, bd = 1e9;
  const gx0 = Math.floor(x / WRECK), gz0 = Math.floor(z / WRECK);
  for (let dz = -cells; dz <= cells; dz++) for (let dx = -cells; dx <= cells; dx++) {
    const w = wreckIn(gen, gx0 + dx, gz0 + dz);
    if (w) { const d = Math.hypot(w.x - x, w.z - z); if (d < bd) { bd = d; best = w; } }
  }
  return best;
}

/** Builds the part of any wreck that reaches into this chunk (gen.ts chunk, after the plants). */
export function oceanChunk(gen: Generator, cx: number, cz: number, blocks: Uint8Array, meta: Uint8Array, idx: (x: number, y: number, z: number) => number, CS: number) {
  const x0 = cx * CS, z0 = cz * CS;
  for (let gz = Math.floor((z0 - 12) / WRECK); gz <= Math.floor((z0 + CS + 12) / WRECK); gz++) for (let gx = Math.floor((x0 - 12) / WRECK); gx <= Math.floor((x0 + CS + 12) / WRECK); gx++) {
    const w = wreckIn(gen, gx, gz);
    if (!w || w.x + 10 < x0 || w.x - 10 >= x0 + CS || w.z + 10 < z0 || w.z - 10 >= z0 + CS) continue;
    drawWreck(w, x0, z0, blocks, meta, idx, CS);
  }
}
function drawWreck(w: Wreck, x0: number, z0: number, blocks: Uint8Array, meta: Uint8Array, idx: (x: number, y: number, z: number) => number, CS: number) {
  // local frame: a along the keel (-6..6), b across (-3..3); the hull lies tilted a little, its stern broken off
  const put = (a: number, y: number, b: number, id: number, m = 0) => {
    const wx = w.dir ? w.x + b : w.x + a, wz = w.dir ? w.z + a : w.z + b, lx = wx - x0, lz = wz - z0;
    if (lx < 0 || lx >= CS || lz < 0 || lz >= CS || y < 1 || y >= SEA) return;
    const i = idx(lx, y, lz);
    blocks[i] = id; meta[i] = m;
  };
  const PL = B.pine_planks, LOG = B.pine_log, y0 = w.y;
  const broken = (a: number, y: number, b: number) => hash3(w.x + a * 7, y, w.z + b * 13, w.seed) < 0.16; // holes in the hull
  for (let a = -6; a <= 6; a++) {
    const half = a >= 5 ? 1 : a >= 3 ? 2 : 3; // the bow narrows
    for (let b = -half; b <= half; b++) {
      put(a, y0, b, PL); // keel and floor
      for (let y = 1; y <= 3; y++) put(a, y0 + y, b, Math.abs(b) === half && !broken(a, y, b) ? PL : B.water);
    }
    // the deck: only the front half is left
    if (a >= 0) for (let b = -half + 1; b <= half - 1; b++) if (!broken(a, 4, b)) put(a, y0 + 4, b, PL);
  }
  // the broken mast lying beside it, and a stump in the middle
  put(0, y0 + 1, 0, LOG); put(0, y0 + 2, 0, LOG);
  for (let a = -3; a <= 4; a++) put(a, y0, 5, LOG);
  // the captain's chest in the stern, under the open sky
  put(-4, y0 + 1, 0, B.chest, chestMeta(w.dir ? 0 : 3, LOOT.ruins));
}
