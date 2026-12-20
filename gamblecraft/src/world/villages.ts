// Villages: little hamlets of cottages and workshops round a well, with paths, lamp posts, fenced
// wheat plots and flower beds. A village is planned from the seed for one 384-block region at a
// time (so it's the same for everyone), and each chunk builds only the part of the plan inside it,
// so no chunk needs another one to be loaded. Villagers (villagers.ts) live in the houses.
//
// Where: only on fairly flat plains, savanna or desert ground, at most one per region, so about one
// village every 400-600 blocks. Desert villages are sandstone; the others are wood and cobble.

import { B, DIR4 } from '../blocks';
import { I } from '../items';
import { hash3, rng } from '../noise';
import type { Generator } from './gen';
import { CS, H, SEA } from './gen';
import type { Slot } from './world';

export type Job = 'farmer' | 'smith' | 'librarian' | 'shepherd' | 'fisher' | 'builder';
export const JOBS: Job[] = ['farmer', 'smith', 'librarian', 'shepherd', 'fisher', 'builder'];
export type HouseKind = 'cottage' | 'farmhouse' | 'smithy' | 'library' | 'hut' | 'fishery';
export type XZ = [number, number];

/** Somewhere with one way in: a house's door or a farm's gate. y is its floor block. */
export interface Place { minX: number; maxX: number; minZ: number; maxZ: number; y: number; door: XZ; porch: XZ; inside: XZ; dir: number }
export interface House extends Place {
  kind: HouseKind; w: number; d: number;
  /** Where its owner stands at night, and at work (and the block they face there). */
  bed: XZ; work: XZ | null; face: XZ | null;
  furnace: [number, number, number] | null;
  jobs: Job[];
  /** Walls and roof as built ([x, y, z, id, meta] in a row): the builder puts back missing ones. */
  solid: number[];
}
export interface Farm extends Place { crops: XZ[] }
export interface Village {
  key: string; x: number; z: number; y: number; desert: boolean; seed: number;
  houses: House[]; farms: Farm[];
  /** A dry spot by open water and the water cell it looks at (the fisher's), if there's water near. */
  water: { x: number; y: number; z: number; fx: number; fz: number } | null;
  /** Chest position "x,y,z" -> the kind of house it's in (for its loot). */
  chests: Map<string, HouseKind>;
  /** Who lives here: their job and the house they live in. */
  folk: { job: Job; house: number }[];
  minX: number; maxX: number; minZ: number; maxZ: number;
  /** Built blocks per chunk "cx,cz": [lx, y, lz, id, meta, ...]. Made the first time a chunk asks. */
  cells?: Map<string, number[]>;
}

export const REGION = 384;
const SIZES: Record<HouseKind, [number, number]> = { cottage: [5, 5], farmhouse: [7, 5], smithy: [7, 6], library: [7, 7], hut: [5, 5], fishery: [5, 5] };
const FARM_W = 9, FARM_D = 7;

// ---------------------------------------------------------------- planning
const plans = new WeakMap<Generator, Map<string, Village | null>>();

/** The village planned for a region (or null), cached per generator. */
export function regionVillage(gen: Generator, rx: number, rz: number): Village | null {
  let m = plans.get(gen);
  if (!m) { m = new Map(); plans.set(gen, m); }
  const key = `${rx},${rz}`;
  if (m.has(key)) {
    const v = m.get(key)!;
    // most recently used last, so the oldest built layouts can be forgotten
    m.delete(key); m.set(key, v);
    return v;
  }
  const v = gen.flat ? null : plan(gen, rx, rz);
  m.set(key, v);
  // keep memory small: forget the built blocks of villages used longest ago (the plan stays)
  let built = 0;
  for (const x of [...m.values()].reverse()) if (x?.cells && ++built > 6) x.cells = undefined;
  return v;
}
/** The village whose area holds this column, if any. */
export function villageAt(gen: Generator, x: number, z: number, pad = 0): Village | null {
  const v = regionVillage(gen, Math.floor(x / REGION), Math.floor(z / REGION));
  return v && x >= v.minX - pad && x <= v.maxX + pad && z >= v.minZ - pad && z <= v.maxZ + pad ? v : null;
}

