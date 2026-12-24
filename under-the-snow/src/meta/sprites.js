// Small pictures of people for the briefing, the camp and the result screen. Each kind of person
// is drawn by the game's own figure (party/figure.js, front on) into a canvas of its own.
import { figureCanvas } from '../party/figure.js';
import { PEOPLE } from '../registry.js';
import { photoImg } from './photos.js';

export const SPRITE_W = 30, SPRITE_H = 48;     // size of a figure's picture, in the game's drawing units
const cache = {};
export function sprite(type, scale = 4) {
  const key = type + '@' + scale;
  if (cache[key]) return cache[key];
  let out;
  try { out = figureCanvas(type, PEOPLE[type], SPRITE_W, SPRITE_H, scale); }
  catch (e) { out = document.createElement('canvas'); out.width = SPRITE_W * scale; out.height = SPRITE_H * scale; /* a blank picture is fine */ }
  return (cache[key] = out);
}
// a fresh <canvas> element showing that kind of person, `px` CSS pixels tall
// (`id`: the person; when there is a photograph of them it is shown instead, as a square `px` tall)
export function portrait(type, px = 56, id) {
  const im = photoImg(id, px > 128, 'mFace mShot'); if (im) { im.style.height = im.style.width = px + 'px'; return im; }
  const src = sprite(type, 4), c = document.createElement('canvas');
  c.width = src.width; c.height = src.height; c.getContext('2d').drawImage(src, 0, 0);
  c.style.height = px + 'px'; c.style.width = Math.round(px * SPRITE_W / SPRITE_H) + 'px';
  c.className = 'mFace'; c.setAttribute('aria-hidden', 'true');
  return c;
}
