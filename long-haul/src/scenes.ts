// @ts-nocheck
// Scenes with your actual rig in them: the road cam while driving, parked shots (pulling into the dock on payday,
// into the truck stop), lookout photos for the album, and the sleeper bunk while you sleep in the cab.
// Backdrops are generated pictures (public/scenes/*.jpg, sources in art/scenes/); the road, the rig and night are drawn here.
import { drawRigAt, RIG_BACK, RIG_FRONT, trailerLights, lightGlow } from './rig';

const IMG = {};
const NAMES = ['plains', 'desert', 'mountains', 'forest', 'city', 'truckstop', 'dock', 'bunk'];
let started = false;
export function loadScenes() {
  if (started) return; started = true;
  for (const n of NAMES) { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => { IMG[n] = i; if (n !== 'bunk') setTimeout(() => landOf(n), 1500 + NAMES.indexOf(n) * 400); }; i.src = `./scenes/${n}.jpg`; }
}
export const SCENE_NAME = { plains: 'farm country', desert: 'the desert', mountains: 'the mountains', forest: 'the woods', city: 'the city' };

// which backdrop fits a place: by state, with longitude/latitude for the big mixed states
const DESERT = ['AZ', 'NM', 'NV', 'UT'], MOUNT = ['CO', 'WY', 'MT', 'ID'], PLAINS = ['ND', 'SD', 'NE', 'KS', 'OK', 'IA', 'MN', 'IL', 'IN', 'OH', 'MO'];
export function regionOf(st, lat, lon) {
  if (st === 'TX') return lon != null && lon < -101 ? 'desert' : 'plains';
  if (st === 'CA') return lat != null && lat < 35.2 ? 'desert' : lat != null && lat > 39.5 ? 'forest' : 'plains';
  if (st === 'OR' || st === 'WA') return lon != null && lon > -120.5 ? 'plains' : 'mountains';
  if (DESERT.includes(st)) return 'desert';
  if (MOUNT.includes(st)) return 'mountains';
  if (PLAINS.includes(st)) return 'plains';
  return 'forest';
}

