// The canvas: the lot you're on (building, ground, snow tiles), the kid, the crew, Yuki,
// and all the juice (puffs, coins, pops, falling snow, shake). Also the drift reveal and the ending.
import * as A from './art.js';
import * as E from './econ.js';
import * as G from './game.js';
import { sfx } from './audio.js';
import { buzz } from './run.js';

const { COLS, ROWS, TILES, PLACE } = E;
const cv = document.getElementById('scene');
const g = cv.getContext('2d');
let W = 0, H = 0, dpr = 1;
export const L = { tile: 40, gx: 0, gy: 0, band: 100 };

export function resize() {
  const r = cv.getBoundingClientRect();
  dpr = Math.min(2, window.devicePixelRatio || 1);
  W = Math.max(1, r.width); H = Math.max(1, r.height);
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  L.band = Math.round(Math.min(H * 0.32, W * 0.4));
  const t = Math.floor(Math.min((W - 20) / COLS, (H - L.band - 10) / ROWS));
  L.tile = t; L.gx = Math.round((W - t * COLS) / 2); L.gy = L.band + Math.round((H - L.band - t * ROWS) / 2);
}

// ------------------------------------------------------------------ particles & effects
const parts = [], pops = [], flakes = [];
let shake = 0, neighbor = null, kidPose = 0, lastScoop = 0;
for (let i = 0; i < 70; i++) flakes.push({ x: Math.random(), y: Math.random(), s: 1 + Math.random() * 2.5, v: 0.03 + Math.random() * 0.05, w: Math.random() * 6 });

const tileXY = i => [L.gx + (i % COLS + 0.5) * L.tile, L.gy + (Math.floor(i / COLS) + 0.5) * L.tile];
export function addShake(v) { shake = Math.max(shake, v); }
function puff(x, y, n = 6, big = 1) {
  for (let k = 0; k < n; k++) parts.push({ k: 'puff', x, y, vx: (Math.random() - 0.5) * 120 * big, vy: -40 - Math.random() * 90 * big, r: (3 + Math.random() * 5) * big, life: 0.5 + Math.random() * 0.4, t: 0 });
}
function coins(x, y, n) { for (let k = 0; k < n; k++) parts.push({ k: 'coin', x, y, vx: (Math.random() - 0.5) * 220, vy: -180 - Math.random() * 200, life: 1 + Math.random() * 0.4, t: 0 }); }
function text(x, y, s, col = '#ffd23f', size = 22) { parts.push({ k: 'text', x, y, s, col, size, life: 1.3, t: 0 }); }
function hearts(x, y, n) { for (let k = 0; k < n; k++) parts.push({ k: 'heart', x: x + (Math.random() - 0.5) * 80, y, vx: (Math.random() - 0.5) * 60, vy: -60 - Math.random() * 60, life: 1.6, t: 0 }); }
function fireworks(x, y) { const col = ['#ff5a5a', '#ffd23f', '#4dd2ff', '#7dff6b', '#ff7eb6'][Math.floor(Math.random() * 5)]; for (let k = 0; k < 26; k++) { const a = k / 26 * Math.PI * 2; parts.push({ k: 'spark', x, y, vx: Math.cos(a) * 160, vy: Math.sin(a) * 160, col, life: 1.1, t: 0 }); } }

// ------------------------------------------------------------------ game events → effects
G.on('scoop', ({ i }) => {
  const [x, y] = tileXY(i); puff(x, y, 4); sfx.scoop(); kidPose ^= 1; lastScoop = performance.now();
  if (Math.random() < 0.25) buzz('light');
});
G.on('crewScoop', ({ i }) => { if (Math.random() < 0.3) { const [x, y] = tileXY(i); puff(x, y, 2, 0.7); } });
G.on('paid', ({ who, amount, view }) => {
  if (!view) return;
  const x = W / 2, y = L.gy + L.tile * ROWS / 2;
  coins(x, y, Math.min(18, 6 + Math.floor(Math.log10(amount + 1) * 3)));
  text(x, y - 20, '+$' + E.fmt(amount), '#ffd23f', 30);
  sfx.paid(); buzz('medium');
  if (who === 'you' || who === 'yuki') neighbor = { t: 0, look: (G.st().cur.l + (G.st().cur.p.length)) % A.NEIGHBOR_LOOKS.length };
  else neighbor = { t: 0, look: G.st().cur.l % A.NEIGHBOR_LOOKS.length, small: true };
});
G.on('found', ({ id, t, value, who, view }) => {
  if (!view) return;
  const [x, y] = tileXY(t);
  pops.push({ id, x, y, t: 0, life: 2.2 });
  if (value) text(x, y - 30, '+$' + E.fmt(value), '#ffd23f', 24);
  if (id === 'flake') { sfx.sparkle(); addShake(4); } else sfx.pop();
});
G.on('chest', ({ t, value }) => { const [x, y] = tileXY(t); pops.push({ id: 'chest', x, y, t: 0, chest: true, hits: 0, value }); sfx.pop(); addShake(3); });
G.on('snowfall', ({ view }) => { if (view) sfx.snowfall(); });

