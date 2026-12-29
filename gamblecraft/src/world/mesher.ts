// Turns a chunk into triangles: only faces you can see, with soft corner shadows (ambient occlusion)
// and flood-filled sun and torch light baked into each corner.

import { B, BLOCKS, WALLPAPER, WOOL_COLORS, block, boxesOf, DIR4, hatchBox, isOpaque, isWet, lightOf, paneArms, POT_PLANTS, rotBox, rotFace, TORCH_WALL } from '../blocks';
import { cropTile, isStem, plantTile, WET_FARMLAND } from '../farming';
import { faceTiles, metaTiles, tileUV, VARIES } from '../textures';
import { CS, H } from './gen';
import { drawRail } from '../rails';
import { ck, DECO, DECO_PAPER, World } from './world';

export interface MeshData {
  pos: Float32Array; uv: Float32Array; light: Uint8Array; index: Uint32Array | Uint16Array;
}
/** solid: everything drawn with cut-out pixels; water and glass: blended see-through passes (render.ts). */
export interface ChunkMesh { solid: MeshData | null; water: MeshData | null; glass: MeshData | null }

export const settings = { fancyLeaves: true };

// ---------------------------------------------------------------- face tables
// face order matches faceTiles(): +x, -x, +y, -y, +z, -z
const N = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
/** The 4th light byte tells the shader which way a face points (0-5, 6 = plant card) and how it
 *  behaves: KIND_SWAY_LEAF moves with the wind, KIND_SWAY_TOP is a plant corner that bends, KIND_GLOW
 *  lights itself (torches, lamps). The shader does the sun shading from the face direction. */
export const KIND_SWAY_LEAF = 1, KIND_SWAY_TOP = 2, KIND_GLOW = 3;
const code = (face: number, kind: number) => kind * 7 + face;
const RAW: number[][][] = [
  [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]],
  [[0, 0, 0], [0, 1, 0], [0, 1, 1], [0, 0, 1]],
  [[0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1]],
  [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]],
  [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]],
  [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]],
];
// put each face's corners in counter-clockwise order seen from outside
const CORNERS = RAW.map((c, f) => {
  const [a, b, d] = [c[0], c[1], c[2]];
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
  const cr = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const dot = cr[0] * N[f][0] + cr[1] * N[f][1] + cr[2] * N[f][2];
  return dot > 0 ? c : [c[0], c[3], c[2], c[1]];
});
/** Texture coordinates of a point on a face (0..1 inside the block). */
function faceUV(f: number, x: number, y: number, z: number): [number, number] {
  switch (f) {
    case 0: return [1 - z, y];
    case 1: return [z, y];
    case 2: return [x, 1 - z];
    case 3: return [x, z];
    case 4: return [x, y];
    default: return [1 - x, y];
  }
}
/** Which way a facing block's front points: meta 0 +z, 1 -x, 2 -z, 3 +x. */
const FRONT_FACE = [4, 1, 5, 0];

// ---------------------------------------------------------------- buffers
class Buf {
  pos = new Float32Array(4096 * 3); uv = new Float32Array(4096 * 2); light = new Uint8Array(4096 * 4); index = new Uint32Array(6144);
  v = 0; i = 0;
  reset() { this.v = 0; this.i = 0; }
  private grow() {
    const g = <T extends Float32Array | Uint8Array | Uint32Array>(a: T, n: number): T => { const b = new (a.constructor as { new(n: number): T })(n); b.set(a); return b; };
    const cap = this.pos.length / 3 * 2;
    this.pos = g(this.pos, cap * 3); this.uv = g(this.uv, cap * 2); this.light = g(this.light, cap * 4); this.index = g(this.index, cap * 1.5);
  }
  vert(x: number, y: number, z: number, u: number, v: number, sky: number, blk: number, ao: number, w: number) {
    if (this.v * 3 + 3 > this.pos.length) this.grow();
    const k = this.v;
    this.pos[k * 3] = x; this.pos[k * 3 + 1] = y; this.pos[k * 3 + 2] = z;
    this.uv[k * 2] = u; this.uv[k * 2 + 1] = v;
    this.light[k * 4] = sky; this.light[k * 4 + 1] = blk; this.light[k * 4 + 2] = ao; this.light[k * 4 + 3] = w;
    this.v++;
  }
  quad(flip: boolean) {
    if (this.i + 6 > this.index.length) this.grow();
    const b = this.v - 4, x = this.index;
    if (!flip) { x[this.i++] = b; x[this.i++] = b + 1; x[this.i++] = b + 2; x[this.i++] = b; x[this.i++] = b + 2; x[this.i++] = b + 3; }
    else { x[this.i++] = b + 1; x[this.i++] = b + 2; x[this.i++] = b + 3; x[this.i++] = b + 1; x[this.i++] = b + 3; x[this.i++] = b; }
  }
  out(): MeshData | null {
    if (!this.i) return null;
    const idx = this.v < 65536 ? Uint16Array.from(this.index.subarray(0, this.i)) : this.index.slice(0, this.i);
    return { pos: this.pos.slice(0, this.v * 3), uv: this.uv.slice(0, this.v * 2), light: this.light.slice(0, this.v * 4), index: idx };
  }
}
const solidBuf = new Buf(), waterBuf = new Buf(), glassBuf = new Buf();
/** Blocks drawn truly see-through and tinted, blended over the world after water: glass, panes, tinted glass. */
export const isGlass = new Uint8Array(256);
for (let id = 1; id < 256; id++) {
  const k = BLOCKS[id]?.key;
  if (k && (k === 'glass' || k === 'window_pane' || k.startsWith('tinted_glass_'))) isGlass[id] = 1;
}

