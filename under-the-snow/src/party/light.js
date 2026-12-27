// PEOPLE IN THE LIGHT OF THE PLACE THEY STAND IN: the camp screen, the base and the raid's scene. party/figure.js paints
// everybody once in flat even daylight colours, which is right for a small figure in a flashlight but looked cut out and
// stuck on beside the photographed buildings (the owner, 27 Dec 2026: "make the people match the environment better").
// Here a finished picture is dimmed to the night round it, lit by the nearest light from the side that light is on, given a
// rim of that light, a little snow on the shoulders and hat, and stood IN the snow instead of on it. The results are kept.
//   A light: { am: [r, g, b] what is left of their colours in the dark (0..1), col: [r, g, b] the light (1 = full, more is
//   allowed), k: 0..1 how strongly it reaches them, gx, gy: which way it is from them on the ground (a unit vector; gy > 0
//   is nearer the camera, so their front is lit; gy < 0 is behind them, so they are a dark shape with a bright edge) }
import { G } from '../core/state.js';
const WAYS = 8, STEPS = 3, KEEP = 12e6;      // directions and strengths told apart (half as many for someone moving: a walk is a dozen pictures each way); bytes in each of the two halves of the store
let now = new Map(), before = new Map(), bytes = 0, nextId = 1, tmp = null, edge = null;
const ids = new WeakMap();
const canvasOf = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const clean = (c, w, h) => { if (c.width < w || c.height < h) { c.width = Math.max(c.width, w); c.height = Math.max(c.height, h); } const g = c.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, c.width, c.height); return g; };
const rgb = (c, f = 1) => `rgb(${c.map(v => Math.round(Math.min(1, Math.max(0, v * f)) * 255)).join(',')})`;
export const lightStats = { made: 0, ms: 0, worst: 0, kept: () => now.size + before.size, bytes: () => bytes };
if (typeof window !== 'undefined') window.__light = lightStats;

