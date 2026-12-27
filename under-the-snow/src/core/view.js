// The canvas, the camera and the tilted projection.
import { G } from './state.js';
import { $, clamp } from './util.js';
import { MAP_H, MAP_W } from '../world/map.js';
import { genHas, genMeta, genWhen } from '../world/gen.js';

export const cv = $('game');
export const ctx = cv.getContext('2d');
export let W = 0, H = 0, S = 1, VW = 0, VH = 0, dpr = 1, snowPattern = null;
let snowBase = null, snowTile = null, resized = true;
// true once after the canvas changed size (which wipes it), so a stopped game knows to draw again
export function wasResized() { const r = resized; resized = false; return r; }
// The tilted view: the ground is drawn squashed to K of its depth, so you look across the snow
// and not straight down. VW x VH is how much of the world fits on the screen.
export const K = 0.62;
export const Y = y => y * K;           // how far down the screen a ground point is drawn (before the camera)
export const cam = { x: 0, y: 0 };     // the world point at the top-left of the screen
// How sharp the canvas is drawn: 1 is the screen's own pixels (2x at most), less is a softer
// picture that is quicker to fill. core/loop.js lowers it on a device that can't keep up.
let quality = 1;
export function setQuality(q) { if (q !== quality) { quality = q; resize(); } }
// (the raid's scene in the game's view is shot closer than the game is played: raid/descent.js)
let zoom = 1;
export function setZoom(z) { if (z !== zoom) { zoom = z; resize(); } }
export function resize() {
  dpr = Math.max(Math.min(1, window.devicePixelRatio || 1), Math.min(window.devicePixelRatio || 1, 2) * quality);
  W = window.innerWidth; H = window.innerHeight;
  const cw = Math.round(W * dpr), ch = Math.round(H * dpr); if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }      // (a closer shot is not a new canvas)
  S = Math.min(1.7, Math.max(0.55, Math.min(W, H) / 470)) * zoom;
  VW = W / S; VH = H / S / K;
  resized = true; buildSnowTile();
  if (G.player) aimCamera(1);
}
// The camera keeps you a little below the middle of the screen (the HUD is at the top).
export function aimCamera(k) {
  const p = G.raid && G.raid.cine ? G.raid.cam : G.player;       // (the raid's scene in the game's view has a scripted camera: raid/descent.js)
  const look = G.sled ? G.sled.look : null;                       // (on the snowmobile the camera looks ahead of you: sled/ride.js)
  const lift = H < 560 && G.raid && G.raid.ride ? 16 : 0;         // (the escape on the smallest phones: a few pixels up, or your machine is under the Heal button)
  const tx = clamp(p.x + (look ? look.x : 0) - VW / 2, 0, Math.max(0, MAP_W - VW)), ty = clamp(p.y + (look ? look.y : 0) + lift / (S * K) - VH * 0.56, 0, Math.max(0, MAP_H - VH));
  cam.x += (tx - cam.x) * k; cam.y += (ty - cam.y) * k;
}
// where a ground point is on the screen, in CSS pixels
export const onScreen = (x, y) => [(x - cam.x) * S, (y - cam.y) * K * S];
export function makeSnowPattern() {
  // one big tile (taller than wide, since the ground is drawn squashed) that wraps cleanly on every edge
  const TW = 512, TH = 832;
  const c = document.createElement('canvas'); c.width = TW; c.height = TH;
  const x = c.getContext('2d');
  x.fillStyle = '#dfe7ef'; x.fillRect(0, 0, TW, TH);
  for (let i = 0; i < 230; i++) {
    const px = Math.random() * TW, py = Math.random() * TH, r = 14 + Math.random() * 40;
    const light = Math.random() < 0.5;
    for (const ox of [-TW, 0, TW]) for (const oy of [-TH, 0, TH]) {
      if (px + ox + r < 0 || px + ox - r > TW || py + oy + r < 0 || py + oy - r > TH) continue;
      const g = x.createRadialGradient(px + ox, py + oy, 0, px + ox, py + oy, r);
      g.addColorStop(0, light ? 'rgba(255,255,255,.35)' : 'rgba(150,175,205,.16)');
      g.addColorStop(1, light ? 'rgba(255,255,255,0)' : 'rgba(150,175,205,0)');
      x.fillStyle = g; x.fillRect(px + ox - r, py + oy - r, r * 2, r * 2);
    }
  }
  for (let i = 0; i < 1700; i++) {
    x.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,.5)' : 'rgba(130,155,185,.18)';
    x.fillRect(Math.random() * TW, Math.random() * TH, 1.2, 1.8);
  }
  snowPlain = c;
  snowBase = withPhoto(c); snowPattern = ctx.createPattern(snowBase, 'repeat'); buildSnowTile();
  // (the photograph may arrive after the first tile is made: make the tile again when it does)
  genWhen('snow', () => { if (snowPlain) { snowBase = withPhoto(snowPlain); snowPattern = ctx.createPattern(snowBase, 'repeat'); buildSnowTile(); resized = true; } });
}
// The snow's grain: a photograph of real snow (art/gen/world/snow.webp: its lighting taken out, its
// edges made to wrap, kept as light and dark around mid-grey) laid over the drawn tile, so the
// ground has the same texture as the photographed trees and buildings standing on it. It is done
// once, on the tile, so a frame costs exactly what it did.
let snowPlain = null;
function withPhoto(base) {
  if (!genHas('snow')) return base;
  const c = document.createElement('canvas'); c.width = base.width; c.height = base.height;
  const x = c.getContext('2d'), im = genMeta('snow').mips[0];
  x.drawImage(base, 0, 0);
  // the tile is taller than wide because the ground is drawn squashed: the photograph is stretched the
  // same way, so its grain comes out even on the screen. Two across and two down, so it reads fine.
  x.globalCompositeOperation = 'overlay'; x.globalAlpha = 1;
  const w = base.width / 2, h = base.height / 2;
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) x.drawImage(im, i * w, j * h, w, h);
  x.drawImage(im, 0, 0, base.width, base.height);            // and once large, so the two-by-two repeat does not show
  return c;
}
// The ground is the biggest thing drawn each frame, so the snow tile is scaled to the screen once
// (here, and again when the screen changes size) and then copied to the canvas pixel for pixel by
// drawSnow(). Filling the screen with the unscaled pattern every frame cost more than all the rest.
function buildSnowTile() {
  if (!snowBase || !W) return;
  const tw = Math.max(8, Math.round(snowBase.width * S * dpr)), th = Math.max(8, Math.round(snowBase.height * S * K * dpr));
  const c = document.createElement('canvas'); c.width = tw; c.height = th;
  const x = c.getContext('2d');
  x.scale(tw / snowBase.width, th / snowBase.height);     // filled as a pattern so the edges still wrap
  x.fillStyle = x.createPattern(snowBase, 'repeat'); x.fillRect(0, 0, snowBase.width, snowBase.height);
  snowTile = c;
}
// the snow under everything; (sx, sy) is this frame's screen shake in CSS pixels
export function drawSnow(sx, sy) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (!snowTile) { ctx.fillStyle = '#dfe7ef'; ctx.fillRect(0, 0, cv.width, cv.height); return; }
  const tw = snowTile.width, th = snowTile.height;
  let ox = Math.round((sx - cam.x * S) * dpr) % tw, oy = Math.round((sy - cam.y * K * S) * dpr) % th;
  if (ox > 0) ox -= tw;
  if (oy > 0) oy -= th;
  for (let y = oy; y < cv.height; y += th) for (let x = ox; x < cv.width; x += tw) ctx.drawImage(snowTile, x, y);
}

// is this ground point near enough to the screen to bother drawing? (m = margin)
export const vis = (x, y, m) => x > cam.x - m && x < cam.x + VW + m && y > cam.y - m && y < cam.y + VH + m;
