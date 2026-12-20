// All of GambleCraft's art, drawn in code: 16x16 block tiles packed into one atlas, plus item icons.

import { B, BLOCKS, block, WALLPAPER, WOOL_COLORS } from './blocks';
import { itemDef, isBlockItem, PAINT_HEX } from './items';
import { rng } from './noise';
import { CLOTH_ART, CLOTH_COLORS, CLOTHES } from './clothesData';

const T = 16;
const COLS = 32; // room for 1024 tiles (a 512 px atlas)
export const atlas = document.createElement('canvas');
atlas.width = atlas.height = T * COLS;
const actx = atlas.getContext('2d')!;
const tiles = new Map<string, number>();
const tileCanvases = new Map<string, HTMLCanvasElement>();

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
function tile(name: string, paint: (g: P, r: () => number) => void) {
  const c = document.createElement('canvas');
  c.width = c.height = T;
  const g = c.getContext('2d')!;
  let seed = 7;
  for (let i = 0; i < name.length; i++) seed = (seed * 31 + name.charCodeAt(i)) >>> 0;
  paint(g, rng(seed));
  const idx = tiles.size;
  tiles.set(name, idx);
  tileCanvases.set(name, c);
  actx.drawImage(c, (idx % COLS) * T, Math.floor(idx / COLS) * T);
}
const px = (g: P, x: number, y: number, c: string) => { g.fillStyle = c; g.fillRect(x, y, 1, 1); };
/** Fill with speckled shades of a base colour. */
function speckle(g: P, r: () => number, base: string, amt = 0.12) {
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) px(g, x, y, shade(base, (r() - 0.5) * 2 * amt));
}
function blobs(g: P, r: () => number, color: string, n: number, size = 2) {
  for (let i = 0; i < n; i++) {
    const x = Math.floor(r() * (T - size)), y = Math.floor(r() * (T - size));
    for (let a = 0; a < size; a++) for (let b = 0; b < size; b++) if (r() > 0.25) px(g, x + a, y + b, shade(color, (r() - 0.5) * 0.3));
  }
}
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
const imgs = new Map<string, Img>();
/** A tile painted as a pixel buffer (kept so later tiles can build on it). */
function ptile(name: string, make: (r: () => number) => Img) {
  tile(name, (g, r) => {
    const im = make(r);
    imgs.set(name, im);
    const d = g.createImageData(T, T);
    d.data.set(im);
    g.putImageData(d, 0, 0);
  });
}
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
    const dx = r() > 0.5 ? 1 : -1, dy = r() > 0.5 ? 1 : -1, L = len + Math.floor(r() * 3);
    for (let s = 0; s < L; s++) {
      tweak(im, x, y, dark * (s === 0 || s === L - 1 ? 0.55 : 1));
      if (r() > 0.6) tweak(im, x + 1, y + 1, lit);
      const q = r();
      if (q < 0.4) x += dx; else if (q < 0.8) y += dy; else { x += dx; y += dy; }
    }
  }
}

// ---------------------------------------------------------------- terrain
const DIRT: RGB = [136, 92, 60], DIRT_RED: RGB = [150, 94, 56], CLOD: RGB = [96, 62, 40];
const GRASS: RGB = [90, 170, 64], GRASS_YEL: RGB = [140, 182, 60], GRASS_BLUE: RGB = [58, 150, 86];
const SNOW: RGB = [242, 246, 252], SNOW_SH: RGB = [206, 220, 240];
function dirtImg(r: () => number): Img {
  const im = newImg(), lo = fbm(r, [[4, 0.7], [8, 0.3]]), hue = vnoise(r, 2), fine = vnoise(r, 16), clod = vnoise(r, 8);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x;
    let c = lerpc(DIRT, DIRT_RED, clamp01(hue[k] * 0.6 + 0.4));
    if (clod[k] < -0.5) c = lerpc(c, CLOD, clamp01((-0.5 - clod[k]) * 2.2) * 0.7);
    setp(im, x, y, tone(c, lo[k] * 0.07 + fine[k] * 0.07));
  }
  // small pebbles with a lit top-left and a shadow below
  for (let i = 0; i < 6; i++) {
    const x = Math.floor(r() * T), y = Math.floor(r() * T), big = i < 2;
    const p: RGB = lerpc([146, 130, 110], [120, 104, 88], r());
    setp(im, x, y, tone(p, 0.1));
    if (big) { setp(im, x + 1, y, tone(p, -0.04)); tweak(im, x, y + 1, -0.2); tweak(im, x + 1, y + 1, -0.2); }
    else tweak(im, x + (r() > 0.5 ? 1 : 0), y + 1, -0.16);
  }
  return im;
}
function grassImg(r: () => number): Img {
  const im = newImg(), lo = fbm(r, [[2, 0.5], [4, 0.35], [8, 0.15]]), hue = vnoise(r, 4);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x, h = hue[k];
    const c = h > 0 ? lerpc(GRASS, GRASS_YEL, h * 0.75) : lerpc(GRASS, GRASS_BLUE, -h * 0.7);
    setp(im, x, y, tone(c, lo[k] * 0.08 + (r() - 0.5) * 0.11));
  }
  // blade tips: a lit pixel with a shaded one under it
  for (let i = 0; i < 26; i++) { const x = Math.floor(r() * T), y = Math.floor(r() * T); tweak(im, x, y, 0.13); tweak(im, x, y + 1, -0.12); }
  return im;
}
/** Side of a covered dirt block: an irregular overhanging edge of `top` colours over dirt. */
function overhangImg(r: () => number, cover: (x: number, y: number, edge: boolean) => RGB): Img {
  const im = copyOf('dirt'), edge = vnoise(r, 8, 1), drip = vnoise(r, 16, 1);
  for (let x = 0; x < T; x++) {
    let d = Math.round(3.4 + edge[x] * 1.6);
    if (drip[x] > 0.55) d += 1 + (drip[x] > 0.85 ? 1 : 0);
    for (let y = 0; y < d; y++) setp(im, x, y, cover(x, y, y === d - 1));
    tweak(im, x, d, -0.32); tweak(im, x, d + 1, -0.12);
  }
  return im;
}
tile('air', () => {});
ptile('dirt', dirtImg);
ptile('grass_top', grassImg);
ptile('grass_side', r => {
  const top = imgs.get('grass_top')!;
  return overhangImg(r, (x, y, edge) => tone(getp(top, x, y + 5), edge ? -0.2 : -0.04 * y));
});
ptile('snowy_side', r => overhangImg(r, (_x, y, edge) => (edge ? lerpc(SNOW, SNOW_SH, 0.85) : tone(lerpc(SNOW, SNOW_SH, y * 0.12), (r() - 0.5) * 0.03))));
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
function stoneImg(r: () => number, base: RGB, warm: RGB, cool: RGB, strataAmt: number, fineAmt: number, plateN = 0): Img {
  const im = newImg(), strata = vnoise(r, 2, 8), lo = fbm(r, [[4, 0.6], [8, 0.4]]), hue = vnoise(r, 2);
  const pid = plateN ? plates(r, plateN, 2.2) : null, pTone: number[] = [], pEdge: boolean[] = [];
  for (let i = 0; i < plateN; i++) { pTone.push((r() - 0.5) * 0.09); pEdge.push(r() > 0.3); }
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x, h = hue[k];
    let c = h > 0 ? lerpc(base, warm, h * 0.6) : lerpc(base, cool, -h * 0.6);
    let kk = strata[k] * strataAmt + lo[k] * 0.045 + (r() - 0.5) * fineAmt;
    if (lo[k] < -0.5) kk -= 0.08;
    if (pid) {
      // flat plates of rock: each a shade of its own, lit along its top edge, a dark seam under it
      const id = pid[k], up = pid[wrap(y - 1) * T + x], dn = pid[wrap(y + 1) * T + x];
      kk += pTone[id];
      if (up !== id && pEdge[id]) kk += 0.1;
      else if (dn !== id && pEdge[dn]) kk -= 0.15;
    }
    c = toneH(c, kk, COOL_SH);
    setp(im, x, y, c);
  }
  return im;
}
/** Little pits: a dark hole with a lit lip under it. */
function pits(im: Img, r: () => number, n: number, k = -0.3) {
  for (let i = 0; i < n; i++) { const x = Math.floor(r() * T), y = Math.floor(r() * T); tweak(im, x, y, k); tweak(im, x, y + 1, 0.09); if (r() > 0.6) tweak(im, x + 1, y, k * 0.6); }
}
ptile('stone', r => { const im = stoneImg(r, [138, 141, 148], [150, 146, 138], [128, 136, 152], 0.05, 0.07, 7); cracks(im, r, 1, 4, -0.26, 0.08); pits(im, r, 3, -0.22); return im; });
function cobbleImg(r: () => number, n: number, mortar: RGB, stones: RGB[], round: number, gapW: number): Img {
  const im = newImg(), v = voronoi(r, n), fine = vnoise(r, 16), spot = vnoise(r, 8);
  const col: RGB[] = [];
  for (let i = 0; i < n; i++) col.push(toneH(stones[Math.floor(r() * stones.length)], (r() - 0.5) * 0.2, COOL_SH));
  const gap = (x: number, y: number) => v.gap[wrap(y) * T + wrap(x)] < gapW;
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x;
    if (gap(x, y)) {
      // mortar sits deep: darkest right under a stone, where the stone's shadow falls
      const shadow = !gap(x, y - 1) || !gap(x - 1, y) ? -0.22 : 0;
      setp(im, x, y, toneH(mortar, fine[k] * 0.07 + shadow, COOL_SH));
      continue;
    }
    // rounded stones: lit up-left, shaded down-right, a bright lip on the lit rim and a dark one below
    const light = Math.max(-1, Math.min(1, -(v.dx[k] + v.dy[k]) / round));
    let kk = light * 0.15 + fine[k] * 0.06 + spot[k] * 0.04;
    if (gap(x, y - 1) || gap(x - 1, y)) kk += 0.13;
    else if (gap(x, y + 1) || gap(x + 1, y)) kk -= 0.2;
    setp(im, x, y, toneH(col[v.id[k]], kk, COOL_SH));
  }
  return im;
}
ptile('cobble', r => { const im = cobbleImg(r, 9, [70, 72, 80], [[134, 137, 144], [118, 120, 128], [150, 148, 146], [126, 130, 142], [140, 134, 126]], 4.5, 0.9); pits(im, r, 4, -0.18); return im; });
ptile('mossy_cobble', r => {
  const im = copyOf('cobble'), m = fbm(r, [[4, 0.7], [8, 0.3]]);
  const mv = (x: number, y: number) => m[wrap(y) * T + wrap(x)];
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x, c = getp(im, x, y), dark = c[0] < 85; // mortar takes moss first
    const t = m[k] + (dark ? 0.35 : 0);
    if (t > 0.25) {
      // moss cushions: lit where they rise to the top-left, shaded where they fall away
      const slope = (mv(x - 1, y - 1) - mv(x + 1, y + 1)) * -1.2;
      const moss = lerpc([62, 112, 44], [124, 162, 64], clamp01(r() * 0.4 + clamp01(m[k]) * 0.5 + slope * 0.5));
      setp(im, x, y, t < 0.38 ? lerpc(c, moss, 0.5) : toneH(moss, (dark ? -0.15 : 0) + slope * 0.12 + (r() - 0.5) * 0.08, WARM_SH));
    }
  }
  return im;
});
ptile('sand', r => {
  const im = newImg(), lo = fbm(r, [[4, 0.6], [8, 0.4]]), warp = vnoise(r, 4);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x, rip = Math.sin(((x + 2 * y) / T) * Math.PI * 4 + warp[k] * 1.5);
    let kk = rip * 0.035 + lo[k] * 0.045 + (r() - 0.5) * 0.08;
    const q = r();
    if (q < 0.04) kk -= 0.14; else if (q > 0.97) kk += 0.16;
    setp(im, x, y, tone(lerpc([224, 206, 146], [214, 190, 132], clamp01(lo[k] * 0.5 + 0.5)), kk));
  }
  return im;
});
ptile('gravel', r => cobbleImg(r, 17, [72, 68, 66], [[128, 122, 116], [104, 100, 98], [150, 142, 132], [118, 108, 98], [94, 92, 98]], 2.6, 0.7));
ptile('clay', r => {
  const im = newImg(), lo = fbm(r, [[2, 0.5], [4, 0.5]]), band = vnoise(r, 1, 4);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x;
    setp(im, x, y, tone([162, 169, 186], lo[k] * 0.045 + band[k] * 0.03 + (r() - 0.5) * 0.04));
  }
  for (let i = 0; i < 3; i++) { const x = Math.floor(r() * T), y = Math.floor(r() * T); tweak(im, x, y, 0.12); tweak(im, x, y + 1, -0.08); }
  return im;
});
ptile('snow', r => {
  const im = newImg(), lo = fbm(r, [[2, 0.5], [4, 0.5]]);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x;
    const c = lerpc(SNOW, SNOW_SH, clamp01(-lo[k]) * 0.45);
    setp(im, x, y, r() < 0.025 ? [255, 255, 255] : tone(c, (r() - 0.5) * 0.025));
  }
  return im;
});
tile('ice', (g, r) => {
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { g.fillStyle = `rgba(160,210,255,${0.7 + r() * 0.1})`; g.fillRect(x, y, 1, 1); }
  g.fillStyle = 'rgba(255,255,255,0.7)'; for (let i = 0; i < 5; i++) g.fillRect(3 + i, 10 - i, 1, 1);
});
ptile('water', r => {
  const im = newImg(), n1 = vnoise(r, 4), n2 = vnoise(r, 4);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x, a = ((x + 2 * y) / T) * Math.PI * 2, b = ((2 * x - y) / T) * Math.PI * 2;
    const w = 0.6 * Math.sin(a + n1[k] * 1.6) + 0.4 * Math.sin(b + n2[k] * 1.6);
    let c = lerpc([30, 84, 168], [48, 116, 204], clamp01(w * 0.5 + 0.5));
    if (w > 0.78) c = tone(c, (w - 0.78) * 0.9);
    setp(im, x, y, tone(c, (r() - 0.5) * 0.04));
  }
  return im;
});
ptile('deepstone', r => {
  const im = stoneImg(r, [58, 58, 70], [68, 63, 66], [48, 54, 74], 0.1, 0.12, 6);
  pits(im, r, 8, -0.38);
  cracks(im, r, 2, 4, -0.4, 0.12);
  // a few hard glints of mica
  for (let i = 0; i < 4; i++) tweak(im, Math.floor(r() * T), Math.floor(r() * T), 0.22);
  return im;
});
ptile('slate', r => {
  // thin layers split along wavy cleavage lines; each layer its own shade, its top edge catching the light
  const im = newImg(), wav = vnoise(r, 4, 1), streak = vnoise(r, 2, 16), fine = vnoise(r, 16);
  const tops = [0, 3, 7, 10, 13], lt = tops.map(() => (r() - 0.5) * 0.12), hue = tops.map(() => r());
  for (let x = 0; x < T; x++) {
    const off = Math.round(wav[x] * 1.2);
    for (let y = 0; y < T; y++) {
      const k = y * T + x, yy = wrap(y - off);
      let L = tops.length - 1;
      while (L > 0 && yy < tops[L]) L--;
      let kk = lt[L] + streak[k] * 0.06 + fine[k] * 0.04;
      if (yy === tops[L]) kk += 0.12;
      else if (yy === (tops[L + 1] ?? 16) - 1) kk -= 0.2;
      setp(im, x, y, toneH(lerpc([78, 82, 96], [90, 88, 98], hue[L]), kk, COOL_SH));
    }
  }
  pits(im, r, 2, -0.2);
  return im;
});
ptile('polished_slate', r => {
  // a cut and polished slab: smooth, faint veins, a soft sheen and a bevelled rim
  const im = newImg(), vein = fbm(r, [[2, 0.6], [4, 0.4]]), fine = vnoise(r, 16);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x, v = Math.abs(vein[k]);
    let kk = fine[k] * 0.03 + (v < 0.06 ? -0.08 : 0) + Math.max(0, 1 - Math.abs(x - y) / 4) * 0.05;
    if (x === 0 || y === 0) kk += 0.2; else if (x === 15 || y === 15) kk -= 0.3;
    else if (x === 1 || y === 1) kk += 0.06; else if (x === 14 || y === 14) kk -= 0.12;
    setp(im, x, y, toneH([90, 94, 108], kk, COOL_SH));
  }
  return im;
});
ptile('sandstone', r => {
  const im = newImg(), lo = fbm(r, [[4, 0.6], [8, 0.4]]), wav = vnoise(r, 4, 1);
  const lines = [4, 9, 13], bandTone = [(r() - 0.5) * 0.08, (r() - 0.5) * 0.08, (r() - 0.5) * 0.08, 0];
  for (let x = 0; x < T; x++) {
    const off = Math.round(wav[x] * 0.9);
    for (let y = 0; y < T; y++) {
      const k = y * T + x, yy = y - off;
      let band = 0;
      while (band < 3 && yy > lines[band]) band++;
      let kk = bandTone[band % 4] + lo[k] * 0.04 + (r() - 0.5) * 0.06;
      if (lines.includes(yy)) kk -= 0.14;
      else if (lines.includes(yy - 1)) kk += 0.06;
      setp(im, x, y, tone([222, 198, 138], kk));
    }
  }
  return im;
});
tile('sandstone_top', (g, r) => speckle(g, r, '#e4cc8c', 0.05));
tile('farmland', (g, r) => { speckle(g, r, '#5e3a22', 0.12); for (let y = 1; y < T; y += 4) for (let x = 0; x < T; x++) px(g, x, y, '#4a2c18'); });

