import { store, buzz, adsAvailable, rewardedAd, interstitialAd, onPause, onResume, onQuit, postScore, topScores, bootAt } from './run.js';
import { track, ftue, tutorial, installErrorCapture } from './analytics.js';
import { compose, ARPS } from './compose.js';
import { drawSilhouette } from './silhouettes.js';
import { UPGRADES, LOOKS, BEAD, stat, level, nextPrice, buyUpgrade, owns, equipped, chooseLook, orbRGB, embers, addEmbers, shields, addShield, useShield, shieldPrice, buyShield } from './upgrades.js';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const $ = id => document.getElementById(id);
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- canvas ---------- */
const cv = $('game'), ctx = cv.getContext('2d');
let W = 0, H = 0, DPR = 1;
// Graphics: Low (Settings) is for slower tablets: 1x pixels, ready-made glows instead of fresh gradients,
// no blurred text and a third of the floor dust. High draws everything as before.
let LOWG = store.get('gfx', 'high') === 'low';
const blur = n => LOWG ? 0 : n;
function resize() {
  DPR = Math.min(LOWG ? 1 : 2, window.devicePixelRatio || 1);
  W = innerWidth; H = innerHeight;
  cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
}
addEventListener('resize', resize); resize();

// the play area is a circle inside a WORLD-sized square; things keep PAD clear of its edge
const WORLD = 4000, TS = 0.5, CX = WORLD / 2, ARENA = WORLD / 2 - 60;
// a random point in the arena, at least pad inside the edge
function arenaPoint(pad) { const a = Math.random() * TAU, r = Math.sqrt(Math.random()) * (ARENA - pad); return { x: CX + Math.cos(a) * r, y: CX + Math.sin(a) * r }; }
// pushes o back inside the arena; returns the outward normal when it was outside, else null
function keepIn(o, pad) {
  const dx = o.x - CX, dy = o.y - CX, d = Math.hypot(dx, dy), m = ARENA - pad;
  if (d <= m) return null;
  o.x = CX + dx / d * m; o.y = CX + dy / d * m; return { x: dx / d, y: dy / d };
}
const trail = document.createElement('canvas');
trail.width = trail.height = WORLD * TS;
const tctx = trail.getContext('2d');

// gold is the double-light ember, drawn silver
const RGB = { amber: '255,200,110', cyan: '98,240,255', violet: '190,140,255', gold: '222,230,245', green: '70,255,110', shield: '120,165,255' };
const LOW = '255,60,72';
function sprite(rgb) {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.14, `rgba(${rgb},1)`);
  g.addColorStop(.38, `rgba(${rgb},.32)`); g.addColorStop(1, `rgba(${rgb},0)`);
  x.fillStyle = g; x.fillRect(0, 0, 64, 64); return c;
}
const SPR = {}; for (const k in RGB) SPR[k] = sprite(RGB[k]);
SPR.mimic = sprite('255,70,60'); // a mimic's disguise: a red ember
// a cinder's burning ember, ready-made for Graphics: Low
SPR.hazard = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const x = c.getContext('2d'), g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, 'rgba(255,200,120,.8)'); g.addColorStop(.4, 'rgba(255,110,40,.55)'); g.addColorStop(1, 'rgba(255,90,30,0)');
  x.fillStyle = g; x.fillRect(0, 0, 32, 32); return c;
})();

const KINDS = {
  wisp:     { eye: '201,184,255', rim: '150,110,255', r: [12, 18], speed: [70, 105],  dmg: 18, label: 'wisp',     plural: 'wisps', unlock: 1,
              about: 'Wisps drift toward your light. Loop your trail around one to dispel it.' },
  stalker:  { eye: '255,70,105',  rim: '255,70,105',  r: [8, 11],  speed: [125, 145], dmg: 14, label: 'stalker',  plural: 'stalkers', unlock: 2,
              about: 'Small and fast. The brighter you glow, the farther away it spots you.' },
  brute:    { eye: '255,170,60',  rim: '255,150,60',  r: [28, 34], speed: [48, 60],   dmg: 30, hp: 2, label: 'brute', plural: 'brutes', unlock: 4,
              about: 'Big, slow and tough. It takes two loops to dispel, and it hits hard.' },
  leech:    { eye: '110,255,150', rim: '110,255,150', r: [9, 12],  speed: [90, 110],  dmg: 10, label: 'leech',    plural: 'leeches', unlock: 3,
              about: 'Clings close and drains your light. It hunts you when you are dim.' },
  splitter: { eye: '255,110,220', rim: '255,110,220', r: [17, 21], speed: [70, 90],   dmg: 18, label: 'splitter', plural: 'splitters', unlock: 5,
              about: 'Dispel it and it breaks into two little splitlings, so be ready to loop again.' },
  // each later world brings one signature shadow; it unlocks on that world's first level
  drifter:  { eye: '90,220,255',  rim: '70,190,240',  r: [13, 17], speed: [60, 80],   dmg: 14, label: 'drifter',  plural: 'drifters', unlock: 6,
              about: 'Bobs along in waves and only notices you up close. It slips out of tight loops, so draw them wide.' },
  cinder:   { eye: '255,120,50',  rim: '255,95,35',   r: [13, 16], speed: [80, 100],  dmg: 16, label: 'cinder',   plural: 'cinders', unlock: 11,
              about: 'Leaves a burning trail that costs light to cross. Dispel it and it bursts, taking the shadows next to it along.' },
  thorn:    { eye: '205,255,90',  rim: '165,225,70',  r: [14, 18], speed: [5, 8],     dmg: 8,  label: 'thorn',    plural: 'thorns', unlock: 16,
              about: 'Roots in place and never chases. Brush against it and your trail snags and breaks, so loop around it with room to spare.' },
  frostbite:{ eye: '215,245,255', rim: '170,220,255', r: [14, 18], speed: [45, 60],   dmg: 14, label: 'frostbite', plural: 'frostbites', unlock: 21,
              about: 'Its chill slows you down when you get close. Keep some distance while you loop it.' },
  mimic:    { eye: '255,215,90',  rim: '255,195,90',  r: [11, 14], speed: [115, 135], dmg: 16, label: 'mimic',    plural: 'mimics', unlock: 26,
              about: 'Hides as a red ember. Real embers are never red: get close and it wakes up and lunges at you.' },
  flicker:  { eye: '150,130,255', rim: '125,105,255', r: [12, 15], speed: [80, 95],   dmg: 16, label: 'flicker',  plural: 'flickers', unlock: 31,
              about: 'Blinks a short hop every few seconds. Watch for the flash, and close your loop right after it lands.' },
  shroud:   { eye: '190,190,220', rim: '145,145,185', r: [20, 24], speed: [55, 70],   dmg: 16, label: 'shroud',   plural: 'shrouds', unlock: 36,
              about: 'Its veil dims your light when it is near, so you see less. Dispel it to get your glow back.' },
  twin:     { eye: '60,255,200',  rim: '40,220,170',  r: [11, 14], speed: [80, 95],   dmg: 12, label: 'twin',     plural: 'twins', unlock: 41,
              about: 'Twins come in pairs, tied together. Dispel both in one loop, or the one left behind calls its twin back.' },
  hollow:   { eye: '255,236,200', rim: '255,215,160', r: [26, 30], speed: [38, 48],   dmg: 22, label: 'hollow',   plural: 'hollows', unlock: 46,
              about: 'Swallows nearby embers and grows. Dispel it and it spills out every ember it ate.' },
  // what a splitter breaks into: never spawned on its own, never introduced
  splitling:{ eye: '255,150,230', rim: '255,110,220', r: [9, 11],  speed: [85, 105],  dmg: 10, label: 'splitling', plural: 'splitlings', unlock: 99,
              about: 'Half of a splitter. Small and quick, but one loop does it.' }
};
// a kind joins the mix once it's in this level's roster and has been introduced
const seen = () => store.get('seen', []);
const allowed = k => S.roster.includes(k) && (k === 'wisp' || seen().includes(k));
// the kinds a level can send. The first world grows to the original five; after that every level
// sends five: the wisp, the world's signature shadow, and three others met before (picked per level)
function levelRoster(n) {
  if (n === 0) return ['wisp'];
  const unlocked = Object.keys(KINDS).filter(k => KINDS[k].unlock <= n);
  if (unlocked.length <= 5) return unlocked;
  const sig = WORLDS[Math.floor((n - 1) / 5) % WORLDS.length].sig;
  let seed = n * 7919 + 13; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const rest = unlocked.filter(k => k !== 'wisp' && k !== sig);
  for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
  return ['wisp', ...(sig ? [sig] : []), ...rest].slice(0, 5);
}
// what the dark sends depends on how bright you are
function rollKind() {
  const g = S.g, t = S.t + S.diff * 10, cnt = k => S.shadows.filter(s => s.kind === k).length, sig = WORLDS[S.world].sig;
  const base = {
    wisp: 4,
    stalker: t > 8 ? .3 + Math.max(0, g - 45) / 8 : 0,
    brute: t > 25 ? .15 + Math.max(0, g - 60) / 12 : 0,
    leech: t > 12 ? .3 + Math.max(0, 40 - g) / 7 : 0,
    splitter: t > 35 ? 1 : 0,
    twin: .7
  };
  const w = {};
  for (const k of S.roster) {
    if (!allowed(k)) continue;
    w[k] = k in base ? base[k] : 1;
    // the world's signature, and a kind meeting you this level, keep coming from the start
    if (k !== 'wisp' && (k === sig || KINDS[k].unlock === S.level)) w[k] = Math.max(w[k], 1.2);
  }
  // a few kinds would crowd the field: cap how many can be out at once
  if (cnt('brute') >= 3) w.brute = 0;
  if (cnt('hollow') >= 2) w.hollow = 0;
  if (cnt('thorn') >= 8) w.thorn = 0;
  let sum = 0; for (const k in w) sum += w[k];
  let r = Math.random() * sum; for (const k in w) { r -= w[k]; if (r <= 0) return k; }
  return 'wisp';
}

const dust = Array.from({ length: 1150 }, () => ({ x: Math.random() * WORLD, y: Math.random() * WORLD, a: .05 + Math.random() * .22, s: Math.random() < .85 ? 1 : 2 }));

/* ---------- audio ---------- */
const NOTES = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.5];
const A = {
  ac: null, master: null, filter: null, muted: store.get('muted', false),
  init() {
    if (this.ac) { this.ac.resume && this.ac.resume(); return; }
    try {
      const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
      const ac = this.ac = new C();
      this.master = ac.createGain(); this.master.gain.value = this.muted ? 0 : .9; this.master.connect(ac.destination);
      this.filter = ac.createBiquadFilter(); this.filter.type = 'lowpass'; this.filter.frequency.value = 6000; this.filter.Q.value = 1.5;
      this.music = ac.createGain(); this.music.gain.value = .5; this.filter.connect(this.music); this.music.connect(this.master);
      this.lead = ac.createGain(); this.lead.connect(this.filter);
      this.delay = ac.createDelay(1); this.delay.delayTime.value = 60 / M.tempo * .75;
      const fb = ac.createGain(), wet = ac.createGain(); fb.gain.value = .33; wet.gain.value = .3;
      this.lead.connect(this.delay); this.delay.connect(fb); fb.connect(this.delay); this.delay.connect(wet); wet.connect(this.filter);
      const len = ac.sampleRate; this.noise = ac.createBuffer(1, len, len);
      const nd = this.noise.getChannelData(0); for (let i = 0; i < len; i++) nd[i] = Math.random() * 2 - 1;
      musicStart();
    } catch (e) { this.ac = null; }
  },
  tone(f, dur, type = 'sine', vol = .12, slide) {
    if (!this.ac) return;
    const t = this.ac.currentTime, o = this.ac.createOscillator(), g = this.ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + .012);
    g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + .05);
  },
  glow(g) { if (this.filter) this.filter.frequency.setTargetAtTime(400 + g * 120, this.ac.currentTime, .25); },
  toggle() {
    this.muted = !this.muted; store.set('muted', this.muted);
    if (this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : .9, this.ac.currentTime, .05);
    paintMute();
  }
};
function paintMute() { $('mute').textContent = A.muted ? '×' : '♪'; $('mute').setAttribute('aria-label', A.muted ? 'Unmute sound' : 'Mute sound'); }
paintMute();

/* ---------- music: A minor synthwave, Am F C G, 118 bpm ---------- */
const M = { on: false, step: 0, next: 0, tempo: 118, world: 0, song: null, mode: 'menu', low: false, danger: 0, timer: 0 };
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
const CH = [[57, 60, 64], [53, 57, 60], [55, 60, 64], [55, 59, 62]];
const ROOT = [45, 41, 48, 43];
// 16 bars of eighth notes: a hook, the hook answered, then a punchy B section
const MEL = (() => {
  const src = ('76 _ 74 76 _ 72 69 _  72 _ 74 _ 76 _ 77 76  79 _ 76 _ 72 _ 74 76  74 _ 71 _ 67 _ _ _ ' +
               '76 _ 74 76 _ 72 69 _  72 _ 74 _ 76 _ 77 81  79 _ 76 79 _ 84 _ 83  79 _ _ _ 81 _ 83 _ ' +
               '81 . 81 . 79 . 76 .  77 . 77 . 76 . 72 .  79 . 79 . 76 . 79 81  79 _ _ _ 74 _ _ _ ' +
               '81 . 81 . 79 . 76 .  77 . 77 . 81 . 84 .  83 _ 79 _ 76 _ 79 _  74 _ 79 _ 83 _ 86 _').trim().split(/\s+/);
  return src.map((tk, i) => {
    if (tk === '_' || tk === '.') return null;
    let len = 1; while (src[i + len] === '_') len++;
    return { n: +tk, len, stac: src[i + 1] === '.' };
  });
})();
function parseMel(str) {
  const src = str.trim().split(/\s+/);
  return src.map((tk, i) => {
    if (tk === '_' || tk === '.') return null;
    let len = 1; while (src[i + len] === '_') len++;
    return { n: +tk, len, stac: src[i + 1] === '.' };
  });
}
// each world: its own night tint, floor pattern and soundtrack
const WORLDS = [
  { name: 'Violet Hollow', bg: '4,6,26', dust: '190,180,255', decor: 'stars',
    music: { tempo: 118, ch: CH, root: ROOT, mel: MEL, drums: 'drive', lead: ['square', 'sawtooth', .05, .03] } },
  { name: 'Tidewater', bg: '2,15,22', dust: '110,225,225', decor: 'waves',
    music: { tempo: 100, ch: [[57, 62, 65], [58, 62, 65], [57, 60, 65], [55, 60, 64]], root: [50, 46, 41, 48],
      mel: parseMel('81 _ _ 77 _ 74 _ 76  77 _ _ 74 _ 70 _ 72  74 _ 72 _ 69 _ 72 _  76 _ _ _ 72 _ _ _  81 _ _ 77 _ 74 _ 76  77 _ _ 79 _ 82 _ 81  79 _ 77 _ 76 _ 72 _  74 _ _ _ _ _ _ _'),
      drums: 'half', lead: ['triangle', 'sine', .1, .06] } },
  { name: 'Emberfall', bg: '22,6,4', dust: '255,120,60', decor: 'cracks',
    music: { tempo: 132, ch: [[59, 64, 67], [55, 60, 64], [57, 62, 66], [59, 63, 66]], root: [52, 48, 50, 47],
      mel: parseMel('76 . 76 . 79 _ 76 _  84 _ 83 _ 79 _ 76 _  78 . 78 . 81 _ 78 _  83 _ _ _ 75 _ 78 _  76 . 76 . 79 _ 76 _  84 _ 83 _ 79 _ 84 _  86 _ 84 _ 83 _ 81 _  83 _ _ _ _ _ 71 _'),
      drums: 'rush', lead: ['sawtooth', 'square', .04, .03] } },
  { name: 'Verdant Deep', bg: '3,16,9', dust: '120,230,150', decor: 'vines',
    music: { tempo: 112, ch: [[57, 60, 65], [55, 59, 62], [55, 59, 64], [57, 60, 64]], root: [41, 43, 40, 45],
      mel: parseMel('72 _ 74 _ 76 _ 79 _  79 _ 77 _ 76 _ 74 _  76 _ 79 _ 83 _ 79 _  81 _ _ _ 76 _ _ _  72 _ 74 _ 76 _ 79 _  79 _ 81 _ 83 _ 84 _  83 _ 79 _ 76 _ 79 _  81 _ _ _ _ _ _ _'),
      drums: 'bounce', lead: ['square', 'triangle', .05, .05] } },
  { name: 'Frostglass', bg: '5,12,28', dust: '200,235,255', decor: 'snow', music: null },
  { name: 'Duskmire', bg: '14,8,20', dust: '205,160,235', decor: 'bubbles', music: null },
  { name: 'Stormreach', bg: '7,9,22', dust: '175,190,255', decor: 'rain', music: null },
  { name: 'Echo Caves', bg: '10,10,13', dust: '215,205,185', decor: 'ripples', music: null },
  { name: 'Aurora Fields', bg: '3,13,17', dust: '140,255,215', decor: 'aurora', music: null },
  { name: 'Starfall', bg: '11,5,18', dust: '255,205,240', decor: 'stars', music: null }
];
// each world after the first brings one signature shadow
['drifter', 'cinder', 'thorn', 'frostbite', 'mimic', 'flicker', 'shroud', 'twin', 'hollow'].forEach((k, i) => { WORLDS[i + 1].sig = k; });
// each world's musical theme; its five songs (one per level) all share it
const THEMES = [
  { key: 45, scale: [0, 2, 3, 5, 7, 8, 10], tempo: 118, stac: .25, drums: ['drive', 'drive', 'rush'],
    leads: [['square', 'sawtooth', .05, .03], ['sawtooth', 'square', .04, .035]],
    progs: [[0, 5, 2, 6], [0, 3, 5, 4], [5, 6, 0, 0], [3, 0, 6, 2]] },
  { key: 50, scale: [0, 2, 3, 5, 7, 9, 10], tempo: 100, stac: .1, drums: ['half', 'half', 'bounce'],
    leads: [['triangle', 'sine', .1, .06], ['sine', 'triangle', .09, .06]],
    progs: [[0, 3, 0, 6], [0, 5, 3, 6], [3, 4, 0, 0], [0, 2, 3, 6]] },
  { key: 40, scale: [0, 2, 3, 5, 7, 8, 10], tempo: 132, stac: .35, majorV: true, drums: ['rush', 'drive'],
    leads: [['sawtooth', 'square', .04, .03], ['square', 'sawtooth', .045, .03]],
    progs: [[0, 5, 6, 4], [0, 3, 4, 0], [5, 6, 0, 4], [0, 6, 5, 4]] },
  { key: 48, scale: [0, 2, 4, 5, 7, 9, 11], tempo: 112, stac: .2, drums: ['bounce', 'bounce', 'half'],
    leads: [['square', 'triangle', .05, .05], ['triangle', 'square', .06, .04]],
    progs: [[3, 4, 2, 5], [0, 4, 5, 3], [5, 3, 0, 4], [0, 5, 3, 4]] },
  // Frostglass: B minor, slow and glassy
  { key: 47, scale: [0, 2, 3, 5, 7, 8, 10], tempo: 96, stac: .3, drums: ['half', 'bounce'],
    leads: [['triangle', 'sine', .1, .06], ['sine', 'triangle', .1, .05]],
    progs: [[0, 5, 2, 6], [0, 3, 6, 2], [5, 6, 0, 0], [0, 6, 5, 4], [3, 4, 0, 0]] },
  // Duskmire: G phrygian, murky
  { key: 43, scale: [0, 1, 3, 5, 7, 8, 10], tempo: 104, stac: .15, drums: ['half', 'drive'],
    leads: [['square', 'triangle', .05, .05], ['triangle', 'square', .06, .04]],
    progs: [[0, 1, 0, 6], [0, 1, 5, 1], [0, 6, 5, 1], [5, 1, 0, 0], [0, 3, 1, 0]] },
  // Stormreach: D minor, fast and stormy
  { key: 50, scale: [0, 2, 3, 5, 7, 8, 10], tempo: 138, stac: .35, majorV: true, drums: ['rush', 'drive'],
    leads: [['sawtooth', 'square', .04, .03], ['square', 'sawtooth', .045, .03]],
    progs: [[0, 5, 6, 4], [0, 3, 4, 0], [5, 6, 0, 4], [0, 6, 5, 4], [3, 4, 0, 0]] },
  // Echo Caves: F dorian, slow and spacious
  { key: 41, scale: [0, 2, 3, 5, 7, 9, 10], tempo: 90, stac: .1, drums: ['half', 'half', 'bounce'],
    leads: [['sine', 'triangle', .1, .06], ['triangle', 'sine', .09, .06]],
    progs: [[0, 3, 0, 6], [0, 2, 3, 6], [3, 0, 6, 0], [0, 6, 3, 4], [0, 5, 3, 6]] },
  // Aurora Fields: B-flat major, bright and floaty
  { key: 46, scale: [0, 2, 4, 5, 7, 9, 11], tempo: 116, stac: .2, drums: ['bounce', 'drive'],
    leads: [['triangle', 'square', .06, .04], ['square', 'triangle', .05, .05]],
    progs: [[0, 4, 5, 3], [0, 5, 3, 4], [3, 4, 0, 0], [5, 3, 0, 4], [0, 3, 4, 3]] },
  // Starfall: A minor with a bright fifth, the big finale
  { key: 45, scale: [0, 2, 3, 5, 7, 8, 10], tempo: 124, stac: .25, majorV: true, drums: ['drive', 'rush'],
    leads: [['square', 'sawtooth', .05, .03], ['sawtooth', 'square', .04, .035]],
    progs: [[0, 5, 2, 4], [0, 3, 6, 4], [5, 6, 4, 0], [0, 6, 5, 4], [3, 4, 0, 0]] }
];
// the first four worlds keep their original song 0 and compose songs 1-4 in its theme; newer worlds compose all five
const SONGS = WORLDS.map((w, wi) => w.music
  ? [{ ...w.music, arp: ARPS[0], bass: 'oct' }, ...[1, 2, 3, 4].map(i => compose(THEMES[wi], i, wi * 100 + i * 7 + 11))]
  : [0, 1, 2, 3, 4].map(i => compose(THEMES[wi], i, wi * 100 + i * 7 + 11, i)));
