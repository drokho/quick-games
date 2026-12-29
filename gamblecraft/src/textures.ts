// All of GambleCraft's art, drawn in code: 16x16 block tiles packed into one atlas, plus item icons.

import { B, BLOCKS, block, WALLPAPER, WOOL_COLORS } from './blocks';
import { itemDef, isBlockItem, PAINT_HEX } from './items';
import { rng } from './noise';
import { CLOTH_ART, CLOTH_COLORS, CLOTHES } from './clothesData';
import { paintRailTile } from './rails';

/** Block tile detail: every block tile is drawn for a 32 x 32 atlas cell. "High" texture detail keeps that (a 1024 px
 *  atlas); "Normal" (Fast graphics, weak tablets) shrinks every tile to 16 x 16 (a 512 px atlas, as before). */
export const TILE_RES = 32;
/** The older art's size: tiles not yet redrawn for TILE_RES are painted at 16 and scaled up 2x (nearest). Item
 *  sprites (tools, food...) are 16 x 16 character grids too. */
const LO = 16;
/** Size the tile being painted right now is drawn at (LO, or TILE_RES for `hd` tiles). Every pixel helper reads it. */
let T = LO;
/** Atlas cell size of the current build (LO or TILE_RES). */
let R = LO;
const COLS = 32; // room for 1024 tiles
export const atlas = document.createElement('canvas');
atlas.width = atlas.height = LO * COLS;
const actx = atlas.getContext('2d', { willReadFrequently: true })!; // render.ts reads it back for the mipmaps
const tiles = new Map<string, number>();
/** Every tile in atlas order: painted when the atlas is built (buildAtlas), not when this file loads. */
const entries: { name: string; paint: (g: P, r: () => number) => void; hd: boolean }[] = [];
/** While building: each tile at both sizes (made on demand), so a tile can build on another whatever their sizes. */
const canBy: Record<number, Map<string, HTMLCanvasElement>> = { [LO]: new Map(), [TILE_RES]: new Map() };
const imgBy: Record<number, Map<string, Img>> = { [LO]: new Map(), [TILE_RES]: new Map() };
/** The finished tiles, at the atlas cell size (icons, the title screen, mining cracks). */
const finals = new Map<string, HTMLCanvasElement>();
let building = false;
/** Tile canvases: during a build, the tile at the size being painted now; afterwards the finished one. */
const tileCanvases = {
  get(name: string): HTMLCanvasElement | undefined {
    if (!building) { ensureAtlas(); return finals.get(name); }
    return sizedCanvas(name, T);
  },
};

// ---------------------------------------------------------------- colour helpers
function hex(c: string): [number, number, number] {
  const n = parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function shade(c: string, k: number) {
  const [r, g, b] = hex(c);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(k >= 0 ? v + (255 - v) * k : v * (1 + k))));
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}
function mix(a: string, b: string, t: number) {
  const A = hex(a), Bc = hex(b);
  return `rgb(${Math.round(A[0] + (Bc[0] - A[0]) * t)},${Math.round(A[1] + (Bc[1] - A[1]) * t)},${Math.round(A[2] + (Bc[2] - A[2]) * t)})`;
}

type P = CanvasRenderingContext2D;
/** Register a tile. `hd`: its painter draws at any size T (it is painted at TILE_RES); otherwise it is 16 px art. */
function tile(name: string, paint: (g: P, r: () => number) => void, hd = false) {
  tiles.set(name, tiles.size);
  entries.push({ name, paint, hd });
}
const newCanvas = (s: number) => { const c = document.createElement('canvas'); c.width = c.height = s; return c; };
/** Halve a tile: each pixel the average of four, weighted by how visible they are. */
function halve(src: Uint8ClampedArray | Float32Array, s: number, out: Uint8ClampedArray | Float32Array) {
  const h = s >> 1;
  for (let y = 0; y < h; y++) for (let x = 0; x < h; x++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (let k = 0; k < 4; k++) {
      const i = ((y * 2 + (k >> 1)) * s + x * 2 + (k & 1)) * 4, al = src[i + 3] + 0.001;
      r += src[i] * al; g += src[i + 1] * al; b += src[i + 2] * al; a += al;
    }
    const o = (y * h + x) * 4;
    out[o] = r / a; out[o + 1] = g / a; out[o + 2] = b / a; out[o + 3] = a / 4;
  }
}
/** Double a tile, each pixel becoming a 2x2 block (the 16 px fallback for tiles not redrawn yet). */
function double(src: Uint8ClampedArray | Float32Array, s: number, out: Uint8ClampedArray | Float32Array) {
  const d = s * 2;
  for (let y = 0; y < d; y++) for (let x = 0; x < d; x++) {
    const i = ((y >> 1) * s + (x >> 1)) * 4, o = (y * d + x) * 4;
    out[o] = src[i]; out[o + 1] = src[i + 1]; out[o + 2] = src[i + 2]; out[o + 3] = src[i + 3];
  }
}
function resample(src: Uint8ClampedArray | Float32Array, from: number, to: number, out: Uint8ClampedArray | Float32Array) {
  if (to < from) halve(src, from, out); else double(src, from, out);
}
/** A tile's canvas at size s, made from the other size if it was painted at that one. */
function sizedCanvas(name: string, s: number): HTMLCanvasElement | undefined {
  const have = canBy[s].get(name);
  if (have) return have;
  const o = s === LO ? TILE_RES : LO, src = canBy[o].get(name);
  if (!src) return undefined;
  const c = newCanvas(s), g = ctx2d(c), d = g.createImageData(s, s);
  resample(ctx2d(src).getImageData(0, 0, o, o).data, o, s, d.data);
  g.putImageData(d, 0, 0);
  canBy[s].set(name, c);
  return c;
}
function sizedImg(name: string, s: number): Img | undefined {
  const have = imgBy[s].get(name);
  if (have) return have;
  const o = s === LO ? TILE_RES : LO, src = imgBy[o].get(name);
  if (!src) return undefined;
  const im = new Float32Array(s * s * 4);
  resample(src, o, s, im);
  imgBy[s].set(name, im);
  return im;
}

let builtRes = 0, wantRes = LO, buildMs = 0;
/** A build in progress: it runs in slices between frames (so the title screen shows at once on a slow tablet), and
 *  anything that needs the atlas before it's done finishes it on the spot (ensureAtlas). */
let job: { res: number; next: number; ms: number; done: (() => void)[] } | null = null;
const ctx2d = (c: HTMLCanvasElement) => c.getContext('2d', { willReadFrequently: true })!;
function startBuild(res: number) {
  R = res;
  atlas.width = atlas.height = R * COLS;
  actx.imageSmoothingEnabled = false;
  finals.clear();
  builtRes = 0;
  job = { res, next: 0, ms: 0, done: job?.done ?? [] };
}
/** Paint tiles until `until` (performance.now() time), then finish the build if every tile is done. */
function buildStep(until: number) {
  const j = job!, t0 = performance.now();
  building = true;
  while (j.next < entries.length && (j.next % 8 || performance.now() < until)) {
    const idx = j.next++, e = entries[idx];
    T = e.hd ? TILE_RES : LO;
    const c = newCanvas(T), g = ctx2d(c);
    let seed = 7;
    for (let i = 0; i < e.name.length; i++) seed = (seed * 31 + e.name.charCodeAt(i)) >>> 0;
    e.paint(g, rng(seed));
    canBy[T].set(e.name, c);
    let fin = c;
    if (T !== R) {
      // the other size: from the pixel buffer when there is one (no read back from the canvas)
      const im = imgBy[T].get(e.name);
      fin = im ? newCanvas(R) : sizedCanvas(e.name, R)!;
      if (im) { const fg = ctx2d(fin), d = fg.createImageData(R, R); resample(im, T, R, d.data); fg.putImageData(d, 0, 0); canBy[R].set(e.name, fin); }
    }
    finals.set(e.name, fin);
    actx.drawImage(fin, (idx % COLS) * R, Math.floor(idx / COLS) * R);
  }
  building = false;
  T = LO;
  j.ms += performance.now() - t0;
  if (j.next < entries.length) return;
  // done: the in-between copies were only needed while painting
  for (const m of [...Object.values(canBy), ...Object.values(imgBy)]) m.clear();
  job = null;
  builtRes = R;
  iconCache.clear();
  ICON = R * 2;
  buildMs = j.ms;
  for (const f of atlasListeners) f();
  for (const f of j.done) f();
}
/** Make sure the atlas is complete (finishing a build in progress, or building it at the chosen detail). */
function ensureAtlas() {
  if (building) return;
  if (!job && !builtRes) startBuild(wantRes);
  if (job) buildStep(Infinity);
}
/** Called whenever the atlas has been (re)built: the renderer re-uploads it, item textures are remade. */
export const atlasListeners: (() => void)[] = [];
/** Pick the block detail: TILE_RES (High) or 16 (Normal), and (re)build the atlas if it changes. `slices`: build it
 *  a bit at a time between frames; the promise resolves when it's ready (at once when nothing changes). */
export function setAtlasRes(high: boolean, slices = false): Promise<void> {
  wantRes = high ? TILE_RES : LO;
  if (builtRes === wantRes && !job) return Promise.resolve();
  if (!job || job.res !== wantRes) startBuild(wantRes);
  const ready = new Promise<void>(res => job!.done.push(res));
  if (!slices) buildStep(Infinity);
  else {
    const tick = () => { if (!job) return; buildStep(performance.now() + 12); if (job) setTimeout(tick, 0); };
    setTimeout(tick, 0);
  }
  return ready;
}
/** Resolves once the atlas is complete. */
export const atlasReady = () => (job ? new Promise<void>(res => job!.done.push(res)) : Promise.resolve());
/** Dev and testing: every tile's name and whether it has its own TILE_RES art (false: 16 px art scaled up). */
export const tileDetail = () => entries.map(e => [e.name, e.hd] as [string, boolean]);
/** The atlas cell size in use, and how long the last build took (ms). */
export const atlasStats = () => { ensureAtlas(); return { res: builtRes, ms: Math.round(buildMs), tiles: tiles.size, hd: entries.filter(e => e.hd).length, bytes: atlas.width * atlas.height * 4 }; };
const px = (g: P, x: number, y: number, c: string) => { g.fillStyle = c; g.fillRect(x, y, 1, 1); };
/** Fill with speckled shades of a base colour. */
function speckle(g: P, r: () => number, base: string, amt = 0.12) {
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) px(g, x, y, shade(base, (r() - 0.5) * 2 * amt));
}
/** Little clumps of a colour (16 px art). */
function blobs(g: P, r: () => number, color: string, n: number, size = 2) {
  for (let i = 0; i < n; i++) {
    const x = Math.floor(r() * (T - size)), y = Math.floor(r() * (T - size));
    for (let a = 0; a < size; a++) for (let b = 0; b < size; b++) if (r() > 0.25) px(g, x + a, y + b, shade(color, (r() - 0.5) * 0.3));
  }
}
void blobs; // kept for 16 px tiles that want it
function sprite(g: P, rows: string[], pal: Record<string, string>) {
  rows.forEach((row, y) => [...row].forEach((ch, x) => { if (pal[ch]) px(g, x, y, pal[ch]); }));
}

// ---------------------------------------------------------------- pixel-buffer art (natural tiles)
// Natural tiles are painted into a float RGBA buffer, then put on the canvas in one go: fast, and
// every lookup wraps at 16 px so the tiles repeat seamlessly.
type RGB = [number, number, number];
type Img = Float32Array;
const newImg = (): Img => new Float32Array(T * T * 4);
const wrap = (v: number) => ((v % T) + T) % T;
const at = (x: number, y: number) => (wrap(y) * T + wrap(x)) * 4;
/** Signed shortest distance on the 16 px torus. */
const wd = (a: number) => { a = wrap(a); return a > T / 2 ? a - T : a; };
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
function tone(c: RGB, k: number): RGB {
  return k >= 0 ? [c[0] + (255 - c[0]) * k, c[1] + (255 - c[1]) * k, c[2] + (255 - c[2]) * k] : [c[0] * (1 + k), c[1] * (1 + k), c[2] * (1 + k)];
}
/** Like tone, but hue-shifted: shadows lose the `sh` channels at different rates (warm wood keeps its red,
 *  stone turns a touch blue) and lights lean toward warm sunlight instead of plain white. */
function toneH(c: RGB, k: number, sh: RGB = [1, 1, 1], li: RGB = [255, 248, 228]): RGB {
  if (k >= 0) return [c[0] + (li[0] - c[0]) * k, c[1] + (li[1] - c[1]) * k, c[2] + (li[2] - c[2]) * k];
  return [Math.max(0, c[0] * (1 + k * sh[0])), Math.max(0, c[1] * (1 + k * sh[1])), Math.max(0, c[2] * (1 + k * sh[2]))];
}
const WARM_SH: RGB = [0.82, 1, 1.25], COOL_SH: RGB = [1.08, 1, 0.88];
const lerpc = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
function setp(im: Img, x: number, y: number, c: RGB, a = 255) { const i = at(x, y); im[i] = c[0]; im[i + 1] = c[1]; im[i + 2] = c[2]; im[i + 3] = a; }
const getp = (im: Img, x: number, y: number): RGB => { const i = at(x, y); return [im[i], im[i + 1], im[i + 2]]; };
const alphaAt = (im: Img, x: number, y: number) => im[at(x, y) + 3];
/** Lighten (k > 0) or darken (k < 0) one pixel in place. */
const tweak = (im: Img, x: number, y: number, k: number) => setp(im, x, y, tone(getp(im, x, y), k), alphaAt(im, x, y));
/** Pixel buffers of the tiles painted so far, at the size being painted now. */
const imgs = { get: (name: string) => sizedImg(name, T) };
/** A tile painted as a pixel buffer (kept so later tiles can build on it). */
function ptile(name: string, make: (r: () => number) => Img, hd = false) {
  tile(name, (g, r) => {
    const im = make(r);
    imgBy[T].set(name, im);
    const d = g.createImageData(T, T);
    d.data.set(im);
    g.putImageData(d, 0, 0);
  }, hd);
}
/** A pixel-buffer tile redrawn for TILE_RES: its painter works at any T (u = T / 16 px per old pixel). */
const hdtile = (name: string, make: (r: () => number) => Img) => ptile(name, make, true);
const copyOf = (name: string) => Float32Array.from(imgs.get(name)!);
const smooth = (t: number) => t * t * (3 - 2 * t);
/** Tileable value noise in -1..1 with cx by cy cells across the tile (cx, cy divide 16). */
function vnoise(r: () => number, cx: number, cy = cx): Float32Array {
  const v = new Float32Array(cx * cy);
  for (let i = 0; i < v.length; i++) v[i] = r() * 2 - 1;
  const out = new Float32Array(T * T);
  for (let y = 0; y < T; y++) {
    const fy = (y * cy) / T, iy = Math.floor(fy), ty = smooth(fy - iy), y0 = (iy % cy) * cx, y1 = ((iy + 1) % cy) * cx;
    for (let x = 0; x < T; x++) {
      const fx = (x * cx) / T, ix = Math.floor(fx), tx = smooth(fx - ix), x0 = ix % cx, x1 = (ix + 1) % cx;
      const a = v[y0 + x0] + (v[y0 + x1] - v[y0 + x0]) * tx, b = v[y1 + x0] + (v[y1 + x1] - v[y1 + x0]) * tx;
      out[y * T + x] = a + (b - a) * ty;
    }
  }
  return out;
}
/** Sum of noise octaves: [cellsX, weight, cellsY?]; result roughly -1..1. */
function fbm(r: () => number, oct: [number, number, number?][]): Float32Array {
  const out = new Float32Array(T * T);
  let tot = 0;
  for (const [c, w, cy] of oct) { const n = vnoise(r, c, cy ?? c); for (let i = 0; i < out.length; i++) out[i] += n[i] * w; tot += w; }
  for (let i = 0; i < out.length; i++) out[i] /= tot * 0.7;
  return out;
}
/** Wrapping Voronoi cells: per pixel the nearest point, its offset from it, and the gap to the next one. */
function voronoi(r: () => number, n: number) {
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i < n; i++) pts.push({ x: r() * T, y: r() * T });
  const id = new Int32Array(T * T), gap = new Float32Array(T * T), dx = new Float32Array(T * T), dy = new Float32Array(T * T);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    let d1 = 1e9, d2 = 1e9, best = 0, bx = 0, by = 0;
    for (let i = 0; i < n; i++) {
      const ox = wd(x + 0.5 - pts[i].x), oy = wd(y + 0.5 - pts[i].y), d = Math.sqrt(ox * ox + oy * oy);
      if (d < d1) { d2 = d1; d1 = d; best = i; bx = ox; by = oy; } else if (d < d2) d2 = d;
    }
    const k = y * T + x;
    id[k] = best; gap[k] = d2 - d1; dx[k] = bx; dy[k] = by;
  }
  return { n, id, gap, dx, dy };
}
/** Short wandering cracks: a dark line with a lit pixel under it. */
function cracks(im: Img, r: () => number, n: number, len: number, dark = -0.32, lit = 0.1) {
  for (let i = 0; i < n; i++) {
    let x = Math.floor(r() * T), y = Math.floor(r() * T);
    const dx = r() > 0.5 ? 1 : -1, dy = r() > 0.5 ? 1 : -1, L = (len + Math.floor(r() * 3)) * (T / 16);
    for (let s = 0; s < L; s++) {
      tweak(im, x, y, dark * (s === 0 || s === L - 1 ? 0.55 : 1));
      if (r() > 0.6) tweak(im, x + 1, y + 1, lit);
      const q = r();
      if (q < 0.4) x += dx; else if (q < 0.8) y += dy; else { x += dx; y += dy; }
    }
  }
}

// ---------------------------------------------------------------- shapes for the detailed (hd) tiles
/** Height-field helper: a wrapped lookup, and the light it gets from the top-left (positive = lit). */
const hAt = (h: Float32Array, x: number, y: number) => h[wrap(y) * T + wrap(x)];
const slopeLight = (h: Float32Array, x: number, y: number) => (hAt(h, x - 1, y - 1) - hAt(h, x + 1, y + 1)) + (hAt(h, x - 1, y) - hAt(h, x + 1, y)) * 0.5;
/** A rounded stone or grain: dome-shaded (lit top-left), a rim a touch darker, its shadow falling down-right. */
function pebble(im: Img, r: () => number, cx: number, cy: number, rx: number, ry: number, c: RGB, sh: RGB = COOL_SH, shadow = 0.22) {
  const x0 = Math.floor(cx - rx - 2), x1 = Math.ceil(cx + rx + 2), y0 = Math.floor(cy - ry - 2), y1 = Math.ceil(cy + ry + 2);
  const off = Math.max(0.8, rx * 0.35);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const nx = (x + 0.5 - cx) / rx, ny = (y + 0.5 - cy) / ry, d = nx * nx + ny * ny;
    if (d < 1) {
      const light = -(nx + ny) * 0.55 + (1 - d) * 0.25 - 0.1;
      setp(im, x, y, toneH(c, light * 0.3 + (d > 0.72 ? -0.06 : 0) + (r() - 0.5) * 0.07, sh));
    } else {
      const sx = (x + 0.5 - cx - off) / rx, sy = (y + 0.5 - cy - off) / ry;
      if (sx * sx + sy * sy < 1) tweak(im, x, y, -shadow * (1 - (sx * sx + sy * sy) * 0.5));
    }
  }
}
/** A thin wandering line (a crack, a root): `dark` on the line, a lit pixel beside it on the lower-right. */
function wander(im: Img, r: () => number, x: number, y: number, len: number, dirX: number, dirY: number, col: RGB | null, dark: number, lit: number, wob = 0.45) {
  let a = Math.atan2(dirY, dirX);
  for (let s = 0; s < len; s++) {
    const xi = Math.round(x), yi = Math.round(y), end = s < 1 || s > len - 2;
    if (col) setp(im, xi, yi, toneH(col, (r() - 0.5) * 0.1 + (end ? 0.06 : 0))); else tweak(im, xi, yi, dark * (end ? 0.55 : 1));
    if (lit && r() > 0.35) tweak(im, xi + 1, yi + 1, lit);
    a += (r() - 0.5) * wob;
    x += Math.cos(a); y += Math.sin(a);
  }
}

// ---------------------------------------------------------------- terrain
const DIRT: RGB = [136, 92, 60], DIRT_RED: RGB = [150, 94, 56], CLOD: RGB = [96, 62, 40];
const GRASS: RGB = [90, 170, 64], GRASS_YEL: RGB = [140, 182, 60], GRASS_BLUE: RGB = [58, 150, 86];
const SNOW: RGB = [242, 246, 252], SNOW_SH: RGB = [206, 220, 240];
/** Dirt: soft clods (lit on their top-left), dark pores, small pebbles with shadows and a few pale root threads. */
function dirtImg(r: () => number): Img {
  const u = T / 16, im = newImg(), lo = fbm(r, [[4, 0.6], [8, 0.4]]), hue = vnoise(r, 2), fine = vnoise(r, T), clod = fbm(r, [[8, 0.6], [16, 0.4]]);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x;
    let c = lerpc(DIRT, DIRT_RED, clamp01(hue[k] * 0.6 + 0.4));
    const lump = slopeLight(clod, x, y) * 0.55 * u;
    if (clod[k] < -0.45) c = lerpc(c, CLOD, clamp01((-0.45 - clod[k]) * 2.2) * 0.75);
    setp(im, x, y, toneH(c, lo[k] * 0.06 + fine[k] * 0.06 + lump * 0.16 + clod[k] * 0.04, WARM_SH));
  }
  // pores: tiny dark holes with a lit lip under them
  for (let i = 0; i < 10 * u * u; i++) { const x = Math.floor(r() * T), y = Math.floor(r() * T); tweak(im, x, y, -0.3); tweak(im, x, y + 1, 0.08); }
  // a few pale root threads, half buried
  for (let i = 0; i < Math.round(u); i++) wander(im, r, r() * T, r() * T, Math.round(5 * u + r() * 4 * u), r() - 0.5, 1, [170, 132, 92], 0, -0.12, 0.6);
  // pebbles in a few greys and browns
  for (let i = 0; i < 6 * u; i++) {
    const big = i < 2 * u, rx = (big ? 1.3 : 0.75) * u * (0.8 + r() * 0.4), ry = rx * (0.65 + r() * 0.3);
    pebble(im, r, r() * T, r() * T, rx, ry, lerpc([150, 136, 118], [116, 100, 86], r()), WARM_SH, 0.24);
  }
  return im;
}
/** Grass seen from above: a dense mat of short blades, each lit at its tip and shaded at its root. */
function grassImg(r: () => number, base: RGB = GRASS, yel: RGB = GRASS_YEL, blue: RGB = GRASS_BLUE): Img {
  const u = T / 16, im = newImg(), lo = fbm(r, [[2, 0.5], [4, 0.35], [8, 0.15]]), hue = vnoise(r, 4), fine = vnoise(r, T);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x, h = hue[k];
    const c = h > 0 ? lerpc(base, yel, h * 0.75) : lerpc(base, blue, -h * 0.7);
    setp(im, x, y, toneH(tone(c, -0.1), lo[k] * 0.08 + fine[k] * 0.06, WARM_SH));
  }
  // blades: short strokes leaning every which way, so the top reads as grass rather than noise
  const n = Math.round(110 * u * u * 0.55);
  for (let i = 0; i < n; i++) {
    const x0 = r() * T, y0 = r() * T, L = Math.max(2, Math.round((1.5 + r() * 2) * u)), lean = (r() - 0.5) * 1.4, h = hue[wrap(Math.floor(y0)) * T + wrap(Math.floor(x0))];
    const c = tone(h > 0 ? lerpc(base, yel, h * 0.8 + r() * 0.2) : lerpc(base, blue, -h * 0.6), (r() - 0.5) * 0.08);
    for (let s = 0; s < L; s++) {
      const t = s / (L - 1), x = Math.round(x0 + lean * s * 0.5), y = Math.round(y0 - s);
      setp(im, x, y, toneH(c, -0.16 + t * 0.3 + lo[wrap(y) * T + wrap(x)] * 0.06, WARM_SH));
    }
    tweak(im, Math.round(x0), Math.round(y0) + 1, -0.14); // its shadow
  }
  return im;
}
/** Side of a covered dirt block: an overhanging fringe of `cover` (grass blades or snow) over dirt, with a soft
 *  shadow under it and stray blades hanging lower. */
function overhangImg(r: () => number, cover: (x: number, y: number, edge: boolean) => RGB, blades = true): Img {
  const u = T / 16, im = copyOf('dirt'), edge = vnoise(r, 8, 1), drip = vnoise(r, T, 1);
  for (let x = 0; x < T; x++) {
    let d = Math.round((3.4 + edge[x] * 1.4) * u);
    if (drip[x] > 0.5) d += Math.round((0.6 + (drip[x] - 0.5) * 3) * u);
    if (blades && r() < 0.18) d += Math.round((1 + r() * 2) * u); // a single long blade
    for (let y = 0; y < d; y++) setp(im, x, y, cover(x, y, y >= d - Math.max(1, u - 1)));
    for (let s = 0; s < 2 * u; s++) tweak(im, x, d + s, -0.34 * (1 - s / (2 * u)));
  }
  return im;
}
tile('air', () => {});
hdtile('dirt', dirtImg);
hdtile('grass_top', r => grassImg(r));
hdtile('grass_side', r => {
  const top = imgs.get('grass_top')!, u = T / 16;
  return overhangImg(r, (x, y, edge) => toneH(getp(top, x, y + 5 * u), edge ? -0.24 : -0.035 * (y / u) + (r() - 0.5) * 0.06, WARM_SH));
});
hdtile('snowy_side', r => overhangImg(r, (_x, y, edge) => (edge ? lerpc(SNOW, SNOW_SH, 0.85) : tone(lerpc(SNOW, SNOW_SH, (y * 16 / T) * 0.12), (r() - 0.5) * 0.03)), false));
/** Wrapping cells stretched sideways (sx > 1): the flat, layered plates natural rock breaks into. */
function plates(r: () => number, n: number, sx: number): Int32Array {
  const pts: number[] = [];
  for (let i = 0; i < n; i++) pts.push(r() * T, r() * T);
  const id = new Int32Array(T * T);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    let best = 0, bd = 1e9;
    for (let i = 0; i < n; i++) { const ox = wd(x + 0.5 - pts[i * 2]) / sx, oy = wd(y + 0.5 - pts[i * 2 + 1]), d = ox * ox + oy * oy; if (d < bd) { bd = d; best = i; } }
    id[y * T + x] = best;
  }
  return id;
}
/** Rock: blotches of warm and cool grey, faint strata, flat plates with a lit top edge and a dark seam, and a
 *  speckle of light and dark mineral grains. */
function stoneImg(r: () => number, base: RGB, warm: RGB, cool: RGB, strataAmt: number, fineAmt: number, plateN = 0): Img {
  const u = T / 16, im = newImg(), strata = vnoise(r, 2, 8), lo = fbm(r, [[4, 0.6], [8, 0.4]]), hue = vnoise(r, 2), fine = fbm(r, [[16, 0.5], [T, 0.5]]), relief = fbm(r, [[4, 0.5], [8, 0.5]]);
  const pid = plateN ? plates(r, Math.round(plateN * u * 0.8), 2.2) : null, pTone: number[] = [], pEdge: boolean[] = [];
  for (let i = 0; i < plateN * u; i++) { pTone.push((r() - 0.5) * 0.09); pEdge.push(r() > 0.3); }
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x, h = hue[k];
    let c = h > 0 ? lerpc(base, warm, h * 0.6) : lerpc(base, cool, -h * 0.6);
    let kk = strata[k] * strataAmt + lo[k] * 0.045 + fine[k] * fineAmt * 0.8 + (r() - 0.5) * fineAmt * 0.4 + slopeLight(relief, x, y) * 0.1 * u;
    if (lo[k] < -0.5) kk -= 0.08;
    if (pid) {
      // flat plates of rock: each a shade of its own, lit along its top edge, a dark seam under it
      const id = pid[k], up = pid[wrap(y - 1) * T + x], dn = pid[wrap(y + 1) * T + x], dn2 = pid[wrap(y + 2) * T + x];
      kk += pTone[id];
      if (up !== id && pEdge[id]) kk += 0.1;
      else if (dn !== id && pEdge[dn]) kk -= 0.17;
      else if (u > 1 && dn2 !== id && pEdge[dn2]) kk -= 0.06;
    }
    setp(im, x, y, toneH(c, kk, COOL_SH));
  }
  // mineral grains: pale quartz and dark specks
  for (let i = 0; i < 14 * u * u; i++) tweak(im, Math.floor(r() * T), Math.floor(r() * T), r() > 0.45 ? 0.12 : -0.16);
  return im;
}
/** Little pits: a dark hole with a lit lip under it. */
function pits(im: Img, r: () => number, n: number, k = -0.3) {
  const u = T / 16;
  for (let i = 0; i < n * u; i++) {
    const x = Math.floor(r() * T), y = Math.floor(r() * T);
    tweak(im, x, y, k); tweak(im, x, y + 1, 0.09);
    if (r() > 0.6 || u > 1) tweak(im, x + 1, y, k * 0.6);
    if (u > 1 && r() > 0.5) { tweak(im, x, y - 1, k * 0.4); tweak(im, x + 1, y + 1, 0.05); }
  }
}
hdtile('stone', r => {
  const im = stoneImg(r, [138, 141, 148], [150, 146, 138], [128, 136, 152], 0.05, 0.07, 7), u = T / 16;
  // hairline cracks that wander and fork
  for (let i = 0; i < 2; i++) { const x = r() * T, y = r() * T, L = Math.round((4 + r() * 3) * u); wander(im, r, x, y, L, r() - 0.5, 1, null, -0.26, 0.08); if (r() > 0.4) wander(im, r, x + 2 * u, y + 2 * u, Math.round(L / 2), 1, r(), null, -0.2, 0.06); }
  pits(im, r, 3, -0.22);
  return im;
});
/** Cobbles or gravel: rounded stones set in sunken mortar; each stone domed (lit top-left) with its own colour,
 *  surface grain and a few chips. */
