import { store, buzz, onPause, onResume, postScore, topScores } from './run.js';

// ---------- tuning ----------
const PLAYER_SPEED = 95;      // world units a second
const CATCH_R = 14;           // how close the bulge has to get
const WARM_LOSS = 9;          // warmth lost a second while standing still
const WARM_GAIN = 13;         // warmth gained a second while walking
const TRAIL_LIFE = 5.5;       // seconds a tunnel ridge stays visible
const PRINT_LIFE = 9;         // seconds a footprint stays visible
const SECOND_BEAST_AT = 8;    // flags before another one wakes up
const THIRD_BEAST_AT = 18;
const BOOST_TIME = 6;         // seconds a speed boost lasts
const BOOST_SPEED = 1.5;      // how much faster you walk with it
const LURE_TIME = 4.5;        // seconds a thrown noisemaker keeps them busy
const THROW_RANGE = 170;      // how far a noisemaker flies
const MAX_LURES = 3;          // how many noisemakers you can carry
const NEAR_R = 36;             // a pass this close without a catch is a close call
const NEAR_WARM = 20;         // warmth a close call gives back
const LUNGE_FROM = 5;         // flags before it starts lunging
const LUNGE_WIND = 0.42;      // seconds it rears up before a lunge (your cue to step aside)
const LUNGE_TIME = 0.3;       // seconds the lunge lasts
const LUNGE_SPEED = 320;
const LUNGE_EVERY = 5;        // seconds between lunges
const PICKUP_WAIT = 2.5;      // seconds after a flag before the next pickup appears
// The first flags are gentle: it starts barely faster than you and guesses badly.
// Each flag makes it faster, sharper-turning, better at guessing and quicker to react.
const FLAG_MONEY = 100;       // what the first flag of a run pays; each one after pays double...
const FLAG_DOUBLES = 6;       // ...up to this many doublings (64x), where it stays for the rest of the run
const MONEY_MAX = 999999999;  // the most money you can hold
const LIVES_MAX = 3;          // the Extra life upgrade is only offered while you hold fewer than this
const PERK_EVERY = 2;         // pick an upgrade every this many flags
const SAFE_TIME = 2.5;        // seconds nothing can catch you after an extra life is used

// The store: upgrades you keep for good. A level costs base x mult^(levels owned).
const SHOP = [
  { id: 'speed', name: 'Fast boots', per: '+4% walking speed', max: 5, base: 1500, mult: 3 },
  { id: 'warm', name: 'Thick coat', per: '+15 max warmth', max: 5, base: 1000, mult: 3 },
  { id: 'life', name: 'Extra life', per: 'Start every run with +1 life', max: 2, base: 20000, mult: 8 },
  { id: 'pouch', name: 'Noisemaker pouch', per: 'Start with and carry +1 noisemaker', max: 3, base: 3000, mult: 4 },
  { id: 'bounty', name: 'Flag bounty', per: 'The first flag pays +50', max: 4, base: 2500, mult: 4 },
  { id: 'boost', name: 'Long boost', per: 'Speed boosts last 1.5s longer', max: 3, base: 1200, mult: 3 }
];
// Run upgrades: every PERK_EVERY flags you pick one of three. They last until the run ends.
// `max` is how many times one can be taken in a run; one that's full is no longer offered.
const PERKS = [
  { id: 'life', name: 'Extra life', text: 'Survive one catch or freeze', take: r => { r.lives++; } },
  { id: 'speed', max: 5, name: 'Quick feet', text: '+10% walking speed', take: r => { r.speed += 0.1; } },
  { id: 'lure', max: 3, name: 'Noisemakers', text: '+2 noisemakers, and room for one more', take: r => { r.maxLures++; G.lures = Math.min(r.maxLures, G.lures + 2); } },
  { id: 'warm', max: 4, name: 'Warm layers', text: '+25 max warmth, and warm right up', take: r => { r.maxWarm += 25; G.warm = r.maxWarm; } },
  { id: 'quiet', max: 3, name: 'Soft steps', text: 'It guesses worse when you stop', take: r => { r.quiet += 0.3; } },
  { id: 'listen', max: 3, name: 'Hold your breath', text: 'It listens longer before moving on', take: r => { r.listen += 0.5; } },
  { id: 'reach', max: 2, name: 'Long reach', text: 'Grab flags and pickups from farther away', take: r => { r.reach += 0.6; } },
  { id: 'pay', max: 4, name: 'Payday', text: '+50% money from every flag', take: r => { r.pay += 0.5; } }
];

const TUNE = {
  speed: 86, speedUp: 6, speedMax: 190,      // how fast it hunts (you walk at 95), and how much faster per flag
  turn: 1.45, turnUp: 0.06, turnMax: 2.6,    // how sharply it turns
  deaf: 18, hear: 0.62, hearUp: 0.02, hearMin: 0.3,   // how badly it guesses once you stop
  listen: 1.5, listenUp: 0.05, listenMin: 0.9,        // how long it stops to listen
  react: 0.75, reactUp: 0.03, reactMin: 0.45,         // the beat before it comes after you
  wander: 66, grip: 2
};
const hearing = s => Math.max(TUNE.hearMin, TUNE.hear - TUNE.hearUp * s);
const listenTime = s => Math.max(TUNE.listenMin, TUNE.listen - TUNE.listenUp * s);
const reactTime = s => Math.max(TUNE.reactMin, TUNE.react - TUNE.reactUp * s);
const huntSpeed = s => Math.min(TUNE.speedMax, TUNE.speed + TUNE.speedUp * s);
const huntTurn = s => Math.min(TUNE.turnMax, TUNE.turn + TUNE.turnUp * s);   // radians a second

const $ = id => document.getElementById(id);

// ---------- canvas ----------
const cv = $('game');
const ctx = cv.getContext('2d');
let W = 0, H = 0, S = 1, VW = 0, VH = 0, dpr = 1, snowPattern = null;
// The tilted view: the ground is drawn squashed to K of its depth, so you look across the snow
// and not straight down. The world is deeper than the screen is tall to make up for it.
const K = 0.62, TOP = 150 / K;   // TOP: the strip of snow under the HUD that flags and pickups stay out of
const Y = y => y * K;           // where a point on the ground lands on the screen
// the bottom-right corner belongs to the Throw button: nothing to collect is put under it
const underButton = (x, y) => x > VW - 130 / S && y > VH - 135 / (S * K);

function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth; H = window.innerHeight;
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  S = Math.min(1.7, Math.max(0.55, Math.min(W, H) / 470));
  VW = W / S; VH = H / S / K;
  if (G.player) { G.player.x = clamp(G.player.x, 14, VW - 14); G.player.y = clamp(G.player.y, TOP * 0.45, VH - 14); }
  if (G.flag) placeFlagInside();
  if (G.pickup) { G.pickup.x = clamp(G.pickup.x, 36, VW - 36); G.pickup.y = clamp(G.pickup.y, TOP, VH - 40); }
}

function makeSnowPattern() {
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

// ---------- helpers ----------
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);
const angDiff = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

// ---------- state ----------
const G = {
  mode: 'title',        // title | play | dying | over
  t: 0, score: 0, best: 0, warm: 100, started: false,
  player: null, beasts: [], prints: [], parts: [], rings: [], flakes: [], flag: null,
  pickup: null, pickupT: 0, boost: 0, lures: 0, lure: null, shot: null,
  slabs: [], pops: [], jaws: null, slow: 0, closeCalls: 0,
  run: null, streak: 0, earned: 0, safe: 0, perks: [],
  shake: 0, dieT: 0, overT: 0, cause: ''
};
window.__G = G; window.__T = TUNE;   // handy for poking at the game from the console
window.__test = { reset: () => reset(), setMove: f => { botMove = f; } };

G.best = store.get('best', 0);

// ---------- money and the store ----------
let bank = store.get('money', 0);
const owned = store.get('shop', {});            // store levels by id
const lvl = id => owned[id] || 0;
const price = it => Math.round(it.base * Math.pow(it.mult, lvl(it.id)));
function fmt(n) {
  n = Math.floor(n);
  if (n < 10000) return n.toLocaleString('en-US');
  const units = ['K', 'M', 'B', 'T', 'Q'];
  let u = -1;
  while (n >= 1000 && u < units.length - 1) { n /= 1000; u++; }
  return (n >= 100 ? Math.floor(n) : Math.floor(n * 10) / 10) + units[u];
}
// Money stops piling up at MONEY_MAX. A balance already past it (from before there was a cap) is left alone.
function addMoney(n) { bank = Math.max(bank, Math.min(MONEY_MAX, bank + n)); store.set('money', bank); }
// what the next flag of this run pays
const flagValue = () => Math.round((FLAG_MONEY + 50 * lvl('bounty')) * Math.pow(2, Math.min(G.streak, FLAG_DOUBLES)) * G.run.pay);