// pic: { cv, ox, oy, px } from party/figure.js. Returns the same kind of thing, the same size.
// (who: a crowd running through changing light wants many new ones at once. Past A_FRAME of them in one drawn frame, someone is
// shown their own last picture a step longer, as party/figure.js does with their walk)
const A_FRAME = 1, last = new Map(); let frameAt = -1, frameN = 0;
export function litPicture(pic, L, moving, who) {
  const every = moving ? 2 : 1, full = moving ? 0.75 * STEPS : STEPS, k0 = Math.max(0, Math.min(1, L.k)), kq = moving ? (k0 > 0.25 ? full : 0) : Math.round(k0 * STEPS);
  const way = kq ? ((Math.round(Math.atan2(L.gy, L.gx) / (Math.PI * 2) * WAYS / every) * every) + WAYS) % WAYS : 0;
  let id = ids.get(pic); if (!id) ids.set(pic, id = nextId++);
  const key = id + '|' + kq + '|' + way + '|' + rgb(L.am) + (kq ? rgb(L.col, 0.5) : '');
  let out = now.get(key); if (out) { if (who) last.set(who, out); return out; }
  out = before.get(key);
  if (!out && who) { if (frameAt !== G.t) { frameAt = G.t; frameN = 0; } if (++frameN > A_FRAME) { const old = last.get(who); if (old && old.px === pic.px) return old; } }
  if (!out) { const t0 = performance.now(); out = make(pic, L, kq / STEPS, way / WAYS * Math.PI * 2); const ms = performance.now() - t0; lightStats.made++; lightStats.ms += ms; if (ms > lightStats.worst) lightStats.worst = ms; }
  if (who) last.set(who, out);
  now.set(key, out); bytes += out.cv.width * out.cv.height * 4;
  if (bytes > KEEP) { before = now; now = new Map(); bytes = 0; }
  return out;
}
function make(pic, L, k, a) {
  const { ox, oy, px } = pic, w = pic.cv.width, h = pic.cv.height, gx = Math.cos(a), gy = Math.sin(a);
  tmp = tmp || canvasOf(w, h); edge = edge || canvasOf(w, h);
  // the figure, its colours quieter, with snow lying on what faces up
  const base = canvasOf(w, h), b = base.getContext('2d');
  b.drawImage(pic.cv, 0, 0);
  b.globalCompositeOperation = 'saturation'; b.fillStyle = 'rgba(128,128,128,.34)'; b.fillRect(0, 0, w, h);
  b.globalCompositeOperation = 'source-atop';
  { const e = clean(edge, w, h), t = Math.max(1, px * 0.62); e.drawImage(pic.cv, 0, 0); e.globalCompositeOperation = 'source-in'; const g = e.createLinearGradient(0, oy - 36 * px, 0, oy - 12 * px); g.addColorStop(0, 'rgba(226,234,246,.8)'); g.addColorStop(0.55, 'rgba(226,234,246,.55)'); g.addColorStop(1, 'rgba(226,234,246,0)'); e.fillStyle = g; e.fillRect(0, 0, w, h);
    e.globalCompositeOperation = 'destination-out'; e.drawImage(pic.cv, 0, t); b.drawImage(edge, 0, 0, w, h, 0, 0, w, h); }
  // ...and caked on the boots
  { const g = b.createLinearGradient(0, oy - 5 * px, 0, oy + px); g.addColorStop(0, 'rgba(214,224,240,0)'); g.addColorStop(1, 'rgba(214,224,240,.42)'); b.fillStyle = g; b.fillRect(0, oy - 5 * px, w, 7 * px); }
  // what the night leaves of it, and on top of that what the light gives back: colour times light, side by side
  const out = canvasOf(w, h), o = out.getContext('2d');
  o.drawImage(base, 0, 0); o.globalCompositeOperation = 'multiply'; o.fillStyle = rgb(L.am); o.fillRect(0, 0, w, h);
  if (k > 0) {
    const t = clean(tmp, w, h), half = 6.5 * px, g = t.createLinearGradient(ox - half, 0, ox + half, 0);
    for (let i = 0; i <= 6; i++) { const u = i / 3 - 1; g.addColorStop(i / 6, rgb(L.col, k * Math.max(0, 0.2 + 0.52 * gy + 0.62 * gx * u + 0.12 * Math.abs(gx)))); }
    t.drawImage(base, 0, 0); t.globalCompositeOperation = 'multiply'; t.fillStyle = g; t.fillRect(0, 0, w, h); t.globalCompositeOperation = 'destination-in'; t.drawImage(pic.cv, 0, 0);
    o.globalCompositeOperation = 'lighter'; o.drawImage(tmp, 0, 0, w, h, 0, 0, w, h);
    // the rim: the figure less itself moved away from the light, strongest when the light is beside or behind them
    const e = clean(edge, w, h), r = Math.max(1, px * 0.55); e.drawImage(pic.cv, 0, 0); e.globalCompositeOperation = 'source-in'; e.fillStyle = rgb(L.col, 0.85); e.fillRect(0, 0, w, h);
    e.globalCompositeOperation = 'destination-out'; e.drawImage(pic.cv, -gx * r, -(gy < 0 ? gy : gy * 0.3) * r);
    o.globalAlpha = k * (0.6 - 0.35 * gy); o.drawImage(edge, 0, 0, w, h, 0, 0, w, h); o.globalAlpha = 1;
  }
  o.globalCompositeOperation = 'destination-in'; o.drawImage(pic.cv, 0, 0);
  // stood in the snow: the soles are under it, along a broken edge
  o.globalCompositeOperation = 'destination-out'; o.fillStyle = '#000';
  o.beginPath(); o.moveTo(0, h); for (let i = 0; i <= 13; i++) o.lineTo(w * i / 13, oy - px * (0.1 + 0.55 * Math.abs(Math.sin(i * 2.3)))); o.lineTo(w, h); o.closePath(); o.fill();
  { const g = o.createLinearGradient(0, oy - 1.3 * px, 0, oy); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.6)'); o.fillStyle = g; o.fillRect(0, oy - 1.3 * px, w, 2 * px); }
  return { cv: out, ox, oy, px };
}

// Their shadow on the snow, on a canvas where a ground circle is `K` as tall as it is wide: long and soft, thrown away from
// the light, with the hollow their boots stand in. `s` is the size of a person in the canvas's units (1 = as in a level).
export function litShadow(x, px, py, L, K, s = 1) {
  x.save(); x.translate(px, py); x.scale(s, s * K);
  if (L.k > 0.08) {
    const a = Math.atan2(-L.gy, -L.gx), ln = 32, al = 0.42 * Math.min(1, L.k * 1.3);
    x.save(); x.rotate(a); const g = x.createLinearGradient(0, 0, ln, 0); g.addColorStop(0, `rgba(12,17,32,${al})`); g.addColorStop(0.45, `rgba(12,17,32,${al * 0.55})`); g.addColorStop(1, 'rgba(12,17,32,0)');
    x.fillStyle = g; x.beginPath(); x.moveTo(-1, -3.4); x.bezierCurveTo(8, -5.2, 18, -6.4, ln - 8, -4.2); x.quadraticCurveTo(ln + 3, 0, ln - 8, 4.2); x.bezierCurveTo(18, 6.4, 8, 5.2, -1, 3.4); x.closePath(); x.fill(); x.restore();
  }
  const g = x.createRadialGradient(0, 0, 1, 0, 0, 9); g.addColorStop(0, 'rgba(12,18,34,.62)'); g.addColorStop(0.5, 'rgba(14,20,38,.36)'); g.addColorStop(1, 'rgba(16,24,44,0)');
  x.fillStyle = g; x.beginPath(); x.arc(0, 0, 9, 0, 7); x.fill();
  x.restore();
}
