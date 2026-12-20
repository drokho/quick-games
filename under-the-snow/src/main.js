import { store, buzz, onPause, onResume } from './run.js';

// Rescue test: a mission on a big scrolling snowfield, in the tilted view. Find the four members
// of the research team in their buildings, lead them to the helipad, and don't get everyone eaten.

// ---------- tuning ----------
const MAP_W = 4400, MAP_H = 5800;   // the snowfield, in world units (a phone screen shows about 470 x 1500 of it)
const PLAYER_SPEED = 95;      // world units a second
const CATCH_R = 14;           // how close its head has to get to grab someone
const WARM_LOSS = 9;          // warmth lost a second while standing still outside
const WARM_GAIN = 13;         // warmth gained a second at a normal walk (pace 1); see PACE for the rest
const WARM_MAX_GAIN = 18;     // warmth a second while a speed boost is on
const FREEZE_AT = 15;         // below this much warmth the screen warns you that you're freezing
const INSIDE_LOSS = 0.5;      // inside a building, standing still (or creeping slower than the quiet pace) costs this share of the usual warmth
const TRAIL_LIFE = 5.5;       // seconds a tunnel ridge stays visible
const PRINT_LIFE = 9;         // seconds a footprint stays visible
const LURE_TIME = 4.5;        // seconds a thrown noisemaker keeps them busy
const THROW_RANGE = 170;      // how far a noisemaker flies
const START_LURES = 2, MAX_LURES = 4;
const START_BOOSTS = 2, MAX_BOOSTS = 4;
const BOOST_SPEED = 1.5;      // a speed boost makes the whole party this much faster...
const BOOST_TIME = 6;         // ...for this many seconds. It is loud: boosted, you're heard as far off as it gets
const MEDIC_RANGE = 150;      // the medic gives everyone a burst of speed when one that's after you gets this close...
const MEDIC_EVERY = 25;       // ...at most once every this many seconds
const MEDIC_BURST = 4;        // seconds his burst lasts (a boost, a bit shorter)
const DROP_TIME = 2.6;        // seconds the parachute drop at the start of a run takes
const MECH_RANGE = 200;       // the mechanic throws a noisemaker when one that's after you gets this close...
const MECH_EVERY = 34;        // ...at most once every this many seconds
const MECH_THROW = 150;       // how far from you his noisemaker lands
// Pace: how hard you push the stick, from a creep to a walk, as a multiple of PLAYER_SPEED. One number
// drives noise and warmth:
//   pace      noise                 warmth a second
//   0 (still) none                  -WARM_LOSS
//   quiet     none (the sweet spot) 0, it holds steady
//   1 (walk)  a lot                 +WARM_GAIN
// A full push of the stick is a normal walk, and the leviathan is always a little faster than
// that. The only ways to outrun it are a speed boost or the medic's burst. Creeping is always
// safe from being heard; it's just very slow.
const PACE = {
  quiet: 0.32,     // at or below this you make no noise at all (about a third of a normal walk: safe, and very slow)
  walk: 1,         // the stick pushed all the way
  stickQuiet: 26,  // the stick's quiet zone: pushed less than this many pixels you creep...
  stickFull: 56    // ...and pushed this far you walk
};
const HEAR_MIN = 90;          // how far off it hears you just above the quiet pace...
const HEAR_MAX = 340;         // ...and at a full walk
const HEAR_BOOST = 90;        // ...and this much farther still while a speed boost is on
// Lurking: when it loses you it doesn't leave. It prowls the snow around you, on the screen or
// just off it. It still only grabs when it's attacking, so one prowling past does nothing.
const LURK = {
  near: 100, far: 300,        // it prowls in a ring this far from you...
  close: 0.4,                 // ...and this share of the time it cuts in much closer (60 to 130), right past you
  speed: 62,                  // how fast it prowls
  comeBack: 480               // farther off than this it stops prowling and comes straight back
};
// The helicopter, the last fight. When you reach the helipad with all four, the mechanic goes to
// the helicopter and starts fixing it by himself, and he stays there when you walk away. Fixing is
// loud: every leviathan that isn't busy with you comes for the pad. While one is inside the ring
// around the pad he ducks down and the work stops, and it will sit there until something louder
// pulls it away. That's your job: make noise somewhere else, and don't get caught.
const FIX_TIME = 30;          // seconds of fixing it takes in all (progress is kept while it's paused)
const FIX_HEAR = 1500;        // how far off a leviathan hears the fixing
const PAD_GUARD = 130;        // a leviathan this close to the pad stops the work
const FIGHT = {               // (exposed as __F)
  speed: 112,                 // how fast one goes for the fixing noise (slower than it hunts you: the trip back is your repair time)
  rest: 2,                    // during the fight, one that has lost you stays deaf this long before the fixing draws it back
  chase: 6                    // during the fight, one that has chased you this long without a catch gives up and goes back for the fixing noise
};
// Which noise it goes for when it can hear both: yours, if you are nearer to it than the pad is
// times (PULL.base + PULL.loud x how loud you are, 0 to 1). So a run pulls it from farther than a walk.
const PULL = { base: 0.55, loud: 0.65 };
const HP_MAX = 100;
const GRAB_HURT = 34;         // health a grab costs
const KIT_HEAL = 40;          // health a health kit gives back
const SAFE_TIME = 2.5;        // seconds nothing can grab anyone after a grab
const HEAR_PER = 10;          // how much farther it hears you for each person following you
const DRIFT_AFTER = 12;       // seconds into a run before the first leviathan comes looking for you
const NEAR_R = 36;            // a pass this close without a grab is a close call
const NEAR_WARM = 20;         // warmth a close call gives back
const LUNGE_FROM = 4;         // people found before it starts lunging (the whole team)
const LUNGE_WIND = 0.42;      // seconds it rears up before a lunge (your cue to step aside)
const LUNGE_TIME = 0.3;       // seconds the lunge lasts
const LUNGE_SPEED = 320;
const LUNGE_EVERY = 5;        // seconds between lunges
const SECOND_BEAST_AT = 3;    // people found before a second leviathan wakes...
const SECOND_SPEED = 1;    // ...and how fast it hunts compared with the first (a little slower, so two aren't twice the trouble)
const FOLLOW_GAP = 22;        // space between people in the train (kept tight so the tail stays near you)
const PILOT_SPEED = 1.1;      // how much faster everyone walks with the pilot...
const PILOT_EDGE = 1.06;      // ...and how much of that the leviathan matches (so the pilot is still a small gain)
const SUPPLY_HUTS = 14;       // supply buildings on the map (besides the four the team is in)
const HUT_W = 96, HUT_D = 76, HUT_H = 34, DOOR = 17;   // a building's footprint, wall height and half the door's width
const PAD_R = 60;             // the helipad's radius
// Bumps: small half-round mounds of snow dotted over the map. Stand on one and keep still to dig
// it up. It might be supplies, a stick, a squirrel, or nothing at all.
const BUMPS = 40;             // how many are on the map
const DIG_TIME = 1.5;         // seconds of standing still on one to dig it up
const DIG_R = 18;             // how close to its middle you have to stand
const DIG_HEAR = 70;          // digging scrapes: a leviathan this close hears it
const DIG_ODDS = { item: 0.40, stick: 0.20, squirrel: 0.15 };   // the rest of the time there's nothing there
const MAX_STICKS = 3;         // sticks you can carry
const STICK_TIME = 1.5;       // a thrown stick clatters for this long (a noisemaker rattles for LURE_TIME)...
const STICK_RANGE = 110;      // ...flies this far (a noisemaker: THROW_RANGE)...
const STICK_HEAR = 260;       // ...and only leviathans this close go for it
const SQ_TIME = 3.5;          // seconds a squirrel scampers about chattering before it's down a hole
const SQ_SPEED = 170;         // how fast it runs (faster than any leviathan, so it always gets away)
const SQ_HEAR = 420;          // leviathans this close go after the squirrel and not you

// The team. Each waits in a building of their own and has one skill that works by itself.
const ROLES = [
  { id: 'sci', name: 'Scientist', the: 'the scientist', letter: 'S', color: '#8e5bd0', skill: 'you can now see how far your noise carries, and when the leviathan has heard you' },
  { id: 'mech', name: 'Mechanic', the: 'the mechanic', letter: 'M', color: '#e08a1e', skill: 'throws a noisemaker by himself when it gets close, and will fix the helicopter' },
  { id: 'pilot', name: 'Pilot', the: 'the pilot', letter: 'P', color: '#2f7fd6', skill: 'everyone walks 10% faster' },
  { id: 'medic', name: 'Medic', the: 'the medic', letter: '+', color: '#d6457a', skill: 'gives everyone a burst of speed when it gets close' }
];
const has = id => G.party.some(f => f.role.id === id);

// How it hunts, by how many of the team you've found (0 to 4). It is always a little faster than
// you in a straight line, so you can't simply walk away from it: you stop, hide, use a speed boost or throw a
// noisemaker. Early on it's fair because it reacts slowly, turns wide and guesses badly. Finding
// people makes it only a little faster; most of the extra pressure is better guessing, quicker
// reactions, the second leviathan (SECOND_BEAST_AT) and lunges (LUNGE_FROM).
const CURVE = {
  speed:  [1.10, 1.13, 1.16, 1.20, 1.25],   // its hunting speed, as a multiple of your normal walking speed
  turn:   [1.35, 1.42, 1.50, 1.58, 1.66],   // how sharply it turns, radians a second
  react:  [0.70, 0.64, 0.58, 0.52, 0.46],   // the beat before it comes after you, seconds
  guess:  [0.50, 0.46, 0.42, 0.38, 0.34],   // how badly it guesses once you stop (bigger = worse guess)
  listen: [1.6, 1.5, 1.4, 1.3, 1.2],        // how long it stops to listen, seconds
  rest:   [2.2, 2, 1.8, 1.6, 1.4]           // after it gives up listening it is deaf for this long: a short window to get moving
};
const TUNE = { deaf: 18, wander: 66, grip: 2,
  grabDaze: 1.2,  // after a grab it is stunned this long on top of its usual listening
  dazed: 0.7 };   // after a noisemaker it only rests this share of its usual time (they buy seconds, not a free walk)
const found = () => Math.min(G.party.length, 4);
const hearing = () => CURVE.guess[found()];
const listenTime = () => CURVE.listen[found()];
const reactTime = () => CURVE.react[found()];
const restTime = () => CURVE.rest[found()];
// 0 at the quiet pace or below, 1 at a full walk
const loudness = pace => pace <= PACE.quiet + 0.004 ? 0 : clamp((pace - PACE.quiet) / (PACE.walk - PACE.quiet), 0.02, 1);
// how far off a leviathan hears you at that loudness (0 = it can't)
const hearRange = loud => loud <= 0 ? 0 : HEAR_MIN + (HEAR_MAX - HEAR_MIN) * loud + HEAR_PER * G.party.length + (G.boost > 0 ? HEAR_BOOST : 0);
const lerp = (a, b, k) => a + (b - a) * clamp(k, 0, 1);
// warmth a second at a pace, outside (see PACE)
const warmRate = pace => pace <= PACE.quiet ? -WARM_LOSS * (1 - pace / PACE.quiet) : Math.min(WARM_MAX_GAIN, WARM_GAIN * (pace - PACE.quiet) / (1 - PACE.quiet));
const walkSpeed = pace => PLAYER_SPEED * pace * (has('pilot') ? PILOT_SPEED : 1) * (G.boost > 0 ? BOOST_SPEED : 1);
const huntSpeed = () => PLAYER_SPEED * CURVE.speed[found()] * (has('pilot') ? PILOT_EDGE : 1);
const huntTurn = () => CURVE.turn[found()];

const $ = id => document.getElementById(id);

// ---------- canvas ----------
const cv = $('game');
const ctx = cv.getContext('2d');
let W = 0, H = 0, S = 1, VW = 0, VH = 0, dpr = 1, snowPattern = null;
// The tilted view: the ground is drawn squashed to K of its depth, so you look across the snow
// and not straight down. VW x VH is how much of the world fits on the screen.
const K = 0.62;
const Y = y => y * K;           // how far down the screen a ground point is drawn (before the camera)
const cam = { x: 0, y: 0 };     // the world point at the top-left of the screen

function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth; H = window.innerHeight;
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  S = Math.min(1.7, Math.max(0.55, Math.min(W, H) / 470));
  VW = W / S; VH = H / S / K;
  if (G.player) aimCamera(1);
}
// The camera keeps you a little below the middle of the screen (the HUD is at the top).
function aimCamera(k) {
  const p = G.player;
  const tx = clamp(p.x - VW / 2, 0, Math.max(0, MAP_W - VW)), ty = clamp(p.y - VH * 0.56, 0, Math.max(0, MAP_H - VH));
  cam.x += (tx - cam.x) * k; cam.y += (ty - cam.y) * k;
}
// where a ground point is on the screen, in CSS pixels
const onScreen = (x, y) => [(x - cam.x) * S, (y - cam.y) * K * S];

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
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// ---------- state ----------
const G = {
  mode: 'title',        // title | play | dying | over | won
  t: 0, time: 0, warm: 100, hp: HP_MAX, started: false,
  player: null, party: [], path: [], beasts: [], huts: [], scenery: [], pad: null,
  prints: [], parts: [], rings: [], flakes: [], zaps: [],
  lures: 0, boosts: 0, boost: 0, boostOf: 1, lure: null, shot: null, inside: null, medicCd: 0, mechCd: 0, padNote: 0,
  fix: null, atPad: false, drop: null,
  bumps: [], holes: [], dig: null, digging: false, dug: 0, sticks: 0, sq: null, finds: [],
  pace: 0, loud: 0, end: null, coldT: 0,
  slabs: [], pops: [], jaws: null, slow: 0, closeCalls: 0, safe: 0,
  shake: 0, dieT: 0, overT: 0, cause: ''
};
window.__G = G; window.__T = TUNE; window.__C = CURVE; window.__P = PACE; window.__PULL = PULL; window.__L = LURK; window.__F = FIGHT;   // handy for poking at the game from the console
window.__test = {
  reset: () => reset(), setMove: f => { botMove = f; }, boost: () => useBoost(), throwLure: () => throwLure(),
  grab: () => grab(G.beasts[0], G.player), cam, onScreen, trackerArrows: () => lastArrows,
  speed: 1,   // tests can run the game several steps a frame
  autoDismiss: false,   // tests: true lets message cards through without stopping (they still go in messages())
  messages: () => msgs.log.slice(), message: () => msgs.open, dismiss: () => dismissMsg(true),
  // start a run with some of the team already found (role ids, in order)
  startWith: ids => {
    reset(); show('title', false); show('over', false); G.mode = 'play'; G.started = true; G.time = DRIFT_AFTER + 1;
    for (const id of ids) {
      const h = G.huts.find(q => q.role && q.role.id === id); h.found = true;
      G.party.push({ role: h.role, x: G.player.x, y: G.player.y + 12 * (G.party.length + 1), fx: 0 });
      wakeIfDue();
    }
    hud();
  },
  hearRange: l => hearRange(l), loudness: p => loudness(p), warmRate: p => warmRate(p), walkSpeed: p => walkSpeed(p),
  win: () => startEnding(),
  digNext: kind => { forceDig = kind; },   // 'boost' | 'lure' | 'kit' | 'drink' | 'stick' | 'squirrel' | 'none'
  digUp: b => digUp(b),
  // start a run at the helipad with the whole team, the leviathans `far` away (the last fight)
  toPad: (hp, far) => {
    window.__test.startWith(['sci', 'mech', 'pilot', 'medic']);
    const pd = G.pad, p = G.player;
    p.x = pd.x; p.y = pd.y + 24; G.path = [{ x: p.x, y: p.y + 120 }, { x: p.x, y: p.y }];
    G.party.forEach((f, i) => { f.x = p.x; f.y = p.y + (i + 1) * FOLLOW_GAP; });
    if (hp) G.hp = hp;
    G.beasts.forEach((b, i) => {
      const a = rand(0, 6.283), r = far || 650;
      b.x = clamp(pd.x + Math.cos(a) * r, 60, MAP_W - 60); b.y = clamp(pd.y + Math.sin(a) * r, 60, MAP_H - 60);
      b.hist = []; b.trail = []; b.state = 'wander'; b.rest = 0; b.wp = null;
    });
    aimCamera(1); hud();
  },
  consts: { MAP_W, MAP_H, HUT_W, HUT_D, DOOR, PAD_R, PAD_GUARD, K, FIX_TIME, MEDIC_EVERY, MEDIC_BURST, MEDIC_RANGE, BOOST_TIME, BOOST_SPEED, MECH_EVERY, PLAYER_SPEED, FREEZE_AT, DROP_TIME, DIG_TIME, DIG_R, DIG_HEAR, STICK_TIME, STICK_RANGE, STICK_HEAR, SQ_TIME, BUMPS, WARM_LOSS, INSIDE_LOSS }
};

