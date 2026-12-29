// THE GIANT BREACHES. How the giant leviathan takes someone on the ridden escape (raid/sleds.js); the owner, 27 Dec 2026: "can it
// like break through the ground and land mouth down on them?" It is all on one clock, `k.t`:
//   warn    a swelling in the snow comes up from behind on the outside of them, faster and faster, cracks running out of it
//   0       it breaks out of the snow beside them (A), nose first
//   HANG    over the top, mouth opening, its shadow spreading on the snow under it
//   LAND    down onto them with its mouth wide open (B), and on down through the snow, the rest of it following into the hole
//   GONE    the last of it is under; the cloud settles over a broken hole. The machine and the people on it are simply gone.
// The body is the giant's own picture (meta/raid/scenes.js paintGiant) bent along the arc in thin slices; its two jaws are
// parted on their hinge, with the inside of the mouth painted here (paintMaw).
// Nothing here changes the game: sleds.js moves `k` along and says who is taken. Nobody is hurt, and it has no light of its own.
import { strokeTrail } from '../core/fx.js';
import { G } from '../core/state.js';
import { angDiff, clamp } from '../core/util.js';
import { S, Y, ctx, dpr, vis } from '../core/view.js';
import { puff, puffsClose, puffsOpen, trims, warmPuffs } from '../core/soft.js';
import { paintGiant } from '../meta/raid/scenes.js';
import { rimOf, warmRims } from './camp.js';

export const AIR = { hang: 0.62, tip: 0.9, land: 1.3, took: 1.37, gone: 2.4, end: 3.1 };       // seconds from breaking out
export const ARC = { span: 216, high: 186, size: 430, body: 1.3, fins: 0.66 };        // how far it leaps, how high; how big it is (the length of its picture), its body drawn out this much longer behind the head, its fins folded this low
const ease = k => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
const span = (t, a, b) => clamp((t - a) / (b - a), 0, 1);

// ---------- where its nose is along the arc, by the clock: up fast, slowing, a hang at the top, then down like a hammer ----------
const HEAD = 0.728, LONG = ARC.size * (HEAD * ARC.body + 1 - HEAD), LEN = 590;          // (where the jaws hinge on its picture; how long it all is; the arc's length, near enough: that only paces it)
const KEYS = [[0, 0.02, 2.3], [AIR.hang, 0.555, 0.22], [AIR.tip, 0.63, 0.55], [AIR.land, 1, 1.75], [AIR.gone, 1 + LONG / LEN + 0.12, 0.25], [AIR.end, 2.1, 0.2]];
function noseAt(t) {
  let i = 0; while (i < KEYS.length - 2 && t > KEYS[i + 1][0]) i++;
  const [t0, p0, v0] = KEYS[i], [t1, p1, v1] = KEYS[i + 1], h = t1 - t0, u = clamp((t - t0) / h, 0, 1), u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * p0 + (u3 - 2 * u2 + u) * h * v0 + (-2 * u3 + 3 * u2) * p1 + (u3 - u2) * h * v1;
}
// the arc on the screen, from A to B, as points a little way apart (world x, screen y), and how far along it a length is
function arcOf(k) {
  const n = 64, ax = k.ax, ay = Y(k.ay), bx = k.bx, by = Y(k.by), P = []; let len = 0;
  for (let i = 0; i <= n; i++) {
    const u = i / n, c = Math.cos(u * Math.PI), s = Math.pow(Math.sin(u * Math.PI), 0.86), f = 0.5 - c / 2;
    const x = ax + (bx - ax) * f, y = ay + (by - ay) * f - s * ARC.high; if (i) len += Math.hypot(x - P[i - 1].x, y - P[i - 1].y); P.push({ x, y, d: len });
  }
  return { P, len };
}
// a point `d` along it; before the start and past the end it is straight down into the snow
function on(A, d) {
  const P = A.P, n = P.length - 1;
  if (d <= 0) return { x: P[0].x, y: P[0].y - d, a: -Math.PI / 2, c: 0 };
  if (d >= A.len) return { x: P[n].x, y: P[n].y + d - A.len, a: Math.PI / 2, c: 0 };
  let lo = 0, hi = n; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (P[m].d > d) hi = m; else lo = m; }
  const p = P[lo], q = P[hi], u = (d - p.d) / (q.d - p.d || 1); return { x: p.x + (q.x - p.x) * u, y: p.y + (q.y - p.y) * u };
}
// how thick it is, `u` along it from the tail: the picture is one thickness all the way back, so the tail is drawn in here
const thinAt = u => 0.13 + 0.87 * Math.pow(Math.sin(Math.min(1, u / 0.62) * Math.PI / 2), 0.85);
const dirAt = (A, d) => { const p = on(A, d - 7), q = on(A, d + 7); return Math.atan2(q.y - p.y, q.x - p.x); };