// each backdrop with its sky cut out (made once, the first night it's needed): a flood fill from the top edge through
// sky-blue pixels, each step only to a pixel close in color to the one before, so it follows the sky's gradient and stops at the
// cartoon outlines (clouds, hills, buildings stay). Night draws a sky behind this land picture.
const LAND = {};
function landOf(name) {
  if (name in LAND) return LAND[name];
  const im = IMG[name]; if (!im) return null;
  try {
    const W = im.width, H = im.height, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const x = cv.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0);
    const id = x.getImageData(0, 0, W, H), d = id.data, seen = new Uint8Array(W * H), st = [];
    const sky = (p) => { const i = p * 4, r = d[i], g = d[i + 1], b = d[i + 2]; return (b > 140 && b >= r + 15) || (r > 225 && g > 225 && b > 225); };
    const near = (p, q) => { const i = p * 4, j = q * 4; return Math.abs(d[i] - d[j]) + Math.abs(d[i + 1] - d[j + 1]) + Math.abs(d[i + 2] - d[j + 2]) < 24; };
    for (let cx = 0; cx < W; cx++) if (sky(cx)) { seen[cx] = 1; st.push(cx); }
    while (st.length) {
      const p = st.pop(), px = p % W;
      d[p * 4 + 3] = 0;
      for (const q of [px > 0 ? p - 1 : -1, px < W - 1 ? p + 1 : -1, p - W, p + W]) {
        if (q < 0 || q >= W * H || seen[q] || !sky(q) || !near(p, q)) continue;
        seen[q] = 1; st.push(q);
      }
    }
    // (cloud outlines are not sky, so they stay as thin night clouds: the user likes them)
    x.putImageData(id, 0, 0);
    return (LAND[name] = cv);
  } catch (_) { return (LAND[name] = null); }
}
// the night sky: deep blue, stars that drift slowly (they're far), and a moon that drifts faster than the stars but slower than
// the hills. scroll = how far the road has moved; a = how much night (0..1)
function nightSkyLayer(c, w, bh, scroll, a, seed = 3) {
  if (a <= 0) return;
  c.globalAlpha = a;
  const g = c.createLinearGradient(0, 0, 0, bh); g.addColorStop(0, '#060b26'); g.addColorStop(0.7, '#17224f'); g.addColorStop(1, '#2c3a6e');
  c.fillStyle = g; c.fillRect(0, 0, w, bh);
  let s = seed; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const so = scroll * 0.004, tw = performance.now() / 1000;
  for (let i = 0; i < w / 7; i++) {
    const x = ((r() * w - so) % w + w) % w, y = r() * bh * 0.75, z = r() > 0.85 ? 2 : 1.2, ph = r() * 6.3;
    c.fillStyle = `rgba(255,255,255,${0.55 + 0.35 * Math.sin(tw * 1.3 + ph)})`; c.fillRect(x, y, z, z);
  }
  // the moon comes round every 2.6 screen widths of sky
  const P = w * 2.6, mr = Math.max(8, bh * 0.09), mx = w + mr * 3 - (((scroll * 0.012) + w * 0.9) % P), my = bh * 0.2;
  if (mx > -mr * 3 && mx < w + mr * 3) {
    const gl = c.createRadialGradient(mx, my, mr * 0.8, mx, my, mr * 3); gl.addColorStop(0, 'rgba(230,236,255,.35)'); gl.addColorStop(1, 'rgba(230,236,255,0)');
    c.fillStyle = gl; c.beginPath(); c.arc(mx, my, mr * 3, 0, 7); c.fill();
    c.fillStyle = '#f3f0dc'; c.beginPath(); c.arc(mx, my, mr, 0, 7); c.fill();
    c.fillStyle = 'rgba(170,165,140,.45)';
    for (const [dx, dy, rr] of [[-0.35, -0.2, 0.22], [0.25, 0.15, 0.3], [-0.05, 0.45, 0.14], [0.4, -0.4, 0.12]]) { c.beginPath(); c.arc(mx + dx * mr, my + dy * mr, rr * mr, 0, 7); c.fill(); }
  }
  c.globalAlpha = 1;
}
// the backdrop picture across the top of the box, repeating mirror-image copies so it scrolls without seams
function backdrop(c, w, h, name, scroll, yTop, bh, pic) {
  const src = IMG[name], im = pic || src;
  if (!im) { const g = c.createLinearGradient(0, yTop, 0, yTop + bh); g.addColorStop(0, '#7ec8f0'); g.addColorStop(1, '#cfe9c3'); c.fillStyle = g; c.fillRect(0, yTop, w, bh); return; }
  const sw = src.width * bh / src.height, x0 = -(((scroll % (2 * sw)) + 2 * sw) % (2 * sw));
  for (let x = x0, i = 0; x < w; x += sw, i++) {
    if (i % 2 === 0) c.drawImage(im, x, yTop, sw + 1, bh);
    else { c.save(); c.translate(x + sw, yTop); c.scale(-1, 1); c.drawImage(im, 0, 0, sw + 1, bh); c.restore(); }
  }
}
// darken everything on the foreground layer (land, road, rig) for night, without touching what's transparent
function darken(f, w, h, a) { if (a <= 0) return; f.globalCompositeOperation = 'source-atop'; f.fillStyle = `rgba(8,14,44,${0.62 * a})`; f.fillRect(0, 0, w, h); f.globalCompositeOperation = 'source-over'; }
// scenery: day picture(s) on c, then at night the night sky over it and the picture's land (sky cut out) on the foreground layer f
function scenery(c, f, w, bh, o, scroll, seed) {
  const fade = o.prev && o.fade > 0 ? o.fade : 0;
  backdrop(c, w, 0, o.scene, scroll, 0, bh);
  if (fade) { c.globalAlpha = fade; backdrop(c, w, 0, o.prev, scroll, 0, bh); c.globalAlpha = 1; }
  if (o.night > 0) {
    nightSkyLayer(c, w, bh, o.dist ?? scroll / 0.06, o.night, seed);
    const L = landOf(o.scene), Lp = fade ? landOf(o.prev) : null;
    if (L) backdrop(f, w, 0, o.scene, scroll, 0, bh, L);
    if (Lp) { f.globalAlpha = fade; backdrop(f, w, 0, o.prev, scroll, 0, bh, Lp); f.globalAlpha = 1; }
  }
}
// marker lights on the trailer, lit at night, drawn over the darkened rig (rig drawn at x, y with scale k)
function rigLights(c, x, y, k, a) { if (a <= 0) return; c.save(); c.translate(x, y); c.scale(k, k); c.translate(0, -676); for (const [lx, ly] of trailerLights()) lightGlow(c, lx, ly, 1.3, a); c.restore(); }
// the road and rig go on their own layer, so night darkens them without darkening the sky twice, and stars never show through
let FG = null;
function fgLayer(c) {
  const cv = c.canvas; if (!FG) FG = document.createElement('canvas');
  if (FG.width !== cv.width || FG.height !== cv.height) { FG.width = cv.width; FG.height = cv.height; }
  const f = FG.getContext('2d'); f.setTransform(1, 0, 0, 1, 0, 0); f.clearRect(0, 0, FG.width, FG.height); f.setTransform(c.getTransform()); return f;
}
const GROUND_COL = { desert: '#c99a5a', city: '#8f9a7a' };
// rig scale so the whole rig fits a share of the box width
const rigK = (w, share) => share * w / (RIG_FRONT - RIG_BACK);

