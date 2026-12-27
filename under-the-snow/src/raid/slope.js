// THE SLOPE of the ridden escape (raid/sleds.js): what stands in the way down, in what order. The owner, 27 Dec 2026: "vary the
// terrain more... some really big rock out cropping that have to be avoided, and dense tree stands."
//   Four kinds of ground, one after another with open snow between, never two of a kind running:
//     crag      an outcrop in the middle of the way, with a way past on both sides
//     shoulder  a long wall of rock reaching across from one side, with the way past at its end
//     pair      two outcrops one after the other, off to either side: round one, back round the next
//     stand     trees too close to ride between, right across the way, with one winding lane through them
//   There is none of it where the giant takes someone (`clear`), at the gate, or round the marker where you wait.
//   Every one leaves a way through at least PASS wide: test/raid/slope.cjs rides a machine's width down hundreds of slopes.
// `plan(seed)` depends on nothing but the seed, so the other machines ask it where to go (`way`) and nothing of it is saved.
// An outcrop is one picture (`crag`, drawn by world/props.js) standing on a row of solid circles (`hide`: nothing is drawn for them).
import { G } from '../core/state.js';
import { clamp } from '../core/util.js';
import { MAP_H, MAP_W } from '../world/map.js';
import { CRAGS, solidR } from '../world/props.js';
import { strew } from '../sled/ride.js';

export const PASS = 112;
export const mulberry = a => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const ease = k => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };

// o: { seed, lane(y), half (of the open way), from, to (y of the first and last thing), clear: [[y0, y1], ...] }
let kept = null, keptFor = '';
export function plan(o) {
  const key = o.seed + '|' + o.from; if (key === keptFor) return kept;
  const rnd = mulberry(o.seed), R = (a, b) => a + rnd() * (b - a), list = [];
  const long = { crag: 150, shoulder: 150, pair: 640, stand: 620 }, bag = [];
  let y = o.from, last = '', side = rnd() < 0.5 ? 1 : -1;
  for (let guard = 0; guard < 80 && y > o.to; guard++) {
    if (!bag.length) bag.push(...['crag', 'stand', 'shoulder', 'stand', 'pair'].map(k => [rnd(), k]).sort((a, b) => a[0] - b[0]).map(q => q[1]));
    let i = bag.findIndex(k => k !== last); if (i < 0) i = 0;
    const kind = bag[i], len = long[kind], bad = o.clear.find(([a, b]) => y > a && y - len < b);
    if (bad) { y = bad[0]; continue; }
    if (y - len < o.to) break;
    bag.splice(i, 1); last = kind; side = -side;
    const mid = y - len / 2, x = o.lane(mid);
    if (kind === 'crag') { const n = rnd() < 0.55 ? 0 : 1, c = CRAGS[n]; list.push({ kind, y: mid, y0: mid + c.b, y1: mid - c.b, crags: [{ n, x: x + side * R(0, 34), y: mid, flip: rnd() < 0.5 }] }); }
    else if (kind === 'shoulder') { const c = CRAGS[2]; list.push({ kind, y: mid, y0: mid + c.b, y1: mid - c.b, open: -side, crags: [{ n: 2, x: x + side * R(158, 182), y: mid, flip: rnd() < 0.5 }] }); }
    else if (kind === 'pair') { for (const [k, sd] of [[-1, side], [1, -side]]) { const cy = mid - k * -230, n = rnd() < 0.5 ? 0 : 1, c = CRAGS[n]; list.push({ kind, y: cy, y0: cy + c.b, y1: cy - c.b, open: -sd, crags: [{ n, x: o.lane(cy) + sd * R(82, 104), y: cy, flip: rnd() < 0.5 }] }); } }
    else list.push({ kind, y: mid, y0: y - 60, y1: y - len + 60, ph: R(0, 6.283), turn: R(0.8, 1.15) * side, wide: 430 });
    y -= len + R(430, 640);
  }
  list.sort((a, b) => b.y - a.y);
  kept = list; keptFor = key; return list;
}
// the lane through a stand of trees, at a height
export const lane = (f, o, y) => o.lane(y) + Math.sin((y - f.y) / 300 * 3.1 * Math.abs(f.turn) + f.ph) * 62 * Math.sign(f.turn);
// Where someone riding at `y`, who would like to be at `x`, should be: the nearest way past whatever is coming.
// (`from`: where they are now, which settles the side they go past on)
export function way(o, y, x, from = x) {
  for (const f of plan(o)) {
    if (y > f.y0 + 330 || y < f.y1 - 200) continue;
    const k = y > f.y0 ? ease((f.y0 + 330 - y) / 230) : y < f.y1 ? ease((y - f.y1 + 200) / 200) : 1;
    let to;
    if (f.kind === 'stand') to = lane(f, o, clamp(y, f.y1, f.y0)) + clamp(x - o.lane(y), -1, 1) * 14;
    else { const c = f.crags[0], h = CRAGS[c.n].a + 56, sd = f.open || (from >= c.x ? 1 : -1); to = sd > 0 ? Math.max(x, c.x + h) : Math.min(x, c.x - h); }
    return { x: x + (to - x) * k, k, f };
  }
  return null;
}

