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
import { G } from '../../core/state.js';
import { ctx as gctx, cv as gcv } from '../../core/view.js';
import { MONSTERS } from '../../registry.js';
import campArt from '../../art/gen/camp.webp';
import wreckArt from '../../art/gen/wreck.webp';
import arrivalArt from '../../art/gen/arrival.webp';
import baseArt from '../../art/gen/base.webp';
import worldArt from '../../art/gen/world.webp';

const K = 0.62, UW = 390, IH = UW * 1376 / 768, MIN_UH = 510;
export const CUT_LEN = 36;            // seconds on its own clock (the part from CINE_AT to CINE_BACK is not on the photograph: the game plays it)
const CINE_AT = 14.4, CINE_BACK = 24.2;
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
  [6, 11, 1.7, 1.85, [0.30, 0.40], [0.44, 0.41]],      // cut: along the treeline
  [11, 14.4, 1.26, 1.34, [0.33, 0.62], [0.33, 0.62]],  // cut: the scientist, his back to the fire
  [14.4, 22.6, 1.14, 1.0, [0.42, 0.66], [0.42, 0.66]],// cut: the camp as they come in
  [22.6, 30.4, 1.0, 1.07, [0.5, 0.6], [0.5, 0.6]],    // the camp with every light out, and what comes up through it
  [30.4, 36, 1.26, 1.0, [0.5, 0.62], [0.5, 0.62]]     // what is left, pulling back
];

