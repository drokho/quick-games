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

// what is said under the picture, and when
const LINES = cast => [
  [0.6, 5.2, 'The camp. Everyone you brought down off the mountain.'],
  [5.6, 10.4, `${cast.names.sci || 'Ansel'} has stopped walking. He is listening to something.`],
  [10.8, 15.4, 'Furrows in the snow, coming down from the treeline. Not one. Many.'],
  [15.8, 22.6, 'The leviathans are in the camp. They take everyone they reach.'],
  [23.2, 25.6, 'Then the ground lifts.'],
  [25.8, 31, 'The giant leviathan comes up under the camp.'],
  [31.4, 36, 'There is no camp. Five of you are still on your feet. Run.']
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
  let L = null, raf = 0, last = 0, t = 0, over = false, speed = 1, cued = new Set(), giantPic = null, puffPic = null;
  const x = cvs.getContext('2d');

  function layout() {
    const w = box.clientWidth, h = box.clientHeight; if (!w || !h) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1), u = Math.min(Math.max(w / UW, h / IH), h / MIN_UH), UH = h / u, ox = (w - UW * u) / 2, oy = UH - IH;
    cvs.width = Math.round(w * dpr); cvs.height = Math.round(h * dpr);
    L = { w, h, dpr, u, UH, ox, oy, P: (fx, fy) => ({ x: fx * UW, y: oy + fy * IH }), figPx: Math.max(0.5, Math.round(1.2 * u * dpr * 8) / 8) };
    pics.clear(); levs.clear(); giantPic = null;
    stage();
  }
  // ---- pictures: people (by look, facing, frame, pose) and leviathans (by size, facing, jaw) ----
  const pics = new Map(), levs = new Map();
  function fig(kind, facing, frame, pose, key) {
    const id = kind + '|' + facing + '|' + frame + '|' + key;
    let p = pics.get(id); if (p !== undefined) return p;
    try { p = figureCanvasPose(kind === 'player' ? LOOKS.player : (LOOKS[kind] || lookOf(kind)), facing, frame, pose, L.figPx); } catch (e) { p = null; }
    pics.set(id, p); return p;
  }
  function lev(wide, yaw, jaw) {
    const id = wide + '|' + yaw + '|' + jaw; let c = levs.get(id); if (c !== undefined) return c;
    try { c = monsterPicture('leviathan', Math.max(0.5, wide / 190 * L.u * L.dpr), yaw, jaw); } catch (e) { c = null; }
    levs.set(id, c); return c;
  }
  function person(a, pose) {
    const moving = pose === 'run' || pose === 'walk', frame = moving ? Math.floor(t * (pose === 'run' ? 19 : 12) + a.ph) % 12 : 's';
    const po = pose === 'run' ? { gait: 'run' } : pose === 'held' ? { up: 1, wide: 1, wave: Math.floor(t * 6 + a.ph) % 2 } : pose === 'cold' ? { cold: 1 } : {};
    const p = fig(a.kind, a.facing, frame, po, pose === 'held' ? 'h' + po.wave : pose === 'run' ? 'r' : pose === 'cold' ? 'c' : ''); if (!p) return;
    const s = 1 / (L.u * L.dpr), w = p.cv.width * s, h = p.cv.height * s;
    if (pose === 'held') { x.save(); x.translate(a.x, a.y - 6); x.rotate((a.dir || 1) * (1.2 + Math.sin(t * 20 + a.ph) * 0.12)); x.drawImage(p.cv, -p.ox * s, -p.oy * s + 6, w, h); x.restore(); return; }
    x.fillStyle = 'rgba(10,18,32,.34)'; x.beginPath(); x.ellipse(a.x, a.y, 6.5, 2.6, 0, 0, 7); x.fill();
    x.drawImage(p.cv, a.x - p.ox * s, a.y - p.oy * s, w, h);
  }

  // ---- who stands where, and what happens to each of them ----
  let actors = [], furrows = [], fire = null, lamps = [], slabs = [], flakes = [];
  function stage() {
    const R = rnd(11), P = L.P; fire = P(0.368, 0.712);
    const kinds = (o.crowd || []).slice(0, 11), n = kinds.length, rx = 36 + Math.min(n, 10) * 2;
    actors = kinds.map((kind, i) => {
      const a = Math.PI * 2 * (0.11 + 0.78 * (i + 0.5) / Math.max(1, n)), px = fire.x + Math.sin(a) * rx * (i % 2 ? 1.08 : 0.94), py = fire.y + Math.cos(a) * rx * K * (i % 2 ? 1.08 : 0.94) + 3;
      return { kind, x: px, y: py, hx: px, hy: py, facing: ((Math.round(Math.atan2(fire.x - px, (fire.y - py) / K) / (Math.PI / 4)) % 8) + 8) % 8, ph: R() * 6, crowd: true, at: 16.2 + i * 0.52 + R() * 0.2 };
    });
    // the ones who get out: you and the four, standing a little apart; the scientist nearest the treeline, his back to you
    const five = [['sci', 0.30, 0.60, 4], ['player', 0.47, 0.745, 0], ['mech', 0.555, 0.70, 7], ['pilot', 0.60, 0.74, 7], ['medic', 0.52, 0.775, 6]];
    for (const [kind, fx, fy, facing] of five) {
      if (kind !== 'player' && kind !== 'sci' && !cast.ids[kind]) continue;
      const q = P(fx, fy); actors.push({ kind, x: q.x, y: q.y, hx: q.x, hy: q.y, facing, ph: R() * 6, out: true });
    }
    // furrows: from the treeline down to the people, each one bending a little
    const tops = [[0.03, 0.56], [0.13, 0.47], [0.30, 0.452], [0.44, 0.44], [0.60, 0.47], [0.97, 0.60]], crowd = actors.filter(a => a.crowd);
    const byX = crowd.slice().sort((p, q) => p.x - q.x);
    furrows = tops.map(([fx, fy], i) => {
      const a = P(fx, fy), tgt = byX.length ? byX[Math.min(byX.length - 1, Math.floor((i + 0.5) * byX.length / tops.length))] : { x: fire.x, y: fire.y };
      const mid = { x: a.x + (tgt.x - a.x) * 0.35 + (R() - 0.5) * 26, y: a.y + (tgt.y - a.y) * 0.62 };
      return { a, mid, b: { x: tgt.x + (tgt.x < fire.x ? -9 : 9), y: tgt.y + 2 }, t0: 10.6 + i * 0.5 + R() * 0.3, len: 4.2 };
    });
    // each of the crowd is taken by the furrow that ends nearest them, and dragged back up it
    for (const a of crowd) { let best = furrows[0], bd = 1e9; for (const f of furrows) { const d = Math.hypot(f.b.x - a.x, f.b.y - a.y) + Math.abs(f.a.x - a.x) * 0.2; if (d < bd) { bd = d; best = f; } } a.f = best; a.dir = best.a.x < a.x ? -1 : 1; }
    lamps = [[P(0.205, 0.69), 18.4], [P(0.21, 0.775), 19.3], [P(0.40, 0.80), 20.1], [P(0.232, 0.478), 21], [P(0.70, 0.558), 21.9]];
    slabs = Array.from({ length: 46 }, () => ({ a: R() * 6.283, v: 60 + R() * 190, up: 90 + R() * 190, s: 4 + R() * 9, rot: R() * 6, t0: 26 + R() * 1.6 }));
    flakes = Array.from({ length: 60 }, (_, i) => ({ x: (i * 97) % 430, y: (i * 61) % 800, r: 0.5 + (i % 4) * 0.28, v: 14 + (i % 5) * 7, w: 5 + (i % 3) * 4 }));
  }
  const bez = (f, k) => { const m = 1 - k; return { x: m * m * f.a.x + 2 * m * k * f.mid.x + k * k * f.b.x, y: m * m * f.a.y + 2 * m * k * f.mid.y + k * k * f.b.y }; };

  // ---- sound, once each ----
  const cue = (at, fn) => { if (t >= at && !cued.has(at)) { cued.add(at); if (!over) try { fn(); } catch (e) {} } };
  function sounds() {
    cue(10.8, () => { tone(70, 46, 0.35, 3.5, 'sawtooth'); noiseHit(260, 0.7, 0.2, 3, 'lowpass'); });
    cue(13.4, () => sfx.wake());
    for (const a of actors) if (a.crowd) cue(a.at, () => { sfx.grab(); if (a.ph > 3) tone(900, 420, 0.16, 0.5, 'sawtooth'); });
    cue(16, () => sfx.growl()); cue(19, () => sfx.growl());
    cue(23.4, () => { tone(52, 30, 0.6, 3.2, 'sawtooth'); noiseHit(160, 0.5, 0.5, 3, 'lowpass'); });
    cue(26, () => { sfx.caught(); noiseHit(420, 0.5, 0.7, 1.6, 'lowpass'); tone(44, 22, 0.7, 2.6, 'sawtooth'); });
    cue(27.2, () => sfx.snap()); cue(28.4, () => sfx.thump()); cue(29.6, () => sfx.thump());
  }

  // ---- one frame ----
  function draw() {
    const { u, dpr, ox, oy, UH } = L, P = L.P;
    const quake = t > 23.4 && t < 31 ? (t < 26 ? span(t, 23.4, 26) * 3 : (1 - span(t, 26.4, 31)) * 9) : 0;
    x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = '#05070b'; x.fillRect(0, 0, cvs.width, cvs.height);
    x.setTransform(u * dpr, 0, 0, u * dpr, (ox + (Math.random() - 0.5) * quake * 2) * dpr, (Math.random() - 0.5) * quake * 2 * dpr);
    x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
    const gone = span(t, 26.1, 27.4);
    if (camp.ok && gone < 1) x.drawImage(camp.img, 0, oy, UW, IH);
    if (wreck.ok && gone > 0) { x.globalAlpha = gone; x.drawImage(wreck.img, 0, oy, UW, IH); x.globalAlpha = 1; }
    // the camp's lights going out, one at a time
    for (const [q, at] of lamps) { const k = span(t, at, at + 0.5) * (1 - gone); if (k <= 0) continue; const g = x.createRadialGradient(q.x, q.y - 8, 4, q.x, q.y - 8, 66); g.addColorStop(0, `rgba(6,9,14,${0.92 * k})`); g.addColorStop(0.6, `rgba(6,9,14,${0.7 * k})`); g.addColorStop(1, 'rgba(6,9,14,0)'); x.fillStyle = g; x.fillRect(q.x - 70, q.y - 78, 140, 140); }
    // the fire: lit until they are among the tents, then scattered
    const fl = 0.82 + Math.sin(t * 9) * 0.07 + Math.sin(t * 23.7) * 0.06, fk = (1 - span(t, 20.6, 22.4)) * (1 - gone);
    if (fk > 0) {
      const Rr = 150 * fk; const g = x.createRadialGradient(fire.x, fire.y, 0, fire.x, fire.y, Rr); g.addColorStop(0, `rgba(255,168,72,${0.5 * fl * fk})`); g.addColorStop(0.4, `rgba(255,150,60,${0.2 * fk})`); g.addColorStop(1, 'rgba(255,150,60,0)');
      x.save(); x.translate(fire.x, fire.y); x.scale(1, K); x.translate(-fire.x, -fire.y); x.fillStyle = g; x.fillRect(fire.x - Rr, fire.y - Rr, Rr * 2, Rr * 2); x.restore();
    }
    // the furrows
    x.lineCap = 'round'; x.lineJoin = 'round';
    for (const f of furrows) {
      const k = span(t, f.t0, f.t0 + f.len) * (1 - gone * 0.6); if (k <= 0) continue;
      const pts = []; for (let i = 0; i <= 26; i++) { const kk = i / 26 * ease(k); pts.push(bez(f, kk)); }
      const path = () => { x.beginPath(); pts.forEach((q, i) => (i ? x.lineTo(q.x, q.y) : x.moveTo(q.x, q.y))); };
      x.strokeStyle = 'rgba(226,236,248,.26)'; x.lineWidth = 6.5; path(); x.stroke();
      x.strokeStyle = 'rgba(22,34,56,.5)'; x.lineWidth = 3.4; path(); x.stroke();
      x.strokeStyle = 'rgba(8,14,26,.42)'; x.lineWidth = 1.2; path(); x.stroke();
      // its head: the snow lifting as it comes, and the row of spines that shows above it
      const h = pts[pts.length - 1], hk = span(t, f.t0, f.t0 + f.len);
      if (hk < 1) {
        for (let r = 0; r < 2; r++) { const rk = ((t * 0.9 + r * 0.5 + f.t0) % 1); x.strokeStyle = `rgba(214,230,248,${0.4 * (1 - rk)})`; x.lineWidth = 1.4; x.beginPath(); x.ellipse(h.x, h.y, 8 + rk * 26, (8 + rk * 26) * K, 0, 0, 7); x.stroke(); }
        x.fillStyle = 'rgba(240,247,253,.9)'; x.beginPath(); x.ellipse(h.x, h.y, 9, 4.6, 0, 0, 7); x.fill();
        x.fillStyle = '#1b2430'; for (let i = -1; i <= 1; i++) { x.beginPath(); x.moveTo(h.x + i * 4 - 2, h.y - 1); x.lineTo(h.x + i * 4, h.y - 9 + Math.abs(i) * 3); x.lineTo(h.x + i * 4 + 2, h.y - 1); x.fill(); }
      }
    }
    // everything that stands up, back to front
    const list = [];
    for (const a of actors) {
      if (a.crowd) {
        const k = span(t, a.at, a.at + 2.7);
        if (k >= 1) continue;
        if (k <= 0) { const scared = t > 14.2; a.x = a.hx + (scared ? Math.sin(t * 30 + a.ph) * 0.5 : 0); a.y = a.hy; list.push({ y: a.y, fn: () => person(a, scared ? 'cold' : 'stand') }); continue; }
        // a leviathan comes up beside them, has them, and drags them back up its furrow
        const rise = span(k, 0, 0.16), q = bez(a.f, 1 - ease(span(k, 0.2, 1)) * 0.96);
        a.x = a.hx + (q.x - a.f.b.x) * (k > 0.2 ? 1 : 0) + (k <= 0.2 ? 0 : 0); a.y = a.hy + (q.y - a.f.b.y) * (k > 0.2 ? 1 : 0);
        const fade = 1 - span(k, 0.7, 1);
        list.push({ y: a.y + 1, fn: () => {
          const c = lev(58, a.dir > 0 ? 0.5 : 2.6, k < 0.3 ? 1 : 0.4);
          if (c) { const s = 1 / (L.u * L.dpr), w = c.width * s, h = c.height * s, up = (k < 0.2 ? Math.sin(rise * Math.PI / 2) : 0.55) * h * 0.72;
            x.save(); x.globalAlpha = fade; x.beginPath(); x.rect(a.x - w, a.y - h * 1.6, w * 2, h * 1.6 + 2); x.clip(); x.drawImage(c, a.x - w / 2 + a.dir * 8, a.y - up, w, h); x.restore(); }
          x.fillStyle = `rgba(240,247,253,${0.85 * fade})`; x.beginPath(); x.ellipse(a.x + a.dir * 6, a.y + 1, 22, 6, 0, 0, 7); x.fill();
          x.globalAlpha = fade; person(a, 'held'); x.globalAlpha = 1;
        } });
        continue;
      }
      // the five: they stand, then turn and run for the bottom of the picture
      const run = span(t, 22.3 + a.ph * 0.08, 25.6);
      if (run > 0) { a.x = a.hx + (UW * 0.5 - a.hx) * ease(run) * 0.6; a.y = a.hy + (UH + 40 - a.hy) * run * run; a.facing = 0; }
      else if (a.kind !== 'sci' && t > 16) a.facing = [6, 7, 0, 1, 2][Math.floor((t + a.ph) * 1.3) % 5];
      if (a.y < UH + 30) list.push({ y: a.y, fn: () => person(a, run > 0 ? 'run' : t > 15.5 && a.kind !== 'sci' ? 'cold' : 'stand') });
    }
    if (fk > 0) list.push({ y: fire.y + 1, fn: () => {
      const hgt = 34 * fk, tongue = (off, wd, h2, col, ph) => { const sway = Math.sin(t * 7 + ph) * 2.2, top = fire.y - 3 - h2 * (0.86 + Math.sin(t * 11 + ph) * 0.14); x.fillStyle = col; x.beginPath(); x.moveTo(fire.x + off - wd, fire.y - 1); x.quadraticCurveTo(fire.x + off - wd * 1.1 + sway * 0.3, fire.y - h2 * 0.5, fire.x + off + sway, top); x.quadraticCurveTo(fire.x + off + wd * 1.1 + sway * 0.3, fire.y - h2 * 0.5, fire.x + off + wd, fire.y - 1); x.fill(); };
      tongue(-6, 6, hgt * 0.72, '#e0661a', 1); tongue(6, 6, hgt * 0.8, '#e87a1c', 2.3); tongue(0, 8, hgt, '#f2a516', 0); tongue(0, 4.6, hgt * 0.62, '#ffe08a', 4);
    } });
    // the giant: up through the middle of the camp, mouth open, and down again
    const gk = t < 26 ? 0 : t < 28.2 ? ease(span(t, 26, 28.2)) : 1 - ease(span(t, 29.4, 31.6));
    if (gk > 0) list.push({ y: fire.y + 40, fn: () => {
      // (made once: the side view, which is then stood on its tail)
      if (giantPic === null) {
        try {
          const m = monsterPicture('leviathan', Math.max(0.6, 430 / 190 * L.u * L.dpr * 0.5), 0.35, 1);
          if (m) { giantPic = document.createElement('canvas'); giantPic.width = m.width; giantPic.height = m.height; const g2 = giantPic.getContext('2d'); g2.drawImage(m, 0, 0); g2.globalCompositeOperation = 'source-atop'; g2.fillStyle = 'rgba(6,10,20,.46)'; g2.fillRect(0, 0, m.width, m.height); }   // it is night: darker than the model is made
          else giantPic = false;
        } catch (e) { giantPic = false; }
      }
      if (!puffPic) { puffPic = document.createElement('canvas'); puffPic.width = puffPic.height = 64; const g2 = puffPic.getContext('2d'), gr = g2.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(238,245,252,.95)'); gr.addColorStop(0.55, 'rgba(226,236,248,.6)'); gr.addColorStop(1, 'rgba(226,236,248,0)'); g2.fillStyle = gr; g2.fillRect(0, 0, 64, 64); }
      const g = P(0.5, 0.60), ground = g.y + 58, grow = Math.min(1, gk * 1.5);
      const churn = (n, r, a) => { x.globalAlpha = a; for (let i = 0; i < n; i++) { const an = i / n * 6.283 + t * 0.4, rr = r * (0.5 + 0.5 * Math.sin(i * 2.7 + t * 3)), pw = 54 + (i % 4) * 16, ph = 34 + (i % 3) * 12; x.drawImage(puffPic, g.x + Math.cos(an) * rr * grow - pw / 2, ground - 6 + Math.sin(an) * rr * 0.26 * grow - Math.abs(Math.sin(i * 1.3 + t * 5)) * 26 * gk - ph / 2, pw, ph); } x.globalAlpha = 1; };
      churn(22, 150, 0.8);
      if (giantPic) {
        const sc = 2 / (L.u * L.dpr), w = giantPic.width * sc, h = giantPic.height * sc;
        x.save(); x.beginPath(); x.rect(-60, -900, UW + 120, 900 + ground); x.clip();
        x.translate(g.x + Math.sin(t * 2.1) * 4, ground + w * 0.80 * (1 - gk) + 30 * (1 - gk)); x.rotate(-1.28 + Math.sin(t * 1.7) * 0.05 - (1 - gk) * 0.25);
        x.drawImage(giantPic, -w * 0.12, -h * 0.55, w, h);
        x.restore();
      }
      churn(18, 120, 0.95);
    } });
    list.sort((p, q) => p.y - q.y); for (const it of list) it.fn();
    // slabs of snow and ice thrown out as it comes up
    for (const s of slabs) { const k = span(t, s.t0, s.t0 + 1.7); if (k <= 0 || k >= 1) continue; const g = P(0.5, 0.66), sx = g.x + Math.cos(s.a) * s.v * k, sy = g.y + Math.sin(s.a) * s.v * k * K - s.up * Math.sin(k * Math.PI);
      x.save(); x.translate(sx, sy); x.rotate(s.rot + k * 5); x.fillStyle = `rgba(240,247,253,${1 - k * k})`; x.fillRect(-s.s, -s.s * 0.5, s.s * 2, s.s); x.strokeStyle = `rgba(90,112,140,${0.7 * (1 - k)})`; x.lineWidth = 0.7; x.strokeRect(-s.s, -s.s * 0.5, s.s * 2, s.s); x.restore(); }
    // the night closing in as the lights go, the flash as the ground breaks, snow across everything
    const dark = span(t, 16, 23) * 0.34 * (1 - gone) + gone * 0.1; if (dark > 0) { x.fillStyle = `rgba(4,7,14,${dark})`; x.fillRect(-ox / u - 10, 0, UW + 2 * ox / u + 20, UH); }
    const flash = t > 26 ? Math.max(0, 1 - (t - 26) / 0.7) : 0; if (flash > 0) { x.fillStyle = `rgba(236,244,252,${0.8 * flash})`; x.fillRect(-ox / u - 10, 0, UW + 2 * ox / u + 20, UH); }
    x.fillStyle = 'rgba(232,240,252,.75)'; const X0 = -ox / u, sp = UW + 2 * ox / u + 20;
    for (const f of flakes) { const fy = (f.y + t * f.v) % (UH + 8) - 4, fx = X0 + (((f.x + t * (10 + Math.sin(t * 0.8 + f.w) * 2)) % sp) + sp) % sp; x.fillRect(fx, fy, f.r * 1.4, f.r * 1.4); }
    // a wider screen than the picture: its sides fall away into the dark
    if (ox > 1) for (const [a, b2] of [[0, UW * 0.16], [UW, UW * 0.84]]) { const g = x.createLinearGradient(a, 0, b2, 0); g.addColorStop(0, 'rgba(5,7,11,1)'); g.addColorStop(1, 'rgba(5,7,11,0)'); x.fillStyle = g; x.fillRect(Math.min(a, b2), 0, UW * 0.16, UH); }
  }
  function words() {
    const now = LINES(cast).find(l => t >= l[0] && t < l[1]), text = now ? now[2] : '';
    if (cap.textContent !== text) { cap.textContent = text; cap.classList.toggle('on', !!text); }
    if (t >= CUT_LEN - 3.6 && go.hidden) { go.hidden = false; go.focus({ preventScroll: true }); }
  }
  function frame(now) {
    raf = over ? 0 : requestAnimationFrame(frame);
    if (!L) layout(); if (!L) return;
    const dt = Math.min(0.1, (now - last) / 1000 || 0.016); last = now;
    if (!document.hidden) t = Math.min(CUT_LEN, t + dt * speed);
    sounds(); draw(); words();
  }
  function done(skipped) {
    if (over) return; over = true;
    if (raf) cancelAnimationFrame(raf);
    window.removeEventListener('resize', layout);
    if (window.__test) delete window.__test.raidCut;
    if (o.onDone) o.onDone(!!skipped);
  }
  window.addEventListener('resize', layout);
  if (window.__test) window.__test.raidCut = { t: () => t, seek: v => { t = v; for (const c of [...cued]) if (c > v) cued.delete(c); }, speed: v => { speed = v; }, end: () => done(false), len: CUT_LEN, redraw: () => { if (!L) layout(); if (L) { draw(); words(); } } };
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
