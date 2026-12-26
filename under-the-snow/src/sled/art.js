// THE SNOWMOBILE, as a picture: modelled once as solid shapes (the monsters' little 3D kit,
// monsters/art/mesh3d.js), with you sitting on it in your own coat and hat, and turned into pictures
// from the game's tilted camera for 32 headings, three leans and three loads. Each is painted large
// once, shrunk with smoothing and kept (the house rule for art drawn in code), so it turns smoothly
// and costs one image copy a frame.
import { K, S, Y, ctx, dpr } from '../core/view.js';
import { clamp } from '../core/util.js';
import { LOOKS } from '../party/figure.js';
import { hash, lit, loft, moved, paint } from '../monsters/art/mesh3d.js';

export const HEADINGS = 32;
const SIZE = 0.92;                   // model units to world units
const BOX = 74, FOOT = 45;           // a picture's side in world units, and how far down it the ground point is
const OVER = 3;                      // painted this many times larger, then shrunk
const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const unit = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// a limb: a round tube through a row of points [x, y, z, radius]
function tube(pts, m, n = 8) {
  const rings = pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], d = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
    const u = unit(cross(d, Math.abs(d[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), v = cross(d, u);
    return Array.from({ length: n }, (_, k) => { const t = k / n * Math.PI * 2, c = Math.cos(t) * p[3], s = Math.sin(t) * p[3]; return [p[0] + u[0] * c + v[0] * s, p[1] + u[1] * c + v[1] * s, p[2] + u[2] * c + v[2] * s]; });
  });
  return loft(rings, () => m, { capStart: m, capEnd: m });
}
// a body made of slices along x: [x, half width, bottom, top], each a rounded box; `mat(i, j)` names the material
function hull(sl, mat, n = 14, sq = 0.55) {
  const p = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e);
  const rings = sl.map(([x, w, z0, z1]) => Array.from({ length: n }, (_, k) => { const t = (k + 0.5) / n * Math.PI * 2; return [x, w * p(Math.cos(t), sq), (z0 + z1) / 2 + (z1 - z0) / 2 * p(Math.sin(t), sq)]; }));
  return loft(rings, mat, { capStart: mat(0, 0), capEnd: mat(sl.length - 2, 0) });
}
function ball(c, r, m, z0 = -1, n = 10, h = 7) {
  const rings = [];
  for (let i = 0; i <= h; i++) { const s = z0 + (0.995 - z0) * i / h, rr = Math.sqrt(Math.max(0.01, 1 - s * s)) * r; rings.push(Array.from({ length: n }, (_, k) => { const t = k / n * Math.PI * 2; return [c[0] + Math.cos(t) * rr, c[1] + Math.sin(t) * rr, c[2] + s * r]; })); }
  return loft(rings, () => m, { capStart: m, capEnd: m });
}
const roll = (k, z = 0) => { const c = Math.cos(k), s = Math.sin(k); return q => [q[0], q[1] * c - (q[2] - z) * s, z + q[1] * s + (q[2] - z) * c]; };