// ---------------------------------------------------------------- the region around a chunk
const M = 14, R = CS + 2 * M, RR = R * R;
let ids = new Uint8Array(RR * (H + 1)), metas = new Uint8Array(RR * (H + 1));
let sky = new Uint8Array(RR * (H + 1)), blk = new Uint8Array(RR * (H + 1));
let queue = new Int32Array(RR * (H + 1));
/** Extra light lost going through a block (water and leaves dim the light a little). */
const EXTRA = new Uint8Array(256);
EXTRA[B.water] = 1; EXTRA[B.oak_leaves] = 1; EXTRA[B.birch_leaves] = 1; EXTRA[B.pine_leaves] = 1; EXTRA[B.ice] = 1;
for (let id = 1; id < 256; id++) if (isWet[id]) EXTRA[id] = 1; // underwater plants: water dims the light the same
EXTRA[B.jungle_leaves] = 1; EXTRA[B.sunwood_leaves] = 1; EXTRA[B.blossom_leaves] = 1; EXTRA[B.curtain] = 1;
/** Leaves that sway, see through when fancy and have a '_fast' tile; glazed terracotta turns its pattern with meta & 3. */
const LEAF = new Uint8Array(256), TURNS = new Uint8Array(256);
for (const k of ['oak', 'birch', 'pine', 'jungle', 'sunwood', 'blossom']) LEAF[B[`${k}_leaves`]] = 1;
for (const d of BLOCKS) if (d && d.key.startsWith('glazed_terracotta')) TURNS[d.id] = 1;
const opq = isOpaque;
const ri = (x: number, y: number, z: number) => ((y < 0 ? 0 : y) * R + (z + M)) * R + (x + M);

function fillRegion(world: World, cx: number, cz: number): number {
  let top = 0;
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const c = world.chunks.get(ck(cx + dx, cz + dz));
    if (c && c.top > top) top = c.top;
  }
  const yMax = Math.min(H, top + 1);
  const n = RR * (yMax + 1);
  ids.fill(0, 0, n); metas.fill(0, 0, n);
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const c = world.chunks.get(ck(cx + dx, cz + dz));
    if (!c) continue;
    // the part of this chunk inside the region
    const lx0 = Math.max(0, -M - dx * CS), lx1 = Math.min(CS, CS + M - dx * CS);
    const lz0 = Math.max(0, -M - dz * CS), lz1 = Math.min(CS, CS + M - dz * CS);
    if (lx0 >= lx1 || lz0 >= lz1) continue;
    for (let y = 0; y < yMax; y++) for (let lz = lz0; lz < lz1; lz++) {
      const src = (y * CS + lz) * CS, dst = ri(dx * CS, y, dz * CS + lz);
      for (let lx = lx0; lx < lx1; lx++) { ids[dst + lx] = c.blocks[src + lx]; metas[dst + lx] = c.meta[src + lx]; }
    }
  }
  return yMax;
}

function light(yMax: number) {
  const n = RR * (yMax + 1);
  sky.fill(0, 0, n); blk.fill(0, 0, n);
  // the top layer is open sky
  sky.fill(15, RR * yMax, n);
  // sunlight straight down each column
  for (let c = 0; c < RR; c++) {
    let l = 15;
    for (let y = yMax - 1; y >= 0; y--) {
      const i = y * RR + c, id = ids[i];
      if (opq[id]) l = 0;
      else if (EXTRA[id]) l = Math.max(0, l - EXTRA[id] - 1);
      sky[i] = l;
    }
  }
  // spread sideways and down into caves and under overhangs
  let qh = 0, qt = 0;
  const qn = queue.length;
  for (let y = 0; y < yMax; y++) for (let z = 1; z < R - 1; z++) for (let x = 1; x < R - 1; x++) {
    const i = y * RR + z * R + x, l = sky[i];
    if (l < 2) continue;
    if ((sky[i + 1] < l - 1 && !opq[ids[i + 1]]) || (sky[i - 1] < l - 1 && !opq[ids[i - 1]]) || (sky[i + R] < l - 1 && !opq[ids[i + R]]) ||
      (sky[i - R] < l - 1 && !opq[ids[i - R]]) || (y > 0 && sky[i - RR] < l - 1 && !opq[ids[i - RR]])) queue[qt++ % qn] = i;
  }
  spread(sky, qh, qt, yMax);
  // torches, lamps, glowshrooms...
  qh = 0; qt = 0;
  for (let i = 0; i < RR * yMax; i++) {
    const e = lightOf[ids[i]];
    if (e) { blk[i] = e; queue[qt++ % qn] = i; }
  }
  spread(blk, qh, qt, yMax);
}
function spread(L: Uint8Array, qh: number, qt: number, yMax: number) {
  const qn = queue.length, lim = RR * yMax;
  while (qh < qt) {
    const i = queue[qh++ % qn], l = L[i];
    if (l < 2) continue;
    const x = i % R, z = ((i / R) | 0) % R;
    const nb = [x < R - 1 ? i + 1 : -1, x > 0 ? i - 1 : -1, z < R - 1 ? i + R : -1, z > 0 ? i - R : -1, i + RR < lim ? i + RR : -1, i - RR];
    for (let k = 0; k < 6; k++) {
      const j = nb[k];
      if (j < 0) continue;
      const id = ids[j];
      if (opq[id]) continue;
      const nl = l - 1 - EXTRA[id];
      if (nl > L[j]) { L[j] = nl; if (nl > 1) queue[qt++ % qn] = j; }
    }
  }
}