// tap on a frozen chest? returns true if it took the tap
export function tapChest(px, py) {
  const c = pops.find(p => p.chest && !p.open && Math.hypot(p.x - px, p.y - py) < L.tile * 0.9);
  if (!c) return false;
  c.hits++; c.wob = 0.25; sfx.crack(); addShake(3); buzz('light');
  for (let k = 0; k < 6; k++) parts.push({ k: 'ice', x: c.x, y: c.y, vx: (Math.random() - 0.5) * 260, vy: -100 - Math.random() * 160, life: 0.7, t: 0 });
  if (c.hits >= 3) {
    c.open = true; c.t = 0; c.life = 1.8;
    G.openChest(c.value); coins(c.x, c.y, 16); text(c.x, c.y - 40, '+$' + E.fmt(c.value), '#ffd23f', 30); sfx.paid(); sfx.sparkle(); buzz('heavy');
  }
  return true;
}
export const chestWaiting = () => pops.some(p => p.chest && !p.open);
export function clearPops() { pops.length = 0; neighbor = null; }

// ------------------------------------------------------------------ cutscenes: Yuki's stomp, the drift reveal, the ending
let stompAnim = null;
export function playStomp(onHit) {
  stompAnim = { t: 0, hit: false, onHit };
}
let reveal = null;
export const revealing = () => !!reveal;
export function playReveal(onDone) {
  reveal = { t: 0, stage: 0, onDone };
}
let ending = null;
export function playEnding(onDone) { ending = { t: 0, onDone, done: false }; }
export const inCutscene = () => !!reveal || !!(ending && !ending.done);

// drift progress messages
let driftStage = 0;
G.on('drift', ({ done }) => {
  if (done > 0.35 && driftStage < 1) { driftStage = 1; addShake(5); sfx.rumble(0.4); emitToast('The drift is... RUMBLING?!'); buzz('medium'); }
  if (done > 0.6 && driftStage < 2) { driftStage = 2; addShake(7); sfx.rumble(0.5); emitToast('Is that... FUR?! Keep digging!'); buzz('heavy'); }
});
let emitToast = () => {};
export function setToast(fn) { emitToast = fn; }

// ------------------------------------------------------------------ the kid
const pointer = { down: false, x: 0, y: 0 };
export function setPointer(down, x, y) { pointer.down = down; if (x != null) { pointer.x = x; pointer.y = y; } }

