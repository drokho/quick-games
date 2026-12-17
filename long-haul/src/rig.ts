// @ts-nocheck
// Rig Shop: paint, decals, trailer art, chrome and cab items for your truck.
// The truck and trailer are generated pictures (public/rig/) painted magenta: magenta pixels are the paint, so any
// color can replace them while keeping the picture's shading. Decals and trailer art are drawn in code on a layer that
// only shows on paint. Stacks, visor, roof lights and horns are drawn in code on top. Inside the cab is a generated
// picture with the seat, dash toy and mirror charm drawn in code. S.look is what you drive, S.owned what you've bought.

export const PAL = [['Fire red', '#d62828'], ['Sunset orange', '#f77f00'], ['Bus yellow', '#fcbf49'], ['Lime', '#7cbf2a'], ['Racing green', '#1b7a3e'], ['Teal', '#0f8b8d'], ['Sky blue', '#3a86ff'], ['Company blue', '#1f4fa8'],
  ['Navy', '#1d3557'], ['Grape', '#6a4c93'], ['Bubblegum', '#ff70a6'], ['Cream', '#efe1c6'], ['Pearl white', '#f4f4f4'], ['Silver', '#b8bec6'], ['Graphite', '#4a4e57'], ['Midnight', '#202227']];
export const RIG_STOCK = { cab: '#1f4fa8', trailer: '#f4f4f4', accent: '#fcbf49', finish: 'gloss', decal: 'none', mural: 'none', rims: 'steel', stacks: 'stock', visor: false, lights: false, horns: false, glow: 'none',
  seat: 'cloth', dash: 'none', hang: 'none', fridge: false };
export const MURAL_COLOR = { sunset: '#ff8e5e', skyline: '#1d3557', desert: '#e9c46a', ocean: '#457b9d', skulls: '#2b2b2e' }; // for the little map truck

// ======================================================================= trucks you can buy (the game reads the stats)
// Each model is its own generated picture (public/rig/truck-<id>.png, same framing and wheel spots as truck.png).
export const TRUCKS = [
  { id: 'classic', name: 'Old Faithful', price: 0, haul: 0, mpg: 1, wear: 1, brk: 1, tank: 1, desc: "Grandpa Joe's old long-nose. Slow, steady and stubborn" },
  { id: 'cruiser', name: 'Aero Cruiser', price: 45000, haul: 1, mpg: 1.15, wear: 0.75, brk: 0.7, tank: 1.15, desc: 'A smooth modern cab that slips through the wind' },
  { id: 'star', name: 'Highway Star', price: 95000, haul: 2, mpg: 1.25, wear: 0.55, brk: 0.5, tank: 1.3, desc: 'A raised-roof condo sleeper with a sloped hood and big chrome grille' },
  { id: 'titan', name: 'Titan X', price: 180000, haul: 2, mpg: 1.4, wear: 0.4, brk: 0.3, tank: 1.5, desc: 'Top of the line. Built for coast to coast' },
];
// where the drawn add-ons sit on each model (truck picture px)
const AT = {
  classic: { stack: 787, twin: 774, visor: [922, 262], horns: [892, 254], lights: [898, 260] },
  cruiser: { stack: 806, twin: 794, visor: [922, 262], horns: [880, 246], lights: [880, 238] },
  star: { stack: 787, twin: 774, visor: [922, 262], horns: [892, 254], lights: [898, 260] },
  titan: { stack: 806, twin: 794, visor: [930, 272], horns: [880, 236], lights: [890, 246] },
};

// ======================================================================= catalog
const PAINT = { cab: ['Cab color', 500], trailer: ['Trailer color', 350], accent: ['Stripe color', 150] };
const FIN = { gloss: ['Gloss', 0], matte: ['Matte', 200], pearl: ['Pearl', 400] };
// [key, value, name, note, price, where ('any' or 'shop'), flag ('perk' | 'lock'), camera]
const ITEMS = {
  decal: [['decal', 'none', 'None', 'Clean paint', 0], ['decal', 'stripes', 'Speed stripes', 'Your stripe color', 250], ['decal', 'flames', 'Hot rod flames', 'Red, orange, yellow', 450],
    ['decal', 'bolt', 'Lightning bolt', 'Your stripe color', 300], ['decal', 'stars', 'Star spangle', 'Your stripe color', 200], ['decal', 'checker', 'Checkered band', 'Race day', 250]],
  mural: [['mural', 'none', 'Plain', 'Trailer color', 0], ['mural', 'logo', 'Big logo', 'Long Haul, huge', 300], ['mural', 'sunset', 'Sunset ridge', 'Desert at dusk', 600],
    ['mural', 'skyline', 'City lights', 'Skyline at night', 500], ['mural', 'desert', 'Desert run', 'Mesas and cactus', 500], ['mural', 'ocean', 'Beach day', 'Waves and a palm', 500], ['mural', 'skulls', 'Chrome skulls', 'Black and gray, with smoke', 600]],
  stacks: [['stacks', 'stock', 'Stock stack', 'Plain black', 0, 'shop'], ['stacks', 'tall', 'Tall chrome', 'Look sharp', 450, 'shop'], ['stacks', 'twin', 'Twin chrome', 'One behind the sleeper too', 600, 'shop']],
  roof: [['visor', true, 'Sun visor', 'Over the windshield', 250, 'shop'], ['lights', true, 'Roof lights', 'Glow at night', 300, 'shop'], ['horns', true, 'Train horns', 'A deeper horn sound', 500, 'shop', 'perk']],
  rims: [['rims', 'steel', 'Steel', 'Stock', 0, 'shop'], ['rims', 'chrome', 'Chrome', 'Mirror shine', 600, 'shop'], ['rims', 'black', 'Black', 'Murdered out', 400, 'shop'],
    ['rims', 'red', 'Red', 'Hot wheels', 300, 'shop'], ['rims', 'gold', 'Gold', 'Win Driver of the Week', 0, 'shop', 'lock']],
  glow: [['glow', 'none', 'No glow', '', 0, 'shop'], ['glow', '#7b5cff', 'Purple glow', 'Shows at night', 350, 'shop'], ['glow', '#00e0ff', 'Ice blue glow', 'Shows at night', 350, 'shop'], ['glow', '#39ff6a', 'Green glow', 'Shows at night', 350, 'shop']],
  seat: [['seat', 'cloth', 'Cloth seat', 'Stock', 0, 'shop'], ['seat', 'leather', 'Leather seat', 'Mood drops slower', 400, 'shop', 'perk'], ['seat', 'captain', "Captain's chair", 'Mood drops slower', 700, 'shop', 'perk'],
    ['seat', 'massage', 'Massage seat', 'You tire out slower', 900, 'shop', 'perk'], ['seat', 'sheep', 'Sheepskin cover', 'Mood drops slower', 300, 'shop', 'perk']],
  dash: [['dash', 'none', 'Nothing', '', 0], ['dash', 'bobble', 'Bobblehead', 'Nods on bumps', 60], ['dash', 'hula', 'Hula dancer', 'Sways on curves', 60], ['dash', 'bear', 'Plush bear', 'Very soft', 80], ['dash', 'cactus', 'Tiny cactus', 'Never needs water', 40]],
  hang: [['hang', 'none', 'Nothing', '', 0], ['hang', 'dice', 'Fuzzy dice', 'A classic', 50], ['hang', 'tree', 'Pine freshener', 'Smells like pine', 10], ['hang', 'shoe', 'Lucky horseshoe', 'For luck', 120]],
  sleeper: [['fridge', true, 'Mini fridge', 'Cold drinks, mood drops slower', 300, 'shop', 'perk']],
};
const ALL = Object.values(ITEMS).flat();
const findItem = (k, v) => ALL.find(i => i[0] === k && i[1] === v);
function priceOf(k, v) { if (PAINT[k]) return PAINT[k][1]; if (k === 'finish') return FIN[v][1]; return findItem(k, v)?.[4] ?? 0; }
// perks the game reads while driving
export function rigPerks(look = {}) {
  return { mood: (['leather', 'captain', 'sheep'].includes(look.seat) ? 0.85 : 1) * (look.fridge ? 0.9 : 1), fatigue: look.seat === 'massage' ? 0.85 : 1, horns: !!look.horns };
}