// ---------------------------------------------------------------- road cam
// o: { scene, prev (scene fading out), fade (0..1 of prev still showing), t (visual seconds), dist (visual px scrolled), mph, night (0..1), look, model, moving }
export function drawRoadCam(c, w, h, o) {
  const roadY = h * 0.78, bh = h * 0.8, near = o.dist, far = near * 0.06, fade = o.prev && o.fade > 0 ? o.fade : 0;
  // sky and scenery (the old picture fading out over the new one), and at night the land on the foreground layer
  const f = fgLayer(c);
  scenery(c, f, w, bh, o, far, 3);
  f.fillStyle = GROUND_COL[o.scene] || '#6f9a46'; f.fillRect(0, h * 0.66, w, h * 0.06);
  if (fade) { f.globalAlpha = fade; f.fillStyle = GROUND_COL[o.prev] || '#6f9a46'; f.fillRect(0, h * 0.66, w, h * 0.06); f.globalAlpha = 1; }
  f.fillStyle = '#3d4046'; f.fillRect(0, h * 0.69, w, h * 0.31);
  f.fillStyle = '#e9e4d0'; f.fillRect(0, h * 0.7, w, Math.max(1.5, h * 0.008)); f.fillRect(0, h * 0.965, w, Math.max(1.5, h * 0.008));
  const dw = w * 0.09, gap = w * 0.12, off = -((near % (dw + gap)) + (dw + gap)) % (dw + gap);
  f.fillStyle = '#ffd23f'; for (let x = off; x < w; x += dw + gap) f.fillRect(x, h * 0.835, dw, Math.max(2, h * 0.014));
  // roadside reflector posts and the odd mile marker, scrolling with the road
  const pg = w * 0.55, po = -((near % pg) + pg) % pg;
  for (let x = po, i = Math.floor(near / pg); x < w + 10; x += pg, i++) {
    f.fillStyle = '#f2f2f2'; f.fillRect(x, h * 0.6, Math.max(2, w * 0.004), h * 0.09);
    f.fillStyle = '#e84a2e'; f.fillRect(x, h * 0.61, Math.max(2, w * 0.004), h * 0.012);
    if (i % 4 === 0) { f.fillStyle = '#1b7a3d'; f.fillRect(x + w * 0.02, h * 0.56, w * 0.022, h * 0.06); f.fillStyle = '#fff'; f.fillRect(x + w * 0.026, h * 0.57, w * 0.01, h * 0.008); f.fillStyle = '#9aa0a6'; f.fillRect(x + w * 0.03, h * 0.62, 2, h * 0.07); }
  }
  // the rig, wheels turning
  const k = rigK(w, 0.62), x = w * 0.5 - (RIG_FRONT + RIG_BACK) / 2 * k, bob = o.moving ? Math.sin(o.t * 9) * 1.2 + (Math.sin(o.t * 2.3) > 0.97 ? 2 : 0) : 0;
  drawRigAt(f, o.look, x, roadY, k, { model: o.model, night: o.night > 0.5, spin: near / (86 * k), bob, small: w < 700, noDim: true });
  darken(f, w, h, o.night);
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(FG, 0, 0); c.restore();
  rigLights(c, x, roadY - bob * k, k, o.night > 0.3 ? Math.min(1, (o.night - 0.3) / 0.4) : 0);
  if (o.night > 0) {
    // headlights on the road ahead
    const fx = x + RIG_FRONT * k, g = c.createLinearGradient(fx, 0, fx + w * 0.4, 0);
    g.addColorStop(0, `rgba(255,236,170,${0.55 * o.night})`); g.addColorStop(1, 'rgba(255,236,170,0)');
    c.fillStyle = g; c.beginPath(); c.moveTo(fx, roadY - 40 * k); c.lineTo(w * 1.2, h * 0.7); c.lineTo(w * 1.2, h); c.lineTo(fx, roadY - 10 * k); c.closePath(); c.fill();
  }
}

