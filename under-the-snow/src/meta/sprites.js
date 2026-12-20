// Small pictures of people for the briefing, the camp and the result screen. Each kind of person
// is drawn by the game's own drawing (its `look`, or the plain coat) onto the game canvas, copied
// into a canvas of its own, and the game canvas is put back as it was.
import { K, ctx, cv } from '../core/view.js';
import { drawFigure, figureOf } from '../party/train.js';
import { PEOPLE } from '../registry.js';

export const SPRITE_W = 30, SPRITE_H = 48;     // size of a figure, in the game's drawing units
const cache = {};
export function sprite(type, scale = 2) {
  const key = type + '@' + scale;
  if (cache[key]) return cache[key];
  const w = Math.ceil(SPRITE_W * scale), h = Math.ceil(SPRITE_H * scale);
  const out = document.createElement('canvas'); out.width = w; out.height = h;
  try {
    const keep = ctx.getImageData(0, 0, w, h);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.clearRect(0, 0, w, h);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    // the figure's feet go at (x, y * K) in drawing units
    const x = SPRITE_W / 2, y = (SPRITE_H - 4) / K, role = PEOPLE[type];
    if (role) figureOf(role, x, y, 1, 0, 1); else drawFigure(x, y, 1, 0, '#7d8896', '#1d2a3a', 1, 0);
    ctx.restore();
    out.getContext('2d').drawImage(cv, 0, 0, w, h, 0, 0, w, h);
    ctx.putImageData(keep, 0, 0);
  } catch (e) { /* a blank picture is fine */ }
  return (cache[key] = out);
}
// a fresh <canvas> element showing that kind of person, `px` CSS pixels tall
export function portrait(type, px = 56) {
  const src = sprite(type, 2), c = document.createElement('canvas');
  c.width = src.width; c.height = src.height; c.getContext('2d').drawImage(src, 0, 0);
  c.style.height = px + 'px'; c.style.width = Math.round(px * SPRITE_W / SPRITE_H) + 'px';
  c.className = 'mFace'; c.setAttribute('aria-hidden', 'true');
  return c;
}
