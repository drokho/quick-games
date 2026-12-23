// All the art, drawn in code. Each picture is drawn once, large, on a master canvas, then shrunk
// with smoothing to the size the game needs and cached (see sprite()).

const masters = new Map(), scaled = new Map();

function makeCanvas(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }

export function master(key, w, h, draw) {
  let m = masters.get(key);
  if (!m) { m = makeCanvas(w, h); const g = m.getContext('2d'); draw(g, w, h); masters.set(key, m); }
  return m;
}

// Shrink in halving steps so thin lines stay smooth, then cache at the exact size.
export function shrink(key, src, tw, th) {
  tw = Math.max(1, Math.round(tw)); th = Math.max(1, Math.round(th));
  const k = key + '@' + tw + 'x' + th;
  let c = scaled.get(k);
  if (c) return c;
  let cur = src, cw = src.width, ch = src.height;
  while (cw / 2 > tw && ch / 2 > th) {
    const n = makeCanvas(cw / 2, ch / 2), g = n.getContext('2d');
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.drawImage(cur, 0, 0, n.width, n.height);
    cur = n; cw = n.width; ch = n.height;
  }
  c = makeCanvas(tw, th);
  const g = c.getContext('2d'); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  g.drawImage(cur, 0, 0, tw, th);
  scaled.set(k, c);
  if (scaled.size > 600) scaled.delete(scaled.keys().next().value);
  return c;
}
export function sprite(key, w, h, draw, tw, th) { return shrink(key, master(key, w, h, draw), tw, th); }
export function dataURL(key, w, h, draw, size) { return sprite(key, w, h, draw, size, size * h / w).toDataURL(); }

// ------------------------------------------------------------------ helpers
function rr(g, x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r); }
function ell(g, x, y, rx, ry, rot = 0) { g.beginPath(); g.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); }
function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16);
  let r = n >> 16, gg = (n >> 8) & 255, b = n & 255;
  const f = v => Math.max(0, Math.min(255, Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k)));
  return '#' + ((1 << 24) | (f(r) << 16) | (f(gg) << 8) | f(b)).toString(16).slice(1);
}
function lin(g, x0, y0, x1, y1, stops) { const gr = g.createLinearGradient(x0, y0, x1, y1); stops.forEach(([o, c]) => gr.addColorStop(o, c)); return gr; }
function rad(g, x, y, r0, r1, stops) { const gr = g.createRadialGradient(x, y, r0, x, y, r1); stops.forEach(([o, c]) => gr.addColorStop(o, c)); return gr; }
function fillStroke(g, fill, stroke, lw) { g.fillStyle = fill; g.fill(); if (stroke) { g.lineWidth = lw; g.strokeStyle = stroke; g.stroke(); } }
const OUT = '#2a2f45';

// ------------------------------------------------------------------ people
// A kid (or a grown-up neighbor) in winter clothes. Master frame 400 x 520.
export const LOOKS = [
  // the player
  { skin: '#f2c9a0', coat: '#e2453c', hat: 'pom', hatColor: '#2f6fd6', hair: '#6b3e1f', hairStyle: 'short', scarf: '#ffd23f', pants: '#334a7a' },
  // friends
  { skin: '#8d5a3b', coat: '#9b59d0', hat: 'beanie', hatColor: '#ff7eb6', hair: '#1d1410', hairStyle: 'braids', scarf: '#5ad1c8', pants: '#3b3355' },
  { skin: '#f6d3b5', coat: '#2fae5a', hat: 'ear', hatColor: '#c0392b', hair: '#e2b04a', hairStyle: 'short', scarf: '#ffffff', pants: '#2c3e50', glasses: true },
  { skin: '#c68a5d', coat: '#2f7fd6', hat: 'hood', hatColor: '#2f7fd6', hair: '#2a1a10', hairStyle: 'curly', scarf: '#ff9f1c', pants: '#24324f' },
  { skin: '#e8b48c', coat: '#ff9f1c', hat: 'pom', hatColor: '#7a4ad8', hair: '#a8441f', hairStyle: 'long', scarf: '#7a4ad8', pants: '#3d2b5a' },
  { skin: '#5e3b26', coat: '#f2d03b', hat: 'beanie', hatColor: '#1e8c7a', hair: '#120c08', hairStyle: 'curly', scarf: '#e2453c', pants: '#2b2b38', glasses: true },
  { skin: '#f0c7a2', coat: '#1abc9c', hat: 'cap', hatColor: '#34495e', hair: '#3b2414', hairStyle: 'short', scarf: '#f1c40f', pants: '#2c3e50' },
  { skin: '#d7a17a', coat: '#e84393', hat: 'ear', hatColor: '#fdcb6e', hair: '#1b1b1b', hairStyle: 'long', scarf: '#74b9ff', pants: '#2d3436' },
  { skin: '#9c6644', coat: '#6c5ce7', hat: 'pom', hatColor: '#00b894', hair: '#2d1b0e', hairStyle: 'braids', scarf: '#fab1a0', pants: '#2d2a4a' },
  { skin: '#fbd9bd', coat: '#00a8ff', hat: 'beanie', hatColor: '#e17055', hair: '#f5d76e', hairStyle: 'long', scarf: '#ffffff', pants: '#273c75' },
  { skin: '#b07850', coat: '#c0392b', hat: 'hood', hatColor: '#c0392b', hair: '#1a120b', hairStyle: 'short', scarf: '#2ecc71', pants: '#2c2c54', glasses: true }
];
export const NEIGHBOR_LOOKS = [
  { skin: '#f2c9a0', coat: '#7f8fa6', hat: 'none', hair: '#c8c8c8', hairStyle: 'short', scarf: '#c0392b', pants: '#555', adult: true, glasses: true },
  { skin: '#8d5a3b', coat: '#e17055', hat: 'none', hair: '#2a1a10', hairStyle: 'curly', scarf: '#ffeaa7', pants: '#555', adult: true },
  { skin: '#e8b48c', coat: '#00b894', hat: 'none', hair: '#b0b0b0', hairStyle: 'long', scarf: '#6c5ce7', pants: '#555', adult: true },
  { skin: '#c68a5d', coat: '#0984e3', hat: 'none', hair: '#111', hairStyle: 'short', scarf: '#fdcb6e', pants: '#555', adult: true }
];