function reset() {
  // what you start a run with: the basics plus whatever the store has added
  G.run = {
    speed: 1 + 0.04 * lvl('speed'), maxWarm: 100 + 15 * lvl('warm'), lives: lvl('life'),
    maxLures: MAX_LURES + lvl('pouch'), boostTime: BOOST_TIME + 1.5 * lvl('boost'),
    quiet: 1, listen: 0, reach: 1, pay: 1
  };
  G.streak = 0; G.earned = 0; G.safe = 0; G.perks = [];
  G.t = 0; G.score = 0; G.warm = G.run.maxWarm; G.started = false; G.shake = 0; G.dieT = 0; G.overT = 0;
  G.player = { x: VW / 2, y: VH / 2, fx: 0, fy: 1, moving: false, stepT: 0, printT: 0, foot: 1, walk: 0 };
  G.beasts = []; G.prints = []; G.parts = []; G.rings = [];
  G.slabs = []; G.pops = []; G.jaws = null; G.slow = 0; G.closeCalls = 0;
  G.pickup = null; G.pickupT = 4; G.boost = 0; G.lures = 1 + lvl('pouch'); G.lure = null; G.shot = null;
  G.beasts.push(makeBeast());
  placeFlag();
  hud();
}

// ---------- pickups ----------
// One lies on the snow at a time: a speed boost, or a noisemaker to throw.
function placePickup() {
  const p = G.player, f = G.flag;
  let kind = Math.random() < 0.5 ? 'boost' : 'lure';
  if (G.lures >= G.run.maxLures) kind = 'boost';
  for (let i = 0; i < 30; i++) {
    const x = rand(36, VW - 36), y = rand(TOP, VH - 40);
    if (underButton(x, y)) continue;
    if (Math.hypot(x - p.x, y - p.y) > 110 && Math.hypot(x - f.x, y - f.y) > 70) { G.pickup = { x, y, kind, born: G.t }; return; }
  }
}
const seen = store.get('seen', {});   // which pickup hints this player has already had
function hint(key, text) {
  if (seen[key]) return;
  seen[key] = 1; store.set('seen', seen); note(text);
}
function takePickup() {
  const k = G.pickup;
  G.pickup = null; G.pickupT = 99;   // the next one comes after the next flag
  sfx.pickup(); buzz('light'); puff(k.x, k.y, 10, 80, 0.5);
  if (k.kind === 'boost') { G.boost = G.run.boostTime; hint('boost', 'Speed boost'); }
  else { G.lures = Math.min(G.run.maxLures, G.lures + 1); hint('lure', 'Noisemaker: throw it to draw them away'); }
}
// Throws a noisemaker the way you're facing. While it rattles, they go for it and can't hear you.
function throwLure() {
  if (G.mode !== 'play' || G.lures < 1 || G.shot) return;
  const p = G.player;
  G.lures--;
  G.shot = { x0: p.x, y0: p.y, x1: clamp(p.x + p.fx * THROW_RANGE, 16, VW - 16), y1: clamp(p.y + p.fy * THROW_RANGE, TOP, VH - 16), t: 0 };
  sfx.throw(); buzz('light'); hud();
}


function makeBeast() {
  // comes in from the edge point farthest from the player
  const p = G.player, spots = [];
  for (const fx of [0, 0.5, 1]) for (const fy of [0, 0.5, 1]) {
    if (fx === 0.5 && fy === 0.5) continue;
    spots.push({ x: fx * VW, y: fy * VH });
  }
  spots.sort((a, b) => Math.hypot(b.x - p.x, b.y - p.y) - Math.hypot(a.x - p.x, a.y - p.y));
  const s = spots[Math.floor(Math.random() * 2)];
  return {
    x: s.x, y: s.y, a: Math.atan2(VH / 2 - s.y, VW / 2 - s.x), sp: 60,
    state: 'wander', st: 0, react: 0, tx: 0, ty: 0, wd: 0, wt: 0, wob: Math.random() * 6, trail: [], hunting: false, fed: false,
    hist: [], rise: 0.3, spine: 0, ear: 0, close: false, closeCd: 0, lungeCd: 3, leapt: false
  };
}

function placeFlag() {
  const p = G.player, minD = Math.min(VW, VH) * 0.42;
  let best = null;
  for (let i = 0; i < 30; i++) {
    const f = { x: rand(36, VW - 36), y: rand(TOP, VH - 40) };
    if (underButton(f.x, f.y)) continue;
    const d = Math.hypot(f.x - p.x, f.y - p.y);
    if (!best || d > best.d) best = { ...f, d };
    if (d >= minD) break;
  }
  if (!best) best = { x: VW / 2, y: VH / 2 };
  G.flag = { x: best.x, y: best.y, born: G.t };
}
function placeFlagInside() {
  G.flag.x = clamp(G.flag.x, 36, VW - 36); G.flag.y = clamp(G.flag.y, TOP, VH - 40);
}

// ---------- input ----------
const inp = { active: false, id: null, ax: 0, ay: 0, cx: 0, cy: 0, keys: new Set() };

function begin() {
  if (storeOpen || G.mode === 'pick') return;
  audioInit();
  if (G.mode === 'title') { G.mode = 'play'; show('title', false); }
  else if (G.mode === 'over' && G.overT > 0.45) { reset(); G.mode = 'play'; show('over', false); }
}

window.addEventListener('pointerdown', e => {
  if (e.target.closest && e.target.closest('button')) return;
  if (storeOpen || G.mode === 'pick') return;
  begin();
  inp.active = true; inp.id = e.pointerId;
  inp.ax = inp.cx = e.clientX; inp.ay = inp.cy = e.clientY;
});
window.addEventListener('pointermove', e => {
  if (!inp.active || e.pointerId !== inp.id) return;
  inp.cx = e.clientX; inp.cy = e.clientY;
  // the stick's centre follows a long drag, so turning back is always quick
  const dx = inp.cx - inp.ax, dy = inp.cy - inp.ay, d = Math.hypot(dx, dy), max = 56;
  if (d > max) { inp.ax = inp.cx - dx / d * max; inp.ay = inp.cy - dy / d * max; }
});
const lift = e => { if (e.pointerId === inp.id) inp.active = false; };
window.addEventListener('pointerup', lift);
window.addEventListener('pointercancel', lift);
window.addEventListener('contextmenu', e => e.preventDefault());

const KEYS = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0], w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0] };
window.addEventListener('keydown', e => {
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (G.mode === 'pick') { if ('123'.includes(k)) { const b = $('perks').children[+k - 1]; if (b) takePerk(b.dataset.id); } return; }
  if (storeOpen) { if (k === 'Escape') closeStore(); return; }
  if (KEYS[k]) { e.preventDefault(); inp.keys.add(k); begin(); }
  else if (k === ' ' || k === 'e') { e.preventDefault(); if (G.mode === 'play') throwLure(); else begin(); }
  else if (k === 'Enter') begin();
});
window.addEventListener('keyup', e => inp.keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key));
window.addEventListener('blur', () => { inp.keys.clear(); inp.active = false; });

let botMove = null;   // tests can drive the player
function moveDir() {
  if (botMove) return botMove(G);
  let x = 0, y = 0;
  for (const k of inp.keys) { x += KEYS[k][0]; y += KEYS[k][1]; }
  if (inp.active) {
    const dx = inp.cx - inp.ax, dy = inp.cy - inp.ay;
    if (Math.hypot(dx, dy) > 9) { x = dx; y = dy; }
  }
  y /= K;   // so you walk the way your thumb points on the tilted ground
  const d = Math.hypot(x, y);
  return d > 0 ? [x / d, y / d] : null;
}

// ---------- sound ----------
let AC = null, master = null, rumbleGain = null, noiseBuf = null, muted = store.get('muted', false);

function audioInit() {
  if (AC) { if (AC.state === 'suspended' && !paused) AC.resume().catch(() => {}); return; }
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    master = AC.createGain(); master.gain.value = muted ? 0 : 1; master.connect(AC.destination);

    noiseBuf = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    // wind
    const wind = AC.createBufferSource(); wind.buffer = noiseBuf; wind.loop = true;
    const wf = AC.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 420; wf.Q.value = 0.5;
    const wg = AC.createGain(); wg.gain.value = 0.05;
    const lfo = AC.createOscillator(); lfo.frequency.value = 0.13;
    const lg = AC.createGain(); lg.gain.value = 180;
    lfo.connect(lg); lg.connect(wf.frequency); lfo.start();
    wind.connect(wf); wf.connect(wg); wg.connect(master); wind.start();

    // the thing: a low grinding rumble that gets louder as it gets closer
    rumbleGain = AC.createGain(); rumbleGain.gain.value = 0;
    const rf = AC.createBiquadFilter(); rf.type = 'lowpass'; rf.frequency.value = 240;
    for (const f of [55, 83.5]) {
      const o = AC.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(rf); o.start();
    }
    const trem = AC.createGain(); trem.gain.value = 0.7;
    const tl = AC.createOscillator(); tl.frequency.value = 11; const tg = AC.createGain(); tg.gain.value = 0.3;
    tl.connect(tg); tg.connect(trem.gain); tl.start();
    rf.connect(trem); trem.connect(rumbleGain); rumbleGain.connect(master);
  } catch (e) { AC = null; }
}

