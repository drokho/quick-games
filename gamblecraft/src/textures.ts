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

// ---------------------------------------------------------------- terrain
const DIRT = '#8a5a3a', GRASS = '#5cbf4a', STONE = '#8e939c', SAND = '#e8d394';
tile('air', () => {});
tile('dirt', (g, r) => { speckle(g, r, DIRT, 0.14); blobs(g, r, '#6e4428', 6, 1); });
tile('grass_top', (g, r) => { speckle(g, r, GRASS, 0.13); blobs(g, r, '#7ad85e', 8, 1); });
tile('grass_side', (g, r) => {
  speckle(g, r, DIRT, 0.14); blobs(g, r, '#6e4428', 5, 1);
  for (let x = 0; x < T; x++) { const d = 3 + Math.floor(r() * 3); for (let y = 0; y < d; y++) px(g, x, y, shade(GRASS, (r() - 0.5) * 0.25)); }
});
tile('snowy_side', (g, r) => {
  speckle(g, r, DIRT, 0.14);
  for (let x = 0; x < T; x++) { const d = 3 + Math.floor(r() * 3); for (let y = 0; y < d; y++) px(g, x, y, shade('#f4f8ff', (r() - 0.5) * 0.08)); }
});
tile('stone', (g, r) => { speckle(g, r, STONE, 0.1); blobs(g, r, '#767b84', 7, 2); });
tile('cobble', (g, r) => {
  speckle(g, r, '#7e828a', 0.1);
  for (let i = 0; i < 7; i++) {
    const cx = r() * T, cy = r() * T, rad = 2 + r() * 2.5;
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const d = Math.hypot(x - cx, y - cy);
      if (d < rad) px(g, x, y, shade('#a0a4ac', (r() - 0.5) * 0.15 + (d > rad - 1 ? -0.25 : 0.05)));
    }
  }
});
tile('mossy_cobble', (g, r) => { g.drawImage(tileCanvases.get('cobble')!, 0, 0); blobs(g, r, '#5a9a3a', 9, 2); });
tile('sand', (g, r) => { speckle(g, r, SAND, 0.07); blobs(g, r, '#d4bc78', 5, 1); });
tile('gravel', (g, r) => { speckle(g, r, '#8a8480', 0.15); blobs(g, r, '#6a6460', 10, 2); blobs(g, r, '#aaa4a0', 6, 1); });
tile('clay', (g, r) => speckle(g, r, '#a8b0c0', 0.05));
tile('snow', (g, r) => speckle(g, r, '#f4f8ff', 0.04));
tile('ice', (g, r) => {
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { g.fillStyle = `rgba(160,210,255,${0.7 + r() * 0.1})`; g.fillRect(x, y, 1, 1); }
  g.fillStyle = 'rgba(255,255,255,0.7)'; for (let i = 0; i < 5; i++) g.fillRect(3 + i, 10 - i, 1, 1);
});
tile('water', (g, r) => {
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const w = Math.sin((x + y * 0.5) * 0.8) * 0.05; g.fillStyle = shade('#3a8ae8', w + (r() - 0.5) * 0.06); g.fillRect(x, y, 1, 1); }
});
tile('deepstone', (g, r) => { speckle(g, r, '#3a3a44', 0.2); blobs(g, r, '#1e1e26', 8, 2); });
tile('slate', (g, r) => { speckle(g, r, '#4e5260', 0.08); for (let y = 2; y < T; y += 4) for (let x = 0; x < T; x++) if (r() > 0.3) px(g, x, y, '#41444f'); });
tile('polished_slate', (g, r) => { speckle(g, r, '#5a5e6c', 0.04); g.strokeStyle = '#3e414c'; g.strokeRect(0.5, 0.5, 15, 15); });
tile('sandstone', (g, r) => { speckle(g, r, '#e0c888', 0.05); for (const y of [4, 9, 13]) for (let x = 0; x < T; x++) px(g, x, y, '#c8b070'); });
tile('sandstone_top', (g, r) => speckle(g, r, '#e4cc8c', 0.05));
tile('farmland', (g, r) => { speckle(g, r, '#5e3a22', 0.12); for (let y = 1; y < T; y += 4) for (let x = 0; x < T; x++) px(g, x, y, '#4a2c18'); });