function plan(gen: Generator, rx: number, rz: number): Village | null {
  // a few seeded spots in the region; the first that's flat, dry plains, savanna or desert wins
  for (let k = 0; k < 10; k++) {
    const cx = rx * REGION + 80 + Math.floor(hash3(rx, 901 + k * 7, rz, gen.seed) * (REGION - 160));
    const cz = rz * REGION + 80 + Math.floor(hash3(rx, 902 + k * 7, rz, gen.seed) * (REGION - 160));
    if (suits(gen, cx, cz)) return planAt(gen, rx, rz, cx, cz);
  }
  return null;
}
function suits(gen: Generator, cx: number, cz: number) {
  const bio = gen.biome(cx, cz) as string;
  if (bio !== 'plains' && bio !== 'savanna' && bio !== 'desert') return false;
  if (gen.height(cx, cz) <= SEA) return false;
  // fairly flat, and mostly dry
  let lo = 999, hi = -999, wet = 0;
  for (let dz = -24; dz <= 24; dz += 6) for (let dx = -24; dx <= 24; dx += 6) {
    const h = gen.height(cx + dx, cz + dz);
    if (h <= SEA) { if (++wet > 8) return false; continue; }
    lo = Math.min(lo, h); hi = Math.max(hi, h);
    if (hi - lo > 6) return false;
  }
  return true;
}
function planAt(gen: Generator, rx: number, rz: number, cx: number, cz: number): Village | null {
  const s = gen.seed;
  const bio = gen.biome(cx, cz) as string;
  const rnd = rng(Math.floor(hash3(rx, 903, rz, s) * 0x7fffffff));
  const desert = bio === 'desert';
  const v: Village = {
    key: `${rx},${rz}`, x: cx, z: cz, y: gen.height(cx, cz), desert, seed: Math.floor(hash3(rx, 904, rz, s) * 0x7fffffff),
    houses: [], farms: [], water: null, chests: new Map(), folk: [], minX: cx - 6, maxX: cx + 6, minZ: cz - 6, maxZ: cz + 6,
  };

  // open water nearby? (the fisher's spot)
  let waterAng = 0, waterR = 99;
  for (let a = 0; a < 16; a++) {
    const ang = (a / 16) * Math.PI * 2, ca = Math.cos(ang), sa = Math.sin(ang);
    for (let r = 12; r <= 34 && r < waterR; r += 2) {
      const x = Math.round(cx + ca * r), z = Math.round(cz + sa * r);
      if (gen.height(x, z) >= SEA - 1) continue;
      // step back to the last dry cell
      for (let k = r; k > 6; k--) {
        const lx = Math.round(cx + ca * k), lz = Math.round(cz + sa * k);
        const h = gen.height(lx, lz);
        if (h > SEA) {
          const fx = Math.round(cx + ca * (k + 1)), fz = Math.round(cz + sa * (k + 1));
          v.water = { x: lx, y: h + 1, z: lz, fx, fz };
          waterR = k; waterAng = ang;
          break;
        }
      }
      break;
    }
  }

  // which houses
  const kinds: HouseKind[] = ['farmhouse', 'smithy', 'library', 'hut'];
  const n = Math.max(5, 4 + Math.floor(rnd() * 5));
  while (kinds.length < n) kinds.push('cottage');
  for (let i = kinds.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [kinds[i], kinds[j]] = [kinds[j], kinds[i]]; }
  const nFarms = 1 + Math.floor(rnd() * 3);
  type Item = { kind: HouseKind | 'farm' };
  const items: Item[] = kinds.map(k => ({ kind: k }));
  for (let f = 0; f < nFarms; f++) items.splice(Math.floor(rnd() * (items.length + 1)), 0, { kind: 'farm' });

  const rects: number[][] = [[cx - 5, cz - 5, cx + 5, cz + 5]];
  const free = (r: number[]) => rects.every(o => r[2] + 2 < o[0] || r[0] - 2 > o[2] || r[3] + 2 < o[1] || r[1] - 2 > o[3]);
  /** Try to put a w x d thing (door side toward the well) at this angle and distance. */
  const tryPlace = (ang: number, r0: number, w: number, d: number): { hx: number; hz: number; dir: number } | null => {
    for (let r = r0; r <= 32; r += 2) {
      const hx = Math.round(cx + Math.cos(ang) * r), hz = Math.round(cz + Math.sin(ang) * r);
      const dir = facing(cx - hx, cz - hz);
      const t = frame(hx, hz, dir, w, d);
      const rect = [t.minX, t.minZ, t.maxX, t.maxZ];
      if (!free(rect)) continue;
      // not into water or up a cliff
      let ok = true;
      for (const [x, z] of [[t.minX, t.minZ], [t.maxX, t.minZ], [t.minX, t.maxZ], [t.maxX, t.maxZ]]) { const h = gen.height(x, z); if (h < SEA - 1 || Math.abs(h - v.y) > 6) ok = false; }
      if (!ok) continue;
      rects.push(rect);
      return { hx, hz, dir };
    }
    return null;
  };

  // the fisher's hut goes by the water first
  if (v.water && waterR > 12) {
    for (const da of [0, 0.25, -0.25, 0.5, -0.5]) {
      const p = tryPlace(waterAng + da, Math.max(10, waterR - 5), 5, 5);
      if (p) { v.houses.push(makeHouse(gen, v, 'fishery', p.hx, p.hz, p.dir, rnd)); break; }
    }
  }
  const a0 = rnd() * Math.PI * 2;
  items.forEach((it, i) => {
    const ang = a0 + (i / items.length) * Math.PI * 2 + (rnd() - 0.5) * 0.3;
    if (it.kind === 'farm') {
      const p = tryPlace(ang, 12 + rnd() * 3, FARM_W, FARM_D);
      if (p) v.farms.push(makeFarm(gen, v, p.hx, p.hz, p.dir));
    } else {
      const [w, d] = SIZES[it.kind];
      const p = tryPlace(ang, 9 + Math.max(w, d) / 2 + rnd() * 3, w, d);
      if (p) v.houses.push(makeHouse(gen, v, it.kind, p.hx, p.hz, p.dir, rnd));
    }
  });
  if (v.houses.length < 3) return null;

  // who lives where: each house 1 or 2 folk; make sure every job is someone's
  const have = new Set<Job>();
  v.houses.forEach((h, i) => {
    const main: Job = h.kind === 'farmhouse' ? 'farmer' : h.kind === 'smithy' ? 'smith' : h.kind === 'library' ? 'librarian' : h.kind === 'hut' ? 'shepherd' : h.kind === 'fishery' ? 'fisher' : 'builder';
    h.jobs.push(main);
    if (rnd() < 0.45) h.jobs.push(h.kind === 'cottage' ? (['farmer', 'shepherd', 'builder'] as Job[])[Math.floor(rnd() * 3)] : main);
    for (const j of h.jobs) { have.add(j); v.folk.push({ job: j, house: i }); }
  });
  for (const j of JOBS) if (!have.has(j)) {
    const hi = v.houses.findIndex(h => h.kind === 'cottage' && h.jobs.length < 2) >= 0 ? v.houses.findIndex(h => h.kind === 'cottage' && h.jobs.length < 2) : v.houses.findIndex(h => h.jobs.length < 2);
    const k = hi >= 0 ? hi : 0;
    v.houses[k].jobs.push(j); v.folk.push({ job: j, house: k });
  }

  for (const p of [...v.houses, ...v.farms]) {
    v.minX = Math.min(v.minX, p.minX - 2); v.maxX = Math.max(v.maxX, p.maxX + 2);
    v.minZ = Math.min(v.minZ, p.minZ - 2); v.maxZ = Math.max(v.maxZ, p.maxZ + 2);
  }
  return v;
}