// ======================================================================= art
const ART = {}, PARTS = {}, CACHE = new Map();
let onArt = null;
const WHEELS = { truck: [[236, 589, 53], [418, 589, 53], [1133, 589, 53]], trailer: [[385, 530, 38], [520, 530, 38]] };
const TRL = { k: 1.371, dx: -1566, dy: -137.6 }; // trailer picture -> truck picture coordinates (wheels match, kingpin over the fifth wheel)
const PANEL = { x: 140, y: 162, w: 1302, h: 266 };  // trailer side panel, in trailer picture coordinates
const GROUND = 676;
export function loadRigArt() {
  if (ART.started) return; ART.started = true;
  const load = (k, f) => { const i = new Image(); i.crossOrigin = 'anonymous'; /* RUN runs the game sandboxed (null origin): without CORS the pixels cannot be read */ i.onload = () => { ART[k] = i; if (k === 'truck' || k === 'trailer') try { PARTS[k] = prep(i, 1); PARTS[k + 'S'] = prep(i, 0.4); } catch (e) { console.warn('rig art', e); } CACHE.clear(); onArt?.(); }; i.src = `./rig/${f}`; };
  load('truck', 'truck.png'); load('trailer', 'trailer.png'); load('garage', 'garage.jpg'); load('cab', 'cab.jpg'); load('sunset', 'mural-sunset.jpg');
  load('garageN', 'garage-night.jpg'); load('viewD', 'view-day.jpg'); load('viewN', 'view-night.jpg');
  for (const m of ['skyline', 'desert', 'ocean', 'skulls']) load('m:' + m, `mural-${m}.jpg`);
  for (const p of PART_FILES) load('p:' + p, `parts/${p}.png`);
  for (const m of TRUCKS) if (m.id !== 'classic') loadModel(m.id);
  // cab pictures: the windows are painted pure magenta; key them out so the view outside shows through
  // each new truck has its own cab pictures (same camera and floor spot, so the seat and add-ons fit): cabD@cruiser etc.
  const cabFiles = [['cabD', 'cab-day'], ['cabN', 'cab-night'], ['cabXD', 'cab-deluxe-day'], ['cabXN', 'cab-deluxe-night']];
  for (const m of TRUCKS) if (m.id !== 'classic') for (const [k, f] of [['cabD', 'day'], ['cabN', 'night'], ['cabXD', 'deluxe-day'], ['cabXN', 'deluxe-night']]) cabFiles.push([`${k}@${m.id}`, `cab-${m.id}-${f}`]);
  for (const [k, f] of cabFiles) {
    const i = new Image(); i.crossOrigin = 'anonymous';
    i.onload = () => { try { ART[k] = keyMagenta(i); } catch (e) { console.warn('cab art', e); } onArt?.(); };
    i.src = `./rig/${f}.jpg`;
  }
}
function loadModel(id) {
  const i = new Image(); i.crossOrigin = 'anonymous';
  i.onload = () => { try { PARTS['truck@' + id] = prep(i, 1, 'truck@' + id); PARTS['truckS@' + id] = prep(i, 0.4, 'truckS@' + id); } catch (e) { console.warn('truck art', e); } CACHE.clear(); onArt?.(); };
  i.src = `./rig/truck-${id}.png`;
}
const PART_FILES = ['stack-stock', 'stack-tall', 'stack-twin', 'visor', 'roof-lights', 'horns', 'seat-cloth', 'seat-leather', 'seat-captain', 'seat-massage', 'seat-sheep', 'fridge', 'toy-bobble', 'toy-hula', 'toy-bear', 'toy-cactus', 'charm-dice', 'charm-tree', 'charm-shoe'];
function keyMagenta(img) {
  const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
  const c = cv.getContext('2d'); c.drawImage(img, 0, 0); const id = c.getImageData(0, 0, cv.width, cv.height), d = id.data;
  for (let i = 0; i < d.length; i += 4) { const m = Math.min(d[i], d[i + 2]) - d[i + 1]; if (m > 45) { d[i + 3] = m > 115 ? 0 : Math.round(255 * (115 - m) / 70); const q = d[i + 1] + 20; d[i] = Math.min(d[i], q); d[i + 2] = Math.min(d[i + 2], q); } }
  c.putImageData(id, 0, 0); return cv;
}
// a part picture with its magenta recolored (the sun visor is painted to match the cab)
const TINT = new Map();
function tinted(img, hex) {
  const key = img.src + hex; if (TINT.has(key)) return TINT.get(key);
  const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
  const c = cv.getContext('2d'); c.drawImage(img, 0, 0); const id = c.getImageData(0, 0, cv.width, cv.height), d = id.data, [th, ts, tl] = rgb2hsl(...hexRgb(hex));
  for (let i = 0; i < d.length; i += 4) { const [h, sat, l] = rgb2hsl(d[i], d[i + 1], d[i + 2]); if (Math.min(Math.abs(h - 0.88), 1 - Math.abs(h - 0.88)) < 0.1 && sat > 0.25) { const [r, g, b] = hsl2rgb(th, ts, Math.max(0, Math.min(1, tl + (l - 0.42) * 0.9))); d[i] = r; d[i + 1] = g; d[i + 2] = b; } }
  c.putImageData(id, 0, 0); TINT.set(key, cv); return cv;
}
// draw a part picture with its bottom-center (or top-center) at x, y, scaled to height h
function part(c, name, x, y, h, from = 'bottom') {
  const im = ART['p:' + name]; if (!im) return false;
  const w = im.width * h / im.height; c.drawImage(im, x - w / 2, from === 'bottom' ? y - h : y, w, h); return true;
}
// upgrades bought in the garage (53' trailer, deluxe sleeper) change the pictures
let UP = {};
export function setRigUpgrades(up) { UP = up || {}; }
const rgb2hsl = (r, g, b) => { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2; let h = 0, s = 0; if (mx !== mn) { const d = mx - mn; s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h /= 6; } return [h, s, l]; };
const hsl2rgb = (h, s, l) => { if (!s) return [l * 255, l * 255, l * 255]; const q = l < .5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q, f = (t) => { t = (t + 1) % 1; return 255 * (t < 1 / 6 ? p + (q - p) * 6 * t : t < .5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p); }; return [f(h + 1 / 3), f(h), f(h - 1 / 3)]; };
const hexRgb = (h) => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
// key out the white background and find the magenta paint; sc < 1 makes a small copy for thumbnails
function prep(img, sc, tag = '') {
  const W = Math.round(img.width * sc), H = Math.round(img.height * sc), cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const c = cv.getContext('2d'); c.drawImage(img, 0, 0, W, H);
  const id = c.getImageData(0, 0, W, H), d = id.data, N = W * H, bg = new Uint8Array(N), q = [];
  const white = (i) => d[i * 4] > 228 && d[i * 4 + 1] > 228 && d[i * 4 + 2] > 228;
  for (let x = 0; x < W; x++) q.push(x, (H - 1) * W + x); for (let y = 0; y < H; y++) q.push(y * W, y * W + W - 1);
  while (q.length) { const i = q.pop(); if (bg[i] || !white(i)) continue; bg[i] = 1; const x = i % W, y = (i / W) | 0; if (x > 0) q.push(i - 1); if (x < W - 1) q.push(i + 1); if (y > 0) q.push(i - W); if (y < H - 1) q.push(i + W); }
  const mask = new Float32Array(N), L = new Float32Array(N), S = new Float32Array(N), ls = [];
  for (let i = 0; i < N; i++) {
    if (bg[i]) { d[i * 4 + 3] = 0; continue; }
    const [h, s, l] = rgb2hsl(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]), hd = Math.min(Math.abs(h - 0.88), 1 - Math.abs(h - 0.88));
    L[i] = l; S[i] = s;
    if (hd < 0.08 && s > 0.18 && l > 0.08) { mask[i] = Math.min(1, (s - 0.18) / 0.25); if (s > 0.5) ls.push(l); }
  }
  ls.sort((a, b) => a - b);
  return { W, H, sc, id, mask, L, S, Lb: ls[ls.length >> 1] || 0.4, tag };
}
// the picture with your paint, decal or trailer art, finish and wheels
function painted(part, P, look) {
  const key = [part, P.tag, P.sc, part === 'truck' ? [look.cab, look.decal, look.decal === 'none' ? '' : look.accent] : [look.trailer, look.mural, look.mural === 'logo' ? look.accent : ''], look.finish, look.rims].join('|');
  if (CACHE.has(key)) return CACHE.get(key);
  const { W, H, sc, id, mask, L, S, Lb } = P, N = W * H;
  const lay = document.createElement('canvas'); lay.width = W; lay.height = H; const lc = lay.getContext('2d'); lc.scale(sc, sc);
  if (part === 'truck' && DECALS[look.decal]) DECALS[look.decal](lc, look);
  if (part === 'trailer' && look.mural !== 'none') drawMural(lc, look);
  const ld = lc.getImageData(0, 0, W, H).data, o = new ImageData(new Uint8ClampedArray(id.data), W, H), od = o.data;
  const paint = rgb2hsl(...hexRgb(part === 'truck' ? look.cab : look.trailer));
  const fin = look.finish, mural = part === 'trailer';
  for (let i = 0; i < N; i++) {
    const m = mask[i]; if (!m) continue;
    let th, ts, tl, kk = 1;
    if (ld[i * 4 + 3] > 127) { [th, ts, tl] = rgb2hsl(ld[i * 4], ld[i * 4 + 1], ld[i * 4 + 2]); if (mural) kk = 0.25; } else [th, ts, tl] = paint;
    let off = (L[i] - Lb) * kk * (tl > .85 ? .7 : 1) * (tl < .2 ? 1.4 : 1);
    if (fin === 'matte') off *= 0.45; if (fin === 'pearl') off = off * 1.1 + (((i * 2654435761) >>> 0) % 97 === 0 ? 0.12 : 0);
    const [r, g, b] = hsl2rgb(th, ts, Math.max(0, Math.min(1, tl + off)));
    od[i * 4] = od[i * 4] * (1 - m) + r * m; od[i * 4 + 1] = od[i * 4 + 1] * (1 - m) + g * m; od[i * 4 + 2] = od[i * 4 + 2] * (1 - m) + b * m;
  }
  if (look.rims !== 'steel') for (const [wx, wy, wr] of WHEELS[part]) {
    const cx = wx * sc, cy = wy * sc, r = wr * sc;
    for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) {
      if ((x - cx) ** 2 + (y - cy) ** 2 > r * r || x < 0 || y < 0 || x >= W || y >= H) continue;
      const i = y * W + x; if (S[i] > 0.2 || L[i] < 0.22) continue;
      const l = L[i]; let rgb;
      if (look.rims === 'chrome') rgb = hsl2rgb(0.58, 0.12, Math.min(1, Math.max(0, (l - 0.5) * 1.7 + 0.66)));
      if (look.rims === 'gold') rgb = hsl2rgb(0.12, 0.78, Math.min(0.9, l * 0.88));
      if (look.rims === 'black') rgb = hsl2rgb(0, 0, l * 0.32);
      if (look.rims === 'red') rgb = hsl2rgb(0.99, 0.78, l * 0.55);
      od[i * 4] = rgb[0]; od[i * 4 + 1] = rgb[1]; od[i * 4 + 2] = rgb[2];
    }
  }
  const out = document.createElement('canvas'); out.width = W; out.height = H; out.getContext('2d').putImageData(o, 0, 0);
  if (CACHE.size > 60) CACHE.delete(CACHE.keys().next().value);
  CACHE.set(key, out);
  return out;
}

