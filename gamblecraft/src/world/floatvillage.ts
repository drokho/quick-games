// Floating villages: in an Abyss (abyss.ts) the village hovers in the hole, 18 blocks under the rim. A round
// middle island holds the lantern pillar (the "well" folk meet at); every house, the Mansion and each farm
// has an island of its own (grass, dirt, then rock tapering to a point underneath, roots and Glow Vines
// dangling), joined to the middle by a plank bridge with fence rails, and one or two long bridges climb
// from the middle island up to the rim, so you (and the folk) can walk in and out.
//
// It's an ordinary Village plan (villagers.ts runs the folk as usual) whose style is 'abyss'; the islands
// and bridges are kept beside it here. Every bridge is a straight line from a porch to the middle, so the
// folk's routes (hubLeg: in along a bridge, round the pillar, out along another) never leave the planks.
// Each chunk builds only the islands, bridges and buildings that reach into it, from the plan alone.

import { B, isSolid } from '../blocks';
import { hash3, rng } from '../noise';
import type { Generator } from './gen';
import { CS, H, SEA, idx } from './gen';
import { structuresNear } from './structures';
import { ABYSS_WATER, Abyss, edgeDepth, regionAbyss } from './abyss';
import { FARM_D, FARM_W, House, HouseKind, Job, JOBS, Place, SIZES, Village, XZ, facing, stepMeta, styleMats } from './vcommon';
import { folkFor, grow, mainJob, makeFarm, makeHouse, settleKey } from './villages';
import { addHairdresser } from './salon';
import { drawPlaces } from './vbuild';

/** An island: its core box (always island; a ragged rim of 1-3 more round it), or a round one (r > 0). */
interface Island { x0: number; z0: number; x1: number; z1: number; cx: number; cz: number; r: number; y: number }
/** A bridge: its middle line's cells and the floor height at each; rim bridges end on the land. */
interface Bridge { cells: XZ[]; hh: number[]; rim: boolean; x0: number; z0: number; x1: number; z1: number }
interface FloatPlan { a: Abyss; islands: Island[]; bridges: Bridge[] }
const plans = new WeakMap<Village, FloatPlan>();
/** Dev/testing: why the last abyss got no village. */
export let floatWhy = '';
/** Dev/testing: how often the folk stopped at an edge, and how many fell (and were put back home). */
export const floatStats = { edgeStops: 0, fell: 0 };
/** The middle island's radius, and the walk round the pillar. */
const RC = 7, RING = 3.6;

// ---------------------------------------------------------------- shapes
const rag = (x: number, z: number, s: number) => 1 + 2.2 * hash3(x >> 1, 31, z >> 1, s);
/** How far a column is outside an island's core (0 inside it). */
function outOf(i: Island, x: number, z: number) {
  if (i.r) return Math.max(0, Math.hypot(x - i.cx, z - i.cz) - i.r);
  const dx = Math.max(i.x0 - x, 0, x - i.x1), dz = Math.max(i.z0 - z, 0, z - i.z1);
  return Math.hypot(dx, dz);
}
const onIsland = (i: Island, x: number, z: number, s: number) => { const d = outOf(i, x, z); return d === 0 || d <= rag(x, z, s); };
/** How far in from the island's edge (for the underside: deeper in the middle). */
function inward(i: Island, x: number, z: number) {
  if (i.r) return i.r - Math.hypot(x - i.cx, z - i.cz);
  const d = outOf(i, x, z);
  return d > 0 ? -d : Math.min(x - i.x0, i.x1 - x, z - i.z0, i.z1 - z);
}
function islandAt(p: FloatPlan, x: number, z: number, s: number): Island | null {
  for (const i of p.islands) if (x >= i.x0 - 4 && x <= i.x1 + 4 && z >= i.z0 - 4 && z <= i.z1 + 4 && onIsland(i, x, z, s)) return i;
  return null;
}
/** Does a segment come within `pad` of a box? (sampled every half block: boxes here are big) */
function segHitsBox(ax: number, az: number, bx: number, bz: number, x0: number, z0: number, x1: number, z1: number, pad: number) {
  const n = Math.ceil(Math.hypot(bx - ax, bz - az) * 2) + 1;
  for (let k = 0; k <= n; k++) {
    const x = ax + (bx - ax) * k / n, z = az + (bz - az) * k / n;
    if (x >= x0 - pad && x <= x1 + pad && z >= z0 - pad && z <= z1 + pad) return true;
  }
  return false;
}
/** Cells of a line from a to b (each once, in order). */
function lineCells(x0: number, z0: number, x1: number, z1: number): XZ[] {
  const len = Math.hypot(x1 - x0, z1 - z0), sx = (x1 - x0) / (len || 1), sz = (z1 - z0) / (len || 1);
  const out: XZ[] = [];
  for (let t = 0; t <= len; t += 0.5) {
    const x = Math.round(x0 + sx * t), z = Math.round(z0 + sz * t), l = out[out.length - 1];
    if (!l || l[0] !== x || l[1] !== z) out.push([x, z]);
  }
  return out;
}
function bridgeBox(b: Bridge) {
  for (const [x, z] of b.cells) { b.x0 = Math.min(b.x0, x - 3); b.x1 = Math.max(b.x1, x + 3); b.z0 = Math.min(b.z0, z - 3); b.z1 = Math.max(b.z1, z + 3); }
}

