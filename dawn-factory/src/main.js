import './style.css';
import RundotGameAPI from '@series-inc/rundot-game-sdk/api';
import { HapticFeedbackStyle } from '@series-inc/rundot-game-sdk';
import * as G from './sim.js';
import { svg, drawIcon } from './icons.js';

// ---------- SDK helpers: every call can reject, none of them may crash the game ----------
const track = (name, params) => { if (import.meta.env.DEV) (window.__ev = window.__ev || []).push([name, params]); try { RundotGameAPI.analytics.recordCustomEvent(name, params); } catch (e) {} };
const funnel = (n, name, f, order) => { try { RundotGameAPI.analytics.trackFunnelStep(n, name, f, order); } catch (e) {} };
const buzz = style => { try { RundotGameAPI.triggerHapticAsync(style).catch(() => {}); } catch (e) {} };
funnel(1, 'load_started', 'boot', 0);
addEventListener('error', e => track('client_error', {message: String(e.message).slice(0, 200), where: `${e.filename}:${e.lineno}`}));
addEventListener('unhandledrejection', e => track('client_error', {message: String(e.reason && e.reason.message || e.reason).slice(0, 200), where: 'promise'}));

// trusted clock: the host's server time, extrapolated with the monotonic clock (re-sampled on resume)
let srvBase = Date.now(), monoBase = performance.now();
const now = () => srvBase + (performance.now() - monoBase);
async function syncTime() { try { const r = await RundotGameAPI.requestTimeAsync(); if (r && r.serverTime) { srvBase = r.serverTime; monoBase = performance.now(); } } catch (e) {} }

// ---------- state & saving (RUN appStorage: cloud-synced; browser storage isn't available in the game frame) ----------
let S = G.fresh(), saveReadOk = false, writeChain = Promise.resolve(), dirty = false, ready = false;
const started = () => S.taps > 0 || S.night > 1 || S.lv.well > 0;
async function loadSave() {
  try { const raw = await RundotGameAPI.appStorage.getItem('save'); saveReadOk = true; if (raw) { const d = JSON.parse(raw); if (d && d.v === 1) return d; } } catch (e) {}
  return null;
}
function persist() {
  dirty = false;
  writeChain = writeChain.then(async () => {
    if (!saveReadOk) { const d = await loadSave(); if (d && (d.night > S.night || (d.night === S.night && d.made > S.made))) return; }
    if (!saveReadOk) return;
    S.t = now();
    await RundotGameAPI.appStorage.setItem('save', JSON.stringify(S));
  }).catch(() => {});
}
let saveSoonT = 0;
const saveSoon = () => { dirty = true; clearTimeout(saveSoonT); saveSoonT = setTimeout(persist, 1500); };
setInterval(() => { if (ready && started()) persist(); }, 15000);

// first-time player funnel, each step recorded once ever
const FTUE = ['', 'first_tap', 'first_well', 'owl_story', 'first_lens', 'first_forge', 'first_prism', 'first_dawn'];
function ftue(n) { if (S.ftue >= n) return; S.ftue = n; funnel(n, FTUE[n], 'ftue', 1); if (n === 7) track('tutorial_complete'); saveSoon(); }

// ---------- sound: a tiny synth, nothing downloaded ----------
const SND = (() => {
  const AC = window.AudioContext || window.webkitAudioContext;
  let ctx = null, out = null, last = {};
  const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21];
  function unlock() { if (!AC) return; if (!ctx) { ctx = new AC(); out = ctx.createGain(); out.gain.value = .5; out.connect(ctx.destination); } if (ctx.state === 'suspended') ctx.resume().catch(() => {}); }
  function note(freq, t0, dur, type = 'sine', vol = .3, glide = 0) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t0); if (glide) o.frequency.exponentialRampToValueAtTime(freq * glide, t0 + dur);
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(vol, t0 + .01); g.gain.exponentialRampToValueAtTime(.0001, t0 + dur);
    o.connect(g); g.connect(out); o.start(t0); o.stop(t0 + dur + .05);
  }
  const hz = semi => 523.25 * Math.pow(2, semi / 12);
  function play(name) {
    if (!ctx || S.mute || ctx.state !== 'running' || paused) return;
    const t = ctx.currentTime, gap = {tap: .04, flow: .25}[name] || .08;
    if (last[name] && t - last[name] < gap) return; last[name] = t;
    if (name === 'tap') { const s = PENTA[Math.floor(Math.random() * PENTA.length)]; note(hz(s + 12), t, .35, 'sine', .22); note(hz(s + 24), t, .18, 'triangle', .05); }
    else if (name === 'build') [0, 4, 7, 12].forEach((s, i) => note(hz(s), t + i * .07, .4, 'triangle', .2));
    else if (name === 'up') { note(hz(0), t, .5, 'sine', .2, 2); note(hz(7), t + .08, .5, 'triangle', .12, 2); }
    else if (name === 'help') [12, 16, 19].forEach((s, i) => note(hz(s), t + i * .05, .25, 'sine', .15));
    else if (name === 'no') note(hz(-12), t, .18, 'triangle', .12, .7);
    else if (name === 'owl') { note(hz(-5), t, .3, 'sine', .18, .9); note(hz(-7), t + .32, .45, 'sine', .18, .85); }
    else if (name === 'dawn') { [-12, -5, 0, 4, 7, 12, 16].forEach((s, i) => note(hz(s), t + i * .12, 2.2, i % 2 ? 'triangle' : 'sine', .14)); note(hz(24), t + 1, 1.5, 'sine', .08, 1.5); }
    else if (name === 'star') [12, 16, 19, 24, 28].forEach((s, i) => note(hz(s), t + i * .05, .5, 'sine', .14));
    else if (name === 'whoosh') note(hz(26), t, .9, 'sine', .04, .5);
    else if (name === 'aurora') [0, 7, 12, 19].forEach((s, i) => note(hz(s - 5), t + i * .18, 2.4, 'sine', .07));
    else if (name === 'dig') { note(hz(-17), t, .16, 'triangle', .2, .6); note(hz(-10), t + .03, .1, 'sine', .08, .5); }
    else if (name === 'beam') note(hz(19 + Math.floor(Math.random() * 3) * 2), t, .5, 'sine', .05);
  }
  return {unlock, play};
})();

// ---------- canvas & stage: a 400×720 stage, scaled to fit, centred; the sky fills the whole screen ----------
const cv = document.getElementById('c'), cx = cv.getContext('2d');
let W = 0, H = 0, DPR = 1, K = 1, OX = 0, OY = 0;
const SW = 400, SH = 720, HORIZON = 300;
function resize() {
  DPR = Math.min(2, window.devicePixelRatio || 1); W = innerWidth; H = innerHeight;
  cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
  K = Math.min(W / SW, H / SH); OX = (W - SW * K) / 2; OY = (H - SH * K) / 2;
  bake();
}
addEventListener('resize', resize);
// camY lifts the scene when a sheet covers the bottom, so the open machine stays in view
let camY = 0, camTo = 0;
const toStage = (x, y) => [(x - OX) / K, (y - OY + camY) / K];

// where things are on the stage
const SHARD = {x: 88, y: 528};
const SLOT = {well: {x: 196, y: 512}, lens: {x: 312, y: 452}, forge: {x: 196, y: 404}, prism: {x: 300, y: 352}, mirror: {x: 128, y: 452}};
// where each dawn's keepsake stays on the hill (stage x, ground y, width)
const KEEP_AT = [[170, 650, 52], [262, 584, 34], [330, 646, 62], [372, 502, 34], [86, 668, 66], [236, 686, 58]];
const HARE_AT = {x: 118, y: 598};
const SUN = {x: 200, rest: HORIZON + 46, up: HORIZON - 110};
const TREE = {x: 58, y: 392};
// the glowing path: shard → well → lens → forge → prism, as one smooth curve per hop
const HOPS = [[SHARD, SLOT.well], [SLOT.well, SLOT.lens], [SLOT.lens, SLOT.forge], [SLOT.forge, SLOT.prism]];
const hopCtrl = (a, b, i) => ({x: (a.x + b.x) / 2 + (i % 2 ? 40 : -10), y: (a.y + b.y) / 2 + 26});
function hopAt(i, t) { const [a, b] = HOPS[i], c = hopCtrl(a, b, i), u = 1 - t; return {x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, y: u * u * a.y + 2 * u * t * c.y + t * t * b.y}; }

// glow sprites, drawn once
const glowCache = {};
function glow(color) {
  if (glowCache[color]) return glowCache[color];
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, color); r.addColorStop(.25, color + 'aa'); r.addColorStop(1, color + '00');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64); return glowCache[color] = c;
}
const drawGlow = (color, x, y, r, a = 1) => { cx.globalAlpha = a; cx.drawImage(glow(color), x - r, y - r, r * 2, r * 2); cx.globalAlpha = 1; };
const COL = {S: '#9fd8ff', G: '#c7a6ff', E: '#ffa45c', B: '#ffe066'};
// painted sprites (public/sprites); until one has loaded, the drawn-in-code version stands in
const SPR = {};
const BAKED = ['snow', 'pine-big', 'pine-small', ...G.KEEPSAKES.map(k => k[0])];
for (const n of ['sky-night', 'sky-dawn', 'sun-sleep', 'sun-wake', 'sun-awake', 'owl', 'shard', 'well', 'lens', 'forge', 'prism', 'mirror', 'hare', 'crown', ...BAKED]) { const im = new Image(); im.onload = () => { SPR[n] = im; if (BAKED.includes(n) && W) bake(); }; im.src = `./sprites/${n}.webp`; }
const drawSpr = (n, x, y, w) => { const im = SPR[n], h = w * im.height / im.width; cx.drawImage(im, x - w / 2, y - h / 2, w, h); };
// a sprite standing on (x, bottom)
const standSpr = (n, x, bottom, w) => { const im = SPR[n], h = w * im.height / im.width; cx.drawImage(im, x - w / 2, bottom - h, w, h); };