// ---------------------------------------------------------------- wood
const WOODS: Record<string, { bark: string; inner: string; plank: string; leaf: string }> = {
  oak: { bark: '#6e5030', inner: '#c09a5a', plank: '#c49a5c', leaf: '#3e9a34' },
  birch: { bark: '#e8e4d8', inner: '#e4d4a0', plank: '#e0cc90', leaf: '#6ab84a' },
  pine: { bark: '#4a3420', inner: '#a07a48', plank: '#8a6438', leaf: '#2e6e3a' },
};
function barkImg(r: () => number, k: string, bark: RGB): Img {
  const im = newImg(), lo = vnoise(r, 8, 2), fine = vnoise(r, 16), hue = vnoise(r, 4, 2);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const i = y * T + x;
    const c = k === 'birch' ? bark : lerpc(bark, toneH(bark, -0.05, [0.4, 1, 1.6]), clamp01(hue[i] * 0.8 + 0.4));
    setp(im, x, y, toneH(c, lo[i] * 0.1 + fine[i] * 0.05, WARM_SH));
  }
  if (k === 'birch') {
    // pale papery bark with dark horizontal marks, curls of peeling bark and a dark knot
    const sh = vnoise(r, 4, 2);
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) tweak(im, x, y, sh[y * T + x] * 0.07 - 0.02);
    for (let i = 0; i < 10; i++) {
      const x = Math.floor(r() * T), y = Math.floor(r() * T), L = 2 + Math.floor(r() * 4);
      for (let s = 0; s < L; s++) {
        const end = s === 0 || s === L - 1;
        setp(im, x + s, y, toneH([54, 50, 48], end ? 0.25 : (r() - 0.5) * 0.15));
        tweak(im, x + s, y - 1, 0.05);
        if (!end) tweak(im, x + s, y + 1, -0.14);
      }
    }
    for (let i = 0; i < 3; i++) { const x = Math.floor(r() * T), y = Math.floor(r() * T); setp(im, x, y, [250, 248, 240]); tweak(im, x, y + 1, -0.18); tweak(im, x + 1, y + 1, -0.1); }
    { const x = Math.floor(r() * T), y = Math.floor(r() * T); setp(im, x, y, [70, 62, 56]); setp(im, x + 1, y, [48, 44, 40]); setp(im, x - 1, y, [96, 88, 80]); setp(im, x, y + 1, [62, 56, 50]); setp(im, x, y - 1, [110, 100, 90]); }
    return im;
  }
  // vertical ridges split by meandering grooves; the ridges break into plates with cracks across them
  const grooves = k === 'pine' ? 4 : 5, deep = k === 'pine' ? -0.48 : -0.42;
  const gx: number[][] = [];
  for (let i = 0; i < grooves; i++) {
    const x0 = Math.floor((i * T) / grooves + r() * 2), wig = vnoise(r, 1, 4), xs: number[] = [];
    for (let y = 0; y < T; y++) {
      const x = x0 + Math.round(wig[y * T] * 1.1);
      xs.push(x);
      tweak(im, x, y, deep); tweak(im, x - 1, y, -0.16); tweak(im, x + 1, y, 0.12);
    }
    gx.push(xs);
  }
  // cracks across each ridge: dark line, lit lip under it
  for (let i = 0; i < grooves; i++) {
    const n = k === 'pine' ? 3 : 2;
    for (let c = 0; c < n; c++) {
      const y = Math.floor(r() * T), x0 = gx[i][y] + 1, x1 = gx[(i + 1) % grooves][y] + (i + 1 === grooves ? T : 0);
      for (let x = x0 + 1; x < x1; x++) { tweak(im, x, y, -0.28); tweak(im, x, y + 1, 0.07); }
    }
  }
  if (k === 'pine') for (let i = 0; i < 5; i++) { const x = Math.floor(r() * T), y = Math.floor(r() * T); tweak(im, x, y, -0.25); tweak(im, x + 1, y, -0.25); tweak(im, x, y + 1, 0.08); }
  return im;
}
function logTopImg(r: () => number, bark: RGB, inner: RGB, peeled = false): Img {
  const im = newImg(), n = vnoise(r, 4), cx = 7.5 + (r() - 0.5), cy = 7.5 + (r() - 0.5), ringW = 1.4 + r() * 0.3;
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x, cheb = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
    if (cheb > 6.5) {
      // bark rim: rough, darker on the outer pixel
      setp(im, x, y, toneH(bark, n[k] * 0.12 + (r() - 0.5) * 0.14 - (cheb > 7 ? 0.14 : 0), WARM_SH));
      continue;
    }
    const ex = x - cx, ey = y - cy, d = Math.sqrt(ex * ex + ey * ey) * 0.6 + Math.max(Math.abs(ex), Math.abs(ey)) * 0.4 + n[k] * 0.45;
    const ring = (d / ringW) % 1;
    let c = lerpc(toneH(inner, -0.14, WARM_SH), tone(inner, 0.06), clamp01(d / 6.5)); // heartwood a touch darker
    let kk = ring < 0.28 ? -0.2 : ring < 0.42 ? -0.08 : 0.04;
    if (cheb > 5.5) kk = peeled ? kk - 0.06 : 0.1 - (y > x ? 0.08 : 0); // sapwood just under the bark
    if (d < 0.9) kk -= 0.24; // pith
    c = toneH(c, kk + (r() - 0.5) * 0.05, WARM_SH);
    setp(im, x, y, c);
  }
  // a drying crack or two from the middle outwards
  for (let j = 0; j < 2; j++) {
    const ang = r() * Math.PI * 2, L = j ? 4 : 6;
    for (let s = 2; s < L; s++) tweak(im, Math.round(cx + Math.cos(ang) * s), Math.round(cy + Math.sin(ang) * s), -0.28);
  }
  return im;
}
function planksImg(r: () => number, plank: RGB): Img {
  const im = newImg(), fine = vnoise(r, 16);
  for (let p = 0; p < 4; p++) {
    // every board is cut from a different tree: its own shade, hue and grain
    const grain = vnoise(r, 2, 16), streak = vnoise(r, 8, 16), pt = (r() - 0.5) * 0.14, seam = p % 2 ? 4 + Math.floor(r() * 3) : 11 + Math.floor(r() * 3);
    const col = lerpc(plank, toneH(plank, -0.06, [0.2, 1, 1.5]), r());
    for (let y = p * 4; y < p * 4 + 4; y++) for (let x = 0; x < T; x++) {
      const k = y * T + x, row = y % 4;
      let kk = pt + grain[k] * 0.06 + fine[k] * 0.025;
      if (streak[k] > 0.42) kk -= 0.1; // dark grain lines running along the board
      else if (streak[k] < -0.55) kk += 0.05;
      if (row === 3) kk = -0.44 + fine[k] * 0.04; // gap between planks
      else if (row === 0) kk += 0.08; // lit upper edge
      else if (row === 2) kk -= 0.06; // rounded lower edge
      if (row !== 3) {
        if (x === seam) kk = -0.34; // butt joint
        else if (x === wrap(seam + 1)) kk += 0.07;
        else if (x === wrap(seam - 1)) kk -= 0.06;
      }
      setp(im, x, y, toneH(col, kk, WARM_SH));
    }
    // nail heads either side of the joint
    for (const nx of [seam - 2, seam + 2]) if (r() > 0.35) { tweak(im, nx, p * 4 + 1, -0.36); tweak(im, nx + 1, p * 4 + 2, 0.06); }
    if (r() > 0.5) {
      // a knot with the grain bending round it
      const kx = (seam + 4 + Math.floor(r() * 6)) % T, ky = p * 4 + 1;
      tweak(im, kx, ky, -0.34); tweak(im, kx, ky + 1, -0.22); tweak(im, kx - 1, ky, -0.12); tweak(im, kx + 1, ky + 1, -0.12);
      tweak(im, kx + 1, ky, 0.08); tweak(im, kx - 2, ky + 1, -0.08); tweak(im, kx + 2, ky, -0.08);
    }
  }
  return im;
}
function leavesImg(r: () => number, k: string, leaf: RGB): Img {
  const im = newImg(), pine = k === 'pine';
  const n = pine ? 34 : 26, rMin = pine ? 1.6 : 1.9, rMax = pine ? 2.4 : 2.9;
  for (let i = 0; i < n; i++) {
    const cx = r() * T, cy = r() * T, rad = rMin + r() * (rMax - rMin), ct = (r() - 0.5) * 0.16;
    for (let y = Math.floor(cy - rad); y <= Math.ceil(cy + rad); y++) for (let x = Math.floor(cx - rad); x <= Math.ceil(cx + rad); x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy, d = Math.sqrt(dx * dx + dy * dy);
      if (d > rad) continue;
      // each clump: lit up-left rim, shaded inside and down-right
      let kk = ct - (dx * 0.5 + dy * 0.8) / rad * 0.2 - (1 - d / rad) * 0.1 + (r() - 0.5) * 0.18;
      if (d > rad - 1) kk += dx + dy < 0 ? 0.16 : -0.22;
      else if (r() < 0.12) kk -= 0.25; // gaps between single leaves
      setp(im, x, y, tone(leaf, kk));
    }
  }
  if (pine) for (let i = 0; i < 22; i++) { const x = Math.floor(r() * T), y = Math.floor(r() * T); if (alphaAt(im, x, y) && alphaAt(im, x + 1, y + 1)) { tweak(im, x, y, -0.22); tweak(im, x + 1, y + 1, 0.1); } }
  return im;
}
for (const [k, w] of Object.entries(WOODS)) {
  ptile(`${k}_log`, r => barkImg(r, k, hex(w.bark)));
  ptile(`${k}_log_top`, r => logTopImg(r, hex(w.bark), hex(w.inner)));
  ptile(`${k}_planks`, r => planksImg(r, hex(w.plank)));
  ptile(`${k}_leaves`, r => leavesImg(r, k, hex(w.leaf)));
  tile(`${k}_leaves_fast`, g => { g.fillStyle = shade(w.leaf, -0.55); g.fillRect(0, 0, T, T); g.drawImage(tileCanvases.get(`${k}_leaves`)!, 0, 0); });
  tile(`${k}_sapling`, (g, r) => {
    for (let y = 9; y < 16; y++) px(g, 7, y, w.bark);
    for (let i = 0; i < 26; i++) { const x = 4 + Math.floor(r() * 8), y = 2 + Math.floor(r() * 8); px(g, x, y, shade(w.leaf, (r() - 0.5) * 0.3)); }
  });
}

