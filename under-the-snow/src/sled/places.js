// WHERE THE SNOWMOBILE IS when you land, on the levels where it is not in a garage (sled/ferry.js `plan.start`), and the
// marker poles of the old road (level 2). G.garage holds the place: { x, y, a (which way it points), kind, k (0 to 1: how far
// what lies on it has come off), open }.
//   drift  left out by the road, snowed over: walk up and the snow slides off
//   chute  dropped with you, its parachute lying over it
//   tarp   put away for the winter under a tarpaulin
//   left   just standing there, its lamp still burning
import { sfx } from '../core/audio.js';
import { puff } from '../core/fx.js';
import { note } from '../core/messages.js';
import { G } from '../core/state.js';
import { clamp, dist, rand } from '../core/util.js';
import { Y, ctx, vis } from '../core/view.js';
import { buzz } from '../run.js';
import { drawSledAt, drawSledShadow } from './art.js';
import { FERRY, roadAt } from './ferry.js';

const OVER = 8, SHARP = 4, PW = 84, PH = 58, FOOT = 46;       // the pictures: painted large, shrunk with smoothing, kept (world units)
const pics = {};
function picture(id, w, h, paint) {
  if (pics[id]) return pics[id];
  const big = document.createElement('canvas'); big.width = w * OVER; big.height = h * OVER;
  const x = big.getContext('2d'); x.scale(OVER, OVER); x.lineJoin = x.lineCap = 'round'; paint(x);
  const c = document.createElement('canvas'); c.width = w * SHARP; c.height = h * SHARP;
  const g = c.getContext('2d'); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(big, 0, 0, c.width, c.height);
  return (pics[id] = c);
}
const seeded = n => () => { n = (n * 16807) % 2147483647; return n / 2147483647; };
// the shape of something soft lying over the machine: a low hump with a second, higher one where the bars are
const hump = (x, k = 1) => { x.beginPath(); x.moveTo(7, FOOT + 2); x.bezierCurveTo(9, FOOT - 9, 17, FOOT - 17 * k, 27, FOOT - 18 * k); x.bezierCurveTo(34, FOOT - 19 * k, 37, FOOT - 30 * k, 47, FOOT - 29 * k); x.bezierCurveTo(58, FOOT - 28 * k, 62, FOOT - 14 * k, 70, FOOT - 9); x.bezierCurveTo(75, FOOT - 5, 77, FOOT, 78, FOOT + 3); x.bezierCurveTo(60, FOOT + 9, 24, FOOT + 9, 7, FOOT + 2); x.closePath(); };
function paintDrift(x) {
  const r = seeded(41); hump(x);
  let g = x.createLinearGradient(20, FOOT - 30, 62, FOOT + 8); g.addColorStop(0, '#ffffff'); g.addColorStop(0.5, '#e6edf5'); g.addColorStop(1, '#94abc8'); x.fillStyle = g; x.fill();
  x.save(); hump(x); x.clip();
  for (let i = 0; i < 7; i++) { const y = FOOT - 24 + i * 4.6; x.strokeStyle = `rgba(108,136,172,${0.1 + 0.03 * i})`; x.lineWidth = 1.5; x.beginPath(); x.moveTo(6, y + 7); x.quadraticCurveTo(38, y - 3 + r() * 3, 80, y + 9); x.stroke(); }
  for (let i = 0; i < 190; i++) { const px = 6 + r() * 72, py = FOOT - 30 + r() * 38; x.fillStyle = r() < 0.72 ? `rgba(255,255,255,${0.35 + r() * 0.5})` : `rgba(96,124,162,${0.14 + r() * 0.18})`; x.beginPath(); x.arc(px, py, 0.3 + r() * 0.8, 0, 7); x.fill(); }
  x.restore();
  // what shows of the machine: the ends of the bars, a corner of the screen, the tips of the skis
  x.strokeStyle = '#23272e'; x.lineWidth = 1.7; x.beginPath(); x.moveTo(38, FOOT - 26); x.lineTo(33, FOOT - 29.5); x.moveTo(53, FOOT - 27); x.lineTo(58, FOOT - 30); x.stroke();
  x.fillStyle = '#d65c1c'; x.beginPath(); x.moveTo(63, FOOT - 12); x.lineTo(70, FOOT - 9); x.lineTo(67, FOOT - 5); x.lineTo(60, FOOT - 7); x.closePath(); x.fill();
  x.strokeStyle = '#c6ced8'; x.lineWidth = 1.6; x.beginPath(); x.moveTo(72, FOOT + 1); x.quadraticCurveTo(79, FOOT + 1, 81, FOOT - 4); x.stroke();
  for (let i = 0; i < 13; i++) { const px = 8 + i * 5.7, q = 3 + (i * 29 % 5) * 0.6; g = x.createLinearGradient(0, FOOT - 1, 0, FOOT + 7); g.addColorStop(0, '#fff'); g.addColorStop(1, '#b4c6dc'); x.fillStyle = g; x.beginPath(); x.ellipse(px, FOOT + 4 + (i % 2), q, q * 0.66, 0, 0, 7); x.fill(); }
}
function paintCloth(x, cols, snow, rope) {
  const r = seeded(cols.length * 7 + 5); x.save(); hump(x, 1.04); x.clip();
  const n = cols.length > 1 ? 9 : 1; for (let i = 0; i < n; i++) { x.fillStyle = cols[i % cols.length]; if (n === 1) x.fillRect(0, 0, PW, PH); else { const a = 4 + i * 8.6; x.beginPath(); x.moveTo(43 + (a - 43) * 0.35, FOOT - 34); x.lineTo(43 + (a + 8.8 - 43) * 0.35, FOOT - 34); x.lineTo(a + 9, FOOT + 10); x.lineTo(a, FOOT + 10); x.closePath(); x.fill(); } }
  // folds: a dark side and a lit side each
  for (let i = 0; i < 15; i++) { const px = 8 + i * 5 + r() * 2, top = FOOT - 26 + r() * 9; x.strokeStyle = `rgba(16,22,36,${0.16 + r() * 0.16})`; x.lineWidth = 1.7; x.beginPath(); x.moveTo(43 + (px - 43) * 0.55, top); x.quadraticCurveTo(px - 2, FOOT - 9, px + r() * 3, FOOT + 8); x.stroke(); x.strokeStyle = `rgba(255,255,255,${0.12 + r() * 0.16})`; x.lineWidth = 1; x.beginPath(); x.moveTo(43 + (px - 43) * 0.55 + 1.4, top); x.quadraticCurveTo(px - 0.4, FOOT - 9, px + 1.8 + r() * 3, FOOT + 8); x.stroke(); }
  const g = x.createLinearGradient(16, FOOT - 30, 66, FOOT + 8); g.addColorStop(0, 'rgba(255,255,255,.26)'); g.addColorStop(0.45, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(10,18,34,.42)'); x.fillStyle = g; x.fillRect(0, 0, PW, PH);
  if (snow) { x.fillStyle = 'rgba(250,253,255,.94)'; x.beginPath(); x.moveTo(20, FOOT - 15); x.quadraticCurveTo(30, FOOT - 24, 37, FOOT - 25); x.quadraticCurveTo(47, FOOT - 36, 57, FOOT - 24); x.quadraticCurveTo(50, FOOT - 22, 47, FOOT - 24.5); x.quadraticCurveTo(38, FOOT - 17, 32, FOOT - 17); x.quadraticCurveTo(26, FOOT - 13, 20, FOOT - 15); x.fill(); }
  if (rope) for (const [a, b] of [[24, 27], [54, 57]]) { x.strokeStyle = '#d9c08a'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(a, FOOT - 27); x.quadraticCurveTo(a - 1, FOOT - 8, b, FOOT + 8); x.stroke(); x.strokeStyle = 'rgba(70,52,24,.5)'; x.lineWidth = 0.5; x.stroke(); }
  x.restore(); hump(x, 1.04); x.strokeStyle = 'rgba(16,22,36,.5)'; x.lineWidth = 0.9; x.stroke();
  if (cols.length > 1) for (let i = 0; i < 5; i++) { x.strokeStyle = 'rgba(232,238,246,.75)'; x.lineWidth = 0.5; x.beginPath(); x.moveTo(10 + i * 3, FOOT + 3); x.bezierCurveTo(4 - i, FOOT + 8, 14 + i * 5, FOOT + 9 + i * 0.5, 3 + i * 2, FOOT + 11); x.stroke(); }
}
const COVER = { drift: ['drift', paintDrift], chute: ['chute', x => paintCloth(x, ['#d83a2e', '#f1f3f6'], false, false)], tarp: ['tarp', x => paintCloth(x, ['#3f6b78'], true, true)] };

// (every frame until it is off, from ferryStep) you are near enough: it comes off
export function coverOff(dt) {
  const g = G.garage, s = G.sled, p = G.player, d = dist(p, g);
  if (g.kind === 'left') { if (d < 230) ready(); return; }
  if (g.t <= 0 && d < FERRY.coverR) { g.t = 0.001; sfx.whoosh(); }
  if (g.t <= 0) return;
  g.t += dt; g.k = clamp(g.t / FERRY.coverTime, 0, 1);
  if (g.kind === 'drift' && Math.random() < dt * 34) puff(g.x + rand(-20, 20), g.y + rand(-4, 8), 2, 50, 0.4);
  if (g.k >= 1) { if (g.kind === 'drift') { sfx.thump(); puff(g.x, g.y + 6, 12, 80, 0.5); } ready(); }
  function ready() {
    g.open = true; g.k = 1; s.locked = false; s.armed = true; buzz('light');
    const T = G.level.toldCards || {}, c = (G.level.plan || {}).card;             // the level's own word about the ground, the first time
    if (c && !T[c.id] && !s.told[c.id]) { s.told[c.id] = 1; note(c.text); }
  }
}
export function drawCover(put) {
  const g = G.garage, s = G.sled; if (!g || !vis(g.x, g.y, 120)) return;
  const pic = COVER[g.kind] && picture(COVER[g.kind][0], PW, PH, COVER[g.kind][1]);
  const cloth = g.kind === 'chute' || g.kind === 'tarp', k = g.open ? 1 : g.k, e = k * k * (3 - 2 * k), flip = Math.cos(g.a) < 0 ? -1 : 1;
  if (s && s.locked) put(g.y, () => { drawSledAt(g.x, g.y, g.a); });
  if (!pic || (k >= 1 && !cloth)) return;
  // off to one side, and lower: cloth stays lying there, snow is gone
  put(g.y + (k > 0.6 ? -6 : 0.5), () => { ctx.save(); ctx.translate(g.x - flip * 40 * e, Y(g.y) + 2 * e); ctx.scale(flip * (1 + 0.12 * e), 1 - (cloth ? 0.62 : 0.8) * e); if (!cloth) ctx.globalAlpha = 1 - clamp((k - 0.7) / 0.3, 0, 1); ctx.imageSmoothingEnabled = true; ctx.drawImage(pic, -PW / 2, -FOOT, PW, PH); ctx.restore(); });
}
export function drawCoverFlat() { const g = G.garage; if (g && !g.open && vis(g.x, g.y, 80)) drawSledShadow(g.x, g.y, g.a); }

// ---------- the old road ----------
const POLE = 180;                    // one this often, on one side and then the other
function paintPole(x) {
  const g = x.createLinearGradient(6, 0, 10, 0); g.addColorStop(0, '#ff9a3c'); g.addColorStop(0.5, '#ef6a1a'); g.addColorStop(1, '#9c3a08');
  x.fillStyle = g; x.fillRect(6.6, 3, 2.8, 37); x.fillStyle = '#f7fbff'; x.fillRect(6.4, 7, 3.2, 4.4); x.fillRect(6.4, 14, 3.2, 2.6); x.fillStyle = 'rgba(40,60,90,.3)'; x.fillRect(8.7, 3, 0.8, 37);
  x.fillStyle = '#fff'; x.beginPath(); x.ellipse(8, 3, 2.3, 1.5, 0, 0, 7); x.fill();
  const m = x.createLinearGradient(0, 36, 0, 43); m.addColorStop(0, '#fff'); m.addColorStop(1, '#a9bdd6'); x.fillStyle = m; x.beginPath(); x.ellipse(8, 40, 6.4, 3, 0, 0, 7); x.fill();
}
// flat: the road itself, smoother and a little paler than the snow either side, with two old ruts
export function drawRoad() {
  const R = G.road, p = G.player, a = Math.max(0, Math.floor((p.y - 1300) / 60)), b = Math.min(R.length - 1, Math.ceil((p.y + 1000) / 60));
  ctx.lineCap = 'butt'; ctx.lineJoin = 'round';
  for (const [w, col, off] of [[186, 'rgba(112,138,174,.16)', 0], [168, 'rgba(255,255,255,.34)', 0], [9, 'rgba(96,122,160,.2)', -30], [9, 'rgba(96,122,160,.2)', 30]]) {
    ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath(); for (let i = a; i <= b; i++) i === a ? ctx.moveTo(R[i] + off, i * 60) : ctx.lineTo(R[i] + off, i * 60); ctx.stroke();
  }
}
export function drawPoles(put) {
  const pic = picture('pole', 16, 44, paintPole);
  for (let i = 1; i * POLE < (G.road.length - 1) * 60; i++) { const y = i * POLE, x = roadAt(y) + (i % 2 ? 84 : -84); if (vis(x, y, 50) && !(G.pad && Math.hypot(x - G.pad.x, y - G.pad.y) < 130)) put(y, () => ctx.drawImage(pic, x - 10, Y(y) - 52, 20, 57)); }
}