// ======================================================================= drawing helpers
const mix = (hex, k) => { const n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255, t = k < 0 ? 0 : 255, a = Math.abs(k); return `rgb(${Math.round(r + (t - r) * a)},${Math.round(g + (t - g) * a)},${Math.round(b + (t - b) * a)})`; };
function rnd(seed) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
const P = (pts) => { const p = new Path2D(); p.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) p.lineTo(pts[i], pts[i + 1]); p.closePath(); return p; };
const RR = (x, y, w, h, r) => { const p = new Path2D(); p.roundRect(x, y, w, h, r); return p; };
function line(c, path, col, w) { c.strokeStyle = col; c.lineWidth = w; c.lineJoin = 'round'; c.stroke(path); }
function chrome(c, path, y0, y1) { const g = c.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, '#ffffff'); g.addColorStop(.38, '#dfe6ec'); g.addColorStop(.42, '#56616c'); g.addColorStop(.5, '#b9c3cc'); g.addColorStop(1, '#8794a0'); c.fillStyle = g; c.fill(path); }
function chromeV(c, path, x0, x1) { const g = c.createLinearGradient(x0, 0, x1, 0); g.addColorStop(0, '#8794a0'); g.addColorStop(.25, '#ffffff'); g.addColorStop(.45, '#dfe6ec'); g.addColorStop(.55, '#6b7681'); g.addColorStop(1, '#b9c3cc'); c.fillStyle = g; c.fill(path); }
const INK = '#1a1a1a';

// ---- decals (truck picture coordinates)
function star(c, x, y, r) { c.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r * .45 : r; c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } c.closePath(); c.fill(); }
function flame(c, k, col) {
  const fx = 1240; c.fillStyle = col; c.beginPath(); c.moveTo(fx, 392 + k * 14);
  const tips = [[930, 400], [1000, 432], [900, 462], [1010, 492], [940, 520]]; let py = 392 + k * 14;
  for (const [tx, ty] of tips) { const x = tx + k * 80, y = ty + k * 2; c.quadraticCurveTo(x + 120, py - 6, x, y); py = y + 10; c.quadraticCurveTo(x + 90, y + 6, x + 150 + k * 20, y + 18); }
  c.lineTo(fx, 600); c.closePath(); c.fill();
}
const DECALS = {
  flames: (c) => { flame(c, 0, '#d62828'); flame(c, 1, '#f77f00'); flame(c, 2, '#ffd166'); },
  stripes: (c, L) => { c.lineCap = 'butt'; [[L.accent, 20, 0], ['#1d1d1d', 7, 28], [L.accent, 11, 46]].forEach(([cl, w, o]) => { c.strokeStyle = cl; c.lineWidth = w; c.beginPath(); c.moveTo(1240, 440 + o); c.bezierCurveTo(1000, 436 + o, 820, 330 + o, 520, 320 + o); c.stroke(); }); },
  bolt: (c, L) => { c.fillStyle = L.accent; c.beginPath(); [[1235, 430], [1050, 418], [1080, 400], [820, 388], [850, 366], [530, 350], [880, 420], [850, 440], [1110, 462]].forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath(); c.fill(); c.strokeStyle = '#1d1d1d'; c.lineWidth = 5; c.stroke(); },
  stars: (c, L) => { c.fillStyle = L.accent; [[600, 240, 30], [700, 330, 18], [880, 420, 22], [1080, 440, 30], [1180, 490, 16], [640, 440, 16]].forEach(([x, y, r]) => star(c, x, y, r)); },
  checker: (c) => { const s = 18; for (let x = 470; x < 1250; x += s) for (let r = 0; r < 2; r++) { c.fillStyle = ((x / s + r) | 0) % 2 ? '#1d1d1d' : '#ffffff'; c.fillRect(x, 432 + r * s, s, s); } },
};

