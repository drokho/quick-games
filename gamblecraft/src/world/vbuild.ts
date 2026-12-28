// Building settlements, one chunk at a time. Every piece of a plan (path, house, farm, lamp, the city's
// streets and walls) knows its own box and is skipped unless it reaches into the chunk being made, so a
// chunk only pays for what's in it. Nothing here reads another chunk: just the plan and the height noise.

import { B, torchMetaFor } from '../blocks';
import { hash3 } from '../noise';
import type { Generator } from './gen';
import { CS, H, SEA, idx } from './gen';
import { LOOT, chestMeta } from './structures';
import { Farm, House, Mats, Seg, Village, XZ, facing, houseFrame, stepMeta, styleMats } from './vcommon';
import { furnishCitySalon, furnishSalon } from './salon';

type SetFn = (x: number, y: number, z: number, id: number, meta?: number) => void;
interface Ctx {
  gen: Generator; v: Village; s: number;
  /** The box being built (inclusive). */
  x0: number; z0: number; x1: number; z1: number;
  set: SetFn;
  /** Walls and roofs also go here (the builder villagers put back missing ones). */
  put: SetFn;
  h(x: number, z: number): number;
}
const hit = (c: Ctx, minX: number, minZ: number, maxX: number, maxZ: number) => maxX >= c.x0 && minX <= c.x1 && maxZ >= c.z0 && minZ <= c.z1;
const bb = (k: string, fb: number) => B[k] ?? fb;
const GLAZED = ['glazed_terracotta', 'glazed_terracotta_red', 'glazed_terracotta_orange', 'glazed_terracotta_yellow', 'glazed_terracotta_white',
  'glazed_terracotta_brown', 'glazed_terracotta_light_gray', 'glazed_terracotta_pink'].map(k => B[k]).filter(x => x !== undefined);
const FLOWERS = () => [B.red_flower, B.yellow_flower, B.blue_flower, B.pink_tulip, B.orange_tulip, B.daisy];

function heights(gen: Generator) {
  const memo = new Map<number, number>();
  return (x: number, z: number) => {
    const k = (x + 32768) * 65536 + (z + 32768);
    let h = memo.get(k);
    if (h === undefined) { h = gen.height(x, z); memo.set(k, h); }
    return h;
  };
}

/** Build the part of a settlement inside chunk (cx, cz). */
export function drawSettlement(gen: Generator, v: Village, cx: number, cz: number, blocks: Uint8Array, meta: Uint8Array) {
  const x0 = cx * CS, z0 = cz * CS;
  const set: SetFn = (x, y, z, id, m = 0) => {
    x -= x0; z -= z0;
    if (x < 0 || x >= CS || z < 0 || z >= CS || y < 1 || y >= H - 1 || id === undefined) return;
    const i = idx(x, y, z);
    blocks[i] = id; meta[i] = m;
  };
  const c: Ctx = { gen, v, s: v.seed, x0, z0, x1: x0 + CS - 1, z1: z0 + CS - 1, set, put: set, h: heights(gen) };
  // fill cave holes just under the ground, so nobody falls through a path into a cave
  const m0 = styleMats(v.style, 0), under = v.desert ? B.sand : B.dirt;
  for (let z = Math.max(z0, v.minZ); z <= Math.min(c.z1, v.maxZ); z++) for (let x = Math.max(x0, v.minX); x <= Math.min(c.x1, v.maxX); x++) {
    const g = c.h(x, z);
    if (g <= SEA) continue;
    for (let y = g - 5; y <= g; y++) { const j = idx(x - x0, y, z - z0); if (blocks[j] === 0) blocks[j] = y === g ? m0.ground : y > g - 3 ? under : B.stone; }
  }
  if (v.city) drawCity(c); else drawVillage(c);
}

/** Walls and roof blocks of a house, as built: [x, y, z, id, meta] in a row (for the builder folk). */
const solids = new WeakMap<House, number[]>();
export function solidOf(gen: Generator, v: Village, h: House): number[] {
  let s = solids.get(h);
  if (s) return s;
  s = [];
  const rec = s;
  const c: Ctx = { gen, v, s: v.seed, x0: h.minX - 3, z0: h.minZ - 3, x1: h.maxX + 3, z1: h.maxZ + 3, set: () => {}, put: (x, y, z, id, m = 0) => { if (id) rec.push(x, y, z, id, m); }, h: heights(gen) };
  drawBuilding(c, h);
  solids.set(h, s);
  return s;
}

// ---------------------------------------------------------------- shared pieces
/** A column's ground brought to height y (filled or cut), clear above it. */
function level(c: Ctx, x: number, z: number, y: number, top: number, fill: number, clear: number) {
  const g = c.h(x, z);
  for (let k = Math.min(g + 1, y); k < y; k++) c.set(x, k, z, fill);
  c.set(x, y, z, top);
  for (let k = y + 1; k <= Math.max(g + 2, y + clear); k++) c.set(x, k, z, 0);
}
/** Cells of a line from a to b (each once, in order). */
function lineCells(x0: number, z0: number, x1: number, z1: number, stop = 0): XZ[] {
  const len = Math.hypot(x1 - x0, z1 - z0), sx = (x1 - x0) / (len || 1), sz = (z1 - z0) / (len || 1);
  const out: XZ[] = [];
  for (let t = 0; t <= len - stop; t += 0.5) {
    const x = Math.round(x0 + sx * t), z = Math.round(z0 + sz * t), l = out[out.length - 1];
    if (!l || l[0] !== x || l[1] !== z) out.push([x, z]);
  }
  return out;
}
/** A walkable path over the cells: never more than one block up or down from one cell to the next (it
 *  cuts into slopes, with steps where it climbs), and plank walkways where it crosses water. */
function pathCells(c: Ctx, cells: XZ[], m: Mats, startY?: number, raise = false, wide = 0) {
  const n = cells.length;
  if (!n) return;
  const g = cells.map(([x, z]) => Math.max(SEA, c.h(x, z)));
  const hh = g.slice();
  if (startY !== undefined) hh[0] = startY;
  if (raise) {
    // a road out of a walled city: from the gate down (or up) to the land, one block a cell
    for (let i = 1; i < n; i++) hh[i] = Math.max(hh[i - 1] - 1, Math.min(hh[i - 1] + 1, g[i]));
  } else {
    for (let i = 1; i < n; i++) hh[i] = Math.min(hh[i], hh[i - 1] + 1);
    for (let i = n - 2; i >= 0; i--) hh[i] = Math.min(hh[i], hh[i + 1] + 1);
  }
  for (let i = 0; i < n; i++) {
    const [x, z] = cells[i];
    const wet = c.h(x, z) < SEA && hh[i] <= SEA;
    let id = wet ? B.oak_planks : m.path[Math.floor(hash3(x, 5, z, c.s) * m.path.length)], meta = 0;
    // a step where the path rises toward the next (or from the last) cell
    const nb = i > 0 && hh[i - 1] === hh[i] - 1 ? cells[i - 1] : i < n - 1 && hh[i + 1] === hh[i] - 1 ? cells[i + 1] : null;
    if (nb && !wet) { id = m.pathSteps; meta = stepMeta(facing(nb[0] - x, nb[1] - z)); }
    const side: XZ[] = [];
    if (wide) { const dx = cells[Math.min(n - 1, i + 1)][0] - cells[Math.max(0, i - 1)][0], dz = cells[Math.min(n - 1, i + 1)][1] - cells[Math.max(0, i - 1)][1]; const ax = Math.abs(dx) > Math.abs(dz); for (let k = -wide; k <= wide; k++) if (k) side.push(ax ? [x, z + k] : [x + k, z]); }
    else if (hash3(x, 6, z, c.s) < 0.4) side.push([x + (hash3(x, 61, z, c.s) < 0.5 ? 1 : 0), z + (hash3(x, 61, z, c.s) < 0.5 ? 0 : 1)]);
    for (const [px, pz] of [[x, z] as XZ, ...side]) {
      if (!hit(c, px, pz, px, pz)) continue;
      const gg = c.h(px, pz);
      if (px !== x || pz !== z) { if (!wide && Math.max(SEA, gg) !== hh[i]) continue; }
      if (raise || wide) for (let k = Math.min(gg + 1, hh[i]); k < hh[i]; k++) c.set(px, k, pz, k < hh[i] - 1 ? m.found : m.fill);
      c.set(px, hh[i], pz, px === x && pz === z ? id : (meta ? id : m.path[0]), px === x && pz === z ? meta : meta);
      for (let k = hh[i] + 1; k <= Math.max(gg + 2, hh[i] + 3); k++) c.set(px, k, pz, 0);
    }
  }
}
/** A lamp post: the post, then a lamp (or torch) on top. */
function lampPost(c: Ctx, x: number, y: number, z: number, m: Mats) {
  for (let k = 1; k <= m.postH; k++) c.set(x, y + k, z, m.post);
  c.set(x, y + m.postH + 1, z, m.lamp[0], m.lamp[1]);
}
/** A few blocks of leaves on a short trunk: a garden tree. */
function smallTree(c: Ctx, x: number, y: number, z: number, log: number, leaf: number) {
  for (let k = 1; k <= 3; k++) c.set(x, y + k, z, log);
  for (let dy = 3; dy <= 5; dy++) for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
    const r = Math.abs(dx) + Math.abs(dz) + (dy === 5 ? 2 : dy === 3 ? 1 : 0);
    if (r > 3 || (dx === 0 && dz === 0 && dy < 4)) continue;
    if (r === 3 && hash3(x + dx, y + dy, z + dz, c.s) < 0.5) continue;
    c.set(x + dx, y + dy, z + dz, leaf);
  }
}

