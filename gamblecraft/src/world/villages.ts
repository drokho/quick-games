// Settlements: villages (a hamlet of houses round a well, a Mansion among them) and cities (walled,
// with a street grid, a plaza and a fountain, tall buildings). The world is cut into 288-block
// regions, and each has at most one settlement, planned from the seed (so it's the same for
// everyone). One region in five is a city region, set out so no two touch: (rx + 2 rz) mod 5 picks
// them. Each chunk builds only the part of a plan inside it (vbuild.ts), so no chunk needs another.
//
// Every overworld biome has its own building style (vcommon.ts). Villagers (villagers.ts) live in the
// houses; a city has 50 or more of them, but only the ones near a player are brought out.

import { B, torchMetaFor } from '../blocks';
import { hash3, rng } from '../noise';
import type { Generator } from './gen';
import { CS, H, SEA } from './gen';
import { structuresNear } from './structures';
import {
  Bridge, Farm, FARM_D, FARM_W, Folk, House, HouseKind, Job, JOBS, Mats, Place, SIZES, Style, Village, XZ,
  facing, floorOf, frame, houseFrame, styleFor, styleMats, topOf,
} from './vcommon';
import { planCity } from './city';
import { drawSettlement } from './vbuild';
import { addHairdresser } from './salon';
import { drawFloatingVillage, planFloating } from './floatvillage';

export type { Bridge, Farm, House, HouseKind, Job, Place, Rung, Style, TreeHouse, Village, XZ } from './vcommon';
export { JOBS, houseFrame } from './vcommon';

export const REGION = 288;
/** Save keys of the settlements (villagers.ts): the "s" sets them apart from the first villages' keys. */
export const settleKey = (rx: number, rz: number) => `s${rx},${rz}`;

/** Is this a city region? One in five, never side by side or corner to corner. */
export function isCityRegion(seed: number, rx: number, rz: number) {
  const k = Math.floor(hash3(5, 77, 9, seed) * 5);
  return (((rx + 2 * rz) % 5) + 5) % 5 === k;
}

// ---------------------------------------------------------------- planning
const plans = new WeakMap<Generator, Map<string, Village | null>>();

/** The settlement planned for a region (or null), cached per generator. */
export function regionVillage(gen: Generator, rx: number, rz: number): Village | null {
  let m = plans.get(gen);
  if (!m) { m = new Map(); plans.set(gen, m); }
  const key = `${rx},${rz}`;
  const got = m.get(key);
  if (got !== undefined) return got;
  const v = gen.flat ? null : isCityRegion(gen.seed, rx, rz) ? planCity(gen, rx, rz) : plan(gen, rx, rz);
  m.set(key, v);
  if (m.size > 400) m.delete(m.keys().next().value as string);
  return v;
}
/** The settlement whose area holds this column, if any. (Settlements stay inside their own region.) */
export function villageAt(gen: Generator, x: number, z: number, pad = 0): Village | null {
  const v = regionVillage(gen, Math.floor(x / REGION), Math.floor(z / REGION));
  return v && x >= v.minX - pad && x <= v.maxX + pad && z >= v.minZ - pad && z <= v.maxZ + pad ? v : null;
}