// ---- trailer art: drawn into a 1092 x 222 box, then scaled onto the trailer's side panel
const MW = 1092, MH = 222;
const MURALS = {
  logo: (c, L) => {
    c.fillStyle = L.trailer; c.fillRect(0, 0, MW, MH);
    c.fillStyle = L.accent; for (let i = 0; i < 4; i++) c.fillRect(120 + i * 22, 92 + i * 15, 130 - i * 28, 8);
    c.font = '900 84px Overpass, sans-serif'; c.textBaseline = 'middle'; c.lineJoin = 'round';
    c.lineWidth = 14; c.strokeStyle = '#1d1d1d'; c.strokeText('LONG HAUL', 300, 100); c.fillStyle = L.accent; c.fillText('LONG HAUL', 300, 100);
    c.font = '900 26px Overpass, sans-serif'; c.fillStyle = '#1d1d1d'; c.fillText('FREIGHT CO.  ·  COAST TO COAST', 306, 168);
  },
  sunset: (c) => {
    if (ART.sunset) { const im = ART.sunset, s = Math.max(MW / im.width, MH / im.height), w = MW / s, h = MH / s; return c.drawImage(im, (im.width - w) / 2, (im.height - h) / 2, w, h, 0, 0, MW, MH); }
    ['#ff6b6b', '#ff8e5e', '#ffb26b', '#ffd56b'].forEach((b, i) => { c.fillStyle = b; c.fillRect(0, i * 56, MW, 58); });
  },
  skyline: (c) => {
    if (ART['m:skyline']) return c.drawImage(ART['m:skyline'], 0, 0, MW, MH);
    c.fillStyle = '#1d3557'; c.fillRect(0, 0, MW, MH); c.fillStyle = '#24406a'; c.fillRect(0, 110, MW, MH - 110);
    const r = rnd(7); c.fillStyle = '#fff'; for (let i = 0; i < 70; i++) c.fillRect(r() * MW, r() * 90, 2, 2);
    c.fillStyle = '#fff6d0'; c.beginPath(); c.arc(900, 48, 26, 0, 7); c.fill(); c.fillStyle = '#1d3557'; c.beginPath(); c.arc(911, 41, 24, 0, 7); c.fill();
    let x = 0; const r2 = rnd(42);
    while (x < MW) { const bw = 40 + r2() * 46, bh = 60 + r2() * 130, y = MH - bh;
      c.fillStyle = r2() > .5 ? '#0b1d33' : '#13294b'; c.fillRect(x, y, bw, bh); c.fillStyle = '#ffffff10'; c.fillRect(x, y, 5, bh);
      if (bh > 140 && r2() > .4) c.fillRect(x + bw / 2 - 2, y - 30, 4, 30);
      c.fillStyle = '#ffd166'; for (let wy = y + 12; wy < MH - 10; wy += 18) for (let wx = x + 8; wx < x + bw - 9; wx += 13) if (r2() > .45) c.fillRect(wx, wy, 7, 9);
      x += bw + 5; }
  },
  desert: (c) => {
    if (ART['m:desert']) return c.drawImage(ART['m:desert'], 0, 0, MW, MH);
    c.fillStyle = '#8ecae6'; c.fillRect(0, 0, MW, MH); c.fillStyle = '#a9d8ec'; c.fillRect(0, 90, MW, 60);
    c.fillStyle = '#fff8e1'; c.beginPath(); c.arc(140, 55, 30, 0, 7); c.fill();
    c.fillStyle = '#c76d3a'; c.fill(P([380, MH, 402, 95, 560, 95, 582, MH])); c.fillStyle = '#a4552c'; c.fill(P([480, MH, 500, 95, 560, 95, 582, MH]));
    c.fillStyle = '#b8612f'; c.fill(P([720, MH, 737, 140, 820, 140, 837, MH]));
    c.fillStyle = '#e9c46a'; c.fillRect(0, 175, MW, 47); c.fillStyle = '#d4a94a'; c.fillRect(0, 205, MW, 17);
    const cac = (cx, s) => { c.fillStyle = '#2a7d4f'; const b = MH - 6; c.fill(RR(cx, b - 100 * s, 20 * s, 100 * s, 10 * s)); c.fill(RR(cx - 24 * s, b - 78 * s, 15 * s, 40 * s, 8 * s)); c.fillRect(cx - 24 * s, b - 46 * s, 28 * s, 13 * s); c.fill(RR(cx + 29 * s, b - 88 * s, 15 * s, 44 * s, 8 * s)); c.fillRect(cx + 14 * s, b - 56 * s, 28 * s, 13 * s); c.fillStyle = '#1f6640'; c.fillRect(cx + 12 * s, b - 96 * s, 6 * s, 92 * s); };
    cac(130, 1.15); cac(980, .85); cac(260, .55); cac(640, .6);
  },
  ocean: (c) => {
    if (ART['m:ocean']) return c.drawImage(ART['m:ocean'], 0, 0, MW, MH);
    c.fillStyle = '#a8dadc'; c.fillRect(0, 0, MW, MH); c.fillStyle = '#ffe8a3'; c.beginPath(); c.arc(760, 60, 34, 0, 7); c.fill();
    c.fillStyle = '#457b9d'; c.fillRect(0, 105, MW, MH - 105); c.fillStyle = '#3a6b8a'; c.fillRect(0, 170, MW, MH - 170);
    c.strokeStyle = '#f1faee'; c.lineWidth = 5; c.lineCap = 'round';
    for (let row = 0; row < 4; row++) { c.beginPath(); for (let xx = 0; xx <= MW; xx += 4) c.lineTo(xx, 125 + row * 24 + Math.sin((xx + row * 30) / 24) * 6); c.stroke(); }
    c.fillStyle = '#e9c46a'; c.fill(P([0, MH, 0, 190, 200, 205, 320, MH]));
    c.strokeStyle = '#6b4423'; c.lineWidth = 9; c.beginPath(); c.moveTo(80, MH - 20); c.quadraticCurveTo(95, 110, 70, 55); c.stroke();
    c.fillStyle = '#2a9d8f'; for (let a = 0; a < 6; a++) { c.save(); c.translate(70, 55); c.rotate(-2.9 + a * .55); c.beginPath(); c.ellipse(36, 0, 40, 9, 0, 0, 7); c.fill(); c.restore(); }
  },
  skulls: (c) => {
    if (ART['m:skulls']) return c.drawImage(ART['m:skulls'], 0, 0, MW, MH);
    c.fillStyle = '#111114'; c.fillRect(0, 0, MW, MH);
    for (let i = 0; i < 7; i++) { const x = 90 + i * 155, y = MH / 2; c.fillStyle = '#3a3a40'; c.beginPath(); c.arc(x, y - 10, 42, 0, 7); c.fill(); c.fillRect(x - 24, y + 14, 48, 26);
      c.fillStyle = '#111114'; c.beginPath(); c.arc(x - 15, y - 6, 11, 0, 7); c.arc(x + 15, y - 6, 11, 0, 7); c.fill(); }
  },
};
let muralBox = null;
function drawMural(c, look) {
  if (!MURALS[look.mural]) return;
  muralBox = muralBox || document.createElement('canvas'); muralBox.width = MW; muralBox.height = MH;
  const mc = muralBox.getContext('2d'); mc.clearRect(0, 0, MW, MH); MURALS[look.mural](mc, look);
  c.drawImage(muralBox, PANEL.x, PANEL.y, PANEL.w, PANEL.h);
}

