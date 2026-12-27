// CHEAP WAYS TO DRAW THINGS THAT ARE BIG ON THE SCREEN (the raid's scene and the giant's leap lagged badly on the owner's
// phone, 27 Dec 2026; see "What the raid costs to draw" in CLAUDE.md).
//   puffs   a cloud is dozens of large soft discs lying over each other, each filling a big piece of the screen. They are drawn
//           together on a small canvas, a quarter of the screen's size each way (a sixteenth of the filling), and that is laid
//           over the screen once. They have no edges to lose.
//   trims   the piece of a picture, slice by slice, that has anything on it, so a slice is not drawn with its empty space.
import { ctx, cv } from './view.js';

const DOWN = 4, layers = [null, null, null]; let turn = 0, x = null, box = null, m = null, disc = null;
function makeDisc() {
  disc = document.createElement('canvas'); disc.width = disc.height = 64;
  const g = disc.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(237,245,252,.95)'); gr.addColorStop(0.5, 'rgba(223,235,248,.54)'); gr.addColorStop(1, 'rgba(222,234,248,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
}
export function warmPuffs() { if (!disc) makeDisc(); }
// puffsOpen(); puff(...) as many as there are; puffsClose() lays them over what is on the screen, in the space ctx is in now
export function puffsOpen() {
  if (!disc) makeDisc();
  turn = (turn + 1) % layers.length;                 // (a canvas just copied to the screen is not drawn on again straight away: that makes the browser copy it first)
  const w = Math.ceil(cv.width / DOWN), h = Math.ceil(cv.height / DOWN), c = layers[turn] || (layers[turn] = document.createElement('canvas'));
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; c.dirty = null; }
  x = c.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1;
  if (c.dirty) x.clearRect(...c.dirty); c.dirty = null;
  m = ctx.getTransform(); x.setTransform(m.a / DOWN, m.b / DOWN, m.c / DOWN, m.d / DOWN, m.e / DOWN, m.f / DOWN); box = [1e9, 1e9, -1e9, -1e9];
}
// one of them, middle (px, py), w by h, a how thick
export function puff(px, py, w, h, a) {
  if (a <= 0.01) return;
  x.globalAlpha = Math.min(1, a); x.drawImage(disc, px - w / 2, py - h / 2, w, h);
  const X = m.a * px + m.c * py + m.e, y = m.b * px + m.d * py + m.f, rx = Math.abs(m.a) * w / 2 + Math.abs(m.c) * h / 2, ry = Math.abs(m.b) * w / 2 + Math.abs(m.d) * h / 2;
  if (X - rx < box[0]) box[0] = X - rx; if (y - ry < box[1]) box[1] = y - ry; if (X + rx > box[2]) box[2] = X + rx; if (y + ry > box[3]) box[3] = y + ry;
}
export function puffsClose() {
  const c = layers[turn], x0 = Math.max(0, Math.floor(box[0] / DOWN) - 1), y0 = Math.max(0, Math.floor(box[1] / DOWN) - 1), x1 = Math.min(c.width, Math.ceil(box[2] / DOWN) + 1), y1 = Math.min(c.height, Math.ceil(box[3] / DOWN) + 1);
  if (x1 <= x0 || y1 <= y0) return;
  c.dirty = [x0, y0, x1 - x0, y1 - y0];
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.drawImage(c, x0, y0, x1 - x0, y1 - y0, x0 * DOWN, y0 * DOWN, (x1 - x0) * DOWN, (y1 - y0) * DOWN); ctx.restore();
}
// For each of `n` upright slices of a picture: [top, bottom] of what is on it, in its own pixels
export function trims(pic, n) {
  const w = n, h = Math.ceil(pic.height / 4), c = document.createElement('canvas'); c.width = w * 2; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(pic, 0, 0, w * 2, h);
  const d = g.getImageData(0, 0, w * 2, h).data, out = [];
  for (let i = 0; i < n; i++) { let a = h, b = 0; for (let y = 0; y < h; y++) for (let k = Math.max(0, i * 2 - 1); k <= Math.min(w * 2 - 1, i * 2 + 2); k++) if (d[(y * w * 2 + k) * 4 + 3] > 0) { if (y < a) a = y; if (y > b) b = y; } out.push(b < a ? [0, 0] : [Math.max(0, (a - 1) * 4), Math.min(pic.height, (b + 2) * 4)]); }
  return out;
}
// work through `jobs` (functions) a little at a time, letting the page breathe between; resolves when done, or when `most` ms have gone by
export function inTurn(jobs, most, slice = 24) {
  return new Promise(done => { const t0 = performance.now(), go = () => { const t = performance.now(); while (jobs.length && performance.now() - t < slice) { try { jobs.shift()(); } catch (e) { console.warn('[under-the-snow] made ahead', e); } } if (!jobs.length || performance.now() - t0 > most) done(); else setTimeout(go, 0); }; go(); });
}
