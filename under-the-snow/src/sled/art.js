// THE SNOWMOBILE, as a picture: modelled once as solid shapes (the monsters' little 3D kit,
// monsters/art/mesh3d.js), with you sitting on it in your own coat and hat, and turned into pictures
// from the game's tilted camera for 32 headings, three leans and three loads. Each is painted large
// once, shrunk with smoothing and kept (the house rule for art drawn in code), so it turns smoothly
// and costs one image copy a frame.
import { K, S, Y, ctx, dpr } from '../core/view.js';
import { clamp } from '../core/util.js';
import { G } from '../core/state.js';
import { LOOKS } from '../party/figure.js';
import { litPicture } from '../party/light.js';
import { hash, lit, moved, paint } from '../monsters/art/mesh3d.js';
import { bodyFaces, fallPose, riderFaces } from './body.js';
import { hull, tube } from './solids.js';

export const HEADINGS = 32;
const SIZE = 0.92;                   // model units to world units
const BOX = 74, FOOT = 45;           // a picture's side in world units, and how far down it the ground point is
const OVER = 3;                      // painted this many times larger, then shrunk
const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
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
// Somebody else on it, or coming off it: the same body with their own colours. Their shapes are the materials with a 2 in front.
const DRESS = {};
let dress = null;
const second = (faces, who, n = '2') => faces.filter(f => f.m !== 'bob' || LOOKS[who].hat[0] === 'knit').map(f => ({ ...f, m: n + f.m }));
// (the raid's other two machines have a driver who is not you: their shapes have a 3 in front)
const FRONT = {};
function wearBoth(by, who) {
  wear(who); if (!by) return;
  const back = dress; wear(by);
  const f = FRONT[by] || (FRONT[by] = Object.fromEntries(Object.entries(DRESS[by]).map(([k, v]) => ['3' + k.slice(1), v])));
  dress = { ...(back || {}), ...f };
}
const inFront = by => parts['f' + by] || (parts['f' + by] = second(riderFaces(), by, '3'));
// someone's clothes are not what they were (raid/sleds.js dressMate)
export function forgetSledLook(id) { delete DRESS[id]; delete FRONT[id]; delete parts['b' + id]; delete parts['f' + id]; for (const k of pics.keys()) if (k.includes(id)) pics.delete(k); }
function wear(who) {
  if (!who || DRESS[who]) return dress = who ? DRESS[who] : null;
  const L = LOOKS[who] || LOOKS.player, lift = (h, n) => hex(h).map(v => Math.min(255, v + n));
  return dress = DRESS[who] = { '2legs': hex(L.trousers), '2boots': hex(L.boots), '2coat': lift(L.coat, 8), '2gloves': lift(L.gloves, 16), '2pack': hex(L.packColor || L.coat), '2scarf': hex(L.scarf), '2skin': hex(L.skin), '2hat': hex(L.hat[1]), '2bob': hex(L.hat[2] || '#ffffff') };
}
const behind = who => parts['b' + who] || (parts['b' + who] = second(riderFaces(true), who));
const rider = () => parts.rider || (parts.rider = riderFaces());
const Lk = () => LOOKS.player;
let COL = null;
function colours() {
  const L = Lk();
  return COL = COL || { track: [30, 33, 38], track2: [54, 59, 66], dark: [40, 44, 52], ski: [198, 206, 216], steel: [120, 130, 142], body: [214, 92, 28], stripe: [236, 232, 222], seat: [26, 28, 33], glass: [150, 188, 214], lamp: [255, 246, 214],
    crate: [132, 98, 62], tarp: [82, 92, 66], legs: hex(L.trousers), boots: hex(L.boots), coat: hex(L.coat).map(v => v + 16), gloves: hex(L.gloves).map(v => v + 20), pack: hex(L.packColor || '#6b4a2c'), scarf: hex(L.scarf), skin: hex(L.skin), hat: hex(L.hat[1]), bob: [244, 246, 248] };
}
export const shadeOf = (f, light, up) => shade(f, light, up);
const shade = (f, light, up) => {
  const c = (dress && dress[f.m]) || colours()[f.m] || [200, 0, 200];
  if (f.m === 'lamp') return c;
  // a little snow lying where a flat top faces the sky, so it belongs in the weather
  const grain = 0.94 + 0.12 * hash(Math.round(f.c0[0] * 3), Math.round(f.c0[1] * 3 + f.c0[2] * 7), 3);
  const k = (0.5 + 0.78 * light + 0.14 * Math.max(0, up)) * grain, o = lit(c, k), s = 12 * Math.max(0, up);
  return [o[0] + s * 0.6, o[1] + s * 0.8, o[2] + s];
};