// ======================================================================= the rig in the shop (truck picture coordinates)
const LONG = { a: 640, b: 1050 }, EXT = LONG.b - LONG.a;
// the landing gear under the front of trailer.png (picture px, measured): legs and braces below the frame, and the leg's x
const LEGS = { x0: 1078, x1: 1190, y0: 494, y1: 600, leg: 1127 };
// the amber marker lights painted on trailer.png (picture px, measured from the art): 9 along the top rail, 2 low at the ends
const TRAILER_LIGHTS = [[158, 152], [412, 152], [539, 152], [665, 152], [792, 152], [918, 152], [1045, 152], [1171, 152], [1426, 152], [157, 455], [1428, 455]];
// where they land in truck picture coordinates; the 53' trailer repeats the middle stretch, so lights there show twice
export function trailerLights() {
  const ext = UP.trailer ? EXT * TRL.k : 0, out = [];
  for (const [px, py] of TRAILER_LIGHTS) {
    const xs = !UP.trailer || px < LONG.a ? [px] : px < LONG.b ? [px, px + EXT] : [px + EXT];
    for (const x of xs) out.push([TRL.dx - ext + x * TRL.k, TRL.dy + py * TRL.k]);
  }
  return out;
}
// a lit marker light: soft halo and a bright core (truck picture units)
export function lightGlow(c, x, y, s = 1, a = 1) {
  const g = c.createRadialGradient(x, y, 0, x, y, 30 * s);
  g.addColorStop(0, `rgba(255,214,110,${0.9 * a})`); g.addColorStop(0.35, `rgba(255,170,40,${0.45 * a})`); g.addColorStop(1, 'rgba(255,170,40,0)');
  c.fillStyle = g; c.beginPath(); c.arc(x, y, 30 * s, 0, 7); c.fill();
  c.fillStyle = `rgba(255,236,170,${a})`; c.beginPath(); c.ellipse(x, y, 9 * s, 5 * s, 0, 0, 7); c.fill();
}
function longTrailer(tr, look, sc) {
  const key = 'L|' + tr.__k; if (CACHE.has(key)) return CACHE.get(key);
  const a = LONG.a * sc, b = LONG.b * sc, e = EXT * sc, out = document.createElement('canvas'); out.width = tr.width + e; out.height = tr.height;
  const c = out.getContext('2d');
  c.drawImage(tr, 0, 0, a, tr.height, 0, 0, a, tr.height);
  c.drawImage(tr, a, 0, b - a, tr.height, a, 0, b - a, tr.height);
  c.drawImage(tr, a, 0, b - a, tr.height, b, 0, b - a, tr.height);
  c.drawImage(tr, b, 0, tr.width - b, tr.height, b + e, 0, tr.width - b, tr.height);
  if (look.mural !== 'none' && MURALS[look.mural]) {
    muralBox = muralBox || document.createElement('canvas'); muralBox.width = MW; muralBox.height = MH;
    const mc = muralBox.getContext('2d'); mc.clearRect(0, 0, MW, MH); MURALS[look.mural](mc, look);
    c.drawImage(muralBox, PANEL.x * sc, PANEL.y * sc, (PANEL.w + EXT) * sc, PANEL.h * sc);
  }
  CACHE.set(key, out); return out;
}
function drawRig(c, look, o = {}) {
  const mid = o.model || UP.model || 'classic', at = AT[mid] || AT.classic;
  const T = (mid !== 'classic' && PARTS[(o.small ? 'truckS@' : 'truck@') + mid]) || PARTS[o.small ? 'truckS' : 'truck'], R = PARTS[o.small ? 'trailerS' : 'trailer'];
  if (!T || !R) { c.fillStyle = '#fff'; c.font = '700 60px Overpass, sans-serif'; c.textAlign = 'center'; c.fillText('Loading your rig...', 0, 400); c.textAlign = 'left'; return; }
  const nt = o.night, bob = o.anim ? Math.sin((o.t || 0) * 2.2) * 2 : 0;
  if (look.glow !== 'none') { c.fillStyle = look.glow + (nt ? 'b0' : '48'); c.beginPath(); c.ellipse(-80, GROUND, 1380, nt ? 40 : 22, 0, 0, 7); c.fill(); }
  c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.ellipse(-80, GROUND, 1360, 14, 0, 0, 7); c.fill();
  let tr = painted('trailer', R, look);
  if (UP.trailer) { tr.__k = tr.__k || Math.random().toString(36); tr = longTrailer(tr, look, R.sc); }
  const ext = UP.trailer ? EXT * TRL.k : 0;
  const tw = (ART.trailer.width + (UP.trailer ? EXT : 0)) * TRL.k, th = ART.trailer.height * TRL.k;
  // rolling (o.spin set): the landing gear is cranked up, so clip the legs out of the picture and draw short raised stubs
  const legsUp = o.spin != null, LX = TRL.dx - ext + (LEGS.x0 + (UP.trailer ? EXT : 0)) * TRL.k, LW = (LEGS.x1 - LEGS.x0) * TRL.k, LY = TRL.dy + LEGS.y0 * TRL.k;
  if (legsUp) { c.save(); c.beginPath(); c.rect(-5000, -3000, 10000, 7000); c.rect(LX, LY, LW, (LEGS.y1 - LEGS.y0) * TRL.k); c.clip('evenodd'); }
  c.drawImage(tr, TRL.dx - ext, TRL.dy, tw, th);
  if (legsUp) {
    c.restore();
    const sx = TRL.dx - ext + (LEGS.leg + (UP.trailer ? EXT : 0)) * TRL.k, sw = 17 * TRL.k, sh = 26 * TRL.k;
    c.fillStyle = '#2a2c30'; c.fillRect(sx, LY - 2, sw, sh); c.fillStyle = '#1c1d20'; c.fillRect(sx - 6, LY + sh - 6, sw + 12, 8);
  }
  if (o.spin != null) for (const [wx, wy, wr] of WHEELS.trailer) spinAt(c, TRL.dx - ext + wx * TRL.k, TRL.dy + wy * TRL.k, wr * TRL.k, o.spin, () => c.drawImage(tr, TRL.dx - ext, TRL.dy, tw, th));
  c.fillStyle = '#26282c'; c.fillRect(300, 496, 190, 18); // fifth wheel under the kingpin
  c.save(); c.translate(0, bob);
  const tp = painted('truck', T, look), TW = T.W / T.sc, TH = T.H / T.sc;
  c.drawImage(tp, 0, 0, TW, TH);
  if (o.spin != null) for (const [wx, wy, wr] of WHEELS.truck) spinAt(c, wx, wy, wr, o.spin, () => c.drawImage(tp, 0, 0, TW, TH));
  // stacks
  const stackPic = part(c, look.stacks === 'twin' ? 'stack-twin' : look.stacks === 'tall' ? 'stack-tall' : 'stack-stock', look.stacks === 'twin' ? at.twin : at.stack, 474, look.stacks === 'stock' ? 300 : 420);
  if (!stackPic) for (const x of look.stacks === 'twin' ? [776, 512] : [776]) {
    const top = look.stacks === 'stock' ? 190 : 70, p = RR(x, top, 22, 470 - top, 6);
    if (look.stacks === 'stock') { c.fillStyle = '#34373c'; c.fill(p); c.fillStyle = '#4b5057'; c.fillRect(x + 4, top + 6, 5, 470 - top - 12); } else chromeV(c, p, x, x + 22);
    line(c, p, INK, 4);
    if (look.stacks !== 'stock') { const cap = P([x - 2, top + 4, x + 24, top - 16, x + 26, top - 4, x, top + 14]); chromeV(c, cap, x, x + 26); line(c, cap, INK, 4); }
    const sh = RR(x - 4, 300, 30, 120, 8); if (look.stacks === 'stock') { c.fillStyle = '#5b6168'; c.fill(sh); } else chromeV(c, sh, x - 4, x + 26); line(c, sh, INK, 4);
    c.fillStyle = '#2e3136'; for (let y = 316; y < 412; y += 14) c.fillRect(x + 2, y, 18, 5);
  }
  if (look.visor && ART['p:visor']) { const im = tinted(ART['p:visor'], look.cab), w = 92, h = im.height * w / im.width; c.drawImage(im, at.visor[0], at.visor[1], w, h); }
  else if (look.visor) { const v = P([934, 266, 996, 274, 999, 288, 936, 284]); c.fillStyle = mix(look.cab, -0.35); c.fill(v); line(c, v, INK, 4); }
  if (look.horns && !part(c, 'horns', at.horns[0], at.horns[1], 34)) for (const [x, y, len] of [[846, 228, 74], [852, 238, 52]]) { const h = P([x, y, x + len, y - 10, x + len, y + 12, x, y + 6]); chrome(c, h, y - 10, y + 12); line(c, h, INK, 3); }
  if (look.lights && part(c, 'roof-lights', at.lights[0], at.lights[1], 17)) { if (nt) { c.fillStyle = '#ffc94a66'; for (let i = 0; i < 5; i++) { c.beginPath(); c.arc(at.lights[0] - 45 + i * 22.5, at.lights[1] - 9, 16, 0, 7); c.fill(); } } }
  else if (look.lights) for (let i = 0; i < 5; i++) { const x = 828 + i * 24; c.fillStyle = nt ? '#ffd23f' : '#f39c12'; c.beginPath(); c.arc(x, 250, nt ? 10 : 7, 0, 7); c.fill(); c.strokeStyle = INK; c.lineWidth = 2.5; c.stroke(); }
  c.restore();
  if (nt && !o.noDim) { c.fillStyle = '#0a143c55'; c.fillRect(-4000, -3000, 9000, 7000); if (look.glow !== 'none') { c.fillStyle = look.glow + '90'; c.beginPath(); c.ellipse(-80, GROUND + 4, 1380, 30, 0, 0, 7); c.fill(); } }
  if (nt) { c.fillStyle = '#fff3b040'; c.fill(P([1236, 455, 1560, 380, 1560, 610, 1236, 480])); for (const [x, y] of trailerLights()) lightGlow(c, x, y); }
}
// a turning wheel: redraw the picture rotated about the wheel center, clipped to the rim
function spinAt(c, x, y, r, ang, draw) { c.save(); c.beginPath(); c.arc(x, y, r, 0, 7); c.clip(); c.translate(x, y); c.rotate(ang); c.translate(-x, -y); draw(); c.restore(); }
function garage(c, nt) {
  c.fillStyle = nt ? '#0b1430' : '#8e9096'; c.fillRect(-4000, -3000, 9000, 7000);
  const im = nt ? ART.garageN || ART.garage : ART.garage;
  if (im) { const w = UP.trailer ? 4700 : 3900, h = im.height * w / im.width, y0 = GROUND - 0.82 * h + 24; c.drawImage(im, UP.trailer ? -2600 : -2000, y0, w, h); }
  c.fillStyle = nt ? (ART.garageN ? '#00000020' : '#050a1ccc') : '#00000024'; c.fillRect(-4000, -3000, 9000, 7000);
}