M.song = SONGS[0][0];
function voice(type, f, t, dur, vol, dest, o = {}) {
  const ac = A.ac, os = ac.createOscillator(), g = ac.createGain();
  os.type = type; os.frequency.setValueAtTime(f, t); if (o.det) os.detune.value = o.det;
  g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + (o.a || .006));
  g.gain.setTargetAtTime(.0001, t + dur * (o.hold || .6), dur * (o.rel || .25) + .01);
  os.connect(g); g.connect(dest); os.start(t); os.stop(t + dur + .6);
}
function lead(f, t, dur) {
  const L = M.song.lead;
  voice(L[0], f, t, dur, L[2], A.lead, { det: -7, hold: .75, rel: .15 });
  voice(L[1], f, t, dur, L[3], A.lead, { det: 7, hold: .75, rel: .15 });
}
function noiseHit(t, type, freq, vol, dec) {
  const ac = A.ac, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = A.noise; f.type = type; f.frequency.value = freq;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + dec);
  s.connect(f); f.connect(g); g.connect(A.music); s.start(t, Math.random() * .5); s.stop(t + dec + .05);
}
function kick(t) {
  const ac = A.ac, o = ac.createOscillator(), g = ac.createGain();
  o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + .12);
  g.gain.setValueAtTime(.7, t); g.gain.exponentialRampToValueAtTime(.0001, t + .24);
  o.connect(g); g.connect(A.music); o.start(t); o.stop(t + .3);
}
function snare(t, v) { noiseHit(t, 'bandpass', 1900, v, .14); voice('triangle', 185, t, .08, v * .5, A.music, { hold: .2, rel: .2 }); }
function hat(t, v) { noiseHit(t, 'highpass', 7500, v, .035); }
function playStep(step, t, s16) {
  const cur = M.song;
  const bar = Math.floor(step / 16), pos = step % 16, ci = bar % 4, chord = cur.ch[ci], root = cur.root[ci];
  const play = M.mode === 'play', low = play && M.low, dest = A.filter;
  if (pos === 0) chord.forEach(n => voice('sawtooth', mtof(n), t, s16 * 16, .016, dest, { a: .25, hold: .7, rel: .3 }));
  // bass: octave hops, a walking root-octave-fifth, or a steady pulse with an accent on the beat
  if (pos % 2 === 0) {
    const e = pos / 2, n = cur.bass === 'walk' ? root + [0, 12, 7, 12][e % 4] : cur.bass === 'pulse' ? root : root + (e % 2 ? 12 : 0);
    const v = (play ? .09 : .05) * (cur.bass === 'pulse' && e % 2 ? .6 : 1);
    voice('sawtooth', mtof(n), t, s16 * 1.7, v, dest, { hold: .45, rel: .2 });
  }
  if (!low) {
    const tones = [chord[0] + 12, chord[1] + 12, chord[2] + 12, chord[0] + 24];
    voice('square', mtof(tones[cur.arp[pos % 8]]), t, s16 * .9, play ? .02 : .016, dest, { hold: .3, rel: .15 });
  }
  if (((play && !low) || M.mode === 'menu') && pos % 2 === 0) {
    const ev = cur.mel[(bar % (cur.mel.length / 8)) * 8 + pos / 2];
    if (ev) lead(mtof(ev.n), t, s16 * 2 * ev.len * (ev.stac ? .5 : .92));
  }
  if (!play) return;
  const ds = cur.drums;
  const kickOn = ds === 'half' ? (pos === 0 || pos === 10) : ds === 'bounce' ? (pos === 0 || pos === 6 || pos === 8 || pos === 14)
    : ds === 'rush' ? (pos % 4 === 0 || pos === 14) : pos % 4 === 0;
  if (kickOn) kick(t);
  if (low) return;
  if (ds === 'half' ? pos === 8 : (pos === 4 || pos === 12)) snare(t, .22);
  else if (bar % 8 === 7 && pos > 12) snare(t, .12);
  if (pos % 2 === 0 || ds === 'rush' || M.danger > .5) hat(t, pos % 4 === 2 ? (ds === 'bounce' ? .1 : .07) : .035);
}
function musicTick() {
  const ac = A.ac; if (!ac) return;
  const s16 = 60 / M.tempo / 4;
  if (M.next < ac.currentTime - .2) M.next = ac.currentTime + .05;
  while (M.next < ac.currentTime + .12) { playStep(M.step, M.next, s16); M.next += s16; M.step = (M.step + 1) % 256; }
}
function musicStart() { if (M.on || !A.ac) return; M.on = true; M.next = A.ac.currentTime + .08; M.timer = setInterval(musicTick, 25); }
// each level in a world plays its own song: level x-1 the original, x-2..x-5 the composed ones
function musicPlay(w = 0, song = 0) {
  if (!A.ac) return;
  M.world = w; M.song = SONGS[w][song]; M.tempo = M.song.tempo; A.delay.delayTime.setValueAtTime(60 / M.tempo * .75, A.ac.currentTime);
  M.mode = 'play'; M.step = 0; M.next = A.ac.currentTime + .06;
  A.filter.frequency.setTargetAtTime(6000, A.ac.currentTime, .1);
}

/* ---------- run state ---------- */
let S, mode = 'menu', clock = 0;

function makeEmber(initial) {
  let x, y, n = 0;
  do { ({ x, y } = arenaPoint(40)); n++; }
  while (!initial && Math.hypot(x - S.p.x, y - S.p.y) < 180 && n < 10);
  const r = Math.random();
  const type = r < .028 ? 'cyan' : r < .05 ? 'violet' : r < .066 ? 'gold' : r < .08 ? 'green' : r < .092 ? 'shield' : 'amber';
  return { x, y, type, v: 4 + Math.random() * 4, ph: Math.random() * TAU };
}
// shadows grow 8% every 3 levels, up to 1.8 times their size (from level 31)
const shadowScale = () => S.tut ? 1 : Math.min(1.8, 1 + .08 * Math.floor((Math.max(1, S.level) - 1) / 3));
// once you've met every shadow (the worlds cycle after level 50), each new world hardens one more kind,
// in the order you met them: it needs an extra loop from then on. After all of them, the round starts over (+2, ...)
const TOUGH_ORDER = Object.keys(KINDS).filter(k => k !== 'splitling').sort((a, b) => KINDS[a].unlock - KINDS[b].unlock);
const toughCount = n => Math.max(0, Math.floor((Math.max(1, n) - 1) / 5) - WORLDS.length + 1);
function extraLoops(kind, n = S && S.level) {
  if (S && S.tut) return 0;
  const c = toughCount(n || 1), i = TOUGH_ORDER.indexOf(kind);
  return i < 0 || c <= i ? 0 : Math.floor((c - 1 - i) / TOUGH_ORDER.length) + 1;
}
// the kind a level's world hardened, if it's the first level of a world past 50
const newTough = n => n > 50 && n % 5 === 1 ? TOUGH_ORDER[(toughCount(n) - 1) % TOUGH_ORDER.length] : null;
const loopsFor = (k, n) => (KINDS[k].hp || 1) + extraLoops(k, n);
function makeShadow(kind, at) {
  kind = kind || rollKind();
  const K = KINDS[kind], rr = v => v[0] + Math.random() * (v[1] - v[0]);
  let x, y, n = 0;
  if (at) { x = at.x; y = at.y; }
  else do {
    const a = Math.random() * TAU, d = 520 + Math.random() * 520;
    x = S.p.x + Math.cos(a) * d; y = S.p.y + Math.sin(a) * d; n++;
  } while (Math.hypot(x - CX, y - CX) > ARENA - 40 && n < 25);
  const at2 = { x, y }; keepIn(at2, 40); x = at2.x; y = at2.y;
  const s = { kind, x, y, vx: 0, vy: 0, r: rr(K.r) * shadowScale(),
    base: rr(K.speed), hp: (K.hp || 1) + extraLoops(kind), crack: 0, tether: 0, a: Math.random() * TAU, ph: Math.random() * TAU, stun: 1, near: false, cool: 0, chasing: false };
  if (kind === 'mimic') s.disguised = true;
  if (kind === 'flicker') s.blink = 1.5 + Math.random() * 2;
  if (kind === 'twin') { s.partner = null; s.lonely = 0; }
  if (kind === 'hollow') { s.ate = 0; s.r0 = s.r; }
  if (kind === 'cinder') s.drip = 0;
  return s;
}
// level 0 is the tutorial: Violet Hollow, no bounties, and the dark stays gentle
function newRun(n = 1) {
  tctx.clearRect(0, 0, trail.width, trail.height);
  const c = WORLD / 2, lv = Math.max(1, n);
  const world = Math.floor((lv - 1) / 5) % WORLDS.length, li = (lv - 1) % 5;
  S = { level: n, world, diff: lv - 1, revived: false, banked: 0, clearT: 0, decor: [],
    tut: n === 0 ? { step: -1, t: 0, n: 0, dist: 0, pulsed: false } : null, deaths: [], shake: 0, lastB: '',
    roster: levelRoster(n), hazards: [], chill: 0, veil: 0,
    t: 0, g: stat('start'), peak: stat('start'), p: { x: c, y: c, vx: 0, vy: 0 }, last: { x: c, y: c },
    shield: 0, shieldCd: 0, shieldDur: 1, shieldCdMax: 1, trailT: trailTime(), ribbon: 0,
    bb: { x0: c, y0: c, x1: c, y1: c }, embers: [], shadows: [], texts: [], rings: [],
    charges: 0, magnet: 0, gold: 0, guard: 0, inv: 0, hit: 0, flash: 0, vig: 0, beat: 0,
    tint: 'amber', tintT: 0, dying: 0, absorbed: 0, close: 0, combo: 0, comboT: 0, moved: false,
    path: [], loops: [], bursts: [], kills: 0, maxChain: 0, drain: 0,
    goals: [], stars: 0, prog: 0, target: 0, door: null, route: [], entryA: null, clean: 0, recover: 0, mends: [], loopLog: [], move: null, boss: null, timedOut: false };
  for (let i = 0; i < 290; i++) S.embers.push(makeEmber(true));
  if (!S.tut) for (let i = 0; i < 6; i++) S.shadows.push(makeShadow());
  S.decor = makeDecor(world);
  if (!S.tut) { if (bossLevel(n)) spawnBoss(); makeGoals(); }
}

// your color drains toward red as the light runs low; ago = how many seconds back (rainbow trails keep
// the color you were at that moment)
function tintRGB(ago = 0) {
  if (S.guard > 0 && !S.dying && !(S.guard < 1 && Math.floor(S.guard * 8) % 2)) return RGB.green;
  const base = (S.tint === 'amber' ? orbRGB(clock - ago) : RGB[S.tint]).split(',').map(Number), red = LOW.split(',').map(Number);
  const k = S.dying ? 0 : S.recover > 0 ? 1 : clamp((30 - S.g) / 16, 0, 1);
  return base.map((v, i) => Math.round(v + (red[i] - v) * k)).join(',');
}

// one stretch of the lit path, in the trail style you're wearing
function drawTrailBit(x0, y0, x1, y1, md) {
  const st = equipped('trail'), rgb = tintRGB(), w = (3 + S.g * .07) * TS;
  tctx.globalCompositeOperation = 'lighter'; tctx.lineCap = 'round';
  const seg = (a, lw) => { tctx.strokeStyle = `rgba(${rgb},${a})`; tctx.lineWidth = lw; tctx.beginPath(); tctx.moveTo(x0 * TS, y0 * TS); tctx.lineTo(x1 * TS, y1 * TS); tctx.stroke(); };
  if (st === 'comet') { seg(.12, w * 3.2); seg(.5, w); }
  else if (st === 'sparkle') {
    seg(.18, w * .6); tctx.fillStyle = `rgba(${rgb},.85)`;
    for (let i = 0; i < 2; i++) { const k = Math.random(); tctx.fillRect((x0 + (x1 - x0) * k + (Math.random() - .5) * 14) * TS, (y0 + (y1 - y0) * k + (Math.random() - .5) * 14) * TS, 1.6, 1.6); }
  } else if (st === 'ribbon') { S.ribbon += md; if (Math.floor(S.ribbon / 16) % 2 === 0) seg(.6, w * 1.3); }
  else if (st === 'frost') {
    seg(.14, w * 2); seg(.6, w * .55);
    if (Math.random() < .35) { const cx = x1 * TS, cy = y1 * TS, r = (3 + Math.random() * 3) * TS; tctx.strokeStyle = 'rgba(200,235,255,.7)'; tctx.lineWidth = 1;
      for (let k = 0; k < 3; k++) { const a = k * Math.PI / 3; tctx.beginPath(); tctx.moveTo(cx - Math.cos(a) * r, cy - Math.sin(a) * r); tctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); tctx.stroke(); } }
  } else if (st === 'blaze') { seg(.1, w * (2 + Math.random() * 2)); seg(.35, w * (1 + Math.random() * .8)); tctx.strokeStyle = 'rgba(255,170,70,.55)'; tctx.lineWidth = w * .4; tctx.beginPath(); tctx.moveTo(x0 * TS, y0 * TS); tctx.lineTo(x1 * TS, y1 * TS); tctx.stroke(); }
  else if (st === 'storm') {
    const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, l = Math.hypot(x1 - x0, y1 - y0) || 1, j = (Math.random() - .5) * 14;
    const jx = mx - (y1 - y0) / l * j, jy = my + (x1 - x0) / l * j;
    tctx.strokeStyle = `rgba(${rgb},.75)`; tctx.lineWidth = w * .5; tctx.beginPath(); tctx.moveTo(x0 * TS, y0 * TS); tctx.lineTo(jx * TS, jy * TS); tctx.lineTo(x1 * TS, y1 * TS); tctx.stroke();
    tctx.strokeStyle = `rgba(${rgb},.12)`; tctx.lineWidth = w * 2.4; tctx.stroke();
  }
  else seg(.5, w);
}

const lightR = () => {
  const k = clamp(Math.min(W, H) / 720, .78, 1.2);
  const fade = S.dying ? Math.max(0, 1 - S.dying / 1.4) : 1;
  return (70 + S.g * 3.1) * k * fade * (1 - .45 * (S.veil || 0));
};
const playerR = () => 6 + S.g * .07;
const say = (x, y, txt, rgb, big) => S.texts.push({ x, y, txt, rgb, life: big ? 1.6 : 1, big });

/* ---------- input ---------- */
const ptr = { down: false, x: 0, y: 0, ox: 0, oy: 0, id: null };
const keys = new Set();
// floating joystick: wherever you touch becomes the center, so your thumb never covers the spark
cv.addEventListener('pointerdown', e => {
  if (ptr.down) return;
  ptr.down = true; ptr.id = e.pointerId; ptr.ox = ptr.x = e.clientX; ptr.oy = ptr.y = e.clientY;
  try { cv.setPointerCapture(e.pointerId); } catch (_) {}
});
cv.addEventListener('pointermove', e => {
  if (!ptr.down || e.pointerId !== ptr.id) return;
  ptr.x = e.clientX; ptr.y = e.clientY;
  const dx = ptr.x - ptr.ox, dy = ptr.y - ptr.oy, d = Math.hypot(dx, dy), R = 70;
  if (d > R) { ptr.ox += dx / d * (d - R); ptr.oy += dy / d * (d - R); }
});
const up = e => { if (e && e.pointerId !== ptr.id) return; ptr.down = false; };
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
addEventListener('keydown', e => {
  keys.add(e.key.toLowerCase());
  if (e.code === 'Space' && mode === 'play') { e.preventDefault(); pulse(); }
  if ((e.key === 'Shift' || e.key.toLowerCase() === 'e') && mode === 'play') raiseShield();
  if (edit) { if (e.key === 'Escape') closeEdit(false); return; }
  if (e.key === 'Escape' || e.key.toLowerCase() === 'p') { if (mode === 'play') pauseGame(); else if (mode === 'pause') resumeGame(); }
  if (e.key === 'Enter' && !document.querySelector('#shop.on,#board.on,#settings.on,#shadows.on,#confirm.on')) {
    if (mode === 'menu') $('start').click(); else if (mode === 'over') startLevel(S.level);
    else if (mode === 'intro') closeIntro(); else if (mode === 'pause') resumeGame();
  }
});
addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
addEventListener('blur', () => { keys.clear(); ptr.down = false; });

// the first ever play opens with the tutorial
$('start').addEventListener('click', () => { ftue('ftue_play_pressed'); startLevel(store.get('tutorial', false) ? store.get('level', 1) : 0); });
$('how').addEventListener('click', () => { ftue('ftue_play_pressed'); startLevel(0); });
// starting over replays the tutorial, which then leads into 1-1
$('fresh').addEventListener('click', () => { $('menu').classList.remove('on'); $('confirm').classList.add('on'); $('freshNo').focus({ preventScroll: true }); });
$('freshNo').addEventListener('click', () => { $('confirm').classList.remove('on'); $('menu').classList.add('on'); });
// a clean game: progress, embers, purchases, looks and the shadows you've met all go. Settings
// (sound, hints, graphics, layout) stay, and so do the analytics marks so funnels count each player once.
$('freshYes').addEventListener('click', () => {
  for (const k of ['level', 'tutorial', 'embers', 'lantern', 'best', 'up', 'owned', 'equip', 'seen', 'moveNext', 'shields', 'shieldsBought']) store.set(k, undefined);
  track('game_reset');
  journey = []; $('confirm').classList.remove('on');
  paintMenu(); paintStoreBtns();
  ftue('ftue_play_pressed'); startLevel(0);
});
$('pauseBtn').addEventListener('click', () => { A.init(); pauseGame(); });
$('resume').addEventListener('click', resumeGame);
$('pauseShop').addEventListener('click', () => openShop('pause'));
$('restart').addEventListener('click', () => { abandoned('restart'); startLevel(S.level); });
$('quit').addEventListener('click', quitToMenu);
$('introOk').addEventListener('click', closeIntro);
$('skip').addEventListener('click', finishTutorial);
$('again').addEventListener('click', () => startLevel(S.level));
$('revive').addEventListener('click', tryRevive);
$('mute').addEventListener('click', () => { A.init(); A.toggle(); });
$('pulse').addEventListener('pointerdown', e => { e.stopPropagation(); pulse(); });
$('shieldBtn').addEventListener('pointerdown', e => { e.stopPropagation(); raiseShield(); });

const levelLabel = n => `${Math.floor((n - 1) / 5) + 1}-${(n - 1) % 5 + 1}`;
// a level the player walks away from mid-play (quit or restart from the pause menu)
function abandoned(via) {
  if (S.tut) track('tutorial_abandoned', { step: S.tut.step, via });
  else track('level_abandoned', { level_id: levelLabel(S.level), level_number: S.level, progress_pct: Math.round(100 * S.prog / (S.target || 1)), stars: S.stars, via });
}
// entry: arriving through the zip from the last circle's door (in at the far side, already moving)
function startLevel(n, entry) {
  A.init(); newRun(n);
  if (entry) {
    S.p.x = S.last.x = CX - entry.ux * (ARENA - 30); S.p.y = S.last.y = CX - entry.uy * (ARENA - 30);
    S.p.vx = entry.ux * 220; S.p.vy = entry.uy * 220; S.inv = 2; S.entryA = Math.atan2(-entry.uy, -entry.ux);
    S.rings.push({ x: S.p.x, y: S.p.y, r: 10, max: 300, life: 1 });
    for (const s of S.shadows) if (Math.hypot(s.x - S.p.x, s.y - S.p.y) < 450) Object.assign(s, arenaPoint(200));
  }
  if (n) {
    track('level_start', { level_id: levelLabel(n), level_number: n, boss: !!S.boss });
    if (n <= 3) ftue('ftue_level_' + n + '_started');
  } mode = 'play'; musicPlay(S.world, n ? (n - 1) % 5 : 0); ptr.down = false;
  ['menu', 'over', 'pause', 'intro', 'shop', 'cleared'].forEach(id => $(id).classList.remove('on')); $('hud').classList.add('on'); $('shieldBtn').classList.add('on');
  if (A.music) A.music.gain.setTargetAtTime(.5, A.ac.currentTime, .1);
  document.body.style.background = `rgb(${WORLDS[S.world].bg})`;
  $('lvl').textContent = n ? levelLabel(n) : 'Tutorial';
  $('tip').classList.remove('on'); $('hud').classList.remove('hint');
  paintShieldStock();
  $('bossbar').classList.toggle('on', !!S.boss); if (S.boss) { $('bossName').textContent = S.boss.name; $('bossHp').style.width = '100%'; }
  paintGoals();
  if (newTough(n)) {
    const k = newTough(n), K = KINDS[k], nm = K.plural[0].toUpperCase() + K.plural.slice(1);
    setTimeout(() => { if (mode === 'play' && S.level === n) say(S.p.x, S.p.y - 60, `${nm} now take ${loopsFor(k, n)} loops`, K.eye, true); }, 2600);
  }
  if (n) banner(S.boss ? `Level ${levelLabel(n)} · Boss` : `Level ${levelLabel(n)}`, S.boss ? S.boss.name : WORLDS[S.world].name);
  else { banner('Learn the light', 'Tutorial'); setTimeout(() => S.tut && S.tut.step < 0 && tutStep(0), 1400); }
}

/* ---------- pause ---------- */
function pauseGame() {
  if (mode !== 'play' || S.dying) return;
  mode = 'pause'; ptr.down = false;
  if (A.music) A.music.gain.setTargetAtTime(.12, A.ac.currentTime, .1);
  $('restart').querySelector('em').textContent = S.tut ? 'Restart tutorial' : 'Restart level';
  tv.z = 1; tv.x = tv.y = 0; drawTrip();
  $('pause').classList.add('on'); $('resume').focus({ preventScroll: true });
}
function resumeGame() {
  if (mode !== 'pause') return;
  mode = 'play'; ['pause', 'shadows', 'settings'].forEach(id => $(id).classList.remove('on')); paintGoals();
  if (A.music) A.music.gain.setTargetAtTime(.5, A.ac.currentTime, .1);
}
function quitToMenu() {
  if (mode === 'pause') abandoned('quit');
  bank();
  mode = 'menu'; M.mode = 'menu';
  ['pause', 'shadows', 'settings', 'hud', 'pulse', 'shieldBtn', 'tip', 'bounty', 'cleared', 'bossbar', 'banner', 'notice'].forEach(id => $(id).classList.remove('on')); clearTimeout(noticeT);
  journey = [];
  if (A.music) A.music.gain.setTargetAtTime(.5, A.ac.currentTime, .1);
  paintMenu(); $('menu').classList.add('on');
}

// embers gathered this run go into your lantern total and your store balance
function bank() {
  const n = S.absorbed - S.banked;
  store.set('lantern', store.get('lantern', 0) + n); addEmbers(n); S.banked = S.absorbed;
  return n;
}

/* ---------- store ---------- */
let shopFrom = 'menu', shopTab = 'up';
function openShop(from) {
  track('shop_opened', { source: from, embers: embers() });
  shopFrom = from; $(from).classList.remove('on');
  paintShop(); $('shop').classList.add('on'); $('shopDone').focus({ preventScroll: true });
}
function closeShop() {
  $('shop').classList.remove('on'); $(shopFrom).classList.add('on');
  paintMenu();
}
function paintShop() {
  $('purse').textContent = embers().toLocaleString();
  $('tabUp').classList.toggle('on', shopTab === 'up'); $('tabLooks').classList.toggle('on', shopTab === 'looks');
  $('tabUp').setAttribute('aria-selected', shopTab === 'up'); $('tabLooks').setAttribute('aria-selected', shopTab === 'looks');
  const have = embers();
  if (shopTab === 'up') {
    const sp = shieldPrice();
    $('shopList').innerHTML = `<div class="item"><div class="txt"><h3>Extra shield</h3><p>Raise your shield even while it's recharging. Keep as many as you like; each one costs a little more.</p><p><span class="now">You have ${shields()}</span></p></div>
      <button class="buy" data-shield="1" ${have < sp ? 'disabled' : ''}>${sp.toLocaleString()}</button></div>` + UPGRADES.map(u => {
      const lv = level(u.id), max = u.endless ? Infinity : u.prices.length, price = nextPrice(u.id), cur = stat(u.id);
      const next = lv < max ? (u.endless ? u.value(lv + 1) : u.values[lv + 1]) : null;
      let now = `<span class="now">${u.show(cur)}</span>${next !== null ? ' → ' + u.show(next) : ''}`;
      if (u.id === 'trail') {
        const a = Math.round(cur / BEAD), b = next !== null ? Math.round(next / BEAD) : a;
        now = `<span class="beads">${'●'.repeat(a)}<em>${'●'.repeat(b - a)}</em></span> ${now}`;
      }
      return `<div class="item"><div class="txt"><h3>${u.name}</h3><p>${u.about}</p><p>${now}</p>
        ${u.endless ? `<p class="lvl">Level ${lv}</p>` : `<div class="pips">${Array.from({ length: max }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('')}</div>`}</div>
        ${price === undefined ? '<button class="buy ghost" disabled>Maxed</button>'
          : `<button class="buy" data-up="${u.id}" ${have < price ? 'disabled' : ''}>${price.toLocaleString()}</button>`}</div>`;
    }).join('');
  } else {
    const groups = [['color', 'Orb color'], ['trail', 'Trail style'], ['snuff', 'Dispel effect']];
    $('shopList').innerHTML = groups.map(([slot, title]) => `<p class="group">${title}</p>` + LOOKS[slot].map(x => {
      const wearing = equipped(slot) === x.id, mine = owns(slot, x.id);
      const sw = slot === 'color' ? `<span class="swatch" style="background:${x.rgb ? `rgb(${x.rgb})` : 'conic-gradient(#ff8fb0,#ffd27a,#9dffc8,#9fd6ff,#c8a2ff,#ff8fb0)'};box-shadow:0 0 14px ${x.rgb ? `rgba(${x.rgb},.6)` : 'rgba(255,255,255,.35)'}"></span>` : '';
      const btn = wearing ? '<button class="buy ghost" disabled>Wearing</button>'
        : mine ? `<button class="buy ghost" data-look="${slot}:${x.id}">Wear</button>`
        : `<button class="buy" data-look="${slot}:${x.id}" ${have < x.price ? 'disabled' : ''}>${x.price.toLocaleString()}</button>`;
      return `<div class="item">${sw}<div class="txt"><h3>${x.name}</h3>${x.about ? `<p>${x.about}</p>` : ''}</div>${btn}</div>`;
    }).join('')).join('');
  }
}
$('shopList').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || b.disabled) return;
  A.init();
  const price = b.dataset.up ? nextPrice(b.dataset.up) : 0;
  if (b.dataset.up && buyUpgrade(b.dataset.up)) { track('upgrade_bought', { upgrade_id: b.dataset.up, new_level: level(b.dataset.up), price, from: shopFrom }); A.tone(783.99, .25, 'triangle', .1); A.tone(1174.66, .4, 'triangle', .08); buzz('success'); }
  if (b.dataset.shield && buyShield()) { track('upgrade_bought', { upgrade_id: 'shield_charge', new_level: shields(), price: shieldPrice() - 25, from: shopFrom }); A.tone(587, .3, 'triangle', .1, 1174); buzz('success'); if (S) paintShieldStock(); }
  if (b.dataset.look) { const [slot, id] = b.dataset.look.split(':'), had = owns(slot, id); if (chooseLook(slot, id)) { if (!had) track('look_bought', { look_id: slot + ':' + id, price: LOOKS[slot].find(x => x.id === id).price }); A.tone(659.25, .3, 'triangle', .09, 987.77); buzz('light'); } }
  if (S && b.dataset.look) S.trailT = trailTime();
  paintShop();
});
$('tabUp').addEventListener('click', () => { shopTab = 'up'; paintShop(); $('shopList').scrollTop = 0; });
$('tabLooks').addEventListener('click', () => { shopTab = 'looks'; paintShop(); $('shopList').scrollTop = 0; });
$('shopDone').addEventListener('click', closeShop);
$('shopLink').addEventListener('click', () => { A.init(); openShop('menu'); });
$('overShop').addEventListener('click', () => openShop('over'));