// ---------- the map ----------
function makeMap() {
  const start = { x: MAP_W / 2 + rand(-800, 800), y: MAP_H - 760 };   // far enough up that the camera can centre on you
  G.pad = { x: clamp(MAP_W / 2 + rand(-1500, 1500), 300, MAP_W - 300), y: 560 };
  G.huts = [];
  const far = (x, y, d) => G.huts.every(h => Math.hypot(h.x - x, h.y - y) >= d);
  const place = (ok) => {
    for (let i = 0; i < 400; i++) {
      const x = rand(160, MAP_W - 160), y = rand(420, MAP_H - 260);
      if (ok(x, y, i)) return { x, y };
    }
    return { x: rand(160, MAP_W - 160), y: rand(520, MAP_H - 200) };
  };
  // the four the team is in: far from the start, the pad and each other (the limits ease off if it can't fit)
  for (const role of [...ROLES].sort(() => Math.random() - 0.5)) {
    const s = place((x, y, i) => {
      const e = i > 200 ? 0.6 : 1;
      return Math.hypot(x - start.x, y - start.y) > 1300 * e && Math.hypot(x - G.pad.x, y - G.pad.y) > 900 * e && far(x, y, 1250 * e);
    });
    G.huts.push({ ...s, kind: 'lab', role, found: false, see: 0 });
  }
  // supply buildings: one close to where you start, so the first thing you learn is that buildings are safe
  const KINDS = ['cabin', 'shed', 'radio', 'cabin', 'shed', 'radio'];
  const first = { x: clamp(start.x + (Math.random() < 0.5 ? -1 : 1) * rand(110, 170), 160, MAP_W - 160), y: start.y - rand(240, 300) };
  G.huts.push({ ...first, kind: 'cabin', chest: true, open: false, see: 0 });
  for (let i = 1; i < SUPPLY_HUTS; i++) {
    const s = place((x, y) => far(x, y, 420) && Math.hypot(x - start.x, y - start.y) > 320 && Math.hypot(x - G.pad.x, y - G.pad.y) > 260);
    G.huts.push({ ...s, kind: KINDS[i % KINDS.length], chest: true, open: false, see: 0 });
  }
  // bumps to dig up: one right by where you land, the rest spread over the map, clear of the
  // buildings and the helipad and of each other
  G.bumps = [{ x: clamp(start.x + (first.x > start.x ? -1 : 1) * rand(50, 80), 60, MAP_W - 60), y: start.y - rand(95, 125), v: Math.random() }];
  const clearOf = (x, y, d) => G.bumps.every(b => Math.hypot(b.x - x, b.y - y) >= d);
  for (let i = 0; i < 4000 && G.bumps.length < BUMPS; i++) {
    const x = rand(90, MAP_W - 90), y = rand(360, MAP_H - 200);
    if (far(x, y, 125) && clearOf(x, y, i < 2500 ? 380 : 200) && Math.hypot(x - G.pad.x, y - G.pad.y) > PAD_GUARD + 60 && Math.hypot(x - start.x, y - start.y) > 150) G.bumps.push({ x, y, v: Math.random() });
  }
  // trees and rocks: landmarks, nothing more (you walk straight through them)
  G.scenery = [];
  for (let i = 0; i < 1150; i++) {
    const x = rand(20, MAP_W - 20), y = rand(40, MAP_H - 20);
    if (!far(x, y, 95) || Math.hypot(x - G.pad.x, y - G.pad.y) < PAD_R + 50 || Math.hypot(x - start.x, y - start.y) < 70 || !clearOf(x, y, 30)) continue;
    G.scenery.push(i % 5 === 0 ? { x, y, rock: true, s: rand(0.7, 1.5), v: Math.random() } : { x, y, s: rand(0.8, 1.35), v: Math.random() });
  }
  return start;
}
const insideHut = (h, x, y) => Math.abs(x - h.x) < HUT_W / 2 && Math.abs(y - h.y) < HUT_D / 2;
const hutAt = (x, y) => G.huts.find(h => insideHut(h, x, y)) || null;
// You can only cross a building's walls at the door, in the middle of its front (the side facing down the screen).
function canStep(ox, oy, nx, ny) {
  for (const h of G.huts) {
    if (Math.abs(nx - h.x) > HUT_W && Math.abs(ox - h.x) > HUT_W) continue;
    const was = insideHut(h, ox, oy), now = insideHut(h, nx, ny);
    if (was === now) continue;
    const outY = was ? ny : oy;
    if (Math.abs(ox - h.x) < DOOR && Math.abs(nx - h.x) < DOOR && outY >= h.y + HUT_D / 2 - 1) continue;   // through the door
    return false;
  }
  return true;
}

// The point `back` units behind you along the way you came.
function pathBack(back) {
  const P = G.path;
  let run = 0;
  for (let i = P.length - 1; i > 0; i--) {
    const step = Math.hypot(P[i].x - P[i - 1].x, P[i].y - P[i - 1].y);
    if (run + step >= back) { const f = (back - run) / (step || 1); return { x: P[i].x + (P[i - 1].x - P[i].x) * f, y: P[i].y + (P[i - 1].y - P[i].y) * f }; }
    run += step;
  }
  return P[0];
}

function reset() {
  G.t = 0; G.time = 0; G.warm = 100; G.hp = HP_MAX; G.started = false; G.shake = 0; G.dieT = 0; G.overT = 0; G.safe = 0;
  const start = makeMap();
  G.player = { x: start.x, y: start.y, fx: 0, fy: -1, moving: false, stepT: 0, printT: 0, foot: 1, walk: 0 };
  G.party = []; G.path = [{ x: start.x, y: start.y }]; G.inside = null; G.medicCd = 0; G.mechCd = 0; G.padNote = 0; G.missTold = null;
  G.atPad = false; G.drop = null; G.boost = 0; G.boostOf = 1;
  // the repair: started = the mechanic has gone to the helicopter; on = he's working right now; paused = one is too close; ready = fixed
  G.fix = { started: false, on: false, paused: false, ready: false, done: 0, tick: 0, pauses: 0, noteT: 0 };
  G.pace = 0; G.loud = 0; G.end = null; G.coldT = 0; stopEngine();
  G.beasts = []; G.prints = []; G.parts = []; G.rings = []; G.zaps = [];
  G.slabs = []; G.pops = []; G.jaws = null; G.slow = 0; G.closeCalls = 0; G.grabs = 0;
  G.lures = START_LURES; G.boosts = START_BOOSTS; G.lure = null; G.shot = null;
  G.holes = []; G.dig = null; G.digging = false; G.dug = 0; G.sticks = 0; G.sq = null; G.finds = []; G.digLog = [];
  G.beasts.push(makeBeast(1400));
  aimCamera(1);
  hud();
}

// A leviathan, starting about `far` away from you, somewhere on the map.
function makeBeast(far) {
  const p = G.player;
  // a point `far` away that's on the map; failing that, the middle of the map or a far corner
  let x = MAP_W / 2, y = MAP_H / 2;
  if (Math.hypot(x - p.x, y - p.y) < far * 0.7) { x = p.x < MAP_W / 2 ? MAP_W - 100 : 100; y = p.y < MAP_H / 2 ? MAP_H - 100 : 100; }
  for (let i = 0; i < 80; i++) {
    const a = rand(0, 6.283), tx = p.x + Math.cos(a) * far, ty = p.y + Math.sin(a) * far;
    if (tx > 60 && tx < MAP_W - 60 && ty > 60 && ty < MAP_H - 60) { x = tx; y = ty; break; }
  }
  return {
    x, y, a: Math.atan2(p.y - y, p.x - x), sp: 60,
    state: 'wander', st: 0, react: 0, tx: 0, ty: 0, wd: 0, wt: 0, wob: Math.random() * 6, trail: [], hunting: false, fed: false,
    hist: [], rise: 0.3, spine: 0, ear: 0, close: false, closeCd: 0, lungeCd: 3, leapt: false
  };
}

// ---------- things you carry ----------
// Throws a noisemaker the way you're facing. While it rattles, they go for it and can't hear you.
function throwLure() {
  if (msgs.open) return;
  if (G.mode !== 'play' || G.lures + G.sticks < 1 || G.shot || dropping()) return;
  const p = G.player;
  // a stick goes first if you have one: it's a weaker noisemaker (shorter throw, shorter clatter, heard from less far)
  const stick = G.sticks > 0, far = stick ? STICK_RANGE : THROW_RANGE;
  if (stick) G.sticks--; else G.lures--;
  G.shot = { x0: p.x, y0: p.y, x1: clamp(p.x + p.fx * far, 16, MAP_W - 16), y1: clamp(p.y + p.fy * far, 16, MAP_H - 16), t: 0, stick };
  sfx.throw(); buzz('light'); hud();
}
// A speed boost: the whole party moves BOOST_SPEED times faster for a few seconds. It's the only
// way to outrun a leviathan, and it is loud.
function useBoost() {
  if (msgs.open) return;
  if (G.mode !== 'play' || G.boosts < 1 || dropping() || G.boost > 0.6) return false;
  const p = G.player;
  G.boosts--; G.boost = G.boostOf = BOOST_TIME;
  G.pops.push({ x: p.x, y: p.y - 18, t: G.t, text: 'SPEED BOOST!', gold: true });
  sfx.boost(); buzz('medium'); hud();
  return true;
}
// The medic's burst: the same thing for a little less time, when a leviathan that's after you closes in.
function medicBurst() {
  const m = G.party.find(f => f.role.id === 'medic');
  if (G.boost < MEDIC_BURST) { G.boost = G.boostOf = MEDIC_BURST; }
  G.medicCd = MEDIC_EVERY;
  G.pops.push({ x: m.x, y: m.y - 18, t: G.t, text: 'SPEED BURST!', gold: true });
  sfx.boost(); buzz('light');
}

// The start of a run: you come down under a parachute and land where the mission begins. Until
// you touch down you can't move, nothing can hear you and you don't get colder.
const dropping = () => !!G.drop && !G.drop.landed;
function startDrop() {
  G.drop = { t: 0, landed: false, since: 0 };
  sfx.whoosh();
}
function land() {
  const p = G.player;
  G.drop.landed = true; G.drop.since = 0;
  puff(p.x, p.y, 16, 90, 0.6); sfx.thump(); buzz('light'); G.shake = Math.max(G.shake, 3);
}

// The mechanic lobs a noisemaker of his own when a leviathan closes in: off to the side it's
// coming from and behind the way you're heading, so it pulls it off your line.
function mechThrow(b) {
  const p = G.player, m = G.party.find(f => f.role.id === 'mech');
  const d = dist(b, p) || 1;
  let dx = (b.x - p.x) / d - p.fx, dy = (b.y - p.y) / d - p.fy, n = Math.hypot(dx, dy);
  if (n < 0.3) { dx = -p.fy; dy = p.fx; n = 1; }      // it's dead ahead: throw it out to the side
  G.shot = { x0: m.x, y0: m.y, x1: clamp(p.x + dx / n * MECH_THROW, 16, MAP_W - 16), y1: clamp(p.y + dy / n * MECH_THROW, 16, MAP_H - 16), t: 0 };
  G.mechCd = MECH_EVERY;
  G.pops.push({ x: m.x, y: m.y - 18, t: G.t, text: 'NOISEMAKER!' });
  sfx.throw();
}

// Where the mechanic stands to work on the helicopter.
const heliSpot = () => ({ x: G.pad.x + 22, y: G.pad.y - 2 });
const mechanic = () => G.party.find(f => f.role.id === 'mech');

// Supplies, from a chest or from under a bump: whatever you're shortest of is likeliest.
function pickLoot(boostOdds) {
  const pool = [];
  const add = (kind, n) => { for (let i = 0; i < n; i++) pool.push(kind); };
  add('kit', G.hp < HP_MAX ? (G.hp < 50 ? 5 : 3) : 1);
  if (G.lures < MAX_LURES) add('lure', 2);
  if (G.boosts < MAX_BOOSTS) add('boost', boostOdds);
  add('drink', G.warm < 50 ? 3 : 1);
  return pool[Math.floor(Math.random() * pool.length)];
}
function giveLoot(kind) {
  if (kind === 'kit') { G.hp = Math.min(HP_MAX, G.hp + KIT_HEAL); return '+ HEALTH KIT'; }
  if (kind === 'lure') { G.lures = Math.min(MAX_LURES, G.lures + 1); return '+ NOISEMAKER'; }
  if (kind === 'boost') { G.boosts = Math.min(MAX_BOOSTS, G.boosts + 1); return '+ SPEED BOOST'; }
  G.warm = 100; return '+ HOT DRINK';
}
function openChest(h) {
  h.open = true;
  const kind = pickLoot(2), text = giveLoot(kind);
  h.loot = kind;
  G.pops.push({ x: h.x - 24, y: h.y - 14, t: G.t, text, gold: true, long: true });
  sfx.pickup(); buzz('light'); hud();
}

// Digging up a bump. Most often it's supplies; sometimes a stick you can throw, sometimes a
// squirrel that bolts and takes the leviathan's attention with it, sometimes nothing at all.
let forceDig = null;   // tests can say what the next bump holds
function digUp(b) {
  const p = G.player;
  b.dug = true; G.dig = null; G.dug++;
  puff(b.x, b.y, 12, 80, 0.5); crack(b.x, b.y, 5, 70);
  const r = Math.random();
  let kind = forceDig || (r < DIG_ODDS.item ? pickLoot(1) : r < DIG_ODDS.item + DIG_ODDS.stick ? 'stick' : r < DIG_ODDS.item + DIG_ODDS.stick + DIG_ODDS.squirrel ? 'squirrel' : 'none');
  forceDig = null;
  let text;
  if (kind === 'stick') { G.sticks = Math.min(MAX_STICKS, G.sticks + 1); text = 'A STICK!'; sfx.pickup(); }
  else if (kind === 'squirrel') {
    // it runs from the nearest leviathan (or just away from you), zigzagging, and they go after it
    let from = p, nd = 520;
    for (const q of G.beasts) { const d = dist(q, b); if (d < nd) { nd = d; from = q; } }
    const a = Math.atan2(b.y - from.y, b.x - from.x) + rand(-0.5, 0.5);
    G.sq = { x: b.x, y: b.y, a, left: SQ_TIME, t: 0, tick: 0 };
    G.lure = { x: b.x, y: b.y, left: SQ_TIME, tick: 0, sq: G.sq, r: SQ_HEAR };
    text = 'A SQUIRREL!'; sfx.squeak();
  }
  else if (kind === 'none') { text = 'NOTHING HERE'; sfx.door(); }
  else { text = giveLoot(kind); sfx.pickup(); }
  G.digLog.push(kind);
  if (kind !== 'none' && kind !== 'squirrel') G.finds.push({ x: b.x, y: b.y, kind, t: G.t });
  G.pops.push({ x: b.x, y: b.y - 6, t: G.t, text, gold: kind !== 'none', long: true });
  buzz('light'); hud();
}