/** The DIR4 index closest to a direction. */
function facing(dx: number, dz: number): number {
  return Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 3 : 1) : (dz > 0 ? 0 : 2);
}
/** A w x d footprint centred near (hx, hz) whose front (v = 0) faces DIR4[dir]: local (u, v) to world. */
function frame(hx: number, hz: number, dir: number, w: number, d: number) {
  const [nx, nz] = DIR4[dir];
  const ix = -nx, iz = -nz, tx = nz !== 0 ? 1 : 0, tz = nx !== 0 ? 1 : 0;
  const ox = hx - tx * Math.floor((w - 1) / 2) - ix * Math.floor((d - 1) / 2);
  const oz = hz - tz * Math.floor((w - 1) / 2) - iz * Math.floor((d - 1) / 2);
  const at = (u: number, v: number): XZ => [ox + tx * u + ix * v, oz + tz * u + iz * v];
  const a = at(0, 0), b = at(w - 1, d - 1);
  return { at, nx, nz, minX: Math.min(a[0], b[0]), maxX: Math.max(a[0], b[0]), minZ: Math.min(a[1], b[1]), maxZ: Math.max(a[1], b[1]) };
}
/** The floor level for a footprint: the middle of the ground heights at its corners and centre. */
function floorOf(gen: Generator, minX: number, minZ: number, maxX: number, maxZ: number) {
  const hs = [[minX, minZ], [maxX, minZ], [minX, maxZ], [maxX, maxZ], [(minX + maxX) >> 1, (minZ + maxZ) >> 1]].map(([x, z]) => gen.height(x, z)).sort((a, b) => a - b);
  return Math.max(SEA + 1, hs[2]);
}

