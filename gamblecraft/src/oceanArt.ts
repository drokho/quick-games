// The sea's art, drawn in code: block tiles for kelp, sea grass, the reef corals and sea fans (added to the atlas
// through textures.ts addTile, painted at any size T so they stay sharp at 32 px), and the item sprites for fish,
// the fishing rod and boats (16 px grids like every other item, textures.ts addItemArt).

import { CORALS } from './blocks';
import { addTile, addItemArt } from './textures';

type RGB = [number, number, number];
const lerp = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const tone = (c: RGB, k: number): RGB => (k >= 0 ? lerp(c, [255, 250, 235], k) : [c[0] * (1 + k), c[1] * (1 + k), c[2] * (1 + k)]);
const hexRGB = (h: number): RGB => [(h >> 16) & 255, (h >> 8) & 255, h & 255];

/** A T x T RGBA buffer with a few drawing helpers (x and y wrap, so tiles repeat seamlessly). */
function canvas(T: number) {
  const im = new Float32Array(T * T * 4);
  const w = (v: number) => ((Math.floor(v) % T) + T) % T;
  const set = (x: number, y: number, c: RGB, a = 255) => { const i = (w(y) * T + w(x)) * 4; im[i] = c[0]; im[i + 1] = c[1]; im[i + 2] = c[2]; im[i + 3] = a; };
  const get = (x: number, y: number): RGB => { const i = (w(y) * T + w(x)) * 4; return [im[i], im[i + 1], im[i + 2]]; };
  const alpha = (x: number, y: number) => im[(w(y) * T + w(x)) * 4 + 3];
  return { im, set, get, alpha };
}
/** Tileable value noise -1..1, c cells across. */
function vnoise(T: number, r: () => number, c: number) {
  const v = new Float32Array(c * c);
  for (let i = 0; i < v.length; i++) v[i] = r() * 2 - 1;
  const out = new Float32Array(T * T), sm = (t: number) => t * t * (3 - 2 * t);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const fx = (x * c) / T, fy = (y * c) / T, ix = Math.floor(fx), iy = Math.floor(fy), tx = sm(fx - ix), ty = sm(fy - iy);
    const g = (a: number, b: number) => v[(b % c) * c + (a % c)];
    const a0 = g(ix, iy) + (g(ix + 1, iy) - g(ix, iy)) * tx, a1 = g(ix, iy + 1) + (g(ix + 1, iy + 1) - g(ix, iy + 1)) * tx;
    out[y * T + x] = a0 + (a1 - a0) * ty;
  }
  return out;
}

// ---------------------------------------------------------------- kelp: two wavy ribbons with leaf blades and little floats
addTile('kelp', (T, r) => {
  const u = T / 16, { im, set } = canvas(T);
  const DARK: RGB = [72, 116, 40], MID: RGB = [116, 168, 60], LIT: RGB = [178, 212, 96], FLOAT: RGB = [200, 182, 80];
  for (const [cx, ph] of [[5.5, 0], [10.5, 2.4]] as const) {
    // the stem sways across the tile and comes back at the bottom, so stacked kelp makes one long strand
    const stemX = (y: number) => (cx + Math.sin((y / T) * Math.PI * 2 + ph) * 1.6) * u;
    for (let y = 0; y < T; y++) {
      const x = stemX(y);
      set(x, y, MID); set(x + 1, y, DARK);
      if (u > 1) set(x - 1, y, LIT);
    }
    // blades: wide ribbons leaning out and up, a lit middle rib and a frilly dark edge
    for (let k = 0; k < 3; k++) {
      const y0 = ((k * 5.3 + ph * 2 + 2) % 16) * u, side = (k + (ph ? 1 : 0)) % 2 ? 1 : -1, len = (4 + r() * 2.5) * u;
      for (let s = 0; s < len; s++) {
        const t = s / len, x = stemX(y0) + side * (1 + s * 0.85), y = y0 - s * 0.55 - t * t * 2 * u;
        const wdt = Math.max(1, Math.round((1 - Math.abs(t - 0.4) * 1.4) * 2.2 * u));
        for (let q = 0; q < wdt; q++) set(x, y + q, q === 0 ? tone(LIT, -t * 0.2) : q === wdt - 1 ? DARK : lerp(MID, LIT, 0.3 - t * 0.3));
      }
      // a gas float where the blade meets the stem
      const fx = stemX(y0) + side * 1.2 * u, fy = y0 + 0.5 * u;
      for (let dy = 0; dy < Math.ceil(1.4 * u); dy++) for (let dx = 0; dx < Math.ceil(1.4 * u); dx++) set(fx + dx * side, fy + dy, dx + dy === 0 ? tone(FLOAT, 0.35) : FLOAT);
    }
  }
  return im;
});