// ------------------------------------------------------------------ drawing
function cover(img, x, y, w, h) {
  // draw img to fill (x,y,w,h), cropping the top/sides as needed
  const s = Math.max(w / img.width, h / img.height);
  const sw = w / s, sh = h / s, sx = (img.width - sw) / 2, sy = (img.height - sh) * 0.5;
  g.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

export function frame(dt, now) {
  const s = G.st(), pid = s.cur.p, p = PLACE[pid], lot = G.curLot();
  const t = L.tile;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  let sx = 0, sy = 0;
  if (shake > 0) { sx = (Math.random() - 0.5) * shake * 2; sy = (Math.random() - 0.5) * shake * 2; shake = Math.max(0, shake - dt * 30); }
  g.save(); g.translate(sx, sy);

  // backdrop (master drawn at 1000x400, shrunk to the band, cached per size)
  const bw = Math.round(W * dpr), bh = Math.round(W * dpr * 0.4);
  const bd = A.backdrop(p.kind, s.cur.l, bw, bh);
  cover(bd, -4, -4, W + 8, L.band + 8);
  // lawn snow around the lot
  g.fillStyle = '#eef5fd'; g.fillRect(-4, L.band, W + 8, H - L.band + 8);
  g.fillStyle = 'rgba(160,190,225,0.35)'; g.fillRect(-4, L.band, W + 8, 4);
  // ground
  const gw = Math.round(t * COLS * dpr), gh = Math.round(t * ROWS * dpr);
  g.drawImage(A.ground(p.kind, gw, gh), L.gx, L.gy, t * COLS, t * ROWS);
  g.strokeStyle = 'rgba(40,50,80,0.25)'; g.lineWidth = 2; g.strokeRect(L.gx, L.gy, t * COLS, t * ROWS);

  // sleeping Yuki under the drift
  if (p.special && !reveal) {
    const done = 1 - G.left(lot) / (TILES * 3);
    g.save(); g.globalAlpha = Math.max(0, Math.min(1, (done - 0.3) / 0.35));
    const yh = t * ROWS * 0.72, img = A.yeti({ eyes: 'closed', mouth: 'smile', arms: 'down' }, Math.round(yh * dpr));
    g.drawImage(img, W / 2 - yh * 0.43, L.gy + t * ROWS * 0.14, yh * 6 / 7, yh);
    g.restore();
  }

  // the snow
  const fallAge = (now - (lot.fall || 0)) / 1000;
  const ts = Math.round(t * 1.32 * dpr);
  for (let i = 0; i < TILES; i++) {
    const d = lot.s[i]; if (!d) continue;
    const [x, y] = tileXY(i);
    let sc = 1;
    if (fallAge < 1.2) { const k = Math.max(0, Math.min(1, (fallAge - Math.floor(i / COLS) * 0.06) / 0.4)); sc = k; if (!k) continue; }
    const sz = t * 1.32 * sc;
    g.drawImage(A.snowTile(d, i % 7, ts), x - sz / 2, y - sz / 2 - t * 0.12 * d * sc, sz, sz);
  }
  // a hidden thing glints now and then when there's only a little snow over it
  if (lot.item && lot.s[lot.item.t] && lot.s[lot.item.t] <= 1 && (now / 1000) % 2.2 < 0.5) {
    const [x, y] = tileXY(lot.item.t), k = ((now / 1000) % 2.2) / 0.5;
    g.save(); g.globalAlpha = Math.sin(k * Math.PI); g.fillStyle = '#fff6b0';
    g.translate(x + t * 0.15, y - t * 0.3); g.rotate(k);
    for (let a = 0; a < 4; a++) { g.rotate(Math.PI / 2); g.beginPath(); g.moveTo(0, 0); g.lineTo(t * 0.06, t * 0.06); g.lineTo(0, t * 0.28); g.lineTo(-t * 0.06, t * 0.06); g.fill(); }
    g.restore();
  }

  // cleared: a little note until it snows again
  if (!p.special && G.left(lot) === 0 && !reveal) {
    const msg = lot.regrow > 0 ? `All clear! More snow in ${Math.ceil(lot.regrow)}s` : 'All clear!';
    g.font = `800 ${Math.round(t * 0.34)}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    const tw = g.measureText(msg).width + 24, ty = L.gy + t * ROWS * 0.5;
    g.fillStyle = 'rgba(25,40,80,0.75)'; g.beginPath(); g.roundRect(W / 2 - tw / 2, ty - t * 0.32, tw, t * 0.64, t * 0.32); g.fill();
    g.fillStyle = '#fff'; g.fillText(msg, W / 2, ty + 1);
  }

  // crew member on this lot
  const f = !p.special && G.friendAt(pid, s.cur.l);
  if (f) {
    const lv = s.places[pid].equip, ch = t * 1.6;
    let fx, fy;
    if (G.left(lot) > 0) { const i = Math.min(TILES - 1, lot.wi); [fx, fy] = tileXY(i); fx -= t * 0.55; fy -= t * 0.35; }
    else { fx = L.gx + t * 0.7; fy = L.gy + t * ROWS - ch * 0.55; }
    const pose = G.left(lot) > 0 ? ((now / 180 | 0) % 2 ? 'dig1' : 'dig0') : 'wave';
    const img = A.person(A.friendLook(f.look), pose, Math.round(ch * dpr));
    g.drawImage(img, fx - ch * 0.385, fy - ch * 0.5, ch * 400 / 520, ch);
    if (lv && G.left(lot) > 0) { const es = t * 0.9; g.drawImage(A.equipSprite(lv, Math.round(es * dpr)), fx + t * 0.15, fy - es * 0.1, es, es); }
    nameTag(f.name + ' Lv' + f.lvl, fx, fy - ch * 0.55);
  }

  // pops: things coming out of the snow
  for (let k = pops.length - 1; k >= 0; k--) {
    const o = pops[k]; o.t += dt;
    if (o.chest) {
      const sz = t * 1.4, wob = o.wob > 0 ? Math.sin(o.t * 60) * 0.15 : 0; if (o.wob > 0) o.wob -= dt;
      g.save(); g.translate(o.x, o.y - Math.min(1, o.t * 4) * t * 0.3); g.rotate(wob);
      g.drawImage(A.item('chest', Math.round(sz * dpr), !!o.open), -sz / 2, -sz / 2, sz, sz);
      if (!o.open) { g.fillStyle = '#fff'; g.strokeStyle = '#1b2a55'; g.lineWidth = 4; g.font = `900 ${Math.round(t * 0.32)}px system-ui, sans-serif`; g.textAlign = 'center'; const msg = 'TAP! ' + (3 - o.hits); g.strokeText(msg, 0, -sz * 0.55); g.fillText(msg, 0, -sz * 0.55); }
      g.restore();
      if (o.open && o.t > o.life) pops.splice(k, 1);
      continue;
    }
    const k2 = o.t / o.life; if (k2 >= 1) { pops.splice(k, 1); continue; }
    const rise = Math.min(1, o.t * 3), sz = t * (0.6 + 0.7 * Math.min(1, o.t * 4)) * (o.id === 'flake' ? 1.4 : 1);
    g.save(); g.globalAlpha = k2 > 0.8 ? (1 - k2) / 0.2 : 1;
    let ox = o.x, oy = o.y - rise * t * 0.9;
    if (o.id === 'penguin') { ox += Math.sin(o.t * 8) * 4 + o.t * t * 0.6; }
    if (o.id === 'flake') g.rotate(0);
    g.translate(ox, oy); if (o.id === 'flake') g.rotate(o.t * 2);
    if (o.id === 'flake' || o.id === 'penguin') { g.fillStyle = 'rgba(255,240,160,0.5)'; g.beginPath(); g.arc(0, 0, sz * 0.7, 0, Math.PI * 2); g.fill(); }
    g.drawImage(A.item(o.id, Math.round(sz * dpr)), -sz / 2, -sz / 2, sz, sz);
    g.restore();
  }

  // the kid (you)
  if (!p.special || !reveal) {
    const ch = t * 1.75;
    let kx, ky, pose;
    const digging = pointer.down && now - lastScoop < 250;
    if (pointer.down) { kx = pointer.x - t * 0.6; ky = pointer.y - t * 0.55; pose = digging ? (kidPose ? 'dig1' : 'dig0') : 'dig0'; }
    else { kx = L.gx + t * COLS - t * 0.55; ky = L.gy + t * ROWS - ch * 0.45; pose = G.left(lot) === 0 && !p.special ? 'cheer' : 'wave'; }
    const img = A.person(0, pose, Math.round(ch * dpr));
    g.drawImage(img, kx - ch * 0.385, ky - ch * 0.5, ch * 400 / 520, ch);
  }

  // the neighbor says thanks
  if (neighbor) {
    neighbor.t += dt;
    const k = neighbor.t, nh = L.band * 0.75, up = Math.min(1, k * 4) * (k > 1.8 ? Math.max(0, 1 - (k - 1.8) * 4) : 1);
    if (k > 2.1) neighbor = null;
    else {
      const nx = W * 0.5, ny = L.band + 4 - nh * 0.5 * up;
      g.save(); g.beginPath(); g.rect(0, 0, W, L.band + 2); g.clip();
      g.drawImage(A.person(A.NEIGHBOR_LOOKS[neighbor.look], 'cheer', Math.round(nh * dpr)), nx - nh * 0.385, ny - nh * 0.5 + nh * 0.5 * (1 - up), nh * 400 / 520, nh);
      g.restore();
      if (up > 0.5 && !neighbor.small) bubble(['Thank you!', 'Wow, so clean!', 'Great job, kiddo!', 'You\'re the best!'][neighbor.look], nx + nh * 0.3, L.band * 0.28);
    }
  }

  // Yuki's stomp
  if (stompAnim) {
    const a = stompAnim; a.t += dt;
    const yh = t * ROWS * 0.8, drop = Math.min(1, a.t / 0.35);
    const y = L.gy + t * ROWS * 0.1 - (1 - drop * drop) * (yh + L.gy);
    if (drop >= 1 && !a.hit) {
      a.hit = true; addShake(12); sfx.stomp(); buzz('heavy');
      for (let i = 0; i < TILES; i++) if (lot.s[i]) { const [x2, y2] = tileXY(i); puff(x2, y2, 3, 1.6); }
      a.onHit && a.onHit();
    }
    const img = A.yeti({ eyes: a.t > 0.35 ? 'happy' : 'open', mouth: 'open', arms: a.t < 0.5 ? 'up' : 'down', scarf: true }, Math.round(yh * dpr));
    g.save(); g.globalAlpha = a.t > 1.1 ? Math.max(0, 1 - (a.t - 1.1) * 3) : 1;
    g.drawImage(img, W / 2 - yh * 0.43, y, yh * 6 / 7, yh); g.restore();
    if (a.t > 1.45) stompAnim = null;
  }

  // the drift reveal
  if (reveal) drawReveal(dt, lot);
  if (ending) drawEnding(dt);

  // particles
  for (let k = parts.length - 1; k >= 0; k--) {
    const q = parts[k]; q.t += dt; if (q.t >= q.life) { parts.splice(k, 1); continue; }
    const a = 1 - q.t / q.life;
    if (q.k === 'text') {
      g.globalAlpha = Math.min(1, a * 2); g.font = `900 ${q.size}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = 5; g.strokeStyle = '#1b2a55'; const yy = q.y - q.t * 50; g.strokeText(q.s, q.x, yy); g.fillStyle = q.col; g.fillText(q.s, q.x, yy); g.globalAlpha = 1; continue;
    }
    q.x += q.vx * dt; q.y += q.vy * dt;
    if (q.k === 'puff') { q.vy += 160 * dt; g.globalAlpha = a; g.fillStyle = '#fff'; g.beginPath(); g.arc(q.x, q.y, q.r * (1.4 - a * 0.4), 0, Math.PI * 2); g.fill(); }
    else if (q.k === 'coin') { q.vy += 600 * dt; g.globalAlpha = Math.min(1, a * 3); const cs = t * 0.42; g.drawImage(A.coin(Math.round(cs * dpr)), q.x - cs / 2, q.y - cs / 2, cs, cs); }
    else if (q.k === 'ice') { q.vy += 500 * dt; g.globalAlpha = a; g.fillStyle = '#bfe6ff'; g.fillRect(q.x - 4, q.y - 4, 8, 8); }
    else if (q.k === 'heart') { g.globalAlpha = Math.min(1, a * 2); g.fillStyle = '#ff5a8a'; heart(q.x, q.y, 10); }
    else if (q.k === 'spark') { q.vy += 120 * dt; q.vx *= 0.98; g.globalAlpha = a; g.fillStyle = q.col; g.beginPath(); g.arc(q.x, q.y, 3.5, 0, Math.PI * 2); g.fill(); }
    g.globalAlpha = 1;
  }

  // falling snow
  g.fillStyle = 'rgba(255,255,255,0.9)';
  for (const fl of flakes) {
    fl.y += fl.v * dt; fl.x += Math.sin(now / 1000 + fl.w) * 0.0006;
    if (fl.y > 1.02) { fl.y = -0.02; fl.x = Math.random(); }
    g.beginPath(); g.arc(fl.x * W, fl.y * H, fl.s, 0, Math.PI * 2); g.fill();
  }
  g.restore();
}