// ---------------------------------------------------------------- wood
const WOODS: Record<string, { bark: string; inner: string; plank: string; leaf: string }> = {
  oak: { bark: '#6e5030', inner: '#c09a5a', plank: '#c49a5c', leaf: '#3e9a34' },
  birch: { bark: '#e8e4d8', inner: '#e4d4a0', plank: '#e0cc90', leaf: '#6ab84a' },
  pine: { bark: '#4a3420', inner: '#a07a48', plank: '#8a6438', leaf: '#2e6e3a' },
};
for (const [k, w] of Object.entries(WOODS)) {
  tile(`${k}_log`, (g, r) => {
    for (let x = 0; x < T; x++) { const c = shade(w.bark, (r() - 0.5) * 0.2); for (let y = 0; y < T; y++) px(g, x, y, r() > 0.15 ? c : shade(w.bark, -0.25)); }
    if (k === 'birch') blobs(g, r, '#3a3a3a', 6, 2);
  });
  tile(`${k}_log_top`, (g, r) => {
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
      px(g, x, y, d > 6.5 ? shade(w.bark, (r() - 0.5) * 0.2) : shade(w.inner, (Math.floor(d) % 2 ? -0.12 : 0) + (r() - 0.5) * 0.06));
    }
  });
  tile(`${k}_planks`, (g, r) => {
    speckle(g, r, w.plank, 0.06);
    for (const y of [3, 7, 11, 15]) for (let x = 0; x < T; x++) px(g, x, y, shade(w.plank, -0.3));
    for (let i = 0; i < 4; i++) { const y = i * 4, x = (i % 2 ? 5 : 11); px(g, x, y, shade(w.plank, -0.3)); px(g, x, y + 1, shade(w.plank, -0.3)); px(g, x, y + 2, shade(w.plank, -0.3)); }
  });
  tile(`${k}_leaves`, (g, r) => {
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) if (r() > 0.18) px(g, x, y, shade(w.leaf, (r() - 0.5) * 0.35));
  });
  tile(`${k}_leaves_fast`, g => { g.fillStyle = shade(w.leaf, -0.55); g.fillRect(0, 0, T, T); g.drawImage(tileCanvases.get(`${k}_leaves`)!, 0, 0); });
  tile(`${k}_sapling`, (g, r) => {
    for (let y = 9; y < 16; y++) px(g, 7, y, w.bark);
    for (let i = 0; i < 26; i++) { const x = 4 + Math.floor(r() * 8), y = 2 + Math.floor(r() * 8); px(g, x, y, shade(w.leaf, (r() - 0.5) * 0.3)); }
  });
}

// ---------------------------------------------------------------- ores and minerals
function oreTile(name: string, color: string, light = false) {
  tile(name, (g, r) => {
    g.drawImage(tileCanvases.get('stone')!, 0, 0);
    for (let i = 0; i < 5; i++) {
      const x = 1 + Math.floor(r() * 12), y = 1 + Math.floor(r() * 12);
      px(g, x, y, color); px(g, x + 1, y, shade(color, -0.2)); px(g, x, y + 1, shade(color, -0.3)); if (r() > 0.4) px(g, x + 1, y + 1, shade(color, light ? 0.4 : 0.2));
    }
  });
}
oreTile('coal_ore', '#2a2a30');
oreTile('iron_ore', '#e0b48c');
oreTile('gold_ore', '#ffd23d');
oreTile('glimmer_ore', '#6ae8ff', true);
oreTile('spark_ore', '#ffb13d', true);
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
tile('tall_grass', (g, r) => { for (let i = 0; i < 9; i++) { const x = 1 + Math.floor(r() * 14), h = 6 + Math.floor(r() * 9); for (let y = 16 - h; y < 16; y++) px(g, x + (y < 10 && r() > 0.6 ? 1 : 0), y, shade(GRASS, (r() - 0.5) * 0.3)); } });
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