function drawPerson(g, L, pose) {
  g.lineJoin = 'round'; g.lineCap = 'round';
  const lw = 9;
  const headY = L.adult ? 150 : 165, headR = L.adult ? 78 : 96;
  // shadow
  g.fillStyle = 'rgba(40,60,100,0.22)'; ell(g, 200, 500, 120, 18); g.fill();
  // boots
  for (const bx of [150, 250]) {
    rr(g, bx - 42, 450, 84, 50, 20); fillStroke(g, lin(g, 0, 450, 0, 500, [[0, '#5a3d2b'], [1, '#3a2619']]), OUT, lw);
    g.fillStyle = 'rgba(255,255,255,0.85)'; rr(g, bx - 40, 446, 80, 16, 8); g.fill();
  }
  // legs
  rr(g, 132, 370, 136, 92, 20); fillStroke(g, lin(g, 0, 370, 0, 460, [[0, shade(L.pants, 0.15)], [1, shade(L.pants, -0.2)]]), OUT, lw);
  g.strokeStyle = shade(L.pants, -0.35); g.lineWidth = 6; g.beginPath(); g.moveTo(200, 392); g.lineTo(200, 458); g.stroke();
  // arms behind for dig poses
  const handL = pose === 'cheer' ? [92, 150] : pose === 'dig1' ? [120, 250] : pose === 'wave' ? [110, 330] : [118, 330];
  const handR = pose === 'cheer' ? [308, 150] : pose === 'dig1' ? [300, 230] : pose === 'wave' ? [318, 160] : [290, 350];
  // shovel (behind the body for dig poses)
  if (pose === 'dig0' || pose === 'dig1') drawShovelHeld(g, handL, handR, pose === 'dig1');
  // body / coat
  g.beginPath();
  g.moveTo(140, 250); g.quadraticCurveTo(200, 228, 260, 250);
  g.quadraticCurveTo(292, 320, 284, 392); g.quadraticCurveTo(200, 410, 116, 392);
  g.quadraticCurveTo(108, 320, 140, 250); g.closePath();
  fillStroke(g, lin(g, 110, 0, 290, 0, [[0, shade(L.coat, 0.15)], [0.6, L.coat], [1, shade(L.coat, -0.25)]]), OUT, lw);
  g.strokeStyle = shade(L.coat, -0.35); g.lineWidth = 5; g.beginPath(); g.moveTo(200, 262); g.lineTo(200, 396); g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.9)'; rr(g, 112, 380, 176, 22, 11); g.fill(); g.lineWidth = 5; g.strokeStyle = OUT; g.stroke();
  // arms
  const arm = (sx, sy, [hx, hy]) => {
    g.strokeStyle = OUT; g.lineWidth = 46; g.beginPath(); g.moveTo(sx, sy); g.quadraticCurveTo((sx + hx) / 2 + (hx < 200 ? -12 : 12), (sy + hy) / 2, hx, hy); g.stroke();
    g.strokeStyle = shade(L.coat, -0.05); g.lineWidth = 32; g.stroke();
    ell(g, hx, hy, 24, 22); fillStroke(g, lin(g, 0, hy - 20, 0, hy + 20, [[0, shade(L.scarf, 0.2)], [1, shade(L.scarf, -0.2)]]), OUT, 6);
  };
  arm(150, 270, handL); arm(250, 270, handR);
  // scarf
  rr(g, 132, 232, 136, 38, 18); fillStroke(g, lin(g, 0, 232, 0, 270, [[0, shade(L.scarf, 0.2)], [1, shade(L.scarf, -0.15)]]), OUT, 7);
  rr(g, 222, 250, 34, 80, 12); fillStroke(g, L.scarf, OUT, 7);
  g.strokeStyle = shade(L.scarf, -0.3); g.lineWidth = 4; for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(226, 290 + i * 12); g.lineTo(252, 290 + i * 12); g.stroke(); }
  // hair behind head
  g.fillStyle = L.hair;
  if (L.hairStyle === 'long') { rr(g, 200 - headR - 8, headY - 20, headR * 2 + 16, headR + 70, 40); fillStroke(g, L.hair, OUT, lw); }
  if (L.hairStyle === 'braids') { for (const s of [-1, 1]) { for (let i = 0; i < 4; i++) { ell(g, 200 + s * (headR + 4), headY + 30 + i * 26, 16, 16); fillStroke(g, L.hair, OUT, 5); } } }
  // head
  ell(g, 200, headY, headR, headR * 0.95); fillStroke(g, rad(g, 175, headY - 30, 10, headR * 1.2, [[0, shade(L.skin, 0.18)], [1, shade(L.skin, -0.12)]]), OUT, lw);
  // ears
  if (L.hat !== 'ear' && L.hat !== 'hood') for (const s of [-1, 1]) { ell(g, 200 + s * headR * 0.97, headY + 10, 16, 22); fillStroke(g, L.skin, OUT, 6); }
  // hair front
  if (L.hairStyle === 'curly') { for (let i = -3; i <= 3; i++) { ell(g, 200 + i * 24, headY - headR * 0.62 + Math.abs(i) * 6, 20, 20); fillStroke(g, L.hair, OUT, 5); } }
  else { g.beginPath(); g.ellipse(200, headY - headR * 0.45, headR * 0.92, headR * 0.5, 0, Math.PI, 0); g.quadraticCurveTo(220, headY - headR * 0.3, 150, headY - headR * 0.35); g.closePath(); fillStroke(g, L.hair, OUT, 6); }
  // face
  const ey = headY + 8, ex = L.adult ? 28 : 34;
  const happy = pose === 'cheer' || pose === 'wave';
  for (const s of [-1, 1]) {
    if (happy) { g.strokeStyle = OUT; g.lineWidth = 9; g.beginPath(); g.arc(200 + s * ex, ey + 6, 14, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); }
    else {
      ell(g, 200 + s * ex, ey, 13, 17); g.fillStyle = OUT; g.fill();
      ell(g, 200 + s * ex + 4, ey - 6, 5, 6); g.fillStyle = '#fff'; g.fill();
    }
    ell(g, 200 + s * (ex + 26), ey + 30, 18, 11); g.fillStyle = 'rgba(255,110,110,0.45)'; g.fill();
  }
  if (L.glasses) { g.strokeStyle = OUT; g.lineWidth = 6; for (const s of [-1, 1]) { g.beginPath(); g.arc(200 + s * ex, ey, 24, 0, Math.PI * 2); g.stroke(); } g.beginPath(); g.moveTo(200 - ex + 24, ey); g.lineTo(200 + ex - 24, ey); g.stroke(); }
  ell(g, 200, ey + 22, 9, 7); g.fillStyle = shade(L.skin, -0.2); g.fill();
  g.strokeStyle = OUT; g.lineWidth = 7; g.beginPath();
  if (happy) { g.arc(200, ey + 40, 20, 0.1 * Math.PI, 0.9 * Math.PI); g.closePath(); g.fillStyle = '#b83b4b'; g.fill(); g.stroke(); }
  else { g.arc(200, ey + 34, 16, 0.2 * Math.PI, 0.8 * Math.PI); g.stroke(); }
  // hat
  const hc = L.hatColor;
  if (L.hat === 'pom' || L.hat === 'beanie') {
    g.beginPath(); g.ellipse(200, headY - headR * 0.35, headR * 1.0, headR * 0.85, 0, Math.PI, 0); g.closePath();
    fillStroke(g, lin(g, 100, 0, 300, 0, [[0, shade(hc, 0.15)], [1, shade(hc, -0.2)]]), OUT, lw);
    g.strokeStyle = shade(hc, -0.3); g.lineWidth = 5;
    for (let i = -3; i <= 3; i++) { g.beginPath(); g.moveTo(200 + i * 24, headY - headR * 0.38); g.lineTo(200 + i * 20, headY - headR * 1.05 + Math.abs(i) * 8); g.stroke(); }
    rr(g, 200 - headR * 1.05, headY - headR * 0.5, headR * 2.1, headR * 0.34, 16); fillStroke(g, shade(hc, -0.12), OUT, lw);
    if (L.hat === 'pom') { for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; ell(g, 200 + Math.cos(a) * 18, headY - headR * 1.18 + Math.sin(a) * 18, 18, 18); g.fillStyle = '#fff'; g.fill(); } ell(g, 200, headY - headR * 1.18, 28, 28); fillStroke(g, '#fff', OUT, 5); }
  } else if (L.hat === 'ear') {
    g.beginPath(); g.ellipse(200, headY - headR * 0.3, headR * 1.02, headR * 0.9, 0, Math.PI, 0); g.closePath(); fillStroke(g, hc, OUT, lw);
    for (const s of [-1, 1]) { rr(g, 200 + s * headR * 0.92 - 26, headY - 30, 52, 90, 24); fillStroke(g, shade(hc, -0.1), OUT, lw); ell(g, 200 + s * headR * 0.92, headY + 62, 14, 14); g.fillStyle = '#fff'; g.fill(); }
    rr(g, 200 - headR, headY - headR * 0.45, headR * 2, 26, 12); fillStroke(g, '#fff', OUT, 6);
  } else if (L.hat === 'hood') {
    g.save(); g.beginPath(); g.ellipse(200, headY, headR * 1.22, headR * 1.18, 0, 0, Math.PI * 2); g.ellipse(200, headY + 10, headR * 0.86, headR * 0.82, 0, 0, Math.PI * 2);
    g.fillStyle = lin(g, 60, 0, 340, 0, [[0, shade(hc, 0.1)], [1, shade(hc, -0.25)]]); g.fill('evenodd'); g.lineWidth = lw; g.strokeStyle = OUT; g.stroke(); g.restore();
    g.fillStyle = '#f5f0e6'; for (let i = 0; i < 16; i++) { const a = Math.PI * (0.05 + i / 15 * 1.9) + Math.PI * 0.5; ell(g, 200 + Math.cos(a) * headR * 0.9, headY + 10 + Math.sin(a) * headR * 0.86, 15, 15); g.fill(); }
  } else if (L.hat === 'cap') {
    g.beginPath(); g.ellipse(200, headY - headR * 0.4, headR * 0.98, headR * 0.7, 0, Math.PI, 0); g.closePath(); fillStroke(g, hc, OUT, lw);
    g.beginPath(); g.ellipse(240, headY - headR * 0.4, headR * 0.85, 22, 0, 0, Math.PI); g.closePath(); fillStroke(g, shade(hc, -0.2), OUT, lw);
  }
}

