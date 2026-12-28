// Castles: a big walled castle with a little town inside, held by the Grimwood Raiders (castle.ts runs
// them and the conquering). Plains only, and rare: at most one per 704-block region, on flat dry plains,
// clear of villages and the other structures.
//
// Like the other structures the spot and the layout are pure functions of the seed. The layout is big
// (about 100 x 100 blocks with its moat), so it's worked out once per castle into per-chunk lists of
// blocks ("buckets") and each chunk just copies its own list; the ground under it (flattened inside,
// a moat, then a gentle slope back to the land) is shaped column by column as the chunk is made.
//
// Everything castle.ts needs (raider posts, the banner to claim, the gate, the treasure chests, the
// spots the town folk wander) comes out of the same plan, in world coordinates.

import { B, BLOCKS, DIR4, isSolid, torchMetaFor } from '../blocks';
import { hash3 } from '../noise';
import type { Generator } from './gen';
import { CS, H, SEA, idx } from './gen';
import { chestMeta, LOOT, structuresNear } from './structures';
import { villageAt } from './villages';
import { abyssNear } from './abyss';

/** Region size and grid offset of the castles' own grid (not shared with any other kind). */
const R = 544, OFF = 211, SALT = 7301, TRIES = 40;
/** How far the castle reaches from its centre (walls 38, berm, moat 43-46, slope 47-51). */
export const CASTLE_RAD = 52;
const EDGE_OK = new Set(['plains', 'forest', 'birch', 'cherry', 'savanna']);
const WALL = 38, MOAT0 = 43, MOAT1 = 46, BLEND0 = 47;

export interface CastleSite { key: string; x: number; y: number; z: number; rot: number; name: string; seed: number }
export type RaiderRole = 'footman' | 'archer' | 'captain';
/** A raider's post: where it stands (x, y, z: feet), and the loop it walks (empty: it stays put). */
export interface Post { i: number; role: RaiderRole; x: number; y: number; z: number; route: [number, number][] }
export interface CastlePlan {
  site: CastleSite;
  buckets: Map<string, Int32Array>;
  posts: Post[];
  /** Every wool block of every banner: [x, y, z, role] (0 field, 1 trim, 2 mark). */
  banners: [number, number, number, number][];
  /** The great hall's big banner behind the throne (tap it to claim the castle). */
  claim: [number, number, number][];
  /** The gate: closed state and open state of each block. */
  gate: { x: number; y: number; z: number; shut: number; shutMeta: number; open: number; openMeta: number }[];
  /** Chests in the keep: 'treasure' (locked until conquered) and 'armory'. */
  chests: { x: number; y: number; z: number; kind: 'treasure' | 'armory' }[];
  /** Where town folk like to be once the castle is yours: [x, z] on the ground (stand y = y0 + 1). */
  spots: [number, number][];
  /** The town ground's height (stand on y0 + 1) and the great hall's floor. */
  y0: number;
  throne: [number, number, number];
}

// ---------------------------------------------------------------- names
const NAME_A = ['Raven', 'Thorn', 'Oak', 'Stone', 'Bramble', 'Frost', 'Ember', 'Willow', 'Hollow', 'Copper', 'Silver', 'Moss', 'Briar', 'Falcon', 'Wolf', 'Bracken', 'Amber', 'Heron'];
const NAME_B = ['ford', 'keep', 'hold', 'moor', 'gate', 'crest', 'hill', 'vale', 'wick', 'stead', 'mere', 'watch'];

// ---------------------------------------------------------------- where they are
const memo = new WeakMap<Generator, Map<string, CastleSite | null>>();
function regionCastle(g: Generator, rx: number, rz: number): CastleSite | null {
  let m = memo.get(g);
  if (!m) { m = new Map(); memo.set(g, m); }
  const key = `${rx},${rz}`;
  const had = m.get(key);
  if (had !== undefined) return had;
  if (m.size > 2000) m.clear();
  let site: CastleSite | null = null;
  if (!g.flat) {
    const margin = CASTLE_RAD + 8, span = R - margin * 2;
    for (let t = 0; t < TRIES && !site; t++) {
      const x = rx * R + OFF + margin + Math.floor(hash3(rx, t, rz, g.seed + SALT) * span);
      const z = rz * R + OFF + margin + Math.floor(hash3(rx, t + 50, rz, g.seed + SALT) * span);
      site = findAt(g, x, z, key);
    }
  }
  m.set(key, site);
  return site;
}

function findAt(g: Generator, x: number, z: number, key: string): CastleSite | null {
  // plains all over (the middle, a ring halfway out and a ring at the edge), and flat
  if (g.biome(x, z) !== 'plains') return null;
  let sum = 0, n = 0, lo = 99, hi = 0;
  for (const rad of [0, 22, 46]) {
    const k = rad ? 8 : 1;
    for (let i = 0; i < k; i++) {
      const a = (i / k) * Math.PI * 2;
      g.column(Math.round(x + Math.cos(a) * rad), Math.round(z + Math.sin(a) * rad));
      // plains in the middle; the moat's edge may reach into a gentle neighbour (woods, a cherry grove)
      if (g.colBio !== 'plains' && (rad < 46 || !EDGE_OK.has(g.colBio))) return null;
      const h = g.colH;
      sum += h; n++; lo = Math.min(lo, h); hi = Math.max(hi, h);
    }
  }
  if (hi - lo > 10 || lo < SEA) return null;
  const y = Math.max(SEA + 2, Math.round(sum / n));
  if (y + 32 >= H) return null;
  // clear of the other structures (structures.ts) and of villages and cities (villages.ts)
  const reach = CASTLE_RAD + 8;
  if (structuresNear(g, g.seed, 0, x - reach, z - reach, x + reach, z + reach).length) return null;
  if (abyssNear(g, x - reach, z - reach, x + reach, z + reach, 24)) return null; // nor by an abyss (abyss.ts)
  for (let sz = z - reach; sz <= z + reach; sz += 16) for (let sx = x - reach; sx <= x + reach; sx += 16) if (villageAt(g, sx, sz, 10)) return null;
  const s = g.seed + SALT;
  const name = `Castle ${NAME_A[Math.floor(hash3(x, 3, z, s) * NAME_A.length)]}${NAME_B[Math.floor(hash3(x, 4, z, s) * NAME_B.length)]}`;
  return { key, x, y, z, rot: Math.floor(hash3(x, 1, z, s) * 4), name, seed: (Math.floor(hash3(x, 2, z, s) * 2 ** 31)) >>> 0 };
}