function cobbleImg(r: () => number, n: number, mortar: RGB, stones: RGB[], round: number, gapW: number): Img {
  const u = T / 16, im = newImg(), v = voronoi(r, n), fine = fbm(r, [[16, 0.5], [T, 0.5]]), spot = vnoise(r, 8);
  const col: RGB[] = [];
  for (let i = 0; i < n; i++) col.push(toneH(stones[Math.floor(r() * stones.length)], (r() - 0.5) * 0.2, COOL_SH));
  const gw = gapW * u, rd = round * u;
  const gap = (x: number, y: number) => v.gap[wrap(y) * T + wrap(x)] < gw;
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x;
    if (gap(x, y)) {
      // mortar sits deep: darkest right under a stone, where the stone's shadow falls
      const shadow = !gap(x, y - 1) || !gap(x - 1, y) ? -0.24 : u > 1 && (!gap(x, y - 2) || !gap(x - 2, y)) ? -0.1 : 0;
      setp(im, x, y, toneH(mortar, fine[k] * 0.08 + shadow, COOL_SH));
      continue;
    }
    // rounded stones: lit up-left, shaded down-right, a bright lip on the lit rim and a dark one below
    const light = Math.max(-1, Math.min(1, -(v.dx[k] + v.dy[k]) / rd)), edge = clamp01(1 - v.gap[k] / (gw + 2.2 * u));
    let kk = light * 0.16 + fine[k] * 0.07 + spot[k] * 0.04 - edge * edge * 0.12;
    if (gap(x, y - 1) || gap(x - 1, y)) kk += 0.14;
    else if (gap(x, y + 1) || gap(x + 1, y)) kk -= 0.22;
    setp(im, x, y, toneH(col[v.id[k]], kk, COOL_SH));
  }
  return im;
}
hdtile('cobble', r => { const im = cobbleImg(r, 9, [70, 72, 80], [[134, 137, 144], [118, 120, 128], [150, 148, 146], [126, 130, 142], [140, 134, 126]], 4.5, 0.9); pits(im, r, 5, -0.18); return im; });
hdtile('mossy_cobble', r => {
  const u = T / 16, im = copyOf('cobble'), m = fbm(r, [[4, 0.6], [8, 0.3], [16, 0.1]]);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x, c = getp(im, x, y), dark = c[0] < 85; // mortar takes moss first
    const t = m[k] + (dark ? 0.35 : 0) + (r() - 0.5) * 0.08;
    if (t > 0.25) {
      // moss cushions: lit where they rise to the top-left, shaded where they fall away, tiny fronds at the edge
      const slope = slopeLight(m, x, y) * u * 0.9;
      const moss = lerpc([58, 106, 42], [128, 166, 66], clamp01(r() * 0.35 + clamp01(m[k]) * 0.5 + slope * 0.5));
      setp(im, x, y, t < 0.36 ? lerpc(c, moss, 0.45 + r() * 0.2) : toneH(moss, (dark ? -0.15 : 0) + slope * 0.14 + (r() - 0.5) * 0.1, WARM_SH));
    }
  }
  return im;
});
/** Sand: wind ripples, soft dunes and single grains of other colours. */
function sandImg(r: () => number, a: RGB, b: RGB, sh: RGB = WARM_SH): Img {
  const u = T / 16, im = newImg(), lo = fbm(r, [[4, 0.6], [8, 0.4]]), warp = vnoise(r, 4), dune = vnoise(r, 2), fine = vnoise(r, T);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x, ph = ((x + 2 * y) / T) * Math.PI * 4 + warp[k] * 1.6, rip = Math.sin(ph), ripLit = Math.cos(ph);
    let kk = rip * 0.03 + ripLit * 0.035 + lo[k] * 0.04 + dune[k] * 0.04 + fine[k] * 0.05 + (r() - 0.5) * 0.05;
    const q = r();
    if (q < 0.035) kk -= 0.13; else if (q > 0.975) kk += 0.15;
    setp(im, x, y, toneH(lerpc(a, b, clamp01(lo[k] * 0.5 + 0.5)), kk, sh));
  }
  // grains of other minerals: a few grey, rust and white ones
  for (let i = 0; i < 9 * u * u; i++) { const c = ([[150, 144, 136], [176, 112, 70], [250, 244, 228]] as RGB[])[Math.floor(r() * 3)], x = Math.floor(r() * T), y = Math.floor(r() * T); setp(im, x, y, lerpc(getp(im, x, y), c, 0.6)); }
  return im;
}
hdtile('sand', r => sandImg(r, [224, 206, 146], [214, 190, 132]));
hdtile('gravel', r => cobbleImg(r, Math.round(17 * (T / 16) * 0.85), [72, 68, 66], [[128, 122, 116], [104, 100, 98], [150, 142, 132], [118, 108, 98], [94, 92, 98], [140, 112, 92]], 2.6, 0.65));
hdtile('clay', r => {
  const u = T / 16, im = newImg(), lo = fbm(r, [[2, 0.5], [4, 0.5]]), band = vnoise(r, 1, 4), fine = vnoise(r, T), smear = vnoise(r, 8, 2);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x;
    setp(im, x, y, toneH([162, 169, 186], lo[k] * 0.045 + band[k] * 0.03 + fine[k] * 0.025 + slopeLight(smear, x, y) * 0.02 * u + (r() - 0.5) * 0.025, COOL_SH));
  }
  for (let i = 0; i < 4 * u; i++) { const x = Math.floor(r() * T), y = Math.floor(r() * T); tweak(im, x, y, 0.12); tweak(im, x, y + 1, -0.08); }
  return im;
});
hdtile('snow', r => {
  const u = T / 16, im = newImg(), lo = fbm(r, [[2, 0.5], [4, 0.5]]), drift = fbm(r, [[4, 0.6], [8, 0.4]]);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x;
    const c = lerpc(SNOW, SNOW_SH, clamp01(-lo[k] * 0.45 - slopeLight(drift, x, y) * 0.18 * u));
    setp(im, x, y, r() < 0.02 ? [255, 255, 255] : tone(c, (r() - 0.5) * 0.02));
  }
  // sparkles: a white point with a faint blue shade under it
  for (let i = 0; i < 6 * u; i++) { const x = Math.floor(r() * T), y = Math.floor(r() * T); setp(im, x, y, [255, 255, 255]); tweak(im, x, y + 1, -0.05); }
  return im;
});
tile('ice', (g, r) => {
  const u = T / 16;
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { g.fillStyle = `rgba(160,210,255,${0.7 + r() * 0.08 + Math.sin((x - y) / T * Math.PI * 2) * 0.03})`; g.fillRect(x, y, 1, 1); }
  // frozen air bubbles and a couple of fracture lines catching the light
  for (let i = 0; i < 5 * u; i++) { g.fillStyle = 'rgba(235,248,255,0.55)'; g.fillRect(Math.floor(r() * T), Math.floor(r() * T), 1, 1); }
  g.fillStyle = 'rgba(255,255,255,0.7)';
  for (let i = 0; i < 5 * u; i++) g.fillRect(3 * u + i, 10 * u - i, 1, 1);
  g.fillStyle = 'rgba(255,255,255,0.4)';
  for (let i = 0; i < 4 * u; i++) g.fillRect(9 * u + i, 5 * u - Math.round(i * 0.6), 1, 1);
}, true);
hdtile('water', r => {
  const u = T / 16, im = newImg(), n1 = vnoise(r, 4), n2 = vnoise(r, 4), n3 = vnoise(r, 8);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x, a = ((x + 2 * y) / T) * Math.PI * 2, b = ((2 * x - y) / T) * Math.PI * 2, c3 = ((x - 3 * y) / T) * Math.PI * 4;
    const w = 0.55 * Math.sin(a + n1[k] * 1.6) + 0.35 * Math.sin(b + n2[k] * 1.6) + 0.1 * Math.sin(c3 + n3[k] * 2);
    let c = lerpc([30, 84, 168], [48, 116, 204], clamp01(w * 0.5 + 0.5));
    if (w > 0.74) c = tone(c, (w - 0.74) * 0.9); // crests catch the sky
    else if (w < -0.7) c = tone(c, (w + 0.7) * 0.25);
    setp(im, x, y, tone(c, (r() - 0.5) * 0.03 / u));
  }
  return im;
});
hdtile('deepstone', r => {
  const im = stoneImg(r, [58, 58, 70], [68, 63, 66], [48, 54, 74], 0.1, 0.12, 6), u = T / 16;
  pits(im, r, 8, -0.38);
  for (let i = 0; i < 3; i++) wander(im, r, r() * T, r() * T, Math.round((4 + r() * 3) * u), r() - 0.5, 1, null, -0.4, 0.12);
  // a few hard glints of mica
  for (let i = 0; i < 4 * u; i++) tweak(im, Math.floor(r() * T), Math.floor(r() * T), 0.22);
  return im;
});
hdtile('slate', r => {
  // thin layers split along wavy cleavage lines; each layer its own shade, its top edge catching the light
  const u = T / 16, im = newImg(), wav = vnoise(r, 4, 1), streak = vnoise(r, 2, 16), fine = fbm(r, [[16, 0.5], [T, 0.5]]);
  const tops = [0, 3, 7, 10, 13].map(t => t * u), lt = tops.map(() => (r() - 0.5) * 0.12), hue = tops.map(() => r());
  for (let x = 0; x < T; x++) {
    const off = Math.round(wav[x] * 1.2 * u);
    for (let y = 0; y < T; y++) {
      const k = y * T + x, yy = wrap(y - off);
      let L = tops.length - 1;
      while (L > 0 && yy < tops[L]) L--;
      const next = tops[L + 1] ?? T;
      let kk = lt[L] + streak[k] * 0.06 + fine[k] * 0.045 - ((yy - tops[L]) / (next - tops[L])) * 0.05;
      if (yy === tops[L]) kk += 0.13; else if (u > 1 && yy === tops[L] + 1) kk += 0.05;
      else if (yy === next - 1) kk -= 0.22;
      setp(im, x, y, toneH(lerpc([78, 82, 96], [90, 88, 98], hue[L]), kk, COOL_SH));
    }
  }
  pits(im, r, 2, -0.2);
  return im;
});
/** A bevelled rim round a cut tile: lit top and left, shaded bottom and right, `w` px wide. */
function bevel(im: Img, w: number, lit = 0.2, dark = -0.3) {
  for (let i = 0; i < T; i++) for (let s = 0; s < w; s++) {
    const f = 1 - s / w;
    tweak(im, i, s, lit * f); tweak(im, s, i, lit * 0.85 * f); tweak(im, i, T - 1 - s, dark * f); tweak(im, T - 1 - s, i, dark * 0.85 * f);
  }
}
hdtile('polished_slate', r => {
  // a cut and polished slab: smooth, faint veins, a soft sheen and a bevelled rim
  const u = T / 16, im = newImg(), vein = fbm(r, [[2, 0.6], [4, 0.4]]), fine = vnoise(r, 16);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x, v = Math.abs(vein[k]);
    setp(im, x, y, toneH([90, 94, 108], fine[k] * 0.03 + (v < 0.05 ? -0.08 : v < 0.08 ? -0.03 : 0) + Math.max(0, 1 - Math.abs(x - y) / (4 * u)) * 0.05, COOL_SH));
  }
  bevel(im, u + 1, 0.2, -0.3);
  return im;
});
hdtile('sandstone', r => {
  const u = T / 16, im = newImg(), lo = fbm(r, [[4, 0.6], [8, 0.4]]), wav = vnoise(r, 4, 1), fine = vnoise(r, T);
  const lines = [4, 9, 13].map(l => l * u), bandTone = [(r() - 0.5) * 0.08, (r() - 0.5) * 0.08, (r() - 0.5) * 0.08, 0];
  for (let x = 0; x < T; x++) {
    const off = Math.round(wav[x] * 0.9 * u);
    for (let y = 0; y < T; y++) {
      const k = y * T + x, yy = y - off;
      let band = 0;
      while (band < 3 && yy > lines[band]) band++;
      let kk = bandTone[band % 4] + lo[k] * 0.04 + fine[k] * 0.04 + (r() - 0.5) * 0.04;
      if (lines.includes(yy)) kk -= 0.15;
      else if (lines.includes(yy - 1)) kk += 0.07;
      else if (u > 1 && lines.includes(yy + 1)) kk -= 0.04;
      setp(im, x, y, toneH([222, 198, 138], kk, WARM_SH));
    }
  }
  for (let i = 0; i < 6 * u; i++) { const x = Math.floor(r() * T), y = Math.floor(r() * T); tweak(im, x, y, -0.16); tweak(im, x, y + 1, 0.06); }
  return im;
});
hdtile('sandstone_top', r => {
  return sandImg(r, [228, 206, 144], [222, 198, 136]);
});
hdtile('farmland', r => {
  // tilled rows: ridges lit on top, dark wet furrows between them, clods and the odd straw
  const u = T / 16, im = newImg(), lo = fbm(r, [[4, 0.6], [8, 0.4]]), fine = vnoise(r, T);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x, row = ((y / u) % 4) / 4, ridge = Math.sin(row * Math.PI * 2 + lo[k] * 0.8);
    setp(im, x, y, toneH([94, 58, 34], ridge * 0.12 - (row > 0.62 && row < 0.9 ? 0.18 : 0) + fine[k] * 0.08 + lo[k] * 0.05, WARM_SH));
  }
  for (let i = 0; i < 5 * u; i++) pebble(im, r, r() * T, r() * T, 0.8 * u, 0.6 * u, [110, 72, 44], WARM_SH, 0.2);
  for (let i = 0; i < u; i++) wander(im, r, r() * T, r() * T, Math.round(3 * u), 1, r() - 0.5, [150, 120, 70], 0, 0);
  return im;
});

// ---------------------------------------------------------------- wood
const WOODS: Record<string, { bark: string; inner: string; plank: string; leaf: string }> = {
  oak: { bark: '#6e5030', inner: '#c09a5a', plank: '#c49a5c', leaf: '#3e9a34' },
  birch: { bark: '#e8e4d8', inner: '#e4d4a0', plank: '#e0cc90', leaf: '#6ab84a' },
  pine: { bark: '#4a3420', inner: '#a07a48', plank: '#8a6438', leaf: '#2e6e3a' },
};
/** Bark: ridges running up the log between meandering grooves, the ridges rounded (lit on their left), broken
 *  into plates by cracks across them; birch is papery white with dark lenticel marks instead. */
function barkImg(r: () => number, k: string, bark: RGB): Img {
  const u = T / 16, im = newImg(), lo = vnoise(r, 8, 2), fine = fbm(r, [[16, 0.5], [T, 0.5, 4]]), hue = vnoise(r, 4, 2);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const i = y * T + x;
    const c = k === 'birch' ? bark : lerpc(bark, toneH(bark, -0.05, [0.4, 1, 1.6]), clamp01(hue[i] * 0.8 + 0.4));
    setp(im, x, y, toneH(c, lo[i] * 0.1 + fine[i] * 0.06, WARM_SH));
  }
  if (k === 'birch') {
    // pale papery bark with dark horizontal marks, curls of peeling bark and a dark knot
    const sh = vnoise(r, 4, 2), fib = vnoise(r, 2, T);
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) tweak(im, x, y, sh[y * T + x] * 0.07 + fib[y * T + x] * 0.025 - 0.02);
    for (let i = 0; i < 10 * u; i++) {
      const x = Math.floor(r() * T), y = Math.floor(r() * T), L = Math.round((2 + r() * 4) * u), th = u > 1 && r() > 0.5 ? 2 : 1;
      for (let s = 0; s < L; s++) {
        const end = s === 0 || s === L - 1;
        for (let t = 0; t < th; t++) setp(im, x + s, y + t, toneH([54, 50, 48], end ? 0.25 : (r() - 0.5) * 0.15 + t * 0.08));
        tweak(im, x + s, y - 1, 0.05);
        if (!end) tweak(im, x + s, y + th, -0.14);
      }
    }
    for (let i = 0; i < 3 * u; i++) { const x = Math.floor(r() * T), y = Math.floor(r() * T); for (let s = 0; s < u + 1; s++) setp(im, x + s, y, [250, 248, 240]); tweak(im, x, y + 1, -0.18); tweak(im, x + 1, y + 1, -0.1); }
    { const x = Math.floor(r() * T), y = Math.floor(r() * T); pebble(im, r, x, y, 1.3 * u, 0.9 * u, [70, 62, 56], WARM_SH, 0.1); setp(im, x, y, [40, 36, 32]); }
    return im;
  }
  // grooves: their x across the log as they wander up it, a height field of rounded ridges between them
  const grooves = k === 'pine' ? 4 : 5, deep = k === 'pine' ? -0.5 : -0.44;
  const gx: number[][] = [];
  for (let i = 0; i < grooves; i++) {
    const x0 = (i * T) / grooves + r() * 2 * u, wig = vnoise(r, 1, 4), wig2 = vnoise(r, 1, 8), xs: number[] = [];
    for (let y = 0; y < T; y++) xs.push(x0 + wig[y * T] * 1.1 * u + wig2[y * T] * 0.4 * u);
    gx.push(xs);
  }
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    // distance to the groove on either side, as a fraction across the ridge
    let best = 1e9, side = 0;
    for (let i = 0; i < grooves; i++) { const d = wd(x + 0.5 - gx[i][y]); if (Math.abs(d) < Math.abs(best)) { best = d; side = i; } }
    void side;
    const w = T / grooves / 2, t = Math.abs(best) / w; // 0 in the groove, 1 at the ridge's middle
    let kk = 0;
    if (Math.abs(best) < 0.5 * u + 0.3) kk = deep;
    else kk = (best > 0 ? 0.12 : -0.14) * (1 - t) + (t - 0.5) * 0.06; // ridge sides: lit facing left, shaded facing right
    tweak(im, x, y, kk);
  }
  // cracks across each ridge: dark line, lit lip under it
  for (let i = 0; i < grooves; i++) {
    const n = (k === 'pine' ? 3 : 2) * Math.ceil(u * 0.75);
    for (let c = 0; c < n; c++) {
      const y = Math.floor(r() * T), x0 = Math.round(gx[i][y]) + 1, x1 = Math.round(gx[(i + 1) % grooves][y]) + (i + 1 === grooves ? T : 0);
      const tilt = r() < 0.5 ? 0 : r() < 0.5 ? -1 : 1;
      for (let x = x0 + 1; x < x1; x++) { const yy = y + Math.round(((x - x0) / (x1 - x0)) * tilt); tweak(im, x, yy, -0.28); tweak(im, x, yy + 1, 0.07); }
    }
  }
  // moss and lichen in the grooves (oak, jungle) and resin beads (pine)
  if (k === 'pine') for (let i = 0; i < 3 * u; i++) { const x = Math.floor(r() * T), y = Math.floor(r() * T); tweak(im, x, y, -0.25); tweak(im, x + 1, y, -0.25); tweak(im, x, y + 1, 0.08); }
  else for (let i = 0; i < 4 * u; i++) { const g = gx[Math.floor(r() * grooves)], y = Math.floor(r() * T); setp(im, Math.round(g[y]), y, lerpc(getp(im, Math.round(g[y]), y), [96, 122, 62], 0.45)); }
  return im;
}
/** The cut end of a log: growth rings (darker heartwood, a pith in the middle), pale sapwood, a rough bark rim
 *  and a drying crack or two. */
function logTopImg(r: () => number, bark: RGB, inner: RGB, peeled = false): Img {
  const u = T / 16, h = (T - 1) / 2, im = newImg(), n = vnoise(r, 4), fine = vnoise(r, T), cx = h + (r() - 0.5) * u, cy = h + (r() - 0.5) * u, ringW = (1.4 + r() * 0.3) * u;
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x, cheb = Math.max(Math.abs(x - h), Math.abs(y - h)) / u;
    if (cheb > 6.5) {
      // bark rim: rough, darker on the outer pixel
      setp(im, x, y, toneH(bark, n[k] * 0.12 + fine[k] * 0.1 + (r() - 0.5) * 0.08 - (cheb > 7.1 ? 0.16 : 0), WARM_SH));
      continue;
    }
    const ex = x - cx, ey = y - cy, d = Math.sqrt(ex * ex + ey * ey) * 0.6 + Math.max(Math.abs(ex), Math.abs(ey)) * 0.4 + n[k] * 0.45 * u;
    const ring = (d / ringW) % 1;
    let c = lerpc(toneH(inner, -0.14, WARM_SH), tone(inner, 0.06), clamp01(d / (6.5 * u))); // heartwood a touch darker
    let kk = ring < 0.22 ? -0.2 : ring < 0.36 ? -0.1 : ring < 0.5 ? -0.03 : 0.04 + (ring - 0.5) * 0.06; // late wood dark, early wood pale
    if (cheb > 5.6) kk = peeled ? kk - 0.06 : 0.1 - (y > x ? 0.08 : 0); // sapwood just under the bark
    if (d < 0.9 * u) kk -= 0.26; // pith
    c = toneH(c, kk + fine[k] * 0.03 + (r() - 0.5) * 0.03, WARM_SH);
    setp(im, x, y, c);
  }
  // drying cracks from the middle outwards
  for (let j = 0; j < 2; j++) {
    const ang = r() * Math.PI * 2, L = (j ? 4 : 6) * u;
    for (let s = 2 * u; s < L; s++) { const x = Math.round(cx + Math.cos(ang) * s), y = Math.round(cy + Math.sin(ang) * s); tweak(im, x, y, -0.3); if (u > 1) tweak(im, x + 1, y + 1, 0.05); }
  }
  return im;
}
/** Planks: four boards, each from a different tree (shade, hue and grain), with dark gaps between them, butt
 *  joints with nail holes, and flowing grain that bends round the odd knot. */
function planksImg(r: () => number, plank: RGB): Img {
  const u = T / 16, bh = 4 * u, im = newImg(), fine = vnoise(r, T);
  for (let p = 0; p < 4; p++) {
    const grain = vnoise(r, 2, 16), wav = vnoise(r, 4, 1), pt = (r() - 0.5) * 0.14, seam = Math.round((p % 2 ? 4 + r() * 3 : 11 + r() * 3) * u), freq = (2.2 + r() * 1.2) / u;
    const col = lerpc(plank, toneH(plank, -0.06, [0.2, 1, 1.5]), r());
    const knot = r() > 0.45 ? { x: wrap(seam + Math.round((4 + r() * 6) * u)), y: p * bh + bh * 0.45, s: (0.8 + r() * 0.5) * u } : null;
    for (let y = p * bh; y < (p + 1) * bh; y++) for (let x = 0; x < T; x++) {
      const k = y * T + x, row = y - p * bh;
      // grain lines: stretched along the board, pushed apart round the knot
      let gy = y + wav[x] * 1.5 * u;
      if (knot) { const dx = wd(x - knot.x), dy = y - knot.y, d2 = (dx * dx) / 9 + dy * dy; gy += (dy >= 0 ? 1 : -1) * knot.s * 2.2 * Math.exp(-d2 / (knot.s * knot.s * 4)); }
      const line = Math.sin(gy * freq * Math.PI);
      let kk = pt + grain[k] * 0.05 + fine[k] * 0.03 + line * 0.03 + (line > 0.72 ? -0.13 * (line - 0.72) / 0.28 - 0.03 : 0);
      if (row >= bh - u) kk = -0.44 + fine[k] * 0.04 + (row === bh - u && u > 1 ? 0.1 : 0); // gap between planks
      else if (row === 0) kk += 0.09; // lit upper edge
      else if (row === bh - u - 1) kk -= 0.08; // rounded lower edge
      if (row < bh - u) {
        if (Math.abs(wd(x - seam)) < u / 2 + 0.01 || x === seam) kk = -0.34; // butt joint
        else if (x === wrap(seam + Math.ceil(u / 2))) kk += 0.07;
        else if (x === wrap(seam - Math.ceil(u / 2))) kk -= 0.06;
      }
      if (knot) { const dx = wd(x - knot.x), dy = y - knot.y, d = Math.sqrt(dx * dx * 0.45 + dy * dy); if (d < knot.s) kk = -0.4 + (d / knot.s) * 0.22 + (dx + dy < 0 ? 0.05 : 0); else if (d < knot.s + 1) kk -= 0.14; }
      setp(im, x, y, toneH(col, kk, WARM_SH));
    }
    // nail holes either side of the joint
    for (const nx of [seam - 2 * u, seam + 2 * u]) if (r() > 0.3) {
      const ny = p * bh + Math.round(u * 1.2);
      tweak(im, nx, ny, -0.4); if (u > 1) { tweak(im, nx + 1, ny, -0.3); tweak(im, nx, ny + 1, -0.2); tweak(im, nx + 1, ny + 1, 0.06); } else tweak(im, nx + 1, ny + 1, 0.06);
    }
  }
  return im;
}
/** Leaves: a back layer of shaded clumps, then clumps of single leaves on top, each lit up-left with a darker
 *  inside, and gaps to see through. */
function leavesImg(r: () => number, k: string, leaf: RGB): Img {
  const u = T / 16, im = newImg(), pine = k === 'pine';
  const clump = (n: number, rMin: number, rMax: number, base: number, holes: number) => {
    for (let i = 0; i < n; i++) {
      const cx = r() * T, cy = r() * T, rad = (rMin + r() * (rMax - rMin)) * u, ct = base + (r() - 0.5) * 0.16, hue = r();
      const c0 = lerpc(leaf, toneH(leaf, 0.08, [1, 1, 1], [200, 230, 90]), hue * 0.5);
      for (let y = Math.floor(cy - rad); y <= Math.ceil(cy + rad); y++) for (let x = Math.floor(cx - rad); x <= Math.ceil(cx + rad); x++) {
        const dx = x + 0.5 - cx, dy = y + 0.5 - cy, d = Math.sqrt(dx * dx + dy * dy);
        if (d > rad) continue;
        // each clump: lit up-left rim, shaded inside and down-right
        let kk = ct - (dx * 0.5 + dy * 0.8) / rad * 0.2 - (1 - d / rad) * 0.1 + (r() - 0.5) * 0.14;
        if (d > rad - u) kk += dx + dy < 0 ? 0.16 : -0.22;
        else if (r() < holes) kk -= 0.26; // gaps between single leaves
        setp(im, x, y, toneH(c0, kk, WARM_SH));
      }
    }
  };
  if (u > 1) {
    // single leaves: small pointed ovals with a midrib, many of them
    clump(pine ? 16 : 12, 1.6, 2.4, -0.22, 0.1);
    const n = pine ? 150 : 110;
    for (let i = 0; i < n * u * 0.5; i++) {
      const cx = r() * T, cy = r() * T, a = r() * Math.PI, L = (pine ? 2.4 : 1.9) * u * (0.8 + r() * 0.4), W = pine ? 0.55 : 1.05 * (0.8 + r() * 0.4), ct = (r() - 0.5) * 0.18 + (r() < 0.3 ? -0.12 : 0.02);
      const ca = Math.cos(a), sa = Math.sin(a), lit = -(ca + sa) * 0.1, hue = r(), c0 = lerpc(leaf, toneH(leaf, 0.1, [1, 1, 1], [200, 230, 90]), hue * 0.5);
      for (let y = Math.floor(cy - L); y <= Math.ceil(cy + L); y++) for (let x = Math.floor(cx - L); x <= Math.ceil(cx + L); x++) {
        const dx = x + 0.5 - cx, dy = y + 0.5 - cy, along = (dx * ca + dy * sa) / L, across = (-dx * sa + dy * ca) / W;
        const width = 1 - along * along;
        if (Math.abs(along) > 1 || Math.abs(across) > width) continue;
        let kk = ct + lit * along * 2 + (across < 0 ? 0.06 : -0.08) - (dx + dy) / L * 0.05;
        if (!pine && Math.abs(across) < 0.25 && Math.abs(along) < 0.8) kk += 0.06; // midrib
        setp(im, x, y, toneH(c0, kk, WARM_SH));
      }
    }
  } else {
    const n = pine ? 34 : 26;
    clump(n, pine ? 1.6 : 1.9, pine ? 2.4 : 2.9, 0, 0.12);
  }
  if (pine) for (let i = 0; i < 22 * u; i++) { const x = Math.floor(r() * T), y = Math.floor(r() * T); if (alphaAt(im, x, y) && alphaAt(im, x + 1, y + 1)) { tweak(im, x, y, -0.22); tweak(im, x + 1, y + 1, 0.1); } }
  return im;
}
for (const [k, w] of Object.entries(WOODS)) {
  hdtile(`${k}_log`, r => barkImg(r, k, hex(w.bark)));
  hdtile(`${k}_log_top`, r => logTopImg(r, hex(w.bark), hex(w.inner)));
  hdtile(`${k}_planks`, r => planksImg(r, hex(w.plank)));
  hdtile(`${k}_leaves`, r => leavesImg(r, k, hex(w.leaf)));
  tile(`${k}_leaves_fast`, g => { g.fillStyle = shade(w.leaf, -0.55); g.fillRect(0, 0, T, T); g.drawImage(tileCanvases.get(`${k}_leaves`)!, 0, 0); }, true);
  tile(`${k}_sapling`, (g, r) => {
    for (let y = 9; y < 16; y++) px(g, 7, y, w.bark);
    for (let i = 0; i < 26; i++) { const x = 4 + Math.floor(r() * 8), y = 2 + Math.floor(r() * 8); px(g, x, y, shade(w.leaf, (r() - 0.5) * 0.3)); }
  });
}

/** A log with its bark peeled off: smooth pale wood with long fibres, a soft sheen and a few streaks. */
function peeledImg(r: () => number, inner: RGB): Img {
  const u = T / 16, im = newImg(), grain = vnoise(r, 8, 1), grain2 = vnoise(r, T, 2), fine = vnoise(r, T), sheen = vnoise(r, 2, 1);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x;
    setp(im, x, y, toneH(inner, grain[k] * 0.09 + grain2[k] * 0.05 + fine[k] * 0.025 + sheen[k] * 0.05 - 0.04, WARM_SH));
  }
  // long fibre lines, and darker streaks where the bark held on
  for (let i = 0; i < 5 * u; i++) {
    const x0 = Math.floor(r() * T), y0 = Math.floor(r() * T), L = Math.round((5 + r() * 8) * u);
    for (let s = 0; s < L; s++) tweak(im, x0 + (u > 1 && s > L / 2 ? 1 : 0), y0 + s, -0.1);
  }
  for (let i = 0; i < 2; i++) {
    const x0 = Math.floor(r() * T), y0 = Math.floor(r() * T), L = Math.round((3 + r() * 4) * u);
    for (let s = 0; s < L; s++) { tweak(im, x0, y0 + s, -0.2); tweak(im, x0 + 1, y0 + s, -0.12); tweak(im, x0 - 1, y0 + s, 0.05); }
  }
  return im;
}
for (const [k, w] of Object.entries(WOODS)) {
  const inner = hex(w.inner);
  hdtile(`peeled_${k}_log`, r => peeledImg(r, inner));
  hdtile(`peeled_${k}_log_top`, r => logTopImg(r, toneH(inner, -0.24, WARM_SH), inner, true));
}

