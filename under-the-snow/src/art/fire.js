// THE CAMP FIRE, one fire for the camp screen (meta/camp/scene.js) and the raid's scene (raid/camp.js): a ring of stones with
// snow on them, charred logs, and soft flames built up from many small glowing puffs, painted large and reduced to a loop of
// pictures (27 Dec 2026: the old one was flat shapes, and stood out once the people were lit properly).
//   drawFireBed(x, px, py)            ash, stones, logs, no light: the fire when it is out, and in the camp's still picture
//   drawFire(x, px, py, h, t, k, z)   burning, on top of the bed or not: h the height of its flames, t seconds, k 0..1 how strongly
// (px, py) is the middle of it on the ground, in a space where a ground circle is squashed by the game's tilt.
const canvasOf = (w, h) => { const c = document.createElement('canvas'); c.width = Math.ceil(w); c.height = Math.ceil(h); return c; };
const rng = seed => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const reduced = (big, w, h) => { const o = canvasOf(w, h), g = o.getContext('2d'); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(big, 0, 0, o.width, o.height); return o; };
const TAU = Math.PI * 2, PX = 5, BED = { w: 52, h: 34, ox: 26, oy: 20 }, FL = { w: 46, h: 62, ox: 23, oy: 52, tall: 40 }, FRAMES = 24, LOOP = 1.3;
let bed = null, flames = [], next = 0, puff = null;