/* ---------- leaderboards: highest level reached and most embers gathered, all-time ---------- */
// sends your bests (both boards keep each player's best, and run.js holds off repeats)
function postBests(secs = 60) {
  postScore('level', store.get('level', 1), secs);
  postScore('embers', store.get('lantern', 0), secs);
}
let boardTab = 'level', boardReq = 0;
const esc = t => String(t).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const boardScore = (mode, n) => mode === 'level' ? levelLabel(n) : n.toLocaleString();
function openBoard() {
  postBests();
  $('menu').classList.remove('on'); $('board').classList.add('on'); $('boardDone').focus({ preventScroll: true });
  paintBoard();
}
async function paintBoard() {
  const mode = boardTab, req = ++boardReq;
  $('tabLevel').classList.toggle('on', mode === 'level'); $('tabEmbers').classList.toggle('on', mode === 'embers');
  $('tabLevel').setAttribute('aria-selected', mode === 'level'); $('tabEmbers').setAttribute('aria-selected', mode === 'embers');
  $('boardList').innerHTML = '<li class="note">Loading…</li>';
  const r = await topScores(mode);
  if (req !== boardReq) return;
  if (!r) { $('boardList').innerHTML = '<li class="note">The leaderboard can\'t be reached right now.</li>'; return; }
  const row = (e, me) => `<li class="${me ? 'me' : ''}"><span class="rk">${e.rank ?? '–'}</span><span class="nm">${esc(e.username || 'Player')}${me ? ' (you)' : ''}</span><span class="sc">${boardScore(mode, e.score)}</span></li>`;
  const meId = r.me && r.me.profileId;
  let html = r.top.map(e => row(e, meId && e.profileId === meId)).join('');
  if (r.me && !r.top.some(e => e.profileId === meId)) html += '<li class="gap">⋯</li>' + row(r.me, true);
  if (!r.top.length) html = `<li class="note">No scores yet. ${mode === 'level' ? 'Clear a level' : 'Gather some embers'} to be first!</li>`;
  $('boardList').innerHTML = html;
}
$('boardLink').addEventListener('click', () => { A.init(); openBoard(); });
$('tabLevel').addEventListener('click', () => { boardTab = 'level'; paintBoard(); });
$('tabEmbers').addEventListener('click', () => { boardTab = 'embers'; paintBoard(); });
$('boardDone').addEventListener('click', () => { $('board').classList.remove('on'); $('menu').classList.add('on'); paintMenu(); });

/* ---------- new shadow introductions ---------- */
// how many loops a kind takes right now, when that's more than one (the dots above it count down)
const dexLevel = () => S && S.level ? S.level : store.get('level', 1);
const loopNote = k => { const n = loopsFor(k, dexLevel()); return n > 1 && n > (KINDS[k].hp || 1) ? ` It now takes ${n} loops: the dots above it show how many are left.` : ''; };
let introKind = null;
function showIntro(kind) {
  const K = KINDS[kind];
  store.set('seen', [...new Set([...seen(), kind])]);
  // the first one arrives from a little way off, in plain view once you close the card
  if (!S.tut) {
    const a = Math.random() * TAU;
    S.shadows.push(makeShadow(kind, { x: S.p.x + Math.cos(a) * 330, y: S.p.y + Math.sin(a) * 330 }));
  }
  introKind = kind; mode = 'intro'; ptr.down = false;
  $('introName').textContent = K.label[0].toUpperCase() + K.label.slice(1);
  $('introText').textContent = K.about + loopNote(kind);
  $('intro').classList.add('on'); $('introOk').focus({ preventScroll: true });
  A.tone(392, .5, 'triangle', .08, 523.25); buzz('medium');
}
function closeIntro() {
  if (mode !== 'intro') return;
  mode = 'play'; introKind = null; $('intro').classList.remove('on');
}
function drawIntro() { drawPortrait($('introCv'), introKind, true); }
// a shadow's picture: its body, rim, shape and blinking eyes, sized to the canvas
function drawPortrait(cv, kind, halo) {
  const c = cv.getContext('2d'), K = KINDS[kind], s = cv.width, m = s / 2, introKind = kind;
  const r = halo ? Math.min(s * .22, (K.r[0] + K.r[1]) * 1.6 * s / 320) : s * (kind === "brute" || kind === "hollow" ? .34 : .28);
  c.clearRect(0, 0, s, s);
  if (halo) {
    const g = c.createRadialGradient(m, m, 0, m, m, m);
    g.addColorStop(0, `rgba(${K.eye},.22)`); g.addColorStop(1, `rgba(${K.eye},0)`); c.fillStyle = g; c.fillRect(0, 0, s, s);
  }
  c.fillStyle = 'rgba(1,1,8,.92)';
  for (let k = 0; k < 3; k++) {
    const a = clock * 1.6 + k * 2.1;
    c.beginPath(); c.arc(m + Math.cos(a) * r * .28, m + Math.sin(a * 1.3) * r * .28, r * .82, 0, TAU); c.fill();
  }
  c.strokeStyle = `rgba(${K.rim},.6)`; c.lineWidth = (introKind === 'brute' ? 6 : 3) * s / 320; c.beginPath(); c.arc(m, m, r * 1.05, 0, TAU); c.stroke();
  drawSilhouette(c, introKind, m, m, r, 0, clock, K.rim, K.eye, 1);
  const blink = Math.sin(clock * 1.3) > .96 ? .12 : 1, sp = r * .26, er = r * .09;
  c.fillStyle = `rgb(${K.eye})`;
  const pts = [[-sp, -r * .1], [sp, -r * .1]]; if (introKind === 'brute') pts.push([0, -r * .36]);
  for (const [x, y] of pts) { c.beginPath(); c.ellipse(m + x, m + y, er, er * blink, 0, 0, TAU); c.fill(); }
}

/* ---------- the shadows you've met, with their pictures (from the pause menu) ---------- */
const DEX = Object.keys(KINDS).filter(k => k !== 'splitling');
const cap1 = t => t[0].toUpperCase() + t.slice(1);
let dexBack = 'pause';
function openShadows(from) {
  dexBack = from;
  const met = new Set(seen());
  $('metCount').textContent = `${DEX.filter(k => met.has(k)).length} of ${DEX.length} met`;
  $('dex').innerHTML = DEX.map(k => met.has(k)
    ? `<li style="--eye:${KINDS[k].eye}"><div class="pic"><span class="pips" aria-label="${loopsFor(k, dexLevel())} loops">${'<i></i>'.repeat(loopsFor(k, dexLevel()))}</span><canvas width="152" height="152" data-kind="${k}"></canvas></div><div><h3>${cap1(KINDS[k].label)}</h3><p>${KINDS[k].about}${loopNote(k)}</p></div></li>`
    : `<li class="locked" style="--eye:255,255,255"><div class="pic"><span class="pips"></span><canvas width="152" height="152"></canvas></div><div><h3>???</h3><p>Not met yet. Keep playing to find it.</p></div></li>`).join('');
  $(from).classList.remove('on'); $('shadows').classList.add('on'); $('shadows').scrollTop = 0;
  paintDex(); $('shadowsDone').focus({ preventScroll: true });
}
function paintDex() { for (const cv of $('dex').querySelectorAll('canvas[data-kind]')) drawPortrait(cv, cv.dataset.kind, false); }
$('shadowsLink').addEventListener('click', () => openShadows('pause'));
$('shadowsDone').addEventListener('click', () => { $('shadows').classList.remove('on'); $(dexBack).classList.add('on'); });

/* ---------- screen layout: drag the HUD pieces around, pinch or slide to resize, fade them ---------- */
// Saved as `hud`: { tall: {...}, wide: {...} } (portrait and landscape keep their own layouts). Each piece
// keeps its center as a fraction of the screen (x, y), a size (s) and an opacity (a), all optional.
const HUD_EL = { bar: ['hudBar', 'Light bar'], icons: ['hudBtns', 'Sound and pause'], goals: ['bounty', 'Goals'],
  pulse: ['pulse', 'Pulse'], shield: ['shieldBtn', 'Shield'], boss: ['bossbar', 'Boss bar'] };
const SIZE_MIN = .6, SIZE_MAX = 1.8, ALPHA_MIN = .25;
const hudKey = () => innerWidth > innerHeight ? 'wide' : 'tall';
let hudLay = {};
function loadHud() { hudLay = JSON.parse(JSON.stringify(store.get('hud', {})[hudKey()] || {})); placeHud(); }
function placeHud() {
  for (const [id, [el]] of Object.entries(HUD_EL)) {
    const e = $(el), o = hudLay[id] || {}, st = e.style, free = o.x !== undefined;
    e.classList.add('ed'); e.classList.toggle('free', free);
    st.left = free ? `${o.x * innerWidth}px` : ''; st.top = free ? `${o.y * innerHeight}px` : '';
    st.right = st.bottom = free ? 'auto' : '';
    st.translate = free ? '-50% -50%' : '';
    st.scale = o.s && o.s !== 1 ? String(o.s) : '';
    if (el === 'bounty' || el === 'bossbar') st.setProperty('--a', o.a ?? 1); else st.opacity = o.a ?? '';
  }
}
loadHud();
let hudKeyNow = hudKey();
addEventListener('resize', () => { if (edit) placeHud(); else if (hudKey() !== hudKeyNow) { hudKeyNow = hudKey(); loadHud(); } else placeHud(); });

let edit = null;
function openEdit() {
  edit = { sel: null, backup: JSON.stringify(hudLay), drag: null, pinch: null, pts: new Map() };
  document.body.classList.add('editing');
  $('settings').classList.remove('on'); $('hud').classList.add('on'); $('bounty').classList.remove('hold');
  $('bossbar').classList.add('on'); if (!S.boss) { $('bossName').textContent = 'Boss'; $('bossHp').style.width = '70%'; }
  paintGoals(true);
  // nothing to show yet (the tutorial, or the menu before a level): a sample so you can place it
  if (!$('bounty').classList.contains('on')) {
    $('gline').innerHTML = '<span class="gcur"><b>☆</b><span>Dispel 3 wisps <em>0/3</em></span></span><span class="gem"><i class="eye"></i>12/40</span>';
    $('bounty').dataset.html = ''; $('bounty').style.setProperty('--fill', .3);
    $('bounty').classList.add('on');
  }
  $('hudEdit').classList.add('on'); paintEdit();
}
function closeEdit(save) {
  if (!edit) return;
  if (save) { const all = store.get('hud', {}); all[hudKey()] = hudLay; store.set('hud', all); } else hudLay = JSON.parse(edit.backup);
  edit = null; placeHud();
  document.body.classList.remove('editing'); $('hudEdit').classList.remove('on');
  for (const [el] of Object.values(HUD_EL)) $(el).classList.remove('sel');
  $('bossbar').classList.toggle('on', !!S.boss && setBack === 'pause');
  if (S.boss) { $('bossName').textContent = S.boss.name; $('bossHp').style.width = (S.boss.s.hp / S.boss.hpMax * 100) + '%'; }
  if (setBack === 'pause') paintGoals(true); else ['hud', 'bounty'].forEach(id => $(id).classList.remove('on'));
  $('settings').classList.add('on');
}
function paintEdit() {
  const id = edit.sel, o = (id && hudLay[id]) || {};
  $('heSel').textContent = id ? HUD_EL[id][1] : 'Tap a control';
  $('heSize').disabled = $('heAlpha').disabled = !id;
  $('heSize').value = Math.round((o.s || 1) * 100); $('heSizeN').textContent = `${$('heSize').value}%`;
  $('heAlpha').value = Math.round((o.a ?? 1) * 100); $('heAlphaN').textContent = `${$('heAlpha').value}%`;
  for (const [k, [el]] of Object.entries(HUD_EL)) $(el).classList.toggle('sel', k === id);
}
// sets one piece's edits, dropping the ones back at their default
function setPiece(id, ch) {
  const o = { ...hudLay[id], ...ch };
  if (o.s === 1) delete o.s; if (o.a === 1) delete o.a;
  if (Object.keys(o).length) hudLay[id] = o; else delete hudLay[id];
  placeHud();
}
const pieceAt = t => { for (const [id, [el]] of Object.entries(HUD_EL)) if ($(el).contains(t)) return id; return null; };
// while editing, the HUD pieces take your touches instead of the game (capture phase, before their own handlers)
document.addEventListener('pointerdown', e => {
  if (!edit || $('hudEdit').contains(e.target)) return;
  e.stopPropagation(); e.preventDefault();
  edit.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  const d = edit.drag;
  // a second finger while dragging: pinch to resize
  if (d && !edit.pinch) {
    const a = edit.pts.get(d.pid);
    edit.pinch = { pid: e.pointerId, d0: Math.max(20, Math.hypot(e.clientX - a.x, e.clientY - a.y)), s0: (hudLay[d.id] || {}).s || 1 };
    return;
  }
  const id = pieceAt(e.target);
  edit.sel = id; paintEdit();
  if (!id) return;
  const r = $(HUD_EL[id][0]).getBoundingClientRect();
  edit.drag = { id, pid: e.pointerId, x0: e.clientX, y0: e.clientY, cx: r.left + r.width / 2, cy: r.top + r.height / 2, moved: false };
}, true);
addEventListener('pointermove', e => {
  if (!edit || !edit.pts.has(e.pointerId)) return;
  edit.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  const d = edit.drag; if (!d) return;
  if (edit.pinch) {
    const a = edit.pts.get(d.pid), b = edit.pts.get(edit.pinch.pid);
    const s = clamp(edit.pinch.s0 * Math.hypot(a.x - b.x, a.y - b.y) / edit.pinch.d0, SIZE_MIN, SIZE_MAX);
    setPiece(d.id, { s: Math.round(s * 20) / 20 }); paintEdit();
    return;
  }
  if (e.pointerId !== d.pid) return;
  const dx = e.clientX - d.x0, dy = e.clientY - d.y0;
  if (!d.moved && Math.hypot(dx, dy) < 4) return;
  d.moved = true;
  setPiece(d.id, { x: clamp((d.cx + dx) / innerWidth, .03, .97), y: clamp((d.cy + dy) / innerHeight, .03, .97) });
}, true);
const editUp = e => {
  if (!edit || !edit.pts.has(e.pointerId)) return;
  edit.pts.delete(e.pointerId);
  if (edit.pinch && (e.pointerId === edit.pinch.pid || e.pointerId === edit.drag?.pid)) edit.pinch = null;
  if (edit.drag && e.pointerId === edit.drag.pid) edit.drag = null;
};
addEventListener('pointerup', editUp, true); addEventListener('pointercancel', editUp, true);
// a tap on the pause or sound button while editing just selects it
document.addEventListener('click', e => { if (edit && !$('hudEdit').contains(e.target)) { e.stopPropagation(); e.preventDefault(); } }, true);
$('heSize').addEventListener('input', () => { if (edit.sel) { setPiece(edit.sel, { s: Number($('heSize').value) / 100 }); paintEdit(); } });
$('heAlpha').addEventListener('input', () => { if (edit.sel) { setPiece(edit.sel, { a: Math.max(ALPHA_MIN, Number($('heAlpha').value) / 100) }); paintEdit(); } });
$('heReset').addEventListener('click', () => { hudLay = {}; edit.sel = null; placeHud(); paintEdit(); });
$('heCancel').addEventListener('click', () => closeEdit(false));
$('heDone').addEventListener('click', () => closeEdit(true));
$('heFlip').addEventListener('click', () => $('hudEdit').classList.toggle('low'));

/* ---------- settings ---------- */
let setBack = 'menu';
function paintHints() {
  const on = store.get('hints', true);
  for (const [id, v] of [['hintsOn', true], ['hintsOff', false]]) { $(id).classList.toggle('on', on === v); $(id).setAttribute('aria-checked', on === v); }
  for (const [id, v] of [['gfxHigh', false], ['gfxLow', true]]) { $(id).classList.toggle('on', LOWG === v); $(id).setAttribute('aria-checked', LOWG === v); }
}
for (const [id, v] of [['gfxHigh', false], ['gfxLow', true]]) $(id).addEventListener('click', () => { if (LOWG !== v) track('setting_changed', { setting: 'graphics', value: v ? 'low' : 'high' }); LOWG = v; store.set('gfx', v ? 'low' : 'high'); resize(); paintHints(); buzz('light'); });
for (const [id, v] of [['hintsOn', true], ['hintsOff', false]]) $(id).addEventListener('click', () => { store.set('hints', v); if (!v && S && !S.tut) S.guide = null; paintHints(); buzz('light'); });
function openSettings(from) {
  setBack = from; paintHints();
  $(from).classList.remove('on'); $('settings').classList.add('on'); $('settingsDone').focus({ preventScroll: true });
}
$('editLayout').addEventListener('click', openEdit);
$('resetLayout').addEventListener('click', () => {
  const all = store.get('hud', {}); delete all[hudKey()]; store.set('hud', all); loadHud();
  say(S.p.x, S.p.y - 40, 'Layout reset', '255,236,190'); buzz('light');
});
$('settingsLink').addEventListener('click', () => { A.init(); openSettings('menu'); });
$('pauseSettings').addEventListener('click', () => openSettings('pause'));
$('settingsDone').addEventListener('click', () => {
  $('settings').classList.remove('on'); $(setBack).classList.add('on');
  if (setBack === 'pause') paintGoals(); else paintMenu();
});