function noiseHit(freq, q, vol, dur, type) {
  if (!AC) return;
  const s = AC.createBufferSource(); s.buffer = noiseBuf;
  const f = AC.createBiquadFilter(); f.type = type || 'bandpass'; f.frequency.value = freq; f.Q.value = q;
  const g = AC.createGain(), t = AC.currentTime;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f); f.connect(g); g.connect(master); s.start(t, Math.random() * 1.5, dur + 0.05);
}
function tone(freq, to, vol, dur, type, delay) {
  if (!AC) return;
  const o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime + (delay || 0);
  o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
}
const sfx = {
  step: () => noiseHit(rand(1200, 2100), 1.2, 0.11, 0.09),
  flag: () => { tone(660, 0, 0.16, 0.18, 'triangle'); tone(990, 0, 0.16, 0.3, 'triangle', 0.09); },
  caught: () => { tone(120, 28, 0.6, 0.7); noiseHit(500, 0.6, 0.5, 0.6, 'lowpass'); },
  froze: () => { tone(1400, 500, 0.12, 0.9, 'triangle'); noiseHit(5000, 2, 0.12, 0.8); },
  pickup: () => { tone(520, 0, 0.14, 0.12, 'triangle'); tone(780, 0, 0.14, 0.2, 'triangle', 0.07); },
  throw: () => noiseHit(900, 0.8, 0.12, 0.25),
  rattle: () => { noiseHit(rand(2600, 3400), 6, 0.2, 0.06); tone(rand(1500, 1900), 0, 0.05, 0.05, 'square'); },
  growl: () => tone(95, 55, 0.4, 0.4, 'sawtooth'),
  lunge: () => { tone(70, 240, 0.4, 0.3, 'sawtooth'); noiseHit(700, 0.6, 0.4, 0.35, 'lowpass'); },
  close: () => { noiseHit(2600, 1, 0.16, 0.22); tone(880, 1320, 0.14, 0.22, 'triangle'); },
  snap: () => { noiseHit(1800, 3, 0.5, 0.07); tone(200, 60, 0.5, 0.12, 'square'); },
  wake: () => { tone(70, 40, 0.5, 0.9, 'sawtooth'); noiseHit(300, 0.7, 0.3, 0.8, 'lowpass'); }
};

$('mute').addEventListener('click', e => {
  muted = !muted; e.currentTarget.classList.toggle('off', muted);
  e.currentTarget.setAttribute('aria-label', muted ? 'Turn sound on' : 'Mute sound');
  audioInit(); if (master) master.gain.value = muted ? 0 : 1;
  store.set('muted', muted);
});
$('mute').classList.toggle('off', muted);
$('throw').addEventListener('pointerdown', e => { e.preventDefault(); audioInit(); throwLure(); });

// ---------- screen text ----------
const show = (id, on) => $(id).classList.toggle('on', on);
let noteTimer = 0;
function note(text) {
  $('note').textContent = text; show('note', true);
  clearTimeout(noteTimer); noteTimer = setTimeout(() => show('note', false), 2400);
}
// the top five on the game-over screen, plus your own place when you're below them
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let boardReq = 0;
async function paintBoard() {
  const req = ++boardReq, el = $('board');
  el.innerHTML = '';
  const r = await topScores();
  if (req !== boardReq || !r || !r.top.length) return;
  const meId = r.me && r.me.profileId;
  const row = (e, me) => `<li class="${me ? 'me' : ''}"><span>${e.rank ?? '–'}</span><span>${esc(e.username || 'Player')}${me ? ' (you)' : ''}</span><span>${e.score}</span></li>`;
  let html = r.top.map(e => row(e, meId && e.profileId === meId)).join('');
  if (r.me && !r.top.some(e => e.profileId === meId)) html += row(r.me, true);
  el.innerHTML = html;
}

function hud() {
  $('score').textContent = G.score;
  $('warmBar').style.width = clamp(G.warm / G.run.maxWarm * 100, 0, 100) + '%';
  $('money').textContent = fmt(bank);
  $('lives').textContent = '♥'.repeat(Math.min(G.run.lives, 6));
  $('nextFlag').textContent = G.mode === 'play' ? 'next flag +' + fmt(flagValue()) + (G.streak >= FLAG_DOUBLES ? ' (max)' : '') : '';
  $('warm').classList.toggle('low', G.warm < 35);
  $('throw').hidden = G.lures < 1 || G.mode !== 'play';
  $('lures').textContent = G.lures;
}

// ---------- update ----------
function puff(x, y, n, speed, life) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = rand(0.3, 1) * speed;
    G.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(0.5, 1) * life, max: life, r: rand(1.5, 4) });
  }
}

// chunks of snow crust thrown up as it ploughs through
function slab(x, y, a, v) {
  const life = rand(0.6, 1.1);
  G.slabs.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, rot: rand(0, 6), vr: rand(-7, 7), life, l0: life, hop: rand(8, 22), max: 1.1, s: rand(3, 6.5) });
}
function crack(x, y, n, v) { for (let i = 0; i < n; i++) slab(x, y, rand(0, 6.283), rand(0.4, 1) * v); }

function die(cause, by) {
  G.mode = 'dying'; G.cause = cause; G.dieT = 0; G.slow = 0;
  if (cause === 'caught') {
    // jaws come up out of the snow around you and snap shut
    G.jaws = { x: G.player.x, y: G.player.y, a: by ? by.a : 0, t: 0, snapped: false };
    G.shake = 14; puff(G.player.x, G.player.y, 46, 190, 0.9); crack(G.player.x, G.player.y, 16, 150); sfx.caught();
    buzz('heavy');
  } else sfx.froze();
}

// An extra life: you're thrown clear, everything near you is stunned, and the flag money starts over.
function useLife() {
  const p = G.player;
  G.run.lives--; G.streak = 0; G.safe = SAFE_TIME; G.warm = Math.max(G.warm, G.run.maxWarm * 0.6);
  for (const b of G.beasts) {
    const d = Math.hypot(b.x - p.x, b.y - p.y) || 1;
    if (d < 90) { b.x += (b.x - p.x) / d * 45; b.y += (b.y - p.y) / d * 45; b.hist = []; }
    b.state = 'listen'; b.st = -1.2; b.sp = 0; b.close = false;
  }
  G.shake = 12; puff(p.x, p.y, 30, 170, 0.8); crack(p.x, p.y, 14, 150);
  G.pops.push({ x: p.x, y: p.y - 18, t: G.t, text: 'EXTRA LIFE!' });
  sfx.caught(); buzz('heavy'); note('Extra life used: flag money starts over');
}

// Every PERK_EVERY flags the game stops and you pick one of three run upgrades.
function offerPerks() {
  // only upgrades that aren't full yet; fewer than three are offered when few are left
  const taken = id => G.perks.filter(x => x === id).length;
  const pool = PERKS.filter(k => k.id === 'life' ? G.run.lives < LIVES_MAX : taken(k.id) < k.max), pick = [];
  if (!pool.length) return;
  while (pick.length < 3 && pool.length) pick.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  G.mode = 'pick'; G.pickAt = performance.now(); inp.active = false; inp.keys.clear();
  $('perks').innerHTML = pick.map((k, i) => `<button class="perk" data-id="${k.id}"><b>${k.name}</b><span>${k.text}</span><small>${i + 1}</small></button>`).join('');
  show('pick', true); hud();
}
function takePerk(id) {
  const k = PERKS.find(x => x.id === id);
  if (!k || G.mode !== 'pick' || performance.now() - G.pickAt < 350) return;   // no picking by accident mid-drag
  k.take(G.run); G.perks.push(id);
  G.mode = 'play'; show('pick', false); sfx.pickup(); buzz('light'); lastT = performance.now(); hud();
}
$('perks').addEventListener('click', e => { const b = e.target.closest('.perk'); if (b) takePerk(b.dataset.id); });

