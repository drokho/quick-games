// THE CAMP SCENE: the camp as a place you look at. A night camp in the game's tilted view: the lab,
// the workshop, the board by the fire, tents, the people you've saved standing round the fire,
// empty outlines and lanterns for the ones who aren't here, and the helipad as the way out.
// It only draws: everything it shows comes from one plain data object (see `set`), and every tap
// goes back through `onTap(id, detail)`. Nothing here reads the save or knows the game's rules.
// How to call it is in under-the-snow/CLAUDE.md, "Camp scene and desk panels".
import { hasIcon, iconEl } from '../../core/icons.js';
import './camp.css';
import { figureCanvasPose, lookOf, LOOKS } from '../../party/figure.js';
import { el } from '../ui.js';

const K = 0.62;                       // the game's tilt: a circle on the ground is this tall
const UW = 390;                       // the scene is laid out 390 units wide
const MIN_UH = 470;                   // ...and never fewer units tall than this (wider screens get margins)
const FPS = 30;
export const STAGE_AT = [1, 4, 8];    // people saved at which the camp steps up a stage (0..3)
export const stageOf = n => STAGE_AT.filter(v => n >= v).length;

const cv = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };
const lerp = (a, b, t) => a + (b - a) * t;
const rnd = seed => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const facingOf = (dx, dy) => ((Math.round(Math.atan2(dx, dy) / (Math.PI / 4)) % 8) + 8) % 8;