/** A log with its bark peeled off: smooth pale wood with long fibres, a soft sheen and a few streaks. */
function peeledImg(r: () => number, inner: RGB): Img {
  const im = newImg(), grain = vnoise(r, 8, 1), grain2 = vnoise(r, 16, 2), fine = vnoise(r, 16), sheen = vnoise(r, 2, 1);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x;
    setp(im, x, y, toneH(inner, grain[k] * 0.09 + grain2[k] * 0.05 + fine[k] * 0.025 + sheen[k] * 0.05 - 0.04, WARM_SH));
  }
  // long fibre lines, and darker streaks where the bark held on
  for (let i = 0; i < 5; i++) {
    const x0 = Math.floor(r() * T), y0 = Math.floor(r() * T), L = 5 + Math.floor(r() * 8);
    for (let s = 0; s < L; s++) tweak(im, x0, y0 + s, -0.1);
  }
  for (let i = 0; i < 2; i++) {
    const x0 = Math.floor(r() * T), y0 = Math.floor(r() * T), L = 3 + Math.floor(r() * 4);
    for (let s = 0; s < L; s++) { tweak(im, x0, y0 + s, -0.2); tweak(im, x0 + 1, y0 + s, -0.12); tweak(im, x0 - 1, y0 + s, 0.05); }
  }
  return im;
}
for (const [k, w] of Object.entries(WOODS)) {
  const inner = hex(w.inner);
  ptile(`peeled_${k}_log`, r => peeledImg(r, inner));
  ptile(`peeled_${k}_log_top`, r => logTopImg(r, toneH(inner, -0.24, WARM_SH), inner, true));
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
  ptile(name, r => {
    const im = copyOf('stone'), mask = new Uint8Array(T * T);
    const set = (x: number, y: number) => { mask[wrap(y) * T + wrap(x)] = 1; };
    // nodules spread over a grid of cells so they never pile up
    const g = Math.ceil(Math.sqrt(o.n)), cell = T / g;
    for (let i = 0; i < o.n; i++) {
      const x = Math.floor((i % g) * cell + r() * (cell - 2)), y = Math.floor(Math.floor(i / g) * cell + r() * (cell - 2));
      if (o.shape === 'crystal') {
        // a slanted crystal two pixels thick, leaning up-right
        const L = 2 + Math.floor(r() * 2);
        for (let s = 0; s < L; s++) { set(x + s, y - s + 2); set(x + s + 1, y - s + 2); }
      } else if (o.shape === 'fleck') {
        set(x, y); set(x + 1, y);
        if (r() > 0.4) set(x + (r() > 0.5 ? 1 : 0), y + 1);
      } else {
        // a 2x2 core grown into a rounded lump
        for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) if (r() > 0.1 || (a === 0 && b === 0)) set(x + a, y + b);
        const extra = 1 + Math.floor(r() * 3);
        for (let e = 0; e < extra; e++) { const side = Math.floor(r() * 4); set(side === 0 ? x - 1 : side === 1 ? x + 2 : x + Math.floor(r() * 2), side === 2 ? y - 1 : side === 3 ? y + 2 : y + Math.floor(r() * 2)); }
      }
    }
    const m = (x: number, y: number) => mask[wrap(y) * T + wrap(x)] === 1;
    const R = o.ramp, top = R.length - 1;
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      if (m(x, y)) {
        // rounded mineral: lit where open to the top-left, dark where open to the bottom-right
        const up = !m(x, y - 1), left = !m(x - 1, y), down = !m(x, y + 1), right = !m(x + 1, y);
        let lv = 1.4 + (r() - 0.5) * 0.6;
        if (up && left) lv += 1.6; else if (up || left) lv += 0.8;
        if (down && right) lv -= 1.4; else if (down || right) lv -= 0.6;
        if (o.shape === 'crystal') lv += left ? 0.6 : right ? -0.5 : 0; // facets
        setp(im, x, y, R[Math.max(0, Math.min(top - 1, Math.round(lv)))]);
        if (up && left && !m(x - 1, y - 1)) setp(im, x, y, R[top]);
      } else {
        // the stone around it: a dark seat, deepest where the nodule's shadow falls (below-right)
        const below = m(x - 1, y - 1) || m(x, y - 1) || m(x - 1, y);
        const near = below || m(x + 1, y) || m(x, y + 1) || m(x + 1, y + 1) || m(x - 1, y + 1) || m(x + 1, y - 1);
        if (below) tweak(im, x, y, -0.3); else if (near) tweak(im, x, y, -0.12);
      }
    }
    for (let i = 0, tries = 0; i < o.sparkle && tries < 60; tries++) {
      const x = Math.floor(r() * T), y = Math.floor(r() * T);
      if (m(x, y) && !m(x, y - 1)) { setp(im, x, y, [255, 255, 250]); i++; }
    }
    return im;
  });
}
oreTile('coal_ore', { ramp: [[22, 22, 28], [36, 36, 44], [54, 54, 64], [92, 94, 108]], shape: 'lump', n: 6, sparkle: 0 });
oreTile('iron_ore', { ramp: [[112, 62, 40], [164, 104, 72], [204, 148, 108], [228, 184, 146], [246, 222, 196]], shape: 'lump', n: 5, sparkle: 1 });
oreTile('gold_ore', { ramp: [[150, 84, 16], [208, 140, 26], [244, 196, 48], [255, 228, 112], [255, 248, 200]], shape: 'lump', n: 7, sparkle: 3 });
// diamond (key glimmer_ore): icy pale cyan crystals with white facets
oreTile('glimmer_ore', { ramp: [[40, 120, 150], [90, 196, 222], [150, 232, 246], [205, 248, 255], [250, 255, 255]], shape: 'crystal', n: 6, sparkle: 4 });
oreTile('spark_ore', { ramp: [[168, 62, 10], [232, 120, 24], [255, 176, 58], [255, 220, 120], [255, 250, 210]], shape: 'fleck', n: 9, sparkle: 3 });
function metalTile(name: string, c: string) {
  tile(name, (g, r) => {
    speckle(g, r, c, 0.04);
    g.fillStyle = shade(c, 0.35); g.fillRect(0, 0, 16, 1); g.fillRect(0, 0, 1, 16);
    g.fillStyle = shade(c, -0.3); g.fillRect(0, 15, 16, 1); g.fillRect(15, 0, 1, 16);
    g.fillStyle = shade(c, 0.2); g.fillRect(3, 3, 4, 1);
  });
}
metalTile('iron_block', '#d8d8e0');
metalTile('gold_block', '#f8c830');
// Block of Diamond (key glimmer_block): pale icy cyan cut into bevelled facets, with white glints
tile('glimmer_block', (g, r) => {
  const c = '#9ae6f2';
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    // diamond-shaped facets: each one lit on its upper-left half, shaded on its lower-right
    const u = (x + y) & 7, v = (x - y + 16) & 7;
    const k = (u < 4 ? 0.22 : -0.08) + (v < 4 ? 0.1 : -0.1) + (u === 0 || v === 0 ? 0.3 : 0) + (r() - 0.5) * 0.05;
    px(g, x, y, shade(c, k));
  }
  g.fillStyle = shade(c, 0.6); g.fillRect(0, 0, 16, 1); g.fillRect(0, 0, 1, 16);
  g.fillStyle = shade(c, -0.35); g.fillRect(0, 15, 16, 1); g.fillRect(15, 0, 1, 16);
  for (const [x, y] of [[4, 3], [11, 6], [6, 11], [13, 12]]) { px(g, x, y, '#ffffff'); px(g, x - 1, y, '#e8fcff'); px(g, x + 1, y, '#e8fcff'); px(g, x, y - 1, '#e8fcff'); px(g, x, y + 1, '#e8fcff'); }
});
metalTile('coal_block', '#2a2a32');
tile('sparkstone', (g, r) => { speckle(g, r, '#ffcf4a', 0.15); blobs(g, r, '#fff2a8', 8, 2); blobs(g, r, '#e08a20', 5, 1); });
tile('lamp', (g, r) => {
  speckle(g, r, '#ffe08a', 0.08);
  g.fillStyle = '#8a5a2a'; g.fillRect(0, 0, 16, 2); g.fillRect(0, 14, 16, 2); g.fillRect(0, 0, 2, 16); g.fillRect(14, 0, 2, 16);
  g.fillStyle = '#fff6d0'; g.fillRect(5, 5, 6, 6);
});
tile('bounce', (g, r) => {
  speckle(g, r, '#9a6ae0', 0.08);
  g.fillStyle = '#c8a8ff'; g.fillRect(3, 3, 3, 2); g.fillStyle = '#7a4ac0'; g.fillRect(0, 15, 16, 1); g.fillRect(15, 0, 1, 16);
});
tile('hay', (g, r) => { speckle(g, r, '#e0c040', 0.1); for (let x = 0; x < T; x += 3) for (let y = 0; y < T; y++) if (r() > 0.4) px(g, x, y, '#c8a830'); g.fillStyle = '#9a6a2a'; g.fillRect(0, 4, 16, 1); g.fillRect(0, 11, 16, 1); });
tile('hay_top', (g, r) => { speckle(g, r, '#e0c040', 0.12); blobs(g, r, '#c8a830', 10, 1); });

// ---------------------------------------------------------------- building
/** Masonry: blocks laid in courses, each with its own shade, a bevel (lit top-left, dark bottom-right)
 *  and mortar sunk between them. `brick(x, y)` says which block a pixel is in, or -1 for mortar. */
function masonry(r: () => number, brick: (x: number, y: number) => number, mortar: RGB, face: (id: number) => RGB, sh: RGB, base?: Img): Img {
  const im = newImg(), fine = vnoise(r, 16), lo = vnoise(r, 8), tones: number[] = [];
  for (let i = 0; i < 16; i++) tones.push((r() - 0.5) * 0.12);
  const b = (x: number, y: number) => brick(wrap(x), wrap(y));
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x, id = b(x, y);
    if (id < 0) {
      const shadow = b(x, y - 1) >= 0 || b(x - 1, y) >= 0 ? -0.18 : 0;
      setp(im, x, y, toneH(mortar, fine[k] * 0.06 + shadow, sh));
      continue;
    }
    let kk = tones[id] + fine[k] * 0.06 + lo[k] * 0.05;
    if (b(x, y - 1) !== id) kk += 0.14; else if (b(x - 1, y) !== id) kk += 0.08;
    if (b(x, y + 1) !== id) kk -= 0.18; else if (b(x + 1, y) !== id) kk -= 0.12;
    const c = base ? lerpc(face(id), getp(base, x, y), 0.5) : face(id);
    setp(im, x, y, toneH(c, kk, sh));
  }
  return im;
}
ptile('bricks', r => {
  const cols: RGB[] = [];
  for (let i = 0; i < 16; i++) cols.push(lerpc(lerpc([176, 86, 60], [150, 70, 52], r()), [186, 110, 70], r() * r()));
  // courses 4 px high, joints every 8 px, offset by half a brick on every other course
  const im = masonry(r, (x, y) => {
    if (y % 4 === 3) return -1;
    const c = y >> 2, xx = (x + (c % 2 ? 4 : 0)) % T;
    return xx % 8 === 0 ? -1 : c * 2 + (xx >> 3);
  }, [192, 182, 166], id => cols[id], WARM_SH);
  pits(im, r, 6, -0.22);
  return im;
});
ptile('stone_bricks', r => {
  const stone = imgs.get('stone')!;
  const im = masonry(r, (x, y) => {
    if (y === 7 || y === 15) return -1;
    if (y < 7) return x === 7 ? -1 : x < 7 ? 0 : 1;
    return x === 3 || x === 11 ? -1 : x > 3 && x < 11 ? 2 : 3;
  }, [72, 74, 82], () => [150, 153, 160], COOL_SH, stone);
  cracks(im, r, 1, 3, -0.3, 0.1);
  // a chipped corner
  tweak(im, 6, 6, -0.3); tweak(im, 5, 6, -0.15); tweak(im, 6, 5, -0.15);
  return im;
});
/** Glass is drawn see-through and blended (render.ts glassMat): the alpha here is how much of the
 *  glass you see, so a clear pane is mostly empty with a frosty rim and a soft streak of light. */