// ---- inside the cab (cab picture drawn at x 0..1200)
const CABY = -125, CABP = { dash: [905, 200], mirror: [850, 18] };
const SEAT_COL = { cloth: '#6c757d', leather: '#7f4f24', captain: '#a4161a', massage: '#24272c', sheep: '#f3eee3' };
// the driver's seat, drawn in cab picture pixels (1376 wide): bolted to the floor rails, facing the wheel
function seatDraw(c, L) {
  const col = SEAT_COL[L.seat] || SEAT_COL.cloth, dk = mix(col, -0.55), sh = mix(col, -0.22), hi = mix(col, 0.22), ink = '#1d1d1d';
  // base plate on the rails and the air-ride pedestal
  const plate = P([722, 580, 858, 580, 904, 662, 742, 662]); c.fillStyle = '#3d434a'; c.fill(plate); line(c, plate, ink, 3);
  const ped = P([772, 512, 862, 512, 872, 628, 762, 628]); c.fillStyle = '#4a5058'; c.fill(ped); line(c, ped, ink, 3);
  c.strokeStyle = '#2b3036'; c.lineWidth = 4; for (let y = 530; y < 620; y += 16) { c.beginPath(); c.moveTo(770, y); c.lineTo(866, y); c.stroke(); }
  c.fillStyle = '#7c848d'; c.fillRect(856, 548, 34, 8); // height lever
  // backrest (side slab + front face), headrest posts and headrest
  const side = P([668, 250, 648, 262, 666, 512, 690, 506]), back = P([668, 250, 752, 246, 778, 506, 690, 506]);
  c.fillStyle = '#9aa3ad'; c.fillRect(686, 200, 9, 52); c.fillRect(722, 198, 9, 52);
  const head = RR(664, 150, 96, 62, 20);
  const cush = P([680, 470, 880, 464, 902, 492, 896, 530, 690, 538, 676, 510]), lip = P([690, 538, 896, 530, 900, 546, 692, 556]);
  for (const [p, f] of [[side, dk], [back, col], [head, col], [cush, col], [lip, sh]]) { c.fillStyle = f; c.fill(p); }
  c.save(); c.clip(back); c.fillStyle = sh; c.fillRect(660, 240, 22, 280); c.fillStyle = hi; c.fillRect(718, 240, 10, 280);
  pattern(c, L.seat, 660, 246, 120, 262); c.restore();
  c.save(); c.clip(cush); c.fillStyle = hi; c.fill(P([684, 470, 880, 464, 892, 480, 690, 486])); pattern(c, L.seat, 676, 462, 228, 80); c.restore();
  c.save(); c.clip(head); c.fillStyle = hi; c.fillRect(670, 154, 84, 12); if (L.seat === 'sheep') pattern(c, L.seat, 664, 150, 96, 62); c.restore();
  for (const p of [side, back, head, cush, lip]) line(c, p, dk, 3.5);
  if (L.seat === 'captain') { const arm = RR(700, 410, 170, 24, 12); c.fillStyle = '#7a0f12'; c.fill(arm); line(c, arm, dk, 3); c.fillStyle = '#5e0b0e'; c.fillRect(712, 432, 14, 40); }
  if (L.seat === 'massage') { const box = RR(884, 486, 22, 40, 6); c.fillStyle = '#111'; c.fill(box); c.fillStyle = '#3fa7ff'; c.fillRect(889, 494, 12, 5); c.fillRect(889, 504, 12, 5); }
}
// upholstery for each seat (drawn inside a clip)
function pattern(c, k, x, y, w, h) {
  if (k === 'cloth') { c.fillStyle = '#ffffff18'; for (let yy = y; yy < y + h; yy += 10) c.fillRect(x, yy, w, 4); }
  if (k === 'leather') { c.strokeStyle = '#00000045'; c.lineWidth = 3; for (let yy = y + 30; yy < y + h; yy += 42) { c.beginPath(); c.moveTo(x, yy); c.lineTo(x + w, yy - 4); c.stroke(); } }
  if (k === 'captain') { c.strokeStyle = '#ffffff40'; c.lineWidth = 2; for (let i = -12; i < 12; i++) { c.beginPath(); c.moveTo(x + i * 24, y); c.lineTo(x + i * 24 + h, y + h); c.stroke(); c.beginPath(); c.moveTo(x + i * 24 + h, y); c.lineTo(x + i * 24, y + h); c.stroke(); } }
  if (k === 'massage') { c.strokeStyle = '#3fa7ff'; c.lineWidth = 3; for (let yy = y + 30; yy < y + h; yy += 40) { c.beginPath(); for (let kk = 0; kk * 12 < w; kk++) c.lineTo(x + kk * 12, yy + (kk % 2 ? 6 : -6)); c.stroke(); } }
  if (k === 'sheep') { c.fillStyle = '#fff'; const r = rnd(5); for (let i = 0; i < w * h / 220; i++) { c.beginPath(); c.arc(x + r() * w, y + r() * h, 10, 0, 7); c.fill(); } c.fillStyle = '#e2dccd'; for (let i = 0; i < w * h / 500; i++) { c.beginPath(); c.arc(x + r() * w, y + r() * h, 6, 0, 7); c.fill(); } }
}
function dashToy(c, d, x, y) {
  const ink = '#1d1d1d';
  if (d === 'bobble') { c.strokeStyle = '#aaa'; c.lineWidth = 2.5; c.beginPath(); for (let i = 0; i < 7; i++) c.lineTo(x + (i % 2 ? 5 : -5), y - 22 - i * 3); c.stroke(); c.fillStyle = '#1f4fa8'; c.fill(RR(x - 15, y - 22, 30, 22, 5)); c.fillStyle = '#f2c9a0'; c.beginPath(); c.arc(x, y - 56, 21, 0, 7); c.fill(); c.fillStyle = '#c8102e'; c.beginPath(); c.arc(x, y - 61, 21, Math.PI, 0); c.fill(); c.fillRect(x, y - 63, 30, 6); c.fillStyle = ink; c.fillRect(x - 8, y - 56, 4, 4); c.fillRect(x + 5, y - 56, 4, 4); c.beginPath(); c.arc(x, y - 47, 6, 0.2, Math.PI - 0.2); c.stroke(); }
  if (d === 'hula') { c.fillStyle = '#6ab04c'; c.fill(P([x - 20, y, x + 20, y, x + 10, y - 28, x - 10, y - 28])); c.fillStyle = '#f2b880'; c.fillRect(x - 6, y - 50, 12, 24); c.beginPath(); c.arc(x, y - 60, 12, 0, 7); c.fill(); c.fillStyle = '#ff70a6'; c.beginPath(); c.arc(x - 7, y - 67, 6, 0, 7); c.fill(); c.strokeStyle = '#f2b880'; c.lineWidth = 5; c.beginPath(); c.moveTo(x - 6, y - 44); c.lineTo(x - 24, y - 56); c.moveTo(x + 6, y - 44); c.lineTo(x + 24, y - 34); c.stroke(); }
  if (d === 'bear') { c.fillStyle = '#b07a4f'; c.beginPath(); c.arc(x, y - 20, 21, 0, 7); c.arc(x, y - 52, 17, 0, 7); c.fill(); c.beginPath(); c.arc(x - 13, y - 66, 7, 0, 7); c.arc(x + 13, y - 66, 7, 0, 7); c.fill(); c.fillStyle = '#e6c29a'; c.beginPath(); c.arc(x, y - 47, 7, 0, 7); c.fill(); c.fillStyle = ink; c.fillRect(x - 7, y - 57, 4, 4); c.fillRect(x + 4, y - 57, 4, 4); c.fillStyle = '#c8102e'; c.fillRect(x - 12, y - 37, 24, 5); }
  if (d === 'cactus') { c.fillStyle = '#c76d3a'; c.fill(P([x - 15, y, x + 15, y, x + 19, y - 20, x - 19, y - 20])); c.fillStyle = '#2a7d4f'; c.fill(RR(x - 8, y - 60, 16, 42, 8)); c.fill(RR(x + 5, y - 48, 15, 10, 5)); c.fillStyle = '#ff70a6'; c.beginPath(); c.arc(x, y - 62, 5, 0, 7); c.fill(); }
}
function hangItem(c, h, x, y) {
  if (h === 'none') return;
  c.strokeStyle = '#ddd'; c.lineWidth = 2; c.beginPath(); c.moveTo(x, y); c.lineTo(x - 8, y + 50); c.moveTo(x, y); c.lineTo(x + 10, y + 42); c.stroke();
  if (h === 'dice') for (const [dx, dy, col] of [[-28, 48, '#ff70a6'], [-2, 40, '#ffffff']]) { const p = RR(x + dx, y + dy, 28, 28, 7); c.fillStyle = col; c.fill(p); line(c, p, '#00000055', 2); c.fillStyle = '#1d1d1d'; for (const [a, b] of [[8, 8], [20, 20], [14, 14]]) { c.beginPath(); c.arc(x + dx + a, y + dy + b, 2.8, 0, 7); c.fill(); } }
  if (h === 'tree') { c.fillStyle = '#2a9d4f'; c.fill(P([x - 2, y + 38, x - 22, y + 80, x + 18, y + 80])); c.fill(P([x - 2, y + 56, x - 26, y + 104, x + 22, y + 104])); }
  if (h === 'shoe') { c.strokeStyle = '#c0c7cf'; c.lineWidth = 10; c.beginPath(); c.arc(x, y + 72, 20, 0.2, Math.PI - 0.2, true); c.stroke(); }
}
const CAB2 = { seat: [778, 702, 470], dash: [1100, 376, 110], mirror: [990, 116, 120], fridge: [455, 706, 128] }; // picture px: x, y (bottom; top for the charm), height
function cabScene(c, L, nt) {
  const ck = UP.sleeper ? (nt ? 'cabXN' : 'cabXD') : (nt ? 'cabN' : 'cabD'), cab = (UP.model && ART[ck + '@' + UP.model]) || ART[ck];
  if (cab) {
    c.fillStyle = nt ? '#0b1022' : '#2a2e33'; c.fillRect(-2000, -2000, 5000, 5000);
    const k = 1200 / cab.width; c.save(); c.translate(0, CABY); c.scale(k, k);
    const v = nt ? ART.viewN : ART.viewD; if (v) { c.drawImage(v, 560, 40, 840, 470); c.drawImage(v, 120, 150, 300, 168); }
    c.drawImage(cab, 0, 0);
    if (nt) c.filter = 'brightness(0.6) saturate(0.75) hue-rotate(-8deg)'; // add-ons in the dark cab
    if (L.fridge && !part(c, 'fridge', ...CAB2.fridge)) { const f = RR(400, 580, 110, 110, 8); c.fillStyle = '#e4e8ec'; c.fill(f); }
    if (!part(c, 'seat-' + (L.seat || 'cloth'), ...CAB2.seat)) seatDraw(c, L);
    if (L.dash !== 'none' && !part(c, 'toy-' + L.dash, ...CAB2.dash)) { c.restore(); dashToy(c, L.dash, ...CABP.dash); c.save(); c.translate(0, CABY); c.scale(k, k); }
    if (L.hang !== 'none') { const [x, y, h] = CAB2.mirror; c.strokeStyle = '#3b2a1a'; c.lineWidth = 3; c.beginPath(); c.moveTo(x, y - 14); c.lineTo(x, y + 4); c.stroke(); part(c, 'charm-' + L.hang, x, y, h, 'top'); }
    c.filter = 'none'; c.restore(); return;
  }
  c.fillStyle = '#2a2e33'; c.fillRect(-2000, -2000, 5000, 5000);
  if (ART.cab) c.drawImage(ART.cab, 0, CABY, 1200, 1200 * ART.cab.height / ART.cab.width);
  if (L.fridge) { const f = RR(470, 330, 84, 84, 8); c.fillStyle = '#e4e8ec'; c.fill(f); line(c, f, '#1d1d1d', 3); c.fillStyle = '#8a929b'; c.fillRect(540, 346, 5, 34); }
  if (ART.cab) { const k = 1200 / ART.cab.width; c.save(); c.translate(0, CABY); c.scale(k, k); seatDraw(c, L); c.restore(); }
  dashToy(c, L.dash, ...CABP.dash); hangItem(c, L.hang, ...CABP.mirror);
  if (nt) { c.fillStyle = '#0a1030a0'; c.fillRect(-2000, -2000, 5000, 5000); }
}