function drawShovelHeld(g, [lx, ly], [rx, ry], up) {
  // handle from the hands down to a blade
  const bx = up ? 330 : 345, by = up ? 330 : 455;
  g.strokeStyle = OUT; g.lineWidth = 22; g.beginPath(); g.moveTo(lx - 20, ly - 30); g.lineTo(bx, by); g.stroke();
  g.strokeStyle = '#c8873e'; g.lineWidth = 12; g.stroke();
  g.save(); g.translate(bx, by); g.rotate(up ? -0.4 : -0.15);
  rr(g, -50, -10, 100, 62, 14); fillStroke(g, lin(g, 0, -10, 0, 52, [[0, '#ff6b4a'], [1, '#c23b22']]), OUT, 8);
  if (up) { g.fillStyle = '#fff'; for (let i = 0; i < 5; i++) { ell(g, -30 + i * 15, -14 - (i % 2) * 8, 22, 18); g.fill(); } g.strokeStyle = '#b9cfe6'; g.lineWidth = 4; g.beginPath(); g.arc(0, -10, 40, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); }
  g.restore();
}

export function person(look, pose, h) {
  const L = typeof look === 'number' ? LOOKS[look % LOOKS.length] : look;
  const key = 'p:' + JSON.stringify(L) + ':' + pose;
  return sprite(key, 400, 520, (g) => drawPerson(g, L, pose), h * 400 / 520, h);
}
export function portrait(look, size) {
  const L = typeof look === 'number' ? LOOKS[look % LOOKS.length] : look;
  const key = 'face:' + JSON.stringify(L);
  return sprite(key, 300, 300, (g) => {
    const m = master('p:' + JSON.stringify(L) + ':wave', 400, 520, (gg) => drawPerson(gg, L, 'wave'));
    g.fillStyle = rad(g, 150, 150, 10, 160, [[0, '#ffffff'], [1, '#cfe3f7']]); g.beginPath(); g.arc(150, 150, 146, 0, Math.PI * 2); g.fill();
    g.save(); g.beginPath(); g.arc(150, 150, 146, 0, Math.PI * 2); g.clip(); g.drawImage(m, 50, 0, 300, 300, 0, 10, 300, 300); g.restore();
    g.lineWidth = 8; g.strokeStyle = OUT; g.beginPath(); g.arc(150, 150, 144, 0, Math.PI * 2); g.stroke();
  }, size, size);
}