function makeHouse(gen: Generator, v: Village, kind: HouseKind, hx: number, hz: number, dir: number, rnd: () => number): House {
  const [w, d] = SIZES[kind];
  const f = frame(hx, hz, dir, w, d), mid = Math.floor(w / 2);
  const door = f.at(mid, 0), inside = f.at(mid, 1);
  const y = floorOf(gen, f.minX, f.minZ, f.maxX, f.maxZ);
  const h: House = {
    kind, w, d, dir, y, minX: f.minX, maxX: f.maxX, minZ: f.minZ, maxZ: f.maxZ,
    door, inside, porch: [door[0] + f.nx, door[1] + f.nz], bed: f.at(1, d - 2), work: null, face: null, furnace: null, jobs: [], solid: [],
  };
  void rnd; void v;
  // where the owner works inside (the others work outdoors)
  if (kind === 'smithy') { h.work = f.at(1, d - 3); h.face = f.at(1, d - 2); h.furnace = [h.face[0], y + 1, h.face[1]]; h.bed = f.at(w - 2, 1); }
  if (kind === 'library') { h.work = f.at(3, d - 3); h.face = f.at(3, d - 2); h.bed = f.at(1, 1); }
  return h;
}
function makeFarm(gen: Generator, v: Village, hx: number, hz: number, dir: number): Farm {
  void v;
  const f = frame(hx, hz, dir, FARM_W, FARM_D);
  const gate = f.at(4, 0);
  const crops: XZ[] = [];
  // a water channel across the middle row, with dry ends to walk round it
  for (let u = 1; u < FARM_W - 1; u++) for (let vv = 1; vv < FARM_D - 1; vv++) if (vv !== 3 || u === 1 || u === FARM_W - 2) crops.push(f.at(u, vv));
  return {
    dir, y: floorOf(gen, f.minX, f.minZ, f.maxX, f.maxZ), minX: f.minX, maxX: f.maxX, minZ: f.minZ, maxZ: f.maxZ,
    door: gate, inside: f.at(4, 1), porch: [gate[0] + f.nx, gate[1] + f.nz], crops,
  };
}

// ---------------------------------------------------------------- building
interface Mats { wall: number; corner: number; base: number; floor: number; steps: number; roof: number; top: number; ground: number; fill: number; path: number[]; found: number }
function matsFor(v: Village, r: number): Mats {
  if (v.desert) return { wall: B.sandstone, corner: B.sandstone, base: B.sandstone, floor: B.sandstone, steps: B.sandstone_steps, roof: B.sandstone, top: B.sandstone, ground: B.sand, fill: B.sand, path: [B.sandstone, B.gravel], found: B.sandstone };
  const woods = [[B.oak_planks, B.oak_log, B.oak_steps], [B.birch_planks, B.birch_log, B.birch_steps], [B.pine_planks, B.pine_log, B.pine_steps]];
  const [planks, log, steps] = woods[Math.floor(r * 3)];
  return { wall: planks, corner: log, base: B.cobble, floor: planks, steps, roof: planks, top: planks === B.oak_planks ? B.plank_slab : planks, ground: B.grass, fill: B.dirt, path: [B.gravel, B.dirt, B.gravel], found: B.cobble };
}