function heart(x, y, r) { g.beginPath(); g.moveTo(x, y + r * 0.9); g.bezierCurveTo(x - r * 1.6, y - r * 0.2, x - r * 0.6, y - r * 1.4, x, y - r * 0.4); g.bezierCurveTo(x + r * 0.6, y - r * 1.4, x + r * 1.6, y - r * 0.2, x, y + r * 0.9); g.fill(); }
function nameTag(s, x, y) {
  g.font = `800 ${Math.max(11, Math.round(L.tile * 0.24))}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  const w = g.measureText(s).width + 12, h = Math.max(16, L.tile * 0.34);
  g.fillStyle = 'rgba(25,40,80,0.8)'; g.beginPath(); g.roundRect(x - w / 2, y - h / 2, w, h, h / 2); g.fill();
  g.fillStyle = '#fff'; g.fillText(s, x, y + 1);
}
function bubble(s, x, y) {
  g.font = `800 ${Math.max(13, Math.round(L.tile * 0.3))}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  const w = g.measureText(s).width + 20, h = Math.max(24, L.tile * 0.55);
  const bx = Math.min(W - w / 2 - 6, x + w / 2);
  g.fillStyle = '#fff'; g.strokeStyle = '#1b2a55'; g.lineWidth = 3;
  g.beginPath(); g.roundRect(bx - w / 2, y - h / 2, w, h, 12); g.fill(); g.stroke();
  g.fillStyle = '#1b2a55'; g.fillText(s, bx, y + 1);
}