// ---------------------------------------------------------------- ores and minerals
interface OreLook {
  /** Dark to light, then a highlight: the mineral's own hue-shifted ramp. */
  ramp: RGB[];
  /** lump: rounded nodules; crystal: slanted facets; fleck: many small flakes. */
  shape: 'lump' | 'crystal' | 'fleck';
  n: number;
  /** White glints on top of the highlights (metals and gems). */
  sparkle: number;
}
function oreTile(name: string, o: OreLook) {
  hdtile(name, r => {
    const u = T / 16, im = copyOf('stone'), lv = new Float32Array(T * T).fill(-9);
    // the mineral as a height field: chunky nodules (domes), slanted crystals (prisms) or flakes, each piece's
    // brightness from its slope to the top-left light
    const put = (x: number, y: number, v: number) => { const k = wrap(y) * T + wrap(x); if (v > lv[k]) lv[k] = v; };
    // scattered pieces that keep a little apart (no two on top of each other, no grid)
    const gap = (T / Math.sqrt(o.n)) * 0.72, spots: number[][] = [];
    for (let i = 0; i < o.n; i++) {
      let x = 0, y = 0;
      for (let t = 0; t < 40; t++) { x = r() * T; y = r() * T; if (spots.every(([a, b]) => Math.hypot(wd(x - a), wd(y - b)) > gap)) break; }
      spots.push([x, y]);
      if (o.shape === 'crystal') {
        // a slanted six-sided crystal: the left face lit, the right face shaded, a bright ridge between them
        const L = (2.2 + r() * 1.6) * u, W = (0.9 + r() * 0.4) * u, a = -Math.PI / 4 + (r() - 0.5) * 0.6, ca = Math.cos(a), sa = Math.sin(a);
        for (let yy = Math.floor(y - L - 2); yy <= y + L + 2; yy++) for (let xx = Math.floor(x - L - 2); xx <= x + L + 2; xx++) {
          const dx = xx + 0.5 - x, dy = yy + 0.5 - y, al = (dx * ca + dy * sa) / L, ac = (-dx * sa + dy * ca) / W;
          const w = 1 - Math.max(0, Math.abs(al) - 0.6) * 2.5;
          if (Math.abs(al) > 1 || Math.abs(ac) > w) continue;
          put(xx, yy, ac < -0.15 ? 2.6 : ac < 0.2 ? 3.4 : 1.2 - Math.max(0, al) * 0.5);
        }
      } else if (o.shape === 'fleck') {
        const rx = (0.8 + r() * 0.7) * u, ry = rx * (0.5 + r() * 0.4);
        for (let yy = Math.floor(y - ry - 1); yy <= y + ry + 1; yy++) for (let xx = Math.floor(x - rx - 1); xx <= x + rx + 1; xx++) {
          const nx = (xx + 0.5 - x) / rx, ny = (yy + 0.5 - y) / ry, d = nx * nx + ny * ny;
          if (d < 1 && r() > 0.08) put(xx, yy, 1.8 - (nx + ny) * 0.9);
        }
      } else {
        // a lumpy nodule: two or three overlapping domes
        const parts = 1 + Math.floor(r() * 3), big = 0.75 + r() * 0.5;
        for (let q = 0; q < parts; q++) {
          const px0 = x + (r() - 0.5) * 2.6 * u, py0 = y + (r() - 0.5) * 2.6 * u, rad = (0.8 + r() * 0.9) * u * big;
          for (let yy = Math.floor(py0 - rad - 1); yy <= py0 + rad + 1; yy++) for (let xx = Math.floor(px0 - rad - 1); xx <= px0 + rad + 1; xx++) {
            const nx = (xx + 0.5 - px0) / rad, ny = (yy + 0.5 - py0) / rad, d = nx * nx + ny * ny;
            if (d < 1) put(xx, yy, 1.5 - (nx + ny) * 1.05 + (1 - d) * 0.5 + (r() - 0.5) * 0.5);
          }
        }
      }
    }
    const m = (x: number, y: number) => lv[wrap(y) * T + wrap(x)] > -9;
    const Rm = o.ramp, top = Rm.length - 1;
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      if (m(x, y)) {
        let l = lv[y * T + x];
        // the outline: open to the top-left a step lighter, to the bottom-right a step darker
        if (!m(x, y - 1) || !m(x - 1, y)) l += 0.7;
        if (!m(x, y + 1) || !m(x + 1, y)) l -= 0.9;
        setp(im, x, y, Rm[Math.max(0, Math.min(top - 1, Math.round(l)))]);
      } else {
        // the stone round it: a dark seat, deepest where the mineral's shadow falls (below-right)
        let sh = 0;
        for (let s = 1; s <= u; s++) if (m(x - s, y - s) || m(x, y - s) || m(x - s, y)) { sh = s === 1 ? -0.32 : -0.18; break; }
        if (!sh && (m(x + 1, y) || m(x, y + 1) || m(x + 1, y + 1))) sh = -0.12;
        if (sh) tweak(im, x, y, sh);
      }
    }
    // glints: the highlight colour on the lit tops, a white point on a few
    for (let i = 0, tries = 0; i < o.sparkle * u && tries < 200; tries++) {
      const x = Math.floor(r() * T), y = Math.floor(r() * T);
      if (m(x, y) && !m(x, y - 1) && !m(x - 1, y)) { setp(im, x, y, [255, 255, 250]); if (m(x + 1, y)) setp(im, x + 1, y, Rm[top]); if (m(x, y + 1)) setp(im, x, y + 1, Rm[top]); i++; }
    }
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) if (m(x, y) && !m(x, y - 1) && !m(x - 1, y) && lv[y * T + x] > 1.5 && r() < 0.5) setp(im, x, y, Rm[top]);
    return im;
  });
}
oreTile('coal_ore', { ramp: [[22, 22, 28], [36, 36, 44], [54, 54, 64], [92, 94, 108]], shape: 'lump', n: 6, sparkle: 0 });
oreTile('iron_ore', { ramp: [[112, 62, 40], [164, 104, 72], [204, 148, 108], [228, 184, 146], [246, 222, 196]], shape: 'lump', n: 5, sparkle: 1 });
oreTile('gold_ore', { ramp: [[150, 84, 16], [208, 140, 26], [244, 196, 48], [255, 228, 112], [255, 248, 200]], shape: 'lump', n: 7, sparkle: 3 });
// diamond (key glimmer_ore): icy pale cyan crystals with white facets
oreTile('glimmer_ore', { ramp: [[40, 120, 150], [90, 196, 222], [150, 232, 246], [205, 248, 255], [250, 255, 255]], shape: 'crystal', n: 6, sparkle: 4 });
oreTile('spark_ore', { ramp: [[168, 62, 10], [232, 120, 24], [255, 176, 58], [255, 220, 120], [255, 250, 210]], shape: 'fleck', n: 9, sparkle: 3 });
/** A block of metal: four cast plates with bevelled edges, a soft brushed sheen and a rivet at each corner. */
function metalTile(name: string, c: string) {
  hdtile(name, r => {
    const u = T / 16, im = newImg(), base = hex(c), brush = vnoise(r, 2, T), fine = vnoise(r, T), coal = c === '#2a2a32';
    const h = T;
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const k = y * T + x, lx = x % h, ly = y % h;
      let kk = (coal ? fine[k] * 0.12 : brush[k] * 0.05 + fine[k] * 0.02) + Math.max(0, 1 - Math.abs(x - y + 4 * u) / (6 * u)) * (coal ? 0.08 : 0.14);
      if (lx < u || ly < u) kk += 0.24; else if (lx >= h - u || ly >= h - u) kk -= 0.3;
      else if (u > 1 && (lx === u || ly === u)) kk += 0.08; else if (u > 1 && (lx === h - u - 1 || ly === h - u - 1)) kk -= 0.1;
      setp(im, x, y, toneH(base, kk, COOL_SH));
    }
    // a seam across the middle, and rivets at the corners
    if (!coal) for (let i = 2 * u; i < T - 2 * u; i++) { tweak(im, i, h / 2, -0.16); tweak(im, i, h / 2 + 1, 0.1); }
    if (!coal) for (const [x, y] of [[2 * u, 2 * u], [h - 2 * u - 2, 2 * u], [2 * u, h - 2 * u - 2], [h - 2 * u - 2, h - 2 * u - 2]]) {
      setp(im, x, y, toneH(base, 0.4)); setp(im, x + 1, y + 1, toneH(base, -0.4));
      if (u > 1) { setp(im, x + 1, y, toneH(base, 0.1)); setp(im, x, y + 1, toneH(base, -0.1)); }
    }
    return im;
  });
}
metalTile('iron_block', '#d8d8e0');
metalTile('gold_block', '#f8c830');
// Block of Diamond (key glimmer_block): pale icy cyan cut into bevelled facets, with white glints
tile('glimmer_block', (g, r) => {
  const c = '#9ae6f2', u = T / 16, f = 8 * u;
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    // diamond-shaped facets: each one lit on its upper-left half, shaded on its lower-right
    const a = (x + y) % f, b = (x - y + T) % f;
    const k = (a < f / 2 ? 0.22 - a / f * 0.1 : -0.08 - (a - f / 2) / f * 0.1) + (b < f / 2 ? 0.1 : -0.1) + (a === 0 || b === 0 ? 0.3 : u > 1 && (a === 1 || b === 1) ? 0.12 : 0) + (r() - 0.5) * 0.04;
    px(g, x, y, shade(c, k));
  }
  g.fillStyle = shade(c, 0.6); g.fillRect(0, 0, T, u); g.fillRect(0, 0, u, T);
  g.fillStyle = shade(c, -0.35); g.fillRect(0, T - u, T, u); g.fillRect(T - u, 0, u, T);
  for (const [x, y] of [[4, 3], [11, 6], [6, 11], [13, 12]].map(([x, y]) => [x * u, y * u])) { px(g, x, y, '#ffffff'); for (let s = 1; s <= u; s++) { px(g, x - s, y, '#e8fcff'); px(g, x + s, y, '#e8fcff'); px(g, x, y - s, '#e8fcff'); px(g, x, y + s, '#e8fcff'); } }
}, true);
metalTile('coal_block', '#2a2a32');
hdtile('sparkstone', r => {
  // glowing crystal grains packed together: each grain bright in the middle, darker at its rim
  const u = T / 16, im = newImg(), v = voronoi(r, Math.round(14 * u)), fine = vnoise(r, T);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x, e = clamp01(v.gap[k] / (2.2 * u)), hot = (v.id[k] * 7919) % 5;
    const c: RGB = hot === 0 ? [255, 244, 176] : hot === 1 ? [232, 140, 36] : [255, 204, 76];
    setp(im, x, y, toneH(c, (e - 0.6) * 0.3 - (v.dx[k] + v.dy[k]) / (6 * u) * 0.1 + fine[k] * 0.05, WARM_SH));
  }
  return im;
});
tile('lamp', (g, r) => {
  const u = T / 16;
  speckle(g, r, '#ffe08a', 0.08);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const d = Math.hypot(x + 0.5 - T / 2, y + 0.5 - T / 2) / (T / 2); g.fillStyle = `rgba(255,250,220,${Math.max(0, 0.6 - d * 0.7)})`; g.fillRect(x, y, 1, 1); }
  g.fillStyle = '#8a5a2a'; g.fillRect(0, 0, T, 2 * u); g.fillRect(0, T - 2 * u, T, 2 * u); g.fillRect(0, 0, 2 * u, T); g.fillRect(T - 2 * u, 0, 2 * u, T);
  g.fillStyle = '#b07a3e'; g.fillRect(0, 0, T, u / 2); g.fillRect(0, 0, u / 2, T);
  g.fillStyle = '#5e3a1a'; g.fillRect(2 * u, 2 * u, T - 4 * u, u / 2); g.fillRect(2 * u, 2 * u, u / 2, T - 4 * u);
  g.fillStyle = '#fff6d0'; g.fillRect(5 * u, 5 * u, 6 * u, 6 * u);
  g.fillStyle = '#ffffff'; g.fillRect(6 * u, 6 * u, 3 * u, 2 * u);
}, true);
tile('bounce', (g, r) => {
  const u = T / 16;
  speckle(g, r, '#9a6ae0', 0.06);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const d = Math.hypot(x - 5 * u, y - 5 * u) / T; g.fillStyle = `rgba(230,210,255,${Math.max(0, 0.45 - d * 1.2)})`; g.fillRect(x, y, 1, 1); }
  g.fillStyle = '#c8a8ff'; g.fillRect(3 * u, 3 * u, 3 * u, 2 * u); g.fillStyle = '#f4ecff'; g.fillRect(3 * u, 3 * u, u, u);
  g.fillStyle = '#7a4ac0'; g.fillRect(0, T - u, T, u); g.fillRect(T - u, 0, u, T);
}, true);
/** Hay: straw stalks lying along the bale (`side`) or cut ends seen from above, tied with two cords. */
function hayImg(r: () => number, side: boolean): Img {
  const u = T / 16, im = newImg(), fine = vnoise(r, T);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) setp(im, x, y, toneH([198, 162, 52], fine[y * T + x] * 0.08 - 0.1, WARM_SH));
  for (let i = 0; i < (side ? 70 : 90) * u; i++) {
    const x0 = r() * T, y0 = r() * T, L = (side ? 4 + r() * 6 : 1.5 + r() * 2.5) * u, a = side ? -Math.PI / 2 + (r() - 0.5) * 0.35 : r() * Math.PI, c = lerpc([236, 204, 84], [208, 168, 56], r());
    for (let s = 0; s < L; s++) { const x = Math.round(x0 + Math.cos(a) * s), y = Math.round(y0 + Math.sin(a) * s); setp(im, x, y, toneH(c, 0.08 - (s / L) * 0.1 + (r() - 0.5) * 0.05, WARM_SH)); tweak(im, x + 1, y, -0.12); }
  }
  if (side) for (const y0 of [4, 11]) for (let x = 0; x < T; x++) for (let t = 0; t < u; t++) setp(im, x, y0 * u + t, toneH([154, 106, 42], (t === 0 ? 0.1 : -0.1) + ((x >> 1) % 2 ? 0.04 : -0.04), WARM_SH));
  return im;
}
hdtile('hay', r => hayImg(r, true));
hdtile('hay_top', r => hayImg(r, false));

// ---------------------------------------------------------------- building
/** Masonry: blocks laid in courses, each with its own shade, a bevel (lit top-left, dark bottom-right)
 *  and mortar sunk between them. `brick(x, y)` says which block a pixel is in, or -1 for mortar. */
function masonry(r: () => number, brick: (x: number, y: number) => number, mortar: RGB, face: (id: number) => RGB, sh: RGB, base?: Img): Img {
  const u = T / 16, im = newImg(), fine = fbm(r, [[16, 0.5], [T, 0.5]]), lo = vnoise(r, 8), grit = vnoise(r, T), tones: number[] = [], tilt: number[] = [];
  for (let i = 0; i < 16; i++) { tones.push((r() - 0.5) * 0.12); tilt.push((r() - 0.5) * 0.08); }
  const b = (x: number, y: number) => brick(wrap(x), wrap(y));
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x, id = b(x, y);
    if (id < 0) {
      // mortar: sunk deep, in the shadow of the block above / to the left, gritty
      const shadow = b(x, y - 1) >= 0 || b(x - 1, y) >= 0 ? -0.2 : u > 1 && (b(x, y - 2) >= 0 || b(x - 2, y) >= 0) ? -0.08 : 0.03;
      setp(im, x, y, toneH(mortar, fine[k] * 0.05 + grit[k] * 0.06 + shadow, sh));
      continue;
    }
    let kk = tones[id] + fine[k] * 0.07 + lo[k] * 0.05 + tilt[id % 16] * ((x % 8) / 8 - 0.5);
    // bevel: the outer pixel and, on bigger tiles, a softer second one
    if (b(x, y - 1) !== id) kk += 0.15; else if (b(x - 1, y) !== id) kk += 0.09;
    else if (u > 1 && b(x, y - 2) !== id) kk += 0.06; else if (u > 1 && b(x - 2, y) !== id) kk += 0.04;
    if (b(x, y + 1) !== id) kk -= 0.2; else if (b(x + 1, y) !== id) kk -= 0.13;
    else if (u > 1 && b(x, y + 2) !== id) kk -= 0.07; else if (u > 1 && b(x + 2, y) !== id) kk -= 0.05;
    const c = base ? lerpc(face(id), getp(base, x, y), 0.5) : face(id);
    setp(im, x, y, toneH(c, kk, sh));
  }
  return im;
}
/** Chip a few corners off a masonry tile: the corner pixel sinks to mortar colour with a lit lip. */
function chips(im: Img, r: () => number, n: number, brick: (x: number, y: number) => number, mortar: RGB) {
  const u = T / 16;
  for (let i = 0, t = 0; i < n * u && t < 400; t++) {
    const x = Math.floor(r() * T), y = Math.floor(r() * T);
    if (brick(x, y) < 0 || brick(wrap(x + 1), y) >= 0 || brick(x, wrap(y + 1)) >= 0) continue; // a bottom-right corner
    setp(im, x, y, tone(mortar, -0.1)); tweak(im, x - 1, y, -0.12); tweak(im, x, y - 1, -0.12); if (u > 1) tweak(im, x - 1, y - 1, -0.08);
    i++;
  }
}
hdtile('bricks', r => {
  const u = T / 16, cols: RGB[] = [];
  for (let i = 0; i < 16; i++) cols.push(lerpc(lerpc([176, 86, 60], [150, 70, 52], r()), [186, 110, 70], r() * r()));
  // courses 4 old px high, joints every 8, offset by half a brick on every other course; mortar one old px
  const brick = (x: number, y: number) => {
    const yy = Math.floor(y / u);
    if (yy % 4 === 3) return -1;
    const c = yy >> 2, xx = (Math.floor(x / u) + (c % 2 ? 4 : 0)) % 16;
    return xx % 8 === 0 ? -1 : c * 2 + (xx >> 3);
  };
  const mortar: RGB = [192, 182, 166], im = masonry(r, brick, mortar, id => cols[id], WARM_SH);
  // fired clay: dark burn spots, pale lime bloom and tiny pores
  for (let i = 0; i < 5 * u; i++) { const x = Math.floor(r() * T), y = Math.floor(r() * T); if (brick(x, y) >= 0) pebble(im, r, x, y, 0.9 * u, 0.6 * u, toneH(getp(im, x, y), -0.18, WARM_SH), WARM_SH, 0.04); }
  pits(im, r, 6, -0.22);
  chips(im, r, 3, brick, mortar);
  return im;
});
hdtile('stone_bricks', r => {
  const u = T / 16, stone = imgs.get('stone')!, mortar: RGB = [72, 74, 82];
  const brick = (x: number, y: number) => {
    const xx = Math.floor(x / u), yy = Math.floor(y / u);
    if (yy === 7 || yy === 15) return -1;
    if (yy < 7) return xx === 7 ? -1 : xx < 7 ? 0 : 1;
    return xx === 3 || xx === 11 ? -1 : xx > 3 && xx < 11 ? 2 : 3;
  };
  const im = masonry(r, brick, mortar, () => [150, 153, 160], COOL_SH, stone);
  for (let i = 0; i < 1 + Math.floor(r() * 2); i++) wander(im, r, r() * T, r() * T, Math.round((3 + r() * 2) * u), r() - 0.5, 1, null, -0.3, 0.1);
  chips(im, r, 3, brick, mortar);
  return im;
});
/** Glass is drawn see-through and blended (render.ts glassMat): the alpha here is how much of the
 *  glass you see, so a clear pane is mostly empty with a frosty rim and a soft streak of light. */
function rgba(c: string, a: number, k = 0) {
  const [r, g, b] = hex(c);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(k >= 0 ? v + (255 - v) * k : v * (1 + k))));
  return `rgba(${f(r)},${f(g)},${f(b)},${a})`;
}
/** Soft diagonal streaks of reflected light across a glass tile. */
function glassStreak(g: P, a: number) {
  const u = T / 16;
  for (let x = 2 * u; x <= 11 * u; x++) for (let w = 0; w < u; w++) { const y = 13 * u - x + w; if (y >= u && y < T - u) px(g, x, y, `rgba(255,255,255,${a * (w ? 0.7 : 1)})`); }
  for (let x = 2 * u; x <= 9 * u; x++) { const y = 11 * u - x; if (y >= u) px(g, x, y, `rgba(255,255,255,${a * 0.55})`); }
  if (u > 1) for (let x = 6 * u; x <= 13 * u; x++) { const y = 16 * u - x; if (y >= u && y < T - u) px(g, x, y, `rgba(255,255,255,${a * 0.35})`); }
  px(g, 12 * u, 12 * u, `rgba(255,255,255,${a * 1.4})`); px(g, 3 * u, 3 * u, `rgba(255,255,255,${a * 1.6})`);
}
tile('glass', (g, r) => {
  const u = T / 16;
  g.fillStyle = 'rgba(205,238,255,0.1)'; g.fillRect(u, u, T - 2 * u, T - 2 * u);
  // a faint ripple in the old glass and a few specks of dust
  for (let y = u; y < T - u; y++) for (let x = u; x < T - u; x++) if (Math.sin((x * 0.7 + y * 0.25) / u) > 0.93) px(g, x, y, 'rgba(225,245,255,0.08)');
  for (let i = 0; i < 4 * u; i++) px(g, u + Math.floor(r() * (T - 2 * u)), u + Math.floor(r() * (T - 2 * u)), 'rgba(240,250,255,0.25)');
  g.fillStyle = 'rgba(232,248,255,0.85)'; g.fillRect(0, 0, T, u); g.fillRect(0, 0, u, T);
  g.fillStyle = 'rgba(176,214,232,0.85)'; g.fillRect(0, T - u, T, u); g.fillRect(T - u, 0, u, T);
  g.fillStyle = 'rgba(220,244,255,0.3)'; g.fillRect(u, u, T - 2 * u, 1); g.fillRect(u, u, 1, T - 2 * u);
  if (u > 1) { g.fillStyle = 'rgba(150,190,210,0.25)'; g.fillRect(u, T - u - 1, T - 2 * u, 1); g.fillRect(T - u - 1, u, 1, T - 2 * u); }
  glassStreak(g, 0.32);
}, true);
hdtile('bookshelf', r => {
  const u = T / 16, im = copyOf('oak_planks');
  const cols: RGB[] = [[168, 46, 40], [46, 102, 170], [48, 132, 74], [204, 140, 34], [118, 60, 140], [34, 128, 120], [120, 84, 54], [60, 60, 70]];
  for (const s0 of [1, 9]) {
    const y0 = s0 * u, sh = 6 * u;
    for (let y = y0; y < y0 + sh; y++) for (let x = u; x < T - u; x++) setp(im, x, y, toneH([46, 30, 18], y < y0 + u ? -0.3 : (r() - 0.5) * 0.1, WARM_SH));
    for (let x = u; x < T - u;) {
      const w = (r() > 0.75 ? 1 : 2) * u + (u > 1 && r() > 0.6 ? 1 : 0), h = sh - Math.floor(r() * 2.2 * u), c = cols[Math.floor(r() * cols.length)], band = y0 + sh - h + u + Math.floor(r() * 2 * u), lean = u > 1 && r() < 0.12;
      if (x + w > T - u) break;
      for (let y = y0 + sh - h; y < y0 + sh; y++) for (let dx = 0; dx < w; dx++) {
        // round spines: lit on the left, dark on the right, gilt bands and a title, shadowed at the top of the shelf
        const f = dx / Math.max(1, w - 1);
        let kk = 0.12 - f * 0.32;
        if (y === y0 + sh - h) kk += 0.08;
        const gilt = y === band || (u > 1 && y === band + 2 * u);
        const xx = x + dx + (lean ? Math.floor((y0 + sh - y) / (3 * u)) : 0);
        setp(im, xx, y, gilt ? toneH([220, 180, 80], kk) : toneH(c, kk + (y < y0 + u ? -0.2 : 0) + (r() - 0.5) * 0.04, WARM_SH));
      }
      x += w + (r() > 0.85 ? u : 0);
    }
    for (let x = u; x < T - u; x++) for (let t = 0; t < u; t++) tweak(im, x, y0 + sh + t, -0.25 + t * 0.1); // shadow on the shelf board under the books
  }
  return im;
});
/** Door wood: oak with grain running along each piece (`vert` on stiles, across on rails). */
function doorWood(r: () => number) {
  const along = vnoise(r, T, 1), across = vnoise(r, 1, T), fine = vnoise(r, T), oak: RGB = [168, 114, 62];
  return (x: number, y: number, vert: boolean, k: number) => toneH(oak, (vert ? along[y * T + x] : across[y * T + x]) * 0.1 + fine[y * T + x] * 0.03 + k, WARM_SH);
}
/** Glass in a door: sky reflected light at the top, darker below, one bright glint across it. */
function doorGlass(x: number, y: number, x0: number, y0: number, w: number, h: number): RGB {
  const fx = (x - x0) / (w - 1), fy = (y - y0) / (h - 1);
  let c = lerpc([166, 204, 226], [76, 110, 140], fy);
  if (Math.abs(fx - (1 - fy) * 0.9) < 0.16) c = lerpc(c, [235, 248, 255], 0.65);
  else if (Math.abs(fx - (1 - fy) * 0.9 - 0.3) < 0.06) c = lerpc(c, [235, 248, 255], 0.3);
  if (x - x0 < T / 16 || y - y0 < T / 16) c = tone(c, -0.35); // the frame's shadow on the pane
  return c;
}
function hingeAt(im: Img, x: number, y: number) {
  const u = T / 16;
  for (let i = 0; i < 3 * u; i++) for (let t = 0; t < 2 * u; t++) setp(im, x + i, y + t, toneH([84, 84, 92], t < u ? (i === 0 ? 0.1 : -0.05) : -0.4));
  setp(im, x + u, y, [150, 150, 160]);
  if (u > 1) { setp(im, x + 2 * u, y, [150, 150, 160]); setp(im, x + u, y + 1, [60, 60, 66]); }
}
hdtile('door_top', r => {
  const u = T / 16, im = newImg(), wood = doorWood(r);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const X = Math.floor(x / u), Y = Math.floor(y / u);
    const stile = X < 3 || X > 12 || X === 7 || X === 8, rail = Y < 2 || Y === 7 || Y > 12;
    const pane = !stile && !rail;
    if (pane) {
      const px0 = (X < 7 ? 3 : 9) * u, py0 = (Y < 7 ? 2 : 8) * u;
      setp(im, x, y, doorGlass(x, y, px0, py0, 4 * u, 5 * u));
      continue;
    }
    let k = 0;
    // a dark edge all round the door so it stands out from a wooden wall, lit just inside it
    if (X === 0 || X === 15 || Y === 0) k -= x === 0 || x === T - 1 || y === 0 ? 0.36 : 0.22; else if (X === 1 || Y === 1) k += 0.1; else if (X === 14) k -= 0.1;
    // frame lit just below and right of each pane (light from the top-left), shaded inside its top-left
    if (Y === 13 || (Y === 7 && X > 2 && X < 13) || ((X === 13 || X === 9) && Y > 1 && Y < 13)) k += 0.1;
    if ((X === 2 || X === 8) && Y > 1 && Y < 13) k -= 0.14;
    setp(im, x, y, wood(x, y, stile && !(Y < 2 || Y > 12), k));
  }
  hingeAt(im, 0, 3 * u);
  return im;
});
hdtile('door_bottom', r => {
  const u = T / 16, im = newImg(), wood = doorWood(r);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const X = Math.floor(x / u), Y = Math.floor(y / u);
    const stile = X < 3 || X > 12 || X === 7 || X === 8, rail = Y < 1 || Y === 7 || Y > 13;
    let k = 0;
    if (!stile && !rail) {
      // raised panels: a sunk groove round the edge, then a bevel, then the flat field
      const x0 = (X < 7 ? 3 : 9) * u, y0 = (Y < 7 ? 1 : 8) * u, y1 = y0 + 6 * u - 1, x1 = x0 + 4 * u - 1;
      const dl = Math.min(x - x0, y - y0), dr = Math.min(x1 - x, y1 - y);
      if (dl < u) k = x - x0 < y - y0 ? -0.3 : -0.3; else if (dr < u) k = 0.08;
      else if (dl < 2 * u) k = 0.14; else if (dr < 2 * u) k = -0.12;
      else k = 0.02;
      setp(im, x, y, wood(x, y, true, k - 0.04));
      continue;
    }
    if (X === 0 || X === 15 || Y === 15) k -= x === 0 || x === T - 1 || y === T - 1 ? 0.36 : 0.22; else if (X === 1) k += 0.1; else if (X === 14) k -= 0.1;
    if (Y > 13) k -= 0.1 + (Y === 15 ? 0.12 : 0) + (r() < 0.1 ? 0.1 : 0); // scuffed kick rail
    setp(im, x, y, wood(x, y, stile && !rail, k));
  }
  hingeAt(im, 0, 11 * u);
  // handle: an iron back plate and a brass knob
  for (let y = 0; y < 5 * u; y++) for (let t = 0; t < u; t++) setp(im, 14 * u + t, y, toneH([70, 70, 78], y < u ? 0.15 : y >= 4 * u ? -0.3 : t ? -0.08 : 0.04));
  pebble(im, r, 13 * u, 2 * u, 1.1 * u, 1.1 * u, [222, 168, 52], WARM_SH, 0.3);
  setp(im, Math.round(12.6 * u), Math.round(1.6 * u), [255, 236, 160]);
  return im;
});
/** Bits of the workbench: a dark edge, tools on the top, a vice and drawers on the sides. */
hdtile('bench_top', r => {
  const u = T / 16, im = copyOf('oak_planks');
  bevel(im, u, 0.1, -0.4);
  for (let i = 0; i < T; i++) for (let t = 0; t < u; t++) { setp(im, i, t, toneH([90, 58, 32], -0.05)); setp(im, t, i, toneH([90, 58, 32], -0.05)); setp(im, i, T - 1 - t, toneH([90, 58, 32], -0.3)); setp(im, T - 1 - t, i, toneH([90, 58, 32], -0.3)); }
  // a saw blade, a hammer and a square, each with a shadow
  const fill = (x0: number, y0: number, w: number, h: number, c: RGB) => { for (let y = 0; y < h * u; y++) for (let x = 0; x < w * u; x++) { setp(im, x0 * u + x, y0 * u + y, toneH(c, (y === 0 ? 0.18 : y === h * u - 1 ? -0.2 : 0) + (r() - 0.5) * 0.04, COOL_SH)); } for (let x = 0; x < w * u; x++) tweak(im, x0 * u + x + 1, y0 * u + h * u, -0.25); };
  fill(3, 3, 6, 2, [168, 170, 180]);
  for (let x = 3 * u; x < 9 * u; x += 2) tweak(im, x, 5 * u - 1, -0.3); // teeth
  fill(2, 3, 1, 2, [122, 82, 46]);
  fill(10, 8, 2, 6, [122, 82, 46]);
  fill(9, 7, 4, 2, [90, 90, 100]);
  fill(3, 9, 4, 1, [196, 160, 80]); fill(3, 9, 1, 4, [196, 160, 80]);
  return im;
});
hdtile('bench_side', r => {
  const u = T / 16, im = copyOf('oak_planks');
  const fill = (x0: number, y0: number, w: number, h: number, c: RGB, k = 0) => { for (let y = 0; y < h * u; y++) for (let x = 0; x < w * u; x++) setp(im, x0 * u + x, y0 * u + y, toneH(c, k + (y === 0 ? 0.12 : y === h * u - 1 ? -0.18 : 0) + (x === 0 ? 0.06 : x === w * u - 1 ? -0.1 : 0) + (r() - 0.5) * 0.04, WARM_SH)); };
  fill(0, 0, 16, 3, [122, 85, 48]);
  fill(2, 3, 2, 13, [90, 58, 32]); fill(12, 3, 2, 13, [90, 58, 32]);
  fill(5, 5, 6, 4, [150, 110, 64]); fill(5, 10, 6, 4, [150, 110, 64]); // drawers
  fill(7, 6, 2, 1, [168, 170, 180]); fill(7, 11, 2, 1, [168, 170, 180]); // handles
  return im;
});
/** A dark bevelled frame round a tile: lit on top and left, shaded on the bottom and right. */
function frame(im: Img, k = 0.18) {
  const u = T / 16;
  for (let i = 0; i < T; i++) for (let s = 0; s < u; s++) { const f = s ? 0.5 : 1; tweak(im, i, s, k * f); tweak(im, s, i, k * 0.7 * f); tweak(im, i, T - 1 - s, -k * 1.6 * f); tweak(im, T - 1 - s, i, -k * 1.3 * f); }
}
hdtile('furnace_side', () => { const im = copyOf('cobble'); for (let i = 0; i < im.length; i += 4) { im[i] *= 0.92; im[i + 1] *= 0.92; im[i + 2] *= 0.95; } frame(im); return im; });
hdtile('furnace_top', r => {
  const u = T / 16, im = copyOf('stone_bricks');
  frame(im);
  // a sooty vent in the middle, with a grille
  for (let y = 6 * u; y < 10 * u; y++) for (let x = 6 * u; x < 10 * u; x++) setp(im, x, y, toneH([40, 38, 40], y < 6 * u + u || x < 6 * u + u ? -0.4 : (x - 6 * u) % (2 * u) === 0 ? 0.25 : (r() - 0.5) * 0.1));
  return im;
});
for (const lit of [false, true]) hdtile(lit ? 'furnace_lit' : 'furnace_front', r => {
  const u = T / 16, im = copyOf('furnace_side');
  // a smooth stone lintel over the mouth
  for (let x = 2 * u; x < 14 * u; x++) for (let y = 4 * u; y < 7 * u; y++) setp(im, x, y, toneH([150, 152, 158], y < 5 * u - (u > 1 ? 1 : 0) ? 0.12 : y >= 7 * u - u ? -0.25 : (r() - 0.5) * 0.06, COOL_SH));
  // the mouth: deep inside, darkest at the top where the lintel shades it
  for (let y = 7 * u; y < 14 * u; y++) for (let x = 3 * u; x < 13 * u; x++) {
    let c: RGB = lerpc([18, 16, 18], [40, 36, 36], (y - 7 * u) / (6 * u));
    if (lit) {
      // flames licking up from glowing coals
      const fx = (x - 3 * u) / (10 * u), fy = (y - 7 * u) / (7 * u), tongue = Math.sin(fx * Math.PI * 5 + r() * 0.8) * 0.12;
      const f = clamp01(fy * 1.35 - Math.abs(fx - 0.5) * 0.6 + tongue + (r() - 0.5) * 0.25);
      c = f > 0.78 ? [255, 236, 150] : f > 0.55 ? [255, 176, 52] : f > 0.34 ? [232, 98, 24] : f > 0.18 ? [120, 40, 14] : c;
    }
    setp(im, x, y, c);
  }
  // grate bars at the bottom
  for (let x = 3 * u; x < 13 * u; x++) for (let t = 0; t < u; t++) setp(im, x, 13 * u + t, toneH([60, 60, 66], (Math.floor(x / u) % 3 === 0 ? 0.2 : -0.1) - t * 0.1));
  for (let y = 7 * u; y < 14 * u; y++) { tweak(im, 3 * u - 1, y, -0.2); tweak(im, 13 * u, y, 0.12); }
  for (let x = 3 * u; x < 13 * u; x++) tweak(im, x, 14 * u, 0.12);
  return im;
});
/** Chest wood: boards across the chest with grain, a dark iron band round the edges. */
function chestImg(r: () => number, top: boolean): Img {
  const u = T / 16, im = newImg(), fine = vnoise(r, T), grain = vnoise(r, 2, T), wood: RGB = [176, 122, 58];
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x, board = Math.floor(y / (4 * u)), by = y % (4 * u);
    let kk = grain[k] * 0.08 + fine[k] * 0.04 + ((board * 37) % 5 - 2) * 0.025 + (Math.sin(y * 2.4 / u + grain[k] * 3) > 0.8 ? -0.08 : 0);
    if (by === 0) kk += 0.08; else if (by === 4 * u - 1) kk -= 0.22;
    setp(im, x, y, toneH(wood, kk, WARM_SH));
  }
  // iron bands: round the rim and (on the sides) along the lid's edge
  const band = (x: number, y: number) => x < u || y < u || x >= T - u || y >= T - u || (!top && y >= 6 * u && y < 7 * u);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) if (band(x, y)) setp(im, x, y, toneH([88, 64, 40], (band(x, y - 1) ? 0 : 0.18) + (band(x, y + 1) ? 0 : -0.22) + (r() - 0.5) * 0.06, WARM_SH));
  return im;
}
hdtile('chest_side', r => chestImg(r, false));
hdtile('chest_top', r => chestImg(r, true));
hdtile('chest_front', r => {
  const u = T / 16, im = copyOf('chest_side');
  // a shaded latch plate with a keyhole
  for (let y = 5 * u; y < 9 * u; y++) for (let x = 7 * u; x < 9 * u; x++) setp(im, x, y, toneH([226, 226, 236], (y === 5 * u ? 0.1 : y === 9 * u - 1 ? -0.3 : 0) + (x === 7 * u ? 0.05 : x === 9 * u - 1 ? -0.15 : 0), COOL_SH));
  for (let y = 7 * u; y < 8 * u; y++) for (let x = 7 * u + (u > 1 ? 1 : 0); x < 9 * u - (u > 1 ? 1 : 0); x++) setp(im, x, y, [50, 50, 58]);
  for (let x = 7 * u; x < 9 * u + 1; x++) tweak(im, x + 1, 9 * u, -0.25);
  void r;
  return im;
});
tile('torch', g => {
  g.fillStyle = '#7a5530'; g.fillRect(7, 6, 2, 10);
  g.fillStyle = '#ffb13d'; g.fillRect(7, 3, 2, 3); g.fillStyle = '#fff2a8'; g.fillRect(7, 4, 2, 1); g.fillStyle = '#ff6a1d'; g.fillRect(7, 2, 2, 1);
});
tile('bed_top', (g, r) => {
  const u = T / 16;
  speckle(g, r, '#d0303a', 0.05);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) if ((x + y) % (4 * u) === 0) px(g, x, y, 'rgba(120,10,20,0.18)'); // quilting
  g.fillStyle = '#f4f4f8'; g.fillRect(2 * u, u, 12 * u, 4 * u); // the pillow, puffed in the middle
  g.fillStyle = '#ffffff'; g.fillRect(3 * u, u + 1, 9 * u, u);
  g.fillStyle = '#d4d4de'; g.fillRect(2 * u, 5 * u - 1, 12 * u, 1); g.fillRect(14 * u - 1, u, 1, 4 * u);
  g.fillStyle = '#b0202a'; g.fillRect(0, 6 * u, T, u); g.fillStyle = '#e4505a'; g.fillRect(0, 7 * u, T, 1); // the cover's turned-down edge
}, true);
tile('bed_side', (g, r) => {
  const u = T / 16;
  g.fillStyle = '#7a5530'; g.fillRect(0, 9 * u, T, 7 * u);
  for (let x = 0; x < T; x++) for (let y = 9 * u; y < T; y++) if (r() < 0.25) px(g, x, y, shade('#7a5530', (r() - 0.5) * 0.2));
  g.fillStyle = '#d0303a'; g.fillRect(0, 4 * u, T, 5 * u); g.fillStyle = '#e4505a'; g.fillRect(0, 4 * u, T, 1); g.fillStyle = '#a8202a'; g.fillRect(0, 9 * u - 1, T, 1);
  g.fillStyle = '#f4f4f8'; g.fillRect(0, 4 * u, 4 * u, 2 * u);
  g.fillStyle = '#5a3a20'; g.fillRect(0, 13 * u, 2 * u, 3 * u); g.fillRect(14 * u, 13 * u, 2 * u, 3 * u);
}, true);