function rgba(c: string, a: number, k = 0) {
  const [r, g, b] = hex(c);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(k >= 0 ? v + (255 - v) * k : v * (1 + k))));
  return `rgba(${f(r)},${f(g)},${f(b)},${a})`;
}
/** A soft diagonal streak of reflected light across a glass tile. */
function glassStreak(g: P, a: number) {
  for (let x = 2; x <= 11; x++) { const y = 13 - x; if (y >= 1 && y <= 14) px(g, x, y, `rgba(255,255,255,${a})`); }
  for (let x = 2; x <= 9; x++) { const y = 11 - x; if (y >= 1) px(g, x, y, `rgba(255,255,255,${a * 0.55})`); }
  px(g, 12, 12, `rgba(255,255,255,${a * 1.4})`); px(g, 3, 3, `rgba(255,255,255,${a * 1.6})`);
}
tile('glass', g => {
  g.fillStyle = 'rgba(205,238,255,0.1)'; g.fillRect(1, 1, 14, 14);
  g.fillStyle = 'rgba(232,248,255,0.85)'; g.fillRect(0, 0, 16, 1); g.fillRect(0, 0, 1, 16);
  g.fillStyle = 'rgba(176,214,232,0.85)'; g.fillRect(0, 15, 16, 1); g.fillRect(15, 0, 1, 16);
  g.fillStyle = 'rgba(220,244,255,0.3)'; g.fillRect(1, 1, 14, 1); g.fillRect(1, 1, 1, 14);
  glassStreak(g, 0.32);
});
ptile('bookshelf', r => {
  const im = copyOf('oak_planks');
  const cols: RGB[] = [[168, 46, 40], [46, 102, 170], [48, 132, 74], [204, 140, 34], [118, 60, 140], [34, 128, 120], [120, 84, 54]];
  for (const y0 of [1, 9]) {
    for (let y = y0; y < y0 + 6; y++) for (let x = 1; x < 15; x++) setp(im, x, y, toneH([46, 30, 18], y === y0 ? -0.3 : (r() - 0.5) * 0.1, WARM_SH));
    for (let x = 1; x < 15;) {
      const w = r() > 0.75 ? 1 : 2, h = 6 - Math.floor(r() * 2.2), c = cols[Math.floor(r() * cols.length)], band = y0 + 6 - h + 1 + Math.floor(r() * 2);
      if (x + w > 15) break;
      for (let y = y0 + 6 - h; y < y0 + 6; y++) for (let dx = 0; dx < w; dx++) {
        // round spines: lit on the left, dark on the right, a gilt band, shadowed at the top of the shelf
        let kk = dx === 0 ? 0.1 : -0.18;
        if (w === 1) kk = -0.02;
        if (y === y0 + 6 - h) kk += 0.08;
        setp(im, x + dx, y, y === band ? toneH([220, 180, 80], kk) : toneH(c, kk + (y === y0 ? -0.2 : 0), WARM_SH));
      }
      x += w + (r() > 0.85 ? 1 : 0);
    }
    for (let x = 1; x < 15; x++) tweak(im, x, y0 + 6, -0.25); // shadow on the shelf board under the books
  }
  return im;
});
/** Door wood: oak with grain running along each piece (`vert` on stiles, across on rails). */
function doorWood(r: () => number) {
  const along = vnoise(r, 16, 1), across = vnoise(r, 1, 16), fine = vnoise(r, 16), oak: RGB = [168, 114, 62];
  return (x: number, y: number, vert: boolean, k: number) => toneH(oak, (vert ? along[y * T + x] : across[y * T + x]) * 0.1 + fine[y * T + x] * 0.03 + k, WARM_SH);
}
/** Glass in a door: sky reflected light at the top, darker below, one bright glint across it. */
function doorGlass(x: number, y: number, x0: number, y0: number, w: number, h: number): RGB {
  const fx = (x - x0) / (w - 1), fy = (y - y0) / (h - 1);
  let c = lerpc([166, 204, 226], [76, 110, 140], fy);
  if (Math.abs(fx - (1 - fy) * 0.9) < 0.18) c = lerpc(c, [235, 248, 255], 0.65);
  if (x === x0 || y === y0) c = tone(c, -0.35); // the frame's shadow on the pane
  return c;
}
function hingeAt(im: Img, x: number, y: number) {
  for (let i = 0; i < 3; i++) { setp(im, x + i, y, toneH([84, 84, 92], i === 0 ? 0.1 : -0.05)); setp(im, x + i, y + 1, toneH([84, 84, 92], -0.4)); }
  setp(im, x + 1, y, [150, 150, 160]);
}
ptile('door_top', r => {
  const im = newImg(), wood = doorWood(r);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const stile = x < 3 || x > 12 || x === 7 || x === 8, rail = y < 2 || y === 7 || y > 12;
    const pane = !stile && !rail;
    if (pane) {
      const px0 = x < 7 ? 3 : 9, py0 = y < 7 ? 2 : 8;
      setp(im, x, y, doorGlass(x, y, px0, py0, 4, 5));
      continue;
    }
    let k = 0;
    // a dark edge all round the door so it stands out from a wooden wall, lit just inside it
    if (x === 0 || x === 15 || y === 0) k -= 0.32; else if (x === 1 || y === 1) k += 0.1; else if (x === 14) k -= 0.1;
    // frame lit just below and right of each pane (light from the top-left), shaded inside its top-left
    if (y === 13 || (y === 7 && x > 2 && x < 13) || ((x === 13 || x === 9) && y > 1 && y < 13)) k += 0.1;
    if ((x === 2 || x === 8) && y > 1 && y < 13) k -= 0.14;
    setp(im, x, y, wood(x, y, stile && !(y < 2 || y > 12), k));
  }
  hingeAt(im, 0, 3);
  return im;
});
ptile('door_bottom', r => {
  const im = newImg(), wood = doorWood(r);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const stile = x < 3 || x > 12 || x === 7 || x === 8, rail = y < 1 || y === 7 || y > 13;
    let k = 0;
    if (!stile && !rail) {
      // raised panels: a sunk groove round the edge, then a bevel, then the flat field
      const x0 = x < 7 ? 3 : 9, y0 = y < 7 ? 1 : 8, y1 = y0 + 5, x1 = x0 + 3;
      if (y === y0 || x === x0) k = -0.3; else if (y === y1 || x === x1) k = 0.08;
      else if (y === y0 + 1 || x === x0 + 1) k = 0.14; else if (y === y1 - 1 || x === x1 - 1) k = -0.12;
      else k = 0.02;
      setp(im, x, y, wood(x, y, true, k - 0.04));
      continue;
    }
    if (x === 0 || x === 15 || y === 15) k -= 0.32; else if (x === 1) k += 0.1; else if (x === 14) k -= 0.1;
    if (y > 13) k -= 0.1 + (y === 15 ? 0.12 : 0); // scuffed kick rail
    setp(im, x, y, wood(x, y, stile && !rail, k));
  }
  hingeAt(im, 0, 11);
  // handle: an iron back plate and a brass knob
  for (let y = 0; y < 5; y++) setp(im, 14, y, toneH([70, 70, 78], y === 0 ? 0.15 : y === 4 ? -0.3 : 0));
  setp(im, 12, 1, [255, 226, 130]); setp(im, 13, 1, [222, 168, 52]); setp(im, 12, 2, [196, 138, 36]); setp(im, 13, 2, [138, 88, 22]);
  tweak(im, 12, 3, -0.25); tweak(im, 13, 3, -0.25);
  return im;
});
tile('bench_top', (g, r) => {
  g.drawImage(tileCanvases.get('oak_planks')!, 0, 0);
  g.fillStyle = '#5a3a20'; g.fillRect(0, 0, 16, 1); g.fillRect(0, 15, 16, 1); g.fillRect(0, 0, 1, 16); g.fillRect(15, 0, 1, 16);
  g.fillStyle = '#9a9aa2'; g.fillRect(3, 3, 5, 2); g.fillStyle = '#7a5530'; g.fillRect(9, 8, 2, 6); g.fillStyle = '#5a5a62'; g.fillRect(8, 7, 4, 2); void r;
});
tile('bench_side', (g, r) => {
  g.drawImage(tileCanvases.get('oak_planks')!, 0, 0);
  g.fillStyle = '#7a5530'; g.fillRect(0, 0, 16, 3); g.fillStyle = '#5a3a20'; g.fillRect(2, 3, 2, 13); g.fillRect(12, 3, 2, 13);
  g.fillStyle = '#9a9aa2'; g.fillRect(6, 6, 4, 2); g.fillStyle = '#c0392b'; g.fillRect(6, 10, 4, 3); void r;
});
/** A dark bevelled frame round a tile: lit on top and left, shaded on the bottom and right. */
function frame(im: Img, k = 0.18) {
  for (let i = 0; i < T; i++) { tweak(im, i, 0, k); tweak(im, 0, i, k * 0.7); tweak(im, i, 15, -k * 1.6); tweak(im, 15, i, -k * 1.3); }
}
ptile('furnace_side', () => { const im = copyOf('cobble'); for (let i = 0; i < im.length; i += 4) { im[i] *= 0.92; im[i + 1] *= 0.92; im[i + 2] *= 0.95; } frame(im); return im; });
ptile('furnace_top', () => {
  const im = copyOf('stone_bricks');
  frame(im);
  // a sooty vent in the middle
  for (let y = 6; y < 10; y++) for (let x = 6; x < 10; x++) setp(im, x, y, toneH([40, 38, 40], y === 6 || x === 6 ? -0.4 : 0));
  return im;
});
for (const lit of [false, true]) ptile(lit ? 'furnace_lit' : 'furnace_front', r => {
  const im = copyOf('furnace_side');
  // a smooth stone lintel over the mouth
  for (let x = 2; x < 14; x++) for (let y = 4; y < 7; y++) setp(im, x, y, toneH([150, 152, 158], y === 4 ? 0.12 : y === 6 ? -0.25 : (r() - 0.5) * 0.06, COOL_SH));
  // the mouth: deep inside, darkest at the top where the lintel shades it
  for (let y = 7; y < 14; y++) for (let x = 3; x < 13; x++) {
    let c: RGB = lerpc([18, 16, 18], [40, 36, 36], (y - 7) / 6);
    if (lit) {
      const f = clamp01(((y - 7) / 6) * 1.3 - Math.abs(x - 7.5) / 10 + (r() - 0.5) * 0.5);
      c = f > 0.75 ? [255, 236, 150] : f > 0.5 ? [255, 176, 52] : f > 0.3 ? [232, 98, 24] : f > 0.15 ? [120, 40, 14] : c;
    }
    setp(im, x, y, c);
  }
  // grate bars at the bottom
  for (let x = 3; x < 13; x++) setp(im, x, 13, toneH([60, 60, 66], x % 3 === 0 ? 0.2 : -0.1));
  for (let y = 7; y < 14; y++) { tweak(im, 2, y, -0.2); tweak(im, 13, y, 0.12); }
  for (let x = 3; x < 13; x++) tweak(im, x, 14, 0.12);
  return im;
});
tile('chest_side', (g, r) => { speckle(g, r, '#b07a3a', 0.06); g.fillStyle = '#6a4420'; g.fillRect(0, 0, 16, 1); g.fillRect(0, 15, 16, 1); g.fillRect(0, 0, 1, 16); g.fillRect(15, 0, 1, 16); g.fillRect(0, 6, 16, 1); });
tile('chest_top', (g, r) => { speckle(g, r, '#b87e3e', 0.06); g.strokeStyle = '#6a4420'; g.strokeRect(0.5, 0.5, 15, 15); });
tile('chest_front', g => { g.drawImage(tileCanvases.get('chest_side')!, 0, 0); g.fillStyle = '#e8e8f0'; g.fillRect(7, 5, 2, 4); g.fillStyle = '#3a3a42'; g.fillRect(7, 7, 2, 1); });
tile('torch', g => {
  g.fillStyle = '#7a5530'; g.fillRect(7, 6, 2, 10);
  g.fillStyle = '#ffb13d'; g.fillRect(7, 3, 2, 3); g.fillStyle = '#fff2a8'; g.fillRect(7, 4, 2, 1); g.fillStyle = '#ff6a1d'; g.fillRect(7, 2, 2, 1);
});
tile('bed_top', (g, r) => { speckle(g, r, '#d0303a', 0.05); g.fillStyle = '#f4f4f8'; g.fillRect(2, 1, 12, 4); g.fillStyle = '#b0202a'; g.fillRect(0, 6, 16, 1); });
tile('bed_side', (g, r) => { g.fillStyle = '#7a5530'; g.fillRect(0, 9, 16, 7); speckle; g.fillStyle = '#d0303a'; g.fillRect(0, 4, 16, 5); g.fillStyle = '#f4f4f8'; g.fillRect(0, 4, 4, 2); g.fillStyle = '#5a3a20'; g.fillRect(0, 13, 2, 3); g.fillRect(14, 13, 2, 3); void r; });