// ---------------------------------------------------------------- planning
/** The village of an abyss region: undefined when the region has no abyss (plan as usual), null when the
 *  abyss is too small or nothing fits. Called first by villages.ts plan(). */
export function planFloating(gen: Generator, rx: number, rz: number): Village | null | undefined {
  const a = regionAbyss(gen, rx, rz);
  if (!a) return undefined;
  floatWhy = '';
  if (a.r < 40) { floatWhy = 'small'; return null; } // a small abyss has no village (just the loose islets)
  const s = gen.seed, rnd = rng(Math.floor(hash3(rx, 1903, rz, s) * 0x7fffffff));
  const vy = a.lip - 18, m = styleMats('abyss', 0);
  const v: Village = {
    key: settleKey(rx, rz), x: a.x, z: a.z, y: vy, desert: false, bio: 'abyss', style: 'abyss', city: false, name: '',
    seed: Math.floor(hash3(rx, 1904, rz, s) * 0x7fffffff),
    houses: [], farms: [], water: null, folk: [], minX: a.x - RC - 4, maxX: a.x + RC + 4, minZ: a.z - RC - 4, maxZ: a.z + RC + 4,
    ringR: RING, paths: [], lamps: [], grid: null,
  };
  const plan: FloatPlan = { a, islands: [{ x0: a.x - RC, z0: a.z - RC, x1: a.x + RC, z1: a.z + RC, cx: a.x, cz: a.z, r: RC, y: vy }], bridges: [] };
  const inHole = (x: number, z: number, deep: number) => edgeDepth(gen, a, x, z) >= deep;
  const boxFree = (x0: number, z0: number, x1: number, z1: number) =>
    plan.islands.every(i => x1 + 6 < i.x0 || x0 - 6 > i.x1 || z1 + 6 < i.z0 || z0 - 6 > i.z1)
    && plan.bridges.every(b => !b.cells.some(([x, z]) => x >= x0 - 4 && x <= x1 + 4 && z >= z0 - 4 && z <= z1 + 4 && !onIsland(plan.islands[0], x, z, v.seed)));
  const lineFree = (ax: number, az: number, bx: number, bz: number, skip: Island | null) =>
    plan.islands.every((i, k) => k === 0 || i === skip || !segHitsBox(ax, az, bx, bz, i.x0, i.z0, i.x1, i.z1, 5));

  // one or two long bridges up to the rim (first, so the islands keep out of their way)
  const a0 = rnd() * Math.PI * 2;
  for (const da of [Math.PI * 0.5, -Math.PI * 0.5]) {
    for (const j of [0, 0.15, -0.15, 0.3, -0.3]) {
      const ang = a0 + da + j, ca = Math.cos(ang), sa = Math.sin(ang);
      let d = RC - 1;
      while (d < a.r + 20 && edgeDepth(gen, a, Math.round(a.x + ca * d), Math.round(a.z + sa * d)) > -4) d++;
      const ex = Math.round(a.x + ca * d), ez = Math.round(a.z + sa * d);
      const cells = lineCells(Math.round(a.x + ca * (RC - 1)), Math.round(a.z + sa * (RC - 1)), ex, ez);
      const hEnd = Math.min(H - 6, gen.height(ex, ez));
      if (hEnd < vy || cells.length < 8) continue;
      // climb from the island to the rim (no faster than a block a cell), then on over the edge
      const n = cells.length, rate = Math.min(1, (hEnd - vy) / Math.max(1, n - 6));
      const hh = cells.map((_, i) => Math.min(hEnd, vy + Math.round(i * rate)));
      for (let k = 1; hh[hh.length - 1] < hEnd && k < 14; k++) { const c: XZ = [Math.round(ex + ca * k), Math.round(ez + sa * k)]; cells.push(c); hh.push(Math.min(hEnd, hh[hh.length - 1] + 1)); }
      // and three more cells onto the land
      const [lx, lz] = cells[cells.length - 1];
      for (let k = 1; k <= 3; k++) { cells.push([Math.round(lx + ca * k), Math.round(lz + sa * k)]); hh.push(hEnd); }
      const b: Bridge = { cells, hh, rim: true, x0: 1e9, z0: 1e9, x1: -1e9, z1: -1e9 };
      bridgeBox(b);
      plan.bridges.push(b);
      break;
    }
  }
  if (!plan.bridges.length) { floatWhy = 'no rim bridge'; return null; }

  // which places: the Mansion first, then the workshops, cottages and farms
  const kinds: HouseKind[] = ['farmhouse', 'smithy', 'library', 'hut'];
  const n = 5 + Math.floor(rnd() * 3);
  while (kinds.length < n) kinds.push('cottage');
  for (let i = kinds.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [kinds[i], kinds[j]] = [kinds[j], kinds[i]]; }
  // the Mansion, a farm and a cottage (the hairdresser's salon) first, so they surely fit; a second farm last
  const ci = kinds.indexOf('cottage');
  kinds.splice(ci, 1);
  const items: (HouseKind | 'farm')[] = ['mansion', 'farm', 'cottage', ...kinds];
  if (rnd() < 0.5) items.push('farm');

  const place = (kind: HouseKind | 'farm', ang0: number): boolean => {
    const [w, d] = kind === 'farm' ? [FARM_W, FARM_D] : SIZES[kind];
    // near its own angle first, then anywhere round (a second ring farther out, where there's room)
    for (const j of [0, 0.12, -0.12, 0.25, -0.25, 0.4, -0.4, ...Array.from({ length: 23 }, (_, q) => ((q + 1) / 24) * Math.PI * 2)]) {
      const ang = ang0 + j, ca = Math.cos(ang), sa = Math.sin(ang);
      for (let r0 = RC + 4 + Math.max(w, d) / 2; r0 < a.r - 6; r0 += 1.5) {
        const hx = Math.round(a.x + ca * r0), hz = Math.round(a.z + sa * r0), dir = facing(a.x - hx, a.z - hz);
        const off = kind === 'mansion' ? 1 : Math.round(hash3(hx, 1905, hz, s) * 4) - 2;
        const y = vy + off;
        let p: Place;
        if (kind === 'farm') p = makeFarm(gen, v, hx, hz, dir, y);
        else p = makeHouse(gen, v, kind, hx, hz, dir, m, y, 4);
        // the island's core: the footprint and the porch (the Mansion's garden is between), and 2 more round
        const x0 = Math.min(p.minX, p.porch[0]) - 2, x1 = Math.max(p.maxX, p.porch[0]) + 2, z0 = Math.min(p.minZ, p.porch[1]) - 2, z1 = Math.max(p.maxZ, p.porch[1]) + 2;
        if (!inHole(x0 - 3, z0 - 3, 4) || !inHole(x1 + 3, z0 - 3, 4) || !inHole(x0 - 3, z1 + 3, 4) || !inHole(x1 + 3, z1 + 3, 4)) break; // too near the wall: farther won't do
        if (!boxFree(x0, z0, x1, z1)) continue;
        const isl: Island = { x0, z0, x1, z1, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, r: 0, y };
        // the bridge: from the porch straight to the middle
        if (!lineFree(p.porch[0] + 0.5, p.porch[1] + 0.5, a.x + 0.5, a.z + 0.5, isl)) continue;
        const cells = lineCells(p.porch[0], p.porch[1], a.x, a.z);
        while (cells.length && Math.hypot(cells[cells.length - 1][0] - a.x, cells[cells.length - 1][1] - a.z) < RC - 2) cells.pop();
        // (bridges fan out from the middle island: off it, they keep 3.5 apart)
        if (cells.some(([cx, cz]) => !onIsland(plan.islands[0], cx, cz, v.seed) && plan.bridges.some(b => b.cells.some(([bx, bz]) => Math.hypot(bx - cx, bz - cz) < 3.5)))) continue;
        plan.islands.push(isl);
        const br: Bridge = { cells, hh: [], rim: false, x0: 1e9, z0: 1e9, x1: -1e9, z1: -1e9 };
        // flat over each island, a ramp between (a block a cell at most)
        const offI = cells.map(([x, z]) => !onIsland(isl, x, z, v.seed) && !onIsland(plan.islands[0], x, z, v.seed));
        const s0 = offI.indexOf(true), s1 = offI.lastIndexOf(true);
        br.hh = cells.map((_, i) => i <= s0 ? y : i >= s1 ? vy : Math.round(y + (vy - y) * (i - s0) / Math.max(1, s1 - s0)));
        bridgeBox(br);
        plan.bridges.push(br);
        if (kind === 'farm') v.farms.push(p as typeof v.farms[number]); else v.houses.push(p as House);
        return true;
      }
    }
    return false;
  };
  // round the middle in turn, the Mansion first (opposite the gaps the rim bridges left)
  const rims = plan.bridges.map(b => { const c = b.cells[b.cells.length - 1]; return Math.atan2(c[1] - a.z, c[0] - a.x); });
  items.forEach((it, i) => {
    let ang = a0 + (i / items.length) * Math.PI * 2 + (rnd() - 0.5) * 0.15;
    for (const t of rims) { const d = Math.atan2(Math.sin(ang - t), Math.cos(ang - t)); if (Math.abs(d) < 0.4) ang = t + (d < 0 ? -0.4 : 0.4); }
    if (!place(it, ang) && it === 'mansion') v.houses.length = 0; // (no Mansion, no village)
  });
  if (!v.houses.length || v.houses[0].kind !== 'mansion') { floatWhy = 'no mansion'; return null; }
  if (v.houses.length < 4 || !v.houses.some(h => h.kind === 'cottage') || !v.farms.length) { floatWhy = `few: ${v.houses.map(h => h.kind)} farms ${v.farms.length}`; return null; }

  // who lives where (as in villages.ts): each house 1 or 2 folk, the Mansion 3 or 4; every job is someone's
  const have = new Set<Job>();
  const add = (job: Job, hi: number) => { const h = v.houses[hi]; h.jobs.push(job); have.add(job); v.folk.push(folkFor(v, job, hi, h.jobs.length - 1)); };
  v.houses.forEach((h, i) => {
    const main = mainJob(h.kind) ?? (['farmer', 'shepherd', 'builder'] as Job[])[Math.floor(rnd() * 3)];
    add(main, i);
    if (h.kind === 'mansion') { add(JOBS[Math.floor(rnd() * 6)], i); add(JOBS[Math.floor(rnd() * 6)], i); if (rnd() < 0.5) add(JOBS[Math.floor(rnd() * 6)], i); }
    else if (rnd() < 0.45) add(h.kind === 'cottage' ? (['farmer', 'shepherd', 'builder'] as Job[])[Math.floor(rnd() * 3)] : main, i);
  });
  for (const j of JOBS) if (!have.has(j)) {
    let q = v.houses.findIndex(h => h.kind === 'cottage' && h.jobs.length < 2);
    if (q < 0) q = v.houses.findIndex(h => h.jobs.length < h.rests.length);
    add(j, q >= 0 ? q : 0);
  }
  addHairdresser(v);

  // the area: every island and bridge (and room round them)
  for (const p of [...v.houses, ...v.farms]) grow(v, p, 4);
  for (const i of plan.islands) { v.minX = Math.min(v.minX, i.x0 - 4); v.maxX = Math.max(v.maxX, i.x1 + 4); v.minZ = Math.min(v.minZ, i.z0 - 4); v.maxZ = Math.max(v.maxZ, i.z1 + 4); }
  for (const b of plan.bridges) { v.minX = Math.min(v.minX, b.x0); v.maxX = Math.max(v.maxX, b.x1); v.minZ = Math.min(v.minZ, b.z0); v.maxZ = Math.max(v.maxZ, b.z1); }
  const X0 = rx * 288, Z0 = rz * 288;
  if (v.minX < X0 + 8 || v.maxX > X0 + 288 - 9 || v.minZ < Z0 + 8 || v.maxZ > Z0 + 288 - 9) { floatWhy = 'region'; return null; }
  if (structuresNear(gen, s, 0, v.minX - 6, v.minZ - 6, v.maxX + 6, v.maxZ + 6).length) { floatWhy = 'structure'; return null; }
  plans.set(v, plan);
  return v;
}

