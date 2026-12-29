// Bits that fly about: puffs of snow, chunks of crust, sparks, the words that pop up, falling snow.
import { iconCanvas } from './icons.js';
import { clean } from './look.js';
import { G } from './state.js';
import { clamp, rand } from './util.js';
import { H, W, Y, ctx } from './view.js';

export function puff(x, y, n, speed, life) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = rand(0.3, 1) * speed;
    G.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(0.5, 1) * life, max: life, r: rand(1.5, 4) });
  }
}
// chunks of snow crust thrown up as it ploughs through
export function slab(x, y, a, v) {
  const life = rand(0.6, 1.1);
  G.slabs.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, rot: rand(0, 6), vr: rand(-7, 7), life, l0: life, hop: rand(8, 22), max: 1.1, s: rand(3, 6.5) });
}
export function crack(x, y, n, v) { for (let i = 0; i < n; i++) slab(x, y, rand(0, 6.283), rand(0.4, 1) * v); }
// a four-sided chunk of snow crust, with its shadow
export function drawSlab(x, y, s, rot, alpha) {
  const c = Math.cos(rot), n = Math.sin(rot);
  for (let pass = 0; pass < 2; pass++) {
    const ox = pass ? 0 : 1.5, oy = pass ? 0 : 2.5;
    ctx.fillStyle = pass ? `rgba(252,254,255,${alpha})` : `rgba(84,112,150,${0.45 * alpha})`;
    ctx.beginPath();
    ctx.moveTo(x + ox + c * s, y + oy + n * s);
    ctx.lineTo(x + ox - n * s * 0.8, y + oy + c * s * 0.8);
    ctx.lineTo(x + ox - c * s * 0.9, y + oy - n * s * 0.9);
    ctx.lineTo(x + ox + n * s * 0.6, y + oy - c * s * 0.6);
    ctx.fill();
  }
}
// ----- drawing a fading trail cheaply -----
// A trail is a list of points, oldest first, each with the time `t` it was laid. It used to be
// stroked one short piece at a time (hundreds of strokes a frame for one monster). Now pieces
// that have faded about as much are stroked together as one line: TRAIL_BANDS strokes at most.
// The short pieces overlapped at their round ends, which made the colour deeper than its alpha;
// `1 - (1 - a)^n`, with n the number of pieces that covered a point, keeps that depth.
export const TRAIL_BANDS = 12;
export function strokeTrail(tr, life, rgb, alpha, width, ox, oy, jit) {
  let len = 0, cnt = 0;
  for (let i = 1; i < tr.length; i++) { len += Math.hypot(tr[i].x - tr[i - 1].x, tr[i].y - tr[i - 1].y); cnt++; }
  if (!cnt) return;
  const n = 1 + 0.5 * width / Math.max(3, len / cnt);
  ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  let band = -1, open = false;
  for (let i = 1; i < tr.length; i++) {
    const a = tr[i - 1], c = tr[i], k = 1 - (G.t - c.t) / life;
    if (k <= 0) continue;
    const bn = Math.min(TRAIL_BANDS, Math.ceil(k * TRAIL_BANDS));
    if (bn !== band) {
      if (open) ctx.stroke();
      band = bn; open = true;
      ctx.strokeStyle = `rgba(${rgb},${1 - Math.pow(1 - alpha * (bn - 0.5) / TRAIL_BANDS, n)})`;
      ctx.beginPath(); ctx.moveTo(a.x + ox + (jit ? a.j : 0), a.y + oy + (jit ? a.j : 0));
    }
    if (c.cut) ctx.moveTo(c.x + ox, c.y + oy); else       // (a break in it: sled/ride.js, bare ice)
    ctx.lineTo(c.x + ox + (jit ? c.j : 0), c.y + oy + (jit ? c.j : 0));
  }
  if (open) ctx.stroke();
}
// adds one crust slab's outline to the path being built (see drawSlab)
export function slabPath(x, y, s, rot) {
  const c = Math.cos(rot), n = Math.sin(rot);
  ctx.moveTo(x + c * s, y + n * s);
  ctx.lineTo(x - n * s * 0.8, y + c * s * 0.8);
  ctx.lineTo(x - c * s * 0.9, y - n * s * 0.9);
  ctx.lineTo(x + n * s * 0.6, y - c * s * 0.6);
  ctx.closePath();
}
// A jagged spark from one point to another (the mechanic's welding), drawn above the snow.
export function drawZap(z) {
  const n = z.small ? 3 : 7, lift = z.up || (z.small ? 10 : 16);
  ctx.strokeStyle = z.small ? '#f2b10c' : '#ffd21f'; ctx.lineWidth = z.small ? 2.2 : 4.5; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(z.x0, Y(z.y0) - lift);
  for (let i = 1; i <= n; i++) {
    const k = i / n, j = i === n ? 0 : (z.small ? 5 : 11);
    ctx.lineTo(z.x0 + (z.x1 - z.x0) * k + rand(-j, j), Y(z.y0 + (z.y1 - z.y0) * k) - lift * (1 - k * 0.5) + rand(-j, j));
  }
  ctx.stroke();
  if (!z.small) { ctx.strokeStyle = '#fffbe0'; ctx.lineWidth = 1.6; ctx.stroke(); }
}