// ---------------------------------------------------------------- roofs
/** A hipped roof over x0..x1, z0..z1 from y up: edge(k) gives each ring's edge block, fill the inside. Returns the top. */
function hip(c: Ctx, x0: number, x1: number, z0: number, z1: number, y: number, edge: (k: number) => [number, boolean], fill: number, top: number): number {
  const ring = (x: number, z: number, xa: number, xb: number, za: number) => (x === xa ? 1 : x === xb ? 3 : z === za ? 2 : 0);
  for (let k = 0; x1 - x0 >= 0 && z1 - z0 >= 0; k++) {
    if (x1 - x0 <= 1 || z1 - z0 <= 1) {
      for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) c.put(x, y, z, top);
      return y;
    }
    const [e, isStep] = edge(k);
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
      const onEdge = x === x0 || x === x1 || z === z0 || z === z1;
      c.put(x, y, z, onEdge ? e : fill, onEdge && isStep ? ring(x, z, x0, x1, z0) : 0);
    }
    x0++; x1--; z0++; z1--; y++;
  }
  return y - 1;
}
/** A roof of the house's style on top of its walls (y = the row above the walls). Returns the top. */
function roofOf(c: Ctx, h: House, m: Mats, y: number): number {
  const at = houseFrame(h), w = h.w, d = h.d;
  const X0 = h.minX - 1, X1 = h.maxX + 1, Z0 = h.minZ - 1, Z1 = h.maxZ + 1;
  switch (m.roofKind) {
    case 'hip': return hip(c, X0, X1, Z0, Z1, y, () => [m.steps, true], m.roof, m.top);
    case 'thatch': return hip(c, X0, X1, Z0, Z1, y, k => (k === 0 ? [m.steps, true] : [B.hay, false]), B.hay, B.hay);
    case 'leafy': {
      const top = hip(c, X0 - 1, X1 + 1, Z0 - 1, Z1 + 1, y - 1, () => [m.roof, false], m.roof, m.roof);
      // a ridge log and vines dripping from the eaves
      const [cx, cz] = at(Math.floor(w / 2), Math.floor(d / 2));
      c.put(cx, top + 1, cz, m.trim);
      for (let x = X0 - 1; x <= X1 + 1; x++) for (let z = Z0 - 1; z <= Z1 + 1; z++) {
        if (x !== X0 - 1 && x !== X1 + 1 && z !== Z0 - 1 && z !== Z1 + 1) continue;
        if (hash3(x, y, z, c.s) < 0.3) { c.set(x, y - 2, z, B.vines ?? 0); if (hash3(x, y + 1, z, c.s) < 0.5) c.set(x, y - 3, z, B.vines ?? 0); }
      }
      return top + 1;
    }
    case 'pagoda': {
      const top = hip(c, X0 - 1, X1 + 1, Z0 - 1, Z1 + 1, y, () => [m.steps, true], m.roof, m.top);
      // swept-up corners
      for (const [x, z, f] of [[X0 - 1, Z0 - 1, 1], [X1 + 1, Z0 - 1, 3], [X0 - 1, Z1 + 1, 1], [X1 + 1, Z1 + 1, 3]]) c.put(x, y + 1, z, m.steps, f);
      const [cx, cz] = at(Math.floor(w / 2), Math.floor(d / 2));
      c.put(cx, top + 1, cz, m.trim);
      c.set(cx, top + 2, cz, B.hanging_lamp, 0);
      return top + 2;
    }
    case 'dome': case 'adobe': {
      // a flat roof with a rim, then (desert) a white dome, (mesa) beam ends poking out
      for (let x = X0 + 1; x <= X1 - 1; x++) for (let z = Z0 + 1; z <= Z1 - 1; z++) c.put(x, y, z, m.roof);
      for (let x = X0; x <= X1; x++) for (let z = Z0; z <= Z1; z++) {
        if (x !== X0 && x !== X1 && z !== Z0 && z !== Z1) continue;
        if (m.roofKind === 'dome') c.put(x, y, z, m.steps, x === X0 ? 1 : x === X1 ? 3 : z === Z0 ? 2 : 0);
      }
      if (m.roofKind === 'adobe') {
        for (let x = X0 + 1; x <= X1 - 1; x++) for (let z = Z0 + 1; z <= Z1 - 1; z++) if (x === X0 + 1 || x === X1 - 1 || z === Z0 + 1 || z === Z1 - 1) { if ((x + z) % 2 === 0) c.put(x, y + 1, z, m.top); }
        for (let u = 1; u < w - 1; u += 2) for (const vv of [-1, d]) { const [x, z] = at(u, vv); c.put(x, y - 1, z, B.sunwood_log ?? B.oak_log); }
        return y + 1;
      }
      const r = Math.max(1, Math.floor((Math.min(w, d) - 1) / 2));
      const [cx, cz] = at(Math.floor(w / 2), Math.floor(d / 2));
      for (let dy = 0; dy <= r; dy++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
        const dist = Math.hypot(dx, dz, dy * 1.1);
        if (dist <= r + 0.35 && dist > r - 0.8) c.put(cx + dx, y + 1 + dy, cz + dz, m.trim);
      }
      c.set(cx, y + 2 + r, cz, B.torch);
      return y + 2 + r;
    }
    case 'gable': case 'steep': {
      const steep = m.roofKind === 'steep' && d <= 7, fr = h.dir, bk = (h.dir + 2) % 4; // (big houses get a plain gable: a steep one would tower)
      let top = y;
      for (let k = 0; ; k++) {
        const vf = -1 + k, vb = d - k, yy = y + (steep ? 2 * k : k);
        if (vf > vb) break;
        top = yy;
        if (vf === vb) { for (let u = -1; u <= w; u++) { const [x, z] = at(u, vf); c.put(x, yy, z, m.top); if (steep) c.put(x, yy - 1, z, m.roof); } break; }
        for (let u = -1; u <= w; u++) {
          for (const [vv, f] of [[vf, fr], [vb, bk]]) {
            const [x, z] = at(u, vv);
            c.put(x, yy, z, m.steps, f);
            if (steep && k > 0) c.put(x, yy - 1, z, m.roof);
          }
        }
        // the gable ends
        for (let vv = vf + 1; vv <= vb - 1; vv++) for (const u of [0, w - 1]) {
          const [x, z] = at(u, vv);
          c.put(x, yy, z, m.upper);
          if (steep) c.put(x, yy + 1, z, m.upper);
        }
        if (vf + 1 === vb) { if (m.snow) for (let u = -1; u <= w; u++) { const [x, z] = at(u, vf); c.set(x, yy + 1, z, B.snow); } break; }
      }
      return top + 1;
    }
  }
  return y;
}

// ---------------------------------------------------------------- houses
function drawBuilding(c: Ctx, h: House) {
  if (h.kind === 'mansion') return drawMansion(c, h);
  if (h.floorY.length > 1 || h.kind === 'smithy' && c.v.city) {
    if (h.kind === 'townhouse') return drawTownhouse(c, h);
    if (h.floorY.length > 1) return drawTall(c, h);
  }
  drawHouse(c, h);
}
/** A house's base: the ground round it levelled (terraced on slopes) or posts under it (stilts), the floor. */
function groundwork(c: Ctx, h: House, m: Mats, roofTop: number) {
  const y = h.y, at = houseFrame(h), lifted = (!!h.stoop && m.lift > 0 || !!h.tree) && !c.v.city;
  if (!lifted) {
    const pad = m.slope > 10 ? 2 : 1;
    for (let u = -pad; u < h.w + pad; u++) for (let vv = -pad; vv < h.d + pad; vv++) {
      if (u >= 0 && u < h.w && vv >= 0 && vv < h.d) continue;
      const [x, z] = at(u, vv);
      if (!hit(c, x, z, x, z)) continue;
      const deep = c.h(x, z) < y - 1;
      level(c, x, z, y, m.ground, deep ? m.found : m.fill, 3);
    }
  }
  for (let u = 0; u < h.w; u++) for (let vv = 0; vv < h.d; vv++) {
    const [x, z] = at(u, vv);
    if (!hit(c, x, z, x, z)) continue;
    const g = c.h(x, z);
    if (!lifted) for (let k = Math.min(g + 1, y - 1); k < y; k++) c.set(x, k, z, m.found);
    else if ((u === 0 || u === h.w - 1 || u === h.w >> 1) && (vv === 0 || vv === h.d - 1 || vv === h.d >> 1)) for (let k = g + 1; k < y; k++) c.set(x, k, z, m.stilt);
    c.set(x, y, z, m.floor);
    for (let k = y + 1; k <= Math.max(g + 2, roofTop); k++) c.set(x, k, z, 0);
  }
}
/** The landing, stairs and walk from the door out to the porch. */
function stoop(c: Ctx, h: House, m: Mats) {
  if (!h.stoop) return;
  const lifted = m.lift > 0 && !c.v.city;
  h.stoop.forEach((cell, k) => {
    const [x, z] = cell;
    if (!hit(c, x, z, x, z)) return;
    const g = Math.max(SEA, c.h(x, z));
    if (lifted && k === 0) { c.set(x, h.y, z, m.floor); for (let y = g + 1; y < h.y; y++) c.set(x, y, z, m.stilt); clearUp(c, x, h.y, z); return; }
    const hb = h.y - k + 1;
    if (lifted && hb > g) { c.set(x, hb, z, m.steps, stepMeta(h.dir)); for (let y = g + 1; y < hb; y++) c.set(x, y, z, m.floor); clearUp(c, x, hb, z); return; }
    // the Mansion's garden walk
    const y = lifted ? g : h.y;
    c.set(x, y, z, c.v.city ? m.path[0] : m.path[0]);
    clearUp(c, x, y, z);
  });
}
const clearUp = (c: Ctx, x: number, y: number, z: number) => { for (let k = y + 1; k <= y + 3; k++) c.set(x, k, z, 0); };