let storeOpen = false;
function paintStore() {
  $('storeMoney').textContent = fmt(bank);
  $('shopList').innerHTML = SHOP.map(it => {
    const l = lvl(it.id), full = l >= it.max, cost = price(it);
    const pips = '●'.repeat(l) + '○'.repeat(it.max - l);
    return `<li><div><b>${it.name}</b><span>${it.per}</span><em>${pips}</em></div>` +
      `<button class="buy" data-id="${it.id}" ${full || cost > bank ? 'disabled' : ''}>${full ? 'Max' : fmt(cost)}</button></li>`;
  }).join('');
}
function openStore() { audioInit(); storeOpen = true; paintStore(); show('store', true); }
function closeStore() {
  storeOpen = false; show('store', false);
  if (G.mode === 'over') $('overMoney').textContent = `Earned ${fmt(G.earned)}  ·  You have ${fmt(bank)}`;
  if (G.mode !== 'play') { const keep = G.mode; reset(); G.mode = keep === 'pick' ? 'play' : keep; }   // show what you bought
  hud();
}
$('shopList').addEventListener('click', e => {
  const b = e.target.closest('.buy'); if (!b) return;
  const it = SHOP.find(x => x.id === b.dataset.id), cost = price(it);
  if (!it || lvl(it.id) >= it.max || cost > bank) return;
  bank -= cost; owned[it.id] = lvl(it.id) + 1;
  store.set('money', bank); store.set('shop', owned);
  sfx.pickup(); buzz('light'); paintStore();
});
for (const id of ['storeBtn', 'storeBtn2']) $(id).addEventListener('click', openStore);
$('storeDone').addEventListener('click', closeStore);

// It went right past you and missed: a beat of slow motion and some warmth back.
function closeCall() {
  const p = G.player;
  G.closeCalls++; G.warm = Math.min(G.run.maxWarm, G.warm + NEAR_WARM); G.slow = 0.4; G.shake = Math.max(G.shake, 6);
  G.pops.push({ x: p.x, y: p.y - 18, t: G.t, text: 'CLOSE!' });
  sfx.close(); buzz('medium');
}

function update(dt) {
  if (G.slow > 0) { G.slow -= dt; dt *= 0.4; }
  G.t += dt;
  const p = G.player;
  const playing = G.mode === 'play';

  // player
  const dir = playing ? moveDir() : null;
  p.moving = !!dir;
  if (dir) {
    G.started = true;
    p.fx = dir[0]; p.fy = dir[1];
    const sp = PLAYER_SPEED * G.run.speed * (G.boost > 0 ? BOOST_SPEED : 1);
    p.x = clamp(p.x + dir[0] * sp * dt, 14, VW - 14);
    p.y = clamp(p.y + dir[1] * sp * dt, TOP * 0.45, VH - 14);
    p.walk += dt * (G.boost > 0 ? 17 : 11);
    if (G.boost > 0 && Math.random() < dt * 30) G.parts.push({ x: p.x - dir[0] * 8, y: p.y - dir[1] * 8 + 4, vx: rand(-25, 25), vy: rand(-25, 25), life: 0.4, max: 0.4, r: rand(1.2, 2.6) });
    p.printT -= dt; p.stepT -= dt;
    if (p.printT <= 0) {
      p.printT = 0.15; p.foot = -p.foot;
      G.prints.push({ x: p.x - p.fy * 3.6 * p.foot, y: p.y + p.fx * 3.6 * p.foot, a: Math.atan2(p.fy, p.fx), t: G.t });
    }
    if (p.stepT <= 0) { p.stepT = G.boost > 0 ? 0.18 : 0.27; sfx.step(); }
  }
  if (playing) G.boost = Math.max(0, G.boost - dt);

  if (playing && G.started) {
    G.warm = clamp(G.warm + (p.moving ? WARM_GAIN : -WARM_LOSS) * dt, 0, G.run.maxWarm);
    G.safe = Math.max(0, G.safe - dt);
    if (G.warm <= 0) { if (G.run.lives > 0) useLife(); else die('froze'); }
  }

  // flag
  const f = G.flag;
  if (playing && Math.hypot(f.x - p.x, f.y - p.y) < 20 * G.run.reach) {
    const pay = flagValue();
    addMoney(pay); G.earned += pay; G.streak++;
    G.pops.push({ x: f.x, y: f.y - 30, t: G.t, text: '+' + fmt(pay), gold: true });
    G.score++; sfx.flag(); buzz('light'); puff(f.x, f.y, 14, 90, 0.6); placeFlag();
    if (!G.pickup) G.pickupT = Math.min(G.pickupT, PICKUP_WAIT);
    if (G.score % PERK_EVERY === 0) offerPerks();
    if (G.score === SECOND_BEAST_AT || G.score === THIRD_BEAST_AT) {
      G.beasts.push(makeBeast()); sfx.wake(); G.shake = 8;
      note(G.score === SECOND_BEAST_AT ? 'Something else woke up' : 'And another');
    }
  }

  // pickups
  if (playing && G.started) {
    if (!G.pickup && (G.pickupT -= dt) <= 0) placePickup();
    if (G.pickup && Math.hypot(G.pickup.x - p.x, G.pickup.y - p.y) < 19 * G.run.reach) takePickup();
  }
  // a thrown noisemaker flies, lands and rattles
  if (G.shot) {
    G.shot.t += dt / 0.45;
    if (G.shot.t >= 1) {
      G.lure = { x: G.shot.x1, y: G.shot.y1, left: LURE_TIME, tick: 0 };
      puff(G.lure.x, G.lure.y, 8, 60, 0.4); G.shot = null;
    }
  }
  if (G.lure) {
    G.lure.left -= dt; G.lure.tick -= dt;
    if (G.lure.tick <= 0) { G.lure.tick = 0.16; sfx.rattle(); G.rings.push({ x: G.lure.x, y: G.lure.y, t: G.t }); }
    if (G.lure.left <= 0 || !playing) G.lure = null;
  }

  // the things under the snow
  let near = 9999, nearHunting = false;
  for (const b of G.beasts) {
    b.hunting = playing && p.moving && !G.lure && G.safe <= 0;
    const hs = huntSpeed(G.score), ht = huntTurn(G.score);
    let want, grip = 3.2;
    b.lungeCd -= dt; b.closeCd -= dt;
    if (b.fed) { want = 0; grip = 9; }
    else if (b.state === 'lunge') {
      // rears up for a beat, then bursts out of the snow in a straight line and lands stunned
      b.st += dt;
      if (b.st < LUNGE_WIND) {
        want = 0; grip = 12;
        b.a += clamp(angDiff(b.a, Math.atan2(p.y - b.y, p.x - b.x)), -ht * 0.5 * dt, ht * 0.5 * dt);
      } else if (b.st < LUNGE_WIND + LUNGE_TIME) {
        if (!b.leapt) { b.leapt = true; sfx.lunge(); crack(b.x, b.y, 12, 160); G.shake = Math.max(G.shake, 5); }
        b.sp = want = LUNGE_SPEED;
      } else {
        b.state = 'listen'; b.st = 0; b.sp = 30; want = 0; grip = 9; b.lungeCd = LUNGE_EVERY;
        crack(b.x, b.y, 10, 120); puff(b.x, b.y, 12, 110, 0.6);
      }
    }
    else if (G.lure) {
      // the rattle drowns you out: it goes for the noise and sits on it
      const d = Math.hypot(G.lure.x - b.x, G.lure.y - b.y);
      b.a += clamp(angDiff(b.a, Math.atan2(G.lure.y - b.y, G.lure.x - b.x)), -ht * 1.3 * dt, ht * 1.3 * dt);
      want = d < 16 ? 0 : hs; if (d < 16) grip = 9;
      b.state = 'listen'; b.st = 0;   // when the noise stops it listens, then wanders
    }
    else if (b.hunting) {
      // it can hear you: it knows exactly where you are
      // (after a beat to work out where the sound came from)
      if (b.state !== 'hunt') { b.state = 'hunt'; b.react = reactTime(G.score); }
      b.react -= dt;
      b.a += clamp(angDiff(b.a, Math.atan2(p.y - b.y, p.x - b.x)), -ht * dt, ht * dt);
      want = b.react > 0 ? b.sp : hs; grip = TUNE.grip;
      const dl = Math.hypot(p.x - b.x, p.y - b.y);
      if (G.score >= LUNGE_FROM && b.react <= 0 && b.lungeCd <= 0 && dl > 50 && dl < 100 &&
          Math.abs(angDiff(b.a, Math.atan2(p.y - b.y, p.x - b.x))) < 0.35) {
        b.state = 'lunge'; b.st = 0; b.leapt = false; sfx.growl();
      }
    } else {
      if (b.state === 'hunt') {
        // you went quiet: it charges at where it thinks you are. The farther off it was
        // when you stopped, the worse its guess, always off to one side of you.
        const d = Math.hypot(p.x - b.x, p.y - b.y) || 1;
        const miss = clamp((d - TUNE.deaf) * hearing(G.score) * G.run.quiet, 0, 75 * G.run.quiet) * (Math.random() < 0.5 ? 1 : -1);
        b.tx = clamp(p.x - (p.y - b.y) / d * miss, 10, VW - 10);
        b.ty = clamp(p.y + (p.x - b.x) / d * miss, 10, VH - 10);
        b.state = 'charge'; b.st = 0;
        G.rings.push({ x: b.tx, y: b.ty, t: G.t });
      }
      b.st += dt;
      if (b.state === 'charge') {
        const d = Math.hypot(b.tx - b.x, b.ty - b.y);
        const off = angDiff(b.a, Math.atan2(b.ty - b.y, b.tx - b.x));
        b.a += clamp(off, -ht * dt, ht * dt);
        want = Math.abs(off) > 0.9 && d < 90 ? hs * 0.45 : hs;
        if (d < 12 || b.st > 4) { b.state = 'listen'; b.st = 0; }
      } else if (b.state === 'listen') {
        // stops dead and listens
        want = 0; grip = 9;
        if (b.st > listenTime(G.score) + G.run.listen) { b.state = 'wander'; b.st = 0; b.wt = 0; }
      } else {
        b.wt -= dt;
        if (b.wt <= 0) { b.wd = rand(-0.9, 0.9); b.wt = rand(0.7, 1.8); }
        const m = 46;
        if (b.x < m || b.x > VW - m || b.y < m || b.y > VH - m) {
          b.a += clamp(angDiff(b.a, Math.atan2(VH / 2 - b.y, VW / 2 - b.x)), -2.4 * dt, 2.4 * dt);
        } else b.a += b.wd * dt;
        want = TUNE.wander;
      }
    }
    b.sp += (want - b.sp) * Math.min(1, dt * grip);
    b.x += Math.cos(b.a) * b.sp * dt; b.y += Math.sin(b.a) * b.sp * dt;
    b.wob += dt * (b.state === 'wander' ? 5 : 13);
    // how far it has pushed up through the snow, how much of its back shows, and its ear fins
    const up = { wander: [0.3, 0], hunt: [0.9, 0.45], charge: [1, 1], listen: [1, 0], lunge: [1.25, 1] }[b.state];
    b.rise += (up[0] - b.rise) * Math.min(1, dt * 5);
    b.spine += (up[1] - b.spine) * Math.min(1, dt * 6);
    b.ear += ((b.state === 'listen' ? 1 : 0) - b.ear) * Math.min(1, dt * 6);
    const lh = b.hist[b.hist.length - 1];
    if (!lh || Math.hypot(b.x - lh.x, b.y - lh.y) > 2.5) { b.hist.push({ x: b.x, y: b.y }); if (b.hist.length > 44) b.hist.shift(); }

    const last = b.trail[b.trail.length - 1];
    if (!last || Math.hypot(b.x - last.x, b.y - last.y) > 6) b.trail.push({ x: b.x, y: b.y, t: G.t, j: rand(-2.5, 2.5), h: b.a, c: rand(-1, 1), cs: rand(2, 4.5), cr: rand(0, 3) });
    while (b.trail.length && G.t - b.trail[0].t > TRAIL_LIFE) b.trail.shift();

    if (b.sp > 70 && Math.random() < dt * (b.sp > 110 ? 22 : 11)) {
      const side = Math.random() < 0.5 ? 1 : -1, a = b.a + side * rand(1.2, 2.2);
      slab(b.x + Math.cos(a) * 13, b.y + Math.sin(a) * 13, a, rand(25, 75));
      if (b.sp > 110) G.parts.push({ x: b.x + Math.cos(a) * 12, y: b.y + Math.sin(a) * 12, vx: Math.cos(a) * 60, vy: Math.sin(a) * 60, life: 0.45, max: 0.45, r: rand(1.2, 3) });
    }

    const d = Math.hypot(b.x - p.x, b.y - p.y);
    if (d < near) { near = d; nearHunting = b.state === 'hunt' || b.state === 'charge' || b.state === 'lunge'; }
    if (playing && d < CATCH_R && G.safe <= 0) {
      if (G.run.lives > 0) useLife(); else { b.fed = true; die('caught', b); }
    }
    else if (playing) {
      if (d < NEAR_R && b.sp > 60 && b.closeCd <= 0) b.close = true;
      else if (b.close && d > NEAR_R + 12) { b.close = false; b.closeCd = 1.5; closeCall(); }
    }
  }

  if (rumbleGain) {
    const prox = clamp(1 - near / 300, 0, 1);
    const vol = G.mode === 'over' || G.mode === 'title' ? prox * 0.05 : Math.pow(prox, 1.4) * (nearHunting ? 0.42 : 0.2);
    rumbleGain.gain.setTargetAtTime(vol, AC.currentTime, 0.08);
  }
  if (playing && nearHunting && near < 70) G.shake = Math.max(G.shake, (1 - near / 70) * 3);

  // death
  if (G.jaws) {
    G.jaws.t += dt;
    if (!G.jaws.snapped && G.jaws.t > 0.26) { G.jaws.snapped = true; sfx.snap(); G.shake = 10; }
  }
  if (G.mode === 'dying') {
    G.dieT += dt;
    if (G.dieT > 1.15) {
      G.mode = 'over'; G.overT = 0;
      for (const b of G.beasts) { b.fed = false; b.state = 'wander'; b.close = false; }
      if (G.score > G.best) { G.best = G.score; store.set('best', G.best); }
      $('overTitle').textContent = G.cause === 'caught' ? 'It got you' : 'You froze';
      $('overStats').textContent = `Flags: ${G.score}  ·  Best: ${G.best}` + (G.closeCalls ? `  ·  Close calls: ${G.closeCalls}` : '');
      $('overMoney').textContent = `Earned ${fmt(G.earned)}  ·  You have ${fmt(bank)}`;
      show('over', true);
      postScore(G.best, G.t);
      paintBoard();
    }
  } else if (G.mode === 'over') G.overT += dt;

  // bits
  for (const q of G.parts) { q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 1 - 3 * dt; q.vy *= 1 - 3 * dt; q.life -= dt; }
  G.parts = G.parts.filter(q => q.life > 0);
  for (const q of G.slabs) { q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 1 - 4 * dt; q.vy *= 1 - 4 * dt; q.rot += q.vr * dt; q.vr *= 1 - 3 * dt; q.life -= dt; }
  G.slabs = G.slabs.filter(q => q.life > 0);
  G.pops = G.pops.filter(q => G.t - q.t < 0.9);
  G.rings = G.rings.filter(r => G.t - r.t < 0.9);
  while (G.prints.length && G.t - G.prints[0].t > PRINT_LIFE) G.prints.shift();
  if (G.prints.length > 400) G.prints.splice(0, G.prints.length - 400);
  G.shake = Math.max(0, G.shake - dt * 22);

  for (const k of G.flakes) {
    k.x += k.vx * dt; k.y += k.vy * dt;
    if (k.y > H + 5) { k.y = -5; k.x = Math.random() * (W + 200) - 100; }
    if (k.x > W + 5) k.x = -5;
  }
  hud();
}