// ------------------------------------------------------------------ Yuki the yeti (master 600 x 700)
function drawYeti(g, v) {
  g.lineJoin = 'round'; g.lineCap = 'round';
  const fur = '#eaf3ff', furD = '#b9cdf0', face = '#7d8fd1';
  g.fillStyle = 'rgba(40,60,100,0.25)'; ell(g, 300, 680, 230, 26); g.fill();
  const tufts = (cx, cy, rx, ry, n, col) => {
    for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; ell(g, cx + Math.cos(a) * rx, cy + Math.sin(a) * ry, 34, 34); g.fillStyle = col; g.fill(); }
  };
  // feet
  for (const s of [-1, 1]) { ell(g, 300 + s * 95, 650, 80, 40); fillStroke(g, furD, OUT, 10); g.fillStyle = face; for (let i = -1; i <= 1; i++) { ell(g, 300 + s * 95 + i * 28, 668, 12, 9); g.fill(); } }
  // arms
  const arm = (s) => {
    const up = v.arms === 'up';
    g.save(); g.translate(300 + s * 180, up ? 300 : 360); g.rotate(s * (up ? -2.3 : 0.25));
    const len = up ? 170 : 240;
    rr(g, -50, -30, 100, len, 50); fillStroke(g, lin(g, -50, 0, 50, 0, [[0, fur], [1, furD]]), OUT, 10);
    ell(g, 0, len - 30, 56, 50); fillStroke(g, face, OUT, 10);
    g.restore();
  };
  arm(-1); arm(1);
  // body
  g.beginPath(); g.ellipse(300, 430, 205, 240, 0, 0, Math.PI * 2);
  fillStroke(g, rad(g, 250, 330, 40, 280, [[0, '#ffffff'], [0.7, fur], [1, furD]]), OUT, 12);
  tufts(300, 430, 200, 232, 26, fur);
  g.beginPath(); g.ellipse(300, 430, 196, 228, 0, 0, Math.PI * 2); g.lineWidth = 12; g.strokeStyle = OUT; g.stroke();
  g.beginPath(); g.ellipse(300, 430, 190, 222, 0, 0, Math.PI * 2); g.fillStyle = rad(g, 250, 330, 40, 280, [[0, '#ffffff'], [0.7, fur], [1, furD]]); g.fill();
  // belly
  ell(g, 300, 480, 120, 140); g.fillStyle = 'rgba(255,255,255,0.8)'; g.fill();
  // face patch
  g.beginPath(); g.ellipse(300, 260, 140, 115, 0, 0, Math.PI * 2); fillStroke(g, lin(g, 0, 150, 0, 380, [[0, shade(face, 0.15)], [1, shade(face, -0.15)]]), OUT, 10);
  // head fur crest
  for (let i = -3; i <= 3; i++) { ell(g, 300 + i * 40, 150 - (3 - Math.abs(i)) * 10, 36, 40); g.fillStyle = fur; g.fill(); }
  // little horns
  for (const s of [-1, 1]) { g.beginPath(); g.moveTo(300 + s * 110, 140); g.quadraticCurveTo(300 + s * 175, 90, 300 + s * 160, 40); g.quadraticCurveTo(300 + s * 130, 100, 300 + s * 80, 150); g.closePath(); fillStroke(g, '#ffe7b0', OUT, 9); }
  // eyes
  for (const s of [-1, 1]) {
    const ex = 300 + s * 58, ey = 245;
    if (v.eyes === 'closed') { g.strokeStyle = OUT; g.lineWidth = 11; g.beginPath(); g.arc(ex, ey - 6, 26, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke(); }
    else if (v.eyes === 'happy') { g.strokeStyle = OUT; g.lineWidth = 12; g.beginPath(); g.arc(ex, ey + 12, 26, 1.15 * Math.PI, 1.85 * Math.PI); g.stroke(); }
    else { ell(g, ex, ey, 34, 40); fillStroke(g, '#fff', OUT, 8); ell(g, ex + s * 4, ey + 6, 20, 24); g.fillStyle = '#20264a'; g.fill(); ell(g, ex + s * 4 + 7, ey - 3, 8, 9); g.fillStyle = '#fff'; g.fill(); }
    ell(g, 300 + s * 105, 300, 26, 15); g.fillStyle = 'rgba(255,140,180,0.55)'; g.fill();
  }
  // nose
  ell(g, 300, 288, 26, 18); fillStroke(g, '#3a3f6b', OUT, 6);
  // mouth
  if (v.mouth === 'open') { ell(g, 300, 335, 50, 38); fillStroke(g, '#5a2140', OUT, 9); ell(g, 300, 352, 28, 16); g.fillStyle = '#ff7a9c'; g.fill(); for (const s of [-1, 1]) { g.beginPath(); g.moveTo(300 + s * 32, 302); g.lineTo(300 + s * 22, 322); g.lineTo(300 + s * 12, 300); g.fillStyle = '#fff'; g.fill(); } }
  else { g.strokeStyle = OUT; g.lineWidth = 10; g.beginPath(); g.arc(300, 312, 34, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke(); }
  // scarf (once he's on the team)
  if (v.scarf) { rr(g, 160, 360, 280, 50, 25); fillStroke(g, lin(g, 160, 0, 440, 0, [[0, '#ff5a5a'], [1, '#c0392b']]), OUT, 9); rr(g, 330, 380, 56, 130, 20); fillStroke(g, '#e2453c', OUT, 9); g.fillStyle = '#ffd23f'; for (let i = 0; i < 4; i++) { rr(g, 335, 400 + i * 26, 46, 10, 4); g.fill(); } }
}
export function yeti(v, h) {
  const key = 'yeti:' + JSON.stringify(v);
  return sprite(key, 600, 700, (g) => drawYeti(g, v), h * 600 / 700, h);
}

// ------------------------------------------------------------------ snow tiles (master 200 x 200)
function drawSnow(g, depth, seed) {
  const r = n => { const x = Math.sin(seed * 999 + n * 77.7) * 43758.5453; return x - Math.floor(x); };
  // a soft square of snow that covers the whole tile (the sprite is drawn 1.32x the tile, so the
  // tile is the middle ~152 px), with lumps on top that get taller as the snow gets deeper
  const lift = depth * 7;
  g.fillStyle = 'rgba(70,100,150,0.2)'; rr(g, 10, 30, 180, 166, 48); g.fill();
  rr(g, 12, 18 - lift * 0.4, 176, 170 + lift * 0.4, 46);
  g.fillStyle = lin(g, 0, 20, 0, 190, [[0, '#ffffff'], [0.7, '#eef5fe'], [1, '#c9dbf2']]); g.fill();
  const blobs = 2 + depth * 2;
  for (let i = 0; i < blobs; i++) {
    const x = 50 + r(i) * 100, y = 70 + r(i + 20) * 70 - lift, rad2 = 26 + r(i + 40) * 14 + depth * 5;
    ell(g, x, y + 7, rad2, rad2 * 0.75); g.fillStyle = 'rgba(160,190,225,0.55)'; g.fill();
    ell(g, x, y, rad2 * 0.95, rad2 * 0.72); g.fillStyle = rad(g, x - 10, y - 12, 3, rad2, [[0, '#ffffff'], [0.8, '#f4f9ff'], [1, '#dde9f8']]); g.fill();
  }
  g.fillStyle = 'rgba(255,255,255,0.95)'; for (let i = 0; i < 5; i++) { ell(g, 40 + r(i + 60) * 120, 40 + r(i + 80) * 110, 3, 3); g.fill(); }
}
export function snowTile(depth, seed, size) {
  return sprite('snow:' + depth + ':' + seed, 200, 200, (g) => drawSnow(g, depth, seed), size, size);
}

// ------------------------------------------------------------------ items (master 256)
const ITEM_DRAW = {
  mitten(g) {
    g.save(); g.translate(128, 136); g.rotate(-0.3);
    g.beginPath(); g.moveTo(-50, 80); g.lineTo(-56, -20); g.quadraticCurveTo(-56, -90, 0, -92); g.quadraticCurveTo(56, -90, 52, -10); g.lineTo(50, 80); g.closePath();
    fillStroke(g, lin(g, -60, 0, 60, 0, [[0, '#ff6b6b'], [1, '#c0392b']]), OUT, 9);
    ell(g, -62, -4, 26, 40, -0.5); fillStroke(g, '#e74c3c', OUT, 9);
    rr(g, -58, 60, 116, 40, 14); fillStroke(g, '#fff', OUT, 8);
    g.fillStyle = '#fff'; for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(-20 + i * 20, -30, 8, 0, Math.PI * 2); g.fill(); }
    g.restore();
  },
  car(g) {
    rr(g, 40, 120, 176, 60, 20); fillStroke(g, lin(g, 0, 120, 0, 180, [[0, '#4ea8ff'], [1, '#1f5fbf']]), OUT, 9);
    g.beginPath(); g.moveTo(75, 122); g.lineTo(100, 80); g.lineTo(165, 80); g.lineTo(190, 122); g.closePath(); fillStroke(g, '#3a8cf0', OUT, 9);
    g.fillStyle = '#cfeaff'; g.beginPath(); g.moveTo(92, 118); g.lineTo(108, 92); g.lineTo(130, 92); g.lineTo(130, 118); g.fill(); g.beginPath(); g.moveTo(140, 118); g.lineTo(140, 92); g.lineTo(160, 92); g.lineTo(176, 118); g.fill();
    for (const x of [80, 176]) { ell(g, x, 182, 26, 26); fillStroke(g, '#333', OUT, 8); ell(g, x, 182, 10, 10); g.fillStyle = '#bbb'; g.fill(); }
    ell(g, 210, 140, 8, 8); g.fillStyle = '#ffe066'; g.fill();
  },
  coins(g) {
    for (const [x, y] of [[90, 170], [160, 170], [125, 150], [100, 120], [150, 112], [126, 86]]) {
      ell(g, x, y, 44, 30); fillStroke(g, '#c98a12', OUT, 7); ell(g, x, y - 8, 44, 30); fillStroke(g, lin(g, x - 40, 0, x + 40, 0, [[0, '#ffe680'], [1, '#f0b51f']]), OUT, 7);
      g.fillStyle = '#c98a12'; g.font = 'bold 30px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('$', x, y - 7);
    }
  },
  ball(g) {
    ell(g, 128, 130, 90, 90); fillStroke(g, rad(g, 100, 100, 10, 100, [[0, '#ffffff'], [1, '#d5dbe5']]), OUT, 9);
    g.fillStyle = OUT; const pent = (x, y, r) => { g.beginPath(); for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + i * Math.PI * 2 / 5; g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } g.closePath(); g.fill(); };
    pent(128, 130, 28); pent(60, 100, 20); pent(196, 100, 20); pent(80, 190, 20); pent(176, 190, 20); pent(128, 52, 16);
    g.fillStyle = 'rgba(255,255,255,0.85)'; ell(g, 128, 60, 70, 18); g.fill();
  },
  chest(g, open) {
    if (!open) { rr(g, 20, 30, 216, 206, 30); g.fillStyle = 'rgba(160,215,255,0.55)'; g.fill(); g.lineWidth = 8; g.strokeStyle = '#7fb8e6'; g.stroke(); }
    rr(g, 50, 120, 156, 90, 10); fillStroke(g, lin(g, 0, 120, 0, 210, [[0, '#b0702f'], [1, '#7a4a1c']]), OUT, 9);
    if (open) { rr(g, 50, 60, 156, 50, 14); fillStroke(g, '#9a5f26', OUT, 9); g.fillStyle = '#ffd84a'; for (let i = 0; i < 8; i++) { ell(g, 70 + i * 17, 118 - (i % 3) * 8, 16, 11); g.fill(); } }
    else { g.beginPath(); g.moveTo(50, 125); g.lineTo(50, 100); g.quadraticCurveTo(128, 50, 206, 100); g.lineTo(206, 125); g.closePath(); fillStroke(g, '#9a5f26', OUT, 9); }
    g.fillStyle = '#f2c230'; rr(g, 50, 128, 156, 14, 4); g.fill(); rr(g, 115, 130, 26, 36, 6); fillStroke(g, '#f2c230', OUT, 6);
    if (!open) { g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 7; g.beginPath(); g.moveTo(45, 60); g.lineTo(80, 45); g.moveTo(190, 205); g.lineTo(215, 175); g.stroke(); }
  },
  penguin(g) {
    ell(g, 128, 150, 70, 88); fillStroke(g, '#2b3040', OUT, 8);
    ell(g, 128, 168, 48, 66); g.fillStyle = '#fff'; g.fill();
    ell(g, 128, 92, 56, 50); fillStroke(g, '#2b3040', OUT, 8);
    ell(g, 128, 102, 40, 34); g.fillStyle = '#fff'; g.fill();
    g.strokeStyle = OUT; g.lineWidth = 6; for (const s of [-1, 1]) { g.beginPath(); g.arc(128 + s * 18, 96, 9, 0.1 * Math.PI, 0.9 * Math.PI); g.stroke(); }
    g.beginPath(); g.moveTo(116, 112); g.lineTo(140, 112); g.lineTo(128, 126); g.closePath(); g.fillStyle = '#ff9f1c'; g.fill();
    for (const s of [-1, 1]) { ell(g, 128 + s * 28, 236, 22, 10); g.fillStyle = '#ff9f1c'; g.fill(); ell(g, 128 + s * 66, 160, 16, 44, s * 0.4); fillStroke(g, '#2b3040', OUT, 6); }
    rr(g, 70, 132, 116, 22, 10); fillStroke(g, '#e2453c', OUT, 5);
    g.fillStyle = '#7fb8e6'; g.font = 'bold 34px sans-serif'; g.fillText('z', 180, 50); g.font = 'bold 24px sans-serif'; g.fillText('z', 205, 28);
  },
  flake(g) {
    g.save(); g.translate(128, 128);
    g.fillStyle = rad(g, 0, 0, 10, 120, [[0, 'rgba(255,240,150,0.9)'], [1, 'rgba(255,240,150,0)']]); g.beginPath(); g.arc(0, 0, 120, 0, Math.PI * 2); g.fill();
    for (let i = 0; i < 6; i++) {
      g.rotate(Math.PI / 3);
      g.strokeStyle = OUT; g.lineWidth = 22; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -96); g.moveTo(0, -55); g.lineTo(-26, -78); g.moveTo(0, -55); g.lineTo(26, -78); g.stroke();
      g.strokeStyle = '#ffd23f'; g.lineWidth = 12; g.stroke();
    }
    ell(g, 0, 0, 24, 24); fillStroke(g, '#fff3b0', OUT, 6);
    g.restore();
  }
};
export function item(id, size, open = false) {
  return sprite('item:' + id + (open ? ':open' : ''), 256, 256, (g) => ITEM_DRAW[id](g, open), size, size);
}

