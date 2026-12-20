// Cities: a walled town 111 blocks across on a 6 x 6 grid of lots with 3-wide streets between them.
// The four middle lots are the plaza (a fountain, gardens, benches). Round it stand the grand
// buildings (Town Hall with its clock, Library Tower, Hotel, Market Hall, apartment blocks, a
// Mansion); the outer lots have townhouses, shops, towers, farms and parks. Planned once per city
// region from the seed (villages.ts); vbuild.ts builds it chunk by chunk.

import { hash3, rng } from '../noise';
import type { Generator } from './gen';
import { H, SEA } from './gen';
import { structuresNear } from './structures';
import { Folk, HouseKind, Job, JOBS, Village, facing, styleFor, styleMats } from './vcommon';
import { REGION, folkFor, grow, mainJob, makeFarm, makeHouse, settleKey } from './villages';
import { addHairdresser } from './salon';

const FIRST = ['Sunny', 'Maple', 'Willow', 'Clover', 'Honey', 'Silver', 'Golden', 'Amber', 'Rose', 'Pebble', 'Fern', 'Bright', 'Merry', 'Starry',
  'Misty', 'Cherry', 'Apple', 'Thistle', 'Bramble', 'Copper', 'Breezy', 'Lark', 'Robin', 'Acorn', 'Bluebell', 'Hazel', 'Puddle', 'Cobble', 'Marble', 'Lantern'];
const LAST = ['brook', 'ford', 'field', 'haven', 'ton', 'vale', 'wick', 'bury', ' Harbour', ' Hollow', ' Crossing', ' Springs', 'dale', 'mere', 'stead',
  ' Heights', ' Falls', ' Meadows', ' Bay', 'gate', ' Green', ' Town', ' Cove', ' Hill'];
export function cityName(seed: number, rx: number, rz: number) {
  return FIRST[Math.floor(hash3(rx, 991, rz, seed) * FIRST.length)] + LAST[Math.floor(hash3(rx, 992, rz, seed) * LAST.length)];
}

/** Lots per side, the lot-to-lot pitch, and the city's width inside its wall (streets on both edges). */
export const LOTS = 6, PITCH = 18, SPAN = LOTS * PITCH + 3;

export function planCity(gen: Generator, rx: number, rz: number): Village | null {
  const M = 82, s = gen.seed;
  // the first pass wants fairly even, dry land; a second pass takes rougher (more levelling, behind walls)
  for (let k = 0; k < 128; k++) {
    const rough = k >= 64, maxWet = rough ? 64 : 40, maxRange = rough ? 22 : 16;
    const cx = rx * REGION + M + Math.floor(hash3(rx, 931 + (k & 63) * 5 + (rough ? 1 : 0), rz, s) * (REGION - 2 * M));
    const cz = rz * REGION + M + Math.floor(hash3(rx, 932 + (k & 63) * 5 + (rough ? 1 : 0), rz, s) * (REGION - 2 * M));
    if (gen.height(cx, cz) <= SEA) continue;
    // a quick look first (5 x 5 samples), so most spots are turned down cheaply
    let qlo = 999, qhi = -999, qwet = 0;
    for (let dz = -56; dz <= 56; dz += 28) for (let dx = -56; dx <= 56; dx += 28) { const h = gen.height(cx + dx, cz + dz); if (h <= SEA) qwet++; else { qlo = Math.min(qlo, h); qhi = Math.max(qhi, h); } }
    if (qwet > (rough ? 8 : 5) || qhi - qlo > maxRange + 8) continue;
    // mostly dry, not too uneven: the city is levelled to the middle height (fill below, cut above)
    const dry: number[] = [];
    let wet = 0, bad = false;
    for (let dz = -56; dz <= 56 && !bad; dz += 8) for (let dx = -56; dx <= 56; dx += 8) {
      const h = gen.height(cx + dx, cz + dz);
      if (h <= SEA) { if (++wet > maxWet) { bad = true; break; } } else dry.push(h);
    }
    if (bad) continue;
    dry.sort((a, b) => a - b);
    const lo = dry[Math.floor(dry.length * 0.1)], hi = dry[Math.floor(dry.length * 0.9)];
    if (hi - lo > maxRange) continue;
    const Y = Math.max(SEA + 1, dry[dry.length >> 1]);
    if (Y > H - 34) continue; // room for 5 storeys and a clock tower
    if (structuresNear(gen, s, 0, cx - 72, cz - 72, cx + 72, cz + 72).length) continue;
    return layout(gen, rx, rz, cx, cz, Y);
  }
  return null;
}