function regionsAround(x0: number, z0: number, x1: number, z1: number): [number, number][] {
  const out: [number, number][] = [];
  const a = Math.floor((x0 - OFF) / R), b = Math.floor((x1 - OFF) / R), c = Math.floor((z0 - OFF) / R), d = Math.floor((z1 - OFF) / R);
  for (let rz = c; rz <= d; rz++) for (let rx = a; rx <= b; rx++) out.push([rx, rz]);
  return out;
}
/** Castles whose land reaches into this box. */
export function castlesNear(g: Generator, x0: number, z0: number, x1: number, z1: number): CastleSite[] {
  const out: CastleSite[] = [];
  for (const [rx, rz] of regionsAround(x0 - CASTLE_RAD, z0 - CASTLE_RAD, x1 + CASTLE_RAD, z1 + CASTLE_RAD)) {
    const s = regionCastle(g, rx, rz);
    if (s && s.x + CASTLE_RAD >= x0 && s.x - CASTLE_RAD <= x1 && s.z + CASTLE_RAD >= z0 && s.z - CASTLE_RAD <= z1) out.push(s);
  }
  return out;
}
/** Dev: the nearest castle, searching outwards region by region. */
export function findCastle(g: Generator, x: number, z: number, rings = 8): (CastleSite & { distance: number }) | null {
  const rx0 = Math.floor((x - OFF) / R), rz0 = Math.floor((z - OFF) / R);
  let best: CastleSite | null = null, bd = Infinity;
  for (let ring = 0; ring <= rings; ring++) {
    for (let rz = rz0 - ring; rz <= rz0 + ring; rz++) for (let rx = rx0 - ring; rx <= rx0 + ring; rx++) {
      if (Math.max(Math.abs(rx - rx0), Math.abs(rz - rz0)) !== ring) continue;
      const s = regionCastle(g, rx, rz);
      if (!s) continue;
      const d = Math.hypot(s.x - x, s.z - z);
      if (d < bd) { bd = d; best = s; }
    }
    if (best && ring >= 1) break;
  }
  const b = best as CastleSite | null;
  return b ? { ...b, distance: Math.round(bd) } : null;
}

// ---------------------------------------------------------------- the plan
const turn = (rot: number, dx: number, dz: number): [number, number] =>
  rot === 0 ? [dx, dz] : rot === 1 ? [-dz, dx] : rot === 2 ? [-dx, -dz] : [dz, -dx];
const dirIndex = (dx: number, dz: number) => DIR4.findIndex(([a, b]) => a === dx && b === dz);

const plans = new Map<string, CastlePlan>();
/** The castle's layout (worked out once, the most recently used few are kept). */
export function castlePlan(g: Generator, site: CastleSite): CastlePlan {
  const key = `${g.seed}:${site.key}`;
  let p = plans.get(key);
  if (p) { plans.delete(key); plans.set(key, p); return p; }
  p = makePlan(site);
  plans.set(key, p);
  if (plans.size > 3) plans.delete(plans.keys().next().value!);
  return p;
}