// ---------------------------------------------------------------- wool
const WOOL_HEX: Record<string, string> = {
  white: '#f0f0f0', red: '#d0303a', orange: '#f08a2a', yellow: '#f4d430', lime: '#8ad43a', green: '#3a8a3a',
  cyan: '#2ab0b8', blue: '#3a5ad0', purple: '#8a3ac0', pink: '#f49ac0', brown: '#7a5030', black: '#26262e',
};
for (const c of WOOL_COLORS) tile(`wool_${c}`, (g, r) => {
  speckle(g, r, WOOL_HEX[c], 0.06);
  for (let i = 0; i < 20; i++) { const x = Math.floor(r() * 15), y = Math.floor(r() * 16); px(g, x, y, shade(WOOL_HEX[c], -0.12)); px(g, x + 1, y, shade(WOOL_HEX[c], 0.08)); }
});

// ---------------------------------------------------------------- plants
ptile('tall_grass', r => {
  const im = newImg();
  for (let i = 0; i < 11; i++) {
    const x0 = 1.5 + r() * 13, h = 6 + Math.floor(r() * 10), lean = (r() - 0.5) * 0.7, wide = r() > 0.5;
    const c = lerpc(GRASS, r() > 0.5 ? GRASS_YEL : GRASS_BLUE, r() * 0.5);
    for (let s = 0; s < h; s++) {
      const t = s / h, x = Math.floor(x0 + lean * t * t * h * 0.5), y = 15 - s;
      const cc = tone(c, -0.3 + t * 0.42 + (r() - 0.5) * 0.06); // dark at the root, lit at the tip
      setp(im, x, y, cc);
      if (wide && t < 0.35) setp(im, x + 1, y, tone(cc, -0.12));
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
tile('cactus', (g, r) => { speckle(g, r, '#3a9a3a', 0.08); g.fillStyle = '#2a7a2a'; g.fillRect(0, 0, 1, 16); g.fillRect(15, 0, 1, 16); for (let i = 0; i < 6; i++) px(g, 1 + Math.floor(r() * 14), Math.floor(r() * 16), '#e8e8c0'); });
tile('cactus_top', (g, r) => { speckle(g, r, '#4aaa4a', 0.08); g.strokeStyle = '#2a7a2a'; g.strokeRect(0.5, 0.5, 15, 15); });
tile('pumpkin', (g, r) => { speckle(g, r, '#f08a2a', 0.06); for (const x of [0, 4, 8, 12]) for (let y = 0; y < T; y++) px(g, x, y, '#c86a1a'); });
tile('pumpkin_top', (g, r) => { speckle(g, r, '#f08a2a', 0.06); g.fillStyle = '#6a8a2a'; g.fillRect(7, 6, 3, 3); });
tile('pumpkin_face', g => {
  g.drawImage(tileCanvases.get('pumpkin')!, 0, 0);
  g.fillStyle = '#4a2a0a'; g.fillRect(3, 4, 3, 3); g.fillRect(10, 4, 3, 3); g.fillRect(4, 10, 8, 2); g.fillRect(5, 12, 2, 1); g.fillRect(9, 12, 2, 1);
});
tile('melon', (g, r) => { speckle(g, r, '#5ab03a', 0.08); for (let x = 1; x < T; x += 4) for (let y = 0; y < T; y++) px(g, x, y, '#3a8a2a'); });
tile('melon_top', (g, r) => { speckle(g, r, '#5ab03a', 0.08); g.fillStyle = '#6a5a2a'; g.fillRect(7, 7, 2, 2); });
for (let s = 0; s < 4; s++) tile(`wheat_${s}`, (g, r) => {
  const h = 4 + s * 3, col = s < 3 ? '#5ab03a' : '#e0c040';
  for (let x = 1; x < 16; x += 3) { for (let y = 16 - h; y < 16; y++) px(g, x, y, shade(col, (r() - 0.5) * 0.2)); if (s === 3) { px(g, x - 1, 16 - h, '#c8a830'); px(g, x + 1, 17 - h, '#c8a830'); } }
});
// ---- cracks shown while mining
for (let s = 0; s < 5; s++) tile(`crack_${s}`, (g, r) => {
  g.strokeStyle = 'rgba(0,0,0,0.55)'; g.lineWidth = 1;
  for (let i = 0; i <= s; i++) { g.beginPath(); let x = 8, y = 8; g.moveTo(x, y); for (let k = 0; k < 3 + s; k++) { x += (r() - 0.5) * 7; y += (r() - 0.5) * 7; g.lineTo(x, y); } g.stroke(); }
});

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
    clear(g);
    for (const x0 of [2, 12]) for (let y = 0; y < T; y++) { px(g, x0, y, shade('#a07a48', -0.05 + (r() - 0.5) * 0.12)); px(g, x0 + 1, y, shade('#7a5a30', (r() - 0.5) * 0.12)); }
    for (const y0 of [1, 5, 9, 13]) for (let x = 2; x < 14; x++) { px(g, x, y0, shade('#b08a54', (r() - 0.5) * 0.14)); px(g, x, y0 + 1, shade('#6a4a28', (r() - 0.5) * 0.1)); }
  });
  // window pane: the glass with a wooden frame round the edge and a cross bar
  tile('window_pane', g => {
    clear(g);
    g.drawImage(tileCanvases.get('glass')!, 0, 0);
    g.fillStyle = '#8a6a44'; g.fillRect(0, 0, 16, 1); g.fillRect(0, 15, 16, 1); g.fillRect(0, 0, 1, 16); g.fillRect(15, 0, 1, 16);
    g.fillStyle = '#6a4e30'; g.fillRect(1, 14, 14, 1); g.fillRect(14, 1, 1, 14);
    g.fillStyle = '#d8f0ff'; g.fillRect(1, 1, 13, 1); g.fillRect(1, 1, 1, 13);
  });
  // tinted glass: a see-through wash of colour (blended in its own pass), a firmer coloured rim and a streak of light
  for (const [k, c] of Object.entries(W)) tile(`tinted_glass_${k}`, (g, r) => {
    clear(g);
    const a = k === 'black' ? 0.55 : k === 'white' ? 0.32 : 0.42;
    for (let y = 1; y < 15; y++) for (let x = 1; x < 15; x++) px(g, x, y, rgba(c, a + (r() - 0.5) * 0.04, (r() - 0.5) * 0.06));
    g.fillStyle = rgba(c, 0.9, 0.3); g.fillRect(0, 0, 16, 1); g.fillRect(0, 0, 1, 16);
    g.fillStyle = rgba(c, 0.92, -0.3); g.fillRect(0, 15, 16, 1); g.fillRect(15, 0, 1, 16);
    g.fillStyle = rgba(c, Math.min(1, a + 0.18), 0.15); g.fillRect(1, 1, 14, 1); g.fillRect(1, 1, 1, 14);
    g.fillStyle = rgba(c, Math.min(1, a + 0.15), -0.15); g.fillRect(1, 14, 14, 1); g.fillRect(14, 1, 1, 14);
    glassStreak(g, 0.4);
  });
  // hatch: planks with two iron straps and a few holes to see through
  tile('hatch', (g, r) => {
    g.drawImage(tileCanvases.get('oak_planks')!, 0, 0);
    g.fillStyle = '#6a4a28'; g.fillRect(0, 0, 16, 1); g.fillRect(0, 15, 16, 1); g.fillRect(0, 0, 1, 16); g.fillRect(15, 0, 1, 16);
    g.fillStyle = '#4a4a52'; g.fillRect(1, 3, 14, 2); g.fillRect(1, 11, 14, 2);
    g.fillStyle = '#7a7a84'; g.fillRect(1, 3, 14, 1); g.fillRect(1, 11, 14, 1);
    for (const [x, y] of [[4, 7], [10, 7], [7, 8]]) g.clearRect(x, y, 2, 2);
    void r;
  });
  // hanging lamp: a dark iron cage round a warm flame
  tile('lantern', (g, r) => {
    clear(g);
    g.fillStyle = '#2e2e36'; g.fillRect(0, 0, 16, 16);
    for (let y = 2; y < 14; y++) for (let x = 2; x < 14; x++) {
      const d = Math.hypot(x - 7.5, y - 8) / 7;
      px(g, x, y, mix('#fff4c0', '#f0902a', Math.min(1, d * 1.1 + (r() - 0.5) * 0.1)));
    }
    g.fillStyle = '#2e2e36'; g.fillRect(7, 2, 2, 12);
    g.fillStyle = '#4a4a56'; g.fillRect(0, 0, 16, 2); g.fillRect(0, 14, 16, 2);
  });
  tile('lantern_top', (g, r) => { speckle(g, r, '#3a3a44', 0.1); g.fillStyle = '#56565f'; g.fillRect(0, 0, 16, 1); g.fillRect(0, 0, 1, 16); });
  tile('lantern_chain', g => { g.fillStyle = '#3a3a44'; g.fillRect(0, 0, 16, 16); g.fillStyle = '#6a6a76'; for (let y = 0; y < T; y += 4) g.fillRect(0, y, 16, 2); });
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
    speckle(g, r, '#b8643a', 0.06);
    g.fillStyle = '#d07a4a'; g.fillRect(0, 0, 16, 2); g.fillStyle = '#8a4426'; g.fillRect(0, 2, 16, 1); g.fillRect(0, 15, 16, 1);
  });
  tile('planter_top', (g, r) => { speckle(g, r, '#4a2e1a', 0.15); g.fillStyle = '#b8643a'; g.fillRect(0, 0, 16, 1); g.fillRect(0, 15, 16, 1); g.fillRect(0, 0, 1, 16); g.fillRect(15, 0, 1, 16); });
  // decorative stones: soft layered rock, and a polished, cut version of each
  const rock = (name: string, base: RGB, vein: RGB, veins: number) => ptile(name, r => {
    const im = newImg(), lo = fbm(r, [[2, 0.5, 4], [4, 0.3], [8, 0.2]]), fine = vnoise(r, 16);
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const k = y * T + x;
      setp(im, x, y, tone(lerpc(base, vein, clamp01(lo[k] * veins)), lo[k] * 0.06 + fine[k] * 0.05 + (r() - 0.5) * 0.05));
    }
    cracks(im, r, 1, 3, -0.18, 0.06);
    return im;
  });
  const polished = (name: string, from: string) => ptile(name, r => {
    const src = imgs.get(from)!, im = newImg();
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      // smoothed: the average of a few neighbours, so the grain is soft
      const a = getp(src, x, y), b = getp(src, x + 1, y), c = getp(src, x, y + 1);
      setp(im, x, y, tone([(a[0] * 2 + b[0] + c[0]) / 4, (a[1] * 2 + b[1] + c[1]) / 4, (a[2] * 2 + b[2] + c[2]) / 4], 0.07));
    }
    // a bevelled border: lit top-left, shaded bottom-right
    for (let i = 0; i < T; i++) { tweak(im, i, 0, 0.22); tweak(im, 0, i, 0.18); tweak(im, i, 15, -0.3); tweak(im, 15, i, -0.26); }
    // cut into four tiles with fine seams
    for (let i = 1; i < 15; i++) { tweak(im, i, 7, -0.16); tweak(im, 7, i, -0.16); tweak(im, i, 8, 0.1); tweak(im, 8, i, 0.08); }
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
    g.drawImage(tileCanvases.get('stone_bricks')!, 0, 0);
    const line = (pts: number[][]) => { for (const [x, y] of pts) { px(g, x, y, 'rgba(30,30,36,0.75)'); if (r() > 0.4) px(g, x + 1, y + 1, 'rgba(255,255,255,0.12)'); } };
    line([[2, 1], [3, 2], [3, 3], [4, 4], [5, 4], [5, 5], [6, 6]]);
    line([[12, 9], [11, 10], [11, 11], [10, 12], [10, 13], [9, 14]]);
    line([[9, 2], [10, 3], [12, 3], [13, 4]]);
    line([[1, 10], [2, 11], [3, 12], [4, 12]]);
  });
  tile('mossy_stone_bricks', (g, r) => {
    g.drawImage(tileCanvases.get('stone_bricks')!, 0, 0);
    const moss = ['#4a7a2a', '#5a8a30', '#3a6a24', '#6a9a3a'];
    // moss grows down from the top and gathers in the mortar lines
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const p = (y < 3 ? 0.75 - y * 0.18 : 0) + (y === 7 || y === 15 ? 0.45 : 0) + (r() < 0.08 ? 0.5 : 0);
      if (r() < p) px(g, x, y, moss[Math.floor(r() * moss.length)]);
    }
  });
}