// ---------------------------------------------------------------- wool
const WOOL_HEX: Record<string, string> = {
  white: '#f0f0f0', red: '#d0303a', orange: '#f08a2a', yellow: '#f4d430', lime: '#8ad43a', green: '#3a8a3a',
  cyan: '#2ab0b8', blue: '#3a5ad0', purple: '#8a3ac0', pink: '#f49ac0', brown: '#7a5030', black: '#26262e',
};
/** Wool: knitted rows of little V stitches (each loop lit on its upper left), soft fuzz and a few stray fibres. */
for (const c of WOOL_COLORS) hdtile(`wool_${c}`, r => {
  const u = T / 16, im = newImg(), base = hex(WOOL_HEX[c]), lo = fbm(r, [[4, 0.6], [8, 0.4]]), fuzz = vnoise(r, T);
  const sw = 2 * u, sh = 2 * u; // one stitch: two old px wide and high
  const dark = c === 'black' ? 0.5 : 1;
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x, row = Math.floor(y / sh), sx = (x + (row % 2) * u) % sw, sy = y % sh;
    // a V: the left arm lit, the right arm shaded, the dip between stitches dark
    const fx = (sx + 0.5) / sw, fy = (sy + 0.5) / sh, arm = Math.abs(fx - 0.5) * 2 - (1 - fy) * 0.3;
    let kk = (fx < 0.5 ? 0.06 : -0.06) + (arm > 0.82 ? -0.1 : 0) + (fy > 0.85 ? -0.06 : 0);
    kk = kk * dark + lo[k] * 0.04 + fuzz[k] * 0.05;
    setp(im, x, y, toneH(base, kk, WARM_SH));
  }
  for (let i = 0; i < 6 * u; i++) wander(im, r, r() * T, r() * T, Math.round(2 * u + r() * 2 * u), r() - 0.5, r() - 0.5, toneH(base, 0.1), 0, 0, 0.8);
  return im;
});

// ---------------------------------------------------------------- plants
hdtile('tall_grass', r => {
  const u = T / 16, im = newImg();
  for (let i = 0; i < 11 * (u > 1 ? 1.6 : 1); i++) {
    const x0 = (1.5 + r() * 13) * u, h = (6 + Math.floor(r() * 10)) * u, lean = (r() - 0.5) * 0.7, wide = r() > 0.5 || u > 1;
    const c = lerpc(GRASS, r() > 0.5 ? GRASS_YEL : GRASS_BLUE, r() * 0.5);
    for (let s = 0; s < h; s++) {
      const t = s / h, x = Math.floor(x0 + lean * t * t * h * 0.5), y = T - 1 - s;
      const cc = tone(c, -0.3 + t * 0.42 + (r() - 0.5) * 0.06); // dark at the root, lit at the tip
      setp(im, x, y, cc);
      // blades taper: two pixels wide low down (lit left edge, shaded right), one near the tip
      if (wide && t < (u > 1 ? 0.6 : 0.35)) setp(im, x + 1, y, tone(cc, -0.12));
    }
  }
  return im;
});
tile('dead_bush', (g, r) => { for (let i = 0; i < 6; i++) { let x = 7, y = 15; for (let s = 0; s < 8; s++) { px(g, x, y, '#8a6a3a'); y--; x += Math.floor(r() * 3) - 1; } } });
function flower(name: string, petal: string, center: string) {
  tile(name, g => {
    g.fillStyle = '#3a9a34'; g.fillRect(7, 8, 2, 8); g.fillRect(5, 11, 2, 2); g.fillRect(9, 12, 2, 2);
    g.fillStyle = petal; g.fillRect(6, 3, 4, 4); g.fillRect(5, 4, 6, 2); g.fillRect(7, 2, 2, 6);
    g.fillStyle = center; g.fillRect(7, 4, 2, 2);
  });
}
flower('red_flower', '#e0303a', '#ffd23d');
flower('yellow_flower', '#ffd23d', '#f08a2a');
flower('blue_flower', '#5a7af0', '#e8f0ff');
function shroom(name: string, cap: string, dots: string) {
  tile(name, g => {
    g.fillStyle = '#f0e8d8'; g.fillRect(7, 9, 2, 6);
    g.fillStyle = cap; g.fillRect(4, 6, 8, 3); g.fillRect(5, 5, 6, 1);
    g.fillStyle = dots; g.fillRect(6, 6, 1, 1); g.fillRect(9, 7, 1, 1);
  });
}
shroom('red_mushroom', '#e0303a', '#ffffff');
shroom('brown_mushroom', '#9a6a40', '#c49a6a');
shroom('glowshroom', '#4af0d0', '#e0fff8');
tile('lily', g => { g.fillStyle = '#3a9a3a'; g.beginPath(); g.arc(8, 8, 6, 0.3, Math.PI * 2); g.lineTo(8, 8); g.fill(); g.fillStyle = '#f4a0c0'; g.fillRect(9, 5, 2, 2); });
/** Ribbed skin (cactus, pumpkin, melon): rounded ribs `w` old px wide, lit on their left, with a groove between. */
function ribs(r: () => number, c: RGB, w: number, groove: number, mottle: number, off = 0): Img {
  const u = T / 16, im = newImg(), m = fbm(r, [[4, 0.5], [8, 0.5]]), fine = vnoise(r, T);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const f = (((x / u - off) % w) + w) % w / w, k = y * T + x;
    const kk = Math.cos(f * Math.PI * 2) * -0.1 + (f < 0.5 ? 0.04 : -0.06) + (f < 1 / (w * u) + 0.01 ? groove : 0) + m[k] * mottle + fine[k] * 0.04;
    setp(im, x, y, toneH(c, kk, WARM_SH));
  }
  return im;
}
hdtile('cactus', r => {
  const u = T / 16, im = ribs(r, [58, 150, 58], 4, -0.3, 0.06, 2);
  for (let i = 0; i < 6 * u; i++) { const x = (Math.floor(r() * 4) * 4 + 2) * u + (u > 1 ? 1 : 0), y = Math.floor(r() * T); setp(im, x, y, [232, 232, 192]); if (u > 1) setp(im, x + 1, y - 1, [200, 200, 160]); }
  for (let y = 0; y < T; y++) for (let t = 0; t < u; t++) { tweak(im, t, y, -0.2); tweak(im, T - 1 - t, y, -0.25); }
  return im;
});
hdtile('cactus_top', r => {
  const u = T / 16, h = (T - 1) / 2, im = newImg(), fine = vnoise(r, T);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const a = Math.atan2(y - h, x - h), d = Math.hypot(x - h, y - h) / u;
    setp(im, x, y, toneH([74, 170, 74], Math.cos(a * 8) * 0.06 - d * 0.012 + fine[y * T + x] * 0.04 + (Math.min(x, y, T - 1 - x, T - 1 - y) < u ? -0.28 : 0), WARM_SH));
  }
  return im;
});
hdtile('pumpkin', r => ribs(r, [240, 138, 42], 4, -0.28, 0.05));
hdtile('pumpkin_top', r => {
  const u = T / 16, h = (T - 1) / 2, im = newImg(), fine = vnoise(r, T);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const a = Math.atan2(y - h, x - h), d = Math.hypot(x - h, y - h) / u;
    setp(im, x, y, toneH([240, 138, 42], Math.cos(a * 6) * 0.08 + (d < 3 ? -0.15 + d * 0.04 : 0) + fine[y * T + x] * 0.04, WARM_SH));
  }
  for (let y = 6 * u; y < 9 * u; y++) for (let x = 7 * u; x < 10 * u; x++) setp(im, x, y, toneH([106, 138, 42], (x === 7 * u ? 0.12 : 0) + (y === 9 * u - 1 ? -0.2 : 0) + (r() - 0.5) * 0.08, WARM_SH));
  return im;
});
hdtile('pumpkin_face', r => {
  const u = T / 16, im = copyOf('pumpkin');
  // a carved face: dark inside, with a lit cut edge along the bottom of each hole
  const holes: number[][] = [[3, 4, 3, 3], [10, 4, 3, 3], [4, 10, 8, 2], [5, 12, 2, 1], [9, 12, 2, 1]];
  const inHole = (x: number, y: number) => holes.some(([a, b, w, h2]) => x >= a * u && x < (a + w) * u && y >= b * u && y < (b + h2) * u);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    if (inHole(x, y)) setp(im, x, y, toneH([74, 42, 10], inHole(x, y - u) ? -0.1 : -0.35, WARM_SH));
    else if (inHole(x, y - 1)) tweak(im, x, y, 0.2);
  }
  void r;
  return im;
});
hdtile('melon', r => {
  const u = T / 16, im = ribs(r, [90, 176, 58], 4, -0.1, 0.1, 1);
  // dark stripes and pale speckle
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const f = (((x / u - 1) % 4) + 4) % 4; if (f < 1.2) tweak(im, x, y, -0.22); }
  for (let i = 0; i < 12 * u; i++) tweak(im, Math.floor(r() * T), Math.floor(r() * T), 0.12);
  return im;
});
hdtile('melon_top', r => {
  const u = T / 16, h = (T - 1) / 2, im = newImg(), fine = vnoise(r, T);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const a = Math.atan2(y - h, x - h);
    setp(im, x, y, toneH([90, 176, 58], (Math.cos(a * 8) > 0.6 ? -0.2 : 0) + fine[y * T + x] * 0.06, WARM_SH));
  }
  for (let y = 7 * u; y < 9 * u; y++) for (let x = 7 * u; x < 9 * u; x++) setp(im, x, y, toneH([106, 90, 42], (r() - 0.5) * 0.1));
  return im;
});
for (let s = 0; s < 4; s++) tile(`wheat_${s}`, (g, r) => {
  const h = 4 + s * 3, col = s < 3 ? '#5ab03a' : '#e0c040';
  for (let x = 1; x < 16; x += 3) { for (let y = 16 - h; y < 16; y++) px(g, x, y, shade(col, (r() - 0.5) * 0.2)); if (s === 3) { px(g, x - 1, 16 - h, '#c8a830'); px(g, x + 1, 17 - h, '#c8a830'); } }
});
// ---- cracks shown while mining
for (let s = 0; s < 5; s++) tile(`crack_${s}`, (g, r) => {
  const u = T / 16;
  g.strokeStyle = 'rgba(0,0,0,0.55)'; g.lineWidth = u;
  g.lineJoin = 'round';
  for (let i = 0; i <= s; i++) {
    g.beginPath(); let x = 8 * u, y = 8 * u; g.moveTo(x, y);
    for (let k = 0; k < 3 + s; k++) { x += (r() - 0.5) * 7 * u; y += (r() - 0.5) * 7 * u; g.lineTo(x, y); }
    g.stroke();
  }
}, true);

// ---------------------------------------------------------------- new building blocks (steps, ladder, panes, tinted glass,
// hatch, hanging lamp, flowers, planter, decorative stones). Kept in one block, drawn after the tiles they build on.
{
  const W: Record<string, string> = {
    white: '#f0f0f0', red: '#d8343a', orange: '#f08a2a', yellow: '#f8d838', lime: '#8ad83a', green: '#3a8a34',
    cyan: '#3ab8c8', blue: '#3a5ad8', purple: '#8a4ac8', pink: '#f08ab8', brown: '#8a5a34', black: '#2a2a32',
  };
  const clear = (g: P) => g.clearRect(0, 0, T, T);
  // ladder: two side rails with four rungs, see-through between them
  tile('ladder', (g, r) => {
    const u = T / 16;
    clear(g);
    // round rails (lit left, dark right) and rungs (lit top, dark under), each rung's end tucked into the rail
    for (const x0 of [2, 12]) for (let y = 0; y < T; y++) for (let t = 0; t < 2 * u; t++) px(g, x0 * u + t, y, shade(t < u ? '#a07a48' : '#7a5a30', (t === 0 ? 0.08 : t === 2 * u - 1 ? -0.12 : 0) + (r() - 0.5) * 0.1 + (Math.sin(y * 1.3 / u + x0) > 0.85 ? -0.08 : 0)));
    for (const y0 of [1, 5, 9, 13]) for (let x = 2 * u; x < 14 * u; x++) for (let t = 0; t < 2 * u; t++) px(g, x, y0 * u + t, shade(t < u ? '#b08a54' : '#6a4a28', (t === 0 ? 0.1 : t === 2 * u - 1 ? -0.1 : 0) + (r() - 0.5) * 0.1));
    for (const y0 of [1, 5, 9, 13]) for (const x0 of [2, 12]) px(g, x0 * u + u - 1 + (x0 === 2 ? 0 : 1), y0 * u + u - 1, '#3a2814'); // nails
  }, true);
  // window pane: the glass with a wooden frame round the edge and a cross bar
  tile('window_pane', g => {
    const u = T / 16;
    clear(g);
    g.drawImage(tileCanvases.get('glass')!, 0, 0);
    g.fillStyle = '#8a6a44'; g.fillRect(0, 0, T, u); g.fillRect(0, T - u, T, u); g.fillRect(0, 0, u, T); g.fillRect(T - u, 0, u, T);
    if (u > 1) { g.fillStyle = '#a8845a'; g.fillRect(0, 0, T, 1); g.fillRect(0, 0, 1, T); }
    g.fillStyle = '#6a4e30'; g.fillRect(u, T - 2 * u, T - 2 * u, u); g.fillRect(T - 2 * u, u, u, T - 2 * u);
    g.fillStyle = '#d8f0ff'; g.fillRect(u, u, T - 3 * u, u); g.fillRect(u, u, u, T - 3 * u);
  }, true);
  // tinted glass: a see-through wash of colour (blended in its own pass), a firmer coloured rim and a streak of light
  for (const [k, c] of Object.entries(W)) tile(`tinted_glass_${k}`, (g, r) => {
    const u = T / 16;
    clear(g);
    const a = k === 'black' ? 0.55 : k === 'white' ? 0.32 : 0.42;
    for (let y = u; y < T - u; y++) for (let x = u; x < T - u; x++) px(g, x, y, rgba(c, a + (r() - 0.5) * 0.03 + Math.sin((x * 0.7 + y * 0.25) / u) * 0.015, (r() - 0.5) * 0.04));
    g.fillStyle = rgba(c, 0.9, 0.3); g.fillRect(0, 0, T, u); g.fillRect(0, 0, u, T);
    g.fillStyle = rgba(c, 0.92, -0.3); g.fillRect(0, T - u, T, u); g.fillRect(T - u, 0, u, T);
    g.fillStyle = rgba(c, Math.min(1, a + 0.18), 0.15); g.fillRect(u, u, T - 2 * u, 1); g.fillRect(u, u, 1, T - 2 * u);
    g.fillStyle = rgba(c, Math.min(1, a + 0.15), -0.15); g.fillRect(u, T - u - 1, T - 2 * u, 1); g.fillRect(T - u - 1, u, 1, T - 2 * u);
    glassStreak(g, 0.4);
  }, true);
  // hatch: planks with two iron straps and a few holes to see through
  tile('hatch', (g, r) => {
    const u = T / 16;
    g.drawImage(tileCanvases.get('oak_planks')!, 0, 0);
    g.fillStyle = '#6a4a28'; g.fillRect(0, 0, T, u); g.fillRect(0, T - u, T, u); g.fillRect(0, 0, u, T); g.fillRect(T - u, 0, u, T);
    g.fillStyle = '#4a4a52'; g.fillRect(u, 3 * u, T - 2 * u, 2 * u); g.fillRect(u, 11 * u, T - 2 * u, 2 * u);
    g.fillStyle = '#7a7a84'; g.fillRect(u, 3 * u, T - 2 * u, u); g.fillRect(u, 11 * u, T - 2 * u, u);
    g.fillStyle = '#9a9aa6'; for (const y of [3, 11]) for (const x of [2, 7, 13]) g.fillRect(x * u, y * u, u, u); // bolt heads
    for (const [x, y] of [[4, 7], [10, 7], [7, 8]]) g.clearRect(x * u, y * u, 2 * u, 2 * u);
    void r;
  }, true);
  // hanging lamp: a dark iron cage round a warm flame
  tile('lantern', (g, r) => {
    const u = T / 16;
    clear(g);
    g.fillStyle = '#2e2e36'; g.fillRect(0, 0, T, T);
    for (let y = 2 * u; y < 14 * u; y++) for (let x = 2 * u; x < 14 * u; x++) {
      const d = Math.hypot(x + 0.5 - 8 * u, y + 0.5 - 8.5 * u) / (7 * u);
      px(g, x, y, mix('#fff4c0', '#f0902a', Math.min(1, d * 1.1 + (r() - 0.5) * 0.08)));
    }
    g.fillStyle = '#2e2e36'; g.fillRect(7 * u, 2 * u, 2 * u, 12 * u);
    g.fillStyle = '#4a4a56'; g.fillRect(0, 0, T, 2 * u); g.fillRect(0, 14 * u, T, 2 * u);
    g.fillStyle = '#6a6a78'; g.fillRect(0, 0, T, u / 2 || 1); g.fillRect(0, 14 * u, T, u / 2 || 1); g.fillRect(7 * u, 2 * u, u / 2 || 1, 12 * u);
  }, true);
  tile('lantern_top', (g, r) => { const u = T / 16; speckle(g, r, '#3a3a44', 0.1); g.fillStyle = '#56565f'; g.fillRect(0, 0, T, u); g.fillRect(0, 0, u, T); g.fillStyle = '#26262e'; g.fillRect(0, T - u, T, u); g.fillRect(T - u, 0, u, T); }, true);
  tile('lantern_chain', g => { const u = T / 16; g.fillStyle = '#3a3a44'; g.fillRect(0, 0, T, T); for (let y = 0; y < T; y += 4 * u) { g.fillStyle = '#6a6a76'; g.fillRect(0, y, T, 2 * u); g.fillStyle = '#8a8a96'; g.fillRect(0, y, T, u / 2 || 1); } }, true);
  // flowers
  const tulip = (name: string, petal: string) => tile(name, g => {
    g.fillStyle = '#3a9a34'; g.fillRect(7, 7, 2, 9); g.fillRect(4, 10, 3, 2); g.fillRect(3, 9, 2, 1); g.fillRect(9, 12, 3, 2); g.fillRect(11, 11, 2, 1);
    g.fillStyle = petal; g.fillRect(5, 3, 6, 4); g.fillRect(6, 7, 4, 1); g.fillRect(5, 2, 1, 1); g.fillRect(7, 2, 2, 1); g.fillRect(10, 2, 1, 1);
    g.fillStyle = shade(petal, -0.25); g.fillRect(7, 4, 1, 3); g.fillRect(9, 3, 1, 3);
    g.fillStyle = shade(petal, 0.3); g.fillRect(5, 3, 1, 2);
  });
  tulip('pink_tulip', '#f08ab8');
  tulip('orange_tulip', '#f0802a');
  tile('daisy', g => {
    g.fillStyle = '#3a9a34'; g.fillRect(7, 9, 2, 7); g.fillRect(9, 12, 2, 2);
    g.fillStyle = '#f8f8f4'; g.fillRect(6, 3, 4, 1); g.fillRect(6, 8, 4, 1); g.fillRect(4, 5, 1, 2); g.fillRect(11, 5, 1, 2);
    g.fillRect(5, 4, 1, 1); g.fillRect(10, 4, 1, 1); g.fillRect(5, 7, 1, 1); g.fillRect(10, 7, 1, 1);
    g.fillStyle = '#d8d8e0'; g.fillRect(5, 6, 1, 1); g.fillRect(9, 8, 1, 1);
    g.fillStyle = '#f8c830'; g.fillRect(6, 4, 4, 4); g.fillStyle = '#d89a20'; g.fillRect(8, 6, 2, 2);
  });
  tile('sunflower_bottom', (g, r) => {
    g.fillStyle = '#4a9a2e'; g.fillRect(7, 0, 2, 16);
    g.fillStyle = '#3a8a2a'; g.fillRect(2, 5, 5, 2); g.fillRect(3, 4, 3, 1); g.fillRect(9, 9, 5, 2); g.fillRect(10, 8, 3, 1); g.fillRect(3, 12, 4, 2);
    g.fillStyle = '#5ab03a'; g.fillRect(3, 5, 2, 1); g.fillRect(10, 9, 2, 1); void r;
  });
  tile('sunflower_top', (g, r) => {
    g.fillStyle = '#4a9a2e'; g.fillRect(7, 11, 2, 5);
    g.fillStyle = '#f8c820';
    for (let a = 0; a < 12; a++) { const t = (a / 12) * Math.PI * 2; px(g, Math.round(7.5 + Math.cos(t) * 5.5), Math.round(6 + Math.sin(t) * 5.5), a % 2 ? '#f8c820' : '#f0a818'); px(g, Math.round(7.5 + Math.cos(t) * 4.5), Math.round(6 + Math.sin(t) * 4.5), '#f8d840'); }
    for (let y = 2; y < 11; y++) for (let x = 3; x < 13; x++) { const d = Math.hypot(x - 7.5, y - 6); if (d < 3.6) px(g, x, y, d < 2.4 ? shade('#5a3a1a', (r() - 0.5) * 0.3) : '#7a4a20'); }
  });
  // planter: a terracotta pot with a dark soil top
  tile('planter_side', (g, r) => {
    const u = T / 16;
    speckle(g, r, '#b8643a', 0.05);
    g.fillStyle = '#d07a4a'; g.fillRect(0, 0, T, 2 * u); g.fillStyle = '#e09060'; g.fillRect(0, 0, T, u / 2 || 1);
    g.fillStyle = '#8a4426'; g.fillRect(0, 2 * u, T, u); g.fillRect(0, T - u, T, u);
  }, true);
  tile('planter_top', (g, r) => { const u = T / 16; speckle(g, r, '#4a2e1a', 0.15); g.fillStyle = '#b8643a'; g.fillRect(0, 0, T, u); g.fillRect(0, T - u, T, u); g.fillRect(0, 0, u, T); g.fillRect(T - u, 0, u, T); }, true);
  // decorative stones: soft layered rock, and a polished, cut version of each
  const rock = (name: string, base: RGB, vein: RGB, veins: number) => hdtile(name, r => {
    const im = newImg(), lo = fbm(r, [[2, 0.5, 4], [4, 0.3], [8, 0.2]]), fine = fbm(r, [[16, 0.5], [T, 0.5]]);
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const k = y * T + x;
      setp(im, x, y, tone(lerpc(base, vein, clamp01(lo[k] * veins)), lo[k] * 0.06 + fine[k] * 0.05 + (r() - 0.5) * 0.05));
    }
    wander(im, r, r() * T, r() * T, Math.round(3 * T / 16), r() - 0.5, 1, null, -0.18, 0.06);
    for (let i = 0; i < 6 * T / 16; i++) tweak(im, Math.floor(r() * T), Math.floor(r() * T), r() > 0.5 ? 0.08 : -0.1);
    return im;
  });
  const polished = (name: string, from: string) => hdtile(name, r => {
    const src = imgs.get(from)!, im = newImg();
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      // smoothed: the average of a few neighbours, so the grain is soft
      const a = getp(src, x, y), b = getp(src, x + 1, y), c = getp(src, x, y + 1);
      setp(im, x, y, tone([(a[0] * 2 + b[0] + c[0]) / 4, (a[1] * 2 + b[1] + c[1]) / 4, (a[2] * 2 + b[2] + c[2]) / 4], 0.07));
    }
    // a bevelled border: lit top-left, shaded bottom-right
    const u = T / 16, h = T / 2;
    bevel(im, u, 0.22, -0.3);
    // cut into four tiles with fine seams
    for (let i = u; i < T - u; i++) { tweak(im, i, h - 1, -0.16); tweak(im, h - 1, i, -0.16); tweak(im, i, h, 0.1); tweak(im, h, i, 0.08); }
    void r;
    return im;
  });
  rock('rosestone', [184, 128, 118], [214, 168, 150], 1.4);
  rock('ashstone', [92, 94, 100], [128, 130, 136], 1.2);
  rock('chalkstone', [222, 218, 204], [196, 192, 178], 1.2);
  polished('polished_rosestone', 'rosestone');
  polished('polished_ashstone', 'ashstone');
  polished('polished_chalkstone', 'chalkstone');
  // cracked and mossy stone bricks start from the stone bricks tile (whatever it looks like now)
  tile('cracked_stone_bricks', (g, r) => {
    const u = T / 16;
    g.drawImage(tileCanvases.get('stone_bricks')!, 0, 0);
    // each crack follows its path in old pixels, filled in between and a little ragged on bigger tiles
    const line = (pts: number[][]) => {
      for (let i = 0; i < pts.length; i++) {
        const [x0, y0] = pts[i], [x1, y1] = pts[Math.min(pts.length - 1, i + 1)];
        for (let s = 0; s < u; s++) {
          const x = Math.round((x0 + (x1 - x0) * s / u) * u + (u > 1 ? (r() - 0.5) : 0)), y = Math.round((y0 + (y1 - y0) * s / u) * u);
          px(g, x, y, 'rgba(30,30,36,0.8)'); if (u > 1 && i < pts.length / 2) px(g, x + 1, y, 'rgba(30,30,36,0.45)');
          if (r() > 0.4) px(g, x + 1, y + 1, 'rgba(255,255,255,0.12)');
        }
      }
    };
    line([[2, 1], [3, 2], [3, 3], [4, 4], [5, 4], [5, 5], [6, 6]]);
    line([[12, 9], [11, 10], [11, 11], [10, 12], [10, 13], [9, 14]]);
    line([[9, 2], [10, 3], [12, 3], [13, 4]]);
    line([[1, 10], [2, 11], [3, 12], [4, 12]]);
  }, true);
  tile('mossy_stone_bricks', (g, r) => {
    const u = T / 16;
    g.drawImage(tileCanvases.get('stone_bricks')!, 0, 0);
    const moss = ['#4a7a2a', '#5a8a30', '#3a6a24', '#6a9a3a', '#7aa844'];
    // moss grows down from the top and gathers in the mortar lines, in soft clumps
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const Y = y / u, p = (Y < 3 ? 0.75 - Y * 0.18 : 0) + (Math.floor(Y) === 7 || Math.floor(Y) === 15 ? 0.45 : 0) + (r() < 0.06 ? 0.5 : 0);
      if (r() < p) px(g, x, y, moss[Math.min(moss.length - 1, Math.floor(r() * 4) + (Y < 1.5 && r() < 0.4 ? 1 : 0))]);
    }
  }, true);
}

/** Hotbar pictures for the new shapes: little 3D boxes, or the flat tile. Returns false for other shapes. */
function drawShapeIcon(g: P, id: number, meta = 0): boolean {
  const d = block(id), f = VARIES[id] ? metaTiles(id, meta) : faceTiles(id), s = ICON / 2, T = R;
  // screen point of a spot in the block's 0..1 space (the same view as the cube icons)
  const P3 = (x: number, y: number, z: number): [number, number] => [s + s * (x - z), 1 + (s / 2) * (x + z) + s * (1 - y)];
  const face = (tileName: string, o: [number, number], u: [number, number], v: [number, number], dark: number, sx = 0, sy = 0, sw = T, sh = T) => {
    g.save(); g.setTransform(u[0] / sw, u[1] / sw, v[0] / sh, v[1] / sh, o[0], o[1]);
    g.drawImage(tileCanvases.get(tileName)!, sx, sy, sw, sh, 0, 0, sw, sh);
    if (dark) { g.fillStyle = `rgba(0,0,0,${dark})`; g.fillRect(0, 0, sw, sh); }
    g.restore();
  };
  const sub = (a: [number, number], b: [number, number]): [number, number] => [b[0] - a[0], b[1] - a[1]];
  const isoBox = (bx: number[], top: string, front: string, right: string, full = false) => {
    const [x0, y0, z0, x1, y1, z1] = bx;
    // full: each face shows its whole tile instead of the part of the tile it covers in the world
    const reg = (a: number, b: number, c: number, e: number): [number, number, number, number] => (full ? [0, 0, T, T] : [a * T, b * T, c * T, e * T]);
    // top (y1): u along +x, v along +z
    const tO = P3(x0, y1, z0);
    face(top, tO, sub(tO, P3(x1, y1, z0)), sub(tO, P3(x0, y1, z1)), 0, ...reg(x0, z0, x1 - x0, z1 - z0));
    // front (+z): u along +x, v down
    const fO = P3(x0, y1, z1);
    face(front, fO, sub(fO, P3(x1, y1, z1)), sub(fO, P3(x0, y0, z1)), 0.18, ...reg(x0, 1 - y1, x1 - x0, y1 - y0));
    // right (+x): u along -z, v down
    const rO = P3(x1, y1, z1);
    face(right, rO, sub(rO, P3(x1, y1, z0)), sub(rO, P3(x1, y0, z1)), 0.35, ...reg(1 - z1, 1 - y1, z1 - z0, y1 - y0));
  };
  const b16 = (v: number[]) => v.map(n => n / 16);
  const W = 'furn_oak';
  if (id === B.cupboard || id === B.fridge) {
    // two blocks tall: a slim tall box with both halves' doors
    const hi = f[4].replace('_low', '_high');
    isoBox([0.2, 0, 0.2, 0.8, 0.5, 0.8], f[2], f[4], f[0], true);
    isoBox([0.2, 0.5, 0.2, 0.8, 1, 0.8], f[2], hi, f[0], true);
    return true;
  }
  switch (d.shape) {
    case 'steps':
      isoBox([0, 0, 0, 1, 0.5, 1], f[2], f[4], f[0]);
      isoBox([0, 0.5, 0, 1, 1, 0.5], f[2], f[4], f[0]);
      return true;
    case 'hatch': isoBox([0, 0.35, 0, 1, 0.6, 1], 'hatch', 'hatch', 'hatch'); return true;
    case 'lantern': isoBox([0.22, 0, 0.22, 0.78, 0.8, 0.78], 'lantern_top', 'lantern', 'lantern'); return true;
    case 'pot': {
      isoBox([0.18, 0, 0.18, 0.82, 0.55, 0.82], 'planter_top', 'planter_side', 'planter_side');
      return true;
    }
    case 'ladder': case 'pane': case 'rail': g.drawImage(tileCanvases.get(f[0])!, 0, 0, ICON, ICON); return true;
    // home furniture: the same boxes as in the world (mesher.ts furniture), far ones first
    case 'table':
      for (const [lx, lz] of [[1, 1], [13, 1], [1, 13], [13, 13]]) isoBox(b16([lx, 0, lz, lx + 2, 13, lz + 2]), W, W, W);
      isoBox(b16([0, 13, 0, 16, 16, 16]), f[2], W, W);
      return true;
    case 'chair':
      isoBox(b16([2, 0, 2, 4, 16, 4]), W, W, W); isoBox(b16([4, 10, 2.5, 12, 15, 3.5]), W, W, W); isoBox(b16([12, 0, 2, 14, 16, 4]), W, W, W);
      isoBox(b16([2, 0, 12, 4, 7, 14]), W, W, W); isoBox(b16([12, 0, 12, 14, 7, 14]), W, W, W);
      isoBox(b16([2, 7, 2, 14, 9, 14]), f[2], W, W);
      return true;
    case 'couch':
      isoBox(b16([0, 0, 0, 16, 13, 4]), f[0], f[0], f[0]); isoBox(b16([0, 0, 4, 3, 10, 16]), f[0], f[0], f[0]);
      isoBox(b16([3, 0, 4, 13, 7, 16]), f[0], f[0], f[0]); isoBox(b16([13, 0, 4, 16, 10, 16]), f[0], f[0], f[0]);
      return true;
    case 'nightstand':
      isoBox(b16([1, 0, 1, 15, 10, 15]), f[2], f[4], f[0]);
      isoBox(b16([7, 10, 7, 9, 12, 9]), 'lamp_brass', 'lamp_brass', 'lamp_brass');
      isoBox(b16([5, 12, 5, 11, 16, 11]), 'lampshade_top', 'lampshade', 'lampshade');
      return true;
    case 'desk':
      isoBox(b16([13, 0, 1, 15, 13, 3]), W, W, W); isoBox(b16([1, 0, 1, 6, 13, 15]), W, f[4], W); isoBox(b16([13, 0, 13, 15, 13, 15]), W, W, W);
      isoBox(b16([0, 13, 0, 16, 16, 16]), f[2], W, W);
      isoBox(b16([8, 3, 5, 13, 4.5, 11]).map((v, k) => (k === 1 || k === 4 ? v + 13 / 16 : v)), 'book_cover', 'book_pages', 'book_pages', true);
      return true;
    case 'curtain': g.drawImage(tileCanvases.get(f[0])!, 0, 0, ICON, ICON); return true;
    case 'tall': g.drawImage(tileCanvases.get(f[2])!, 0, 0, ICON, ICON); return true;
    case 'cake': isoBox([1 / 16, 0, 1 / 16, 15 / 16, 0.5, 15 / 16], 'cake_top', 'cake_side', 'cake_side'); return true;
  }
  return false;
}

// ---------------------------------------------------------------- lookups
export function tileIndex(name: string) {
  const i = tiles.get(name);
  if (i === undefined) { console.warn('missing tile', name); return 0; }
  return i;
}
/** UV rect of a tile in the atlas (v counts from the bottom, as WebGL wants). */
export function tileUV(name: string): [number, number, number, number] {
  const i = tileIndex(name), e = 0.0005;
  const u0 = (i % COLS) / COLS, v1 = 1 - Math.floor(i / COLS) / COLS;
  return [u0 + e, v1 - 1 / COLS + e, u0 + 1 / COLS - e, v1 - e];
}
/** Texture names for the six faces of a block: [+x, -x, +y, -y, +z(front), -z]. */
export function faceTiles(id: number): string[] {
  const t = block(id).tex;
  if (typeof t === 'string') return [t, t, t, t, t, t];
  return [t.s, t.s, t.t, t.b ?? t.t, t.f ?? t.s, t.s];
}
/** Blocks whose tiles depend on their meta: coloured couches, curtains, paint and wallpaper, and the top
 *  halves of the cupboard and refrigerator. */