// the far hills and the snowy hill only change on resize, so they're baked into one picture
let hillCv = null;
function bake() {
  hillCv = document.createElement('canvas'); hillCv.width = cv.width; hillCv.height = cv.height + Math.round(600 * DPR);
  const g = hillCv.getContext('2d'); g.setTransform(DPR * K, 0, 0, DPR * K, DPR * OX, DPR * OY);
  const L = -OX / K - 10, R = (W - OX) / K + 10, B = (H + 600 - OY) / K + 10;
  // far hills (the sun hides behind these)
  const fh = g.createLinearGradient(0, HORIZON, 0, HORIZON + 80); fh.addColorStop(0, '#2c3576'); fh.addColorStop(1, '#1a2054');
  g.fillStyle = fh; g.beginPath(); g.moveTo(L, HORIZON + 30);
  for (let x = L; x <= R; x += 20) g.lineTo(x, HORIZON + 8 + Math.sin(x * .021) * 12 + Math.sin(x * .007 + 1) * 14);
  g.lineTo(R, B); g.lineTo(L, B); g.fill();
  // painted snow, tinted to moonlight: the far hills darker, the near hill brighter at the top and darker toward you
  const snowPat = SPR.snow && g.createPattern(SPR.snow, 'repeat');
  if (snowPat) { snowPat.setTransform(new DOMMatrix().scale(.62)); g.save(); g.clip(); g.fillStyle = snowPat; g.fillRect(L, HORIZON - 40, R - L, B); g.globalCompositeOperation = 'multiply'; g.fillStyle = '#3d4596'; g.fillRect(L, HORIZON - 40, R - L, B); g.restore(); }
  // the snowy hill
  const hg = g.createLinearGradient(0, HORIZON + 20, 0, SH); hg.addColorStop(0, '#5262b8'); hg.addColorStop(.35, '#3a4795'); hg.addColorStop(1, '#1c2260');
  g.fillStyle = hg; g.beginPath(); g.moveTo(L, 440);
  g.bezierCurveTo(60, 380, 150, 330, 260, 330); g.bezierCurveTo(330, 330, 380, 350, R, 380); g.lineTo(R, B); g.lineTo(L, B); g.fill();
  if (snowPat) {
    g.save(); g.clip(); g.fillStyle = snowPat; g.fillRect(L, 300, R - L, B);
    g.globalCompositeOperation = 'multiply';
    const tint = g.createLinearGradient(0, 330, 0, SH); tint.addColorStop(0, '#8f99ea'); tint.addColorStop(.4, '#5f68be'); tint.addColorStop(1, '#2c3380');
    g.fillStyle = tint; g.fillRect(L, 300, R - L, B); g.restore();
  }
  // snow sheen on the ridge
  g.strokeStyle = 'rgba(225,235,255,.55)'; g.lineWidth = 4; g.shadowColor = 'rgba(200,220,255,.8)'; g.shadowBlur = 10; g.beginPath(); g.moveTo(L, 440); g.bezierCurveTo(60, 380, 150, 330, 260, 330); g.bezierCurveTo(330, 330, 380, 350, R, 380); g.stroke();
  // pines
  g.shadowBlur = 0;
  // soft rounded pines with snow on each tier
  const pine = (x, y, s) => {
    g.fillStyle = 'rgba(10,14,50,.35)'; g.beginPath(); g.ellipse(x, y, s * .5, s * .1, 0, 0, 7); g.fill();
    g.fillStyle = '#5a3d34'; g.fillRect(x - s * .06, y - s * .3, s * .12, s * .3);
    for (let k = 0; k < 3; k++) {
      const top = y - s * (1.7 - k * .45), bot = y - s * (.72 - k * .42), hw = s * (.36 + k * .13);
      const tg = g.createLinearGradient(x - hw, 0, x + hw, 0); tg.addColorStop(0, '#2f6a78'); tg.addColorStop(1, '#173a52');
      g.fillStyle = tg; g.beginPath(); g.moveTo(x, top); g.quadraticCurveTo(x - hw * .35, bot - s * .2, x - hw, bot); g.quadraticCurveTo(x, bot + s * .1, x + hw, bot); g.quadraticCurveTo(x + hw * .35, bot - s * .2, x, top); g.fill();
      g.fillStyle = '#eef3ff'; g.beginPath(); g.moveTo(x, top); g.quadraticCurveTo(x - hw * .3, top + s * .2, x - hw * .62, top + s * .34); g.quadraticCurveTo(x - hw * .2, top + s * .26, x, top + s * .32); g.quadraticCurveTo(x + hw * .25, top + s * .26, x + hw * .55, top + s * .3); g.quadraticCurveTo(x + hw * .3, top + s * .18, x, top); g.fill();
    }
  };
  const TREES = [[TREE.x, TREE.y + 40, 70, 'big'], [360, 400, 40, 'small'], [30, 600, 50, 'big'], [380, 560, 46, 'small'], [338, 352, 26, 'small']];
  for (const [x, y, sz, kind] of TREES) {
    const im = SPR['pine-' + kind];
    if (!im) { if (kind === 'big' || sz > 30) pine(x, y, sz); continue; }
    // painted pines, a little moonlit-dim so the machines stay the brightest things on the hill
    const h = sz * (kind === 'big' ? 1.9 : 1.5), w = h * im.width / im.height;
    g.fillStyle = 'rgba(10,14,50,.35)'; g.beginPath(); g.ellipse(x, y, w * .42, sz * .1, 0, 0, 7); g.fill();
    g.filter = 'brightness(.82) saturate(.9)'; g.drawImage(im, x - w / 2, y - h + sz * .04, w, h); g.filter = 'none';
  }
  // one keepsake for every dawn you've reached, staying on the hill for good
  G.KEEPSAKES.slice(0, Math.min(S.dawns, KEEP_AT.length)).forEach(([n], i) => {
    const im = SPR[n], [x, y, w] = KEEP_AT[i]; if (!im) return;
    const h = w * im.height / im.width;
    g.fillStyle = 'rgba(10,14,50,.35)'; g.beginPath(); g.ellipse(x, y, w * .45, w * .1, 0, 0, 7); g.fill();
    g.filter = 'brightness(.9)'; g.drawImage(im, x - w / 2, y - h + w * .05, w, h); g.filter = 'none';
  });
}

// ---------- scene life ----------
const stars = Array.from({length: 90}, () => ({x: Math.random(), y: Math.random() * .55, r: Math.random() * 1.4 + .3, p: Math.random() * 6}));
const snow = Array.from({length: 70}, () => ({x: Math.random(), y: Math.random(), v: .02 + Math.random() * .04, r: Math.random() * 1.8 + .6, p: Math.random() * 6}));
let dots = [], floats = [], sparks = [], time = 0, shardPop = 0, flow = {}, madeAcc = {S: 0, G: 0, E: 0, B: 0}, sunWake = 0, dawnAnim = null;
const bumps = {well: 0, lens: 0, forge: 0, prism: 0, mirror: 0};
// tonight's sky: each night has its own look, and the Longest Night has all of it
const SKIES = ['stars', 'moon', 'snowy', 'aurora', 'moon', 'snowy'];
const skyKind = n => n === G.LONGEST ? 'longest' : n < G.LONGEST ? SKIES[n - 1] : SKIES[1 + (n - 8) % 3 + 0] || 'stars';
const snowMore = Array.from({length: 90}, () => ({x: Math.random(), y: Math.random(), v: .04 + Math.random() * .06, r: Math.random() * 2.4 + 1, p: Math.random() * 6}));
// events while you play: shooting stars, auroras, snow flurries
let shoot = null, shootT = 18, auroraT = 150, flurryT = 110, hareHop = 0, confetti = 0;
// fireflies and moths: little drifting lights
const flies = [], moths = [];

const lerp = (a, b, t) => a + (b - a) * t;
const mix = (c1, c2, t) => { const a = parseInt(c1.slice(1), 16), b = parseInt(c2.slice(1), 16); const r = Math.round(lerp(a >> 16, b >> 16, t)), g = Math.round(lerp(a >> 8 & 255, b >> 8 & 255, t)), bl = Math.round(lerp(a & 255, b & 255, t)); return `rgb(${r},${g},${bl})`; };
const ramp = (stops, t) => { t = Math.max(0, Math.min(1, t)); const n = stops.length - 1, i = Math.min(n - 1, Math.floor(t * n)); return mix(stops[i], stops[i + 1], t * n - i); };
const SKY_TOP = ['#03050f', '#0a0f2e', '#2c2466', '#5a3d8c', '#7fa6e8'];
const SKY_LOW = ['#0b1030', '#1b1d52', '#8a3f7a', '#ff8a6b', '#ffd38a'];

function dawnP() { return dawnAnim ? Math.min(1, lerp(dawnAnim.from, 1.15, Math.min(1, dawnAnim.t / 3))) : Math.min(1, S.dawn / G.target(S)); }

function draw() {
  const p = dawnP(), sky = Math.pow(p, .8);
  cx.setTransform(DPR, 0, 0, DPR, 0, 0);
  const sg = cx.createLinearGradient(0, 0, 0, OY + HORIZON * K + 20);
  sg.addColorStop(0, ramp(SKY_TOP, sky)); sg.addColorStop(1, ramp(SKY_LOW, sky));
  cx.fillStyle = sg; cx.fillRect(0, 0, W, H);
  // the painted night sky, cross-fading into the painted dawn sky as the meter fills
  if (SPR['sky-night']) {
    const hy = OY + (HORIZON + 40) * K, cover = (im, a) => { if (!im || a <= 0) return; const sc = Math.max(W / im.width, hy / im.height), w = im.width * sc, h = im.height * sc; cx.globalAlpha = a; cx.drawImage(im, (W - w) / 2, hy - h, w, h); cx.globalAlpha = 1; };
    const d = Math.max(0, Math.min(1, (sky - .2) / .7)), dd = d * d * (3 - 2 * d);
    cover(SPR['sky-night'], 1); cover(SPR['sky-dawn'], dd);
    // a touch darker in the deepest night
    if (sky < .25) { cx.fillStyle = `rgba(3,5,20,${(.25 - sky) * 2})`; cx.fillRect(0, 0, W, hy); }
  }
  // stars fade as the dawn comes
  const sa = Math.max(0, 1 - sky * 1.4) * (SPR['sky-night'] ? .6 : 1);
  if (sa > 0) for (const s of stars) { cx.globalAlpha = sa * (.5 + .5 * Math.sin(time * 1.5 + s.p)); cx.fillStyle = '#fff'; cx.fillRect(s.x * W, s.y * (OY + HORIZON * K), s.r, s.r); }
  cx.globalAlpha = 1;
  const kind = skyKind(S.night), night = Math.max(0, 1 - sky * 1.3);
  if (kind === 'longest') { cx.fillStyle = `rgba(2,3,16,${.35 * night})`; cx.fillRect(0, 0, W, OY + HORIZON * K + 40); }
  if (kind === 'moon' || kind === 'longest') drawMoon(night);
  const aur = Math.max(kind === 'aurora' || kind === 'longest' ? .55 * night : 0, Math.min(1, S.auroraT / 3, 1));
  if (aur > 0) drawAurora(aur);
  if (shoot) drawShoot();

  const oy = OY - camY;
  cx.setTransform(DPR * K, 0, 0, DPR * K, DPR * OX, DPR * oy);
  drawSun(p);
  cx.setTransform(1, 0, 0, 1, 0, 0); cx.drawImage(hillCv, 0, -Math.round(camY * DPR));
  // the hill warms up as the dawn comes
  cx.setTransform(DPR, 0, 0, DPR, 0, 0);
  if (sky > .3) { cx.globalAlpha = (sky - .3) * .35; cx.fillStyle = '#ff9a6b'; cx.fillRect(0, oy + (HORIZON + 10) * K, W, H); cx.globalAlpha = 1; }
  cx.setTransform(DPR * K, 0, 0, DPR * K, DPR * OX, DPR * oy);

  drawPath();
  drawShard();
  for (const m of G.MACHINES) drawSlot(m);
  drawBeam(p);
  drawHelpers();
  for (const d of dots) { const pt = hopAt(d.hop, d.t); drawGlow(COL[d.c], pt.x, pt.y, 9 * d.s); }
  for (const s of sparks) drawGlow(s.c, s.x, s.y, s.r * (s.life / s.max), Math.min(1, s.life / s.max * 2));
  drawOwl();
  cx.textAlign = 'center'; cx.font = '600 17px Lexend, system-ui, sans-serif';
  for (const f of floats) { cx.globalAlpha = Math.min(1, f.life * 2); cx.fillStyle = f.c; cx.fillText(f.txt, f.x, f.y); }
  cx.globalAlpha = 1;
  if (!S.taps || (S.taps < 4 && !S.lv.well)) drawHand(SHARD.x + 22, SHARD.y + 26);
  else if (handSlot) drawHand(SLOT[handSlot].x + 16, SLOT[handSlot].y + 22);
  // snow, over everything
  cx.setTransform(DPR, 0, 0, DPR, 0, 0); cx.fillStyle = '#fff';
  for (const f of snow) { cx.globalAlpha = .55; cx.beginPath(); cx.arc((f.x + Math.sin(time * .5 + f.p) * .01) * W, f.y * H, f.r, 0, 7); cx.fill(); }
  // a snowy night, or a flurry burying a machine: much more snow
  const heavy = (skyKind(S.night) === 'snowy' ? .8 : 0) + (S.snowed ? 1 : 0);
  if (heavy) for (const f of snowMore) { cx.globalAlpha = .6 * Math.min(1, heavy); cx.beginPath(); cx.arc((f.x + Math.sin(time * .8 + f.p) * .02) * W, f.y * H, f.r, 0, 7); cx.fill(); }
  cx.globalAlpha = 1;
  // the Longest Night's finale: confetti stars
  if (confetti > 0) for (let k = 0; k < 40; k++) { const t = (time * .3 + k * .137) % 1, x = ((k * 97) % 100) / 100 * W + Math.sin(time * 2 + k) * 20; drawGlow(['#ffe066', '#ff7e9a', '#9fd8ff', '#c7a6ff', '#8af0b0'][k % 5], x, t * H, 7, Math.min(1, confetti)); }
}