// ---- props: each is drawn big on its own canvas, then reduced into the scene --------------------
function prop(w, h, M, draw) { const c = cv(w * M, h * M), x = c.getContext('2d'); x.scale(M, M); x.lineJoin = 'round'; x.lineCap = 'round'; draw(x); return { c, w, h }; }
function snowCap(x, pts, lip) {          // a slab of snow lying on a roof: pale top, blue underside, a soft lip
  x.beginPath(); pts.forEach((p, i) => (i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1]))); x.closePath();
  const g = x.createLinearGradient(0, pts[1][1], 0, pts[0][1] + lip); g.addColorStop(0, '#f2f7fc'); g.addColorStop(0.7, '#cbd9ea'); g.addColorStop(1, '#8ea5c2');
  x.fillStyle = g; x.fill();
}
// a cabin seen from the front and a little above. o: { wall, wall2, glow, door, built, kind }
function cabin(M, o) {
  const W = 132, H = 118;
  return prop(W, H, M, x => {
    const L = 12, R = W - 12, top = 46, bot = H - 10;
    if (!o.built) {                      // not built yet: a snowed-in frame and a stack of timber
      x.fillStyle = 'rgba(20,30,48,.35)'; x.beginPath(); x.ellipse(W / 2, bot + 2, 56, 9, 0, 0, 7); x.fill();
      x.strokeStyle = '#3a2e24'; x.lineWidth = 4;
      for (const px of [L + 4, W / 2, R - 4]) { x.beginPath(); x.moveTo(px, bot); x.lineTo(px, top + 6); x.stroke(); }
      x.beginPath(); x.moveTo(L + 4, top + 8); x.lineTo(R - 4, top + 8); x.moveTo(L + 4, top + 34); x.lineTo(R - 4, top + 34); x.stroke();
      x.fillStyle = '#4a3a2c'; for (let i = 0; i < 4; i++) x.fillRect(L + 14 + i * 3, bot - 8 - i * 5, 54 - i * 6, 5);
      x.fillStyle = '#dbe6f2'; for (const px of [L + 4, W / 2, R - 4]) { x.beginPath(); x.ellipse(px, top + 5, 5, 2.4, 0, 0, 7); x.fill(); }
      x.beginPath(); x.ellipse(L + 38, bot - 25, 24, 4, 0, 0, 7); x.fill();
      return;
    }
    // ground shadow and the drift it sits in
    x.fillStyle = 'rgba(16,26,44,.4)'; x.beginPath(); x.ellipse(W / 2 + 6, bot + 1, 62, 10, 0, 0, 7); x.fill();
    // the wall: logs, darker under the eave
    const wg = x.createLinearGradient(0, top, 0, bot); wg.addColorStop(0, o.wall2); wg.addColorStop(0.25, o.wall); wg.addColorStop(1, o.wall2);
    x.fillStyle = wg; x.fillRect(L, top, R - L, bot - top);
    x.strokeStyle = 'rgba(0,0,0,.28)'; x.lineWidth = 1;
    for (let y = top + 7; y < bot; y += 7) { x.beginPath(); x.moveTo(L, y); x.lineTo(R, y); x.stroke(); }
    x.strokeStyle = 'rgba(255,255,255,.06)'; for (let y = top + 3.5; y < bot; y += 7) { x.beginPath(); x.moveTo(L, y); x.lineTo(R, y); x.stroke(); }
    x.fillStyle = 'rgba(0,0,0,.25)'; for (const px of [L, R - 5]) x.fillRect(px, top, 5, bot - top);          // corner posts
    x.fillStyle = 'rgba(0,0,0,.32)'; x.fillRect(L, top, R - L, 9);
    // the door, a step, a small lamp over it
    const dx = o.kind === 'lab' ? 84 : 86, dw = 22, dh = 40;
    x.fillStyle = '#15100c'; x.fillRect(dx - 2, bot - dh - 2, dw + 4, dh + 2);
    const dg = x.createLinearGradient(dx, 0, dx + dw, 0); dg.addColorStop(0, o.door); dg.addColorStop(1, '#1c1410'); x.fillStyle = dg; x.fillRect(dx, bot - dh, dw, dh);
    x.strokeStyle = 'rgba(0,0,0,.4)'; for (let i = 1; i < 4; i++) { x.beginPath(); x.moveTo(dx + i * dw / 4, bot - dh); x.lineTo(dx + i * dw / 4, bot); x.stroke(); }
    x.fillStyle = '#d6b25a'; x.beginPath(); x.arc(dx + 4, bot - dh / 2, 1.4, 0, 7); x.fill();
    // the window: frame, panes, glow
    const wx = 26, wy = top + 16, ww = 38, wh = 24;
    x.fillStyle = '#120d0a'; x.fillRect(wx - 3, wy - 3, ww + 6, wh + 6);
    const gg = x.createLinearGradient(0, wy, 0, wy + wh); gg.addColorStop(0, o.glow[0]); gg.addColorStop(1, o.glow[1]); x.fillStyle = gg; x.fillRect(wx, wy, ww, wh);
    x.fillStyle = 'rgba(255,255,255,.28)'; x.beginPath(); x.moveTo(wx + 3, wy + wh); x.lineTo(wx + 15, wy); x.lineTo(wx + 22, wy); x.lineTo(wx + 10, wy + wh); x.fill();
    x.strokeStyle = '#120d0a'; x.lineWidth = 2; x.beginPath(); x.moveTo(wx + ww / 2, wy); x.lineTo(wx + ww / 2, wy + wh); x.moveTo(wx, wy + wh / 2); x.lineTo(wx + ww, wy + wh / 2); x.stroke();
    x.fillStyle = '#e9f0f8'; x.beginPath(); x.ellipse(wx + ww / 2, wy + wh + 4, ww / 2 + 4, 3, 0, 0, 7); x.fill();   // snow on the sill
    if (o.kind === 'workshop') {         // a workbench under the window, tools on the wall
      x.fillStyle = '#2a1f18'; x.fillRect(18, bot - 16, 52, 5); x.fillRect(22, bot - 11, 3, 11); x.fillRect(63, bot - 11, 3, 11);
      x.strokeStyle = '#9aa6b4'; x.lineWidth = 1.6; x.beginPath(); x.moveTo(70, top + 16); x.lineTo(70, top + 30); x.moveTo(75, top + 16); x.lineTo(75, top + 27); x.stroke();
      x.fillStyle = '#9aa6b4'; x.fillRect(67.5, top + 13, 5, 4); x.beginPath(); x.arc(75, top + 15, 2.6, 0, 7); x.fill();
    } else {                             // lab: a dish of instruments, a cable
      x.strokeStyle = '#1a2230'; x.lineWidth = 1.4; x.beginPath(); x.moveTo(72, top + 12); x.quadraticCurveTo(76, top + 34, 70, bot - 4); x.stroke();
      x.fillStyle = '#2b3646'; x.fillRect(66, bot - 14, 10, 14); x.fillStyle = o.glow[0]; x.fillRect(68, bot - 11, 2.4, 2.4); x.fillStyle = '#ff6a4a'; x.fillRect(72, bot - 11, 2.4, 2.4);
    }
    // the roof: a slab going back and up, thick with snow, icicles off the eave
    x.fillStyle = '#241a14'; x.beginPath(); x.moveTo(2, top + 3); x.lineTo(W - 2, top + 3); x.lineTo(W - 18, 14); x.lineTo(18, 14); x.fill();
    snowCap(x, [[0, top], [20, 10], [W - 20, 10], [W, top], [W - 3, top + 5], [3, top + 5]], 6);
    x.fillStyle = 'rgba(255,255,255,.55)'; x.beginPath(); x.moveTo(24, 13); x.lineTo(W - 30, 13); x.lineTo(W - 44, 22); x.lineTo(34, 24); x.fill();
    x.fillStyle = '#dfeaf6'; x.beginPath(); x.moveTo(0, top);
    for (let i = 0; i <= 12; i++) { const px = i * W / 12; x.quadraticCurveTo(px - W / 24, top + 7 + (i % 3) * 1.6, px, top + 3 + (i % 2)); } x.lineTo(W, top - 3); x.lineTo(0, top - 3); x.fill();
    x.fillStyle = 'rgba(214,232,250,.85)'; for (let i = 0; i < 9; i++) { const px = 9 + i * 13.4 + (i % 2) * 3, l = 4 + ((i * 7) % 5) * 1.7; x.beginPath(); x.moveTo(px - 1.2, top + 5); x.lineTo(px + 1.2, top + 5); x.lineTo(px, top + 5 + l); x.fill(); }
    if (o.kind === 'lab') {              // a mast with a red light (the light itself is drawn live)
      x.strokeStyle = '#8a97a8'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(100, 16); x.lineTo(100, -2 + 4); x.moveTo(94, 6); x.lineTo(106, 6); x.moveTo(96, 10); x.lineTo(104, 10); x.stroke();
    } else {                             // workshop: a stove pipe
      x.fillStyle = '#2b2f36'; x.fillRect(96, 2, 8, 18); x.fillStyle = '#3d434c'; x.fillRect(94, 1, 12, 3); x.fillStyle = '#e9f0f8'; x.beginPath(); x.ellipse(100, 1, 6.5, 2, 0, 0, 7); x.fill();
    }
    // the drift against the wall
    x.fillStyle = '#c3d3e6'; x.beginPath(); x.moveTo(L - 8, bot + 3); x.quadraticCurveTo(L + 14, bot - 8, L + 46, bot - 1); x.quadraticCurveTo(L + 70, bot + 3, dx - 6, bot + 1); x.lineTo(dx - 6, bot + 5); x.lineTo(L - 8, bot + 5); x.fill();
    x.beginPath(); x.ellipse(R - 2, bot + 1, 12, 4, 0, 0, 7); x.fill();
  });
}
function tent(M, col, col2, cross) {
  const W = 70, H = 52;
  return prop(W, H, M, x => {
    x.fillStyle = 'rgba(16,26,44,.38)'; x.beginPath(); x.ellipse(W / 2 + 5, H - 6, 33, 6, 0, 0, 7); x.fill();
    const ax = 30, ay = 7, bl = 4, br = 56, by = H - 8, back = 66;
    x.fillStyle = col2; x.beginPath(); x.moveTo(ax, ay); x.lineTo(ax + 16, ay + 3); x.lineTo(back, by - 5); x.lineTo(br, by); x.fill();      // the far side, in shade
    const g = x.createLinearGradient(bl, 0, br, 0); g.addColorStop(0, col); g.addColorStop(1, col2);
    x.fillStyle = g; x.beginPath(); x.moveTo(ax, ay); x.lineTo(br, by); x.lineTo(bl, by); x.fill();
    x.strokeStyle = 'rgba(0,0,0,.25)'; x.lineWidth = 0.8; x.beginPath(); x.moveTo(ax, ay); x.lineTo(ax, by); x.stroke();
    x.fillStyle = '#131a26'; x.beginPath(); x.moveTo(ax, ay + 15); x.lineTo(ax + 9, by); x.lineTo(ax - 9, by); x.fill();                    // the way in
    x.fillStyle = 'rgba(255,196,110,.55)'; x.beginPath(); x.moveTo(ax, ay + 24); x.lineTo(ax + 5, by); x.lineTo(ax - 5, by); x.fill();         // a lamp inside
    if (cross) { x.fillStyle = '#d2262b'; x.fillRect(ax + 13.5, ay + 20, 3.4, 11); x.fillRect(ax + 9.7, ay + 23.8, 11, 3.4); }
    x.fillStyle = '#eef4fa'; x.beginPath(); x.moveTo(ax, ay - 1); x.lineTo(ax + 17, ay + 2); x.lineTo(ax + 30, ay + 22); x.quadraticCurveTo(ax + 18, ay + 17, ax + 9, ay + 13); x.quadraticCurveTo(ax, ay + 9, ax - 8, ay + 14); x.lineTo(ax - 12, ay + 19); x.fill();
    x.strokeStyle = 'rgba(220,230,242,.5)'; x.lineWidth = 0.7; x.beginPath(); x.moveTo(ax - 14, ay + 22); x.lineTo(0, by + 2); x.moveTo(back - 6, by - 20); x.lineTo(W, by - 2); x.stroke();
    x.fillStyle = '#c3d3e6'; x.beginPath(); x.ellipse(bl + 10, by + 1, 14, 3, 0, 0, 7); x.ellipse(br - 4, by + 1, 12, 3, 0, 0, 7); x.fill();
  });
}
function board(M) {
  const W = 66, H = 54;
  return prop(W, H, M, x => {
    x.fillStyle = 'rgba(16,26,44,.36)'; x.beginPath(); x.ellipse(W / 2 + 3, H - 4, 30, 4.5, 0, 0, 7); x.fill();
    x.fillStyle = '#3a2a1e'; x.fillRect(8, 14, 4, H - 18); x.fillRect(W - 12, 14, 4, H - 18);
    x.fillStyle = '#5a4230'; x.fillRect(4, 12, W - 8, 28); x.fillStyle = '#7b5d40'; x.fillRect(6, 14, W - 12, 24);
    const pg = [[9, 16, 11, 14, -0.05], [22, 17, 10, 13, 0.06], [34, 16, 11, 9, -0.03], [34, 27, 11, 9, 0.04], [47, 16, 10, 14, 0.05]];
    for (const [px, py, w, h, r] of pg) { x.save(); x.translate(px + w / 2, py + h / 2); x.rotate(r); x.fillStyle = '#efe6cf'; x.fillRect(-w / 2, -h / 2, w, h); x.fillStyle = 'rgba(60,50,40,.55)'; for (let i = 0; i < 3; i++) x.fillRect(-w / 2 + 1.5, -h / 2 + 2.5 + i * 2.6, w - 3 - (i % 2) * 2, 0.9); x.fillStyle = '#c4372f'; x.beginPath(); x.arc(0, -h / 2 + 1, 1, 0, 7); x.fill(); x.restore(); }
    x.fillStyle = '#2c2018'; x.beginPath(); x.moveTo(0, 13); x.lineTo(W, 13); x.lineTo(W - 6, 6); x.lineTo(6, 6); x.fill();
    x.fillStyle = '#eef4fa'; x.beginPath(); x.moveTo(-1, 11); x.quadraticCurveTo(W / 2, -1, W + 1, 11); x.lineTo(W - 5, 6); x.lineTo(5, 6); x.fill();
    x.fillStyle = '#c3d3e6'; x.beginPath(); x.ellipse(10, H - 3, 8, 2.4, 0, 0, 7); x.ellipse(W - 10, H - 3, 8, 2.4, 0, 0, 7); x.fill();
  });
}
function crates(M, n) {
  const W = 64, H = 34, cols = ['#3fd0c0', '#e58a3a', '#9aa6b4', '#7d6a52'];
  return prop(W, H, M, x => {
    const one = (px, py, w, h, c) => { x.fillStyle = 'rgba(16,26,44,.35)'; x.beginPath(); x.ellipse(px + w / 2 + 2, py + h, w / 2 + 2, 3, 0, 0, 7); x.fill(); x.fillStyle = '#3b2c20'; x.fillRect(px, py, w, h); x.fillStyle = '#54402e'; x.fillRect(px + 1.2, py + 1.2, w - 2.4, h - 2.4); x.strokeStyle = 'rgba(0,0,0,.35)'; x.lineWidth = 0.8; x.beginPath(); x.moveTo(px, py + h / 2); x.lineTo(px + w, py + h / 2); x.stroke(); x.fillStyle = c; x.fillRect(px + 2, py - 2.5, w - 4, 4); x.fillStyle = 'rgba(255,255,255,.7)'; x.fillRect(px + 1, py - 3.6, w * 0.6, 1.3); };
    one(2, 16, 18, 14, cols[0]); if (n > 1) one(22, 19, 17, 12, cols[1]); if (n > 2) one(41, 16, 18, 14, cols[2]); if (n > 3) one(12, 4, 16, 12, cols[3]);
  });
}
function helipad(M) {
  const W = 150, H = 100;
  return prop(W, H, M, x => {
    const cx = W / 2, cy = 58, rx = 68, ry = rx * K;
    x.fillStyle = 'rgba(12,20,34,.5)'; x.beginPath(); x.ellipse(cx, cy + 5, rx + 4, ry + 4, 0, 0, 7); x.fill();
    const g = x.createLinearGradient(0, cy - ry, 0, cy + ry); g.addColorStop(0, '#2a3546'); g.addColorStop(1, '#161e2b'); x.fillStyle = g; x.beginPath(); x.ellipse(cx, cy, rx, ry, 0, 0, 7); x.fill();
    x.strokeStyle = '#e9b21c'; x.lineWidth = 3; x.beginPath(); x.ellipse(cx, cy, rx - 12, ry - 8, 0, 0, 7); x.stroke();
    x.save(); x.translate(cx, cy); x.scale(1, K); x.fillStyle = '#e9b21c'; x.fillRect(-13, -15, 6, 30); x.fillRect(7, -15, 6, 30); x.fillRect(-13, -3, 26, 6); x.restore();
    x.fillStyle = '#dbe6f2'; for (const a of [0.5, 1.3, 2.4, 3.6, 4.4, 5.6]) { x.beginPath(); x.ellipse(cx + Math.cos(a) * (rx - 2), cy + Math.sin(a) * (ry - 1), 9, 3, 0, 0, 7); x.fill(); }
    // the helicopter, parked
    x.fillStyle = 'rgba(0,0,0,.4)'; x.beginPath(); x.ellipse(cx + 4, cy + 4, 38, 9, 0, 0, 7); x.fill();
    x.strokeStyle = '#0d131c'; x.lineWidth = 1.8; x.beginPath(); x.moveTo(cx - 26, cy + 2); x.lineTo(cx + 18, cy + 2); x.moveTo(cx - 16, cy + 2); x.lineTo(cx - 14, cy - 8); x.moveTo(cx + 8, cy + 2); x.lineTo(cx + 6, cy - 8); x.stroke();
    x.fillStyle = '#1b2533'; x.beginPath(); x.moveTo(cx + 10, cy - 20); x.lineTo(cx + 62, cy - 24); x.lineTo(cx + 62, cy - 20); x.lineTo(cx + 12, cy - 12); x.fill();                         // tail boom
    x.beginPath(); x.moveTo(cx + 56, cy - 34); x.lineTo(cx + 64, cy - 34); x.lineTo(cx + 62, cy - 18); x.lineTo(cx + 56, cy - 20); x.fill();
    const bg = x.createLinearGradient(0, cy - 30, 0, cy - 4); bg.addColorStop(0, '#34445a'); bg.addColorStop(1, '#141c28'); x.fillStyle = bg; x.beginPath(); x.ellipse(cx - 4, cy - 16, 26, 13, 0, 0, 7); x.fill();
    x.fillStyle = '#7fb4e6'; x.beginPath(); x.ellipse(cx - 17, cy - 18, 10, 8, -0.2, 0, 7); x.fill(); x.fillStyle = 'rgba(255,255,255,.5)'; x.beginPath(); x.ellipse(cx - 20, cy - 21, 4, 2.2, -0.5, 0, 7); x.fill();
    x.fillStyle = '#d2262b'; x.fillRect(cx - 2, cy - 14, 16, 2.4);
    x.fillStyle = '#0d131c'; x.fillRect(cx - 5, cy - 33, 3, 6);
    x.fillStyle = '#e9f0f8'; x.beginPath(); x.ellipse(cx - 2, cy - 28.5, 15, 2.2, 0, Math.PI, 0); x.fill();
  });
}
function pine(M, s, shade) {
  const W = 40, H = 70;
  return prop(W, H, M, x => {
    x.fillStyle = '#1c1410'; x.fillRect(W / 2 - 2, H - 10, 4, 10);
    for (let i = 0; i < 4; i++) {
      const y0 = 6 + i * 13, hw = 8 + i * 4.2, h = 22;
      x.fillStyle = shade ? '#0e1c26' : ['#14303a', '#123039', '#102a33', '#0e262e'][i]; x.beginPath(); x.moveTo(W / 2, y0 - 6); x.lineTo(W / 2 + hw, y0 + h); x.lineTo(W / 2 - hw, y0 + h); x.fill();
      if (!shade) { x.fillStyle = 'rgba(226,238,250,.85)'; x.beginPath(); x.moveTo(W / 2, y0 - 6); x.lineTo(W / 2 + hw * 0.55, y0 + h * 0.55); x.quadraticCurveTo(W / 2 + 1, y0 + h * 0.3, W / 2 - hw * 0.5, y0 + h * 0.6); x.fill(); }
    }
  });
}
function small(M, kind) {               // the small things a growing camp gathers
  const W = 44, H = 64;
  return prop(W, H, M, x => {
    const sh = (rx = 16) => { x.fillStyle = 'rgba(16,26,44,.35)'; x.beginPath(); x.ellipse(W / 2 + 2, H - 4, rx, 3.6, 0, 0, 7); x.fill(); };
    if (kind === 'wood') { sh(18); for (let r = 0; r < 3; r++) for (let i = 0; i < 4 - r; i++) { const px = 8 + i * 8 + r * 4, py = H - 9 - r * 6.5; x.fillStyle = '#4a3423'; x.beginPath(); x.arc(px, py, 4, 0, 7); x.fill(); x.fillStyle = '#b8895a'; x.beginPath(); x.arc(px, py, 2.6, 0, 7); x.fill(); } x.fillStyle = '#eef4fa'; x.beginPath(); x.ellipse(W / 2, H - 27, 12, 3, 0, 0, 7); x.fill(); }
    if (kind === 'lamp') { sh(6); x.fillStyle = '#2b221a'; x.fillRect(W / 2 - 1.5, H - 40, 3, 36); x.fillRect(W / 2 - 1.5, H - 40, 9, 2.4); x.fillStyle = '#1b1612'; x.fillRect(W / 2 + 4, H - 38, 7, 9); x.fillStyle = '#ffd98a'; x.fillRect(W / 2 + 5.2, H - 36.6, 4.6, 6); x.fillStyle = '#eef4fa'; x.beginPath(); x.ellipse(W / 2 + 7.5, H - 38.5, 5, 1.6, 0, 0, 7); x.fill(); }
    if (kind === 'tower') { sh(14); x.strokeStyle = '#3a2e24'; x.lineWidth = 2.4; x.beginPath(); x.moveTo(10, H - 4); x.lineTo(15, 22); x.moveTo(34, H - 4); x.lineTo(29, 22); x.moveTo(11, H - 18); x.lineTo(33, H - 34); x.moveTo(33, H - 18); x.lineTo(11, H - 34); x.stroke(); x.fillStyle = '#4a3a2c'; x.fillRect(9, 16, 26, 8); x.fillStyle = '#2a2018'; x.fillRect(11, 6, 2, 10); x.fillRect(31, 6, 2, 10); x.fillStyle = '#31241b'; x.beginPath(); x.moveTo(6, 7); x.lineTo(38, 7); x.lineTo(33, 1); x.lineTo(11, 1); x.fill(); x.fillStyle = '#eef4fa'; x.beginPath(); x.ellipse(22, 2, 14, 2.6, 0, 0, 7); x.fill(); x.fillStyle = '#ffd98a'; x.fillRect(19.5, 10, 5, 5); }
    if (kind === 'gen') { sh(15); x.fillStyle = '#2b3646'; x.fillRect(8, H - 22, 28, 17); x.fillStyle = '#3d4c5e'; x.fillRect(10, H - 20, 24, 6); x.fillStyle = '#e9b21c'; x.fillRect(12, H - 11, 8, 3); x.fillStyle = '#3fd0c0'; x.fillRect(28, H - 18, 3, 3); x.fillStyle = '#1b2029'; x.fillRect(30, H - 30, 4, 9); x.fillStyle = '#eef4fa'; x.beginPath(); x.ellipse(20, H - 22.5, 11, 2.2, 0, 0, 7); x.fill(); }
    if (kind === 'rack') { sh(15); x.strokeStyle = '#3a2e24'; x.lineWidth = 2.2; x.beginPath(); x.moveTo(8, H - 4); x.lineTo(8, H - 34); x.lineTo(36, H - 34); x.lineTo(36, H - 4); x.stroke(); for (let i = 0; i < 4; i++) { x.fillStyle = ['#3fd0c0', '#e58a3a', '#b48ae8', '#e9b21c'][i]; x.fillRect(11 + i * 6.2, H - 32, 4.4, 9 + (i % 2) * 3); } x.fillStyle = '#eef4fa'; x.beginPath(); x.ellipse(22, H - 35, 15, 2.2, 0, 0, 7); x.fill(); }
    if (kind === 'flag') { sh(5); x.fillStyle = '#8a97a8'; x.fillRect(W / 2 - 1, 4, 2, H - 8); }
    if (kind === 'seat') { sh(13); x.fillStyle = '#4a3423'; x.beginPath(); x.ellipse(W / 2, H - 8, 13, 4.6, 0, 0, 7); x.fill(); x.fillStyle = '#6a4c33'; x.beginPath(); x.ellipse(W / 2, H - 10, 13, 4.2, 0, 0, 7); x.fill(); x.fillStyle = '#eef4fa'; x.beginPath(); x.ellipse(W / 2 - 3, H - 11, 7, 1.8, 0, 0, 7); x.fill(); }
  });
}
// a soft round light, drawn once and laid on with changing strength
function glow(r, col) { const c = cv(r * 2, r * 2), x = c.getContext('2d'), g = x.createRadialGradient(r, r, 0, r, r, r); g.addColorStop(0, col.replace('A', '.9')); g.addColorStop(0.35, col.replace('A', '.38')); g.addColorStop(1, col.replace('A', '0')); x.fillStyle = g; x.fillRect(0, 0, r * 2, r * 2); return c; }