// A second leviathan wakes once enough of the team has been found.
function wakeIfDue() {
  if (G.party.length < SECOND_BEAST_AT || G.beasts.length >= 2) return false;
  const b = makeBeast(1100); b.second = true; G.beasts.push(b);
  return true;
}

// Someone joins the train.
function join(h) {
  h.found = true;
  G.party.push({ role: h.role, x: h.x + 22, y: h.y - 8, fx: 0 });
  note(`${h.role.name} found: ${h.role.skill}`);
  G.pops.push({ x: h.x, y: h.y - 30, t: G.t, text: h.role.name.toUpperCase() + ' FOUND', gold: true, long: true });
  sfx.join(); buzz('medium');
  if (wakeIfDue()) {
    sfx.wake(); G.shake = 8;
    setTimeout(() => { if (G.mode === 'play') note('Something else woke up'); }, 2600);
  } else if (G.party.length === ROLES.length) setTimeout(() => { if (G.mode === 'play') note('Everyone found: get to the helipad'); }, 2600);
  hud();
}

// ---------- input ----------
const inp = { active: false, id: null, ax: 0, ay: 0, cx: 0, cy: 0, keys: new Set(), shift: false };

function begin() {
  audioInit();
  if (G.mode === 'ending') { if (G.end.t > 1) finish(true); return; }   // a tap skips the take-off
  if (G.mode === 'play' && dropping()) { if (G.drop.t > 0.5) G.drop.t = DROP_TIME; return; }   // a tap skips to the landing
  if (G.mode === 'title') { G.mode = 'play'; show('title', false); startDrop(); }
  else if ((G.mode === 'over' || G.mode === 'won') && G.overT > 0.6) { reset(); G.mode = 'play'; show('over', false); startDrop(); }
}

window.addEventListener('pointerdown', e => {
  if (e.target.closest && e.target.closest('button')) return;
  if (msgs.open) return;   // a message card is up: nothing in the game takes a press
  if (G.mode === 'title') return;   // the title screen scrolls under your finger; only its Start button (or a key) starts a run
  begin();
  inp.active = true; inp.id = e.pointerId;
  inp.ax = inp.cx = e.clientX; inp.ay = inp.cy = e.clientY;
});
window.addEventListener('pointermove', e => {
  if (!inp.active || e.pointerId !== inp.id) return;
  inp.cx = e.clientX; inp.cy = e.clientY;
  // the stick's centre follows a long drag, so turning back is always quick
  const dx = inp.cx - inp.ax, dy = inp.cy - inp.ay, d = Math.hypot(dx, dy), max = PACE.stickFull;
  if (d > max) { inp.ax = inp.cx - dx / d * max; inp.ay = inp.cy - dy / d * max; }
});
const lift = e => { if (e.pointerId === inp.id) inp.active = false; };
window.addEventListener('pointerup', lift);
window.addEventListener('pointercancel', lift);
window.addEventListener('contextmenu', e => e.preventDefault());

const KEYS = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0], w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0] };
window.addEventListener('keydown', e => {
  if (msgs.open) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!e.repeat) dismissMsg(); } return; }
  inp.shift = e.shiftKey;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (KEYS[k]) { e.preventDefault(); inp.keys.add(k); begin(); }
  else if (k === ' ' || k === 'e') { e.preventDefault(); if (G.mode === 'play') throwLure(); else begin(); }
  else if (k === 'f') { if (G.mode === 'play') useBoost(); }
  else if (k === 'Enter') begin();
});
window.addEventListener('keyup', e => { inp.shift = e.shiftKey; inp.keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key); });
window.addEventListener('blur', () => { inp.keys.clear(); inp.active = false; });

let botMove = null;   // tests can drive the player: return [x, y] or [x, y, pace], or null to stand still
// Which way you want to go and how fast: [x, y, pace]. The stick is pressure-sensitive: inside its
// quiet ring you creep without a sound, and the farther out you push the faster (and louder) you go,
// up to a normal walk. On a keyboard the arrow keys walk and holding Shift creeps.
function moveDir() {
  if (botMove) { const r = botMove(G); return r ? [r[0], r[1], r[2] === undefined ? PACE.walk : r[2]] : null; }
  let x = 0, y = 0, want = inp.shift ? PACE.quiet : PACE.walk;
  for (const k of inp.keys) { x += KEYS[k][0]; y += KEYS[k][1]; }
  if (inp.active) {
    const dx = inp.cx - inp.ax, dy = inp.cy - inp.ay, d = Math.hypot(dx, dy);
    if (d > 9) {
      x = dx; y = dy;
      want = d <= PACE.stickQuiet ? PACE.quiet * lerp(0.6, 1, (d - 9) / (PACE.stickQuiet - 9))
        : lerp(PACE.quiet, PACE.walk, (d - PACE.stickQuiet) / (PACE.stickFull - PACE.stickQuiet));
    }
  }
  y /= K;   // so you walk the way your thumb points on the tilted ground
  const d = Math.hypot(x, y);
  return d > 0 ? [x / d, y / d, want] : null;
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

// The helicopter's engine: a low drone chopped by the rotor, winding up over a few seconds.
let engine = null;
function startEngine() {
  if (!AC || engine) return;
  try {
    const t = AC.currentTime, g = AC.createGain(), f = AC.createBiquadFilter(), chop = AC.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.3, t + 2.4);
    f.type = 'lowpass'; f.frequency.setValueAtTime(260, t); f.frequency.linearRampToValueAtTime(900, t + 3);
    const nodes = [];
    for (const [type, f0, f1] of [['sawtooth', 44, 98], ['square', 22, 49]]) {
      const o = AC.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f1, t + 3);
      o.connect(f); o.start(); nodes.push(o);
    }
    const n = AC.createBufferSource(); n.buffer = noiseBuf; n.loop = true;
    const ng = AC.createGain(); ng.gain.value = 0.5; n.connect(ng); ng.connect(f); n.start(); nodes.push(n);
    const lfo = AC.createOscillator(), lg = AC.createGain();
    lfo.type = 'square'; lfo.frequency.setValueAtTime(5, t); lfo.frequency.linearRampToValueAtTime(21, t + 3);
    lg.gain.value = 0.45; chop.gain.value = 0.55; lfo.connect(lg); lg.connect(chop.gain); lfo.start(); nodes.push(lfo);
    f.connect(chop); chop.connect(g); g.connect(master);
    engine = { g, nodes };
  } catch (e) { engine = null; }
}
function stopEngine() {
  if (!engine) return;
  const e = engine; engine = null;
  try { e.g.gain.setTargetAtTime(0, AC.currentTime, 0.35); for (const n of e.nodes) n.stop(AC.currentTime + 1.5); } catch (err) {}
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
  step: v => noiseHit(rand(1200, 2100), 1.2, v || 0.11, 0.09),
  caught: () => { tone(120, 28, 0.6, 0.7); noiseHit(500, 0.6, 0.5, 0.6, 'lowpass'); },
  grab: () => { tone(160, 50, 0.5, 0.35); noiseHit(700, 0.8, 0.4, 0.3, 'lowpass'); },
  froze: () => { tone(1400, 500, 0.12, 0.9, 'triangle'); noiseHit(5000, 2, 0.12, 0.8); },
  pickup: () => { tone(520, 0, 0.14, 0.12, 'triangle'); tone(780, 0, 0.14, 0.2, 'triangle', 0.07); },
  join: () => { tone(523, 0, 0.16, 0.16, 'triangle'); tone(659, 0, 0.16, 0.16, 'triangle', 0.1); tone(784, 0, 0.16, 0.3, 'triangle', 0.2); },
  win: () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0, 0.18, 0.4, 'triangle', i * 0.13)); },
  throw: () => noiseHit(900, 0.8, 0.12, 0.25),
  boost: () => { tone(330, 990, 0.16, 0.28, 'triangle'); noiseHit(2400, 1.2, 0.12, 0.3); },
  whoosh: () => { noiseHit(520, 0.5, 0.14, 2.4); noiseHit(1400, 0.7, 0.05, 2.2); },
  thump: () => { tone(120, 48, 0.4, 0.2); noiseHit(380, 0.8, 0.3, 0.16, 'lowpass'); },
  shiver: () => { tone(392, 262, 0.13, 0.32, 'triangle'); tone(294, 196, 0.1, 0.4, 'triangle', 0.16); noiseHit(6200, 3, 0.05, 0.3); },
  door: () => noiseHit(500, 1.5, 0.2, 0.12, 'lowpass'),
  wrench: () => { tone(740, 520, 0.2, 0.1, 'square'); noiseHit(3200, 7, 0.25, 0.08); },
  clank: v => { v = v === undefined ? 1 : v; tone(rand(820, 1150), rand(500, 700), 0.2 * v, 0.07, 'square'); noiseHit(rand(2400, 4200), 8, 0.3 * v, 0.09); },
  ready: () => tone(1320, 0, 0.1, 0.12, 'triangle'),
  scrape: () => noiseHit(rand(700, 1300), 1.4, 0.07, 0.13),
  clack: () => { tone(rand(380, 460), 0, 0.12, 0.05, 'square'); noiseHit(rand(1500, 2100), 4, 0.1, 0.05); },
  squeak: () => { tone(rand(2300, 2900), rand(3200, 3800), 0.07, 0.06, 'square'); tone(rand(2600, 3100), 0, 0.05, 0.05, 'square', 0.08); },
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
$('start').addEventListener('click', () => { if (G.mode === 'title') begin(); });
$('throw').addEventListener('pointerdown', e => { e.preventDefault(); audioInit(); throwLure(); });
$('boost').addEventListener('pointerdown', e => { e.preventDefault(); audioInit(); useBoost(); });

// ---------- screen text ----------
const show = (id, on) => $(id).classList.toggle('on', on);
// A passing line at the top of the screen that doesn't stop anything. Only for things you don't
// need to read (and for a message you've already had as a card this run).
let noteTimer = 0;
function toast(text) {
  $('note').textContent = text; show('note', true);
  clearTimeout(noteTimer); noteTimer = setTimeout(() => show('note', false), 3200);
}

// Messages that matter come up as a card in the middle of the screen and STOP the game until you
// press OK (or Enter / Space). They queue, one at a time. A card waits its turn while you're still
// under the parachute, and the take-off at the end is never interrupted.
const MSG_GUARD = 350;         // ms a new card ignores presses, so a thumb already down can't dismiss it unread
const msgs = { queue: [], open: null, at: 0, log: [] };
function note(text) {
  msgs.log.push(text); if (msgs.log.length > 60) msgs.log.shift();
  if (window.__test && window.__test.autoDismiss) return;   // tests can wave messages through
  if (msgs.open === text || msgs.queue.includes(text)) return;
  msgs.queue.push(text);
}
const msgReady = () => G.mode === 'play' && !dropping();
function openMsg() {
  msgs.open = msgs.queue.shift(); msgs.at = performance.now();
  inp.active = false; inp.keys.clear(); inp.shift = false;
  $('msgText').textContent = msgs.open; show('msg', true);
  $('msgOk').focus({ preventScroll: true });
  if (AC && !paused) AC.suspend().catch(() => {});   // the rumble and the engine stop with everything else
}
function dismissMsg(force) {
  if (!msgs.open || (!force && performance.now() - msgs.at < MSG_GUARD)) return false;
  msgs.open = null; show('msg', false);
  inp.active = false; inp.keys.clear();   // the press that closed the card is not a step, a throw or a boost
  lastT = performance.now();
  if (msgs.queue.length && msgReady()) openMsg();
  else if (AC && !paused) AC.resume().catch(() => {});
  return true;
}
// called every frame: opens the next card when the game can be stopped, drops stale ones when a run ends
function pumpMsgs() {
  if (msgs.open) return;
  if (G.mode === 'over' || G.mode === 'won' || G.mode === 'title' || G.mode === 'ending') { msgs.queue.length = 0; return; }
  if (msgs.queue.length && msgReady()) openMsg();
}
$('msgOk').addEventListener('click', () => dismissMsg());
const clock = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');