const parts = {};
function machine() {
  if (parts.machine) return parts.machine;
  const f = [];
  // the track under the back half, round at both ends, with cleats
  f.push(...hull([[-23, 4, 2.4, 4.6], [-21.5, 5.2, 0.5, 6.6], [-16, 5.2, 0, 7], [-9, 5.2, 0, 7], [-2, 5.2, 0, 7], [3, 5.2, 0.8, 6.4], [4.6, 4, 2.4, 4.6]], (i, j) => (i % 2 ? 'track' : 'track2'), 12, 0.4));
  // the tunnel over it and the running boards
  f.push(...hull([[-22, 5.6, 6.4, 8.8], [-12, 5.8, 6.4, 9.4], [-3, 6, 6.2, 10]], () => 'dark', 12, 0.4));
  for (const s of [-1, 1]) f.push(...hull([[-14, 2, 4.6, 5.8], [-4, 2, 4.6, 5.8], [3, 1.8, 5, 6.2]], () => 'dark', 8, 0.4).map(q => ({ ...q, v: q.v.map(p => [p[0], p[1] + s * 7, p[2]]), c0: [q.c0[0], q.c0[1] + s * 7, q.c0[2]] })));
  // skis: long, thin, turned up at the tips, on struts
  for (const s of [-1, 1]) {
    f.push(...tube([[4, s * 8.4, 0.8, 0.9], [10, s * 8.4, 0.6, 1.25], [18, s * 8.4, 0.7, 1.25], [23, s * 8.2, 2.2, 1.1], [25, s * 8, 4.4, 0.7]], 'ski', 6));
    f.push(...tube([[13, s * 8.2, 1.4, 0.9], [11, s * 5, 7, 1]], 'steel', 6));
  }
  // the body: a wedge of a nose rising to the dash, a stripe along it
  f.push(...hull([[-5, 5, 7, 11.6], [0, 7.2, 5.4, 14.4], [5, 8, 4.4, 14.8], [10, 7.8, 4, 13.2], [15, 6.6, 4, 10.6], [19, 4.8, 4.6, 8.4], [21.4, 2.6, 5.4, 7]], (i, j) => (i >= 1 && (j === 0 || j === 6 || j === 13 || j === 7) ? 'stripe' : 'body'), 14, 0.62));
  // the seat
  f.push(...hull([[-21, 3.2, 8.6, 11], [-17, 4, 8.6, 12.6], [-8, 4, 9, 12.4], [-2, 3.4, 9.6, 12.8]], () => 'seat', 10, 0.5));
  // a low windscreen, the lamp, the handlebars
  f.push(...hull([[2.4, 6, 14, 18.6], [3.6, 6.2, 14, 18], [6.2, 5.4, 13.4, 15.4]], () => 'glass', 10, 0.5));
  f.push(...tube([[17.6, 0, 8.6, 2.3], [20.4, 0, 7.4, 2.1]], 'lamp', 8));
  f.push(...tube([[-0.6, -6.4, 16.6, 0.8], [0.4, -2, 17, 0.7], [0.4, 2, 17, 0.7], [-0.6, 6.4, 16.6, 0.8]], 'dark', 6));
  return parts.machine = f;
}
// what is strapped on behind the seat: a crate, then a second with a tarp
function cargo(n) {
  const box = (x0, x1, w, z0, z1, m) => hull([[x0, w, z0, z1], [(x0 + x1) / 2, w, z0, z1], [x1, w, z0, z1]], () => m, 8, 0.28);
  const f = box(-24, -17, 5, 9, 14.6, 'crate');
  if (n > 1) f.push(...box(-23.4, -17.4, 4.4, 14.8, 18.6, 'tarp'));
  return f;
}
function rider() {
  if (parts.rider) return parts.rider;
  const f = [];
  for (const s of [-1, 1]) {
    f.push(...tube([[-9, s * 2.6, 14, 2.6], [-1.6, s * 5.6, 14.2, 2.2], [-2.6, s * 7, 6.6, 1.7]], 'legs', 8));       // thigh, knee, shin
    f.push(...tube([[-3.4, s * 7.1, 6.4, 1.8], [0.8, s * 7.2, 6.2, 1.5]], 'boots', 7));
    f.push(...tube([[-5, s * 4, 25, 2.3], [-3.2, s * 6.6, 20.4, 2], [0, s * 6, 17.4, 1.7]], 'coat', 8));             // arm
    f.push(...ball([0.4, s * 6, 17.2], 1.9, 'gloves', -1, 7, 4));
  }
  f.push(...tube([[-9.4, 0, 13, 4.4], [-8.4, 0, 17.5, 4.7], [-6.4, 0, 23, 4.9], [-5.2, 0, 26.6, 3.2]], 'coat', 12));   // leaning into it
  f.push(...tube([[-13.6, 0, 16.4, 2.6], [-12.4, 0, 20, 3.3], [-10.8, 0, 24.4, 2.4]], 'pack', 9));
  f.push(...tube([[-5.4, 0, 26.2, 3.2], [-4.6, 0, 28.4, 3]], 'scarf', 9));
  f.push(...ball([-3.6, 0, 31], 3.5, 'skin', -0.95, 11, 7));
  f.push(...ball([-4, 0, 31.7], 3.95, 'hat', 0, 11, 5));
  f.push(...ball([-4.4, 0, 36], 1.3, 'bob', -0.9, 7, 4));
  return parts.rider = f;
}
const Lk = () => LOOKS.player;
let COL = null;
function colours() {
  const L = Lk();
  return COL = COL || { track: [30, 33, 38], track2: [54, 59, 66], dark: [40, 44, 52], ski: [198, 206, 216], steel: [120, 130, 142], body: [214, 92, 28], stripe: [236, 232, 222], seat: [26, 28, 33], glass: [150, 188, 214], lamp: [255, 246, 214],
    crate: [132, 98, 62], tarp: [82, 92, 66], legs: hex(L.trousers), boots: hex(L.boots), coat: hex(L.coat).map(v => v + 16), gloves: hex(L.gloves).map(v => v + 20), pack: hex(L.packCol || '#6b4a2c'), scarf: hex(L.scarf), skin: hex(L.skin), hat: hex(L.hat[1]), bob: [244, 246, 248] };
}
const shade = (f, light, up) => {
  const c = colours()[f.m] || [200, 0, 200];
  if (f.m === 'lamp') return c;
  // a little snow lying where a flat top faces the sky, so it belongs in the weather
  const grain = 0.94 + 0.12 * hash(Math.round(f.c0[0] * 3), Math.round(f.c0[1] * 3 + f.c0[2] * 7), 3);
  const k = (0.5 + 0.78 * light + 0.14 * Math.max(0, up)) * grain, o = lit(c, k), s = 12 * Math.max(0, up);
  return [o[0] + s * 0.6, o[1] + s * 0.8, o[2] + s];
};