function plan(gen: Generator, rx: number, rz: number): Village | null {
  const fl = planFloating(gen, rx, rz); // an abyss region: a floating village, or none (floatvillage.ts)
  if (fl !== undefined) return fl;
  const M = 58; // a village reaches at most ~46 from its centre: keep it well inside the region
  for (let k = 0; k < 24; k++) {
    const cx = rx * REGION + M + Math.floor(hash3(rx, 901 + k * 7, rz, gen.seed) * (REGION - 2 * M));
    const cz = rz * REGION + M + Math.floor(hash3(rx, 902 + k * 7, rz, gen.seed) * (REGION - 2 * M));
    const bio = gen.biome(cx, cz) as string;
    const style = styleFor(bio, hash3(rx, 905, rz, gen.seed));
    const mats = styleMats(style, 0);
    if (!suits(gen, cx, cz, mats)) continue;
    if (nearCity(gen, rx, rz, cx, cz)) continue;
    const v = planAt(gen, rx, rz, cx, cz, bio, style);
    if (!v) continue;
    // inside its region, and clear of the generated structures (pyramids, ruins, mineshafts, ruined portals)
    const x0 = rx * REGION, z0 = rz * REGION;
    if (v.minX < x0 + 8 || v.maxX > x0 + REGION - 9 || v.minZ < z0 + 8 || v.maxZ > z0 + REGION - 9) continue;
    if (structuresNear(gen, gen.seed, 0, v.minX - 6, v.minZ - 6, v.maxX + 6, v.maxZ + 6).length) continue;
    return v;
  }
  return null;
}
/** Villages keep well away from the cities in the regions round them (cities don't look at villages). */
function nearCity(gen: Generator, rx: number, rz: number, x: number, z: number) {
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    if (!isCityRegion(gen.seed, rx + dx, rz + dz)) continue;
    const c = regionVillage(gen, rx + dx, rz + dz);
    if (c && Math.hypot(c.x - x, c.z - z) < 150) return true;
  }
  return false;
}
function suits(gen: Generator, cx: number, cz: number, m: Mats) {
  const c = gen.height(cx, cz);
  if (c < SEA || c > H - 26) return false;
  // even enough (each style says how much), and mostly dry (stilt villages may stand in water)
  let lo = 999, hi = -999, wet = 0;
  for (let dz = -24; dz <= 24; dz += 6) for (let dx = -24; dx <= 24; dx += 6) {
    const h = gen.height(cx + dx, cz + dz);
    if (h <= SEA) { if (++wet > m.wet) return false; continue; }
    lo = Math.min(lo, h); hi = Math.max(hi, h);
    if (hi - lo > m.slope + 1) return false;
  }
  return true;
}