$('party').innerHTML = ROLES.map(r => `<i id="slot-${r.id}" style="--c:${r.color}" title="${r.name}">${r.letter}${r.id === 'medic' || r.id === 'mech' ? `<u><b id="charge-${r.id}"></b></u>` : ''}</i>`).join('');
// how full the medic's speed burst and the mechanic's noisemaker are, 0 to 1 (1 = ready)
const charge = id => id === 'medic' ? 1 - clamp(G.medicCd / MEDIC_EVERY, 0, 1) : 1 - clamp(G.mechCd / MECH_EVERY, 0, 1);
function hud() {
  $('hpBar').style.width = clamp(G.hp / HP_MAX * 100, 0, 100) + '%';
  $('hp').classList.toggle('low', G.hp <= GRAB_HURT);
  $('warmBar').style.width = clamp(G.warm, 0, 100) + '%';
  $('warm').classList.toggle('low', G.warm < 35);
  for (const r of ROLES) $('slot-' + r.id).classList.toggle('on', has(r.id));
  for (const id of ['medic', 'mech']) {
    const k = charge(id);
    $('charge-' + id).style.width = k * 100 + '%';
    $('slot-' + id).classList.toggle('ready', has(id) && k >= 1);
  }
  const all = G.party.length === ROLES.length;
  const fx = G.fix;
  $('fixbar').classList.toggle('on', G.mode === 'play' && fx.started);
  $('fixbar').classList.toggle('going', fx.on);
  $('fixbar').classList.toggle('stopped', fx.paused && !fx.ready);
  $('fixbar').classList.toggle('ready', fx.ready);
  $('fixFill').style.width = clamp(fx.done / FIX_TIME * 100, 0, 100) + '%';
  $('fixTxt').textContent = fx.ready ? 'Fixed: get back to it' : fx.paused ? `${Math.floor(fx.done)} of ${FIX_TIME}s · paused` : `${Math.floor(fx.done)} of ${FIX_TIME}s`;
  const play = G.mode === 'play';
  $('throw').hidden = !play; $('boost').hidden = !play;
  $('throw').classList.toggle('none', G.lures + G.sticks < 1); $('boost').classList.toggle('none', G.boosts < 1 && G.boost <= 0);
  // a stick is thrown before a noisemaker: the button shows the stick, with the noisemakers you still have in the corner
  $('throw').classList.toggle('stick', G.sticks > 0);
  $('throwLbl').textContent = G.sticks > 0 ? 'Stick' : 'Throw';
  $('lureBadge').textContent = G.lures; $('lureBadge').hidden = G.sticks < 1;
  $('boost').classList.toggle('going', G.boost > 0);
  $('lures').textContent = G.sticks > 0 ? G.sticks : G.lures; $('boosts').textContent = G.boosts;
  // freezing: big blue words and the sides of the screen pulsing
  const cold = play && G.started && G.warm <= FREEZE_AT;
  $('freeze').classList.toggle('on', cold); $('chill').classList.toggle('on', cold);
  if (cold) $('freezeTxt').textContent = "Move, or you'll freeze to death";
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

// It got hold of someone in the train. Everyone shares one health bar: a grab costs GRAB_HURT,
// whoever it was is tossed clear, the leviathans are dazed for a moment and nobody can be
// grabbed again for SAFE_TIME. At zero health the run ends.
function grab(b, who) {
  G.grabs++; G.grabbed = who === G.player ? 'you' : who.role.id;
  G.hp -= GRAB_HURT;
  if (G.hp <= 0) { G.hp = 0; b.fed = true; die('caught', b); hud(); return; }
  G.safe = SAFE_TIME;
  for (const o of G.beasts) {
    const d = Math.hypot(o.x - who.x, o.y - who.y) || 1;
    if (d < 90) { o.x += (o.x - who.x) / d * 45; o.y += (o.y - who.y) / d * 45; o.hist = []; }
    o.state = 'listen'; o.st = -TUNE.grabDaze;
    o.sp = 0; o.close = false;
  }
  G.shake = 12; puff(who.x, who.y, 30, 170, 0.8); crack(who.x, who.y, 14, 150);
  G.pops.push({ x: who.x, y: who.y - 18, t: G.t, text: '-' + GRAB_HURT + ' HEALTH' });
  sfx.grab(); buzz('heavy'); hud();
}

// It went right past you and missed: a beat of slow motion and some warmth back.
function closeCall() {
  const p = G.player;
  G.closeCalls++; G.warm = Math.min(100, G.warm + NEAR_WARM); G.slow = 0.4; G.shake = Math.max(G.shake, 6);
  G.pops.push({ x: p.x, y: p.y - 18, t: G.t, text: 'CLOSE!' });
  sfx.close(); buzz('medium');
}

// The helicopter is fixed. Everyone runs for it and climbs in, the rotor winds up, it lifts off,
// and a leviathan bursts out of the snow, snaps at it and just misses. Nothing can hurt you now.
function startEnding() {
  G.mode = 'ending'; G.fix.on = false; G.fix.paused = false; G.lure = null; G.shot = null; G.slow = 0; inp.active = false; inp.keys.clear();
  G.end = { t: 0, spin: 0, rot: 0, z: 0, dx: 0, eng: false, bit: false, snap: false };
  for (const b of G.beasts) { b.state = 'listen'; b.st = 0; b.hunting = false; b.camp = false; }
  toast('Everybody in!'); sfx.join(); hud();
}
function updateEnding(dt) {
  const e = G.end, pd = G.pad, p = G.player, door = { x: pd.x - 6, y: pd.y - 10 };
  e.t += dt;
  // everyone runs for the door, one after another, and is gone once they reach it
  [p, ...G.party].forEach((f, i) => {
    if (f.gone || e.t < i * 0.16) { f.moving = false; return; }
    const dx = door.x - f.x, dy = door.y - f.y, d = Math.hypot(dx, dy), step = 150 * dt;
    if (d <= step + 5) { f.gone = true; f.moving = false; if (AC) sfx.door(); return; }
    f.x += dx / d * step; f.y += dy / d * step; f.fx = Math.sign(dx) || 1; f.moving = true;
  });
  if (p.moving) p.walk += dt * 14;
  if (e.t > 1 && !e.eng) { e.eng = true; startEngine(); }
  e.spin = clamp((e.t - 1) / 1.6, 0, 1); e.rot += dt * (1 + e.spin * 46);
  const u = Math.max(0, e.t - 2.6);
  e.z = 60 * u * u; e.dx = 26 * u * u;
  if (e.t > 3.2 && !e.bit && G.beasts.length) {
    // the nearest leviathan comes up from under the pad's edge and goes for it
    e.bit = true;
    const b = [...G.beasts].sort((a, c) => dist(a, pd) - dist(c, pd))[0];
    b.x = pd.x - 108; b.y = pd.y + 58; b.hist = []; b.trail = [];
    b.a = Math.atan2(pd.y - 18 - b.y, pd.x - b.x);
    b.state = 'lunge'; b.st = LUNGE_WIND * 0.35; b.leapt = false; b.high = 1.9; b.fed = false; b.rise = 1; b.spine = 1;
    sfx.growl(); crack(b.x, b.y, 12, 150);
  }
  if (e.t > 3.68 && !e.snap) {
    e.snap = true; sfx.snap(); G.shake = 9; buzz('heavy');
    G.pops.push({ x: pd.x + e.dx, y: pd.y - 60, t: G.t, text: 'MISSED!', long: true });
  }
  if (e.t > 6.3) finish(true);
}

function finish(won) {
  stopEngine();
  G.mode = won ? 'won' : 'over'; G.overT = 0;
  for (const b of G.beasts) { b.fed = false; b.state = 'wander'; b.close = false; }
  const n = G.party.length;
  if (won) {
    const best = store.get('bestTime', 0);
    if (!best || G.time < best) store.set('bestTime', Math.round(G.time));
    $('overTitle').textContent = 'You got out';
    $('overStats').textContent = `Everyone is on the helicopter. Time: ${clock(G.time)}` + (best ? `  ·  Best: ${clock(Math.min(best, G.time))}` : '');
    sfx.win();
  } else {
    $('overTitle').textContent = G.cause === 'caught' ? 'It got you' : 'You froze';
    $('overStats').textContent = `You found ${n} of ${ROLES.length}  ·  Time: ${clock(G.time)}`;
  }
  show('over', true); hud();
}

function update(dt) {
  if (G.slow > 0) { G.slow -= dt; dt *= 0.4; }
  G.t += dt;
  const p = G.player;
  const playing = G.mode === 'play';
  if (playing && G.started) G.time += dt;

  // the parachute drop at the start of a run
  if (playing && G.drop) {
    const dr = G.drop;
    if (!dr.landed) { dr.t += dt; if (dr.t >= DROP_TIME) land(); }
    else { dr.since += dt; if (dr.since > 1) G.drop = null; }
  }
  if (playing) G.boost = Math.max(0, G.boost - dt);

  // you
  const dir = playing && !dropping() ? moveDir() : null;
  p.moving = false;
  let moved = false, pace = 0;
  if (dir) {
    G.started = true;
    p.fx = dir[0]; p.fy = dir[1];
    pace = clamp(dir[2], 0.15, PACE.walk);   // as fast as you asked for, up to a normal walk
    const sp = walkSpeed(pace);
    const nx = clamp(p.x + dir[0] * sp * dt, 30, MAP_W - 30), ny = clamp(p.y + dir[1] * sp * dt, 60, MAP_H - 30);
    const ox = p.x, oy = p.y;
    if (canStep(ox, oy, nx, ny)) { p.x = nx; p.y = ny; }
    else if (canStep(ox, oy, nx, oy)) p.x = nx;      // slide along the wall
    else if (canStep(ox, oy, ox, ny)) p.y = ny;
    moved = p.x !== ox || p.y !== oy;
    p.moving = true;   // pushing against a wall still counts as walking: it keeps you warm and makes noise
  }
  // digging: stand on a bump and keep still
  G.digging = false;
  if (playing && !dropping() && !dir && G.started) {
    const bmp = G.bumps.find(q => !q.dug && Math.hypot(q.x - p.x, q.y - p.y) < DIG_R);
    if (bmp) {
      if (!G.dig || G.dig.b !== bmp) G.dig = { b: bmp, t: 0, tick: 0 };
      const dg = G.dig;
      dg.t += dt; dg.tick -= dt; G.digging = true;
      if (dg.tick <= 0) {
        dg.tick = 0.17; sfx.scrape();
        for (let i = 0; i < 3; i++) { const a = rand(-2.6, -0.5); G.parts.push({ x: bmp.x + rand(-5, 5), y: bmp.y, vx: Math.cos(a) * rand(30, 70), vy: rand(-12, 12), life: 0.4, max: 0.4, r: rand(1.2, 2.6), z: rand(4, 14) }); }
      }
      if (dg.t >= DIG_TIME) digUp(bmp);
    } else G.dig = null;
  } else G.dig = null;
  if (playing && !G.digHint && G.started && G.bumps.some(q => !q.dug && Math.hypot(q.x - p.x, q.y - p.y) < 60)) {
    G.digHint = true; note('A bump in the snow. Stand on it and keep still to dig it up');
  }
  // a squirrel you dug up: it scampers off chattering, then it's gone down a hole
  if (G.sq) {
    const s = G.sq;
    s.t += dt; s.left -= dt; s.tick -= dt;
    s.a += Math.sin(s.t * 7) * 2.2 * dt;
    let nx = s.x + Math.cos(s.a) * SQ_SPEED * dt, ny = s.y + Math.sin(s.a) * SQ_SPEED * dt;
    if (nx < 40 || nx > MAP_W - 40 || ny < 80 || ny > MAP_H - 40 || hutAt(nx, ny)) { s.a += 2.2; nx = s.x; ny = s.y; }
    s.x = nx; s.y = ny;
    if (s.tick <= 0) { s.tick = rand(0.14, 0.26); if (Math.hypot(s.x - p.x, s.y - p.y) < 700) sfx.squeak(); }
    if (s.left <= 0 || !playing) {
      G.holes.push({ x: s.x, y: s.y }); puff(s.x, s.y, 8, 60, 0.4);
      if (G.lure && G.lure.sq === s) G.lure = null;
      G.sq = null;
    }
  }
  const was = G.inside;
  G.inside = hutAt(p.x, p.y);
  if (G.inside !== was && playing) sfx.door();
  G.pace = pace;
  // how loud you are: nothing at the quiet pace or indoors, everything while a speed boost is on
  G.loud = p.moving && !G.inside ? (G.boost > 0 ? 1 : loudness(pace)) : 0;
  if (p.moving) {
    const quick = G.boost > 0 ? BOOST_SPEED : 1;
    p.walk += dt * 11 * Math.max(0.5, pace) * quick;
    p.printT -= dt; p.stepT -= dt;
    if (p.printT <= 0 && !G.inside && moved) {
      p.printT = 0.15; p.foot = -p.foot;
      G.prints.push({ x: p.x - p.fy * 3.6 * p.foot, y: p.y + p.fx * 3.6 * p.foot, a: Math.atan2(p.fy, p.fx), t: G.t });
    }
    if (p.stepT <= 0) { p.stepT = 0.27 / Math.max(0.5, pace) / quick; if (!G.inside && moved) sfx.step(0.02 + 0.13 * G.loud); }
    const last = G.path[G.path.length - 1];
    if (Math.hypot(p.x - last.x, p.y - last.y) >= 2) { G.path.push({ x: p.x, y: p.y }); if (G.path.length > 400) G.path.shift(); }
  }
  // the train: each person walks to their place along the path you took
  let place = 0;
  if (G.mode !== 'ending') G.party.forEach(f => {
    // (once the repair has started the mechanic leaves the train and stays at the helicopter)
    const want = f.atHeli ? heliSpot() : pathBack(++place * FOLLOW_GAP);
    const dx = want.x - f.x, dy = want.y - f.y, d = Math.hypot(dx, dy);
    const step = Math.min(d, 150 * dt);
    f.moving = d > 1.5;
    if (d > 0.01) { f.x += dx / d * step; f.y += dy / d * step; if (Math.abs(dx) > 0.3) f.fx = Math.sign(dx); }
  });
  if (G.mode === 'ending') updateEnding(dt);
  aimCamera(Math.min(1, dt * 7));

  if (playing && G.started) {
    // warmth follows your pace (see PACE): still is coldest, a walk is warm, a boosted dash warmest
    // Inside a building the same rules hold (creeping keeps you level, walking warms you), and
    // whatever you'd lose by standing still, or by barely moving, is halved.
    let rate = !p.moving ? -WARM_LOSS : G.boost > 0 && pace > PACE.quiet ? WARM_MAX_GAIN : warmRate(pace);
    if (G.inside && rate < 0) rate *= INSIDE_LOSS;
    G.warm = clamp(G.warm + rate * dt, 0, 100);
    // freezing: a shiver every second or so while the warning is up
    if (G.warm <= FREEZE_AT) { G.coldT -= dt; if (G.coldT <= 0) { G.coldT = 1.1; sfx.shiver(); } } else G.coldT = 0;
    G.safe = Math.max(0, G.safe - dt);
    if (G.warm <= 0) die('froze');
  }

  // buildings: who's in there, what's in the chest
  for (const h of G.huts) h.see += ((h === G.inside ? 1 : 0) - h.see) * Math.min(1, dt * 8);
  if (playing && G.inside) {
    const h = G.inside;
    if (h.role && !h.found) join(h);
    if (h.chest && !h.open && Math.hypot(h.x - 24 - p.x, h.y - 14 - p.y) < 26) openChest(h);
  }
  // the helipad: with everyone there, the mechanic goes to the helicopter and gets on with it
  const all = G.party.length === ROLES.length, fx = G.fix;
  G.atPad = playing && dist(p, G.pad) < PAD_R;
  if (G.atPad && !all && G.t > G.padNote) {
    const missing = ROLES.filter(r => !has(r.id)).map(r => r.the);
    // a card the first time (and whenever the list has changed); after that just a passing line
    const text = 'Still missing: ' + missing.join(', ');
    if (G.missTold !== text) { G.missTold = text; note(text); } else toast(text);
    G.padNote = G.t + 6;
  }
  if (playing && G.atPad && all && !fx.started) {
    fx.started = true; mechanic().atHeli = true;
    note('The mechanic is fixing the helicopter. Keep them away from it!'); sfx.wrench(); buzz('medium');
    // boosts are how you pull them off the pad and live: say so, once, to someone who turned up with none
    // (the "repair paused" message waits its turn, so this one can be read)
    if (G.boosts < 1) { setTimeout(() => { if (G.mode === 'play' && G.boosts < 1) note('No speed boosts! Supply buildings and bumps have them'); }, 3600); }
  }
  if (playing && fx.started && !fx.ready) {
    // he works whenever he's at the helicopter and no leviathan is inside the ring
    const m = mechanic(), inPlace = dist(m, heliSpot()) < 6;
    const was = fx.paused;
    fx.paused = G.beasts.some(b => !b.fed && dist(b, G.pad) < PAD_GUARD);
    if (fx.paused && !was) {
      fx.pauses++; sfx.door();
      // a card the first time it happens in a run; after that the red bar and ring say it without stopping the fight
      if (!fx.pauseTold) { fx.pauseTold = true; note("Repair paused: it's too close. Draw it away"); }
    }
    fx.on = inPlace && !fx.paused;
    if (fx.on) {
      fx.done += dt; fx.tick -= dt;
      if (fx.tick <= 0) {
        fx.tick = rand(0.22, 0.4);
        // (it's quieter from far away, so you can tell it's still going without it drowning everything)
        const dPad = dist(p, G.pad); if (dPad < 900) sfx.clank(clamp(1 - dPad / 900, 0.12, 1));
        const s = heliSpot();
        G.rings.push({ x: G.pad.x, y: G.pad.y - 18, t: G.t });
        for (let i = 0; i < 3; i++) G.zaps.push({ x0: s.x - 14 + rand(-8, 8), y0: s.y - 8, x1: s.x - 14 + rand(-22, 22), y1: s.y - 8 + rand(-10, 10), t: G.t, small: true, up: rand(14, 30) });
      }
      if (fx.done >= FIX_TIME) {
        fx.done = FIX_TIME; fx.on = false; fx.paused = false; fx.ready = true;
        for (const b of G.beasts) b.camp = false;
        note('Helicopter fixed! Get back to it'); sfx.join(); buzz('medium');
      }
    }
  }
  if (playing && fx.ready && G.atPad) { startEnding(); return; }

  // a thrown noisemaker flies, lands and rattles
  if (G.shot) {
    G.shot.t += dt / 0.45;
    if (G.shot.t >= 1) {
      G.lure = G.shot.stick ? { x: G.shot.x1, y: G.shot.y1, left: STICK_TIME, tick: 0, stick: true, r: STICK_HEAR } : { x: G.shot.x1, y: G.shot.y1, left: LURE_TIME, tick: 0 };
      puff(G.lure.x, G.lure.y, 8, 60, 0.4); G.shot = null;
    }
  }
  if (G.lure) {
    G.lure.left -= dt; G.lure.tick -= dt;
    if (G.lure.sq) { G.lure.x = G.lure.sq.x; G.lure.y = G.lure.sq.y; }   // the squirrel is the noise, and it's moving
    if (G.lure.tick <= 0) { G.lure.tick = G.lure.sq ? 0.3 : 0.16; if (G.lure.stick) sfx.clack(); else if (!G.lure.sq) sfx.rattle(); G.rings.push({ x: G.lure.x, y: G.lure.y, t: G.t }); }
    if (G.lure.left <= 0 || !playing) G.lure = null;
  }

  // the leviathans
  const hearR = hearRange(G.loud), lureR = 500 + HEAR_PER * G.party.length;
  let near = 9999, nearHunting = false;
  for (const [id, key, text] of [['medic', 'medicCd', 'BURST READY'], ['mech', 'mechCd', 'NOISEMAKER READY']]) {
    const before = G[key]; G[key] = Math.max(0, before - dt);
    if (before > 0 && G[key] <= 0 && has(id) && playing) {   // just finished recharging
      const f = G.party.find(q => q.role.id === id);
      G.pops.push({ x: f.x, y: f.y - 22, t: G.t, text, gold: true }); sfx.ready();
    }
  }
  for (const b of G.beasts) {
    const dp = Math.hypot(p.x - b.x, p.y - b.y);
    // it hears you on the snow within hearR, which grows with how fast you're going. At the quiet
    // pace or slower it hears nothing at all; nor inside a building, nor over a noisemaker.
    b.rest = Math.max(0, (b.rest || 0) - dt);
    // (digging scrapes: one that's close hears that too)
    const hearsYou = playing && !dropping() && !G.lure && G.safe <= 0 && b.rest <= 0 && ((G.loud > 0 && (dp < hearR || (b.state === 'hunt' && dp < hearR * 1.6))) || (G.digging && !G.inside && dp < DIG_HEAR));
    // The last fight. Fixing the helicopter is loud: it hears that from a long way off. If it can
    // hear you as well, it goes for you only if you're the nearer, louder noise (see PULL). Once it
    // has gone for the pad it stays on it (b.camp), fixing or not, until you pull it off.
    const fight = playing && G.fix.started && !G.fix.ready, dpad = dist(b, G.pad);
    const hearsFix = fight && G.fix.on && !G.lure && b.rest <= 0 && dpad < FIX_HEAR;
    const forPad = hearsFix && !(hearsYou && dp < dpad * (PULL.base + PULL.loud * G.loud));
    b.hunting = hearsYou && !forPad;
    // it won't chase you round the pad for ever: after a while it breaks off and goes back for the fixing
    b.chaseT = fight && b.hunting && G.fix.on ? (b.chaseT || 0) + dt : fight && b.hunting ? b.chaseT || 0 : 0;
    if (b.chaseT > FIGHT.chase && b.state === 'hunt') { b.chaseT = 0; b.rest = FIGHT.rest; b.hunting = false; b.camp = true; b.state = 'pad'; }
    if (forPad) b.camp = true;
    if (b.hunting || !fight) b.camp = false;
    const hs = huntSpeed() * (b.second ? SECOND_SPEED : 1), ht = huntTurn();
    let want, grip = 3.2;
    b.lungeCd -= dt; b.closeCd -= dt;
    if (b.fed) { want = 0; grip = 9; }
    else if (b.state === 'lunge') {
      // rears up for a beat, then bursts out of the snow in a straight line and lands dazed
      b.st += dt;
      if (b.st < LUNGE_WIND) {
        want = 0; grip = 12;
        if (G.mode !== 'ending') b.a += clamp(angDiff(b.a, Math.atan2(p.y - b.y, p.x - b.x)), -ht * 0.5 * dt, ht * 0.5 * dt);
      } else if (b.st < LUNGE_WIND + LUNGE_TIME) {
        if (!b.leapt) { b.leapt = true; sfx.lunge(); crack(b.x, b.y, 12, 160); G.shake = Math.max(G.shake, 5); }
        b.sp = want = LUNGE_SPEED;
      } else {
        b.state = 'listen'; b.st = 0; b.sp = 30; want = 0; grip = 9; b.lungeCd = LUNGE_EVERY; b.high = 0;
        crack(b.x, b.y, 10, 120); puff(b.x, b.y, 12, 110, 0.6);
      }
    }
    else if (G.lure && Math.hypot(G.lure.x - b.x, G.lure.y - b.y) < (G.lure.r || lureR)) {
      // the rattle drowns you out: it goes for the noise and sits on it
      const d = Math.hypot(G.lure.x - b.x, G.lure.y - b.y);
      b.a += clamp(angDiff(b.a, Math.atan2(G.lure.y - b.y, G.lure.x - b.x)), -ht * 1.3 * dt, ht * 1.3 * dt);
      want = d < 16 ? 0 : hs; if (d < 16) grip = 9;
      b.state = 'listen'; b.st = 0; b.dazed = true; b.camp = false;   // when the noise stops it listens, then wanders
    }
    else if (b.camp) {
      // it's going for the helipad, or sitting on it: the work has stopped and it prowls the pad,
      // waiting for the noise to start again
      b.state = 'pad';
      if (dpad > PAD_GUARD * 0.75) {
        b.a += clamp(angDiff(b.a, Math.atan2(G.pad.y - b.y, G.pad.x - b.x)), -ht * dt, ht * dt);
        want = FIGHT.speed; b.wp = null;
      } else {
        b.wt -= dt;
        if (!b.wp || b.wt <= 0 || Math.hypot(b.wp.x - b.x, b.wp.y - b.y) < 18) {
          const a = rand(0, 6.283), r = rand(20, PAD_GUARD * 0.7);
          b.wp = { x: G.pad.x + Math.cos(a) * r, y: G.pad.y + Math.sin(a) * r }; b.wt = rand(2.5, 5);
        }
        b.a += clamp(angDiff(b.a, Math.atan2(b.wp.y - b.y, b.wp.x - b.x)), -1.9 * dt, 1.9 * dt);
        want = LURK.speed;
      }
    }
    else if (b.hunting) {
      // it can hear you: it knows exactly where you are
      // (after a beat to work out where the sound came from)
      if (b.state !== 'hunt') { b.state = 'hunt'; b.react = reactTime(); }
      b.react -= dt;
      b.a += clamp(angDiff(b.a, Math.atan2(p.y - b.y, p.x - b.x)), -ht * dt, ht * dt);
      want = b.react > 0 ? b.sp : hs; grip = TUNE.grip;
      if (G.party.length >= LUNGE_FROM && b.react <= 0 && b.lungeCd <= 0 && dp > 50 && dp < 100 &&
          Math.abs(angDiff(b.a, Math.atan2(p.y - b.y, p.x - b.x))) < 0.35) {
        b.state = 'lunge'; b.st = 0; b.leapt = false; sfx.growl();
      }
    } else {
      if (b.state === 'pad') { b.state = 'wander'; b.wp = null; b.wt = 0; }
      if (b.state === 'hunt') {
        // you went quiet: it charges at where it thinks you are. The farther off it was
        // when you stopped, the worse its guess, always off to one side of you.
        const d = dp || 1;
        const miss = clamp((d - TUNE.deaf) * hearing(), 0, 75) * (Math.random() < 0.5 ? 1 : -1);
        b.tx = clamp(p.x - (p.y - b.y) / d * miss, 10, MAP_W - 10);
        b.ty = clamp(p.y + (p.x - b.x) / d * miss, 10, MAP_H - 10);
        b.state = 'charge'; b.st = 0;
        G.rings.push({ x: b.tx, y: b.ty, t: G.t });
      }
      b.st += dt;
      if (b.state === 'charge') {
        const d = Math.hypot(b.tx - b.x, b.ty - b.y);
        const off = angDiff(b.a, Math.atan2(b.ty - b.y, b.tx - b.x));
        b.a += clamp(off, -ht * dt, ht * dt);
        want = Math.abs(off) > 0.9 && d < 90 ? hs * 0.45 : hs;
        if (d < 12 || b.st > 6) { b.state = 'listen'; b.st = 0; }
      } else if (b.state === 'listen') {
        // stops dead and listens
        want = 0; grip = 9;
        if (b.st > listenTime()) { b.state = 'wander'; b.st = 0; b.wt = 0; b.wp = null; b.rest = (fight ? FIGHT.rest : restTime()) * (b.dazed ? TUNE.dazed : 1); b.dazed = false; }   // it gives up, but it doesn't leave
      } else {
        // Lurking. It has lost you, but it doesn't leave: it prowls the snow in a ring around you,
        // on the screen or just off it, going from one spot to the next, and now and then cutting
        // in close. Right after giving up it is deaf for a couple of seconds: that's your window.
        b.wt -= dt;
        const m = 46, ring = b.second ? 1.2 : 1;
        if (!G.started || G.time < DRIFT_AFTER) {
          // the first seconds of a run: it hasn't come looking yet
          if (b.wt <= 0) { b.wd = rand(-0.9, 0.9); b.wt = rand(0.7, 1.8); }
          if (b.x < m || b.x > MAP_W - m || b.y < m || b.y > MAP_H - m) b.a += clamp(angDiff(b.a, Math.atan2(MAP_H / 2 - b.y, MAP_W / 2 - b.x)), -2.4 * dt, 2.4 * dt);
          else b.a += b.wd * dt;
          want = TUNE.wander;
        } else if (dp > LURK.comeBack * ring) {
          // too far off: it comes straight back, fast (faster than you walk) when it's a long way away
          b.a += clamp(angDiff(b.a, Math.atan2(p.y - b.y, p.x - b.x)), -1.4 * dt, 1.4 * dt);
          want = dp > 1100 ? 175 : 125; b.wp = null;
        } else {
          if (!b.wp || b.wt <= 0 || Math.hypot(b.wp.x - b.x, b.wp.y - b.y) < 22 || Math.hypot(b.wp.x - p.x, b.wp.y - p.y) > LURK.far * ring + 140) {
            const a = rand(0, 6.283);
            const r = b.rest <= 0 && Math.random() < LURK.close ? rand(60, 130) : rand(LURK.near, LURK.far) * ring;
            b.wp = { x: clamp(p.x + Math.cos(a) * r, m, MAP_W - m), y: clamp(p.y + Math.sin(a) * r, m, MAP_H - m) };
            b.wt = rand(4, 7);
          }
          b.a += clamp(angDiff(b.a, Math.atan2(b.wp.y - b.y, b.wp.x - b.x)), -1.7 * dt, 1.7 * dt);
          want = b.rest > 0 ? LURK.speed * 1.6 : LURK.speed;
        }
      }
    }
    b.sp += (want - b.sp) * Math.min(1, dt * grip);
    b.x += Math.cos(b.a) * b.sp * dt; b.y += Math.sin(b.a) * b.sp * dt;
    b.wob += dt * (b.state === 'wander' ? 5 : 13);
    // how far it has pushed up through the snow, how much of its back shows, and its ear fins
    const up = { wander: [0.45, 0], pad: [0.9, 0.45], hunt: [0.9, 0.45], charge: [1, 1], listen: [1, 0], lunge: [1.25, 1] }[b.state];
    b.rise += (up[0] - b.rise) * Math.min(1, dt * 5);
    b.spine += (up[1] - b.spine) * Math.min(1, dt * 6);
    b.ear += ((b.state === 'listen' ? 1 : 0) - b.ear) * Math.min(1, dt * 6);
    const lh = b.hist[b.hist.length - 1];
    if (!lh || Math.hypot(b.x - lh.x, b.y - lh.y) > 2.5) { b.hist.push({ x: b.x, y: b.y }); if (b.hist.length > 44) b.hist.shift(); }

    const last = b.trail[b.trail.length - 1];
    if (!last || Math.hypot(b.x - last.x, b.y - last.y) > 6) b.trail.push({ x: b.x, y: b.y, t: G.t, j: rand(-2.5, 2.5), h: b.a, c: rand(-1, 1), cs: rand(2, 4.5), cr: rand(0, 3) });
    while (b.trail.length && G.t - b.trail[0].t > TRAIL_LIFE) b.trail.shift();

    if (b.sp > 70 && dp < 900 && Math.random() < dt * (b.sp > 110 ? 22 : 11)) {
      const side = Math.random() < 0.5 ? 1 : -1, a = b.a + side * rand(1.2, 2.2);
      slab(b.x + Math.cos(a) * 13, b.y + Math.sin(a) * 13, a, rand(25, 75));
      if (b.sp > 110) G.parts.push({ x: b.x + Math.cos(a) * 12, y: b.y + Math.sin(a) * 12, vx: Math.cos(a) * 60, vy: Math.sin(a) * 60, life: 0.45, max: 0.45, r: rand(1.2, 3) });
    }

    if (dp < near) { near = dp; nearHunting = b.state === 'hunt' || b.state === 'charge' || b.state === 'lunge'; }
    if (!playing) continue;

    // the medic gives everyone a burst of speed when one that's chasing you closes in
    if (has('medic') && G.medicCd <= 0 && !G.inside && dp < MEDIC_RANGE && (b.state === 'hunt' || (b.state === 'lunge' && b.st < LUNGE_WIND))) medicBurst();
    // the mechanic throws a noisemaker of his own when one closes in (not while he's busy with the helicopter)
    if (has('mech') && G.mechCd <= 0 && !G.fix.started && !G.inside && !G.lure && !G.shot && dp < MECH_RANGE && (b.state === 'hunt' || b.state === 'charge')) mechThrow(b);
    // grabs: only you. The people following you are never grabbed: you can't steer them out of the
    // way, so they would be hits you couldn't avoid. And only when it's after something (hunting,
    // charging, lunging): one that's wandering or listening can pass right under you.
    if (G.safe <= 0 && !b.fed && (b.state === 'hunt' || b.state === 'charge' || b.state === 'lunge')) {
      const who = !G.inside && dp < CATCH_R ? p : null;
      if (who) { grab(b, who); continue; }
    }
    if (dp < NEAR_R && b.sp > 60 && b.closeCd <= 0 && !G.inside) b.close = true;
    else if (b.close && dp > NEAR_R + 12) { b.close = false; b.closeCd = 1.5; closeCall(); }
  }

  if (rumbleGain) {
    const prox = clamp(1 - near / 300, 0, 1);
    const vol = G.mode !== 'play' && G.mode !== 'dying' ? prox * 0.05 : Math.pow(prox, 1.4) * (nearHunting ? 0.42 : 0.2) * (G.inside ? 0.5 : 1);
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
    if (G.dieT > 1.15) finish(false);
  } else if (G.mode === 'over' || G.mode === 'won') G.overT += dt;

  // bits
  for (const q of G.parts) { q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 1 - 3 * dt; q.vy *= 1 - 3 * dt; q.life -= dt; }
  G.parts = G.parts.filter(q => q.life > 0);
  for (const q of G.slabs) { q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 1 - 4 * dt; q.vy *= 1 - 4 * dt; q.rot += q.vr * dt; q.vr *= 1 - 3 * dt; q.life -= dt; }
  G.slabs = G.slabs.filter(q => q.life > 0);
  G.pops = G.pops.filter(q => G.t - q.t < (q.long ? 1.8 : 0.9));
  G.rings = G.rings.filter(r => G.t - r.t < 0.9);
  G.zaps = G.zaps.filter(z => G.t - z.t < (z.small ? 0.16 : 0.4));
  G.finds = G.finds.filter(q => G.t - q.t < 1.1);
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
  ctx.strokeStyle = 'rgba(84,112,150,.45)'; ctx.lineWidth = 1.2;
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
    s.z = out ? Math.sin(clamp(u * 1.7 - s.i * 0.13, 0, 1) * Math.PI) * 44 * (b.high || 1) : 0;    // how high it is off the snow
  }
  return { parts, out, rearing, rise };
}