/** Hotbar pictures for the new shapes: little 3D boxes, or the flat tile. Returns false for other shapes. */
function drawShapeIcon(g: P, id: number, meta = 0): boolean {
  const d = block(id), f = VARIES[id] ? metaTiles(id, meta) : faceTiles(id), s = ICON / 2;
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
    case 'ladder': case 'pane': g.drawImage(tileCanvases.get(f[0])!, 0, 0, ICON, ICON); return true;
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
  const im = newImg(), lo = fbm(r, [[4, 0.6], [8, 0.4]]), hue = vnoise(r, 2), strata = vnoise(r, 2, 8);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x, h = hue[k];
    const c = h > 0 ? lerpc(base, lit, h * 0.55) : lerpc(base, dark, -h * 0.55);
    setp(im, x, y, tone(c, lo[k] * 0.06 + strata[k] * layers + (r() - 0.5) * 0.07));
  }
  return im;
}
/** Faceted nodules of a mineral set into a stone image (like the ores above, on any stone). */
function rzOre(r: () => number, base: Img, c: RGB, glint: boolean): Img {
  const im = Float32Array.from(base), mask = new Uint8Array(T * T);
  for (let i = 0; i < 5; i++) {
    const x = i < 4 ? (i % 2) * 8 + Math.floor(r() * 6) : Math.floor(r() * T), y = i < 4 ? (i >> 1) * 8 + Math.floor(r() * 6) : Math.floor(r() * T);
    for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1], [2, 1]]) if (r() > 0.2 || (a === 0 && b === 0)) mask[wrap(y + b) * T + wrap(x + a)] = 1;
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
  if (glint) for (let i = 0; i < 4; i++) { const x = Math.floor(r() * T), y = Math.floor(r() * T); if (m(x, y)) setp(im, x, y, tone(c, 0.75)); }
  return im;
}
/** Cut-stone bricks in two staggered rows per half, lit top edges and dark mortar. */
function rzBricks(r: () => number, stone: RGB, mortar: RGB): Img {
  const im = newImg(), fine = vnoise(r, 16), lo = vnoise(r, 4);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x, row = y >> 2, off = row % 2 ? 4 : 0, bx = (x + off) % 8;
    if (y % 4 === 3 || bx === 7) { setp(im, x, y, tone(mortar, fine[k] * 0.05)); continue; }
    let kk = lo[k] * 0.05 + fine[k] * 0.05 + (((x + off) >> 3) + row) % 3 * 0.025;
    if (y % 4 === 0) kk += 0.1; else if (y % 4 === 2) kk -= 0.06;
    if (bx === 0) kk += 0.05; else if (bx === 6) kk -= 0.06;
    setp(im, x, y, tone(stone, kk));
  }
  return im;
}
/** A glowing gem face: diamond facets with bright edges (alpha kept 255; the block glows by light). */
function rzCrystal(r: () => number, base: RGB, hi: RGB): Img {
  const im = newImg(), v = voronoi(r, 6);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x, f = (v.id[k] * 37 % 7) / 7;
    let c = lerpc(base, hi, f * 0.55);
    const shade = -(v.dx[k] * 0.6 + v.dy[k]) / 5;
    c = tone(c, shade * 0.18 + (r() - 0.5) * 0.04);
    if (v.gap[k] < 0.7) c = tone(hi, 0.35);
    setp(im, x, y, c);
  }
  for (let i = 0; i < 5; i++) setp(im, Math.floor(r() * T), Math.floor(r() * T), [255, 255, 255]);
  return im;
}
/** The shimmering surface of a portal: a soft spiral of two colours with sparkles and a few see-through gaps. */
function rzPortal(r: () => number, a: RGB, b: RGB, spark: RGB): Img {
  const im = newImg(), n = vnoise(r, 4);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x, dx = x - 7.5, dy = y - 7.5, d = Math.sqrt(dx * dx + dy * dy), ang = Math.atan2(dy, dx);
    const s = Math.sin(ang * 2 + d * 0.9 + n[k] * 1.4);
    const c = lerpc(a, b, clamp01(s * 0.5 + 0.5));
    const alpha = s < -0.82 && r() < 0.7 ? 0 : 255; // gaps you can just see through
    setp(im, x, y, tone(c, (r() - 0.5) * 0.1 + (s > 0.85 ? 0.25 : 0)), alpha);
  }
  for (let i = 0; i < 9; i++) { const x = Math.floor(r() * T), y = Math.floor(r() * T); setp(im, x, y, spark); }
  return im;
}
/** A plant card drawn into an empty (see-through) tile. */
function rzCard(paint: (im: Img, r: () => number) => void) { return (r: () => number) => { const im = newImg(); paint(im, r); return im; }; }

// portals
ptile('glimmer_portal', r => rzPortal(r, [120, 60, 220], [70, 220, 230], [255, 250, 255]));
ptile('underglow_portal', r => rzPortal(r, [230, 120, 40], [60, 200, 170], [255, 240, 190]));
// the Underglow portal frame: polished slate bricks with glowshroom light in the joints
ptile('glowcap_bricks', r => {
  const im = rzBricks(r, [84, 88, 104], [40, 80, 80]);
  for (let i = 0; i < 6; i++) { const x = Math.floor(r() * T), y = (Math.floor(r() * 4) * 4 + 3); setp(im, x, y, [120, 240, 220]); setp(im, x + 1, y, [80, 200, 190]); }
  return im;
});
// Glimmer Realm
const PALE: RGB = [206, 200, 222];
ptile('palestone', r => { const im = rzStone(r, PALE, [226, 220, 236], [176, 172, 200], 0.04); cracks(im, r, 1, 4, -0.16, 0.06); return im; });
const STARMOSS: RGB = [104, 196, 196];
ptile('starmoss_top', r => {
  const im = newImg(), lo = fbm(r, [[2, 0.5], [4, 0.5]]), hue = vnoise(r, 4);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x;
    setp(im, x, y, tone(lerpc(STARMOSS, [150, 140, 220], clamp01(hue[k] * 0.6 + 0.3)), lo[k] * 0.08 + (r() - 0.5) * 0.1));
  }
  for (let i = 0; i < 7; i++) { const x = Math.floor(r() * T), y = Math.floor(r() * T); setp(im, x, y, [250, 246, 255]); tweak(im, x + 1, y + 1, -0.15); } // tiny star flowers
  return im;
});
ptile('starmoss_side', r => {
  const im = Float32Array.from(imgs.get('palestone')!), top = imgs.get('starmoss_top')!, edge = vnoise(r, 8, 1);
  for (let x = 0; x < T; x++) {
    const d = Math.round(3 + edge[x] * 1.5);
    for (let y = 0; y < d; y++) setp(im, x, y, tone(getp(top, x, y + 4), y === d - 1 ? -0.18 : 0));
    tweak(im, x, d, -0.25);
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
ptile('crystalwood_log', r => {
  const im = newImg(), lo = vnoise(r, 8, 2), fine = vnoise(r, 16);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const k = y * T + x; setp(im, x, y, tone(CWOOD, lo[k] * 0.1 + fine[k] * 0.05)); }
  // shiny streaks of crystal running up the trunk
  for (let i = 0; i < 4; i++) { const x = Math.floor((i * T) / 4 + r() * 3); for (let y = 0; y < T; y++) if (r() > 0.15) { setp(im, x, y, tone([170, 236, 246], (r() - 0.5) * 0.1)); tweak(im, x + 1, y, -0.18); } }
  return im;
});
ptile('crystalwood_log_top', r => {
  const im = newImg(), n = vnoise(r, 4);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x, cheb = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)), d = Math.hypot(x - 7.5, y - 7.5) + n[k] * 0.4;
    if (cheb > 6.5) { setp(im, x, y, tone(CWOOD, n[k] * 0.1 - 0.1)); continue; }
    setp(im, x, y, tone(lerpc([210, 236, 250], [176, 160, 226], clamp01(d / 6.5)), (d % 1.6 < 0.5 ? -0.12 : 0.03)));
  }
  return im;
});
ptile('crystalwood_planks', r => {
  const im = newImg(), fine = vnoise(r, 16);
  for (let p = 0; p < 4; p++) {
    const grain = vnoise(r, 2, 16), pt = (r() - 0.5) * 0.1, seam = p % 2 ? 4 : 12;
    for (let y = p * 4; y < p * 4 + 4; y++) for (let x = 0; x < T; x++) {
      const k = y * T + x;
      let kk = pt + grain[k] * 0.08 + fine[k] * 0.03;
      if (y % 4 === 3) kk = -0.3; else if (y % 4 === 0) kk += 0.08;
      if (x === seam && y % 4 !== 3) kk = -0.25;
      setp(im, x, y, tone([186, 176, 224], kk));
    }
  }
  return im;
});
ptile('crystal_leaves', r => {
  const im = newImg();
  for (let i = 0; i < 24; i++) {
    const cx = r() * T, cy = r() * T, rad = 1.6 + r() * 1.2, col: RGB = r() < 0.5 ? [150, 120, 240] : [110, 220, 236];
    for (let y = Math.floor(cy - rad); y <= Math.ceil(cy + rad); y++) for (let x = Math.floor(cx - rad); x <= Math.ceil(cx + rad); x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy, d = Math.sqrt(dx * dx + dy * dy);
      if (d > rad) continue;
      let kk = -(dx * 0.5 + dy * 0.8) / rad * 0.2 + (r() - 0.5) * 0.15;
      if (d > rad - 1) kk += dx + dy < 0 ? 0.22 : -0.2;
      setp(im, x, y, tone(col, kk));
    }
  }
  for (let i = 0; i < 6; i++) setp(im, Math.floor(r() * T), Math.floor(r() * T), [255, 255, 255]);
  return im;
});
ptile('starlite_ore', r => rzOre(r, imgs.get('palestone')!, [236, 150, 255], true));
ptile('starlite_block', r => rzCrystal(r, [214, 130, 250], [255, 214, 255]));
ptile('glimmer_crystal', r => rzCrystal(r, [96, 200, 236], [196, 246, 255]));
// Underglow
const DUSK: RGB = [92, 78, 88];
ptile('duskstone', r => { const im = rzStone(r, DUSK, [110, 92, 96], [72, 64, 80], 0.07); cracks(im, r, 2, 4, -0.3, 0.08); return im; });
const MOSS: RGB = [70, 170, 130];
ptile('glowmoss_top', r => {
  const im = newImg(), lo = fbm(r, [[4, 0.6], [8, 0.4]]);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const k = y * T + x; setp(im, x, y, tone(MOSS, lo[k] * 0.12 + (r() - 0.5) * 0.12)); }
  for (let i = 0; i < 10; i++) { const x = Math.floor(r() * T), y = Math.floor(r() * T); setp(im, x, y, [190, 255, 220]); } // glowing specks
  return im;
});
ptile('glowmoss_side', r => {
  const im = Float32Array.from(imgs.get('duskstone')!), top = imgs.get('glowmoss_top')!, edge = vnoise(r, 8, 1), drip = vnoise(r, 16, 1);
  for (let x = 0; x < T; x++) {
    let d = Math.round(3 + edge[x] * 1.5);
    if (drip[x] > 0.6) d += 3; // moss hanging down the side
    for (let y = 0; y < d; y++) setp(im, x, y, tone(getp(top, x, y + 3), y === d - 1 ? -0.2 : 0));
    tweak(im, x, d, -0.25);
  }
  return im;
});
ptile('shroom_stem', r => {
  const im = newImg(), fine = vnoise(r, 16, 4);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x;
    setp(im, x, y, tone([226, 214, 190], fine[k] * 0.06 + (x % 4 === 0 ? -0.07 : 0) + (r() - 0.5) * 0.04));
  }
  return im;
});
ptile('shroom_stem_top', r => {
  const im = newImg();
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const d = Math.hypot(x - 7.5, y - 7.5);
    setp(im, x, y, tone(d > 6.5 ? [204, 190, 166] : [238, 228, 206], (d % 2 < 0.6 ? -0.05 : 0) + (r() - 0.5) * 0.05));
  }
  return im;
});
function rzCap(r: () => number, c: RGB, spot: RGB): Img {
  const im = newImg(), lo = fbm(r, [[2, 0.5], [4, 0.5]]);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const k = y * T + x; setp(im, x, y, tone(c, lo[k] * 0.1 + (r() - 0.5) * 0.06)); }
  for (let i = 0; i < 5; i++) {
    const cx = r() * T, cy = r() * T, rad = 1.2 + r() * 1.1;
    for (let y = Math.floor(cy - rad); y <= cy + rad; y++) for (let x = Math.floor(cx - rad); x <= cx + rad; x++) if (Math.hypot(x + 0.5 - cx, y + 0.5 - cy) < rad) setp(im, x, y, tone(spot, (r() - 0.5) * 0.06));
  }
  return im;
}
ptile('teal_cap', r => rzCap(r, [40, 190, 186], [200, 255, 240]));
ptile('amber_cap', r => rzCap(r, [236, 140, 40], [255, 232, 160]));
ptile('glow_vine', rzCard((im, r) => {
  for (const x0 of [4, 8, 11]) {
    let x = x0;
    for (let y = 0; y < 15; y++) { setp(im, x, y, tone([70, 170, 120], (r() - 0.5) * 0.15)); if (r() < 0.25) x += r() < 0.5 ? -1 : 1; if (y % 4 === 3) setp(im, x + 1, y, [200, 255, 210]); }
    setp(im, x, 15, [230, 255, 200]);
  }
}));
ptile('emberite_ore', r => rzOre(r, imgs.get('duskstone')!, [255, 130, 50], true));
ptile('emberite_block', r => rzCrystal(r, [232, 104, 34], [255, 210, 120]));
ptile('duskstone_bricks', r => rzBricks(r, [104, 88, 98], [50, 42, 50]));

