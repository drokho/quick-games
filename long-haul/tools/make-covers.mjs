// Turns the generated art in art/ into game files:
//   art/cover.png      -> public/thumbnail.jpg (512x512, required by RUN)
//   art/title-tall.png -> public/title-tall.jpg (portrait title screen)
//   art/title-wide.png -> public/title-wide.jpg (landscape title screen)
// Usage: node tools/make-covers.mjs
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const fs = require('fs');
const { PNG } = require('pngjs');
const jpeg = require('jpeg-js');
const root = new URL('..', import.meta.url);

function read(p) {
  const buf = fs.readFileSync(new URL(p, root));
  if (buf[0] === 0xff && buf[1] === 0xd8) { const j = jpeg.decode(buf, { useTArray: true }); return { width: j.width, height: j.height, data: j.data }; }
  return PNG.sync.read(buf);
}
// box-filter resize to w x h after a center crop to that aspect
function resize(img, w, h) {
  const ar = w / h, sar = img.width / img.height;
  let cw = img.width, ch = img.height, cx = 0, cy = 0;
  if (sar > ar) { cw = Math.round(img.height * ar); cx = Math.round((img.width - cw) / 2); } else if (sar < ar) { ch = Math.round(img.width / ar); cy = Math.round((img.height - ch) / 2); }
  const out = Buffer.alloc(w * h * 4), sx = cw / w, sy = ch / h;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const x0 = cx + x * sx, x1 = x0 + sx, y0 = cy + y * sy, y1 = y0 + sy;
    let r = 0, g = 0, b = 0, n = 0;
    for (let yy = Math.floor(y0); yy < Math.ceil(y1); yy++) for (let xx = Math.floor(x0); xx < Math.ceil(x1); xx++) {
      const k = (Math.min(img.height - 1, yy) * img.width + Math.min(img.width - 1, xx)) * 4;
      r += img.data[k]; g += img.data[k + 1]; b += img.data[k + 2]; n++;
    }
    const o = (y * w + x) * 4; out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = 255;
  }
  return { width: w, height: h, data: out };
}
function save(img, p, q = 82) {
  const j = jpeg.encode(img, q); fs.writeFileSync(new URL(p, root), j.data);
  console.log(`${p} ${img.width}x${img.height} ${(j.data.length / 1024).toFixed(0)} KB`);
}
const fit = (img, maxW) => img.width > maxW ? resize(img, maxW, Math.round(img.height * maxW / img.width)) : img;

const cover = read('art/cover.png');
save(resize(cover, 512, 512), 'public/thumbnail.jpg', 88);
save(fit(read('art/title-tall.png'), 1080), 'public/title-tall.jpg');
save(fit(read('art/title-wide.png'), 1920), 'public/title-wide.jpg');
