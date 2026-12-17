// Turns the generated Rig Shop art in art/rig/ into game files in public/rig/:
//   truck-side-2.png -> truck.png    (side view, magenta paint = the recolor key, white background keyed out in game)
//   trailer-side.png -> trailer.png  (same style, magenta side panel = paint or trailer art)
//   garage.png       -> garage.jpg   (paint-shop backdrop)
//   cab.png          -> cab.jpg      (inside the cab)
//   mural-sunset.png -> mural-sunset.jpg (just the painted panel of the generated trailer)
// Usage: node tools/make-rig-art.mjs
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const fs = require('fs');
const { PNG } = require('pngjs');
const jpeg = require('jpeg-js');
const root = new URL('..', import.meta.url);
const read = (p) => PNG.sync.read(fs.readFileSync(new URL(p, root)));
fs.mkdirSync(new URL('public/rig/', root), { recursive: true });

// box-filter resize of a crop (sx, sy, sw, sh) to w x h
function resize(img, w, h, sx = 0, sy = 0, sw = img.width, sh = img.height) {
  const out = Buffer.alloc(w * h * 4), kx = sw / w, ky = sh / h;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const x0 = sx + x * kx, x1 = x0 + kx, y0 = sy + y * ky, y1 = y0 + ky; let r = 0, g = 0, b = 0, a = 0, n = 0;
    for (let yy = Math.floor(y0); yy < Math.ceil(y1); yy++) for (let xx = Math.floor(x0); xx < Math.ceil(x1); xx++) {
      const k = (Math.min(img.height - 1, yy) * img.width + Math.min(img.width - 1, xx)) * 4;
      r += img.data[k]; g += img.data[k + 1]; b += img.data[k + 2]; a += img.data[k + 3]; n++;
    }
    const o = (y * w + x) * 4; out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = a / n;
  }
  return { width: w, height: h, data: out };
}
function png(img, p) { const o = new PNG({ width: img.width, height: img.height }); img.data.copy ? img.data.copy(o.data) : o.data.set(img.data); const b = PNG.sync.write(o); fs.writeFileSync(new URL(p, root), b); console.log(`${p} ${img.width}x${img.height} ${(b.length / 1024).toFixed(0)} KB`); }
function jpg(img, p, q = 84) { const j = jpeg.encode(img, q); fs.writeFileSync(new URL(p, root), j.data); console.log(`${p} ${img.width}x${img.height} ${(j.data.length / 1024).toFixed(0)} KB`); }

// truck and trailer keep full size (the game keys and recolors them); PNG so the key colors stay clean
png(read('art/rig/truck-side-2.png'), 'public/rig/truck.png');
png(read('art/rig/trailer-side.png'), 'public/rig/trailer.png');
const g = read('art/rig/garage.png'); jpg(resize(g, 1584, Math.round(g.height * 1584 / g.width)), 'public/rig/garage.jpg', 80);
const c = read('art/rig/cab.png'); jpg(c, 'public/rig/cab.jpg', 82);
const m = read('art/rig/mural-sunset.png'), k = m.width / 1584; jpg(resize(m, 1300, 390, 58 * k, 42 * k, 1478 * k, 444 * k), 'public/rig/mural-sunset.jpg', 84);

// ---- second art pass (art/rig/new/): night lot, cab pictures with magenta windows (keyed in game), windshield views,
// trailer murals, and add-on parts (transparent PNGs, trimmed to what's drawn)
const N = (f) => read('art/rig/new/' + f);
const ln = N('lot-night.png'); jpg(resize(ln, 1584, Math.round(ln.height * 1584 / ln.width)), 'public/rig/garage-night.jpg', 80);
for (const f of ['cab-day', 'cab-night', 'cab-deluxe-day', 'cab-deluxe-night']) jpg(N(f + '.png'), `public/rig/${f}.jpg`, 88);
for (const f of ['view-day', 'view-night']) jpg(resize(N(f + '.png'), 1032, 576), `public/rig/${f}.jpg`, 80);
for (const f of ['skyline', 'desert', 'ocean', 'skulls']) { const m2 = N(`mural-${f}.png`), h = Math.round(m2.width * 390 / 1300); jpg(resize(m2, 1300, 390, 0, (m2.height - h) / 2, m2.width, h), `public/rig/mural-${f}.jpg`, 84); }
fs.mkdirSync(new URL('public/rig/parts/', root), { recursive: true });
function trim(img) {
  let x0 = img.width, y0 = img.height, x1 = -1, y1 = -1;
  for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) if (img.data[(y * img.width + x) * 4 + 3] > 12) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return [x0, y0, x1 - x0 + 1, y1 - y0 + 1];
}
const PART_MAX = { seat: 460, stack: 520, toy: 220, charm: 220, fridge: 260, visor: 300, 'roof': 300, horns: 300 };
for (const f of fs.readdirSync(new URL('art/rig/new/', root)).filter(f => /^(stack|seat|toy|charm|fridge|visor|roof|horns)/.test(f) && f.endsWith('.png'))) {
  const im = N(f), [x, y, w, h] = trim(im), mx = PART_MAX[f.split(/[-.]/)[0]] || 300, k = Math.min(1, mx / Math.max(w, h));
  png(resize(im, Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)), x, y, w, h), 'public/rig/parts/' + f);
}