/** Walls of one storey: corner posts, footing, windows; the style's beams and trims. */
function walls(c: Ctx, h: House, m: Mats, fl: number, fh: number, winRows: number[], door: boolean) {
  const at = houseFrame(h), y0 = h.floorY[fl], mid = Math.floor(h.w / 2);
  for (let u = 0; u < h.w; u++) for (let vv = 0; vv < h.d; vv++) {
    const edgeU = u === 0 || u === h.w - 1, edgeV = vv === 0 || vv === h.d - 1;
    if (!edgeU && !edgeV) continue;
    const [x, z] = at(u, vv);
    if (!hit(c, x, z, x, z)) continue;
    const corner = edgeU && edgeV, along = edgeV && !edgeU ? u : vv, span = edgeV && !edgeU ? h.w : h.d;
    for (let k = 1; k < fh; k++) {
      if (door && vv === 0 && u === mid && k <= 2) continue;
      let id = corner ? m.corner : fl === 0 && (k === 1 || (k === 2 && m.snow)) ? m.base : fl > 0 ? m.upper : m.wall, meta = 0;
      if (!corner) {
        if (h.style === 'timber' && (along % 4 === 0 || k === fh - 1)) id = m.trim;
        if ((h.style === 'forest' || h.style === 'birch') && k === fh - 1) id = m.upper;
        if (h.style === 'mesa' && k === fh - 1) { id = m.trim; meta = (along + fl) & 3; }
        const win = span <= 5 ? along === Math.floor(span / 2) : along % 2 === 1;
        if (winRows.includes(k) && along > 0 && along < span - 1 && win && !(vv === 0 && Math.abs(u - mid) <= 1 && fl === 0)) { id = m.window; meta = 0; }
      }
      c.put(x, y0 + k, z, id, meta);
    }
  }
}
function doorAt(c: Ctx, h: House) {
  const dm = h.dir | 4; // facing out, open (folk come and go), bit 8 = top half
  c.set(h.door[0], h.y + 1, h.door[1], B.door, dm); c.set(h.door[0], h.y + 2, h.door[1], B.door, dm | 8);
}
/** A cottage, workshop or hut of the village's style. */
function drawHouse(c: Ctx, h: House) {
  const m = styleMats(h.style, hash3(h.minX, 9, h.minZ, c.s));
  if (h.tree ? !hit(c, h.tree.box[0] - 1, h.tree.box[1] - 1, h.tree.box[2] + 1, h.tree.box[3] + 1)
    : !hit(c, h.minX - 4, h.minZ - 4, h.maxX + 4, h.maxZ + 4) && !(h.stoop && h.stoop.some(([x, z]) => hit(c, x - 1, z - 1, x + 1, z + 1)))) return;
  const y = h.y, at = houseFrame(h);
  groundwork(c, h, m, y + 10);
  walls(c, h, m, 0, 4, [2], true);
  doorAt(c, h);
  const top = roofOf(c, h, m, y + 4);
  if (m.chimney) { const [x, z] = at(1, h.d - 1); for (let k = y + 1; k <= top + 1; k++) c.put(x, k, z, m.base === B.bricks ? B.bricks : B.cobble); }
  const [lx, lz] = at(Math.floor(h.w / 2), Math.floor(h.d / 2));
  c.set(lx, y + 3, lz, B.hanging_lamp, 1);
  if (m.snow) { const [wx, wz] = at(1, 1); c.set(wx, y + 3, wz, B.hanging_lamp, 1); }
  furnish(c, h, m);
  if (h.tree) { treeParts(c, h, m); return; }
  outside(c, h, m);
  stoop(c, h, m);
  if (!h.stoop) c.set(h.porch[0], y, h.porch[1], m.path[0]);
}
/** Flowers, gardens and the like round a house. */
function outside(c: Ctx, h: House, m: Mats) {
  const at = houseFrame(h), y = h.y, mid = Math.floor(h.w / 2);
  if (m.lift && !c.v.city) {
    // lily pads and reeds round the stilts in the water
    for (let u = -1; u <= h.w; u += 2) { const [x, z] = at(u, h.d); if (c.h(x, z) < SEA && hash3(x, 14, z, c.s) < 0.5) c.set(x, SEA + 1, z, B.lily); }
    return;
  }
  const grassy = m.ground === B.grass || m.ground === B.golden_grass || m.ground === B.snowy_grass || m.ground === bb('swamp_grass', B.grass);
  for (let u = 0; u < h.w; u++) {
    if (Math.abs(u - mid) <= 1) continue;
    const [x, z] = at(u, -1);
    if (grassy && hash3(x, 10, z, c.s) < 0.7) c.set(x, y + 1, z, m.snow ? B.fern ?? B.tall_grass : FLOWERS()[Math.floor(hash3(x, 11, z, c.s) * 6)]);
    else if (m.roofKind === 'dome' && u === 0) c.set(x, y + 1, z, B.dead_bush);
    else if (m.roofKind === 'adobe' && (u === 0 || u === h.w - 1)) c.set(x, y + 1, z, B.planter, 12);
  }
  if (m.garden) {
    // a low chalk wall round the garden with planters on it, and petals on the grass
    for (let u = -2; u <= h.w + 1; u++) for (let vv = -2; vv <= h.d + 1; vv++) {
      const ring = u === -2 || u === h.w + 1 || vv === -2 || vv === h.d + 1;
      const [x, z] = at(u, vv);
      if (!hit(c, x, z, x, z)) continue;
      if (ring) {
        if (vv === -2 && Math.abs(u - mid) <= 1) continue;
        level(c, x, z, y, m.ground, m.fill, 3);
        c.set(x, y + 1, z, (u + vv) % 3 === 0 ? B.planter : m.base, (u + vv) % 3 === 0 ? 1 + Math.floor(hash3(x, 15, z, c.s) * 6) : 0);
      } else if ((u < 0 || u >= h.w || vv < 0 || vv >= h.d) && vv !== -1 && hash3(x, 16, z, c.s) < 0.35) c.set(x, y + 1, z, B.pink_petals ?? B.pink_tulip);
    }
  }
}