// ---- the scene ----------------------------------------------------------------------------------
// createCamp({ onTap }) -> { el, set(data), start(), stop(), destroy(), spots(), people(), info() }
export function createCamp(opts = {}) {
  const tap = (id, detail) => { if (opts.onTap) opts.onTap(id, detail); };
  let data = null, L = null, raf = 0, running = false, last = 0, t = 0, built = false, ro = null;
  const back = el('canvas', { class: 'campBack', 'aria-hidden': 'true' }), live = el('canvas', { class: 'campLive', 'aria-hidden': 'true' });
  const spotBtn = {}, label = {};
  const NAMES = { lab: 'Lab', workshop: 'Workshop', board: 'Board', helipad: 'Helipad' };
  const spots = el('div', { class: 'campSpots' }, Object.keys(NAMES).map(id => (spotBtn[id] = el('button', { class: 'campSpot', 'data-spot': id, type: 'button', onclick: e => { const who = e.clientX || e.clientY ? nearest(e, 15) : null; if (who) tap('person', who); else tap(id); } },
    (label[id] = el('span', { class: 'campLabel' }, el('b', { text: NAMES[id] }), el('i', { class: 'campBang', 'aria-hidden': 'true', text: '!' })))))));
  const chips = el('button', { class: 'campParts', type: 'button', 'aria-label': 'Parts', onclick: () => tap('parts') });
  const count = el('p', { class: 'campCount', 'aria-live': 'polite' });
  const view = el('div', { class: 'campView' }, back, live, spots, chips, count);
  const belt = el('div', { class: 'campBelt' }), fly = el('button', { class: 'campFly', type: 'button', onclick: () => tap('fly') });
  const bar = el('div', { class: 'campBar' }, belt, fly);
  const root = el('div', { class: 'camp' }, view, bar);
  const stats = { ms: 0, frames: 0, worst: 0, pics: 0, picMs: 0, staticMs: 0 };

  // ---- people's pictures: made a couple a frame, kept by look | facing | frame | pose | size ----
  const pics = new Map(); let picBudget = 0;
  function pic(kind, facing, frame, pose, key) {
    const sp = LOOKS[kind] || lookOf(kind), px = L.figPx, id = kind + '|' + facing + '|' + frame + '|' + key + '|' + px;
    let p = pics.get(id); if (p) return p;
    if (picBudget <= 0) { for (const f of [0, 1, 7, 2, 6, 3, 5, 4]) { p = pics.get(kind + '|' + ((facing + f) % 8) + '|s||' + px); if (p) return p; } return null; }
    picBudget--; const t0 = performance.now();
    try { p = figureCanvasPose(sp, facing, frame, pose, px); } catch (e) { p = null; }
    stats.pics++; stats.picMs += performance.now() - t0;
    if (p) pics.set(id, p); return p;
  }

  // ---- layout: where everything stands, in scene units, for this size of screen ----------------
  function layout() {
    const w = view.clientWidth, h = view.clientHeight; if (!w || !h) return null;
    const dpr = Math.min(2, window.devicePixelRatio || 1), u = Math.min(w / UW, h / MIN_UH), UH = h / u, ox = (w - UW * u) / 2;
    const horizon = Math.max(88, Math.min(190, UH * 0.26)), base = horizon + 112, fireY = lerp(base, UH, UH < 560 ? 0.36 : 0.34), padY = UH - 62, rowY = UH - 34;
    const zt = base + 10, zb = Math.max(zt + 60, padY - 78), zy = f => lerp(zt, zb, f);
    return { w, h, dpr, u, UH, ox, horizon, base, fireY, padY, rowY, zy, figPx: Math.max(0.5, Math.round(1.2 * u * dpr * 8) / 8), M: Math.max(4, Math.min(8, Math.ceil(u * dpr * 2))),
      lab: { x: 76, y: base }, workshop: { x: 312, y: base + 6 }, board: { x: 172, y: base + 34 }, fire: { x: 196, y: fireY }, pad: { x: 300, y: padY },
      tents: [[60, 0.26, 0], [334, 0.3, 1], [40, 0.74, 2], [96, 0.6, 0], [296, 0.62, 1], [352, 0.84, 2], [16, 0.46, 1]].map(([x, f, c]) => ({ x, y: zy(f), c })) };
  }
  const saved = () => (data ? data.people.filter(p => p.state === 'saved') : []);
  const has = up => !!(data && data.upgrades && data.upgrades.includes(up));

  // ---- who stands where -------------------------------------------------------------------------
  let actors = [], ghosts = [], walker = null, nextWalk = 6;
  function place() {
    const here = saved(), byId = new Map(data.people.map(p => [p.id, p])), F = L.fire, B = data.buildings || {};
    actors = []; ghosts = [];
    const stations = [];
    if (B.lab && B.lab.built !== false) stations.push({ kinds: ['sci', 'scientist'], x: L.lab.x + 26, y: L.lab.y + 12, facing: 1, pose: 'stand' });
    if (B.workshop && B.workshop.built !== false) stations.push({ kinds: ['mech', 'mechanic'], x: L.workshop.x - 34, y: L.workshop.y + 10, facing: 3, pose: 'work' });
    stations.push({ kinds: ['pilot'], x: L.pad.x - 78, y: L.pad.y - 8, facing: 2, pose: 'stand' });
    const ring = [], used = new Set();
    // people go to their own place of work only once the fire has company without them
    const grown = q => !(LOOKS[q.kind] || {}).child; let spare = here.filter(grown).length - 3;
    for (const s of stations) { const p = spare > 0 && here.find(q => s.kinds.includes(q.kind) && !used.has(q.id)); if (p) { spare--; used.add(p.id); actors.push({ p, x: s.x, y: s.y, facing: s.facing, pose: s.pose, home: s }); } }
    // families stand together: a child goes beside its relative, not in the ring's order
    const kids = here.filter(p => !used.has(p.id) && p.with && byId.get(p.with) && byId.get(p.with).state === 'saved' && (LOOKS[p.kind] || {}).child);
    for (const k of kids) used.add(k.id);
    for (const p of here) if (!used.has(p.id)) ring.push(p);
    // round the fire, leaving the side nearest you open so the fire is never hidden
    // (more than ten: a second, wider ring behind the first, so nobody stands on anybody)
    const n = ring.length, n1 = n > 10 ? Math.ceil(n * 0.42) : n, rx = 42 + Math.min(n1, 10) * 2.4;
    L.wide = n > n1 ? rx * 1.62 * 1.07 : 0;
    ring.forEach((p, i) => {
      const outer = i >= n1, k = outer ? i - n1 : i, m = outer ? n - n1 : n1, r = outer ? rx * 1.62 : rx;
      const a = Math.PI * 2 * ((outer ? 0.16 : 0.11) + (outer ? 0.68 : 0.78) * (k + 0.5) / m), x = F.x + Math.sin(a) * r * (k % 2 ? 1.07 : 0.95), y = F.y + Math.cos(a) * r * K * (k % 2 ? 1.07 : 0.95) + 3;
      actors.push({ p, x, y, facing: facingOf(F.x - x, (F.y - y) / K), pose: i % 3 === 1 ? 'cold' : 'stand', ring: true });
    });
    for (const k of kids) { const par = actors.find(a => a.p.id === k.with); if (par) actors.push({ p: k, x: par.x + (par.x < F.x ? -13 : 13), y: par.y + 5, facing: facingOf(F.x - par.x, (F.y - par.y) / K), pose: 'stand', kid: true }); }
    // the ones who aren't here: beside a relative who is, otherwise in the row by the edge
    // (someone marked `far`, on a level you can't reach yet, is only counted: "+N further up")
    const rowOf = p => p.state !== 'saved' && !(p.with && actors.some(a => a.p.id === p.with));
    const near = data.people.filter(p => rowOf(p) && !p.far), room = Math.max(3, Math.floor((L.pad.x - 112) / 15) + 1), shown = new Set(near.slice(0, room).map(p => p.id));
    let row = 0; const gap = Math.min(25, (L.pad.x - 112) / Math.max(1, shown.size - 1));
    L.rowMore = data.people.filter(p => rowOf(p) && !shown.has(p.id)).length;
    for (const p of data.people) {
      if (p.state === 'saved') continue;
      const rel = p.with && actors.find(a => a.p.id === p.with);
      if (rel) ghosts.push({ p, x: rel.x + (rel.x < F.x ? -14 : 14), y: rel.y + 4, small: !!(LOOKS[p.kind] || {}).child });
      else if (shown.has(p.id)) { ghosts.push({ p, x: 26 + row * gap, y: L.rowY - (row % 2) * 3, small: !!(LOOKS[p.kind] || {}).child }); row++; }
    }
    L.rowN = row; walker = null; nextWalk = t + 4;
  }

  // ---- the still layer: sky, mountains, trees, snow, paths, buildings, tents --------------------
  function drawBack() {
    const t0 = performance.now(), { w, h, dpr, u, UH, ox, horizon, M } = L, n = saved().length, st = stageOf(n), B = data.buildings || {};
    back.width = live.width = Math.round(w * dpr); back.height = live.height = Math.round(h * dpr);
    const x = back.getContext('2d'); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    const sky = x.createLinearGradient(0, 0, 0, horizon * u); sky.addColorStop(0, '#0a1322'); sky.addColorStop(0.6, '#172640'); sky.addColorStop(1, '#2c4262'); x.fillStyle = sky; x.fillRect(0, 0, w, horizon * u + 2);
    x.setTransform(u * dpr, 0, 0, u * dpr, ox * dpr, 0);
    const X0 = -ox / u, X1 = UW + ox / u, r = rnd(7);
    for (let i = 0; i < 90; i++) { const sx = lerp(X0, X1, r()), sy = r() * horizon * 0.86, s = 0.35 + r() * 0.75; x.fillStyle = `rgba(226,236,255,${0.25 + r() * 0.6})`; x.fillRect(sx, sy, s, s); }
    // the moon and its halo
    const mx = 318, my = Math.max(34, horizon * 0.34);
    x.drawImage(glow(64, 'rgba(190,214,255,A)'), mx - 70, my - 70, 140, 140);
    x.fillStyle = '#dfe8f4'; x.beginPath(); x.arc(mx, my, 15, 0, 7); x.fill(); x.fillStyle = 'rgba(150,168,196,.7)'; for (const [a, b, c] of [[-5, -3, 3.4], [5, 4, 2.6], [3, -7, 1.8], [-3, 7, 1.6]]) { x.beginPath(); x.arc(mx + a, my + b, c, 0, 7); x.fill(); }
    // far mountains, then nearer ones
    const ridge = (y0, amp, col, seed, snow) => { const q = rnd(seed), pts = []; for (let px = X0 - 20; px <= X1 + 40; px += 34) pts.push([px + q() * 14, y0 - q() * amp]); x.fillStyle = col; x.beginPath(); x.moveTo(X0 - 20, horizon + 4); for (const p of pts) x.lineTo(p[0], p[1]); x.lineTo(X1 + 40, horizon + 4); x.fill(); if (snow) { x.fillStyle = snow; for (let i = 1; i < pts.length - 1; i++) if (pts[i][1] < pts[i - 1][1] && pts[i][1] < pts[i + 1][1]) { const p = pts[i]; x.beginPath(); x.moveTo(p[0], p[1]); x.lineTo(p[0] + 12, p[1] + 13); x.lineTo(p[0] + 4, p[1] + 10); x.lineTo(p[0] - 2, p[1] + 15); x.lineTo(p[0] - 11, p[1] + 12); x.fill(); } } };
    ridge(horizon - 26, 46, '#1a2a44', 11, 'rgba(170,192,224,.5)'); ridge(horizon - 6, 30, '#132036', 23, 'rgba(150,172,206,.35)');
    // the ground: moonlit snow, darker towards you, with long soft drifts
    const g = x.createLinearGradient(0, horizon, 0, UH); g.addColorStop(0, '#6f89ad'); g.addColorStop(0.35, '#4f688c'); g.addColorStop(1, '#263852'); x.fillStyle = g; x.fillRect(X0 - 2, horizon, X1 - X0 + 4, UH - horizon + 2);
    const d = rnd(5); for (let i = 0; i < 16; i++) { const dy = lerp(horizon + 14, UH, d()), dx = lerp(X0, X1, d()), rw = 60 + d() * 120; x.fillStyle = `rgba(190,210,236,${0.04 + d() * 0.07})`; x.beginPath(); x.ellipse(dx, dy, rw, rw * 0.07, 0, 0, 7); x.fill(); x.fillStyle = `rgba(14,24,42,${0.05 + d() * 0.06})`; x.beginPath(); x.ellipse(dx + 8, dy + rw * 0.07, rw * 0.9, rw * 0.05, 0, 0, 7); x.fill(); }
    // the tree line
    const put = (p, cx, by, sc = 1) => x.drawImage(p.c, cx - p.w * sc / 2, by - p.h * sc, p.w * sc, p.h * sc);
    const far = pine(M, 1, true), near = pine(M, 1, false), q = rnd(3);
    for (let px = X0 - 10; px < X1 + 20; px += 15) put(far, px + q() * 8, horizon + 6 + q() * 5, 0.5 + q() * 0.25);
    for (let px = X0 - 4; px < X1 + 24; px += 27) put(near, px + q() * 12, horizon + 22 + q() * 10, 0.72 + q() * 0.4);
    // trodden paths between the fire and where people go
    const F = L.fire, path = (ax, ay, bx, by, wd) => { x.strokeStyle = 'rgba(18,30,52,.24)'; x.lineWidth = wd; x.lineCap = 'round'; x.beginPath(); x.moveTo(ax, ay); x.quadraticCurveTo((ax + bx) / 2 + (by - ay) * 0.08, (ay + by) / 2, bx, by); x.stroke(); x.strokeStyle = 'rgba(200,218,240,.07)'; x.lineWidth = 1.2; x.stroke(); };
    path(F.x, F.y, L.lab.x + 28, L.lab.y + 6, 13); path(F.x, F.y, L.workshop.x - 22, L.workshop.y + 6, 13); path(F.x, F.y, L.pad.x - 20, L.pad.y - 30, 13); path(F.x, F.y - 20, L.board.x, L.board.y + 2, 9);
    // pools of light on the snow (the fire's own pool is drawn live so it can flicker)
    if (B.lab && B.lab.built !== false) x.drawImage(glow(64, 'rgba(70,214,200,A)'), L.lab.x - 70, L.lab.y - 22, 150, 150 * 0.42);
    if (B.workshop && B.workshop.built !== false) x.drawImage(glow(64, 'rgba(255,176,84,A)'), L.workshop.x - 86, L.workshop.y - 24, 170, 170 * 0.42);
    // everything that stands on the ground, back to front
    const things = [];
    const labOn = !B.lab || B.lab.built !== false, shopOn = !B.workshop || B.workshop.built !== false;
    things.push({ y: L.lab.y, p: cabin(M, { kind: 'lab', built: labOn, wall: '#3d4c5e', wall2: '#27323f', door: '#2a3442', glow: ['#a8fff2', '#3fd0c0'] }), x: L.lab.x, dy: 10 });
    things.push({ y: L.workshop.y, p: cabin(M, { kind: 'workshop', built: shopOn, wall: '#6a4a30', wall2: '#46301f', door: '#3a2616', glow: ['#fff0b0', '#f2a516'] }), x: L.workshop.x, dy: 10 });
    things.push({ y: L.board.y, p: board(M), x: L.board.x, dy: 4 });
    if (shopOn) things.push({ y: L.workshop.y + 14, p: crates(M, 1 + st), x: L.workshop.x - 70, dy: 2 });
    const tcol = [['#c4372f', '#7d201b'], ['#2f6fc0', '#1b3f73'], ['#d9972a', '#8a5a12']], clear = L.wide ? L.tents.filter(tn => Math.abs(tn.x - L.fire.x) > L.wide + 26 || Math.abs(tn.y - L.fire.y) > L.wide * K + 30) : L.tents, nt = Math.min(clear.length, UH < 520 ? 5 : 7, 1 + Math.ceil(n / 2));
    L.tentAt = clear.slice(0, nt);   // (a big crowd round the fire takes the ground the nearest tents stood on)
    L.tentAt.forEach((tn, i) => things.push({ y: tn.y, p: i === 2 && has('pack') ? tent(M, '#eef2f6', '#aebccd', true) : tent(M, ...tcol[tn.c]), x: tn.x, dy: 8 }));
    if (has('pack') && nt < 3) things.push({ y: L.zy(0.74), p: tent(M, '#eef2f6', '#aebccd', true), x: 40, dy: 8 });
    if (st >= 1) things.push({ y: F.y - 34, p: small(M, 'wood'), x: F.x + 74, dy: 4 });
    if (st >= 2) { things.push({ y: F.y + 30, p: small(M, 'seat'), x: F.x - 62, dy: 4 }); things.push({ y: F.y + 36, p: small(M, 'seat'), x: F.x + 58, dy: 4 }); }
    L.lamps = [];
    if (st >= 2) for (const [lx, ly] of [[F.x - 84, F.y - 30], [F.x + 96, F.y + 6]]) { things.push({ y: ly, p: small(M, 'lamp'), x: lx, dy: 4 }); L.lamps.push([lx + 7.5, ly - 34]); }
    if (st >= 3) { for (const f of [0.35, 0.7]) { const lx = lerp(F.x, L.pad.x - 20, f) + 22, ly = lerp(F.y, L.pad.y - 30, f); things.push({ y: ly, p: small(M, 'lamp'), x: lx, dy: 4 }); L.lamps.push([lx + 7.5, ly - 34]); } things.push({ y: L.lab.y - 34, p: small(M, 'tower'), x: 214, dy: 4, sc: 1.2 }); things.push({ y: L.lab.y + 2, p: small(M, 'flag'), x: 150, dy: 4 }); L.flag = [150, L.lab.y - 54]; L.towerLamp = [214, L.lab.y - 92]; } else { L.flag = null; L.towerLamp = null; }
    if (has('tools')) things.push({ y: L.lab.y + 12, p: small(M, 'gen'), x: L.lab.x - 54, dy: 4 });
    if (has('slot')) things.push({ y: L.workshop.y + 16, p: small(M, 'rack'), x: L.workshop.x + 58, dy: 4 });
    const known = ['pack', 'tools', 'slot'], extra = (data.upgrades || []).filter(v => !known.includes(v)).length;
    for (let i = 0; i < Math.min(3, extra); i++) things.push({ y: L.workshop.y + 22 + i * 3, p: crates(M, 2 + i), x: L.workshop.x + 10 + i * 20, dy: 2, sc: 0.8 });
    things.push({ y: L.pad.y, p: helipad(M), x: L.pad.x, dy: 42 });
    things.sort((a, b) => a.y - b.y);
    for (const th of things) put(th.p, th.x, th.y + th.dy, th.sc || 1);
    // the fire's stones and logs
    x.fillStyle = 'rgba(12,20,34,.4)'; x.beginPath(); x.ellipse(F.x, F.y + 2, 20, 20 * K, 0, 0, 7); x.fill();
    for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; x.fillStyle = i % 2 ? '#5b6676' : '#465264'; x.beginPath(); x.ellipse(F.x + Math.cos(a) * 15, F.y + Math.sin(a) * 15 * K, 3.6, 2.6, 0, 0, 7); x.fill(); }
    x.strokeStyle = '#3a2a1c'; x.lineWidth = 4; x.lineCap = 'round'; x.beginPath(); x.moveTo(F.x - 10, F.y + 2); x.lineTo(F.x + 10, F.y - 3); x.moveTo(F.x - 10, F.y - 3); x.lineTo(F.x + 10, F.y + 2); x.stroke();
    x.strokeStyle = '#6a4a30'; x.lineWidth = 1.2; x.beginPath(); x.moveTo(F.x - 9, F.y + 1); x.lineTo(F.x + 9, F.y - 4); x.stroke();
    // the row of people still out there gets its heading
    if (L.rowN || L.rowMore) { x.font = '800 8px system-ui, sans-serif'; x.fillStyle = 'rgba(214,226,244,.62)'; x.textAlign = 'left'; if ('letterSpacing' in x) x.letterSpacing = '1.4px'; x.fillText('STILL OUT THERE' + (L.rowMore ? (L.rowN ? `  +${L.rowMore} FURTHER UP` : `: ${L.rowMore} FURTHER UP`) : ''), 14, L.rowN ? L.rowY - 52 : L.rowY - 14); }
    // a vignette so the eye stays on the fire
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    const v = x.createRadialGradient(w / 2, (F.y * u), h * 0.25, w / 2, F.y * u, h * 0.85); v.addColorStop(0, 'rgba(6,10,20,0)'); v.addColorStop(1, 'rgba(6,10,20,.5)'); x.fillStyle = v; x.fillRect(0, 0, w, h);
    stats.staticMs = performance.now() - t0; built = true;
    // buttons over the buildings: never smaller than 64 CSS pixels either way
    const box = (id, cx, cy, bw, bh, ly) => { const W2 = Math.max(64, bw * u), H2 = Math.max(64, bh * u), b = spotBtn[id]; b.style.left = ox + cx * u - W2 / 2 + 'px'; b.style.top = cy * u - H2 / 2 + 'px'; b.style.width = W2 + 'px'; b.style.height = H2 + 'px'; label[id].style.top = (ly - cy) * u + H2 / 2 + 'px'; };
    box('lab', L.lab.x - 5, L.lab.y - 44, 114, 104, L.lab.y - 112); box('workshop', L.workshop.x, L.workshop.y - 40, 128, 104, L.workshop.y - 108);
    box('board', L.board.x, L.board.y - 22, 66, 56, L.board.y - 62); box('helipad', L.pad.x, L.pad.y - 12, 140, 92, L.pad.y - 62);
  }

  // ---- the moving layer ---------------------------------------------------------------------------
  const flakes = Array.from({ length: 46 }, (_, i) => ({ x: (i * 97) % 430, y: (i * 61) % 800, r: 0.5 + (i % 4) * 0.28, v: 14 + (i % 5) * 7, w: 5 + (i % 3) * 4 }));
  const puffs = [], embers = [], sparks = [];
  let gFire = null, gTeal = null, gLamp = null, gRed = null;
  function person(x, a, now) {
    const pose = a.pose === 'cold' ? { cold: 1 } : a.pose === 'work' ? { work: 1 } : {};
    const frame = a.walk ? Math.floor(a.walk.d / 3.4) % 12 : a.pose === 'work' ? 'k' + Math.round(Math.sin(now * 5 + a.x) * 3) : 's';
    const p = pic(a.p.kind, a.look != null ? a.look : a.facing, frame, pose, a.pose === 'cold' ? 'c' : a.pose === 'work' ? 'w' : ''); if (!p) return;
    const s = 1 / (L.u * L.dpr) , w = p.cv.width * s, h = p.cv.height * s, br = a.walk ? 1 : 1 + Math.sin(now * 1.9 + a.x * 0.7) * 0.012, sh = a.pose === 'cold' ? Math.sin(now * 31 + a.x) * 0.25 : 0;
    x.drawImage(p.cv, a.x - p.ox * s + sh, a.y - p.oy * s * br, w, h * br);
    a.sx = a.x; a.sy = a.y - 20;
  }
  let x = null;
  function ghost(gh, now) {
    const s = gh.small ? 0.72 : 1, gx = gh.x, gy = gh.y, taken = gh.p.state === 'taken';
    x.save(); x.translate(gx, gy); x.scale(s, s);
    x.setLineDash([2.6, 2.4]); x.lineWidth = 1.1; x.strokeStyle = taken ? 'rgba(255,170,150,.75)' : 'rgba(200,216,240,.6)';
    // (the height of the figures now that bodies are 20% shorter: BODY_SHORTEN in party/figure.js)
    x.beginPath(); x.arc(0, -29.5, 4.6, 0, 7); x.stroke();
    x.beginPath(); x.moveTo(-6.5, -23.5); x.quadraticCurveTo(0, -26, 6.5, -23.5); x.lineTo(7.5, -10); x.lineTo(3.6, -10); x.lineTo(3.6, 0); x.lineTo(-3.6, 0); x.lineTo(-3.6, -10); x.lineTo(-7.5, -10); x.closePath(); x.stroke();
    x.setLineDash([]); x.restore();
    if (taken) {                         // a lantern kept lit for someone who was dragged away
      const f = 0.75 + Math.sin(now * 7 + gx) * 0.12 + Math.sin(now * 13 + gx * 2) * 0.08;
      x.globalAlpha = 0.55 * f; x.drawImage(gLamp, gx + 9 - 16, gy - 5 - 16, 32, 32); x.globalAlpha = 1;
      x.fillStyle = '#1b1612'; x.fillRect(gx + 6.6, gy - 8, 4.8, 8); x.fillStyle = `rgba(255,214,130,${0.8 * f + 0.2})`; x.fillRect(gx + 7.5, gy - 6.6, 3, 5); x.strokeStyle = '#1b1612'; x.lineWidth = 0.7; x.beginPath(); x.arc(gx + 9, gy - 8.6, 1.8, Math.PI, 0); x.stroke();
    } else { x.fillStyle = 'rgba(200,216,240,.55)'; x.font = '800 7px system-ui, sans-serif'; x.textAlign = 'center'; x.fillText('?', gx, gy - 17 * s); }
    gh.sx = gx; gh.sy = gy - 18;
  }
  function frame(now) {
    raf = running ? requestAnimationFrame(frame) : 0;
    if (!running || !L || !data) return;
    if (now - last < 1000 / FPS - 3) return;
    const dt = Math.min(0.1, (now - last) / 1000 || 0.033); last = now; t += dt;
    const t0 = performance.now(), { u, dpr, ox, UH } = L, F = L.fire, n = saved().length, st = stageOf(n), B = data.buildings || {};
    if (!built) drawBack();
    picBudget = 2;
    x = live.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, live.width, live.height); x.setTransform(u * dpr, 0, 0, u * dpr, ox * dpr, 0);
    gFire = gFire || glow(64, 'rgba(255,168,72,A)'); gTeal = gTeal || glow(40, 'rgba(90,240,222,A)'); gLamp = gLamp || glow(32, 'rgba(255,200,110,A)'); gRed = gRed || glow(16, 'rgba(255,80,60,A)');
    const big = Math.min(1, n / 9), fl = 0.82 + Math.sin(t * 9) * 0.07 + Math.sin(t * 23.7) * 0.06 + Math.sin(t * 3.1) * 0.05;
    // light on the snow: the fire's pool, the lamps, the lab's window when something new is waiting
    if (n > 0) { const R = (110 + big * 60) * (0.96 + fl * 0.05); x.globalAlpha = 0.72 * fl; x.drawImage(gFire, F.x - R, F.y - R * K, R * 2, R * 2 * K); x.globalAlpha = 1; }
    for (const [lx, ly] of L.lamps || []) { const f = 0.8 + Math.sin(t * 8 + lx) * 0.1; x.globalAlpha = 0.34 * f; x.drawImage(gLamp, lx - 34, ly + 26, 68, 68 * K * 0.6); x.globalAlpha = 0.7 * f; x.drawImage(gLamp, lx - 11, ly - 11, 22, 22); x.globalAlpha = 1; }
    if (L.towerLamp) { x.globalAlpha = 0.6; x.drawImage(gLamp, L.towerLamp[0] - 14, L.towerLamp[1] - 14, 28, 28); x.globalAlpha = 1; }
    if (B.lab && B.lab.built !== false) {
      const pulse = B.lab.hasNew ? 0.55 + Math.sin(t * 3.2) * 0.4 : 0.22 + Math.sin(t * 0.9) * 0.05;
      x.globalAlpha = Math.max(0, pulse); x.drawImage(gTeal, L.lab.x - 21 - 44, L.lab.y - 50 - 34, 88, 68); x.globalAlpha = 1;
      const blink = (t % 2.4) < 0.25 ? 1 : 0.15; x.globalAlpha = blink; x.drawImage(gRed, L.lab.x + 34 - 8, L.lab.y - 106 - 8, 16, 16); x.fillStyle = '#ff5a48'; x.fillRect(L.lab.x + 33.2, L.lab.y - 106.8, 1.6, 1.6); x.globalAlpha = 1;
    }
    if (B.workshop && B.workshop.built !== false) {
      const f = 0.3 + Math.sin(t * 6.3) * 0.05 + (B.workshop.hasNew ? 0.25 + Math.sin(t * 3.2) * 0.2 : 0);
      x.globalAlpha = f; x.drawImage(gLamp, L.workshop.x - 21 - 44, L.workshop.y - 44 - 34, 88, 68); x.globalAlpha = 1;
      // sparks off the bench while the mechanic works
      if (actors.some(a => a.pose === 'work') && Math.sin(t * 2.3) > 0.2 && sparks.length < 26) for (let i = 0; i < 2; i++) sparks.push({ x: L.workshop.x - 44, y: L.workshop.y - 12, vx: -8 + Math.random() * 34, vy: -34 - Math.random() * 30, l: 0.5 + Math.random() * 0.4 });
      // smoke from the stove pipe
      if (Math.random() < dt * 1.6) puffs.push({ x: L.workshop.x + 34, y: L.workshop.y - 106, r: 3, l: 4, v: 9, c: 190 });
    }
    for (let i = sparks.length - 1; i >= 0; i--) { const s = sparks[i]; s.l -= dt; s.vy += 150 * dt; s.x += s.vx * dt; s.y += s.vy * dt; if (s.l <= 0 || s.y > L.workshop.y + 12) { sparks.splice(i, 1); continue; } x.fillStyle = `rgba(255,${190 + (s.l * 80 | 0)},110,${Math.min(1, s.l * 2.4)})`; x.fillRect(s.x, s.y, 1.3, 1.3); }
    // someone gets up and walks somewhere now and then, then comes back
    if (!walker && t > nextWalk) {
      const pool = actors.filter(a => a.ring && !(LOOKS[a.p.kind] || {}).child && !actors.some(k => k.kid && k.p.with === a.p.id));
      if (pool.length > 1) { const a = pool[Math.floor(Math.random() * pool.length)], tn = (L.tentAt || [])[Math.floor(Math.random() * (L.tentAt || []).length)], goals = [[L.board.x - 4, L.board.y + 12], [L.workshop.x - 78, L.workshop.y + 26], [F.x + 64, F.y - 24]]; if (tn) goals.push([tn.x - 4, tn.y + 12]); const gq = goals[Math.floor(Math.random() * goals.length)]; walker = { a, hx: a.x, hy: a.y, hf: a.facing, gx: gq[0], gy: gq[1], phase: 0, wait: 0 }; a.walk = { d: 0 }; }
      else nextWalk = t + 6;
    }
    if (walker) {
      const a = walker.a, tx = walker.phase === 0 ? walker.gx : walker.hx, ty = walker.phase === 0 ? walker.gy : walker.hy, dx = tx - a.x, dy = ty - a.y, dist = Math.hypot(dx, dy);
      if (walker.wait > 0) { walker.wait -= dt; a.walk = null; if (walker.wait <= 0) { walker.phase = 1; a.walk = { d: 0 }; } }
      else if (dist < 1.2) { if (walker.phase === 0) { walker.wait = 2.5 + Math.random() * 3; a.walk = null; a.facing = 4; } else { a.x = walker.hx; a.y = walker.hy; a.facing = walker.hf; a.walk = null; walker = null; nextWalk = t + 5 + Math.random() * 7; } }
      else { const sp = 21 * dt; a.x += dx / dist * sp; a.y += dy / dist * sp * 0.8; a.walk.d += sp; a.facing = facingOf(dx, dy / K); }
    }
    // people look round now and then
    for (const a of actors) if (a.ring && !a.walk) { const k = Math.sin(t * 0.23 + a.x * 1.7); a.look = k > 0.93 ? (a.facing + 1) % 8 : k < -0.95 ? (a.facing + 7) % 8 : null; } else a.look = null;
    // back to front: people, outlines, the fire itself
    const list = [...actors.map(a => ({ y: a.y, a })), ...ghosts.map(g => ({ y: g.y, g })), { y: F.y + 1, fire: true }].sort((p, q) => p.y - q.y);
    for (const it of list) {
      if (it.a) { x.fillStyle = 'rgba(10,18,32,.34)'; x.beginPath(); x.ellipse(it.a.x, it.a.y, 6.5, 2.6, 0, 0, 7); x.fill(); person(x, it.a, t); }
      else if (it.g) ghost(it.g, t);
      else if (n > 0) {
        const hgt = 24 + big * 16, tongue = (off, wd, h2, col, ph) => { const sway = Math.sin(t * 7 + ph) * 2.2, top = F.y - 3 - h2 * (0.86 + Math.sin(t * 11 + ph) * 0.14); x.fillStyle = col; x.beginPath(); x.moveTo(F.x + off - wd, F.y - 1); x.quadraticCurveTo(F.x + off - wd * 1.1 + sway * 0.3, F.y - h2 * 0.5, F.x + off + sway, top); x.quadraticCurveTo(F.x + off + wd * 1.1 + sway * 0.3, F.y - h2 * 0.45, F.x + off + wd, F.y - 1); x.fill(); };
        x.globalAlpha = 0.95; x.drawImage(gFire, F.x - 24, F.y - hgt * 0.7 - 22, 48, 48); x.globalAlpha = 1;
        tongue(-6, 6, hgt * 0.72, '#e0661a', 1); tongue(6, 6, hgt * 0.8, '#e87a1c', 2.3); tongue(0, 8, hgt, '#f2a516', 0); tongue(0, 4.6, hgt * 0.62, '#ffe08a', 4); tongue(-1, 2.2, hgt * 0.34, '#fff6d0', 5);
        if (Math.random() < dt * (5 + big * 8)) embers.push({ x: F.x - 5 + Math.random() * 10, y: F.y - hgt * 0.7, vx: -5 + Math.random() * 10, vy: -16 - Math.random() * 22, l: 1 + Math.random() * 1.4 });
        if (Math.random() < dt * 2.2) puffs.push({ x: F.x, y: F.y - hgt, r: 4, l: 5, v: 12, c: 150 });
      }
    }
    for (let i = embers.length - 1; i >= 0; i--) { const e = embers[i]; e.l -= dt; e.x += (e.vx + Math.sin(t * 5 + i) * 6) * dt; e.y += e.vy * dt; if (e.l <= 0) { embers.splice(i, 1); continue; } x.fillStyle = `rgba(255,${150 + (e.l * 50 | 0)},70,${Math.min(1, e.l)})`; x.fillRect(e.x, e.y, 1.1, 1.1); }
    for (let i = puffs.length - 1; i >= 0; i--) { const p = puffs[i]; p.l -= dt; p.y -= p.v * dt; p.x += (6 + Math.sin(t + i) * 3) * dt; p.r += 3.4 * dt; if (p.l <= 0) { puffs.splice(i, 1); continue; } x.fillStyle = `rgba(${p.c},${p.c + 8},${p.c + 22},${Math.min(0.16, p.l * 0.04)})`; x.beginPath(); x.arc(p.x, p.y, p.r, 0, 7); x.fill(); }
    // the flag, the helicopter's rotor and lights
    if (L.flag) { const [fx, fy] = L.flag; x.fillStyle = '#c4372f'; x.beginPath(); x.moveTo(fx + 1, fy); for (let i = 0; i <= 6; i++) x.lineTo(fx + 1 + i * 3, fy + Math.sin(t * 5 + i * 0.9) * 1.4 * (i / 6)); for (let i = 6; i >= 0; i--) x.lineTo(fx + 1 + i * 3, fy + 10 + Math.sin(t * 5 + i * 0.9 + 0.5) * 1.4 * (i / 6)); x.fill(); }
    const hx = L.pad.x - 6, hy = L.pad.y - 30.5, ra = t * 0.9;
    x.strokeStyle = 'rgba(14,20,30,.9)'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(hx - Math.cos(ra) * 40, hy - Math.sin(ra) * 5); x.lineTo(hx + Math.cos(ra) * 40, hy + Math.sin(ra) * 5); x.stroke();
    for (const [ax, ay, ph] of [[L.pad.x - 60, L.pad.y + 2, 0], [L.pad.x + 60, L.pad.y + 2, 1.2], [L.pad.x, L.pad.y + 36, 0.6], [L.pad.x, L.pad.y - 32, 1.8]]) { const b = 0.3 + 0.7 * Math.max(0, Math.sin(t * 2.6 + ph)); x.globalAlpha = b; x.drawImage(gRed, ax - 7, ay - 7, 14, 14); x.fillStyle = '#ff6a58'; x.fillRect(ax - 0.9, ay - 0.9, 1.8, 1.8); x.globalAlpha = 1; }
    if (data.canFly !== false && (B.helipad || {}).hasNew) { x.globalAlpha = 0.35 + Math.sin(t * 3.2) * 0.25; x.strokeStyle = '#ffd84a'; x.lineWidth = 2; x.beginPath(); x.ellipse(L.pad.x, L.pad.y, 62, 62 * K, 0, 0, 7); x.stroke(); x.globalAlpha = 1; }
    // snow drifting across everything
    x.fillStyle = 'rgba(232,240,252,.75)'; const X0 = -ox / u, span = UW + 2 * ox / u + 20;
    for (const f of flakes) { f.y += f.v * dt; f.x += (10 + Math.sin(t * 0.8 + f.w) * f.w) * dt; if (f.y > UH + 4) f.y = -4; const fx = X0 + ((f.x % span) + span) % span; x.fillRect(fx, f.y, f.r * 1.4, f.r * 1.4); }
    const ms = performance.now() - t0; stats.ms += ms; stats.frames++; if (ms > stats.worst) stats.worst = ms;
  }

  // ---- taps on people (the buildings have real buttons) -------------------------------------------
  // the person nearest a tap, within `reach` scene units (a tap on a building's button asks with a short reach,
  // so someone standing at their bench or the lab door can still be picked)
  function nearest(e, reach) {
    if (!L) return null; const r = live.getBoundingClientRect(), px = (e.clientX - r.left - L.ox) / L.u, py = (e.clientY - r.top) / L.u;
    let best = null, bd = reach / Math.min(1, L.u);
    for (const a of [...actors.map(a => ({ p: a.p, x: a.x, y: a.y - 20 })), ...ghosts.map(g => ({ p: g.p, x: g.x, y: g.y - 18 }))]) { const d = Math.hypot(a.x - px, (a.y - py) * 0.7); if (d < bd) { bd = d; best = a.p; } }
    return best;
  }
  live.addEventListener('click', e => { const best = nearest(e, 26); if (best) tap('person', best); });

  // ---- the bar: what's on your belt, and the way out ---------------------------------------------
  function drawBar() {
    belt.replaceChildren(); chips.replaceChildren();
    const slot = (o, key, cls) => el('button', { class: 'campSlot ' + cls + (o ? '' : ' empty'), type: 'button', 'data-slot': key, 'aria-label': o ? `${o.name}: ${o.count}` : 'Empty belt slot', onclick: () => tap('belt', key) },
      o ? (hasIcon(o.icon || o.id) ? iconEl(o.icon || o.id, 22, '') : el('i', { class: 'campDot', style: `background:${o.color || '#8fa3bd'}` })) : null, el('span', { text: o ? o.name : 'Empty' }), o ? el('b', { text: String(o.count) }) : null);
    (data.belt || [null, null]).forEach((d, i) => belt.append(slot(d, i, 'dev')));
    belt.append(slot({ name: 'Boost', icon: 'boost', count: data.boosts || 0, color: '#f2c531' }, 'boost', 'fixed'), slot({ name: 'Health', icon: 'kit', count: data.health || 0, color: '#e2544a' }, 'health', 'fixed'));
    fly.textContent = data.flyLabel || 'Fly out'; fly.disabled = data.canFly === false;
    const P = data.parts || {};
    for (const [k, name, col] of [['electronics', 'Electronics', '#3fd0c0'], ['engine', 'Engine', '#e58a3a'], ['scrap', 'Scrap', '#aab4c2']]) chips.append(el('span', { class: 'campChip', 'data-part': k }, iconEl(k, 20, ''), el('span', { text: name }), el('b', { text: String(P[k] || 0) })));
    const n = saved().length, all = data.people.length;
    count.textContent = n ? `${n} of ${all} people home` : 'Nobody here yet';
    for (const id of Object.keys(NAMES)) { const b = (data.buildings || {})[id] || {}; spotBtn[id].classList.toggle('new', !!b.hasNew); spotBtn[id].classList.toggle('unbuilt', b.built === false); label[id].firstChild.textContent = b.label || NAMES[id]; spotBtn[id].setAttribute('aria-label', (b.label || NAMES[id]) + (b.hasNew ? ': something new' : '') + (b.built === false ? ': not built yet' : '')); }
  }
  function rebuild() { L = layout(); if (!L || !data) return; pics.clear(); place(); built = false; drawBack(); }
  const onVis = () => { if (document.hidden) pause(); else if (running) { last = performance.now(); if (!raf) raf = requestAnimationFrame(frame); } };
  function pause() { if (raf) cancelAnimationFrame(raf); raf = 0; }
  const api = {
    el: root, stats,
    // data: see CLAUDE.md. Call again whenever anything changes; it redraws the still layer.
    set(d) { data = { people: [], buildings: {}, upgrades: [], parts: {}, belt: [null, null], ...d }; drawBar(); rebuild(); },
    start() { if (running) return; running = true; last = performance.now(); if (!ro && typeof ResizeObserver === 'function') { ro = new ResizeObserver(() => rebuild()); ro.observe(view); } document.addEventListener('visibilitychange', onVis); if (!L) rebuild(); if (!document.hidden) raf = requestAnimationFrame(frame); },
    stop() { running = false; pause(); document.removeEventListener('visibilitychange', onVis); },
    destroy() { api.stop(); if (ro) ro.disconnect(); ro = null; root.remove(); pics.clear(); },
    // for tests: where the buttons and people are (CSS pixels within the scene), and what stage it's at
    spots: () => Object.fromEntries(Object.keys(NAMES).map(id => { const r = spotBtn[id].getBoundingClientRect(); return [id, { x: r.left, y: r.top, w: r.width, h: r.height }]; })),
    people: () => L ? [...actors.map(a => ({ id: a.p.id, state: 'saved', x: L.ox + a.x * L.u, y: (a.y - 20) * L.u })), ...ghosts.map(g => ({ id: g.p.id, state: g.p.state, x: L.ox + g.x * L.u, y: (g.y - 18) * L.u }))] : [],
    info: () => ({ stage: stageOf(saved().length), tents: L && L.tentAt ? L.tentAt.length : 0, running, units: L ? { u: L.u, UH: L.UH } : null })
  };
  return api;
}