// ---------- draw ----------
// a four-sided chunk of snow crust, with its shadow
function drawSlab(x, y, s, rot, alpha) {
  const c = Math.cos(rot), n = Math.sin(rot);
  for (let pass = 0; pass < 2; pass++) {
    const ox = pass ? 0 : 1.5, oy = pass ? 0 : 2.5;
    ctx.fillStyle = pass ? `rgba(252,254,255,${alpha})` : `rgba(84,112,150,${0.45 * alpha})`;
    ctx.beginPath();
    ctx.moveTo(x + ox + c * s, y + oy + n * s);
    ctx.lineTo(x + ox - n * s * 0.8, y + oy + c * s * 0.8);
    ctx.lineTo(x + ox - c * s * 0.9, y + oy - n * s * 0.9);
    ctx.lineTo(x + ox + n * s * 0.6, y + oy - c * s * 0.6);
    ctx.fill();
  }
}

// The trench it leaves: a heaved-up ridge split down the middle, with broken crust along the edges.
function drawTrail(b) {
  const tr = b.trail;
  if (tr.length < 2) return;
  ctx.lineCap = 'round';
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 1; i < tr.length; i++) {
      const a = tr[i - 1], c = tr[i], k = 1 - (G.t - c.t) / TRAIL_LIFE;
      if (k <= 0) continue;
      ctx.beginPath();
      if (pass === 0) {           // shadow side of the ridge
        ctx.strokeStyle = `rgba(96,126,164,${0.36 * k})`; ctx.lineWidth = 18;
        ctx.moveTo(a.x + 3, a.y + 4.5); ctx.lineTo(c.x + 3, c.y + 4.5);
      } else if (pass === 1) {    // lit top of the ridge
        ctx.strokeStyle = `rgba(250,253,255,${0.95 * k})`; ctx.lineWidth = 14;
        ctx.moveTo(a.x, a.y); ctx.lineTo(c.x, c.y);
      } else {                    // the split down the middle
        ctx.strokeStyle = `rgba(74,100,138,${0.6 * k})`; ctx.lineWidth = 3.2;
        ctx.moveTo(a.x + a.j, a.y + a.j); ctx.lineTo(c.x + c.j, c.y + c.j);
      }
      ctx.stroke();
    }
  }
  for (let i = 0; i < tr.length; i += 2) {
    const c = tr[i], k = 1 - (G.t - c.t) / TRAIL_LIFE;
    if (k <= 0 || c.h === undefined) continue;
    const side = c.c < 0 ? -1 : 1, off = 8 + Math.abs(c.c) * 5;
    drawSlab(c.x - Math.sin(c.h) * off * side, c.y + Math.cos(c.h) * off * side, c.cs, c.cr, k);
  }
}