// Drawn flat on the snow under the monster. Under the snow it casts no shadow: there's just the
// one long heave of snow its caps sit on, so the body reads as a single ridge and not a string
// of beads. Only while it's in the air on a lunge does it get a small soft shadow, to sell the jump.
function beastShadows(b, shape) {
  if (shape.out) {
    for (const s of shape.parts) {
      if (s.z < 2) continue;
      const r = s.R * 0.85, x = s.x + 3 + s.z * 0.2, y = s.y + 6 + s.z * 0.15;
      const g = ctx.createRadialGradient(x, y, r * 0.2, x, y, r);
      g.addColorStop(0, `rgba(70,98,140,${0.32 * Math.min(1, s.z / 20)})`); g.addColorStop(1, 'rgba(78,108,150,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
    }
    return;
  }
  const lift = Math.min(1, shape.rise), ps = shape.parts;
  ctx.lineCap = 'round'; ctx.strokeStyle = `rgba(244,248,251,${0.9 * lift})`;
  for (let i = 1; i < ps.length; i++) {
    const a = ps[i - 1], c = ps[i];
    ctx.lineWidth = (a.R + c.R) * 0.92;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(c.x, c.y); ctx.stroke();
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

// the noisemaker: a small teal can, `up` above the snow
// A stick, lying or flying.
function drawStick(x, y, up, spin) {
  const cy = Y(y) - 3 - up, c = Math.cos(spin) * 9, s = Math.sin(spin) * 9 * (up > 2 ? 1 : K);
  ctx.strokeStyle = '#6b4a2c'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x - c, cy - s); ctx.lineTo(x + c, cy + s); ctx.stroke();
  ctx.strokeStyle = '#8d6841'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(x - c * 0.6, cy - s * 0.6 - 1); ctx.lineTo(x + c * 0.5, cy + s * 0.5 - 1); ctx.stroke();
}

// A bump: a small half-round mound of snow, still and smooth (the leviathan's back is long, low
// and broken). It shakes and sinks as you dig it out.
function drawBump(b) {
  const dg = G.dig && G.dig.b === b ? G.dig.t / DIG_TIME : 0;
  const R = 11.5 * (1 - dg * 0.45), x = b.x + (dg > 0 ? rand(-0.8, 0.8) : 0), gy = Y(b.y);
  ctx.beginPath();
  ctx.arc(x, gy, R, Math.PI, Math.PI * 2);                   // the half circle
  ctx.ellipse(x, gy, R, R * 0.3, 0, 0, Math.PI);             // its flat base, seen from a little above
  ctx.closePath();
  const g = ctx.createLinearGradient(x - R * 0.8, gy - R, x + R * 0.8, gy + R * 0.3);
  g.addColorStop(0, '#ffffff'); g.addColorStop(0.45, '#edf2f7'); g.addColorStop(1, '#93a9c4');
  ctx.fillStyle = g; ctx.fill();
  ctx.strokeStyle = 'rgba(70,98,138,.7)'; ctx.lineWidth = 1.3;
  ctx.beginPath(); ctx.ellipse(x, gy, R, R * 0.3, 0, 0.2, Math.PI - 0.5); ctx.stroke();
}

// The squirrel, bounding along.
function drawSquirrel(s) {
  const hop = Math.abs(Math.sin(s.t * 16)) * 7, x = s.x, y = Y(s.y) - 4 - hop, d = Math.cos(s.a) >= 0 ? 1 : -1;
  ctx.fillStyle = '#8a4f24';                                  // tail, up and curled behind it
  ctx.beginPath(); ctx.ellipse(x - d * 6, y - 5, 3.6, 6.5, d * 0.5, 0, 7); ctx.fill();
  ctx.fillStyle = '#a8662f';
  ctx.beginPath(); ctx.ellipse(x, y, 5.5, 3.6, 0, 0, 7); ctx.fill();   // body
  ctx.beginPath(); ctx.arc(x + d * 5, y - 2.5, 2.8, 0, 7); ctx.fill();  // head
  ctx.fillStyle = '#1d2a3a'; ctx.beginPath(); ctx.arc(x + d * 6, y - 3, 0.8, 0, 7); ctx.fill();
}

// What you just dug up, rising out of the hole for a moment.
function drawFind(q) {
  const k = (G.t - q.t) / 1.1, x = q.x, y = Y(q.y) - 8 - Math.sin(Math.min(1, k * 1.6) * Math.PI / 2) * 22;
  ctx.save(); ctx.globalAlpha = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1; ctx.translate(x, y);
  if (q.kind === 'stick') { ctx.restore(); ctx.save(); ctx.globalAlpha = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1; drawStick(x, (y + 3) / K, 0, 0.5 + k * 3); ctx.restore(); return; }
  ctx.fillStyle = '#1d2a3a'; ctx.beginPath(); ctx.arc(0, 0, 10, 0, 7); ctx.fill();
  if (q.kind === 'boost') {
    ctx.fillStyle = '#ffc93c';
    ctx.beginPath(); ctx.moveTo(2, -8); ctx.lineTo(-5, 1.5); ctx.lineTo(-0.5, 1.5); ctx.lineTo(-2, 8); ctx.lineTo(5, -1.5); ctx.lineTo(0.5, -1.5); ctx.closePath(); ctx.fill();
  } else if (q.kind === 'lure') {
    ctx.fillStyle = '#2fc4b4'; ctx.beginPath(); ctx.arc(0, 0, 4.2, 0, 7); ctx.fill();
    ctx.fillStyle = '#7fe3d6'; ctx.beginPath(); ctx.arc(-1.2, -1.2, 1.6, 0, 7); ctx.fill();
  } else if (q.kind === 'kit') {
    ctx.fillStyle = '#f4f8fb'; ctx.fillRect(-6, -5, 12, 10);
    ctx.fillStyle = '#d83a2e'; ctx.fillRect(-1.5, -3.5, 3, 7); ctx.fillRect(-3.5, -1.5, 7, 3);
  } else {
    ctx.fillStyle = '#f4f8fb'; ctx.fillRect(-4.5, -3.5, 8, 8);                      // a mug
    ctx.strokeStyle = '#f4f8fb'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(4.2, 0.5, 2.6, -1.3, 1.3); ctx.stroke();
    ctx.strokeStyle = '#f2a516'; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.moveTo(-2, -5.5); ctx.lineTo(-1, -8); ctx.moveTo(1.5, -5.5); ctx.lineTo(2.5, -8); ctx.stroke();
  }
  ctx.restore();
}

function drawCan(x, y, up) {
  const cy = Y(y) - 5 - up;
  ctx.fillStyle = '#12827a';
  ctx.beginPath(); ctx.arc(x, cy, 6, 0, 7); ctx.fill();
  ctx.fillStyle = '#7fe3d6';
  ctx.beginPath(); ctx.arc(x - 1.5, cy - 1.5, 2.4, 0, 7); ctx.fill();
}

// A jagged spark from one point to another (the mechanic's welding), drawn above the snow.
function drawZap(z) {
  const n = z.small ? 3 : 7, lift = z.up || (z.small ? 10 : 16);
  ctx.strokeStyle = z.small ? '#f2b10c' : '#ffd21f'; ctx.lineWidth = z.small ? 2.2 : 4.5; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(z.x0, Y(z.y0) - lift);
  for (let i = 1; i <= n; i++) {
    const k = i / n, j = i === n ? 0 : (z.small ? 5 : 11);
    ctx.lineTo(z.x0 + (z.x1 - z.x0) * k + rand(-j, j), Y(z.y0 + (z.y1 - z.y0) * k) - lift * (1 - k * 0.5) + rand(-j, j));
  }
  ctx.stroke();
  if (!z.small) { ctx.strokeStyle = '#fffbe0'; ctx.lineWidth = 1.6; ctx.stroke(); }
}

// how much of you is left: 1 normally, shrinking to 0 as the jaws shut
function playerScale() {
  if ((G.mode === 'dying' || G.mode === 'over') && G.cause === 'caught') return G.mode === 'over' ? 0 : 1 - clamp((G.dieT - 0.2) / 0.08, 0, 1);
  return 1;
}

// A small standing figure: coat, scarf, hat. You wear a dark coat and a red hat; the team wear their own colours.
function drawFigure(x, y, fx, step, coat, hat, sc, frozen, medic) {
  ctx.save(); ctx.translate(x, Y(y)); ctx.scale(sc * 1.15, sc * 1.15);
  ctx.strokeStyle = coat; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-2.6, -6); ctx.lineTo(-2.6 + step * 2.5, 0); ctx.moveTo(2.6, -6); ctx.lineTo(2.6 - step * 2.5, 0); ctx.stroke();
  ctx.fillStyle = coat;
  ctx.beginPath(); ctx.ellipse(0, -12 - Math.abs(step) * 0.8, 6.8, 8.5, 0, 0, 7); ctx.fill();
  if (medic) {
    // the medic: a white coat (outlined so it shows on the snow) with a red cross
    ctx.strokeStyle = '#5d6b7c'; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.fillStyle = '#d2262b'; ctx.fillRect(-1.3 + fx * 1.5, -16.5, 2.6, 7.4); ctx.fillRect(-3.7 + fx * 1.5, -14.1, 7.4, 2.6);
  }
  ctx.strokeStyle = hat; ctx.lineWidth = 3;                                  // scarf, trailing behind
  ctx.beginPath(); ctx.moveTo(-4, -19); ctx.lineTo(4, -19); ctx.moveTo(-fx * 3, -19); ctx.lineTo(-fx * 9, -16 + step); ctx.stroke();
  ctx.fillStyle = frozen ? coat : '#f0d3b8';
  ctx.beginPath(); ctx.arc(fx * 1.2, -24, 5, 0, 7); ctx.fill();
  ctx.fillStyle = hat;
  ctx.beginPath(); ctx.arc(fx * 1.2, -25.5, 5.4, Math.PI, Math.PI * 2); ctx.fill();
  ctx.fillRect(fx * 1.2 - 5.8, -26.4, 11.6, 2.2);
  ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(fx * 1.2, -31.5, 2.1, 0, 7); ctx.fill();
  ctx.restore();
}
// The little bar over the medic and the mechanic: how far their speed burst or noisemaker has recharged.
function drawCharge(f) {
  const k = charge(f.role.id), w = 26, x = f.x - w / 2, y = Y(f.y) - 50;
  const ready = k >= 1, col = f.role.id === 'medic' ? '#ffc21f' : '#2fc4b4';
  ctx.fillStyle = 'rgba(22,32,44,.7)'; ctx.fillRect(x - 2, y - 2, w + 4, 9);
  ctx.fillStyle = 'rgba(255,255,255,.22)'; ctx.fillRect(x, y, w, 5);
  ctx.fillStyle = ready ? col : '#9aa7b5'; ctx.fillRect(x, y, w * k, 5);
  if (ready) {
    ctx.strokeStyle = `rgba(255,255,255,${0.55 + 0.45 * Math.sin(G.t * 7)})`; ctx.lineWidth = 1.5; ctx.strokeRect(x - 2, y - 2, w + 4, 9);
  }
}

// one of the team, in their own colours (the medic in white with a red cross)
function figureOf(role, x, y, fx, step, sc) {
  if (role.id === 'medic') drawFigure(x, y, fx, step, '#f4f6f8', '#d2262b', sc, 0, true);
  else drawFigure(x, y, fx, step, role.color, '#1d2a3a', sc, 0);
}

// The parachute you come down under: a red and white canopy with lines to your shoulders.
// `open` is 1 while you're in the air and falls to 0 as it collapses after you land.
function drawChute(x, y, open) {
  const top = Y(y) - 34;                       // your shoulders
  const w = 30 * (0.55 + 0.45 * open), h = 26 * open + 3, cy = top - 30 * open - 8;
  ctx.globalAlpha = Math.min(1, open * 1.6);
  ctx.strokeStyle = 'rgba(29,42,58,.75)'; ctx.lineWidth = 1;
  ctx.beginPath();
  for (const k of [-1, -0.5, 0, 0.5, 1]) { ctx.moveTo(x + k * w, cy); ctx.lineTo(x + k * 3, top + 8); }
  ctx.stroke();
  for (let i = 0; i < 6; i++) {
    const a0 = Math.PI + i * Math.PI / 6, a1 = a0 + Math.PI / 6;
    ctx.fillStyle = i % 2 ? '#f4f6f8' : '#d83a2e';
    ctx.beginPath(); ctx.moveTo(x, cy); ctx.ellipse(x, cy, w, h, 0, a0, a1); ctx.closePath(); ctx.fill();
  }
  ctx.strokeStyle = '#8f2018'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.ellipse(x, cy, w, h, 0, Math.PI, Math.PI * 2); ctx.stroke();
  ctx.globalAlpha = 1;
}
// where you are in the air during the drop: how high above the landing spot, and how far the wind has swung you
function dropAt() {
  const dr = G.drop;
  if (!dr || dr.landed) return { z: 0, sway: 0, k: 1 };
  const k = clamp(dr.t / DROP_TIME, 0, 1);
  const z0 = (H * 0.56 / S) + 110;             // from just above the top of the screen
  return { z: z0 * Math.pow(1 - k, 1.25), sway: Math.sin(dr.t * 2.4) * 16 * (1 - k), k };
}

function drawPlayer(p) {
  const sc = playerScale();
  if (sc <= 0.02) return;
  if (G.safe > 0 && G.mode === 'play' && Math.floor(G.t * 12) % 2) return;   // flashing: nobody can be grabbed
  let frozen = 0;
  if ((G.mode === 'dying' || G.mode === 'over') && G.cause === 'froze') frozen = G.mode === 'over' ? 1 : Math.min(1, G.dieT / 0.7);
  const coat = frozen ? `rgb(${29 + 150 * frozen},${42 + 165 * frozen},${58 + 180 * frozen})` : '#1d2a3a';
  const hat = frozen ? `rgb(${216 - 20 * frozen},${58 + 150 * frozen},${46 + 190 * frozen})` : '#d83a2e';
  const d = dropAt();
  ctx.save(); ctx.translate(d.sway, -d.z);
  if (G.drop && G.mode === 'play') drawChute(p.x, p.y, G.drop.landed ? clamp(1 - G.drop.since / 0.7, 0, 1) : 1);
  drawFigure(p.x, p.y, p.fx, p.moving ? Math.sin(p.walk) : 0, coat, hat, sc, frozen);
  ctx.restore();
}

// A pine tree or a rock: something to walk past, so you can tell you're moving.
function drawScenery(o) {
  const x = o.x, gy = Y(o.y), s = o.s;
  if (o.rock) {
    ctx.fillStyle = '#7b8898'; ctx.beginPath(); ctx.ellipse(x, gy - 6 * s, 13 * s, 9 * s, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#5f6c7d'; ctx.beginPath(); ctx.ellipse(x + 4 * s, gy - 4 * s, 9 * s, 6 * s, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#f6f9fc'; ctx.beginPath(); ctx.ellipse(x - 2 * s, gy - 11 * s, 10 * s, 4.5 * s, -0.1, 0, 7); ctx.fill();
    return;
  }
  ctx.fillStyle = '#4b3a2c'; ctx.fillRect(x - 2.2 * s, gy - 10 * s, 4.4 * s, 10 * s);
  for (let i = 0; i < 3; i++) {
    const by = gy - (7 + i * 13) * s, w = (17 - i * 4) * s, h = 19 * s;
    ctx.fillStyle = i % 2 ? '#2c5a47' : '#24503f';
    ctx.beginPath(); ctx.moveTo(x - w, by); ctx.lineTo(x, by - h); ctx.lineTo(x + w, by); ctx.fill();
    ctx.fillStyle = '#f4f8fb';                                  // snow lying on the branches
    ctx.beginPath(); ctx.moveTo(x - w * 0.62, by - h * 0.38); ctx.lineTo(x, by - h); ctx.lineTo(x + w * 0.3, by - h * 0.7); ctx.lineTo(x - w * 0.1, by - h * 0.52); ctx.fill();
  }
}

// ---- buildings ----
const HUT_LOOK = {
  cabin: { wall: '#7a563c', dark: '#5d4030', roof: '#5a4638', trim: '#3f2d22' },
  shed: { wall: '#7f8fa3', dark: '#66758a', roof: '#566579', trim: '#3d4a5c' },
  radio: { wall: '#b9502e', dark: '#96401f', roof: '#7b3519', trim: '#4f2412' },
  lab: { wall: '#d9dee6', dark: '#b3bcc9', roof: '#8a96a8', trim: '#4a5568' }
};
// the floor and the far wall: what you see once the roof goes see-through
function drawHutFloor(h) {
  const L = HUT_LOOK[h.kind];
  ctx.fillStyle = 'rgba(52,74,108,.3)';
  ctx.fillRect(h.x - HUT_W / 2 + 8, h.y - HUT_D / 2 + 10, HUT_W + 6, HUT_D + 4);     // its shadow on the snow
  ctx.fillStyle = '#b89a78'; ctx.fillRect(h.x - HUT_W / 2, h.y - HUT_D / 2, HUT_W, HUT_D);
  ctx.strokeStyle = 'rgba(90,64,44,.35)'; ctx.lineWidth = 1;
  for (let i = 1; i < 6; i++) { const x = h.x - HUT_W / 2 + i * HUT_W / 6; ctx.beginPath(); ctx.moveTo(x, h.y - HUT_D / 2); ctx.lineTo(x, h.y + HUT_D / 2); ctx.stroke(); }
  ctx.strokeStyle = L.trim; ctx.lineWidth = 3; ctx.strokeRect(h.x - HUT_W / 2, h.y - HUT_D / 2, HUT_W, HUT_D);
  ctx.fillStyle = '#d9c7ae'; ctx.fillRect(h.x - DOOR, h.y + HUT_D / 2 - 2, DOOR * 2, 12);   // the doorstep
}
function drawHutBack(h) {
  const L = HUT_LOOK[h.kind], x0 = h.x - HUT_W / 2, yb = Y(h.y - HUT_D / 2);
  ctx.fillStyle = L.dark; ctx.fillRect(x0, yb - HUT_H, HUT_W, HUT_H);
  ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.fillRect(x0, yb - HUT_H, HUT_W, 4);
  ctx.fillStyle = '#9fc3e6'; ctx.fillRect(h.x - 9, yb - HUT_H + 9, 18, 12);            // a window in the far wall
  ctx.strokeStyle = L.trim; ctx.lineWidth = 1.5; ctx.strokeRect(h.x - 9, yb - HUT_H + 9, 18, 12);
}
// the front wall and the roof, which hide what's inside until you walk in
function drawHutFront(h) {
  const L = HUT_LOOK[h.kind], a = 1 - h.see * 0.88;
  const x0 = h.x - HUT_W / 2, yf = Y(h.y + HUT_D / 2), yb = Y(h.y - HUT_D / 2);
  ctx.globalAlpha = a;
  // roof: the footprint, lifted to the top of the walls, with snow lying on it
  const rt = yb - HUT_H - 6, rb = yf - HUT_H + 3, ridge = (rt + rb) / 2 - (h.kind === 'shed' ? 0 : 5);
  ctx.fillStyle = L.roof; ctx.fillRect(x0 - 5, rt, HUT_W + 10, rb - rt);
  ctx.fillStyle = '#f3f7fa'; ctx.fillRect(x0 - 5, rt, HUT_W + 10, ridge - rt + 6);
  ctx.fillStyle = '#e1e9f1'; ctx.fillRect(x0 - 5, ridge + 4, HUT_W + 10, 3);
  ctx.fillStyle = '#f3f7fa';
  for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.arc(x0 + 6 + i * (HUT_W - 2) / 4, rb - 3, 6, 0, Math.PI); ctx.fill(); }   // snow curling over the eave
  // front wall, with the door in the middle
  ctx.fillStyle = L.wall; ctx.fillRect(x0, yf - HUT_H, HUT_W, HUT_H);
  ctx.fillStyle = 'rgba(0,0,0,.12)';
  for (let i = 1; i < 4; i++) ctx.fillRect(x0, yf - HUT_H + i * HUT_H / 4, HUT_W, 1.2);
  ctx.fillStyle = L.trim; ctx.fillRect(h.x - DOOR, yf - 27, DOOR * 2, 27);
  ctx.fillStyle = '#1d2a3a'; ctx.fillRect(h.x - DOOR + 3, yf - 24, DOOR * 2 - 6, 24);
  ctx.fillStyle = '#ffd98a'; ctx.fillRect(x0 + 10, yf - 25, 15, 12); ctx.fillRect(x0 + HUT_W - 25, yf - 25, 15, 12);   // lit windows
  ctx.strokeStyle = L.trim; ctx.lineWidth = 1.5; ctx.strokeRect(x0 + 10, yf - 25, 15, 12); ctx.strokeRect(x0 + HUT_W - 25, yf - 25, 15, 12);
  // what marks each kind out from a distance
  if (h.kind === 'cabin') { ctx.fillStyle = '#4a3a30'; ctx.fillRect(x0 + HUT_W - 24, rt - 13, 11, 17); ctx.fillStyle = '#f3f7fa'; ctx.fillRect(x0 + HUT_W - 26, rt - 15, 15, 4); }
  if (h.kind === 'radio') {
    ctx.strokeStyle = '#3d4a5c'; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.moveTo(x0 + 16, rt + 6); ctx.lineTo(x0 + 16, rt - 46); ctx.stroke();
    ctx.lineWidth = 1.2; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(x0 + 9, rt - 14 - i * 11); ctx.lineTo(x0 + 23, rt - 14 - i * 11); ctx.stroke(); }
    ctx.fillStyle = Math.floor(G.t * 1.5) % 2 ? '#ff5a4a' : '#7b1e16'; ctx.beginPath(); ctx.arc(x0 + 16, rt - 48, 2.6, 0, 7); ctx.fill();
  }
  if (h.kind === 'lab') {
    // a research hut: a dish, and a beacon in the colour of whoever is waiting inside
    ctx.strokeStyle = '#4a5568'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x0 + HUT_W - 18, rt + 4); ctx.lineTo(x0 + HUT_W - 18, rt - 10); ctx.stroke();
    ctx.fillStyle = '#c9d2de'; ctx.beginPath(); ctx.ellipse(x0 + HUT_W - 18, rt - 12, 10, 5, -0.5, 0, 7); ctx.fill();
    ctx.fillStyle = h.role.color; ctx.fillRect(x0, yf - HUT_H, HUT_W, 5);
    const on = !h.found && Math.floor(G.t * 2) % 2;
    ctx.strokeStyle = '#4a5568'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x0 + 14, rt + 4); ctx.lineTo(x0 + 14, rt - 16); ctx.stroke();
    ctx.fillStyle = h.found ? '#8a96a8' : h.role.color; ctx.beginPath(); ctx.arc(x0 + 14, rt - 19, on ? 6 : 4.5, 0, 7); ctx.fill();
    if (on) { ctx.globalAlpha = a * 0.3; ctx.beginPath(); ctx.arc(x0 + 14, rt - 19, 12, 0, 7); ctx.fill(); ctx.globalAlpha = a; }
  }
  ctx.globalAlpha = 1;
}
function drawChest(h) {
  const x = h.x - 24, gy = Y(h.y - 14);
  ctx.fillStyle = '#6b4526'; ctx.fillRect(x - 10, gy - 11, 20, 11);
  ctx.fillStyle = '#e0a82e'; ctx.fillRect(x - 10, gy - 7, 20, 2.4); ctx.fillRect(x - 1.5, gy - 9, 3, 5);
  if (h.open) {
    ctx.fillStyle = '#4f321b'; ctx.fillRect(x - 10, gy - 20, 20, 5);       // lid up
    ctx.fillStyle = '#1d2a3a'; ctx.fillRect(x - 8, gy - 14, 16, 3);
  } else {
    ctx.fillStyle = '#84582f'; ctx.beginPath(); ctx.ellipse(x, gy - 11, 10, 5.5, 0, Math.PI, Math.PI * 2); ctx.fill();
    const tw = 0.5 + 0.5 * Math.sin(G.t * 5);
    ctx.fillStyle = `rgba(255,222,120,${0.5 + 0.5 * tw})`; ctx.beginPath(); ctx.arc(x + 7, gy - 17 - tw * 2, 1.8, 0, 7); ctx.fill();
  }
}