/** The tile of a side's paint or wallpaper (world.ts `decoValue`), by value. */
const decoTiles = new Map<number, string>();
function decoTile(v: number): string {
  let t = decoTiles.get(v);
  if (!t) {
    const c = WOOL_COLORS[v & 15] ?? 'white';
    t = v >> 8 === DECO_PAPER ? `wp_${Math.min(WALLPAPER.length - 1, (v >> 4) & 15)}_${c}` : `paint_${c}`;
    decoTiles.set(v, t);
  }
  return t;
}

// ---------------------------------------------------------------- building the mesh
export function meshChunk(world: World, cx: number, cz: number): ChunkMesh {
  const yMax = fillRegion(world, cx, cz);
  light(yMax);
  solidBuf.reset(); waterBuf.reset(); glassBuf.reset();
  const fancy = settings.fancyLeaves;
  const ox = cx * CS, oz = cz * CS;
  // paint and wallpaper on single sides of this chunk's blocks (only looked up when it has any)
  const deco = world.edits.get(DECO + ck(cx, cz));

  const isLeaf = (id: number) => LEAF[id] === 1;
  // does a face of block `id` next to neighbour `nid` need drawing?
  const show = (id: number, nid: number) => {
    if (opq[nid]) return false;
    if (!fancy && isLeaf(nid)) return false;
    if (nid === id && (BLOCKS[id].cutout || id === B.water)) return isLeaf(id) && fancy;
    return true;
  };
  /** Water's sides: an underwater plant's cell is water too (blocks.ts isWet), so no face between them. */
  const water = (y: number, i: number, wx: number, wz: number, x: number, z: number) => {
    const above = ids[ri(x, y + 1, z)];
    const top = above === B.water || isWet[above] ? 1 : 0.875;
    for (let f = 0; f < 6; f++) {
      const n = N[f], nid = ids[ri(x + n[0], y + n[1], z + n[2])];
      if (y + n[1] < 0 || opq[nid] || nid === B.water || isWet[nid] || (nid === B.ice && f === 2)) continue;
      box(waterBuf, f, y, wx, wz, 0, 0, 0, 1, top, 1, 'water', i);
    }
  };

  for (let y = 0; y < yMax; y++) for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
    const i = ri(x, y, z), id = ids[i];
    if (!id) continue;
    const d = BLOCKS[id];
    if (!d) continue;
    const wx = ox + x, wz = oz + z;
    if (d.shape === 'cube') {
      const tiles = VARIES[id] ? metaTiles(id, metas[i]) : faceTiles(id);
      let tl = tiles, front = -1;
      if (id === B.farmland && metas[i] & 1) tl = WET_FARMLAND; // wet farmland is darker (farming.ts)
      if (d.facing) {
        front = FRONT_FACE[metas[i] & 3];
        tl = [tiles[0], tiles[0], tiles[2], tiles[3], tiles[0], tiles[0]];
        tl[front] = tiles[4];
      }
      if (isLeaf(id) && !fancy) tl = tl.map(t => t + '_fast');
      for (let f = 0; f < 6; f++) {
        const n = N[f], j = ri(x + n[0], y + n[1], z + n[2]);
        if (y + n[1] < 0) continue;
        if (!show(id, ids[j])) continue;
        // a lit stove glows only on its burners and its oven window
        const kind = isLeaf(id) ? KIND_SWAY_LEAF : lightOf[id] && (id !== B.stove_lit || f === 2 || f === front) ? KIND_GLOW : 0;
        const dv = deco ? deco.get(((y * CS + z) * CS + x) * 8 + f) : undefined;
        if (dv) { cubeFace(solidBuf, f, x, y, z, wx, wz, decoTile(dv), kind); continue; }
        cubeFace(isGlass[id] ? glassBuf : solidBuf, f, x, y, z, wx, wz, tl[f], kind, TURNS[id] ? metas[i] & 3 : 0);
      }
    } else if (d.shape === 'liquid') water(y, i, wx, wz, x, z);
    else { shape(d.shape, id, i, x, y, z, wx, wz); if (isWet[id]) water(y, i, wx, wz, x, z); }
  }
  return { solid: solidBuf.out(), water: waterBuf.out(), glass: glassBuf.out() };
}