function drawReveal(dt, lot) {
  const r = reveal, t = L.tile; r.t += dt;
  const cx = W / 2, gy = L.gy, gh = t * ROWS;
  // 0..1.4s: the rest of the drift shakes and blows away
  if (r.t < 1.4) {
    addShake(4 + r.t * 6); if (Math.random() < dt * 6) sfx.rumble(0.5);
    if (Math.random() < dt * 25) { const idx = lot.s.findIndex(d => d > 0); if (idx >= 0) { lot.s[idx] = 0; const [x, y] = tileXY(idx); puff(x, y, 5, 1.4); } }
  } else if (r.stage === 0) { r.stage = 1; lot.s.fill(0); for (let k = 0; k < 40; k++) puff(cx + (Math.random() - 0.5) * W, gy + Math.random() * gh, 2, 2); addShake(14); sfx.rumble(0.7); buzz('heavy'); }
  // he rises
  const rise = Math.max(0, Math.min(1, (r.t - 1.4) / 0.7));
  const bounce = rise < 1 ? 0.6 + 0.5 * Math.sin(rise * Math.PI * 0.5) : 1 + 0.06 * Math.max(0, Math.sin((r.t - 2.1) * 10)) * Math.max(0, 1 - (r.t - 2.1) * 2);
  let v = { eyes: 'closed', mouth: 'smile', arms: 'down' };
  if (r.t > 2.4) v = { eyes: 'open', mouth: 'open', arms: 'up' };
  if (r.t > 3.7) v = { eyes: 'happy', mouth: 'smile', arms: 'down' };
  if (r.t > 2.4 && r.stage === 1) { r.stage = 2; sfx.roar(); addShake(16); buzz('heavy'); for (let k = 0; k < 30; k++) puff(cx, gy + gh * 0.5, 2, 2.5); }
  if (r.t > 3.7 && r.stage === 2) { r.stage = 3; sfx.chirp(); hearts(cx, gy + gh * 0.3, 14); }
  const yh = gh * 0.95 * bounce;
  if (r.t > 1.1) g.drawImage(A.yeti(v, Math.round(gh * 0.95 * dpr)), cx - yh * 0.43, gy + gh - yh * 0.98, yh * 6 / 7, yh);
  if (r.t > 2.4 && r.t < 3.7) { g.font = `900 ${Math.round(t * 0.7)}px system-ui, sans-serif`; g.textAlign = 'center'; g.lineWidth = 7; g.strokeStyle = '#1b2a55'; g.fillStyle = '#fff'; g.strokeText('YAWWWN!', cx, gy + t * 0.6); g.fillText('YAWWWN!', cx, gy + t * 0.6); }
  if (r.t > 4.6 && r.stage === 3) { r.stage = 4; const d = r.onDone; reveal = null; d && d(); }
}