// ---------- pictures, each painted large, reduced and kept ----------
const canvasOf = (w, h) => { const c = document.createElement('canvas'); c.width = Math.ceil(w); c.height = Math.ceil(h); return c; };
function shrunk(w, h, px, paint) {
  const big = canvasOf(w * px * 2, h * px * 2), x = big.getContext('2d'); x.scale(px * 2, px * 2); x.lineCap = 'round'; x.lineJoin = 'round'; paint(x);
  const out = canvasOf(w * px, h * px), o = out.getContext('2d'); o.imageSmoothingEnabled = true; o.imageSmoothingQuality = 'high'; o.drawImage(big, 0, 0, out.width, out.height); return out;
}
const rng = a => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const SLICES = 88;
let body = null, bodyFor = 0, holePic = null, moundPic = null, crackPic = null, crustPic = null, fogPic = null;
export function warmBreach() {
  const need = Math.max(520, Math.round(ARC.size * S * dpr));
  if (!body || need > bodyFor + 40) { body = paintGiant(need); body.trim = trims(body.body, 100); bodyFor = need; }
  warmRims(); warmPuffs(); warmGround();
}
// the pictures of broken snow, without the giant itself: monsters/heave.js uses them small on every level
export function groundPics() { warmGround(); return { crack: crackPic, mound: moundPic, crust: crustPic }; }
export function warmGround() {
  if (holePic) return;
  // A PATCH OF CRUST broken into plates that have come loose, on the ground, 120 across: dark between them, each lit from the top left
  crustPic = shrunk(120, 120, 2, x => {
    x.translate(60, 60); const R = rng(61);
    { const g = x.createRadialGradient(0, 0, 10, 0, 0, 58); g.addColorStop(0, 'rgba(20,32,56,.85)'); g.addColorStop(0.8, 'rgba(34,50,80,.72)'); g.addColorStop(1, 'rgba(50,70,104,0)'); x.fillStyle = g; x.beginPath(); x.arc(0, 0, 58, 0, 7); x.fill(); }
    for (const [n, r0, sz] of [[4, 12, 17], [9, 40, 20]]) for (let i = 0; i < n; i++) {
      const a = i / n * 6.283 + (R() - 0.5) * 0.25, r = r0 + (R() - 0.5) * 5, m = 5, w = sz * (0.62 + R() * 0.3), p = [], tip = (R() - 0.5) * 0.6;
      for (let j = 0; j < m; j++) { const q = j / m * 6.283 + tip, k = 0.78 + R() * 0.34; p.push([Math.cos(a) * r + Math.cos(q) * w * k, Math.sin(a) * r + Math.sin(q) * w * k * 0.86]); }
      const poly = (dx, dy) => { x.beginPath(); p.forEach((q, j) => (j ? x.lineTo(q[0] + dx, q[1] + dy) : x.moveTo(q[0] + dx, q[1] + dy))); x.closePath(); };
      x.fillStyle = 'rgba(24,38,66,.7)'; poly(1.6, 3.4); x.fill(); x.fillStyle = '#7f97b9'; poly(0, 2); x.fill();
      const g = x.createLinearGradient(p[0][0] - w, p[0][1] - w, p[0][0] + w, p[0][1] + w); g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#c3d2e4'); x.fillStyle = g; poly(0, 0); x.fill();
    }
  });
  fogPic = canvasOf(96, 96); { const g = fogPic.getContext('2d'), gr = g.createRadialGradient(48, 48, 0, 48, 48, 48); gr.addColorStop(0, 'rgba(238,245,252,.95)'); gr.addColorStop(0.5, 'rgba(224,235,248,.52)'); gr.addColorStop(1, 'rgba(222,234,248,0)'); g.fillStyle = gr; g.fillRect(0, 0, 96, 96); }
  // THE HOLE it leaves: on the ground (whoever draws it squashes it), 260 across. Broken from the edge in: slabs tipped toward the dark
  holePic = shrunk(260, 260, 2, x => {
    x.translate(130, 130); const R = rng(41), N = 15, rim = [];
    for (let i = 0; i < N; i++) rim.push([i / N * 6.283 + (R() - 0.5) * 0.16, 66 + R() * 22]);
    const at = (a, r) => [Math.cos(a) * r, Math.sin(a) * r], path = (r, j) => { x.beginPath(); rim.forEach(([a, q], i) => { const p = at(a, q * r + (j ? Math.sin(i * 5) * j : 0)); i ? x.lineTo(...p) : x.moveTo(...p); }); x.closePath(); };
    { const g = x.createRadialGradient(0, 0, 60, 0, 0, 128); g.addColorStop(0, 'rgba(250,253,255,.95)'); g.addColorStop(0.55, 'rgba(240,247,253,.6)'); g.addColorStop(1, 'rgba(240,247,253,0)'); x.fillStyle = g; x.beginPath(); x.arc(0, 0, 128, 0, 7); x.fill(); }        // snow thrown out round it
    for (let i = 0; i < 9; i++) {              // cracks running out
      let a = i / 9 * 6.283 + R() * 0.4, r = 74; const L = 104 + R() * 24, p = [at(a, r)]; while (r < L) { r += 9; a += (R() - 0.5) * 0.2; p.push(at(a, r)); }
      x.strokeStyle = 'rgba(38,54,84,.8)'; for (let j = 1; j < p.length; j++) { x.lineWidth = 4.2 * (1 - j / p.length) + 0.7; x.beginPath(); x.moveTo(...p[j - 1]); x.lineTo(...p[j]); x.stroke(); }
    }
    path(1.04); x.fillStyle = '#5e7698'; x.fill();
    path(0.98); { const g = x.createRadialGradient(0, -8, 8, 0, 0, 84); g.addColorStop(0, '#04070d'); g.addColorStop(0.6, '#0a1220'); g.addColorStop(1, '#233352'); x.fillStyle = g; x.fill(); }
    // the slabs: broken plates of crust in two rings, tipped in toward the dark; lit where they face the light, dark where they tip away
    for (const [ring, n, r0, r1, sz] of [[0, 17, 34, 58, 13], [1, 21, 58, 84, 17]]) for (let i = 0; i < n; i++) {
      const a = i / n * 6.283 + (R() - 0.5) * 0.22 + ring * 0.13, r = r0 + R() * (r1 - r0), p = [], m = 5 + Math.floor(R() * 2), turn = a + (R() - 0.5) * 0.7, w = sz * (0.7 + R() * 0.8), h = sz * (0.5 + R() * 0.5), lit = Math.sin(a - 0.6) > -0.25;
      for (let j = 0; j < m; j++) { const q = j / m * 6.283, k = 0.8 + R() * 0.35, u = Math.cos(q) * h * k, v = Math.sin(q) * w * k; p.push([Math.cos(a) * r + Math.cos(turn) * u - Math.sin(turn) * v, Math.sin(a) * r + Math.sin(turn) * u + Math.cos(turn) * v]); }
      const poly = (dx, dy) => { x.beginPath(); p.forEach((q, j) => (j ? x.lineTo(q[0] + dx, q[1] + dy) : x.moveTo(q[0] + dx, q[1] + dy))); x.closePath(); };
      x.fillStyle = 'rgba(8,14,26,.55)'; poly(-Math.cos(a) * 4 + 1, -Math.sin(a) * 4 + 4); x.fill(); x.fillStyle = ring ? '#7089ac' : '#3f5476'; poly(0, 3); x.fill();
      const g = x.createLinearGradient(...at(a, r + 14), ...at(a, r - 14)), c = ring ? (lit ? ['#f6fafe', '#b3c6de'] : ['#c3d2e5', '#7089ac']) : (lit ? ['#a9bdd8', '#52698f'] : ['#7088ab', '#33476a']); g.addColorStop(0, c[0]); g.addColorStop(1, c[1]); x.fillStyle = g; poly(0, 0); x.fill();
    }
    for (let i = 0; i < 60; i++) { const a = R() * 6.283, r = 46 + R() * 76, s = 1.6 + R() * 4.6; x.save(); x.translate(...at(a, r)); x.rotate(R() * 6); x.fillStyle = 'rgba(48,68,104,.5)'; x.fillRect(-s + 1.2, -s * 0.6 + 1.8, s * 2, s * 1.3); x.fillStyle = r < 70 ? '#a5b9d4' : R() < 0.7 ? '#eef4fb' : '#bccde2'; x.fillRect(-s, -s * 0.6, s * 2, s * 1.3); x.restore(); }
  });
  // THE CRACKS that run out ahead of it, on the ground, 320 across
  crackPic = shrunk(320, 320, 1.6, x => {
    x.translate(160, 160); const R = rng(17);
    const run = (px, py, a, L, w) => { let q = [px, py], d = 0; const pts = [q]; while (d < L) { const s = 9 + R() * 8; a += (R() - 0.5) * 0.7; d += s; q = [q[0] + Math.cos(a) * s, q[1] + Math.sin(a) * s]; pts.push(q); if (w > 2 && d > L * 0.25 && R() < 0.24) run(q[0], q[1], a + (R() < 0.5 ? -0.8 : 0.8), L * 0.32, w * 0.5); }
      for (const [k, c, off] of [[2.2, 'rgba(250,253,255,.42)', -1], [1, '#1b2942', 0]]) { x.strokeStyle = c; for (let j = 1; j < pts.length; j++) { x.lineWidth = k * w * (1 - j / pts.length * 0.86); x.beginPath(); x.moveTo(pts[j - 1][0], pts[j - 1][1] + off); x.lineTo(pts[j][0], pts[j][1] + off); x.stroke(); } } };
    for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283 + R() * 0.45; run(Math.cos(a) * 14, Math.sin(a) * 14, a, 92 + R() * 46, 3 + R() * 2.2); }
  });
  // THE SWELLING: the crust lifted into a dome from below, split across the top, slabs riding on it. 200 wide, foot at y 100
  moundPic = shrunk(200, 116, 2.4, x => {
    x.translate(100, 100); const R = rng(23), top = u => 78 * Math.pow(Math.max(0, 1 - u * u), 0.85);
    { const g = x.createRadialGradient(0, 2, 20, 0, 2, 100); g.addColorStop(0, 'rgba(66,90,130,.55)'); g.addColorStop(1, 'rgba(66,90,130,0)'); x.save(); x.scale(1, 0.16); x.fillStyle = g; x.beginPath(); x.arc(0, 10, 100, 0, 7); x.fill(); x.restore(); }
    const shape = () => { x.beginPath(); x.moveTo(-94, 4); for (let i = 0; i <= 40; i++) { const u = i / 20 - 1; x.lineTo(u * 90, -top(u) + Math.sin(i * 2.3) * 1.3); } x.lineTo(94, 4); x.quadraticCurveTo(0, 17, -94, 4); x.closePath(); };
    const g = x.createLinearGradient(-60, -80, 60, 14); g.addColorStop(0, '#fbfdff'); g.addColorStop(0.45, '#d3e0ee'); g.addColorStop(1, '#7f98ba'); x.fillStyle = g; shape(); x.fill(); x.save(); shape(); x.clip();
    for (let i = 0; i < 11; i++) {            // it splits from the top down
      let a = Math.PI * (0.06 + 0.88 * i / 10), px = (R() - 0.5) * 14, py = -70 + R() * 6; const pts = [[px, py]]; for (let j = 0; j < 6; j++) { const s = 11 + R() * 7; px += Math.cos(a) * s * 1.25; py += Math.sin(a) * s * 0.8 + 3; a += (R() - 0.5) * 0.5; pts.push([px, py]); }
      for (const [c, w, o] of [['rgba(255,255,255,.8)', 2.2, -1.4], ['#22314d', 1, 0]]) { x.strokeStyle = c; for (let j = 1; j < pts.length; j++) { x.lineWidth = w * (5.6 - j * 0.85); x.beginPath(); x.moveTo(pts[j - 1][0], pts[j - 1][1] + o); x.lineTo(pts[j][0], pts[j][1] + o); x.stroke(); } }
    }
    x.restore();
    for (let i = 0; i < 26; i++) { const u = (R() * 2 - 1) * 0.94, y = -top(u) * (0.15 + R() * 0.95), s = 3.5 + R() * 6.5; x.save(); x.translate(u * 90, y); x.rotate(u * 0.9 + (R() - 0.5) * 0.9); x.fillStyle = 'rgba(48,68,104,.55)'; x.fillRect(-s + 1, -s * 0.4 + 2.4, s * 2, s * 1.05); x.fillStyle = i % 3 ? '#f4f9fd' : '#b4c6dd'; x.fillRect(-s, -s * 0.5, s * 2, s); x.restore(); }
  });
}

