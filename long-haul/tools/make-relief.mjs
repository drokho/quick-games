// Builds public/relief.jpg: a shaded-relief, height-tinted map of the US in the game's world coordinates
// (same Albers projection as src/map.ts), from Terrarium elevation tiles (AWS Terrain Tiles, zoom 6).
// Usage: node tools/make-relief.mjs <folder with 6_<x>_<y>.png tiles>
// Tiles: https://s3.amazonaws.com/elevation-tiles-prod/terrarium/6/{x}/{y}.png for x 9..20, y 21..27.
import { createRequire } from 'module';
import { geoAlbers } from 'd3-geo';
import { feature } from 'topojson-client';
const require = createRequire(import.meta.url);
const fs = require('fs'), path = require('path');
const { PNG } = require('pngjs');
const jpeg = require('jpeg-js');
const topo = require('us-atlas/states-10m.json');

const SKIP = new Set(['02', '15', '60', '66', '69', '72', '78']);
const all = feature(topo, topo.objects.states);
const lower48 = { type: 'FeatureCollection', features: all.features.filter(f => !SKIP.has(f.id)) };
const WORLD = { w: 1000, h: 620 };
const proj = geoAlbers().fitExtent([[10, 10], [WORLD.w - 10, WORLD.h - 10]], lower48);

const dir = process.argv[2];
const Z = 6, X0 = 9, X1 = 20, Y0 = 21, Y1 = 27, T = 256;
const MW = (X1 - X0 + 1) * T, MH = (Y1 - Y0 + 1) * T;
const elev = new Float32Array(MW * MH);
for (let x = X0; x <= X1; x++) for (let y = Y0; y <= Y1; y++) {
  const f = path.join(dir, `${Z}_${x}_${y}.png`);
  if (!fs.existsSync(f)) continue;
  const png = PNG.sync.read(fs.readFileSync(f));
  for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) {
    const k = (j * T + i) * 4, d = png.data;
    elev[((y - Y0) * T + j) * MW + (x - X0) * T + i] = d[k] * 256 + d[k + 1] + d[k + 2] / 256 - 32768;
  }
}
const N = T * 2 ** Z;
function sample(lon, lat) {
  const s = Math.sin(lat * Math.PI / 180);
  const px = (lon + 180) / 360 * N - X0 * T, py = (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * N - Y0 * T;
  if (px < 0 || py < 0 || px >= MW - 1 || py >= MH - 1) return 0;
  const x = Math.floor(px), y = Math.floor(py), fx = px - x, fy = py - y, i = y * MW + x;
  return (elev[i] * (1 - fx) + elev[i + 1] * fx) * (1 - fy) + (elev[i + MW] * (1 - fx) + elev[i + MW + 1] * fx) * fy;
}

const SC = 3, W = WORLD.w * SC, H = WORLD.h * SC;
const E = new Float32Array(W * H);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const ll = proj.invert([(x + 0.5) / SC, (y + 0.5) / SC]);
  E[y * W + x] = ll ? sample(ll[0], ll[1]) : 0;
}
// meters per output pixel, measured near the middle of the map
const a = proj.invert([500, 310]), b = proj.invert([501, 310]);
const mPerUnit = 6371000 * Math.acos(Math.sin(a[1] * Math.PI / 180) * Math.sin(b[1] * Math.PI / 180) + Math.cos(a[1] * Math.PI / 180) * Math.cos(b[1] * Math.PI / 180) * Math.cos((b[0] - a[0]) * Math.PI / 180));
const px = mPerUnit / SC, EXAG = 6;

// height colors (m): soft greens in the lowlands, tans on the plains, browns in the mountains, pale peaks
const STOPS = [[-50, [150, 196, 140]], [150, [158, 200, 140]], [500, [190, 212, 150]], [1000, [226, 222, 170]], [1600, [226, 200, 150]],
  [2200, [200, 168, 128]], [2900, [180, 150, 125]], [3600, [222, 214, 204]], [4300, [246, 244, 240]]];
function tint(e) {
  if (e <= STOPS[0][0]) return STOPS[0][1];
  for (let i = 1; i < STOPS.length; i++) if (e < STOPS[i][0]) {
    const [e0, c0] = STOPS[i - 1], [e1, c1] = STOPS[i], t = (e - e0) / (e1 - e0);
    return [0, 1, 2].map(k => c0[k] + (c1[k] - c0[k]) * t);
  }
  return STOPS[STOPS.length - 1][1];
}
const az = 315 * Math.PI / 180, alt = 45 * Math.PI / 180;
const out = Buffer.alloc(W * H * 4);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const i = y * W + x, e = E[i];
  const l = E[y * W + Math.max(0, x - 1)], r = E[y * W + Math.min(W - 1, x + 1)];
  const u = E[Math.max(0, y - 1) * W + x], d = E[Math.min(H - 1, y + 1) * W + x];
  const dzdx = (r - l) / (2 * px) * EXAG, dzdy = (d - u) / (2 * px) * EXAG;
  const slope = Math.atan(Math.hypot(dzdx, dzdy)), aspect = Math.atan2(dzdy, -dzdx);
  const hs = Math.max(0, Math.cos(Math.PI / 2 - alt) * Math.cos(slope) + Math.sin(Math.PI / 2 - alt) * Math.sin(slope) * Math.cos(az - Math.PI / 2 - aspect));
  const flat = Math.cos(Math.PI / 2 - alt);
  const k = 1 + 0.7 * (hs - flat); // 1 on flat ground, darker on shadow sides, lighter facing the light
  const c = tint(e);
  for (let j = 0; j < 3; j++) out[i * 4 + j] = Math.max(0, Math.min(255, Math.round((c[j] * k) * 0.88 + 255 * 0.12)));
  out[i * 4 + 3] = 255;
}
const jpg = jpeg.encode({ data: out, width: W, height: H }, 84);
fs.writeFileSync(new URL('../public/relief.jpg', import.meta.url), jpg.data);
console.log(`relief.jpg ${W}x${H}, ${(jpg.data.length / 1024).toFixed(0)} KB, ${px.toFixed(0)} m/px`);