function drawEnding(dt) {
  const e = ending; e.t += dt;
  const t = L.tile, gh = t * ROWS;
  if (Math.random() < dt * 3) { fireworks(W * (0.15 + Math.random() * 0.7), L.band * (0.3 + Math.random() * 0.6)); sfx.pop(); }
  // Yuki's family pops up out of the snow, one by one
  const fam = [[0.22, 0.55, 0.6], [0.5, 0.8, 1.0], [0.78, 0.5, 1.4]];
  for (const [fx, sc, at] of fam) {
    if (e.t < at) continue;
    const k = Math.min(1, (e.t - at) / 0.4), yh = gh * 0.55 * sc * (k < 1 ? 0.5 + 0.6 * k : 1);
    if (k < 1 && !e['p' + at]) { e['p' + at] = 1; sfx.pop(); addShake(6); puff(W * fx, L.gy + gh * 0.8, 10, 2); }
    g.drawImage(A.yeti({ eyes: 'happy', mouth: e.t % 1 < 0.5 ? 'open' : 'smile', arms: e.t % 0.8 < 0.4 ? 'up' : 'down', scarf: true }, Math.round(gh * 0.55 * dpr)), W * fx - yh * 0.43, L.gy + gh * 0.92 - yh, yh * 6 / 7, yh);
  }
  if (e.t > 2.6 && !e.done) { e.done = true; e.onDone && e.onDone(); }
  if (e.t > 9) ending = null;
}
