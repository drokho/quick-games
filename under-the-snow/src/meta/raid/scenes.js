// THE RAID'S TWO SCENES, which only show: nothing here reads the save or decides anything.
//   playCutscene(root, { crowd, cast, skippable, onDone })   the raid on the camp, drawn over the camp's photograph
//   playArrival(root, { cast, others, onDone })              the field report, the flight out, the base, the briefing
// The cutscene is one canvas laid out like the camp scene (390 units wide, the photograph pinned to the
// bottom), so everything stands where it does at camp. The people are the game's own figures and the
// leviathans its own model (monsters/art), made at this screen's size and kept.
import { noiseHit, sfx, tone } from '../../core/audio.js';
import { monsterPicture } from '../../monsters/art/index.js';
import { LOOKS, figureCanvasPose, lookOf } from '../../party/figure.js';
import { photoImg } from '../photos.js';
import { el } from '../ui.js';
import campArt from '../../art/gen/camp.webp';
import wreckArt from '../../art/gen/wreck.webp';
import arrivalArt from '../../art/gen/arrival.webp';
import baseArt from '../../art/gen/base.webp';
import worldArt from '../../art/gen/world.webp';

const K = 0.62, UW = 390, IH = UW * 1376 / 768, MIN_UH = 510;
export const CUT_LEN = 36;            // seconds
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = k => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
const span = (t, a, b) => clamp((t - a) / (b - a), 0, 1);
const rnd = seed => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const load = src => { const o = { img: new Image(), ok: false }; o.img.decoding = 'async'; o.img.onload = () => { o.ok = true; }; o.img.src = src; return o; };

// what is said under the picture, and when (few, and short: the picture does the telling)
const LINES = cast => [
  [1, 5, 'The camp. Everyone you brought home.'],
  [11.4, 14.2, `${cast.names.sci || 'Ansel'} is listening to something.`],
  [31.6, 36, 'The camp is gone. Five of you are left. Run.']
];
// THE CAMERA: [from, to, zoom at from, zoom at to, where it looks (fractions of the picture) at from, at to]. A jump between rows is a cut.
const SHOTS = [
  [0, 6, 1, 1.12, [0.40, 0.68], [0.40, 0.68]],        // the camp, pushing in slowly
  [6, 11, 2.6, 2.8, [0.26, 0.385], [0.46, 0.39]],      // cut: along the treeline
  [11, 14.4, 1.26, 1.34, [0.33, 0.62], [0.33, 0.62]],  // cut: the scientist, his back to the fire
  [14.4, 22.6, 1.14, 1.0, [0.42, 0.66], [0.42, 0.66]],// cut: the camp as they come in
  [22.6, 30.4, 1.0, 1.07, [0.5, 0.6], [0.5, 0.6]],    // the dark, and what comes up through it
  [30.4, 36, 1.26, 1.0, [0.5, 0.62], [0.5, 0.62]]     // what is left, pulling back
];