export function updateBits(dt) {
  for (const q of G.parts) { q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 1 - 3 * dt; q.vy *= 1 - 3 * dt; q.life -= dt; }
  G.parts = G.parts.filter(q => q.life > 0);
  for (const q of G.slabs) { q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 1 - 4 * dt; q.vy *= 1 - 4 * dt; q.rot += q.vr * dt; q.vr *= 1 - 3 * dt; q.life -= dt; }
  G.slabs = G.slabs.filter(q => q.life > 0);
  G.pops = G.pops.filter(q => G.t - q.t < (q.long ? 1.8 : 0.9));
  G.rings = G.rings.filter(r => G.t - r.t < 0.9);
  G.zaps = G.zaps.filter(z => G.t - z.t < (z.small ? 0.16 : 0.4));
  G.finds = G.finds.filter(q => G.t - q.t < 1.1);
  G.shake = Math.max(0, G.shake - dt * 22);
  for (const k of G.flakes) {
    k.x += k.vx * dt; k.y += k.vy * dt;
    if (k.y > H + 5) { k.y = -5; k.x = Math.random() * (W + 200) - 100; }
    if (k.x > W + 5) k.x = -5;
  }
}

// a thump in the snow where a noise is (drawn flat on the ground)
export function drawRings() {
  if (clean()) return;
  for (const r of G.rings) {
    const k = (G.t - r.t) / 0.9;
    ctx.strokeStyle = r.hot ? `rgba(236,84,66,${0.7 * (1 - k)})` : `rgba(120,160,226,${0.6 * (1 - k)})`; ctx.lineWidth = 2.5;   // (colours that read in the dark; red = where a leviathan is striking)
    ctx.beginPath(); ctx.arc(r.x, r.y, 8 + k * 30, 0, 7); ctx.stroke();
  }
}

export function drawSlabs(put) {
  for (const q of G.slabs) {
    const t = clamp(1 - q.life / q.l0, 0, 1);
    put(q.y, () => drawSlab(q.x, Y(q.y) - 4 * q.hop * t * (1 - t), q.s, q.rot, Math.min(1, q.life / 0.4)));
  }
}

export function drawParts() {
  for (const q of G.parts) {
    const k = q.life / q.max, y = Y(q.y) - 3 - (q.z || 0);
    ctx.fillStyle = `rgba(96,126,164,${0.35 * k})`;
    ctx.beginPath(); ctx.arc(q.x + 1.5, y + 2.5, q.r, 0, 7); ctx.fill();
    ctx.fillStyle = `rgba(255,255,255,${k})`;
    ctx.beginPath(); ctx.arc(q.x, y, q.r, 0, 7); ctx.fill();
  }
}