export const VARIES = new Uint8Array(256);
for (const id of [B.couch, B.curtain, B.painted_wall, B.wallpaper, B.cupboard, B.fridge]) VARIES[id] = 1;
export function metaTiles(id: number, meta: number): string[] {
  const all = (t: string) => [t, t, t, t, t, t];
  const c = (i: number) => WOOL_COLORS[i] ?? 'white';
  if (id === B.couch) return all(`couch_${c((meta >> 2) & 15)}`);
  if (id === B.curtain) return all(`curtain_${c(meta >> 4)}`);
  if (id === B.painted_wall) return all(`paint_${c(meta & 15)}`);
  if (id === B.wallpaper) return all(`wp_${Math.min(WALLPAPER.length - 1, meta >> 4)}_${c(meta & 15)}`);
  const f = faceTiles(id);
  if ((id === B.cupboard || id === B.fridge) && meta & 8) f[4] = f[4].replace('_low', '_high');
  return f;
}

// ---------------------------------------------------------------- the other worlds (portals, Glimmer Realm, Underglow)
// Their own tiles, built only from the pixel helpers above so they don't depend on other tiles' looks.
/** Stone-like base: soft blotches, faint layers and grain in one colour family. */
function rzStone(r: () => number, base: RGB, lit: RGB, dark: RGB, layers = 0.05): Img {
  const u = T / 16, im = newImg(), lo = fbm(r, [[4, 0.6], [8, 0.4]]), hue = vnoise(r, 2), strata = vnoise(r, 2, 8), fine = fbm(r, [[16, 0.5], [T, 0.5]]), relief = fbm(r, [[4, 0.5], [8, 0.5]]);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x, h = hue[k];
    const c = h > 0 ? lerpc(base, lit, h * 0.55) : lerpc(base, dark, -h * 0.55);
    setp(im, x, y, tone(c, lo[k] * 0.06 + strata[k] * layers + fine[k] * 0.05 + (r() - 0.5) * 0.04 + slopeLight(relief, x, y) * 0.08 * u));
  }
  for (let i = 0; i < 10 * u * u; i++) tweak(im, Math.floor(r() * T), Math.floor(r() * T), r() > 0.5 ? 0.1 : -0.12);
  return im;
}
/** Faceted nodules of a mineral set into a stone image (like the ores above, on any stone). */
function rzOre(r: () => number, base: Img, c: RGB, glint: boolean): Img {
  const u = T / 16, im = Float32Array.from(base), mask = new Uint8Array(T * T);
  for (let i = 0; i < 5; i++) {
    const x = i < 4 ? ((i % 2) * 8 + Math.floor(r() * 6)) * u : Math.floor(r() * T), y = i < 4 ? ((i >> 1) * 8 + Math.floor(r() * 6)) * u : Math.floor(r() * T);
    for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1], [2, 1]]) if (r() > 0.2 || (a === 0 && b === 0)) {
      // each old pixel a rounded lump of u x u (the corners nibbled on bigger tiles)
      for (let q = 0; q < u * u; q++) { const qx = q % u, qy = Math.floor(q / u); if (u > 1 && (qx === 0 || qx === u - 1) && (qy === 0 || qy === u - 1) && r() < 0.5) continue; mask[wrap(y + b * u + qy) * T + wrap(x + a * u + qx)] = 1; }
    }
  }
  const m = (x: number, y: number) => mask[wrap(y) * T + wrap(x)] === 1;
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    if (m(x, y)) {
      let kk = (r() - 0.5) * 0.08;
      if (!m(x, y - 1) && !m(x - 1, y)) kk += 0.4; else if (!m(x, y - 1) || !m(x - 1, y)) kk += 0.1;
      if (!m(x, y + 1) && !m(x + 1, y)) kk -= 0.24; else if (!m(x, y + 1) || !m(x + 1, y)) kk -= 0.08;
      setp(im, x, y, tone(c, kk));
    } else if (m(x - 1, y - 1) || m(x, y - 1) || m(x - 1, y)) tweak(im, x, y, -0.22);
  }
  if (glint) for (let i = 0; i < 4 * u * u; i++) { const x = Math.floor(r() * T), y = Math.floor(r() * T); if (m(x, y)) setp(im, x, y, tone(c, 0.75)); }
  return im;
}
/** Cut-stone bricks in two staggered rows per half, lit top edges and dark mortar. */
function rzBricks(r: () => number, stone: RGB, mortar: RGB): Img {
  const u = T / 16, im = newImg(), fine = fbm(r, [[16, 0.5], [T, 0.5]]), lo = vnoise(r, 4);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x, X = x / u, Y = Math.floor(y / u), row = Y >> 2, off = row % 2 ? 4 : 0, bx = Math.floor(X + off) % 8;
    if (Y % 4 === 3 || bx === 7) { setp(im, x, y, tone(mortar, fine[k] * 0.05 + (y % u === 0 && Y % 4 === 3 ? -0.12 : 0))); continue; }
    let kk = lo[k] * 0.05 + fine[k] * 0.06 + (((Math.floor(X) + off) >> 3) + row) % 3 * 0.025;
    if (Y % 4 === 0) kk += y % u === 0 ? 0.12 : 0.05; else if (Y % 4 === 2) kk -= y % u === u - 1 ? 0.08 : 0.03;
    if (bx === 0) kk += 0.05; else if (bx === 6) kk -= 0.06;
    setp(im, x, y, tone(stone, kk));
  }
  return im;
}
/** A glowing gem face: diamond facets with bright edges (alpha kept 255; the block glows by light). */
function rzCrystal(r: () => number, base: RGB, hi: RGB): Img {
  const u = T / 16, im = newImg(), v = voronoi(r, 6);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x, f = (v.id[k] * 37 % 7) / 7;
    let c = lerpc(base, hi, f * 0.55);
    const shade = -(v.dx[k] * 0.6 + v.dy[k]) / (5 * u);
    c = tone(c, shade * 0.18 + (r() - 0.5) * 0.03);
    if (v.gap[k] < 0.7 * u) c = tone(hi, v.gap[k] < 0.7 ? 0.45 : 0.25);
    setp(im, x, y, c);
  }
  for (let i = 0; i < 5 * u; i++) setp(im, Math.floor(r() * T), Math.floor(r() * T), [255, 255, 255]);
  return im;
}
/** The shimmering surface of a portal: a soft spiral of two colours with sparkles and a few see-through gaps. */
function rzPortal(r: () => number, a: RGB, b: RGB, spark: RGB): Img {
  const im = newImg(), n = vnoise(r, 4);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x, dx = x - (T - 1) / 2, dy = y - (T - 1) / 2, d = Math.sqrt(dx * dx + dy * dy), ang = Math.atan2(dy, dx);
    const s = Math.sin(ang * 2 + (d * 16 / T) * 0.9 + n[k] * 1.4);
    const c = lerpc(a, b, clamp01(s * 0.5 + 0.5));
    const alpha = s < -0.82 && r() < 0.7 ? 0 : 255; // gaps you can just see through
    setp(im, x, y, tone(c, (r() - 0.5) * 0.1 + (s > 0.85 ? 0.25 : 0)), alpha);
  }
  for (let i = 0; i < 9 * T / 16; i++) { const x = Math.floor(r() * T), y = Math.floor(r() * T); setp(im, x, y, spark); }
  return im;
}
/** A plant card drawn into an empty (see-through) tile. */
function rzCard(paint: (im: Img, r: () => number) => void) { return (r: () => number) => { const im = newImg(); paint(im, r); return im; }; }

// portals
hdtile('glimmer_portal', r => rzPortal(r, [120, 60, 220], [70, 220, 230], [255, 250, 255]));
hdtile('underglow_portal', r => rzPortal(r, [230, 120, 40], [60, 200, 170], [255, 240, 190]));
// the Underglow portal frame: polished slate bricks with glowshroom light in the joints
hdtile('glowcap_bricks', r => {
  const u = T / 16, im = rzBricks(r, [84, 88, 104], [40, 80, 80]);
  for (let i = 0; i < 6 * u; i++) { const x = Math.floor(r() * T), y = (Math.floor(r() * 4) * 4 + 3) * u + Math.floor(r() * u); setp(im, x, y, [120, 240, 220]); setp(im, x + 1, y, [80, 200, 190]); }
  return im;
});
// Glimmer Realm
const PALE: RGB = [206, 200, 222];
hdtile('palestone', r => { const im = rzStone(r, PALE, [226, 220, 236], [176, 172, 200], 0.04); cracks(im, r, 1, 4, -0.16, 0.06); return im; });
const STARMOSS: RGB = [104, 196, 196];
hdtile('starmoss_top', r => {
  const u = T / 16, im = newImg(), lo = fbm(r, [[2, 0.5], [4, 0.5]]), hue = vnoise(r, 4), fine = vnoise(r, T);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x;
    setp(im, x, y, tone(lerpc(STARMOSS, [150, 140, 220], clamp01(hue[k] * 0.6 + 0.3)), lo[k] * 0.08 + fine[k] * 0.07 + (r() - 0.5) * 0.06));
  }
  for (let i = 0; i < 7 * u; i++) { const x = Math.floor(r() * T), y = Math.floor(r() * T); setp(im, x, y, [250, 246, 255]); tweak(im, x + 1, y + 1, -0.15); } // tiny star flowers
  return im;
});
hdtile('starmoss_side', r => {
  const u = T / 16, im = Float32Array.from(imgs.get('palestone')!), top = imgs.get('starmoss_top')!, edge = vnoise(r, 8, 1);
  for (let x = 0; x < T; x++) {
    const d = Math.round((3 + edge[x] * 1.5) * u);
    for (let y = 0; y < d; y++) setp(im, x, y, tone(getp(top, x, y + 4 * u), y >= d - u ? -0.18 : 0));
    for (let s = 0; s < u; s++) tweak(im, x, d + s, -0.25 * (1 - s / u));
  }
  return im;
});
ptile('crystal_cluster', rzCard((im, r) => {
  // three pointed crystals of different heights
  for (const [cx, h, w, c] of [[4, 9, 2, [180, 130, 255]], [8, 14, 3, [110, 230, 240]], [12, 7, 2, [240, 160, 240]]] as [number, number, number, RGB][]) {
    for (let y = 0; y < h; y++) {
      const half = Math.max(0, Math.round(w * Math.min(1, (h - y) / 3)) - 1);
      for (let x = cx - half; x <= cx + half; x++) setp(im, x, 15 - y, tone(c, (x < cx ? 0.25 : x > cx ? -0.15 : 0.05) + (r() - 0.5) * 0.05));
    }
    setp(im, cx, 16 - h, [255, 255, 255]);
  }
}));
const CWOOD: RGB = [150, 140, 196];
hdtile('crystalwood_log', r => {
  const u = T / 16, im = newImg(), lo = vnoise(r, 8, 2), fine = vnoise(r, T, 4);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const k = y * T + x; setp(im, x, y, tone(CWOOD, lo[k] * 0.1 + fine[k] * 0.06)); }
  // shiny streaks of crystal running up the trunk
  for (let i = 0; i < 4; i++) { const x = Math.floor((i * T) / 4 + r() * 3 * u); for (let y = 0; y < T; y++) if (r() > 0.15) { setp(im, x, y, tone([170, 236, 246], (r() - 0.5) * 0.1 + 0.1)); if (u > 1) setp(im, x + 1, y, tone([150, 214, 236], (r() - 0.5) * 0.1)); tweak(im, x + u, y, -0.18); } }
  return im;
});
hdtile('crystalwood_log_top', r => {
  const u = T / 16, h = (T - 1) / 2, im = newImg(), n = vnoise(r, 4);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x, cheb = Math.max(Math.abs(x - h), Math.abs(y - h)) / u, d = Math.hypot(x - h, y - h) / u + n[k] * 0.4;
    if (cheb > 6.5) { setp(im, x, y, tone(CWOOD, n[k] * 0.1 - 0.1 + (r() - 0.5) * 0.06)); continue; }
    setp(im, x, y, tone(lerpc([210, 236, 250], [176, 160, 226], clamp01(d / 6.5)), (d % 1.6 < 0.5 ? -0.12 : 0.03)));
  }
  return im;
});
hdtile('crystalwood_planks', r => {
  const u = T / 16, bh = 4 * u, im = newImg(), fine = vnoise(r, T);
  for (let p = 0; p < 4; p++) {
    const grain = vnoise(r, 2, T), pt = (r() - 0.5) * 0.1, seam = (p % 2 ? 4 : 12) * u;
    for (let y = p * bh; y < (p + 1) * bh; y++) for (let x = 0; x < T; x++) {
      const k = y * T + x, row = y % bh;
      let kk = pt + grain[k] * 0.08 + fine[k] * 0.03;
      if (row >= bh - u) kk = -0.3; else if (row === 0) kk += 0.08; else if (row === bh - u - 1) kk -= 0.05;
      if (x >= seam && x < seam + u && row < bh - u) kk = -0.25;
      setp(im, x, y, tone([186, 176, 224], kk));
    }
  }
  return im;
});
hdtile('crystal_leaves', r => {
  const u = T / 16, im = newImg();
  for (let i = 0; i < 24 * u * 1.6; i++) {
    const cx = r() * T, cy = r() * T, rad = (1.6 + r() * 1.2) * (u > 1 ? 1.3 : 1), col: RGB = r() < 0.5 ? [150, 120, 240] : [110, 220, 236];
    for (let y = Math.floor(cy - rad); y <= Math.ceil(cy + rad); y++) for (let x = Math.floor(cx - rad); x <= Math.ceil(cx + rad); x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy, d = Math.sqrt(dx * dx + dy * dy);
      if (d > rad) continue;
      let kk = -(dx * 0.5 + dy * 0.8) / rad * 0.2 + (r() - 0.5) * 0.15;
      if (d > rad - 1) kk += dx + dy < 0 ? 0.22 : -0.2;
      setp(im, x, y, tone(col, kk));
    }
  }
  for (let i = 0; i < 6 * u; i++) setp(im, Math.floor(r() * T), Math.floor(r() * T), [255, 255, 255]);
  return im;
});
hdtile('starlite_ore', r => rzOre(r, imgs.get('palestone')!, [236, 150, 255], true));
hdtile('starlite_block', r => rzCrystal(r, [214, 130, 250], [255, 214, 255]));
hdtile('glimmer_crystal', r => rzCrystal(r, [96, 200, 236], [196, 246, 255]));
// Underglow
const DUSK: RGB = [92, 78, 88];
hdtile('duskstone', r => { const im = rzStone(r, DUSK, [110, 92, 96], [72, 64, 80], 0.07); cracks(im, r, 2, 4, -0.3, 0.08); return im; });
const MOSS: RGB = [70, 170, 130];
hdtile('glowmoss_top', r => {
  const u = T / 16, im = newImg(), lo = fbm(r, [[4, 0.6], [8, 0.4]]), fine = vnoise(r, T);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const k = y * T + x; setp(im, x, y, tone(MOSS, lo[k] * 0.12 + slopeLight(lo, x, y) * 0.5 * u + fine[k] * 0.08 + (r() - 0.5) * 0.05)); }
  for (let i = 0; i < 10 * u; i++) { const x = Math.floor(r() * T), y = Math.floor(r() * T); setp(im, x, y, [190, 255, 220]); } // glowing specks
  return im;
});
hdtile('glowmoss_side', r => {
  const u = T / 16, im = Float32Array.from(imgs.get('duskstone')!), top = imgs.get('glowmoss_top')!, edge = vnoise(r, 8, 1), drip = vnoise(r, T, 1);
  for (let x = 0; x < T; x++) {
    let d = Math.round((3 + edge[x] * 1.5) * u);
    if (drip[x] > 0.6) d += Math.round((2 + (drip[x] - 0.6) * 5) * u); // moss hanging down the side
    for (let y = 0; y < d; y++) setp(im, x, y, tone(getp(top, x, y + 3 * u), y >= d - u ? -0.2 : 0));
    for (let s = 0; s < u; s++) tweak(im, x, d + s, -0.25 * (1 - s / u));
  }
  return im;
});
hdtile('shroom_stem', r => {
  const u = T / 16, im = newImg(), fine = vnoise(r, T, 4);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x, fx = (x % (4 * u)) / (4 * u);
    setp(im, x, y, tone([226, 214, 190], fine[k] * 0.06 + (fx < 1 / (4 * u) + 0.01 ? -0.08 : Math.sin(fx * Math.PI) * 0.04) + (r() - 0.5) * 0.03));
  }
  return im;
});
hdtile('shroom_stem_top', r => {
  const u = T / 16, im = newImg();
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const d = Math.hypot(x - (T - 1) / 2, y - (T - 1) / 2) / u;
    setp(im, x, y, tone(d > 6.5 ? [204, 190, 166] : [238, 228, 206], (d % 2 < 0.6 ? -0.05 : 0) + (r() - 0.5) * 0.04));
  }
  return im;
});
function rzCap(r: () => number, c: RGB, spot: RGB): Img {
  const u = T / 16, im = newImg(), lo = fbm(r, [[2, 0.5], [4, 0.5]]), fine = vnoise(r, T);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const k = y * T + x; setp(im, x, y, tone(c, lo[k] * 0.1 + fine[k] * 0.05 + (r() - 0.5) * 0.03)); }
  for (let i = 0; i < 5; i++) {
    const cx = r() * T, cy = r() * T, rad = (1.2 + r() * 1.1) * u;
    for (let y = Math.floor(cy - rad); y <= cy + rad; y++) for (let x = Math.floor(cx - rad); x <= cx + rad; x++) { const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy); if (d < rad) setp(im, x, y, tone(spot, (r() - 0.5) * 0.04 - (x + y - cx - cy) / rad * 0.06 - (d > rad - 1 ? 0.08 : 0))); }
  }
  return im;
}
hdtile('teal_cap', r => rzCap(r, [40, 190, 186], [200, 255, 240]));
hdtile('amber_cap', r => rzCap(r, [236, 140, 40], [255, 232, 160]));
ptile('glow_vine', rzCard((im, r) => {
  for (const x0 of [4, 8, 11]) {
    let x = x0;
    for (let y = 0; y < 15; y++) { setp(im, x, y, tone([70, 170, 120], (r() - 0.5) * 0.15)); if (r() < 0.25) x += r() < 0.5 ? -1 : 1; if (y % 4 === 3) setp(im, x + 1, y, [200, 255, 210]); }
    setp(im, x, 15, [230, 255, 200]);
  }
}));
hdtile('emberite_ore', r => rzOre(r, imgs.get('duskstone')!, [255, 130, 50], true));
hdtile('emberite_block', r => rzCrystal(r, [232, 104, 34], [255, 210, 120]));
hdtile('duskstone_bricks', r => rzBricks(r, [104, 88, 98], [50, 42, 50]));

// ---------------------------------------------------------------- new biomes: mesa, swamp, jungle, savanna, cherry grove
hdtile('red_sand', r => sandImg(r, [196, 110, 56], [178, 96, 48]));
/** Fired clay: smooth and matte, with faint soft blotches and a few tiny grains. */
function terracottaImg(r: () => number, c: RGB): Img {
  const u = T / 16, im = newImg(), lo = fbm(r, [[2, 0.5], [4, 0.35], [8, 0.15]]), fine = fbm(r, [[16, 0.5], [T, 0.5]]), smear = vnoise(r, 8);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x;
    setp(im, x, y, toneH(c, lo[k] * 0.05 + fine[k] * 0.03 + slopeLight(smear, x, y) * 0.012 * u + (r() - 0.5) * 0.02, WARM_SH));
  }
  for (let i = 0; i < 7 * u * u; i++) { const x = Math.floor(r() * T), y = Math.floor(r() * T); tweak(im, x, y, r() > 0.5 ? 0.07 : -0.09); }
  return im;
}
const CLAY: Record<string, { c: RGB; base: RGB; ink: RGB; acc: RGB }> = {
  plain: { c: [160, 96, 66], base: [238, 218, 178], ink: [176, 84, 46], acc: [234, 172, 44] },
  red: { c: [146, 62, 48], base: [158, 40, 42], ink: [248, 230, 204], acc: [242, 186, 52] },
  orange: { c: [166, 88, 40], base: [228, 128, 44], ink: [30, 92, 112], acc: [250, 236, 200] },
  yellow: { c: [188, 136, 40], base: [240, 202, 66], ink: [42, 58, 124], acc: [252, 250, 240] },
  white: { c: [212, 180, 162], base: [242, 238, 228], ink: [40, 82, 172], acc: [124, 164, 222] },
  brown: { c: [82, 54, 38], base: [112, 68, 44], ink: [64, 176, 164], acc: [240, 214, 164] },
  light_gray: { c: [138, 110, 100], base: [180, 184, 190], ink: [58, 128, 70], acc: [224, 102, 80] },
  pink: { c: [166, 82, 82], base: [238, 152, 172], ink: [140, 40, 92], acc: [252, 244, 248] },
};
for (const [k, v] of Object.entries(CLAY)) hdtile(k === 'plain' ? 'terracotta' : `terracotta_${k}`, r => terracottaImg(r, v.c));
/** Glazed tile motifs: 0 glaze, 1 ink, 2 accent. Coordinates are pixel centres (0..16); each has a quarter
 *  ring in one corner so four tiles turned the right ways make a big ring round their shared corner. */
const ring = (x: number, y: number, cx: number, cy: number, a: number, b: number) => { const d = Math.hypot(x - cx, y - cy); return d >= a && d < b; };
const MOTIF: Record<string, (x: number, y: number) => number> = {
  // a little sun with eight rays
  plain: (x, y) => {
    const dx = x - 7, dy = y - 7, d = Math.hypot(dx, dy), th = Math.atan2(dy, dx);
    if (d < 2.1) return 2;
    if (d >= 2.6 && d < 3.4) return 1;
    if (d >= 3.8 && d < 6 && Math.abs(Math.cos(4 * th)) > 0.62 + (d - 3.8) * 0.12) return 1;
    if (ring(x, y, 16, 16, 3.4, 4.6)) return 2;
    if (ring(x, y, 16, 16, 0, 1.6)) return 1;
    return 0;
  },
  // a four-petal rosette with small leaves between the petals
  red: (x, y) => {
    const dx = x - 7.5, dy = y - 7.5, d = Math.hypot(dx, dy), th = Math.atan2(dy, dx);
    if (d < 1.5) return 2;
    const petal = 1.4 + 4.2 * Math.pow(Math.abs(Math.cos(2 * th)), 1.6), leaf = 1.2 + 4.4 * Math.pow(Math.abs(Math.sin(2 * th)), 6);
    if (d < petal) return 1;
    if (d < leaf && d > 3) return 2;
    if (ring(x, y, 16, 16, 2.8, 3.8) || ring(x, y, 0, 0, 0, 1.3)) return 1;
    return 0;
  },
  // rolling waves with a rising sun in the corner
  orange: (x, y) => {
    if (ring(x, y, 0, 0, 0, 3.4)) return 2;
    if (ring(x, y, 0, 0, 3.9, 4.6)) return 1;
    for (const y0 of [6, 12]) {
      const w = y0 + 1.7 * Math.sin((x / 8) * Math.PI * 2 + (y0 === 12 ? Math.PI : 0));
      if (y >= w && y < w + 1.3) return 1;
      if (y >= w - 1 && y < w && x % 8 > 2 && x % 8 < 5) return 2;
    }
    return 0;
  },
  // an eight-point star with dots that meet the next tile's
  yellow: (x, y) => {
    const dx = x - 8, dy = y - 8, d = Math.hypot(dx, dy), th = Math.atan2(dy, dx);
    if (d < 1.6) return 2;
    if (d < 2.2 + 4.2 * Math.pow(Math.abs(Math.cos(4 * th)), 5)) return 1;
    if (ring(x, y, 8, 0, 0, 1.5) || ring(x, y, 0, 8, 0, 1.5) || ring(x, y, 16, 8, 0, 1.5) || ring(x, y, 8, 16, 0, 1.5)) return 2;
    if (ring(x, y, 16, 16, 3.2, 4.2)) return 1;
    return 0;
  },
  // a blue spiral, like a painted shell
  white: (x, y) => {
    const dx = x - 7.5, dy = y - 7.5, d = Math.hypot(dx, dy);
    const th = (Math.atan2(dy, dx) + Math.PI * 2) % (Math.PI * 2);
    const turn = (d - th * 0.62 + 50) % (Math.PI * 2 * 0.62);
    if (d < 6.3 && turn < 1.2) return 1;
    if (d < 6.3 && turn < 1.7) return 2;
    if (ring(x, y, 16, 16, 2.5, 3.5) || ring(x, y, 0, 16, 0, 1.4) || ring(x, y, 16, 0, 0, 1.4)) return 2;
    return 0;
  },
  // a diamond inside a diamond; the corners join into more diamonds
  brown: (x, y) => {
    const m = Math.abs(x - 8) + Math.abs(y - 8);
    if (m < 2.4) return 2;
    if (m >= 4 && m < 5.4) return 1;
    const c = Math.min(x + y, 16 - x + y, x + 16 - y, 32 - x - y);
    if (c < 2.6) return 2;
    if (c >= 3.6 && c < 4.6) return 1;
    return 0;
  },
  // a leafy vine running corner to corner, with berries
  light_gray: (x, y) => {
    const u = (x + (16 - y)) / 2, v = (x - (16 - y)) / Math.SQRT2; // along and across the diagonal
    const wave = 1.5 * Math.sin((u / 16) * Math.PI * 2);
    if (Math.abs(v - wave) < 0.75) return 1;
    for (const [lu, side] of [[3, 1], [7, -1], [11, 1], [15, -1]] as [number, number][]) {
      const cu = lu, cv = 1.5 * Math.sin((lu / 16) * Math.PI * 2) + side * 2.2;
      const a = (u - cu) / 1.9, b = (v - cv) / 1.05;
      if (a * a + b * b < 1) return 1;
    }
    if (ring(x, y, 3.5, 3.5, 0, 1.2) || ring(x, y, 12.5, 12.5, 0, 1.2)) return 2;
    return 0;
  },
  // a scallop fan with ribs
  pink: (x, y) => {
    const dx = x - 8, dy = y - 14, d = Math.hypot(dx, dy), th = Math.atan2(dy, dx);
    if (dy < 0.5 && d < 8.2) {
      const edge = 7.2 + 0.7 * Math.cos(th * 9);
      if (d > edge) return 0;
      if (d > edge - 1.1) return 1;
      if (Math.abs(Math.sin(th * 4.5)) < 0.22 && d > 1.6) return 1;
      return d < 1.6 ? 1 : 2;
    }
    if (ring(x, y, 0, 0, 2.5, 3.5)) return 1;
    return 0;
  },
};
for (const [k, v] of Object.entries(CLAY)) hdtile(`glazed_${k}`, r => {
  const u = T / 16, q = 1 / u, im = newImg(), lo = fbm(r, [[2, 0.6], [4, 0.4]]), crackle = voronoi(r, Math.round(10 * u)), f = MOTIF[k];
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    // three samples per pixel (in the motif's 0..16 space) so the curves come out smooth
    const a = f((x + 0.3) * q, (y + 0.3) * q), b = f((x + 0.7) * q, (y + 0.7) * q), c0 = f((x + 0.5) * q, (y + 0.5) * q);
    const code = a === b ? a : c0;
    const col = code === 1 ? v.ink : code === 2 ? v.acc : v.base;
    let kk = lo[y * T + x] * 0.04 + (r() - 0.5) * 0.02;
    if (code === 0 && (a !== c0 || b !== c0)) kk -= 0.1; // a soft line where the glaze meets the paint
    if (u > 1 && crackle.gap[y * T + x] < 0.35) kk -= 0.05; // fine crackle in the glaze
    // glossy: a soft sheen across the upper left, the rim a touch darker where the glaze pooled
    kk += 0.16 * Math.exp(-(((x + y) * q - 8) ** 2) / 6);
    if (x < u || y < u) kk += 0.05;
    if (x >= T - u || y >= T - u) kk -= 0.1;
    setp(im, x, y, toneH(col, kk, WARM_SH, [255, 252, 244]));
  }
  for (const [gx, gy] of [[3, 2], [4, 2], [2, 3]]) for (let s = 0; s < u; s++) tweak(im, gx * u + s, gy * u, 0.45);
  return im;
});
hdtile('mud', r => {
  const u = T / 16, im = newImg(), lo = fbm(r, [[2, 0.5], [4, 0.3], [8, 0.2]]), wet = vnoise(r, 4), fine = vnoise(r, T);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x;
    let c = lerpc([74, 56, 44], [92, 70, 52], clamp01(lo[k] * 0.6 + 0.5));
    if (wet[k] > 0.45) c = lerpc(c, [70, 66, 62], 0.5); // shiny wet patches
    setp(im, x, y, toneH(c, lo[k] * 0.06 + slopeLight(lo, x, y) * 0.15 * u + fine[k] * 0.05 + (r() - 0.5) * 0.03 + (wet[k] > 0.62 ? 0.12 : 0), WARM_SH, [200, 205, 215]));
  }
  for (let i = 0; i < 5 * u; i++) { const x = Math.floor(r() * T), y = Math.floor(r() * T); tweak(im, x, y, -0.25); tweak(im, x + 1, y, 0.08); }
  // a couple of root threads
  for (let i = 0; i < 2; i++) wander(im, r, r() * T, r() * T, Math.round(5 * u), r() - 0.5, 1, [128, 100, 66], 0, -0.1, 0.5);
  return im;
});
/** Grass top in any colours (the same look as the green grass block). */
function grassOf(r: () => number, base: RGB, yel: RGB, blue: RGB): Img {
  return grassImg(r, base, yel, blue);
}
for (const [k, c] of [['swamp_grass', [[78, 112, 54], [104, 116, 50], [56, 98, 70]]], ['golden_grass', [[188, 170, 74], [210, 178, 76], [160, 160, 70]]]] as [string, RGB[]][]) {
  hdtile(`${k}_top`, r => grassOf(r, c[0], c[1], c[2]));
  hdtile(`${k}_side`, r => { const top = imgs.get(`${k}_top`)!, u = T / 16; return overhangImg(r, (x, y, edge) => tone(getp(top, x, y + 5 * u), edge ? -0.2 : -0.04 * (y / u))); });
}
ptile('reed_bottom', rzCard((im, r) => {
  for (const x0 of [3, 7, 10, 13]) {
    let x = x0;
    for (let y = 15; y >= 0; y--) { setp(im, x, y, toneH([96, 138, 62], (r() - 0.5) * 0.12 - (15 - y) * -0.01)); if (r() < 0.08) x += r() < 0.5 ? -1 : 1; }
  }
  for (let i = 0; i < 3; i++) { const x = 2 + Math.floor(r() * 12), y = 5 + Math.floor(r() * 9); setp(im, x, y, [120, 160, 74]); setp(im, x + 1, y - 1, [120, 160, 74]); }
}));
ptile('reed_top', rzCard((im, r) => {
  for (const [x0, top] of [[3, 7], [7, 3], [10, 6], [13, 9]]) {
    for (let y = 15; y >= top; y--) setp(im, x0, y, toneH([104, 146, 66], (r() - 0.5) * 0.12));
    if (x0 !== 13) for (let y = top + 1; y < top + 6; y++) { setp(im, x0, y, toneH([112, 70, 40], (r() - 0.5) * 0.12 + (y === top + 1 ? 0.12 : 0), WARM_SH)); setp(im, x0 + 1, y, toneH([88, 54, 32], (r() - 0.5) * 0.1, WARM_SH)); }
    setp(im, x0, top - 1, [150, 170, 100]);
  }
}));
ptile('vines', rzCard((im, r) => {
  for (const x0 of [2, 7, 12]) {
    let x = x0 + Math.floor(r() * 2);
    for (let y = 0; y < T; y++) {
      setp(im, x, y, toneH([52, 104, 40], (r() - 0.5) * 0.14));
      if (r() < 0.35) { const s = r() < 0.5 ? -1 : 1; setp(im, x + s, y, toneH([70, 136, 52], (r() - 0.5) * 0.18)); if (r() < 0.5) setp(im, x + 2 * s, y, toneH([84, 150, 60], (r() - 0.5) * 0.15)); }
      if (r() < 0.2) x += r() < 0.5 ? -1 : 1;
    }
  }
}));
ptile('fern', rzCard((im, r) => {
  // arching fronds from the root, each with little leaflets either side
  for (let f = 0; f < 5; f++) {
    const ang = -Math.PI / 2 + (f - 2) * 0.5 + (r() - 0.5) * 0.2, len = 9 + r() * 5, bend = (f - 2) * 0.09;
    let x = 7.5, y = 15.5, a = ang;
    for (let s = 0; s < len; s++) {
      x += Math.cos(a); y += Math.sin(a); a += bend;
      const t = s / len, c = toneH([62, 140, 56], -0.25 + t * 0.35 + (r() - 0.5) * 0.06);
      setp(im, Math.floor(x), Math.floor(y), c);
      if (s > 1 && s % 2 === 0) {
        const nx = -Math.sin(a), ny = Math.cos(a), w = 2.2 * (1 - t) + 0.6;
        for (const sd of [-1, 1]) for (let q = 1; q <= w; q++) setp(im, Math.floor(x + nx * q * sd), Math.floor(y + ny * q * sd - q * 0.3), tone(c, 0.06));
      }
    }
  }
}));
ptile('pink_petals', rzCard((im, r) => {
  for (let i = 0; i < 9; i++) {
    const cx = 1 + r() * 13, cy = 1 + r() * 13, c: RGB = r() > 0.3 ? [244, 160, 196] : [250, 206, 224];
    for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) if (r() > 0.2) setp(im, Math.floor(cx + a), Math.floor(cy + b), tone(c, (r() - 0.5) * 0.12 - b * 0.08));
    if (r() > 0.6) setp(im, Math.floor(cx) + 1, Math.floor(cy) + 1, [240, 200, 90]);
  }
  for (let i = 0; i < 3; i++) { const x = Math.floor(r() * 15), y = Math.floor(r() * 15); setp(im, x, y, [80, 136, 56]); setp(im, x + 1, y + 1, [64, 118, 46]); }
}));
// the three new woods, drawn with the same bark, rings, planks and leaves as oak, birch and pine
const NEW_WOODS: Record<string, { bark: string; inner: string; plank: string; leaf: string }> = {
  jungle: { bark: '#5c4a2e', inner: '#c08a56', plank: '#a8744a', leaf: '#2c8a2a' },
  sunwood: { bark: '#6e6660', inner: '#d07a42', plank: '#c06a3c', leaf: '#6a9a2e' },
  blossom: { bark: '#4a2e34', inner: '#e8b4aa', plank: '#e4b0a4', leaf: '#f0a8cc' },
};
for (const [k, w] of Object.entries(NEW_WOODS)) {
  const inner = hex(w.inner);
  hdtile(`${k}_log`, r => barkImg(r, k, hex(w.bark)));
  hdtile(`${k}_log_top`, r => logTopImg(r, hex(w.bark), inner));
  hdtile(`${k}_planks`, r => planksImg(r, hex(w.plank)));
  hdtile(`${k}_leaves`, r => {
    const im = leavesImg(r, k, hex(w.leaf)), u = T / 16;
    if (k === 'blossom') for (let i = 0; i < 14 * u * u; i++) { const x = Math.floor(r() * T), y = Math.floor(r() * T); if (alphaAt(im, x, y)) setp(im, x, y, r() > 0.5 ? [255, 236, 244] : [220, 110, 160]); }
    if (k === 'jungle') for (let i = 0; i < 4 * u * u; i++) { const x = Math.floor(r() * T), y = Math.floor(r() * T); if (alphaAt(im, x, y)) setp(im, x, y, [150, 200, 70]); }
    return im;
  });
  tile(`${k}_leaves_fast`, g => { g.fillStyle = shade(w.leaf, -0.55); g.fillRect(0, 0, T, T); g.drawImage(tileCanvases.get(`${k}_leaves`)!, 0, 0); }, true);
  tile(`${k}_sapling`, (g, r) => {
    for (let y = 9; y < 16; y++) px(g, 7, y, w.bark);
    for (let i = 0; i < 26; i++) { const x = 4 + Math.floor(r() * 8), y = 2 + Math.floor(r() * 8); px(g, x, y, shade(w.leaf, (r() - 0.5) * 0.3)); }
  });
  hdtile(`peeled_${k}_log`, r => peeledImg(r, inner));
  hdtile(`peeled_${k}_log_top`, r => logTopImg(r, toneH(inner, -0.24, WARM_SH), inner, true));
}