// o: { crowd: [kinds at camp, besides the cast], cast: { names, ids: { sci, mech, pilot, medic } }, skippable, onDone(skipped) }
export function playCutscene(root, o) {
  const cast = o.cast || { names: {}, ids: {} };
  const cvs = el('canvas', { class: 'raidCanvas', 'aria-hidden': 'true' });
  const cap = el('p', { class: 'raidCap', 'aria-live': 'polite' });
  const skip = o.skippable ? el('button', { class: 'raidSkip', type: 'button', id: 'mRaidSkip', text: 'Skip', onclick: () => done(true) }) : null;
  const go = el('button', { class: 'mBtn raidGo', type: 'button', id: 'mRaidNext', text: 'Run', hidden: 'hidden', onclick: () => done(false) });
  const box = el('div', { class: 'raidCut' }, cvs, el('div', { class: 'raidShade' }), cap, go, skip);
  root.replaceChildren(box);
  const camp = load(campArt), wreck = load(wreckArt);
  let L = null, raf = 0, last = 0, t = 0, over = false, speed = 1, cued = new Set(), giantPic = null, puffPic = null, glowPic = null;
  const x = cvs.getContext('2d');

  function layout() {
    const w = box.clientWidth, h = box.clientHeight; if (!w || !h) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1), u = Math.min(Math.max(w / UW, h / IH), h / MIN_UH), UH = h / u, ox = (w - UW * u) / 2, oy = UH - IH;
    cvs.width = Math.round(w * dpr); cvs.height = Math.round(h * dpr);
    // (figures are made at twice the size they are at rest, so a close shot is still sharp)
    L = { w, h, dpr, u, UH, ox, oy, P: (fx, fy) => ({ x: fx * UW, y: oy + fy * IH }), figPx: Math.max(0.5, Math.round(1.2 * u * dpr * 1.6 * 8) / 8) };
    pics.clear(); levs.clear(); giantPic = null;
    stage();
  }
  // ---- pictures. People are made in the game's colours and then put into the night: darkened and cooled, or warmed by the fire. ----
  const pics = new Map(), levs = new Map();
  function toned(src, rgba) {
    const c = document.createElement('canvas'); c.width = src.width; c.height = src.height; const g = c.getContext('2d');
    g.drawImage(src, 0, 0); g.globalCompositeOperation = 'source-atop'; g.fillStyle = rgba; g.fillRect(0, 0, c.width, c.height); return c;
  }
  function fig(kind, facing, frame, pose, key) {
    const id = kind + '|' + facing + '|' + frame + '|' + key;
    let p = pics.get(id); if (p !== undefined) return p;
    try {
      const m = figureCanvasPose(kind === 'player' ? LOOKS.player : (LOOKS[kind] || lookOf(kind)), facing, frame, pose, L.figPx);
      p = m ? { ox: m.ox, oy: m.oy, w: m.cv.width, h: m.cv.height, cold: toned(m.cv, 'rgba(8,13,26,.74)'), warm: toned(toned(m.cv, 'rgba(10,10,16,.62)'), 'rgba(255,120,36,.2)') } : null;
    } catch (e) { p = null; }
    pics.set(id, p); return p;
  }
  function lev(wide, yaw, jaw) {
    const id = wide + '|' + yaw + '|' + jaw; let c = levs.get(id); if (c !== undefined) return c;
    try { const m = monsterPicture('leviathan', Math.max(0.5, wide / 190 * L.u * L.dpr * 1.4), yaw, jaw); c = m ? toned(m, 'rgba(6,10,20,.7)') : null; } catch (e) { c = null; }
    levs.set(id, c); return c;
  }
  // one person: a long shadow thrown away from the fire while it burns, then the figure, warm on the fire's side of the camp
  function person(a, pose, alpha = 1) {
    const moving = pose === 'run' || pose === 'walk', frame = moving ? Math.floor(t * (pose === 'run' ? 19 : 12) + a.ph) % 12 : 's';
    const po = pose === 'run' ? { gait: 'run' } : pose === 'held' ? { up: 1, wide: 1, wave: Math.floor(t * 7 + a.ph) % 2 } : pose === 'cold' ? { cold: 1 } : {};
    const p = fig(a.kind, a.facing, frame, po, pose === 'held' ? 'h' + po.wave : pose === 'run' ? 'r' : pose === 'cold' ? 'c' : ''); if (!p) return;
    const s = 1 / (L.u * L.dpr * 1.6), w = p.w * s, h = p.h * s, fk = fireLevel(), d = Math.hypot(a.x - fire.x, (a.y - fire.y) / K), lit = fk * clamp(1.25 - d / 120, 0, 1);
    if (pose !== 'held' && lit > 0.05) {
      const dx = (a.x - fire.x) / (d || 1), dy = (a.y - fire.y) / K / (d || 1), len = 16 + d * 0.22;
      x.save(); x.globalAlpha = 0.34 * lit * alpha; x.translate(a.x, a.y); x.rotate(Math.atan2(dy * K, dx)); x.fillStyle = '#04070d'; x.beginPath(); x.ellipse(len / 2, 0, len / 2 + 3, 2.6, 0, 0, 7); x.fill(); x.restore();
    } else if (pose !== 'held') { x.globalAlpha = 0.3 * alpha; x.fillStyle = '#04070d'; x.beginPath(); x.ellipse(a.x, a.y, 6, 2.4, 0, 0, 7); x.fill(); }
    x.globalAlpha = alpha;
    const put = pic => { if (pose === 'held') { x.save(); x.translate(a.x, a.y - 5); x.rotate((a.dir || 1) * (1.25 + Math.sin(t * 22 + a.ph) * 0.14)); x.drawImage(pic, -p.ox * s, -p.oy * s + 5, w, h); x.restore(); } else x.drawImage(pic, a.x - p.ox * s, a.y - p.oy * s, w, h); };
    put(p.cold); if (lit > 0.05) { x.globalAlpha = alpha * Math.min(1, lit * 1.2); put(p.warm); }
    x.globalAlpha = 1;
  }

  // ---- who stands where, and what happens to each of them ----
  let actors = [], ridges = [], fire = null, lamps = [], flakes = [], fireOut = 21.2;
  const bez = (f, k) => { const m = 1 - k; return { x: m * m * f.a.x + 2 * m * k * f.mid.x + k * k * f.b.x, y: m * m * f.a.y + 2 * m * k * f.mid.y + k * k * f.b.y }; };
  // where a ridge's head is: it comes down through the trees (6.5 to 10.5), waits at their edge, then comes into the camp
  function head(r) {
    if (t < r.s0) return null;
    if (t < r.t0) { const k = ease(span(t, r.s0, r.s0 + 3.4)); return { x: r.s.x + (r.a.x - r.s.x) * k, y: r.s.y + (r.a.y - r.s.y) * k, wait: k >= 1, k: 0 }; }
    const k = span(t, r.t0, r.t0 + r.len), q = bez(r, k); return { x: q.x, y: q.y, k, done: k >= 1 };
  }
  const fireLevel = () => (t >= fireOut ? Math.max(0, 1 - (t - fireOut) / 0.25) * 0.5 : 1) * (0.86 + Math.sin(t * 9) * 0.06 + Math.sin(t * 23.7) * 0.05 + (t > 14.5 ? Math.sin(t * 41) * 0.05 : 0));
  function stage() {
    const R = rnd(11), P = L.P; fire = P(0.368, 0.712);
    // the ridges: [in the trees, at their edge, a point on the way, where it ends], when it leaves the edge, how long it takes
    const D = [
      [[0.50, 0.395], [0.47, 0.455], [0.41, 0.60], [0.30, 0.88], 15.0, 6.2],      // through the middle, and through the fire
      [[0.05, 0.47], [0.08, 0.535], [0.18, 0.63], [0.33, 0.80], 14.6, 5.2],       // down the left, past the tents
      [[0.31, 0.40], [0.29, 0.462], [0.25, 0.53], [0.37, 0.67], 15.6, 4.6],       // past the lab
      [[0.64, 0.40], [0.62, 0.468], [0.67, 0.565], [0.47, 0.76], 15.3, 5.0],      // past the workshop
      [[0.99, 0.56], [0.95, 0.61], [0.74, 0.73], [0.42, 0.815], 16.0, 5.0]        // in from the right
    ];
    ridges = D.map(([s, a, mid, b, t0, len], i) => ({ s: P(...s), a: P(...a), mid: P(...mid), b: P(...b), s0: 6.6 + i * 0.5, t0, len, ph: R() * 6 }));
    // when a ridge passes a light, the light dies: each lamp goes out as the nearest ridge reaches it
    const lights = [P(0.205, 0.69), P(0.21, 0.775), P(0.40, 0.80), P(0.232, 0.478), P(0.70, 0.558), P(0.564, 0.381)];
    lamps = lights.map((q, i) => { let at = 20.4, best = 70; for (const r of ridges) for (let k = 0; k <= 1; k += 0.04) { const h = bez(r, k), d = Math.hypot(h.x - q.x, h.y - q.y); if (d < best) { best = d; at = r.t0 + r.len * k; } } return { q, at: i === 5 ? 17.4 : at, mast: i === 5 }; });
    { const r = ridges[0]; let best = 1e9; for (let k = 0; k <= 1; k += 0.02) { const h = bez(r, k), d = Math.hypot(h.x - fire.x, h.y - fire.y); if (d < best) { best = d; fireOut = r.t0 + r.len * k; } } }
    // the crowd round the fire. Three of them are taken where you can see it; the rest run for the dark and do not come back
    const kinds = (o.crowd || []).slice(0, 9), n = kinds.length, rx = 34 + Math.min(n, 9) * 2;
    actors = kinds.map((kind, i) => {
      const an = Math.PI * 2 * (0.11 + 0.78 * (i + 0.5) / Math.max(1, n)), px = fire.x + Math.sin(an) * rx * (i % 2 ? 1.08 : 0.94), py = fire.y + Math.cos(an) * rx * K * (i % 2 ? 1.08 : 0.94) + 3;
      return { kind, x: px, y: py, hx: px, hy: py, face0: ((Math.round(Math.atan2(fire.x - px, (fire.y - py) / K) / (Math.PI / 4)) % 8) + 8) % 8, ph: R() * 6, crowd: true };
    });
    const crowd = actors.slice();
    for (const [ri, kk] of [[1, 0.62], [3, 0.7], [0, 0.5]]) {
      const r = ridges[ri], at = r.t0 + r.len * kk, q = bez(r, kk), a = crowd.filter(c => !c.take).sort((p, q2) => Math.hypot(p.hx - q.x, p.hy - q.y) - Math.hypot(q2.hx - q.x, q2.hy - q.y))[0];
      if (a) { a.take = { r, k: kk, at, x: q.x + (a.hx < q.x ? -7 : 7), y: q.y + 2 }; a.dir = r.a.x < q.x ? -1 : 1; }
    }
    for (const a of crowd) if (!a.take) { const side = a.hx < fire.x ? -1 : 1; a.flee = { at: 15.4 + R() * 1.6, x: a.hx + side * (90 + R() * 80), y: a.hy + 40 + R() * 90 }; }
    // the ones who get out: you and the four, a little apart; the scientist nearest the trees, his back to the fire
    for (const [kind, fx, fy, facing] of [['sci', 0.30, 0.605, 4], ['player', 0.50, 0.75, 7], ['mech', 0.565, 0.715, 6], ['pilot', 0.61, 0.752, 6], ['medic', 0.545, 0.785, 7]]) {
      if (kind !== 'player' && kind !== 'sci' && !cast.ids[kind]) continue;
      const q = P(fx, fy); actors.push({ kind, x: q.x, y: q.y, hx: q.x, hy: q.y, face0: facing, ph: R() * 6, out: true });
    }
    flakes = Array.from({ length: 70 }, (_, i) => ({ x: (i * 97) % 430, y: (i * 61) % 800, r: 0.5 + (i % 4) * 0.28, v: 14 + (i % 5) * 7, w: 5 + (i % 3) * 4 }));
  }

  // ---- sound, once each ----
  const cue = (at, fn) => { if (t >= at && !cued.has(at)) { cued.add(at); if (!over && speed > 0) try { fn(); } catch (e) {} } };
  function sounds() {
    cue(6.05, () => noiseHit(300, 0.5, 0.12, 4.5, 'lowpass'));                                   // wind in the trees
    cue(7.2, () => tone(58, 46, 0.22, 3.6, 'sine'));
    cue(11.1, () => tone(1900, 1900, 0.025, 2.4, 'sine'));                                        // a thin ringing: what he hears
    cue(14.6, () => { tone(64, 40, 0.4, 5, 'sawtooth'); noiseHit(220, 0.6, 0.25, 5, 'lowpass'); sfx.wake(); });
    for (const l of lamps) cue(l.at, () => { noiseHit(3200, 8, 0.2, 0.05); tone(1400, 300, 0.07, 0.18, 'square'); });
    for (const a of actors) if (a.take) cue(a.take.at, () => { sfx.grab(); tone(980, 380, 0.2, 0.55, 'sawtooth'); });
    cue(18.6, () => tone(1050, 420, 0.1, 0.5, 'sawtooth')); cue(19.7, () => tone(880, 360, 0.08, 0.6, 'sawtooth')); cue(20.5, () => tone(1150, 500, 0.06, 0.4, 'sawtooth'));
    cue(fireOut, () => { noiseHit(900, 0.8, 0.4, 0.4, 'lowpass'); sfx.thump(); });
    cue(23.7, () => tone(48, 44, 0.5, 0.16, 'sine')); cue(24.5, () => tone(48, 44, 0.6, 0.16, 'sine')); cue(25.2, () => tone(48, 44, 0.7, 0.16, 'sine'));   // the ground, knocking
    cue(25.7, () => { tone(46, 24, 0.75, 4.2, 'sawtooth'); noiseHit(150, 0.5, 0.6, 4, 'lowpass'); });
    cue(26.6, () => { sfx.caught(); noiseHit(500, 0.5, 0.7, 1.8, 'lowpass'); });
    cue(27.6, () => sfx.snap()); cue(28.2, () => { sfx.thump(); noiseHit(2000, 0.4, 0.3, 2.5, 'highpass'); });
    cue(31, () => noiseHit(400, 0.4, 0.08, 4, 'lowpass'));
  }

  // ---- one frame ----
  const glow = (px, py, r, a, rgb) => { if (a <= 0) return; if (!glowPic) glowPic = {}; let g = glowPic[rgb]; if (!g) { g = glowPic[rgb] = document.createElement('canvas'); g.width = g.height = 128; const c = g.getContext('2d'), gr = c.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, `rgba(${rgb},1)`); gr.addColorStop(0.4, `rgba(${rgb},.45)`); gr.addColorStop(1, `rgba(${rgb},0)`); c.fillStyle = gr; c.fillRect(0, 0, 128, 128); } x.globalAlpha = Math.min(1, a); x.drawImage(g, px - r, py - r * K, r * 2, r * 2 * K); x.globalAlpha = 1; };
  const puff = (px, py, w, h, a) => { if (a <= 0) return; if (!puffPic) { puffPic = document.createElement('canvas'); puffPic.width = puffPic.height = 64; const g2 = puffPic.getContext('2d'), gr = g2.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(236,244,252,.95)'); gr.addColorStop(0.5, 'rgba(222,234,248,.55)'); gr.addColorStop(1, 'rgba(222,234,248,0)'); g2.fillStyle = gr; g2.fillRect(0, 0, 64, 64); } x.globalAlpha = Math.min(1, a); x.drawImage(puffPic, px - w / 2, py - h / 2, w, h); x.globalAlpha = 1; };
  // a ridge: snow heaved up over something moving under it. A groove behind, a lit crest, spray off the front.
  function ridge(r) {
    const h = head(r); if (!h) return;
    if (t >= r.t0) {
      const pts = []; for (let i = 0; i <= 22; i++) pts.push(bez(r, i / 22 * h.k));
      const path = () => { x.beginPath(); pts.forEach((q, i) => (i ? x.lineTo(q.x, q.y) : x.moveTo(q.x, q.y))); };
      x.lineCap = 'round'; x.lineJoin = 'round';
      x.strokeStyle = 'rgba(214,228,244,.16)'; x.lineWidth = 9; path(); x.stroke();
      x.strokeStyle = 'rgba(10,18,34,.36)'; x.lineWidth = 4.2; path(); x.stroke();
      x.strokeStyle = 'rgba(4,8,18,.3)'; x.lineWidth = 1.4; path(); x.stroke();
    }
    if (h.done) return;
    const bob = h.wait ? Math.sin(t * 2.2 + r.ph) * 0.6 : 0, sz = h.wait ? 0.8 : 1;
    x.fillStyle = 'rgba(4,8,18,.5)'; x.beginPath(); x.ellipse(h.x + 1.5, h.y + 2, 10 * sz, 3.6 * sz, 0, 0, 7); x.fill();
    puff(h.x, h.y - 1.5 + bob, 20 * sz, 9 * sz, 0.5);
    x.fillStyle = 'rgba(226,236,248,.42)'; x.beginPath(); x.ellipse(h.x, h.y - 2 + bob, 6 * sz, 1.8 * sz, 0, Math.PI, Math.PI * 2); x.fill();
    if (!h.wait) for (let i = 0; i < 7; i++) { const k = ((t * 2.3 + i / 7 + r.ph) % 1), an = r.ph + i * 2.4; x.fillStyle = `rgba(236,244,252,${0.7 * (1 - k)})`; x.fillRect(h.x + Math.cos(an) * k * 16, h.y - 2 - Math.sin(k * Math.PI) * 11 + Math.sin(an) * k * 5, 1.5, 1.5); }
  }
  function draw() {
    const { u, dpr, ox, oy, UH } = L, P = L.P;
    // the camera
    const sh = SHOTS.find(s => t >= s[0] && t < s[1]) || SHOTS[SHOTS.length - 1], ck = ease(span(t, sh[0], sh[1])), z = sh[2] + (sh[3] - sh[2]) * ck;
    const f = P(sh[4][0] + (sh[5][0] - sh[4][0]) * ck, sh[4][1] + (sh[5][1] - sh[4][1]) * ck), cx = UW / 2, cy = UH * 0.46;
    const quake = t > 23.6 && t < 31.5 ? (t < 26 ? Math.pow(span(t, 23.6, 26), 2) * 2.4 : (1 - span(t, 27.5, 31.5)) * 8) : (t > 14.6 && t < fireOut ? 0.5 : 0);
    const qx = (Math.sin(t * 61) + Math.sin(t * 37.3)) * quake * 0.6, qy = (Math.cos(t * 53) + Math.sin(t * 29.1)) * quake * 0.6;
    x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.fillStyle = '#04060a'; x.fillRect(0, 0, cvs.width, cvs.height);
    const tx = f.x + (cx - f.x) * (1 - 1 / z) * 0.9, ty = f.y + (cy - f.y) * (1 - 1 / z) * 0.9;        // what it looks at drifts toward the middle of the screen as it closes in
    x.setTransform(u * dpr * z, 0, 0, u * dpr * z, (ox + (tx - f.x * z) * u + qx * u) * dpr, ((ty - f.y * z) * u + qy * u) * dpr);
    x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
    const after = t >= 30.4, fk = fireLevel();
    if (!after && camp.ok) x.drawImage(camp.img, 0, oy, UW, IH);
    if (after && wreck.ok) x.drawImage(wreck.img, 0, oy, UW, IH);
    if (!after) {
      // lights dying: a stutter, then out
      for (const l of lamps) { const d = t - l.at; if (d < -0.5) continue; const k = d < 0 ? (Math.sin(t * 70) > 0.2 ? 0.55 : 0) : 1, q = l.q, r = l.mast ? 22 : 66; const g = x.createRadialGradient(q.x, q.y - (l.mast ? 0 : 8), 2, q.x, q.y - (l.mast ? 0 : 8), r); g.addColorStop(0, `rgba(5,8,13,${0.94 * k})`); g.addColorStop(0.6, `rgba(5,8,13,${0.72 * k})`); g.addColorStop(1, 'rgba(5,8,13,0)'); x.fillStyle = g; x.fillRect(q.x - r - 4, q.y - r - 12, r * 2 + 8, r * 2 + 8); }
      // the fire's light on the snow
      x.globalCompositeOperation = 'lighter'; glow(fire.x, fire.y, 150 * (0.9 + fk * 0.12), 0.5 * fk, '255,150,60'); x.globalCompositeOperation = 'source-over';
      for (const r of ridges) ridge(r);
    }
    // everything that stands up, back to front
    const list = [];
    if (!after) for (const a of actors) {
      a.facing = a.face0;
      if (a.take) {
        const k = span(t, a.take.at, a.take.at + 2.6);
        if (k >= 1) continue;
        if (k <= 0) { const run = span(t, a.take.at - 1.3, a.take.at); a.x = a.hx + (a.take.x - a.hx) * run; a.y = a.hy + (a.take.y - a.hy) * run; if (run > 0) a.facing = a.take.x < a.hx ? 6 : 2; list.push({ y: a.y, fn: () => person(a, run > 0 && run < 1 ? 'run' : t > 14.8 ? 'cold' : 'stand') }); continue; }
        // the snow opens beside them, the jaws have them, and they go back up the furrow on their back
        const q = bez(a.take.r, a.take.k * (1 - ease(span(k, 0.22, 1)) * 0.93)), fade = 1 - span(k, 0.72, 1), up = Math.sin(span(k, 0, 0.2) * Math.PI / 2);
        if (k > 0.22) { a.x = q.x; a.y = q.y; }
        list.push({ y: a.y + 1, fn: () => {
          const c = lev(46, a.dir > 0 ? 0.5 : 2.6, k < 0.3 ? 1 : 0.35);
          for (let i = 0; i < 5; i++) puff(a.x + Math.cos(i * 2.2 + a.ph) * 12 * up, a.y - 2 - Math.abs(Math.sin(i * 1.7)) * 12 * up * (k < 0.3 ? 1 : 0.4), 26, 16, 0.8 * fade);
          if (c) { const s = 1 / (L.u * L.dpr * 1.4), w = c.width * s, h = c.height * s; x.save(); x.globalAlpha = fade; x.beginPath(); x.rect(a.x - w, a.y - h * 1.6, w * 2, h * 1.6 + 1.5); x.clip(); x.drawImage(c, a.x - w / 2 + a.dir * 7, a.y - (k < 0.22 ? up : 0.5) * h * 0.7, w, h); x.restore(); }
          person(a, 'held', fade);
          puff(a.x + a.dir * 4, a.y + 1, 34, 12, 0.7 * fade);
        } });
        continue;
      }
      if (a.flee) {
        const k = span(t, a.flee.at, a.flee.at + 3.2), e = k * k * (3 - 2 * k) * 0.5 + k * 0.5;
        a.x = a.hx + (a.flee.x - a.hx) * e; a.y = a.hy + (a.flee.y - a.hy) * e; if (k > 0) a.facing = a.flee.x < a.hx ? 7 : 1;
        const alpha = 1 - span(k, 0.55, 1); if (alpha <= 0) continue;
        list.push({ y: a.y, fn: () => person(a, k > 0 && k < 1 ? 'run' : t > 14.8 ? 'cold' : 'stand', alpha) }); continue;
      }
      // the five: they turn to look, then run for the bottom of the picture as the fire goes
      const run = span(t, fireOut - 1.5 + a.ph * 0.05, fireOut + 1.6);
      if (a.kind === 'sci' && run <= 0) a.facing = 4;
      else if (run > 0) { a.x = a.hx + (UW * 0.52 - a.hx) * ease(run) * 0.5; a.y = a.hy + (UH + 50 - a.hy) * run * run; a.facing = 0; }
      else if (t > 14.8) a.facing = [5, 4, 3, 4][Math.floor((t + a.ph) * 0.9) % 4];
      else if (t > 11.6 && a.kind !== 'sci') a.facing = 5;
      if (a.y < UH + 30) list.push({ y: a.y, fn: () => person(a, run > 0 ? 'run' : 'stand') });
    }
    if (!after && fk > 0.02) list.push({ y: fire.y + 1, fn: () => {
      const hgt = 30 * fk, tongue = (off, wd, h2, col, ph) => { const sway = Math.sin(t * 7 + ph) * 2.2, top = fire.y - 3 - h2 * (0.86 + Math.sin(t * 11 + ph) * 0.14); x.fillStyle = col; x.beginPath(); x.moveTo(fire.x + off - wd, fire.y - 1); x.quadraticCurveTo(fire.x + off - wd * 1.1 + sway * 0.3, fire.y - h2 * 0.5, fire.x + off + sway, top); x.quadraticCurveTo(fire.x + off + wd * 1.1 + sway * 0.3, fire.y - h2 * 0.5, fire.x + off + wd, fire.y - 1); x.fill(); };
      x.globalCompositeOperation = 'lighter'; glow(fire.x, fire.y - hgt * 0.5, 30, 0.8 * fk, '255,170,80'); x.globalCompositeOperation = 'source-over';
      tongue(-5, 5, hgt * 0.72, '#e0661a', 1); tongue(5, 5, hgt * 0.8, '#e87a1c', 2.3); tongue(0, 7, hgt, '#f2a516', 0); tongue(0, 4, hgt * 0.62, '#ffe08a', 4);
    } });
    list.sort((p, q) => p.y - q.y); for (const it of list) it.fn();
    // the fire kicked apart as the ridge goes through it: embers thrown, then nothing
    if (!after && t >= fireOut && t < fireOut + 1.6) for (let i = 0; i < 26; i++) { const k = (t - fireOut) / (0.7 + (i % 5) * 0.2); if (k >= 1) continue; const an = i * 2.4, v = 30 + (i % 7) * 12; x.fillStyle = `rgba(255,${150 + (i % 4) * 20},70,${1 - k})`; x.fillRect(fire.x + Math.cos(an) * v * k, fire.y - 4 + Math.sin(an) * v * k * K - Math.sin(k * Math.PI) * (14 + (i % 3) * 10), 1.6, 1.6); }

    // the dark: it deepens as each light goes, the fire holds a circle of it back, and then there is none
    if (!after) {
      const out = lamps.filter(l => t >= l.at).length / lamps.length, deep = t >= fireOut ? Math.min(0.955, 0.6 + (t - fireOut) * 1.6) : span(t, 6, 6.01) * 0.0 + out * 0.5 + span(t, 14.4, 20) * 0.1;
      const lift = t > 25.2 ? ease(span(t, 25.2, 27)) * 0.34 : 0, a = Math.max(0, deep - lift);
      if (a > 0) {
        const X0 = -UW, W2 = UW * 3;
        if (t < fireOut) { const g = x.createRadialGradient(fire.x, fire.y, 20, fire.x, fire.y, 190); g.addColorStop(0, 'rgba(3,6,12,0)'); g.addColorStop(0.5, `rgba(3,6,12,${a * 0.55})`); g.addColorStop(1, `rgba(3,6,12,${a})`); x.save(); x.translate(fire.x, fire.y); x.scale(1, K * 1.2); x.translate(-fire.x, -fire.y); x.fillStyle = g; x.fillRect(X0, -UH * 2, W2, UH * 6); x.restore(); }
        else { x.fillStyle = `rgba(3,6,12,${a})`; x.fillRect(X0, -UH, W2, UH * 3); }
      }
    }
    // WHAT COMES UP: the ground swells, breaks, and the giant stands out of it, black against the mist, snow sheeting off it
    if (!after && t > 24.6) {
      const g = P(0.5, 0.60), ground = g.y + 62, swell = ease(span(t, 24.6, 26.4)), gk = t < 26.2 ? 0 : t < 28.3 ? ease(span(t, 26.2, 28.3)) : 1;
      x.globalCompositeOperation = 'lighter'; glow(g.x, g.y - 60, 300, 0.2 * ease(span(t, 25.2, 27.4)), '120,150,190'); x.globalCompositeOperation = 'source-over';   // the mist behind it, so it reads as a shape
      // the swell: a dome of snow lifting, cracks running out from it
      for (let i = 0; i < 10; i++) puff(g.x + Math.cos(i * 1.9) * 70 * swell, ground - 8 * swell + Math.sin(i * 1.9) * 16 * swell, 120 * swell + 10, 40 * swell + 4, 0.16 * swell);
      x.strokeStyle = `rgba(4,8,16,${0.7 * swell})`; x.lineWidth = 1.6; for (let i = 0; i < 9; i++) { const an = i * 0.7 + 0.2, r0 = 30 * swell, r1 = (70 + (i % 3) * 40) * swell; x.beginPath(); x.moveTo(g.x + Math.cos(an) * r0, ground + Math.sin(an) * r0 * 0.3); x.lineTo(g.x + Math.cos(an + 0.15) * r1, ground + Math.sin(an + 0.15) * r1 * 0.34); x.stroke(); }
      if (gk > 0) {
        if (giantPic === null) { try { const m = monsterPicture('leviathan', Math.max(0.6, 470 / 190 * L.u * L.dpr * 0.5), 0.35, 1); giantPic = m ? toned(m, 'rgba(3,6,12,.8)') : false; } catch (e) { giantPic = false; } }
        for (let i = 0; i < 16; i++) puff(g.x + Math.cos(i * 0.9 + t * 0.3) * 130 * Math.min(1, gk * 1.6), ground - 10 - Math.abs(Math.sin(i * 1.3 + t * 3)) * 46 * gk, 90, 56, 0.26);
        if (giantPic) {
          const sc = 2 / (L.u * L.dpr), w = giantPic.width * sc, h = giantPic.height * sc;
          x.save(); x.beginPath(); x.rect(-UW, -2000, UW * 3, 2000 + ground); x.clip();
          x.translate(g.x + Math.sin(t * 1.9) * 3, ground + w * 0.84 * (1 - gk) + 20 * (1 - gk)); x.rotate(-1.3 + Math.sin(t * 1.5) * 0.04 - (1 - gk) * 0.22);
          x.drawImage(giantPic, -w * 0.12, -h * 0.55, w, h);
          x.restore();
          // snow sheeting off its sides as it rises
          x.fillStyle = 'rgba(226,238,250,.8)'; for (let i = 0; i < 70; i++) { const k = ((t * (0.7 + (i % 5) * 0.12) + i * 0.137) % 1), side = (i % 2 ? 1 : -1) * (18 + (i * 7) % 60), top = ground - w * 0.8 * gk * (0.25 + ((i * 13) % 70) / 100); x.globalAlpha = 0.75 * (1 - k) * gk; x.fillRect(g.x + side + Math.sin(i) * 6, top + k * k * 150, 1.3, 5 + k * 9); } x.globalAlpha = 1;
        }
        for (let i = 0; i < 12; i++) puff(g.x + Math.cos(i * 1.1 - t * 0.2) * 150 * Math.min(1, gk * 1.6), ground + 2 - Math.abs(Math.sin(i * 1.9 + t * 4)) * 22, 110, 50, 0.4);
        // what was the camp, thrown: tents and timber and the mast coming down
        for (let i = 0; i < 34; i++) { const k = span(t, 26.3 + (i % 6) * 0.12, 28.2 + (i % 6) * 0.2); if (k <= 0 || k >= 1) continue; const an = i * 2.39, v = 70 + (i % 7) * 34, sx = g.x + Math.cos(an) * v * k, sy = ground - 10 + Math.sin(an) * v * k * 0.3 - (110 + (i % 5) * 46) * Math.sin(k * Math.PI), s = 2 + (i % 4) * 1.5;
          x.save(); x.translate(sx, sy); x.rotate(i + k * 7); x.fillStyle = i % 3 === 1 ? `rgba(170,188,212,${0.8 * (1 - k * k)})` : `rgba(10,12,16,${1 - k * k})`; x.fillRect(-s, -s * (i % 3 ? 0.5 : 0.18), s * 2, s * (i % 3 ? 1 : 0.36)); x.restore(); }
        const m0 = P(0.564, 0.565), fall = ease(span(t, 26.6, 28.4)); x.save(); x.translate(m0.x, m0.y); x.rotate(fall * 1.35); x.strokeStyle = 'rgba(8,10,14,.9)'; x.lineWidth = 1.6; x.beginPath(); x.moveTo(0, 0); x.lineTo(0, -(m0.y - P(0.564, 0.381).y)); x.stroke(); x.restore();
      }
    }
    // snow in the air, in front of everything
    x.fillStyle = 'rgba(232,240,252,.7)'; const sp = UW + 40;
    for (const fl of flakes) { const fy = (fl.y + t * fl.v * (t > 25.5 && t < 31 ? 2.4 : 1)) % (UH + 8) - 4, fx = -20 + (((fl.x + t * (10 + Math.sin(t * 0.8 + fl.w) * 2 + (t > 25.5 && t < 31 ? 60 : 0))) % sp) + sp) % sp; x.fillRect(fx, fy, fl.r * 1.3 / z, fl.r * 1.3 / z); }
    // the white-out, and the screen's own edges
    x.setTransform(1, 0, 0, 1, 0, 0);
    const white = t < 28.3 ? 0 : t < 29.3 ? ease(span(t, 28.3, 29.3)) : t < 30.6 ? 1 : 1 - ease(span(t, 30.6, 33.2));
    if (white > 0) { x.fillStyle = `rgba(214,226,240,${white})`; x.fillRect(0, 0, cvs.width, cvs.height); }
    const vg = x.createRadialGradient(cvs.width / 2, cvs.height * 0.5, cvs.height * 0.3, cvs.width / 2, cvs.height * 0.5, cvs.height * 0.78); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.55)'); x.fillStyle = vg; x.fillRect(0, 0, cvs.width, cvs.height);
    // (a cut is softened by two frames of black)
    for (const s of SHOTS) if (s[0] > 0 && Math.abs(t - s[0]) < 0.07 && s[0] !== 22.6) { x.fillStyle = 'rgba(0,0,0,.85)'; x.fillRect(0, 0, cvs.width, cvs.height); }
  }
  function words() {
    const now = LINES(cast).find(l => t >= l[0] && t < l[1]), text = now ? now[2] : '';
    if (cap.textContent !== text) { cap.textContent = text; cap.classList.toggle('on', !!text); }
    if (t >= CUT_LEN - 3 && go.hidden) { go.hidden = false; go.focus({ preventScroll: true }); }
  }
  const stats = { frames: 0, ms: 0, worst: 0 };
  function frame(now) {
    raf = over ? 0 : requestAnimationFrame(frame);
    if (!L) layout(); if (!L) return;
    const dt = Math.min(0.1, (now - last) / 1000 || 0.016); last = now;
    if (!document.hidden) t = Math.min(CUT_LEN, t + dt * speed);
    const t0 = performance.now(); sounds(); draw(); words(); const ms = performance.now() - t0; stats.frames++; stats.ms += ms; if (ms > stats.worst) stats.worst = ms;
  }
  function done(skipped) {
    if (over) return; over = true;
    if (raf) cancelAnimationFrame(raf);
    window.removeEventListener('resize', layout);
    if (window.__test) delete window.__test.raidCut;
    if (o.onDone) o.onDone(!!skipped);
  }
  window.addEventListener('resize', layout);
  if (window.__test) window.__test.raidCut = { t: () => t, seek: v => { t = v; for (const c of [...cued]) if (c > v) cued.delete(c); }, speed: v => { speed = v; }, end: () => done(false), len: CUT_LEN, stats, redraw: () => { if (!L) layout(); if (L) { draw(); words(); } } };
  last = performance.now(); raf = requestAnimationFrame(frame);
  return { done };
}