// Where the body is: points trailing back along the path its head took.
const BODY = [[15, 14], [28, 12.5], [40, 11], [51, 9], [61, 6.5]];   // [distance behind the head, size]
function bodyPoints(b) {
  const out = [], h = b.hist;
  let i = h.length - 1, px = b.x, py = b.y, run = 0;
  for (const [dist, r] of BODY) {
    while (i >= 0) {
      const step = Math.hypot(px - h[i].x, py - h[i].y);
      if (run + step >= dist) break;
      run += step; px = h[i].x; py = h[i].y; i--;
    }
    if (i < 0) { out.push({ x: b.x - Math.cos(b.a) * dist, y: b.y - Math.sin(b.a) * dist, r }); continue; }
    const step = Math.hypot(px - h[i].x, py - h[i].y) || 1, f = (dist - run) / step;
    out.push({ x: px + (h[i].x - px) * f, y: py + (h[i].y - py) * f, r });
  }
  return out;
}

function mound(x, y, R) {
  const g = ctx.createRadialGradient(x - R * 0.35, y - R * 0.4, R * 0.1, x, y, R);
  g.addColorStop(0, '#ffffff'); g.addColorStop(0.6, '#eef3f8'); g.addColorStop(1, '#b4c4d8');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, R, 0, 7); ctx.fill();
}

// A cap of snow heaved up over the ground point (x, y): the top third of a ball, not a ball.
// It has a flat footprint R wide on the snow and a shallow curved top h high. On the screen
// that's the front half of the footprint ellipse with a low arch over it.
function capTop(R, h) { return h + R * K * 0.45; }   // how far above the ground point its top edge is drawn
function dome(x, y, R, h) {
  const gy = Y(y), H = capTop(R, h);
  ctx.beginPath();
  ctx.ellipse(x, gy, R, H, 0, Math.PI, Math.PI * 2);        // the arch over the top
  ctx.ellipse(x, gy, R, R * K, 0, 0, Math.PI);              // the front edge of the footprint
  ctx.closePath();
  // lit from the top left, falling into shade at the lower right
  const g = ctx.createLinearGradient(x - R * 0.7, gy - H, x + R * 0.75, gy + R * K);
  g.addColorStop(0, '#ffffff'); g.addColorStop(0.45, '#f1f5f9'); g.addColorStop(0.8, '#cfdbe8'); g.addColorStop(1, '#a9bcd3');
  ctx.fillStyle = g; ctx.fill();
  // where it meets the snow
  ctx.strokeStyle = 'rgba(84,112,150,.32)'; ctx.lineWidth = 1.1;
  ctx.beginPath(); ctx.ellipse(x, gy, R, R * K, 0, 0.25, Math.PI - 0.6); ctx.stroke();
}

// The thing itself: a long body under the snow. Mostly you see the snow it heaves up; a row of
// dark back fins cuts through when it charges, its ear fins stand up when it listens, and all of
// it arcs out of the snow when it lunges. Returns its parts, tail first, each with a height.
function beastParts(b) {
  const out = b.state === 'lunge' && b.st >= LUNGE_WIND;          // in the air
  const rearing = b.state === 'lunge' && !out;
  const rise = Math.min(1.25, b.rise), size = 0.6 + 0.4 * rise;
  const u = out ? (b.st - LUNGE_WIND) / LUNGE_TIME : 0;
  const parts = bodyPoints(b).map((s, i) => ({ ...s, i: i + 1 })).reverse();
  parts.push({ x: b.x + (rearing ? rand(-1.5, 1.5) : 0), y: b.y, r: 17 + Math.sin(b.wob) * 1.6, i: 0, head: true });
  for (const s of parts) {
    s.R = s.r * size * 1.22;                                                       // half the width of its cap of snow
    s.h = s.R * 0.42 * rise * (s.head && rearing ? 2.1 : 1);                       // how high the cap stands: low and wide
    s.z = out ? Math.sin(clamp(u * 1.7 - s.i * 0.13, 0, 1) * Math.PI) * 44 : 0;    // how high it is off the snow
  }
  return { parts, out, rearing, rise };
}

// Drawn flat on the snow: its shadow, and the one long heave of snow its caps sit on, so the
// body reads as a single ridge pushed up from below and not a string of beads.
function beastShadows(b, shape) {
  for (const s of shape.parts) {
    const r = s.R * (shape.out ? 1.3 : 1.25), x = s.x + 4 + s.z * 0.25, y = s.y + (shape.out ? 10 : 7) + s.z * 0.2;
    const g = ctx.createRadialGradient(x, y, r * 0.3, x, y, r);
    g.addColorStop(0, `rgba(70,98,140,${0.55 * Math.min(1, shape.rise)})`); g.addColorStop(1, 'rgba(78,108,150,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
  }
  if (shape.out) return;
  const lift = Math.min(1, shape.rise), ps = shape.parts;
  ctx.lineCap = 'round';
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 1; i < ps.length; i++) {
      const a = ps[i - 1], c = ps[i];
      ctx.lineWidth = (a.R + c.R) * (pass ? 0.92 : 1);
      ctx.strokeStyle = pass ? `rgba(244,248,251,${0.9 * lift})` : `rgba(96,126,164,${0.3 * lift})`;
      ctx.beginPath(); ctx.moveTo(a.x + (pass ? 0 : 2.5), a.y + (pass ? 0 : 4)); ctx.lineTo(c.x + (pass ? 0 : 2.5), c.y + (pass ? 0 : 4)); ctx.stroke();
    }
  }
}

function drawBeastPart(b, shape, s) {
  const { out, rearing, rise } = shape;
  const x = s.x, gy = Y(s.y);
  let top;
  if (out) {
    // out of the snow: the dark body itself
    const cy = gy - s.z - s.R * 0.5;
    top = cy - s.R * 0.85;
    if (!s.head) {
      ctx.fillStyle = '#33465c'; ctx.beginPath(); ctx.arc(x, cy, s.R * 0.95, 0, 7); ctx.fill();
      ctx.fillStyle = '#4a6079'; ctx.beginPath(); ctx.arc(x - s.R * 0.25, cy - s.R * 0.3, s.R * 0.4, 0, 7); ctx.fill();
    }
  } else {
    ctx.globalAlpha = 0.5 + 0.5 * Math.min(1, rise);
    dome(x, s.y, s.R, s.h);
    ctx.globalAlpha = 1;
    top = gy - capTop(s.R, s.h);
  }

  // a back fin standing up out of the snow
  if (b.spine > 0.05 && !(s.head && out)) {
    const fh = s.r * 1.15 * b.spine, w = s.r * 0.5, lean = -Math.cos(b.a) * fh * 0.35;
    const base = out ? top + s.R * 0.45 : top + capTop(s.R, s.h) * 0.3;
    ctx.fillStyle = out ? '#1f2b3a' : '#2b3a4f';
    ctx.beginPath(); ctx.moveTo(x - w, base); ctx.lineTo(x + lean, base - fh); ctx.lineTo(x + w, base); ctx.fill();
    ctx.strokeStyle = '#6f88a6'; ctx.lineWidth = 1.1;
    ctx.beginPath(); ctx.moveTo(x - w * 0.2, base - 1); ctx.lineTo(x + lean, base - fh); ctx.stroke();
  }
  if (!s.head) return;

  const pa = Math.atan2(Math.sin(b.a) * K, Math.cos(b.a));   // the way it faces, on the screen
  if (out) {
    // its head, mouth open
    const R = s.R;
    ctx.save(); ctx.translate(x, gy - s.z - R * 0.5); ctx.rotate(pa); ctx.scale(1.18, 0.92);
    ctx.fillStyle = '#33465c'; ctx.beginPath(); ctx.arc(0, 0, R, 0.42, Math.PI * 2 - 0.42); ctx.lineTo(R * 0.15, 0); ctx.fill();
    ctx.fillStyle = '#4a6079'; ctx.beginPath(); ctx.arc(-R * 0.25, -R * 0.2, R * 0.45, 0, 7); ctx.fill();
    ctx.fillStyle = '#eef3f8';
    for (const sd of [-1, 1]) for (let i = 0; i < 3; i++) {
      const t0 = 0.3 + i * 0.25, x0 = R * (0.15 + t0 * 0.75), y0 = sd * R * 0.42 * t0 * 1.05;
      ctx.beginPath(); ctx.moveTo(x0 - 2.5, y0); ctx.lineTo(x0 + 2.5, y0 + sd * 0.8); ctx.lineTo(x0, y0 - sd * 5); ctx.fill();
    }
    ctx.restore();
    return;
  }
  if (b.ear > 0.05) {
    // ear fins, standing tall while it listens, turning as its head turns
    const swing = Math.sin(b.st * 3.2) * b.ear, len = s.R * (0.5 + 1.1 * b.ear);
    for (const sd of [-1, 1]) {
      const bx = x + sd * s.R * 0.55, by = top + capTop(s.R, s.h) * 0.45;
      const ax = bx + sd * len * 0.55 + swing * 7, ay = by - len;
      ctx.fillStyle = '#2b3a4f';
      ctx.beginPath(); ctx.moveTo(bx - 5, by + 2); ctx.lineTo(ax, ay); ctx.lineTo(bx + 5, by + 2); ctx.fill();
      ctx.strokeStyle = '#6f88a6'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx + (ax - bx) * 0.8, by + (ay - by) * 0.8); ctx.stroke();
    }
  }
  if (b.spine > 0.5 || rearing) {
    // the tip of its snout pushing out of the front of the mound
    const fx = Math.cos(pa), fy = Math.sin(pa), cx = x + fx * s.R * 0.86, cy = gy - s.h * 0.3 + fy * s.R * K * 0.86;
    ctx.fillStyle = '#2b3a4f';
    ctx.beginPath(); ctx.moveTo(cx + fx * 9, cy + fy * 9); ctx.lineTo(cx - fy * 5, cy + fx * 5 - 2); ctx.lineTo(cx + fy * 5, cy - fx * 5 - 2); ctx.fill();
  }
}