function drawMoon(a) {
  if (a <= 0) return;
  const x = OX + 322 * K, y = OY + 214 * K, r = 22 * K;
  drawGlow('#dfe9ff', x, y, r * 4, .35 * a);
  cx.globalAlpha = a; const g = cx.createRadialGradient(x - r * .3, y - r * .3, r * .2, x, y, r); g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#cfd8f2');
  cx.fillStyle = g; cx.beginPath(); cx.arc(x, y, r, 0, 7); cx.fill();
  cx.fillStyle = 'rgba(150,160,200,.35)'; for (const [dx, dy, cr] of [[-.3, .1, .22], [.25, -.25, .14], [.2, .35, .12]]) { cx.beginPath(); cx.arc(x + dx * r, y + dy * r, cr * r, 0, 7); cx.fill(); }
  cx.globalAlpha = 1;
}
function drawAurora(a) {
  const hgt = 150 * K;
  cx.save(); cx.globalCompositeOperation = 'screen';
  [['#3cf0a0', 0], ['#58d6ff', 2.1], ['#ff7ec8', 4.2]].forEach(([c, ph], i) => {
    const y0 = OY + (118 + i * 26) * K;
    const g = cx.createLinearGradient(0, y0 - 30 * K, 0, y0 + hgt * .5); g.addColorStop(0, c + '00'); g.addColorStop(.45, c); g.addColorStop(1, c + '00');
    cx.globalAlpha = a * (.42 - i * .08); cx.fillStyle = g; cx.beginPath();
    cx.moveTo(0, y0);
    for (let x = 0; x <= W + 20; x += 20) cx.lineTo(x, y0 + Math.sin(x * .008 + time * .6 + ph) * 30 + Math.sin(x * .021 + time * .9) * 14);
    for (let x = W + 20; x >= 0; x -= 20) cx.lineTo(x, y0 + hgt * .32 + Math.sin(x * .01 + time * .5 + ph) * 26);
    cx.fill();
  });
  cx.restore(); cx.globalAlpha = 1;
}
function drawShoot() {
  const {x, y, vx, vy, life} = shoot, a = Math.min(1, life);
  const n = Math.hypot(vx, vy), tx = -vx / n, ty = -vy / n;
  const g = cx.createLinearGradient(x, y, x + tx * 140, y + ty * 140); g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(1, 'rgba(160,210,255,0)');
  cx.globalAlpha = a; cx.strokeStyle = g; cx.lineWidth = 5; cx.lineCap = 'round'; cx.beginPath(); cx.moveTo(x, y); cx.lineTo(x + tx * 140, y + ty * 140); cx.stroke();
  drawGlow('#ffffff', x, y, 26, a); drawGlow('#ffe9a0', x, y, 12, a);
  cx.globalAlpha = 1;
}

function drawSun(p) {
  const y = lerp(SUN.rest, SUN.up, Math.min(1, p)), x = SUN.x, r = 46, wake = sunWake;
  drawGlow('#ffcf6b', x, y, r * (2.6 + p * 1.6), .35 + p * .5);
  const face = p > .9 || wake > 0 ? 'sun-awake' : p > .7 ? 'sun-wake' : 'sun-sleep';
  if (SPR[face]) {
    // the painted sun: breathing slowly while asleep, bouncing once it's awake
    const awake = face === 'sun-awake', b = awake ? 1 + Math.abs(Math.sin(time * 3)) * .04 : 1 + Math.sin(time * 1.3) * .018;
    cx.save(); cx.translate(x, y + 6); cx.rotate(awake ? Math.sin(time * 2) * .05 : 0); cx.scale(b, 2 - b); drawSpr(face, 0, 0, 150);
    // after the Longest Night the sun wakes up wearing its crown
    if (awake && S.dawns >= G.LONGEST - (S.night === G.LONGEST && dawnAnim ? 1 : 0) && SPR.crown) drawSpr('crown', 0, -78, 62);
    cx.restore();
    zzz(p, wake, x, y, r); return;
  }
  const g = cx.createRadialGradient(x - 10, y - 12, 4, x, y, r); g.addColorStop(0, '#fff3b0'); g.addColorStop(1, p < .3 ? '#e8a24a' : '#ffb93b');
  cx.fillStyle = g; cx.beginPath(); cx.arc(x, y, r, 0, 7); cx.fill();
  // nightcap until it's nearly up
  if (p < .85) { cx.fillStyle = '#5b5fc7'; cx.beginPath(); cx.moveTo(x - r * .95, y - r * .35); cx.quadraticCurveTo(x - 5, y - r * 1.9, x + r * 1.3, y - r * .9 + Math.sin(time) * 3); cx.quadraticCurveTo(x + 10, y - r * .9, x + r * .95, y - r * .35); cx.fill();
    cx.fillStyle = '#fff'; cx.beginPath(); cx.arc(x + r * 1.3, y - r * .9 + Math.sin(time) * 3, 7, 0, 7); cx.fill(); cx.fillRect(x - r * .98, y - r * .45, r * 1.96, 9); }
  // face: sleeping, one eye open, then awake
  cx.strokeStyle = '#7a3d12'; cx.lineWidth = 3.5; cx.lineCap = 'round';
  const eye = (ex, open) => { cx.beginPath(); if (open) { cx.fillStyle = '#5a2a08'; cx.arc(ex, y - 4, 5, 0, 7); cx.fill(); } else { cx.arc(ex, y - 6, 7, .2, Math.PI - .2); cx.stroke(); } };
  eye(x - 15, p > .9 || wake > 0); eye(x + 15, p > .7 || wake > 0);
  cx.beginPath();
  if (p > .9 || wake > 0) cx.arc(x, y + 8, 12, .15, Math.PI - .15); else if (p > .7) { cx.arc(x, y + 14, 6, 0, 7); } else { cx.moveTo(x - 6, y + 14); cx.lineTo(x + 6, y + 14); }
  cx.stroke();
  cx.fillStyle = 'rgba(255,110,90,.35)'; cx.beginPath(); cx.arc(x - 27, y + 8, 7, 0, 7); cx.arc(x + 27, y + 8, 7, 0, 7); cx.fill();
  zzz(p, wake, x, y, r);
}
function zzz(p, wake, x, y, r) {
  if (p < .7 && !wake) { cx.fillStyle = 'rgba(255,248,236,.8)'; cx.font = '600 16px Lexend, system-ui'; for (let k = 0; k < 3; k++) { const t = (time * .4 + k / 3) % 1; cx.globalAlpha = Math.sin(t * Math.PI); cx.fillText('z', x + r + 6 + t * 26, y - r * .3 - t * 50); } cx.globalAlpha = 1; }
}

function drawPath() {
  const built = HOPS.map((h, i) => i === 0 ? S.taps > 0 || S.lv.well > 0 : S.lv[G.MACHINES[i].id] > 0 || G.unlocked(S, G.MACHINES[i].id) && S.lv[G.MACHINES[i - 1].id] > 0);
  for (let i = 0; i < HOPS.length; i++) {
    if (!built[i]) continue;
    const [a, b] = HOPS[i], c = hopCtrl(a, b, i), on = i === 0 || S.lv[G.MACHINES[i].id] > 0;
    cx.lineCap = 'round';
    cx.strokeStyle = on ? 'rgba(160,210,255,.18)' : 'rgba(160,210,255,.07)'; cx.lineWidth = 16;
    cx.beginPath(); cx.moveTo(a.x, a.y); cx.quadraticCurveTo(c.x, c.y, b.x, b.y); cx.stroke();
    cx.strokeStyle = on ? 'rgba(200,235,255,.55)' : 'rgba(200,235,255,.18)'; cx.lineWidth = 2.5; cx.setLineDash(on ? [] : [6, 8]);
    cx.beginPath(); cx.moveTo(a.x, a.y); cx.quadraticCurveTo(c.x, c.y, b.x, b.y); cx.stroke(); cx.setLineDash([]);
  }
}

