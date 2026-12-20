// The canvas, the camera and the tilted projection.
import { G } from './state.js';
import { $, clamp } from './util.js';
import { MAP_H, MAP_W } from '../world/map.js';

export const cv = $('game');
export const ctx = cv.getContext('2d');
export let W = 0, H = 0, S = 1, VW = 0, VH = 0, dpr = 1, snowPattern = null;
// The tilted view: the ground is drawn squashed to K of its depth, so you look across the snow
// and not straight down. VW x VH is how much of the world fits on the screen.
export const K = 0.62;
export const Y = y => y * K;           // how far down the screen a ground point is drawn (before the camera)
export const cam = { x: 0, y: 0 };     // the world point at the top-left of the screen
export function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth; H = window.innerHeight;
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  S = Math.min(1.7, Math.max(0.55, Math.min(W, H) / 470));
  VW = W / S; VH = H / S / K;
  if (G.player) aimCamera(1);
}
// The camera keeps you a little below the middle of the screen (the HUD is at the top).
export function aimCamera(k) {
  const p = G.player;
  const tx = clamp(p.x - VW / 2, 0, Math.max(0, MAP_W - VW)), ty = clamp(p.y - VH * 0.56, 0, Math.max(0, MAP_H - VH));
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
  snowPattern = ctx.createPattern(c, 'repeat');
}

// is this ground point near enough to the screen to bother drawing? (m = margin)
export const vis = (x, y, m) => x > cam.x - m && x < cam.x + VW + m && y > cam.y - m && y < cam.y + VH + m;