// ---------------------------------------------------------------- sea grass: tall bending ribbons, bright at the tips
addTile('sea_grass', (T, r) => {
  const u = T / 16, { im, set } = canvas(T);
  const ROOT: RGB = [30, 92, 52], TIP: RGB = [118, 200, 96];
  for (let i = 0; i < 9 * (u > 1 ? 1.5 : 1); i++) {
    const x0 = (1 + r() * 14) * u, h = (8 + r() * 7.5) * u, bend = (r() - 0.5) * 1.4, ph = r() * 6;
    for (let s = 0; s < h; s++) {
      const t = s / h, x = x0 + Math.sin(t * 3 + ph) * u * 0.9 + bend * t * t * 4 * u, y = T - 1 - s;
      const c = tone(lerp(ROOT, TIP, t), (r() - 0.5) * 0.08);
      set(x, y, c);
      if (t < 0.7) set(x + 1, y, tone(c, -0.18));
    }
  }
  return im;
});

// ---------------------------------------------------------------- reef coral blocks: bumpy, full of little polyp pits
const CORAL_COL: Record<string, [number, number]> = { pink: [0xf2608e, 0xffb0cc], yellow: [0xf0b828, 0xfff0a0], blue: [0x3a86e8, 0x9ad8ff], purple: [0x9a4ad0, 0xe0a8ff] };
for (const [k] of CORALS) {
  const [b, l] = CORAL_COL[k], BASE = hexRGB(b), LIGHT = hexRGB(l);
  addTile(`coral_${k}`, (T, r) => {
    const u = T / 16, { im, set, get } = canvas(T), n = vnoise(T, r, 4), f = vnoise(T, r, 8);
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const v = n[y * T + x] * 0.7 + f[y * T + x] * 0.3;
      set(x, y, tone(lerp(BASE, LIGHT, Math.max(0, v) * 0.5), v < 0 ? v * 0.28 : 0));
    }
    // polyps: a dark pit with a lit rim on the top-left and a glint of the light colour
    const pits = Math.round(14 * u * u);
    for (let i = 0; i < pits; i++) {
      const x = Math.floor(r() * T), y = Math.floor(r() * T), big = u > 1 && r() < 0.4;
      set(x, y, tone(BASE, -0.5));
      if (big) { set(x + 1, y, tone(BASE, -0.42)); set(x, y + 1, tone(BASE, -0.42)); set(x + 1, y + 1, tone(BASE, -0.55)); }
      set(x - 1, y - 1, tone(get(x - 1, y - 1), 0.25));
      if (big) set(x + 2, y + 2, tone(get(x + 2, y + 2), -0.12));
    }
    return im;
  });
  // sea fans: a lacy fan of branches spreading up from a short stalk
  addTile(`sea_fan_${k}`, (T, r) => {
    const u = T / 16, { im, set } = canvas(T);
    const stalkX = T / 2, base = T - 1;
    const branch = (x: number, y: number, ang: number, len: number, depth: number) => {
      for (let s = 0; s < len; s++) {
        x += Math.sin(ang) * 1; y -= Math.cos(ang) * 1;
        if (y < 1 || x < 0 || x >= T) return;
        const t = 1 - y / T;
        set(x, y, depth > 1 ? tone(BASE, -0.15 + t * 0.1) : lerp(BASE, LIGHT, 0.35 + t * 0.4));
        if (depth > 1 && u > 1) set(x + 1, y, tone(BASE, -0.3));
        ang += (r() - 0.5) * 0.25;
      }
      if (depth <= 0) { set(x, y, LIGHT); return; }
      branch(x, y, ang - 0.35 - r() * 0.2, len * 0.72, depth - 1);
      branch(x, y, ang + 0.35 + r() * 0.2, len * 0.72, depth - 1);
    };
    for (let y = base; y > base - 2 * u; y--) { set(stalkX, y, tone(BASE, -0.35)); set(stalkX - 1, y, tone(BASE, -0.25)); }
    for (const a of [-0.9, -0.3, 0.3, 0.9]) branch(stalkX, base - 2 * u, a, 5 * u, u > 1 ? 3 : 2);
    return im;
  });
}

