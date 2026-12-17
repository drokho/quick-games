// Truck models and scene backdrops -> game files.
//   art/rig/trucks/<id>-1.png -> public/rig/truck-<id>.png  (magenta paint key, white background keyed out in game)
//   art/scenes/*.png          -> public/scenes/*.jpg        (road cam, parked shots, lookout photos, bunk)
// Usage: node tools/make-scene-art.mjs
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const fs = require('fs'), { PNG } = require('pngjs'), jpeg = require('jpeg-js');
const root = new URL('..', import.meta.url), at = (p) => new URL(p, root);
fs.mkdirSync(at('public/scenes/'), { recursive: true });
const PICK = { cruiser: 'cruiser-1', star: 'star-7', titan: 'titan-1' };
// cab pictures per truck (magenta windows keyed out in game): art/rig/cabs/<id>-<day|night|deluxe-day|deluxe-night>.png -> public/rig/cab-<id>-*.jpg
for (const id of Object.keys(PICK)) for (const v of ['day', 'night', 'deluxe-day', 'deluxe-night']) { const src = at(`art/rig/cabs/${id}-${v}.png`); if (!fs.existsSync(src)) continue; const img = PNG.sync.read(fs.readFileSync(src)); fs.writeFileSync(at(`public/rig/cab-${id}-${v}.jpg`), jpeg.encode({ width: img.width, height: img.height, data: img.data }, 88).data); console.log(`public/rig/cab-${id}-${v}.jpg`); }
for (const [id, f] of Object.entries(PICK)) { fs.copyFileSync(at(`art/rig/trucks/${f}.png`), at(`public/rig/truck-${id}.png`)); console.log(`public/rig/truck-${id}.png`); }
const SCENES = { plains: 'plains', desert: 'desert', mountains: 'mountains', forest: 'forest', city: 'city', truckstop: 'truckstop', dock: 'dock', bunk: 'bunk-2' };
for (const [n, f] of Object.entries(SCENES)) {
  const img = PNG.sync.read(fs.readFileSync(at(`art/scenes/${f}.png`)));
  const j = jpeg.encode({ width: img.width, height: img.height, data: img.data }, 80);
  fs.writeFileSync(at(`public/scenes/${n}.jpg`), j.data); console.log(`public/scenes/${n}.jpg ${img.width}x${img.height} ${(j.data.length / 1024) | 0} KB`);
}