// ---------------------------------------------------------------- new biomes: mesa, swamp, jungle, savanna, cherry grove
ptile('red_sand', r => {
  const im = newImg(), lo = fbm(r, [[4, 0.6], [8, 0.4]]), warp = vnoise(r, 4);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x, rip = Math.sin(((x + 2 * y) / T) * Math.PI * 4 + warp[k] * 1.5);
    let kk = rip * 0.035 + lo[k] * 0.05 + (r() - 0.5) * 0.08;
    const q = r();
    if (q < 0.05) kk -= 0.15; else if (q > 0.97) kk += 0.14;
    setp(im, x, y, toneH(lerpc([196, 110, 56], [178, 96, 48], clamp01(lo[k] * 0.5 + 0.5)), kk, WARM_SH));
  }
  return im;
});
/** Fired clay: smooth and matte, with faint soft blotches and a few tiny grains. */
function terracottaImg(r: () => number, c: RGB): Img {
  const im = newImg(), lo = fbm(r, [[2, 0.5], [4, 0.35], [8, 0.15]]), fine = vnoise(r, 16);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x;
    setp(im, x, y, toneH(c, lo[k] * 0.05 + fine[k] * 0.025 + (r() - 0.5) * 0.035, WARM_SH));
  }
  for (let i = 0; i < 7; i++) { const x = Math.floor(r() * T), y = Math.floor(r() * T); tweak(im, x, y, r() > 0.5 ? 0.07 : -0.09); }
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
for (const [k, v] of Object.entries(CLAY)) ptile(k === 'plain' ? 'terracotta' : `terracotta_${k}`, r => terracottaImg(r, v.c));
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
for (const [k, v] of Object.entries(CLAY)) ptile(`glazed_${k}`, r => {
  const im = newImg(), lo = fbm(r, [[2, 0.6], [4, 0.4]]), f = MOTIF[k];
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    // three samples per pixel so the curves come out smooth
    const a = f(x + 0.3, y + 0.3), b = f(x + 0.7, y + 0.7), c0 = f(x + 0.5, y + 0.5);
    const code = a === b ? a : c0;
    const col = code === 1 ? v.ink : code === 2 ? v.acc : v.base;
    let kk = lo[y * T + x] * 0.04 + (r() - 0.5) * 0.03;
    if (code === 0 && (a !== c0 || b !== c0)) kk -= 0.1; // a soft line where the glaze meets the paint
    // glossy: a soft sheen across the upper left, the rim a touch darker where the glaze pooled
    kk += 0.16 * Math.exp(-((x + y - 8) ** 2) / 6);
    if (x === 0 || y === 0) kk += 0.05;
    if (x === T - 1 || y === T - 1) kk -= 0.1;
    setp(im, x, y, toneH(col, kk, WARM_SH, [255, 252, 244]));
  }
  for (const [gx, gy] of [[3, 2], [4, 2], [2, 3]]) tweak(im, gx, gy, 0.45);
  return im;
});
ptile('mud', r => {
  const im = newImg(), lo = fbm(r, [[2, 0.5], [4, 0.3], [8, 0.2]]), wet = vnoise(r, 4);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x;
    let c = lerpc([74, 56, 44], [92, 70, 52], clamp01(lo[k] * 0.6 + 0.5));
    if (wet[k] > 0.45) c = lerpc(c, [70, 66, 62], 0.5); // shiny wet patches
    setp(im, x, y, toneH(c, lo[k] * 0.06 + (r() - 0.5) * 0.06 + (wet[k] > 0.62 ? 0.12 : 0), WARM_SH, [200, 205, 215]));
  }
  for (let i = 0; i < 5; i++) { const x = Math.floor(r() * T), y = Math.floor(r() * T); tweak(im, x, y, -0.25); tweak(im, x + 1, y, 0.08); }
  // a couple of root threads
  for (let i = 0; i < 2; i++) { let x = Math.floor(r() * T); const y0 = Math.floor(r() * T); for (let s = 0; s < 5; s++) { setp(im, x, y0 + s, [128, 100, 66]); x += r() < 0.5 ? 1 : 0; } }
  return im;
});
/** Grass top in any colours (the same look as the green grass block). */
function grassOf(r: () => number, base: RGB, yel: RGB, blue: RGB): Img {
  const im = newImg(), lo = fbm(r, [[2, 0.5], [4, 0.35], [8, 0.15]]), hue = vnoise(r, 4);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x, h = hue[k];
    const c = h > 0 ? lerpc(base, yel, h * 0.75) : lerpc(base, blue, -h * 0.7);
    setp(im, x, y, tone(c, lo[k] * 0.08 + (r() - 0.5) * 0.11));
  }
  for (let i = 0; i < 26; i++) { const x = Math.floor(r() * T), y = Math.floor(r() * T); tweak(im, x, y, 0.13); tweak(im, x, y + 1, -0.12); }
  return im;
}
for (const [k, c] of [['swamp_grass', [[78, 112, 54], [104, 116, 50], [56, 98, 70]]], ['golden_grass', [[188, 170, 74], [210, 178, 76], [160, 160, 70]]]] as [string, RGB[]][]) {
  ptile(`${k}_top`, r => grassOf(r, c[0], c[1], c[2]));
  ptile(`${k}_side`, r => { const top = imgs.get(`${k}_top`)!; return overhangImg(r, (x, y, edge) => tone(getp(top, x, y + 5), edge ? -0.2 : -0.04 * y)); });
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
  ptile(`${k}_log`, r => barkImg(r, k, hex(w.bark)));
  ptile(`${k}_log_top`, r => logTopImg(r, hex(w.bark), inner));
  ptile(`${k}_planks`, r => planksImg(r, hex(w.plank)));
  ptile(`${k}_leaves`, r => {
    const im = leavesImg(r, k, hex(w.leaf));
    if (k === 'blossom') for (let i = 0; i < 14; i++) { const x = Math.floor(r() * T), y = Math.floor(r() * T); if (alphaAt(im, x, y)) setp(im, x, y, r() > 0.5 ? [255, 236, 244] : [220, 110, 160]); }
    if (k === 'jungle') for (let i = 0; i < 4; i++) { const x = Math.floor(r() * T), y = Math.floor(r() * T); if (alphaAt(im, x, y)) setp(im, x, y, [150, 200, 70]); }
    return im;
  });
  tile(`${k}_leaves_fast`, g => { g.fillStyle = shade(w.leaf, -0.55); g.fillRect(0, 0, T, T); g.drawImage(tileCanvases.get(`${k}_leaves`)!, 0, 0); });
  tile(`${k}_sapling`, (g, r) => {
    for (let y = 9; y < 16; y++) px(g, 7, y, w.bark);
    for (let i = 0; i < 26; i++) { const x = 4 + Math.floor(r() * 8), y = 2 + Math.floor(r() * 8); px(g, x, y, shade(w.leaf, (r() - 0.5) * 0.3)); }
  });
  ptile(`peeled_${k}_log`, r => peeledImg(r, inner));
  ptile(`peeled_${k}_log_top`, r => logTopImg(r, toneH(inner, -0.24, WARM_SH), inner, true));
}