const pics = new Map();
export const sledStats = { made: 0, ms: 0, worst: 0 };
const pxNow = () => Math.max(0.4, Math.round(S * dpr * 8) / 8);
function make(h, lean, load, on, px, who, by) {
  const t0 = performance.now(), side = Math.ceil(BOX * px), big = document.createElement('canvas'); big.width = big.height = side * OVER;
  const x = big.getContext('2d'), k = px * OVER * SIZE, tilt = lean * 0.17;
  const faces = [...machine(), ...(load ? cargo(load) : [])].map(q => q), list = lean ? moved(faces, roll(tilt)) : faces;
  if (on) { const d = by ? inFront(by) : rider(); list.push(...(lean ? moved(d, roll(tilt * 1.7, 4)) : d)); }
  if (on && who) list.push(...(lean ? moved(behind(who), roll(tilt * 1.7, 4)) : behind(who)));
  wearBoth(by, who);
  paint(x, list, { yaw: h / HEADINGS * Math.PI * 2 }, BOX / 2 * px * OVER, FOOT * px * OVER, k, shade);
  const c = document.createElement('canvas'); c.width = c.height = side;
  const g = c.getContext('2d'); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(big, 0, 0, side, side);
  const ms = performance.now() - t0; sledStats.made++; sledStats.ms += ms; sledStats.worst = Math.max(sledStats.worst, ms);
  return { c, px };
}
const keyOf = (h, lean, load, on, who, by) => h + '|' + lean + '|' + load + '|' + (on ? 1 : 0) + (who || '') + (by ? '<' + by : '');
function pic(h, lean, load, on, who, by) {
  const id = keyOf(h, lean, load, on, who, by), px = pxNow(); let p = pics.get(id);
  if (!p || p.px < px * 0.84 || p.px > px * 1.9) { p = make(h, lean, load, on, px, who, by); pics.set(id, p); }
  return p;
}
// The pictures of one of these, as jobs to be worked through while nothing is moving (core/soft.js inTurn): the headings within
// `half` steps of `a`, straight and leaning. For the raid, raid/camp.js and raid/sleds.js.
export function sledJobs(who, by, a, half) { const out = [], h0 = headingOf(a); for (let d = 0; d <= half; d++) for (const h of d ? [h0 + d, h0 - d] : [h0]) for (const l of [0, -1, 1]) out.push(() => pic((h + HEADINGS) % HEADINGS, l, 0, true, who, by)); return out; }
// gets the common ones ready a few at a time, so the first turn doesn't stop to paint (call while a card or the briefing is up)
const want = []; let warming = 0;       // (one line for everybody's: four machines' worth made side by side took a quarter of a slow phone's time)
export function prewarmSled(who, by) {
  for (const l of [0, -1, 1]) for (let h = 0; h < HEADINGS; h++) want.push([h, l, 0, true, who, by]);
  if (!who && !by)
  for (let h = 0; h < HEADINGS; h++) want.push([h, 0, 0, false]);
  const step = () => { warming = 0; const t = performance.now(); while (want.length && performance.now() - t < 6) pic(...want.shift()); if (want.length) warming = setTimeout(step, G.mode === 'play' ? 110 : 20); };
  if (!warming) warming = setTimeout(step, 30);
}
export const headingOf = a => ((Math.round(a / (Math.PI * 2) * HEADINGS) % HEADINGS) + HEADINGS) % HEADINGS;
// The machine with its ground point at (x, y): a = heading, lean -1..1, load 0..2, on = you are on it.
export function drawSledAt(x, y, a, { lean = 0, load = 0, on = false, lift = 0, sc = 1, who = null, by = null, light = null } = {}) {
  let p = pic(headingOf(a), lean > 0.4 ? 1 : lean < -0.4 ? -1 : 0, clamp(load, 0, 2), on, who, by), w = BOX * sc;
  // (in the raid's scene: in the light of the camp, like the people getting on it, party/light.js. Its ground point is given lower than it is, or its skis would be sunk in the snow with their boots)
  if (light) { if (!p.lp) p.lp = { cv: p.c, ox: p.c.width / 2, oy: (FOOT + 17) * p.px, px: p.px * 1.5 }; p = { c: litPicture(p.lp, light, true).cv }; }
  ctx.drawImage(p.c, x - w / 2, Y(y) - lift - FOOT * sc, w, w);
}
// its shadow, flat on the snow (the squashed ground pass)
export function drawSledShadow(x, y, a) {
  ctx.save(); ctx.translate(x + 4, y + 4); ctx.rotate(a); ctx.fillStyle = 'rgba(30,44,70,.34)';
  ctx.beginPath(); ctx.ellipse(0, 0, 23, 10.5, 0, 0, 7); ctx.fill(); ctx.restore();
}
// where its lamp is, on the screen (for the glow drawn over the dark)
export const lampAt = (x, y, a) => ({ x: x + Math.cos(a) * 19 * SIZE, y: (y + Math.sin(a) * 19 * SIZE) * K - 7 * SIZE });