// ---- stones and logs (two layers, so the flames stand between them) ----
function stone(g, r, x, y, s, lit) {
  const n = 9, P = []; for (let i = 0; i < n; i++) { const a = i / n * TAU, q = s * (0.86 + r() * 0.24); P.push([x + Math.cos(a) * q * 1.18, y + Math.sin(a) * q * 0.78]); }
  const shape = () => { g.beginPath(); P.forEach((p, i) => { const m = P[(i + 1) % n], c = [(p[0] + m[0]) / 2, (p[1] + m[1]) / 2]; if (i) g.quadraticCurveTo(p[0], p[1], c[0], c[1]); else { const l = P[n - 1]; g.moveTo((l[0] + p[0]) / 2, (l[1] + p[1]) / 2); g.quadraticCurveTo(p[0], p[1], c[0], c[1]); } }); g.closePath(); };
  g.fillStyle = 'rgba(14,18,28,.5)'; g.beginPath(); g.ellipse(x + 0.3, y + s * 0.62, s * 1.25, s * 0.42, 0, 0, 7); g.fill();
  const gr = g.createLinearGradient(x, y - s, x, y + s * 0.8); gr.addColorStop(0, '#6d7480'); gr.addColorStop(0.45, '#474d58'); gr.addColorStop(1, '#23272f'); g.fillStyle = gr; shape(); g.fill();
  g.save(); shape(); g.clip();
  for (let i = 0; i < 26; i++) { g.fillStyle = i % 2 ? 'rgba(20,24,32,.28)' : 'rgba(168,178,194,.16)'; g.beginPath(); g.ellipse(x + (r() - 0.5) * s * 2.2, y + (r() - 0.5) * s * 1.5, 0.12 + r() * 0.32, 0.1 + r() * 0.2, r() * 3, 0, 7); g.fill(); }
  // the side toward the fire, warmed and sooted; snow lying on the side away from it
  const w = g.createRadialGradient(BED.ox, BED.oy - 2, 5, BED.ox, BED.oy - 2, 15); w.addColorStop(0, 'rgba(24,14,8,.7)'); w.addColorStop(0.55, `rgba(214,112,42,${lit})`); w.addColorStop(1, 'rgba(214,112,42,0)'); g.fillStyle = w; g.fillRect(x - s * 2, y - s * 2, s * 4, s * 4);
  const out = Math.hypot(x - BED.ox, y - BED.oy) || 1, sx = x + (x - BED.ox) / out * s * 0.55; g.fillStyle = 'rgba(206,217,232,.88)'; g.beginPath(); g.ellipse(sx, y - s * 0.62, s * (0.62 + r() * 0.3), s * 0.36, (x - BED.ox) * 0.02, 0, 7); g.fill(); g.fillStyle = 'rgba(132,152,184,.5)'; g.beginPath(); g.ellipse(sx, y - s * 0.32, s * 0.6, s * 0.12, 0, 0, 7); g.fill();
  g.restore();
}
function log(g, r, x0, y0, x1, y1, w) {
  const a = Math.atan2(y1 - y0, x1 - x0), L = Math.hypot(x1 - x0, y1 - y0);
  g.save(); g.translate(x0, y0); g.rotate(a);
  g.fillStyle = 'rgba(8,8,12,.5)'; g.beginPath(); g.ellipse(L / 2, w * 0.7, L * 0.52, w * 0.5, 0, 0, 7); g.fill();
  const gr = g.createLinearGradient(0, -w / 2, 0, w / 2); gr.addColorStop(0, '#6a5340'); gr.addColorStop(0.35, '#3c2c21'); gr.addColorStop(1, '#17110e'); g.fillStyle = gr;
  g.beginPath(); g.moveTo(0, -w / 2); for (let i = 1; i <= 8; i++) g.lineTo(L * i / 8, -w / 2 + (r() - 0.5) * w * 0.2); g.lineTo(L, w / 2); for (let i = 7; i >= 0; i--) g.lineTo(L * i / 8, w / 2 + (r() - 0.5) * w * 0.2); g.closePath(); g.fill(); g.save(); g.clip();
  for (let i = 0; i < 34; i++) { const u = r() * L, v = (r() - 0.5) * w; g.strokeStyle = i % 3 ? 'rgba(12,8,6,.5)' : 'rgba(168,138,108,.28)'; g.lineWidth = 0.12 + r() * 0.14; g.beginPath(); g.moveTo(u, v); g.lineTo(u + 1 + r() * 2.6, v + (r() - 0.5) * 0.3); g.stroke(); }
  // charred toward the middle of the fire, with the cracks in the char still red
  const ch = g.createLinearGradient(0, 0, L, 0); ch.addColorStop(0, 'rgba(10,8,8,0)'); ch.addColorStop(0.35, 'rgba(10,8,8,.9)'); ch.addColorStop(0.75, 'rgba(10,8,8,.9)'); ch.addColorStop(1, 'rgba(10,8,8,.15)'); g.fillStyle = ch; g.fillRect(0, -w, L, w * 2);
  g.restore();
  g.fillStyle = '#8f7355'; g.beginPath(); g.ellipse(0, 0, w * 0.24, w * 0.5, 0, 0, 7); g.fill(); g.strokeStyle = 'rgba(48,32,20,.8)'; g.lineWidth = 0.18; for (const q of [0.68, 0.36]) { g.beginPath(); g.ellipse(0, 0, w * 0.24 * q, w * 0.5 * q, 0, 0, 7); g.stroke(); }
  g.restore();
}
function makeBed() {
  const r = rng(41), layer = () => { const c = canvasOf(BED.w * PX * 3, BED.h * PX * 3), g = c.getContext('2d'); g.scale(PX * 3, PX * 3); g.lineCap = 'round'; return [c, g]; }, cx = BED.ox, cy = BED.oy;
  const [bc, b] = layer(), [fc, f] = layer(), [ec, e] = layer();
  // the snow melted back round it, wet and dirty, and the ash
  b.save(); b.translate(cx, cy); b.scale(1, 0.55); let g = b.createRadialGradient(0, 0, 9, 0, 0, 23); g.addColorStop(0, 'rgba(34,32,36,.66)'); g.addColorStop(0.5, 'rgba(58,60,72,.26)'); g.addColorStop(1, 'rgba(70,80,104,0)'); b.fillStyle = g; b.beginPath(); b.arc(0, 0, 23, 0, 7); b.fill();
  g = b.createRadialGradient(0, 0, 1, 0, 0, 12); g.addColorStop(0, '#1d1715'); g.addColorStop(0.8, '#221c1b'); g.addColorStop(1, 'rgba(34,28,27,0)'); b.fillStyle = g; b.beginPath(); b.arc(0, 0, 12.5, 0, 7); b.fill(); b.restore();
  for (let i = 0; i < 70; i++) { const a = r() * TAU, q = Math.sqrt(r()) * 11; b.fillStyle = i % 3 ? 'rgba(120,114,114,.4)' : 'rgba(8,7,8,.6)'; b.beginPath(); b.ellipse(cx + Math.cos(a) * q, cy + Math.sin(a) * q * 0.5, 0.25 + r() * 0.5, 0.15 + r() * 0.25, r() * 3, 0, 7); b.fill(); }
  const ring = []; for (let i = 0; i < 11; i++) { const a = (i + 0.35 * r()) / 11 * TAU; ring.push([cx + Math.cos(a) * 12.6, cy + Math.sin(a) * 6.2, 1.75 + r() * 0.75]); } ring.sort((p, q) => p[1] - q[1]);
  for (const s of ring) if (s[1] < cy) stone(b, r, s[0], s[1], s[2], 0.5);
  log(b, r, cx - 10, cy - 1.6, cx + 5, cy - 3.2, 2.9); log(b, r, cx + 10.5, cy - 0.6, cx - 4, cy - 3.8, 2.7); log(b, r, cx - 3.5, cy + 3.4, cx + 2.6, cy - 4.8, 2.9);
  log(f, r, cx + 6.2, cy + 3.3, cx - 2.6, cy - 1.8, 2.8); log(f, r, cx - 8, cy + 2.6, cx + 1.6, cy - 1, 2.5);
  for (const s of ring) if (s[1] >= cy) stone(f, r, s[0], s[1], s[2], 0.34);
  // the embers: what glows in it while it burns
  for (let i = 0; i < 46; i++) { const a = r() * TAU, q = Math.sqrt(r()) * 8.5, x = cx + Math.cos(a) * q, y = cy + 0.4 + Math.sin(a) * q * 0.42, s = 0.4 + r() * 0.8, k = e.createRadialGradient(x, y, 0, x, y, s * 2.2); k.addColorStop(0, i % 3 ? 'rgba(255,150,50,.95)' : 'rgba(255,226,150,1)'); k.addColorStop(0.35, 'rgba(240,84,20,.6)'); k.addColorStop(1, 'rgba(200,40,8,0)'); e.fillStyle = k; e.fillRect(x - 3, y - 3, 6, 6); }
  const done = c => reduced(c, BED.w * PX, BED.h * PX); bed = { back: done(bc), front: done(fc), embers: done(ec) };
}
// ---- the flames ----
// [how many tongues, how far apart they stand, how tall, how fat, colour, how solid]
const LAYERS = [[5, 7.4, 1, 4.1, '196,58,12', 0.5], [5, 6, 0.86, 3.4, '236,104,18', 0.62], [4, 4.4, 0.68, 2.9, '255,166,40', 0.7], [3, 2.8, 0.46, 2.4, '255,226,132', 0.8], [2, 1.4, 0.27, 1.9, '255,249,222', 0.85]];
function makeFlame(n) {
  const M = PX * 2, c = canvasOf(FL.w * M, FL.h * M), g = c.getContext('2d'), T = n / FRAMES, r = rng(17); g.scale(M, M); g.translate(FL.ox, FL.oy);
  if (!puff) puff = {};
  for (const [count, wide, tall, fat, col, al] of LAYERS) {
    if (!puff[col]) { const q = puff[col] = canvasOf(64, 64), p = q.getContext('2d'), k = p.createRadialGradient(32, 32, 0, 32, 32, 32); k.addColorStop(0, `rgba(${col},1)`); k.addColorStop(0.45, `rgba(${col},.72)`); k.addColorStop(1, `rgba(${col},0)`); p.fillStyle = k; p.fillRect(0, 0, 64, 64); }
    for (let j = 0; j < count; j++) {
      const root = (count > 1 ? j / (count - 1) * 2 - 1 : 0), ph = r(), ph2 = r(), reach = tall * (1 - 0.42 * root * root) * (0.8 + 0.2 * Math.sin(TAU * (T + ph)) + 0.1 * Math.sin(TAU * (2 * T + ph2))), N = 15;
      for (let i = 0; i < N; i++) {
        const p = (i / N + T * (1 + j % 2) + ph) % 1, y = -FL.tall * reach * p, pull = Math.pow(1 - p, 0.75);
        const x = root * wide * (0.35 + 0.65 * pull) + Math.sin(TAU * (p * 0.9 - T + ph2)) * (0.5 + 3.2 * p * reach), w = fat * (0.3 + 0.95 * Math.sin(Math.PI * Math.min(1, 0.3 + p * 0.75))) * (1 - p * 0.55), h = w * (1.35 + p * 1.5);
        g.globalAlpha = al * Math.min(1, p * 9 + 0.2) * Math.pow(1 - p, 0.55); g.drawImage(puff[col], x - w, y - h, w * 2, h * 2);
      }
    }
  }
  return reduced(c, FL.w * PX, FL.h * PX);
}
// (the pictures it burns with, as jobs to be done before it is lit: core/soft.js inTurn)
export const fireJobs = () => [() => { if (!bed) makeBed(); }, ...Array.from({ length: FRAMES - next }, () => () => { if (next < FRAMES) flames.push(makeFlame(next++)); })];
export function drawFireBed(x, px, py) { if (!bed) makeBed(); x.drawImage(bed.back, px - BED.ox, py - BED.oy, BED.w, BED.h); x.drawImage(bed.front, px - BED.ox, py - BED.oy, BED.w, BED.h); }
export function drawFire(x, px, py, h, t, k = 1) {
  if (!bed) makeBed();
  for (let i = 0; i < 3 && next < FRAMES; i++) flames.push(makeFlame(next++));             // (a few pictures a frame until the loop is whole)
  const a0 = x.globalAlpha, op = x.globalCompositeOperation, fl = 0.86 + Math.sin(t * 9.1) * 0.07 + Math.sin(t * 23.3) * 0.05, at = (n, al) => { if (al <= 0) return; x.globalAlpha = a0 * al; x.drawImage(bed[n], px - BED.ox, py - BED.oy, BED.w, BED.h); };
  // light on the snow close in, moving with the flames
  { const R = 40 + fl * 8; x.save(); x.translate(px, py); x.scale(1, 0.62); x.globalCompositeOperation = 'lighter'; const g = x.createRadialGradient(0, 0, 8, 0, 0, R); g.addColorStop(0, `rgba(255,140,48,${0.24 * k * fl})`); g.addColorStop(0.45, `rgba(255,112,34,${0.1 * k * fl})`); g.addColorStop(1, 'rgba(255,100,28,0)'); x.fillStyle = g; x.beginPath(); x.arc(0, 0, R, 0, 7); x.fill(); x.restore(); }
  at('back', 1); at('embers', Math.min(1, k * 1.3) * (0.75 + 0.25 * fl));
  if (k > 0.03) {
    const s = h / FL.tall * (0.35 + 0.65 * k), wd = 0.45 + 0.55 * k, i = Math.floor((t / LOOP % 1 + 1) % 1 * FRAMES) % flames.length;
    x.globalAlpha = a0 * Math.min(1, k * 1.6); x.drawImage(flames[i], px - FL.ox * wd, py - 1.5 - FL.oy * s, FL.w * wd, FL.h * s);
  }
  at('front', 1);
  // the glow of it on the front logs and stones
  x.globalCompositeOperation = 'lighter'; at('embers', 0.22 * k * fl);
  { const g = x.createRadialGradient(px, py - h * 0.35, 2, px, py - h * 0.35, h * 0.95); g.addColorStop(0, `rgba(255,150,54,${0.3 * k * fl})`); g.addColorStop(1, 'rgba(255,110,30,0)'); x.globalAlpha = a0; x.fillStyle = g; x.fillRect(px - h, py - h * 1.35, h * 2, h * 2); }
  x.globalCompositeOperation = op;
  // sparks going up
  for (let i = 0; i < 9; i++) { const q = (t * (0.34 + (i % 4) * 0.07) + i * 0.37) % 1, u = Math.floor(t * (0.34 + (i % 4) * 0.07) + i * 0.37), off = Math.sin(u * 12.9 + i * 7.1), al = k * Math.min(1, q * 6) * (1 - q); if (al < 0.03) continue; x.globalAlpha = a0 * al; x.fillStyle = q < 0.4 ? '#ffd98a' : '#ff8a34'; const s = 0.95 - q * 0.45; x.beginPath(); x.arc(px + off * 6 + Math.sin(q * 9 + i) * 3.5 + q * 5, py - h * 0.5 - q * h * 1.25, s * 0.6, 0, 7); x.fill(); }
  x.globalAlpha = a0;
}