function layout(gen: Generator, rx: number, rz: number, cx: number, cz: number, Y: number): Village {
  const s = gen.seed, rnd = rng(Math.floor(hash3(rx, 933, rz, s) * 0x7fffffff));
  const bio = gen.biome(cx, cz) as string;
  const style = styleFor(bio, hash3(rx, 905, rz, s));
  const m = styleMats(style, 0);
  const ox = cx - 55, oz = cz - 55;
  const xs = Array.from({ length: LOTS + 1 }, (_, k) => ox + PITCH * k + 1), zs = Array.from({ length: LOTS + 1 }, (_, k) => oz + PITCH * k + 1);
  const v: Village = {
    key: settleKey(rx, rz), x: cx, z: cz, y: Y, desert: style === 'desert', bio, style, city: true, name: cityName(s, rx, rz),
    seed: Math.floor(hash3(rx, 904, rz, s) * 0x7fffffff), houses: [], farms: [], folk: [],
    water: { x: cx + 6, y: Y + 1, z: cz, fx: cx + 3, fz: cz },
    minX: ox - 16, maxX: ox + SPAN + 15, minZ: oz - 16, maxZ: oz + SPAN + 15, ringR: 6.5, paths: [], lamps: [],
    grid: { xs, zs, x0: ox - 1, z0: oz - 1, x1: ox + SPAN, z1: oz + SPAN },
  };
  void m;

  // ---- what goes on each lot
  const shuffle = <T>(a: T[]) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  type Lot = HouseKind | 'farm' | 'park';
  const inner: Lot[] = shuffle(['townhall', 'libtower', 'market', 'hotel', 'apartment', 'apartment', 'mansion', 'shop', 'shop', 'tower', 'smithy', 'park']);
  const outer: Lot[] = shuffle(['apartment', 'apartment', 'tower', 'farm', 'farm', 'park', 'shop', 'shop', 'hotel',
    'townhouse', 'townhouse', 'townhouse', 'townhouse', 'townhouse', 'townhouse', 'townhouse', 'townhouse', 'townhouse', 'townhouse', 'smithy']);
  const lots: { i: number; j: number; kind: Lot }[] = [];
  for (let j = 0; j < LOTS; j++) for (let i = 0; i < LOTS; i++) {
    if (i >= 2 && i <= 3 && j >= 2 && j <= 3) continue; // the plaza
    const isInner = i >= 1 && i <= 4 && j >= 1 && j <= 4;
    lots.push({ i, j, kind: (isInner ? inner : outer).pop()! });
  }
  // the Town Hall looks straight onto the plaza
  const th = lots.find(l => l.kind === 'townhall')!, edge = lots.find(l => (l.i === 1 || l.i === 4) !== (l.j === 1 || l.j === 4) && l.i >= 1 && l.i <= 4 && l.j >= 1 && l.j <= 4)!;
  if (!((th.i === 1 || th.i === 4) !== (th.j === 1 || th.j === 4))) [th.kind, edge.kind] = [edge.kind, th.kind];

  for (const lot of lots) {
    const lx = ox + PITCH * lot.i + 10, lz = oz + PITCH * lot.j + 10;
    let dx = cx - lx, dz = cz - lz;
    if (Math.abs(dx) === Math.abs(dz)) { if (hash3(lot.i, 934, lot.j, s) < 0.5) dz = 0; else dx = 0; }
    const dir = facing(dx, dz);
    const nx = [0, -1, 0, 1][dir], nz = [1, 0, -1, 0][dir], tx = nz !== 0 ? 1 : 0, tz = nx !== 0 ? 1 : 0;
    /** Centre for a w x d building whose front is `front` blocks from the lot's centre. */
    const put = (kind: HouseKind, along = 0, front = 6) => {
      const d = kind === 'townhouse' ? 9 : kind === 'townhall' ? 13 : kind === 'hotel' ? 13 : kind === 'libtower' ? 11 : kind === 'tower' ? 9 : kind === 'shop' ? 9 : kind === 'smithy' ? 6 : 11;
      const sh = front - Math.floor((d - 1) / 2);
      const h = makeHouse(gen, v, kind, lx + nx * sh + tx * along, lz + nz * sh + tz * along, dir, styleMats(style, hash3(lx, 9, lz, v.seed)), Y, 3);
      v.houses.push(h);
    };
    switch (lot.kind) {
      case 'park': break;
      case 'farm': v.farms.push(makeFarm(gen, v, lx + nx * 3, lz + nz * 3, dir, Y)); break;
      case 'townhouse': put('townhouse', -4); put('townhouse', 4); break;
      case 'mansion': put('mansion', 0, 3); break;
      default: put(lot.kind);
    }
  }

  // ---- who lives where: around 60 folk, every job
  const want: Partial<Record<HouseKind, number>> = { apartment: 8, hotel: 4, townhall: 2, libtower: 2, tower: 1, market: 2, shop: 2, mansion: 4, smithy: 2 };
  const weights: [Job, number][] = [['farmer', 0.2], ['smith', 0.12], ['librarian', 0.14], ['shepherd', 0.14], ['fisher', 0.14], ['builder', 0.26]];
  const pick = (): Job => { let r = rnd(); for (const [j, w] of weights) { r -= w; if (r < 0) return j; } return 'builder'; };
  const have = new Set<Job>();
  const add = (job: Job, hi: number) => { const h = v.houses[hi]; h.jobs.push(job); have.add(job); v.folk.push(folkFor(v, job, hi, h.jobs.length - 1)); };
  v.houses.forEach((h, i) => {
    const n = h.kind === 'townhouse' ? 1 + (rnd() < 0.6 ? 1 : 0) : want[h.kind] ?? 1;
    const main = h.kind === 'market' ? 'farmer' : mainJob(h.kind);
    for (let k = 0; k < n; k++) add(k === 0 && main ? main : pick(), i);
  });
  for (const j of JOBS) if (!have.has(j)) add(j, v.houses.findIndex(h => h.kind === 'apartment'));
  // a city has at least 50 people: fill spare flats if it's short
  for (let k = 0; v.folk.length < 50 && k < 200; k++) {
    const hi = v.houses.findIndex(h => h.jobs.length < h.rests.length && (h.kind === 'apartment' || h.kind === 'hotel'));
    if (hi < 0) break;
    add(pick(), hi);
  }
  addHairdresser(v);
  for (const p of v.houses) grow(v, p, 3);
  void (null as unknown as Folk);
  return v;
}

/** Dev/testing: how many buildings a city plan has (two townhouses on a lot count as two). */
export const cityBuildings = (v: Village) => v.houses.length;