function drawShard() {
  const {x, y} = SHARD, s = 1 + shardPop * .25 + Math.sin(time * 2.4) * .03;
  drawGlow('#9fd8ff', x, y, 70 * s, .8);
  if (SPR.shard) { cx.save(); cx.translate(x, y + 34); cx.scale(s, s); cx.rotate(Math.sin(time * .8) * .04); standSpr('shard', 0, 0, 100); cx.restore(); drawGlow('#ffffff', x + 2, y - 8, 22 * s, .35 + shardPop * .5); return; }
  cx.save(); cx.translate(x, y); cx.scale(s, s); cx.rotate(Math.sin(time * .8) * .06);
  const g = cx.createLinearGradient(-20, -34, 20, 34); g.addColorStop(0, '#ffffff'); g.addColorStop(.5, '#bfe6ff'); g.addColorStop(1, '#6fb6ff');
  cx.fillStyle = g; cx.beginPath(); cx.moveTo(0, -38); cx.lineTo(18, -6); cx.lineTo(10, 30); cx.lineTo(-12, 28); cx.lineTo(-20, -4); cx.closePath(); cx.fill();
  cx.fillStyle = 'rgba(255,255,255,.7)'; cx.beginPath(); cx.moveTo(0, -38); cx.lineTo(-20, -4); cx.lineTo(-4, 0); cx.closePath(); cx.fill();
  cx.restore();
  // snow drift it sits in
  cx.fillStyle = '#dfe9ff'; cx.beginPath(); cx.ellipse(x, y + 30, 34, 9, 0, 0, 7); cx.fill();
}

function drawSlot(m) {
  const {x, y} = SLOT[m.id], lv = S.lv[m.id];
  if (!G.unlocked(S, m.id)) return;
  if (m.id === 'well' && !S.taps && !lv) return;
  const bump = bumps[m.id], sc = 1 + bump * .15;
  if (!lv) {
    const can = G.canBuy(S, m.id), pulse = .5 + .5 * Math.sin(time * 4);
    drawGlow(COL[m.out === 'B' ? 'B' : m.out], x, y, 44 + pulse * 6, can ? .5 + pulse * .3 : .18);
    cx.strokeStyle = can ? '#fff' : 'rgba(255,255,255,.35)'; cx.lineWidth = 3; cx.setLineDash([7, 6]); cx.lineDashOffset = -time * 12;
    cx.beginPath(); cx.arc(x, y, 26, 0, 7); cx.stroke(); cx.setLineDash([]);
    cx.fillStyle = can ? '#fff' : 'rgba(255,255,255,.4)'; cx.font = '500 30px Lexend, system-ui'; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillText('+', x, y + 1); cx.textBaseline = 'alphabetic';
    return;
  }
  cx.save(); cx.translate(x, y); cx.scale(sc, sc);
  const f = m.id === 'well' || m.side ? 1 : (flow[m.id] || 0);
  cx.fillStyle = 'rgba(0,0,20,.35)'; cx.beginPath(); cx.ellipse(0, 22, 30, 8, 0, 0, 7); cx.fill();
  const sp = {well: 62, lens: 52, forge: 74, prism: 46, mirror: 48}[m.id];
  if (SPR[m.id]) {
    // painted machine standing on its spot, with light that follows how hard it's working
    const gl = {mirror: ['#dfe9ff', 0, -26, 34 + Math.sin(time * 2) * 3, .45], well: ['#9fd8ff', 0, -4, 46, .45 + .2 * Math.sin(time * 3)], lens: ['#c7a6ff', 0, -30, 34 * (.6 + f * .7), .3 + f * .6], forge: ['#ffa45c', -8, 4, 26 + f * 16 + Math.sin(time * 9) * 2, .35 + f * .55], prism: ['#ffe066', 0, -24, 38 * (.5 + f * .8), .3 + f * .6]}[m.id];
    drawGlow(gl[0], gl[1], gl[2], gl[3], gl[4]);
    standSpr(m.id, 0, 24, sp);
    if (m.id === 'forge') drawGlow('#ffd27a', -9, 9, 10 + f * 10, f * .8);
    if (m.id === 'lens') { const a = time * (1 + f * 3); cx.strokeStyle = 'rgba(255,255,255,.7)'; cx.lineWidth = 2.5; cx.lineCap = 'round'; cx.beginPath(); cx.arc(0, -31, 11, a, a + .8); cx.stroke(); }
    if (m.id === 'prism') drawGlow('#fff3b0', 1, -44, 8 + f * 12, .4 + f * .6);
    if (m.id === 'well') drawGlow('#e8f6ff', 0, -8, 14, .5 + .3 * Math.sin(time * 4));
  } else if (m.id === 'well') {
    drawGlow('#9fd8ff', 0, -8, 46, .55 + .2 * Math.sin(time * 3));
    cx.fillStyle = '#4a5590'; cx.fillRect(-24, -6, 48, 26); cx.fillStyle = '#5c69a8'; for (let k = 0; k < 3; k++) cx.fillRect(-24 + k * 17, 2 + (k % 2) * 8, 14, 6);
    cx.fillStyle = '#6e7cc2'; cx.beginPath(); cx.ellipse(0, -6, 24, 8, 0, 0, 7); cx.fill();
    cx.fillStyle = '#cfeeff'; cx.beginPath(); cx.ellipse(0, -6, 17, 5, 0, 0, 7); cx.fill();
    cx.strokeStyle = '#8b5a2b'; cx.lineWidth = 4; cx.beginPath(); cx.moveTo(-20, -6); cx.lineTo(-20, -34); cx.lineTo(20, -34); cx.lineTo(20, -6); cx.stroke();
    cx.fillStyle = '#e7f0ff'; cx.beginPath(); cx.moveTo(-28, -32); cx.lineTo(0, -46); cx.lineTo(28, -32); cx.closePath(); cx.fill();
  } else if (m.id === 'lens') {
    cx.strokeStyle = '#8b5a2b'; cx.lineWidth = 5; cx.beginPath(); cx.moveTo(-12, 22); cx.lineTo(0, 4); cx.lineTo(12, 22); cx.stroke();
    drawGlow('#c7a6ff', 0, -10, 40 * (.6 + f * .6), .4 + f * .5);
    cx.fillStyle = 'rgba(190,220,255,.55)'; cx.beginPath(); cx.arc(0, -10, 18, 0, 7); cx.fill();
    cx.strokeStyle = '#f0c25a'; cx.lineWidth = 5; cx.beginPath(); cx.arc(0, -10, 19, 0, 7); cx.stroke();
    const a = time * (1 + f * 3); cx.strokeStyle = 'rgba(255,255,255,.85)'; cx.lineWidth = 3; cx.beginPath(); cx.arc(0, -10, 12, a, a + .9); cx.stroke();
  } else if (m.id === 'forge') {
    cx.fillStyle = '#7a3f3a'; cx.beginPath(); cx.moveTo(-26, 20); cx.lineTo(-26, -4); cx.quadraticCurveTo(0, -36, 26, -4); cx.lineTo(26, 20); cx.closePath(); cx.fill();
    cx.fillStyle = '#93504a'; for (let k = 0; k < 4; k++) cx.fillRect(-22 + k * 12, -2 + (k % 2) * 9, 9, 5);
    cx.fillStyle = '#5a2c28'; cx.fillRect(10, -34, 9, 20);
    drawGlow('#ffa45c', 0, 8, 26 + f * 14 + Math.sin(time * 9) * 2, .5 + f * .5);
    cx.fillStyle = f > .05 ? '#ffd27a' : '#6b3a2a'; cx.beginPath(); cx.moveTo(-11, 20); cx.lineTo(-11, 8); cx.quadraticCurveTo(0, -4, 11, 8); cx.lineTo(11, 20); cx.fill();
  } else if (m.id === 'prism') {
    drawGlow('#ffe066', 0, -6, 44 * (.5 + f * .7), .35 + f * .55);
    const g = cx.createLinearGradient(-22, 20, 22, -30); g.addColorStop(0, 'rgba(180,230,255,.9)'); g.addColorStop(1, 'rgba(255,255,255,.95)');
    cx.fillStyle = g; cx.beginPath(); cx.moveTo(0, -32); cx.lineTo(24, 18); cx.lineTo(-24, 18); cx.closePath(); cx.fill();
    cx.strokeStyle = 'rgba(255,255,255,.9)'; cx.lineWidth = 2; cx.stroke();
    ['#ff6b6b', '#ffd166', '#06d6a0', '#4cc9f0', '#b388ff'].forEach((c, k) => { cx.fillStyle = c; cx.globalAlpha = .55 + .4 * f; cx.fillRect(-14 + k * 6, 6, 5, 10); });
    cx.globalAlpha = 1;
  }
  cx.restore();
  // level badge
  cx.fillStyle = 'rgba(10,12,40,.8)'; cx.beginPath(); cx.arc(x + 26, y + 18, 11, 0, 7); cx.fill();
  cx.fillStyle = '#fff'; cx.font = '600 12px Lexend, system-ui'; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillText(lv, x + 26, y + 18.5); cx.textBaseline = 'alphabetic';
  // something to buy here: a sparkle
  if (G.canBuy(S, m.id) || [0, 1, 2].some(k => G.canUp(S, m.id, k))) { const t = time * 3; drawGlow('#ffe066', x - 24, y - 30, 10 + Math.sin(t) * 3, .9); }
  // starved: input running dry (needs more of the machine before it)
  // sleepy: a thought bubble showing what it needs more of
  if (S.snowed === m.id) drawSnowMound(x, y);
  else if (m.id !== 'well' && !m.side && f < .5 && S.nightT > 2) {
    const bx = x - 30, by = y - 40 + Math.sin(time * 2) * 2, pulse = 1 + Math.sin(time * 5) * .06;
    cx.fillStyle = 'rgba(255,250,240,.95)';
    cx.beginPath(); cx.arc(x - 16, y - 22, 3, 0, 7); cx.arc(x - 21, y - 28, 4, 0, 7); cx.fill();
    cx.beginPath(); cx.arc(bx, by, 14 * pulse, 0, 7); cx.fill();
    drawIcon(cx, m.inp, bx, by, 18 * pulse);
    cx.fillStyle = 'rgba(255,250,240,.9)'; cx.font = '600 11px Lexend, system-ui'; cx.textAlign = 'center'; cx.fillText('z', bx + 16, by - 12 + Math.sin(time * 3) * 2);
  }
}

// a flurry's snow mound over a buried machine, with a dot for each tap still needed
function drawSnowMound(x, y) {
  const wob = Math.sin(time * 6) * 1.5;
  cx.fillStyle = '#eef3ff'; cx.beginPath();
  cx.ellipse(x, y + 8, 38, 26, 0, Math.PI, 0); cx.ellipse(x - 18, y - 4 + wob, 20, 18, 0, 0, 7); cx.ellipse(x + 16, y - 10 - wob, 22, 20, 0, 0, 7); cx.ellipse(x, y - 24, 18, 15, 0, 0, 7); cx.fill();
  cx.fillStyle = 'rgba(150,170,230,.35)'; cx.beginPath(); cx.ellipse(x + 8, y + 12, 30, 9, 0, 0, 7); cx.fill();
  for (let k = 0; k < G.SNOW_TAPS; k++) { cx.fillStyle = k < S.snowHP ? '#9fd8ff' : 'rgba(255,255,255,.3)'; cx.beginPath(); cx.arc(x - 16 + k * 8, y + 30, 3, 0, 7); cx.fill(); }
  cx.fillStyle = '#fff'; cx.font = '600 13px Lexend, system-ui'; cx.textAlign = 'center'; cx.fillText('tap to dig!', x, y - 46 + Math.sin(time * 4) * 2);
}