function makePlan(site: CastleSite): CastlePlan {
  const rot = site.rot, y0 = site.y, sd = site.seed;
  const raw = new Map<string, Map<number, number>>();
  const W = (dx: number, dz: number): [number, number] => { const [a, b] = turn(rot, dx, dz); return [site.x + a, site.z + b]; };
  const P = (dx: number, y: number, dz: number, id: number, meta = 0) => {
    if (y < 1 || y >= H - 1) return;
    const [x, z] = W(dx, dz), cx = Math.floor(x / CS), cz = Math.floor(z / CS), k = `${cx},${cz}`;
    let m = raw.get(k);
    if (!m) { m = new Map(); raw.set(k, m); }
    const i = idx(x - cx * CS, y, z - cz * CS);
    m.delete(i); // keep the order of the last write
    m.set(i, id | (meta << 8));
  };
  const face = (dx: number, dz: number) => { const [a, b] = turn(rot, dx, dz); return dirIndex(a, b); };
  const wall = (dx: number, dz: number) => { const [a, b] = turn(rot, dx, dz); return torchMetaFor(a, b); };
  const H3 = (a: number, b: number, c: number, k: number) => hash3(a, b, c, sd + k);
  /** Old stone: mostly stone bricks, some cracked, some mossy (more moss low down). */
  const sb = (dx: number, y: number, dz: number) => {
    const r = H3(dx, y, dz, 1), low = y <= y0 + 2 ? 0.1 : 0;
    return r < 0.12 + low ? B.mossy_stone_bricks : r < 0.24 + low ? B.cracked_stone_bricks : B.stone_bricks;
  };
  const box = (x0: number, ya: number, z0: number, x1: number, yb: number, z1: number, id: number | ((x: number, y: number, z: number) => number), meta = 0) => {
    for (let y = ya; y <= yb; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) P(x, y, z, typeof id === 'number' ? id : id(x, y, z), meta);
  };
  const banners: CastlePlan['banners'] = [], claim: CastlePlan['claim'] = [], gate: CastlePlan['gate'] = [];
  const chests: CastlePlan['chests'] = [], spots: CastlePlan['spots'] = [], posts: Post[] = [];
  const RAID = { field: B.wool_black, trim: B.wool_red, mark: B.wool_white };
  const banner = (dx: number, y: number, dz: number, role: number) => {
    P(dx, y, dz, role === 0 ? RAID.field : role === 1 ? RAID.trim : RAID.mark);
    const [x, z] = W(dx, dz);
    banners.push([x, y, z, role]);
    return [x, y, z] as [number, number, number];
  };
  /** A hanging banner: n blocks of field with trim at the bottom. */
  const hang = (dx: number, top: number, dz: number, n: number) => { for (let k = 0; k < n; k++) banner(dx, top - k, dz, k === n - 1 ? 1 : 0); };

  // ---- the curtain wall (3 thick) with a walk along the top
  for (let dz = -WALL; dz <= WALL; dz++) for (let dx = -WALL; dx <= WALL; dx++) {
    const m = Math.max(Math.abs(dx), Math.abs(dz));
    if (m < WALL - 2) continue;
    for (let y = y0 - 3; y <= y0 + 9; y++) P(dx, y, dz, sb(dx, y, dz));
    if (m === WALL) {
      P(dx, y0 + 10, dz, sb(dx, y0 + 10, dz));
      if (((dx + dz) & 1) === 0) P(dx, y0 + 11, dz, sb(dx, y0 + 11, dz));
      // arrow slits (notches in the outer face)
      const along = Math.abs(dx) === WALL ? dz : dx;
      if (((along % 8) + 8) % 8 === 4) { P(dx, y0 + 5, dz, 0); P(dx, y0 + 6, dz, 0); }
    } else if (m === WALL - 2) {
      P(dx, y0 + 10, dz, B.fence); // a rail on the town side
      // wall torches over the town
      const along = Math.abs(dx) === WALL - 2 ? dz : dx;
      if (((along % 9) + 9) % 9 === 0 && Math.min(Math.abs(dx), Math.abs(dz)) < WALL - 4) {
        const ox = Math.abs(dx) === WALL - 2 ? -Math.sign(dx) : 0, oz = Math.abs(dz) === WALL - 2 ? -Math.sign(dz) : 0;
        P(dx + ox, y0 + 4, dz + oz, B.torch, wall(-ox, -oz));
      }
    }
  }

  // ---- towers: four corners and two at the gate
  const tower = (cx: number, cz: number, half: number, top: number, walkDoors: [number, number][], groundDoor: [number, number], ladderTo: [number, number]) => {
    for (let dz = -half; dz <= half; dz++) for (let dx = -half; dx <= half; dx++) {
      const m = Math.max(Math.abs(dx), Math.abs(dz)), x = cx + dx, z = cz + dz;
      if (m === half) {
        for (let y = y0 - 3; y <= top; y++) P(x, y, z, sb(x, y, z));
        if (((dx + dz) & 1) === 0) P(x, top + 1, z, sb(x, top + 1, z));
        // arrow slits in the middle of each face, low and high
        if (dx === 0 || dz === 0) for (const y of [y0 + 4, y0 + 5, y0 + 12, y0 + 13]) if (y < top) P(x, y, z, 0);
      } else {
        P(x, y0, z, B.cobble);
        for (let y = y0 + 1; y < top; y++) P(x, y, z, 0);
        P(x, y0 + 9, z, B.oak_planks); // the floor at the wall walk
        P(x, top, z, sb(x, top, z)); // the roof
      }
    }
    // doorways: onto the walls, and from the town
    for (const [x, z] of walkDoors) { P(x, y0 + 10, z, 0); P(x, y0 + 11, z, 0); }
    { const [x, z] = groundDoor; P(x, y0 + 1, z, 0); P(x, y0 + 2, z, 0); P(x, y0 + 3, z, 0); }
    // a ladder all the way up (through holes in the floor and roof), lamps
    const [lx, lz] = ladderTo, ax = cx + lx * (half - 1), az = cz + lz * (half - 1);
    for (let y = y0 + 1; y <= top; y++) P(ax, y, az, B.ladder, wall(lx, lz));
    P(cx, y0 + 8, cz, B.hanging_lamp, 1);
    P(cx, top - 1, cz, B.hanging_lamp, 1);
  };
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    tower(sx * 37, sz * 37, 4, y0 + 16, [[sx * 33, sz * 37], [sx * 37, sz * 33]], [sx * 33, sz * 34], [sx, 0]);
  }
  // the gate towers flank the way in (local -z is the front)
  const GT = -38;
  for (const sx of [-1, 1]) tower(sx * 5, GT, 3, y0 + 15, [[sx * 8, GT + 1]], [sx * 5, GT + 3], [0, -1]);
  // gate tower banners on the outside
  for (const sx of [-1, 1]) hang(sx * 5, y0 + 13, GT - 4, 4);
  // the gatehouse over the way in: a 3-wide, 4-tall passage through the wall
  for (let dz = GT - 3; dz <= GT + 3; dz++) for (let dx = -1; dx <= 1; dx++) {
    P(dx, y0, dz, B.stone_bricks);
    for (let y = y0 + 1; y <= y0 + 4; y++) P(dx, y, dz, 0);
    for (let y = y0 + 5; y <= y0 + 14; y++) P(dx, y, dz, sb(dx, y, dz));
    if (((dx + dz) & 1) === 0) P(dx, y0 + 15, dz, sb(dx, y0 + 15, dz));
  }
  P(0, y0 + 4, GT, B.hanging_lamp, 1);
  // the big wooden gate: three doors, with a wooden portcullis of fences over them; it opens when the castle is won
  const gz = GT - 3;
  for (let dx = -1; dx <= 1; dx++) {
    const f = face(0, -1), [x, z] = W(dx, gz);
    P(dx, y0 + 1, gz, B.door, f); P(dx, y0 + 2, gz, B.door, f | 8);
    gate.push({ x, y: y0 + 1, z, shut: B.door, shutMeta: f, open: B.door, openMeta: f | 4 });
    gate.push({ x, y: y0 + 2, z, shut: B.door, shutMeta: f | 8, open: B.door, openMeta: f | 12 });
    for (const y of [y0 + 3, y0 + 4]) { P(dx, y, gz, B.fence); gate.push({ x, y, z, shut: B.fence, shutMeta: 0, open: 0, openMeta: 0 }); }
  }
  for (const dx of [-2, 2]) P(dx, y0 + 3, gz - 1, B.torch, wall(0, 1) > 0 ? wall(0, 1) : 0);

  // ---- the moat and the drawbridge
  for (let dz = -MOAT1; dz <= -WALL - 1; dz++) for (let dx = -1; dx <= 1; dx++) P(dx, y0, dz, B.pine_planks);
  for (let dz = -MOAT1; dz <= -MOAT0; dz++) for (const dx of [-2, 2]) { P(dx, y0, dz, B.pine_planks); P(dx, y0 + 1, dz, B.fence); }
  for (const dx of [-2, 2]) { P(dx, y0 + 1, -MOAT1 - 1, B.fence); P(dx, y0 + 2, -MOAT1 - 1, B.torch); }

  // ---- the town's streets: the main street to the keep, two cross streets, two side streets, the square
  const street = (dx: number, dz: number) => {
    const r = H3(dx, 0, dz, 3);
    P(dx, y0, dz, r < 0.55 ? B.cobble : r < 0.8 ? B.stone_bricks : r < 0.9 ? B.mossy_cobble : B.gravel);
  };
  const IN = WALL - 3; // the last row inside the walls
  for (let dz = -IN; dz <= 9; dz++) for (let dx = -1; dx <= 1; dx++) street(dx, dz);
  for (const cz of [-21, 4]) for (let dz = cz - 1; dz <= cz + 1; dz++) for (let dx = -IN; dx <= IN; dx++) street(dx, dz);
  for (const cx of [-20, 20]) for (let dz = -IN; dz <= IN; dz++) for (let dx = cx - 1; dx <= cx + 1; dx++) street(dx, dz);
  for (let dz = -18; dz <= -6; dz++) for (let dx = -7; dx <= 7; dx++) P(dx, y0, dz, (dx + dz) & 1 ? B.polished_chalkstone : B.stone_bricks);
  // lamp posts along the streets
  const lampPost = (dx: number, dz: number) => { P(dx, y0 + 1, dz, B.fence); P(dx, y0 + 2, dz, B.fence); P(dx, y0 + 3, dz, B.hanging_lamp, 0); };
  for (const [dx, dz] of [[-3, -30], [3, -30], [-3, 0], [3, 0], [-18, -24], [18, -24], [-18, 7], [18, 7], [-22, 28], [22, 28], [-31, -19], [31, -19], [-31, 6], [31, 6], [-9, -20], [9, -4]]) lampPost(dx, dz);

  // ---- the market square: a well in the middle, four stalls
  for (let dz = -14; dz <= -10; dz++) for (let dx = -2; dx <= 2; dx++) {
    const m = Math.max(Math.abs(dx), Math.abs(dz + 12));
    if (m === 2) { P(dx, y0, dz, B.cobble); P(dx, y0 + 1, dz, B.cobble); }
    else { for (let y = y0 - 4; y <= y0; y++) P(dx, y, dz, B.water); P(dx, y0 - 5, dz, B.cobble); }
  }
  for (const [dx, dz] of [[-2, -14], [2, -14], [-2, -10], [2, -10]]) { P(dx, y0 + 2, dz, B.fence); P(dx, y0 + 3, dz, B.fence); }
  box(-2, y0 + 4, -14, 2, y0 + 4, -10, B.plank_slab);
  P(0, y0 + 3, -12, B.hanging_lamp, 1);
  const STALL = [[B.wool_red, B.wool_white], [B.wool_blue, B.wool_white], [B.wool_yellow, B.wool_white], [B.wool_lime, B.wool_white]];
  const goods = [[B.pumpkin, B.melon, B.hay], [B.bookshelf, B.hay, B.pumpkin], [B.melon, B.melon, B.hay], [B.hay, B.pumpkin, B.bookshelf]];
  [[-5, -16], [5, -16], [-5, -8], [5, -8]].forEach(([sx, sz], k) => {
    for (let dz = sz - 1; dz <= sz + 1; dz++) for (let dx = sx - 1; dx <= sx + 1; dx++) {
      const corner = Math.abs(dx - sx) === 1 && Math.abs(dz - sz) === 1;
      if (corner) { P(dx, y0 + 1, dz, B.fence); P(dx, y0 + 2, dz, B.fence); }
      P(dx, y0 + 3, dz, STALL[k][(dx + dz) & 1]); // a striped canopy
    }
    // the counter faces the middle of the square
    const ox = -Math.sign(sx);
    for (let dz = sz - 1; dz <= sz + 1; dz++) P(sx + ox, y0 + 1, dz, Math.abs(dz - sz) === 1 ? B.fence : B.oak_planks);
    P(sx, y0 + 1, sz, goods[k][0]); P(sx - ox, y0 + 1, sz - 1, goods[k][1]); P(sx - ox, y0 + 1, sz + 1, goods[k][2]);
  });

  // ---- little houses: 7 x 7 with a pyramid roof, a bed, a chest and a lamp; the door faces a side street
  const STYLES = [
    { wall: B.oak_planks, roof: B.oak_steps, cap: B.oak_planks, corner: B.oak_log },
    { wall: B.bricks, roof: B.brick_steps, cap: B.bricks, corner: B.stone_bricks },
    { wall: B.birch_planks, roof: B.pine_steps, cap: B.pine_planks, corner: B.pine_log },
    { wall: B.chalkstone, roof: B.stone_brick_steps, cap: B.stone_bricks, corner: B.oak_log },
  ];
  const house = (cx: number, cz: number, doorX: number, n: number) => {
    const st = STYLES[n % STYLES.length];
    for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
      const m = Math.max(Math.abs(dx), Math.abs(dz)), x = cx + dx, z = cz + dz;
      P(x, y0, z, m === 3 ? B.cobble : B.oak_planks);
      if (m === 3) {
        const corner = Math.abs(dx) === 3 && Math.abs(dz) === 3;
        for (let y = y0 + 1; y <= y0 + 4; y++) P(x, y, z, corner ? st.corner : y === y0 + 1 ? B.cobble : st.wall);
        // windows in the middle of the walls
        if (!corner && (dx === 0 || dz === 0) && !(dz === 0 && dx === 3 * doorX)) { P(x, y0 + 2, z, B.window_pane); P(x, y0 + 3, z, B.window_pane); }
      }
    }
    // the roof: four layers of steps, low side out, with a cap on top
    for (let k = 0; k <= 4; k++) {
      const s = 4 - k, y = y0 + 5 + k;
      for (let dz = -s; dz <= s; dz++) for (let dx = -s; dx <= s; dx++) {
        const m = Math.max(Math.abs(dx), Math.abs(dz));
        if (m === s && s > 0) P(cx + dx, y, cz + dz, st.roof, face(Math.abs(dx) >= Math.abs(dz) ? Math.sign(dx) : 0, Math.abs(dx) >= Math.abs(dz) ? 0 : Math.sign(dz)));
        else P(cx + dx, y, cz + dz, st.cap);
      }
    }
    // the door, a torch by it and a path out to the street
    const f = face(doorX, 0), dxd = cx + 3 * doorX;
    P(dxd, y0 + 1, cz, B.door, f); P(dxd, y0 + 2, cz, B.door, f | 8);
    P(dxd + doorX, y0 + 2, cz + 1, B.torch, wall(-doorX, 0));
    // inside: bed, chest, a workbench or furnace, a lamp
    P(cx - 2 * doorX, y0 + 1, cz - 2, B.bed, face(0, 1));
    P(cx - 2 * doorX, y0 + 1, cz + 2, B.chest, chestMeta(face(doorX, 0), LOOT.v_cottage));
    P(cx, y0 + 1, cz + 2, n % 2 ? B.furnace : B.workbench, face(0, -1));
    P(cx, y0 + 4, cz, B.hanging_lamp, 1);
    if (n % 3 === 0) P(cx + 2 * doorX, y0 + 1, cz - 2, B.planter, 1 + (n % 6));
    spots.push(W(dxd + doorX * 2, cz));
  };
  // left side opens to the east (+x), right side to the west
  let hn = Math.floor(H3(0, 0, 0, 9) * 4);
  for (const [cx, cz, d] of [[-26, -28, 1], [-26, -14, 1], [-13, -28, -1], [13, -28, 1], [26, -28, -1], [26, -14, -1], [13, -1, 1], [-26, 22, 1], [26, 22, -1]] as [number, number, number][]) {
    house(cx, cz, d, hn++);
    for (let k = 4; k <= (Math.abs(cx) === 13 ? 6 : 5); k++) street(cx + k * d, cz);
  }

  // ---- the smithy: open to the street, furnaces, an anvil and a chest
  {
    const cx = -26, cz = -3;
    for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
      const x = cx + dx, z = cz + dz, m = Math.max(Math.abs(dx), Math.abs(dz));
      P(x, y0, z, B.cobble);
      if (m === 3 && dx !== 3) for (let y = y0 + 1; y <= y0 + 3; y++) P(x, y, z, sb(x, y, z));
      if (dx === 3 && Math.abs(dz) === 3) for (let y = y0 + 1; y <= y0 + 3; y++) P(x, y, z, B.oak_log);
      P(x, y0 + 4, z, B.brick_slab);
    }
    P(cx - 2, y0 + 1, cz - 1, B.furnace, face(1, 0)); P(cx - 2, y0 + 1, cz + 1, B.furnace, face(1, 0));
    P(cx - 2, y0 + 1, cz, B.coal_block); P(cx, y0 + 1, cz, B.iron_block);
    P(cx - 2, y0 + 1, cz + 2, B.chest, chestMeta(face(1, 0), LOOT.v_smithy));
    P(cx - 2, y0 + 1, cz - 2, B.workbench);
    P(cx, y0 + 3, cz, B.hanging_lamp, 1);
    spots.push(W(cx + 1, cz));
  }
  // ---- the stable: posts, a roof, hay and a water trough
  {
    const cx = -26, cz = 11;
    for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) {
      const x = cx + dx, z = cz + dz, m = Math.max(Math.abs(dx), Math.abs(dz));
      if (m === 4 && Math.abs(dx) === 4 && Math.abs(dz) === 4) for (let y = y0 + 1; y <= y0 + 3; y++) P(x, y, z, B.oak_log);
      else if (m === 4 && dx !== 4) P(x, y0 + 1, z, B.fence);
      P(x, y0 + 4, z, Math.abs(dz) === 4 ? B.oak_steps : B.oak_planks, Math.abs(dz) === 4 ? face(0, Math.sign(dz)) : 0);
      if (dx === 0 && m < 4) P(x, y0 + 1, z, B.fence); // stalls
    }
    for (const [dx, dz] of [[-3, -3], [-3, -2], [-2, -3], [-3, 3], [-3, 2], [3, 3]]) P(cx + dx, y0 + 1, cz + dz, B.hay);
    P(cx - 3, y0 + 2, cz - 3, B.hay);
    for (let dz = -1; dz <= 1; dz++) P(cx - 3, y0, cz + dz, B.water);
    P(cx, y0 + 3, cz, B.hanging_lamp, 1);
    spots.push(W(cx + 5, cz));
  }
  // ---- the Lantern Hall: a tall hall with coloured windows, benches and lamps
  {
    const cx = 26, cz = -3;
    const TINT = [B.tinted_glass_red, B.tinted_glass_yellow, B.tinted_glass_blue, B.tinted_glass_lime, B.tinted_glass_purple];
    for (let dz = -5; dz <= 5; dz++) for (let dx = -4; dx <= 4; dx++) {
      const x = cx + dx, z = cz + dz, edge = Math.abs(dx) === 4 || Math.abs(dz) === 5;
      P(x, y0, z, (dx + dz) & 1 ? B.polished_chalkstone : B.chalkstone);
      if (!edge) continue;
      for (let y = y0 + 1; y <= y0 + 6; y++) {
        const pillar = Math.abs(dx) === 4 && Math.abs(dz) === 5;
        let id = pillar ? B.polished_chalkstone : y === y0 + 1 || y === y0 + 6 ? B.stone_bricks : B.chalkstone;
        if (!pillar && y >= y0 + 2 && y <= y0 + 5 && Math.abs(dz) === 5 && Math.abs(dx) <= 2 && dx !== 0) id = TINT[(dx + 2 + (dz > 0 ? 2 : 0)) % TINT.length];
        if (!pillar && y >= y0 + 2 && y <= y0 + 5 && Math.abs(dx) === 4 && Math.abs(dz) % 3 === 1) id = TINT[(Math.abs(dz) + y) % TINT.length];
        P(x, y, z, id);
      }
    }
    // a gable roof along z: steps on both long sides, the ends filled in
    for (let k = 0; k <= 5; k++) {
      const s = 5 - k, y = y0 + 7 + k;
      for (let dz = -6; dz <= 6; dz++) for (let dx = -s; dx <= s; dx++) {
        const x = cx + dx, z = cz + dz;
        if (Math.abs(dx) === s && s > 0) P(x, y, z, B.stone_brick_steps, face(Math.sign(dx), 0));
        else if (Math.abs(dz) === 6) P(x, y, z, B.stone_bricks);
        else if (s === 0 || Math.abs(dz) === 5) P(x, y, z, Math.abs(dz) === 5 ? B.chalkstone : B.stone_bricks);
      }
    }
    // a big double door facing the side street, benches, lamps, a golden bell
    for (const dz of [0, 1]) { const f = face(-1, 0); P(cx - 4, y0 + 1, cz + dz, B.door, f); P(cx - 4, y0 + 2, cz + dz, B.door, f | 8); }
    for (let dx = -2; dx <= 1; dx++) for (const dz of [-3, -2, 2, 3]) P(cx + dx, y0 + 1, cz + dz, B.oak_steps, face(-1, 0));
    P(cx + 3, y0 + 1, cz, B.gold_block); P(cx + 3, y0 + 2, cz, B.hanging_lamp, 0);
    for (const dz of [-3, 3]) P(cx + 3, y0 + 1, cz + dz, B.lamp);
    for (const dz of [-3, 0, 3]) P(cx, y0 + 6, cz + dz, B.hanging_lamp, 1);
    spots.push(W(cx - 6, cz));
  }
  // ---- gardens: a wheat field with a water channel, a flower garden, two little orchards by the keep
  {
    const cx = -13, cz = -1;
    for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
      const x = cx + dx, z = cz + dz, m = Math.max(Math.abs(dx), Math.abs(dz));
      if (m === 3) { P(x, y0 + 1, z, B.fence); continue; }
      if (dz === 0) { P(x, y0, z, B.water); continue; }
      P(x, y0, z, B.farmland); P(x, y0 + 1, z, B.wheat, 1 + Math.floor(H3(x, 1, z, 11) * 3));
    }
    P(cx + 3, y0 + 1, cz + 2, 0); // a gap in the fence
    spots.push(W(cx + 5, cz));
  }
  const flowerBed = (cx: number, cz: number, half: number) => {
    const FL = [B.red_flower, B.yellow_flower, B.blue_flower, B.pink_tulip, B.orange_tulip, B.daisy];
    for (let dz = -half; dz <= half; dz++) for (let dx = -half; dx <= half; dx++) {
      const r = H3(cx + dx, 5, cz + dz, 12);
      if (r < 0.45) P(cx + dx, y0 + 1, cz + dz, FL[Math.floor(H3(cx + dx, 6, cz + dz, 13) * FL.length)]);
    }
  };
  const tree = (x: number, z: number) => {
    for (let y = y0 + 1; y <= y0 + 4; y++) P(x, y, z, B.oak_log);
    for (let dy = 3; dy <= 6; dy++) {
      const rad = dy >= 5 ? 1 : 2;
      for (let dz = -rad; dz <= rad; dz++) for (let dx = -rad; dx <= rad; dx++) {
        if (rad === 2 && Math.abs(dx) === 2 && Math.abs(dz) === 2) continue;
        if (dy === 6 && Math.abs(dx) + Math.abs(dz) > 1) continue;
        if (dx === 0 && dz === 0 && dy <= 4) continue;
        P(x + dx, y0 + dy, z + dz, B.oak_leaves);
      }
    }
  };
  flowerBed(26, 11, 3); tree(26, 11); spots.push(W(22, 11));
  for (const sx of [-1, 1]) {
    tree(sx * 13, 14); tree(sx * 16, 22); flowerBed(sx * 14, 18, 2);
    for (const dz of [17, 19]) P(sx * 11, y0 + 1, dz, B.oak_steps, face(sx, 0)); // benches
    spots.push(W(sx * 12, 18));
  }
  spots.push(W(0, -20), W(-6, -12), W(6, -12), W(0, -4), W(0, 6), W(-20, -21), W(20, -21), W(-20, 4), W(20, 4));

  // ---- the keep: four floors and a roof, in the middle at the back
  const KX = 0, KZ = 18, KH = 8, KTOP = y0 + 25;
  const floors = [y0, y0 + 10, y0 + 15, y0 + 20, KTOP];
  for (let dz = -KH; dz <= KH; dz++) for (let dx = -KH; dx <= KH; dx++) {
    const x = KX + dx, z = KZ + dz, m = Math.max(Math.abs(dx), Math.abs(dz)), corner = Math.abs(dx) === KH && Math.abs(dz) === KH;
    if (m === KH) {
      for (let y = y0 - 1; y <= KTOP; y++) P(x, y, z, corner ? B.polished_ashstone : sb(x, y, z));
      if (((dx + dz) & 1) === 0) P(x, KTOP + 1, z, sb(x, KTOP + 1, z));
      // windows: tall ones in the hall, smaller ones above
      const along = Math.abs(dx) === KH ? dz : dx;
      if (!corner && Math.abs(along) % 4 === 2) {
        for (const [a, b] of [[y0 + 3, y0 + 7], [y0 + 12, y0 + 13], [y0 + 17, y0 + 18], [y0 + 22, y0 + 23]]) for (let y = a; y <= b; y++) P(x, y, z, B.window_pane);
      }
    } else {
      floors.forEach((fy, i) => {
        let id = i === 0 ? ((dx + dz) & 1 ? B.polished_chalkstone : B.stone_bricks) : i === 4 || i === 3 ? B.stone_bricks : B.oak_planks;
        if (i === 0 && Math.abs(dx) <= 1 && dz < 4) id = B.wool_red; // a red carpet to the throne
        P(x, fy, z, id);
      });
      for (let i = 0; i < 4; i++) for (let y = floors[i] + 1; y < floors[i + 1]; y++) P(x, y, z, 0);
    }
  }
  // corner turrets on the roof
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const tx = KX + sx * (KH - 1), tz = KZ + sz * (KH - 1);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      for (let y = KTOP + 1; y <= KTOP + 3; y++) P(tx + dx, y, tz + dz, (dx || dz) ? sb(tx + dx, y, tz + dz) : B.polished_ashstone);
      if ((dx + dz) & 1) P(tx + dx, KTOP + 4, tz + dz, sb(tx + dx, KTOP + 4, tz + dz));
    }
  }
  // the way in: a tall archway, banners each side
  for (let dx = -1; dx <= 1; dx++) for (let y = y0 + 1; y <= y0 + 4; y++) P(KX + dx, y, KZ - KH, 0);
  for (let dx = -1; dx <= 1; dx++) P(KX + dx, y0, KZ - KH, B.stone_bricks);
  for (const sx of [-1, 1]) { hang(KX + sx * 3, y0 + 7, KZ - KH - 1, 4); P(KX + sx * 2, y0 + 3, KZ - KH - 1, B.torch, wall(0, 1)); }
  // a ladder up through every floor in the back corner, out onto the roof
  const LX = KX + KH - 1, LZ = KZ + KH - 1;
  for (let y = y0 + 1; y <= KTOP; y++) P(LX, y, LZ, B.ladder, wall(1, 0));
  // ---- the great hall
  {
    const hy = y0;
    for (const dx of [-4, 4]) for (const dz of [-4, 0, 4]) for (let y = hy + 1; y <= hy + 9; y++) P(KX + dx, y, KZ + dz, y === hy + 1 || y === hy + 9 ? B.polished_ashstone : B.stone_bricks);
    // long tables with benches
    for (const sx of [-1, 1]) for (let dz = -5; dz <= 3; dz++) {
      P(KX + sx * 6, hy + 1, KZ + dz, dz === -5 || dz === 3 ? B.oak_log : B.plank_slab);
      P(KX + sx * 7, hy + 1, KZ + dz, B.oak_steps, face(-sx, 0));
    }
    // hanging lamps
    for (const dx of [-2, 2]) for (const dz of [-5, -1, 3]) P(KX + dx, hy + 9, KZ + dz, B.hanging_lamp, 1);
    // the dais and the throne
    for (let dx = -3; dx <= 3; dx++) { P(KX + dx, hy + 1, KZ + 4, B.stone_brick_steps, face(0, -1)); for (const dz of [5, 6, 7]) P(KX + dx, hy + 1, KZ + dz, B.polished_chalkstone); }
    P(KX, hy + 2, KZ + 6, B.oak_steps, face(0, -1));
    P(KX - 1, hy + 2, KZ + 6, B.gold_block); P(KX + 1, hy + 2, KZ + 6, B.gold_block);
    P(KX, hy + 2, KZ + 7, B.gold_block); P(KX, hy + 3, KZ + 7, B.gold_block);
    P(KX - 1, hy + 3, KZ + 6, B.torch); P(KX + 1, hy + 3, KZ + 6, B.torch);
    // the great banner behind the throne, on a rod: tap it to claim the castle
    for (let dx = -2; dx <= 2; dx++) P(KX + dx, hy + 9, KZ + 7, B.fence);
    for (let y = hy + 4; y <= hy + 8; y++) for (let dx = -1; dx <= 1; dx++) {
      const role = y === hy + 6 && dx === 0 ? 2 : y === hy + 4 || (y === hy + 8 && dx !== 0) ? 1 : 0; // a trim along the bottom, a mark in the middle
      claim.push(banner(KX + dx, y, KZ + 7, role));
    }
    // side banners between the windows
    for (const sx of [-1, 1]) for (const dz of [-4, 0, 4]) hang(KX + sx * 7, hy + 8, KZ + dz, 3);
  }
  // ---- floor 2: the barracks
  {
    const fy = y0 + 10;
    for (let dz = -6; dz <= 4; dz += 2) P(KX - 7, fy + 1, KZ + dz, B.bed, face(1, 0));
    for (const dz of [-5, 1]) { P(KX + 7, fy + 1, KZ + dz, B.chest, face(-1, 0)); const [x, z] = W(KX + 7, KZ + dz); chests.push({ x, y: fy + 1, z, kind: 'armory' }); }
    for (const dz of [-3, -1]) { P(KX + 7, fy + 1, KZ + dz, B.fence); P(KX + 7, fy + 2, KZ + dz, B.iron_block); }
    P(KX, fy + 1, KZ, B.workbench);
    for (const dz of [-4, 3]) P(KX, fy + 4, KZ + dz, B.hanging_lamp, 1);
  }
  // ---- floor 3: the library and the dining room
  {
    const fy = y0 + 15;
    for (let dz = -6; dz <= 6; dz++) for (const sx of [-1, 1]) if (Math.abs(dz) % 4 !== 2) { P(KX + sx * 7, fy + 1, KZ + dz, B.bookshelf); P(KX + sx * 7, fy + 2, KZ + dz, B.bookshelf); }
    for (let dz = -3; dz <= 3; dz++) { P(KX, fy + 1, KZ + dz, B.plank_slab); P(KX - 1, fy + 1, KZ + dz, B.oak_steps, face(-1, 0)); P(KX + 1, fy + 1, KZ + dz, B.oak_steps, face(1, 0)); }
    P(KX, fy + 4, KZ, B.hanging_lamp, 1);
    P(KX, fy + 4, KZ - 5, B.hanging_lamp, 1);
  }
  // ---- floor 4: the treasure room
  {
    const fy = y0 + 20;
    for (let dz = -7; dz <= 7; dz++) for (let dx = -7; dx <= 7; dx++) if (Math.max(Math.abs(dx), Math.abs(dz)) <= 2) P(KX + dx, fy, KZ + dz, B.gold_block);
    P(KX, fy + 1, KZ, B.polished_chalkstone); P(KX, fy + 2, KZ, B.glimmer_block);
    for (const [dx, dz] of [[-6, -6], [6, -6], [-6, 4], [-5, 4]]) P(KX + dx, fy + 1, KZ + dz, B.gold_block);
    P(KX - 6, fy + 2, KZ - 6, B.gold_block);
    for (const dx of [-3, 0, 3]) {
      P(KX + dx, fy + 1, KZ + 6, B.chest, face(0, -1));
      const [x, z] = W(KX + dx, KZ + 6);
      chests.push({ x, y: fy + 1, z, kind: 'treasure' });
    }
    for (const [dx, dz] of [[-4, -4], [4, -4], [-4, 4], [4, 4]]) P(KX + dx, fy + 4, KZ + dz, B.hanging_lamp, 1);
    for (const sx of [-1, 1]) hang(KX + sx * 7, fy + 4, KZ, 3);
  }
  // ---- the roof: a flagpole with the big flag
  for (let y = KTOP + 1; y <= KTOP + 6; y++) P(KX, y, KZ, B.fence);
  for (let y = KTOP + 4; y <= KTOP + 6; y++) for (const dx of [1, 2, 3]) banner(KX + dx, y, KZ, dx === 3 || y === KTOP + 4 ? 1 : 0);
  P(KX + 4, KTOP + 1, KZ - 4, B.lamp);

  // ---- the Grimwood Raiders' posts
  const post = (role: RaiderRole, dx: number, y: number, dz: number, route: [number, number][] = []) => {
    const [x, z] = W(dx, dz);
    posts.push({ i: posts.length, role, x: x + 0.5, y, z: z + 0.5, route: route.map(([a, b]) => { const [wx, wz] = W(a, b); return [wx + 0.5, wz + 0.5] as [number, number]; }) });
  };
  const g1 = y0 + 1, walk = y0 + 10;
  post('captain', 0, g1, KZ + 3);
  post('footman', -3, g1, -34); post('footman', 3, g1, -34);
  post('footman', -8, g1, -19, [[-8, -19], [8, -19], [8, -5], [-8, -5]]);
  post('footman', 8, g1, -5, [[8, -5], [-8, -5], [-8, -19], [8, -19]]);
  post('footman', -20, g1, -30, [[-20, -30], [-20, 28]]);
  post('footman', 20, g1, 28, [[20, 28], [20, -30]]);
  post('footman', -30, g1, -21, [[-30, -21], [30, -21]]);
  post('footman', 30, g1, 4, [[30, 4], [-30, 4]]);
  post('footman', -3, g1, KZ - KH - 2); post('footman', 3, g1, KZ - KH - 2);
  post('footman', -3, g1, KZ - 2); post('footman', 3, g1, KZ - 2);
  post('archer', -18, walk, -WALL + 1, [[-28, -WALL + 1], [-10, -WALL + 1]]);
  post('archer', 18, walk, -WALL + 1, [[10, -WALL + 1], [28, -WALL + 1]]);
  post('archer', -WALL + 1, walk, -12, [[-WALL + 1, -24], [-WALL + 1, 0]]);
  post('archer', WALL - 1, walk, -12, [[WALL - 1, 0], [WALL - 1, -24]]);
  post('archer', -WALL + 1, walk, 18, [[-WALL + 1, 8], [-WALL + 1, 28]]);
  post('archer', WALL - 1, walk, 18, [[WALL - 1, 28], [WALL - 1, 8]]);
  post('archer', -14, walk, WALL - 1, [[-26, WALL - 1], [-6, WALL - 1]]);
  post('archer', 14, walk, WALL - 1, [[6, WALL - 1], [26, WALL - 1]]);
  post('archer', -5, y0 + 16, GT); post('archer', 5, y0 + 16, GT);
  post('archer', -37, y0 + 17, -37); post('archer', 37, y0 + 17, -37);
  post('archer', -4, KTOP + 1, KZ - 4);

  // ---- into per-chunk lists
  const buckets = new Map<string, Int32Array>();
  for (const [k, m] of raw) {
    const a = new Int32Array(m.size * 2);
    let j = 0;
    for (const [i, v] of m) { a[j++] = i; a[j++] = v; }
    buckets.set(k, a);
  }
  const [tx, tz] = W(KX, KZ + 6);
  return { site, buckets, posts, banners, claim, gate, chests, spots: spots.map(([x, z]) => [x + 0.5, z + 0.5]), y0, throne: [tx, y0 + 2, tz] };
}