// The catch: two jaws swing up out of the snow on either side of you, meet over your head and sink.
function drawJaws(j) {
  const t = j.t;
  if (t > 1) return;
  const grow = Math.min(1, t / 0.12), open = t < 0.2 ? 1 : Math.max(0, 1 - (t - 0.2) / 0.06);
  const sink = t > 0.5 ? (t - 0.5) / 0.45 : 0;
  const R = 40 * grow, gx = j.x, gy = Y(j.y) + 4;
  ctx.save();
  ctx.beginPath(); ctx.rect(gx - 100, gy - 110, 200, 110); ctx.clip();   // only what's above the snow shows
  ctx.translate(gx, gy + sink * R * 1.15);
  for (const s of [-1, 1]) {
    ctx.save(); ctx.rotate(s * open * 1.1);
    ctx.fillStyle = '#2b3a4f';
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, R, -Math.PI / 2, s > 0 ? 0 : Math.PI, s < 0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#4a6079';
    ctx.beginPath(); ctx.arc(s * R * 0.45, -R * 0.4, R * 0.2, 0, 7); ctx.fill();
    ctx.fillStyle = '#eef3f8';
    for (let i = 0; i < 4; i++) {
      const y = -R * (0.2 + i * 0.2) - (s > 0 ? R * 0.1 : 0);
      ctx.beginPath(); ctx.moveTo(s * 0.5, y - R * 0.09); ctx.lineTo(s * 0.5, y + R * 0.09); ctx.lineTo(-s * R * 0.22, y); ctx.fill();
    }
    ctx.restore();
  }
  ctx.restore();
}

function drawFlag(f) {
  const pop = Math.min(1, (G.t - f.born) * 4), gy = Y(f.y);
  const top = gy - 40 * pop, wave = Math.sin(G.t * 6) * 2.5;
  ctx.strokeStyle = '#1d2a3a'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(f.x, gy + 1); ctx.lineTo(f.x, top); ctx.stroke();
  ctx.fillStyle = '#d83a2e';
  ctx.beginPath(); ctx.moveTo(f.x, top); ctx.lineTo(f.x + 19, top + 6 + wave); ctx.lineTo(f.x, top + 13); ctx.fill();
}

// the noisemaker: a small teal can, `up` above the snow
function drawCan(x, y, up) {
  const cy = Y(y) - 5 - up;
  ctx.fillStyle = '#12827a';
  ctx.beginPath(); ctx.arc(x, cy, 6, 0, 7); ctx.fill();
  ctx.fillStyle = '#7fe3d6';
  ctx.beginPath(); ctx.arc(x - 1.5, cy - 1.5, 2.4, 0, 7); ctx.fill();
}

function drawPickup(k) {
  const pop = Math.min(1, (G.t - k.born) * 4), bob = Math.sin(G.t * 4 + k.x) * 2.5;
  ctx.save(); ctx.translate(k.x, Y(k.y) - 17 + bob); ctx.scale(pop, pop);
  ctx.fillStyle = '#1d2a3a'; ctx.beginPath(); ctx.arc(0, 0, 10.5, 0, 7); ctx.fill();
  if (k.kind === 'boost') {
    // a lightning bolt
    ctx.fillStyle = '#ffc93c';
    ctx.beginPath(); ctx.moveTo(2, -8); ctx.lineTo(-5, 1.5); ctx.lineTo(-0.5, 1.5); ctx.lineTo(-2, 8); ctx.lineTo(5, -1.5); ctx.lineTo(0.5, -1.5); ctx.closePath(); ctx.fill();
  } else {
    // a can with sound coming off it
    ctx.fillStyle = '#2fc4b4'; ctx.beginPath(); ctx.arc(0, 0, 3.6, 0, 7); ctx.fill();
    ctx.strokeStyle = '#7fe3d6'; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(0, 0, 6.8, s > 0 ? -0.8 : Math.PI - 0.8, s > 0 ? 0.8 : Math.PI + 0.8); ctx.stroke(); }
  }
  ctx.restore();
}

// how much of you is left: 1 normally, shrinking to 0 as the jaws shut
function playerScale() {
  if ((G.mode === 'dying' || G.mode === 'over') && G.cause === 'caught') return G.mode === 'over' ? 0 : 1 - clamp((G.dieT - 0.2) / 0.08, 0, 1);
  return 1;
}

// You: a small figure in a dark coat and a red hat, standing on the snow.
function drawPlayer(p) {
  const sc = playerScale();
  if (sc <= 0.02) return;
  if (G.safe > 0 && G.mode === 'play' && Math.floor(G.t * 12) % 2) return;   // flashing: nothing can catch you
  let frozen = 0;
  if ((G.mode === 'dying' || G.mode === 'over') && G.cause === 'froze') frozen = G.mode === 'over' ? 1 : Math.min(1, G.dieT / 0.7);
  const step = p.moving ? Math.sin(p.walk) : 0;
  const coat = frozen ? `rgb(${29 + 150 * frozen},${42 + 165 * frozen},${58 + 180 * frozen})` : '#1d2a3a';
  const hat = frozen ? `rgb(${216 - 20 * frozen},${58 + 150 * frozen},${46 + 190 * frozen})` : '#d83a2e';
  ctx.save(); ctx.translate(p.x, Y(p.y)); ctx.scale(sc * 1.15, sc * 1.15);
  ctx.strokeStyle = coat; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-2.6, -6); ctx.lineTo(-2.6 + step * 2.5, 0); ctx.moveTo(2.6, -6); ctx.lineTo(2.6 - step * 2.5, 0); ctx.stroke();
  ctx.fillStyle = coat;
  ctx.beginPath(); ctx.ellipse(0, -12 - Math.abs(step) * 0.8, 6.8, 8.5, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = hat; ctx.lineWidth = 3;                                  // scarf, trailing behind
  ctx.beginPath(); ctx.moveTo(-4, -19); ctx.lineTo(4, -19); ctx.moveTo(-p.fx * 3, -19); ctx.lineTo(-p.fx * 9, -16 + step); ctx.stroke();
  ctx.fillStyle = frozen ? coat : '#f0d3b8';
  ctx.beginPath(); ctx.arc(p.fx * 1.2, -24, 5, 0, 7); ctx.fill();
  ctx.fillStyle = hat;
  ctx.beginPath(); ctx.arc(p.fx * 1.2, -25.5, 5.4, Math.PI, Math.PI * 2); ctx.fill();
  ctx.fillRect(p.fx * 1.2 - 5.8, -26.4, 11.6, 2.2);
  ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(p.fx * 1.2, -31.5, 2.1, 0, 7); ctx.fill();
  ctx.restore();
}