function drawBeam(p) {
  // the moon mirror's beam into the prism
  if (S.lv.mirror && S.lv.prism) { const a = SLOT.mirror, b = SLOT.prism; cx.globalAlpha = .18 + .1 * Math.sin(time * 3); cx.strokeStyle = '#dfe9ff'; cx.lineWidth = 5; cx.lineCap = 'round'; cx.beginPath(); cx.moveTo(a.x + 6, a.y - 32); cx.quadraticCurveTo((a.x + b.x) / 2, a.y - 120, b.x - 4, b.y - 30); cx.stroke(); cx.globalAlpha = 1; }
  if (!S.lv.prism) return;
  const f = flow.prism || 0, a = SLOT.prism, sy = lerp(SUN.rest, SUN.up, Math.min(1, p));
  cx.globalAlpha = .15 + f * .35;
  const g = cx.createLinearGradient(a.x, a.y, SUN.x, sy); g.addColorStop(0, '#ffe066'); g.addColorStop(1, 'rgba(255,224,102,0)');
  cx.strokeStyle = g; cx.lineWidth = 8 + Math.sin(time * 6) * 2; cx.lineCap = 'round'; cx.beginPath(); cx.moveTo(a.x, a.y - 20); cx.lineTo(SUN.x + 20, sy + 20); cx.stroke();
  cx.globalAlpha = 1;
}

function drawHelpers() {
  if (S.help.hare && SPR.hare) { const hop = Math.sin(Math.min(1, hareHop) * Math.PI) * 18; standSpr('hare', HARE_AT.x, HARE_AT.y - hop, 40); }
  for (const f of flies) drawGlow('#d6ff7a', f.x, f.y, 7 + Math.sin(time * 8 + f.p) * 2, .9);
  for (const m of moths) { cx.fillStyle = '#e8dcc8'; const w = Math.abs(Math.sin(time * 18 + m.p)) * 6 + 2; cx.beginPath(); cx.ellipse(m.x - 3, m.y, w * .6, 4, -.5, 0, 7); cx.ellipse(m.x + 3, m.y, w * .6, 4, .5, 0, 7); cx.fill(); }
}

let owlPos = {x: TREE.x, y: TREE.y - 76}, owlShown = false;
function drawOwl() {
  if (!owlShown) return;
  // stand on the snow just left of the machine it's helping
  const tgt = S.help.owl ? {x: SLOT[S.owlOn].x - (SPR.owl ? 40 : 2), y: SLOT[S.owlOn].y + (SPR.owl ? 6 : -58)} : {x: TREE.x, y: TREE.y - 76};
  owlPos.x = lerp(owlPos.x, tgt.x, .06); owlPos.y = lerp(owlPos.y, tgt.y, .06);
  const {x, y} = owlPos, flying = Math.hypot(tgt.x - x, tgt.y - y) > 4, blink = (time % 4) < .12;
  if (SPR.owl) {
    cx.save(); cx.translate(x, y + (flying ? Math.sin(time * 14) * 3 : 0)); cx.rotate(flying ? Math.sin(time * 7) * .12 : Math.sin(time * .9) * .03);
    if (S.help.owl) drawGlow('#ffffff', 0, 0, 34, .3);
    if (flying) { const w = Math.sin(time * 20) * 12; cx.fillStyle = '#eef2fc'; cx.beginPath(); cx.ellipse(-20, -2 + w * .3, 13, 6, -.4 + w * .03, 0, 7); cx.ellipse(20, -2 + w * .3, 13, 6, .4 - w * .03, 0, 7); cx.fill(); }
    standSpr('owl', 0, 20, 44); cx.restore(); return;
  }
  cx.save(); cx.translate(x, y);
  if (S.help.owl) drawGlow('#ffffff', 0, 0, 30, .25);
  if (flying) { const w = Math.sin(time * 20) * 14; cx.fillStyle = '#e9eefc'; cx.beginPath(); cx.ellipse(-16, -4 + w * .3, 14, 6, -.4 + w * .03, 0, 7); cx.ellipse(16, -4 + w * .3, 14, 6, .4 - w * .03, 0, 7); cx.fill(); }
  cx.fillStyle = '#f4f7ff'; cx.beginPath(); cx.ellipse(0, 0, 15, 18, 0, 0, 7); cx.fill();
  cx.fillStyle = '#c9d3f0'; for (let k = 0; k < 3; k++) { cx.beginPath(); cx.arc(-5 + k * 5, 6 + (k % 2) * 4, 1.6, 0, 7); cx.fill(); }
  cx.beginPath(); cx.moveTo(-13, -12); cx.lineTo(-9, -22); cx.lineTo(-5, -14); cx.moveTo(13, -12); cx.lineTo(9, -22); cx.lineTo(5, -14); cx.fillStyle = '#f4f7ff'; cx.fill();
  for (const ex of [-6, 6]) { cx.fillStyle = '#ffd34d'; cx.beginPath(); cx.arc(ex, -6, 5, 0, 7); cx.fill(); cx.fillStyle = '#222'; if (blink) cx.fillRect(ex - 4, -6.5, 8, 1.5); else { cx.beginPath(); cx.arc(ex, -6, 2.4, 0, 7); cx.fill(); } }
  cx.fillStyle = '#e09a3a'; cx.beginPath(); cx.moveTo(-2.5, -2); cx.lineTo(2.5, -2); cx.lineTo(0, 3); cx.fill();
  cx.restore();
}

function drawHand(x, y) {
  const t = (time * 1.6) % 1, press = t < .3 ? t / .3 : t < .5 ? 1 - (t - .3) / .2 : 0;
  cx.save(); cx.translate(x + 6, y + 6 - press * 8); cx.rotate(-.35);
  cx.font = '34px system-ui, "Apple Color Emoji", "Segoe UI Emoji"'; cx.textAlign = 'center'; cx.fillText('👆', 0, 0);
  cx.restore();
  if (press > .8) { cx.strokeStyle = 'rgba(255,255,255,.6)'; cx.lineWidth = 2; cx.beginPath(); cx.arc(x - 18, y - 22, 14 + (1 - press) * 30, 0, 7); cx.stroke(); }
}

// ---------- update ----------
let paused = false, lastT = performance.now(), uiT = 0, handSlot = null;
function update(dt) {
  time += dt;
  camY = lerp(camY, camTo, Math.min(1, dt * 8));
  shardPop = Math.max(0, shardPop - dt * 5);
  for (const k in bumps) bumps[k] = Math.max(0, bumps[k] - dt * 4);
  if (sunWake > 0) sunWake -= dt;
  if (dawnAnim) { dawnAnim.t += dt; }
  else if (ready) {
    // the factory: small steps so the chain flows smoothly
    let left = dt; while (left > 0) { const h = Math.min(.1, left); left -= h; const m = G.step(S, h, 1, flow); for (const k of ['S', 'G', 'E', 'B']) madeAcc[k] += m[k]; if (m.gift) hareGift(m.gift); }
    events(dt);
    if (G.isDawn(S)) startDawn();
  }
  // flow dots: each hop shows what moves along it
  spawnDots(dt);
  for (const d of dots) d.t += dt * d.v;
  dots = dots.filter(d => d.t < 1);
  for (const f of floats) { f.y -= dt * 40; f.life -= dt; }
  floats = floats.filter(f => f.life > 0);
  for (const s of sparks) { s.x += s.vx * dt; s.y += s.vy * dt; s.vy += 40 * dt; s.life -= dt; }
  sparks = sparks.filter(s => s.life > 0);
  for (const f of snow) { f.y += f.v * dt; if (f.y > 1.02) { f.y = -.02; f.x = Math.random(); } }
  // fireflies orbit the shard and tap it
  while (flies.length < S.help.ff) flies.push({a: Math.random() * 6, r: 30 + Math.random() * 30, p: Math.random() * 6, x: SHARD.x, y: SHARD.y});
  flies.length = Math.min(flies.length, S.help.ff);
  for (const f of flies) { f.a += dt * (1 + f.p * .1); const tx = SHARD.x + Math.cos(f.a) * f.r, ty = SHARD.y - 10 + Math.sin(f.a * 1.3) * f.r * .6; f.x = lerp(f.x, tx, .1); f.y = lerp(f.y, ty, .1); }
  if (S.help.ff && Math.random() < G.fireflyRate(S) * dt * .5) { shardPop = Math.max(shardPop, .4); }
  // moths ride the path
  while (moths.length < S.help.moth) moths.push({hop: Math.floor(Math.random() * 4), t: Math.random(), p: Math.random() * 6, x: 0, y: 0});
  moths.length = Math.min(moths.length, S.help.moth);
  for (const m of moths) { m.t += dt * .25; if (m.t > 1) { m.t = 0; m.hop = (m.hop + 1) % 4; if (!S.lv[G.MACHINES[m.hop].id]) m.hop = 0; } const pt = hopAt(m.hop, m.t); m.x = pt.x + Math.sin(time * 3 + m.p) * 8; m.y = pt.y - 18 + Math.cos(time * 4 + m.p) * 6; }
  if (hareHop > 0) hareHop = Math.max(0, hareHop - dt * 1.6);
  if (confetti > 0) confetti -= dt * .15;
  if (shoot) { shoot.x += shoot.vx * dt; shoot.y += shoot.vy * dt; shoot.life -= dt; if (shoot.life <= 0 || shoot.x < -60 || shoot.x > W + 60) shoot = null; }
  for (const f of snowMore) { f.y += f.v * dt; if (f.y > 1.02) { f.y = -.02; f.x = Math.random(); } }
  uiT -= dt; if (uiT <= 0) { uiT = .12; ui(); }
  story(dt);
}