function planAt(gen: Generator, rx: number, rz: number, cx: number, cz: number, bio: string, style: Style): Village | null {
  const s = gen.seed;
  const rnd = rng(Math.floor(hash3(rx, 903, rz, s) * 0x7fffffff));
  const m = styleMats(style, 0);
  const v: Village = {
    key: settleKey(rx, rz), x: cx, z: cz, y: Math.max(SEA + 1, gen.height(cx, cz)), desert: style === 'desert', bio, style, city: false, name: '',
    seed: Math.floor(hash3(rx, 904, rz, s) * 0x7fffffff),
    houses: [], farms: [], water: null, folk: [], minX: cx - 7, maxX: cx + 7, minZ: cz - 7, maxZ: cz + 7,
    ringR: style === 'cherry' || style === 'mesa' || style === 'swamp' ? 4.6 : 3.6, paths: [], lamps: [], grid: null,
  };

  // open water nearby? (the fisher's spot)
  let waterAng = 0, waterR = 99;
  for (let a = 0; a < 16; a++) {
    const ang = (a / 16) * Math.PI * 2, ca = Math.cos(ang), sa = Math.sin(ang);
    for (let r = 12; r <= 34 && r < waterR; r += 2) {
      const x = Math.round(cx + ca * r), z = Math.round(cz + sa * r);
      if (gen.height(x, z) >= SEA - 1) continue;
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

  // which houses: a Mansion, the workshops, and cottages
  const kinds: HouseKind[] = ['farmhouse', 'smithy', 'library', 'hut'];
  const n = 5 + Math.floor(rnd() * 4);
  while (kinds.length < n) kinds.push('cottage');
  for (let i = kinds.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [kinds[i], kinds[j]] = [kinds[j], kinds[i]]; }
  const nFarms = 1 + Math.floor(rnd() * 3);
  type Item = { kind: HouseKind | 'farm' };
  const items: Item[] = kinds.map(k => ({ kind: k }));
  for (let f = 0; f < nFarms; f++) items.splice(Math.floor(rnd() * (items.length + 1)), 0, { kind: 'farm' });

  const rects: number[][] = [[cx - 6, cz - 6, cx + 6, cz + 6]];
  const free = (r: number[], gap: number) => rects.every(o => r[2] + gap < o[0] || r[0] - gap > o[2] || r[3] + gap < o[1] || r[1] - gap > o[3]);
  const tree = !!m.tree;
  // tree houses: every deck at one height (so the bridges are level), 5-13 over the ground under it
  const lift = tree ? 0 : m.lift, gap = 2 + (m.garden ? 2 : 0), Y = v.y + m.lift, slope = tree ? 4 : m.slope;
  /** Try to put a w x d thing (door side toward the centre) at this angle and distance; front = cells kept clear before it
   *  (tree houses: the deck, ladder and porch; their trunk behind and the deck's wings to the sides are kept clear too). */
  const tryPlace = (ang: number, r0: number, w: number, d: number, front: number, wetOk: boolean, house = false): { hx: number; hz: number; dir: number } | null => {
    const side = tree && house ? 2 : 0, back = tree && house ? 2 : 0;
    if (tree && house) front = 5;
    for (let r = r0; r <= 34; r += 2) {
      const hx = Math.round(cx + Math.cos(ang) * r), hz = Math.round(cz + Math.sin(ang) * r);
      const dir = facing(cx - hx, cz - hz);
      const t = frame(hx, hz, dir, w, d);
      const f0 = t.at(-side, -front), f1 = t.at(w - 1 + side, d - 1 + back);
      const rect = [Math.min(t.minX, f0[0], f1[0]), Math.min(t.minZ, f0[1], f1[1]), Math.max(t.maxX, f0[0], f1[0]), Math.max(t.maxZ, f0[1], f1[1])];
      if (!free(rect, gap)) continue;
      // not into deep water or up a cliff
      let ok = true;
      for (const [x, z] of [[t.minX, t.minZ], [t.maxX, t.minZ], [t.minX, t.maxZ], [t.maxX, t.maxZ], [hx, hz], ...(tree && house ? [f0, f1] : [])]) {
        const h = gen.height(x, z);
        if ((!wetOk && h < SEA) || h < SEA - 4 || Math.abs(h - v.y) > slope) ok = false;
      }
      if (!ok) continue;
      rects.push(rect);
      return { hx, hz, dir };
    }
    return null;
  };

  const a0 = rnd() * Math.PI * 2;
  // the Mansion first, with its front garden
  {
    const [w, d] = SIZES.mansion;
    for (const da of [0, 0.6, -0.6, 1.2, -1.2, 2, -2, Math.PI]) {
      const p = tryPlace(a0 + da, 13, w, d, 4 + lift, lift > 0 || tree, true);
      if (p) { v.houses.push(tree ? treeify(gen, makeHouse(gen, v, 'mansion', p.hx, p.hz, p.dir, m, Y)) : makeHouse(gen, v, 'mansion', p.hx, p.hz, p.dir, m)); break; }
    }
    if (!v.houses.length) return null;
  }
  // the fisher's hut goes by the water
  if (v.water && waterR > 12) {
    for (const da of [0, 0.25, -0.25, 0.5, -0.5]) {
      const p = tryPlace(waterAng + da, Math.max(10, waterR - 5), 5, 5, lift + 1, true, true);
      if (p) { v.houses.push(tree ? treeify(gen, makeHouse(gen, v, 'fishery', p.hx, p.hz, p.dir, m, Y)) : makeHouse(gen, v, 'fishery', p.hx, p.hz, p.dir, m)); break; }
    }
  }
  items.forEach((it, i) => {
    const ang = a0 + Math.PI / Math.max(3, items.length) + (i / items.length) * Math.PI * 2 + (rnd() - 0.5) * 0.3;
    if (it.kind === 'farm') {
      const p = tryPlace(ang, 12 + rnd() * 3, FARM_W, FARM_D, 1, false);
      if (p) v.farms.push(makeFarm(gen, v, p.hx, p.hz, p.dir));
    } else {
      const [w, d] = SIZES[it.kind];
      const p = tryPlace(ang, 9 + Math.max(w, d) / 2 + rnd() * 3 + (tree ? 2 : 0), w, d, lift + 1, lift > 0 || tree, true);
      if (p) v.houses.push(tree ? treeify(gen, makeHouse(gen, v, it.kind, p.hx, p.hz, p.dir, m, Y)) : makeHouse(gen, v, it.kind, p.hx, p.hz, p.dir, m));
    }
  });
  if (v.houses.length < 4) return null;

  // who lives where: each house 1 or 2 folk, the Mansion 3 or 4; every job is someone's
  const have = new Set<Job>();
  const add = (job: Job, hi: number) => { const h = v.houses[hi]; h.jobs.push(job); have.add(job); v.folk.push(folkFor(v, job, hi, h.jobs.length - 1)); };
  v.houses.forEach((h, i) => {
    const main = mainJob(h.kind) ?? (['farmer', 'shepherd', 'builder'] as Job[])[Math.floor(rnd() * 3)];
    add(main, i);
    if (h.kind === 'mansion') { add(JOBS[Math.floor(rnd() * 6)], i); add(JOBS[Math.floor(rnd() * 6)], i); if (rnd() < 0.5) add(JOBS[Math.floor(rnd() * 6)], i); }
    else if (rnd() < 0.45) add(h.kind === 'cottage' ? (['farmer', 'shepherd', 'builder'] as Job[])[Math.floor(rnd() * 3)] : main, i);
  });
  for (const j of JOBS) if (!have.has(j)) {
    let k = v.houses.findIndex(h => h.kind === 'cottage' && h.jobs.length < 2);
    if (k < 0) k = v.houses.findIndex(h => h.jobs.length < h.rests.length);
    add(j, k >= 0 ? k : 0);
  }
  addHairdresser(v);

  for (const p of [...v.houses, ...v.farms]) grow(v, p, p === v.houses[0] ? 6 : 3 + (m.garden ? 2 : 0));
  if (tree) {
    for (const h of v.houses) if (h.tree) { const [a, b2, c2, d2] = h.tree.box; v.minX = Math.min(v.minX, a - 1); v.minZ = Math.min(v.minZ, b2 - 1); v.maxX = Math.max(v.maxX, c2 + 1); v.maxZ = Math.max(v.maxZ, d2 + 1); }
    bridges(gen, v, Y);
  }
  routes(gen, v);
  return v;
}

export function mainJob(kind: HouseKind): Job | null {
  return kind === 'farmhouse' ? 'farmer' : kind === 'smithy' ? 'smith' : kind === 'library' || kind === 'libtower' ? 'librarian' : kind === 'hut' ? 'shepherd' : kind === 'fishery' ? 'fisher' : null;
}
/** One of the folk: their spot at home and their looks (half are women and girls), from the seed and their home. */
export function folkFor(v: Village, job: Job, house: number, n: number): Folk {
  const h = v.houses[house];
  const rest = h.rests[n % h.rests.length];
  const look = Math.floor(hash3(house * 7 + n, v.folk.length, 3, v.seed) * 0x10000) & 0xffff;
  return { job, house, rest: [rest[0], rest[1], rest[2]], look };
}
/** Widen a settlement's bounds to take in a place (with room round it for roofs and gardens). */
export function grow(v: Village, p: Place, pad: number) {
  v.minX = Math.min(v.minX, p.minX - pad); v.maxX = Math.max(v.maxX, p.maxX + pad);
  v.minZ = Math.min(v.minZ, p.minZ - pad); v.maxZ = Math.max(v.maxZ, p.maxZ + pad);
  for (const c of [p.porch, ...(p.stoop ?? [])]) {
    v.minX = Math.min(v.minX, c[0] - 2); v.maxX = Math.max(v.maxX, c[0] + 2);
    v.minZ = Math.min(v.minZ, c[1] - 2); v.maxZ = Math.max(v.maxZ, c[1] + 2);
  }
}

/** Paths from every porch to the centre, and lamp posts beside the longer ones. */
function routes(gen: Generator, v: Village) {
  const places: Place[] = [...v.houses, ...v.farms];
  for (const p of places) {
    const [px, pz] = p.porch;
    v.paths.push({ x0: px, z0: pz, x1: v.x, z1: v.z });
    const len = Math.hypot(v.x - px, v.z - pz);
    if (len > 9 && hash3(px, 7, pz, v.seed) < 0.8) {
      const sx = (v.x - px) / len, sz = (v.z - pz) / len, t = len * 0.45, side = hash3(px, 8, pz, v.seed) < 0.5 ? 2.6 : -2.6;
      const lx = Math.round(px + sx * t - sz * side), lz = Math.round(pz + sz * t + sx * side);
      if (places.some(q => lx >= q.minX - 2 && lx <= q.maxX + 2 && lz >= q.minZ - 2 && lz <= q.maxZ + 2)) continue;
      if (gen.height(lx, lz) <= SEA) continue;
      v.lamps.push([lx, lz]);
    }
  }
  // not on (or right beside) any path
  v.lamps = v.lamps.filter(([x, z]) => v.paths.every(s => segDist(s, x, z) > 1.8));
  void B;
}
export function segDist(s: { x0: number; z0: number; x1: number; z1: number }, x: number, z: number) {
  const ex = s.x1 - s.x0, ez = s.z1 - s.z0, l2 = ex * ex + ez * ez || 1;
  const t = Math.max(0, Math.min(1, ((x - s.x0) * ex + (z - s.z0) * ez) / l2));
  return Math.hypot(s.x0 + ex * t - x, s.z0 + ez * t - z);
}

/** A house of the village's style. Stilt houses get a landing and stairs down from the door (the stoop). */
export function makeHouse(gen: Generator, v: Village, kind: HouseKind, hx: number, hz: number, dir: number, m: Mats, yAt?: number, garden = 4): House {
  const [w, d] = SIZES[kind];
  const f = frame(hx, hz, dir, w, d), mid = Math.floor(w / 2);
  const door = f.at(mid, 0), inside = f.at(mid, 1);
  let y = yAt ?? floorOf(gen, f.minX, f.minZ, f.maxX, f.maxZ);
  if (yAt === undefined && m.lift) y = topOf(gen, f.minX, f.minZ, f.maxX, f.maxZ) + m.lift;
  const fh = kind === 'mansion' ? 5 : 4;
  const floors = kind === 'mansion' || kind === 'townhouse' || kind === 'shop' || kind === 'market' ? 2
    : kind === 'tower' || kind === 'libtower' || kind === 'townhall' || kind === 'hotel' ? 5 : kind === 'apartment' ? 4 + ((hx + hz) & 1) : 1;
  const h: House = {
    kind, w, d, dir, y, style: v.style, minX: f.minX, maxX: f.maxX, minZ: f.minZ, maxZ: f.maxZ,
    door, inside, porch: [door[0] + f.nx, door[1] + f.nz], bed: f.at(1, d - 2), work: null, face: null, furnace: null, jobs: [],
    floorY: Array.from({ length: floors }, (_, i) => y + i * fh), climb: [], stair: null, rests: [],
  };
  const at = f.at;
  // stilt houses: a landing, then steps down to the ground (or the water's surface)
  if (yAt === undefined && m.lift) {
    const stoop: XZ[] = [at(mid, -1)];
    let k = 1;
    for (; k <= m.lift + 4; k++) {
      const c = at(mid, -1 - k), g = Math.max(SEA, gen.height(c[0], c[1]));
      if (y - k + 1 <= g) break;
      stoop.push(c);
    }
    h.stoop = stoop;
    h.porch = at(mid, -1 - k);
  }
  // the Mansion's front garden: a walk from the porch through it
  if (kind === 'mansion') {
    const g0 = h.stoop?.length ?? 0;
    const walk: XZ[] = h.stoop ?? [];
    for (let k = 1; k <= garden - 1; k++) walk.push(at(mid, -g0 - k));
    h.stoop = walk;
    h.porch = at(mid, -g0 - garden);
  }
  // where folk rest, and the stairs
  const R = (u: number, vv: number, fl = 0): [number, number, number] => { const c = at(u, vv); return [c[0], fl, c[1]]; };
  switch (kind) {
    case 'mansion':
      h.climb = [[at(6, 2), at(6, 7), at(6, 8)]];
      h.rests = [R(3, 4), R(9, 4), R(3, 7), R(9, 7), R(2, 3, 1), R(10, 3, 1)];
      break;
    case 'smithy': h.work = at(1, d - 3); h.face = at(1, d - 2); h.furnace = [h.face[0], y + 1, h.face[1]]; h.bed = at(w - 2, 1); h.rests = [R(mid, d - 2), R(mid, d - 3)]; break;
    case 'library': h.work = at(3, d - 3); h.face = at(3, d - 2); h.bed = at(1, 1); h.rests = [R(mid, d - 3), R(mid + 1, d - 3)]; break;
    case 'cottage': case 'farmhouse': case 'hut': case 'fishery': h.rests = [R(mid, d - 2), R(mid, d - 3)]; break;
    case 'townhouse':
      h.rests = [R(2, 2), R(4, 3)];
      break;
    default: {
      // tall buildings: switchback stairs up the back, folk on the upper floors
      const a = 2, r0 = d - 2, r1 = d - 3;
      h.stair = { a, r0, r1 };
      const roof = kind === 'apartment' || kind === 'hotel' || kind === 'tower' ? 1 : 0;
      for (let fl = 0; fl < floors - 1 + roof; fl++) {
        h.climb.push(fl % 2 === 0 ? [at(a - 1, r0), at(a + 3, r0), at(a + 4, r0)] : [at(a + 4, r1), at(a, r1), at(a - 1, r1)]);
      }
      const up = floors > 1 ? floors - 1 : 1;
      for (let i = 0; i < 10; i++) {
        const fl = floors === 1 ? 0 : 1 + (i % up), side = Math.floor(i / up) % 2;
        h.rests.push(R(side ? w - 4 : 3, 3 + (i % 2), fl));
      }
      if (kind === 'libtower') { h.work = at(3, 3); h.face = at(3, 2); }
      if (kind === 'market' || kind === 'shop') h.rests.unshift(R(mid, 3));
    }
  }
  return h;
}
export function makeFarm(gen: Generator, v: Village, hx: number, hz: number, dir: number, yAt?: number): Farm {
  void v;
  const f = frame(hx, hz, dir, FARM_W, FARM_D);
  const gate = f.at(4, 0);
  const crops: XZ[] = [];
  // a water channel across the middle row, with dry ends to walk round it
  for (let u = 1; u < FARM_W - 1; u++) for (let vv = 1; vv < FARM_D - 1; vv++) if (vv !== 3 || u === 1 || u === FARM_W - 2) crops.push(f.at(u, vv));
  return {
    dir, y: yAt ?? floorOf(gen, f.minX, f.minZ, f.maxX, f.maxZ), minX: f.minX, maxX: f.maxX, minZ: f.minZ, maxZ: f.maxZ,
    door: gate, inside: f.at(4, 1), porch: [gate[0] + f.nx, gate[1] + f.nz], crops,
  };
}

// ---------------------------------------------------------------- tree houses (jungle villages)
/** Make a house (planned at the deck's height) a tree house: the deck in front, a ladder down from the middle
 *  of its front rail to the ground, the porch at the ladder's foot, one 2x2 trunk behind (two for the Mansion). */
export function treeify(gen: Generator, h: House): House {
  const at = houseFrame(h), w = h.w, d = h.d, mid = Math.floor(w / 2), Y = h.y;
  const [lx, lz] = at(mid, -4), [px, pz] = at(mid, -3);
  const g = Math.max(SEA, gen.height(lx, lz));
  const big = h.kind === 'mansion';
  const trunks = big ? [2, w - 4] : [mid - 1];
  const R = big ? 6 : 4; // the crown's reach from the trunk
  const box = (pts: XZ[]): [number, number, number, number] => [Math.min(...pts.map(p => p[0])), Math.min(...pts.map(p => p[1])), Math.max(...pts.map(p => p[0])), Math.max(...pts.map(p => p[1]))];
  const tu0 = trunks[0], tu1 = trunks[trunks.length - 1] + 1;
  h.tree = {
    lx, lz, g, lm: torchMetaFor(px - lx, pz - lz),
    out: [[...at(mid, -1), Y + 1, 0], [...at(mid, -2), Y + 1, 0], [...at(mid, -3), Y + 1, 0], [lx, lz, Y + 1, 1], [lx, lz, g + 1, 1]],
    ends: [-1, 1].map(s => {
      const end = at(s < 0 ? -2 : w + 1, -2), via = at(s < 0 ? -1 : w, -2);
      return { end, via, ox: end[0] - via[0], oz: end[1] - via[1] };
    }),
    trunks,
    box: box([at(Math.min(-2, tu0 - R), -5), at(Math.max(w + 1, tu1 + R), d + 1 + R)]),
    core: box([at(-2, -4), at(w + 1, d + 1)]),
  };
  h.stoop = undefined;
  h.porch = at(mid, -5);
  return h;
}

/** Plank bridges with fence rails between the decks: each tree house to the next one round the village (the
 *  nearer pair of deck ends), when the way is short, clear of every house, deck and trunk, and high over the ground. */
function bridges(gen: Generator, v: Village, Y: number) {
  const list = v.houses.map((h, i) => ({ h, i, a: Math.atan2(h.door[1] - v.z, h.door[0] - v.x) })).filter(o => o.h.tree).sort((p, q) => p.a - q.a);
  const out: Bridge[] = [];
  const used = new Set<string>();
  const inCore = (x: number, z: number) => v.houses.some(h => h.tree && x >= h.tree.core[0] && x <= h.tree.core[2] && z >= h.tree.core[1] && z <= h.tree.core[3]);
  const n = list.length;
  for (let k = 0; k < (n > 2 ? n : n - 1); k++) {
    const A = list[k], Bh = list[(k + 1) % n];
    let best: Bridge | null = null;
    A.h.tree!.ends.forEach((ea, ia) => Bh.h.tree!.ends.forEach((eb, ib) => {
      const s: XZ = [ea.end[0] + ea.ox, ea.end[1] + ea.oz], t: XZ = [eb.end[0] + eb.ox, eb.end[1] + eb.oz];
      const mid = line4(s, t);
      if (mid.length > 24 || (best && mid.length + 2 >= best.cells.length)) return;
      for (const [x, z] of mid) {
        if (inCore(x, z) || used.has(`${x},${z}`)) return;
        if (gen.height(x, z) > Y - 3) return;
      }
      best = { a: A.i, b: Bh.i, ea: ia, eb: ib, y: Y, cells: [ea.end, ...mid, eb.end], rails: [] };
    }));
    if (!best) continue;
    const br: Bridge = best;
    const on = new Set(br.cells.map(c => `${c[0]},${c[1]}`));
    for (const [x, z] of br.cells.slice(1, -1)) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const rx = x + dx, rz = z + dz, key = `${rx},${rz}`;
      if (on.has(key) || inCore(rx, rz) || br.rails.some(r => r[0] === rx && r[1] === rz)) continue;
      br.rails.push([rx, rz]);
    }
    for (const c of br.cells) used.add(`${c[0]},${c[1]}`);
    for (const c of [...br.cells, ...br.rails]) { v.minX = Math.min(v.minX, c[0] - 1); v.maxX = Math.max(v.maxX, c[0] + 1); v.minZ = Math.min(v.minZ, c[1] - 1); v.maxZ = Math.max(v.maxZ, c[1] + 1); }
    out.push(br);
  }
  v.bridges = out;
}
/** A line of cells from a to b where each cell touches the last by a side (so it can be walked and railed). */
function line4(a: XZ, b: XZ): XZ[] {
  const out: XZ[] = [[a[0], a[1]]];
  let [x, z] = a;
  const dx = b[0] - a[0], dz = b[1] - a[1], n = Math.abs(dx) + Math.abs(dz);
  for (let k = 0; k < n; k++) {
    // step along whichever axis is further behind the straight line
    const tx = Math.abs(dx) ? Math.abs(x - a[0]) / Math.abs(dx) : 1, tz = Math.abs(dz) ? Math.abs(z - a[1]) / Math.abs(dz) : 1;
    if (tx <= tz && x !== b[0]) x += Math.sign(dx); else z += Math.sign(dz);
    out.push([x, z]);
  }
  return out;
}

// ---------------------------------------------------------------- building (vbuild.ts does the blocks)
/** Called for every new overworld chunk: build the part of any settlement that falls inside it. */
export function villageChunk(gen: Generator, cx: number, cz: number, blocks: Uint8Array, meta: Uint8Array) {
  if (gen.flat) return;
  const x0 = cx * CS, z0 = cz * CS;
  const v = regionVillage(gen, Math.floor(x0 / REGION), Math.floor(z0 / REGION));
  if (!v || x0 + CS < v.minX - 4 || x0 > v.maxX + 4 || z0 + CS < v.minZ - 4 || z0 > v.maxZ + 4) return;
  if (v.style === 'abyss') drawFloatingVillage(gen, v, cx, cz, blocks, meta); else drawSettlement(gen, v, cx, cz, blocks, meta);
}
/** Trees don't grow in settlements (gen.ts asks before planting one). */
export function villageNoTree(gen: Generator, x: number, z: number) {
  return !gen.flat && !!villageAt(gen, x, z, 5); // (the savanna's sunwood trees reach 5 out)
}