const AO = [140, 178, 216, 255];
function cubeFace(b: Buf, f: number, x: number, y: number, z: number, wx: number, wz: number, tile: string, kind: number, turn = 0) {
  const n = N[f], [u0, v0, u1, v1] = tileUV(tile);
  const ax = x + n[0], ay = y + n[1], az = z + n[2];
  const a = ri(ax, ay, az);
  const aos = [0, 0, 0, 0];
  for (let k = 0; k < 4; k++) {
    const c = CORNERS[f][k];
    // the two in-plane directions toward this corner
    const t1 = [0, 0, 0], t2 = [0, 0, 0];
    if (n[0] !== 0) { t1[1] = c[1] ? 1 : -1; t2[2] = c[2] ? 1 : -1; }
    else if (n[1] !== 0) { t1[0] = c[0] ? 1 : -1; t2[2] = c[2] ? 1 : -1; }
    else { t1[0] = c[0] ? 1 : -1; t2[1] = c[1] ? 1 : -1; }
    const s1 = ri(ax + t1[0], ay + t1[1], az + t1[2]), s2 = ri(ax + t2[0], ay + t2[1], az + t2[2]);
    const cc = ri(ax + t1[0] + t2[0], ay + t1[1] + t2[1], az + t1[2] + t2[2]);
    const o1 = opq[ids[s1]], o2 = opq[ids[s2]], o3 = opq[ids[cc]];
    const ao = o1 && o2 ? 0 : 3 - o1 - o2 - o3;
    let sk = sky[a], bl = blk[a], cnt = 1;
    if (!o1) { sk += sky[s1]; bl += blk[s1]; cnt++; }
    if (!o2) { sk += sky[s2]; bl += blk[s2]; cnt++; }
    if (!o3 && !(o1 && o2)) { sk += sky[cc]; bl += blk[cc]; cnt++; }
    aos[k] = ao;
    let [fu, fv] = faceUV(f, c[0], c[1], c[2]);
    for (let q = 0; q < turn; q++) { const t = fu; fu = fv; fv = 1 - t; }
    b.vert(wx + c[0], y + c[1], wz + c[2], u0 + (u1 - u0) * fu, v0 + (v1 - v0) * fv,
      Math.round((sk / cnt) * 17), Math.round((bl / cnt) * 17), AO[ao], code(f, kind));
  }
  b.quad(aos[0] + aos[2] < aos[1] + aos[3]);
}

/** A face of a smaller box inside the block, lit evenly from the block's own cell. */
function box(b: Buf, f: number, y: number, wx: number, wz: number,
  x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, tile: string, li: number, uvo?: [number, number, number, number],
  xf?: (x: number, y: number, z: number) => [number, number, number], kind?: number) {
  const [u0, v0, u1, v1] = uvo ?? tileUV(tile);
  const sk = Math.round(sky[li] * 17), bl = Math.round(blk[li] * 17), w = code(f, kind ?? (lightOf[ids[li]] ? KIND_GLOW : 0));
  for (let k = 0; k < 4; k++) {
    const c = CORNERS[f][k];
    const px = c[0] ? x1 : x0, py = c[1] ? y1 : y0, pz = c[2] ? z1 : z0;
    const [fu, fv] = faceUV(f, px, py, pz);
    const [qx, qy, qz] = xf ? xf(px, py, pz) : [px, py, pz];
    b.vert(wx + qx, y + qy, wz + qz, u0 + (u1 - u0) * fu, v0 + (v1 - v0) * fv, sk, bl, 255, w);
  }
  b.quad(false);
}

/** A flat see-through card (plants), drawn from both sides. */
function card(b: Buf, wx: number, y: number, wz: number, ax: number, az: number, bx: number, bz: number, tile: string, li: number, h = 1, yo = 0, sway = true) {
  const [u0, v0, u1, v1] = tileUV(tile);
  const sk = Math.round(sky[li] * 17), bl = Math.round(blk[li] * 17);
  // the top corners bend in the wind; glowing plants stay still and light themselves
  const glow = lightOf[ids[li]] > 0;
  const w = (p: number[]) => code(6, glow ? KIND_GLOW : sway && p[1] > yo ? KIND_SWAY_TOP : 0);
  const P = [[ax, yo, az, u0, v0], [bx, yo, bz, u1, v0], [bx, yo + h, bz, u1, v1], [ax, yo + h, az, u0, v1]];
  for (const p of P) b.vert(wx + p[0], y + p[1], wz + p[2], p[3], p[4], sk, bl, 235, w(p));
  b.quad(false);
  for (const p of [P[1], P[0], P[3], P[2]]) b.vert(wx + p[0], y + p[1], wz + p[2], p[3], p[4], sk, bl, 235, w(p));
  b.quad(false);
}