// ---------------------------------------------------------------- item sprites (16 px grids, outlined)
/** A fish facing left: body in m/M/L (its colour), a tail, a fin, an eye. Rows are drawn from a shape function. */
function fishRows(stripes: boolean): string[] {
  const g: string[][] = Array.from({ length: 16 }, () => Array(16).fill('.'));
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    // a plump oval body from x 2 to 12, then a forked tail at 12-15
    const bx = (x + 0.5 - 7) / 5.2, by = (y + 0.5 - 8.5) / 3.3;
    if (bx * bx + by * by <= 1) g[y][x] = y < 7 ? 'L' : y > 9 ? 'M' : 'm';
    const tx = x - 11.5, ty = Math.abs(y + 0.5 - 8.5);
    if (tx > 0 && tx < 4 && ty < tx * 0.9 + 0.6 && ty > tx * 0.4 - 0.8) g[y][x] = 't';
    if (stripes && g[y][x] !== '.' && g[y][x] !== 't' && (x === 6 || x === 9)) g[y][x] = 's';
  }
  g[7][3] = 'e'; g[8][4] = 'f'; g[9][5] = 'f'; g[5][7] = 'f'; g[5][8] = 'f'; g[4][8] = 'f'; // eye, gill line, back fin
  return g.map(r => r.join(''));
}
function rodRows(): string[] {
  const g: string[][] = Array.from({ length: 16 }, () => Array(16).fill('.'));
  for (let i = 0; i < 13; i++) { g[14 - i][1 + i] = i < 4 ? 'h' : 'r'; if (i < 4) g[14 - i][2 + i] = 'H'; }
  for (let y = 3; y <= 12; y++) g[y][14] = 's'; // the line hangs from the tip
  g[13][14] = 'b'; g[13][13] = 'B'; g[14][14] = 'B'; // the bobber
  g[11][4] = 'w'; g[12][4] = 'w'; // the reel
  return g.map(r => r.join(''));
}
function boatRows(): string[] {
  return [
    '', '', '', '', '', '',
    '.L............L.',
    '.mLLLLLLLLLLLLm.',
    '.MmmmmmmmmmmmmM.',
    '..MmmmmmmmmmmM..',
    '..MMmmmmmmmmMM..',
    '...MMMMMMMMMM...',
    '....dddddddd....',
  ];
}
addItemArt({
  fish_item: { rows: fishRows(false), pal: { t: '#7a96a8', e: '#101418', f: '#5a7080' }, outline: '#1e2a34' },
  fish_cooked: { rows: fishRows(false), pal: { m: '#c8884a', M: '#9a5e2a', L: '#e8b070', t: '#8a5226', e: '#2a160a', f: '#7a4418' }, outline: '#3a1e0a' },
  fish_tropical: { rows: fishRows(true), pal: { m: '#ff8a2a', M: '#e05a18', L: '#ffc070', s: '#ffffff', t: '#3a8ae0', e: '#101418', f: '#3a8ae0' }, outline: '#2a1a10' },
  fishing_rod: { rows: rodRows(), pal: { r: '#a07040', h: '#5a3a1e', H: '#7a5230', s: '#e8e8f0', b: '#e83a3a', B: '#ffffff', w: '#9aa0ac' }, outline: '#2a1a0e' },
  boat: { rows: boatRows(), pal: { d: '#4a90c8' }, outline: '#2a1a0e' },
});
