// GENERATED CUT-OUTS for the mountain: photographs (made with RUN's image generator, in the camp's
// "style C") of the trees, rocks, buildings and vehicles, drawn in place of the code-drawn ones.
// The people and the monsters are NOT here: they stay drawn (party/figure.js, monsters/art).
//   - The files are src/art/gen/world/<name>.webp, cut out and sized by a script; meta.json holds each
//     one's size and where its foot is (ax: how far across the picture the trunk or the middle stands).
//   - Made large and shrunk: each picture is halved step by step once, when it loads, and a frame
//     draws the smallest step that is still at least as big as it is on this screen.
//   - Everything falls back to the drawn version: while a picture is loading, if it fails to load,
//     or with ?drawn in the address (or window.__gen = false), which the before/after shots use.
// How they were made and how to redo one: under-the-snow/art/generated.md.
import META from '../art/gen/world/meta.json';
import { S, ctx, dpr } from '../core/view.js';

const files = import.meta.glob('../art/gen/world/*.webp', { eager: true, query: '?url', import: 'default' });
const SPR = {}, waiting = {};
function mips(im) {
  const out = []; let w = im.naturalWidth, h = im.naturalHeight, src = im;
  for (;;) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, w, h);
    out.push(c); src = c;
    if (w <= 40 || h <= 40) break;
    w = Math.max(1, Math.round(w / 2)); h = Math.max(1, Math.round(h / 2));
  }
  return out;
}
if (typeof Image !== 'undefined') for (const [path, url] of Object.entries(files)) {
  const name = /\/([^/]+)\.webp$/.exec(path)[1], m = META[name] || {};
  const s = SPR[name] = { ok: false, mips: null, w: m.w || 1, h: m.h || 1, ax: m.ax == null ? 0.5 : m.ax, m };
  const im = new Image(); im.decoding = 'async';
  im.onload = () => { try { s.w = im.naturalWidth; s.h = im.naturalHeight; s.mips = mips(im); s.ok = true; for (const fn of waiting[name] || []) fn(s); } catch (e) { s.ok = false; } };
  im.src = url;
}
if (typeof window !== 'undefined' && window.__gen === undefined) window.__gen = !/[?&]drawn\b/.test(location.search);
const on = () => typeof window === 'undefined' || window.__gen !== false;

export const genHas = name => on() && !!SPR[name] && SPR[name].ok;
export const genMeta = name => (SPR[name] ? SPR[name] : null);
// The numbers in meta.json for `name`, whether or not its picture has loaded. Things the game's rules
// depend on (where a building's door is) read these, so they never change with what has loaded.
export const genNumbers = name => META[name] || null;
// which of these names have a picture ready (for picking a variant)
export const genList = names => names.filter(genHas);
// are all the pictures in? (tests wait on this)
export const genReady = () => Object.values(SPR).every(s => s.ok);

// Draws `name` `w` world units wide with its foot (ax across, the bottom edge) at (x, gy).
// `flip` mirrors it. Returns false, having drawn nothing, when there is no picture to draw.
export function drawGen(name, x, gy, w, flip, lift) {
  const s = SPR[name];
  if (!s || !s.ok || !on()) return false;
  const need = w * S * dpr; let c = s.mips[0];
  for (const m of s.mips) { if (m.width >= need) c = m; else break; }
  const h = w * s.h / s.w, y = gy - h + (lift || 0);
  if (flip) { ctx.save(); ctx.translate(x, 0); ctx.scale(-1, 1); ctx.drawImage(c, -w * s.ax, y, w, h); ctx.restore(); }
  else ctx.drawImage(c, x - w * s.ax, y, w, h);
  return true;
}
// For the things there are many of (trees, rocks): the picture reduced ONCE to exactly the size it
// is on this screen and then copied pixel for pixel, which costs a fraction of scaling it every
// frame. `w` is quantised by the caller (a few sizes of each), so only a handful are ever kept;
// they are thrown away when the screen's scale changes.
const exact = new Map(); let exactFor = 0, madeAt = -1, madeN = 0;
const A_FRAME = 5;       // (at most this many reduced in one drawn frame: a change of scale asks for all of them at once)
export const genFrame = n => { if (n !== madeAt) { madeAt = n; madeN = 0; } };
export function drawGenExact(name, x, gy, w, flip, lift) {
  const s = SPR[name];
  if (!s || !s.ok || !on()) return false;
  const sc = S * dpr;
  if (sc !== exactFor) { exact.clear(); exactFor = sc; }
  const pw = Math.max(2, Math.round(w * sc)), key = name + (flip ? '<' : '>') + pw;
  let c = exact.get(key);
  if (!c && ++madeN > A_FRAME) return drawGen(name, x, gy, w, flip, lift);
  if (!c) {
    let src = s.mips[0]; for (const m of s.mips) { if (m.width >= pw) src = m; else break; }
    c = document.createElement('canvas'); c.width = pw; c.height = Math.max(2, Math.round(pw * s.h / s.w));
    const g = c.getContext('2d'); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    if (flip) { g.translate(pw, 0); g.scale(-1, 1); }
    g.drawImage(src, 0, 0, pw, c.height);
    exact.set(key, c);
  }
  const t = ctx.getTransform(), ax = flip ? 1 - s.ax : s.ax;
  const px = Math.round(t.a * x + t.e - c.width * ax), py = Math.round(t.d * (gy + (lift || 0)) + t.f - c.height);
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(c, px, py); ctx.setTransform(t);
  return true;
}
// the same, sized by height
export function drawGenTall(name, x, gy, h, flip, lift) {
  const s = SPR[name];
  return !!s && drawGen(name, x, gy, h * s.w / s.h, flip, lift);
}
// run `fn` once the picture is in (straight away if it already is)
export function genWhen(name, fn) { const s = SPR[name]; if (!s) return; if (s.ok) fn(s); else (waiting[name] || (waiting[name] = [])).push(fn); }
// A piece of the picture (from (sx0, sy0) to (sx1, sy1), in its own pixels) drawn into the box
// (dx, dy, dw, dh). The buildings are drawn in pieces, each fitted to the building's real size.
export function drawGenRect(name, sx0, sy0, sx1, sy1, dx, dy, dw, dh) {
  const s = SPR[name];
  if (!s || !s.ok || !on()) return false;
  const need = dw * S * dpr * s.w / Math.max(1, sx1 - sx0); let c = s.mips[0];
  for (const m of s.mips) { if (m.width >= need) c = m; else break; }
  const k = c.height / s.h, kx = c.width / s.w;
  ctx.drawImage(c, sx0 * kx, sy0 * k, (sx1 - sx0) * kx, (sy1 - sy0) * k, dx, dy, dw, dh);
  return true;
}
export const drawGenBand = (name, sy0, sy1, dx, dy, dw, dh) => drawGenRect(name, 0, sy0, (SPR[name] || { w: 1 }).w, sy1, dx, dy, dw, dh);