function shape(s: string, id: number, i: number, x: number, y: number, z: number, wx: number, wz: number) {
  const b = solidBuf, m = metas[i];
  const sideOpen = (f: number) => { const n = N[f]; return !opq[ids[ri(x + n[0], y + n[1], z + n[2])]]; };
  const tiles = VARIES[id] ? metaTiles(id, m) : faceTiles(id);
  switch (s) {
    case 'cross': {
      if (id === B.lily || id === B.pink_petals) {
        const [u0, v0, u1, v1] = tileUV(tiles[0]);
        const sk = Math.round(sky[i] * 17), bl = Math.round(blk[i] * 17), w = code(2, 0);
        b.vert(wx, y + 0.02, wz, u0, v0, sk, bl, 255, w); b.vert(wx, y + 0.02, wz + 1, u0, v1, sk, bl, 255, w);
        b.vert(wx + 1, y + 0.02, wz + 1, u1, v1, sk, bl, 255, w); b.vert(wx + 1, y + 0.02, wz, u1, v0, sk, bl, 255, w);
        b.quad(false);
        return;
      }
      const t = plantTile(id, m) ?? tiles[0];
      card(b, wx, y, wz, 0.12, 0.12, 0.88, 0.88, t, i);
      card(b, wx, y, wz, 0.12, 0.88, 0.88, 0.12, t, i);
      return;
    }
    case 'crop': {
      if (isStem(id)) {
        // a stem: one stalk, or bent over toward the pumpkin or melon it grew (meta & 8, direction in meta >> 4)
        if (m & 8) {
          const [dx, dz] = DIR4[(m >> 4) & 3];
          if (dx) card(b, wx, y, wz, dx > 0 ? 0 : 1, 0.5, dx > 0 ? 1 : 0, 0.5, 'stem_attached', i);
          else card(b, wx, y, wz, 0.5, dz > 0 ? 0 : 1, 0.5, dz > 0 ? 1 : 0, 'stem_attached', i);
        } else {
          const t = cropTile(id, m);
          card(b, wx, y, wz, 0.15, 0.15, 0.85, 0.85, t, i); card(b, wx, y, wz, 0.15, 0.85, 0.85, 0.15, t, i);
        }
        return;
      }
      const t = cropTile(id, m);
      card(b, wx, y, wz, 0.25, 0, 0.25, 1, t, i); card(b, wx, y, wz, 0.75, 0, 0.75, 1, t, i);
      card(b, wx, y, wz, 0, 0.25, 1, 0.25, t, i); card(b, wx, y, wz, 0, 0.75, 1, 0.75, t, i);
      return;
    }
    case 'torch': {
      // on a wall: the stick starts low against the wall and leans out into the room
      const [dx, dz] = TORCH_WALL[m] ?? [0, 0];
      const xf = m > 0 ? (px: number, py: number, pz: number): [number, number, number] => {
        const lean = 0.42 - py * 0.42;
        return [px + dx * lean, 0.2 + py * 0.85, pz + dz * lean];
      } : undefined;
      for (let f = 0; f < 6; f++) {
        if (f === 3 && !m) continue;
        if (f === 2) { const [u0, v0, u1, v1] = tileUV('torch'); box(b, f, y, wx, wz, 7 / 16, 0, 7 / 16, 9 / 16, 14 / 16, 9 / 16, 'torch', i, [u0 + (u1 - u0) * 7 / 16, v0 + (v1 - v0) * 12 / 16, u0 + (u1 - u0) * 9 / 16, v0 + (v1 - v0) * 13 / 16], xf); continue; }
        box(b, f, y, wx, wz, 7 / 16, 0, 7 / 16, 9 / 16, 14 / 16, 9 / 16, 'torch', i, undefined, xf);
      }
      return;
    }
    case 'portal': {
      // a glowing pane across the middle of the cell, seen from both sides (meta 0: faces ±z, 1: faces ±x)
      const fs = m & 1 ? [0, 1] : [4, 5];
      for (const f of fs) if (m & 1) box(b, f, y, wx, wz, 0.5, 0, 0, 0.5, 1, 1, tiles[f], i); else box(b, f, y, wx, wz, 0, 0, 0.5, 1, 1, 0.5, tiles[f], i);
      return;
    }
    case 'slab':
      for (let f = 0; f < 6; f++) if (f === 2 || sideOpen(f)) box(b, f, y, wx, wz, 0, 0, 0, 1, 0.5, 1, tiles[f], i);
      return;
    case 'bed':
      for (let f = 0; f < 6; f++) if (f === 2 || sideOpen(f)) box(b, f, y, wx, wz, 0, 0, 0, 1, 9 / 16, 1, tiles[f], i);
      return;
    case 'cactus': {
      const e = 1 / 16;
      for (let f = 0; f < 6; f++) {
        if ((f === 2 || f === 3) && !sideOpen(f)) continue;
        if ((f === 2 && ids[ri(x, y + 1, z)] === B.cactus) || (f === 3 && ids[ri(x, y - 1, z)] === B.cactus)) continue;
        box(b, f, y, wx, wz, e, 0, e, 1 - e, 1, 1 - e, tiles[f], i);
      }
      return;
    }
    case 'door': {
      let f = m & 3;
      if (m & 4) f = (f + 1) & 3;
      const t = 3 / 16, tile = m & 8 ? 'door_top' : 'door_bottom';
      const bx = f === 0 ? [0, 0, 1 - t, 1, 1, 1] : f === 1 ? [0, 0, 0, t, 1, 1] : f === 2 ? [0, 0, 0, 1, 1, t] : [1 - t, 0, 0, 1, 1, 1];
      for (let k = 0; k < 6; k++) box(b, k, y, wx, wz, bx[0], bx[1], bx[2], bx[3], bx[4], bx[5], tile, i);
      return;
    }
    case 'fence': {
      const t = tiles[0];
      const P = [6 / 16, 10 / 16];
      for (let f = 0; f < 6; f++) if (f !== 3 || sideOpen(3)) box(b, f, y, wx, wz, P[0], 0, P[0], P[1], 1, P[1], t, i);
      const conn = (dx: number, dz: number) => { const n = ids[ri(x + dx, y, z + dz)]; return n === B.fence || (opq[n] && n !== 0); };
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (!conn(dx, dz)) continue;
        for (const [y0, y1] of [[6 / 16, 9 / 16], [12 / 16, 15 / 16]]) {
          const x0 = dx > 0 ? P[1] : dx < 0 ? 0 : 7 / 16, x1 = dx > 0 ? 1 : dx < 0 ? P[0] : 9 / 16;
          const z0 = dz > 0 ? P[1] : dz < 0 ? 0 : 7 / 16, z1 = dz > 0 ? 1 : dz < 0 ? P[0] : 9 / 16;
          for (let f = 0; f < 6; f++) box(b, f, y, wx, wz, x0, y0, z0, x1, y1, z1, t, i);
        }
      }
      return;
    }
    default: moreShapes(s, id, m, i, x, y, z, wx, wz, tiles, sideOpen);
  }
}