// ---- live pictures, for the second and a half after a crash ---- (too many poses to keep; painted at most 40 times a second)
const live = {};
function livePic(slot, id, faces, yaw, side0, foot, who) {
  const px = pxNow(), side = Math.ceil(side0 * px); let q = live[slot]; if (!q) q = live[slot] = { big: document.createElement('canvas'), c: document.createElement('canvas'), id: '' };
  if (q.id === id + '|' + px) return q.c;
  const t0 = performance.now(), n = 2; q.id = id + '|' + px; q.big.width = q.big.height = side * n; q.c.width = q.c.height = side;
  wear(who);
  paint(q.big.getContext('2d'), faces(), { yaw }, side0 / 2 * px * n, foot * px * n, px * n * SIZE, shade);
  const g = q.c.getContext('2d'); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(q.big, 0, 0, side, side);
  sledStats.live = Math.max(sledStats.live || 0, performance.now() - t0); return q.c;
}
const beat = t => Math.round(t * 40) / 40;
// you, coming off: `t` seconds into fall number `kind` over shoulder `side`, thrown the way `a`
export function drawFall(x, y, a, kind, side, t, who) {
  const q = beat(t), po = fallPose(kind, side, q), B = 60, F = 40, back = 8.5 * Math.max(0, 1 - t / 0.2), X = x - Math.cos(a) * back, yy = y - Math.sin(a) * back;      // (it begins on the seat)
  const c = livePic(who ? 'body2' : 'body', [who, q, kind, side, a.toFixed(3)].join(), () => (who ? second(bodyFaces(po), who) : bodyFaces(po)), a, B, F, who);
  ctx.drawImage(c, X - B / 2, Y(yy) - po.h * SIZE * 0.9 - F, B, B);
}
export const fallHeight = (kind, side, t) => fallPose(kind, side, t).h * SIZE;
// the machine while it is knocked about: tip = over on its side, dip = nose down (radians)
export function drawSledKnocked(x, y, a, tip, dip, load, slot = 'sled') {
  const c = livePic(slot, [a.toFixed(2), tip.toFixed(2), dip.toFixed(2), load].join(), () => {
    const r = roll(tip, 0), cs = Math.cos(dip), sn = Math.sin(dip), f = [...machine(), ...(load ? cargo(load) : [])]; let low = 1e9;
    const m = moved(f, p => { const q = r(p), dx = q[0] - 8; const v = [8 + dx * cs + q[2] * sn, q[1], q[2] * cs - dx * sn]; if (v[2] < low) low = v[2]; return v; });
    return moved(m, p => [p[0], p[1], p[2] - low]);
  }, a, BOX, FOOT);
  ctx.drawImage(c, x - BOX / 2, Y(y) - FOOT, BOX, BOX);
}