// ---------------------------------------------------------------- building a chunk
/** Builds the part of any castle in this chunk (called at the end of Generator.chunk). */
export function castleChunk(g: Generator, cx: number, cz: number, blocks: Uint8Array, meta: Uint8Array) {
  if (g.flat) return;
  const x0 = cx * CS, z0 = cz * CS;
  for (const site of castlesNear(g, x0, z0, x0 + CS - 1, z0 + CS - 1)) {
    const y0 = site.y;
    // the ground: flat inside, a moat round the walls, then a slope back to the land
    for (let lz = 0; lz < CS; lz++) for (let lx = 0; lx < CS; lx++) {
      const dx = x0 + lx - site.x, dz = z0 + lz - site.z, m = Math.max(Math.abs(dx), Math.abs(dz));
      if (m > CASTLE_RAD) continue;
      let ground = 0;
      for (let y = H - 2; y > 0; y--) { if (GROUND[blocks[idx(lx, y, lz)]]) { ground = y; break; } }
      let top = y0;
      if (m >= BLEND0) top = Math.round(y0 + (Math.max(ground, SEA - 2) - y0) * ((m - BLEND0 + 1) / (CASTLE_RAD - BLEND0 + 2)));
      const moat = m >= MOAT0 && m <= MOAT1;
      for (let y = 1; y < H - 1; y++) {
        const i = idx(lx, y, lz);
        if (moat) {
          if (y <= y0 - 5) { if (!blocks[i] || blocks[i] === B.water) blocks[i] = B.stone; }
          else if (y === y0 - 4) blocks[i] = B.dirt;
          else if (y <= y0 - 1) blocks[i] = B.water;
          else blocks[i] = 0;
        } else if (y < top - 3) { if (!blocks[i] || blocks[i] === B.water) blocks[i] = B.stone; }
        else if (y < top) blocks[i] = B.dirt;
        else if (y === top) blocks[i] = top < SEA ? B.sand : B.grass;
        else if (y <= Math.max(top, ground) + 16 || y <= y0 + 34) { blocks[i] = y <= SEA ? B.water : 0; }
        if (y > top || moat) meta[i] = 0;
      }
      // some grass and flowers on the open ground
      if (!moat && top > SEA && m >= WALL + 1 && hash3(x0 + lx, 1, z0 + lz, site.seed) < 0.12) blocks[idx(lx, top + 1, lz)] = B.tall_grass;
    }
    // the castle itself
    const list = castlePlan(g, site).buckets.get(`${cx},${cz}`);
    if (list) for (let j = 0; j < list.length; j += 2) { const i = list[j], v = list[j + 1]; blocks[i] = v & 255; meta[i] = v >> 8; }
    // grass in the town grows tall grass and the odd flower (only on bare grass)
    for (let lz = 0; lz < CS; lz++) for (let lx = 0; lx < CS; lx++) {
      const dx = x0 + lx - site.x, dz = z0 + lz - site.z, m = Math.max(Math.abs(dx), Math.abs(dz));
      if (m > WALL - 3) continue;
      const i = idx(lx, y0, lz), a = idx(lx, y0 + 1, lz);
      if (blocks[i] !== B.grass || blocks[a]) continue;
      const r = hash3(x0 + lx, 2, z0 + lz, site.seed);
      if (r < 0.1) blocks[a] = B.tall_grass; else if (r < 0.115) blocks[a] = B.yellow_flower;
    }
  }
}
/** Solid blocks that count as the ground (not tree trunks or leaves). */
const GROUND = new Uint8Array(256);
for (let i = 1; i < 256; i++) GROUND[i] = isSolid[i] && BLOCKS[i] && !/_log$|_leaves$/.test(BLOCKS[i].key) ? 1 : 0;