/** Boxes in the block's 0..1 space; a face on the block's edge is skipped when a solid block hides it. */
function boxFaces(bx: number[], y: number, wx: number, wz: number, tiles: string[], i: number, sideOpen: (f: number) => boolean, skip = -1) {
  for (let f = 0; f < 6; f++) {
    if (f === skip) continue;
    const edge = f === 0 ? bx[3] === 1 : f === 1 ? bx[0] === 0 : f === 2 ? bx[4] === 1 : f === 3 ? bx[1] === 0 : f === 4 ? bx[5] === 1 : bx[2] === 0;
    if (edge && !sideOpen(f)) continue;
    box(solidBuf, f, y, wx, wz, bx[0], bx[1], bx[2], bx[3], bx[4], bx[5], tiles[f], i);
  }
}

/** Steps, ladders, window panes, hatches, hanging lamps, planters and tall flowers. */
function moreShapes(s: string, id: number, m: number, i: number, x: number, y: number, z: number, wx: number, wz: number, tiles: string[], sideOpen: (f: number) => boolean) {
  const b = solidBuf;
  switch (s) {
    case 'steps': {
      const [slab, half] = boxesOf(id, m);
      boxFaces(slab, y, wx, wz, tiles, i, sideOpen);
      // the tall half's face that rests on the slab is hidden
      boxFaces(half, y, wx, wz, tiles, i, sideOpen, m & 4 ? 2 : 3);
      return;
    }
    case 'ladder': {
      const [dx, dz] = TORCH_WALL[m] ?? [0, 0];
      const t = 1 / 16;
      if (dx) { const x0 = dx > 0 ? 1 - t : 0; box(b, 0, y, wx, wz, x0, 0, 0, x0 + t, 1, 1, 'ladder', i); box(b, 1, y, wx, wz, x0, 0, 0, x0 + t, 1, 1, 'ladder', i); }
      else { const z0 = dz > 0 ? 1 - t : 0; box(b, 4, y, wx, wz, 0, 0, z0, 1, 1, z0 + t, 'ladder', i); box(b, 5, y, wx, wz, 0, 0, z0, 1, 1, z0 + t, 'ladder', i); }
      return;
    }
    case 'pane': {
      const b = isGlass[id] ? glassBuf : solidBuf;
      const arms = paneArms((ax, ay, az) => ids[ri(ax, ay, az)], x, y, z), lo = 7 / 16, hi = 9 / 16;
      const up = ids[ri(x, y + 1, z)] === id, down = ids[ri(x, y - 1, z)] === id;
      const t = tiles[0];
      if (arms & 3) {
        const bx = [arms & 2 ? 0 : lo, 0, lo, arms & 1 ? 1 : hi, 1, hi];
        for (let f = 0; f < 6; f++) {
          if ((f === 2 && up) || (f === 3 && down) || (f === 0 && arms & 1) || (f === 1 && arms & 2)) continue;
          box(b, f, y, wx, wz, bx[0], bx[1], bx[2], bx[3], bx[4], bx[5], t, i);
        }
      }
      if (arms & 12) {
        const bx = [lo, 0, arms & 8 ? 0 : lo, hi, 1, arms & 4 ? 1 : hi];
        for (let f = 0; f < 6; f++) {
          if ((f === 2 && up) || (f === 3 && down) || (f === 4 && arms & 4) || (f === 5 && arms & 8)) continue;
          box(b, f, y, wx, wz, bx[0], bx[1], bx[2], bx[3], bx[4], bx[5], t, i);
        }
      }
      return;
    }
    case 'hatch': {
      const bx = hatchBox(m);
      for (let f = 0; f < 6; f++) box(b, f, y, wx, wz, bx[0], bx[1], bx[2], bx[3], bx[4], bx[5], 'hatch', i);
      return;
    }
    case 'lantern': {
      // a little glowing cage with a cap; hanging ones sit lower on a short chain
      const yo = m ? 2 / 16 : 0, a = 5 / 16, c = 11 / 16;
      for (let f = 0; f < 6; f++) box(b, f, y, wx, wz, a, yo, a, c, yo + 7 / 16, c, f === 2 || f === 3 ? 'lantern_top' : 'lantern', i);
      for (let f = 0; f < 6; f++) if (f !== 3) box(b, f, y, wx, wz, 6 / 16, yo + 7 / 16, 6 / 16, 10 / 16, yo + 9 / 16, 10 / 16, 'lantern_top', i);
      if (m) for (const f of [0, 1, 4, 5]) box(b, f, y, wx, wz, 7.5 / 16, yo + 9 / 16, 7.5 / 16, 8.5 / 16, 1, 8.5 / 16, 'lantern_chain', i);
      return;
    }
    case 'pot': {
      const a = 5 / 16, c = 11 / 16;
      for (let f = 0; f < 6; f++) if (f !== 3 || sideOpen(3)) box(b, f, y, wx, wz, a, 0, a, c, 6 / 16, c, f === 2 ? 'planter_top' : 'planter_side', i);
      const plant = POT_PLANTS[m];
      if (plant) {
        const t = BLOCKS[plant].tex as string;
        card(b, wx, y, wz, 0.25, 0.25, 0.75, 0.75, t, i, 0.75, 5 / 16);
        card(b, wx, y, wz, 0.25, 0.75, 0.75, 0.25, t, i, 0.75, 5 / 16);
      }
      return;
    }
    case 'rail': {
      // track on a floor, wall or ceiling (rails.ts): a cut-out sleeper strip and two raised rails along the path
      const sk = Math.round(sky[i] * 17), bl = Math.round(blk[i] * 17);
      drawRail(id, m, wx, y, wz, (c, uv, f, tile) => {
        const [u0, v0, u1, v1] = tileUV(tile), w = code(f, 0);
        for (let k = 0; k < 4; k++) b.vert(c[k][0], c[k][1], c[k][2], u0 + (u1 - u0) * uv[k][0], v0 + (v1 - v0) * uv[k][1], sk, bl, 255, w);
        b.quad(false);
      });
      return;
    }
    case 'table': case 'chair': case 'couch': case 'nightstand': case 'desk': case 'curtain':
      furniture(s, m, i, x, y, z, wx, wz, tiles, sideOpen);
      return;
    case 'cake': {
      // a half-height cake; eaten slices (meta) come off the -x side, showing the layers inside
      const x0 = 1 / 16 + (m & 7) * 2 / 16, a = 1 / 16, c = 15 / 16;
      for (let f = 0; f < 6; f++) if (f !== 3 || sideOpen(3)) box(b, f, y, wx, wz, x0, 0, a, c, 0.5, c, f === 2 ? 'cake_top' : f === 1 && m & 7 ? 'cake_inner' : 'cake_side', i);
      return;
    }
    case 'tall': {
      // two blocks tall: a stem card with the flower card on top of it
      for (const [ax, az, bx, bz] of [[0.12, 0.12, 0.88, 0.88], [0.12, 0.88, 0.88, 0.12]]) {
        card(b, wx, y, wz, ax, az, bx, bz, tiles[0], i, 1, 0, false);
        card(b, wx, y, wz, ax, az, bx, bz, tiles[2], i, 1, 1);
      }
      return;
    }
  }
}