// coin
export function coin(size) {
  return sprite('coin', 128, 128, (g) => {
    ell(g, 64, 64, 56, 56); fillStroke(g, lin(g, 8, 0, 120, 0, [[0, '#fff09a'], [0.5, '#ffd23f'], [1, '#e09a10']]), '#9a6a08', 7);
    ell(g, 64, 64, 38, 38); g.lineWidth = 5; g.strokeStyle = 'rgba(160,100,0,0.6)'; g.stroke();
    g.fillStyle = '#a86e00'; g.font = 'bold 60px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('$', 64, 68);
  }, size, size);
}

// ------------------------------------------------------------------ gear & empire icons (master 256)
const ICON_DRAW = {
  shovel(g) { g.save(); g.translate(128, 128); g.rotate(0.6); g.strokeStyle = OUT; g.lineWidth = 26; g.beginPath(); g.moveTo(0, -110); g.lineTo(0, 40); g.stroke(); g.strokeStyle = '#c8873e'; g.lineWidth = 14; g.stroke(); rr(g, -30, -124, 60, 26, 12); fillStroke(g, '#333', OUT, 8); rr(g, -60, 30, 120, 90, 18); fillStroke(g, lin(g, 0, 30, 0, 120, [[0, '#ff6b4a'], [1, '#c23b22']]), OUT, 9); g.restore(); },
  boots(g) { g.beginPath(); g.moveTo(70, 40); g.lineTo(150, 40); g.lineTo(150, 150); g.quadraticCurveTo(230, 150, 230, 200); g.lineTo(230, 220); g.lineTo(60, 220); g.lineTo(60, 150); g.closePath(); fillStroke(g, lin(g, 0, 40, 0, 220, [[0, '#7a4d2c'], [1, '#4b2e19']]), OUT, 10); rr(g, 56, 30, 104, 40, 18); fillStroke(g, '#fff', OUT, 8); rr(g, 52, 205, 186, 26, 10); fillStroke(g, '#2a2a2a', OUT, 8); g.strokeStyle = '#ffd23f'; g.lineWidth = 7; for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(100, 95 + i * 24); g.lineTo(140, 105 + i * 24); g.stroke(); } },
  cocoa(g) { rr(g, 50, 90, 130, 140, 20); fillStroke(g, lin(g, 50, 0, 180, 0, [[0, '#ff6b6b'], [1, '#c0392b']]), OUT, 10); g.beginPath(); g.arc(185, 155, 34, -Math.PI / 2, Math.PI / 2); g.lineWidth = 22; g.strokeStyle = OUT; g.stroke(); g.lineWidth = 12; g.strokeStyle = '#c0392b'; g.stroke(); ell(g, 115, 92, 64, 16); fillStroke(g, '#6b3b1f', OUT, 8); for (const [x, y] of [[95, 82], [125, 78], [140, 88]]) { rr(g, x - 14, y - 14, 28, 24, 6); fillStroke(g, '#fff', OUT, 5); } g.strokeStyle = 'rgba(200,210,230,0.9)'; g.lineWidth = 9; for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(85 + i * 30, 60); g.bezierCurveTo(70 + i * 30, 40, 100 + i * 30, 30, 85 + i * 30, 10); g.stroke(); } },
  blower(g) { rr(g, 40, 110, 150, 90, 18); fillStroke(g, lin(g, 0, 110, 0, 200, [[0, '#ff4d4d'], [1, '#b71c1c']]), OUT, 10); rr(g, 20, 170, 110, 60, 12); fillStroke(g, '#444', OUT, 9); g.strokeStyle = OUT; g.lineWidth = 22; g.beginPath(); g.moveTo(120, 120); g.lineTo(150, 40); g.stroke(); g.strokeStyle = '#ffd23f'; g.lineWidth = 12; g.stroke(); g.strokeStyle = OUT; g.lineWidth = 16; g.beginPath(); g.moveTo(170, 140); g.lineTo(240, 60); g.stroke(); for (const x of [150, 200]) { ell(g, x, 215, 26, 26); fillStroke(g, '#222', OUT, 8); } g.fillStyle = '#fff'; for (let i = 0; i < 6; i++) { ell(g, 210 + Math.random() * 40, 20 + Math.random() * 50, 9, 9); g.fill(); } },
  plow(g) { rr(g, 80, 90, 150, 100, 14); fillStroke(g, lin(g, 0, 90, 0, 190, [[0, '#ffd23f'], [1, '#e0a400']]), OUT, 10); rr(g, 140, 50, 80, 60, 10); fillStroke(g, '#ffd23f', OUT, 9); rr(g, 152, 60, 56, 36, 6); g.fillStyle = '#bfe3ff'; g.fill(); g.beginPath(); g.moveTo(10, 110); g.lineTo(70, 90); g.lineTo(80, 210); g.lineTo(20, 220); g.closePath(); fillStroke(g, '#ff7a1a', OUT, 10); for (const x of [120, 200]) { ell(g, x, 205, 30, 30); fillStroke(g, '#222', OUT, 9); ell(g, x, 205, 10, 10); g.fillStyle = '#999'; g.fill(); } rr(g, 160, 36, 30, 16, 6); fillStroke(g, '#ff3b3b', OUT, 6); },
  hq(g) { rr(g, 40, 100, 176, 130, 8); fillStroke(g, lin(g, 0, 100, 0, 230, [[0, '#7aa7d9'], [1, '#4a76ad']]), OUT, 10); g.beginPath(); g.moveTo(30, 105); g.lineTo(128, 35); g.lineTo(226, 105); g.closePath(); fillStroke(g, '#fff', OUT, 10); rr(g, 98, 160, 60, 70, 6); fillStroke(g, '#2f3a5a', OUT, 8); g.fillStyle = '#ffe680'; for (const x of [60, 176]) { rr(g, x, 125, 30, 30, 4); g.fill(); } rr(g, 70, 100, 116, 26, 6); fillStroke(g, '#e2453c', OUT, 6); g.fillStyle = '#fff'; g.font = 'bold 20px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('SNOW CO', 128, 114); },
  contract(g) { rr(g, 50, 30, 156, 200, 12); fillStroke(g, '#fffaf0', OUT, 10); g.strokeStyle = '#9aa7c7'; g.lineWidth = 8; for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(75, 70 + i * 26); g.lineTo(i === 4 ? 140 : 180, 70 + i * 26); g.stroke(); } ell(g, 170, 195, 30, 30); fillStroke(g, '#e2453c', OUT, 7); g.fillStyle = '#fff'; g.font = 'bold 28px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('★', 170, 196); },
  lock(g) { g.strokeStyle = OUT; g.lineWidth = 34; g.beginPath(); g.arc(128, 110, 50, Math.PI, 0); g.stroke(); g.strokeStyle = '#9aa7c7'; g.lineWidth = 20; g.stroke(); rr(g, 58, 110, 140, 110, 18); fillStroke(g, lin(g, 0, 110, 0, 220, [[0, '#ffd23f'], [1, '#d99a00']]), OUT, 10); ell(g, 128, 160, 14, 18); g.fillStyle = OUT; g.fill(); },
  question(g) { ell(g, 128, 128, 100, 100); fillStroke(g, '#dde7f5', '#9aa7c7', 10); g.fillStyle = '#9aa7c7'; g.font = 'bold 140px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('?', 128, 138); },
  sound(g, off) { g.beginPath(); g.moveTo(40, 100); g.lineTo(90, 100); g.lineTo(150, 50); g.lineTo(150, 206); g.lineTo(90, 156); g.lineTo(40, 156); g.closePath(); fillStroke(g, '#fff', OUT, 10); g.strokeStyle = '#fff'; g.lineWidth = 16; if (off) { g.beginPath(); g.moveTo(175, 90); g.lineTo(235, 166); g.moveTo(235, 90); g.lineTo(175, 166); g.stroke(); } else { g.beginPath(); g.arc(150, 128, 50, -0.8, 0.8); g.stroke(); g.beginPath(); g.arc(150, 128, 85, -0.8, 0.8); g.stroke(); } },
  soundoff(g) { ICON_DRAW.sound(g, true); }
};
export function icon(id, size) { return sprite('icon:' + id, 256, 256, (g) => ICON_DRAW[id](g), size, size); }
export function iconURL(id, size) { return icon(id, size).toDataURL(); }
export function itemURL(id, size) { return item(id, size).toDataURL(); }
export function yetiURL(v, size) { return yeti(v, size).toDataURL(); }

// ------------------------------------------------------------------ places: backdrop (master 1000 x 400)
const HOUSE_COLORS = ['#e8a87c', '#85c1e9', '#f7dc6f', '#a9dfbf', '#d7bde2', '#f5b7b1', '#aed6f1'];
const DOOR_COLORS = ['#c0392b', '#2e86c1', '#27ae60', '#8e44ad', '#d35400', '#16a085'];
const SHOPS = [['BAKERY', '#f5b7b1', '#c0392b'], ['TOYS', '#aed6f1', '#2e86c1'], ['BOOKS', '#d5f5e3', '#1e8449'], ['PIZZA', '#fdebd0', '#d35400'], ['CAFE', '#e8daef', '#7d3c98'], ['PETS', '#fcf3cf', '#b7950b']];

function sky(g, w, h, night) {
  g.fillStyle = lin(g, 0, 0, 0, h, night ? [[0, '#26315e'], [1, '#6b7bb5']] : [[0, '#9fc4ec'], [1, '#e2eefb']]); g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(255,255,255,0.6)';
  for (const [x, y, s] of [[120, 70, 1], [520, 50, 1.3], [860, 90, 0.9]]) { for (let i = 0; i < 4; i++) { ell(g, x + i * 40 * s, y + (i % 2) * 8, 46 * s, 26 * s); g.fill(); } }
}
function snowRoof(g, pts) { g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); fillStroke(g, lin(g, 0, pts[0][1] - 60, 0, pts[0][1] + 40, [[0, '#ffffff'], [1, '#dce9f8']]), OUT, 8); }
function windowLit(g, x, y, w, h) { rr(g, x, y, w, h, 6); fillStroke(g, lin(g, 0, y, 0, y + h, [[0, '#fff3b0'], [1, '#ffcf66']]), OUT, 7); g.strokeStyle = OUT; g.lineWidth = 5; g.beginPath(); g.moveTo(x + w / 2, y); g.lineTo(x + w / 2, y + h); g.moveTo(x, y + h / 2); g.lineTo(x + w, y + h / 2); g.stroke(); g.fillStyle = '#fff'; rr(g, x - 4, y + h - 6, w + 8, 12, 5); g.fill(); }
function tree(g, x, y, s) {
  g.fillStyle = '#6b4a2b'; g.fillRect(x - 10 * s, y - 30 * s, 20 * s, 34 * s);
  for (let i = 0; i < 3; i++) { const ty = y - 30 * s - i * 50 * s, tw = (90 - i * 22) * s; g.beginPath(); g.moveTo(x - tw, ty); g.lineTo(x, ty - 80 * s); g.lineTo(x + tw, ty); g.closePath(); fillStroke(g, i % 2 ? '#2e8b57' : '#287a4c', OUT, 6); g.beginPath(); g.moveTo(x - tw * 0.6, ty - 30 * s); g.lineTo(x, ty - 80 * s); g.lineTo(x + tw * 0.6, ty - 30 * s); g.quadraticCurveTo(x, ty - 40 * s, x - tw * 0.6, ty - 30 * s); g.fillStyle = '#fff'; g.fill(); }
}
function groundSnow(g, w, h, y) { g.fillStyle = lin(g, 0, y, 0, h, [[0, '#ffffff'], [1, '#e3eefa']]); g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= w; x += 50) g.quadraticCurveTo(x + 25, y - 10 - (x % 100 ? 6 : 0), x + 50, y); g.lineTo(w, h); g.lineTo(0, h); g.closePath(); g.fill(); }