/** Every block of a village, sorted into chunks (done once, the first time one of its chunks is made). */
function build(gen: Generator, v: Village) {
  const cells = new Map<number, number>();
  const bx = v.minX - 4, bz = v.minZ - 4, SPAN = 256;
  const key = (x: number, y: number, z: number) => ((x - bx) * SPAN + (z - bz)) * H + y;
  const set = (x: number, y: number, z: number, id: number, meta = 0) => { if (y >= 0 && y < H && id !== undefined) cells.set(key(x, y, z), id | (meta << 8)); };
  const s = v.seed;
  const mat0 = matsFor(v, 0);

  // a column's ground brought to height y (filled or cut), clear above it
  const level = (x: number, z: number, y: number, top: number, fill: number, clear: number) => {
    const g = gen.height(x, z);
    for (let k = Math.min(g + 1, y); k < y; k++) set(x, k, z, fill);
    set(x, y, z, top);
    for (let k = y + 1; k <= Math.max(g + 1, y + clear); k++) set(x, k, z, 0);
  };

  // ---- paths from every door and gate to the well, and a little plaza round it
  const paths = new Set<string>();
  const pathAt = (x: number, z: number) => {
    paths.add(`${x},${z}`);
    const g = gen.height(x, z);
    if (g <= SEA) return;
    set(x, g, z, mat0.path[Math.floor(hash3(x, 5, z, s) * mat0.path.length)]);
    set(x, g + 1, z, 0); set(x, g + 2, z, 0);
  };
  for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) if (dx * dx + dz * dz <= 11) pathAt(v.x + dx, v.z + dz);
  const places: Place[] = [...v.houses, ...v.farms];
  const lamps: XZ[] = [];
  for (const p of places) {
    const [px, pz] = p.porch;
    const len = Math.hypot(v.x - px, v.z - pz), sx = (v.x - px) / len, sz = (v.z - pz) / len;
    for (let t = 0; t <= len - 2.5; t += 0.5) {
      const x = Math.round(px + sx * t), z = Math.round(pz + sz * t);
      pathAt(x, z);
      if (hash3(x, 6, z, s) < 0.4) pathAt(x + Math.round(-sz), z + Math.round(sx)); // a wobbly edge
    }
    if (len > 9 && hash3(px, 7, pz, s) < 0.75) {
      const t = len * 0.45, side = hash3(px, 8, pz, s) < 0.5 ? 3 : -3;
      lamps.push([Math.round(px + sx * t - sz * side), Math.round(pz + sz * t + sx * side)]);
    }
  }

  // ---- houses
  v.houses.forEach((h, hi) => {
    const m = matsFor(v, hash3(h.minX, 9, h.minZ, s));
    const y = h.y;
    // ground round it (a ring one wide), cut or filled to the floor
    for (let x = h.minX - 1; x <= h.maxX + 1; x++) for (let z = h.minZ - 1; z <= h.maxZ + 1; z++) {
      if (x >= h.minX && x <= h.maxX && z >= h.minZ && z <= h.maxZ) continue;
      level(x, z, y, m.ground, m.fill, 3);
    }
    // foundation, floor and clear insides
    for (let x = h.minX; x <= h.maxX; x++) for (let z = h.minZ; z <= h.maxZ; z++) {
      const g = gen.height(x, z);
      for (let k = Math.min(g + 1, y - 1); k < y; k++) set(x, k, z, m.found);
      set(x, y, z, h.kind === 'smithy' ? B.cobble : m.floor);
      for (let k = y + 1; k <= Math.max(g + 2, y + 9); k++) set(x, k, z, 0);
    }
    const solid: number[] = [];
    const put = (x: number, yy: number, z: number, id: number, meta = 0) => { set(x, yy, z, id, meta); solid.push(x, yy, z, id, meta); };
    // walls with windows, corner posts and a cobble (or sandstone) footing
    const local = houseFrame(h);
    for (let u = 0; u < h.w; u++) for (let vv = 0; vv < h.d; vv++) {
      const edgeU = u === 0 || u === h.w - 1, edgeV = vv === 0 || vv === h.d - 1;
      if (!edgeU && !edgeV) continue;
      const [x, z] = local(u, vv);
      const corner = edgeU && edgeV;
      for (let k = 1; k <= 3; k++) {
        let id = corner ? m.corner : k === 1 ? m.base : m.wall;
        const isDoor = vv === 0 && u === Math.floor(h.w / 2) && k <= 2;
        if (isDoor) continue;
        const along = edgeV && !edgeU ? u : vv, span = edgeV && !edgeU ? h.w : h.d;
        if (!corner && k === 2 && along > 0 && along < span - 1 && (span <= 5 ? along === Math.floor(span / 2) : along % 2 === 1) && !(vv === 0 && Math.abs(u - Math.floor(h.w / 2)) <= 1)) id = B.window_pane;
        put(x, y + k, z, id);
      }
    }
    // the door, open (villagers come and go); meta: facing out, bit 4 open, bit 8 top half
    const dm = h.dir | 4;
    set(h.door[0], y + 1, h.door[1], B.door, dm); set(h.door[0], y + 2, h.door[1], B.door, dm | 8);
    // the roof
    roof(h, m, put);
    // a lamp inside, hanging from the ceiling
    const c = local(Math.floor(h.w / 2), Math.floor(h.d / 2));
    set(c[0], y + 3, c[1], B.hanging_lamp, 1);
    // inside, by kind
    furnish(v, h, hi, local, m, set);
    // a flower bed in front (and on the sides) on grass
    if (!v.desert) for (let u = 0; u < h.w; u++) {
      if (Math.abs(u - Math.floor(h.w / 2)) <= 1) continue;
      const [x, z] = local(u, -1);
      if (hash3(x, 10, z, s) < 0.7) set(x, y + 1, z, [B.red_flower, B.yellow_flower, B.blue_flower, B.pink_tulip, B.orange_tulip, B.daisy][Math.floor(hash3(x, 11, z, s) * 6)]);
    } else if (hash3(h.minX, 12, h.minZ, s) < 0.6) { const [x, z] = local(0, -1); set(x, y + 1, z, B.dead_bush); }
    // the porch: path up to the door
    set(h.porch[0], y, h.porch[1], mat0.path[0]);
    h.solid = solid;
  });

  // ---- farms: fenced farmland with a water channel and wheat at every stage
  for (const f of v.farms) {
    const y = f.y;
    for (let x = f.minX - 1; x <= f.maxX + 1; x++) for (let z = f.minZ - 1; z <= f.maxZ + 1; z++) {
      const inner = x > f.minX && x < f.maxX && z > f.minZ && z < f.maxZ;
      const edge = !inner && x >= f.minX && x <= f.maxX && z >= f.minZ && z <= f.maxZ;
      const g = gen.height(x, z);
      for (let k = Math.min(g + 1, y); k < y; k++) set(x, k, z, mat0.fill);
      for (let k = y + 1; k <= Math.max(g + 1, y + 4); k++) set(x, k, z, 0);
      set(x, y, z, inner ? B.farmland : v.desert ? B.sand : B.grass);
      if (edge && !(x === f.door[0] && z === f.door[1])) set(x, y + 1, z, B.fence);
    }
    for (const [x, z] of f.crops) set(x, y + 1, z, B.wheat, Math.min(3, Math.floor(hash3(x, 13, z, s) * 5)));
    // the water channel down the middle (the crop cells skip it)
    const crop = new Set(f.crops.map(c => `${c[0]},${c[1]}`));
    for (let x = f.minX + 1; x < f.maxX; x++) for (let z = f.minZ + 1; z < f.maxZ; z++) if (!crop.has(`${x},${z}`)) { set(x, y, z, B.water); set(x, y - 1, z, B.dirt); }
    set(f.porch[0], gen.height(f.porch[0], f.porch[1]), f.porch[1], mat0.path[0]);
  }

  // ---- the well in the middle
  {
    const y = v.y, x0 = v.x, z0 = v.z;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const x = x0 + dx, z = z0 + dz, rim = dx || dz;
      for (let k = y - 4; k <= y; k++) set(x, k, z, rim ? mat0.found : k === y - 4 ? mat0.found : B.water);
      if (rim) set(x, y + 1, z, v.desert ? B.sandstone : B.cobble); else set(x, y + 1, z, 0);
      for (let k = y + 2; k <= y + 3; k++) set(x, k, z, dx && dz ? (v.desert ? B.sandstone : B.fence) : 0);
      set(x, y + 4, z, v.desert ? B.sandstone : B.cobble_slab);
    }
    set(x0, y + 3, z0, B.hanging_lamp, 1);
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) if (Math.abs(dx) === 2 || Math.abs(dz) === 2) { set(x0 + dx, y, z0 + dz, mat0.path[0]); for (let k = y + 1; k <= y + 4; k++) set(x0 + dx, k, z0 + dz, 0); }
  }

  // ---- lamp posts by the paths
  for (const [x, z] of lamps) {
    if (places.some(p => x >= p.minX - 1 && x <= p.maxX + 1 && z >= p.minZ - 1 && z <= p.maxZ + 1)) continue;
    if ([[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => paths.has(`${x + dx},${z + dz}`))) continue; // never in the way
    const g = gen.height(x, z);
    if (g <= SEA) continue;
    if (v.desert) { set(x, g + 1, z, B.sandstone); set(x, g + 2, z, B.sandstone); set(x, g + 3, z, B.torch); }
    else { set(x, g + 1, z, B.fence); set(x, g + 2, z, B.fence); set(x, g + 3, z, B.hanging_lamp, 0); }
  }

  // ---- sort into chunks
  const out = new Map<string, number[]>();
  for (const [k, val] of cells) {
    const y = k % H, xz = Math.floor(k / H), z = (xz % SPAN) + bz, x = Math.floor(xz / SPAN) + bx;
    const ccx = Math.floor(x / CS), ccz = Math.floor(z / CS), ck = `${ccx},${ccz}`;
    let a = out.get(ck);
    if (!a) { a = []; out.set(ck, a); }
    a.push(x - ccx * CS, y, z - ccz * CS, val & 255, val >> 8);
  }
  v.cells = out;
}