// ---------------------------------------------------------------- building
/** Build the part of a floating village inside chunk (cx, cz) (villages.ts villageChunk). */
export function drawFloatingVillage(gen: Generator, v: Village, cx: number, cz: number, blocks: Uint8Array, meta: Uint8Array) {
  const p = plans.get(v);
  if (!p) return;
  const X0 = cx * CS, Z0 = cz * CS, X1 = X0 + CS - 1, Z1 = Z0 + CS - 1, s = v.seed;
  const set = (x: number, y: number, z: number, id: number, m = 0) => {
    x -= X0; z -= Z0;
    if (x < 0 || x >= CS || z < 0 || z >= CS || y < 1 || y >= H - 1) return;
    const i = idx(x, y, z); blocks[i] = id; meta[i] = m;
  };
  const get = (x: number, y: number, z: number) => blocks[idx(x - X0, y, z - Z0)];
  const m = styleMats('abyss', 0);
  const nearBridge = (x: number, z: number, r: number) => p.bridges.some(b => x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1 && b.cells.some(([bx, bz]) => Math.abs(bx - x) + Math.abs(bz - z) <= r));

  // the islands
  for (const isl of p.islands) {
    if (isl.x1 + 4 < X0 || isl.x0 - 4 > X1 || isl.z1 + 4 < Z0 || isl.z0 - 4 > Z1) continue;
    const maxDep = Math.max(4, Math.min(14, isl.y - ABYSS_WATER - 4));
    for (let z = Math.max(Z0, isl.z0 - 4); z <= Math.min(Z1, isl.z1 + 4); z++) for (let x = Math.max(X0, isl.x0 - 4); x <= Math.min(X1, isl.x1 + 4); x++) {
      if (!onIsland(isl, x, z, s)) continue;
      const q = inward(isl, x, z), y = isl.y;
      const dep = Math.max(2, Math.min(maxDep, Math.round(2 + (q + 2.5) * 1.25 + hash3(x, 41, z, s) * 2)));
      for (let k = 0; k <= dep; k++) {
        const r = hash3(x, y - k, z, s + 3);
        set(x, y - k, z, k === 0 ? B.grass : k <= 3 ? B.dirt : k === dep ? (r < 0.5 ? B.cobble : B.stone)
          : r < 0.03 ? B.coal_ore : r < 0.045 ? B.iron_ore : r < 0.2 ? B.mossy_cobble : B.stone);
      }
      for (let k = 1; k <= 6; k++) set(x, y + k, z, 0);
      // roots and Glow Vines hanging underneath
      const hr = hash3(x, 42, z, s);
      if (hr < 0.16) { const n = 1 + Math.floor(hash3(x, 43, z, s) * 5); for (let k = 1; k <= n; k++) set(x, y - dep - k, z, hr < 0.04 ? B.glow_vine : B.vines); }
      // a fence round the edge (but not across a bridge), grass and flowers
      const edge = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => !onIsland(isl, x + dx, z + dz, s));
      if (edge && !nearBridge(x, z, 2)) {
        set(x, y + 1, z, B.fence);
        if (hash3(x, 44, z, s) < 0.07) { set(x, y + 2, z, B.fence); set(x, y + 3, z, B.hanging_lamp, 0); }
      } else if (!edge) {
        const r = hash3(x, 45, z, s);
        if (r < 0.14) set(x, y + 1, z, B.tall_grass);
        else if (r < 0.17) set(x, y + 1, z, [B.blue_flower, B.daisy, B.yellow_flower][Math.floor(hash3(x, 46, z, s) * 3)]);
      }
    }
  }

  // the bridges: three planks wide, fence rails, lamp posts
  for (const b of p.bridges) {
    if (b.x1 < X0 || b.x0 > X1 || b.z1 < Z0 || b.z0 > Z1) continue;
    const n = b.cells.length;
    b.cells.forEach(([x, z], i) => {
      const hh = b.hh[i];
      const nx = b.cells[Math.min(n - 1, i + 1)][0] - b.cells[Math.max(0, i - 1)][0], nz = b.cells[Math.min(n - 1, i + 1)][1] - b.cells[Math.max(0, i - 1)][1];
      const alongX = Math.abs(nx) >= Math.abs(nz);
      // a step where it rises (the low side toward the lower cell)
      const lo = i > 0 && b.hh[i - 1] === hh - 1 ? b.cells[i - 1] : i < n - 1 && b.hh[i + 1] === hh - 1 ? b.cells[i + 1] : null;
      for (let k = -2; k <= 2; k++) {
        const px = alongX ? x : x + k, pz = alongX ? z + k : z;
        if (px < X0 || px > X1 || pz < Z0 || pz > Z1) continue;
        const isl = islandAt(p, px, pz, s);
        if (isl && Math.abs(isl.y - hh) <= 1) continue; // on an island: walk on its grass
        const e = edgeDepth(gen, p.a, px, pz), g = e < 1 ? gen.height(px, pz) : -1;
        if (b.rim && g >= 0 && e < -1 && Math.abs(k) === 2 && g >= hh) { for (let y = g + 1; y <= g + 3; y++) if (get(px, y, pz) && !isSolid[get(px, y, pz)]) set(px, y, pz, 0); continue; }
        // over the land at the rim: a footing under it; into the rock: cut a way through
        if (g >= 0) { if (g < hh && e < 0) for (let y = Math.max(1, g + 1); y < hh; y++) set(px, y, pz, B.stone_bricks); }
        const rail = Math.abs(k) === 2;
        set(px, hh, pz, rail ? B.pine_log : lo && !rail ? m.pathSteps : (i % 5 === 0 ? B.oak_planks : B.pine_planks), lo && !rail ? stepMeta(facing(lo[0] - x, lo[1] - z)) : 0);
        for (let y = hh + 1; y <= Math.max(hh + 3, g + 2); y++) set(px, y, pz, 0);
        if (rail) {
          set(px, hh + 1, pz, B.fence);
          if (i % 6 === 3 && (k > 0) === (Math.floor(i / 6) % 2 === 0)) { set(px, hh + 2, pz, B.fence); set(px, hh + 3, pz, B.hanging_lamp, 0); }
        }
        // a rope or two hanging under the long bridges
        if (!rail && b.rim && k === 0 && i % 4 === 2 && e > 0) for (let y = hh - 1; y >= hh - 3; y--) set(px, y, pz, B.vines);
      }
    });
  }

  // the houses and farms (vbuild.ts), on the islands
  drawPlaces(gen, v, cx, cz, blocks, meta, (x, z) => islandAt(p, x, z, s)?.y ?? v.y);
  for (const f of v.farms) {
    // (vbuild puts the farm's doormat at sea level at least: put it on the island)
    if (f.y < SEA && f.porch[0] >= X0 && f.porch[0] <= X1 && f.porch[1] >= Z0 && f.porch[1] <= Z1) { set(f.porch[0], SEA, f.porch[1], 0); set(f.porch[0], f.y, f.porch[1], m.path[0]); }
  }

  // the middle: a slate pillar with a lamp on top, lanterns and benches (the folk meet round it)
  if (v.x + 4 >= X0 && v.x - 4 <= X1 && v.z + 4 >= Z0 && v.z - 4 <= Z1) {
    const y = v.y, X = v.x, Z = v.z;
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) if (dx * dx + dz * dz <= 5) set(X + dx, y, Z + dz, (dx + dz) & 1 ? B.polished_slate : B.stone_bricks);
    for (let k = 1; k <= 4; k++) set(X, y + k, Z, B.polished_slate);
    set(X, y + 5, Z, B.lamp);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { set(X + dx, y + 4, Z + dz, B.hanging_lamp, 1); set(X + dx, y + 1, Z + dz, B.planter, 1 + ((dx + 2 * dz + 3) % 6)); }
  }
}