// the helipad: a pad on the snow (flat) and a helicopter waiting on it (upright)
function drawPadFlat(pd) {
  ctx.fillStyle = 'rgba(52,74,108,.25)'; ctx.beginPath(); ctx.arc(pd.x + 6, pd.y + 8, PAD_R + 3, 0, 7); ctx.fill();
  ctx.fillStyle = '#8791a0'; ctx.beginPath(); ctx.arc(pd.x, pd.y, PAD_R, 0, 7); ctx.fill();
  ctx.strokeStyle = '#f2c230'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(pd.x, pd.y, PAD_R - 8, 0, 7); ctx.stroke();
  ctx.strokeStyle = '#f6f9fc'; ctx.lineWidth = 7; ctx.lineCap = 'butt';
  ctx.beginPath(); ctx.moveTo(pd.x - 15, pd.y + 8); ctx.lineTo(pd.x - 15, pd.y + 44); ctx.moveTo(pd.x + 15, pd.y + 8); ctx.lineTo(pd.x + 15, pd.y + 44);
  ctx.moveTo(pd.x - 15, pd.y + 26); ctx.lineTo(pd.x + 15, pd.y + 26); ctx.stroke();
  if (G.mode === 'play' && G.fix.started && !G.fix.ready) {
    // the ring a leviathan has to stay out of for the work to go on
    const bad = G.fix.paused;
    ctx.strokeStyle = bad ? `rgba(200,50,40,${0.55 + 0.3 * Math.sin(G.t * 9)})` : 'rgba(201,138,0,.6)'; ctx.lineWidth = bad ? 4 : 3;
    ctx.setLineDash([14, 10]); ctx.beginPath(); ctx.arc(pd.x, pd.y, PAD_GUARD, 0, 7); ctx.stroke(); ctx.setLineDash([]);
  }
  const ready = G.fix.ready || (G.party.length === ROLES.length && !G.fix.started), ring = (G.t * 0.6) % 1;
  const e = G.end, z = e ? e.z : 0;
  ctx.fillStyle = `rgba(30,40,58,${0.3 * Math.max(0, 1 - z / 320)})`;      // the helicopter's shadow
  ctx.beginPath(); ctx.ellipse(pd.x + 8 + (e ? e.dx : 0) + z * 0.25, pd.y - 14 + z * 0.3, 44 * (1 - Math.min(0.5, z / 500)), 16, 0, 0, 7); ctx.fill();
  if (ready && !e) { ctx.strokeStyle = `rgba(242,194,48,${0.7 * (1 - ring)})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(pd.x, pd.y, PAD_R + ring * 40, 0, 7); ctx.stroke(); }
}
// The helicopter. It sits on the pad switched off, rotor still, until it's fixed; in the ending
// the rotor winds up and it lifts off (G.end: spin 0 to 1, z = how high, dx = how far it has drifted).
function drawHeli(pd) {
  const e = G.end, z = e ? e.z : 0, spin = e ? e.spin : 0;
  const x = pd.x + (e ? e.dx : 0), gy = Y(pd.y - 18) - z;
  ctx.save();
  if (z > 0) { ctx.translate(x, gy - 20); ctx.rotate(-Math.min(0.16, z * 0.002)); ctx.translate(-x, -(gy - 20)); }   // nose down as it goes
  ctx.strokeStyle = '#2b3442'; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x - 24, gy); ctx.lineTo(x + 20, gy); ctx.moveTo(x - 14, gy); ctx.lineTo(x - 12, gy - 8); ctx.moveTo(x + 10, gy); ctx.lineTo(x + 8, gy - 8); ctx.stroke();   // skids
  ctx.fillStyle = '#c8402f'; ctx.beginPath(); ctx.ellipse(x - 4, gy - 20, 25, 14, 0, 0, 7); ctx.fill();                   // body
  ctx.beginPath(); ctx.moveTo(x + 14, gy - 26); ctx.lineTo(x + 58, gy - 30); ctx.lineTo(x + 58, gy - 25); ctx.lineTo(x + 14, gy - 15); ctx.fill();   // tail
  ctx.beginPath(); ctx.moveTo(x + 52, gy - 29); ctx.lineTo(x + 62, gy - 44); ctx.lineTo(x + 66, gy - 44); ctx.lineTo(x + 60, gy - 26); ctx.fill();
  ctx.fillStyle = '#f6f9fc'; ctx.fillRect(x - 12, gy - 17, 34, 3);
  ctx.fillStyle = '#a8d4f2'; ctx.beginPath(); ctx.ellipse(x - 15, gy - 22, 11, 9, 0, 0, 7); ctx.fill();                   // windscreen
  ctx.strokeStyle = '#2b3442'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x - 2, gy - 34); ctx.lineTo(x - 2, gy - 41); ctx.stroke();
  if (spin > 0.45) {   // turning fast enough to blur into a disc
    ctx.fillStyle = `rgba(43,52,66,${0.16 * spin})`; ctx.beginPath(); ctx.ellipse(x - 2, gy - 41, 48, 6, 0, 0, 7); ctx.fill();
  }
  // the rotor: one blade, dead still until the engine starts
  const sw = Math.cos(spin > 0 ? e.rot : 0.5) * 46;
  ctx.strokeStyle = '#2b3442'; ctx.lineWidth = 2.6; ctx.beginPath(); ctx.moveTo(x - 2 - sw, gy - 41); ctx.lineTo(x - 2 + sw, gy - 41); ctx.stroke();
  if (spin > 0) { const tr = Math.cos(e.rot * 1.7) * 7; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x + 63, gy - 40 - tr); ctx.lineTo(x + 63, gy - 40 + tr); ctx.stroke(); }
  ctx.restore();
}

// ---- the tracker: arrows at the edge of the screen for everything you're looking for ----
let lastArrows = [];
function drawTracker() {
  lastArrows = [];
  if (G.mode !== 'play') return;
  const p = G.player, targets = [];
  for (const h of G.huts) if (h.role && !h.found) targets.push({ x: h.x, y: h.y, color: h.role.color, letter: h.role.letter, id: h.role.id });
  targets.push({ x: G.pad.x, y: G.pad.y, color: G.party.length === ROLES.length ? (G.fix.paused ? '#b3261e' : '#f2a516') : '#4a5568', letter: 'H', id: 'pad' });
  // every leviathan that's off the screen, always. With the scientist you can also tell whether
  // it has heard you: red and flashing when it's after something, grey and steady when it isn't.
  for (const b of G.beasts) {
    const alert = b.state === 'hunt' || b.state === 'charge' || b.state === 'lunge';
    const calm = has('sci') && !alert;
    // (gold: it's going for the helicopter, not for you)
    if (b.state === 'pad') targets.push({ x: b.x, y: b.y, color: '#c98a00', letter: '!', id: 'beast', danger: false, alert: false, pad: true });
    else targets.push({ x: b.x, y: b.y, color: calm ? '#5b6a80' : '#b3261e', letter: '!', id: 'beast', danger: !calm, alert });
  }
  const left = 30, right = W - 30, top = ($('fixbar').classList.contains('on') ? 176 : 116) + ($('note').classList.contains('on') && $('fixbar').classList.contains('on') ? 64 : 0), bottom = H - 128;
  const [px, py] = onScreen(p.x, p.y);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const t of targets) {
    const [sx, sy] = onScreen(t.x, t.y);
    if (sx > left && sx < right && sy > top && sy < bottom) continue;      // it's on the screen: no arrow needed
    // from you towards it, stopped at the edge of the safe area
    const dx = sx - px, dy = sy - py;
    let k = 1e9;
    if (dx > 0) k = Math.min(k, (right - px) / dx); else if (dx < 0) k = Math.min(k, (left - px) / dx);
    if (dy > 0) k = Math.min(k, (bottom - py) / dy); else if (dy < 0) k = Math.min(k, (top - py) / dy);
    const ax = px + dx * k, ay = py + dy * k, ang = Math.atan2(dy, dx);
    const metres = Math.round(Math.hypot(t.x - p.x, t.y - p.y) / 10);
    let ax2 = ax, ay2 = ay;
    // two arrows landing on the same spot: slide the later one along the edge
    for (let n = 0; n < 6 && lastArrows.some(o => Math.hypot(o.x - ax2, o.y - ay2) < 40); n++) {
      if (Math.abs(ay2 - top) < 2 || Math.abs(ay2 - bottom) < 2) ax2 = clamp(ax2 + (ax2 < W / 2 ? 42 : -42), left, right);
      else ay2 = clamp(ay2 + (ay2 < H / 2 ? 42 : -42), top, bottom);
    }
    lastArrows.push({ id: t.id, x: ax2, y: ay2, ang, metres, color: t.color, alert: t.alert, pad: t.pad });
    ctx.save(); ctx.translate(ax2, ay2);
    ctx.globalAlpha = t.danger ? 0.65 + 0.35 * Math.sin(G.t * 8) : 0.95;
    ctx.save(); ctx.rotate(ang);
    ctx.fillStyle = t.color; ctx.beginPath(); ctx.moveTo(24, 0); ctx.lineTo(11, -9); ctx.lineTo(11, 9); ctx.fill();
    ctx.restore();
    ctx.fillStyle = t.color; ctx.beginPath(); ctx.arc(0, 0, 14, 0, 7); ctx.fill();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#ffffff'; ctx.font = '900 14px system-ui, sans-serif'; ctx.fillText(t.letter, 0, 1);
    // how far, written on the side that's on the screen
    const lx = Math.abs(Math.cos(ang)) > 0.5 ? -Math.sign(Math.cos(ang)) * 32 : 0, ly = Math.abs(Math.cos(ang)) > 0.5 ? 0 : -Math.sign(Math.sin(ang)) * 24;
    ctx.font = '800 11px system-ui, sans-serif';
    ctx.strokeStyle = 'rgba(223,231,239,.9)'; ctx.lineWidth = 3; ctx.strokeText(metres + 'm', lx, ly);
    ctx.fillStyle = '#16202c'; ctx.fillText(metres + 'm', lx, ly);
    ctx.restore();
  }
  ctx.textBaseline = 'alphabetic';
}

function draw() {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#dfe7ef'; ctx.fillRect(0, 0, W, H);

  const p = G.player;
  // what's near enough to the screen to bother drawing
  const vis = (x, y, m) => x > cam.x - m && x < cam.x + VW + m && y > cam.y - m && y < cam.y + VH + m;
  const beasts = G.beasts.filter(b => vis(b.x, b.y, 140));
  const shapes = beasts.map(b => [b, beastParts(b)]);
  const huts = G.huts.filter(h => vis(h.x, h.y, 160));
  const padOn = vis(G.pad.x, G.pad.y, 160);

  ctx.save();
  if (G.shake > 0) ctx.translate(rand(-1, 1) * G.shake, rand(-1, 1) * G.shake);

  // ----- everything that lies flat on the snow, drawn squashed -----
  ctx.save();
  ctx.scale(S, S * K);
  ctx.translate(-cam.x, -cam.y);
  ctx.fillStyle = snowPattern; ctx.fillRect(cam.x - 20, cam.y - 20, VW + 40, VH + 40);

  // footprints
  for (const q of G.prints) {
    const k = 1 - (G.t - q.t) / PRINT_LIFE;
    ctx.fillStyle = `rgba(92,120,158,${0.55 * k})`;
    ctx.beginPath(); ctx.ellipse(q.x, q.y, 3.6, 2.1, q.a, 0, 7); ctx.fill();
  }
  if (padOn) drawPadFlat(G.pad);
  for (const h of huts) drawHutFloor(h);
  ctx.fillStyle = 'rgba(52,74,108,.22)';
  for (const o of G.scenery) if (vis(o.x, o.y, 40)) { ctx.beginPath(); ctx.ellipse(o.x + 7 * o.s, o.y + 5 * o.s, (o.rock ? 14 : 15) * o.s, 7 * o.s, 0.3, 0, 7); ctx.fill(); }

  // holes: where a bump was dug out, or a squirrel went to ground
  for (const b of G.bumps) if (b.dug && vis(b.x, b.y, 30)) { ctx.fillStyle = 'rgba(52,74,108,.42)'; ctx.beginPath(); ctx.arc(b.x, b.y, 9, 0, 7); ctx.fill(); ctx.strokeStyle = 'rgba(250,253,255,.9)'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(b.x, b.y, 11, 0, 7); ctx.stroke(); }
  for (const q of G.holes) if (vis(q.x, q.y, 30)) { ctx.fillStyle = 'rgba(40,58,90,.55)'; ctx.beginPath(); ctx.arc(q.x, q.y, 4.5, 0, 7); ctx.fill(); }
  ctx.fillStyle = 'rgba(52,74,108,.36)';
  for (const b of G.bumps) if (!b.dug && vis(b.x, b.y, 30)) { ctx.beginPath(); ctx.ellipse(b.x + 7, b.y + 4, 13, 7, 0.3, 0, 7); ctx.fill(); }
  if (G.sq) { ctx.beginPath(); ctx.ellipse(G.sq.x + 2, G.sq.y + 2, 6, 4, 0, 0, 7); ctx.fill(); }
  if (G.dig && G.mode === 'play') {
    // digging: a ring round the bump fills as you go
    const b = G.dig.b;
    ctx.strokeStyle = 'rgba(22,32,44,.2)'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(b.x, b.y, 22, 0, 7); ctx.stroke();
    ctx.strokeStyle = '#12827a'; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(b.x, b.y, 22, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(G.dig.t / DIG_TIME, 0, 1)); ctx.stroke();
  }
  for (const b of beasts) drawTrail(b);
  // a thump in the snow where it thinks you are
  for (const r of G.rings) {
    const k = (G.t - r.t) / 0.9;
    ctx.strokeStyle = `rgba(52,74,108,${0.5 * (1 - k)})`; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(r.x, r.y, 8 + k * 30, 0, 7); ctx.stroke();
  }
  // shadows under the things that stand up
  ctx.fillStyle = 'rgba(52,74,108,.35)';
  if (G.lure && !G.lure.sq) { ctx.beginPath(); ctx.arc(G.lure.x + 2, G.lure.y + 3, 6, 0, 7); ctx.fill(); }
  if (G.shot) {
    const s = G.shot;
    ctx.beginPath(); ctx.arc(s.x0 + (s.x1 - s.x0) * s.t, s.y0 + (s.y1 - s.y0) * s.t, 5, 0, 7); ctx.fill();
  }
  for (const [b, shape] of shapes) {
    beastShadows(b, shape);
    // the ring it can grab inside, shown when it's close: up-and-down distances are hard to judge at this angle
    const d = dist(b, p);
    if (G.mode === 'play' && d < 170 && (b.state === 'hunt' || b.state === 'charge' || b.state === 'lunge')) {
      ctx.strokeStyle = `rgba(200,50,40,${0.55 * (1 - d / 170)})`; ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.arc(b.x, b.y, CATCH_R + 2, 0, 7); ctx.stroke(); ctx.setLineDash([]);
    }
  }
  if (G.mode === 'play' && has('sci') && G.loud > 0) {
    // the scientist's instruments: how far your noise carries right now
    ctx.strokeStyle = 'rgba(18,130,122,.55)'; ctx.lineWidth = 2.5; ctx.setLineDash([10, 8]);
    ctx.beginPath(); ctx.arc(p.x, p.y, hearRange(G.loud), 0, 7); ctx.stroke(); ctx.setLineDash([]);
  }
  const psc = playerScale();
  ctx.fillStyle = 'rgba(52,74,108,.4)';
  if (psc > 0.02 && !p.gone) {
    // (during the drop your shadow starts faint and wide and sharpens as you come down)
    const dk = dropAt().k, big = 1 + (1 - dk) * 1.2;
    ctx.fillStyle = `rgba(52,74,108,${0.4 * (0.2 + 0.8 * dk * dk)})`;
    ctx.beginPath(); ctx.ellipse(p.x + 7 * dk, p.y + 5 * dk, 11 * psc * big, 7 * psc * big, 0.4, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(52,74,108,.4)';
  }
  for (const f of G.party) { if (f.gone) continue; ctx.beginPath(); ctx.ellipse(f.x + 7, f.y + 5, 11, 7, 0.4, 0, 7); ctx.fill(); }
  if (G.mode === 'play' && G.boost > 0) {
    // a speed boost: a yellow ring under everyone, counting down
    ctx.strokeStyle = 'rgba(242,165,22,.95)'; ctx.lineWidth = 3.5; ctx.lineCap = 'round';
    for (const f of [p, ...G.party]) {
      if (f.atHeli || f.gone) continue;
      ctx.beginPath(); ctx.arc(f.x, f.y, 17, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(G.boost / G.boostOf, 0, 1)); ctx.stroke();
    }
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
  ctx.translate(-cam.x, -cam.y * K);
  const items = [];
  const put = (y, fn) => items.push({ y, fn });
  for (const o of G.scenery) if (vis(o.x, o.y, 70)) put(o.y, () => drawScenery(o));
  for (const h of huts) {
    put(h.y - HUT_D / 2 - 1, () => drawHutBack(h));
    if (h.chest) put(h.y - 14, () => drawChest(h));
    if (h.role && !h.found) put(h.y - 8, () => figureOf(h.role, h.x + 22, h.y - 8, -1, 0, 1));
    put(h.y + HUT_D / 2, () => drawHutFront(h));
  }
  if (padOn) put(G.pad.y - 18 + (G.end ? G.end.z * 4 : 0), () => drawHeli(G.pad));
  for (const b of G.bumps) if (!b.dug && vis(b.x, b.y, 30)) put(b.y, () => drawBump(b));
  if (G.sq) put(G.sq.y, () => drawSquirrel(G.sq));
  if (G.lure && G.lure.stick) put(G.lure.y, () => drawStick(G.lure.x + rand(-1, 1), G.lure.y, rand(0, 2.5), 0.4 + G.t * 9));
  else if (G.lure && !G.lure.sq) put(G.lure.y, () => drawCan(G.lure.x + rand(-1.2, 1.2), G.lure.y, rand(0, 1.5)));
  if (G.shot) {
    const s = G.shot, k = s.t, sx = s.x0 + (s.x1 - s.x0) * k, sy = s.y0 + (s.y1 - s.y0) * k;
    put(sy, () => s.stick ? drawStick(sx, sy, Math.sin(k * Math.PI) * 34, k * 14) : drawCan(sx, sy, Math.sin(k * Math.PI) * 44));
  }
  for (const [b, shape] of shapes) for (const s of shape.parts) put(s.y + (s.head ? 0.5 : 0), () => drawBeastPart(b, shape, s));
  for (const q of G.slabs) {
    const t = clamp(1 - q.life / q.l0, 0, 1);
    put(q.y, () => drawSlab(q.x, Y(q.y) - 4 * q.hop * t * (1 - t), q.s, q.rot, Math.min(1, q.life / 0.4)));
  }
  const flash = G.safe > 0 && G.mode === 'play' && Math.floor(G.t * 12) % 2;
  G.party.forEach((f, i) => { if (!flash && psc > 0.02 && !f.gone) put(f.y, () => { const duck = f.atHeli && G.fix.paused && G.mode === 'play'; figureOf(f.role, f.x, f.y, f.atHeli && !f.moving ? -1 : f.fx || 1, f.moving ? Math.sin(G.t * 12 * (G.boost > 0 ? 1.4 : 1) + i * 1.7) : f.atHeli && G.fix.on ? Math.sin(G.t * 16) * 0.35 : 0, duck ? 0.66 : 1); if (G.mode === 'play' && !f.atHeli && (f.role.id === 'medic' || f.role.id === 'mech')) drawCharge(f); }); });
  if (!p.gone) put(p.y, () => drawPlayer(p));
  if (G.jaws) put(G.jaws.y + 1, () => drawJaws(G.jaws));
  items.sort((a, b) => a.y - b.y);
  for (const it of items) it.fn();

  if (G.mode === 'play' && G.fix.started && !G.fix.ready) for (const b of beasts) {
    // which noise it's after: the helicopter (gold H) or you (red !)
    const you = b.state === 'hunt' || b.state === 'charge' || b.state === 'lunge';
    if (b.state !== 'pad' && !you) continue;
    const tx = b.x, ty = Y(b.y) - 46 - Math.abs(Math.sin(G.t * 5)) * 3;
    ctx.fillStyle = you ? '#b3261e' : '#c98a00'; ctx.beginPath(); ctx.arc(tx, ty, 9, 0, 7); ctx.fill();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = '#ffffff'; ctx.font = '900 11px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(you ? '!' : 'H', tx, ty + 0.5); ctx.textBaseline = 'alphabetic';
  }
  for (const z of G.zaps) drawZap(z);
  for (const q of G.finds) drawFind(q);
  for (const q of G.parts) {
    const k = q.life / q.max, y = Y(q.y) - 3 - (q.z || 0);
    ctx.fillStyle = `rgba(96,126,164,${0.35 * k})`;
    ctx.beginPath(); ctx.arc(q.x + 1.5, y + 2.5, q.r, 0, 7); ctx.fill();
    ctx.fillStyle = `rgba(255,255,255,${k})`;
    ctx.beginPath(); ctx.arc(q.x, y, q.r, 0, 7); ctx.fill();
  }
  ctx.font = '900 15px "Avenir Next Condensed", "Arial Narrow", system-ui, sans-serif'; ctx.textAlign = 'center';
  for (const q of G.pops) {
    const k = (G.t - q.t) / (q.long ? 1.8 : 0.9);
    ctx.lineWidth = 3; ctx.strokeStyle = `rgba(244,248,251,${0.9 * (1 - k)})`; ctx.strokeText(q.text, q.x, Y(q.y) - 24 - k * 22);
    ctx.fillStyle = q.gold ? `rgba(150,92,0,${1 - k})` : `rgba(216,58,46,${1 - k})`; ctx.fillText(q.text, q.x, Y(q.y) - 24 - k * 22);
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
  const cold = Math.pow(1 - clamp(G.warm / 100, 0, 1), 1.25);
  if (cold > 0.01) {
    g = ctx.createRadialGradient(W / 2, H / 2, R * (0.95 - cold * 0.85), W / 2, H / 2, R);
    g.addColorStop(0, 'rgba(214,234,252,0)'); g.addColorStop(0.5, `rgba(214,234,252,${0.75 * cold})`);
    g.addColorStop(1, `rgba(236,246,255,${Math.min(1, cold * 1.3)})`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }

  drawTracker();

  // the stick under your thumb: the inner ring is the quiet zone (creep, no noise); push past it to walk
  if (inp.active && G.mode === 'play') {
    const d = Math.hypot(inp.cx - inp.ax, inp.cy - inp.ay), quiet = d <= PACE.stickQuiet;
    ctx.strokeStyle = 'rgba(22,32,44,.22)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(inp.ax, inp.ay, PACE.stickFull, 0, 7); ctx.stroke();
    ctx.fillStyle = quiet ? 'rgba(47,125,58,.16)' : 'rgba(47,125,58,.07)';
    ctx.beginPath(); ctx.arc(inp.ax, inp.ay, PACE.stickQuiet, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(47,125,58,.6)'; ctx.setLineDash([5, 4]);
    ctx.beginPath(); ctx.arc(inp.ax, inp.ay, PACE.stickQuiet, 0, 7); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = quiet ? 'rgba(47,125,58,.5)' : 'rgba(22,32,44,.26)';
    ctx.beginPath(); ctx.arc(inp.cx, inp.cy, 18, 0, 7); ctx.fill();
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
  if (AC) (on || msgs.open ? AC.suspend() : AC.resume()).catch(() => {});
}
onPause(() => setPaused(true));
onResume(() => setPaused(false));
document.addEventListener('visibilitychange', () => setPaused(document.hidden));

let lastT = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
  if (!paused) {
    pumpMsgs();
    // a message card stops everything: the picture stays up, nothing moves
    if (!msgs.open) for (let i = Math.max(1, window.__test.speed | 0); i > 0 && !msgs.open; i--) { update(dt); pumpMsgs(); }
    draw();
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