// ---------- events: only while you're watching ----------
const busy = () => dawnAnim || !popEl.classList.contains('hidden');
function events(dt) {
  if (busy()) return;
  if (G.has(S, 'shoot') && !shoot && (shootT -= dt) <= 0) {
    shootT = 22 + Math.random() * 26;
    const left = Math.random() < .5, sy = OY * .3 + (60 + Math.random() * 140) * K;
    shoot = {x: left ? -20 : W + 20, y: sy, vx: (left ? 1 : -1) * (170 + Math.random() * 60) * Math.max(.8, K), vy: (40 + Math.random() * 40) * K, life: 4.5};
    SND.play('whoosh');
    if (!S.caughtStar) tell('shoot', 'A shooting star! Tap it quick!', 3);
  }
  if (G.has(S, 'aurora') && S.auroraT <= 0 && (auroraT -= dt) <= 0) {
    auroraT = 140 + Math.random() * 80; S.auroraT = 30;
    SND.play('aurora'); say('Ooh, an aurora! Everything runs twice as fast for a bit!', 4); track('aurora_started', {night: S.night});
  }
  if (G.has(S, 'flurry') && !S.snowed && (flurryT -= dt) <= 0) {
    flurryT = 100 + Math.random() * 70;
    const can = ['lens', 'forge', 'prism', 'mirror'].filter(id => S.lv[id]);
    if (can.length) { const id = can[Math.floor(Math.random() * can.length)]; G.bury(S, id); SND.play('dig'); say(`A snow flurry buried the ${G.M[id].name}! Tap it to dig it out.`, 4); track('flurry', {night: S.night, machine: id}); }
  }
}
function hareGift(g) {
  hareHop = 1; SND.play('help');
  const parts = G.RES.filter(k => g[k] >= .1);
  parts.forEach((k, i) => floats.push({x: HARE_AT.x + 10 + i * 4, y: HARE_AT.y - 50 - i * 16, txt: '+' + G.fmt(g[k]), c: COL[k], life: 1.3}));
}
// screen point → was it the shooting star?
function catchStar(sx, sy) {
  if (!shoot) return false;
  // generous for small fingers: anywhere near the head or the first part of the tail counts
  const n = Math.hypot(shoot.vx, shoot.vy), tx = -shoot.vx / n * 80, ty = -shoot.vy / n * 80;
  const t = Math.max(0, Math.min(1, ((sx - shoot.x) * tx + (sy - shoot.y) * ty) / (tx * tx + ty * ty)));
  if (Math.hypot(sx - (shoot.x + tx * t), sy - (shoot.y + ty * t)) > 56) return false;
  const g = G.starGift(S); G.gift(S, g); S.caughtStar = (S.caughtStar || 0) + 1;
  const [x, y] = toStage(sx, sy);
  burst(x, y, '#ffe9a0', 22); floats.push({x, y: y - 20, txt: '+' + G.fmt(g.S), c: '#fff6c2', life: 1.4});
  shoot = null; SND.play('star'); buzz(HapticFeedbackStyle.Success);
  track('shooting_star_caught', {night: S.night, total: S.caughtStar}); saveSoon();
  return true;
}

function spawnDots(dt) {
  // hop i carries: 0 starlight from the shard (taps), 1 starlight well→lens, 2 glow lens→forge, 3 ember forge→prism
  const carry = [null, 'S', 'G', 'E'];
  for (let i = 1; i < 4; i++) {
    const next = G.MACHINES[i].id, c = carry[i];
    if (!S.lv[next] || !S.lv[G.MACHINES[i - 1].id]) continue;
    const f = flow[next] || 0; if (f <= 0) continue;
    if (Math.random() < dt * (1.5 + f * 4) && dots.length < 140) dots.push({hop: i, t: 0, v: .5 + Math.random() * .2, c, s: .8 + Math.random() * .4});
  }
  if (S.lv.well && Math.random() < dt * 3) { const a = Math.random() * 6; sparks.push({x: SLOT.well.x + Math.cos(a) * 10, y: SLOT.well.y - 14, vx: Math.cos(a) * 12, vy: -50 - Math.random() * 30, c: '#9fd8ff', r: 8, life: .8, max: .8}); }
  if (madeAcc.B > .5 && S.lv.prism) { madeAcc.B = 0; SND.play('beam'); const pt = SLOT.prism; for (let k = 0; k < 3; k++) sparks.push({x: pt.x, y: pt.y - 20, vx: (SUN.x - pt.x) * .9 + (Math.random() - .5) * 30, vy: -120 - Math.random() * 40, c: '#ffe066', r: 10, life: 1, max: 1}); }
}

// ---------- the owl's story: short lines, one at a time ----------
const sayEl = document.getElementById('say');
let sayT = 0, sayQueue = [], storyT = 0;
const sayTxt = document.getElementById('sayTxt');
const OWL_IMG = '<img src="./sprites/owl.webp" alt="">';
document.querySelector('#say .av').innerHTML = OWL_IMG; document.querySelector('#helpBtn span').innerHTML = OWL_IMG;
// the owl's bubble sits just under the HUD, whatever is showing in it
const placeSay = () => { sayEl.style.top = Math.round(document.getElementById('top').getBoundingClientRect().bottom + 12) + 'px'; };
function say(txt, secs = 5) { if (sayTxt.textContent === txt && !sayEl.classList.contains('hidden')) return; sayTxt.textContent = txt; placeSay(); sayEl.classList.remove('hidden'); sayEl.style.animation = 'none'; void sayEl.offsetWidth; sayEl.style.animation = ''; sayT = secs; SND.play('owl'); }
const told = new Set();
function tell(key, txt, secs) { if (told.has(key)) return; told.add(key); say(txt, secs); }
function story(dt) {
  if (sayT > 0) { sayT -= dt; if (sayT <= 0) sayEl.classList.add('hidden'); }
  if (!ready || dawnAnim || !popEl.classList.contains('hidden')) return;
  storyT += dt;
  if (S.night === 1 && !S.seenOwl && S.taps > 0 && (storyT > 30 || S.lv.well && S.res.S >= 40)) {
    S.seenOwl = true; owlShown = true; ftue(3); say("Hoo! The sun overslept! Fill the dawn with sunbeams to wake it up.", 6); return;
  }
  if (S.seenOwl) owlShown = true;
  if (sayT > 0) return;
  if (!S.lv.well && S.taps > 0 && S.res.S < G.costOf(S, 'well')) tell('tapmore', 'Keep tapping the star shard!', 3);
  if (S.lv.well && !S.lv.lens && S.seenOwl && S.res.S >= G.costOf(S, 'lens') * .7) tell('lens', 'Tap the glowing spot by the path to build a Glow Lens.');
  if (S.lv.lens && !S.lv.forge && S.res.G >= G.costOf(S, 'forge') * .6) tell('forge', 'The lens makes glow! Spend glow on an Ember Forge, up the path.');
  if (S.lv.forge && !S.lv.prism && S.res.E >= G.costOf(S, 'prism') * .6) tell('prism', 'Embers! A Sun Prism turns them into sunbeams for the dawn.');
  if (S.lv.prism && storyT > 4) tell('beams', 'Sunbeams! See the sky? Build more of everything to wake the sun faster.', 6);
  if (S.lv.lens && (flow.lens || 0) < .5 && S.nightT > 20) tell('starved', 'A sleepy machine shows a bubble of what it needs. Build more of the machine that makes it!', 6);
  if (G.helpOpen(S, 'ff') && G.canHelp(S, 'ff') && S.lv.lens) tell('help', 'Psst! Tap me, up in the corner, to hire helpers.', 5);
  if (S.dawn / G.target(S) > .5) tell('half', 'Halfway there! The sun is stirring…', 4);
  if (S.feathers && G.PERKS.some(pk => G.canPerk(S, pk.id)) && S.nightT > 8) tell('perks', 'Tap your Rooster Feathers, up by the dawn dial, to buy a perk.', 5);
  if (G.unlocked(S, 'mirror') && !S.lv.mirror && G.canBuy(S, 'mirror')) tell('mirror', 'You can build a Moon Mirror! Tap the glowing spot by the big tree.', 5);
  if (S.night === G.LONGEST) tell('longest', 'This is it: The Longest Night. The sun is extra sleepy. Hoo!', 6);
}

// ---------- UI ----------
const $ = id => document.getElementById(id);
const chips = {S: $('chipS'), G: $('chipG'), E: $('chipE')};
const ctaEl = $('cta'), sheetEl = $('sheet'), popEl = $('pop');
let sel = null, lastRates = {S: 0, G: 0, E: 0}, rateT = 0, prevRes = {S: 0, G: 0, E: 0};
function ui() {
  rateT += .12;
  if (rateT >= 1) { for (const k of G.RES) { lastRates[k] = (S.res[k] - prevRes[k]) / rateT; prevRes[k] = S.res[k]; } rateT = 0; }
  for (const k of G.RES) {
    const show = k === 'S' ? S.taps > 0 || S.lv.well > 0 : k === 'G' ? S.lv.lens > 0 : S.lv.forge > 0;
    chips[k].classList.toggle('hidden', !show);
    $('v' + k).textContent = G.fmt(S.res[k]);
    const r = lastRates[k]; $('r' + k).textContent = r > .05 ? `+${G.fmt(r)}/s` : '';
  }
  $('chipF').classList.toggle('hidden', !S.feathers); $('vF').textContent = G.featherLeft(S);
  $('chipF').classList.toggle('can', G.PERKS.some(pk => G.canPerk(S, pk.id)));
  $('dawnWrap').classList.toggle('hidden', !S.seenOwl);
  const p = Math.min(1, S.dawn / G.target(S));
  const arc = `${(p * RING).toFixed(1)} ${RING}`; $('dawnArc').setAttribute('stroke-dasharray', arc); $('dawnArc2').setAttribute('stroke-dasharray', arc);
  $('dawnPct').textContent = Math.floor(p * 100) + '%'; $('dawnWrap').setAttribute('aria-valuenow', Math.floor(p * 100));
  $('nightName').textContent = G.nightName(S.night);
  const helpOn = G.helpOpen(S, 'ff') && S.seenOwl;
  $('helpBtn').classList.toggle('hidden', !helpOn);
  $('helpPip').classList.toggle('hidden', !G.HELPERS.some(h => G.canHelp(S, h.id)));
  // the first-build button, and the hand pointing at the next empty slot
  const firstWell = !S.lv.well && S.res.S >= G.costOf(S, 'well');
  ctaEl.classList.toggle('hidden', !firstWell || !!sel || dawnAnim !== null);
  if (firstWell) ctaEl.textContent = `Build a Star Well · ${G.costOf(S, 'well')} ✦`;
  handSlot = null;
  if (!sel && !dawnAnim) for (const id of ['lens', 'forge', 'prism']) if (!S.lv[id] && G.canBuy(S, id) && S.night === 1) { handSlot = id; break; }
  if (sel) renderSheet();
  if (!sayEl.classList.contains('hidden')) placeSay();
}