// ---------------------------------------------------------------- the folk (villagers.ts hooks)
/** Outdoor route in a floating village: in along the bridge to the walk round the pillar, round it, out
 *  along the other bridge. (a and b are points; b is added by the caller.) */
export function hubLeg(v: Village, a: [number, number], b: [number, number]): [number, number][] {
  const cx = v.x + 0.5, cz = v.z + 0.5, R = RING;
  const da = Math.hypot(a[0] - cx, a[1] - cz), db = Math.hypot(b[0] - cx, b[1] - cz);
  if (da < RC - 1 && db < RC - 1) return []; // both on the middle island
  const aa = Math.atan2(a[1] - cz, a[0] - cx), ab = Math.atan2(b[1] - cz, b[0] - cx);
  let d = ab - aa;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  const out: [number, number][] = [];
  const steps = Math.max(1, Math.ceil(Math.abs(d) / (Math.PI / 4)));
  for (let k = 0; k <= steps; k++) { const t = aa + (d * k) / steps; out.push([cx + Math.cos(t) * R, cz + Math.sin(t) * R]); }
  return out;
}
interface FolkBody { x: number; y: number; z: number; vx: number; vy: number; vz: number; onGround: boolean }
type GetFn = (x: number, y: number, z: number) => number;
/** Walking toward (ux, uz): would the next step be off an edge (no ground within 2 blocks under it)? */
export function floatEdge(get: GetFn, b: FolkBody, ux: number, uz: number): boolean {
  if (!b.onGround) return false;
  const x = Math.floor(b.x + ux * 0.8), z = Math.floor(b.z + uz * 0.8), y = Math.floor(b.y + 0.05);
  for (let k = 1; k >= -3; k--) { const id = get(x, y + k, z); if (isSolid[id] || id === B.water || id === B.ladder) return false; }
  floatStats.edgeStops++;
  return true;
}
/** Fell off (into the abyss)? Then home they go (to their spot indoors), as if they'd climbed back up. */
export function fellOff(v: Village, b: FolkBody, rest: [number, number, number], home: House): boolean {
  if (b.y > v.y - 8) return false;
  floatStats.fell++;
  b.x = rest[0] + 0.5; b.z = rest[2] + 0.5; b.y = (home.floorY[rest[1]] ?? home.y) + 1.05;
  b.vx = b.vy = b.vz = 0;
  return true;
}
/** Dev/testing: a floating village's islands and bridges. */
export function floatPlan(v: Village) {
  const p = plans.get(v);
  return p ? { islands: p.islands.map(i => ({ ...i })), bridges: p.bridges.map(b => ({ rim: b.rim, from: b.cells[0], to: b.cells[b.cells.length - 1], n: b.cells.length, y0: b.hh[0], y1: b.hh[b.hh.length - 1] })) } : null;
}