// ---------------------------------------------------------------- the Good Witch's candy house (world/candyhouse.ts)
{
  const GINGER: RGB = [176, 104, 52], ICING: RGB = [252, 248, 244], CHOC: RGB = [104, 60, 38], PINK: RGB = [246, 150, 190];
  /** Baked dough: warm and soft, with crumbs and a few darker baked spots. */
  const dough = (r: () => number, c: RGB) => {
    const im = newImg(), lo = fbm(r, [[4, 0.6], [8, 0.4]]);
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) setp(im, x, y, toneH(c, lo[y * T + x] * 0.07 + (r() - 0.5) * 0.06, WARM_SH));
    for (let i = 0; i < 10; i++) tweak(im, Math.floor(r() * T), Math.floor(r() * T), r() > 0.5 ? -0.16 : 0.1);
    return im;
  };
  // gingerbread: dough with a wavy line of white icing along the top and bottom and icing dots in the middle
  ptile('candy_gingerbread', r => {
    const im = dough(r, GINGER);
    for (let x = 0; x < T; x++) { const y = 1 + (Math.floor(x / 2) % 2); setp(im, x, y, toneH(ICING, -0.04 * (x % 2))); setp(im, x, 15 - y, toneH(ICING, -0.08)); }
    for (const [x, y] of [[4, 6], [11, 6], [7, 9], [4, 11], [11, 11]]) { setp(im, x, y, ICING); setp(im, x + 1, y, toneH(ICING, -0.12)); setp(im, x, y + 1, toneH(ICING, -0.15)); }
    return im;
  });
  ptile('candy_gingerbread_top', r => {
    const im = dough(r, tone(GINGER, 0.05));
    // a square of icing with little candy buttons on the corners
    for (let k = 2; k <= 13; k++) { setp(im, k, 2, ICING); setp(im, k, 13, toneH(ICING, -0.1)); setp(im, 2, k, ICING); setp(im, 13, k, toneH(ICING, -0.1)); }
    const btn: RGB[] = [[230, 60, 70], [80, 180, 90], [70, 130, 230], [250, 200, 60]];
    [[2, 2], [13, 2], [2, 13], [13, 13]].forEach(([x, y], i) => setp(im, x, y, btn[i]));
    return im;
  });
  // frosting: thick and creamy on top with sprinkles, dripping down the sides over pink cake
  ptile('candy_frosting_top', r => {
    const im = newImg(), sw = vnoise(r, 4);
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const s = Math.sin((x + y) * 0.9 + sw[y * T + x] * 3); setp(im, x, y, toneH(ICING, s * 0.05 - 0.04 + (r() - 0.5) * 0.03, COOL_SH)); }
    const spr: RGB[] = [[240, 80, 120], [90, 190, 240], [250, 210, 70], [130, 210, 110], [180, 120, 230]];
    for (let i = 0; i < 12; i++) setp(im, Math.floor(r() * T), Math.floor(r() * T), spr[i % spr.length]);
    return im;
  });
  ptile('candy_frosting', r => {
    const im = dough(r, PINK);
    for (let x = 0; x < T; x++) {
      const drip = 4 + Math.floor(Math.abs(Math.sin(x * 1.7 + 1)) * 5 * (x % 3 === 0 ? 1 : 0.5));
      for (let y = 0; y < drip; y++) setp(im, x, y, toneH(ICING, (y === drip - 1 ? -0.12 : 0) + (r() - 0.5) * 0.03 - x * 0.002, COOL_SH));
    }
    for (let x = 0; x < T; x++) tweak(im, x, 15, -0.15);
    return im;
  });
  // candy cane: red and white stripes on a slant (a pinwheel on the ends), glossy
  const stripes = (r: () => number, top: boolean) => {
    const im = newImg();
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const band = top ? Math.floor(Math.atan2(y - 7.5, x - 7.5) / (Math.PI / 4) + 8) % 2 : Math.floor((x + y) / 4) % 2;
      const c: RGB = band ? [226, 40, 52] : [250, 246, 242];
      const sheen = top ? (Math.hypot(x - 7.5, y - 7.5) < 2 ? 0.15 : 0) : (x === 4 || x === 5 ? 0.18 : x >= 13 ? -0.12 : 0);
      setp(im, x, y, toneH(c, sheen + (r() - 0.5) * 0.04, WARM_SH));
    }
    return im;
  };
  ptile('candy_cane', r => stripes(r, false));
  ptile('candy_cane_top', r => stripes(r, true));
  // chocolate: a bar of four squares with bevelled edges
  ptile('candy_chocolate', r => {
    const im = newImg();
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const lx = x % 8, ly = y % 8;
      let k = (r() - 0.5) * 0.04;
      if (lx === 0 || ly === 0) k = -0.32; else if (lx === 1 || ly === 1) k = 0.16; else if (lx === 7 || ly === 7) k = -0.16;
      setp(im, x, y, toneH(CHOC, k, WARM_SH));
    }
    for (const [x, y] of [[3, 3], [11, 11]]) { tweak(im, x, y, 0.2); tweak(im, x + 1, y, 0.12); }
    return im;
  });
  // gumdrops: sugar-coated jelly sweets in bright colours, packed together
  ptile('candy_gumdrop', r => {
    const im = newImg(), v = voronoi(r, 7);
    const cols: RGB[] = [[90, 200, 80], [240, 70, 90], [250, 190, 40], [150, 90, 220], [60, 170, 230], [250, 120, 40], [240, 110, 190]];
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const k = y * T + x, c = cols[v.id[k] % cols.length];
      let kk = v.gap[k] < 0.9 ? -0.35 : (-v.dx[k] - v.dy[k]) * 0.05;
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
  ptile('candy_cotton', r => {
    const im = newImg(), n = fbm(r, [[2, 0.5], [4, 0.35], [8, 0.15]]), m = vnoise(r, 2);
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const k = y * T + x;
      setp(im, x, y, toneH(lerpc(PINK, [150, 200, 250], clamp01(m[k] * 0.8 + 0.5)), n[k] * 0.12 + 0.12 + (r() - 0.5) * 0.05));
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
  ptile('candy_peppermint', r => {
    const im = newImg();
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const dx = x - 7.5, dy = y - 7.5, d = Math.hypot(dx, dy);
      const sw = Math.floor((Math.atan2(dy, dx) + d * 0.18) / (Math.PI / 4) + 16) % 2;
      const c: RGB = d > 7.2 ? [236, 230, 226] : sw ? [220, 40, 50] : [252, 248, 246];
      setp(im, x, y, toneH(c, (dx + dy < -6 ? 0.1 : 0) + (r() - 0.5) * 0.04));
    }
    return im;
  });
  // wafer: crisp biscuit with a diamond grid on top and creamy layers on the side
  ptile('candy_wafer_top', r => {
    const im = newImg();
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const g = (x + y) % 4 === 0 || (x - y + 16) % 4 === 0;
      setp(im, x, y, toneH([222, 168, 96], (g ? -0.22 : 0.05) + (r() - 0.5) * 0.05, WARM_SH));
    }
    return im;
  });
  ptile('candy_wafer', r => {
    const im = newImg();
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const cream = y % 4 === 2;
      setp(im, x, y, cream ? toneH(PINK, 0.25 + (r() - 0.5) * 0.04) : toneH([222, 168, 96], (y % 4 === 3 ? -0.12 : 0.02) + (x % 4 === 0 ? -0.08 : 0) + (r() - 0.5) * 0.05, WARM_SH));
    }
    return im;
  });
}
// ---------------------------------------------------------------- farming (farming.ts): wet farmland, crops at each
// stage, stems, sugar cane, berry bushes and cake. Plant cards are drawn from the bottom up (crop cards stand on the ground).
tile('farmland_wet', (g, r) => {
  g.drawImage(tileCanvases.get('farmland')!, 0, 0);
  g.fillStyle = 'rgba(26,14,30,0.42)'; g.fillRect(0, 0, T, T);
  for (let i = 0; i < 7; i++) px(g, Math.floor(r() * T), 2 + 4 * Math.floor(r() * 4), 'rgba(170,190,220,0.35)'); // a glint of water in the furrows
});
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
  const im = newImg(), grain = vnoise(r, 2, 16), streak = vnoise(r, 6, 16), fine = vnoise(r, 16), oak: RGB = [178, 124, 70];
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x;
    let kk = grain[k] * 0.06 + fine[k] * 0.02;
    if (streak[k] > 0.45) kk -= 0.09; else if (streak[k] < -0.5) kk += 0.05;
    // varnish: a soft lighter band
    kk += Math.max(0, 0.06 - Math.abs(x - y * 0.6 - 4) * 0.02);
    setp(im, x, y, toneH(oak, kk, WARM_SH));
  }
  if (frameK) frame(im, frameK);
  return im;
}
ptile('furn_oak', r => furnOakImg(r));
ptile('furn_oak_top', r => furnOakImg(r, 0.14));
ptile('table_top', r => {
  // two long boards running along x (so joined tables run on seamlessly), polished with a light streak
  const im = newImg(), fine = vnoise(r, 16), oak: RGB = [184, 130, 74];
  for (let p = 0; p < 2; p++) {
    const grain = vnoise(r, 2, 16), pt = (r() - 0.5) * 0.08;
    for (let y = p * 8; y < p * 8 + 8; y++) for (let x = 0; x < T; x++) {
      const k = y * T + x, row = y % 8;
      let kk = pt + grain[k] * 0.07 + fine[k] * 0.02;
      if (row === 7) kk = -0.3; else if (row === 0) kk += 0.07; else if (row === 6) kk -= 0.05;
      if (row > 1 && row < 5 && Math.abs(((x + y * 2) % 16) - 6) < 2) kk += 0.07; // the varnish catching the light
      setp(im, x, y, toneH(oak, kk, WARM_SH));
    }
  }
  return im;
});
ptile('chair_seat', r => {
  // a woven rush seat
  const im = newImg(), rush: RGB = [206, 170, 96];
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const a = ((x + y) >> 1) & 1, b = ((x - y + 32) >> 1) & 1;
    const d = Math.abs((x - 7.5)) > Math.abs(y - 7.5) ? a : b;
    setp(im, x, y, toneH(rush, (d ? 0.08 : -0.12) + (r() - 0.5) * 0.06, WARM_SH));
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
ptile('cupboard_side', r => furnOakImg(r, 0.12));
ptile('cupboard_front_low', r => cupboardDoors(r, true));
ptile('cupboard_front_high', r => cupboardDoors(r, false));
ptile('nightstand_top', r => furnOakImg(r, 0.16));
ptile('nightstand_side', r => { const im = furnOakImg(r); for (let x = 0; x < T; x++) { tweak(im, x, 6, 0.14); tweak(im, x, 15, -0.25); } return im; });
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
ptile('lamp_brass', r => { const im = newImg(); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) setp(im, x, y, toneH([214, 166, 68], (x % 4 === 1 ? 0.2 : x % 4 === 3 ? -0.18 : 0) + (r() - 0.5) * 0.05, WARM_SH)); return im; });
ptile('lampshade', r => {
  const im = newImg();
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    let c: RGB = [255, 236, 186];
    c = tone(c, (y > 11 ? -0.04 : 0.02) + ((x & 1) ? -0.03 : 0.02) + (r() - 0.5) * 0.03);
    if (y === 15 || y === 4) c = [232, 168, 96]; // trim
    setp(im, x, y, c);
  }
  return im;
});
ptile('lampshade_top', () => { const im = newImg(); for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const d = Math.hypot(x - 7.5, y - 7.5); setp(im, x, y, d < 3 ? [255, 250, 220] : tone([248, 222, 168], -d * 0.02)); } return im; });
/** White enamel: a cool sheen down the middle, darker toward the edges. */
function enamelImg(r: () => number, base: RGB = [238, 240, 244]): Img {
  const im = newImg();
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const e = Math.min(x, 15 - x, y, 15 - y);
    setp(im, x, y, toneH(base, (e === 0 ? -0.16 : e === 1 ? -0.04 : 0.02) + (r() - 0.5) * 0.025 - Math.abs(x - 6) * 0.006, COOL_SH));
  }
  return im;
}
ptile('fridge_side', r => enamelImg(r));
ptile('fridge_top', r => { const im = enamelImg(r); for (let x = 2; x < 14; x++) for (const y of [11, 13]) tweak(im, x, y, -0.3); return im; });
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
ptile('stove_side', r => enamelImg(r, [228, 230, 236]));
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
for (const c of WOOL_COLORS) ptile(`couch_${c}`, r => {
  const im = newImg(), base = FABRIC[c], n = vnoise(r, 8);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const e = Math.min(x, 15 - x, y, 15 - y);
    let k = n[y * T + x] * 0.04 + ((x + y) % 2 ? 0.025 : -0.025);
    k += e === 0 ? -0.3 : e === 1 ? 0.08 : 0;
    // tufting: a soft dent toward the button
    const d = Math.hypot(x - 7.5, y - 7.5);
    k -= d < 1 ? 0.3 : d < 2.5 ? 0.08 : 0;
    setp(im, x, y, toneH(base, k, WARM_SH));
  }
  return im;
});
// curtains: deep vertical folds
for (const c of WOOL_COLORS) ptile(`curtain_${c}`, r => {
  const im = newImg(), base = FABRIC[c];
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    // (no hem or heading: a curtain two blocks tall reads as one drape)
    const k = Math.sin((x + 0.5) * Math.PI / 2) * 0.16 + Math.sin((y + x * 0.5) * 0.4) * 0.025 + (r() - 0.5) * 0.03;
    setp(im, x, y, toneH(base, k, WARM_SH));
  }
  return im;
});
// paint: smooth plaster with the faintest roller marks
for (const c of WOOL_COLORS) ptile(`paint_${c}`, r => {
  const im = newImg(), base = rgbOf(PAINT_HEX[c]), roll = vnoise(r, 2, 8), fine = vnoise(r, 16);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) setp(im, x, y, toneH(base, roll[y * T + x] * 0.025 + fine[y * T + x] * 0.02, WARM_SH));
  return im;
});
/** Wallpaper: a pale ground in the colour (cream for white) with the pattern printed in the colour. Every
 *  pattern wraps at 16 px, so a papered wall is seamless. */
function wallpaperImg(r: () => number, c: string, p: number): Img {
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
  return im;
}
for (let p = 0; p < WALLPAPER.length; p++) for (const c of WOOL_COLORS) ptile(`wp_${p}_${c}`, r => wallpaperImg(r, c, p));
// cake: frosting on top with berries round the edge; the side (bottom half of the tile, the cake is half a block) is
// a soft sponge with a cream layer, and the cut face shows the layers inside
ptile('cake_top', r => {
  const im = newImg();
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) setp(im, x, y, toneH([250, 244, 238], (r() - 0.5) * 0.05 - (x + y) * 0.004));
  for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2, x = Math.round(7.5 + Math.cos(a) * 5.5), y = Math.round(7.5 + Math.sin(a) * 5.5); setp(im, x, y, [214, 40, 60]); setp(im, x + 1, y, [160, 24, 40]); }
  for (let i = 0; i < 6; i++) setp(im, 5 + Math.floor(r() * 6), 5 + Math.floor(r() * 6), [250, 200, 220]);
  return im;
});
for (const inner of [false, true]) ptile(inner ? 'cake_inner' : 'cake_side', r => {
  const im = newImg();
  for (let y = 8; y < T; y++) for (let x = 0; x < T; x++) {
    let c: RGB = [214, 160, 96]; // sponge
    if (y <= 9) c = [250, 244, 238]; // frosting on top
    else if (inner && y === 12) c = [230, 90, 120]; // jam in the middle
    else if (!inner && y === 10 && (x * 7) % 5 < 2) c = [250, 244, 238]; // drips
    setp(im, x, y, toneH(c, (r() - 0.5) * 0.07 + (y === 15 ? -0.12 : 0), WARM_SH));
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
  speckle(g, r, '#3a4258', 0.06);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const d = Math.hypot(x - 7.5, y - 7.5);
    if (d < 6.2) px(g, x, y, shade('#f4ecd4', (r() - 0.5) * 0.06 - d * 0.008));
    else if (d < 7.6) px(g, x, y, shade('#d8a838', (r() - 0.5) * 0.12 + (y < 8 ? 0.08 : -0.08)));
  }
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; px(g, Math.round(7.5 + Math.sin(a) * 5.2 - 0.5), Math.round(7.5 - Math.cos(a) * 5.2 - 0.5), i % 3 ? '#8a7a68' : '#2a2a3a'); }
  for (let k = 0; k <= 3; k++) px(g, Math.round(7 - k * 0.9), Math.round(7 - k * 0.5), '#20202c'); // hour hand (toward ten)
  for (let k = 0; k <= 4; k++) px(g, Math.round(8 + k * 0.8), Math.round(7 - k * 0.6), '#20202c'); // minute hand (toward two)
  px(g, 7, 7, '#c03030'); px(g, 8, 7, '#c03030');
});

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
const ICON = 32;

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
  const s = ICON / 2, h = d.shape === 'slab' || d.shape === 'bed' ? 0.5 : 1;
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
  const c = document.createElement('canvas');
  c.width = c.height = T;
  const g = c.getContext('2d')!;
  const pd = itemDef(id);
  if (isBlockItem(id) && FURNITURE_ICON.has(block(id).shape)) { c.width = c.height = ICON; drawBlockIcon(c.getContext('2d')!, id); }
  else if (isBlockItem(id)) g.drawImage(tileCanvases.get(faceTiles(id)[4])!, 0, 0);
  else if (pd.places && pd.placeMeta !== undefined) { c.width = c.height = ICON; drawBlockIcon(c.getContext('2d')!, pd.places, pd.placeMeta); }
  else { const def = itemDef(id); const art = ITEM_ART[def.icon]; if (art) drawItemSprite(g, art, def.tint ?? clothTint(id), toolMat(id)); }
  return c;
}
export const tileCanvas = (name: string) => tileCanvases.get(name)!;
/** How many tiles the atlas holds (it has room for COLS * COLS). */
export const tileCount = () => tiles.size;
export { mix };

// make sure every block's textures exist
for (const d of BLOCKS) if (d) for (const n of faceTiles(d.id)) if (!tiles.has(n)) console.warn('block', d.key, 'missing tile', n);