const resDot = r => svg(r, 18);
const RING = 2 * Math.PI * 45;
document.querySelectorAll('#top .dot').forEach(el => { el.outerHTML = svg(el.classList[1].toUpperCase(), 20); });
let sheetSig = '';
const ORB = {F: ['#ffd1c9', '#ff6f61', '#9a2a3a'], S: ['#ffffff', '#9fd8ff', '#2f4fa8'], G: ['#ffffff', '#c7a6ff', '#5a2fa8'], E: ['#ffe2bd', '#ff8c3a', '#a8401a'], B: ['#fff6c2', '#ffd84d', '#b8781a'], H: ['#ffffff', '#b9c8ff', '#3b3f9a']};
const HELP_ICON = {ff: '✨', owl: '🦉', moth: '🦋', hare: '<img src="./sprites/hare.webp" alt="">'};
const plural = n => n.endsWith('s') ? n + 'es' : n + 's';
const lower = k => k === 'B' ? 'sunbeams' : G.RES_NAME[k].toLowerCase();
function renderSheet() {
  let html = '', title = '', blurb = '', orb = '', orbK = 'H', lvl = '';
  if (sel === 'help') {
    title = 'Helpers'; blurb = 'Friends who work the night shift.'; orb = OWL_IMG;
    html = '<div class="ups">' + G.HELPERS.map(h => {
      const open = G.helpOpen(S, h.id), lv = S.help[h.id], max = lv >= h.max, can = G.canHelp(S, h.id), cost = G.helpCost(S, h.id);
      return `<button class="up ${can ? 'ok' : ''} ${max ? 'done' : ''} ${open ? '' : 'locked'}" data-help="${h.id}" ${can ? '' : 'aria-disabled="true"'}>
        <span class="n">${HELP_ICON[h.id]}</span><span><b>${h.name}${lv ? ` · ${lv}/${h.max}` : ''}</b><small>${open ? h.blurb : S.night < (h.night || 1) ? `Arrives on night ${h.night}` : `Build a ${G.M[h.need].name} first`}</small></span>
        <span class="cost">${max ? 'max' : open ? `${svg(h.res, 16)} ${G.fmt(cost)}` : '🔒'}</span></button>`;
    }).join('') + '</div>';
  } else if (sel === 'perks') {
    title = 'Rooster Feathers'; orb = svg('F', 30); orbK = 'F';
    blurb = `${G.featherLeft(S)} to spend. All ${S.feathers} you've earned make everything ${Math.round(G.featherMul(S.feathers) * 100 - 100)}% faster.`;
    html = '<div class="ups">' + G.PERKS.map(pk => {
      const lv = G.perk(S, pk.id), open = G.perkOpen(S, pk.id), max = lv >= pk.costs.length, can = G.canPerk(S, pk.id);
      const lvl = pk.costs.length > 5 ? (lv ? `${lv}` : '·') : `${lv}/${pk.costs.length}`;
      return `<button class="up ${can ? 'ok' : ''} ${max ? 'done' : ''} ${open ? '' : 'locked'}" data-perk="${pk.id}" ${can ? '' : 'aria-disabled="true"'}>
        <span class="n">${lvl}</span><span><b>${pk.name}</b><small>${open ? pk.blurb(lv) : `Opens on night ${pk.night}`}</small></span>
        <span class="cost">${max ? 'max' : open ? `${svg('F', 16)} ${pk.costs[lv]}` : '🔒'}</span></button>`;
    }).join('') + '</div>';
  } else if (G.M[sel].side) {
    const m = G.M[sel], lv = S.lv[sel], cost = G.costOf(S, sel), can = G.canBuy(S, sel), cr = m.cost.res;
    title = m.name; blurb = m.blurb; orbK = 'B'; orb = svg('B', 30); lvl = lv ? `level<b>${lv}</b>` : 'new';
    if (lv) html += `<div class="flow">${svg('B', 20)}<span>each sunbeam counts <b>×${G.mirrorMul(S).toFixed(2)}</b> toward the dawn</span></div>`;
    html += `<button class="buy" id="buyBtn" ${can ? '' : 'disabled'}><span>${lv ? 'Add one' : 'Build'}<small>more moonlight in every sunbeam</small></span><span class="cost">${svg(cr, 18)} ${G.fmt(cost)}</span></button>`;
    if (lv) html += '<div class="ups">' + m.ups.map((u, k) => {
      const done = S.up[sel][k], open = k === 0 || S.up[sel][k - 1], ok = G.canUp(S, sel, k);
      return `<button class="up ${ok ? 'ok' : ''} ${done ? 'done' : ''} ${open ? '' : 'locked'}" data-up="${k}" ${ok ? '' : 'aria-disabled="true"'}><span class="n">${done ? '✓' : k + 1}</span><span><b>${u.name}</b><small>${u.blurb}</small></span><span class="cost">${done ? '' : open ? `${svg(cr, 16)} ${G.fmt(G.upCost(sel, k))}` : '🔒'}</span></button>`;
    }).join('') + '</div>';
    if (lv && S.help.owl && S.owlOn !== sel) html += `<button class="ghost" id="owlHere">🦉 Ask the owl to stand here</button>`;
  } else {
    const m = G.M[sel], lv = S.lv[sel], cost = G.costOf(S, sel), can = G.canBuy(S, sel), cr = m.cost.res;
    title = m.name; blurb = m.blurb; orbK = m.out; orb = svg(m.out, 30); lvl = lv ? `level<b>${lv}</b>` : 'new';
    if (lv) {
      const rate = G.capRate(S, sel), f = sel === 'well' ? 1 : flow[sel] || 0, sleepy = sel !== 'well' && f < .5;
      if (m.inp) html += `<div class="flow" style="--fa:${COL[m.inp]};--fb:${COL[m.out]}">${svg(m.inp, 20)}<b>${G.ratioOf(S, sel)}</b><span class="arrow ${sleepy ? 'idle' : ''}"><i></i><i></i></span>${svg(m.out, 20)}<b>1</b><span class="rate">up to ${G.fmt(rate)}/s</span></div>`;
      else html += `<div class="flow">${svg('S', 20)}<span>up to <b>${G.fmt(rate)}</b> starlight/s</span></div>`;
      if (sleepy) html += `<div class="note warn"><span>💤</span><span>Sleepy: needs more ${svg(m.inp, 16)} ${lower(m.inp)}. Build more ${plural(G.MACHINES[m.i - 1].name)}.</span></div>`;
      if (S.help.owl && S.owlOn === sel) html += `<div class="note"><span>🦉</span><span>The owl is helping here: ×${G.owlMul(S, sel)}</span></div>`;
    }
    html += `<button class="buy" id="buyBtn" ${can ? '' : 'disabled'}><span>${lv ? 'Add one' : 'Build'}<small>${lv ? '+' + G.fmt(G.capRate(S, sel) / lv) + ' ' + lower(m.out) + '/s' : m.blurb}</small></span><span class="cost">${svg(cr, 18)} ${G.fmt(cost)}</span></button>`;
    if (lv) html += '<div class="ups">' + m.ups.map((u, k) => {
      const done = S.up[sel][k], open = k === 0 || S.up[sel][k - 1], ok = G.canUp(S, sel, k);
      return `<button class="up ${ok ? 'ok' : ''} ${done ? 'done' : ''} ${open ? '' : 'locked'}" data-up="${k}" ${ok ? '' : 'aria-disabled="true"'}><span class="n">${done ? '✓' : k + 1}</span><span><b>${u.name}</b><small>${u.blurb}</small></span><span class="cost">${done ? '' : open ? `${svg(cr, 16)} ${G.fmt(G.upCost(sel, k))}` : '🔒'}</span></button>`;
    }).join('') + '</div>';
    if (lv && S.help.owl && S.owlOn !== sel) html += `<button class="ghost" id="owlHere">🦉 Ask the owl to sit here</button>`;
  }
  const sig = title + lvl + html;
  if (sig === sheetSig) return; sheetSig = sig;
  $('shTitle').textContent = title; $('shBlurb').textContent = blurb; $('shBody').innerHTML = html; $('shLv').innerHTML = lvl;
  const o = $('shOrb'), c = ORB[orbK]; o.innerHTML = orb; o.style.setProperty('--o1', c[0]); o.style.setProperty('--o2', c[1]); o.style.setProperty('--o3', c[2]);
  requestAnimationFrame(aim);
}
function openSheet(id) { sel = id; sheetSig = ''; sheetEl.classList.remove('hidden'); renderSheet(); ui(); aim(); }
function closeSheet() { sel = null; sheetEl.classList.add('hidden'); camTo = 0; ui(); }
// lift the scene so the open machine sits just above the sheet (the sky has room to spare)
function aim() {
  if (!sel || !SLOT[sel]) { camTo = 0; return; }
  const top = H - sheetEl.offsetHeight, y = OY + SLOT[sel].y * K;
  camTo = Math.max(0, Math.min(y - (top - 70), OY + (HORIZON - 120) * K));
}
$('shClose').onclick = closeSheet;
$('shBody').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'buyBtn') doBuy(sel);
  else if (b.dataset.up) doUp(sel, +b.dataset.up);
  else if (b.dataset.help) doHire(b.dataset.help);
  else if (b.dataset.perk) doPerk(b.dataset.perk);
  else if (b.id === 'owlHere') { S.owlOn = sel; SND.play('owl'); saveSoon(); sheetSig = ''; renderSheet(); }
});
$('chipF').onclick = () => { SND.unlock(); sel === 'perks' ? closeSheet() : openSheet('perks'); };
$('helpBtn').onclick = () => { SND.unlock(); sel === 'help' ? closeSheet() : openSheet('help'); };
ctaEl.onclick = () => { SND.unlock(); doBuy('well'); };

function burst(x, y, c, n = 14) { for (let k = 0; k < n; k++) { const a = Math.random() * 6.28, v = 60 + Math.random() * 90; sparks.push({x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40, c, r: 12, life: .7, max: .7}); } }
function doBuy(id) {
  const first = !S.lv[id];
  if (!G.buy(S, id)) { SND.play('no'); return; }
  bumps[id] = 1; SND.play('build'); buzz(HapticFeedbackStyle.Medium);
  burst(SLOT[id].x, SLOT[id].y, COL[G.M[id].out] || '#ffe066');
  track('machine_built', {machine: id, level: S.lv[id], night: S.night, night_seconds: Math.round(S.nightT)});
  const fstep = {well: 2, lens: 4, forge: 5, prism: 6}[id];
  if (first && id === 'mirror') say('The Moon Mirror bounces moonlight into your prism. Every sunbeam counts for more!', 5);
  if (first) { if (fstep) ftue(fstep); if (id === 'well') { storyT = Math.max(storyT, 12); setTimeout(() => sel || say('It pumps starlight all by itself! Tap it to add more.', 4), 900); } }
  if (first && id !== 'well' && !sel) openSheet(id);
  saveSoon(); sheetSig = ''; ui();
}
function doUp(id, k) {
  if (!G.upgrade(S, id, k)) { SND.play('no'); return; }
  bumps[id] = 1; SND.play('up'); buzz(HapticFeedbackStyle.Medium); burst(SLOT[id].x, SLOT[id].y - 10, '#ffffff', 10);
  track('upgrade_bought', {machine: id, upgrade: G.M[id].ups[k].name, night: S.night});
  saveSoon(); sheetSig = ''; ui();
}
function doPerk(id) {
  if (!G.buyPerk(S, id)) { SND.play('no'); return; }
  SND.play('up'); buzz(HapticFeedbackStyle.Medium);
  track('perk_bought', {perk: id, level: G.perk(S, id), night: S.night});
  saveSoon(); sheetSig = ''; ui();
}
function doHire(id) {
  if (!G.hire(S, id)) { SND.play('no'); return; }
  SND.play('help'); buzz(HapticFeedbackStyle.Light);
  if (id === 'hare' && S.help.hare === 1) say('The Snow Hare will hop in with bundles of goodies. Look by the star shard!', 5);
  if (id === 'owl' && S.help.owl === 1) { let best = 'well'; for (const m of ['lens', 'forge', 'prism']) if (S.lv[m]) best = m; S.owlOn = best; say(`I'll sit on the ${G.M[best].name}. Open a machine to move me.`, 5); }
  track('helper_hired', {helper: id, level: S.help[id], night: S.night});
  saveSoon(); sheetSig = ''; ui();
}

