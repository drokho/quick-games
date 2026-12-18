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
const PICKUP_WAIT = 2.5;      // seconds after a flag before the next pickup appears
// The first flags are gentle: it starts barely faster than you and guesses badly.
// Each flag makes it faster, sharper-turning, better at guessing and quicker to react.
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

function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth; H = window.innerHeight;
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  S = Math.min(1.7, Math.max(0.55, Math.min(W, H) / 470));
  VW = W / S; VH = H / S;
  if (G.player) { G.player.x = clamp(G.player.x, 14, VW - 14); G.player.y = clamp(G.player.y, 14, VH - 14); }
  if (G.flag) placeFlagInside();
  if (G.pickup) { G.pickup.x = clamp(G.pickup.x, 36, VW - 36); G.pickup.y = clamp(G.pickup.y, 84, VH - 40); }
}

function makeSnowPattern() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = '#dfe7ef'; x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 70; i++) {
    const px = Math.random() * 256, py = Math.random() * 256, r = 14 + Math.random() * 40;
    const light = Math.random() < 0.5;
    for (const [ox, oy] of [[0, 0], [256, 0], [0, 256], [256, 256], [-256, 0], [0, -256]]) {
      const g = x.createRadialGradient(px + ox, py + oy, 0, px + ox, py + oy, r);
      g.addColorStop(0, light ? 'rgba(255,255,255,.35)' : 'rgba(150,175,205,.16)');
      g.addColorStop(1, light ? 'rgba(255,255,255,0)' : 'rgba(150,175,205,0)');
      x.fillStyle = g; x.fillRect(px + ox - r, py + oy - r, r * 2, r * 2);
    }
  }
  for (let i = 0; i < 500; i++) {
    x.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,.5)' : 'rgba(130,155,185,.18)';
    x.fillRect(Math.random() * 256, Math.random() * 256, 1.2, 1.2);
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
  shake: 0, dieT: 0, overT: 0, cause: ''
};
window.__G = G; window.__T = TUNE;   // handy for poking at the game from the console
window.__test = { reset: () => reset(), setMove: f => { botMove = f; } };

G.best = store.get('best', 0);

function reset() {
  G.t = 0; G.score = 0; G.warm = 100; G.started = false; G.shake = 0; G.dieT = 0; G.overT = 0;
  G.player = { x: VW / 2, y: VH / 2, fx: 0, fy: 1, moving: false, stepT: 0, printT: 0, foot: 1, walk: 0 };
  G.beasts = []; G.prints = []; G.parts = []; G.rings = [];
  G.pickup = null; G.pickupT = 4; G.boost = 0; G.lures = 1; G.lure = null; G.shot = null;
  G.beasts.push(makeBeast());
  placeFlag();
  hud();
}

// ---------- pickups ----------
// One lies on the snow at a time: a speed boost, or a noisemaker to throw.
function placePickup() {
  const p = G.player, f = G.flag;
  let kind = Math.random() < 0.5 ? 'boost' : 'lure';
  if (G.lures >= MAX_LURES) kind = 'boost';
  for (let i = 0; i < 30; i++) {
    const x = rand(36, VW - 36), y = rand(84, VH - 40);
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
  if (k.kind === 'boost') { G.boost = BOOST_TIME; hint('boost', 'Speed boost'); }
  else { G.lures = Math.min(MAX_LURES, G.lures + 1); hint('lure', 'Noisemaker: throw it to draw them away'); }
}
// Throws a noisemaker the way you're facing. While it rattles, they go for it and can't hear you.
function throwLure() {
  if (G.mode !== 'play' || G.lures < 1 || G.shot) return;
  const p = G.player;
  G.lures--;
  G.shot = { x0: p.x, y0: p.y, x1: clamp(p.x + p.fx * THROW_RANGE, 16, VW - 16), y1: clamp(p.y + p.fy * THROW_RANGE, 76, VH - 16), t: 0 };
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
    state: 'wander', st: 0, react: 0, tx: 0, ty: 0, wd: 0, wt: 0, wob: Math.random() * 6, trail: [], hunting: false, fed: false
  };
}