/* ---------- tutorial ---------- */
// a spot offset from you, kept inside the arena
const nearYou = (dx, dy) => { const o = { x: S.p.x + dx, y: S.p.y + dy }; keepIn(o, 40); return o; };
const TUT = [
  { text: 'Drag anywhere to move. Wherever you touch becomes your joystick.', done: () => S.tut.dist > 280 },
  { text: 'Absorb embers to stay lit. Your glow is your light and your life, and it slowly fades.', hint: true,
    enter() { for (let i = 0; i < 6; i++) { const a = i / 6 * TAU, d = 110 + i * 22; S.embers.push({ ...nearYou(Math.cos(a) * d, Math.sin(a) * d), type: 'amber', v: 6, ph: Math.random() * TAU }); } },
    done: () => S.tut.n >= 5 },
  { text: 'Draw a loop around the wisp to dispel it. Don\'t let it touch you: every hit costs light.', intro: 'wisp',
    enter() { const s = makeShadow('wisp', { x: S.p.x + 240, y: S.p.y - 60 }); s.base = 42; S.shadows.push(s); },
    done: () => S.kills >= 1 },
  // close calls: two wisps come straight at you; let each one brush past without touching
  { text: 'Close calls give bonus light. Let a wisp come close, then slip past it without touching.', need: 2,
    enter() {
      Object.assign(S.tut, { c0: S.close, k0: S.kills, wait: 0 });
      for (let i = 0; i < 2; i++) tutWisp(-Math.PI / 2 + (i ? .9 : -.9));
    },
    // snuffing them by accident shouldn't strand you: replacements drift in, with a reminder to let them pass
    tick(dt) {
      if (S.kills > S.tut.k0) { S.tut.k0 = S.kills; say(S.p.x, S.p.y - 52, 'Let them pass this time', RGB.amber); }
      if (S.shadows.filter(s => s.kind === 'wisp').length >= 2) { S.tut.wait = 0; return; }
      if ((S.tut.wait += dt) > .8) { S.tut.wait = 0; tutWisp(Math.random() * TAU); }
    },
    count: () => S.close - S.tut.c0,
    done: () => S.close - S.tut.c0 >= 2 || S.tut.t > 30 },
  { text: 'Grab the cyan ember, then tap Pulse to push the shadows back.',
    enter() { S.embers.push({ ...nearYou(140, 40), type: 'cyan', v: 6, ph: 0 }); },
    done: () => S.tut.pulsed },
  { text: 'Tap Shield to block hits for a moment. It recharges on its own.',
    enter() { S.tut.shielded = false; tutWisp(.6); tutWisp(2.5); },
    done: () => S.tut.shielded && S.shield <= 0 },
  tutMove('eight', 'Moves pay extra embers! Draw a small loop, then follow the dashed outline to make a figure 8. Worth 25 embers.'),
  tutMove('clover3', 'Now a three-leaf clover: three small loops, all crossing at one point. Follow the outline. Worth 100 embers!'),
  tutMove('clover4', 'The big one: a four-leaf clover. Four loops around one point. Worth 250 embers!'),
  // the goal bar: one goal at a time, each paying embers toward the level's target
  { text: 'Levels have goals, one at a time, shown in the bar at the top. Each goal pays embers. Gather enough embers (the count on the right) to clear the level.', low: true,
    enter() {
      S.goals = []; S.target = 40; S.tBase = S.absorbed;
      nextGoal(makeGoal('set', 0)); paintGoals();
    },
    done: () => S.tut.t > 8 },
  { text: 'You are ready. Stay bright, and loop the dark.', done: () => S.tut.t > 2.6 }
];
// a practice step for a move: no shadows, the guide always shows this move, and a short pause after
// landing it to scoop up the embers. Gives up after a minute so nobody gets stuck.
function tutMove(type, text) {
  return {
    text,
    enter() {
      for (const s of S.shadows) S.bursts.push({ x: s.x, y: s.y, life: .7, r: s.r, rgb: KINDS[s.kind].eye });
      S.shadows = []; S.guide = null; S.loopLog = [];
      Object.assign(S.tut, { move: type, landed: null, at: 0 });
    },
    tick(dt) { if (S.tut.landed === type) S.tut.at += dt; },
    done: () => S.tut.at > 2.4 || S.tut.t > 60
  };
}
// a wisp that comes straight for you from a little way off
function tutWisp(a) {
  const s = makeShadow('wisp', nearYou(Math.cos(a) * 240, Math.sin(a) * 240));
  s.base = 72; s.stun = 0; S.shadows.push(s);
}
function tutStep(i) {
  if (i >= TUT.length) { tutorial(TUT.length); finishTutorial(); return; }
  tutorial(i);
  const st = TUT[i];
  Object.assign(S.tut, { step: i, t: 0, n: 0 });
  if (S.goals && S.goals.length) { S.goals = []; S.target = 0; paintGoals(); }
  $('tipText').textContent = st.text; $('tip').classList.add('on'); $('tip').classList.toggle('low', !!st.low);
  $('hud').classList.toggle('hint', !!st.hint);
  if (st.enter) st.enter();
  if (i > 0) { A.tone(783.99, .3, 'triangle', .08); buzz('light'); }
  if (st.intro && !seen().includes(st.intro)) showIntro(st.intro);
}
function tutTick(dt) {
  const t = S.tut; if (t.step < 0) return;
  t.t += dt;
  const st = TUT[t.step];
  if (st.tick) st.tick(dt);
  // steps with a goal count up in the tip, so a close call reads as progress
  if (st.count) {
    const n = Math.min(st.need, st.count()), txt = `${st.text} ${n}/${st.need}`;
    if ($('tipText').textContent !== txt) $('tipText').textContent = txt;
  }
  if (st.done()) tutStep(t.step + 1);
}
function finishTutorial() {
  // the first time through, move hints switch off now that you've practised (Settings turns them back on)
  const first = !store.get('tutorial', false);
  if (first) {
    if (S.tut.step < TUT.length - 1) track('tutorial_skipped', { step: Math.max(0, S.tut.step) });
    if (!store.get('fmarks', []).includes('tc')) { track('tutorial_complete'); store.set('fmarks', [...store.get('fmarks', []), 'tc']); }
  }
  ftue('ftue_tutorial_done');
  if (first) store.set('hints', false);
  store.set('tutorial', true); store.set('seen', [...new Set([...seen(), 'wisp'])]);
  $('tip').classList.remove('on', 'low'); $('hud').classList.remove('hint');
  bank(); startLevel(store.get('level', 1));
  if (first) notice('Move hints are now off.', 'You can turn them back on any time in Settings.', 3, 7);
}
// a short message near the bottom of the screen, shown after a delay for a few seconds
let noticeT = 0;
function notice(text, sub, delay, secs) {
  clearTimeout(noticeT);
  noticeT = setTimeout(() => {
    $('notice').innerHTML = `${text}<small>${sub}</small>`; $('notice').classList.add('on');
    noticeT = setTimeout(() => $('notice').classList.remove('on'), secs * 1000);
  }, delay * 1000);
}
let bannerT = 0;
function banner(sub, name) {
  $('bnSub').textContent = sub; $('bnName').textContent = name; $('banner').classList.add('on'); $('bounty').classList.add('hold');
  clearTimeout(bannerT); bannerT = setTimeout(() => { $('banner').classList.remove('on'); setTimeout(() => $('bounty').classList.remove('hold'), 450); }, 2400);
}
function levelClear() {
  track('level_complete', { level_id: levelLabel(S.level), level_number: S.level, stars: S.stars, goals: S.gDone || 0, time_elapsed_sec: Math.round(S.t), embers: S.absorbed, revived: !!S.revived });
  if (S.level <= 2) ftue('ftue_level_' + S.level + '_cleared'); else if (S.level === 3) ftue('ftue_complete');
  store.set('level', Math.max(store.get('level', 1), S.level + 1));
  // embers go into your lantern now; 2 or 3 goals done pay a bonus on top
  bank();
  const bonus = STAR_BONUS[S.stars];
  if (bonus) { addEmbers(bonus); store.set('lantern', store.get('lantern', 0) + bonus); }
  postBests(S.t); paintStoreBtns();
  journeyAdd();
  say(S.p.x, S.p.y - 60, `${levelLabel(S.level)} clear ${stars()}`, RGB.amber);
  if (bonus) say(S.p.x, S.p.y - 34, `+${bonus} star bonus`, RGB.amber);
}
/* ---------- the door and the zip: through the door, across the dark, into the next circle ---------- */
// the door is DOOR_W either side of its middle; the next circle sits GAP beyond this one
const DOOR_W = 110, GAP = 760, ZIP_SECS = 1.4;
function startZip() {
  if (S.zip) return;
  const ux = Math.cos(S.door.a), uy = Math.sin(S.door.a);
  levelClear();
  S.zip = { ux, uy, t: 0, x0: S.p.x, y0: S.p.y, x1: CX + ux * (ARENA + GAP + 30), y1: CX + uy * (ARENA + GAP + 30) };
  mode = 'zip'; ptr.down = false;
  ['bounty', 'cleared', 'bossbar', 'pulse', 'shieldBtn'].forEach(id => $(id).classList.remove('on'));
  A.tone(392, 1.1, 'triangle', .1, 1568); buzz('success');
}
function zipUpdate(dt) {
  const z = S.zip; z.t += dt; S.t += dt;
  const k = Math.min(1, z.t / ZIP_SECS), e = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
  S.p.x = z.x0 + (z.x1 - z.x0) * e; S.p.y = z.y0 + (z.y1 - z.y0) * e;
  for (const t of S.texts) { t.y -= 30 * dt; t.life -= dt * .9; }
  S.texts = S.texts.filter(t => t.life > 0);
  for (const s of S.shadows) s.stun = Math.max(s.stun, 1);
  if (z.t < ZIP_SECS) return;
  // an interstitial ad plays after every third level, before the next circle starts
  const n = S.level + 1, go = () => startLevel(n, { ux: z.ux, uy: z.uy });
  mode = 'arrive';
  if (S.level % 3 === 0) showAd(interstitialAd, go, 'level_transition', 'interstitial'); else go();
}
// the levels you've cleared since you started playing, each with the path you drew there (for the pause map)
let journey = [];
function journeyAdd() {
  journey.push({ n: S.level, world: S.world, a: S.door.a, route: S.route.slice() });
  if (journey.length > 12) journey.shift();
}
// the pause map: your circles in a chain, joined where you zipped from one to the next
// the map zooms and pans: pinch or scroll to zoom, drag to look around, double-tap to reset
const tv = { z: 1, x: 0, y: 0, pts: new Map(), pinch: null, tap: 0 };
function tripPoint(e) { const r = $('trip').getBoundingClientRect(), k = $('trip').width / r.width; return { x: (e.clientX - r.left) * k, y: (e.clientY - r.top) * k }; }
function tripZoom(f, at) {
  const z = clamp(tv.z * f, 1, 10); f = z / tv.z;
  tv.x = at.x - (at.x - tv.x) * f; tv.y = at.y - (at.y - tv.y) * f; tv.z = z;
  if (z === 1) tv.x = tv.y = 0;
  drawTrip();
}
$('trip').addEventListener('pointerdown', e => {
  e.stopPropagation(); $('trip').setPointerCapture(e.pointerId);
  tv.pts.set(e.pointerId, tripPoint(e));
  if (tv.pts.size === 2) { const [a, b] = [...tv.pts.values()]; tv.pinch = Math.hypot(a.x - b.x, a.y - b.y); }
  const now = performance.now();
  if (tv.pts.size === 1 && now - tv.tap < 300) { tv.z = 1; tv.x = tv.y = 0; drawTrip(); }
  tv.tap = now;
});
$('trip').addEventListener('pointermove', e => {
  if (!tv.pts.has(e.pointerId)) return;
  const was = tv.pts.get(e.pointerId), q = tripPoint(e); tv.pts.set(e.pointerId, q);
  if (tv.pts.size === 2 && tv.pinch) {
    const [a, b] = [...tv.pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
    tripZoom(d / tv.pinch, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }); tv.pinch = d;
  } else if (tv.pts.size === 1 && tv.z > 1) { tv.x += q.x - was.x; tv.y += q.y - was.y; drawTrip(); }
});
const tripUp = e => { tv.pts.delete(e.pointerId); if (tv.pts.size < 2) tv.pinch = null; };
$('trip').addEventListener('pointerup', tripUp); $('trip').addEventListener('pointercancel', tripUp);
$('trip').addEventListener('wheel', e => { e.preventDefault(); tripZoom(e.deltaY < 0 ? 1.2 : 1 / 1.2, tripPoint(e)); }, { passive: false });
function drawTrip() {
  const cv = $('trip'), c = cv.getContext('2d'), W2 = cv.width, H2 = cv.height;
  c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, W2, H2);
  c.setTransform(tv.z, 0, 0, tv.z, tv.x, tv.y);
  const Z = tv.z;
  const all = [...journey, { n: S.level, world: S.world, a: null, route: S.route, cur: true }];
  const step = 2 * ARENA + GAP, pts = [{ x: 0, y: 0 }];
  for (let i = 0; i < all.length - 1; i++) pts.push({ x: pts[i].x + Math.cos(all[i].a) * step, y: pts[i].y + Math.sin(all[i].a) * step });
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const q of pts) { x0 = Math.min(x0, q.x - ARENA); y0 = Math.min(y0, q.y - ARENA); x1 = Math.max(x1, q.x + ARENA); y1 = Math.max(y1, q.y + ARENA); }
  const pad = 24, k = Math.min((W2 - pad * 2) / (x1 - x0), (H2 - pad * 2) / (y1 - y0));
  const mx = W2 / 2 - (x0 + x1) / 2 * k, my = H2 / 2 - (y0 + y1) / 2 * k, r = ARENA * k;
  // the zips between circles
  c.lineWidth = 2.5 / Z; c.strokeStyle = 'rgba(255,210,122,.7)'; c.setLineDash([4 / Z, 6 / Z]);
  for (let i = 0; i < pts.length - 1; i++) {
    const u = { x: Math.cos(all[i].a), y: Math.sin(all[i].a) };
    c.beginPath(); c.moveTo(mx + (pts[i].x + u.x * ARENA) * k, my + (pts[i].y + u.y * ARENA) * k);
    c.lineTo(mx + (pts[i + 1].x - u.x * ARENA) * k, my + (pts[i + 1].y - u.y * ARENA) * k); c.stroke();
  }
  c.setLineDash([]);
  all.forEach((L, i) => {
    const x = mx + pts[i].x * k, y = my + pts[i].y * k, WB = WORLDS[L.world];
    c.save(); c.beginPath(); c.arc(x, y, r, 0, TAU); c.fillStyle = `rgb(${WB.bg})`; c.fill(); c.clip();
    c.strokeStyle = L.cur ? 'rgba(255,214,140,.95)' : 'rgba(255,200,110,.7)'; c.lineWidth = 2.2 / Z; c.lineJoin = 'round'; c.beginPath();
    L.route.forEach((q, j) => { const qx = x + (q.x - CX) * k, qy = y + (q.y - CX) * k; if (j) c.lineTo(qx, qy); else c.moveTo(qx, qy); }); c.stroke();
    c.restore();
    c.strokeStyle = L.cur ? 'rgba(255,236,190,.9)' : `rgba(${WB.dust},.6)`; c.lineWidth = (L.cur ? 2.5 : 1.5) / Z;
    c.beginPath(); c.arc(x, y, r, 0, TAU); c.stroke();
    c.fillStyle = L.cur ? '#fff6dc' : 'rgba(255,255,255,.75)'; c.font = `700 ${Math.round(Math.max(14, Math.min(22, r * .35)) / Z * 10) / 10}px Nunito, sans-serif`;
    c.textAlign = 'center'; c.fillText(L.n ? levelLabel(L.n) : 'Tutorial', x, y - r - 6 < 16 ? y + r + 20 : y - r - 6);
    // where you are now
    if (L.cur) {
      const px = x + (S.p.x - CX) * k, py = y + (S.p.y - CX) * k, pr = 12 / Z, g = c.createRadialGradient(px, py, 0, px, py, pr);
      g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(1, 'rgba(255,200,110,0)');
      c.fillStyle = g; c.beginPath(); c.arc(px, py, pr, 0, TAU); c.fill();
    }
  });
}
// rewarded continue: the ad must finish to earn it; where the host has no ads, the one continue is free
async function tryRevive() {
  if (!adsAvailable()) { revive(); return; }
  $('revive').disabled = true;
  const earned = await showAd(rewardedAd, null, 'continue', 'rewarded') === 'earned';
  $('revive').disabled = false;
  if (earned) { track('ad_reward_granted', { placement: 'continue', reward_id: 'revive' }); revive(); }
  else { mode = 'over'; $('overMeta').textContent = 'No ad was available. Try again in a moment.'; }
}
function revive() {
  S.revived = true; S.dying = 0; S.g = 50; S.inv = 3; S.hit = 0;
  for (const s of S.shadows) {
    const dx = s.x - S.p.x, dy = s.y - S.p.y, d = Math.hypot(dx, dy) || 1;
    if (d < 450) { s.stun = 3; s.vx = dx / d * 380; s.vy = dy / d * 380; s.near = false; }
  }
  S.rings.push({ x: S.p.x, y: S.p.y, r: 10, max: 420, life: 1 });
  mode = 'play'; M.mode = 'play'; if (A.ac) A.filter.frequency.setTargetAtTime(6000, A.ac.currentTime, .2);
  $('over').classList.remove('on'); $('hud').classList.add('on'); $('shieldBtn').classList.add('on');
  say(S.p.x, S.p.y - 40, 'Back from the dark', RGB.amber);
}
// the host draws the ad; the music ducks while it plays and the game carries on whatever the result
async function showAd(play, then, placement, type) {
  mode = 'ad';
  if (A.music) A.music.gain.setTargetAtTime(0, A.ac.currentTime, .1);
  track('ad_requested', { placement, type });
  let result = false;
  try { result = await play(); } finally {
    if (A.music) A.music.gain.setTargetAtTime(.5, A.ac.currentTime, .1);
  }
  if (result === 'not_ready' || result === 'error') track('ad_failed', { placement, type, reason: result });
  else track('ad_shown', { placement, type, result });
  if (then) then();
  return result;
}

function pulse() {
  if (mode !== 'play' || S.charges <= 0 || S.dying) return;
  const pr = stat('pulse').r;
  S.charges--; S.rings.push({ x: S.p.x, y: S.p.y, r: 10, max: pr - 10, life: 1 });
  for (const s of S.shadows) {
    const dx = s.x - S.p.x, dy = s.y - S.p.y, d = Math.hypot(dx, dy) || 1;
    if (d < pr) { s.stun = 3; s.vx = dx / d * 360; s.vy = dy / d * 360; s.near = false; }
  }
  A.tone(220, .6, 'sine', .2, 880); buzz([20, 30, 20]);
  if (S.tut) S.tut.pulsed = true;
}
// the shield: a bubble that bounces shadows off; it recharges on its own
function raiseShield() {
  if (mode !== 'play' || S.dying || S.shield > 0) return;
  const v = stat('shield');
  if (S.shieldCd > 0) {
    if (S.tut || !useShield()) return;
    S.shield = S.shieldDur = v.dur; paintShieldStock();
  } else { S.shield = S.shieldDur = v.dur; S.shieldCd = S.shieldCdMax = v.cd; }
  A.tone(440, .4, 'sine', .1, 1320); A.tone(660, .5, 'triangle', .05, 1760); buzz('medium');
  if (S.tut) S.tut.shielded = true;
}
const bubbleR = () => playerR() * 2.6 + 10;
// the little count on the shield button: activations you carry
function paintShieldStock() { const n = shields(); $('shieldStock').textContent = n ? '+' + n : ''; }

/* ---------- update ---------- */
function update(dt) {
  const p = S.p;
  S.t += dt;
  ['inv', 'hit', 'flash', 'magnet', 'gold', 'guard', 'tintT', 'comboT'].forEach(k => S[k] -= dt);
  if (S.tintT <= 0) S.tint = 'amber';
  S.vig = Math.max(0, S.vig - dt * 2.5);

  // movement: drag offset from center steers the spark
  let ax = 0, ay = 0;
  if (!S.dying) {
    if (ptr.down) {
      const dx = ptr.x - ptr.ox, dy = ptr.y - ptr.oy, d = Math.hypot(dx, dy);
      if (d > 6) { const k = Math.min(1, (d - 6) / 50); ax = dx / d * k; ay = dy / d * k; }
    }
    if (keys.has('arrowleft') || keys.has('a')) ax -= 1;
    if (keys.has('arrowright') || keys.has('d')) ax += 1;
    if (keys.has('arrowup') || keys.has('w')) ay -= 1;
    if (keys.has('arrowdown') || keys.has('s')) ay += 1;
    const m = Math.hypot(ax, ay); if (m > 1) { ax /= m; ay /= m; }
    if (m > 0 && !S.moved) { S.moved = true; S.texts = []; }
  }
  const MAX = 245 * (1 - .45 * S.chill), resp = Math.min(1, dt * 6), FLY = MAX * (tail() === 'comet' ? 1.1 : 1);
  p.vx += (ax * FLY - p.vx) * resp; p.vy += (ay * FLY - p.vy) * resp;
  p.x += p.vx * dt; p.y += p.vy * dt;
  // through the open door and on to the next circle
  if (S.door && !S.dying) {
    const d = Math.hypot(p.x - CX, p.y - CX), pa = Math.atan2(p.y - CX, p.x - CX), da = Math.atan2(Math.sin(pa - S.door.a), Math.cos(pa - S.door.a));
    if (d > ARENA - 45 && Math.abs(da) * ARENA < DOOR_W) { startZip(); return; }
  }
  // the edge stops you: drop the part of your speed that pushes outward
  const edge = keepIn(p, 20);
  if (edge) { const out = p.vx * edge.x + p.vy * edge.y; if (out > 0) { p.vx -= out * edge.x; p.vy -= out * edge.y; } }
  S.edge = clamp(1 - (ARENA - Math.hypot(p.x - CX, p.y - CX)) / 520, 0, 1);

  // glow fades faster the brighter you are (gently, and never out, in the tutorial)
  if (!S.dying) S.g -= (1.6 + S.g * .036) * dt * (S.tut ? .5 : stat('burn'));
  S.shield = Math.max(0, S.shield - dt); S.shieldCd = Math.max(0, S.shieldCd - dt);
  if (S.tut) S.g = Math.max(S.g, 22);
  S.peak = Math.max(S.peak, S.g);
  const R = lightR(), pr = playerR();
  S.shake = Math.max(0, S.shake - dt);
  // after a hit you stay red for 3s; then you send out a ring and the untouched count picks up again
  if (S.recover > 0 && (S.recover -= dt) <= 0) {
    S.recover = 0; S.mends.push({ x: p.x, y: p.y, life: 1 });
    A.tone(523.25, .25, 'triangle', .07, 1046.5); buzz('light');
  }
  for (const r of S.mends) r.life -= dt * 1.4;
  S.mends = S.mends.filter(r => r.life > 0);
  if (S.tut) S.tut.dist += Math.hypot(p.vx, p.vy) * dt;

  // trail, red when your light runs low
  const md = Math.hypot(p.x - S.last.x, p.y - S.last.y);
  if (md > 2 && !S.dying) {
    drawTrailBit(S.last.x, S.last.y, p.x, p.y, md);
    S.last.x = p.x; S.last.y = p.y;
    const rl = S.route[S.route.length - 1];
    if (!rl || Math.hypot(p.x - rl.x, p.y - rl.y) > 45) { S.route.push({ x: p.x, y: p.y }); if (S.route.length > 3000) S.route.splice(0, 1000); }
    S.bb.x0 = Math.min(S.bb.x0, p.x); S.bb.y0 = Math.min(S.bb.y0, p.y);
    S.bb.x1 = Math.max(S.bb.x1, p.x); S.bb.y1 = Math.max(S.bb.y1, p.y);
  }

  // lasso: closing a loop with your recent path snuffs every shadow inside it
  if (!S.dying) lasso();

  // embers
  const magR = stat('magnet'), sparkle = tail() === 'sparkle' && S.recover <= 0 && S.path.length > 2;
  if (!S.dying) for (let i = 0; i < S.embers.length; i++) {
    const e = S.embers[i]; if (e.gone) continue;
    if (e.drop) {
      const damp = Math.pow(.015, dt); e.x += e.vx * dt; e.y += e.vy * dt; e.vx *= damp; e.vy *= damp; keepIn(e, 30);
      if ((e.life -= dt) <= 0) { e.gone = true; continue; }
    }
    let dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy);
    // while you're red the magnet is off: only embers you run into are picked up
    if (S.recover > 0) { /* no pull */ }
    else if (S.magnet > 0 && d < R * 1.25 && d > 1) { const k = Math.min(d, 300 * dt); e.x += dx / d * k; e.y += dy / d * k; d -= k; }
    else if (d < magR && d > 1) { const k = Math.min(d, 170 * dt); e.x += dx / d * k; e.y += dy / d * k; d -= k; }
    if (d < pr + 11) collect(e, i);
    else if (sparkle) for (let k = 0; k < S.path.length; k += 2) { const q = S.path[k]; if (Math.abs(q.x - e.x) < 16 && Math.abs(q.y - e.y) < 16) { collect(e, i); break; } }
  }
  if (S.embers.some(e => e.gone)) S.embers = S.embers.filter(e => !e.gone);

  // shadows: more over time, and brighter light draws them from farther away
  // (the tutorial places its own shadows)
  const want = S.tut ? 0 : Math.round(Math.min(40, 7 + Math.floor(S.diff * 1.3) + Math.floor(S.t / 6)) * (S.boss && S.shadows.includes(S.boss.s) ? .6 : 1));
  while (S.shadows.length < want) S.shadows.push(makeShadow());
  const frost = tail() === 'frost' && S.path.length > 2;
  const aggro = R * 1.1 + 40, hunt = S.tut ? 0 : Math.min(70, (S.t + S.diff * 8) * .6);
  S.drain = 0;
  let chill = 0, veil = 0;
  for (let i = 0; i < S.shadows.length; i++) {
    let s = S.shadows[i];
    // far-off shadows re-form as whatever your current light attracts
    if (!S.tut && !s.boss && Math.hypot(p.x - s.x, p.y - s.y) > 1400) s = S.shadows[i] = makeShadow();
    s.stun -= dt; s.cool -= dt;
    if (S.clearT > 0) s.stun = Math.max(s.stun, .8);
    const dx = p.x - s.x, dy = p.y - s.y, d = Math.hypot(dx, dy) || 1;
    // a mimic sits still as an ember until you come near, then wakes and lunges
    if (s.disguised && d < 120 && !S.dying) {
      s.disguised = false; s.lunge = 1.4; s.stun = 0;
      S.bursts.push({ x: s.x, y: s.y, life: .7, r: s.r, rgb: KINDS.mimic.eye }); A.tone(240, .25, 'square', .06, 520);
    }
    s.lunge = Math.max(0, (s.lunge || 0) - dt);
    if (frost && !s.boss) for (let k = 0; k < S.path.length; k += 2) { const q = S.path[k]; if (Math.abs(q.x - s.x) < s.r + 6 && Math.abs(q.y - s.y) < s.r + 6) { s.frost = 2; break; } }
    if (s.frost > 0) s.frost -= dt;
    const spd = (s.frost > 0 ? .5 : 1) * (s.disguised ? 0 : s.kind === 'thorn' ? s.base : (s.base + hunt * (s.kind === 'brute' ? .4 : s.boss || s.kind === 'hollow' ? .3 : 1)) * (s.lunge > 0 ? 1.6 : 1));
    const aggroK = s.disguised ? 0 : s.kind === 'stalker' ? aggro * 1.35 : s.kind === 'leech' ? aggro + 120 : s.kind === 'drifter' ? aggro * .55 : aggro;
    if (s.stun > 0) { s.vx *= .94; s.vy *= .94; s.chasing = false; }
    else if (d < aggroK && !S.dying) {
      s.chasing = true; const k = Math.min(1, dt * 2.2);
      s.vx += (dx / d * spd * 1.15 - s.vx) * k; s.vy += (dy / d * spd * 1.15 - s.vy) * k;
    } else {
      s.chasing = false; s.a += (Math.random() - .5) * dt * 2.4; const k = Math.min(1, dt * 1.5);
      s.vx += (Math.cos(s.a) * spd * .45 - s.vx) * k; s.vy += (Math.sin(s.a) * spd * .45 - s.vy) * k;
    }
    // nothing outruns you: a shadow's own speed tops out at 80% of yours (a drifter's bob counts toward it).
    // Getting knocked back (while stunned) can still fling one faster.
    if (s.stun <= 0) {
      const v = Math.hypot(s.vx, s.vy), cap = MAX * .8 - (s.kind === 'drifter' ? 60 : 0);
      if (v > cap) { s.vx *= cap / v; s.vy *= cap / v; }
    }
    if (s.boss) bossPower(s, dt, dx, dy, d);
    s.x += s.vx * dt; s.y += s.vy * dt;
    // a drifter bobs along in waves on top of wherever it's heading
    if (s.kind === 'drifter') { s.x += Math.cos(S.t * 2.2 + s.ph) * 60 * dt; s.y += Math.sin(S.t * 1.7 + s.ph * 1.3) * 60 * dt; }
    // a flicker hops a short way every few seconds, toward you when it's hunting
    if (s.kind === 'flicker' && (s.blink -= dt) <= 0 && s.stun <= 0) {
      const a = s.chasing ? Math.atan2(dy, dx) + (Math.random() - .5) * 1.6 : Math.random() * TAU, hop = Math.min(110, Math.max(0, d - s.r - playerR() - 40));
      S.bursts.push({ x: s.x, y: s.y, life: .5, r: s.r, rgb: KINDS.flicker.eye });
      s.x += Math.cos(a) * hop; s.y += Math.sin(a) * hop; s.blink = 2 + Math.random() * 1.5;
      S.bursts.push({ x: s.x, y: s.y, life: .6, r: s.r, rgb: KINDS.flicker.eye }); A.tone(1400, .08, 'square', .025, 700);
    }
    // a cinder drips burning embers behind it
    if (s.kind === 'cinder' && (s.drip -= dt) <= 0 && Math.hypot(s.vx, s.vy) > 20) { s.drip = .18; if (S.hazards.length < 300) S.hazards.push({ x: s.x, y: s.y, life: 2.4 }); }
    // twins: one alone calls its twin back after a moment (a fresh pair forms at once)
    if (s.kind === 'twin' && !s.boss && !(s.partner && S.shadows.includes(s.partner)) && (s.lonely -= dt) <= 0) {
      const a = Math.random() * TAU, t2 = makeShadow('twin', { x: s.x + Math.cos(a) * 34, y: s.y + Math.sin(a) * 34 });
      t2.partner = s; s.partner = t2; s.lonely = t2.lonely = 3; t2.stun = .6; S.shadows.push(t2);
      S.bursts.push({ x: t2.x, y: t2.y, life: .7, r: t2.r, rgb: KINDS.twin.eye });
    }
    // shadows bounce off the edge
    const sn = keepIn(s, 30);
    if (sn) { const o = s.vx * sn.x + s.vy * sn.y; if (o > 0) { s.vx -= 2 * o * sn.x; s.vy -= 2 * o * sn.y; } s.a = Math.atan2(s.vy, s.vx); }
    if (S.dying) continue;

    if (s.kind === 'frostbite' && d < 125 && s.stun <= 0) chill = Math.max(chill, 1 - d / 125 * .5);
    if (s.kind === 'shroud' && d < 180 && s.stun <= 0) veil = Math.max(veil, 1 - d / 180);
    // brushing a thorn snags your trail and breaks the loop you were drawing
    if (s.kind === 'thorn' && !(S.guard > 0) && d < s.r + playerR() + 10 && S.path.length > 1 && (s.snag || 0) <= S.t) {
      S.path = [{ x: p.x, y: p.y, t: S.t }]; s.snag = S.t + .8;
      say(p.x, p.y - 40, 'Snagged!', KINDS.thorn.eye); A.tone(150, .2, 'sawtooth', .05, 90); buzz('light');
    }
    if (s.kind === 'leech' && d < 90 && s.stun <= 0 && S.shield <= 0) { S.g -= 7 * dt; S.drain = Math.max(S.drain, 1 - d / 90); s.tether = 1; }
    else s.tether = 0;
    const hitD = pr + s.r, nearD = hitD + 26;
    if (S.shield > 0 && d < bubbleR() + s.r && s.stun <= 0) {
      s.stun = 1.2; s.near = false; s.vx = -dx / d * 380; s.vy = -dy / d * 380;
      A.tone(700, .18, 'triangle', .07, 1100); buzz('light');
    } else if (d < hitD && S.inv <= 0 && s.stun <= 0 && S.clearT <= 0) {
      const dmg = s.boss ? 13 : Math.ceil(KINDS[s.kind].dmg / 2); S.g -= dmg; S.inv = .9; S.hit = .45; s.stun = 1.4; s.near = false;
      s.vx = -dx / d * 320; s.vy = -dy / d * 320; p.vx += dx / d * 280; p.vy += dy / d * 280;
      say(p.x, p.y - 26, `−${dmg}`, KINDS[s.kind].eye); A.tone(90, .35, 'sine', .35, 38); S.combo = 0;
      // a hit lands as a double thump and a shake, distinct from every other buzz
      buzz('heavy'); setTimeout(() => buzz('heavy'), 110); S.shake = .3;
      // the glow meter flashes red so the cost of a hit is easy to see
      $('hud').classList.remove('hurt'); void $('hud').offsetWidth; $('hud').classList.add('hurt');
      if (S.tut) { S.g = Math.max(S.g, 22); if (!S.tut.hurt) { S.tut.hurt = true; say(p.x, p.y - 48, 'Hits cost light', LOW); } }
      S.recover = 3; loseProgress(); if (!(S.guard > 0)) shatterTrail();
    }
    if (s.chasing && s.stun <= 0 && d < nearD && d >= hitD) s.near = true;
    if (s.near && d > nearD + 40) {
      s.near = false;
      if (s.cool <= 0) {
        const cb = stat('close'); s.cool = 2; S.g = Math.min(100, S.g + cb); S.close++; S.flash = .3;
        say(p.x, p.y - 30, `Close! +${cb}`, RGB.amber);
        A.tone(1318.5, .25, 'triangle', .1); A.tone(1975.5, .35, 'sine', .06); buzz(15);
        goalAdd('close', 1);
      }
    }
  }

  S.chill += (chill - S.chill) * Math.min(1, dt * 4);
  S.veil += (veil - S.veil) * Math.min(1, dt * 3);

  // a hollow pulls nearby embers in and swallows them, growing as it eats
  for (const h of S.shadows) {
    if (h.kind !== 'hollow') continue;
    for (let i = 0; i < S.embers.length; i++) {
      const e = S.embers[i]; if (e.gone) continue;
      const dx = h.x - e.x, dy = h.y - e.y, d = Math.hypot(dx, dy);
      if (d > 150) continue;
      if (d < h.r) { h.ate++; h.r = Math.min(h.r0 + 12, h.r0 + h.ate * .5); if (e.drop) e.gone = true; else S.embers[i] = makeEmber(false); continue; }
      const k = Math.min(d, 80 * dt); e.x += dx / d * k; e.y += dy / d * k;
    }
  }
  // cinder embers burn while they last; crossing them costs light
  for (const hz of S.hazards) {
    hz.life -= dt;
    if (!S.dying && !S.tut && S.shield <= 0 && S.clearT <= 0 && Math.hypot(p.x - hz.x, p.y - hz.y) < playerR() + 9) { S.g -= 16 * dt; S.burn = .25; }
  }
  S.hazards = S.hazards.filter(hz => hz.life > 0);
  S.burn = Math.max(0, (S.burn || 0) - dt);

  // heartbeat when the light is low
  if (S.g < 25 && !S.dying) {
    S.beat -= dt;
    if (S.beat <= 0) { S.beat = .42 + Math.max(0, S.g) / 25 * .5; S.vig = 1; buzz(22); }
  }

  if (S.tut) tutTick(dt);
  else if (!S.dying) {
    goalTick(dt);
    // a kind whose level has come meets you once, a few seconds in
    const fresh = S.roster.find(k => k !== 'wisp' && !seen().includes(k));
    if (fresh && S.t > 4 && !S.clearT && mode === 'play') showIntro(fresh);
  }
  // snuffed shadows implode, then pop in a flash
  for (const d of S.deaths) {
    d.t += dt;
    if (!d.popped && d.t >= d.pop) {
      d.popped = true;
      A.tone(180, .22, 'sine', .14, 60); A.tone(NOTES[Math.min(d.i + 3, NOTES.length - 1)] * 2, .2, 'triangle', .06); buzz('medium');
    }
  }
  S.deaths = S.deaths.filter(d => d.t < d.life);
  bossWaves(dt);
  for (const r of S.rings) { r.r += (r.max - r.r) * Math.min(1, dt * 6); r.life -= dt * 1.4; }
  S.rings = S.rings.filter(r => r.life > 0);
  for (const b of S.bursts) b.life -= dt * 1.6;
  S.bursts = S.bursts.filter(b => b.life > 0);
  if (S.shards) { for (const h of S.shards) { const k = Math.pow(.2, dt); h.x += h.vx * dt; h.y += h.vy * dt; h.vx *= k; h.vy *= k; h.a += h.va * dt; h.life -= dt; }
    S.shards = S.shards.filter(h => h.life > 0); }
  for (const l of S.loops) l.life -= dt * 2;
  S.loops = S.loops.filter(l => l.life > 0);
  for (const t of S.texts) { t.y -= 30 * dt; t.life -= dt * (S.moved ? .9 : .25); }
  S.texts = S.texts.filter(t => t.life > 0);
  if (S.big && (S.big.t += dt) > 2.2) S.big = null;
  if (S.move && (S.move.t += dt) > 2) S.move = null;
  if (S.guide && S.t - S.guide.t0 > S.guide.win) S.guide = null;

  M.low = S.g < 25; M.danger = Math.min(1, S.shadows.filter(s => s.chasing).length / 4);
  A.glow(Math.max(0, S.g));

  if (S.clearT > 0) S.g = Math.max(S.g, 1);
  if (S.g <= 0 && !S.dying) { S.g = 0; S.dying = .001; A.tone(330, 1.4, 'sine', .15, 55); buzz([40, 60, 120]); }
  if (S.dying) { S.dying += dt; if (S.dying > 1.6) end(); }
}

