// Pictures of the monsters' parts, kept ready. Each is drawn once, large (SS times the size it is
// kept at), softened, shrunk with smoothing and stored; the game then only copies it to the
// screen. A picture that isn't ready yet is queued and built a few milliseconds at a time
// (pump), and the nearest one that is ready is used meanwhile, so nothing stalls a frame.
export const PX = 3;          // stored pixels to a world unit (a phone shows about 2.5 screen pixels to a unit)
const SS = 2;                 // drawn this many times larger than it is stored
const KEEP = 900;             // most pictures kept at once

const made = new Map();       // key -> { c, w, h, ax, ay }
const queue = [];             // [key, build] still to make
const queued = new Set();
export const stats = { built: 0, ms: 0, worst: 0 };

function canvas(w, h) { const c = document.createElement('canvas'); c.width = Math.ceil(w); c.height = Math.ceil(h); return c; }
// Draw one: w x h world units with the model's origin at (ax, ay). draw(ctx, cx, cy, scale) paints it large.
// (two work canvases are kept and reused: making a canvas costs more than drawing on one)
let big = null, sm = null;
export function render(w, h, ax, ay, draw, px = PX, soft = 3) {
  const bw = Math.ceil(w * px * SS), bh = Math.ceil(h * px * SS);
  if (!big || big.width < bw || big.height < bh) { big = canvas(Math.max(bw, big ? big.width : 0), Math.max(bh, big ? big.height : 0)); sm = canvas(big.width / 2, big.height / 2); }
  const b = big.getContext('2d'), s = sm.getContext('2d'), sw = Math.ceil(bw / soft), shh = Math.ceil(bh / soft);
  b.globalCompositeOperation = 'source-over'; b.globalAlpha = 1; b.clearRect(0, 0, bw, bh);
  const box = draw(b, ax * px * SS, ay * px * SS, px * SS);
  // soften the flat pieces it is built from into smooth skin: a blurred copy laid over itself, inside its own outline
  s.clearRect(0, 0, sw, shh); s.drawImage(big, 0, 0, bw, bh, 0, 0, sw, shh);
  b.globalCompositeOperation = 'source-atop'; b.globalAlpha = 0.7;
  b.drawImage(sm, 0, 0, sw, shh, 0, 0, bw, bh);
  // keep only the part that was drawn on (draw returns its box), on whole stored pixels
  const u = px * SS, m = 2;
  const x0 = box ? Math.max(0, Math.floor(box[0] / SS) - m) : 0, y0 = box ? Math.max(0, Math.floor(box[1] / SS) - m) : 0;
  const x1 = box ? Math.min(Math.ceil(bw / SS), Math.ceil(box[2] / SS) + m) : Math.ceil(bw / SS), y1 = box ? Math.min(Math.ceil(bh / SS), Math.ceil(box[3] / SS) + m) : Math.ceil(bh / SS);
  const c = canvas(Math.max(1, x1 - x0), Math.max(1, y1 - y0)), x = c.getContext('2d');
  x.imageSmoothingQuality = 'high'; x.drawImage(big, x0 * SS, y0 * SS, c.width * SS, c.height * SS, 0, 0, c.width, c.height);
  return { c, w: c.width / px, h: c.height / px, ax: ax - x0 / px, ay: ay - y0 / px };
}
function build(key, make) {
  const t0 = performance.now(), s = make();
  const ms = performance.now() - t0; stats.built++; stats.ms += ms; stats.worst = Math.max(stats.worst, ms);
  if (made.size >= KEEP) made.delete(made.keys().next().value);
  made.set(key, s);
  return s;
}
// the picture for a key if it's ready; if not, it is queued and `or` (a key that may be ready) is tried
export function sprite(key, make, or) {
  const s = made.get(key);
  if (s) return s;
  const alt = or && made.get(or);
  if (!alt) return build(key, make);                 // nothing to stand in for it: make it now
  ask(key, make);
  return alt;
}
export function ask(key, make) { if (!made.has(key) && !queued.has(key)) { queued.add(key); queue.push([key, make]); } }
// make queued pictures for up to `ms` milliseconds (always at least one)
export function pump(ms) {
  const t0 = performance.now();
  while (queue.length) {
    const [key, make] = queue.shift(); queued.delete(key);
    if (!made.has(key)) build(key, make);
    if (performance.now() - t0 >= ms) break;
  }
}
export const waiting = () => queue.length;
// copy a picture to a canvas with its origin at (x, y), k times its size
export function blit(ctx, s, x, y, k = 1) { ctx.drawImage(s.c, x - s.ax * k, y - s.ay * k, s.w * k, s.h * k); }