// ---------------------------------------------------------------- the Good Witch's candy house (world/candyhouse.ts)
{
  const GINGER: RGB = [176, 104, 52], ICING: RGB = [252, 248, 244], CHOC: RGB = [104, 60, 38], PINK: RGB = [246, 150, 190];
  /** Baked dough: warm and soft, with crumbs and a few darker baked spots. */
  const dough = (r: () => number, c: RGB) => {
    const u = T / 16, im = newImg(), lo = fbm(r, [[4, 0.6], [8, 0.4]]), fine = vnoise(r, T);
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) setp(im, x, y, toneH(c, lo[y * T + x] * 0.07 + slopeLight(lo, x, y) * 0.3 * u + fine[y * T + x] * 0.05 + (r() - 0.5) * 0.03, WARM_SH));
    for (let i = 0; i < 10 * u * u; i++) { const x = Math.floor(r() * T), y = Math.floor(r() * T), d = r() > 0.5; tweak(im, x, y, d ? -0.16 : 0.1); if (u > 1) tweak(im, x, y + 1, d ? 0.06 : -0.08); }
    return im;
  };
  // gingerbread: dough with a wavy line of white icing along the top and bottom and icing dots in the middle
  hdtile('candy_gingerbread', r => {
    const u = T / 16, im = dough(r, GINGER);
    // piped icing: a smooth wave along the top and bottom, round and glossy
    for (let x = 0; x < T; x++) {
      const y = (1.5 + 0.5 * Math.sin((x / (4 * u)) * Math.PI * 2)) * u;
      for (let t = 0; t < u; t++) { const yy = Math.round(y + t); setp(im, x, yy, toneH(ICING, t === 0 ? 0.04 : -0.08)); setp(im, x, T - 1 - yy, toneH(ICING, t === 0 ? -0.04 : -0.14)); }
      tweak(im, x, Math.round(y) + u, -0.15);
    }
    for (const [x, y] of [[4, 6], [11, 6], [7, 9], [4, 11], [11, 11]]) pebble(im, r, (x + 0.5) * u, (y + 0.5) * u, 0.8 * u, 0.8 * u, ICING, COOL_SH, 0.2);
    return im;
  });
  hdtile('candy_gingerbread_top', r => {
    const u = T / 16, im = dough(r, tone(GINGER, 0.05));
    // a square of icing with little candy buttons on the corners
    for (let k = 2 * u; k < 14 * u; k++) for (let t = 0; t < u; t++) { setp(im, k, 2 * u + t, toneH(ICING, t ? -0.05 : 0.03)); setp(im, k, 13 * u + t, toneH(ICING, -0.1 - t * 0.05)); setp(im, 2 * u + t, k, toneH(ICING, t ? -0.05 : 0.03)); setp(im, 13 * u + t, k, toneH(ICING, -0.1 - t * 0.05)); }
    const btn: RGB[] = [[230, 60, 70], [80, 180, 90], [70, 130, 230], [250, 200, 60]];
    [[2, 2], [13, 2], [2, 13], [13, 13]].forEach(([x, y], i) => pebble(im, r, (x + 0.5) * u, (y + 0.5) * u, 0.9 * u, 0.9 * u, btn[i], WARM_SH, 0.2));
    return im;
  });
  // frosting: thick and creamy on top with sprinkles, dripping down the sides over pink cake
  hdtile('candy_frosting_top', r => {
    const u = T / 16, im = newImg(), sw = vnoise(r, 4);
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const s = Math.sin(((x + y) / u) * 0.9 + sw[y * T + x] * 3), c = Math.cos(((x + y) / u) * 0.9 + sw[y * T + x] * 3); setp(im, x, y, toneH(ICING, s * 0.03 + c * 0.04 - 0.04 + (r() - 0.5) * 0.02, COOL_SH)); }
    // sprinkles: little rods in bright colours, each with a lit end
    const spr: RGB[] = [[240, 80, 120], [90, 190, 240], [250, 210, 70], [130, 210, 110], [180, 120, 230]];
    for (let i = 0; i < 12 * u; i++) { const x = Math.floor(r() * T), y = Math.floor(r() * T), c = spr[i % spr.length], d = r() < 0.5 ? 1 : 0; for (let t = 0; t < u + 1; t++) setp(im, x + t * d, y + t * (1 - d), toneH(c, t === 0 ? 0.2 : -0.05)); tweak(im, x + 1, y + u + 1, -0.1); }
    return im;
  });
  hdtile('candy_frosting', r => {
    const u = T / 16, im = dough(r, PINK);
    for (let x = 0; x < T; x++) {
      const X = x / u, drip = (4 + Math.abs(Math.sin(Math.floor(X) * 1.7 + 1)) * 5 * (Math.floor(X) % 3 === 0 ? 1 : 0.5)) * u;
      for (let y = 0; y < drip; y++) setp(im, x, y, toneH(ICING, (y >= drip - u ? -0.12 : 0) + (r() - 0.5) * 0.02 - X * 0.002 + ((x % u) === 0 ? 0.03 : 0), COOL_SH));
      for (let s = 0; s < u; s++) tweak(im, x, Math.ceil(drip) + s, -0.15 * (1 - s / u));
    }
    for (let x = 0; x < T; x++) for (let t = 0; t < u; t++) tweak(im, x, T - 1 - t, -0.15);
    return im;
  });
  // candy cane: red and white stripes on a slant (a pinwheel on the ends), glossy
  const stripes = (r: () => number, top: boolean) => {
    const u = T / 16, im = newImg();
    for (let yy = 0; yy < T; yy++) for (let xx = 0; xx < T; xx++) {
      const x = (xx + 0.5) / u - 0.5, y = (yy + 0.5) / u - 0.5;
      const band = top ? Math.floor(Math.atan2(y - 7.5, x - 7.5) / (Math.PI / 4) + 8) % 2 : Math.floor((x + y + 0.5) / 4) % 2;
      const c: RGB = band ? [226, 40, 52] : [250, 246, 242];
      const sheen = top ? (Math.hypot(x - 7.5, y - 7.5) < 2 ? 0.15 : 0) : 0.2 * Math.exp(-((x - 4.5) ** 2) / 2) - Math.max(0, x - 11) * 0.03;
      setp(im, xx, yy, toneH(c, sheen + (r() - 0.5) * 0.03, WARM_SH));
    }
    return im;
  };
  hdtile('candy_cane', r => stripes(r, false));
  hdtile('candy_cane_top', r => stripes(r, true));
  // chocolate: a bar of four squares with bevelled edges
  hdtile('candy_chocolate', r => {
    const u = T / 16, im = newImg(), q = 8 * u;
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const lx = x % q, ly = y % q;
      let k = (r() - 0.5) * 0.03 + Math.exp(-(((lx + ly) / u - 6) ** 2) / 5) * 0.08; // a soft shine across each square
      if (lx < u / 2 || ly < u / 2 || lx === 0 || ly === 0) k = -0.34; else if (lx < u + 1 || ly < u + 1) k = 0.16; else if (lx >= q - u || ly >= q - u) k = -0.16;
      setp(im, x, y, toneH(CHOC, k, WARM_SH));
    }
    for (const [x, y] of [[3, 3], [11, 11]]) for (let s2 = 0; s2 < u; s2++) { tweak(im, x * u + s2, y * u, 0.2); tweak(im, x * u + u + s2, y * u, 0.12); }
    return im;
  });
  // gumdrops: sugar-coated jelly sweets in bright colours, packed together
  hdtile('candy_gumdrop', r => {
    const u = T / 16, im = newImg(), v = voronoi(r, 7);
    const cols: RGB[] = [[90, 200, 80], [240, 70, 90], [250, 190, 40], [150, 90, 220], [60, 170, 230], [250, 120, 40], [240, 110, 190]];
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const k = y * T + x, c = cols[v.id[k] % cols.length];
      let kk = v.gap[k] < 0.9 * u ? -0.35 : (-v.dx[k] - v.dy[k]) / u * 0.05 + (v.gap[k] < 1.6 * u ? -0.08 : 0);
      if (r() < 0.12) kk += 0.3; // sugar crystals
      setp(im, x, y, toneH(c, kk));
    }
    return im;
  });
  // a lollipop on a stick (a plant card): a swirl of two colours
  ptile('candy_lollipop', rzCard((im, r) => {
    for (let y = 9; y < 16; y++) { setp(im, 7, y, [246, 242, 232]); setp(im, 8, y, [210, 204, 194]); }
    for (let y = 0; y < 10; y++) for (let x = 2; x < 14; x++) {
      const dx = x - 7.5, dy = y - 4.5, d = Math.hypot(dx, dy);
      if (d > 5) continue;
      const sw = Math.floor((Math.atan2(dy, dx) + d * 0.9) / (Math.PI / 3) + 12) % 2;
      const c: RGB = sw ? [240, 70, 140] : [250, 220, 90];
      setp(im, x, y, toneH(c, d > 4.2 ? -0.2 : dx < -1 && dy < -1 ? 0.18 : (r() - 0.5) * 0.04));
    }
    setp(im, 5, 2, [255, 255, 255]);
  }));
  // cotton candy: soft pink and blue puffs
  hdtile('candy_cotton', r => {
    const u = T / 16, im = newImg(), n = fbm(r, [[2, 0.5], [4, 0.35], [8, 0.15]]), m = vnoise(r, 2), wisp = fbm(r, [[8, 0.5], [16, 0.5]]);
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const k = y * T + x;
      setp(im, x, y, toneH(lerpc(PINK, [150, 200, 250], clamp01(m[k] * 0.8 + 0.5)), n[k] * 0.1 + slopeLight(n, x, y) * 0.5 * u + wisp[k] * 0.06 + 0.12 + (r() - 0.5) * 0.03));
    }
    return im;
  });
  // the Bubbling Pot: a round-bellied pot with a band of candy stripes; its brew glows and bubbles
  ptile('candy_pot', r => {
    const im = newImg();
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const curve = Math.abs(x - 7.5) / 8, k = -curve * curve * 0.45 + (r() - 0.5) * 0.05;
      setp(im, x, y, toneH([120, 104, 168], k + (y < 2 ? 0.25 : y > 13 ? -0.2 : 0), COOL_SH));
    }
    for (let x = 0; x < T; x++) for (const y of [4, 5]) setp(im, x, y, Math.floor((x + y) / 2) % 2 ? [230, 60, 90] : [250, 240, 240]);
    for (let x = 3; x < 13; x += 3) setp(im, x, 9, [250, 210, 80]); // little gold stars round the belly
    for (let i = 0; i < 4; i++) { setp(im, 2 + i * 4, 0, [180, 120, 240]); setp(im, 2 + i * 4, 1, [160, 100, 230]); } // drips of brew over the rim
    return im;
  });
  ptile('candy_pot_top', r => {
    const im = newImg(), sw = vnoise(r, 4);
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const rim = x < 2 || y < 2 || x > 13 || y > 13;
      if (rim) { setp(im, x, y, toneH([90, 80, 118], x < 1 || y < 1 ? 0.2 : -0.1, COOL_SH)); continue; }
      setp(im, x, y, toneH(lerpc([190, 110, 250], [120, 230, 220], clamp01(sw[y * T + x] * 0.7 + 0.5)), (r() - 0.5) * 0.06 + 0.1));
    }
    // bubbles: little bright rings with a glint
    for (const [x, y, rr] of [[5, 5, 1.6], [10, 8, 1.2], [7, 11, 1], [11, 4, 0.8]] as [number, number, number][]) {
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const d = Math.hypot(dx, dy);
        if (d <= rr + 0.3 && d > rr - 0.7) setp(im, x + dx, y + dy, [250, 240, 255]);
      }
      setp(im, x - 1, y - 1, [255, 255, 255]);
    }
    return im;
  });
  // jar shelf: blossom-wood shelves with jars of sweets on them
  ptile('candy_jar_shelf', r => {
    const im = copyOf('blossom_planks');
    const sweets: RGB[] = [[240, 70, 100], [90, 200, 90], [250, 200, 60], [120, 150, 250], [230, 120, 220]];
    for (const y0 of [1, 9]) {
      for (let y = y0; y < y0 + 6; y++) for (let x = 1; x < 15; x++) setp(im, x, y, toneH([70, 40, 44], y === y0 ? -0.3 : (r() - 0.5) * 0.08, WARM_SH));
      for (let j = 0; j < 3; j++) {
        const x0 = 1 + j * 5, c = sweets[Math.floor(r() * sweets.length)];
        for (let y = y0 + 1; y < y0 + 6; y++) for (let x = x0; x < x0 + 4; x++) {
          const glass = x === x0 || x === x0 + 3 || y === y0 + 5;
          if (y === y0 + 1) setp(im, x, y, toneH([200, 140, 90], x === x0 ? 0.1 : -0.1)); // the lid
          else setp(im, x, y, glass ? toneH([200, 230, 240], x === x0 ? 0.3 : -0.1) : toneH(r() < 0.6 ? c : sweets[Math.floor(r() * sweets.length)], (r() - 0.5) * 0.3 + 0.08));
        }
      }
      for (let x = 1; x < 15; x++) tweak(im, x, y0 + 6, -0.25);
    }
    return im;
  });
  // peppermint: a big red and white swirl
  hdtile('candy_peppermint', r => {
    const u = T / 16, im = newImg();
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const dx = (x + 0.5) / u - 8, dy = (y + 0.5) / u - 8, d = Math.hypot(dx, dy);
      const sw = Math.floor((Math.atan2(dy, dx) + d * 0.18) / (Math.PI / 4) + 16) % 2;
      const c: RGB = d > 7.2 ? [236, 230, 226] : sw ? [220, 40, 50] : [252, 248, 246];
      setp(im, x, y, toneH(c, (dx + dy < -6 ? 0.1 : 0) + (r() - 0.5) * 0.04));
    }
    return im;
  });
  // wafer: crisp biscuit with a diamond grid on top and creamy layers on the side
  hdtile('candy_wafer_top', r => {
    const u = T / 16, im = newImg(), q = 4 * u;
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      // a waffle grid: each little pyramid lit on its upper left
      const a = (x + y) % q, b = (x - y + T) % q, g = a < u || b < u;
      setp(im, x, y, toneH([222, 168, 96], (g ? -0.22 : 0.05 + (a < q / 2 ? 0.05 : -0.03)) + (r() - 0.5) * 0.04, WARM_SH));
    }
    return im;
  });
  hdtile('candy_wafer', r => {
    const u = T / 16, im = newImg();
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const Y = Math.floor(y / u) % 4, cream = Y === 2;
      setp(im, x, y, cream ? toneH(PINK, 0.25 + (y % u === 0 ? 0.05 : -0.03) + (r() - 0.5) * 0.03) : toneH([222, 168, 96], (Y === 3 ? -0.12 : 0.02) + (Math.floor(x / u) % 4 === 0 ? -0.08 : 0) + (r() - 0.5) * 0.05, WARM_SH));
    }
    return im;
  });
}
// ---------------------------------------------------------------- farming (farming.ts): wet farmland, crops at each
// stage, stems, sugar cane, berry bushes and cake. Plant cards are drawn from the bottom up (crop cards stand on the ground).
tile('farmland_wet', (g, r) => {
  const u = T / 16;
  g.drawImage(tileCanvases.get('farmland')!, 0, 0);
  g.fillStyle = 'rgba(26,14,30,0.42)'; g.fillRect(0, 0, T, T);
  for (let i = 0; i < 7 * u; i++) px(g, Math.floor(r() * T), Math.round((3 + 4 * Math.floor(r() * 4)) * u - 1), 'rgba(170,190,220,0.35)'); // a glint of water in the furrows
}, true);
{
  const LEAF: RGB = [74, 160, 58], LEAF_DK: RGB = [44, 112, 40], LEAF_YEL: RGB = [140, 178, 60];
  /** A stalk from (x, 15) up h pixels, dark at the root and lit at the tip, leaning a little. */
  const stalk = (im: Img, r: () => number, x0: number, h: number, c: RGB, lean: number) => {
    let x = x0;
    for (let s = 0; s < h; s++) {
      const t = s / Math.max(1, h - 1);
      if (s > 1 && r() < Math.abs(lean)) x += Math.sign(lean);
      setp(im, x, 15 - s, toneH(c, -0.32 + t * 0.4 + (r() - 0.5) * 0.06, WARM_SH));
    }
    return x;
  };
  const crop = (kind: 'carrots' | 'potatoes', stage: number) => ptile(`${kind}_${stage}`, r => {
    const im = newImg(), h = 3 + stage * 3;
    for (const x0 of [1, 5, 9, 13]) {
      const hh = h - Math.floor(r() * 2), lean = (r() - 0.5) * 0.5;
      if (kind === 'carrots') {
        // feathery tops: a stalk with little side fronds
        const tip = stalk(im, r, x0 + 1, hh, LEAF, lean);
        for (let s = 2; s < hh; s += 2) { const y = 15 - s, d = s % 4 ? 1 : -1; setp(im, tip + d, y, toneH(LEAF, -0.1 + s / hh * 0.3)); if (stage > 1) setp(im, tip + d * 2, y - 1, toneH(LEAF_YEL, -0.05)); }
        if (stage === 3) { setp(im, x0, 15, [232, 128, 40]); setp(im, x0 + 1, 15, [250, 160, 64]); setp(im, x0 + 2, 15, [200, 100, 30]); setp(im, x0 + 1, 14, [240, 140, 50]); }
      } else {
        // broad leaves in pairs, white flowers when ripe, potatoes peeking out of the soil
        const tip = stalk(im, r, x0 + 1, hh, LEAF_DK, lean);
        for (let s = 1; s < hh; s += 2) for (const d of [-1, 1]) { setp(im, tip + d, 15 - s, toneH(LEAF, -0.15 + s / hh * 0.35 + (d > 0 ? -0.08 : 0))); if (stage > 1 && s % 4 === 1) setp(im, tip + d * 2, 15 - s, toneH(LEAF, -0.25)); }
        if (stage === 3) { setp(im, tip, 15 - hh, [246, 244, 236]); setp(im, tip + 1, 15 - hh, [236, 226, 250]); setp(im, tip, 14 - hh, [250, 220, 90]); setp(im, x0, 15, [176, 136, 84]); setp(im, x0 + 2, 15, [196, 156, 100]); }
      }
    }
    return im;
  });
  for (let s = 0; s < 4; s++) { crop('carrots', s); crop('potatoes', s); }
  // stems: one stalk with a few leaves, greener as it grows, then a bend toward the fruit it grew
  for (let s = 0; s < 4; s++) ptile(`stem_${s}`, r => {
    const im = newImg(), h = 4 + s * 3, c = lerpc(LEAF, [168, 176, 64], s / 3);
    const tip = stalk(im, r, 7, h, c, 0.15);
    for (let k = 2; k < h; k += 3) { const d = k % 2 ? 1 : -1; setp(im, tip + d, 15 - k, toneH(LEAF, -0.05)); setp(im, tip + d * 2, 14 - k, toneH(LEAF, -0.2)); }
    return im;
  });
  ptile('stem_attached', r => {
    const im = newImg(), c: RGB = [150, 140, 60];
    // up from the middle, then curling over to the right edge where the fruit sits
    let x = 7, y = 15;
    for (; y > 8; y--) setp(im, x, y, toneH(c, -0.3 + (15 - y) * 0.04));
    for (; x < 16; x++) { setp(im, x, y, toneH(c, -0.05 + (r() - 0.5) * 0.08)); if (x > 10 && x % 3 === 0 && y < 11) y++; }
    setp(im, 6, 11, toneH(LEAF, -0.1)); setp(im, 5, 10, toneH(LEAF, 0.05)); setp(im, 9, 7, toneH(LEAF, 0)); setp(im, 10, 6, toneH(LEAF, -0.15));
    return im;
  });
  // sugar cane: three pale green canes with joints every few pixels and a leaf or two
  ptile('sugar_cane', r => {
    const im = newImg(), C: RGB = [150, 200, 100];
    for (const [x0, off] of [[3, 1], [8, 3], [12, 0]]) for (let y = 0; y < T; y++) {
      const joint = (y + off) % 5 === 0;
      setp(im, x0, y, toneH(C, joint ? -0.3 : 0.12 + (r() - 0.5) * 0.06));
      setp(im, x0 + 1, y, toneH(C, joint ? -0.38 : -0.12 + (r() - 0.5) * 0.06, WARM_SH));
      if (joint && r() < 0.5) { setp(im, x0 + 2, y - 1, toneH(LEAF, -0.05)); setp(im, x0 + 3, y - 2, toneH(LEAF, 0.1)); }
    }
    return im;
  });
  // berry bush: a round leafy bush, bigger as it grows; green berries, then red ones you can pick
  for (let s = 0; s < 4; s++) ptile(`berry_bush_${s}`, r => {
    const im = newImg(), rad = 3.5 + s * 1.3, cy = 15.5 - rad, BUSH: RGB = [52, 120, 60];
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const d = Math.hypot((x + 0.5 - 8) / 1.1, y + 0.5 - cy) / rad;
      if (d > 1 || (d > 0.75 && r() < 0.35)) continue;
      const lit = (8 - x) * 0.02 + (cy - y) * 0.04;
      setp(im, x, y, toneH(BUSH, lit - d * 0.2 + (r() < 0.25 ? -0.18 : 0) + (r() - 0.5) * 0.08, COOL_SH));
    }
    if (s >= 2) for (let i = 0; i < 9; i++) {
      const a = r() * Math.PI * 2, q = r() * rad * 0.8, x = Math.round(8 + Math.cos(a) * q), y = Math.round(cy + Math.sin(a) * q * 0.9);
      if (!alphaAt(im, x, y)) continue;
      const c: RGB = s === 3 ? [214, 36, 56] : [150, 196, 90];
      setp(im, x, y, c); setp(im, x + 1, y, toneH(c, -0.3)); if (s === 3) setp(im, x, Math.max(0, y - 1), toneH(c, 0.35));
    }
    return im;
  });
}
// ---------------------------------------------------------------- home: furniture, paint and wallpaper (blocks.ts 76-79, 92-99)
/** Polished furniture oak: one smooth board with fine grain running across, and a soft varnish sheen. */
function furnOakImg(r: () => number, frameK = 0): Img {
  const u = T / 16, im = newImg(), grain = vnoise(r, 2, 16), streak = vnoise(r, 6, T), fine = vnoise(r, T), oak: RGB = [178, 124, 70];
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x;
    let kk = grain[k] * 0.06 + fine[k] * 0.02;
    if (streak[k] > 0.45) kk -= 0.09; else if (streak[k] < -0.5) kk += 0.05;
    // varnish: a soft lighter band
    kk += Math.max(0, 0.06 - Math.abs((x - y * 0.6) / u - 4) * 0.02);
    setp(im, x, y, toneH(oak, kk, WARM_SH));
  }
  if (frameK) frame(im, frameK);
  return im;
}
hdtile('furn_oak', r => furnOakImg(r));
hdtile('furn_oak_top', r => furnOakImg(r, 0.14));
hdtile('table_top', r => {
  // two long boards running along x (so joined tables run on seamlessly), polished with a light streak
  const u = T / 16, bh = 8 * u, im = newImg(), fine = vnoise(r, T), oak: RGB = [184, 130, 74];
  for (let p = 0; p < 2; p++) {
    const grain = vnoise(r, 2, T), pt = (r() - 0.5) * 0.08;
    for (let y = p * bh; y < (p + 1) * bh; y++) for (let x = 0; x < T; x++) {
      const k = y * T + x, row = (y % bh) / u;
      let kk = pt + grain[k] * 0.07 + fine[k] * 0.02;
      if (row >= 7) kk = y % bh === bh - u ? -0.34 : -0.24; else if (row < 1) kk += 0.07; else if (row >= 6) kk -= 0.05;
      if (row > 1 && row < 5 && Math.abs((((x + y * 2) / u) % 16) - 6) < 2) kk += 0.07; // the varnish catching the light
      setp(im, x, y, toneH(oak, kk, WARM_SH));
    }
  }
  return im;
});
hdtile('chair_seat', r => {
  // a woven rush seat: four triangles of twisted rush meeting in the middle, each strand rounded
  const u = T / 16, h = (T - 1) / 2, im = newImg(), rush: RGB = [206, 170, 96];
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const side = Math.abs(x - h) > Math.abs(y - h), t = (side ? x + y : x - y + 2 * T) / u, f = (t / 2) % 1;
    setp(im, x, y, toneH(rush, Math.sin(f * Math.PI) * 0.18 - 0.08 + (r() - 0.5) * 0.04 + (Math.abs(Math.abs(x - h) - Math.abs(y - h)) < 0.8 ? -0.15 : 0), WARM_SH));
  }
  frame(im, 0.2);
  return im;
});
/** Two cabinet doors: `lo` is the lower half (knobs at the top, a plinth below), else the upper (a crown on top). */
function cupboardDoors(r: () => number, lo: boolean): Img {
  const im = furnOakImg(r);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const d = x < 8 ? 0 : 8, lx = x - d;
    // each door: a stile 2 px wide round a sunk panel
    const py0 = lo ? -1 : 3, py1 = lo ? 12 : 16;
    const inPanel = lx >= 2 && lx <= 5 && y > py0 && y < py1;
    if (inPanel) {
      let k = -0.04;
      if (lx === 2 || y === py0 + 1) k = -0.22; else if (lx === 5 || y === py1 - 1) k = 0.1;
      tweak(im, x, y, k);
    }
    if (lx === 0) tweak(im, x, y, 0.08);
    if (lx === 7) tweak(im, x, y, -0.35); // the gap between the doors
  }
  if (lo) {
    for (let x = 0; x < T; x++) { tweak(im, x, 13, -0.3); tweak(im, x, 14, -0.18); tweak(im, x, 15, -0.22); }
    for (const kx of [5, 10]) { setp(im, kx, 1, [236, 200, 110]); setp(im, kx, 2, [170, 120, 40]); }
  } else {
    for (let x = 0; x < T; x++) { tweak(im, x, 0, 0.18); tweak(im, x, 1, -0.1); tweak(im, x, 2, -0.28); }
  }
  return im;
}
hdtile('cupboard_side', r => furnOakImg(r, 0.12));
ptile('cupboard_front_low', r => cupboardDoors(r, true));
ptile('cupboard_front_high', r => cupboardDoors(r, false));
hdtile('nightstand_top', r => furnOakImg(r, 0.16));
hdtile('nightstand_side', r => { const u = T / 16, im = furnOakImg(r); for (let x = 0; x < T; x++) for (let t = 0; t < u; t++) { tweak(im, x, 6 * u + t, 0.14 - t * 0.06); tweak(im, x, T - 1 - t, -0.25 + t * 0.1); } return im; });
ptile('nightstand_front', r => {
  // only the bottom 10 rows show (the night stand is 10 px tall): a drawer, then a little door
  const im = furnOakImg(r);
  for (let x = 0; x < T; x++) { tweak(im, x, 6, 0.14); tweak(im, x, 10, -0.32); tweak(im, x, 11, 0.06); tweak(im, x, 15, -0.25); }
  for (let y = 7; y < 10; y++) { tweak(im, 1, y, -0.22); tweak(im, 14, y, 0.06); }
  // brass pull on the drawer and a knob on the door
  for (let x = 6; x < 10; x++) setp(im, x, 8, x === 6 ? [250, 220, 130] : [214, 168, 70]);
  setp(im, 6, 9, [150, 104, 34]); setp(im, 9, 9, [150, 104, 34]);
  setp(im, 11, 13, [240, 206, 116]); setp(im, 11, 14, [160, 112, 40]);
  for (let y = 12; y < 15; y++) { tweak(im, 2, y, -0.2); tweak(im, 13, y, 0.08); }
  return im;
});
hdtile('lamp_brass', r => { const u = T / 16, im = newImg(); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) setp(im, x, y, toneH([214, 166, 68], Math.sin(((x / u) % 4) / 4 * Math.PI * 2) * 0.18 + (r() - 0.5) * 0.04, WARM_SH)); return im; });
hdtile('lampshade', r => {
  const u = T / 16, im = newImg();
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const Y = y / u;
    let c: RGB = [255, 236, 186];
    c = tone(c, (Y > 11 ? -0.04 : 0.02) + Math.sin((x / u) * Math.PI) * 0.025 + (r() - 0.5) * 0.02);
    if (Math.floor(Y) === 15 || Math.floor(Y) === 4) c = tone([232, 168, 96], y % u === 0 ? 0.08 : -0.05); // trim
    setp(im, x, y, c);
  }
  return im;
});
hdtile('lampshade_top', () => { const u = T / 16, im = newImg(); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const d = Math.hypot(x - (T - 1) / 2, y - (T - 1) / 2) / u; setp(im, x, y, d < 3 ? [255, 250, 220] : tone([248, 222, 168], -d * 0.02)); } return im; });
/** White enamel: a cool sheen down the middle, darker toward the edges. */
function enamelImg(r: () => number, base: RGB = [238, 240, 244]): Img {
  const u = T / 16, im = newImg();
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const e = Math.min(x, T - 1 - x, y, T - 1 - y) / u;
    setp(im, x, y, toneH(base, (e < 1 ? -0.16 + e * 0.06 : e < 2 ? -0.04 : 0.02) + (r() - 0.5) * 0.015 - Math.abs(x / u - 6) * 0.006, COOL_SH));
  }
  return im;
}
hdtile('fridge_side', r => enamelImg(r));
hdtile('fridge_top', r => { const u = T / 16, im = enamelImg(r); for (let x = 2 * u; x < 14 * u; x++) for (const y of [11, 13]) { tweak(im, x, y * u, -0.3); if (u > 1) tweak(im, x, y * u + 1, 0.06); } return im; });
const CHROME = (k: number): RGB => toneH([196, 204, 216], k, COOL_SH);
ptile('fridge_front_low', r => {
  const im = enamelImg(r);
  for (let x = 0; x < T; x++) { tweak(im, x, 0, 0.06); tweak(im, x, 12, -0.25); }
  for (let y = 13; y < 16; y++) for (let x = 1; x < 15; x++) setp(im, x, y, (x + y) % 2 ? [70, 74, 82] : [46, 48, 56]); // the vent grille
  for (let y = 1; y < 9; y++) { setp(im, 2, y, CHROME(y === 1 ? 0.3 : 0.05)); setp(im, 3, y, CHROME(-0.25)); }
  // a picture somebody drew stuck on the door with a magnet
  for (let y = 4; y < 10; y++) for (let x = 8; x < 13; x++) setp(im, x, y, [252, 250, 240]);
  setp(im, 9, 7, [240, 80, 60]); setp(im, 10, 6, [240, 80, 60]); setp(im, 11, 7, [240, 80, 60]); setp(im, 10, 8, [80, 150, 230]);
  for (let x = 8; x < 13; x++) setp(im, x, 9, [90, 190, 90]);
  setp(im, 8, 6, [250, 230, 60]);
  setp(im, 10, 3, [230, 50, 80]); setp(im, 10, 4, [180, 30, 60]);
  return im;
});
ptile('fridge_front_high', r => {
  const im = enamelImg(r);
  for (let x = 0; x < T; x++) { tweak(im, x, 15, -0.38); tweak(im, x, 14, -0.08); }
  for (let y = 9; y < 14; y++) { setp(im, 2, y, CHROME(y === 9 ? 0.3 : 0.05)); setp(im, 3, y, CHROME(-0.25)); }
  // a little snowflake badge: the freezer
  for (const [x, y] of [[12, 3], [12, 2], [12, 4], [11, 3], [13, 3], [11, 2], [13, 4], [11, 4], [13, 2]]) setp(im, x, y, (x + y) % 2 ? [120, 190, 240] : [70, 140, 220]);
  return im;
});
hdtile('stove_side', r => enamelImg(r, [228, 230, 236]));
for (const lit of [false, true]) {
  ptile(lit ? 'stove_top_lit' : 'stove_top', r => {
    const im = newImg();
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) setp(im, x, y, toneH([44, 46, 52], (r() - 0.5) * 0.06 + (Math.min(x, 15 - x, y, 15 - y) === 0 ? 0.6 : 0), COOL_SH));
    // four coiled burners
    for (const [cx, cy] of [[4, 4], [11.5, 4], [4, 11.5], [11.5, 11.5]]) for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      if (d > 3.2) continue;
      const ring = Math.abs(d - 2.6) < 0.5 || Math.abs(d - 1.3) < 0.45;
      if (!ring) continue;
      setp(im, x, y, lit ? (d < 2 ? [255, 210, 120] : [255, 110, 40]) : toneH([96, 96, 104], d < 2 ? 0.1 : -0.05));
    }
    return im;
  });
  ptile(lit ? 'stove_front_lit' : 'stove_front', r => {
    const im = enamelImg(r, [228, 230, 236]);
    // a strip of knobs, then the oven door with its window and a chrome handle
    for (let x = 0; x < T; x++) { setp(im, x, 0, [60, 62, 70]); setp(im, x, 1, [72, 74, 82]); setp(im, x, 2, [72, 74, 82]); setp(im, x, 3, [50, 52, 60]); }
    for (const kx of [2, 5, 10, 13]) { setp(im, kx, 1, [236, 236, 240]); setp(im, kx, 2, [170, 170, 180]); }
    setp(im, 7, 1, lit ? [255, 120, 50] : [110, 40, 30]); setp(im, 8, 1, lit ? [255, 120, 50] : [110, 40, 30]);
    for (let x = 2; x < 14; x++) { setp(im, x, 5, CHROME(0.25)); setp(im, x, 6, CHROME(-0.3)); }
    for (let y = 8; y < 14; y++) for (let x = 3; x < 13; x++) {
      const f = (y - 8) / 5;
      let c: RGB = lerpc([40, 40, 48], [22, 22, 28], f);
      if (lit) c = lerpc([255, 170, 70], [200, 70, 20], Math.abs(x - 7.5) / 6 + (1 - f) * 0.3);
      if (x === 3 || y === 8) c = tone(c, -0.3);
      if (!lit && x - y === -3) c = [90, 92, 104]; // a glint on the glass
      setp(im, x, y, c);
    }
    for (let x = 1; x < 15; x++) tweak(im, x, 15, -0.2);
    return im;
  });
}
ptile('desk_front', r => {
  // the drawer pedestal (x 1-5 of the bottom 13 rows): three drawers with brass pulls
  const im = furnOakImg(r);
  for (const y0 of [3, 7, 11]) {
    for (let x = 1; x < 6; x++) { tweak(im, x, y0, 0.12); tweak(im, x, y0 + 3, -0.3); }
    setp(im, 3, y0 + 1, [244, 210, 120]); setp(im, 3, y0 + 2, [160, 112, 40]);
  }
  return im;
});
ptile('book_cover', r => { const im = newImg(); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) setp(im, x, y, toneH([150, 40, 36], (r() - 0.5) * 0.08 + (x === 3 || x === 4 ? -0.25 : 0) + (y === 6 && x > 6 && x < 13 ? 0 : 0), WARM_SH)); for (let x = 7; x < 13; x++) { setp(im, x, 7, [232, 192, 80]); setp(im, x, 9, [232, 192, 80]); } return im; });
ptile('book_pages', r => { const im = newImg(); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) setp(im, x, y, y % 2 ? [236, 226, 200] : tone([236, 226, 200], -0.08 + (r() - 0.5) * 0.04)); return im; });
const rgbOf = (c: string): RGB => hex(c);
const FABRIC: Record<string, RGB> = {};
for (const c of WOOL_COLORS) FABRIC[c] = rgbOf(WOOL_HEX[c]);
// couch upholstery: soft woven cloth with piping round each cushion and a button in the middle
for (const c of WOOL_COLORS) hdtile(`couch_${c}`, r => {
  const u = T / 16, im = newImg(), base = FABRIC[c], n = vnoise(r, 8);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const e = Math.min(x, T - 1 - x, y, T - 1 - y) / u;
    let k = n[y * T + x] * 0.04 + ((x + y) % 2 ? 0.025 : -0.025) + (u > 1 && (x % 2 === 0) !== (y % 4 < 2) ? 0.015 : 0);
    k += e < 1 ? -0.3 : e < 2 ? 0.08 : 0;
    // tufting: a soft dent toward the button, the cloth puffed up round it
    const d = Math.hypot(x - (T - 1) / 2, y - (T - 1) / 2) / u;
    k -= d < 1 ? 0.3 : d < 2.5 ? 0.08 + (x + y < T - 1 ? -0.05 : 0.05) : 0;
    k += d > 2.5 && d < 6 ? -(x + y - T + 1) / T * 0.08 : 0;
    setp(im, x, y, toneH(base, k, WARM_SH));
  }
  return im;
});
// curtains: deep vertical folds
for (const c of WOOL_COLORS) hdtile(`curtain_${c}`, r => {
  const u = T / 16, im = newImg(), base = FABRIC[c], fine = vnoise(r, T, 2);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    // (no hem or heading: a curtain two blocks tall reads as one drape)
    const X = (x + 0.5) / u, Y = y / u;
    const k = Math.sin(X * Math.PI / 2) * 0.16 + Math.sin((Y + X * 0.5) * 0.4) * 0.025 + fine[y * T + x] * 0.03 + (r() - 0.5) * 0.015;
    setp(im, x, y, toneH(base, k, WARM_SH));
  }
  return im;
});
// paint: smooth plaster with the faintest roller marks
for (const c of WOOL_COLORS) hdtile(`paint_${c}`, r => {
  // smooth plaster under the paint: soft roller marks and the faint orange-peel stipple a roller leaves
  const u = T / 16, im = newImg(), base = rgbOf(PAINT_HEX[c]), roll = vnoise(r, 2, 8), fine = vnoise(r, 16), stip = vnoise(r, T);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x;
    setp(im, x, y, toneH(base, roll[k] * 0.025 + fine[k] * 0.015 + (u > 1 ? slopeLight(stip, x, y) * 0.012 : 0), WARM_SH));
  }
  return im;
});
/** Wallpaper: a pale ground in the colour (cream for white) with the pattern printed in the colour. Every
 *  pattern wraps at 16 px, so a papered wall is seamless. */