/** Local (u, v) -> world for a house: u along the front wall, v from the front (0) to the back. */
export function houseFrame(h: House): (u: number, v: number) => XZ {
  const [nx, nz] = DIR4[h.dir];
  const ix = -nx, iz = -nz, tx = nz !== 0 ? 1 : 0, tz = nx !== 0 ? 1 : 0;
  // the door is at u = w/2 on the front wall
  const mid = Math.floor(h.w / 2), ox = h.door[0] - tx * mid, oz = h.door[1] - tz * mid;
  return (u: number, v: number): XZ => [ox + tx * u + ix * v, oz + tz * u + iz * v];
}

/** A hipped roof of steps (low sides outward) for wooden houses; a flat one with a step rim in the desert. */
function roof(h: House, m: Mats, put: (x: number, y: number, z: number, id: number, meta?: number) => void) {
  let x0 = h.minX - 1, x1 = h.maxX + 1, z0 = h.minZ - 1, z1 = h.maxZ + 1, y = h.y + 4;
  const ring = (x: number, z: number) => (x === x0 ? 1 : x === x1 ? 3 : z === z0 ? 2 : 0);
  if (m.steps === B.sandstone_steps) {
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
      const edge = x === x0 || x === x1 || z === z0 || z === z1;
      put(x, y, z, edge ? m.steps : m.roof, edge ? ring(x, z) : 0);
    }
    return;
  }
  while (x1 - x0 >= 0 && z1 - z0 >= 0) {
    if (x1 - x0 <= 1 || z1 - z0 <= 1) {
      for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) put(x, y, z, m.top);
      break;
    }
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
      const edge = x === x0 || x === x1 || z === z0 || z === z1;
      put(x, y, z, edge ? m.steps : m.roof, edge ? ring(x, z) : 0);
    }
    x0++; x1--; z0++; z1--; y++;
  }
}