/** Beds, chests, workbenches and the things that say who lives there. */
function furnish(c: Ctx, h: House, m: Mats) {
  const y = h.y + 1, w = h.w, d = h.d, out = h.dir, at = houseFrame(h);
  const put = (u: number, vv: number, id: number, meta = 0, k = 0) => { const [x, z] = at(u, vv); c.set(x, y + k, z, id, meta); };
  // the house's loot kind goes in the chest's meta: structures.ts fillLootChest fills it the first time it's opened
  const chest = (u: number, vv: number) => { const [x, z] = at(u, vv); c.set(x, y, z, B.chest, chestMeta(out, (LOOT as Record<string, number>)[`v_${h.kind}`] ?? LOOT.v_cottage)); };
  c.set(h.bed[0], y, h.bed[1], B.bed, out);
  const r = hash3(h.minX, 20, h.minZ, c.s);
  if (h.salon) { furnishSalon(h, at, c.set); return; }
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
      // two furnaces at the back, an anvil-like workbench on an iron block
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

// ---------------------------------------------------------------- the Mansion
/** Two storeys round a hall with a staircase of steps; four bedrooms upstairs, each with a bed and a
 *  chest of treasure (LOOT.mansion_bedroom); a front garden with hedges, flowers and lamps. */
function drawMansion(c: Ctx, h: House) {
  const m = styleMats(h.style, hash3(h.minX, 9, h.minZ, c.s));
  const at = houseFrame(h), y = h.y, w = h.w, d = h.d, F1 = y + 5, mid = 6;
  const g = h.stoop?.length ?? 0;
  const lifted = m.lift > 0 && !c.v.city;
  const f0 = at(-2, -g - 2), f1 = at(w + 1, d + 1);
  if (h.tree ? !hit(c, h.tree.box[0] - 1, h.tree.box[1] - 1, h.tree.box[2] + 1, h.tree.box[3] + 1)
    : !hit(c, Math.min(f0[0], f1[0]) - 1, Math.min(f0[1], f1[1]) - 1, Math.max(f0[0], f1[0]) + 1, Math.max(f0[1], f1[1]) + 1)) return;
  const P = (u: number, vv: number, yy: number, id: number, meta = 0) => { const [x, z] = at(u, vv); c.set(x, yy, z, id, meta); };
  groundwork(c, h, m, y + 18);
  // the front garden (not on stilts): hedges along the walk, flowers, a fence with a gate, lamps at the corners
  if (!lifted) {
    const leaf = h.style === 'cherry' ? bb('blossom_leaves', B.oak_leaves) : h.style === 'jungle' ? bb('jungle_leaves', B.oak_leaves) : h.style === 'snowy' || h.style === 'mountains' ? B.pine_leaves : B.oak_leaves;
    for (let u = -1; u <= w; u++) for (let vv = -g; vv <= -1; vv++) {
      const [x, z] = at(u, vv);
      if (!hit(c, x, z, x, z)) continue;
      level(c, x, z, y, m.ground, m.fill, 4);
      const border = u === -1 || u === w || vv === -g;
      if (border && u !== mid) c.set(x, y + 1, z, B.fence);
      else if (u === mid - 1 || u === mid + 1) c.set(x, y + 1, z, vv % 2 ? leaf : B.planter, vv % 2 ? 0 : 1 + Math.floor(hash3(x, 17, z, c.s) * 6));
      else if (u !== mid && hash3(x, 18, z, c.s) < 0.55) c.set(x, y + 1, z, m.snow ? B.fern ?? B.tall_grass : m.roofKind === 'dome' || m.roofKind === 'adobe' ? B.dead_bush : FLOWERS()[Math.floor(hash3(x, 19, z, c.s) * 6)]);
    }
    for (const u of [-1, w]) { const [x, z] = at(u, -g); c.set(x, y + 2, z, B.fence); c.set(x, y + 3, z, B.hanging_lamp, 0); }
  }
  // walls: two storeys, a band between them, tall windows
  walls(c, h, m, 0, 5, [2, 3], true);
  walls(c, h, m, 1, 5, [2, 3], false);
  for (let u = 0; u < w; u++) for (let vv = 0; vv < d; vv++) {
    const edge = u === 0 || u === w - 1 || vv === 0 || vv === d - 1;
    const [x, z] = at(u, vv);
    if (edge) c.put(x, F1, z, m.trim);
    else if (!(u === mid && vv >= 2 && vv <= 6)) c.set(x, F1, z, m.floor);
  }
  doorAt(c, h);
  // the entrance: two pillars and a little roof over the door
  for (const u of [mid - 1, mid + 1]) for (let k = 1; k <= 3; k++) P(u, -1, y + k, m.corner);
  for (let u = mid - 1; u <= mid + 1; u++) P(u, -1, y + 4, m.top === B.snow ? m.roof : m.top);
  P(mid, -1, y + 3, B.hanging_lamp, 1);
  // ground floor: a red runner, the staircase, a dining table, a kitchen, bookshelves
  P(mid, 1, y, B.wool_red); P(mid, 2, y, B.wool_red);
  for (let k = 0; k < 5; k++) P(mid, 3 + k, y + 1 + k, m.steps, stepMeta(h.dir));
  for (let k = 0; k < 4; k++) { P(mid - 1, 3 + k, y + 1, B.fence); P(mid + 1, 3 + k, y + 1, B.fence); }
  P(2, 5, y + 1, B.workbench); P(2, 6, y + 1, B.workbench);
  const pu = facing(...(dirVec(h, 1, 0))), mu = facing(...(dirVec(h, -1, 0)));
  P(1, 5, y + 1, m.steps, stepMeta(pu)); P(1, 6, y + 1, m.steps, stepMeta(pu));
  P(10, 9, y + 1, B.furnace, (h.dir + 2) % 4 === h.dir ? h.dir : h.dir); P(11, 9, y + 1, B.furnace, h.dir);
  P(11, 8, y + 1, B.chest, chestMeta(mu, LOOT.v_cottage));
  for (let u = 1; u <= 3; u++) { P(u, 9, y + 1, B.bookshelf); P(u, 9, y + 2, B.bookshelf); }
  P(1, 1, y + 1, B.planter, 1 + Math.floor(hash3(h.minX, 21, h.minZ, c.s) * 6)); P(11, 1, y + 1, B.planter, 2);
  for (const [u, vv] of [[3, 3], [9, 3], [3, 7], [9, 7]]) P(u, vv, y + 4, B.hanging_lamp, 1);
  // upstairs: walls between four bedrooms and the landing
  const part = m.upper === m.wall ? m.wall : m.upper;
  for (let k = 1; k <= 4; k++) {
    for (let vv = 1; vv <= 9; vv++) for (const u of [4, 8]) if (!((vv === 2 || vv === 8) && k <= 2)) P(u, vv, F1 + k, part);
    for (const u of [1, 2, 3, 9, 10, 11]) P(u, 5, F1 + k, part);
  }
  const rooms: [number, number, number, number, number][] = [
    // bed u, v, chest u, v, planter u
    [1, 1, 1, 4, 3], [1, 9, 1, 6, 3], [11, 1, 11, 4, 9], [11, 9, 11, 6, 9],
  ];
  for (const [bu, bv, cu, cv, pl] of rooms) {
    P(bu, bv, F1 + 1, B.bed, h.dir);
    P(cu, cv, F1 + 1, B.chest, chestMeta(cu < mid ? pu : mu, LOOT.mansion_bedroom));
    P(pl, bv, F1 + 1, B.planter, 1 + Math.floor(hash3(bu, bv, h.minX, c.s) * 6));
    P(cu < mid ? 2 : 10, bv < 5 ? 2 : 7, F1 + 4, B.hanging_lamp, 1);
    P(cu < mid ? 2 : 10, bv < 5 ? 3 : 7, F1, [B.wool_red, B.wool_blue, B.wool_pink, B.wool_yellow][(bu + bv) % 4]);
  }
  P(mid, 9, F1 + 1, B.bookshelf); P(mid, 9, F1 + 4, B.hanging_lamp, 1);
  // the roof, a chimney
  const top = roofOf(c, h, m, y + 10);
  if (m.chimney) { const [x, z] = at(w - 2, d - 1); for (let k = y + 1; k <= top + 1; k++) c.put(x, k, z, m.base === B.bricks ? B.bricks : B.cobble); }
  if (h.tree) { treeParts(c, h, m); return; }
  stoop(c, h, m);
  if (lifted || !h.stoop) c.set(h.porch[0], Math.max(SEA, c.h(h.porch[0], h.porch[1])), h.porch[1], m.path[0]);
}

// ---------------------------------------------------------------- tree houses (jungle villages)
/** A tree house's outside (after the house itself): the deck with its rails, posts and torches, the ladder
 *  down to the porch, the big 2x2 trunk(s) behind it and a leafy crown with vines. See vcommon.ts TreeHouse. */
function treeParts(c: Ctx, h: House, m: Mats) {
  const t = h.tree!, at = houseFrame(h), Y = h.y, w = h.w, d = h.d, mid = Math.floor(w / 2);
  const log = m.corner, leaf = m.roof, plank = m.floor;
  const P = (u: number, vv: number, yy: number, id: number, meta = 0) => { const [x, z] = at(u, vv); c.set(x, yy, z, id, meta); };
  const G = (u: number, vv: number) => { const [x, z] = at(u, vv); return Math.max(SEA, c.h(x, z)); };
  // the trunks, up through the eaves, and their crowns
  const big = h.kind === 'mansion', top = Y + (big ? 19 : 11), R = big ? 5.5 : 4.2;
  for (const tu of t.trunks) {
    for (let a = 0; a < 2; a++) for (let b2 = 0; b2 < 2; b2++) { const g = G(tu + a, d + b2); for (let k = g - 1; k <= top; k++) P(tu + a, d + b2, k, log); }
    // roots: a log sticking out at the foot of each side
    for (const [ru, rv] of [[tu - 1, d], [tu + 2, d + 1], [tu + 1, d + 2]]) { const g = G(ru, rv); P(ru, rv, g + 1, log); }
    // the crown: a flattened ball of leaves, ragged at the edge, with vines hanging from its rim
    const cu = tu + 0.5, cv = d + 0.5, ri = Math.ceil(R);
    for (let dv = -ri; dv <= ri + 1; dv++) for (let du = -ri; du <= ri + 1; du++) {
      const u = Math.floor(cu + du), vv = Math.floor(cv + dv), ex = (u + 0.5 - cu) ** 2 + (vv + 0.5 - cv) ** 2;
      const [x, z] = at(u, vv);
      if (!hit(c, x, z, x, z)) continue;
      for (let dy = -2; dy <= 3; dy++) {
        const e = ex / (R * R) + (dy - 0.5) ** 2 / 9;
        if (e > 1 || (e > 0.72 && hash3(x, top + dy, z, c.s) < 0.4)) continue;
        if (dy <= 0 && Math.abs(u + 0.5 - cu) < 1.1 && Math.abs(vv + 0.5 - cv) < 1.1) continue; // (the trunk)
        c.set(x, top + dy, z, leaf);
      }
      // vines down from the rim, never over the roof
      const overRoof = u >= -2 && u <= w + 1 && vv >= -2 && vv <= d + 1;
      if (!overRoof && ex > (R - 1.5) ** 2 && ex <= R * R && hash3(x, 71, z, c.s) < 0.3) {
        const n = 1 + Math.floor(hash3(x, 72, z, c.s) * 4);
        for (let k = 1; k <= n; k++) c.set(x, top - 2 - k, z, B.vines ?? 0);
      }
    }
  }
  // the deck: u -2..w+1, v -3..0 (not under the house), rails round the edge
  for (let u = -2; u <= w + 1; u++) for (let vv = -3; vv <= 0; vv++) {
    if (vv === 0 && u >= 0 && u < w) continue;
    const [x, z] = at(u, vv);
    if (!hit(c, x, z, x, z)) continue;
    c.set(x, Y, z, plank);
    if (!(big && vv === -1 && Math.abs(u - mid) === 1)) { c.set(x, Y + 1, z, 0); c.set(x, Y + 2, z, 0); } // (the Mansion's porch pillars stay)
    const rail = u === -2 || u === w + 1 || vv === -3 || vv === 0;
    if (rail && !(u === mid && vv === -3)) c.set(x, Y + 1, z, B.fence);
  }
  // posts under the deck: the front corners rise into rail posts with torches, the back ones hold it up
  for (const u of [-2, w + 1]) {
    const gf = G(u, -3); for (let k = gf + 1; k <= Y + 1; k++) P(u, -3, k, log);
    P(u, -3, Y + 2, B.torch, 0);
    const gb = G(u, 0); for (let k = gb + 1; k < Y; k++) P(u, 0, k, log);
  }
  // the ladder: on a post under the gap in the front rail, from the ground up to the deck
  { const gp = G(mid, -3); for (let k = gp + 1; k <= Y; k++) P(mid, -3, k, log); }
  if (hit(c, t.lx, t.lz, t.lx, t.lz)) {
    const g = Math.max(SEA, c.h(t.lx, t.lz));
    for (let k = g + 1; k <= Y; k++) c.set(t.lx, k, t.lz, B.ladder, t.lm);
    c.set(t.lx, Y + 1, t.lz, 0); c.set(t.lx, Y + 2, t.lz, 0);
  }
  // a lamp over the door, and the porch at the ladder's foot
  P(mid, -1, Y + 3, B.hanging_lamp, 1);
  const [qx, qz] = h.porch;
  if (hit(c, qx, qz, qx, qz)) { const g = Math.max(SEA, c.h(qx, qz)); c.set(qx, g, qz, m.path[0]); for (let k = g + 1; k <= g + 3; k++) c.set(qx, k, qz, 0); }
}
/** The plank bridges between the decks (villages.ts bridges), with fence rails and a torch half way. */
function drawBridges(c: Ctx, m: Mats) {
  for (const br of c.v.bridges ?? []) {
    let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
    for (const [x, z] of [...br.cells, ...br.rails]) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
    if (!hit(c, x0, z0, x1, z1)) continue;
    br.cells.forEach(([x, z], i) => {
      if (!hit(c, x, z, x, z)) return;
      // planks, now and then a jungle-log plank for a rope-bridge look
      c.set(x, br.y, z, i > 0 && i < br.cells.length - 1 && i % 4 === 2 ? m.corner : m.floor);
      c.set(x, br.y + 1, z, 0); c.set(x, br.y + 2, z, 0);
    });
    const half = br.rails[Math.floor(br.rails.length / 2)];
    for (const [x, z] of br.rails) if (hit(c, x, z, x, z)) {
      c.set(x, br.y + 1, z, B.fence);
      if (x === half[0] && z === half[1]) c.set(x, br.y + 2, z, B.torch, 0);
    }
  }
}
/** A local direction (along u, along v) as a world vector. */
function dirVec(h: House, du: number, dv: number): [number, number] {
  const at = houseFrame(h), a = at(0, 0), b = at(du, dv);
  return [b[0] - a[0], b[1] - a[1]];
}

// ---------------------------------------------------------------- city buildings
interface CityMats { wall: number; wall2: number; corner: number; trim: number; glazed: number; floor: number; lobby: number[]; window: number; steps: number; roof: number; slab: number }
function cityMats(v: Village, r: number, r2: number): CityMats {
  const pick = (a: number[], t: number) => a[Math.floor(t * a.length) % a.length];
  const gl = (...k: string[]) => k.map(x => B[`glazed_terracotta_${x}`] ?? B.glazed_terracotta ?? B.bricks);
  const P = (k: string, fb: number) => bb(k, fb);
  switch (v.style) {
    case 'desert': return { wall: pick([B.sandstone, P('polished_chalkstone', B.sandstone), P('chalkstone', B.sandstone)], r), wall2: B.sandstone, corner: P('polished_chalkstone', B.sandstone),
      trim: B.sandstone, glazed: pick(gl('yellow', 'orange', 'white'), r2), floor: B.sandstone, lobby: [P('polished_chalkstone', B.sandstone), B.sandstone], window: B.window_pane, steps: B.sandstone_steps, roof: B.sandstone, slab: B.sandstone };
    case 'mesa': return { wall: pick([P('terracotta_white', B.terracotta), B.terracotta, P('terracotta_orange', B.terracotta), P('terracotta_yellow', B.terracotta)], r), wall2: P('terracotta_white', B.terracotta),
      corner: P('terracotta_red', B.terracotta), trim: P('terracotta_brown', B.terracotta), glazed: pick(gl('orange', 'red', 'yellow', 'white'), r2), floor: P('terracotta_white', B.terracotta),
      lobby: [P('terracotta_white', B.terracotta), P('terracotta_red', B.terracotta)], window: B.window_pane, steps: B.sandstone_steps, roof: P('terracotta_red', B.terracotta), slab: P('terracotta_red', B.terracotta) };
    case 'snowy': case 'mountains': return { wall: pick([B.stone_bricks, B.slate, P('polished_ashstone', B.stone_bricks), B.bricks], r), wall2: B.pine_planks, corner: B.polished_slate,
      trim: B.stone_bricks, glazed: pick(gl('light_gray', 'white', 'brown'), r2), floor: B.pine_planks, lobby: [B.polished_slate, B.stone_bricks],
      window: v.style === 'snowy' ? bb('tinted_glass_yellow', B.window_pane) : B.window_pane, steps: B.stone_brick_steps, roof: B.stone_bricks, slab: B.brick_slab };
    default: return {
      wall: pick([B.bricks, B.stone_bricks, P('polished_chalkstone', B.stone_bricks), P('polished_rosestone', B.bricks), P('polished_ashstone', B.stone_bricks), P('rosestone', B.bricks)], r),
      wall2: pick([P('polished_chalkstone', B.stone_bricks), B.stone_bricks, P('polished_rosestone', B.bricks)], r2), corner: pick([B.polished_slate, B.stone_bricks, P('polished_chalkstone', B.stone_bricks), P('polished_ashstone', B.stone_bricks)], r2),
      trim: pick([B.stone_bricks, P('polished_chalkstone', B.stone_bricks), B.polished_slate], r), glazed: pick(gl('white', 'pink', 'light_gray', 'yellow', 'orange', 'red'), r * 7 + r2),
      floor: pick([B.oak_planks, B.birch_planks, bb('blossom_planks', B.birch_planks)], r2), lobby: [P('polished_chalkstone', B.stone_bricks), B.polished_slate],
      window: r2 < 0.5 ? B.window_pane : B.glass, steps: B.stone_brick_steps, roof: B.stone_bricks, slab: B.brick_slab,
    };
  }
}

/** A building of 2-5 storeys, 4 blocks each: switchback stairs of steps up the back, windows, a band of
 *  glazed tiles at every floor, balconies, and rooms to suit (flats, hotel rooms, offices, books, stalls). */
function drawTall(c: Ctx, h: House) {
  if (!hit(c, h.minX - 3, h.minZ - 3, h.maxX + 3, h.maxZ + 3)) return;
  const cm = cityMats(c.v, hash3(h.minX, 31, h.minZ, c.s), hash3(h.minX, 32, h.minZ, c.s));
  const at = houseFrame(h), y = h.y, w = h.w, d = h.d, n = h.floorY.length, mid = Math.floor(w / 2), top = y + 4 * n;
  const P = (u: number, vv: number, yy: number, id: number, meta = 0) => { const [x, z] = at(u, vv); if (hit(c, x, z, x, z)) c.set(x, yy, z, id, meta); };
  const S = (u: number, vv: number, yy: number, id: number, meta = 0) => { const [x, z] = at(u, vv); if (hit(c, x, z, x, z)) c.put(x, yy, z, id, meta); };
  const pu = facing(...dirVec(h, 1, 0)), mu = facing(...dirVec(h, -1, 0)), back = (h.dir + 2) % 4;
  const st = h.stair!;
  const onStair = (u: number, vv: number) => (vv === st.r0 || vv === st.r1) && u >= st.a - 1 && u <= st.a + 4;
  const kind = h.kind;
  const shopFront = kind === 'market' || kind === 'shop';
  // floor, then clear the inside
  for (let u = 0; u < w; u++) for (let vv = 0; vv < d; vv++) {
    const [x, z] = at(u, vv);
    if (!hit(c, x, z, x, z)) continue;
    const g = c.h(x, z);
    for (let k = Math.min(g + 1, y - 1); k < y; k++) c.set(x, k, z, B.stone_bricks);
    c.set(x, y, z, cm.lobby[(u + vv) & 1]);
    for (let k = y + 1; k <= Math.max(g + 2, top + 12); k++) c.set(x, k, z, 0);
  }
  for (let f = 0; f < n; f++) {
    const Y0 = y + 4 * f;
    // the floor slab (with a band of trim and glazed tiles round the outside)
    if (f > 0) for (let u = 0; u < w; u++) for (let vv = 0; vv < d; vv++) {
      const edge = u === 0 || u === w - 1 || vv === 0 || vv === d - 1;
      const corner = (u === 0 || u === w - 1) && (vv === 0 || vv === d - 1);
      if (edge) S(u, vv, Y0, corner ? cm.corner : ((u + vv) % 3 === 1 ? cm.glazed : cm.trim), (u + vv) & 3);
      else P(u, vv, Y0, kind === 'libtower' && (u + vv) % 4 === 0 ? B.wool_red : cm.floor);
    }
    // walls
    for (let u = 0; u < w; u++) for (let vv = 0; vv < d; vv++) {
      const eu = u === 0 || u === w - 1, ev = vv === 0 || vv === d - 1;
      if (!eu && !ev) continue;
      const corner = eu && ev, along = ev && !eu ? u : vv, span = ev && !eu ? w : d;
      for (let k = 1; k <= 3; k++) {
        if (f === 0 && vv === 0 && Math.abs(u - mid) <= (w >= 13 ? 1 : 0) && k <= 2) { if (u !== mid) P(u, vv, Y0 + k, 0); continue; } // the door (a wide one on big buildings)
        let id = corner || (along % 4 === 0 && span > 9) ? cm.corner : cm.wall;
        const win = along > 0 && along < span - 1 && along % 2 === 1;
        if (!corner && win && (k === 2 || k === 3 || (f === 0 && shopFront && vv === 0))) id = cm.window;
        if (f === 0 && kind === 'market' && vv === 0 && !corner && along % 3 !== 0) id = 0; // an open arcade
        S(u, vv, Y0 + k, id);
      }
    }
    // a hanging lamp in each room
    for (const u of w >= 11 ? [3, w - 4] : [mid]) P(u, 3, Y0 + 3, B.hanging_lamp, 1);
    // balconies on the front (flats and hotel)
    if (f > 0 && (kind === 'apartment' || kind === 'hotel' || kind === 'townhall')) for (const bu of kind === 'townhall' ? [mid] : [3, w - 4]) {
      for (let u = bu - 1; u <= bu + 1; u++) { S(u, -1, Y0, cm.trim); S(u, -2, Y0, cm.slab); S(u, -2, Y0 + 1, B.fence); }
      S(bu - 2, -1, Y0, cm.slab); S(bu + 2, -1, Y0, cm.slab); S(bu - 2, -1, Y0 + 1, B.fence); S(bu + 2, -1, Y0 + 1, B.fence);
      S(bu, 0, Y0 + 1, 0); S(bu, 0, Y0 + 2, 0);
      P(bu + 1, -1, Y0 + 1, B.planter, 1 + ((bu + f) % 6));
    }
  }
  // the stairs (and the holes in the floors over them)
  h.climb.forEach((_, f) => {
    const Y0 = y + 4 * f, even = f % 2 === 0, row = even ? st.r0 : st.r1;
    for (let k = 0; k < 4; k++) {
      const u = even ? st.a + k : st.a + 3 - k;
      P(u, row, Y0 + 1 + k, cm.steps, stepMeta(even ? mu : pu));
      if (k < 3) P(u, row, Y0 + 4, 0);
      P(u, row, Y0 + 5 + (k < 3 ? 0 : 1), 0);
    }
  });
  // inside, by kind
  const chest = (u: number, vv: number, yy: number, loot: number, face: number) => P(u, vv, yy, B.chest, chestMeta(face, loot));
  for (let f = 0; f < n; f++) {
    const Y1 = y + 4 * f + 1;
    const free = (u: number, vv: number) => !onStair(u, vv) && !h.rests.some(r => r[1] === f && at(u, vv)[0] === r[0] && at(u, vv)[1] === r[2]);
    const T = (u: number, vv: number, id: number, meta = 0, k = 0) => { if (free(u, vv)) P(u, vv, Y1 + k, id, meta); };
    if (f === 0) {
      // the ground floor
      if (kind === 'hotel') { for (let u = 3; u <= w - 4; u++) if (u !== mid) T(u, 3, B.workbench); T(1, 1, B.planter, 2); T(w - 2, 1, B.planter, 5); for (let vv = 1; vv <= 2; vv++) P(mid, vv, y, B.wool_red); }
      else if (kind === 'townhall') { for (let vv = 1; vv <= d - 5; vv++) P(mid, vv, y, B.wool_red); for (const u of [2, w - 3]) for (let k = 0; k < 3; k++) T(u, 3, cm.corner, 0, k); T(1, d - 4, B.bookshelf); T(w - 2, d - 4, B.bookshelf); }
      else if (kind === 'libtower') { for (let vv = 1; vv < d - 4; vv++) { T(1, vv, B.bookshelf); T(1, vv, B.bookshelf, 0, 1); T(w - 2, vv, B.bookshelf); T(w - 2, vv, B.bookshelf, 0, 1); } T(3, 2, B.bookshelf); T(5, 3, B.workbench); }
      else if (kind === 'market') { for (const vv of [3, 6]) for (let u = 2; u <= w - 3; u++) if (u % 4 !== 0 && u !== mid) { T(u, vv, B.workbench); P(u, vv, Y1 + 2, [B.wool_red, B.wool_white, B.wool_yellow, B.wool_lime][(u + vv) % 4]); } T(1, 1, B.pumpkin, h.dir); T(w - 2, 1, B.melon); T(1, 4, B.hay); T(w - 2, 4, B.hay); chest(w - 2, 5, Y1, LOOT.v_farmhouse, mu); }
      else if (kind === 'shop' && h.salon) furnishCitySalon(h, at, c.set, Y1);
      else if (kind === 'shop') { for (let u = 2; u <= w - 3; u++) if (u !== mid) T(u, 3, B.workbench); chest(1, 4, Y1, LOOT.v_cottage, pu); T(w - 2, 4, B.bookshelf); T(1, 1, B.planter, 3); }
      else { T(1, 1, B.planter, 1 + (h.minX & 3)); T(w - 2, 1, B.planter, 4); P(mid, 1, y, B.wool_red); }
      continue;
    }
    if (kind === 'apartment' || kind === 'hotel') {
      // two flats (rooms) a floor, a wall between them with a doorway at the back
      for (let vv = 1; vv <= d - 5; vv++) for (let k = 0; k < 3; k++) if (!(vv === d - 5 && k < 2)) P(mid, vv, Y1 + k, cm.wall2);
      for (const [bu, side] of [[1, pu], [w - 2, mu]] as [number, number][]) {
        T(bu, 1, B.bed, h.dir);
        if (kind === 'hotel') T(bu + (bu === 1 ? 1 : -1), 1, B.bed, h.dir);
        chest(bu, d - 5, Y1, kind === 'hotel' && f === n - 1 ? LOOT.mansion_bedroom : LOOT.v_cottage, side);
        T(bu, 3, B.planter, 1 + ((bu + f) % 6));
        P(bu === 1 ? 3 : w - 4, 2, Y1 - 1, [B.wool_blue, B.wool_pink, B.wool_lime, B.wool_yellow, B.wool_cyan][(f + bu) % 5]);
      }
    } else if (kind === 'libtower') {
      for (let vv = 1; vv < d - 4; vv++) for (let k = 0; k < 2; k++) { T(1, vv, B.bookshelf, 0, k); T(w - 2, vv, B.bookshelf, 0, k); }
      T(mid, 1, B.workbench); T(mid - 1, 1, B.bookshelf); T(mid + 1, 1, B.bookshelf);
      if (f === n - 1) chest(mid, 2, Y1, LOOT.v_library, h.dir);
    } else if (kind === 'townhall') {
      for (let u = 1; u < w - 1; u++) if (u % 3 === 0) T(u, 1, B.bookshelf);
      if (f === n - 1) { for (let u = 3; u <= w - 4; u++) { T(u, 4, B.workbench); T(u, 3, cm.steps, stepMeta(back)); T(u, 5, cm.steps, stepMeta(h.dir)); } }
      else { T(2, 3, B.workbench); T(w - 3, 3, B.workbench); T(1, 3, cm.steps, stepMeta(pu)); T(w - 2, 3, cm.steps, stepMeta(mu)); chest(1, d - 5, Y1, LOOT.v_library, pu); }
    } else if (kind === 'tower') {
      T(1, 1, B.bed, h.dir); chest(w - 2, 1, Y1, LOOT.v_smithy, mu); T(1, 3, B.planter, 1 + f);
    } else if (kind === 'market') {
      for (let u = 1; u < w - 1; u += 2) T(u, 1, B.hay);
      T(w - 2, 3, B.hay); chest(1, 3, Y1, LOOT.v_farmhouse, pu); T(mid + 2, 1, B.bed, h.dir);
    } else if (kind === 'shop') {
      T(1, 1, B.bed, h.dir); chest(w - 2, 1, Y1, LOOT.v_cottage, mu); T(1, 3, B.planter, 2); T(w - 2, 3, B.bookshelf);
    }
  }
  // the roof
  const roofT = top;
  if (kind === 'market' || kind === 'shop' || kind === 'libtower') {
    // hipped: the Market Hall's with a glass ridge; the Library Tower's a tall steep spire
    const X0 = h.minX - 1, X1 = h.maxX + 1, Z0 = h.minZ - 1, Z1 = h.maxZ + 1;
    if (hit(c, X0, Z0, X1, Z1)) {
      if (kind === 'libtower') {
        for (let k = 0; k * 2 < Math.min(w, d) + 2; k++) {
          const yy = roofT + k * 2, a0 = X0 + k, a1 = X1 - k, b0 = Z0 + k, b1 = Z1 - k;
          if (a1 < a0 || b1 < b0) break;
          for (let x = a0; x <= a1; x++) for (let z = b0; z <= b1; z++) {
            const e = x === a0 || x === a1 || z === b0 || z === b1;
            if (!e) continue;
            c.put(x, yy, z, cm.steps, x === a0 ? 1 : x === a1 ? 3 : z === b0 ? 2 : 0);
            c.put(x, yy + 1, z, cm.roof);
          }
          if (a1 - a0 <= 1) { for (let x = a0; x <= a1; x++) for (let z = b0; z <= b1; z++) c.put(x, yy + 2, z, cm.glazed); const [cx, cz] = at(mid, d >> 1); c.set(cx, yy + 3, cz, B.lamp); break; }
        }
        // the floor of the attic
        for (let u = 0; u < w; u++) for (let vv = 0; vv < d; vv++) S(u, vv, roofT, u === 0 || vv === 0 || u === w - 1 || vv === d - 1 ? cm.trim : cm.floor);
      } else hip(c, X0, X1, Z0, Z1, roofT, () => [cm.steps, true], kind === 'market' ? B.glass : cm.roof, kind === 'market' ? B.glass : cm.slab);
    }
  } else {
    // flat roof with a parapet: a roof garden (flats, hotel, tower) or the Town Hall's clock tower
    for (let u = 0; u < w; u++) for (let vv = 0; vv < d; vv++) {
      const edge = u === 0 || u === w - 1 || vv === 0 || vv === d - 1;
      if (h.climb.length >= n && vv === ((n - 1) % 2 === 0 ? st.r0 : st.r1) && u === ((n - 1) % 2 === 0 ? st.a + 3 : st.a)) continue; // the top step
      S(u, vv, roofT, edge ? cm.corner : cm.slab === B.brick_slab ? B.stone_bricks : cm.trim);
      if (edge) S(u, vv, roofT + 1, kind === 'tower' && (u + vv) % 2 ? 0 : (u + vv) % 4 === 0 ? cm.glazed : cm.wall, (u + vv) & 3);
    }
    if (h.climb.length >= n) {
      // the last flight comes up through the roof: open the hole over it
      const f = n - 1, even = f % 2 === 0, row = even ? st.r0 : st.r1;
      for (let k = 0; k < 3; k++) P(even ? st.a + k : st.a + 3 - k, row, roofT, 0);
    }
    if (kind === 'townhall') {
      // a clock tower in the middle of the roof
      const cu = mid, cv = 3;
      for (let du = -2; du <= 2; du++) for (let dv = -2; dv <= 2; dv++) {
        const e = Math.abs(du) === 2 || Math.abs(dv) === 2;
        for (let k = 1; k <= 5; k++) if (e) S(cu + du, cv + dv, roofT + k, (Math.abs(du) === 2 && Math.abs(dv) === 2) ? cm.corner : k === 3 && (du === 0 || dv === 0) ? bb('clock_face', cm.glazed) : cm.wall2);
        S(cu + du, cv + dv, roofT + 6, e ? cm.trim : cm.wall2);
      }
      P(cu, cv, roofT + 5, B.hanging_lamp, 1);
      for (let k = 0; k < 3; k++) for (let du = -2 + k; du <= 2 - k; du++) for (let dv = -2 + k; dv <= 2 - k; dv++) {
        const e = Math.abs(du) === 2 - k || Math.abs(dv) === 2 - k;
        if (e || k === 2) S(cu + du, cv + dv, roofT + 7 + k, k === 2 ? cm.glazed : cm.steps, du === -(2 - k) ? stepMeta(mu) : du === 2 - k ? stepMeta(pu) : dv === -(2 - k) ? stepMeta(h.dir) : stepMeta(back));
      }
      P(cu, cv, roofT + 10, B.lamp);
    } else {
      // planters and lamps on the roof
      for (const [u, vv] of [[1, 1], [w - 2, 1]]) { P(u, vv, roofT + 1, B.planter, 1 + ((u + h.minZ) & 3)); }
      for (const [u, vv] of [[0, 0], [w - 1, 0], [0, d - 1], [w - 1, d - 1]]) { P(u, vv, roofT + 2, B.fence); P(u, vv, roofT + 3, B.hanging_lamp, 0); }
      if (kind !== 'tower') for (let u = 3; u <= w - 4; u += 2) P(u, 2, roofT + 1, B.planter, 1 + (u % 6));
    }
  }
  // steps up to the door, a doormat path
  P(mid, -1, y, B.stone_bricks);
}

/** A narrow city townhouse: two storeys in the city's (biome's) style, a ladder up the back. */
function drawTownhouse(c: Ctx, h: House) {
  if (!hit(c, h.minX - 3, h.minZ - 3, h.maxX + 3, h.maxZ + 3)) return;
  const m = styleMats(h.style, hash3(h.minX, 9, h.minZ, c.s));
  if (m.roofKind === 'leafy') { m.roof = m.steps === B.oak_steps ? B.oak_planks : bb('jungle_planks', B.oak_planks); m.roofKind = 'hip'; m.top = m.roof; }
  const at = houseFrame(h), y = h.y, w = h.w, d = h.d, F1 = y + 4;
  const P = (u: number, vv: number, yy: number, id: number, meta = 0) => { const [x, z] = at(u, vv); if (hit(c, x, z, x, z)) c.set(x, yy, z, id, meta); };
  groundwork(c, { ...h, stoop: undefined } as House, { ...m, lift: 0 }, y + 16);
  walls(c, h, m, 0, 4, [2], true);
  walls(c, h, m, 1, 4, [2, 3], false);
  for (let u = 0; u < w; u++) for (let vv = 0; vv < d; vv++) {
    const edge = u === 0 || u === w - 1 || vv === 0 || vv === d - 1;
    const [x, z] = at(u, vv);
    if (!hit(c, x, z, x, z)) continue;
    if (edge) c.put(x, F1, z, m.trim, h.style === 'mesa' ? (u + vv) & 3 : 0);
    else if (!(u === 1 && vv === d - 2)) c.set(x, F1, z, m.floor);
  }
  doorAt(c, h);
  // a ladder on the back wall, up through the floor
  const lm = torchMetaFor(...dirVec(h, 0, 1));
  for (let k = 1; k <= 4; k++) P(1, d - 2, y + k, B.ladder, lm);
  const pu = facing(...dirVec(h, 1, 0));
  P(w - 2, d - 2, y + 1, B.chest, chestMeta(facing(...dirVec(h, -1, 0)), LOOT.v_cottage));
  P(w - 2, 1, y + 1, B.workbench); P(w - 3, 1, y + 1, m.steps, stepMeta(pu));
  P(3, 2, y + 3, B.hanging_lamp, 1); P(3, 4, F1 + 3, B.hanging_lamp, 1);
  P(w - 2, 1, F1 + 1, B.bed, h.dir); P(1, 1, F1 + 1, B.planter, 1 + (h.minX & 3)); P(w - 2, 3, F1 + 1, B.bookshelf);
  // window boxes of flowers under the upstairs windows
  for (const u of [1, w - 2]) P(u, -1, F1 + 1, B.planter, 1 + ((u + h.minZ) % 6));
  const top = roofOf(c, h, m, y + 8);
  if (m.chimney) { const [x, z] = at(w - 2, d - 1); for (let k = y + 1; k <= top + 1; k++) c.put(x, k, z, B.bricks); }
  P(Math.floor(w / 2), -1, y, m.path[0]);
}

// ---------------------------------------------------------------- farms
function drawFarm(c: Ctx, f: Farm, m: Mats) {
  if (!hit(c, f.minX - 2, f.minZ - 2, f.maxX + 2, f.maxZ + 2)) return;
  const y = f.y;
  for (let x = f.minX - 1; x <= f.maxX + 1; x++) for (let z = f.minZ - 1; z <= f.maxZ + 1; z++) {
    if (!hit(c, x, z, x, z)) continue;
    const inner = x > f.minX && x < f.maxX && z > f.minZ && z < f.maxZ;
    const edge = !inner && x >= f.minX && x <= f.maxX && z >= f.minZ && z <= f.maxZ;
    level(c, x, z, y, inner ? B.farmland : m.ground === B.sand || m.ground === bb('red_sand', B.sand) ? B.dirt : m.ground, B.dirt, 4);
    if (edge && !(x === f.door[0] && z === f.door[1])) c.set(x, y + 1, z, B.fence);
  }
  for (const [x, z] of f.crops) c.set(x, y + 1, z, B.wheat, Math.min(3, Math.floor(hash3(x, 13, z, c.s) * 5)));
  // the water channel down the middle (the crop cells skip it)
  const crop = new Set(f.crops.map(q => `${q[0]},${q[1]}`));
  for (let x = f.minX + 1; x < f.maxX; x++) for (let z = f.minZ + 1; z < f.maxZ; z++) if (!crop.has(`${x},${z}`)) { c.set(x, y, z, B.water); c.set(x, y - 1, z, B.dirt); }
  c.set(f.porch[0], c.v.city ? y : Math.max(SEA, c.h(f.porch[0], f.porch[1])), f.porch[1], m.path[0]);
}

// ---------------------------------------------------------------- villages
function drawVillage(c: Ctx) {
  const v = c.v, m = styleMats(v.style, 0);
  // paths from every porch to the centre (they go round its middle)
  for (const s of v.paths) {
    if (!hit(c, Math.min(s.x0, s.x1) - 2, Math.min(s.z0, s.z1) - 2, Math.max(s.x0, s.x1) + 2, Math.max(s.z0, s.z1) + 2)) continue;
    pathCells(c, lineCells(s.x0, s.z0, s.x1, s.z1, v.ringR - 0.8), m);
  }
  for (const h of v.houses) drawBuilding(c, h);
  if (v.bridges) drawBridges(c, m);
  for (const f of v.farms) drawFarm(c, f, m);
  if (hit(c, v.x - 8, v.z - 8, v.x + 8, v.z + 8)) centrepiece(c, m);
  for (const [x, z] of v.lamps) if (hit(c, x, z, x, z)) { const g = Math.max(SEA, c.h(x, z)); if (g > SEA) lampPost(c, x, g, z, m); }
}

/** The middle of a village: a well, a fountain, a fire pit, a pond... one for each style. */
function centrepiece(c: Ctx, m: Mats) {
  const v = c.v, y = v.y, X = v.x, Z = v.z;
  // a little plaza
  const R = v.style === 'cherry' || v.style === 'mesa' || v.style === 'swamp' ? 4 : 3;
  for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) if (dx * dx + dz * dz <= R * R + 2) {
    const x = X + dx, z = Z + dz;
    if (!hit(c, x, z, x, z)) continue;
    const g = c.h(x, z);
    for (let k = Math.min(g + 1, y); k < y; k++) c.set(x, k, z, m.found);
    c.set(x, y, z, v.style === 'swamp' ? B.oak_planks : m.path[Math.floor(hash3(x, 5, z, c.s) * m.path.length)]);
    for (let k = y + 1; k <= Math.max(g + 2, y + 5); k++) c.set(x, k, z, 0);
  }
  const P = (dx: number, k: number, dz: number, id: number, meta = 0) => c.set(X + dx, y + k, Z + dz, id, meta);
  const well = (rim: number, post: number, cap: number, capMeta = 0) => {
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const e = dx || dz;
      for (let k = -4; k <= 0; k++) P(dx, k, dz, e || k === -4 ? m.found : B.water);
      P(dx, 1, dz, e ? rim : 0);
      for (let k = 2; k <= 3; k++) P(dx, k, dz, dx && dz ? post : 0);
      P(dx, 4, dz, cap, capMeta);
    }
    P(0, 3, 0, B.hanging_lamp, 1);
  };
  switch (v.style) {
    case 'plains': case 'timber': well(B.cobble, B.fence, v.style === 'timber' ? B.pine_planks : B.cobble_slab); if (v.style === 'timber') for (const [dx, dz, f] of [[-2, 0, 1], [2, 0, 3], [0, -2, 2], [0, 2, 0]]) P(dx, 4, dz, B.pine_steps, f); break;
    case 'forest': case 'birch': well(B.mossy_cobble, m.corner, m.roof); for (const [dx, dz, f] of [[-2, 0, 1], [2, 0, 3], [0, -2, 2], [0, 2, 0]]) P(dx, 4, dz, m.steps, f); P(0, 5, 0, m.roof); break;
    case 'savanna': well(B.cobble, m.corner, B.hay); P(0, 5, 0, B.hay); break;
    case 'desert': {
      well(B.sandstone, B.sandstone, B.sandstone);
      for (let dy = 0; dy <= 2; dy++) for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) { const d = Math.hypot(dx, dz, dy * 1.2); if (d <= 2.4 && d > 1.4) P(dx, 4 + dy, dz, m.trim); }
      break;
    }
    case 'snowy': {
      // a fire pit with benches round it and lamps
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) P(dx, 1, dz, dx || dz ? B.cobble_slab : B.furnace_lit);
      for (const [dx, dz, f] of [[-3, 0, 3], [3, 0, 1], [0, -3, 0], [0, 3, 2]]) { P(dx, 1, dz, m.steps, f); P(dx + (dz ? 1 : 0), 1, dz + (dx ? 1 : 0), m.steps, f); }
      for (const [dx, dz] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) lampPost(c, X + dx, y, Z + dz, m);
      break;
    }
    case 'mountains': {
      // a stone fountain: a basin of water round a slate pillar with a lamp on top
      for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
        const e = Math.abs(dx) === 2 || Math.abs(dz) === 2;
        P(dx, -1, dz, B.stone_bricks);
        P(dx, 0, dz, e ? B.stone_bricks : B.water);
        if (e) P(dx, 1, dz, B.stone_brick_steps, Math.abs(dx) === 2 ? (dx < 0 ? 1 : 3) : dz < 0 ? 2 : 0);
      }
      for (let k = 0; k <= 2; k++) P(0, k, 0, B.polished_slate);
      P(0, 3, 0, B.hanging_lamp, 0);
      break;
    }
    case 'mesa': {
      // a mosaic of glazed tiles round a terracotta well
      const tiles = GLAZED.length ? GLAZED : [B.terracotta];
      for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
        const q = (dx >= 0 ? 1 : 0) + (dz >= 0 ? 2 : 0);
        if (Math.abs(dx) >= 2 || Math.abs(dz) >= 2) P(dx, 0, dz, tiles[(2 + (Math.abs(dx) + Math.abs(dz)) % 3) % tiles.length], [0, 1, 3, 2][q]);
      }
      well(B.terracotta, m.corner, m.top);
      break;
    }
    case 'cherry': {
      // a pond with lily pads, chalk round it, a blossom tree beside it
      for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
        if (Math.abs(dx) === 2 && Math.abs(dz) === 2) { P(dx, 0, dz, m.base); continue; }
        P(dx, -1, dz, B.dirt); P(dx, 0, dz, B.water);
        if (hash3(dx, 22, dz, c.s) < 0.3) P(dx, 1, dz, B.lily);
      }
      for (const [dx, dz] of [[-3, -3], [3, 3]]) lampPost(c, X + dx, y, Z + dz, m);
      smallTree(c, X + 4, y, Z - 3, bb('blossom_log', B.birch_log), bb('blossom_leaves', B.oak_leaves));
      break;
    }
    case 'swamp': {
      // a plank platform on posts with a rail and lamps
      for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) {
        if (dx * dx + dz * dz > 18) continue;
        const g = c.h(X + dx, Z + dz);
        for (let k = g + 1; k < y; k++) if (Math.abs(dx) % 3 === 0 && Math.abs(dz) % 3 === 0) P(dx, k - y, dz, B.oak_log);
      }
      for (const [dx, dz] of [[-3, -2], [3, 2], [-2, 3], [2, -3]]) { P(dx, 1, dz, B.fence); P(dx, 2, dz, B.fence); P(dx, 3, dz, B.hanging_lamp, 0); }
      P(0, 1, 0, B.oak_log); P(0, 2, 0, B.oak_log); P(0, 3, 0, B.lamp);
      break;
    }
    case 'jungle': {
      // a totem of jungle logs with a leafy crown and torches
      for (let k = 1; k <= 5; k++) P(0, k, 0, m.corner);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { P(dx, 3, dz, B.torch, torchMetaFor(-dx, -dz)); P(dx, 6, dz, m.roof); }
      P(0, 6, 0, m.roof); P(0, 7, 0, m.roof);
      for (const [dx, dz] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) lampPost(c, X + dx, y, Z + dz, m);
      break;
    }
  }
}