// ======================================================================= cameras (truck picture coordinates; 'in' is the cab picture)
const CAMS = { rig: [-80, 400, 2860], cab: [880, 420, 900], front: [1060, 460, 600], wheels: [640, 560, 1300], roof: [800, 250, 820], trailer: [-560, 380, 2050], in: [640, 230, 1240] };
const TCAM = { cab: [900, 420, 760], trailer: [-560, 330, 1900], wheels: [1133, 589, 300], roof: [820, 230, 560], rig: [-80, 400, 2860], seat: [672, 250, 520], dash: [905, 160, 220], mirror: [850, 90, 240], sleeper: [520, 320, 420] };
function fit(c, w, h, cm) { const s = Math.min(w / cm[2], h / (cm[2] * 0.62)); c.translate(w / 2, h / 2); c.scale(s, s); c.translate(-cm[0], -cm[1]); }
function scene(c, w, h, look, cm, o) {
  c.save(); fit(c, w, h, cm);
  if (o.inside) cabScene(c, look, o.night); else { garage(c, o.night); drawRig(c, look, o); }
  c.restore();
}
// a still picture of a rig (used by the game, e.g. on cards)
export function drawRigPicture(c, w, h, look, night, model) { loadRigArt(); scene(c, w, h, look, CAMS.rig, { night, small: true, model }); }
// the rig on its own, anywhere: truck picture point (0, GROUND) lands at (x, y), scaled by k. o: {model, night, spin, small, bob, noDim}
export function drawRigAt(c, look, x, y, k, o = {}) {
  loadRigArt(); c.save(); c.translate(x, y); c.scale(k, k); c.translate(0, -GROUND - (o.bob || 0));
  drawRig(c, look, o); c.restore();
}
export const RIG_BACK = -1600, RIG_FRONT = 1260; // truck picture px: the trailer's back end and the front bumper