// THE GIANT, painted to look like the monster on the title card (meta/menu-art.jpg): a huge blunt black head with a
// long mouth of small pale teeth and a pale lower jaw, great blade fins down its back, snow and ice caked on it.
// Painted once, large, lying on its side with the head at the right, and reduced (the house rule). The lower jaw is a
// piece of its own so the mouth can open. Returns { body, jaw: { c, ox, oy, hx, hy } } (hx, hy: the hinge, in body pixels).
export function paintGiant(W) {
  const U = 1000, H = 660, k = W / U, mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.ceil(w * 2); c.height = Math.ceil(h * 2); const g = c.getContext('2d'); g.scale(2 * k, 2 * k); g.lineJoin = 'round'; g.lineCap = 'round'; return [c, g]; };
  const half = c => { const o = document.createElement('canvas'); o.width = Math.ceil(c.width / 2); o.height = Math.ceil(c.height / 2); const g = o.getContext('2d'); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, o.width, o.height); return o; };
  const R = rnd(5), cy = 350;                                  // (the spine is 20 below the middle of the picture: room above for the fins)
  // The shape of the monster on the title card: a deep body, a long head that narrows to a point, the upper jaw
  // over the lower, a dark back and a pale underside, snow lying thick along the back, three raked fins.
  const top = xx => cy - (xx < 600 ? 20 + 130 * Math.pow(Math.sin(Math.min(1, xx / 600) * Math.PI / 2), 0.8) : 150 - 146 * Math.pow((xx - 600) / 400, 1.7));
  const bot = xx => cy + (xx < 720 ? 16 + 104 * Math.pow(Math.sin(Math.min(1, xx / 720) * Math.PI / 2), 0.9) : 120 - 84 * Math.pow((xx - 720) / 280, 0.7));
  const under = xx => (xx > 720 ? Math.min(bot(xx), cy + 30 - (xx - 720) * 0.085) : bot(xx));      // (forward of the hinge the underside is the upper lip)
  const [bc, g] = mk(W, H * k);
  const outline = () => { g.beginPath(); g.moveTo(0, cy); for (let xx = 0; xx <= 1000; xx += 8) g.lineTo(xx, top(xx)); g.lineTo(1000, cy + 5); for (let xx = 992; xx >= 0; xx -= 8) g.lineTo(xx, under(xx)); g.closePath(); };
  // fins first (behind the back's edge): raked back, the leading edge full, the trailing edge hollow, snow on the leading edge
  const fin = (fx, fh, fw) => {
    const bx = fx + fw * 0.5, rx = fx - fw * 0.45, tx = fx - fw * 0.95, ty = top(fx) - fh;
    const gr = g.createLinearGradient(bx, top(bx), tx, ty + fh * 0.5); gr.addColorStop(0, '#3d5170'); gr.addColorStop(0.5, '#243246'); gr.addColorStop(1, '#141c29');
    g.fillStyle = gr; g.beginPath(); g.moveTo(bx, top(bx) + 8); g.bezierCurveTo(fx + fw * 0.1, top(fx) - fh * 0.62, fx - fw * 0.5, ty + fh * 0.1, tx, ty);
    g.bezierCurveTo(fx - fw * 0.62, ty + fh * 0.42, fx - fw * 0.5, top(rx) - fh * 0.2, rx, top(rx) + 8); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(176,196,222,.6)'; g.lineWidth = 6; g.beginPath(); g.moveTo(bx - 4, top(bx) - 2); g.bezierCurveTo(fx + fw * 0.1, top(fx) - fh * 0.62, fx - fw * 0.5, ty + fh * 0.1, tx, ty); g.stroke();
    g.strokeStyle = 'rgba(8,12,18,.45)'; g.lineWidth = 1.4; for (let i = 1; i < 5; i++) { const q = i / 5; g.beginPath(); g.moveTo(bx - (bx - rx) * q, top(fx) + 2); g.quadraticCurveTo(fx - fw * (0.2 + 0.4 * q), top(fx) - fh * 0.5, tx + fw * 0.12 * (1 - q), ty + fh * (0.12 + 0.3 * q)); g.stroke(); }
  };
  fin(540, 190, 200); fin(360, 150, 170); fin(210, 100, 130);
  g.fillStyle = '#18212e'; g.beginPath(); g.moveTo(46, cy - 14); g.quadraticCurveTo(10, cy - 40, -6, cy - 78); g.quadraticCurveTo(8, cy - 10, 16, cy); g.quadraticCurveTo(8, cy + 14, -6, cy + 70); g.quadraticCurveTo(14, cy + 36, 46, cy + 14); g.closePath(); g.fill();
  // the body: slate blue along the back going dark down the flank, then the pale underside below a clean line
  const body = g.createLinearGradient(0, cy - 150, 0, cy + 120); body.addColorStop(0, '#42577a'); body.addColorStop(0.3, '#26344a'); body.addColorStop(0.62, '#141c29'); body.addColorStop(1, '#0f151f');
  g.fillStyle = body; outline(); g.fill();
  g.save(); outline(); g.clip();
  const belly = g.createLinearGradient(0, cy + 20, 0, cy + 124); belly.addColorStop(0, '#727d7b'); belly.addColorStop(0.5, '#566162'); belly.addColorStop(1, '#3a444c');
  g.fillStyle = belly; g.beginPath(); g.moveTo(30, cy + 22); g.bezierCurveTo(260, cy + 62, 520, cy + 56, 736, cy + 30); g.lineTo(736, cy + 200); g.lineTo(30, cy + 200); g.closePath(); g.fill();
  g.strokeStyle = 'rgba(8,12,18,.55)'; g.lineWidth = 3; g.beginPath(); g.moveTo(30, cy + 22); g.bezierCurveTo(260, cy + 62, 520, cy + 56, 736, cy + 30); g.stroke();
  // (folds along the throat, and the hide: long scars)
  g.strokeStyle = 'rgba(30,38,44,.4)'; g.lineWidth = 1.6; for (let i = 0; i < 7; i++) { g.beginPath(); g.moveTo(430 + i * 6, cy + 64 + i * 7); g.quadraticCurveTo(600, cy + 70 + i * 6, 730, cy + 40 + i * 5); g.stroke(); }
  g.strokeStyle = 'rgba(150,176,210,.12)'; g.lineWidth = 1.2; for (let i = 0; i < 60; i++) { const xx = 60 + R() * 860, yy = top(xx) + 30 + R() * Math.max(4, cy + 10 - top(xx) - 30), ln = 20 + R() * 70; g.beginPath(); g.moveTo(xx, yy); g.lineTo(xx + ln, yy + (R() - 0.5) * 10); g.stroke(); }
  // the round of the head: light off the top of the snout, shadow under the brow
  const hl = g.createLinearGradient(700, 0, 1000, 0); hl.addColorStop(0, 'rgba(110,140,180,0)'); hl.addColorStop(1, 'rgba(110,140,180,.28)'); g.fillStyle = hl; g.fillRect(700, cy - 160, 300, 150);
  g.restore();
  // the lip, the gum under it, the teeth: small and even, like a saw
  g.fillStyle = '#3a0f14'; g.beginPath(); g.moveTo(736, cy + 22); g.quadraticCurveTo(870, cy + 26, 990, cy + 4); g.lineTo(992, cy + 8); g.quadraticCurveTo(870, cy + 36, 736, cy + 32); g.closePath(); g.fill();
  g.strokeStyle = '#06090d'; g.lineWidth = 4; g.beginPath(); g.moveTo(732, cy + 22); g.quadraticCurveTo(870, cy + 26, 992, cy + 3); g.stroke();
  g.fillStyle = '#efe9d6'; for (let i = 0; i < 25; i++) { const q = i / 24, xx = 748 + q * 232, yy = cy + 25 + Math.sin(q * Math.PI) * 5 - q * 20, th = 9 + (i % 2) * 2.5 - q * 3; g.beginPath(); g.moveTo(xx - 4.2, yy); g.lineTo(xx + 0.6, yy + th); g.lineTo(xx + 4.2, yy); g.closePath(); g.fill(); }
  // the eye: small, set well back, a hard glint
  g.fillStyle = '#05080c'; g.beginPath(); g.ellipse(792, cy - 22, 7, 5.5, -0.2, 0, 7); g.fill(); g.fillStyle = '#d7e4f4'; g.beginPath(); g.arc(794, cy - 24, 1.9, 0, 7); g.fill();
  g.strokeStyle = 'rgba(8,12,18,.6)'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(772, cy - 34); g.quadraticCurveTo(796, cy - 40, 818, cy - 30); g.stroke();
  // snow lying thick along the back and the top of the head: one cap with a lumpy lower edge, in shadow underneath, cracked
  const lump = []; for (let xx = 130; xx <= 968; xx += 14) lump.push([xx, top(xx) + 12 + 36 * Math.sin((xx - 130) / 838 * Math.PI) * (0.45 + R() * 0.75)]);
  const cap = (dy, style) => { g.fillStyle = style; g.beginPath(); g.moveTo(130, top(130)); for (let xx = 130; xx <= 968; xx += 14) g.lineTo(xx, top(xx) - 5 - (xx % 28 ? 2 : 0)); g.lineTo(968, top(968) + 4); for (let i = lump.length - 1; i >= 0; i--) g.lineTo(lump[i][0], lump[i][1] + dy); g.closePath(); g.fill(); };
  cap(5, 'rgba(8,13,22,.5)');
  const sn = g.createLinearGradient(0, cy - 160, 0, cy - 40); sn.addColorStop(0, '#cbd8ea'); sn.addColorStop(0.5, '#9fb2cc'); sn.addColorStop(1, '#6f86a6'); cap(0, sn);
  g.strokeStyle = 'rgba(60,84,118,.55)'; g.lineWidth = 1.5; for (let i = 0; i < 26; i++) { const xx = 160 + R() * 780, yy = top(xx) - 2; g.beginPath(); g.moveTo(xx, yy); g.lineTo(xx + (R() - 0.5) * 22, yy + 10 + R() * 16); g.stroke(); }
  // the lower jaw: pale, long, its hinge well back
  const JW = 290, JH = 110, [jc, j] = mk(JW * k, JH * k);
  const jg = j.createLinearGradient(0, 0, 0, JH); jg.addColorStop(0, '#6c7774'); jg.addColorStop(0.45, '#8d9489'); jg.addColorStop(1, '#4f5a5e');
  j.fillStyle = jg; j.beginPath(); j.moveTo(6, 14); j.quadraticCurveTo(150, 22, 286, 6); j.quadraticCurveTo(200, 66, 20, 84); j.quadraticCurveTo(-2, 50, 6, 14); j.closePath(); j.fill();
  j.fillStyle = '#3a0f14'; j.beginPath(); j.moveTo(14, 15); j.quadraticCurveTo(150, 24, 270, 10); j.quadraticCurveTo(150, 38, 14, 30); j.closePath(); j.fill();
  j.fillStyle = '#efe9d6'; for (let i = 0; i < 22; i++) { const q = i / 21, xx = 34 + q * 226, yy = 17 + Math.sin(q * Math.PI) * 4.5 - q * 5, th = 7.5 + (i % 2) * 2 - q * 2.5; j.beginPath(); j.moveTo(xx - 3.8, yy); j.lineTo(xx + 0.5, yy - th); j.lineTo(xx + 3.8, yy); j.closePath(); j.fill(); }
  j.strokeStyle = 'rgba(40,50,56,.45)'; j.lineWidth = 1.4; for (let i = 0; i < 5; i++) { j.beginPath(); j.moveTo(24, 44 + i * 8); j.quadraticCurveTo(140, 50 + i * 7, 250 - i * 22, 26 + i * 6); j.stroke(); }
  return { body: half(bc), jaw: { c: half(jc), ox: 8 * k, oy: 16 * k, hx: 728 * k, hy: (cy + 24) * k } };
}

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
  let inCine = false, cineDone = false, L = null, raf = 0, last = 0, t = 0, over = false, speed = 1, cued = new Set(), giantPic = null, puffPic = null, glowPic = null;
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
  let actors = [], beasts = [], fire = null, lamps = [], flakes = [], fireOut = 21.2, simT = 0;
  const SC = 1.1;                       // a scene unit is this many ground units for the leviathans (the camp's people are drawn about 1.5 times their size on the mountain; the leviathans a little under that, so they do not dwarf the huts)
  const fireLevel = () => (t >= fireOut ? Math.max(0, 1 - (t - fireOut) / 0.25) * 0.5 : 1) * (0.86 + Math.sin(t * 9) * 0.06 + Math.sin(t * 23.7) * 0.05 + (t > 14.5 ? Math.sin(t * 41) * 0.05 : 0));
  // THE LEVIATHANS are the game's own (monsters/leviathan.js and monsters/art): each is a monster object like the
  // ones in a level, moved here by script and drawn by the same code, so the ridge of broken snow, the spines, the
  // head coming up and the jaws dragging someone away are exactly what a level shows. They live in the game's units
  // (a scene point is SC times a ground point, squashed by the tilt).
  // Every way in keeps to open snow: between the lab and the mast, along the left under the lab, in from the right
  // below the workshop. (Only what they do is drawn on the photograph: see plumes().)
  const WAYS = [
    [[0.44, 0.385], [0.43, 0.452], [0.425, 0.56], [0.41, 0.64]],
    [[0.03, 0.47], [0.035, 0.545], [0.14, 0.585], [0.27, 0.655]],
    [[0.37, 0.385], [0.365, 0.452], [0.36, 0.55], [0.34, 0.63]],
    [[0.995, 0.60], [0.97, 0.675], [0.76, 0.705], [0.55, 0.725]],
    [[0.50, 0.385], [0.495, 0.452], [0.48, 0.57], [0.455, 0.66]]
  ];
  const GRAB_AT = [16.6, 17.5, 19.3, 20.0, 20.8];      // two, then three: each one can be watched
  const toW = q => ({ x: q.x / SC, y: q.y / (SC * K) }), toS = b => ({ x: b.x * SC, y: b.y * SC * K });
  function newBeast(way, i) {
    const pts = way.map(([fx, fy]) => toW(L.P(fx, fy)));
    return { type: 'leviathan', i, pts, x: pts[0].x, y: pts[0].y, a: Math.PI / 2, sp: 0, state: 'wander', st: 0, react: 0, tx: 0, ty: 0, wd: 0, wt: 0, wob: i * 1.3, trail: [], hunting: false, fed: false, hist: [], rise: 0.3, spine: 0, ear: 0, close: false, closeCd: 0, lungeCd: 3, leapt: false,
      s0: 6.5 + i * 0.45, t0: 11.5 + i * 0.3, grab: 14.3 + i * 0.3, victim: null, gone: false };
  }
  // where along its way a leviathan should be at time `tt`: down through the trees to their edge (waits there), in to its victim, and back out dragging them
  function wantAt(b, tt) {
    const [s, e, m, v] = b.pts, vv = b.victim ? toW({ x: b.victim.gx, y: b.victim.gy }) : v;
    const seg = (p, q, k) => ({ x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k });
    if (tt < b.s0) return { ...s, state: 'wander', hide: true };
    if (tt < b.t0) { const k = ease(span(tt, b.s0, b.s0 + 3.2)); return { ...seg(s, e, k), state: 'wander' }; }
    if (tt < b.grab - 0.4) { const k = span(tt, b.t0, b.grab - 0.4), kk = k * 2; return { ...(kk < 1 ? seg(e, m, kk) : seg(m, vv, kk - 1)), state: 'hunt' }; }
    if (tt < b.grab) return { ...vv, state: 'lunge', st: tt - (b.grab - 0.4) };
    const k = span(tt, b.grab + 0.5, b.grab + 3.2), kk = ease(k) * 2;          // it has them: back the way it came, to the trees
    return { ...(kk < 1 ? seg(vv, m, kk) : seg(m, e, kk - 1)), state: 'drag', k, out: 1 - span(k, 0.8, 1) };
  }
  function simStep(dt) {
    simT += dt; G.t = simT;
    for (const b of beasts) {
      const w = wantAt(b, simT), ox = b.x, oy = b.y;
      b.hide = !!w.hide; b.drag = w.state === 'drag' ? w : null; b.gone = w.state === 'drag' && w.k >= 1;
      b.x = w.x; b.y = w.y; b.state = w.state === 'drag' ? 'hunt' : w.state; b.st = w.st || 0; b.high = 1;
      const dx = b.x - ox, dy = b.y - oy, d = Math.hypot(dx, dy);
      b.sp = d / dt; if (d > 0.05 && !b.drag) b.a = Math.atan2(dy, dx);
      b.wob += dt * (b.state === 'wander' ? 5 : 13);
      const up = { wander: [0.45, 0], hunt: [0.9, 0.45], listen: [1, 0], lunge: [1.25, 1] }[b.state];
      b.rise += (up[0] - b.rise) * Math.min(1, dt * 5); b.spine += (up[1] - b.spine) * Math.min(1, dt * 6); b.ear += ((b.state === 'listen' ? 1 : 0) - b.ear) * Math.min(1, dt * 6);
      if (b.hide) continue;
      const lh = b.hist[b.hist.length - 1];
      if (!b.drag && (!lh || Math.hypot(b.x - lh.x, b.y - lh.y) > 2.5)) { b.hist.push({ x: b.x, y: b.y }); if (b.hist.length > 44) b.hist.shift(); }
      const last = b.trail[b.trail.length - 1], rr = rnd((b.trail.length + 1) * 7919 + b.i * 104729);
      if (!last || Math.hypot(b.x - last.x, b.y - last.y) > 6) b.trail.push({ x: b.x, y: b.y, t: simT, j: rr() * 5 - 2.5, h: b.a, c: rr() * 2 - 1, cs: 2 + rr() * 2.5, cr: rr() * 3 });
      while (b.trail.length && simT - b.trail[0].t > 5.5) b.trail.shift();
    }
  }
  function simTo(tt) {
    if (tt < simT - 0.001) { simT = 0; beasts.forEach(b => { const n = newBeast(WAYS[b.i], b.i); n.victim = b.victim; Object.assign(b, n); delete b.art; }); }
    let n = 0; while (simT < tt - 0.0005 && n++ < 1400) simStep(Math.min(1 / 30, tt - simT));
    G.t = simT;
  }
  // ON THE PHOTOGRAPH NOTHING OF THEM IS SEEN: only what they do. Snow shaken down out of the trees where each one
  // passes, then a plume of thrown snow running across the open ground toward the camp, and the mark it leaves.
  function plumes() {
    for (const b of beasts) {
      if (b.hide) continue;
      const h = toS(b), inTrees = t < b.t0, tr = b.trail.map(toS);
      if (tr.length > 1 && !inTrees) { x.lineCap = 'round'; x.lineJoin = 'round'; const path = () => { x.beginPath(); tr.forEach((q, i) => { if (q.y > toS(b.pts[1]).y - 2) (i && x.lineTo(q.x, q.y)) || x.moveTo(q.x, q.y); }); }; x.strokeStyle = 'rgba(214,228,244,.13)'; x.lineWidth = 7; path(); x.stroke(); x.strokeStyle = 'rgba(8,14,28,.32)'; x.lineWidth = 2.6; path(); x.stroke(); }
      if (inTrees) {
        // snow coming down out of the branches as it goes under them
        for (let i = 0; i < 9; i++) { const k = ((t * 1.3 + i * 0.111 + b.i * 0.37) % 1), px = h.x + ((i * 41 + b.i * 17) % 44) - 22, py = h.y - 46 + ((i * 23) % 26); puff(px, py + k * k * 44, 16 + k * 16, 20 + k * 22, 0.34 * (1 - k)); }
        continue;
      }
      if (b.state === 'lunge' || t >= b.grab) continue;
      for (let i = 0; i < 12; i++) { const k = ((t * 2.1 + i / 12 + b.i * 0.3) % 1), an = b.a + Math.PI + (((i * 37) % 100) - 50) / 50 * 1.1, px = h.x + Math.cos(an) * k * 22, py = h.y + Math.sin(an) * k * 9 - Math.sin(k * Math.PI) * (10 + (i % 4) * 5); puff(px, py, 12 + k * 20, 9 + k * 15, 0.5 * (1 - k)); }
      x.fillStyle = 'rgba(236,244,252,.75)'; for (let i = 0; i < 10; i++) { const k = ((t * 2.6 + i / 10) % 1), an = i * 2.4 + b.i; x.fillRect(h.x + Math.cos(an) * k * 20, h.y - 2 - Math.sin(k * Math.PI) * 15 + Math.sin(an) * k * 6, 1.4, 1.4); }
    }
  }
  function stage() {
    const R = rnd(11), P = L.P; fire = P(0.368, 0.712);
    beasts = WAYS.map((w, i) => newBeast(w, i)); simT = 0;
    // the crowd round the fire. Five of them are taken where you can see it, one after another; the rest run for the dark
    const kinds = (o.crowd || []).slice(0, 9), n = kinds.length, rx = 34 + Math.min(n, 9) * 2;
    actors = kinds.map((kind, i) => {
      const an = Math.PI * 2 * (0.11 + 0.78 * (i + 0.5) / Math.max(1, n)), px = fire.x + Math.sin(an) * rx * (i % 2 ? 1.08 : 0.94), py = fire.y + Math.cos(an) * rx * K * (i % 2 ? 1.08 : 0.94) + 3;
      return { kind, x: px, y: py, hx: px, hy: py, face0: ((Math.round(Math.atan2(fire.x - px, (fire.y - py) / K) / (Math.PI / 4)) % 8) + 8) % 8, ph: R() * 6, crowd: true };
    });
    // when a leviathan passes a light, the light dies
    const lights = [P(0.205, 0.69), P(0.21, 0.775), P(0.40, 0.80), P(0.232, 0.478), P(0.70, 0.558), P(0.564, 0.381)];
    lamps = lights.map((q, i) => { let at = 21 + i * 0.25, best = 90; for (const b of beasts) for (let tt = b.t0; tt < b.grab; tt += 0.1) { const h = toS(wantAt(b, tt)), d = Math.hypot(h.x - q.x, h.y - q.y); if (d < best) { best = d; at = tt; } } return { q, at, mast: i === 5 }; });
    fireOut = 24.0;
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
    cue(fireOut, () => { noiseHit(900, 0.8, 0.4, 0.4, 'lowpass'); sfx.thump(); });
    cue(25.7, () => { tone(46, 24, 0.75, 4.2, 'sawtooth'); noiseHit(150, 0.5, 0.6, 4, 'lowpass'); });
    cue(26.6, () => { sfx.caught(); noiseHit(500, 0.5, 0.7, 1.8, 'lowpass'); });
    cue(27.6, () => sfx.snap()); cue(28.2, () => { sfx.thump(); noiseHit(2000, 0.4, 0.3, 2.5, 'highpass'); });
    cue(31, () => noiseHit(400, 0.4, 0.08, 4, 'lowpass'));
  }

  // ---- one frame ----
  const glow = (px, py, r, a, rgb) => { if (a <= 0) return; if (!glowPic) glowPic = {}; let g = glowPic[rgb]; if (!g) { g = glowPic[rgb] = document.createElement('canvas'); g.width = g.height = 128; const c = g.getContext('2d'), gr = c.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, `rgba(${rgb},1)`); gr.addColorStop(0.4, `rgba(${rgb},.45)`); gr.addColorStop(1, `rgba(${rgb},0)`); c.fillStyle = gr; c.fillRect(0, 0, 128, 128); } x.globalAlpha = Math.min(1, a); x.drawImage(g, px - r, py - r * K, r * 2, r * 2 * K); x.globalAlpha = 1; };
  const puff = (px, py, w, h, a) => { if (a <= 0) return; if (!puffPic) { puffPic = document.createElement('canvas'); puffPic.width = puffPic.height = 64; const g2 = puffPic.getContext('2d'), gr = g2.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(236,244,252,.95)'); gr.addColorStop(0.5, 'rgba(222,234,248,.55)'); gr.addColorStop(1, 'rgba(222,234,248,0)'); g2.fillStyle = gr; g2.fillRect(0, 0, 64, 64); } x.globalAlpha = Math.min(1, a); x.drawImage(puffPic, px - w / 2, py - h / 2, w, h); x.globalAlpha = 1; };
  function draw() {
    const { u, dpr, ox, oy, UH } = L, P = L.P;
    // the camera
    const sh = SHOTS.find(s => t >= s[0] && t < s[1]) || SHOTS[SHOTS.length - 1], ck = ease(span(t, sh[0], sh[1])), z = sh[2] + (sh[3] - sh[2]) * ck;
    const f = P(sh[4][0] + (sh[5][0] - sh[4][0]) * ck, sh[4][1] + (sh[5][1] - sh[4][1]) * ck), cx = UW / 2, cy = UH * 0.46;
    const quake = t > 23.6 && t < 31.5 ? (t < 26 ? Math.pow(span(t, 23.6, 26), 2) * 2.4 : (1 - span(t, 27.5, 31.5)) * 8) : (t > 14.6 && t < 23.2 ? 0.5 : 0);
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
      for (const l of lamps) { const d = t - l.at; if (d < -0.5) continue; const k = d < 0 ? (Math.sin(t * 70) > 0.2 ? 0.55 : 0) : 1, q = l.q, r = l.mast ? 20 : 50; const g = x.createRadialGradient(q.x, q.y - (l.mast ? 0 : 8), 2, q.x, q.y - (l.mast ? 0 : 8), r); g.addColorStop(0, `rgba(5,8,13,${0.86 * k})`); g.addColorStop(0.6, `rgba(5,8,13,${0.5 * k})`); g.addColorStop(1, 'rgba(5,8,13,0)'); x.fillStyle = g; x.fillRect(q.x - r - 4, q.y - r - 12, r * 2 + 8, r * 2 + 8); }
      // the fire's light on the snow
      x.globalCompositeOperation = 'lighter'; glow(fire.x, fire.y, 150 * (0.9 + fk * 0.12), 0.5 * fk, '255,150,60'); x.globalCompositeOperation = 'source-over';
      simTo(t); plumes();
    }
    // everything that stands up, back to front
    const list = [];
    if (!after) for (const a of actors) {
      a.facing = a.face0;
      if (a.crowd) { if (t < CINE_AT) list.push({ y: a.y, fn: () => person(a, t > 12.2 ? 'cold' : 'stand') }); continue; }
      if (a.take) {
        const bst = a.take, g0 = bst.grab;
        if (t >= g0 + 3.2) continue;
        if (t < g0) {
          // they see it coming and run; it comes up under them
          const run = ease(span(t, g0 - 1.5, g0 - 0.25)); a.x = a.hx + (a.gx - a.hx) * run; a.y = a.hy + (a.gy - a.hy) * run; if (run > 0) a.facing = a.gx < a.hx ? 6 : 2;
          list.push({ y: a.y, fn: () => person(a, run > 0 && run < 1 ? 'run' : t > 14.8 ? 'cold' : 'stand') }); continue;
        }
        // in its jaws: where the game's own drag drawing has its mouth
        const d = bst.drag; if (d) { const h = toS(bst); a.x = h.x; a.y = h.y; }
        const fade = d ? d.out : 1;
        list.push({ y: a.y + 1, fn: () => person(a, 'held', fade) });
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

    // the dark: it deepens as each light goes, and the fire holds a circle of it back. It never goes black: with
    // every light out there is still the snow under a little moon, and that is what the giant is seen against.
    if (!after) {
      const out = lamps.filter(l => t >= l.at).length / lamps.length, a = out * 0.2 + span(t, 14.4, 20) * 0.05 + (t >= fireOut ? 0.06 : 0);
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
        if (!giantPic) giantPic = paintGiant(Math.max(700, Math.round(420 * L.u * L.dpr * 1.07)));
        // HOW IT COMES OUT: head first through ONE hole, the rest of it following through the same hole. `E` is how much of
        // its length is out (it overshoots and settles); each slice of the picture sits on a curve that leaves the hole
        // going up, leans over and whips, so the body bends and is never a stiff shape sliding upward.
        const Lw = 420, N = 30, tt = t - 26.2, E = Lw * 0.86 * (1 - Math.exp(-tt * 1.9) * Math.cos(tt * 2.6)) * Math.min(1, tt * 3);
        const lean = -0.34 * Math.min(1, tt * 0.7) + Math.sin(tt * 2.3) * 0.13 * Math.exp(-tt * 0.35), whip = Math.sin(tt * 4.2 - 0.6) * 0.5 * Math.exp(-tt * 0.7);
        const hole = { x: g.x, y: ground }, sc = Lw / giantPic.body.width, hgt = giantPic.body.height * sc, sw = giantPic.body.width / N;
        // the curve: distance d out of the hole -> a point and a heading (straight up is -PI/2)
        const at = d => { let px = hole.x, py = hole.y, an = -Math.PI / 2; const n = 12; for (let i = 1; i <= n; i++) { const dd = d * i / n, k = dd / Lw; an = -Math.PI / 2 + lean * k * 1.6 + whip * k * k * 1.4 + Math.sin(k * 5 - tt * 3.4) * 0.09 * k; px += Math.cos(an) * d / n; py += Math.sin(an) * d / n; } return { x: px, y: py, an }; };
        // the snow behind the hole first, then the body from tail to head, then the geyser in front: the join is never seen
        for (let i = 0; i < 14; i++) puff(hole.x + Math.cos(i * 0.9 + t * 0.5) * 80, hole.y - 26 - Math.abs(Math.sin(i * 1.3 + t * 3.1)) * 70, 120, 84, 0.34);
        x.save(); x.beginPath(); x.rect(-UW, -3000, UW * 3, 3000 + ground + 4); x.clip();
        const headN = 9;                                   // the head does not bend: the last slices move as one piece, and the jaw hangs from it
        for (let i = 0; i < N - headN; i++) {
          const mid = (i + 0.5) / N * Lw, d = E - (Lw - mid); if (d < -Lw / N) continue;      // (slice 0 is the tail: it is the last out)
          const q = at(Math.max(0, d));
          x.save(); x.translate(q.x, q.y); x.rotate(q.an); x.drawImage(giantPic.body, i * sw - 0.5, 0, sw + 1.5, giantPic.body.height, -Lw / N / 2 - 0.4, -hgt / 2, Lw / N + 0.8, hgt); x.restore();
        }
        { const x0 = (N - headN) / N * Lw, d0 = E - (Lw - x0); if (d0 > -Lw * headN / N) {
          const q = at(Math.max(0, d0)), hw = headN / N * Lw, open = (0.1 + 0.3 * ease(span(tt, 0.15, 0.9)) + Math.sin(tt * 5) * 0.04) * (1 - 0.3 * span(tt, 1.6, 2.4));
          x.save(); x.translate(q.x, q.y); x.rotate(q.an + Math.sin(tt * 3.1) * 0.05);
          const J = giantPic.jaw, js = sc; x.save(); x.translate(J.hx * sc - x0, (J.hy - giantPic.body.height / 2) * sc); x.rotate(open); x.drawImage(J.c, -J.ox * js, -J.oy * js, J.c.width * js, J.c.height * js); x.restore();
          x.drawImage(giantPic.body, (N - headN) * sw, 0, headN * sw, giantPic.body.height, 0, -hgt / 2, hw, hgt);
          x.restore();
        } }
        x.restore();
        // snow sheeting off it as it rises
        x.fillStyle = 'rgba(226,238,250,.8)'; for (let i = 0; i < 80; i++) { const k = ((t * (0.7 + (i % 5) * 0.12) + i * 0.137) % 1), q = at(Math.max(0, E * (0.15 + ((i * 13) % 80) / 100))); x.globalAlpha = 0.7 * (1 - k); x.fillRect(q.x + ((i * 29) % 60) - 30, q.y + k * k * 170, 1.3, 5 + k * 9); } x.globalAlpha = 1;
        // THE GEYSER: snow, mist and ice thrown straight up out of the hole for as long as it is coming, thick at the foot
        const gush = Math.min(1, tt * 4) * (1 - 0.35 * span(tt, 1.6, 2.6));
        for (let i = 0; i < 46; i++) { const k = ((t * (1.1 + (i % 7) * 0.13) + i * 0.071) % 1), an = -Math.PI / 2 + ((i * 37) % 100 - 50) / 50 * 0.95, v = 90 + (i % 6) * 34, px = hole.x + Math.cos(an) * v * k * 1.25, py = hole.y - 8 + Math.sin(an) * v * k * 1.5 + k * k * 120; puff(px, py, 54 + k * 70, 44 + k * 52, 0.42 * (1 - k * k) * gush); }
        for (let i = 0; i < 26; i++) { const k = ((t * (0.9 + (i % 5) * 0.15) + i * 0.19) % 1), an = -Math.PI / 2 + ((i * 53) % 100 - 50) / 50 * 1.15, v = 120 + (i % 7) * 30, px = hole.x + Math.cos(an) * v * k * 1.4, py = hole.y - 10 + Math.sin(an) * v * k * 1.7 + k * k * 210, sz = 3 + (i % 4) * 2.2;
          x.save(); x.translate(px, py); x.rotate(i + k * 6); x.globalAlpha = (1 - k) * gush; x.fillStyle = i % 4 ? '#c9d8ea' : '#8fa6c2'; x.beginPath(); x.moveTo(-sz, -sz * 0.6); x.lineTo(sz * 0.8, -sz * 0.8); x.lineTo(sz, sz * 0.5); x.lineTo(-sz * 0.6, sz * 0.7); x.closePath(); x.fill(); x.restore(); } x.globalAlpha = 1;
        for (let i = 0; i < 18; i++) puff(hole.x + Math.cos(i * 1.1 - t * 0.3) * (36 + (i % 4) * 16), hole.y - 4 - Math.abs(Math.sin(i * 1.9 + t * 4)) * 30, 110, 62, 0.6 * gush);
        // the ring of thrown snow running out across the camp
        { const rk = span(tt, 0, 2.2); if (rk > 0 && rk < 1) for (let i = 0; i < 30; i++) { const an = i / 30 * 6.283, rr = 30 + rk * 210; puff(hole.x + Math.cos(an) * rr, hole.y + Math.sin(an) * rr * 0.34, 60, 30, 0.5 * (1 - rk)); } }
        // what was the camp, thrown: tents and timber and the mast coming down
        for (let i = 0; i < 30; i++) { const k = span(t, 26.3 + (i % 6) * 0.12, 28.2 + (i % 6) * 0.2); if (k <= 0 || k >= 1) continue; const an = i * 2.39, v = 70 + (i % 7) * 34, sx = hole.x + Math.cos(an) * v * k, sy = ground - 10 + Math.sin(an) * v * k * 0.3 - (110 + (i % 5) * 46) * Math.sin(k * Math.PI), sz = 2 + (i % 4) * 1.5;
          x.save(); x.translate(sx, sy); x.rotate(i + k * 7); x.fillStyle = `rgba(10,12,16,${1 - k * k})`; x.fillRect(-sz, -sz * 0.18, sz * 2, sz * 0.36); x.restore(); }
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
    if (!document.hidden && !inCine) t = Math.min(CUT_LEN, t + dt * speed);
    // the grabs are played by the game itself, in its own view (meta/raid/index.js playCine): the clock stops here until it is back
    if (!inCine && !cineDone && speed > 0 && t >= CINE_AT && o.cine) {
      inCine = true;
      o.cine(actors.filter(a => a.crowd).map(a => a.kind)).then(how => { inCine = false; cineDone = true; if (how === 'gone') { over = true; return; } if (how === 'skipped') { done(true); return; } t = CINE_BACK; last = performance.now(); });
    }
    if (inCine) return;
    if (!cineDone && t >= CINE_AT && t < CINE_BACK && speed > 0) t = CINE_BACK;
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
  if (window.__test) window.__test.raidCut = { t: () => t, seek: v => { t = v; if (v >= CINE_BACK) cineDone = true; for (const c of [...cued]) if (c > v) cued.delete(c); }, speed: v => { speed = v; }, end: () => done(false), len: CUT_LEN, stats, redraw: () => { if (!L) layout(); if (L) { draw(); words(); } } };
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
    medic: cast.kid ? `went back for ${cast.kid}, and was taken` : 'went back for someone calling for help, and was taken'
  };
  const face = id => { const im = id && photoImg(id, false, 'raidFace'); return im || el('i', { class: 'raidFace none' }); };
  const row = (id, name, text, cls) => el('li', { class: 'raidRow ' + (cls || '') }, face(id), el('div', {}, el('b', { text: name }), el('span', { text })));
  const report = el('div', { class: 'raidPaper' },
    el('p', { class: 'raidKicker', text: 'Field report' }),
    el('h2', { text: 'The descent' }),
    el('ul', { class: 'raidList' },
      ...(o.lost || []).filter(k => N[k]).map(k => row(cast.ids[k], N[k], HOW[k], 'taken')),
      o.others > 0 ? el('li', { class: 'raidRow taken' }, el('i', { class: 'raidFace none', text: '+' + o.others }), el('div', {}, el('b', { text: `${o.others} more` }), el('span', { text: 'everyone else who was at the camp, taken in the raid' }))) : null,
      row(cast.ids.sci, sci, 'got out with you. They never touched him', 'out')),
    el('p', { class: 'raidStamp', text: 'CAMP LOST' }));
  const plates = [
    { kicker: 'The mountain', body: report, button: 'Continue' },
    { art: arrivalArt, kicker: 'The flight out', text: `A military helicopter lifts the two of you off the mountain. Below, at its foot, there is a base: walls, floodlights, an airstrip. Out across the dark plain, fires are burning.` },
    { art: baseArt, kicker: 'The commanding officer', text: `"You are the rescue lead the energy company sent up there. I am told the two of you are the only ones they did not take. Your employers hold the drilling rights to that whole mountain. Their people are on their way here, and they want to talk to you."` },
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