const pics = new Map();
export const sledStats = { made: 0, ms: 0, worst: 0 };
const pxNow = () => Math.max(0.4, Math.round(S * dpr * 8) / 8);
function make(h, lean, load, on, px) {
  const t0 = performance.now(), side = Math.ceil(BOX * px), big = document.createElement('canvas'); big.width = big.height = side * OVER;
  const x = big.getContext('2d'), k = px * OVER * SIZE, tilt = lean * 0.17;
  const faces = [...machine(), ...(load ? cargo(load) : [])].map(q => q), list = lean ? moved(faces, roll(tilt)) : faces;
  if (on) list.push(...(lean ? moved(rider(), roll(tilt * 1.7, 4)) : rider()));
  paint(x, list, { yaw: h / HEADINGS * Math.PI * 2 }, BOX / 2 * px * OVER, FOOT * px * OVER, k, shade);
  const c = document.createElement('canvas'); c.width = c.height = side;
  const g = c.getContext('2d'); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(big, 0, 0, side, side);
  const ms = performance.now() - t0; sledStats.made++; sledStats.ms += ms; sledStats.worst = Math.max(sledStats.worst, ms);
  return { c, px };
}
const keyOf = (h, lean, load, on) => h + '|' + lean + '|' + load + '|' + (on ? 1 : 0);
function pic(h, lean, load, on) {
  const id = keyOf(h, lean, load, on), px = pxNow(); let p = pics.get(id);
  if (!p || Math.abs(p.px - px) > 0.26) { p = make(h, lean, load, on, px); pics.set(id, p); }
  return p;
}
// gets the common ones ready a few at a time, so the first turn doesn't stop to paint (call while a card or the briefing is up)
export function prewarmSled() {
  const want = []; for (let h = 0; h < HEADINGS; h++) for (const l of [0, -1, 1]) want.push([h, l, 0, true]);
  for (let h = 0; h < HEADINGS; h++) want.push([h, 0, 0, false]);
  const step = () => { const t = performance.now(); while (want.length && performance.now() - t < 6) pic(...want.shift()); if (want.length) setTimeout(step, 20); };
  setTimeout(step, 30);
}
export const headingOf = a => ((Math.round(a / (Math.PI * 2) * HEADINGS) % HEADINGS) + HEADINGS) % HEADINGS;
// The machine with its ground point at (x, y): a = heading, lean -1..1, load 0..2, on = you are on it.
export function drawSledAt(x, y, a, { lean = 0, load = 0, on = false, lift = 0, sc = 1 } = {}) {
  const p = pic(headingOf(a), lean > 0.4 ? 1 : lean < -0.4 ? -1 : 0, clamp(load, 0, 2), on), w = BOX * sc;
  ctx.drawImage(p.c, x - w / 2, Y(y) - lift - FOOT * sc, w, w);
}
// its shadow, flat on the snow (the squashed ground pass)
export function drawSledShadow(x, y, a) {
  ctx.save(); ctx.translate(x + 4, y + 4); ctx.rotate(a); ctx.fillStyle = 'rgba(30,44,70,.34)';
  ctx.beginPath(); ctx.ellipse(0, 0, 23, 10.5, 0, 0, 7); ctx.fill(); ctx.restore();
}
// where its lamp is, on the screen (for the glow drawn over the dark)
export const lampAt = (x, y, a) => ({ x: x + Math.cos(a) * 19 * SIZE, y: (y + Math.sin(a) * 19 * SIZE) * K - 7 * SIZE });