// ======================================================================= the shop screen
const esc = (s) => String(s).replace(/"/g, '&quot;');
const TABS = [['paint', 'Paint'], ['decals', 'Decals'], ['chrome', 'Chrome'], ['cab', 'Cab']];
const SUBS = { paint: [['cab', 'Cab'], ['trailer', 'Trailer'], ['accent', 'Stripe']], decals: [['decal', 'On the cab'], ['mural', 'Trailer art']],
  chrome: [['stacks', 'Stacks'], ['roof', 'Roof'], ['rims', 'Wheels'], ['glow', 'Underglow']], cab: [['seat', 'Seat'], ['dash', 'Dash'], ['hang', 'Mirror'], ['sleeper', 'Sleeper']] };
// the 53' trailer is longer: pull the whole-rig and trailer cameras back
const camOf = (set, n) => { const cm = set[n]; return UP.trailer && (n === 'rig' || n === 'trailer') ? [cm[0] - 280, cm[1], cm[2] + 520] : cm; };
const CAM_OF = { cab: 'cab', trailer: 'trailer', accent: 'rig', decal: 'cab', mural: 'trailer', stacks: 'roof', roof: 'roof', rims: 'wheels', glow: 'rig' };
const TCAM_OF = { decal: 'cab', mural: 'trailer', stacks: 'roof', roof: 'roof', rims: 'wheels', glow: 'rig', seat: 'seat', dash: 'dash', hang: 'mirror', sleeper: 'sleeper' };
// env: { S, shop (true at Big Rig service centers), money(n), save(), toast(t), sfx(k), onClose() }
export function openRigShop(env) {
  loadRigArt();
  const S = env.S, cur = S.look, owned = new Set(S.owned || []);
  UP = { ...(S.truck?.up || {}), model: S.truck?.model };
  const isOwned = (k, v) => JSON.stringify(RIG_STOCK[k]) === JSON.stringify(v) || owned.has(`${k}=${JSON.stringify(v)}`);
  let L = { ...cur }, tab = 'paint', sub = { paint: 'cab', decals: 'decal', chrome: 'stacks', cab: 'seat' }, view = 'out', night = false, camTo = 'cab', running = true;
  const cam = [...CAMS.cab];
  // service-center items can be picked anywhere: away from one they are ordered for pickup (env.order) when you buy
  const away = (it) => it[5] === 'shop' && !env.shop && !isOwned(it[0], it[1]) && it[1] !== false;
  const locked = (it) => (it[6] === 'lock' && it[1] === 'gold' && !(S.lg?.trophies > 0) && !isOwned(it[0], it[1])) ? 'Win Driver of the Week' : env.ordered?.(it[0], it[1]) ? `On order: ${env.ordered(it[0], it[1])}` : '';
  const changed = () => Object.keys(L).filter(k => JSON.stringify(L[k]) !== JSON.stringify(cur[k]));
  const cost = () => changed().reduce((a, k) => a + (PAINT[k] || k === 'finish' ? priceOf(k, L[k]) : isOwned(k, L[k]) || L[k] === false ? 0 : priceOf(k, L[k])), 0);
  const el = document.createElement('div'); el.id = 'rigshop';
  el.innerHTML = `<div class="rs-top"><div class="rs-bar"><span class="rs-sign">RIG SHOP</span><span class="rs-where"></span><span class="rs-cash"></span><button class="rs-x" data-act="close" aria-label="Close">✕</button></div>
    <div class="rs-stage"><canvas></canvas><div class="rs-tag"></div><div class="rs-views"><button data-view="out">Outside</button><button data-view="in">Inside</button><button data-view="night">Night</button></div></div></div>
    <div class="rs-tabs"></div><div class="rs-opts"></div>
    <div class="rs-foot"><div class="rs-tot">This look<b></b></div><button class="rs-undo" data-act="undo">Put it back</button><button class="rs-buy" data-act="buy">Buy and roll</button></div>`;
  (document.getElementById('app') || document.body).appendChild(el);
  const $ = (s) => el.querySelector(s), cv = $('.rs-stage canvas'), cx = cv.getContext('2d');
  $('.rs-where').innerHTML = env.where;
  const money = env.money;
  function tile(it) {
    const [k, v, name, note, price, , flag] = it, lock = locked(it), on = JSON.stringify(L[k]) === JSON.stringify(v), own = isOwned(k, v);
    const tag = own ? 'Yours' : lock.startsWith('On order') ? '📦 Ordered' : lock ? 'Locked' : price ? money(price) : 'Free';
    return `<button class="rs-tile ${on ? 'on' : ''} ${lock ? 'locked' : ''}" data-k="${k}" data-v="${esc(JSON.stringify(v))}" data-tc="${TCAM_OF[sub[tab]] || 'rig'}"><canvas></canvas><b>${name}</b><small class="${flag === 'perk' ? 'perk' : ''}">${lock || (away(it) ? '📦 Order · ready tomorrow' : note) || ' '}</small><span class="pr ${own ? 'own' : lock ? 'lock' : ''}">${tag}</span></button>`;
  }
  function palette(k) { return `<div class="rs-pal">${PAL.map(([n, h]) => `<button title="${n}" style="background:${h}" class="${L[k] === h ? 'on' : ''}" data-k="${k}" data-v="${esc(JSON.stringify(h))}"></button>`).join('')}</div>`; }
  function pane() {
    const s = sub[tab], subs = `<div class="rs-sub">${SUBS[tab].map(([k, n]) => `<button class="${s === k ? 'on' : ''}" data-sub="${k}">${n}</button>`).join('')}</div>`;
    if (tab === 'paint') return subs + `<div class="rs-lbl">${PAINT[s][0]} <b>${money(PAINT[s][1])}</b></div>${palette(s)}
      <div class="rs-lbl">Finish</div><div class="rs-seg">${Object.entries(FIN).map(([k, [n, p]]) => `<button class="${L.finish === k ? 'on' : ''}" data-k="finish" data-v="${esc(JSON.stringify(k))}">${n}${p ? ' ' + money(p) : ''}</button>`).join('')}</div>`;
    const list = ITEMS[s] || [];
    const note = (tab === 'chrome' || (tab === 'cab' && (s === 'seat' || s === 'sleeper'))) && !env.shop ? `<div class="rs-note">Chrome, wheels, seats and the fridge are fitted at Big Rig service centers (${env.shops}). Pick them here and order: they're ready to pick up there tomorrow, or watch a video to get them now.</div>` : '';
    return subs + note + `<div class="rs-grid">${list.map(tile).join('')}</div>`;
  }
  function thumbs() {
    el.querySelectorAll('.rs-tile').forEach(t => {
      const c = t.querySelector('canvas'), r = c.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1);
      if (!r.width) return; c.width = r.width * d; c.height = r.height * d;
      const x = c.getContext('2d'); x.scale(d, d);
      const k = t.dataset.k, v = JSON.parse(t.dataset.v), look = { ...L, [k]: v }, inside = ['seat', 'dash', 'hang', 'fridge'].includes(k);
      scene(x, r.width, r.height, look, camOf(TCAM, t.dataset.tc), { inside, night: k === 'glow' && v !== 'none' || (k === 'lights' && !!v), small: true });
    });
  }
  function render() {
    $('.rs-tabs').innerHTML = TABS.map(([k, n]) => `<button class="${tab === k ? 'on' : ''}" data-tab="${k}">${n}</button>`).join('');
    const o = $('.rs-opts'), y = o.scrollTop; o.innerHTML = pane(); o.scrollTop = y;
    $('.rs-cash').textContent = money(S.money);
    const c = cost(); $('.rs-tot b').textContent = money(c); $('.rs-buy').textContent = changed().length ? (c ? 'Buy and roll' : 'Use this look') : 'Done';
    $('.rs-buy').classList.toggle('short', c > S.money);
    el.querySelectorAll('[data-view]').forEach(b => b.classList.toggle('on', b.dataset.view === 'night' ? night : b.dataset.view === view));
    $('.rs-tag').textContent = view === 'in' ? '' : { cab: 'Cab', trailer: 'Trailer', rig: 'Whole rig', wheels: 'Wheels', roof: 'Roof and stacks', front: 'Front' }[camTo] || '';
    requestAnimationFrame(thumbs);
  }
  onArt = () => render();
  const setCam = (n) => { camTo = n; };
  const close = () => { running = false; onArt = null; el.remove(); env.onClose(); };
  el.addEventListener('click', (e) => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.tab) { tab = t.dataset.tab; view = tab === 'cab' ? 'in' : 'out'; const s = sub[tab]; if (view === 'out') setCam(CAM_OF[s] || 'cab'); env.sfx('tap'); return render(); }
    if (t.dataset.sub) { sub[tab] = t.dataset.sub; const s = sub[tab]; if (view === 'out') setCam(CAM_OF[s] || 'cab'); if (s === 'glow') night = true; env.sfx('tap'); return render(); }
    if (t.dataset.view) { const v = t.dataset.view; if (v === 'night') night = !night; else { view = v; if (v === 'out' && tab === 'cab') tab = 'paint'; if (v === 'in') tab = 'cab'; } return render(); }
    if (t.dataset.k) {
      const k = t.dataset.k, v = JSON.parse(t.dataset.v), it = findItem(k, v);
      if (it && locked(it)) { env.toast(locked(it).startsWith('On order') ? `📦 Already on order (pick up in ${env.ordered(k, v)})` : '🏆 Win Driver of the Week to unlock gold wheels'); return; }
      L[k] = (typeof v === 'boolean' && L[k] === v) ? false : v;
      if (view === 'out' && CAM_OF[k === 'visor' || k === 'lights' || k === 'horns' ? 'roof' : k]) setCam(CAM_OF[k === 'visor' || k === 'lights' || k === 'horns' ? 'roof' : k]);
      env.sfx('tap'); return render();
    }
    if (t.dataset.act === 'undo') { L = { ...cur }; return render(); }
    if (t.dataset.act === 'close') return close();
    if (t.dataset.act === 'buy') {
      const c = cost();
      if (!changed().length) return close();
      if (c > S.money) { env.toast(`You need ${money(c - S.money)} more for this look`); env.sfx('bad'); return; }
      const ord = changed().filter(k => { const it = findItem(k, L[k]); return it && away(it); });
      const finish = (now) => {
        for (const k of changed()) if (!PAINT[k] && k !== 'finish' && L[k] !== false && (now || !ord.includes(k))) owned.add(`${k}=${JSON.stringify(L[k])}`);
        if (c) env.spend(c);
        const look = { ...L }; if (!now) for (const k of ord) look[k] = cur[k]; // ordered parts go on at pickup
        S.look = look; S.owned = [...owned]; env.save();
        env.sfx(now ? 'fanfare' : 'cash'); env.toast(ord.length && !now ? `📦 Ordered! Paint and the rest are on now.` : c ? `🎨 Looking sharp! ${money(c)} well spent.` : '🎨 New look on');
        if (S.look.horns && (now || !ord.includes('horns'))) setTimeout(() => env.sfx('horn'), 300);
        close();
      };
      if (ord.length && env.order) return env.order(ord.map(k => ({ k, v: L[k], name: findItem(k, L[k])[2] })), c, finish);
      for (const k of changed()) if (!PAINT[k] && k !== 'finish' && L[k] !== false) owned.add(`${k}=${JSON.stringify(L[k])}`);
      if (c) env.spend(c);
      S.look = { ...L }; S.owned = [...owned]; env.save(); env.sfx(c ? 'cash' : 'tap'); env.toast(c ? `🎨 Looking sharp! ${money(c)} well spent.` : '🎨 New look on'); if (L.horns) setTimeout(() => env.sfx('horn'), 300);
      return close();
    }
  });
  let last = 0, lastView = view;
  function loop(ts) {
    if (!running) return;
    const t = ts / 1000, r = cv.getBoundingClientRect(), d = Math.min(2.5, devicePixelRatio || 1);
    if (r.width) {
      if (cv.width !== Math.round(r.width * d) || cv.height !== Math.round(r.height * d)) { cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d); }
      const target = view === 'in' ? CAMS.in : camOf(CAMS, camTo), k = Math.min(1, (t - last) * 6 || 0.2); last = t;
      if (view !== lastView) { lastView = view; for (let i = 0; i < 3; i++) cam[i] = target[i]; } // inside and outside use different pictures: cut, don't pan
      else for (let i = 0; i < 3; i++) cam[i] += (target[i] - cam[i]) * k;
      cx.setTransform(d, 0, 0, d, 0, 0); cx.clearRect(0, 0, r.width, r.height);
      scene(cx, r.width, r.height, L, cam, { inside: view === 'in', night, t, anim: true });
    }
    requestAnimationFrame(loop);
  }
  render(); requestAnimationFrame(loop);
  return { close };
}

// every Rig Shop item you can buy (the "buy everything" mission): keys as stored in S.owned
export function shopGoal() {
  return ALL.filter(i => i[4] > 0 && i[6] !== 'lock').map(i => ({ key: `${i[0]}=${JSON.stringify(i[1])}`, name: i[2] }));
}