function placeFlag() {
  const p = G.player, minD = Math.min(VW, VH) * 0.42;
  let best = null;
  for (let i = 0; i < 30; i++) {
    const f = { x: rand(36, VW - 36), y: rand(84, VH - 40) };
    const d = Math.hypot(f.x - p.x, f.y - p.y);
    if (!best || d > best.d) best = { ...f, d };
    if (d >= minD) break;
  }
  G.flag = { x: best.x, y: best.y, born: G.t };
}
function placeFlagInside() {
  G.flag.x = clamp(G.flag.x, 36, VW - 36); G.flag.y = clamp(G.flag.y, 84, VH - 40);
}

// ---------- input ----------
const inp = { active: false, id: null, ax: 0, ay: 0, cx: 0, cy: 0, keys: new Set() };

function begin() {
  audioInit();
  if (G.mode === 'title') { G.mode = 'play'; show('title', false); }
  else if (G.mode === 'over' && G.overT > 0.45) { reset(); G.mode = 'play'; show('over', false); }
}

window.addEventListener('pointerdown', e => {
  if (e.target.closest && e.target.closest('button')) return;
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
  $('warmBar').style.width = Math.max(0, G.warm) + '%';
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

function die(cause) {
  G.mode = 'dying'; G.cause = cause; G.dieT = 0;
  if (cause === 'caught') {
    G.shake = 14; puff(G.player.x, G.player.y, 46, 190, 0.9); sfx.caught();
    buzz('heavy');
  } else sfx.froze();
}

function update(dt) {
  G.t += dt;
  const p = G.player;
  const playing = G.mode === 'play';

  // player
  const dir = playing ? moveDir() : null;
  p.moving = !!dir;
  if (dir) {
    G.started = true;
    p.fx = dir[0]; p.fy = dir[1];
    const sp = PLAYER_SPEED * (G.boost > 0 ? BOOST_SPEED : 1);
    p.x = clamp(p.x + dir[0] * sp * dt, 14, VW - 14);
    p.y = clamp(p.y + dir[1] * sp * dt, 14, VH - 14);
    p.walk += dt * (G.boost > 0 ? 17 : 11);
    if (G.boost > 0 && Math.random() < dt * 30) G.parts.push({ x: p.x - dir[0] * 8, y: p.y - dir[1] * 8 + 4, vx: rand(-25, 25), vy: rand(-25, 25), life: 0.4, max: 0.4, r: rand(1.2, 2.6) });
    p.printT -= dt; p.stepT -= dt;
    if (p.printT <= 0) {
      p.printT = 0.15; p.foot = -p.foot;
      G.prints.push({ x: p.x - p.fy * 3.6 * p.foot, y: p.y + p.fx * 3.6 * p.foot + 5, a: Math.atan2(p.fy, p.fx), t: G.t });
    }
    if (p.stepT <= 0) { p.stepT = G.boost > 0 ? 0.18 : 0.27; sfx.step(); }
  }
  if (playing) G.boost = Math.max(0, G.boost - dt);

  if (playing && G.started) {
    G.warm = clamp(G.warm + (p.moving ? WARM_GAIN : -WARM_LOSS) * dt, 0, 100);
    if (G.warm <= 0) die('froze');
  }

  // flag
  const f = G.flag;
  if (playing && Math.hypot(f.x - p.x, f.y - p.y) < 20) {
    G.score++; sfx.flag(); buzz('light'); puff(f.x, f.y, 14, 90, 0.6); placeFlag();
    if (!G.pickup) G.pickupT = Math.min(G.pickupT, PICKUP_WAIT);
    if (G.score === SECOND_BEAST_AT || G.score === THIRD_BEAST_AT) {
      G.beasts.push(makeBeast()); sfx.wake(); G.shake = 8;
      note(G.score === SECOND_BEAST_AT ? 'Something else woke up' : 'And another');
    }
  }

  // pickups
  if (playing && G.started) {
    if (!G.pickup && (G.pickupT -= dt) <= 0) placePickup();
    if (G.pickup && Math.hypot(G.pickup.x - p.x, G.pickup.y - p.y) < 19) takePickup();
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
    b.hunting = playing && p.moving && !G.lure;
    const hs = huntSpeed(G.score), ht = huntTurn(G.score);
    let want, grip = 3.2;
    if (b.fed) { want = 0; grip = 9; }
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
    } else {
      if (b.state === 'hunt') {
        // you went quiet: it charges at where it thinks you are. The farther off it was
        // when you stopped, the worse its guess, always off to one side of you.
        const d = Math.hypot(p.x - b.x, p.y - b.y) || 1;
        const miss = clamp((d - TUNE.deaf) * hearing(G.score), 0, 75) * (Math.random() < 0.5 ? 1 : -1);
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
        if (b.st > listenTime(G.score)) { b.state = 'wander'; b.st = 0; b.wt = 0; }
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

    const last = b.trail[b.trail.length - 1];
    if (!last || Math.hypot(b.x - last.x, b.y - last.y) > 6) b.trail.push({ x: b.x, y: b.y, t: G.t, j: rand(-2.5, 2.5) });
    while (b.trail.length && G.t - b.trail[0].t > TRAIL_LIFE) b.trail.shift();

    if (b.sp > 100 && Math.random() < dt * 26) {
      const side = Math.random() < 0.5 ? 1 : -1, a = b.a + side * rand(1.2, 2.2), v = rand(30, 80);
      G.parts.push({ x: b.x + Math.cos(a) * 12, y: b.y + Math.sin(a) * 12, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.45, max: 0.45, r: rand(1.2, 3) });
    }

    const d = Math.hypot(b.x - p.x, b.y - p.y);
    if (d < near) { near = d; nearHunting = b.state === 'hunt' || b.state === 'charge'; }
    if (playing && d < CATCH_R) { b.fed = true; die('caught'); }
  }

  if (rumbleGain) {
    const prox = clamp(1 - near / 300, 0, 1);
    const vol = G.mode === 'over' || G.mode === 'title' ? prox * 0.05 : Math.pow(prox, 1.4) * (nearHunting ? 0.42 : 0.2);
    rumbleGain.gain.setTargetAtTime(vol, AC.currentTime, 0.08);
  }
  if (playing && nearHunting && near < 70) G.shake = Math.max(G.shake, (1 - near / 70) * 3);

  // death
  if (G.mode === 'dying') {
    G.dieT += dt;
    if (G.dieT > 1.15) {
      G.mode = 'over'; G.overT = 0;
      for (const b of G.beasts) { b.fed = false; b.state = 'wander'; }
      if (G.score > G.best) { G.best = G.score; store.set('best', G.best); }
      $('overTitle').textContent = G.cause === 'caught' ? 'It got you' : 'You froze';
      $('overStats').textContent = `Flags: ${G.score}  ·  Best: ${G.best}`;
      show('over', true);
      postScore(G.best, G.t);
      paintBoard();
    }
  } else if (G.mode === 'over') G.overT += dt;

  // bits
  for (const q of G.parts) { q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 1 - 3 * dt; q.vy *= 1 - 3 * dt; q.life -= dt; }
  G.parts = G.parts.filter(q => q.life > 0);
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
        ctx.strokeStyle = `rgba(96,126,164,${0.34 * k})`; ctx.lineWidth = 17;
        ctx.moveTo(a.x + 3, a.y + 4.5); ctx.lineTo(c.x + 3, c.y + 4.5);
      } else if (pass === 1) {    // lit top of the ridge
        ctx.strokeStyle = `rgba(250,253,255,${0.95 * k})`; ctx.lineWidth = 14;
        ctx.moveTo(a.x, a.y); ctx.lineTo(c.x, c.y);
      } else {                    // crack along the top
        ctx.strokeStyle = `rgba(120,148,182,${0.5 * k})`; ctx.lineWidth = 1.4;
        ctx.moveTo(a.x + a.j, a.y + a.j); ctx.lineTo(c.x + c.j, c.y + c.j);
      }
      ctx.stroke();
    }
  }
}