// A pop for something you were given: each thing's icon (core/icons.js, kept pictures) and its words, on one line.
const POP_ICON = 22, POP_GAP = 4, POP_SEP = 12;
function drawItemPop(q, k) {
  ctx.textAlign = 'left';
  if (!q.w) { q.w = 0; for (const it of q.items) { it.tw = ctx.measureText(it.text || '').width; q.w += POP_ICON + (it.text ? POP_GAP + it.tw : 0); } q.w += POP_SEP * (q.items.length - 1); }
  const y = Y(q.y) - 24 - k * 22, a = 1 - k;
  let x = q.x - q.w / 2;
  for (const it of q.items) {
    const c = iconCanvas(it.id, POP_ICON);
    if (c) { ctx.globalAlpha = a; ctx.drawImage(c, x, y - POP_ICON + 6, POP_ICON, POP_ICON); ctx.globalAlpha = 1; }
    x += POP_ICON + POP_GAP;
    if (it.text) {
      ctx.lineWidth = 3; ctx.strokeStyle = `rgba(244,248,251,${0.9 * a})`; ctx.strokeText(it.text, x, y);
      ctx.fillStyle = `rgba(150,92,0,${a})`; ctx.fillText(it.text, x, y);
      x += it.tw;
    }
    x += POP_SEP - POP_GAP;
  }
  ctx.textAlign = 'center';
}
export function drawPops() {
  ctx.font = '900 15px "Avenir Next Condensed", "Arial Narrow", system-ui, sans-serif'; ctx.textAlign = 'center';
  for (const q of G.pops) {
    const k = (G.t - q.t) / (q.long ? 1.8 : 0.9);
    if (q.items && q.items.length) { drawItemPop(q, k); continue; }
    ctx.lineWidth = 3; ctx.strokeStyle = `rgba(244,248,251,${0.9 * (1 - k)})`; ctx.strokeText(q.text, q.x, Y(q.y) - 24 - k * 22);
    ctx.fillStyle = q.gold ? `rgba(150,92,0,${1 - k})` : `rgba(216,58,46,${1 - k})`; ctx.fillText(q.text, q.x, Y(q.y) - 24 - k * 22);
  }
}

export function drawFlakes() {
  // all the shadows as one shape and all the flakes as another: two fills, not two for every flake
  ctx.fillStyle = 'rgba(110,138,172,.22)'; ctx.beginPath();
  for (const k of G.flakes) { ctx.moveTo(k.x + 3 + k.r, k.y + 5); ctx.arc(k.x + 3, k.y + 5, k.r, 0, 7); }
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.95)'; ctx.beginPath();
  for (const k of G.flakes) { ctx.moveTo(k.x + k.r, k.y); ctx.arc(k.x, k.y, k.r, 0, 7); }
  ctx.fill();
}

// dusk at the edges, and frost creeping in as you get colder. Both are soft full-screen gradients,
// which are slow to fill every frame, so they are painted small (1/DUSK_DOWN of the screen) only
// when the cold changes, and stretched over the screen as one picture.
const DUSK_DOWN = 6;
let duskCv = null, duskKey = '';
// (`into`: another canvas context to lay it on, stretched to iw x ih, in place of the screen: the night's own small canvas, so the two go to the screen in one copy)
export function drawDusk(into, iw, ih) {
  const cold = Math.round(Math.pow(1 - clamp(G.warm / 100, 0, 1), 1.25) * 200) / 200;
  const w = Math.ceil(W / DUSK_DOWN), h = Math.ceil(H / DUSK_DOWN), key = w + 'x' + h + ':' + cold;
  if (key !== duskKey) {
    duskKey = key;
    if (!duskCv) duskCv = document.createElement('canvas');
    if (duskCv.width !== w || duskCv.height !== h) { duskCv.width = w; duskCv.height = h; }
    const x = duskCv.getContext('2d');
    x.setTransform(w / W, 0, 0, h / H, 0, 0); x.clearRect(0, 0, W, H);
    const R = Math.hypot(W, H) / 2;
    let g = x.createRadialGradient(W / 2, H / 2, R * 0.45, W / 2, H / 2, R);
    g.addColorStop(0, 'rgba(30,48,78,0)'); g.addColorStop(1, 'rgba(30,48,78,.3)');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    if (cold > 0.01) {
      g = x.createRadialGradient(W / 2, H / 2, R * (0.95 - cold * 0.85), W / 2, H / 2, R);
      g.addColorStop(0, 'rgba(214,234,252,0)'); g.addColorStop(0.5, `rgba(214,234,252,${0.75 * cold})`);
      g.addColorStop(1, `rgba(236,246,255,${Math.min(1, cold * 1.3)})`);
      x.fillStyle = g; x.fillRect(0, 0, W, H);
    }
  }
  if (into) into.drawImage(duskCv, 0, 0, iw, ih); else ctx.drawImage(duskCv, 0, 0, W, H);
}