// ---------------------------------------------------------------- furniture (blocks.ts ids 76-79, 92-99)
const S16 = 1 / 16;
/** A box given in 16ths, drawn with its front toward +z and turned to face meta & 3. tl: tiles for the faces as
 *  drawn ([+x, -x, +y, -y, +z front, -z]); `skip` is a bit mask of those faces to leave out; `yo` lifts the box
 *  (its picture is still taken from inside the tile). A face on the block's edge hidden by a solid block isn't drawn. */
function fbox(b16: number[], m: number, y: number, wx: number, wz: number, tl: string[], i: number, sideOpen: (f: number) => boolean,
  kind = 0, skip = 0, yo = 0) {
  const r = rotBox(b16.map(v => v * S16), m);
  const xf = yo ? (px: number, py: number, pz: number): [number, number, number] => [px, py + yo, pz] : undefined;
  for (let f = 0; f < 6; f++) {
    if (skip & (1 << f)) continue;
    const wf = rotFace(f, m);
    const edge = wf === 0 ? r[3] === 1 : wf === 1 ? r[0] === 0 : wf === 2 ? r[4] === 1 && !yo : wf === 3 ? r[1] === 0 && !yo : wf === 4 ? r[5] === 1 : r[2] === 0;
    if (edge && !sideOpen(wf)) continue;
    box(solidBuf, wf, y, wx, wz, r[0], r[1], r[2], r[3], r[4], r[5], tl[f], i, undefined, xf, kind);
  }
}
/** The world direction of a furniture piece's own left (-x as drawn) or right (+x). */
function side(m: number, right: boolean): [number, number] {
  let vx = right ? 1 : -1, vz = 0;
  for (let k = m & 3; k > 0; k--) { const t = vx; vx = -vz; vz = t; }
  return [vx, vz];
}
const F_TOP = 4, F_BOTTOM = 8, F_PX = 1, F_NX = 2, F_PZ = 16, F_NZ = 32;
function furniture(s: string, m: number, i: number, x: number, y: number, z: number, wx: number, wz: number, tiles: string[], sideOpen: (f: number) => boolean) {
  const at = (dx: number, dy: number, dz: number) => ids[ri(x + dx, y + dy, z + dz)];
  const metaAt = (dx: number, dy: number, dz: number) => metas[ri(x + dx, y + dy, z + dz)];
  const wood = 'furn_oak', top = tiles[2];
  switch (s) {
    case 'table': {
      // tables side by side join into one: no edges between them, legs only at the outer corners
      const tab = (dx: number, dz: number) => at(dx, 0, dz) === B.table;
      const px = tab(1, 0), nx = tab(-1, 0), pz = tab(0, 1), nz = tab(0, -1);
      fbox([0, 13, 0, 16, 16, 16], 0, y, wx, wz, [wood, wood, top, wood, wood, wood], i, sideOpen, 0, (px ? F_PX : 0) | (nx ? F_NX : 0) | (pz ? F_PZ : 0) | (nz ? F_NZ : 0));
      const leg = [wood, wood, wood, wood, wood, wood];
      for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        if ((sx > 0 ? px : nx) || (sz > 0 ? pz : nz)) continue;
        const lx = sx > 0 ? 13 : 1, lz = sz > 0 ? 13 : 1;
        fbox([lx, 0, lz, lx + 2, 13, lz + 2], 0, y, wx, wz, leg, i, sideOpen, 0, F_TOP);
      }
      return;
    }
    case 'chair': {
      const w6 = [wood, wood, wood, wood, wood, wood];
      fbox([2, 0, 2, 4, 16, 4], m, y, wx, wz, w6, i, sideOpen);
      fbox([12, 0, 2, 14, 16, 4], m, y, wx, wz, w6, i, sideOpen);
      fbox([2, 0, 12, 4, 7, 14], m, y, wx, wz, w6, i, sideOpen, 0, F_TOP);
      fbox([12, 0, 12, 14, 7, 14], m, y, wx, wz, w6, i, sideOpen, 0, F_TOP);
      fbox([2, 7, 2, 14, 9, 14], m, y, wx, wz, [wood, wood, top, wood, wood, wood], i, sideOpen);
      fbox([4, 10, 2.5, 12, 15, 3.5], m, y, wx, wz, w6, i, sideOpen, 0, F_PX | F_NX);
      return;
    }
    case 'couch': {
      // couches side by side (facing the same way) join into one long couch, with arms only at its ends
      const t = tiles[0], t6 = [t, t, t, t, t, t];
      const join = (right: boolean) => { const [dx, dz] = side(m, right); return at(dx, 0, dz) === B.couch && (metaAt(dx, 0, dz) & 3) === (m & 3); };
      const jl = join(false), jr = join(true);
      const ends = (jl ? F_NX : 0) | (jr ? F_PX : 0);
      fbox([0, 0, 0, 16, 13, 4], m, y, wx, wz, t6, i, sideOpen, 0, ends);
      fbox([jl ? 0 : 3, 0, 4, jr ? 16 : 13, 7, 16], m, y, wx, wz, t6, i, sideOpen, 0, ends | F_NZ);
      if (!jl) fbox([0, 0, 4, 3, 10, 16], m, y, wx, wz, t6, i, sideOpen, 0, F_NZ);
      if (!jr) fbox([13, 0, 4, 16, 10, 16], m, y, wx, wz, t6, i, sideOpen, 0, F_NZ);
      return;
    }
    case 'nightstand': {
      fbox([1, 0, 1, 15, 10, 15], m, y, wx, wz, [tiles[0], tiles[0], top, wood, tiles[4], tiles[0]], i, sideOpen);
      // a little reading lamp: a brass stem and a glowing shade
      const brass = ['lamp_brass', 'lamp_brass', 'lamp_brass', 'lamp_brass', 'lamp_brass', 'lamp_brass'];
      fbox([7, 10, 7, 9, 12, 9], m, y, wx, wz, brass, i, sideOpen, 0, F_TOP | F_BOTTOM);
      fbox([5, 12, 5, 11, 16, 11], m, y, wx, wz, ['lampshade', 'lampshade', 'lampshade_top', 'lampshade', 'lampshade', 'lampshade'], i, sideOpen, KIND_GLOW);
      return;
    }
    case 'desk': {
      const w6 = [wood, wood, wood, wood, wood, wood];
      fbox([0, 13, 0, 16, 16, 16], m, y, wx, wz, [wood, wood, top, wood, wood, wood], i, sideOpen);
      fbox([1, 0, 1, 6, 13, 15], m, y, wx, wz, [wood, wood, wood, wood, tiles[4], wood], i, sideOpen, 0, F_TOP);
      fbox([13, 0, 1, 15, 13, 3], m, y, wx, wz, w6, i, sideOpen, 0, F_TOP);
      fbox([13, 0, 13, 15, 13, 15], m, y, wx, wz, w6, i, sideOpen, 0, F_TOP);
      // a book lying on top
      fbox([8, 0, 5, 13, 1.5, 11], m, y, wx, wz, ['book_pages', 'book_cover', 'book_cover', 'book_cover', 'book_pages', 'book_pages'], i, sideOpen, 0, F_BOTTOM, 1);
      return;
    }
    case 'curtain': {
      // hangs against the wall or window behind it (-z as drawn); open, it's gathered to the sides
      const t = tiles[0], t6 = [t, t, t, t, t, t];
      const join = (right: boolean) => { const [dx, dz] = side(m, right); return at(dx, 0, dz) === B.curtain && (metaAt(dx, 0, dz) & 3) === (m & 3); };
      const brass = ['lamp_brass', 'lamp_brass', 'lamp_brass', 'lamp_brass', 'lamp_brass', 'lamp_brass'];
      const up = at(0, 1, 0) === B.curtain && (metaAt(0, 1, 0) & 3) === (m & 3);
      if (!up) fbox([0, 15, 2.6, 16, 16, 3.4], m, y, wx, wz, brass, i, sideOpen, 0, (join(false) ? F_NX : 0) | (join(true) ? F_PX : 0));
      if (!(m & 4)) { fbox([0, 0, 1, 16, 16, 2.5], m, y, wx, wz, t6, i, sideOpen); return; }
      if (!join(false)) fbox([0, 0, 0.8, 3.5, 16, 3.6], m, y, wx, wz, t6, i, sideOpen);
      if (!join(true)) fbox([12.5, 0, 0.8, 16, 16, 3.6], m, y, wx, wz, t6, i, sideOpen);
      return;
    }
  }
}

/** Brightness (0..1 sky, 0..1 block) at a world spot, for lighting mobs and dropped items. */
export function lightAt(world: World, x: number, y: number, z: number): [number, number] {
  const fx = Math.floor(x), fy = Math.floor(y), fz = Math.floor(z);
  const sky = world.skyAt(fx, fy, fz) ? 1 : 0.35;
  let bl = 0;
  for (let dy = -2; dy <= 2; dy++) for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
    const e = lightOf[world.get(fx + dx, fy + dy, fz + dz)];
    if (e) bl = Math.max(bl, (e - Math.abs(dx) - Math.abs(dy) - Math.abs(dz)) / 15);
  }
  return [sky, Math.max(0, bl)];
}
export { block };