const DRAW_PLACE = {
  house(g, w, h, i) {
    sky(g, w, h); tree(g, 90, 330, 0.9); tree(g, 920, 320, 1);
    groundSnow(g, w, h, 330);
    const c = HOUSE_COLORS[i % HOUSE_COLORS.length], d = DOOR_COLORS[i % DOOR_COLORS.length];
    // chimney
    rr(g, 620, 70, 60, 110, 4); fillStroke(g, '#b5523b', OUT, 8);
    rr(g, 300, 160, 400, 210, 6); fillStroke(g, lin(g, 0, 160, 0, 370, [[0, shade(c, 0.1)], [1, shade(c, -0.15)]]), OUT, 9);
    g.strokeStyle = shade(c, -0.25); g.lineWidth = 3; for (let y = 190; y < 370; y += 26) { g.beginPath(); g.moveTo(304, y); g.lineTo(696, y); g.stroke(); }
    snowRoof(g, [[260, 180], [500, 40], [740, 180], [720, 200], [500, 70], [280, 200]]);
    g.beginPath(); g.moveTo(280, 180); g.lineTo(500, 55); g.lineTo(720, 180); g.closePath(); g.fillStyle = '#8b4a3a'; g.fill(); g.lineWidth = 8; g.strokeStyle = OUT; g.stroke();
    snowRoof(g, [[260, 186], [500, 48], [740, 186], [740, 200], [700, 196], [500, 80], [300, 196], [260, 200]]);
    windowLit(g, 340, 220, 90, 80); windowLit(g, 570, 220, 90, 80);
    rr(g, 455, 250, 90, 120, 8); fillStroke(g, d, OUT, 8); ell(g, 528, 315, 7, 7); g.fillStyle = '#ffd23f'; g.fill();
    // wreath
    g.lineWidth = 12; g.strokeStyle = '#2e8b57'; g.beginPath(); g.arc(500, 285, 22, 0, Math.PI * 2); g.stroke(); g.fillStyle = '#e2453c'; ell(g, 500, 306, 8, 6); g.fill();
    // mailbox
    g.fillStyle = '#555'; g.fillRect(800, 300, 10, 70); rr(g, 775, 270, 60, 36, 14); fillStroke(g, '#2e86c1', OUT, 6); g.fillStyle = '#e2453c'; g.fillRect(828, 262, 6, 26);
    g.fillStyle = OUT; g.font = 'bold 26px sans-serif'; g.textAlign = 'center'; g.fillText(String(10 + i * 2), 805, 296 + 0);
  },
  house2(g, w, h, i) {
    sky(g, w, h); tree(g, 110, 330, 1.1); tree(g, 900, 330, 0.8);
    groundSnow(g, w, h, 330);
    const c = HOUSE_COLORS[(i + 3) % HOUSE_COLORS.length], d = DOOR_COLORS[(i + 2) % DOOR_COLORS.length];
    rr(g, 280, 110, 440, 260, 6); fillStroke(g, lin(g, 0, 110, 0, 370, [[0, shade(c, 0.15)], [1, shade(c, -0.15)]]), OUT, 9);
    g.beginPath(); g.moveTo(250, 125); g.lineTo(500, 20); g.lineTo(750, 125); g.closePath(); fillStroke(g, '#5d6d7e', OUT, 8);
    snowRoof(g, [[240, 130], [500, 14], [760, 130], [740, 142], [500, 44], [260, 142]]);
    for (const x of [320, 450, 580]) windowLit(g, x, 150, 80, 64);
    windowLit(g, 320, 260, 80, 70); windowLit(g, 600, 260, 80, 70);
    rr(g, 455, 260, 90, 110, 8); fillStroke(g, d, OUT, 8); ell(g, 528, 318, 7, 7); g.fillStyle = '#ffd23f'; g.fill();
    // garage
    rr(g, 720, 220, 180, 150, 6); fillStroke(g, shade(c, -0.05), OUT, 8); rr(g, 740, 250, 140, 120, 4); fillStroke(g, '#e5e8ee', OUT, 6);
    g.strokeStyle = '#b8bfcc'; g.lineWidth = 4; for (let y = 275; y < 370; y += 24) { g.beginPath(); g.moveTo(742, y); g.lineTo(878, y); g.stroke(); }
    snowRoof(g, [[710, 226], [910, 226], [910, 206], [710, 206]]);
    // string lights
    const cols = ['#ff4d4d', '#ffd23f', '#4dd2ff', '#7dff6b'];
    for (let k = 0; k < 14; k++) { ell(g, 290 + k * 30, 120 + Math.sin(k) * 4, 7, 9); g.fillStyle = cols[k % 4]; g.fill(); }
  },
  shop(g, w, h, i) {
    sky(g, w, h);
    const [name, bg, col] = SHOPS[i % SHOPS.length];
    // neighbours either side
    rr(g, -20, 60, 240, 320, 4); fillStroke(g, '#c39b77', OUT, 8); rr(g, 780, 80, 260, 300, 4); fillStroke(g, '#8fa3bf', OUT, 8);
    for (let y = 90; y < 300; y += 70) { windowLit(g, 40, y, 50, 46); windowLit(g, 130, y, 50, 46); windowLit(g, 820, y + 10, 50, 46); windowLit(g, 910, y + 10, 50, 46); }
    rr(g, 210, 40, 580, 340, 4); fillStroke(g, lin(g, 0, 40, 0, 380, [[0, '#d8735a'], [1, '#a9533e']]), OUT, 9);
    g.strokeStyle = 'rgba(80,30,20,0.35)'; g.lineWidth = 3; for (let y = 60; y < 380; y += 22) { g.beginPath(); g.moveTo(212, y); g.lineTo(788, y); g.stroke(); }
    rr(g, 280, 60, 440, 70, 10); fillStroke(g, '#fffaf0', OUT, 8);
    g.fillStyle = col; g.font = 'bold 56px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(name, 500, 98);
    // awning
    for (let k = 0; k < 10; k++) { g.beginPath(); g.moveTo(230 + k * 54, 150); g.lineTo(284 + k * 54, 150); g.lineTo(284 + k * 54, 200); g.quadraticCurveTo(257 + k * 54, 222, 230 + k * 54, 200); g.closePath(); g.fillStyle = k % 2 ? '#fff' : col; g.fill(); g.lineWidth = 5; g.strokeStyle = OUT; g.stroke(); }
    snowRoof(g, [[226, 152], [774, 152], [774, 136], [226, 136]]);
    rr(g, 250, 230, 280, 140, 6); fillStroke(g, lin(g, 0, 230, 0, 370, [[0, shade(bg, 0.3)], [1, bg]]), OUT, 8);
    g.fillStyle = col; for (let k = 0; k < 4; k++) { ell(g, 300 + k * 60, 330, 22, 22); g.fill(); }
    rr(g, 580, 230, 120, 140, 6); fillStroke(g, '#3b4a6b', OUT, 8); rr(g, 596, 246, 88, 70, 4); g.fillStyle = '#ffe9a8'; g.fill();
    g.fillStyle = '#fff'; rr(g, 600, 260, 80, 30, 6); g.fill(); g.fillStyle = '#c0392b'; g.font = 'bold 22px sans-serif'; g.fillText('OPEN', 640, 276);
    // street lamp
    g.fillStyle = '#2f3a5a'; g.fillRect(140, 190, 12, 190); ell(g, 146, 186, 26, 18); g.fillStyle = '#ffe680'; g.fill();
    groundSnow(g, w, h, 372);
  },
  park(g, w, h) {
    sky(g, w, h, false);
    groundSnow(g, w, h, 250);
    for (const [x, y, s] of [[80, 300, 1.1], [220, 270, 0.8], [800, 290, 1.2], [930, 270, 0.9], [650, 250, 0.6], [380, 250, 0.6]]) tree(g, x, y, s);
    // bench
    rr(g, 420, 300, 170, 18, 4); fillStroke(g, '#8b5a2b', OUT, 6); rr(g, 420, 270, 170, 16, 4); fillStroke(g, '#8b5a2b', OUT, 6); g.fillStyle = '#fff'; rr(g, 420, 262, 170, 12, 6); g.fill();
    g.fillStyle = '#333'; g.fillRect(432, 316, 10, 40); g.fillRect(568, 316, 10, 40);
    // sign
    g.fillStyle = '#6b4a2b'; g.fillRect(690, 260, 12, 100); rr(g, 640, 220, 120, 50, 8); fillStroke(g, '#2e8b57', OUT, 6);
    g.fillStyle = '#fff'; g.font = 'bold 22px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('WILLOW PARK', 700, 245);
  },
  mall(g, w, h) {
    sky(g, w, h);
    rr(g, 60, 90, 880, 290, 6); fillStroke(g, lin(g, 0, 90, 0, 380, [[0, '#e6e9f0'], [1, '#b7bfd0']]), OUT, 9);
    snowRoof(g, [[50, 96], [950, 96], [950, 76], [50, 76]]);
    rr(g, 300, 30, 400, 80, 14); fillStroke(g, '#e2453c', OUT, 8);
    g.fillStyle = '#fff'; g.font = 'bold 54px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('MEGA MALL', 500, 72);
    for (let k = 0; k < 7; k++) { rr(g, 100 + k * 120, 160, 80, 120, 6); fillStroke(g, lin(g, 0, 160, 0, 280, [[0, '#cfe7ff'], [1, '#8fb6dd']]), OUT, 6); }
    rr(g, 430, 290, 140, 90, 6); fillStroke(g, '#5b6b8c', OUT, 7);
    groundSnow(g, w, h, 372);
  },
  runway(g, w, h) {
    sky(g, w, h);
    groundSnow(g, w, h, 300);
    // control tower
    rr(g, 120, 120, 70, 230, 4); fillStroke(g, '#cfd6e3', OUT, 8); rr(g, 85, 60, 140, 70, 10); fillStroke(g, lin(g, 0, 60, 0, 130, [[0, '#9fd3ff'], [1, '#4a90d9']]), OUT, 8); snowRoof(g, [[80, 64], [230, 64], [230, 46], [80, 46]]);
    g.fillStyle = '#e2453c'; ell(g, 155, 36, 10, 10); g.fill();
    // plane
    g.save(); g.translate(620, 250);
    g.beginPath(); g.ellipse(0, 0, 260, 44, 0, 0, Math.PI * 2); fillStroke(g, lin(g, 0, -44, 0, 44, [[0, '#ffffff'], [1, '#c9d3e3']]), OUT, 8);
    g.beginPath(); g.moveTo(-40, 10); g.lineTo(-140, 110); g.lineTo(-80, 110); g.lineTo(60, 14); g.closePath(); fillStroke(g, '#dfe6f1', OUT, 7);
    g.beginPath(); g.moveTo(-200, -10); g.lineTo(-250, -110); g.lineTo(-200, -110); g.lineTo(-140, -20); g.closePath(); fillStroke(g, '#2f6fd6', OUT, 7);
    g.fillStyle = '#2f6fd6'; for (let k = 0; k < 9; k++) { ell(g, -120 + k * 34, -8, 9, 11); g.fill(); }
    g.fillStyle = '#2f3a5a'; ell(g, 228, -6, 24, 14); g.fill();
    rr(g, -150, 30, 90, 10, 4); g.fillStyle = '#fff'; g.fill();
    g.restore();
    g.fillStyle = '#ffd23f'; for (let k = 0; k < 10; k++) { ell(g, 40 + k * 100, 360, 8, 8); g.fill(); }
  }
};
// The picture above a lot: house, shop, mall... `i` picks the variant.
export function backdrop(kind, i, w, h) {
  return sprite('bd:' + kind + ':' + i, 1000, 400, (g, W, H) => DRAW_PLACE[kind](g, W, H, i), w, h);
}