function polyArea(pts) {
  let a = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += (pts[j].x + pts[i].x) * (pts[j].y - pts[i].y);
  return a / 2;
}
function inside(x, y, pts) {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
}
function lasso() {
  const p = S.p, path = S.path, now = S.t;
  // keep one point just past the tail so the drawn end can glide between points
  while (path.length > 1 && now - path[1].t > S.trailT) path.shift();
  const lp = path[path.length - 1];
  if (lp && Math.hypot(p.x - lp.x, p.y - lp.y) < 8) return;
  path.push({ x: p.x, y: p.y, t: now });
  if (path.length < 12) return;
  const n = path.length - 1;
  for (let j = 0; j < n - 10; j++) {
    if (Math.hypot(path[j].x - p.x, path[j].y - p.y) < (tail() === 'smooth' ? 34 : 24)) {
      const poly = path.slice(j);
      if (Math.abs(polyArea(poly)) > 4000) { closeLoop(poly); S.path = [{ x: p.x, y: p.y, t: now }]; }
      return;
    }
  }
}
// embers each kind drops when dispelled
const EMBERS_FOR = { wisp: 1, splitling: 1, stalker: 2, leech: 2, splitter: 2, brute: 3,
  drifter: 2, cinder: 2, thorn: 2, frostbite: 2, mimic: 3, flicker: 2, shroud: 2, twin: 1, hollow: 3 };
// dropped embers burst out around the spot, then drift to a stop; they last 20 seconds
// worth > 1 makes each one count for that many embers (and draws it bigger), so a big reward doesn't flood the field
function dropEmbers(x, y, count, worth = 1) {
  for (let k = 0; k < count; k++) {
    const a = Math.random() * TAU, v = 90 + Math.random() * 110;
    S.embers.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, type: 'amber', v: 3, ph: Math.random() * TAU, drop: true, life: 20, worth });
  }
}
// the trail style you wear, and its power
const tail = () => equipped('trail');
const trailTime = () => stat('trail') + (tail() === 'ribbon' ? 2 * BEAD : 0);
function shatterTrail() {
  const p = S.p, pts = [...S.path, { x: p.x, y: p.y, t: S.t }].filter(q => S.t - q.t <= S.trailT + .2);
  S.shards = S.shards || [];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], len = Math.hypot(b.x - a.x, b.y - a.y); if (len < 2) continue;
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, d = Math.hypot(mx - p.x, my - p.y) || 1, v = 60 + Math.random() * 140;
    S.shards.push({ x: mx, y: my, a: Math.atan2(b.y - a.y, b.x - a.x), l: Math.min(len, 40) / 2,
      vx: (mx - p.x) / d * v + (Math.random() - .5) * 80, vy: (my - p.y) / d * v + (Math.random() - .5) * 80,
      va: (Math.random() - .5) * 12, life: .7 + Math.random() * .5, rgb: tintRGB(S.t - b.t) });
  }
  if (S.shards.length > 400) S.shards.splice(0, S.shards.length - 400);
  S.path = [{ x: p.x, y: p.y, t: S.t }];
  A.tone(1400, .25, 'triangle', .05, 500);
}
function closeLoop(poly) {
  let n = 0, cracked = 0, bossHit = false; const caught = {}, spawn = [], dropped = [];
  const moveType = logLoop(poly);
  guideLoop(poly, moveType);
  const hit = new Set(S.shadows.filter(s => inside(s.x, s.y, poly)));
  // a dispelled cinder bursts and takes the shadows right next to it along
  for (const c of [...hit]) if (c.kind === 'cinder') {
    for (const s of S.shadows) if (!hit.has(s) && Math.hypot(s.x - c.x, s.y - c.y) < 110) hit.add(s);
    S.bursts.push({ x: c.x, y: c.y, life: 1, r: 40, rgb: KINDS.cinder.eye }); S.rings.push({ x: c.x, y: c.y, r: 10, max: 110, life: .8, rgb: KINDS.cinder.eye });
  }
  S.shadows = S.shadows.filter(s => {
    if (!hit.has(s)) return true;
    const K = KINDS[s.kind];
    if (s.hp > 1) {
      s.hp--; s.crack = 1; s.stun = 1.8; S.bursts.push({ x: s.x, y: s.y, life: .6, r: s.r, rgb: K.eye });
      if (s.boss) { bossHit = true; bossHurt(s); } else cracked++;
      return true;
    }
    if (s.boss) bossDown(s); else { caught[s.kind] = (caught[s.kind] || 0) + 1; dropped.push(s); }
    S.deaths.push(makeDeath(s, n++));
    // a splitter bursts into two pink splitlings that fly apart, then turn and come for you
    if (s.kind === 'splitter') for (let k = 0; k < 2; k++) {
      const a = Math.random() * TAU + k * Math.PI, c = makeShadow('splitling', { x: s.x + Math.cos(a) * 14, y: s.y + Math.sin(a) * 14 });
      c.vx = Math.cos(a) * 260; c.vy = Math.sin(a) * 260; c.stun = .7; spawn.push(c);
      S.bursts.push({ x: s.x, y: s.y, life: .7, r: s.r * .8, rgb: KINDS.splitter.eye });
    }
    return false;
  });
  S.shadows.push(...spawn);
  S.loops.push({ pts: poly, life: 1, hit: n > 0 || cracked > 0 });
  if (tail() === 'storm') {
    const cx = poly.reduce((a, q) => a + q.x, 0) / poly.length, cy = poly.reduce((a, q) => a + q.y, 0) / poly.length;
    const rad = Math.max(...poly.map(q => Math.hypot(q.x - cx, q.y - cy))) + 90;
    S.rings.push({ x: cx, y: cy, r: 10, max: rad, life: 1, rgb: '200,215,255' });
    for (const s of S.shadows) if (!s.boss && Math.hypot(s.x - cx, s.y - cy) < rad) { s.stun = Math.max(s.stun, 1.6); s.near = false; }
    A.tone(1200, .2, 'sawtooth', .04, 300);
  }
  if (cracked && !bossHit) { say(S.p.x, S.p.y - 52, 'Cracked! Loop it again', KINDS.brute.eye); A.tone(160, .3, 'square', .07, 90); buzz(25); }
  if (moveType) landMove(moveType);
  if (!n) return;
  goalCatch(caught);
  // dispelling pays embers: tougher shadows pay more, and every shadow past the second in one loop adds a bonus
  // each dispelled shadow pops out its set number of embers to pick up; a loop of 10 or more multiplies them
  const mult = n >= 20 ? 3 : n >= 10 ? 2 : 1;
  for (const d of dropped) dropEmbers(d.x, d.y, EMBERS_FOR[d.kind] * mult + (d.ate || 0) + (tail() === 'blaze' ? 2 : 0));
  const gain = n * 6 + (n - 1) * 6;
  S.g = Math.min(100, S.g + gain); S.kills += n; S.flash = .35;
  say(S.p.x, S.p.y - 34, n >= 10 ? `+${gain}` : n > 1 ? `Dispelled ×${n}  +${gain}` : `Dispelled  +${gain}`, '190,140,255');
  for (let i = 0; i < n; i++) { const f = NOTES[Math.min(i + 2, NOTES.length - 1)]; A.tone(f / 2, .5, 'triangle', .12, f); }
  buzz(n > 1 ? [30, 40, 60] : 40);
  // a huge loop earns a big glowing count in the middle of the screen
  if (n >= 10) {
    S.big = { n, t: 0, mult };
    [0, 1, 2, 3, 4].forEach(i => setTimeout(() => A.tone(NOTES[Math.min(i * 2, NOTES.length - 1)], .6, 'sine', .09), 120 + i * 70));
    setTimeout(() => buzz('success'), 150);
  }
}

/* ---------- level goals ---------- */
// Every level sets three goals up front (a boss level: beat the boss, plus two). They aren't timed one by one:
// the level has a single time limit. Each goal done is a star; one star passes the level, three end it early.
const pick = a => a[Math.floor(Math.random() * a.length)];
const GOAL_MODES = { set: 3, one: 2, nohit: 1.5, embers: 1.5, chain: 1.1, close: 1.2, move: 1.2 };
const MOVES = { eight: { name: 'Figure 8', embers: 25, light: 20 }, clover3: { name: 'Three-leaf clover', embers: 100, light: 30 }, clover4: { name: 'Four-leaf clover', embers: 250, light: 40 } };
const BOSS_NAMES = ['Umbra', 'The Tide King', 'Ashheart', 'Old Bramble', 'Rimeclaw', 'The Grinning Lure', 'Stormeye', 'Veilmother', 'The Twin Kings', 'The Maw'];
const bossLevel = n => n > 0 && (n - 1) % 5 === 4;

function makeGoal(m, L) {
  const kinds = S.roster.filter(k => L >= 1 || !['brute', 'hollow'].includes(k));
  if (m === 'one') {
    const kind = pick(kinds.filter(k => !['brute', 'hollow', 'thorn'].includes(k)));
    return { mode: m, need: { [kind]: Math.min(5, 2 + Math.floor(L / 2)) }, got: {} };
  }
  if (m === 'set') {
    const need = {}, k = Math.min(7, 3 + L);
    for (let i = 0; i < k; i++) { const t = i < 2 ? 'wisp' : pick(kinds); need[t] = (need[t] || 0) + 1; }
    for (const big of ['brute', 'hollow']) if (need[big] > 1) need[big] = 1;
    return { mode: m, need, got: {} };
  }
  // sizes grow with the level but level off, so late goals stay doable
  if (m === 'nohit') return { mode: m, need: Math.min(45, 15 + L * 3), got: 0 };
  if (m === 'embers') return { mode: m, need: Math.min(90, 25 + L * 5), got: 0 };
  if (m === 'chain') return { mode: m, need: Math.min(14, 6 + L), got: 0 };
  if (m === 'close') return { mode: m, need: Math.min(7, 3 + Math.floor(L / 3)), got: 0 };
  const mv = L < 2 ? 'eight' : L < 4 ? pick(['eight', 'clover3']) : pick(['eight', 'clover3', 'clover4']);
  return { mode: 'move', move: mv, need: 1, got: 0 };
}
// how many seconds a goal usually takes, from how fast embers, shadows and close calls come along
function goalSecs(g) {
  if (g.mode === 'boss') return 60 + g.hp * 9;
  if (g.mode === 'embers') return g.need / .9;
  if (g.mode === 'nohit') return g.need * 1.6;
  if (g.mode === 'chain') return 8 + g.need * 2.5;
  if (g.mode === 'close') return g.need * 10;
  if (g.mode === 'move') return { eight: 15, clover3: 25, clover4: 35 }[g.move];
  const per = k => k === 'wisp' ? 6 : ['brute', 'hollow'].includes(k) ? 20 : 12;
  let t = 0; for (const k in g.need) t += g.need[k] * per(k);
  return g.mode === 'one' ? 12 + t * .7 : t;
}
// A level clears when you've gathered its ember target: a door opens in the edge of the circle and you
// zip through it to the next level. Goals come one at a time and each pays embers toward it. No time limit.
const levelTarget = n => Math.min(250, 60 + 8 * (n - 1));
const goalPay = g => g.mode === 'boss' ? 30 + g.hp * 5 : Math.round(Math.min(40, 8 + goalSecs(g) * .25 + Math.floor(S.diff / 2) * 2));
function makeGoals() {
  S.target = levelTarget(S.level); S.tBase = 0;
  S.goals = []; S.gWait = 0;
  nextGoal(bossLevel(S.level) ? { mode: 'boss', need: 1, got: 0, hp: S.boss.hpMax } : null);
}
// the next goal: never the same kind twice in a row
function nextGoal(g) {
  if (!g) {
    const L = Math.floor(S.diff / 2), modes = { ...GOAL_MODES }, prev = S.goals[S.goals.length - 1];
    if (S.level < 3) modes.move = 0;
    if (prev && modes[prev.mode]) modes[prev.mode] = 0;
    let sum = 0; for (const k in modes) sum += modes[k];
    let r = Math.random() * sum, m = 'set'; for (const k in modes) { r -= modes[k]; if (r <= 0) { m = k; break; } }
    g = makeGoal(m, L);
  }
  g.pay = goalPay(g);
  if (g.mode === 'nohit') g.base = Math.floor(S.clean);
  S.goals.push(g);
}
const curGoal = () => S.goals && S.goals[S.goals.length - 1];
// enough embers: a door opens in the edge nearest you. Until you go through it nothing can hurt you
// and the shadows hang back (clearT stays above 0).
function checkTarget() {
  if (S.tut || S.door || !S.target || S.prog < S.target || mode !== 'play') return false;
  // a boss level's door stays shut until the boss is dispelled
  if (S.boss && !S.boss.down) {
    if (!S.boss.told) { S.boss.told = true; say(S.p.x, S.p.y - 70, 'Dispel ' + S.boss.name + ' to open the door', KINDS[S.boss.s.kind].eye, true); }
    return false;
  }
  let a = Math.atan2(S.p.y - CX, S.p.x - CX);
  if (S.entryA !== null) {
    const da = Math.atan2(Math.sin(a - S.entryA), Math.cos(a - S.entryA)), min = Math.PI * .6;
    if (Math.abs(da) < min) a = S.entryA + (da < 0 ? -min : min);
  }
  S.door = { a, t: 0 }; S.clearT = 1;
  $('cleared').classList.add('on'); $('bounty').classList.remove('on');
  [0, 2, 4, 7].forEach((n, i) => setTimeout(() => A.tone(NOTES[n], .5, 'triangle', .1), i * 110)); buzz('success');
  setTimeout(() => $('cleared').classList.remove('on'), 2600);
  return true;
}
// a hit knocks embers off your progress toward the door (a tenth of the target, at least 5)
function loseProgress() {
  if (S.tut || S.door || !S.target) return;
  const n = Math.min(S.prog, Math.max(3, Math.ceil(S.target / 20)));
  if (!n) return;
  S.prog -= n; say(S.p.x, S.p.y - 48, `−${n} embers`, LOW); paintGoals();
}
function goalText(g) {
  if (g.mode === 'boss') return `Dispel ${S.boss.name}`;
  if (g.mode === 'nohit') return `Go ${g.need}s without getting hit`;
  if (g.mode === 'embers') return `Absorb ${g.need} embers`;
  if (g.mode === 'chain') return `Chain ${g.need} embers in a row`;
  if (g.mode === 'close') return `Get ${g.need} close calls`;
  if (g.mode === 'move') return `Draw a ${MOVES[g.move].name.toLowerCase()}`;
  const parts = Object.keys(g.need).map(k => `${g.need[k]} ${g.need[k] > 1 ? KINDS[k].plural : KINDS[k].label}`);
  const list = parts.length > 1 ? parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1] : parts[0];
  return g.mode === 'one' ? `Dispel ${list} in one loop` : `Dispel ${list}`;
}
const goalMet = g => typeof g.need === 'number' ? g.got >= g.need : Object.keys(g.need).every(k => (g.got[k] || 0) >= g.need[k]);
function goalDone(g) {
  if (S.tut) return; // the tutorial's goals are only there to show the bar
  g.done = true; S.gDone = (S.gDone || 0) + 1; S.stars = Math.min(3, S.gDone); S.flash = .5;
  ftue('ftue_first_star');
  S.g = Math.min(100, S.g + 20 + Math.floor(S.diff / 2) * 4);
  // the goal's embers go straight into your count (and your lantern when the level ends)
  S.absorbed += g.pay; S.prog += g.pay;
  say(S.p.x, S.p.y - 66, `★ +${g.pay} embers`, RGB.amber);
  [0, 1, 2, 3].forEach(i => setTimeout(() => A.tone(NOTES[i * 2], .35, 'triangle', .11), i * 90));
  buzz('success');
  // enough embers: the sweep starts (nothing can hurt you then, and the shadows hang back);
  // otherwise the next goal shows up after a moment
  if (!checkTarget()) S.gWait = 1.5;
  paintGoals();
}
// counts toward every unfinished goal of this mode; `best` keeps the highest value instead of adding
function goalAdd(m, v, best) {
  if (!S.goals) return;
  let changed = false;
  for (const g of S.goals) {
    if (g.done || g.mode !== m || typeof g.need !== 'number') continue;
    const got = Math.min(g.need, best ? Math.max(g.got, v) : g.got + v);
    if (got === g.got) continue;
    g.got = got; changed = true;
    if (goalMet(g)) goalDone(g);
  }
  if (changed) paintGoals();
}
// "go Xs without getting hit" counts up live: a hit pauses it while you're red, but never takes seconds away
function goalStreak() {
  if (!S.goals) return;
  let changed = false;
  for (const g of S.goals) {
    const v = Math.floor(S.clean) - (g.base || 0);
    if (g.done || g.mode !== 'nohit' || g.got === Math.min(g.need, v)) continue;
    g.got = Math.min(g.need, v); changed = true;
    if (goalMet(g)) goalDone(g);
  }
  if (changed) paintGoals();
}
// shadows dispelled in one loop: add to "dispel a set" goals, and check "in one loop" goals
function goalCatch(caught) {
  if (!S.goals) return;
  for (const g of S.goals) {
    if (g.done || typeof g.need !== 'object') continue;
    if (g.mode === 'one') { const k = Object.keys(g.need)[0]; g.got[k] = Math.max(g.got[k] || 0, caught[k] || 0); }
    else for (const k in caught) if (g.need[k]) g.got[k] = Math.min(g.need[k], (g.got[k] || 0) + caught[k]);
    if (goalMet(g)) goalDone(g);
  }
  paintGoals();
}
function goalMove(type) {
  for (const g of S.goals || []) if (!g.done && g.mode === 'move' && g.move === type) { g.got = 1; goalDone(g); }
  paintGoals();
}
function goalTick(dt) {
  if (S.door) { S.door.t += dt; return; }
  // the clean streak behind "go Xs without getting hit"
  if (S.recover <= 0) { S.clean += dt; goalStreak(); }
  if (S.gWait > 0 && (S.gWait -= dt) <= 0) { nextGoal(); paintGoals(); }
}
// the goal bar, all the way across the top: the goal you're on (with its count) on the left,
// your embers toward the level's target on the right, and a fill line along the bottom
function paintGoals(preview) {
  const el = $('bounty'), g = curGoal();
  if (!g || (mode !== 'play' && !(preview && (mode === 'pause' || edit))) || S.clearT > 0) { el.classList.remove('on'); return; }
  el.classList.add('on');
  const have = Math.max(0, Math.min(S.prog - (S.tBase || 0), S.target || 0)), n = goalCount(g);
  const txt = g.done ? `Goal done! +${g.pay} embers` : goalText(g) + (n ? ` <em>${n}</em>` : '');
  const html = `<span class="gcur ${g.done ? 'done' : ''} ${g.mode === 'boss' ? 'boss' : ''}"><b>${g.done ? '★' : '☆'}</b><span>${txt}</span></span>` +
    (S.target ? `<span class="gem"><i class="eye"></i>${have}/${S.target}</span>` : '');
  if (html !== el.dataset.html) { $('gline').innerHTML = html; el.dataset.html = html; }
  el.style.setProperty('--fill', S.target ? have / S.target : 0);
}
// how far along the current goal is, e.g. "4/10" (moves and the boss have no count)
function goalCount(g) {
  if (g.mode === 'boss' || g.mode === 'move') return '';
  if (typeof g.need === 'number') return `${g.got}/${g.need}`;
  const ks = Object.keys(g.need);
  return `${ks.reduce((a, k) => a + Math.min(g.got[k] || 0, g.need[k]), 0)}/${ks.reduce((a, k) => a + g.need[k], 0)}`;
}