/** Beds, chests, workbenches and the things that say who lives there. */
function furnish(v: Village, h: House, hi: number, at: (u: number, v: number) => XZ, m: Mats, set: (x: number, y: number, z: number, id: number, meta?: number) => void) {
  const y = h.y + 1, w = h.w, d = h.d, s = v.seed, out = h.dir;
  const put = (u: number, vv: number, id: number, meta = 0, k = 0) => { const [x, z] = at(u, vv); set(x, y + k, z, id, meta); };
  const chest = (u: number, vv: number) => { const [x, z] = at(u, vv); set(x, y, z, B.chest, out); v.chests.set(`${x},${y},${z}`, h.kind); };
  // everyone's bed (at h.bed)
  set(h.bed[0], y, h.bed[1], B.bed, out);
  const r = hash3(h.minX, 20 + hi, h.minZ, s);
  switch (h.kind) {
    case 'cottage':
      if (r < 0.65) chest(w - 2, d - 2);
      put(w - 2, 1, B.planter, 1 + Math.floor(r * 6));
      break;
    case 'farmhouse':
      chest(2, d - 2);
      put(w - 2, d - 2, B.hay); put(w - 2, d - 3, B.hay); put(w - 3, d - 2, B.workbench);
      put(w - 2, d - 2, B.hay, 0, 1);
      break;
    case 'smithy':
      // two furnaces at the back, an anvil-like workbench on an iron block, tools on the wall
      put(1, d - 2, B.furnace, out); put(2, d - 2, B.furnace, out);
      put(w - 2, d - 2, B.iron_block); put(w - 3, d - 2, B.workbench);
      chest(w - 2, d - 3);
      break;
    case 'library':
      for (let u = 1; u < w - 1; u++) { put(u, d - 2, B.bookshelf); put(u, d - 2, B.bookshelf, 0, 1); }
      for (let vv = 2; vv < d - 2; vv++) { put(1, vv, B.bookshelf); put(w - 2, vv, B.bookshelf); }
      put(4, 2, B.workbench);
      if (r < 0.6) chest(w - 2, 1);
      break;
    case 'hut':
      put(w - 2, d - 2, B.hay); put(w - 2, d - 3, B.hay);
      put(1, 1, [B.wool_white, B.wool_yellow, B.wool_pink, B.wool_lime][Math.floor(r * 4)]);
      break;
    case 'fishery':
      chest(w - 2, d - 2);
      put(w - 2, 1, B.planter, 0);
      break;
  }
  void m;
}