// ---------- the ground: the cracks and the swelling's track, the holes, its shadow ----------
export function drawHoles(holes) {
  if (!holes.length) return; warmBreach();
  for (const h of holes) if (vis(h.x, h.y, 150)) { const g = ease((G.t - (h.t || -9)) / 0.28), w = 260 * (h.s || 1) * (0.35 + 0.65 * g); ctx.globalAlpha = Math.min(1, g * 2); ctx.drawImage(holePic, h.x - w / 2, h.y - w / 2, w, w);
    // the snow round it slides in and half fills it, soon enough that nobody rides over an open pit
    const f = ease((G.t - (h.t || -9) - 0.75) / 1.1); if (f > 0) { ctx.globalAlpha = 0.72 * f; const q = w * 0.86; ctx.drawImage(fogPic, h.x - q / 2, h.y - q / 2, q, q); } ctx.globalAlpha = 1; }
}
// cracks at (x, y), opened 0..1
export function drawCracks(x, y, k, turn = 0) { if (k <= 0 || !vis(x, y, 170)) return; warmBreach(); const w = 330 * (0.3 + 0.7 * ease(k)); ctx.save(); ctx.translate(x, y); ctx.rotate(turn); ctx.globalAlpha = Math.min(1, k * 2.2); ctx.drawImage(crackPic, -w / 2, -w / 2, w, w); ctx.restore(); }
export function drawBreachFlat(k) {
  const t = k.t - k.build;
  if (k.pts.length > 1) {
    const line = () => { ctx.beginPath(); k.pts.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y))); }; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const [w, c] of [[78, 'rgba(250,253,255,.5)'], [52, 'rgba(98,126,164,.42)'], [20, 'rgba(44,62,96,.5)']]) { ctx.lineWidth = w; ctx.strokeStyle = c; line(); ctx.stroke(); }
  }
  if (t < 0) { drawCracks(k.wx, k.wy, 0.25 + 0.75 * span(t, -k.build * 0.75, 0), 0.3); return; }
  drawCracks(k.ax, k.ay, 1, 0.3);
  // the shadow: under the whole leap, and closing to a hard dark patch where it is coming down
  if (t < AIR.land + 0.12) {
    const near = span(t, 0.2, AIR.land), mx = (k.ax + k.bx) / 2, my = (k.ay + k.by) / 2;
    const blot = (x, y, rx, ry, a) => { ctx.save(); ctx.translate(x, y); ctx.scale(rx, ry); const g = ctx.createRadialGradient(0, 0, 0.2, 0, 0, 1); g.addColorStop(0, `rgba(10,16,30,${a})`); g.addColorStop(0.62, `rgba(12,20,36,${a * 0.75})`); g.addColorStop(1, 'rgba(12,20,36,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 1, 0, 7); ctx.fill(); ctx.restore(); };
    blot(mx, my, ARC.span * 0.6, 62, 0.34 * Math.min(1, t * 4)); blot(k.bx, k.by, 126 - 44 * near, 112 - 40 * near, 0.25 + 0.6 * near);
    if (t > AIR.hang) drawCracks(k.bx, k.by, 0.7 * span(t, AIR.hang, AIR.land), 1.4);
  }
}

// ---------- the swelling, before it breaks out ----------
export function drawMound(k) { drawSwelling(k.wx, k.wy, 0.3 + 0.7 * ease(clamp(k.t / k.build, 0, 1) * 1.15), 1); }
// (`up` 0..1 how far the snow is lifted; `big` x the size it is under someone it is coming for: raid/vigil.js has it going round, larger)
export function drawSwelling(wx, wy, up, big) {
  warmBreach(); const y = Y(wy), jit = Math.sin(G.t * 31) * 1.2 * up, w = 200 * big * (0.62 + 0.42 * up), h = 116 * big * up * (1 + Math.sin(G.t * 23) * 0.03);
  ctx.drawImage(moundPic, wx - w / 2 + jit, y - h * (100 / 116), w, h);
  puffsOpen();
  for (let i = 0; i < 12; i++) { const q = (G.t * (1.3 + (i % 4) * 0.2) + i * 0.137) % 1, sx = ((i * 47) % 100 / 50 - 1); puff(wx + sx * w * 0.42 * (1 + q * 0.3), y - 8 - q * 44 * up, (34 + q * 44) * big, (26 + q * 34) * big, 0.5 * (1 - q) * up); }
  puffsClose();
}
export function drawSwellingTrail(m) {
  strokeTrail(m.trail, 5, '250,253,255', 0.6, 104, 0, 0, false); strokeTrail(m.trail, 5, '98,126,164', 0.42, 70, 0, 0, false); strokeTrail(m.trail, 5, '44,62,96', 0.5, 26, 0, 0, false);
  drawCracks(m.x, m.y, 0.8 * m.vk, 0.3);
}

// ---------- the inside of its mouth: a wedge between the two jaws, in the head's own space (hinge at 0, 0; the snout along +x) ----------
function maw(x, up, lo, L) {
  const p = (a, r) => [Math.cos(a) * r, Math.sin(a) * r], mid = (lo - up) / 2, n = 9, edge = (a0, a1, r, inn) => { for (let i = 0; i <= n; i++) { const u = i / n, a = a0 + (a1 - a0) * u; x.lineTo(...p(a, r * (1 - inn * Math.sin(u * Math.PI)))); } };
  // the skin of the cheek, drawn back between the jaws, then the red of the mouth inside it, then the dark of the throat
  x.fillStyle = '#2a3442'; x.beginPath(); x.moveTo(-L * 0.12, -L * 0.2); edge(-up, lo, L * 0.6, 0.34); x.lineTo(-L * 0.12, L * 0.2); x.closePath(); x.fill();
  const g = x.createRadialGradient(L * 0.02, 0, L * 0.05, L * 0.1, 0, L * 0.74); g.addColorStop(0, '#050204'); g.addColorStop(0.42, '#24090e'); g.addColorStop(0.78, '#5a1a20'); g.addColorStop(1, '#7c2f31');
  x.fillStyle = g; x.beginPath(); x.moveTo(0, 0); edge(-up + 0.04, lo - 0.04, L * 0.7, 0.5); x.closePath(); x.fill();
  // ridges round the throat
  x.strokeStyle = 'rgba(150,72,70,.5)'; x.lineWidth = L * 0.014; for (const r of [0.24, 0.33, 0.42]) { x.beginPath(); edge(-up * 0.8, lo * 0.8, L * r * 1.1, 0.2); x.stroke(); }
  x.fillStyle = 'rgba(3,1,2,.85)'; x.beginPath(); x.ellipse(L * 0.13, L * 0.13 * Math.sin(mid) , L * 0.1, L * 0.1 * (up + lo) * 1.1, 0, 0, 7); x.fill();
  // the tongue, thick, lying along the lower jaw
  x.save(); x.rotate(lo - 0.17); const tg = x.createLinearGradient(0, -L * 0.1, 0, L * 0.03); tg.addColorStop(0, '#9a4a48'); tg.addColorStop(1, '#4c161b'); x.fillStyle = tg; x.beginPath(); x.moveTo(L * 0.08, L * 0.02); x.bezierCurveTo(L * 0.3, -L * 0.14, L * 0.6, -L * 0.05, L * 0.7, L * 0.03); x.quadraticCurveTo(L * 0.4, L * 0.07, L * 0.08, L * 0.05); x.closePath(); x.fill(); x.restore();
}
// how far its mouth is open, by the clock: nearly shut as it breaks out, wide over the top, shutting on them as it goes under
const gapeAt = t => 0.12 + 1.02 * ease(span(t, 0.22, 0.8)) - 0.85 * ease(span(t, AIR.land + 0.02, AIR.land + 0.24));

export function drawBreach(k) {
  const t = k.t - k.build; if (t < 0 || t > AIR.end) return; warmBreach();
  const x = ctx, A = arcOf(k), dir = k.bx >= k.ax ? 1 : -1, nose = noseAt(t) * A.len, W = body.body.width, H = body.body.height, sc = ARC.size / W, hg = H * sc, N = SLICES, J = body.jaw, hingeX = J.hx * sc * ARC.body, hingeY = (J.hy - H / 2) * sc, jawL = ARC.size - J.hx * sc, back = H * 0.33;
  const ga = Y(k.ay), gb = Y(k.by);
  // the snow it bursts out of, behind it
  const gush = Math.min(1, t * 7) * (1 - span(t, 0.75, 1.5));
  if (gush > 0) { puffsOpen(); for (let i = 0; i < 16; i++) { const q = clamp(t * 1.7 - (i % 4) * 0.12, 0, 1), an = -Math.PI / 2 + ((i * 37) % 100 - 50) / 50 * 1.05; puff(k.ax + Math.cos(an) * 150 * q, ga - 10 + Math.sin(an) * 170 * q + q * q * 90, 84 + q * 90, 66 + q * 74, 0.72 * (1 - q * q) * gush); } puffsClose(); }
  // the broken rim of each hole, the far half behind it and the near half in front (raid/camp.js), going as the last of it goes
  const RX = 74, RY = RX * 0.62, rimA = Math.min(1, t * 8) * (1 - span(t, 1.5, 2)), rimB = Math.min(1, Math.max(0, t - AIR.land - 0.01) * 14) * (1 - span(t, AIR.gone - 0.2, AIR.gone + 0.3)), jolt = Math.sin(G.t * 47) * 1.2;
  const rim = near => { for (const [hx, hy, al] of [[k.ax, ga, rimA], [k.bx, gb, rimB]]) if (al > 0) { x.save(); x.translate(hx, hy); if (!near) { x.globalAlpha = al; x.fillStyle = '#0a111c'; x.beginPath(); x.ellipse(0, 0, RX, RY, 0, 0, 7); x.fill(); } rimOf(near, RX, al, jolt); x.restore(); } };
  rim(0);
  if (nose - LONG < A.len + 30) {
    x.save();
    // only what is above the snow shows: at the way out and at the way in it is cut off at the ground
    const mid = (k.ax + k.bx) / 2, edge = (hx, hy, from, to) => { x.moveTo(from, hy - 2000); x.lineTo(to, hy - 2000); x.lineTo(to, hy); x.lineTo(hx + RX, hy); x.ellipse(hx, hy, RX, RY, 0, 0, Math.PI); x.lineTo(from, hy); x.closePath(); };
    x.beginPath(); if (dir > 0) { edge(k.ax, ga, k.ax - 600, mid); edge(k.bx, gb, mid, k.bx + 600); } else { edge(k.ax, ga, mid, k.ax + 600); edge(k.bx, gb, k.bx - 600, mid); } x.clip();
    // (the picture lies with its back up and its head to the right: over the arc from left to right its back is on the outside. The other way it is turned over)
    const sway = d => Math.sin(d / 70 - t * 9) * 2.6 * (1 - span(t, AIR.land, AIR.gone));
    const place = d => { const q = on(A, d), a = dirAt(A, d); return { x: q.x - Math.sin(a) * sway(d), y: q.y + Math.cos(a) * sway(d), a }; };
    const headAt = hingeX, sw = J.hx / N, dw = hingeX / N;
    // the mouth goes first, so the back of the jaw is inside its neck
    const dh = nose - (LONG - hingeX), open = gapeAt(t), up = open * 0.36, lw = open * 0.64, q0 = place(dh), q2 = place(nose - jawL * 0.35), neck = dirAt(A, dh - 8), an = neck + angDiff(neck, Math.atan2(q2.y - q0.y, q2.x - q0.x)) * 0.5;      // (half way between the way its neck points and the way the arc goes on: a stiff head on a bending neck)
    const head = dh > -jawL && dh < A.len + 60 ? fn => { x.save(); x.translate(q0.x, q0.y); x.rotate(an); if (dir < 0) x.scale(1, -1); x.translate(0, hingeY); fn(); x.restore(); } : null;
    if (head) head(() => {
      maw(x, up + 0.04, lw + 0.04, jawL);
      { // the skin of the throat, stretched to the lower jaw
        const [ax, ay, bx, by] = J.skin.map(v => v * sc), px = ax - J.hx * sc, py = ay - J.hy * sc, co = Math.cos(lw), si = Math.sin(lw), ex = bx * co - by * si, ey = bx * si + by * co, g = x.createLinearGradient(0, 0, 0, py);
        g.addColorStop(0, '#87918a'); g.addColorStop(0.45, '#6c7876'); g.addColorStop(1, '#414c55'); x.fillStyle = g; x.beginPath(); x.moveTo(0, 0); x.lineTo(px - 3, py); x.quadraticCurveTo(px + (ex - px) * 0.5, py + (ey - py) * 0.15, ex, ey); x.closePath(); x.fill();
      }
      x.rotate(lw); x.drawImage(J.c, -J.ox * sc, -J.oy * sc, J.c.width * sc, J.c.height * sc);
    });
    for (let i = 0; i < N; i++) {
      const d0 = (i + 0.5) * dw; if (d0 > headAt + dw) break;
      const d = nose - (LONG - d0); if (d < -RY - 12 || d > A.len + RY + 12) continue;
      const q = place(d), bend = Math.abs(angDiff(dirAt(A, d - 6), dirAt(A, d + 6))) / 12, wide = dw * (1 + bend * hg * 0.62) + 0.8;       // (wider where it bends, so the outside of the curve has no gaps)
      const thin = thinAt((i + 0.5) / N);
      x.save(); x.translate(q.x, q.y); x.rotate(q.a); x.scale(1, dir < 0 ? -thin : thin); const [ta, tb] = body.trim[Math.min(99, Math.floor((i + 0.5) * sw / W * 100))];      // (only the part of the slice with anything on it)
      if (ta < back) x.drawImage(body.body, i * sw, ta, sw, back - ta, -wide / 2, (back - H / 2) * sc - (back - ta) * sc * ARC.fins, wide, (back - ta) * sc * ARC.fins + 0.5); { const t0 = Math.max(back, ta); if (tb > t0) x.drawImage(body.body, i * sw, t0, sw, tb - t0, -wide / 2, (t0 - H / 2) * sc, wide, (tb - t0) * sc); } x.restore();
    }
    // its tail (the picture has none: in the camp the hole always hides that end)
    { const d = nose - LONG + 4; if (d > -30 && d < A.len) { const q = place(d), b = hg * 0.056; x.save(); x.translate(q.x, q.y); x.rotate(q.a); const g = x.createLinearGradient(0, -b * 4, 0, b * 4); g.addColorStop(0, '#33465f'); g.addColorStop(0.5, '#141c29'); g.addColorStop(1, '#2b394b'); x.fillStyle = g; for (const v of [-1, 1]) { x.beginPath(); x.moveTo(b * 1.6, -v * b * 0.5); x.quadraticCurveTo(-b, v * b * 0.9, -b * 3.6, v * b * 4.2); x.quadraticCurveTo(-b * 2.6, v * b * 1.5, -b * 1.5, 0); x.lineTo(b * 1.6, -v * b * 0.4); x.closePath(); x.fill(); } x.restore(); } }
    // the head: the skull is the last of those slices; from the hinge forward, the upper jaw
    if (head) head(() => {
      // (parted, the back of it would ride up over the neck: that wedge is left out, so the two meet along one line. Where the
      // neck bends hard just behind it there is a gap there instead, and it reaches back over that)
      x.rotate(-up); const cut = J.hx - W * 0.065, tall = J.hy * sc, seam = up * 0.62 - Math.max(0, angDiff(neck, an) * dir) * 1.15; x.beginPath(); x.moveTo(-5, hg); x.lineTo(-5, 0); x.lineTo(tall * Math.tan(clamp(seam, -0.05, 1)) - 5, -tall); x.lineTo(ARC.size, -tall); x.lineTo(ARC.size, hg); x.closePath(); x.clip();
      x.drawImage(body.body, cut, 0, W - cut, H, (cut - J.hx) * sc, -J.hy * sc, (W - cut) * sc, hg); });
    // snow pouring off its back while it is up
    x.fillStyle = 'rgba(228,239,250,.85)'; const pour = Math.min(1, t * 3) * (1 - span(t, AIR.land, AIR.gone - 0.3));
    for (let i = 0; i < 70; i++) { const c = (t * (1 + (i % 5) * 0.16) + i * 0.137) % 1, d = nose - LONG * (0.06 + ((i * 13) % 70) / 78); if (d < 0 || d > A.len) continue; const q = on(A, d); x.globalAlpha = 0.75 * (1 - c) * pour; x.fillRect(q.x + ((i * 29) % 90) - 45, q.y + 10 + c * c * 190, 1.8, 5 + c * 13); }
    x.globalAlpha = 1; x.restore();
  }
  rim(1);
  // in front of it: the heap at the hole it came out of, the blocks it threw, and then the same, harder, where it lands
  const blocks = (px, py, u, n, v, wide) => { if (u <= 0 || u >= 1) return; for (let i = 0; i < n; i++) { const an = -Math.PI / 2 + ((i * 53) % 100 - 50) / 50 * wide, sp = v * (0.45 + ((i * 31) % 60) / 60), bx = px + Math.cos(an) * sp * u, by = py + Math.sin(an) * sp * u * 1.25 + u * u * sp * 1.18; if (by > py + 46) continue; const sz = 4 + (i % 5) * 2.6; x.save(); x.translate(bx, by); x.rotate(i + u * (i % 2 ? 9 : -7)); x.fillStyle = i % 3 ? '#eaf2fa' : '#9fb4d0'; x.globalAlpha = Math.min(1, (1 - u) * 3); x.beginPath(); x.moveTo(-sz, -sz * 0.6); x.lineTo(sz * 0.7, -sz * 0.8); x.lineTo(sz, sz * 0.5); x.lineTo(-sz * 0.5, sz * 0.75); x.closePath(); x.fill(); x.fillStyle = 'rgba(70,94,132,.45)'; x.beginPath(); x.moveTo(-sz * 0.5, sz * 0.75); x.lineTo(sz, sz * 0.5); x.lineTo(sz * 0.8, 0); x.lineTo(-sz * 0.6, sz * 0.3); x.closePath(); x.fill(); x.restore(); } x.globalAlpha = 1; };
  const h = t - AIR.land - 0.04, e = 1 - Math.pow(1 - clamp(h / 0.75, 0, 1), 3), fade = 1 - span(h, 0.45, AIR.end - AIR.land);
  puffsOpen();
  for (let i = 0; i < 11; i++) puff(k.ax + ((i * 41) % 100 - 50) * 1.7, ga + 6 - Math.abs(Math.sin(i * 1.9 + t * 5)) * 22, 92, 56, 0.85 * Math.min(1, t * 6) * (1 - span(t, 1.0, 2.1)));
  if (h >= -0.03) {
  // the ring of snow driven out along the ground, the wall that goes up round it, the cloud that settles
  for (let i = 0; i < 26; i++) { const an = i / 26 * 6.283, r = 34 + e * 190; puff(k.bx + Math.cos(an) * r, gb + Math.sin(an) * r * 0.62, 96, 58, 0.62 * (1 - e)); }
  for (let i = 0; i < 22; i++) { const an = -Math.PI / 2 + ((i * 37) % 100 - 50) / 50 * 1.25, v = 60 + (i % 6) * 26, u = 1 - Math.pow(1 - clamp(h / 1.1, 0, 1), 2.4); puff(k.bx + Math.cos(an) * v * u * 1.3, gb - 8 + Math.sin(an) * v * u + span(h, 0.7, 1.7) * 26, 74 + u * 76, 60 + u * 60, 0.78 * fade); }
  for (let i = 0; i < 9; i++) puff(k.bx + ((i * 41) % 100 - 50) * 1.5, gb + 10 - Math.abs(Math.sin(i * 1.7 + h * 4)) * 16, 104, 58, 0.9 * Math.min(1, (h + 0.03) * 20) * fade);
  }
  puffsClose();
  blocks(k.ax, ga, t / 0.95, 26, 250, 1.1);
  if (h >= -0.03) blocks(k.bx, gb, h / 1.05, 34, 300, 1.25);
}