// The ground under the snow: driveway, sidewalk, parking, runway, park (master 600 x 800).
export function ground(kind, w, h) {
  return sprite('gr:' + kind, 600, 800, (g, W, H) => {
    if (kind === 'park') { g.fillStyle = lin(g, 0, 0, 0, H, [[0, '#7aa35a'], [1, '#5c8a44']]); g.fillRect(0, 0, W, H); g.fillStyle = 'rgba(40,80,30,0.35)'; for (let k = 0; k < 400; k++) { g.fillRect(Math.random() * W, Math.random() * H, 3, 10); } return; }
    if (kind === 'shop') {
      g.fillStyle = '#b9b1a8'; g.fillRect(0, 0, W, H);
      g.strokeStyle = '#8f867c'; g.lineWidth = 6; for (let y = 0; y < H; y += 60) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); for (let x = (y / 60) % 2 * 60; x < W; x += 120) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 60); g.stroke(); } }
      return;
    }
    const base = kind === 'runway' ? '#4b4f5c' : '#5e6370';
    g.fillStyle = base; g.fillRect(0, 0, W, H);
    for (let k = 0; k < 3000; k++) { g.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.08)'; g.fillRect(Math.random() * W, Math.random() * H, 4, 4); }
    if (kind === 'mall') { g.strokeStyle = '#ffd23f'; g.lineWidth = 12; for (let x = 0; x <= W; x += 150) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H * 0.38); g.moveTo(x, H * 0.62); g.lineTo(x, H); g.stroke(); } }
    if (kind === 'runway') { g.fillStyle = '#f5f5f5'; for (let y = 30; y < H; y += 140) g.fillRect(W / 2 - 14, y, 28, 80); for (let x = 30; x < W; x += 50) { g.fillRect(x, 10, 26, 60); g.fillRect(x, H - 70, 26, 60); } }
    if (kind === 'house' || kind === 'house2') { g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 5; g.beginPath(); g.moveTo(0, H * 0.5); g.lineTo(W, H * 0.5); g.stroke(); }
  }, w, h);
}

// Equipment drawn on the lot in the empire stage
export function equipSprite(level, size) { return icon(level === 2 ? 'plow' : 'blower', size); }

// Friend n's look: the first ten are hand-picked, later friends get new coat/hat colors.
const TINTS = ['#e84393', '#00b894', '#0984e3', '#fdcb6e', '#6c5ce7', '#e17055', '#00cec9', '#d63031', '#a29bfe', '#55efc4'];
export function friendLook(n) {
  const b = LOOKS[1 + (n % 10)];
  if (n < 10) return b;
  return { ...b, coat: TINTS[(n * 3) % 10], hatColor: TINTS[(n * 7 + 1) % 10], scarf: TINTS[(n + 5) % 10] };
}