// ---- after the descent: the report, the flight, the base, the briefing --------------------------------------
// o: { cast: { names, ids, kid }, lost: ['mech', 'pilot', 'medic' (those who were with you and taken)], others: how many more were taken at the camp, onDone() }
export function playArrival(root, o) {
  const cast = o.cast || { names: {}, ids: {} }, N = cast.names, sci = N.sci || 'Ansel';
  const HOW = {
    mech: 'held the gate open, and was taken at the wheel',
    pilot: 'drew the leviathans away, and was taken',
    medic: cast.kid ? `went back for ${cast.kid}, and was taken` : 'went back for someone screaming, and was taken'
  };
  const face = id => { const im = id && photoImg(id, false, 'raidFace'); return im || el('i', { class: 'raidFace none' }); };
  const row = (id, name, text, cls) => el('li', { class: 'raidRow ' + (cls || '') }, face(id), el('div', {}, el('b', { text: name }), el('span', { text })));
  const report = el('div', { class: 'raidPaper' },
    el('p', { class: 'raidKicker', text: 'Field report' }),
    el('h2', { text: 'The descent' }),
    el('ul', { class: 'raidList' },
      ...(o.lost || []).filter(k => N[k]).map(k => row(cast.ids[k], N[k], HOW[k], 'taken')),
      o.others > 0 ? el('li', { class: 'raidRow taken' }, el('i', { class: 'raidFace none', text: '+' + o.others }), el('div', {}, el('b', { text: `${o.others} more` }), el('span', { text: 'everyone else who was at the camp, taken in the raid' }))) : null,
      row(cast.ids.sci, sci, 'got out with you. Not a mark on him', 'out')),
    el('p', { class: 'raidStamp', text: 'CAMP LOST' }));
  const plates = [
    { kicker: 'The mountain', body: report, button: 'Continue' },
    { art: arrivalArt, kicker: 'The flight out', text: `A military helicopter lifts the two of you off the mountain. Below, at its foot, there is a base: walls, floodlights, an airstrip. Out across the dark plain, fires are burning.` },
    { art: baseArt, kicker: 'The commanding officer', text: `"You are the rescue lead the energy company sent up there. I am told you are all that is left of it. Your employers hold the drilling rights to that whole mountain. Their people are on their way here, and they want to talk to you."` },
    { art: worldArt, kicker: 'The commanding officer', text: `"This is not only your mountain. Every pin is a place where the leviathans have come up through the snow in the last nine days. They take people, and they do not stop. We are losing ground everywhere."` },
    { art: worldArt, kicker: sci, text: `${sci} looks at the map for a long time. "I can still hear them," he says. Nobody asks him what he means.` },
    { art: baseArt, kicker: 'The base', text: `This is home now. The field lab, the workshop and the board are here, as they were at camp. The airstrip will take you to the other places the leviathans have reached.`, button: 'To the base' }
  ];
  let i = -1;
  const bg = el('div', { class: 'raidPlateArt' }), kick = el('p', { class: 'raidKicker' }), text = el('p', { class: 'raidPlateText' }), body = el('div', { class: 'raidPlateBody' });
  const next = el('button', { class: 'mBtn', type: 'button', id: 'mRaidNext', onclick: () => step() });
  const box = el('div', { class: 'raidPlate' }, bg, el('div', { class: 'raidPlateShade' }), el('div', { class: 'raidPlatePanel' }, kick, body, text, next));
  root.replaceChildren(box);
  function step() {
    i++;
    if (i >= plates.length) { if (window.__test) delete window.__test.raidPlates; if (o.onDone) o.onDone(); return; }
    const p = plates[i];
    bg.style.backgroundImage = p.art ? `url(${p.art})` : 'none'; box.classList.toggle('plain', !p.art);
    bg.classList.remove('in'); void bg.offsetWidth; bg.classList.add('in');
    kick.textContent = p.kicker || ''; text.textContent = p.text || ''; text.hidden = !p.text;
    body.replaceChildren(...(p.body ? [p.body] : [])); body.hidden = !p.body;
    next.textContent = p.button || 'Next'; next.focus({ preventScroll: true });
  }
  if (window.__test) window.__test.raidPlates = { at: () => i, of: plates.length, next: () => step(), text: () => kick.textContent + '\n' + (text.hidden ? report.textContent : text.textContent) };
  step();
}