function wallpaperImg(r: () => number, c: string, p: number): Img {
  const S = T, u = S / 16;
  T = 16; // the patterns are laid out on the old 16 px grid, then printed at full size below
  const im = newImg(), col = rgbOf(PAINT_HEX[c]);
  const ink: RGB = c === 'white' ? [214, 180, 104] : c === 'yellow' ? tone(col, -0.18) : col;
  const ground: RGB = c === 'white' ? [250, 246, 236] : c === 'black' ? [196, 192, 200] : lerpc([252, 248, 238], col, 0.22);
  const accent: RGB = c === 'white' || c === 'yellow' ? [130, 180, 220] : [255, 236, 170];
  const leaf: RGB = [96, 164, 84];
  const paper = vnoise(r, 16);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) setp(im, x, y, tone(ground, paper[y * T + x] * 0.025));
  const put = (x: number, y: number, cc: RGB, k = 0) => setp(im, x, y, tone(cc, k));
  switch (p) {
    case 0: // stripes: a wide band and a fine line
      for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
        const m = x % 8;
        if (m < 3) put(x, y, ink, m === 0 ? 0.1 : 0); else if (m === 5) put(x, y, lerpc(ground, ink, 0.55));
      }
      break;
    case 1: { // flowers: four round petals round a bright middle, and a leaf
      for (const [cx, cy] of [[4, 4], [12, 12]]) {
        for (const [px0, py0] of [[-2, -2], [1, -2], [-2, 1], [1, 1]]) for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) put(cx + px0 + x, cy + py0 + y, ink, x + y === 0 ? 0.15 : 0);
        for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) put(cx + dx, cy + dy, lerpc(ground, ink, 0.6));
        put(cx, cy, accent);
        put(cx + 3, cy + 3, leaf); put(cx + 4, cy + 3, leaf, -0.2); put(cx + 3, cy + 4, leaf, -0.1);
      }
      break;
    }
    case 2: { // stars: two five-point stars and a few twinkles
      const star = ['...#...', '..###..', '#######', '.#####.', '..###..', '.##.##.', '##...##'];
      for (const [cx, cy] of [[4, 4], [12, 12]]) star.forEach((row, yy) => [...row].forEach((ch, xx) => { if (ch === '#') put(cx - 3 + xx, cy - 3 + yy, ink, yy < 3 && xx < 4 ? 0.15 : 0); }));
      for (const [x, y] of [[12, 3], [3, 12], [8, 8]]) put(x, y, accent);
      break;
    }
    case 3: // polka dots
      for (const [cx, cy] of [[4, 4], [12, 12], [12, 4], [4, 12]]) {
        const big = (cx + cy) % 16 === 8 ? 1.8 : 1.4;
        for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) if (Math.hypot(x, y) <= big) put(cx + x, cy + y, ink, x < 0 && y < 0 ? 0.15 : 0);
      }
      break;
    case 4: // diamonds: a harlequin of filled and empty diamonds with a fine outline
      for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
        const d = Math.abs(((x + 4) % 8) - 3.5) + Math.abs(((y + 4) % 16) - 7.5) / 2;
        const which = ((Math.floor((x + 4) / 8) + Math.floor((y + 4) / 16)) & 1) === 0;
        if (d < 3.4 && which) put(x, y, lerpc(ground, ink, 0.75));
        else if (d >= 3.4 && d < 4) put(x, y, ink, -0.1);
      }
      break;
    case 5: // waves: rows of gentle waves
      for (let x = 0; x < T; x++) for (const y0 of [3, 11]) {
        const y = y0 + Math.round(Math.sin(x * Math.PI / 4) * 1.6);
        put(x, y, ink); put(x, y + 1, ink, -0.15);
        put(x, (y + 4) % 16, lerpc(ground, ink, 0.4));
      }
      break;
    case 6: // hearts
      for (const [cx, cy] of [[4, 4], [12, 12]]) {
        const rows = ['.##.##.', '#######', '#######', '.#####.', '..###..', '...#...'];
        rows.forEach((row, yy) => [...row].forEach((ch, xx) => { if (ch === '#') put(cx - 3 + xx, cy - 2 + yy, ink, xx < 3 && yy < 2 ? 0.18 : 0); }));
      }
      put(12, 4, ink, 0.3); put(4, 12, ink, 0.3);
      break;
    default: // checks (gingham): see-through bands crossing
      for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
        const a = x % 8 < 4, b = y % 8 < 4;
        if (a && b) put(x, y, lerpc(ground, ink, 0.85)); else if (a || b) put(x, y, lerpc(ground, ink, 0.42));
      }
  }
  T = S;
  if (u === 1) return im;
  // print it big: each pattern pixel u x u, the ink's edges softened and slightly raised (lit top-left), on
  // paper with fibres in it
  const big = newImg(), grain = vnoise(r, T), fib = vnoise(r, T, 4), small = (x: number, y: number) => (((Math.floor(y / u) & 15) * 16 + (Math.floor(x / u) & 15)) * 4);
  const isInk = (x: number, y: number) => { const i = small(wrap(x), wrap(y)); return Math.abs(im[i] - ground[0]) + Math.abs(im[i + 1] - ground[1]) + Math.abs(im[i + 2] - ground[2]) > 24; };
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const i = small(x, y), c0: RGB = [im[i], im[i + 1], im[i + 2]], k = y * T + x;
    let kk = grain[k] * 0.02 + fib[k] * 0.015;
    if (isInk(x, y)) { if (!isInk(x - 1, y) || !isInk(x, y - 1)) kk += 0.07; else if (!isInk(x + 1, y) || !isInk(x, y + 1)) kk -= 0.08; }
    else if (isInk(x - 1, y - 1)) kk -= 0.03; // the print's faint shadow
    setp(big, x, y, tone(c0, kk));
  }
  return big;
}
for (let p = 0; p < WALLPAPER.length; p++) for (const c of WOOL_COLORS) hdtile(`wp_${p}_${c}`, r => wallpaperImg(r, c, p));
// cake: frosting on top with berries round the edge; the side (bottom half of the tile, the cake is half a block) is
// a soft sponge with a cream layer, and the cut face shows the layers inside
hdtile('cake_top', r => {
  const u = T / 16, h = (T - 1) / 2, im = newImg(), sw = vnoise(r, 4);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) setp(im, x, y, toneH([250, 244, 238], (r() - 0.5) * 0.03 - (x + y) / u * 0.004 + Math.sin((x + y) / u * 0.8 + sw[y * T + x] * 3) * 0.02));
  for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2; pebble(im, r, h + 0.5 + Math.cos(a) * 5.5 * u, h + 0.5 + Math.sin(a) * 5.5 * u, 0.85 * u, 0.85 * u, [214, 40, 60], WARM_SH, 0.12); }
  for (let i = 0; i < 6 * u; i++) setp(im, Math.floor((5 + r() * 6) * u), Math.floor((5 + r() * 6) * u), [250, 200, 220]);
  return im;
});
for (const inner of [false, true]) hdtile(inner ? 'cake_inner' : 'cake_side', r => {
  const u = T / 16, im = newImg(), crumb = vnoise(r, T);
  for (let y = 8 * u; y < T; y++) for (let x = 0; x < T; x++) {
    const Y = Math.floor(y / u), X = Math.floor(x / u);
    let c: RGB = [214, 160, 96], k = crumb[y * T + x] * 0.08; // sponge, with air holes
    if (Y <= 9) { c = [250, 244, 238]; k = 0; } // frosting on top
    else if (inner && Y === 12) { c = [230, 90, 120]; k = 0; } // jam in the middle
    else if (!inner && Y === 10 && (X * 7) % 5 < 2) { c = [250, 244, 238]; k = 0; } // drips
    setp(im, x, y, toneH(c, k + (r() - 0.5) * 0.04 + (Y === 15 ? -0.12 : 0) + (y === 8 * u ? 0.06 : 0), WARM_SH));
  }
  return im;
});
// ---------------------------------------------------------------- the wardrobe's blocks: cotton (a crop and a wild plant), the Loom, the Sink
{
  const boll = (g: P, x: number, y: number, r: () => number) => {
    // a fluffy white boll in a brown husk
    px(g, x - 1, y + 1, '#7a5a34'); px(g, x + 2, y + 1, '#7a5a34');
    for (const [a, b] of [[0, 0], [1, 0], [0, -1], [1, -1], [-1, 0], [2, 0], [0, 1], [1, 1]]) px(g, x + a, y + b, r() < 0.25 ? '#e4e0d8' : '#fbfaf6');
    px(g, x, y - 1, '#ffffff');
  };
  for (let st = 0; st < 4; st++) tile(`cotton_${st}`, (g, r) => {
    const h = 4 + st * 3;
    for (const x0 of [2, 7, 12]) {
      for (let y = 16 - h; y < 16; y++) px(g, x0, y, shade('#4a8a3a', (r() - 0.5) * 0.2));
      for (let k = 0; k < 2 + st; k++) { const y = 16 - h + 1 + Math.floor(r() * (h - 2)); px(g, x0 + (k & 1 ? 1 : -1), y, shade('#5aa040', (r() - 0.5) * 0.25)); }
      if (st === 2) { px(g, x0, 16 - h, '#d8e8a0'); px(g, x0 + 1, 16 - h, '#c0d880'); }
      if (st === 3) boll(g, x0, 16 - h + 1, r);
    }
  });
  tile('wild_cotton', (g, r) => {
    for (let i = 0; i < 9; i++) {
      const x0 = 2 + Math.floor(r() * 12), h = 6 + Math.floor(r() * 7);
      for (let y = 16 - h; y < 16; y++) px(g, x0, y, shade('#5a8a3a', (r() - 0.5) * 0.25 - (16 - y) * -0.01));
      if (r() < 0.6) px(g, x0 + (r() < 0.5 ? -1 : 1), 16 - Math.floor(h / 2), '#6aa848');
    }
    for (const [x, y] of [[4, 5], [10, 3], [7, 8], [12, 7]]) boll(g, x, y, r);
  });
  const wood = (g: P, r: () => number) => { for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) px(g, x, y, shade('#a8784a', (r() - 0.5) * 0.14 + ((y >> 2) % 2 ? -0.06 : 0.02))); };
  const THREADS = ['#d8343a', '#f8d038', '#3a5ad8', '#f08ab8', '#3a8a3e', '#f2f0ec', '#8a4ac8', '#f08a2a'];
  tile('loom_top', (g, r) => {
    wood(g, r);
    g.fillStyle = '#6a4424'; g.fillRect(0, 0, T, 2); g.fillRect(0, 14, T, 2);
    for (let x = 1; x < 15; x++) for (let y = 2; y < 14; y++) px(g, x, y, x % 2 ? THREADS[(x >> 1) % THREADS.length] : '#efe8d8');
    g.fillStyle = '#8a5a30'; g.fillRect(0, 7, T, 2);
  });
  const loomFrame = (g: P, r: () => number) => {
    g.clearRect(0, 0, T, T);
    g.fillStyle = '#7a4e2a'; g.fillRect(0, 0, 2, T); g.fillRect(14, 0, 2, T); g.fillRect(0, 0, T, 2); g.fillRect(0, 12, T, 2);
    g.fillStyle = '#9a6a3a'; g.fillRect(0, 0, 1, T); g.fillRect(14, 0, 1, T); g.fillRect(0, 0, T, 1);
    for (let y = 14; y < T; y++) { px(g, 1, y, '#6a4424'); px(g, 14, y, '#6a4424'); }
    void r;
  };
  tile('loom_side', (g, r) => { loomFrame(g, r); for (let x = 2; x < 14; x++) for (let y = 2; y < 12; y++) if (x % 3 === 0) px(g, x, y, '#efe8d8'); g.fillStyle = '#8a5a30'; g.fillRect(2, 6, 12, 2); });
  tile('loom_front', (g, r) => {
    loomFrame(g, r);
    // the warp threads, then cloth half woven in stripes, with a shuttle
    for (let x = 2; x < 14; x++) for (let y = 2; y < 6; y++) if (x % 2 === 0) px(g, x, y, '#efe8d8');
    for (let y = 6; y < 12; y++) for (let x = 2; x < 14; x++) px(g, x, y, shade(THREADS[(y >> 1) % 4], (x + y) % 2 ? -0.08 : 0.04));
    g.fillStyle = '#c8a060'; g.fillRect(4, 5, 8, 1); px(g, 3, 5, '#6a4424'); px(g, 12, 5, '#6a4424');
  });
  const stone = (g: P, r: () => number, base: string) => { for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) px(g, x, y, shade(base, (r() - 0.5) * 0.08)); };
  tile('sink_top', (g, r) => {
    stone(g, r, '#e8e6e2');
    g.fillStyle = '#b8bcc4'; g.fillRect(2, 3, 12, 11);
    for (let y = 4; y < 13; y++) for (let x = 3; x < 13; x++) px(g, x, y, shade('#4a9ae8', (r() - 0.5) * 0.1 + (y < 6 ? 0.15 : 0)));
    px(g, 5, 6, '#d8f0ff'); px(g, 6, 6, '#d8f0ff'); px(g, 9, 9, '#c0e4ff');
    g.fillStyle = '#c8ccd4'; g.fillRect(7, 0, 2, 4); px(g, 7, 4, '#8a8e98'); px(g, 8, 4, '#8a8e98');
  });
  tile('sink_side', (g, r) => { stone(g, r, '#e0ddd6'); g.fillStyle = '#c8c4bc'; g.fillRect(0, 0, T, 2); g.fillStyle = '#b0aca4'; g.fillRect(0, 2, T, 1); g.fillRect(0, 15, T, 1); });
  tile('sink_front', (g, r) => {
    stone(g, r, '#e0ddd6');
    g.fillStyle = '#c8c4bc'; g.fillRect(0, 0, T, 2); g.fillStyle = '#b0aca4'; g.fillRect(0, 2, T, 1);
    // a little cupboard with two doors under the basin
    g.fillStyle = '#5a8ac0'; g.fillRect(2, 5, 12, 10);
    g.fillStyle = '#4a7ab0'; g.fillRect(7, 5, 2, 10);
    g.fillStyle = '#7aaad8'; g.fillRect(2, 5, 12, 1);
    px(g, 6, 9, '#ffd23d'); px(g, 9, 9, '#ffd23d');
  });
}

// the clock face of a city's Town Hall: a cream dial in a gold rim, twelve marks, the hands at ten to two
tile('clock_face', (g, r) => {
  const u = T / 16, h = T / 2;
  speckle(g, r, '#3a4258', 0.06);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const dx = (x + 0.5 - h) / u, dy = (y + 0.5 - h) / u, d = Math.hypot(dx, dy);
    if (d < 6.2) px(g, x, y, shade('#f4ecd4', (r() - 0.5) * 0.04 - d * 0.008));
    else if (d < 7.6) px(g, x, y, shade('#d8a838', (r() - 0.5) * 0.08 + (-(dx + dy) / d) * 0.12 + (d > 7.2 || d < 6.5 ? -0.08 : 0.06)));
  }
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2, L = i % 3 ? 0.6 : 1.3; for (let s = 0; s < L * u; s++) { const q = 5.4 - s / u; px(g, Math.floor(h + Math.sin(a) * q * u), Math.floor(h - Math.cos(a) * q * u), i % 3 ? '#8a7a68' : '#2a2a3a'); } }
  const hand = (a: number, len: number, w: number) => { for (let s = 0; s <= len * u; s++) for (let t = -w / 2; t <= w / 2; t += 0.5) px(g, Math.floor(h + Math.sin(a) * s + Math.cos(a) * t), Math.floor(h - Math.cos(a) * s + Math.sin(a) * t), '#20202c'); };
  hand(-Math.PI / 3, 3.4, u > 1 ? 1.5 : 1); // hour hand (toward ten)
  hand(Math.PI / 3 * 2 - Math.PI / 3 * 1.0, 4.8, 1); // minute hand (toward two)
  g.fillStyle = '#c03030'; g.fillRect(h - u, h - u, 2 * u, 2 * u);
}, true);

// ---------------------------------------------------------------- item sprites
const ITEM_ART: Record<string, Art> = {
  stick: { tool: true, rows: ['', '', '............h', '...........h', '..........h', '.........h', '........h', '.......h', '......h', '.....h', '....h', '...h', '..h'] },
  coal: { rows: ['', '', '', '.....kkkk', '...kkKkkkk', '..kkKKkkkkk', '..kKkkkkkKk', '.kkkkkkkKKk', '.kkkkKkkkkk', '..kkkkkkkk', '...kkkkkk', '....kkk'], pal: { k: '#2a2a32', K: '#5a5a66' } },
  charcoal: { rows: ['', '', '', '.....kkkk', '...kkKkkkk', '..kkKKkkkkk', '..kKkkkkkKk', '.kkkkkkkKKk', '.kkkkKkkkkk', '..kkkkkkkk', '...kkkkkk', '....kkk'], pal: { k: '#3a2a22', K: '#6a5040' } },
  bar: { rows: ['', '', '', '', '', '.....LLLLLL', '....LmmmmmmL', '...LmmmmmmmMm', '..mmmmmmmmMm', '..MMMMMMMMMm', '..mmmmmmmmm'] },
  gem: { rows: ['', '', '.....mmmmmm', '....mLLmmmMm', '...mLLmmmmmMm', '..mmmmmmmmmmMm', '...mmmmmmmmMm', '....mmmmmmMm', '.....mmmmMm', '......mmMm', '.......mm'] },
  dust: { rows: ['', '', '', '', '', '', '.......L', '......mLm', '.....mmmmm', '...m.mmmMm.m', '..mmmmmmmMmmm', '.mmmmmmMmmmMmm'] },
  ball: { rows: ['', '', '', '.....mmmmm', '....mLLmmmm', '...mLLmmmmmm', '...mLmmmmmmM', '...mmmmmmmmM', '...mmmmmmmMM', '....mmmmmMM', '.....MMMMM'] },
  brick_item: { rows: ['', '', '', '', '', '...rrrrrrrrr', '..rRrrrrrrrr', '..rrrrrrrrrR', '..rrrrrrrrrR', '..RRRRRRRRRR'], pal: { r: '#c0603a', R: '#8a3a22' } },
  string: { rows: ['', '', '..ww', '...w', '....ww', '......w', '.......w', '.......w', '......w', '.....w', '.....w', '......ww', '........w', '.........ww'], pal: { w: '#f0f0f0' } },
  feather: { rows: ['', '...........ww', '..........wwW', '.........wwwW', '........wwwW', '.......wwwW', '......wwwW', '.....wwwW', '....wwwW', '...wwW', '..wW', '.g'], pal: { w: '#f8f8f8', W: '#c8c8d0', g: '#8a8a8a' } },
  leather: { rows: ['', '', '...ll....ll', '..llllllllll', '..lLlllllllll', '...llllllllL', '...lllllllll', '..llllllllll', '..llLllllllll', '...ll....ll'], pal: { l: '#a0683b', L: '#c08a5a' } },
  bowl: { rows: ['', '', '', '', '', '', '', '.bbbbbbbbbbbb', '.bBBBBBBBBBBb', '..bbbbbbbbbb', '...bbbbbbbb', '.....bbbb'], pal: { b: '#a07040', B: '#5a3a20' } },
  bucket: { rows: ['', '', '...gggggggg', '..g........g', '..g........g', '..ssssssssss', '..sSSSSSSSSs', '...sSSSSSSs', '...ssssssss', '....ssssss', '....ssssss'], pal: { g: '#8a8a92', s: '#c8c8d0', S: '#3a3a42' } },
  water_bucket: { rows: ['', '', '...gggggggg', '..g........g', '..g........g', '..ssssssssss', '..sBBBBBBBBs', '...sBBBBBBs', '...ssssssss', '....ssssss', '....ssssss'], pal: { g: '#8a8a92', s: '#c8c8d0', B: '#3a8ae8' } },
  door_item: { rows: ['', '....fffffff', '....nBbdBbd', '....dbrdbrd', '....ddddddd', '....dBbdBbd', '....dbrdbrd', '....ddddddd', '....dqqdqqd', '....dqPdqPk', '....dQQdQQd', '....ddddddd', '....nqqdqqd', '....dqPdqPd', '....DDDDDDD'], pal: { f: '#c8925a', d: '#a8723f', D: '#7a5028', n: '#55555e', B: '#3e5f80', b: '#6c95b8', r: '#d8eefa', q: '#c48a52', P: '#9c6a3a', Q: '#74502c', k: '#f0c040' }, outline: '#3c2614' },
  bed_item: { rows: ['', '', '', '', '', '..wwwrrrrrrrr', '..wwwrrrrrrrr', '..rrrrrrrrrrr', '..bbbbbbbbbbb', '..b.........b', '..b.........b'], pal: { w: '#f4f4f8', r: '#d0303a', b: '#7a5530' } },
  seeds: { rows: ['', '', '', '', '', '', '....s...s', '..s...s....s', '.....s..s', '...s......s', '......s..s', '....s....s'], pal: { s: '#6ab03a' } },
  wheat_item: { rows: ['', '...y..y..y', '..yYyyYyyY', '...yy.yy.yy', '...y..y..y', '...g..g..g', '....g.g.g', '.....ggg', '......g', '.....g.g', '....g...g'], pal: { y: '#e0c040', Y: '#c8a830', g: '#9a8a3a' } },
  book: { rows: ['', '', '...rrrrrrrr', '..rRRRRRRRrw', '..rRRRRRRRrw', '..rRRyyRRRrw', '..rRRRRRRRrw', '..rRRRRRRRrw', '..rRRRRRRRrw', '..rrrrrrrrrw', '...wwwwwwww'], pal: { r: '#8a2a22', R: '#c0392b', y: '#ffd23d', w: '#f0e8d0' } },
  paper: { rows: ['', '', '...wwwwwwwww', '...wwwwwwwww', '...wgggggggw', '...wwwwwwwww', '...wgggggggw', '...wwwwwwwww', '...wggggggww', '...wwwwwwwww', '...wwwwwwwww'], pal: { w: '#f4f0e4', g: '#b8b0a0' } },
  dye: { rows: ['', '', '', '......L', '.....mLm', '....mmmmm', '...mmmmmmm', '...mmmmmmMm', '...mmmmmmMm', '....mmmmMm', '.....MMMM'] },
  apple: { rows: ['', '.......b', '.......bg', '......bgg', '...mmmbmmm', '..mLmmmmmmm', '..mLmmmmmmm', '..mmmmmmmmM', '..mmmmmmmmM', '...mmmmmmM', '....mmMmM'], pal: { b: '#5a3a20', g: '#4ab03a' } },
  bread: { rows: ['', '', '', '', '....bbbbbb', '..bbBbbBbbbb', '.bbbbBbbBbbbb', '.bbbbbbbbbbbb', '.cccccccccccc', '..cccccccccc'], pal: { b: '#d49a4a', B: '#f0c070', c: '#9a6a2a' } },
  meat: { rows: ['', '', '', '.....mmmmm', '...mmmmmmmmm', '..mmLmmmmwwmm', '..mmmmmmmwwmm', '..mmmmmmmmmMm', '...mmmmmmmMm', '....MMMMMM'], pal: { w: '#f4f0e8' } },
  drumstick: { rows: ['', '', '....mmmm', '...mmLmmm', '..mmmmmmmm', '..mmmmmmmmM', '..mmmmmmmM', '...mmmmmMw', '....MMMw', '........ww', '.........ww'], pal: { w: '#f4f0e8' } },
  melon_slice: { rows: ['', '', '', '', '..g.........g', '..gwrrrrrrrwg', '...gwrkrrkrwg', '....gwrrrrwg', '.....gwrrwg', '......gwwg', '.......gg'], pal: { g: '#3a8a2a', w: '#c8f0a0', r: '#e84a4a', k: '#2a2a2a' } },
  stew: { rows: ['', '', '', '', '', '', '.bbbbbbbbbbbb', '.bSSsSSsSSSSb', '..bbbbbbbbbb', '...bbbbbbbb', '.....bbbb'], pal: { b: '#a07040', S: '#8a5a3a', s: '#e0303a' } },
  pie: { rows: ['', '', '', '', '', '...ccccccccc', '..cooooooooocc', '.ccoOooOooOocc', '.cccccccccccc', '..pppppppppp'], pal: { c: '#e0b070', o: '#f08a2a', O: '#c86a1a', p: '#c09050' } },
  cookie: { rows: ['', '', '', '....cccccc', '...cckcccccc', '..cccccckccc', '..ckccccccc', '..cccccckcc', '..cccckcccc', '...cccccc', '....cccc'], pal: { c: '#c08040', k: '#4a2a1a' } },
  mushroom_item: { rows: ['', '', '', '....bbbbbb', '...bbBbbbbbb', '..bbbbbbbbbbb', '..bbbbbbbbbbb', '......ww', '......ww', '......ww', '.....wwww'], pal: { b: '#8a5a30', B: '#c08a5a', w: '#f0e0c0' } },
  // Tools are masks for paintTool: h handle, m head, L/M a step lighter/darker, s glint, c collar or
  // lashing, g sword guard, w grip, p pommel. Outlines and bevels are worked out from the shape.
  pick: { tool: true, rows: ['', '.....mmmmmm', '...mmLLsLLLmm', '..mLLmmmmmmmMm', '.mLm..chc...mMm', '.mM....h.....mM', '.m....h.......m', '......h', '.....h', '.....h', '....h', '....h', '...h', '...h', '..h'] },
  axe: { tool: true, rows: ['', '.......h....mm', '.......c...mLsm', '.......cmmmLLLm', '.......cmmmmLLm', '......h....mmLm', '......h.....mMm', '.....h......mm', '.....h', '....h', '....h', '...h', '...h', '..h', '..h'] },
  shovel: { tool: true, rows: ['', '............mm', '..........mLsmm', '..........mLmMm', '.........mmLmMm', '.........mmmmM', '.........cmM', '........c', '.......h', '......h', '.....h', '....h', '...h', '..h', '.h'] },
  sword: { tool: true, rows: ['', '.............ms', '............mLM', '...........mLM', '..........mLM', '.........mLM', '........mLM', '.....ggmLM', '......ggM', '......wgg', '.....w..g', '....w', '...w', '.pp', '.pp'] },
  hoe: { tool: true, rows: ['', '.........h', '..mLLsLLmcm', '..mLm...h', '..mLm...h', '..mMM..h', '...M...h', '......h', '......h', '.....h', '.....h', '....h', '....h', '...h', '...h'] },
  helmet: { rows: ['', '', '', '....mmmmmmmm', '...mLLLLLLLLm', '..mLLmmmmmmLLm', '..mLm......mMm', '..mMm......mMm', '..mMm......mMm', '..mmm......mmm'] },
  chestplate: { rows: ['', '..mmm......mmm', '.mLLmm....mmLLm', '.mLLLmmmmmmLLLm', '.mmLLLLLLLLLLmm', '...mLLLLLLLLm', '...mLLLLLLLLm', '...mLLLLLLLLm', '...mMMMMMMMMm', '...mMMMMMMMMm', '...mmmmmmmmmm'] },
  leggings: { rows: ['', '...mmmmmmmmmm', '...mLLLLLLLLm', '...mLLLmmLLLm', '...mLLm..mLLm', '...mLLm..mLLm', '...mLLm..mLLm', '...mMMm..mMMm', '...mMMm..mMMm', '...mmmm..mmmm'] },
  boots: { rows: ['', '', '', '...mmm....mmm', '...mLm....mLm', '...mLm....mLm', '...mLm....mLm', '..mLLm...mLLm', '..mMMm...mMMm', '.mMMMm..mMMMm', '.mmmmm..mmmmm'] },
};