function draw() {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#dfe7ef'; ctx.fillRect(0, 0, W, H);

  const p = G.player, f = G.flag;
  const shapes = G.beasts.map(b => [b, beastParts(b)]);

  ctx.save();
  if (G.shake > 0) ctx.translate(rand(-1, 1) * G.shake, rand(-1, 1) * G.shake);

  // ----- everything that lies flat on the snow, drawn squashed -----
  ctx.save();
  ctx.scale(S, S * K);
  ctx.fillStyle = snowPattern; ctx.fillRect(-20, -20, VW + 40, VH + 40);

  // footprints
  for (const q of G.prints) {
    const k = 1 - (G.t - q.t) / PRINT_LIFE;
    ctx.fillStyle = `rgba(92,120,158,${0.55 * k})`;
    ctx.beginPath(); ctx.ellipse(q.x, q.y, 3.6, 2.1, q.a, 0, 7); ctx.fill();
  }

  for (const b of G.beasts) drawTrail(b);
  // a thump in the snow where it thinks you are
  for (const r of G.rings) {
    const k = (G.t - r.t) / 0.9;
    ctx.strokeStyle = `rgba(52,74,108,${0.5 * (1 - k)})`; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(r.x, r.y, 8 + k * 30, 0, 7); ctx.stroke();
  }
  // rings and shadows under the things that stand up
  let ring = (G.t * 0.7) % 1;
  ctx.strokeStyle = `rgba(216,58,46,${0.45 * (1 - ring)})`; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(f.x, f.y, 9 + ring * 26, 0, 7); ctx.stroke();
  ctx.fillStyle = 'rgba(78,108,150,.35)';
  ctx.beginPath(); ctx.ellipse(f.x + 12, f.y + 7, 15, 4, 0.5, 0, 7); ctx.fill();
  if (G.pickup) {
    const k = G.pickup; ring = (G.t * 0.8 + 0.4) % 1;
    ctx.globalAlpha = 0.5 * (1 - ring); ctx.strokeStyle = k.kind === 'boost' ? '#f2a516' : '#12827a'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(k.x, k.y, 9 + ring * 20, 0, 7); ctx.stroke();
    ctx.globalAlpha = 1; ctx.fillStyle = 'rgba(52,74,108,.35)';
    ctx.beginPath(); ctx.arc(k.x + 3, k.y + 3, 8, 0, 7); ctx.fill();
  }
  ctx.fillStyle = 'rgba(52,74,108,.35)';
  if (G.lure) { ctx.beginPath(); ctx.arc(G.lure.x + 2, G.lure.y + 3, 6, 0, 7); ctx.fill(); }
  if (G.shot) {
    const s = G.shot;
    ctx.beginPath(); ctx.arc(s.x0 + (s.x1 - s.x0) * s.t, s.y0 + (s.y1 - s.y0) * s.t, 5, 0, 7); ctx.fill();
  }
  for (const [b, shape] of shapes) beastShadows(b, shape);
  const psc = playerScale();
  if (psc > 0.02) {
    ctx.fillStyle = 'rgba(52,74,108,.4)';
    ctx.beginPath(); ctx.ellipse(p.x + 7, p.y + 5, 11 * psc, 7 * psc, 0.4, 0, 7); ctx.fill();
  }
  if (G.boost > 0 && G.mode === 'play') {
    ctx.strokeStyle = 'rgba(242,165,22,.9)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(p.x, p.y, 17, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (G.boost / G.run.boostTime)); ctx.stroke();
  }
  if (G.mode === 'dying' && G.cause === 'caught') {
    // the hole it leaves
    const hole = Math.max(0, 1 - Math.max(0, G.dieT - 0.5) / 0.6);
    ctx.fillStyle = `rgba(52,74,108,${0.6 * hole})`;
    ctx.beginPath(); ctx.arc(p.x, p.y, 8 + (1 - psc) * 20, 0, 7); ctx.fill();
  }
  ctx.restore();

  // ----- everything that stands up, drawn upright, back to front -----
  ctx.scale(S, S);
  const items = [];
  const put = (y, fn) => items.push({ y, fn });
  put(f.y, () => drawFlag(f));
  if (G.pickup) put(G.pickup.y, () => drawPickup(G.pickup));
  if (G.lure) put(G.lure.y, () => drawCan(G.lure.x + rand(-1.2, 1.2), G.lure.y, rand(0, 1.5)));
  if (G.shot) { const s = G.shot, k = s.t; put(s.y0 + (s.y1 - s.y0) * k, () => drawCan(s.x0 + (s.x1 - s.x0) * k, s.y0 + (s.y1 - s.y0) * k, Math.sin(k * Math.PI) * 44)); }
  for (const [b, shape] of shapes) for (const s of shape.parts) put(s.y + (s.head ? 0.5 : 0), () => drawBeastPart(b, shape, s));
  for (const q of G.slabs) {
    const t = clamp(1 - q.life / q.l0, 0, 1);
    put(q.y, () => drawSlab(q.x, Y(q.y) - 4 * q.hop * t * (1 - t), q.s, q.rot, Math.min(1, q.life / 0.4)));
  }
  put(p.y, () => drawPlayer(p));
  if (G.jaws) put(G.jaws.y + 1, () => drawJaws(G.jaws));
  items.sort((a, b) => a.y - b.y);
  for (const it of items) it.fn();

  for (const q of G.parts) {
    const k = q.life / q.max, y = Y(q.y) - 3;
    ctx.fillStyle = `rgba(96,126,164,${0.35 * k})`;
    ctx.beginPath(); ctx.arc(q.x + 1.5, y + 2.5, q.r, 0, 7); ctx.fill();
    ctx.fillStyle = `rgba(255,255,255,${k})`;
    ctx.beginPath(); ctx.arc(q.x, y, q.r, 0, 7); ctx.fill();
  }
  ctx.font = '900 15px "Avenir Next Condensed", "Arial Narrow", system-ui, sans-serif'; ctx.textAlign = 'center';
  for (const q of G.pops) {
    const k = (G.t - q.t) / 0.9;
    ctx.fillStyle = q.gold ? `rgba(176,112,0,${1 - k})` : `rgba(216,58,46,${1 - k})`; ctx.fillText(q.text, q.x, Y(q.y) - 24 - k * 22);
  }
  ctx.restore();

  // falling snow
  for (const k of G.flakes) {
    ctx.fillStyle = 'rgba(110,138,172,.22)';
    ctx.beginPath(); ctx.arc(k.x + 3, k.y + 5, k.r, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.95)';
    ctx.beginPath(); ctx.arc(k.x, k.y, k.r, 0, 7); ctx.fill();
  }

  // dusk at the edges, and frost creeping in as you get colder
  const R = Math.hypot(W, H) / 2;
  let g = ctx.createRadialGradient(W / 2, H / 2, R * 0.45, W / 2, H / 2, R);
  g.addColorStop(0, 'rgba(30,48,78,0)'); g.addColorStop(1, 'rgba(30,48,78,.3)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  const cold = Math.pow(1 - clamp(G.warm / G.run.maxWarm, 0, 1), 1.25);
  if (cold > 0.01) {
    g = ctx.createRadialGradient(W / 2, H / 2, R * (0.95 - cold * 0.85), W / 2, H / 2, R);
    g.addColorStop(0, 'rgba(214,234,252,0)'); g.addColorStop(0.5, `rgba(214,234,252,${0.75 * cold})`);
    g.addColorStop(1, `rgba(236,246,255,${Math.min(1, cold * 1.3)})`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }

  // the stick under your thumb
  if (inp.active && G.mode === 'play') {
    ctx.strokeStyle = 'rgba(22,32,44,.22)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(inp.ax, inp.ay, 56, 0, 7); ctx.stroke();
    ctx.fillStyle = 'rgba(22,32,44,.22)';
    ctx.beginPath(); ctx.arc(inp.cx, inp.cy, 20, 0, 7); ctx.fill();
  }
}

// ---------- go ----------
G.player = null;
resize();
makeSnowPattern();
for (let i = 0; i < 80; i++) G.flakes.push({ x: Math.random() * W, y: Math.random() * H, r: rand(1, 2.6), vx: rand(18, 55), vy: rand(50, 130) });
reset();
window.addEventListener('resize', resize);

// The game stops while it's hidden or RUN covers it, and picks up where it left off.
let paused = false;
function setPaused(on) {
  if (paused === on) return;
  paused = on; inp.active = false; inp.keys.clear();
  if (AC) (on ? AC.suspend() : AC.resume()).catch(() => {});
}
onPause(() => setPaused(true));
onResume(() => setPaused(false));
document.addEventListener('visibilitychange', () => setPaused(document.hidden));

let lastT = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
  if (!paused) { if (G.mode !== 'pick') update(dt); draw(); }   // the game holds still while you pick an upgrade
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