// ---------------------------------------------------------------- cities
function cityPave(v: Village): { street: number[]; mid: number; a: number; b: number; wall: number } {
  const P = (k: string, fb: number) => bb(k, fb);
  switch (v.style) {
    case 'desert': return { street: [B.sandstone, B.sandstone, P('chalkstone', B.sandstone)], mid: P('polished_chalkstone', B.sandstone), a: B.sandstone, b: P('polished_chalkstone', B.sandstone), wall: B.sandstone };
    case 'mesa': return { street: [P('terracotta_white', B.terracotta), B.terracotta], mid: P('terracotta_red', B.terracotta), a: P('terracotta_white', B.terracotta), b: P('terracotta_orange', B.terracotta), wall: P('terracotta_red', B.terracotta) };
    case 'snowy': case 'mountains': return { street: [B.cobble, B.stone_bricks, B.cobble], mid: B.polished_slate, a: B.stone_bricks, b: B.polished_slate, wall: B.stone_bricks };
    case 'cherry': return { street: [P('polished_chalkstone', B.stone_bricks), B.stone_bricks], mid: P('polished_rosestone', B.bricks), a: P('polished_chalkstone', B.stone_bricks), b: P('polished_rosestone', B.bricks), wall: P('polished_chalkstone', B.stone_bricks) };
    default: return { street: [B.stone_bricks, B.stone_bricks, B.cobble, P('cracked_stone_bricks', B.stone_bricks)], mid: P('polished_ashstone', B.gravel), a: P('polished_chalkstone', B.stone_bricks), b: B.stone_bricks, wall: B.stone_bricks };
  }
}
function drawCity(c: Ctx) {
  const v = c.v, g = v.grid!, Y = v.y, m = styleMats(v.style, 0), pv = cityPave(v);
  const ox = g.x0 + 1, oz = g.z0 + 1, L = g.x1 - ox; // local 0..L-1 inside the wall
  const lotGround = m.ground === B.sand || m.ground === bb('red_sand', B.sand) ? m.ground : m.ground === B.snowy_grass ? B.snowy_grass : B.grass;
  const plaza = (lx: number, lz: number) => lx >= 39 && lx <= 71 && lz >= 39 && lz <= 71;
  // ---- the ground: levelled, streets paved, the plaza
  for (let z = Math.max(c.z0, oz); z <= Math.min(c.z1, oz + L - 1); z++) for (let x = Math.max(c.x0, ox); x <= Math.min(c.x1, ox + L - 1); x++) {
    const lx = x - ox, lz = z - oz, gr = c.h(x, z);
    for (let k = Math.min(gr + 1, Y); k < Y; k++) c.set(x, k, z, Y - k > 3 ? B.stone : B.dirt);
    const sx = lx % 18, sz = lz % 18;
    let top = lotGround;
    if (plaza(lx, lz)) {
      const d = Math.hypot(lx - 55, lz - 55);
      top = d < 15 ? (Math.floor(d) % 4 === 0 ? pv.b : (lx + lz) % 2 ? pv.a : pv.b) : pv.a;
    } else if (sx <= 2 || sz <= 2) top = (sx === 1 && sz > 2) || (sz === 1 && sx > 2) ? pv.mid : pv.street[Math.floor(hash3(x, 41, z, c.s) * pv.street.length)];
    c.set(x, Y, z, top);
    for (let k = Y + 1; k <= Math.max(gr + 2, Y + 2); k++) c.set(x, k, z, 0);
  }
  // ---- the wall, with gate towers on the main streets and towers at the corners
  for (let z = Math.max(c.z0, oz - 4); z <= Math.min(c.z1, oz + L + 3); z++) for (let x = Math.max(c.x0, ox - 4); x <= Math.min(c.x1, ox + L + 3); x++) {
    const lx = x - ox, lz = z - oz;
    const onWall = (lx === -1 || lx === L) && lz >= -1 && lz <= L || (lz === -1 || lz === L) && lx >= -1 && lx <= L;
    const alongGate = (a: number, b: number) => (a === -1 || a === L) && b >= 54 && b <= 56;
    const gate = alongGate(lx, lz) || alongGate(lz, lx);
    const out = (p: number) => p <= -1 ? -1 - p : p >= L ? p - L : -1; // how far outside the wall line (0 on it)
    const ox_ = out(lx), oz_ = out(lz);
    const towerAt = (_a: number, oa: number, b: number) => oa >= 0 && oa <= 2 && ((b >= 51 && b <= 53) || (b >= 57 && b <= 59) || (b <= -1 && b >= -3) || (b >= L && b <= L + 2));
    const tower = towerAt(lx, ox_, lz) || towerAt(lz, oz_, lx);
    if (!onWall && !tower) continue;
    const gr = c.h(x, z), base = Math.min(gr, Y) - 2;
    const hgt = tower ? Y + 8 : Y + 4;
    for (let k = base; k <= hgt; k++) c.set(x, k, z, tower && k === hgt ? m.trim === B.oak_log ? pv.b : pv.b : pv.wall);
    if (gate && !tower) { for (let k = Y + 1; k <= Y + 3; k++) c.set(x, k, z, 0); c.set(x, Y, z, pv.mid); c.set(x, Y + 4, z, pv.b); }
    if ((lx + lz) % 2 === 0) c.set(x, hgt + 1, z, pv.wall);
    if (tower && (lx + lz) % 7 === 0) c.set(x, hgt + 1, z, B.hanging_lamp, 0);
  }
  // ---- roads out of the four gates, down (or up) to the land
  const gates: [number, number, number, number][] = [[55, -2, 0, -1], [55, L + 1, 0, 1], [-2, 55, -1, 0], [L + 1, 55, 1, 0]];
  for (const [lx, lz, dx, dz] of gates) {
    const sx = ox + lx, sz = oz + lz, ex = sx + dx * 14, ez = sz + dz * 14;
    if (!hit(c, Math.min(sx, ex) - 2, Math.min(sz, ez) - 2, Math.max(sx, ex) + 2, Math.max(sz, ez) + 2)) continue;
    pathCells(c, lineCells(sx, sz, ex, ez), { ...m, path: pv.street, found: pv.wall, fill: pv.wall, pathSteps: B.stone_brick_steps }, Y, true, 1);
  }
  // ---- the plaza: a fountain, four gardens with trees and benches, lamps
  if (hit(c, ox + 38, oz + 38, ox + 72, oz + 72)) {
    const X = ox + 55, Z = oz + 55;
    for (let dz = -5; dz <= 5; dz++) for (let dx = -5; dx <= 5; dx++) {
      const d = Math.hypot(dx, dz), x = X + dx, z = Z + dz;
      if (d > 4.6) continue;
      if (d > 3.6) { c.set(x, Y, z, pv.b); c.set(x, Y + 1, z, pv.b === B.polished_slate ? B.stone_brick_steps : B.stone_brick_steps, facing(dx, dz)); continue; }
      c.set(x, Y - 2, z, pv.b); c.set(x, Y - 1, z, B.water); c.set(x, Y, z, B.water);
    }
    for (let k = -1; k <= 3; k++) c.set(X, Y + k, Z, pv.a);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { c.set(X + dx, Y + 4, Z + dz, B.stone_brick_steps, stepMeta(facing(-dx, -dz))); c.set(X + dx, Y + 3, Z + dz, B.hanging_lamp, 1); }
    for (const [dx, dz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) c.set(X + dx, Y + 4, Z + dz, B.brick_slab);
    c.set(X, Y + 4, Z, B.water);
    const leaf = v.style === 'cherry' ? bb('blossom_leaves', B.oak_leaves) : v.style === 'jungle' ? bb('jungle_leaves', B.oak_leaves) : v.style === 'snowy' || v.style === 'mountains' ? B.pine_leaves : v.style === 'savanna' ? bb('sunwood_leaves', B.oak_leaves) : B.oak_leaves;
    const log = v.style === 'cherry' ? bb('blossom_log', B.oak_log) : v.style === 'jungle' ? bb('jungle_log', B.oak_log) : v.style === 'snowy' || v.style === 'mountains' ? B.pine_log : v.style === 'savanna' ? bb('sunwood_log', B.oak_log) : B.oak_log;
    for (const [qx, qz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      // a garden square from 8 to 14 out on each side
      for (let a = 8; a <= 14; a++) for (let b2 = 8; b2 <= 14; b2++) {
        const x = X + qx * a, z = Z + qz * b2;
        const edge = a === 8 || a === 14 || b2 === 8 || b2 === 14;
        c.set(x, Y, z, lotGround === B.sand ? B.grass : lotGround === bb('red_sand', B.sand) ? B.grass : lotGround);
        if (edge) { if (!(a === 8 && b2 === 8)) c.set(x, Y + 1, z, (a + b2) % 4 === 0 ? B.planter : leaf, (a + b2) % 4 === 0 ? 1 + ((a + b2) % 6) : 0); }
        else if (hash3(x, 42, z, c.s) < 0.45) c.set(x, Y + 1, z, FLOWERS()[Math.floor(hash3(x, 43, z, c.s) * 6)]);
      }
      smallTree(c, X + qx * 11, Y, Z + qz * 11, log, leaf);
      // benches facing the fountain
      c.set(X + qx * 7, Y + 1, Z + qz * 10, B.stone_brick_steps, facing(-qx, 0));
      c.set(X + qx * 7, Y + 1, Z + qz * 11, B.stone_brick_steps, facing(-qx, 0));
      c.set(X + qx * 10, Y + 1, Z + qz * 7, B.stone_brick_steps, facing(0, -qz));
      c.set(X + qx * 11, Y + 1, Z + qz * 7, B.stone_brick_steps, facing(0, -qz));
      // a lamp at the garden's inner corner
      c.set(X + qx * 7, Y + 1, Z + qz * 7, pv.b); c.set(X + qx * 7, Y + 2, Z + qz * 7, B.fence); c.set(X + qx * 7, Y + 3, Z + qz * 7, B.hanging_lamp, 0);
    }
  }
  // ---- street lamps at the crossings (on the lot corner beside each)
  for (let k = 0; k < 6; k++) for (let n = 0; n < 6; n++) {
    if (k >= 2 && k <= 3 && n >= 2 && n <= 3) continue;
    // at the crossing, and two more along the lot's edges (clear of the doors in the middle)
    for (const [ax, az] of [[3, 3], [3, 13], [13, 3]]) {
      const x = ox + 18 * k + ax, z = oz + 18 * n + az;
      if (!hit(c, x, z, x, z)) continue;
      c.set(x, Y + 1, z, pv.b); c.set(x, Y + 2, z, B.fence); c.set(x, Y + 3, z, B.fence); c.set(x, Y + 4, z, B.hanging_lamp, 0);
    }
  }
  // ---- parks on the lots without buildings: trees, a pond, benches
  const used = new Set<string>();
  for (const p of [...v.houses, ...v.farms]) used.add(`${Math.floor((p.door[0] - ox) / 18)},${Math.floor((p.door[1] - oz) / 18)}`);
  for (let j = 0; j < 6; j++) for (let i = 0; i < 6; i++) {
    if (i >= 2 && i <= 3 && j >= 2 && j <= 3) continue;
    const lx0 = ox + 18 * i + 3, lz0 = oz + 18 * j + 3;
    if (!hit(c, lx0, lz0, lx0 + 14, lz0 + 14)) continue;
    // a lot is a park when no door opens from it
    let park = true;
    for (const p of [...v.houses, ...v.farms]) if (p.minX <= lx0 + 14 && p.maxX >= lx0 && p.minZ <= lz0 + 14 && p.maxZ >= lz0) park = false;
    if (!park) continue;
    const leaf = v.style === 'cherry' ? bb('blossom_leaves', B.oak_leaves) : B.oak_leaves, log = v.style === 'cherry' ? bb('blossom_log', B.oak_log) : B.oak_log;
    for (let a = 5; a <= 9; a++) for (let b2 = 5; b2 <= 9; b2++) {
      const x = lx0 + a, z = lz0 + b2, e = a === 5 || a === 9 || b2 === 5 || b2 === 9;
      if (e) c.set(x, Y, z, pv.a); else { c.set(x, Y - 1, z, B.dirt); c.set(x, Y, z, B.water); if (hash3(x, 44, z, c.s) < 0.3) c.set(x, Y + 1, z, B.lily); }
    }
    for (const [a, b2] of [[2, 2], [12, 2], [2, 12], [12, 12]]) smallTree(c, lx0 + a, Y, lz0 + b2, log, leaf);
    for (let a = 1; a <= 13; a++) for (let b2 = 1; b2 <= 13; b2++) if ((a < 4 || a > 10 || b2 < 4 || b2 > 10) && hash3(lx0 + a, 45, lz0 + b2, c.s) < 0.12) c.set(lx0 + a, Y + 1, lz0 + b2, FLOWERS()[Math.floor(hash3(a, 46, b2, c.s) * 6)]);
    c.set(lx0 + 7, Y + 1, lz0 + 3, B.stone_brick_steps, facing(0, 1)); c.set(lx0 + 7, Y + 1, lz0 + 11, B.stone_brick_steps, facing(0, -1));
  }
  void used;
  // ---- the lots' buildings and farms
  for (const h of v.houses) drawBuilding(c, h);
  for (const f of v.farms) drawFarm(c, f, m);
  void (0 as unknown as Seg);
}

// ---------------------------------------------------------------- floating villages (floatvillage.ts)
/** A floating village's houses and farms in chunk (cx, cz): `ground` gives the top of the island under a
 *  column (there's no land under them: floatvillage.ts builds the islands and bridges first). */
export function drawPlaces(gen: Generator, v: Village, cx: number, cz: number, blocks: Uint8Array, meta: Uint8Array, ground: (x: number, z: number) => number) {
  const x0 = cx * CS, z0 = cz * CS;
  const set: SetFn = (x, y, z, id, m = 0) => {
    x -= x0; z -= z0;
    if (x < 0 || x >= CS || z < 0 || z >= CS || y < 1 || y >= H - 1 || id === undefined) return;
    const i = idx(x, y, z);
    blocks[i] = id; meta[i] = m;
  };
  const c: Ctx = { gen, v, s: v.seed, x0, z0, x1: x0 + CS - 1, z1: z0 + CS - 1, set, put: set, h: ground };
  for (const h of v.houses) drawBuilding(c, h);
  const m = styleMats(v.style, 0);
  for (const f of v.farms) drawFarm(c, f, m);
}