// ---- gear sprites (shears, bow and its pulled frames, arrow, shield), drawn as character grids by code
// and painted with paintOutlined, so they get the same dark outline and top-left light as the rest.
type Grid = string[][];
const grid = (): Grid => Array.from({ length: T }, () => new Array(T).fill('.'));
const rowsOf = (g: Grid) => g.map(r => r.join(''));
const plot = (g: Grid, x: number, y: number, ch: string) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < T && y < T) g[y][x] = ch; };
function line(g: Grid, x0: number, y0: number, x1: number, y1: number, ch: string | ((t: number) => string)) {
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 2));
  for (let i = 0; i <= n; i++) { const t = i / n; plot(g, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, typeof ch === 'string' ? ch : ch(t)); }
}
/** A bow, string up-right to down-left; pull 0 is at rest, 1 to 3 more and more drawn (with an arrow nocked). */
function bowRows(pull: number): string[] {
  const g = grid();
  const k = pull * 0.55; // the tips bend in toward the archer as the string comes back
  const ax = 14 - k, ay = 1 + k, bx = 1 + k, by = 14 - k; // limb tips
  const cx = 0.4, cy = 0.4; // bezier control: keeps the grip at about (4, 4) however far it's drawn
  // string first, so the wood draws over it at the tips
  const nx = 7.5 + pull * 1.3, ny = 7.5 + pull * 1.3; // nocking point
  if (pull) { line(g, ax, ay, nx, ny, 's'); line(g, nx, ny, bx, by, 's'); }
  else line(g, ax, ay, bx, by, 's');
  if (pull) {
    // the arrow: shaft from the nock past the grip, stone tip, two feathers at the nock
    const tx = Math.max(2, nx - 9.5), ty = Math.max(2, ny - 9.5);
    line(g, nx, ny, tx + 1, ty + 1, 'a');
    plot(g, tx, ty, 'T'); plot(g, tx + 1, ty, 't'); plot(g, tx, ty + 1, 't');
    plot(g, nx - 1, ny, 'f'); plot(g, nx, ny - 1, 'f'); plot(g, nx - 2, ny - 0, 'F'); plot(g, nx, ny - 2, 'F');
  }
  // the limbs: a 2 px curve, lit on its outer (up-left) side
  for (let i = 0; i <= 60; i++) {
    const t = i / 60, u = 1 - t;
    const x = u * u * ax + 2 * u * t * cx + t * t * bx;
    const y = u * u * ay + 2 * u * t * cy + t * t * by;
    const grip = Math.abs(t - 0.5) < 0.09;
    plot(g, x, y, grip ? 'g' : 'w');
    plot(g, x - 0.6, y - 0.6, grip ? 'G' : t < 0.08 || t > 0.92 ? 'w' : 'W');
  }
  return rowsOf(g);
}
function arrowRows(): string[] {
  const g = grid();
  line(g, 3, 12, 11, 4, 'a');
  // stone tip
  plot(g, 12, 3, 'T'); plot(g, 13, 2, 'T'); plot(g, 11, 3, 't'); plot(g, 12, 4, 't'); plot(g, 12, 2, 'T'); plot(g, 13, 3, 't'); plot(g, 11, 4, 'a');
  // fletching
  for (const [x, y, c] of [[2, 12, 'f'], [1, 12, 'F'], [3, 13, 'f'], [3, 14, 'F'], [2, 11, 'f'], [4, 12, 'F'], [1, 13, 'f'], [2, 14, 'f'], [0, 13, 'F'], [2, 13, 'n']] as [number, number, string][]) plot(g, x, y, c);
  return rowsOf(g);
}
function shieldRows(): string[] {
  const g = grid();
  const half = (y: number) => (y <= 8 ? 6 : y === 9 ? 5.5 : y === 10 ? 5 : y === 11 ? 4 : y === 12 ? 3 : y === 13 ? 2 : 1);
  const inside = (x: number, y: number) => y >= 1 && y <= 14 && Math.abs(x + 0.5 - 8) <= half(y);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    if (!inside(x, y)) continue;
    const edge = !inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1);
    if (edge) { g[y][x] = !inside(x + 1, y) || !inside(x, y + 1) ? 'I' : 'i'; continue; }
    const col = (x - 2) % 3;
    g[y][x] = col === 2 ? 'c' : ((x - 2) / 3 | 0) % 2 ? 'b' : 'a';
    if (y === 2 && col !== 2) g[y][x] = 'A'; // light on the top edge of the planks
  }
  // an iron band across the middle with rivets
  for (let x = 0; x < T; x++) if (g[9][x] !== '.' && g[9][x] !== 'i' && g[9][x] !== 'I') g[9][x] = x % 3 === 1 ? 'r' : 'j';
  // GambleCraft's lucky sparkle: a four-pointed gold star above the band
  const star: [number, number, string][] = [[7, 2, 'y'], [8, 2, 'y'], [7, 3, 'y'], [8, 3, 'Y'], [5, 5, 'y'], [6, 5, 'y'], [9, 5, 'Y'], [10, 5, 'Y'],
    [6, 4, 'y'], [7, 4, 'z'], [8, 4, 'y'], [9, 4, 'Y'], [6, 6, 'Y'], [7, 6, 'y'], [8, 6, 'Y'], [9, 6, 'Y'], [7, 5, 'z'], [8, 5, 'y'], [7, 7, 'Y'], [8, 7, 'Y']];
  for (const [x, y, c] of star) g[y][x] = c;
  return rowsOf(g);
}
function shearsRows(): string[] {
  const g = grid();
  // two blades opening in a V from the pivot, each a light edge over a darker back
  line(g, 7, 8, 10, 1, 'm'); line(g, 8, 8, 11, 1, 'M'); plot(g, 10, 1, 'L'); plot(g, 9, 3, 'L');
  line(g, 8, 9, 14, 5, 'm'); line(g, 8, 10, 14, 6, 'M'); plot(g, 14, 5, 'L'); plot(g, 12, 6, 'L');
  plot(g, 8, 9, 'p');
  // two ring handles below the pivot, apart from each other
  line(g, 7, 9, 5, 10, 'R'); line(g, 8, 10, 8, 11, 'R');
  for (const [cx, cy] of [[3, 11.5], [8, 13]]) for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const d = Math.hypot(x - cx, y - cy);
    if (d >= 0.8 && d < 1.9) g[y][x] = x + y > cx + cy + 0.5 ? 'R' : 'r';
  }
  return rowsOf(g);
}
const BOW_PAL = { w: '#9a6634', W: '#d29a58', g: '#5a3424', G: '#7c4c34', s: '#ece6d6', a: '#b88a52', T: '#8e8e96', t: '#5c5c66', f: '#f4f4f0', F: '#d8443a' };
const GEAR_ART: Record<string, Art> = {
  shears: { rows: shearsRows(), pal: { L: '#ffffff', m: '#cdd2de', M: '#8c93a8', D: '#5e6478', d: '#70788c', p: '#f2c84a', r: '#d8483e', R: '#962c24' }, outline: '#24202a' },
  bow: { rows: bowRows(0), pal: BOW_PAL, outline: '#2e1c0e' },
  bow_pull_1: { rows: bowRows(1), pal: BOW_PAL, outline: '#2e1c0e' },
  bow_pull_2: { rows: bowRows(2), pal: BOW_PAL, outline: '#2e1c0e' },
  bow_pull_3: { rows: bowRows(3), pal: BOW_PAL, outline: '#2e1c0e' },
  arrow: { rows: arrowRows(), pal: { a: '#b88a52', T: '#9a9aa4', t: '#5c5c66', f: '#f4f4f0', F: '#d8443a', n: '#7a5030' }, outline: '#2a1e14' },
  shield: { rows: shieldRows(), pal: { i: '#e2e4ec', I: '#8a90a2', a: '#b47c42', A: '#d29a5c', b: '#9a6434', c: '#6e4422', j: '#a4aab8', r: '#e8eaf2', y: '#ffd84a', Y: '#d89a1c', z: '#fff6c0' }, outline: '#2a1a0c' },
};
Object.assign(ITEM_ART, GEAR_ART);
// ---- candy and the Good Witch's boost potions (witch.ts, boosts.ts), drawn on grids like the gear
/** A round flask with a cork; the liquid (m/L/M, the item's tint) fills its belly. `fill` false: an empty bottle. */
function flaskRows(fill: boolean): string[] {
  const g = grid();
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const d = Math.hypot(x + 0.5 - 8, y + 0.5 - 10.5);
    if (d < 4.9) {
      const edge = d > 3.9;
      if (edge) g[y][x] = 'g';
      else if (fill && y >= 8) g[y][x] = x + y < 15 ? 'L' : x - y > -2 ? 'M' : 'm';
      else g[y][x] = 'e';
    }
  }
  for (let y = 3; y <= 6; y++) { plot(g, 6, y, 'g'); plot(g, 9, y, 'g'); plot(g, 7, y, 'e'); plot(g, 8, y, 'e'); }
  for (let x = 6; x <= 9; x++) { plot(g, x, 1, 'c'); plot(g, x, 2, x < 8 ? 'c' : 'C'); }
  plot(g, 5, 9, 'w'); plot(g, 5, 10, 'w'); plot(g, 6, 8, 'w'); // a glint on the glass
  if (fill) { plot(g, 9, 11, 'w'); plot(g, 7, 13, 'w'); } // little bubbles in the brew
  return rowsOf(g);
}
const FLASK_PAL = { g: '#d8eef6', e: '#9cc4d4', c: '#c8925a', C: '#8a5a30', w: '#ffffff' };
function caneRows(): string[] {
  const g = grid();
  // the hook at the top, then a straight stem down to the left
  const pts: [number, number][] = [];
  for (let a = Math.PI; a >= -0.2; a -= 0.12) pts.push([9.5 + Math.cos(a) * 3, 5 - Math.sin(a) * 3]);
  for (let t = 0; t <= 1; t += 0.06) pts.push([6.5 - t * 3.5, 5 + t * 9.5]);
  pts.forEach(([x, y], i) => { const ch = Math.floor(i / 3) % 2 ? 'r' : 'w'; plot(g, x, y, ch); plot(g, x + 1, y, ch === 'r' ? 'R' : 'W'); });
  return rowsOf(g);
}
function lollyRows(): string[] {
  const g = grid();
  line(g, 9, 9, 13, 14, 's');
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const dx = x + 0.5 - 6.5, dy = y + 0.5 - 6.5, d = Math.hypot(dx, dy);
    if (d > 5.2) continue;
    g[y][x] = Math.floor((Math.atan2(dy, dx) + d * 0.9) / (Math.PI / 3) + 12) % 2 ? 'p' : 'y';
  }
  plot(g, 4, 3, 'w'); plot(g, 3, 4, 'w');
  return rowsOf(g);
}
function chocRows(): string[] {
  const g = grid();
  for (let y = 3; y <= 12; y++) for (let x = 2; x <= 13; x++) {
    if (x >= 8) { g[y][x] = y === 3 || x === 8 ? 'B' : (y === 7 || y === 8) ? 'y' : 'b'; continue; } // the wrapper with a gold band
    const lx = (x - 2) % 3, ly = (y - 3) % 3;
    g[y][x] = lx === 0 || ly === 0 ? 'K' : lx === 1 && ly === 1 ? 'H' : 'k';
  }
  return rowsOf(g);
}
function gumRows(): string[] {
  const g = grid();
  for (let y = 4; y <= 13; y++) for (let x = 2; x <= 13; x++) {
    const dx = (x + 0.5 - 8) / 5.6, dy = (y + 0.5 - 13) / 8.6;
    if (dx * dx + dy * dy > 1 || y > 13) continue;
    g[y][x] = y === 13 ? 'M' : x < 6 && y < 9 ? 'L' : x > 10 ? 'M' : 'm';
  }
  for (const [x, y] of [[6, 7], [9, 6], [8, 10], [11, 9], [5, 11], [10, 12]]) plot(g, x, y, 'w'); // sugar
  return rowsOf(g);
}
function cupcakeRows(): string[] {
  const g = grid();
  for (let y = 9; y <= 14; y++) for (let x = 3 + (y - 9) * 0.4; x <= 12 - (y - 9) * 0.4; x++) plot(g, x, y, Math.round(x) % 2 ? 'a' : 'A'); // the paper case
  for (let y = 3; y <= 8; y++) for (let x = 2; x <= 13; x++) {
    const dx = (x + 0.5 - 8) / 6, dy = (y + 0.5 - 9) / 6;
    if (dx * dx + dy * dy <= 1) g[y][x] = x + y < 10 ? 'F' : 'f';
  }
  for (const [x, y, c] of [[4, 6, 'b'], [7, 5, 'y'], [10, 6, 'g'], [6, 7, 'g'], [11, 8, 'b'], [9, 4, 'y']] as [number, number, string][]) plot(g, x, y, c);
  plot(g, 8, 1, 'r'); plot(g, 7, 2, 'r'); plot(g, 8, 2, 'R'); plot(g, 9, 0, 's'); // a cherry on top
  return rowsOf(g);
}
const CANDY_ART: Record<string, Art> = {
  potion: { rows: flaskRows(true), pal: FLASK_PAL, outline: '#24303a' },
  bottle: { rows: flaskRows(false), pal: FLASK_PAL, outline: '#24303a' },
  candy_cane: { rows: caneRows(), pal: { r: '#e0303c', R: '#a81e2a', w: '#fbf6f2', W: '#d8d0cc' }, outline: '#3a1418' },
  lollipop: { rows: lollyRows(), pal: { p: '#f0468c', y: '#fad85a', w: '#ffffff', s: '#f4f0e6' }, outline: '#3a1830' },
  chocolate_bar: { rows: chocRows(), pal: { k: '#6c3c24', K: '#4a2614', H: '#8e5634', b: '#d03a4a', B: '#f06070', y: '#ffd24a' }, outline: '#24120a' },
  gumdrop: { rows: gumRows(), pal: { w: '#ffffff' }, outline: '#1e2a14' },
  cupcake: { rows: cupcakeRows(), pal: { a: '#f4a8c8', A: '#d87ea6', f: '#fff6fa', F: '#ffffff', b: '#5ab4f0', y: '#ffd24a', g: '#7ad068', r: '#e8283a', R: '#a8141e', s: '#4a8a2a' }, outline: '#3a1e2a' },
};
Object.assign(ITEM_ART, CANDY_ART);
// home: a paint bucket (paint running over the rim) and a roll of wallpaper, in the item's colour (m)
Object.assign(ITEM_ART, {
  paint_bucket: { rows: ['', '', '...gggggggg', '..g........g', '..g........g', '..LLmmLmmmmm', '..smmmmmmmMs', '..smmmmmmmMs', '..ssmssssmss', '...smssssms', '...sssssssm', '....ssssss', '....ssssss'],
    pal: { g: '#8a8a92', s: '#c8c8d0' }, outline: '#2c2c34' },
  wallpaper_roll: { rows: ['', '', '', '..mmmmmmmmmw', '.mLLmmLmmmwWw', '.mmmmmmmmmwWw', '.mLmmmLmmmwWw', '.MmmmmmmmMwWw', '..MMMMMMMMMw', '..........mm', '..........mL', '..........mm', '..........mL'],
    pal: { w: '#f4efe2', W: '#c9bfa6' }, outline: '#3a2e22' },
});
// ---- farming item sprites (farming.ts): vegetables, seeds, sugar, berries, an egg
const FARM_ART: Record<string, Art> = {
  carrot: { rows: ['', '..........g.g', '.........gGgg', '..........gGg', '.........ooGg', '........oOoo', '.......oOoo', '......oOoo', '.....oOoo', '....oOoo', '...oOoo', '..oOo', '..oo'],
    pal: { o: '#f08a2a', O: '#ffbe6a', g: '#4ab03a', G: '#2a7a2a' }, outline: '#5a2a0a' },
  potato: { rows: ['', '', '', '.....pppp', '...ppPPpppp', '..pPPpppppdp', '..pPppkppppd', '..ppppppppkd', '..pkppppppdd', '...pppppddd', '.....dddd'],
    pal: { p: '#c8a060', P: '#e8cc90', k: '#7a5a30', d: '#a07840' }, outline: '#4a3018' },
  baked_potato: { rows: ['', '', '', '.....pppp', '...ppPybppp', '..pPPyyybppd', '..pPpyYybppd', '..pppbyybpkd', '..pkppbbppdd', '...pppppddd', '.....dddd'],
    pal: { p: '#c88a40', P: '#e8b060', k: '#6a4020', d: '#9a6428', y: '#ffe070', Y: '#fff4b0', b: '#f0d8a0' }, outline: '#3a2410' },
  pumpkin_seeds: { rows: ['', '', '', '', '', '....ss....s', '...sSs...sSs', '...ss.....s', '.......s', '......sSs.s', '..s...ss.sSs', '.sSs......s', '..s'], pal: { s: '#e8d8a0', S: '#fff4cc' }, outline: '#6a5a30' },
  melon_seeds: { rows: ['', '', '', '', '', '....ss....s', '...sSs...sSs', '...ss.....s', '.......s', '......sSs.s', '..s...ss.sSs', '.sSs......s', '..s'], pal: { s: '#3a2a1a', S: '#7a6450' }, outline: '#1a1208' },
  sugar: { rows: ['', '', '', '', '', '', '', '.......w', '.....wwWww', '....wWwwwww', '...wwwwWwwww', '..wwwWwwwwwwW', '..wwwwwwwWwww'], pal: { w: '#f4f4f8', W: '#c8ccd8' }, outline: '#8a8aa0' },
  berries: { rows: ['', '', '.......g', '......gGg', '.....g.g', '....rr.rr', '...rRrrRrr', '...rrrrrrr', '..rr.rrrr', '.rRrr.rRr', '.rrrr.rrr', '..rr...r'], pal: { r: '#d82438', R: '#ff8a9a', g: '#4a9a3a', G: '#2a6a2a' }, outline: '#4a0a14' },
  egg: { rows: ['', '', '', '......ee', '.....eEee', '....eEeeee', '....eEeeee', '...eeeeeeee', '...eeeeeeed', '...eeeeeedd', '....eeeedd', '.....dddd'], pal: { e: '#f4ead4', E: '#ffffff', d: '#d8c8a8' }, outline: '#7a6a50' },
};
Object.assign(ITEM_ART, FARM_ART);
/** More item sprites from elsewhere (horses.ts: saddle, horse armour), added before any icon is drawn. */
export type ItemArt = Art;
export function addItemArt(arts: Record<string, Art>) { Object.assign(ITEM_ART, arts); }
// the wardrobe: cotton, its seeds and every piece of clothing (clothesData.ts), outlined like the gear
ITEM_ART.cotton_seeds = { rows: ['', '', '', '', '', '', '....s...s', '..s...S....s', '.....s..S', '...S......s', '......s..s', '....s....S'], pal: { s: '#f0ead8', S: '#8a6a44' } };
ITEM_ART.cotton_ball = { rows: ['', '', '', '.....wwww', '...wwWwwwww', '..wwwwwwWwww', '..wWwwwwwwwW', '..wwwwwWwwww', '...wwwwwwwW', '....kwwwwk', '.....kkkk'], pal: { w: '#fbfaf6', W: '#dcd8d0', k: '#7a5a34' }, outline: '#8a8478' };
for (const [k, a] of Object.entries(CLOTH_ART)) ITEM_ART[`cloth_${k}`] = { rows: a.rows, pal: a.pal, outline: '#2a2030' };
/** A 16 px sprite canvas by art name (the bow's pulled frames in first person). */
export function spriteCanvas(name: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = T;
  const art = ITEM_ART[name];
  if (art) drawItemSprite(c.getContext('2d')!, art, '#c8c8d0');
  return c;
}
const HANDLE = { h: '#8a6a3a', H: '#5a4020' };
const iconCache = new Map<number | string, string>();
/** Item picture size: twice the tile size, so a cube icon's faces show every pixel of their tiles. */
let ICON = 32;

interface ToolMat { ramp: RGB[]; out: RGB; outLit: RGB; spec: RGB; look: 'wood' | 'stone' | 'metal' | 'gem' }
// Each ramp runs dark to light with its hue drifting: warm shadows for wood and gold, blue-grey for iron
// and stone, deep blue for glimmer, lights leaning to warm white.
const TOOL_MATS: Record<string, ToolMat> = {
  wood: { ramp: [[112, 72, 36], [158, 110, 58], [198, 150, 88], [224, 184, 120], [242, 212, 156]], out: [52, 32, 14], outLit: [118, 80, 40], spec: [250, 230, 184], look: 'wood' },
  stone: { ramp: [[70, 70, 78], [98, 98, 106], [128, 127, 132], [158, 156, 156], [188, 186, 182]], out: [32, 32, 40], outLit: [74, 74, 82], spec: [214, 212, 206], look: 'stone' },
  iron: { ramp: [[88, 94, 112], [130, 136, 152], [172, 176, 190], [208, 210, 220], [234, 236, 242]], out: [38, 40, 54], outLit: [86, 90, 106], spec: [255, 255, 255], look: 'metal' },
  gold: { ramp: [[156, 80, 18], [208, 126, 24], [238, 176, 38], [252, 212, 72], [255, 236, 144]], out: [92, 42, 10], outLit: [156, 88, 24], spec: [255, 253, 228], look: 'metal' },
  glimmer: { ramp: [[26, 84, 132], [36, 134, 180], [60, 186, 222], [122, 226, 246], [198, 248, 255]], out: [14, 44, 76], outLit: [30, 92, 132], spec: [255, 255, 255], look: 'gem' },
};
// the wooden handle: a light core with grain, a mid-brown lit edge and a near-black shaded edge
const HANDLE_RAMP: RGB[] = [[96, 64, 34], [128, 88, 48], [156, 112, 64], [178, 134, 82]];
const HANDLE_OUT: RGB = [40, 26, 14], HANDLE_OUT_LIT: RGB = [86, 58, 30];
const GRIP: RGB[] = [[96, 58, 42], [64, 38, 28]];
const LASH: RGB[] = [[214, 196, 150], [160, 140, 100]];
const TOOL_SOLID = 'hmLMscgwp', TOOL_HEAD = 'mLMscgp';

/** Paint a tool mask: shaded head in its material, a grained wooden handle, outlined all round
 *  (a lighter outline on the side the light comes from, top-left). */
function paintTool(g: P, rows: string[], mat: ToolMat, seed: number) {
  const r = rng(seed);
  const grid: string[] = [];
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const ch = rows[y]?.[x] ?? '.'; grid.push(TOOL_SOLID.includes(ch) ? ch : '.'); }
  const get = (x: number, y: number) => (x < 0 || y < 0 || x >= T || y >= T ? '.' : grid[y * T + x]);
  const solid = (x: number, y: number) => get(x, y) !== '.';
  if (mat.look === 'stone') {
    // knapped stone: chip a couple of pixels off the head's lower edge
    for (let i = 0, n = 0; i < T * T && n < 2; i++) {
      const x = i % T, y = (i / T) | 0;
      if (grid[i] === 'm' && !solid(x, y + 1) && solid(x - 1, y) && solid(x + 1, y) && r() < 0.3) { grid[i] = '.'; n++; }
    }
  }
  const d = g.createImageData(T, T), D = d.data;
  const put = (x: number, y: number, c: RGB) => { const i = (y * T + x) * 4; D[i] = c[0]; D[i + 1] = c[1]; D[i + 2] = c[2]; D[i + 3] = 255; };
  const R = mat.ramp;
  let hi = 0; // handle pixels seen, top to bottom
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const ch = get(x, y);
    if (ch === '.') {
      const n = [get(x - 1, y), get(x + 1, y), get(x, y - 1), get(x, y + 1)];
      if (n.every(c => c === '.')) continue;
      const head = n.some(c => c !== '.' && TOOL_HEAD.includes(c)), lit = n[0] === '.' && n[2] === '.';
      put(x, y, head ? (lit ? mat.outLit : mat.out) : lit ? HANDLE_OUT_LIT : HANDLE_OUT);
      continue;
    }
    if (ch === 'h') {
      // grain: mostly the light core, a darker stretch every few pixels, the odd knot, a dark worn end
      const q = r();
      const below = solid(x, y + 1) || solid(x - 1, y + 1) || solid(x + 1, y + 1);
      put(x, y, !below ? HANDLE_RAMP[0] : q < 0.1 ? HANDLE_RAMP[0] : hi % 3 === 2 ? HANDLE_RAMP[1] : q > 0.8 ? HANDLE_RAMP[3] : HANDLE_RAMP[2]);
      hi++;
      continue;
    }
    if (ch === 'w') { put(x, y, GRIP[((x - y) >> 1) & 1]); continue; }
    if (ch === 'c' && mat.look === 'stone') { put(x, y, LASH[(x + y) & 1]); continue; } // twine lashing
    if (ch === 'c' && mat.look === 'wood') { put(x, y, HANDLE_RAMP[1]); continue; }
    if (ch === 's') { put(x, y, mat.spec); continue; }
    // head: bevel from the shape (lit where open up/left, dark where open down/right), then the material
    let lv = 2;
    if (!solid(x, y - 1) || !solid(x - 1, y)) lv++;
    if (!solid(x, y + 1) || !solid(x + 1, y)) lv--;
    if (ch === 'L') lv++; else if (ch === 'M' || ch === 'c') lv--;
    if (mat.look === 'wood') { if ((x + 2 * y) % 5 === 0) lv--; } // grain across the head
    else if (mat.look === 'stone') { const q = r(); if (q < 0.22) lv--; else if (q > 0.88) lv++; } // speckle
    else if (mat.look === 'gem' && ch === 'm') lv += ((x - y + 32) >> 1) % 2 ? 0 : -1; // facets
    put(x, y, R[Math.max(0, Math.min(R.length - 1, lv))]);
  }
  if (mat.look === 'gem') for (let i = 0, n = 0; i < 40 && n < 1; i++) { const x = Math.floor(r() * T), y = Math.floor(r() * T); if (get(x, y) === 'm' && !solid(x, y - 1)) { put(x, y, mat.spec); n++; } }
  g.putImageData(d, 0, 0);
}
/** Plain sprites with an optional outline round them. */
function paintOutlined(g: P, rows: string[], pal: Record<string, string>, outline: string) {
  const at2 = (x: number, y: number) => (x < 0 || y < 0 || x >= T || y >= T ? '.' : rows[y]?.[x] ?? '.');
  g.fillStyle = outline;
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    if (pal[at2(x, y)]) continue;
    if (pal[at2(x - 1, y)] || pal[at2(x + 1, y)] || pal[at2(x, y - 1)] || pal[at2(x, y + 1)]) g.fillRect(x, y, 1, 1);
  }
  sprite(g, rows, pal);
}

type Art = { rows: string[]; pal?: Record<string, string>; tool?: boolean; outline?: string };
function drawItemSprite(g: P, art: Art, tint: string, mat?: string) {
  if (art.tool) {
    let seed = 5;
    for (const ch of (mat ?? '') + tint) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
    paintTool(g, art.rows, TOOL_MATS[mat ?? ''] ?? TOOL_MATS.wood, seed);
    return;
  }
  const pal: Record<string, string> = { ...HANDLE, m: tint, M: shade(tint, -0.3), L: shade(tint, 0.45), ...(art.pal ?? {}) };
  if (art.outline) paintOutlined(g, art.rows, pal, art.outline);
  else sprite(g, art.rows.map(r => r.padEnd(16, '.')), pal);
}
/** Tools are named `<material>_<kind>` (wood_pick, glimmer_sword...). */
const toolMat = (id: number) => { const d = itemDef(id); return d.tool ? d.key.slice(0, d.key.lastIndexOf('_')) : undefined; };

/** Draw a block as a little 3D cube (top, left and right faces). */
function drawBlockIcon(g: P, id: number, meta = 0) {
  if (drawShapeIcon(g, id, meta)) return;
  const d = block(id);
  const f = VARIES[id] ? metaTiles(id, meta) : faceTiles(id);
  if (d.shape === 'cross' || d.shape === 'torch' || d.shape === 'crop' || d.shape === 'door') {
    g.drawImage(tileCanvases.get(d.shape === 'door' ? 'door_top' : f[2])!, 0, 0, ICON, ICON);
    return;
  }
  const s = ICON / 2, h = d.shape === 'slab' || d.shape === 'bed' ? 0.5 : 1, T = R;
  const top = tileCanvases.get(f[2])!, left = tileCanvases.get(f[4])!, right = tileCanvases.get(f[0])!;
  const yTop = (1 - h) * s * 0.9;
  // top face
  g.save(); g.setTransform(s / T, s / T / 2, -s / T, s / T / 2, s, yTop + 1); g.drawImage(top, 0, 0); g.restore();
  // left face
  g.save(); g.setTransform(s / T, s / T / 2, 0, (s * h) / T, 0, yTop + s / 2 + 1); g.drawImage(left, 0, 0, T, T); g.restore();
  g.fillStyle = 'rgba(0,0,0,0.18)'; g.beginPath(); g.moveTo(0, yTop + s / 2 + 1); g.lineTo(s, yTop + s + 1); g.lineTo(s, yTop + s + 1 + s * h); g.lineTo(0, yTop + s / 2 + 1 + s * h); g.fill();
  // right face
  g.save(); g.setTransform(s / T, -s / T / 2, 0, (s * h) / T, s, yTop + s + 1); g.drawImage(right, 0, 0, T, T); g.restore();
  g.fillStyle = 'rgba(0,0,0,0.35)'; g.beginPath(); g.moveTo(s, yTop + s + 1); g.lineTo(2 * s, yTop + s / 2 + 1); g.lineTo(2 * s, yTop + s / 2 + 1 + s * h); g.lineTo(s, yTop + s + 1 + s * h); g.fill();
}

/** A data URL picture of an item, for menus and the hotbar. */
export function iconURL(id: number, d?: number): string {
  ensureAtlas();
  // clothes: the stack's d is its colour
  const cl = !isBlockItem(id) ? itemDef(id).cloth : undefined;
  const tint = cl ? `#${CLOTH_COLORS[d ?? -1]?.hex.toString(16).padStart(6, '0') ?? ''}` : '';
  const ck = cl && tint.length > 1 ? `${id}:${tint}` : id;
  const hit = iconCache.get(ck);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = c.height = ICON;
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  const pd = itemDef(id);
  if (isBlockItem(id)) drawBlockIcon(g, id);
  else if (pd.places && pd.placeMeta !== undefined) drawBlockIcon(g, pd.places, pd.placeMeta); // coloured furniture and walls
  else {
    const def = itemDef(id);
    const art = ITEM_ART[def.icon];
    const small = document.createElement('canvas'); small.width = small.height = T;
    const sg = small.getContext('2d')!;
    if (art) drawItemSprite(sg, art, tint.length > 1 ? tint : def.tint ?? clothTint(id), toolMat(id));
    g.drawImage(small, 0, 0, ICON, ICON);
  }
  const url = c.toDataURL();
  iconCache.set(ck, url);
  return url;
}
/** Shapes whose dropped item and held item show the little 3D picture instead of a flat tile. */
const FURNITURE_ICON = new Set(['table', 'chair', 'couch', 'nightstand', 'desk']);
/** A piece of clothing's own colour (no dye yet). */
function clothTint(id: number) {
  const cl = itemDef(id).cloth;
  return cl ? `#${CLOTH_COLORS[CLOTHES[cl.i].color].hex.toString(16).padStart(6, '0')}` : '#c8c8d0';
}
/** The 16x16 sprite canvas of an item (for dropped items and the held item). */
export function itemCanvas(id: number): HTMLCanvasElement {
  ensureAtlas();
  const c = document.createElement('canvas');
  c.width = c.height = isBlockItem(id) ? R : LO;
  const g = c.getContext('2d')!;
  const pd = itemDef(id);
  if (isBlockItem(id) && FURNITURE_ICON.has(block(id).shape)) { c.width = c.height = ICON; drawBlockIcon(c.getContext('2d')!, id); }
  else if (isBlockItem(id)) g.drawImage(tileCanvases.get(faceTiles(id)[4])!, 0, 0, R, R);
  else if (pd.places && pd.placeMeta !== undefined) { c.width = c.height = ICON; drawBlockIcon(c.getContext('2d')!, pd.places, pd.placeMeta); }
  else { const def = itemDef(id); const art = ITEM_ART[def.icon]; if (art) drawItemSprite(g, art, def.tint ?? clothTint(id), toolMat(id)); }
  return c;
}
export const tileCanvas = (name: string) => tileCanvases.get(name)!;
/** The atlas, built at the chosen detail the first time it's needed. */
export const atlasCanvas = () => { ensureAtlas(); return atlas; };
/** How many tiles the atlas holds (it has room for COLS * COLS). */
export const tileCount = () => tiles.size;
export { mix };

// rails (rails.ts): cut-out track tiles, the rails running along the tile
for (const [name, kind] of [['rail', 'rail'], ['rail_boost', 'boost'], ['rail_brake', 'brake']] as const) {
  hdtile(name, r => { const im = newImg(); paintRailTile(kind, T, r, (x, y, c, a = 255) => setp(im, x, y, c, a)); return im; });
}

/** Tiles drawn in other files (oceanArt.ts), appended after these: `make(T, r)` returns T x T RGBA floats for any T
 *  (painted at TILE_RES, shrunk for Normal detail). Call while modules load, before the atlas is built. */
export function addTile(name: string, make: (size: number, r: () => number) => Float32Array) { hdtile(name, r => make(T, r)); }
// make sure every block's textures exist (once every file has added its tiles)
setTimeout(() => { for (const d of BLOCKS) if (d) for (const n of faceTiles(d.id)) if (!tiles.has(n)) console.warn('block', d.key, 'missing tile', n); }, 0);