// ---------------------------------------------------------------- parked: a backdrop, flat lot, rig sliding in (p 0..1)
// o: { scene, p (0..1 of the pull-in), night, look, model, share }
export function drawParked(c, w, h, o) {
  const lotY = h * 0.8, bh = h * 0.82, f = fgLayer(c);
  scenery(c, f, w, bh, { ...o, dist: 0 }, 0, 9);
  f.fillStyle = '#4a4d52'; f.fillRect(0, h * 0.76, w, h * 0.24);
  f.fillStyle = 'rgba(255,255,255,.55)'; for (let x = w * 0.06; x < w; x += w * 0.24) f.fillRect(x, h * 0.9, w * 0.12, Math.max(2, h * 0.012));
  const k = rigK(w, o.share || 0.72), x1 = w * 0.5 - (RIG_FRONT + RIG_BACK) / 2 * k, e = 1 - Math.pow(1 - Math.min(1, o.p ?? 1), 3);
  const x = x1 - (1 - e) * w * 1.15, spin = (x - x1) / (86 * k);
  drawRigAt(f, o.look, x, lotY, k, { model: o.model, night: o.night > 0.5, spin, small: w < 700, noDim: true });
  darken(f, w, h, o.night); c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(FG, 0, 0); c.restore();
  rigLights(c, x, lotY, k, o.night > 0.5 ? 1 : 0);
}

// ---------------------------------------------------------------- lookout photo: the rig at a pull-off with the view behind it
export function drawPhoto(c, w, h, o) {
  const bh = h * 0.86, f = fgLayer(c);
  scenery(c, f, w, bh, { ...o, dist: 0 }, o.pan || 0, 21);
  f.fillStyle = o.scene === 'desert' ? '#b98b55' : '#7d8a5a'; f.fillRect(0, h * 0.8, w, h * 0.2);
  f.fillStyle = '#8b8f94'; f.fillRect(0, h * 0.84, w, h * 0.16); // gravel pull-off
  f.fillStyle = '#6b4423'; for (let x = w * 0.04; x < w; x += w * 0.16) f.fillRect(x, h * 0.74, Math.max(2, w * 0.008), h * 0.1); // log rail
  f.fillRect(0, h * 0.76, w, Math.max(2, h * 0.012));
  const k = rigK(w, 0.6), rx = w * 0.44 - (RIG_FRONT + RIG_BACK) / 2 * k;
  drawRigAt(f, o.look, rx, h * 0.93, k, { model: o.model, night: o.night > 0.5, small: w < 700, noDim: true });
  darken(f, w, h, o.night); c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(FG, 0, 0); c.restore();
  rigLights(c, rx, h * 0.93, k, o.night > 0.5 ? 1 : 0);
}

// ---------------------------------------------------------------- the sleeper bunk: a blanket lump breathing, Zzz, the clock running
// o: { t (seconds), k (0..1 of the night), lump: [x, y, w, h] as shares of the picture }
const LUMP = [0.2, 0.44, 0.75, 0.25]; // where the blanket lump is in bunk.jpg (shares of the picture)
export function drawBunk(c, w, h, o) {
  const im = IMG.bunk;
  c.fillStyle = '#0f1530'; c.fillRect(0, 0, w, h);
  if (!im) return;
  const s = Math.max(w / im.width, h / im.height), dw = im.width * s, dh = im.height * s, dx = (w - dw) / 2, dy = (h - dh) / 2;
  c.drawImage(im, dx, dy, dw, dh);
  // breathing: stretch the band with the lump a little, anchored at its bottom
  const [lx, ly, lw, lh] = o.lump || LUMP, br = (Math.sin(o.t * 1.6) + 1) / 2, ex = br * dh * 0.012;
  c.drawImage(im, lx * im.width, ly * im.height, lw * im.width, lh * im.height, dx + lx * dw, dy + ly * dh - ex, lw * dw, lh * dh + ex);
  // Zzz drifting up from the pillow end
  c.font = `900 ${Math.round(h * 0.07)}px Overpass, system-ui, sans-serif`; c.textAlign = 'center';
  for (let i = 0; i < 3; i++) {
    const q = ((o.t * 0.45 + i / 3) % 1), zx = dx + (lx + lw * 0.12) * dw + q * w * 0.08, zy = dy + ly * dh - q * h * 0.25;
    c.globalAlpha = Math.sin(q * Math.PI); c.fillStyle = '#e8eeff'; c.font = `900 ${Math.round(h * (0.04 + q * 0.04))}px Overpass, system-ui, sans-serif`; c.fillText('Z', zx, zy);
  }
  c.globalAlpha = 1;
  // morning light creeping in at the end
  const m = Math.max(0, (o.k - 0.7) / 0.3);
  if (m > 0) { c.fillStyle = `rgba(255,190,110,${0.28 * m})`; c.fillRect(0, 0, w, h); }
  else { c.fillStyle = 'rgba(10,16,48,.18)'; c.fillRect(0, 0, w, h); }
}