/** Called for every new overworld chunk: build the part of any village that falls inside it. */
export function villageChunk(gen: Generator, cx: number, cz: number, blocks: Uint8Array, meta: Uint8Array) {
  if (gen.flat) return;
  const x0 = cx * CS, z0 = cz * CS;
  const v = regionVillage(gen, Math.floor(x0 / REGION), Math.floor(z0 / REGION));
  if (!v || x0 + CS < v.minX - 4 || x0 > v.maxX + 4 || z0 + CS < v.minZ - 4 || z0 > v.maxZ + 4) return;
  if (!v.cells) build(gen, v);
  // fill cave holes just under the village's ground, so nobody falls through a path into a cave
  for (let z = Math.max(z0, v.minZ); z <= Math.min(z0 + CS - 1, v.maxZ); z++) for (let x = Math.max(x0, v.minX); x <= Math.min(x0 + CS - 1, v.maxX); x++) {
    const g = gen.height(x, z);
    if (g <= SEA) continue;
    for (let y = g - 5; y <= g; y++) { const j = (y * CS + (z - z0)) * CS + (x - x0); if (blocks[j] === 0) blocks[j] = y === g ? (v.desert ? B.sand : B.grass) : y > g - 3 ? (v.desert ? B.sand : B.dirt) : B.stone; }
  }
  const a = v.cells!.get(`${cx},${cz}`);
  if (!a) return;
  for (let i = 0; i < a.length; i += 5) {
    const j = (a[i + 1] * CS + a[i + 2]) * CS + a[i];
    blocks[j] = a[i + 3]; meta[j] = a[i + 4];
  }
}
/** Trees don't grow in villages (gen.ts asks before planting one). */
export function villageNoTree(gen: Generator, x: number, z: number) {
  return !gen.flat && !!villageAt(gen, x, z, 3);
}

// ---------------------------------------------------------------- chests
const LOOT: Record<HouseKind, [string, number, number, number][]> = {
  // [item, chance, min, max]
  farmhouse: [['bread', 0.9, 1, 4], ['seeds', 0.9, 3, 8], ['wheat_item', 0.7, 2, 6], ['apple', 0.6, 1, 3], ['pumpkin', 0.25, 1, 1], ['stone_hoe', 0.3, 1, 1], ['melon_slice', 0.4, 2, 4]],
  smithy: [['iron_bar', 0.9, 1, 4], ['coal', 0.85, 2, 6], ['bread', 0.5, 1, 2], ['iron_pickaxe', 0.2, 1, 1], ['stone_pickaxe', 0.3, 1, 1], ['iron_sword', 0.15, 1, 1], ['iron_helmet', 0.12, 1, 1], ['iron_ore', 0.4, 1, 3]],
  library: [['paper', 0.9, 2, 6], ['book', 0.8, 1, 3], ['apple', 0.4, 1, 2], ['feather', 0.5, 1, 3], ['torch', 0.4, 2, 5]],
  cottage: [['bread', 0.7, 1, 3], ['apple', 0.6, 1, 3], ['seeds', 0.5, 2, 5], ['torch', 0.5, 2, 6], ['stick', 0.4, 2, 6], ['wool_white', 0.3, 1, 3], ['stone_axe', 0.15, 1, 1], ['cookie', 0.3, 2, 4]],
  hut: [['wool_white', 0.9, 2, 4], ['wheat_item', 0.6, 2, 5], ['string', 0.5, 1, 3], ['bread', 0.4, 1, 2]],
  fishery: [['cooked_meat', 0.7, 1, 3], ['string', 0.7, 2, 4], ['bucket', 0.25, 1, 1], ['bread', 0.5, 1, 2], ['lily', 0.4, 1, 3]],
};
/** What's in a village chest nobody has opened yet (always the same for a given world and chest), or null
 *  if there's no village chest here. Nothing is stored until someone opens it. */
export function villageChest(gen: Generator, x: number, y: number, z: number): Slot[] | null {
  if (gen.flat) return null;
  const v = villageAt(gen, x, z);
  const kind = v?.chests.get(`${x},${y},${z}`);
  if (!v || !kind) return null;
  const r = rng(Math.floor(hash3(x, y, z, v.seed) * 0x7fffffff));
  const items: Slot[] = new Array(27).fill(null);
  for (const [key, chance, lo, hi] of LOOT[kind]) {
    const id = I[key];
    if (id === undefined || r() > chance) continue;
    const n = lo + Math.floor(r() * (hi - lo + 1));
    let at = Math.floor(r() * 27);
    while (items[at]) at = (at + 1) % 27;
    items[at] = { id, n, ...(key.includes('_') && /pickaxe|axe|sword|hoe|shovel|helmet/.test(key) ? { d: 0 } : {}) };
  }
  return items;
}