function drawBulge(b) {
  const big = b.state !== 'wander';
  const R = (big ? 20 : 17) + Math.sin(b.wob) * (big ? 2.2 : 1.2);
  let g = ctx.createRadialGradient(b.x + 5, b.y + 7, R * 0.4, b.x + 5, b.y + 7, R * 1.45);
  g.addColorStop(0, 'rgba(70,98,140,.66)'); g.addColorStop(1, 'rgba(78,108,150,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(b.x + 5, b.y + 7, R * 1.45, 0, 7); ctx.fill();

  g = ctx.createRadialGradient(b.x - R * 0.35, b.y - R * 0.4, R * 0.1, b.x, b.y, R);
  g.addColorStop(0, '#ffffff'); g.addColorStop(0.6, '#eef3f8'); g.addColorStop(1, '#b4c4d8');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(b.x, b.y, R, 0, 7); ctx.fill();

  // cracks where the snow is splitting ahead of it
  ctx.strokeStyle = 'rgba(70,96,134,.6)'; ctx.lineWidth = 1.5; ctx.lineCap = 'round';
  for (const off of [-0.7, 0, 0.7]) {
    const a = b.a + off + Math.sin(b.wob * 0.7 + off * 5) * 0.12;
    ctx.beginPath();
    ctx.moveTo(b.x + Math.cos(a) * R * 0.2, b.y + Math.sin(a) * R * 0.2);
    ctx.lineTo(b.x + Math.cos(a + 0.2) * R * 0.6, b.y + Math.sin(a + 0.2) * R * 0.6);
    ctx.lineTo(b.x + Math.cos(a) * R * 0.95, b.y + Math.sin(a) * R * 0.95);
    ctx.stroke();
  }
}

function drawFlag(f) {
  const age = G.t - f.born, pop = Math.min(1, age * 4);
  const ring = (G.t * 0.7) % 1;
  ctx.strokeStyle = `rgba(216,58,46,${0.45 * (1 - ring)})`; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.ellipse(f.x, f.y + 2, 8 + ring * 22, (8 + ring * 22) * 0.55, 0, 0, 7); ctx.stroke();
  ctx.fillStyle = 'rgba(78,108,150,.35)';
  ctx.beginPath(); ctx.ellipse(f.x + 7, f.y + 4, 11, 3, 0.3, 0, 7); ctx.fill();
  const top = f.y - 26 * pop, wave = Math.sin(G.t * 6) * 2.5;
  ctx.strokeStyle = '#1d2a3a'; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(f.x, f.y + 2); ctx.lineTo(f.x, top); ctx.stroke();
  ctx.fillStyle = '#d83a2e';
  ctx.beginPath(); ctx.moveTo(f.x, top); ctx.lineTo(f.x + 16, top + 5 + wave); ctx.lineTo(f.x, top + 11); ctx.fill();
}

// the noisemaker: a small teal can; `up` lifts it off its shadow while it flies
function drawCan(x, y, up) {
  ctx.fillStyle = 'rgba(52,74,108,.35)';
  ctx.beginPath(); ctx.ellipse(x + 2 + up * 0.25, y + 4 + up * 0.35, 6, 3.2, 0.3, 0, 7); ctx.fill();
  ctx.fillStyle = '#12827a';
  ctx.beginPath(); ctx.arc(x, y - up, 6, 0, 7); ctx.fill();
  ctx.fillStyle = '#7fe3d6';
  ctx.beginPath(); ctx.arc(x - 1.5, y - up - 1.5, 2.4, 0, 7); ctx.fill();
}

function drawPickup(k) {
  const pop = Math.min(1, (G.t - k.born) * 4), bob = Math.sin(G.t * 4 + k.x) * 2;
  const col = k.kind === 'boost' ? '#f2a516' : '#12827a';
  const ring = (G.t * 0.8 + 0.4) % 1;
  ctx.globalAlpha = 0.5 * (1 - ring); ctx.strokeStyle = col; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.ellipse(k.x, k.y + 3, 8 + ring * 16, (8 + ring * 16) * 0.55, 0, 0, 7); ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.fillStyle = 'rgba(52,74,108,.35)';
  ctx.beginPath(); ctx.ellipse(k.x + 3, k.y + 7, 9, 4, 0.3, 0, 7); ctx.fill();
  ctx.save(); ctx.translate(k.x, k.y - 4 + bob); ctx.scale(pop, pop);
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

function drawPlayer(p) {
  let sc = 1, frozen = 0;
  if (G.mode === 'dying' || G.mode === 'over') {
    if (G.cause === 'caught') {
      const k = G.mode === 'over' ? 1 : Math.min(1, G.dieT / 0.35);
      sc = 1 - k;
      const hole = G.mode === 'over' ? 0 : Math.max(0, 1 - Math.max(0, G.dieT - 0.5) / 0.6);
      ctx.fillStyle = `rgba(52,74,108,${0.6 * hole})`;
      ctx.beginPath(); ctx.ellipse(p.x, p.y + 2, 6 + k * 13, (6 + k * 13) * 0.7, 0, 0, 7); ctx.fill();
    } else frozen = G.mode === 'over' ? 1 : Math.min(1, G.dieT / 0.7);
  }
  if (sc <= 0.02) return;
  if (G.boost > 0 && G.mode === 'play') {
    ctx.strokeStyle = 'rgba(242,165,22,.9)'; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(p.x, p.y, 14, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (G.boost / BOOST_TIME)); ctx.stroke();
  }
  const bob = p.moving ? Math.sin(p.walk) * 0.8 : 0;
  ctx.save(); ctx.translate(p.x, p.y + bob); ctx.scale(sc, sc);
  ctx.fillStyle = 'rgba(52,74,108,.38)';
  ctx.beginPath(); ctx.ellipse(4, 6, 9, 5.5, 0.3, 0, 7); ctx.fill();
  ctx.fillStyle = frozen ? `rgb(${29 + 150 * frozen},${42 + 165 * frozen},${58 + 180 * frozen})` : '#1d2a3a';
  ctx.beginPath(); ctx.arc(0, 0, 8.5, 0, 7); ctx.fill();
  ctx.fillStyle = frozen ? `rgb(${216 - 20 * frozen},${58 + 150 * frozen},${46 + 190 * frozen})` : '#d83a2e';
  ctx.beginPath(); ctx.arc(p.fx * 2.2, p.fy * 2.2, 4.8, 0, 7); ctx.fill();
  ctx.restore();
}

function draw() {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#dfe7ef'; ctx.fillRect(0, 0, W, H);

  ctx.save();
  if (G.shake > 0) ctx.translate(rand(-1, 1) * G.shake, rand(-1, 1) * G.shake);
  ctx.scale(S, S);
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
    ctx.beginPath(); ctx.ellipse(r.x, r.y, 6 + k * 26, (6 + k * 26) * 0.7, 0, 0, 7); ctx.stroke();
  }
  drawFlag(G.flag);
  if (G.pickup) drawPickup(G.pickup);
  if (G.lure) drawCan(G.lure.x + rand(-1.2, 1.2), G.lure.y + rand(-1.2, 1.2), 0);
  for (const b of G.beasts) drawBulge(b);
  drawPlayer(G.player);
  if (G.shot) {
    const s = G.shot, k = s.t;
    drawCan(s.x0 + (s.x1 - s.x0) * k, s.y0 + (s.y1 - s.y0) * k, Math.sin(k * Math.PI) * 34);
  }

  for (const q of G.parts) {
    const k = q.life / q.max;
    ctx.fillStyle = `rgba(96,126,164,${0.35 * k})`;
    ctx.beginPath(); ctx.arc(q.x + 1.5, q.y + 2.5, q.r, 0, 7); ctx.fill();
    ctx.fillStyle = `rgba(255,255,255,${k})`;
    ctx.beginPath(); ctx.arc(q.x, q.y, q.r, 0, 7); ctx.fill();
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
  const cold = Math.pow(1 - G.warm / 100, 1.25);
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
  if (!paused) { update(dt); draw(); }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
