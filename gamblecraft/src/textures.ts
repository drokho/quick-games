// All of GambleCraft's art, drawn in code: 16x16 block tiles packed into one atlas, plus item icons.

import { BLOCKS, block, WOOL_COLORS } from './blocks';
import { itemDef, isBlockItem } from './items';
import { rng } from './noise';

const T = 16;
const COLS = 16;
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
function stoneImg(r: () => number, base: RGB, warm: RGB, cool: RGB, strataAmt: number, fineAmt: number): Img {
  const im = newImg(), strata = vnoise(r, 2, 8), lo = fbm(r, [[4, 0.6], [8, 0.4]]), hue = vnoise(r, 2);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x, h = hue[k];
    let c = h > 0 ? lerpc(base, warm, h * 0.6) : lerpc(base, cool, -h * 0.6);
    let kk = strata[k] * strataAmt + lo[k] * 0.045 + (r() - 0.5) * fineAmt;
    if (lo[k] < -0.5) kk -= 0.08;
    c = tone(c, kk);
    setp(im, x, y, c);
  }
  return im;
}
ptile('stone', r => { const im = stoneImg(r, [140, 143, 150], [150, 146, 138], [130, 138, 152], 0.08, 0.08); cracks(im, r, 1, 4, -0.26, 0.08); return im; });
function cobbleImg(r: () => number, n: number, mortar: RGB, stones: RGB[], round: number, gapW: number): Img {
  const im = newImg(), v = voronoi(r, n), fine = vnoise(r, 16);
  const col: RGB[] = [];
  for (let i = 0; i < n; i++) col.push(tone(stones[Math.floor(r() * stones.length)], (r() - 0.5) * 0.18));
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x;
    if (v.gap[k] < gapW) { setp(im, x, y, tone(mortar, fine[k] * 0.06)); continue; }
    // rounded stones: lit up-left, shaded down-right, darker rim next to the gaps
    const light = Math.max(-1, Math.min(1, -(v.dx[k] + v.dy[k]) / round));
    const rim = v.gap[k] < gapW + 0.9 ? -0.12 : 0;
    setp(im, x, y, tone(col[v.id[k]], light * 0.16 + rim + fine[k] * 0.05));
  }
  return im;
}
ptile('cobble', r => cobbleImg(r, 9, [84, 86, 92], [[132, 135, 142], [120, 122, 128], [146, 146, 148], [128, 130, 140]], 4.5, 0.9));
ptile('mossy_cobble', r => {
  const im = copyOf('cobble'), m = fbm(r, [[4, 0.7], [8, 0.3]]);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x, c = getp(im, x, y), dark = c[0] < 95; // mortar takes moss first
    const t = m[k] + (dark ? 0.35 : 0);
    if (t > 0.25) {
      const moss = lerpc([70, 122, 48], [118, 156, 62], r() * 0.6 + clamp01(m[k]) * 0.4);
      setp(im, x, y, t < 0.38 ? lerpc(c, moss, 0.5) : tone(moss, dark ? -0.15 : 0));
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
  const im = stoneImg(r, [58, 58, 70], [66, 62, 66], [50, 54, 72], 0.14, 0.14);
  for (let i = 0; i < 7; i++) { const x = Math.floor(r() * T), y = Math.floor(r() * T); tweak(im, x, y, -0.35); if (r() > 0.5) tweak(im, x + 1, y, -0.3); }
  cracks(im, r, 2, 4, -0.4, 0.12);
  return im;
});
tile('slate', (g, r) => { speckle(g, r, '#4e5260', 0.08); for (let y = 2; y < T; y += 4) for (let x = 0; x < T; x++) if (r() > 0.3) px(g, x, y, '#41444f'); });
tile('polished_slate', (g, r) => { speckle(g, r, '#5a5e6c', 0.04); g.strokeStyle = '#3e414c'; g.strokeRect(0.5, 0.5, 15, 15); });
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
  const im = newImg(), lo = vnoise(r, 8, 2), fine = vnoise(r, 16);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const i = y * T + x; setp(im, x, y, tone(bark, lo[i] * 0.1 + fine[i] * 0.05)); }
  if (k === 'birch') {
    // pale papery bark with dark horizontal marks
    const sh = vnoise(r, 4, 2);
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) tweak(im, x, y, sh[y * T + x] * 0.06 - 0.02);
    for (let i = 0; i < 9; i++) {
      const x = Math.floor(r() * T), y = Math.floor(r() * T), L = 2 + Math.floor(r() * 3);
      for (let s = 0; s < L; s++) { setp(im, x + s, y, tone([58, 54, 50], (r() - 0.5) * 0.2)); if (r() > 0.5) tweak(im, x + s, y + 1, -0.12); }
    }
    for (let i = 0; i < 2; i++) { const x = Math.floor(r() * T), y = Math.floor(r() * T); setp(im, x, y, [70, 64, 58]); setp(im, x + 1, y, [52, 48, 44]); setp(im, x, y + 1, [64, 58, 52]); setp(im, x + 1, y + 1, [80, 72, 64]); }
    return im;
  }
  // vertical ridges split by meandering grooves
  const grooves = k === 'pine' ? 4 : 5, deep = k === 'pine' ? -0.4 : -0.34;
  for (let i = 0; i < grooves; i++) {
    const x0 = Math.floor((i * T) / grooves + r() * 2), wig = vnoise(r, 1, 4);
    for (let y = 0; y < T; y++) {
      const x = x0 + Math.round(wig[y * T] * 1.1);
      tweak(im, x, y, deep); tweak(im, x - 1, y, -0.14); tweak(im, x + 1, y, 0.08);
    }
  }
  if (k === 'pine') for (let i = 0; i < 6; i++) { const x = Math.floor(r() * T), y = Math.floor(r() * T); tweak(im, x, y, -0.28); tweak(im, x + 1, y, -0.28); tweak(im, x, y + 1, 0.08); }
  return im;
}
function logTopImg(r: () => number, bark: RGB, inner: RGB): Img {
  const im = newImg(), n = vnoise(r, 4), cx = 7.5 + (r() - 0.5), cy = 7.5 + (r() - 0.5), ringW = 1.5 + r() * 0.3;
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x, cheb = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
    if (cheb > 6.5) { setp(im, x, y, tone(bark, n[k] * 0.12 + (r() - 0.5) * 0.12)); continue; }
    const ex = x - cx, ey = y - cy, d = Math.sqrt(ex * ex + ey * ey) * 0.6 + Math.max(Math.abs(ex), Math.abs(ey)) * 0.4 + n[k] * 0.45;
    const ring = (d / ringW) % 1;
    let c = lerpc(tone(inner, -0.1), tone(inner, 0.05), clamp01(d / 6.5)); // heartwood a touch darker
    let kk = ring < 0.3 ? -0.17 : ring < 0.42 ? -0.07 : 0.03;
    if (cheb > 5.5) kk -= 0.18; // the thin layer under the bark
    if (d < 0.9) kk -= 0.2; // pith
    c = tone(c, kk + (r() - 0.5) * 0.05);
    setp(im, x, y, c);
  }
  // one drying crack from the middle outwards
  const ang = r() * Math.PI * 2;
  for (let s = 2; s < 5; s++) tweak(im, Math.round(cx + Math.cos(ang) * s), Math.round(cy + Math.sin(ang) * s), -0.25);
  return im;
}
function planksImg(r: () => number, plank: RGB): Img {
  const im = newImg(), fine = vnoise(r, 16);
  for (let p = 0; p < 4; p++) {
    const grain = vnoise(r, 2, 16), grain2 = vnoise(r, 4, 8), pt = (r() - 0.5) * 0.12, seam = p % 2 ? 5 : 11;
    for (let y = p * 4; y < p * 4 + 4; y++) for (let x = 0; x < T; x++) {
      const k = y * T + x;
      let kk = pt + grain[k] * 0.09 + grain2[k] * 0.04 + fine[k] * 0.03;
      if (y % 4 === 3) kk = -0.34 + fine[k] * 0.04; // gap between planks
      else if (y % 4 === 0) kk += 0.06; // lit upper edge
      if (x === seam && y % 4 !== 3) kk = -0.3; // butt joint
      else if (x === seam + 1 && y % 4 !== 3) kk += 0.05;
      setp(im, x, y, tone(plank, kk));
    }
    if (r() > 0.55) { const kx = (seam + 4 + Math.floor(r() * 6)) % T, ky = p * 4 + 1; tweak(im, kx, ky, -0.3); tweak(im, kx, ky + 1, -0.22); tweak(im, kx - 1, ky, -0.08); tweak(im, kx + 1, ky + 1, -0.08); tweak(im, kx + 1, ky, 0.06); }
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

/** A log with its bark peeled off: smooth pale wood with long grain and a few streaks. */
function peeledImg(r: () => number, inner: RGB): Img {
  const im = newImg(), grain = vnoise(r, 8, 1), grain2 = vnoise(r, 16, 2), fine = vnoise(r, 16);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const k = y * T + x;
    setp(im, x, y, tone(inner, grain[k] * 0.1 + grain2[k] * 0.05 + fine[k] * 0.03 - 0.04));
  }
  // a couple of long darker streaks where the bark held on
  for (let i = 0; i < 3; i++) {
    const x0 = Math.floor(r() * T), y0 = Math.floor(r() * T), L = 4 + Math.floor(r() * 6);
    for (let s = 0; s < L; s++) tweak(im, x0, y0 + s, -0.12);
  }
  return im;
}
for (const [k, w] of Object.entries(WOODS)) {
  const inner = hex(w.inner);
  ptile(`peeled_${k}_log`, r => peeledImg(r, inner));
  ptile(`peeled_${k}_log_top`, r => logTopImg(r, tone(inner, -0.22), inner));
}

// ---------------------------------------------------------------- ores and minerals
function oreTile(name: string, color: string, light = false) {
  ptile(name, r => {
    const im = copyOf('stone'), c = hex(color), mask = new Uint8Array(T * T);
    // one nodule per quarter (spread out, never piled up), plus a small chip
    for (let i = 0; i < 5; i++) {
      const x = i < 4 ? (i % 2) * 8 + Math.floor(r() * 6) : Math.floor(r() * T), y = i < 4 ? (i >> 1) * 8 + Math.floor(r() * 6) : Math.floor(r() * T);
      if (i === 4) { mask[wrap(y) * T + wrap(x)] = 1; if (r() > 0.5) mask[wrap(y) * T + wrap(x + 1)] = 1; continue; }
      // a 2x2 core with a pixel or two grown on its sides
      for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) if (r() > 0.12 || (a === 0 && b === 0)) mask[wrap(y + b) * T + wrap(x + a)] = 1;
      const extra = Math.floor(r() * 3);
      for (let e = 0; e < extra; e++) { const side = Math.floor(r() * 4); const ex = side === 0 ? -1 : side === 1 ? 2 : Math.floor(r() * 2), ey = side === 2 ? -1 : side === 3 ? 2 : Math.floor(r() * 2); mask[wrap(y + ey) * T + wrap(x + ex)] = 1; }
    }
    const m = (x: number, y: number) => mask[wrap(y) * T + wrap(x)] === 1;
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      if (m(x, y)) {
        // faceted mineral: lit where open to the top-left, dark where open to the bottom-right
        let kk = (r() - 0.5) * 0.08;
        const up = !m(x, y - 1), left = !m(x - 1, y), down = !m(x, y + 1), right = !m(x + 1, y);
        if (up && left) kk += light ? 0.4 : 0.26; else if (up || left) kk += 0.08;
        if (down && right) kk -= 0.22; else if (down || right) kk -= 0.08;
        setp(im, x, y, tone(c, kk));
      } else if (m(x - 1, y - 1) || m(x, y - 1) || m(x - 1, y)) tweak(im, x, y, -0.2); // shadow it casts on the stone
    }
    if (light) for (let i = 0; i < 3; i++) { const x = Math.floor(r() * T), y = Math.floor(r() * T); if (m(x, y)) setp(im, x, y, tone(c, 0.7)); }
    return im;
  });
}
oreTile('coal_ore', '#2c2c34');
oreTile('iron_ore', '#d8aa84');
oreTile('gold_ore', '#f8cc38');
oreTile('glimmer_ore', '#5ee0fa', true);
oreTile('spark_ore', '#ffac3a', true);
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
metalTile('glimmer_block', '#5ad0e8');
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
tile('bricks', (g, r) => {
  speckle(g, r, '#b85a40', 0.08);
  g.fillStyle = '#d8cbb8';
  for (let y = 0; y < T; y += 4) { g.fillRect(0, y + 3, 16, 1); const o = (y / 4) % 2 ? 4 : 0; for (let x = o; x < T; x += 8) g.fillRect(x, y, 1, 3); }
});
tile('stone_bricks', (g, r) => {
  speckle(g, r, '#8e939c', 0.07);
  g.fillStyle = '#62666e'; g.fillRect(0, 7, 16, 1); g.fillRect(0, 15, 16, 1); g.fillRect(7, 0, 1, 7); g.fillRect(3, 8, 1, 7); g.fillRect(11, 8, 1, 7);
});
tile('glass', g => {
  g.fillStyle = 'rgba(200,235,255,0.18)'; g.fillRect(1, 1, 14, 14);
  g.fillStyle = '#d8f0ff'; g.fillRect(0, 0, 16, 1); g.fillRect(0, 15, 16, 1); g.fillRect(0, 0, 1, 16); g.fillRect(15, 0, 1, 16);
  g.fillStyle = 'rgba(255,255,255,0.8)'; g.fillRect(3, 4, 1, 1); g.fillRect(4, 3, 1, 1); g.fillRect(10, 11, 1, 1);
});
tile('bookshelf', (g, r) => {
  g.drawImage(tileCanvases.get('oak_planks')!, 0, 0);
  const cols = ['#c0392b', '#2e86de', '#27ae60', '#f39c12', '#8e44ad', '#16a085'];
  for (const y0 of [1, 9]) { g.fillStyle = '#3a2614'; g.fillRect(1, y0, 14, 6); for (let x = 1; x < 15; x += 2) { g.fillStyle = cols[Math.floor(r() * cols.length)]; g.fillRect(x, y0 + Math.floor(r() * 2), 2, 6 - Math.floor(r() * 2)); } }
});
tile('door_top', (g, r) => { speckle(g, r, '#c49a5c', 0.05); g.fillStyle = '#7a5530'; g.strokeStyle = '#7a5530'; g.strokeRect(0.5, 0.5, 15, 15); g.fillStyle = '#bfe4ff'; g.fillRect(3, 3, 4, 4); g.fillRect(9, 3, 4, 4); g.fillRect(3, 9, 4, 4); g.fillRect(9, 9, 4, 4); });
tile('door_bottom', (g, r) => { speckle(g, r, '#c49a5c', 0.05); g.strokeStyle = '#7a5530'; g.strokeRect(0.5, 0.5, 15, 15); g.strokeRect(3.5, 2.5, 9, 11); g.fillStyle = '#3a3a3a'; g.fillRect(12, 6, 2, 2); });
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
tile('furnace_side', (g, r) => { speckle(g, r, '#7e828a', 0.1); blobs(g, r, '#666a72', 6, 2); });
tile('furnace_top', (g, r) => { speckle(g, r, '#8a8e96', 0.06); g.strokeStyle = '#5e626a'; g.strokeRect(1.5, 1.5, 13, 13); });
for (const lit of [false, true]) tile(lit ? 'furnace_lit' : 'furnace_front', (g, r) => {
  g.drawImage(tileCanvases.get('furnace_side')!, 0, 0);
  g.fillStyle = '#3a3a42'; g.fillRect(3, 7, 10, 7); g.fillStyle = '#52565e'; g.fillRect(2, 6, 12, 1);
  if (lit) { for (let i = 0; i < 18; i++) px(g, 4 + Math.floor(r() * 8), 9 + Math.floor(r() * 5), r() > 0.5 ? '#ffb13d' : '#ff6a1d'); }
  else { g.fillStyle = '#1e1e24'; g.fillRect(4, 9, 8, 4); }
  g.fillStyle = '#5e626a'; g.fillRect(4, 2, 8, 2);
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

// ---------------------------------------------------------------- item sprites
const ITEM_ART: Record<string, { rows: string[]; pal?: Record<string, string> }> = {
  stick: { rows: ['', '............hh', '...........hH', '..........hH', '.........hH', '........hH', '.......hH', '......hH', '.....hH', '....hH', '...hH', '..hH', '.hH', '.h'] },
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
  door_item: { rows: ['', '....ddddddd', '....dBBdBBd', '....dBBdBBd', '....ddddddd', '....dBBdBBd', '....dBBdBBd', '....ddddddd', '....dDDDDDd', '....dDdddDd', '....dDdddkd', '....dDdddDd', '....dDDDDDd', '....ddddddd'], pal: { d: '#c49a5c', D: '#7a5530', B: '#bfe4ff', k: '#3a3a3a' } },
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
  pick: { rows: ['', '...mmmmmmmmm', '..mLLLLLLLLLm', '..mM...hH..Mm', '.mM....hH...Mm', '.m.....hH....m', '.......hH', '......hH', '......hH', '.....hH', '.....hH', '....hH', '....hH', '...hH', '...h'] },
  axe: { rows: ['', '........mmm', '.......mLLmm', '......hmLLLmm', '.....hHmLLLLm', '.....hH.mMMMm', '....hH...mmm', '....hH', '...hH', '...hH', '..hH', '..hH', '.hH', '.h'] },
  shovel: { rows: ['', '...........mmm', '..........mLLmm', '.........mLLLMm', '..........mMMm', '.........hHmm', '........hH', '.......hH', '......hH', '.....hH', '....hH', '...hH', '..hH', '.hH', '.h'] },
  sword: { rows: ['..............mm', '.............mLm', '............mLm', '...........mLm', '..........mLm', '.........mLm', '........mLm', '...MM..mLm', '....MMmLm', '.....MMm', '.....hMM', '....hH.MM', '...hH', '..hH', '.hh'] },
  hoe: { rows: ['', '..mmmmmm', '..mLLLLMm', '.......hH', '......hH', '......hH', '.....hH', '.....hH', '....hH', '....hH', '...hH', '...hH', '..hH', '..h'] },
  helmet: { rows: ['', '', '', '....mmmmmmmm', '...mLLLLLLLLm', '..mLLmmmmmmLLm', '..mLm......mMm', '..mMm......mMm', '..mMm......mMm', '..mmm......mmm'] },
  chestplate: { rows: ['', '..mmm......mmm', '.mLLmm....mmLLm', '.mLLLmmmmmmLLLm', '.mmLLLLLLLLLLmm', '...mLLLLLLLLm', '...mLLLLLLLLm', '...mLLLLLLLLm', '...mMMMMMMMMm', '...mMMMMMMMMm', '...mmmmmmmmmm'] },
  leggings: { rows: ['', '...mmmmmmmmmm', '...mLLLLLLLLm', '...mLLLmmLLLm', '...mLLm..mLLm', '...mLLm..mLLm', '...mLLm..mLLm', '...mMMm..mMMm', '...mMMm..mMMm', '...mmmm..mmmm'] },
  boots: { rows: ['', '', '', '...mmm....mmm', '...mLm....mLm', '...mLm....mLm', '...mLm....mLm', '..mLLm...mLLm', '..mMMm...mMMm', '.mMMMm..mMMMm', '.mmmmm..mmmmm'] },
};
const HANDLE = { h: '#8a6a3a', H: '#5a4020' };
const iconCache = new Map<number, string>();
const ICON = 32;

function drawItemSprite(g: P, art: { rows: string[]; pal?: Record<string, string> }, tint: string) {
  const pal: Record<string, string> = { ...HANDLE, m: tint, M: shade(tint, -0.3), L: shade(tint, 0.45), ...(art.pal ?? {}) };
  const off = Math.floor((T - art.rows.length) / 2);
  sprite(g, art.rows.map(r => r.padEnd(16, '.')), pal);
  void off;
}

/** Draw a block as a little 3D cube (top, left and right faces). */
function drawBlockIcon(g: P, id: number) {
  const d = block(id);
  const f = faceTiles(id);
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
export function iconURL(id: number): string {
  const hit = iconCache.get(id);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = c.height = ICON;
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  if (isBlockItem(id)) drawBlockIcon(g, id);
  else {
    const def = itemDef(id);
    const art = ITEM_ART[def.icon];
    const small = document.createElement('canvas'); small.width = small.height = T;
    const sg = small.getContext('2d')!;
    if (art) drawItemSprite(sg, art, def.tint ?? '#c8c8d0');
    g.drawImage(small, 0, 0, ICON, ICON);
  }
  const url = c.toDataURL();
  iconCache.set(id, url);
  return url;
}
/** The 16x16 sprite canvas of an item (for dropped items and the held item). */
export function itemCanvas(id: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = T;
  const g = c.getContext('2d')!;
  if (isBlockItem(id)) g.drawImage(tileCanvases.get(faceTiles(id)[4])!, 0, 0);
  else { const def = itemDef(id); const art = ITEM_ART[def.icon]; if (art) drawItemSprite(g, art, def.tint ?? '#c8c8d0'); }
  return c;
}
export const tileCanvas = (name: string) => tileCanvases.get(name)!;
export { mix };

// make sure every block's textures exist
for (const d of BLOCKS) if (d) for (const n of faceTiles(d.id)) if (!tiles.has(n)) console.warn('block', d.key, 'missing tile', n);