/* ---------- moves: figure 8 and clovers, read from the loops you just closed ---------- */
function polyCenter(pts) { let x = 0, y = 0; for (const q of pts) { x += q.x; y += q.y; } return { x: x / pts.length, y: y / pts.length }; }
function logLoop(poly) {
  const a = polyArea(poly), c = polyCenter(poly);
  // (sx, sy): where the loop began, which is where a clover's petals all cross
  S.loopLog.push({ x: c.x, y: c.y, sx: poly[0].x, sy: poly[0].y, a, r: Math.sqrt(Math.abs(a) / Math.PI), t: S.t });
  S.loopLog = S.loopLog.filter(l => S.t - l.t < 10);
  const L = S.loopLog;
  // clovers: 3 or 4 petals drawn back to back, the same way round, evenly spaced around the point they all cross
  for (const n of [4, 3]) {
    if (L.length < n) continue;
    const ps = L.slice(-n);
    if (ps[n - 1].t - ps[0].t > n * 2.2 || !ps.every(q => Math.sign(q.a) === Math.sign(ps[0].a))) continue;
    const rs = ps.map(q => q.r); if (Math.max(...rs) / Math.min(...rs) > 2.6) continue;
    const cx = ps.reduce((s, q) => s + q.sx, 0) / n, cy = ps.reduce((s, q) => s + q.sy, 0) / n;
    const ds = ps.map(q => Math.hypot(q.x - cx, q.y - cy)), md = ds.reduce((s, d) => s + d, 0) / n, mr = rs.reduce((s, r) => s + r, 0) / n;
    if (ps.some(q => Math.hypot(q.sx - cx, q.sy - cy) > 1.2 * mr)) continue;
    if (md < .5 * mr || Math.max(...ds) - Math.min(...ds) > .6 * md) continue;
    const ang = ps.map(q => Math.atan2(q.y - cy, q.x - cx)).sort((a, b) => a - b);
    const gaps = ang.map((a, i) => (i ? a - ang[i - 1] : a + TAU - ang[n - 1]) * 180 / Math.PI);
    if (gaps.every(g => Math.abs(g - 360 / n) < 38)) { S.loopLog = []; return n === 4 ? 'clover4' : 'clover3'; }
  }
  // figure 8: two loops back to back, opposite ways round, side by side
  if (L.length >= 2) {
    const [p, q] = L.slice(-2), d = Math.hypot(p.x - q.x, p.y - q.y), rr = p.r + q.r;
    if (q.t - p.t < 3 && Math.sign(p.a) !== Math.sign(q.a) && d > .6 * rr && d < 1.9 * rr && Math.max(p.r, q.r) / Math.min(p.r, q.r) < 2.6) { S.loopLog = []; return 'eight'; }
  }
  return null;
}
// a ghost outline of what to draw next for a move, built from the loop you just closed and turned around
// the point where it began. Figure 8: the same loop on the other side, drawn the other way round.
// Clovers: the remaining petals, drawn the same way round. Each one vanishes as you draw it.
// It shows the move a goal asks for; otherwise the next move in the ladder: figure 8, then the three-leaf
// clover, then the four-leaf clover (landing the shown move moves you up; after the four-leaf it starts over).
// It lasts as long as the move's timing allows.
const LADDER = ['eight', 'clover3', 'clover4'];
const nextMove = () => LADDER[store.get('moveNext', 0) % LADDER.length];
const GUIDE_WINDOW = { eight: 3, clover3: 6.6, clover4: 8.8 };
function guideLoop(poly, landed) {
  // hints hidden in Settings (the tutorial's practice always shows them)
  if (landed || (!S.tut && !store.get('hints', true))) { S.guide = null; return; }
  const a = polyArea(poly), c = polyCenter(poly), r = Math.sqrt(Math.abs(a) / Math.PI), o = poly[0], g = S.guide;
  if (g && S.t - g.t0 < g.win && Math.hypot(o.x - g.c.x, o.y - g.c.y) < 1.2 * g.r) {
    let best = -1, bd = Infinity;
    g.petals.forEach((pt, i) => { const d = Math.hypot(pt.cx - c.x, pt.cy - c.y); if (d < bd) { bd = d; best = i; } });
    if (best >= 0 && bd < 1.3 * g.r) { g.petals.splice(best, 1); if (!g.petals.length) S.guide = null; return; }
  }
  // only petal-sized loops start a guide; a huge lasso isn't the start of a move
  if (r < 30 || r > 200) { S.guide = null; return; }
  const goal = (S.goals || []).find(q => !q.done && q.mode === 'move'), type = S.tut && S.tut.move ? S.tut.move : goal ? goal.move : nextMove();
  const step = Math.max(1, Math.floor(poly.length / 32)), base = poly.filter((_, i) => i % step === 0);
  const turn = (deg, rev) => {
    const th = deg * Math.PI / 180, cs = Math.cos(th), sn = Math.sin(th);
    let pts = base.map(q => ({ x: o.x + (q.x - o.x) * cs - (q.y - o.y) * sn, y: o.y + (q.x - o.x) * sn + (q.y - o.y) * cs }));
    if (rev) pts = pts.reverse();
    const cc = polyCenter(pts); return { pts, cx: cc.x, cy: cc.y };
  };
  const angles = type === 'eight' ? [180] : type === 'clover3' ? [120, 240] : [90, 180, 270];
  S.guide = { c: { x: o.x, y: o.y }, r, t0: S.t, win: GUIDE_WINDOW[type], name: MOVES[type].name, petals: angles.map(d => turn(d, type === 'eight')) };
}
// a height under the goal box (when the box is in the top part of the screen), or the usual one if that's lower
function belowGoals(y, pad) {
  const b = $('bounty'), r = b && b.getBoundingClientRect(); if (!r || !r.height) return y;
  return r.bottom < H * .45 ? Math.max(y, r.bottom + pad) : y;
}
function landMove(type) {
  if (!S.tut && type === nextMove()) store.set('moveNext', (store.get('moveNext', 0) + 1) % LADDER.length);
  const mv = MOVES[type];
  if (!S.tut) track('move_drawn', { move: type, level_number: S.level });
  S.move = { name: mv.name, embers: mv.embers, t: 0 };
  S.g = Math.min(100, S.g + mv.light); S.flash = .5;
  dropEmbers(S.p.x, S.p.y, 25, mv.embers / 25);
  if (S.tut) S.tut.landed = type;
  [0, 2, 4, 5, 7].forEach((n, i) => setTimeout(() => A.tone(NOTES[n], .4, 'triangle', .09, NOTES[n] * 2), i * 70));
  buzz('success');
  goalMove(type);
}

/* ---------- bosses: one per world, on its 5th level ---------- */
function spawnBoss() {
  const kind = WORLDS[S.world].sig || 'wisp', a = Math.random() * TAU;
  const b = makeShadow(kind, { x: S.p.x + Math.cos(a) * 520, y: S.p.y + Math.sin(a) * 520 });
  Object.assign(b, { boss: true, r: 54, r0: 54, hp: 4 + Math.floor(S.world / 2), base: 40, stun: 2.5, disguised: false });
  b.hpMax = b.hp;
  S.boss = { s: b, name: BOSS_NAMES[S.world], hpMax: b.hpMax, cd: 4, n: 0, wind: 0, dash: 0, power: null };
  S.bossWaves = [];
  S.shadows.push(b);
}
// a loop that cracks the boss makes it call in a few shadows from this level's roster
function bossHurt(b) {
  $('bossHp').style.width = (b.hp / b.hpMax * 100) + '%';
  say(S.p.x, S.p.y - 52, b.hp === 1 ? 'One more loop!' : `${b.hp} more loops!`, KINDS[b.kind].eye, true);
  // a new crack from near the middle out to the edge, as a few jagged steps (in units of the boss's size)
  const a = Math.random() * TAU, pts = [];
  for (let i = 0; i <= 4; i++) {
    const d = .1 + i * .24, j = i && i < 4 ? (Math.random() - .5) * .5 : 0;
    pts.push({ x: Math.cos(a + j) * d, y: Math.sin(a + j) * d });
  }
  (b.cracks = b.cracks || []).push(pts);
  A.tone(110, .5, 'sawtooth', .08, 70); S.shake = .25;
  for (let i = 0; i < 2 + Math.floor((b.hpMax - b.hp) / 2); i++) {
    const a = Math.random() * TAU, m = makeShadow(null, { x: b.x + Math.cos(a) * 90, y: b.y + Math.sin(a) * 90 });
    m.stun = .8; S.shadows.push(m);
  }
}
// glowing cracks, one per loop that has landed
function drawBossCracks(b, x, y, K) {
  if (!b.cracks) return;
  const r = b.r, glow = .75 + .25 * Math.sin(clock * 5);
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const [w, a] of [[9, .18], [4, .45], [1.6, 1]]) {
    ctx.strokeStyle = a === 1 ? `rgba(255,250,230,${glow})` : `rgba(${K.eye},${a * glow})`; ctx.lineWidth = w;
    for (const c of b.cracks) { ctx.beginPath(); c.forEach((q, i) => i ? ctx.lineTo(x + q.x * r, y + q.y * r) : ctx.moveTo(x + q.x * r, y + q.y * r)); ctx.stroke(); }
  }
  ctx.restore();
}
// when the boss is out of sight, an arrow at the edge of the screen points the way
function drawBossPointer(ox, oy, R) {
  const b = S.boss && S.boss.s;
  if (!b || !S.shadows.includes(b) || S.dying) return;
  drawPointer(b.x, b.y, KINDS[b.kind].eye, ox, oy, R);
}
// an arrow at the screen edge toward a spot in the world, when it's out of sight
function drawPointer(tx, ty, eye, ox, oy, R) {
  const dx = tx + ox - W / 2, dy = ty + oy - H / 2, d = Math.hypot(dx, dy);
  if (d < R * .75 && Math.abs(dx) < W / 2 - 40 && Math.abs(dy) < H / 2 - 40) return;
  const ux = dx / d, uy = dy / d, m = 38, top = 70;
  // as far along that line as fits inside the screen, clear of the top bar
  const k = Math.min(ux ? (ux > 0 ? W - m - W / 2 : W / 2 - m) / Math.abs(ux) : 1e9,
    uy ? (uy > 0 ? H - 110 - H / 2 : H / 2 - top) / Math.abs(uy) : 1e9, d);
  const x = W / 2 + ux * k, y = H / 2 + uy * k, K = { eye }, pulse = .75 + .25 * Math.sin(clock * 6), s = 17;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = `rgba(${K.eye},${.25 * pulse})`; ctx.beginPath(); ctx.arc(x, y, 26, 0, TAU); ctx.fill();
  ctx.translate(x, y); ctx.rotate(Math.atan2(uy, ux));
  ctx.fillStyle = `rgba(${K.eye},${.95 * pulse})`;
  ctx.beginPath(); ctx.moveTo(s, 0); ctx.lineTo(-s * .7, -s * .75); ctx.lineTo(-s * .3, 0); ctx.lineTo(-s * .7, s * .75); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = `rgba(255,255,255,${.8 * pulse})`; ctx.lineWidth = 1.5; ctx.lineJoin = "round"; ctx.stroke();
  ctx.restore();
}
// the open door: a bright gap in the edge with light pouring out, and the next circle across the dark
function drawDoor(ox, oy, R) {
  if (!S.door) return;
  const a = S.door.a, ux = Math.cos(a), uy = Math.sin(a), w = DOOR_W / ARENA, open = Math.min(1, S.door.t / .6 + (S.zip ? 1 : 0));
  const dx = CX + ux * ARENA + ox, dy = CX + uy * ARENA + oy, pulse = .8 + .2 * Math.sin(clock * 4);
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
  const beam = ctx.createRadialGradient(dx, dy, 0, dx, dy, 260);
  beam.addColorStop(0, `rgba(255,220,150,${.45 * open * pulse})`); beam.addColorStop(1, 'rgba(255,200,110,0)');
  ctx.fillStyle = beam; ctx.fillRect(dx - 260, dy - 260, 520, 520);
  for (const [lw, al] of [[22, .18], [9, .45], [3, 1]]) {
    ctx.strokeStyle = `rgba(255,236,190,${al * open * pulse})`; ctx.lineWidth = lw;
    ctx.beginPath(); ctx.arc(CX + ox, CX + oy, ARENA, a - w * open, a + w * open); ctx.stroke();
  }
  ctx.fillStyle = `rgba(255,250,230,${open})`;
  for (const s of [-1, 1]) { const b = a + s * w * open; ctx.beginPath(); ctx.arc(CX + Math.cos(b) * ARENA + ox, CX + Math.sin(b) * ARENA + oy, 7, 0, TAU); ctx.fill(); }
  // the next circle's edge, across the gap
  const nx = CX + ux * (2 * ARENA + GAP) + ox, ny = CX + uy * (2 * ARENA + GAP) + oy;
  if (Math.hypot(nx - W / 2, ny - H / 2) < ARENA + Math.hypot(W, H)) {
    const NW = WORLDS[Math.floor(S.level / 5) % WORLDS.length];
    ctx.strokeStyle = `rgba(${NW.dust},${.5 * pulse})`; ctx.lineWidth = 3; ctx.setLineDash([2, 14]); ctx.lineDashOffset = clock * 12;
    ctx.beginPath(); ctx.arc(nx, ny, ARENA, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    ctx.strokeStyle = `rgba(${NW.dust},.12)`; ctx.lineWidth = 16; ctx.beginPath(); ctx.arc(nx, ny, ARENA + 4, 0, TAU); ctx.stroke();
  }
  // the streak behind you on the way across
  if (S.zip) {
    const g = ctx.createLinearGradient(dx, dy, W / 2, H / 2);
    g.addColorStop(0, 'rgba(255,200,110,0)'); g.addColorStop(1, 'rgba(255,236,190,.9)');
    ctx.strokeStyle = g; ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(dx, dy); ctx.lineTo(W / 2, H / 2); ctx.stroke();
  }
  ctx.restore();
  if (!S.zip) drawPointer(CX + ux * ARENA, CX + uy * ARENA, '255,236,190', ox, oy, R);
}
/* ---------- boss powers: every few seconds the boss winds up (a pulsing ring), then charges, sends out
   a shockwave or calls in shadows. Faster as it cracks, and in later worlds. ---------- */
const BOSS_POWERS = ['charge', 'wave', 'call'];
function bossPower(s, dt, dx, dy, d) {
  const B = S.boss;
  if (B.down || S.dying || S.clearT > 0 || s.stun > 0) { B.wind = B.dash = 0; return; }
  // the charge: a straight rush at where you were, almost as fast as you
  if (B.dash > 0) { B.dash -= dt; s.vx = B.ux * 235; s.vy = B.uy * 235; return; }
  if (B.wind > 0) {
    s.vx *= .85; s.vy *= .85;
    if ((B.wind -= dt) > 0) return;
    if (B.power === 'charge') { B.ux = dx / d; B.uy = dy / d; B.dash = 1.1; A.tone(70, .6, 'sawtooth', .1, 140); S.shake = .2; }
    else if (B.power === 'wave') { S.bossWaves.push({ x: s.x, y: s.y, r: s.r, max: s.r + 430, hit: false, eye: KINDS[s.kind].eye }); A.tone(55, .8, 'sine', .3, 30); buzz('medium'); S.shake = .25; }
    else for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + Math.random(), m = makeShadow(null, { x: s.x + Math.cos(a) * (s.r + 50), y: s.y + Math.sin(a) * (s.r + 50) }); m.stun = .6; S.shadows.push(m); }
    B.cd = Math.max(2.4, 6 - (B.hpMax - s.hp) * .6 - S.world * .25);
    return;
  }
  if ((B.cd -= dt) > 0 || d > 950) return;
  B.power = BOSS_POWERS[B.n++ % 3]; B.wind = .9;
  const what = { charge: ' charges!', wave: ' sends a shockwave!', call: ' calls the dark!' }[B.power];
  say(s.x, s.y - s.r - 24, B.name + what, KINDS[s.kind].eye);
  A.tone(160, .8, 'triangle', .07, 90);
}
// shockwaves roll outward; one that passes over you (shield down) hurts and knocks you back
function bossWaves(dt) {
  if (!S.bossWaves || !S.bossWaves.length) return;
  const p = S.p, pr = playerR();
  for (const w of S.bossWaves) {
    w.r += 280 * dt;
    const d = Math.hypot(p.x - w.x, p.y - w.y);
    if (!w.hit && Math.abs(d - w.r) < pr + 10 && !S.dying && S.clearT <= 0) {
      w.hit = true;
      if (S.shield > 0) { A.tone(700, .18, 'triangle', .07, 1100); buzz('light'); continue; }
      if (S.inv > 0) continue;
      S.g -= 8; S.inv = .9; S.hit = .45; S.shake = .3; S.combo = 0;
      p.vx += (p.x - w.x) / (d || 1) * 380; p.vy += (p.y - w.y) / (d || 1) * 380;
      say(p.x, p.y - 26, '−8', w.eye); A.tone(90, .35, 'sine', .35, 38); buzz('heavy');
      $('hud').classList.remove('hurt'); void $('hud').offsetWidth; $('hud').classList.add('hurt');
      S.recover = 3; loseProgress(); if (!(S.guard > 0)) shatterTrail();
    }
  }
  S.bossWaves = S.bossWaves.filter(w => w.r < w.max);
}
function drawBossPowers(ox, oy) {
  const B = S.boss; if (!B || B.down) return;
  const s = B.s, x = s.x + ox, y = s.y + oy, K = KINDS[s.kind];
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  if (B.wind > 0) {
    const k = 1 - B.wind / .9, pulse = .5 + .5 * Math.sin(clock * 30);
    ctx.strokeStyle = 'rgba(' + K.eye + ',' + (.35 + .4 * pulse) + ')'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(x, y, s.r * (1.9 - .5 * k), 0, TAU); ctx.stroke();
    if (B.power === 'charge') {
      ctx.setLineDash([10, 10]); ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(' + K.eye + ',' + (.25 + .3 * k) + ')';
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(W / 2, H / 2); ctx.stroke(); ctx.setLineDash([]);
    }
  }
  for (const w of S.bossWaves || []) {
    const a = 1 - (w.r - s.r) / (w.max - s.r);
    for (const [lw, al] of [[18, .12], [6, .4], [2, .9]]) {
      ctx.strokeStyle = 'rgba(' + w.eye + ',' + (al * a) + ')'; ctx.lineWidth = lw;
      ctx.beginPath(); ctx.arc(w.x + ox, w.y + oy, w.r, 0, TAU); ctx.stroke();
    }
  }
  ctx.restore();
}
function bossDown(b) {
  track('boss_defeated', { level_id: levelLabel(S.level), level_number: S.level, boss: S.boss.name });
  S.boss.down = true; S.boss.wind = S.boss.dash = 0; S.bossWaves = [];
  setTimeout(() => S.boss && S.boss.down && checkTarget(), 900);
  $('bossHp').style.width = '0%'; setTimeout(() => $('bossbar').classList.remove('on'), 800);
  S.big = { n: '★', t: 0, mult: 0, label: `${S.boss.name.toUpperCase()} DISPELLED` };
  dropEmbers(b.x, b.y, 30);
  for (const g of S.goals) if (!g.done && g.mode === 'boss') { g.got = 1; goalDone(g); }
  paintGoals();
}

function collect(e, i) {
  const p = S.p;
  S.combo = S.comboT > 0 ? S.combo + 1 : 0; S.comboT = .9; S.maxChain = Math.max(S.maxChain, S.combo + 1);
  const n = Math.min(S.combo, NOTES.length - 1);
  let gain = e.v * (S.gold > 0 ? 2 : 1);
  if (e.type === 'cyan') { S.charges = Math.min(stat('pulse').max, S.charges + 1); say(p.x, p.y - 30, 'Pulse ready', RGB.cyan); A.tone(880, .5, 'triangle', .12, 1760); buzz(30); }
  if (e.type === 'violet') { S.magnet = 6; say(p.x, p.y - 30, 'Magnet', RGB.violet); A.tone(660, .5, 'triangle', .12, 1320); buzz(30); }
  if (e.type === 'shield') { addShield(); say(p.x, p.y - 30, '+1 shield', RGB.shield); A.tone(587, .5, 'triangle', .12, 1174); buzz(30); paintShieldStock(); }
  if (e.type === 'green') { S.guard = 10; say(p.x, p.y - 30, 'Unbreakable tail', RGB.green); A.tone(784, .6, 'triangle', .13, 1568); buzz(30); }
  if (e.type === 'gold') { S.gold = 6; gain += 15; say(p.x, p.y - 30, 'Double light', RGB.gold); A.tone(1046.5, .6, 'triangle', .14, 2093); buzz(30); }
  if (e.type !== 'amber' && e.type !== 'green') { S.tint = e.type; S.tintT = 6; }
  else A.tone(NOTES[n], .28, 'sine', .09);
  S.g = Math.min(100, S.g + gain); S.absorbed += e.worth || 1; S.prog += e.worth || 1;
  if (S.combo >= 4 && S.combo % 4 === 0) say(p.x, p.y - 30, `Chain ×${S.combo}`, RGB.amber);
  // embers dropped by shadows are gone once taken; the field's own embers re-form elsewhere
  if (e.drop) e.gone = true; else S.embers[i] = makeEmber(false);
  if (S.tut) S.tut.n++;
  goalAdd('embers', 1); goalAdd('chain', S.combo + 1, true);
  if (!checkTarget()) paintGoals();
}