// puts it all into G.scenery. `ok(x, y)`: may a tree stand here, as far as everything else is concerned?
export function layOut(o, ok) {
  const P = plan(o), rnd = mulberry(o.seed + 7), R = (a, b) => a + rnd() * (b - a), S = G.scenery, crags = [];
  for (const f of P) for (const c of f.crags || []) {
    const q = CRAGS[c.n]; crags.push({ ...c, ...q });
    S.push({ x: c.x, y: c.y, crag: c.n + 1, s: 1, r: q.b * 0.86, rock: true, v: c.flip ? 0.001 : 0 });
    // (circles a little less than its foot, so the drift you can see round it is snow you can ride on)
    const r = q.b * 0.86, reach = q.a * 0.95 - r, n = Math.max(1, Math.ceil(reach / (r * 0.8)));
    for (let i = 1; i <= n; i++) for (const sd of [-1, 1]) S.push({ x: c.x + sd * reach * i / n, y: c.y, rock: true, hide: 1, s: 1, r: i === n ? r * 0.86 : r, v: 0 });
  }
  const byCrag = (x, y) => crags.some(c => Math.abs(y - c.y) < c.b + 150 && Math.abs(x - c.x) < c.a + 150);
  // the stands: trees on a loose grid, close enough that a machine does not fit between them
  for (const f of P) if (f.kind === 'stand') {
    const step = 47; let row = 0;
    for (let y = f.y0; y >= f.y1; y -= step * 0.86, row++) for (let x = o.lane(f.y) - f.wide; x <= o.lane(f.y) + f.wide; x += step) {
      const tx = x + (row % 2) * step / 2 + R(-9, 9), ty = y + R(-8, 8), d = Math.abs(tx - lane(f, o, ty)), edge = Math.abs(tx - o.lane(f.y)) / f.wide;
      if (d < PASS / 2 + 8 || tx < 30 || tx > MAP_W - 30 || (edge > 0.7 && rnd() < (edge - 0.7) * 2.6) || !ok(tx, ty) || byCrag(tx, ty)) continue;
      S.push({ x: tx, y: ty, s: R(0.95, 1.5), v: rnd() });
    }
  }
  // the open snow between: one thing at a time, on one side or the other
  let side = 1;
  for (let y = o.from; y > o.to; y -= R(300, 470)) {
    side = -side;
    if (P.some(f => y < f.y0 + 260 && y > f.y1 - 200) || o.clear.some(([a, b]) => y > a && y < b)) continue;
    const x = o.lane(y) + side * R(40, 116); S.push(rnd() < 0.5 ? { x, y, rock: true, s: R(1, 1.7), v: rnd() } : { x, y, s: R(0.9, 1.3), v: rnd() });
  }
  // and the woods either side of it all
  strew((x, y) => ok(x, y) && Math.abs(x - o.lane(y)) > o.half + 14 && !byCrag(x, y) && !P.some(f => f.kind === 'stand' && y < f.y0 + 40 && y > f.y1 - 40 && Math.abs(x - o.lane(f.y)) < f.wide + 30),
    { bottom: MAP_H - 20, n: 620, groves: 56, groveTo: MAP_H - 200, rnd });
}

// Can a machine get from `from` to `to` (points) with `r` clear all round it? A flood over a grid. (tests)
export function passable(from, to, r, cell = 12) {
  const w = Math.ceil(MAP_W / cell), h = Math.ceil(MAP_H / cell), shut = new Uint8Array(w * h);
  const block = (x, y, R) => { for (let j = Math.max(0, Math.floor((y - R) / cell)); j <= Math.min(h - 1, (y + R) / cell); j++) for (let i = Math.max(0, Math.floor((x - R) / cell)); i <= Math.min(w - 1, (x + R) / cell); i++) if (Math.hypot(i * cell - x, j * cell - y) < R) shut[j * w + i] = 1; };
  for (const o of G.scenery) block(o.x, o.y, solidR(o) + r); for (const q of G.huts) block(q.x, q.y, 50 + r);
  const at = q => Math.round(q.y / cell) * w + Math.round(q.x / cell), goal = at(to), Q = [at(from)]; shut[Q[0]] = 2;
  for (let i = 0; i < Q.length; i++) { const c = Q[i]; if (c === goal) return true; const x = c % w; for (const d of [x ? -1 : 0, x < w - 1 ? 1 : 0, -w, w]) { const n = c + d; if (d && n >= 0 && n < shut.length && !shut[n]) { shut[n] = 2; Q.push(n); } } }
  return false;
}