// taps on the scene: the shard, or a machine
cv.addEventListener('pointerdown', e => {
  SND.unlock();
  if (paused && !document.hidden) unpause();
  if (!ready || dawnAnim) return;
  if (catchStar(e.clientX, e.clientY)) return;
  const [x, y] = toStage(e.clientX, e.clientY);
  if (S.snowed && Math.hypot(x - SLOT[S.snowed].x, y - SLOT[S.snowed].y) < 52) {
    const id = S.snowed, p = SLOT[id]; SND.play('dig'); buzz(HapticFeedbackStyle.Light);
    for (let k = 0; k < 8; k++) { const a = -Math.PI / 2 + (Math.random() - .5) * 2.4, v = 80 + Math.random() * 80; sparks.push({x: p.x, y: p.y - 10, vx: Math.cos(a) * v, vy: Math.sin(a) * v, c: '#ffffff', r: 10, life: .6, max: .6}); }
    if (G.dig(S)) { bumps[id] = 1; SND.play('build'); floats.push({x: p.x, y: p.y - 50, txt: 'Dug out!', c: '#ffffff', life: 1.2}); track('flurry_dug', {night: S.night, machine: id}); saveSoon(); }
    return;
  }
  if (Math.hypot(x - SHARD.x, y - SHARD.y) < 48) {
    const v = G.tap(S); shardPop = 1; SND.play('tap'); buzz(HapticFeedbackStyle.Light);
    floats.push({x: SHARD.x + (Math.random() - .5) * 30, y: SHARD.y - 46, txt: '+' + G.fmt(v), c: '#cfeeff', life: .9});
    for (let k = 0; k < 4; k++) { const a = -Math.PI / 2 + (Math.random() - .5) * 2; sparks.push({x: SHARD.x, y: SHARD.y - 10, vx: Math.cos(a) * 90, vy: Math.sin(a) * 90, c: '#9fd8ff', r: 9, life: .5, max: .5}); }
    if (S.taps === 1) { ftue(1); funnel(3, 'first_tap', 'boot', 0); }
    if (S.taps % 25 === 0) saveSoon();
    return;
  }
  for (const m of G.MACHINES) {
    const p = SLOT[m.id];
    if (G.unlocked(S, m.id) && (S.taps || S.lv[m.id]) && Math.hypot(x - p.x, y - p.y) < 40) {
      SND.play('tap');
      if (!S.lv[m.id] && G.canBuy(S, m.id)) { doBuy(m.id); return; }
      sel === m.id ? closeSheet() : openSheet(m.id); return;
    }
  }
  if (sel) closeSheet();
});

// ---------- dawn & prestige ----------
function startDawn() {
  if (dawnAnim) return;
  closeSheet(); sayEl.classList.add('hidden'); shoot = null; S.snowed = null;
  dawnAnim = {t: 0, from: Math.min(1, S.dawn / G.target(S))};
  SND.play('dawn'); buzz(HapticFeedbackStyle.Success); sunWake = 99;
  const longest = S.night === G.LONGEST, f = G.feathersFor(S.night, S), mins = Math.round(S.nightT / 6) / 10, keep = G.KEEPSAKES[S.dawns];
  if (longest) confetti = 1.6;
  ftue(7);
  track('dawn_reached', {night: S.night, minutes: mins, feathers: f, taps: S.taps});
  setTimeout(() => {
    const keepHtml = keep && !longest ? `<div class="keep"><img src="./sprites/${keep[0]}.webp" alt=""><p><b>${keep[1]}</b> came to stay on your hill.</p></div>` : '';
    const crown = longest ? `<div class="keep"><img src="./sprites/crown.webp" alt=""><p>The sun will wear its <b>crown</b> every morning from now on.</p></div>` : '';
    pop(longest ? 'The Longest Night is over!' : 'Good morning!',
      `<p>${longest ? 'You woke the sun after the longest night of all. Hoo-ray!' : 'The sun is awake! 🐓 Cock-a-doodle-doo!'}</p>${crown}${keepHtml}
       <div class="gain"><span>${resDot('F')} +${f} Rooster Feathers</span></div>
       <p>${longest ? 'The nights go on forever now, and a new perk opens for them.' : 'Spend feathers on perks. The next night is longer…'}</p>`,
      'Into the next night ✦', () => {
        const r = G.sunrise(S); S = r.next; dawnAnim = null; sunWake = 0; storyT = 0; flow = {}; dots = []; told.clear(); confetti = 0;
        prevRes = {...S.res}; bake(); persist(); ui();
        newTonight();
        if (G.PERKS.some(pk => G.canPerk(S, pk.id))) queuePop(() => { openSheet('perks'); say('Spend your Rooster Feathers on a perk!', 4); });
        else say(`${G.nightName(S.night)}. Your feathers glow: everything is faster now!`, 4);
      });
  }, 3200);
}
// a card for whatever's new since you last looked (one night's worth, or a catch-up for older saves)
function newTonight() {
  if ((S.seenNew || 1) >= S.night) return;
  const items = [];
  for (let n = (S.seenNew || 1) + 1; n <= S.night; n++) for (const it of G.NEW_AT[n] || []) items.push(it);
  const one = S.night - (S.seenNew || 1) === 1;
  S.seenNew = S.night; saveSoon();
  if (!items.length) return;
  pop(one ? 'New tonight!' : 'New in Dawn Factory!', '<ul class="news">' + items.map(([, name, txt]) => `<li><b>${name}</b><span>${txt}</span></li>`).join('') + '</ul>', 'Let\'s go ✦', () => {});
}
// pops wait their turn
const popQueue = [];
function queuePop(fn) { if (popEl.classList.contains('hidden')) fn(); else popQueue.push(fn); }

let popCb = null;
function pop(title, body, btn, cb) { if (!popEl.classList.contains('hidden')) { popQueue.push(() => pop(title, body, btn, cb)); return; } $('popTitle').textContent = title; $('popBody').innerHTML = body; $('popBtn').textContent = btn; popEl.classList.remove('hidden'); popCb = cb; }
$('popBtn').onclick = () => { SND.unlock(); popEl.classList.add('hidden'); const cb = popCb; popCb = null; if (cb) cb(); if (popEl.classList.contains('hidden') && popQueue.length) popQueue.shift()(); };

// ---------- sound toggle ----------
function renderSnd() { $('sndIco').textContent = S.mute ? '🔇' : '🔊'; $('snd').setAttribute('aria-pressed', String(S.mute)); $('snd').setAttribute('aria-label', S.mute ? 'Sound off. Turn sound on' : 'Sound on. Turn sound off'); }
$('snd').onclick = () => { SND.unlock(); S.mute = !S.mute; renderSnd(); saveSoon(); };

// ---------- lifecycles ----------
function unpause() { paused = false; lastT = performance.now(); syncTime(); }
try {
  RundotGameAPI.lifecycles.onPause(() => { paused = true; if (ready && started()) persist(); });
  RundotGameAPI.lifecycles.onResume(() => { unpause(); });
} catch (e) {}
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (ready && started()) persist(); } else lastT = performance.now(); });
addEventListener('pagehide', () => { if (ready && started()) persist(); });

// ---------- loop ----------
let frames = 0;
function frame(t) {
  requestAnimationFrame(frame);
  const dt = Math.min(.25, Math.max(0, (t - lastT) / 1000)); lastT = t;
  if (paused) return;
  update(dt); draw();
  if (++frames === 2) funnel(2, 'load_finished', 'boot', 0);
}

// ---------- boot: draw at once (the shard is tappable within a second), load the save alongside ----------
resize();
requestAnimationFrame(frame);
(async () => {
  const timeout = new Promise(r => setTimeout(() => r('timeout'), 2500));
  const [d] = await Promise.race([Promise.all([loadSave(), syncTime()]), timeout.then(() => [null])]);
  if (d) {
    // anything tapped while the save loaded is kept
    const early = S.res.S, earlyTaps = S.taps;
    S = Object.assign(G.fresh(), d); S.res = {...G.fresh().res, ...d.res}; S.res.S += early; S.taps += earlyTaps;
    S.lv = {...G.fresh().lv, ...d.lv}; S.help = {...G.fresh().help, ...d.help}; S.up = {...G.fresh().up, ...d.up}; S.perks = {...(d.perks || {})};
    S.auroraT = 0; S.snowed = null; bake();
    if (S.seenOwl) owlShown = true;
    prevRes = {...S.res};
    const away = d.t ? (now() - d.t) / 1000 : 0;
    const got = started() ? G.offline(S, away) : null;
    if (got) {
      const mins = Math.round(got.secs / 60);
      track('offline_return', {minutes: mins, night: S.night});
      const parts = [['S', got.S], ['G', got.G], ['E', got.E]].filter(([, v]) => v >= 1).map(([k, v]) => `<span>${resDot(k)} +${G.fmt(v)}</span>`).join('');
      const pct = Math.floor(got.dawn / G.target(S) * 100);
      pop('Welcome back!', `<p>While you were away, your factory kept working (at half speed).</p><div class="gain">${parts || '<span>A little starlight</span>'}</div>${pct >= 1 ? `<p>The dawn crept up <b>${pct}%</b>.</p>` : ''}`, 'Back to work ✦', () => {});
    }
  }
  renderSnd();
  ready = true;
  newTonight();
  if (S.night === 1 && !S.taps) track('first_open');
})();
if (import.meta.env.DEV) window.__dawn = { get S() { return S; }, set S(v) { S = v; }, G, newTonight, bake, ui, fx: {shoot: () => { shootT = 0; }, aurora: () => { auroraT = 0; }, flurry: () => { flurryT = 0; }, star: () => shoot} };