/* ---------- shadow deaths: the snuff effect you're wearing ---------- */
// pop: when the sound lands; life: when it's gone
const SNUFF = { implode: { pop: .35, life: 1.05 }, smoke: { pop: .9, life: 1.6 }, firework: { pop: 0, life: 1.25 }, shatter: { pop: 0, life: 1.4 } };
function makeDeath(s, i) {
  const K = KINDS[s.kind], rnd = (a, b) => a + Math.random() * (b - a), big = s.kind === 'brute', style = equipped('snuff');
  const ring = (n, f) => Array.from({ length: n }, (_, j) => f(j, n));
  const d = { x: s.x, y: s.y, r: s.r, kind: s.kind, ph: s.ph, i, t: -i * .07, popped: false, eye: K.eye, rim: K.rim, style, ...SNUFF[style] };
  if (style === 'smoke') {
    d.puffs = ring(big ? 14 : 8, () => ({ x: rnd(-.7, .7) * s.r, y: rnd(-.7, .7) * s.r, vx: rnd(-12, 12), vy: rnd(-50, -20), r: rnd(.35, .6) * s.r, sp: rnd(-2, 2) }));
    d.sparks = ring(big ? 12 : 8, (j, n) => ({ a: j / n * TAU + rnd(-.15, .15), v: rnd(22, 40) * (s.r / 16 + .5) }));
  }
  if (style === 'firework') d.sparks = ring(big ? 18 : 10, () => ({ a: rnd(0, TAU), v: rnd(50, 90) * (s.r / 16 + .5), c: Math.random() < .3 ? '255,236,190' : K.eye }));
  if (style === 'shatter') d.shards = ring(big ? 7 : 4, (j, n) => ({ a: j / n * TAU + rnd(-.3, .3), v: rnd(30, 55) * (s.r / 16 + .4), rot: rnd(-6, 6), sz: rnd(.35, .6) * s.r }));
  return d;
}
// a dispel glow drawn once per color, for Graphics: Low
const glowSpr = {};
function glowSprite(rgb) {
  if (glowSpr[rgb]) return glowSpr[rgb];
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.3, `rgba(${rgb},1)`); g.addColorStop(1, `rgba(${rgb},0)`);
  x.fillStyle = g; x.fillRect(0, 0, 64, 64); return glowSpr[rgb] = c;
}
function deathGlow(x, y, r, rgb, a) {
  if (a <= 0 || r <= .5) return;
  a = Math.min(1, a);
  if (LOWG) { const ga = ctx.globalAlpha; ctx.globalAlpha = ga * a; ctx.drawImage(glowSprite(rgb), x - r, y - r, r * 2, r * 2); ctx.globalAlpha = ga; return; }
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(255,255,255,${a})`); g.addColorStop(.3, `rgba(${rgb},${a})`); g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
}
function deathBlob(x, y, d, sc, spin) {
  const r = d.r * sc;
  ctx.fillStyle = 'rgba(1,1,8,.88)';
  for (let k = 0; k < 3; k++) { const a = clock * 1.6 * spin + k * 2.1 + d.ph; ctx.beginPath(); ctx.arc(x + Math.cos(a) * r * .28, y + Math.sin(a * 1.3) * r * .28, Math.max(.1, r * .82), 0, TAU); ctx.fill(); }
  ctx.strokeStyle = `rgba(${d.rim},.6)`; ctx.lineWidth = d.kind === 'brute' ? 3 : 1.5;
  ctx.beginPath(); ctx.arc(x, y, Math.max(.1, r * 1.05), 0, TAU); ctx.stroke();
}
function deathEyes(x, y, d, sx, sy) {
  const sp = (d.kind === 'brute' ? 7 : d.kind === 'stalker' ? 3 : 4) * sx, er = d.kind === 'brute' ? 2.6 : 1.8;
  ctx.fillStyle = `rgb(${d.eye})`;
  const pts = [[-sp, -2 * sx], [sp, -2 * sx]]; if (d.kind === 'brute') pts.push([0, -8 * sx]);
  for (const [ex, ey] of pts) { ctx.beginPath(); ctx.ellipse(x + ex, y + ey, Math.max(.3, er * sx), Math.max(.2, er * sy), 0, 0, TAU); ctx.fill(); }
}
// drawn in the light, under the darkness: the body as it goes
function drawDeathBody(d, ox, oy) {
  const x = d.x + ox, y = d.y + oy, t = d.t;
  if (t < 0) { deathBlob(x, y, d, 1, 1); return; }
  if (d.style === 'implode' && t < d.pop) deathBlob(x, y, d, 1 - Math.pow(t / d.pop, 2) * .95, 4);
  if (d.style === 'firework' && t < .06) deathBlob(x, y, d, 1 + t * 3, 1);
  if (d.style === 'smoke') {
    const k = Math.min(1, t / 1.4); if (k >= 1) return;
    ctx.fillStyle = `rgba(40,34,70,${.85 * (1 - k)})`;
    for (const p of d.puffs) { ctx.beginPath(); ctx.arc(x + p.x + p.vx * t + Math.sin(t * 3 + p.sp) * 6, y + p.y + p.vy * t, p.r * (1 + t * .9), 0, TAU); ctx.fill(); }
  }
  if (d.style === 'shatter' && t < .5) {
    const e = 1 - Math.pow(1 - Math.min(1, t / .4), 3);
    for (const q of d.shards) {
      ctx.save(); ctx.translate(x + Math.cos(q.a) * q.v * e, y + Math.sin(q.a) * q.v * e); ctx.rotate(q.rot * t);
      ctx.fillStyle = 'rgb(20,16,40)'; ctx.strokeStyle = `rgba(${d.eye},.9)`; ctx.lineWidth = 1.3;
      ctx.beginPath(); ctx.moveTo(0, -q.sz); ctx.lineTo(q.sz * .8, q.sz * .6); ctx.lineTo(-q.sz * .7, q.sz * .5); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
    }
  }
}
// drawn over the darkness: eyes, flashes and sparks that glow on their own
function drawDeathFlash(d, ox, oy) {
  const x = d.x + ox, y = d.y + oy, t = d.t;
  if (t < 0) { deathEyes(x, y, d, 1, 1); return; }
  if (d.style === 'implode') {
    if (t < d.pop) { const sc = 1 - Math.pow(t / d.pop, 2) * .95; deathEyes(x, y, d, sc * 1.3, sc * .5); return; }
    const k = clamp((t - d.pop) / .7, 0, 1); if (k >= 1) return;
    deathGlow(x, y, d.r * 2.4 * (1 - k) + 4, '255,236,190', 1 - k * 1.2);
    ctx.strokeStyle = `rgba(${d.eye},${1 - k})`; ctx.lineWidth = 3 * (1 - k) + .5;
    ctx.beginPath(); ctx.arc(x, y, 6 + k * d.r * 3, 0, TAU); ctx.stroke();
  } else if (d.style === 'smoke') {
    const lift = -6 * clamp(t / d.pop, 0, 1);
    if (t < d.pop) {
      const blink = (t > .38 && t < .45) || (t > .58 && t < .64);
      deathGlow(x, y - 2 + lift, d.r * .9, d.eye, .18); deathEyes(x, y + lift, d, 1, blink ? .15 : 1.25); return;
    }
    const q = clamp((t - d.pop) / .6, 0, 1); if (q >= 1) return;
    if (q < .2) deathGlow(x, y - 2 + lift, d.r * 1.2, '255,255,255', .7 * (1 - q / .2));
    for (const p of d.sparks) deathGlow(x + Math.cos(p.a) * p.v * q, y - 3 + lift + Math.sin(p.a) * p.v * q + 24 * q * q, 5 * (1 - q) + 1, d.eye, 1 - q);
  } else if (d.style === 'firework') {
    const k = Math.min(1, t / 1.2); if (k >= 1) return;
    for (const p of d.sparks) for (let j = 0; j < 3; j++) {
      const tt = Math.max(0, t - j * .04), dist = p.v * (1 - Math.exp(-tt * 3)) * .7;
      deathGlow(x + Math.cos(p.a) * dist, y + Math.sin(p.a) * dist + 36 * tt * tt, (4 - j) * (1 - k) + .5, p.c, (1 - k) * (1 - j * .25));
    }
    if (t < .14) deathGlow(x, y, d.r * 2.2, '255,255,255', .8 * (1 - t / .14));
  } else if (d.style === 'shatter') {
    if (t < .12) deathGlow(x, y, d.r * 2.2, d.eye, .6 * (1 - t / .12));
    if (t < .5) return;
    // the shards become embers that stream into your spark
    const k = clamp((t - .5) / .8, 0, 1); if (k >= 1) return;
    const e = k * k, tx = S.p.x + ox, ty = S.p.y + oy;
    for (const q of d.shards) { const x0 = x + Math.cos(q.a) * q.v, y0 = y + Math.sin(q.a) * q.v; deathGlow(x0 + (tx - x0) * e, y0 + (ty - y0) * e, 7 * (1 - k * .5), '255,200,110', 1 - k * .6); }
  }
}

/* ---------- render ---------- */
function blitTrail(px, py) {
  let sx = (px - W / 2) * TS, sy = (py - H / 2) * TS, sw = W * TS, sh = H * TS, dx = 0, dy = 0, dw = W, dh = H;
  const T = trail.width;
  if (sx < 0) { dx -= sx / TS; dw += sx / TS; sw += sx; sx = 0; }
  if (sy < 0) { dy -= sy / TS; dh += sy / TS; sh += sy; sy = 0; }
  if (sx + sw > T) { const c = sx + sw - T; sw -= c; dw -= c / TS; }
  if (sy + sh > T) { const c = sy + sh - T; sh -= c; dh -= c / TS; }
  if (sw > 1 && sh > 1) ctx.drawImage(trail, sx, sy, sw, sh, dx, dy, dw, dh);
}

/* ---------- world floor patterns ---------- */
function makeDecor(w) {
  const kind = WORLDS[w].decor, items = [];
  if (kind === 'cracks') for (let i = 0; i < 480; i++) {
    let x = Math.random() * WORLD, y = Math.random() * WORLD, a = Math.random() * TAU; const pts = [{ x, y }];
    const n = 3 + Math.floor(Math.random() * 4);
    for (let k = 0; k < n; k++) { a += (Math.random() - .5) * 1.4; const l = 20 + Math.random() * 40; x += Math.cos(a) * l; y += Math.sin(a) * l; pts.push({ x, y }); }
    items.push({ pts, ph: Math.random() * TAU });
  }
  if (kind === 'vines') for (let i = 0; i < 260; i++) {
    let x = Math.random() * WORLD, y = Math.random() * WORLD, a = Math.random() * TAU; const pts = [{ x, y }];
    for (let k = 0; k < 10; k++) {
      a += Math.sin(k * .9) * .5 + (Math.random() - .5) * .4; x += Math.cos(a) * 28; y += Math.sin(a) * 28;
      pts.push({ x, y, leaf: Math.random() < .5, la: a + (Math.random() < .5 ? 1.1 : -1.1) });
    }
    items.push({ pts });
  }
  // snow, bubbles, rain and ripples are scattered points; aurora draws bands
  const n = { snow: 420, bubbles: 260, rain: 380, ripples: 140 }[kind] || 0;
  for (let i = 0; i < n; i++) items.push({ x: Math.random() * WORLD, y: Math.random() * WORLD, ph: Math.random() * TAU, s: .6 + Math.random() * .8 });
  return items;
}
function drawDecor(ox, oy) {
  const WB = WORLDS[S.world];
  if (['snow', 'bubbles', 'rain', 'ripples'].includes(WB.decor)) {
    ctx.strokeStyle = ctx.fillStyle = `rgba(${WB.dust},.24)`; ctx.lineWidth = 1.2;
    for (const it of S.decor) {
      // each drifts within its own patch so the field stays even
      let x = it.x + ox, y = it.y + oy;
      if (WB.decor === 'snow') { x += Math.sin(clock * .6 + it.ph) * 14; y += ((clock * 16 * it.s + it.ph * 20) % 60) - 30; }
      if (WB.decor === 'bubbles') y -= ((clock * 12 * it.s + it.ph * 20) % 70) - 35;
      if (WB.decor === 'rain') y += ((clock * 90 * it.s + it.ph * 40) % 120) - 60;
      if (x < -60 || y < -60 || x > W + 60 || y > H + 60) continue;
      ctx.beginPath();
      if (WB.decor === 'snow') { ctx.arc(x, y, 2 * it.s, 0, TAU); ctx.fill(); }
      else if (WB.decor === 'bubbles') { ctx.arc(x, y, 3 + 3 * it.s, 0, TAU); ctx.stroke(); }
      else if (WB.decor === 'rain') { ctx.moveTo(x, y); ctx.lineTo(x - 3, y + 12); ctx.stroke(); }
      else { const k = ((clock * .35 + it.ph) % 1); ctx.globalAlpha = 1 - k; ctx.arc(x, y, 6 + k * 34 * it.s, 0, TAU); ctx.stroke(); ctx.globalAlpha = 1; }
    }
    return;
  }
  if (WB.decor === 'aurora') {
    // slow ribbons of light across the floor
    ctx.lineWidth = 18;
    for (let b = 0; b < 3; b++) {
      ctx.strokeStyle = `rgba(${WB.dust},${.05 + b * .015})`;
      const y0 = ((b * 410 - oy * .9) % 1200 + 1200) % 1200 - 200;
      ctx.beginPath();
      for (let sx = -20; sx <= W + 20; sx += 20) { const yy = y0 + Math.sin((sx - ox) * .006 + clock * .4 + b) * 40; if (sx > -20) ctx.lineTo(sx, yy); else ctx.moveTo(sx, yy); }
      ctx.stroke();
    }
    return;
  }
  if (WB.decor === 'waves') {
    ctx.strokeStyle = `rgba(${WB.dust},.09)`; ctx.lineWidth = 1.5;
    const y0 = Math.floor(-oy / 46) * 46;
    for (let wy = y0; wy < -oy + H + 46; wy += 46) {
      ctx.beginPath();
      for (let sx = 0; sx <= W + 16; sx += 16) {
        const wx = sx - ox, yy = wy + oy + Math.sin(wx * .012 + clock * .7 + wy * .05) * 10 + Math.sin(wx * .031 - clock * .4) * 4;
        if (sx) ctx.lineTo(sx, yy); else ctx.moveTo(sx, yy);
      }
      ctx.stroke();
    }
    return;
  }
  for (const it of S.decor) {
    const p0 = it.pts[0], x = p0.x + ox, y = p0.y + oy;
    if (x < -320 || y < -320 || x > W + 320 || y > H + 320) continue;
    ctx.beginPath(); it.pts.forEach((q, i) => i ? ctx.lineTo(q.x + ox, q.y + oy) : ctx.moveTo(q.x + ox, q.y + oy));
    ctx.lineWidth = 2;
    if (WB.decor === 'cracks') { ctx.strokeStyle = `rgba(${WB.dust},${.13 + .1 * Math.sin(clock * 1.5 + it.ph)})`; ctx.stroke(); continue; }
    ctx.strokeStyle = `rgba(${WB.dust},.13)`; ctx.stroke(); ctx.fillStyle = `rgba(${WB.dust},.12)`;
    for (const q of it.pts) if (q.leaf) { ctx.beginPath(); ctx.ellipse(q.x + ox, q.y + oy, 7, 3, q.la, 0, TAU); ctx.fill(); }
  }
}

function render() {
  const p = S.p, ox = W / 2 - p.x, oy = H / 2 - p.y, R = lightR(), pr = playerR(), tint = tintRGB();
  const on = (x, y, m) => x > -m && y > -m && x < W + m && y < H + m;

  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
  const WB = WORLDS[S.world];
  ctx.fillStyle = `rgb(${WB.bg})`; ctx.fillRect(0, 0, W, H);
  // a hit shakes the whole view for a moment
  ctx.save();
  if (S.shake > 0 && !reduced) { const k = S.shake / .3 * 7; ctx.translate((Math.random() - .5) * k, (Math.random() - .5) * k); }
  if (S.shake > 0) { ctx.fillStyle = `rgb(${WB.bg})`; ctx.fillRect(-20, -20, W + 40, H + 40); }

  // faint dust only shows inside the light
  for (let i = 0; i < dust.length; i += LOWG ? 3 : 1) { const d = dust[i], x = d.x + ox, y = d.y + oy; if (on(x, y, 2)) { ctx.fillStyle = `rgba(${WB.dust},${d.a})`; ctx.fillRect(x, y, d.s, d.s); } }
  drawDecor(ox, oy);
  // beyond the edge is empty: no dust, no floor
  const ax = CX + ox, ay = CX + oy, nearEdge = Math.hypot(p.x - CX, p.y - CX) > ARENA - Math.hypot(W, H);
  if (nearEdge) {
    ctx.fillStyle = 'rgba(1,1,6,.92)'; ctx.beginPath(); ctx.rect(-20, -20, W + 40, H + 40); ctx.arc(ax, ay, ARENA, 0, TAU); ctx.fill('evenodd');
  }

  // the spark's light
  ctx.globalCompositeOperation = 'lighter';
  const lg = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, R);
  lg.addColorStop(0, `rgba(${tint},.38)`); lg.addColorStop(.5, `rgba(${tint},.1)`); lg.addColorStop(1, `rgba(${tint},0)`);
  // the light is clear past R, so Low only fills the square around it
  ctx.fillStyle = lg; if (LOWG) ctx.fillRect(W / 2 - R, H / 2 - R, R * 2, R * 2); else ctx.fillRect(0, 0, W, H);

  // embers
  for (const e of S.embers) {
    const x = e.x + ox, y = e.y + oy; if (!on(x, y, 30)) continue;
    if (e.drop && e.life < 3 && Math.floor(clock * 8) % 2) continue;
    const tw = .75 + .25 * Math.sin(clock * 3 + e.ph), sz = (e.type === 'amber' ? 24 * (1 + .3 * Math.log2(e.worth || 1)) : 36) * tw;
    ctx.drawImage(SPR[e.type], x - sz / 2, y - sz / 2, sz, sz);
  }
  for (const s of S.shadows) if (s.disguised) { const x = s.x + ox, y = s.y + oy; if (on(x, y, 30)) ctx.drawImage(SPR.mimic, x - 13, y - 13, 26, 26); }

  // shadows
  ctx.globalCompositeOperation = 'source-over';
  // twins: a faint tether between each pair
  ctx.lineWidth = 1.5;
  for (const s of S.shadows) if (s.kind === 'twin' && s.partner && S.shadows.includes(s.partner) && s.x < s.partner.x) {
    ctx.strokeStyle = `rgba(${KINDS.twin.eye},${.25 + .1 * Math.sin(clock * 4)})`;
    ctx.beginPath(); ctx.moveTo(s.x + ox, s.y + oy); ctx.lineTo(s.partner.x + ox, s.partner.y + oy); ctx.stroke();
  }
  for (const s of S.shadows) {
    const x = s.x + ox, y = s.y + oy; if (!on(x, y, 60)) continue;
    if (s.disguised) continue;
    const fade = s.stun > 0 && s.stun <= 1 && !s.chasing && !s.boss ? .6 : 1;
    if (s.kind === 'shroud') drawSilhouette(ctx, 'shroud', x, y, s.r, s.ph, clock, KINDS.shroud.rim, KINDS.shroud.eye, fade);
    ctx.fillStyle = `rgba(1,1,8,${.88 * fade})`;
    for (let k = 0; k < 3; k++) {
      const a = clock * 1.6 + k * 2.1 + s.ph;
      ctx.beginPath(); ctx.arc(x + Math.cos(a) * s.r * .28, y + Math.sin(a * 1.3) * s.r * .28, s.r * .82, 0, TAU); ctx.fill();
    }
    const K = KINDS[s.kind];
    ctx.strokeStyle = s.stun > 1 && !s.crack ? 'rgba(98,240,255,.45)' : `rgba(${K.rim},${s.chasing ? .55 : .25})`;
    ctx.lineWidth = s.kind === 'brute' ? 3 : 1.5; ctx.beginPath(); ctx.arc(x, y, s.r * 1.05, 0, TAU); ctx.stroke();
    if (!s.boss && s.hp > 1 && !s.disguised) {
      ctx.fillStyle = `rgba(${K.eye},.9)`;
      for (let k = 0; k < s.hp; k++) { ctx.beginPath(); ctx.arc(x + (k - (s.hp - 1) / 2) * 8, y - s.r - 9, 2.6, 0, TAU); ctx.fill(); }
    }
    if (s.crack && !s.boss) {
      ctx.strokeStyle = 'rgba(255,220,170,.85)'; ctx.lineWidth = 1.5; ctx.beginPath();
      ctx.moveTo(x - s.r * .7, y - s.r * .5); ctx.lineTo(x - s.r * .1, y); ctx.lineTo(x - s.r * .3, y + s.r * .2); ctx.lineTo(x + s.r * .6, y + s.r * .6); ctx.stroke();
    }
    if (s.kind !== 'shroud') drawSilhouette(ctx, s.kind, x, y, s.r, s.ph, clock, K.rim, K.eye, fade);
    if (s.boss) drawBossCracks(s, x, y, K);
    if (s.boss) {
      ctx.save(); ctx.strokeStyle = `rgba(${K.eye},.5)`; ctx.lineWidth = 3; ctx.setLineDash([10, 12]); ctx.lineDashOffset = -clock * 20;
      ctx.beginPath(); ctx.arc(x, y, s.r * 1.35, 0, TAU); ctx.stroke(); ctx.restore();
    }
    if (s.frost > 0) { ctx.strokeStyle = `rgba(190,230,255,${Math.min(.7, s.frost)})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, s.r * 1.25, 0, TAU); ctx.stroke(); }
    // a frostbite's chill shows as a faint ring
    if (s.kind === 'frostbite') { ctx.strokeStyle = `rgba(${K.rim},.12)`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, 125, 0, TAU); ctx.stroke(); }
  }
  for (const d of S.deaths) if (on(d.x + ox, d.y + oy, 120)) drawDeathBody(d, ox, oy);

  // darkness closes in around the light
  const dg = ctx.createRadialGradient(W / 2, H / 2, R * .3, W / 2, H / 2, Math.max(R, 1));
  dg.addColorStop(0, `rgba(${WB.bg},0)`); dg.addColorStop(.62, `rgba(${WB.bg},.6)`); dg.addColorStop(1, `rgba(${WB.bg},.985)`);
  ctx.fillStyle = dg; ctx.fillRect(0, 0, W, H);

  drawBossPointer(ox, oy, R);

  // the arena's edge: a faint ring you can always find, brightening as you get close
  if (nearEdge) {
    const k = S.edge || 0, pulse = .85 + .15 * Math.sin(clock * 2.2);
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = `rgba(${WB.dust},${(.05 + .1 * k) * pulse})`; ctx.lineWidth = 14;
    ctx.beginPath(); ctx.arc(ax, ay, ARENA + 4, 0, TAU); ctx.stroke();
    ctx.strokeStyle = `rgba(${WB.dust},${(.28 + .5 * k) * pulse})`; ctx.lineWidth = 2;
    ctx.setLineDash([2, 14]); ctx.lineDashOffset = -clock * 12;
    ctx.beginPath(); ctx.arc(ax, ay, ARENA, 0, TAU); ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalCompositeOperation = 'source-over';
  }

  drawDoor(ox, oy, R);
  drawBossPowers(ox, oy);

  // the move guide: dashed ghost loops whose dashes march the way to draw them, with an arrow at each start
  if (S.guide) {
    const g = S.guide, k = 1 - (S.t - g.t0) / g.win, a = Math.min(1, k * 2.5) * (.6 + .2 * Math.sin(clock * 6));
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineWidth = 2.5; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = ctx.fillStyle = `rgba(255,236,190,${a})`;
    for (const pt of g.petals) {
      const P = pt.pts;
      ctx.setLineDash([10, 9]); ctx.lineDashOffset = -clock * 40;
      ctx.beginPath(); P.forEach((q, i) => i ? ctx.lineTo(q.x + ox, q.y + oy) : ctx.moveTo(q.x + ox, q.y + oy)); ctx.stroke();
      ctx.setLineDash([]);
      const q0 = P[Math.min(2, P.length - 1)], q1 = P[Math.min(4, P.length - 1)], ang = Math.atan2(q1.y - q0.y, q1.x - q0.x), hx = q1.x + ox, hy = q1.y + oy;
      ctx.beginPath(); ctx.moveTo(hx + Math.cos(ang) * 9, hy + Math.sin(ang) * 9);
      ctx.lineTo(hx + Math.cos(ang + 2.5) * 8, hy + Math.sin(ang + 2.5) * 8); ctx.lineTo(hx + Math.cos(ang - 2.5) * 8, hy + Math.sin(ang - 2.5) * 8); ctx.fill();
    }
    ctx.beginPath(); ctx.arc(g.c.x + ox, g.c.y + oy, 4, 0, TAU); ctx.fill();
    ctx.globalCompositeOperation = 'source-over'; ctx.textAlign = 'center'; ctx.font = '700 13px Nunito, ui-rounded, system-ui, sans-serif';
    ctx.fillText(g.name, g.c.x + ox, g.c.y + oy - g.r * 2.3 - 10);
    ctx.restore();
  }

  // the path you've lit stays faintly visible
  ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = .3; blitTrail(p.x, p.y); ctx.globalAlpha = 1;

  // your live lasso: a chain of beads that follows you, one bead per slice of time, so you can
  // count how long it is; the last bead wears a ring: the end your loop has to reach.
  // Positions are read by time along the path (and your spark is its newest point), so the tail end
  // and every bead glide smoothly instead of hopping from point to point.
  const path = S.path;
  if (path.length > 1) {
    const pts = [...path, { x: p.x, y: p.y, t: S.t }], tailT = S.t - S.trailT;
    let j = 0;
    const at = time => {
      while (j < pts.length - 2 && pts[j + 1].t < time) j++;
      const a = pts[j], b = pts[j + 1], k = b.t > a.t ? clamp((time - a.t) / (b.t - a.t), 0, 1) : 1;
      return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
    };
    const tail = at(tailT);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = 2;
    let prev = tail;
    for (const q of pts) {
      if (q.t <= tailT) continue;
      ctx.strokeStyle = `rgba(${tintRGB(S.t - q.t)},${.3 + .45 * Math.max(0, 1 - (S.t - q.t) / S.trailT)})`;
      ctx.beginPath(); ctx.moveTo(prev.x + ox, prev.y + oy); ctx.lineTo(q.x + ox, q.y + oy); ctx.stroke();
      prev = q;
    }
    // beads sit at fixed time gaps behind you, newest first
    ctx.fillStyle = `rgba(${tint},.95)`;
    const beads = [];
    for (let k = 1; S.t - k * BEAD > tailT; k++) beads.push(S.t - k * BEAD);
    j = 0;
    for (const bt of beads.reverse()) { const q = at(bt); ctx.fillStyle = `rgba(${tintRGB(S.t - bt)},.95)`; ctx.beginPath(); ctx.arc(q.x + ox, q.y + oy, 3.2, 0, TAU); ctx.fill(); }
    if (path.length > 4) {
      const x = tail.x + ox, y = tail.y + oy, rr = 11 + Math.sin(clock * 5) * 1.5, tint = tintRGB(S.trailT);
      ctx.fillStyle = `rgba(${tint},.95)`;
      ctx.beginPath(); ctx.arc(x, y, 4, 0, TAU); ctx.fill();
      ctx.strokeStyle = `rgba(${tint},.6)`; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, rr, 0, TAU); ctx.stroke();
      ctx.strokeStyle = `rgba(${tint},.18)`; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(x, y, rr + 3, 0, TAU); ctx.stroke();
    }
  }
  if (S.shards) {
    ctx.lineCap = 'round';
    for (const h of S.shards) {
      const al = Math.min(1, h.life * 1.6), cx = Math.cos(h.a) * h.l, cy = Math.sin(h.a) * h.l, x = h.x + ox, y = h.y + oy;
      ctx.strokeStyle = `rgba(${h.rgb},${al * .25})`; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(x - cx, y - cy); ctx.lineTo(x + cx, y + cy); ctx.stroke();
      ctx.strokeStyle = `rgba(255,235,220,${al * .9})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x - cx, y - cy); ctx.lineTo(x + cx, y + cy); ctx.stroke();
    }
  }
  for (const l of S.loops) {
    const rgb = l.hit ? '190,140,255' : RGB.amber;
    ctx.beginPath(); l.pts.forEach((q, i) => i ? ctx.lineTo(q.x + ox, q.y + oy) : ctx.moveTo(q.x + ox, q.y + oy)); ctx.closePath();
    ctx.fillStyle = `rgba(${rgb},${l.life * (l.hit ? .35 : .1)})`; ctx.fill();
    ctx.strokeStyle = `rgba(${rgb},${l.life * .9})`; ctx.lineWidth = 3; ctx.stroke();
  }
  for (const b of S.bursts) {
    const x = b.x + ox, y = b.y + oy, rr = b.r * (1 + (1 - b.life) * 4);
    ctx.strokeStyle = `rgba(${b.rgb || '190,140,255'},${b.life})`; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, y, rr, 0, TAU); ctx.stroke();
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * TAU + b.r;
      ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * rr * .6, y + Math.sin(a) * rr * .6);
      ctx.lineTo(x + Math.cos(a) * rr * 1.25, y + Math.sin(a) * rr * 1.25); ctx.stroke();
    }
  }

  // distant glints so you can find embers in the dark
  for (const e of S.embers) {
    const x = e.x + ox, y = e.y + oy; if (!on(x, y, 10)) continue;
    const d = Math.hypot(x - W / 2, y - H / 2); if (d < R * .6) continue;
    const tw = .5 + .5 * Math.sin(clock * 2.2 + e.ph * 3);
    ctx.globalAlpha = (e.type === 'amber' ? .22 : .55) * tw;
    const sz = e.type === 'amber' ? 9 : 16; ctx.drawImage(SPR[e.type], x - sz / 2, y - sz / 2, sz, sz);
  }
  ctx.globalAlpha = 1;

  // eyes in the dark
  ctx.globalCompositeOperation = 'source-over';
  for (const s of S.shadows) {
    const x = s.x + ox, y = s.y + oy; if (!on(x, y, 20) || s.disguised) continue;
    const d = Math.hypot(x - W / 2, y - H / 2); if (d > R * 2) continue;
    const blink = Math.sin(clock * .9 + s.ph * 5) > .97 ? .1 : 1;
    const a = (s.chasing ? 1 : .5) * blink * (s.stun > 1 ? .35 : 1), K = KINDS[s.kind];
    const ang = Math.atan2(H / 2 - y, W / 2 - x), ex = Math.cos(ang) * s.r * .3, ey = Math.sin(ang) * s.r * .3;
    const bs = s.boss ? s.r / 15 : 1, sp = (s.kind === 'brute' ? 7 : s.kind === 'stalker' ? 3 : 4) * bs, er = (s.kind === 'brute' ? 2.6 : 1.8) * bs;
    ctx.fillStyle = `rgba(${K.eye},${a})`;
    ctx.beginPath(); ctx.arc(x + ex - sp, y + ey - 2 * bs, er, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(x + ex + sp, y + ey - 2 * bs, er, 0, TAU); ctx.fill();
    if (s.kind === 'brute') { ctx.beginPath(); ctx.arc(x + ex, y + ey - 8, er * .8, 0, TAU); ctx.fill(); }
    if (s.tether) {
      ctx.strokeStyle = `rgba(${K.eye},${.3 + .2 * Math.sin(clock * 20)})`; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(W / 2, H / 2); ctx.stroke();
    }
  }
  for (const d of S.deaths) if (on(d.x + ox, d.y + oy, 80)) drawDeathFlash(d, ox, oy);

  // recovered: a bright ring spreads out from where you were
  for (const r of S.mends) {
    const x = r.x + ox, y = r.y + oy, k = 1 - r.life, rr = pr + 8 + k * 150;
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = `rgba(${tint},${r.life * .9})`; ctx.lineWidth = 2 + 5 * r.life; ctx.beginPath(); ctx.arc(x, y, rr, 0, TAU); ctx.stroke();
    ctx.strokeStyle = `rgba(255,255,255,${r.life * .5})`; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, rr * .92, 0, TAU); ctx.stroke();
  }

  // the spark itself, with a red halo after a hit that stays until the ring goes out (so every skin shows it, even rainbow)
  if (S.recover > 0 && !S.dying) {
    const k = .85 + .15 * Math.sin(clock * 9), hr = pr * 3.4 + 4 * Math.sin(clock * 12);
    ctx.globalCompositeOperation = 'lighter';
    const hg = ctx.createRadialGradient(W / 2, H / 2, pr, W / 2, H / 2, hr);
    hg.addColorStop(0, `rgba(${LOW},${.55 * k})`); hg.addColorStop(1, `rgba(${LOW},0)`);
    ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(W / 2, H / 2, hr, 0, TAU); ctx.fill();
    ctx.strokeStyle = `rgba(${LOW},${.8 * k})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(W / 2, H / 2, hr * .8, 0, TAU); ctx.stroke();
  }
  if (!(S.inv > 0 && Math.floor(clock * 14) % 2) || S.dying) {
    ctx.globalCompositeOperation = 'lighter';
    const core = pr * (S.dying ? Math.max(0, 1 - S.dying / 1.4) : 1);
    if (core > .2) {
      const cg = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, core * 3);
      cg.addColorStop(0, 'rgba(255,255,255,1)'); cg.addColorStop(.28, `rgba(${tint},.95)`); cg.addColorStop(1, `rgba(${tint},0)`);
      ctx.fillStyle = cg; ctx.beginPath(); ctx.arc(W / 2, H / 2, core * 3, 0, TAU); ctx.fill();
    }
  }

  // the shield bubble, flickering as it runs out
  if (S.shield > 0) {
    const fl = S.shield < .7 ? (Math.floor(clock * 16) % 2 ? .35 : 1) : 1, br = bubbleR();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = `rgba(170,215,255,${.07 * fl})`; ctx.beginPath(); ctx.arc(W / 2, H / 2, br, 0, TAU); ctx.fill();
    ctx.strokeStyle = `rgba(200,230,255,${.75 * fl})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(W / 2, H / 2, br, 0, TAU); ctx.stroke();
    ctx.setLineDash([6, 10]); ctx.lineDashOffset = -clock * 30;
    ctx.strokeStyle = `rgba(200,230,255,${.35 * fl})`; ctx.beginPath(); ctx.arc(W / 2, H / 2, br - 5, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
  }

  // the burning embers cinders leave behind
  if (S.hazards.length) {
    ctx.globalCompositeOperation = 'lighter';
    for (const hz of S.hazards) {
      const x = hz.x + ox, y = hz.y + oy; if (!on(x, y, 12)) continue;
      const k = Math.min(1, hz.life / 2.4);
      if (LOWG) { ctx.globalAlpha = k; ctx.drawImage(SPR.hazard, x - 9, y - 9, 18, 18); ctx.globalAlpha = 1; continue; }
      const g = ctx.createRadialGradient(x, y, 0, x, y, 9);
      g.addColorStop(0, `rgba(255,200,120,${.8 * k})`); g.addColorStop(.4, `rgba(255,110,40,${.55 * k})`); g.addColorStop(1, 'rgba(255,90,30,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 9, 0, TAU); ctx.fill();
    }
  }

  // pulse rings
  for (const r of S.rings) {
    ctx.strokeStyle = `rgba(${r.rgb || '98,240,255'},${r.life * .8})`; ctx.lineWidth = 3 * r.life + 1;
    ctx.beginPath(); ctx.arc(r.x + ox, r.y + oy, r.r, 0, TAU); ctx.stroke();
  }

  // floating words
  ctx.globalCompositeOperation = 'source-over';
  ctx.font = '700 15px Nunito, ui-rounded, system-ui, sans-serif'; ctx.textAlign = 'center';
  for (const t of S.texts) {
    if (t.big) continue;
    ctx.fillStyle = `rgba(${t.rgb},${Math.min(1, t.life * 1.5)})`; ctx.fillText(t.txt, t.x + ox, t.y + oy);
  }
  // big words pop in, glow, and float up over the spark
  for (const t of S.texts) {
    if (!t.big) continue;
    const age = 1.6 - t.life, a = Math.min(1, t.life * 1.5), sc = age < .18 ? .6 + age / .18 * .55 : age < .3 ? 1.15 - (age - .18) / .12 * .15 : 1;
    ctx.save(); ctx.translate(t.x + ox, t.y + oy - 20); ctx.scale(sc, sc);
    ctx.font = '800 34px Nunito, ui-rounded, system-ui, sans-serif'; ctx.lineJoin = 'round';
    ctx.lineWidth = 6; ctx.strokeStyle = `rgba(4,6,26,${a * .85})`; ctx.strokeText(t.txt, 0, 0);
    ctx.shadowColor = `rgba(${t.rgb},${a})`; ctx.shadowBlur = blur(24); ctx.fillStyle = `rgba(${t.rgb},${a})`; ctx.fillText(t.txt, 0, 0);
    ctx.shadowBlur = blur(0); ctx.fillStyle = `rgba(255,255,255,${a * .55})`; ctx.fillText(t.txt, 0, 0);
    ctx.restore();
  }

  // a move lands: its name glows near the top
  if (S.move) {
    const t = S.move.t, a = t < .15 ? t / .15 : t > 1.4 ? Math.max(0, 1 - (t - 1.4) / .6) : 1, sc = t < .25 ? .7 + t * 1.2 : 1;
    ctx.save(); ctx.translate(W / 2, belowGoals(H * .2, 48) - t * 10); ctx.scale(sc, sc); ctx.textAlign = 'center';
    ctx.shadowColor = `rgba(255,190,90,${a})`; ctx.shadowBlur = blur(22);
    ctx.fillStyle = `rgba(255,246,220,${a})`; ctx.font = '400 36px Fraunces, Georgia, serif'; ctx.fillText(S.move.name, 0, 0);
    ctx.shadowBlur = blur(10); ctx.fillStyle = `rgba(255,210,122,${a})`; ctx.font = '700 14px Nunito, ui-rounded, system-ui, sans-serif';
    ctx.fillText(`+${S.move.embers} embers`, 0, 26);
    ctx.restore();
  }

  // the big count: pops in with a little overshoot, glows, drifts up and fades
  if (S.big) {
    const t = S.big.t, pop = t < .3 ? 1 + 1.7 * Math.pow(t / .3 - 1, 3) + .7 * Math.pow(t / .3 - 1, 2) : 1;
    const a = t < .15 ? t / .15 : t > 1.5 ? Math.max(0, 1 - (t - 1.5) / .7) : 1, y = belowGoals(H * .3, 84) - t * 14;
    ctx.save(); ctx.translate(W / 2, y); ctx.scale(pop, pop);
    ctx.globalCompositeOperation = 'lighter';
    const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, 120);
    halo.addColorStop(0, `rgba(255,200,110,${.35 * a})`); halo.addColorStop(1, 'rgba(255,200,110,0)');
    ctx.fillStyle = halo; ctx.fillRect(-140, -140, 280, 280);
    ctx.globalCompositeOperation = 'source-over'; ctx.textAlign = 'center';
    ctx.shadowColor = `rgba(255,190,90,${a})`; ctx.shadowBlur = blur(28);
    ctx.fillStyle = `rgba(255,246,220,${a})`; ctx.font = '300 78px Fraunces, Georgia, serif';
    ctx.fillText(S.big.n, 0, 12);
    ctx.shadowBlur = blur(14); ctx.fillStyle = `rgba(255,210,122,${a})`; ctx.font = '700 15px Nunito, ui-rounded, system-ui, sans-serif';
    if ('letterSpacing' in ctx) ctx.letterSpacing = '6px';
    ctx.fillText(S.big.label || 'DISPELLED', 3, 44);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    ctx.font = '700 14px Nunito, ui-rounded, system-ui, sans-serif'; ctx.shadowBlur = blur(10);
    if (S.big.mult) ctx.fillText(`×${S.big.mult} embers`, 0, 68);
    ctx.restore();
  }

  // joystick
  if (ptr.down && mode === 'play') {
    const dx = ptr.x - ptr.ox, dy = ptr.y - ptr.oy, d = Math.hypot(dx, dy), k = d > 55 ? 55 / d : 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = 'rgba(255,230,190,.18)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(ptr.ox, ptr.oy, 55, 0, TAU); ctx.stroke();
    ctx.fillStyle = 'rgba(255,210,122,.18)';
    ctx.beginPath(); ctx.arc(ptr.ox + dx * k, ptr.oy + dy * k, 20, 0, TAU); ctx.fill();
  }

  // screen feedback
  const edge = (rgb, a) => {
    const v = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .35, W / 2, H / 2, Math.max(W, H) * .75);
    v.addColorStop(0, `rgba(${rgb},0)`); v.addColorStop(1, `rgba(${rgb},${a})`); ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  };
  const soft = reduced ? .5 : 1;
  if (S.hit > 0) edge('110,40,200', S.hit * .9 * soft);
  if (S.vig > 0) edge('70,10,40', S.vig * .55 * soft);
  if (S.drain > 0) edge('40,190,100', S.drain * .4 * soft);
  if (S.burn > 0) edge('255,90,30', S.burn * 1.2 * soft);
  if (S.chill > .05) edge('170,220,255', S.chill * .35 * soft);
  if (S.flash > 0) { ctx.globalCompositeOperation = 'lighter'; edge('255,210,122', S.flash * .7 * soft); }
  ctx.globalCompositeOperation = 'source-over';
  ctx.restore();
}

/* ---------- HUD + screens ---------- */
let lastHud = '';
function hud(dt = 1 / 60) {
  const sb = $('shieldBtn'), ready = S.shield <= 0 && (S.shieldCd <= 0 || (!S.tut && shields() > 0));
  sb.style.setProperty('--p', S.shield > 0 ? S.shield / S.shieldDur : ready ? 1 : 1 - S.shieldCd / S.shieldCdMax);
  sb.classList.toggle('ready', ready); sb.classList.toggle('active', S.shield > 0);
  const g = Math.max(0, S.g), t = '', key = Math.round(g) + t + S.charges;
  if (key === lastHud) return; lastHud = key;
  $('meter').style.width = g + '%';
  $('meter').style.background = S.tint === 'amber' && g >= 30 && equipped('color') === 'amber' ? '' : `rgb(${tintRGB()})`;
  $('time').textContent = t;
  $('pulse').classList.toggle('on', S.charges > 0); $('charges').textContent = S.charges;
}

function menuMeta() {
  const best = store.get('best', 0), lantern = store.get('lantern', 0), parts = [];
  if (best) parts.push(`Longest glow ${best.toFixed(1)}s`);
  return parts.join('. ') + (parts.length ? '.' : '');
}
function paintMenu() {
  const n = store.get('level', 1);
  $('start').textContent = n > 1 ? `Continue · ${levelLabel(n)}` : 'Play';
  $('fresh').hidden = n <= 1;
  $('menuMeta').textContent = menuMeta();
  paintStoreBtns();
}
// both store buttons carry your ember balance
function paintStoreBtns() { document.querySelectorAll('.storeBtn .bal').forEach(b => { b.textContent = embers() ? embers().toLocaleString() : ''; }); }
paintMenu();
const stars = () => '★'.repeat(S.stars) + '☆'.repeat(3 - S.stars);
// a cleared level with 2 stars pays 50 bonus embers, with 3 stars 100
const STAR_BONUS = [0, 0, 50, 100];

function end() {
  if (!S.tut) track('level_failed', { level_id: levelLabel(S.level), level_number: S.level, reason: 'light_out', progress_pct: Math.round(100 * S.prog / (S.target || 1)), stars: S.stars, revived: !!S.revived });
  showResults(false);
}
function showResults(cleared) {
  if (!cleared) { mode = 'over'; M.mode = 'over'; } if (A.ac) A.filter.frequency.setTargetAtTime(1500, A.ac.currentTime, .4); $('hud').classList.remove('on'); $('pulse').classList.remove('on'); $('shieldBtn').classList.remove('on');
  const prev = store.get('best', 0), isBest = S.t > prev;
  if (isBest) store.set('best', S.t);
  const got = bank(), bonus = cleared ? STAR_BONUS[S.stars] : 0;
  if (bonus) { addEmbers(bonus); store.set('lantern', store.get('lantern', 0) + bonus); }
  $('best').textContent = cleared || S.timedOut ? stars() : isBest && prev ? 'New longest glow' : '';
  $('sTime').textContent = S.t.toFixed(1) + 's';
  $('sPeak').textContent = Math.round(S.peak);
  $('sEmbers').textContent = S.absorbed;
  $('sClose').textContent = S.close;
  $('sKills').textContent = S.kills;
  $('sBounty').textContent = S.gDone || 0;
  $('bounty').classList.remove('on', 'win', 'fail');
  $('overMeta').textContent = [got ? `+${got} ${got === 1 ? 'ember' : 'embers'} this run` : '', bonus ? `+${bonus} star bonus` : ''].filter(Boolean).join(' · ');
  $('bossbar').classList.remove('on');
  postBests(S.t);
  paintStoreBtns();
  $('menuMeta').textContent = menuMeta();
  $('overTitle').textContent = cleared ? `Level ${levelLabel(S.level)} clear` : S.timedOut ? 'Out of time' : 'Your light went out';
  $('next').hidden = !cleared; $('revive').hidden = cleared || S.revived || S.timedOut; $('again').hidden = cleared;
  $('revive').textContent = adsAvailable() ? 'Watch an ad to continue' : 'Continue (once per level)';
  if (!$('revive').hidden && adsAvailable()) track('ad_offer_shown', { placement: 'continue', reward: 'revive' });
  const newWorld = S.level % 5 === 0;
  $('next').textContent = newWorld ? `Enter ${WORLDS[(S.level / 5) % WORLDS.length].name}` : 'Next level';
  drawMap();
  $('over').classList.add('on');
  $(cleared ? 'next' : S.revived || S.timedOut ? 'again' : 'revive').focus({ preventScroll: true });
}

function drawMap() {
  const m = $('map'), c = m.getContext('2d'), size = m.width;
  c.globalCompositeOperation = 'source-over'; c.fillStyle = `rgb(${WORLDS[S.world].bg})`; c.fillRect(0, 0, size, size);
  const b = S.bb, span = Math.max(b.x1 - b.x0, b.y1 - b.y0, 300) * 1.3;
  const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
  const sx = (cx - span / 2) * TS, sy = (cy - span / 2) * TS, ss = span * TS;
  c.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 3; i++) c.drawImage(trail, sx, sy, ss, ss, 0, 0, size, size);
  const ex = (S.p.x - (cx - span / 2)) / span * size, ey = (S.p.y - (cy - span / 2)) / span * size;
  const g = c.createRadialGradient(ex, ey, 0, ex, ey, 16);
  g.addColorStop(0, 'rgba(255,255,255,.9)'); g.addColorStop(1, 'rgba(255,200,110,0)');
  c.fillStyle = g; c.beginPath(); c.arc(ex, ey, 16, 0, TAU); c.fill();
}

/* ---------- loop ---------- */
newRun(store.get('level', 1));
document.body.style.background = `rgb(${WORLDS[S.world].bg})`;
let last = 0, paused = false;
// on High, if play runs under about 40 frames a second for 8 seconds, suggest Graphics: Low (once ever)
const slow = { t: 0, n: 0 };
function watchSpeed(gap) {
  if (LOWG || store.get('gfxTip', false) || S.tut || S.t < 4 || gap > .25) return;
  slow.t += gap; slow.n++;
  if (slow.t < 8) return;
  if (slow.n / slow.t < 40) { store.set('gfxTip', true); track('slow_device', { fps: Math.round(slow.n / slow.t) }); notice('Running slowly?', 'Try Graphics: Low in Settings.', 0, 7); }
  slow.t = slow.n = 0;
}
function frame(ts) {
  const gap = (ts - last) / 1000 || 0, dt = Math.min(.05, gap); last = ts;
  if (paused) { requestAnimationFrame(frame); return; }
  clock += dt;
  if (mode === 'play') watchSpeed(gap);
  if (mode === 'play') { update(dt); hud(dt); }
  else if (mode === 'zip') zipUpdate(dt);
  else if (mode === 'intro') drawIntro();
  if ($('shadows').classList.contains('on')) paintDex();
  else if (mode === 'menu') { S.p.x += Math.cos(clock * .3) * 12 * dt; S.p.y += Math.sin(clock * .23) * 12 * dt; S.g = 45 + Math.sin(clock * .8) * 6; }
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
// leaving the app mid-level opens the pause screen, so you come back to a still game
function sleep(hidden) {
  last = performance.now(); ptr.down = false; paused = hidden;
  if (hidden) pauseGame();
  if (A.ac) { if (hidden) A.ac.suspend(); else { A.ac.resume(); M.next = A.ac.currentTime + .1; } }
}
/* ---------- session telemetry ---------- */
installErrorCapture();
// where the player is, for session_end (read before the pause screen opens)
function screenName() {
  const on = id => $(id).classList.contains('on');
  if (on('shop')) return 'store'; if (on('board')) return 'leaderboard'; if (on('settings')) return 'settings'; if (on('shadows')) return 'shadows';
  if (mode === 'play' || mode === 'pause' || mode === 'intro' || mode === 'zip') return S.tut ? 'tutorial' : mode === 'pause' ? 'pause' : 'gameplay';
  if (mode === 'clear' || mode === 'over') return 'results';
  return mode === 'ad' ? 'ad' : 'menu';
}
// session_end goes out once each time the game is hidden (leaving the app or tab) or quit
let sessionOpen = true, sessionAt = bootAt;
function endSession(trigger) {
  if (!sessionOpen) return;
  sessionOpen = false;
  track('session_end', { screen: screenName(), trigger, duration_seconds: Math.round((Date.now() - sessionAt) / 1000) });
}
onQuit(() => endSession('quit'));
track('load_finished', { load_ms: Date.now() - bootAt });
track('session_start', { first_time_player: !store.get('tutorial', false) && store.get('level', 1) === 1, graphics: LOWG ? 'low' : 'high' });
ftue('ftue_load_complete');
const firstTap = () => {
  removeEventListener('pointerdown', firstTap, true); removeEventListener('keydown', firstTap, true);
  track('first_tap', { ms_since_load: Date.now() - bootAt }); ftue('ftue_first_tap');
};
addEventListener('pointerdown', firstTap, true); addEventListener('keydown', firstTap, true);

document.addEventListener('visibilitychange', () => { if (document.hidden) endSession('hidden'); else if (!sessionOpen) { sessionOpen = true; sessionAt = Date.now(); track('session_start', { first_time_player: false, resumed: true, graphics: LOWG ? 'low' : 'high' }); } sleep(document.hidden); });
onPause(() => sleep(true));
onResume(() => sleep(false));
