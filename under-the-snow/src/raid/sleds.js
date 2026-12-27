// THE DESCENT, RIDDEN (a level with `raid` and `ride`: levels/raid.js RAID_RIDE). The same story as the run on foot
// (descent.js, kept behind a switch in the test build), on the camp's three snowmobiles: you with Ansel behind you, the
// mechanic with the sixth of you behind (`mate`: Captain Ito), the pilot with the medic behind.
//   - The riding, the crash and the leviathans' chase are sled/ride.js; G.sled.raid says it is this one. Ansel is the
//     passenger (sled/ferry.js rider()), and nothing ever takes him.
//   - The other two machines ride themselves (`others`): ahead of you and to either side, down the open way (laneX), at your pace.
//     They slow when you slow and wait when you stop; they steer round what is in the way and are never thrown.
//   - THE GIANT takes everyone (`strike`; how it looks and its clock are raid/breach.js): a swelling comes up beside them, it breaks
//     out of the snow, over, and down on them mouth first. 1 the mechanic, at the gate; 2 the mate, riding alone; 3 the pilot and the
//     medic together. Each is a checkpoint (G.raid.stage), as on foot. The machine goes with them. Nobody is hurt: they are taken.
//   - What is in the way down (outcrops, stands of trees) is raid/slope.js.
//   - Between takes it ploughs after you (monsters/giant.js, `rideSpeed`): once it is close it goes for you the same way (`giantAtYou`). It catches someone who dawdles, not someone who rides.
// State is G.raid (ride: true), all of it plain data, so a mission half way is kept like any other (core/midsave.js).
import { track } from '../core/analytics.js';
import { noiseHit, sfx, tone } from '../core/audio.js';
import { crack, puff, strokeTrail } from '../core/fx.js';
import { hud } from '../core/hud.js';
import { note, toast } from '../core/messages.js';
import { F, G } from '../core/state.js';
import { angDiff, clamp, dist } from '../core/util.js';
import { VW, Y, ctx, vis } from '../core/view.js';
import { spawnMonster } from '../monsters/index.js';
import { LOOKS, drawPerson, forgetLook, lookOf, prewarm } from '../party/figure.js';
import { warmGiant } from '../monsters/giant.js';
import { warmNight } from '../core/night.js';
import { inTurn } from '../core/soft.js';
import { pump, waiting } from '../monsters/art/sprites.js';
import { closeCall, die } from '../party/player.js';
import { PEOPLE } from '../registry.js';
import { buzz } from '../run.js';
import { drawSledAt, drawSledKnocked, drawSledShadow, forgetSledLook, prewarmSled, sledJobs } from '../sled/art.js';
import { SLED, lampGlow } from '../sled/ride.js';
import { placeCocoons } from '../world/cocoons.js';
import { MAP_H, MAP_W } from '../world/map.js';
import { solidR } from '../world/props.js';
import { terrainLayout } from '../world/terrain/index.js';
import { AIR, ARC, drawBreach, drawBreachFlat, drawCracks, drawHoles, drawMound, warmBreach } from './breach.js';
import { PASS, layOut, passable, plan, way } from './slope.js';

export const RIDE = {
  gateY: 15200, gateHalf: 64, gateTime: 9, gateNear: 300, through: 50, nearly: 130,
  beat2Y: 10700, beat3Y: 6200,           // where the giant comes for the second machine, and the third
  pickY: 1700, rangeR: 170,
  up: 800,                               // you start this far from the bottom of the map
  lane: 150,                             // half the width of the open way down
  quiet: 4, seed: 20261226,
  build: 1.7, buildGate: 0.4, buildYou: 1.5,       // seconds from the swelling in the snow to the giant breaking out (then raid/breach.js AIR: 1.3 more until it lands)
  far: 640,                              // how far behind the swelling starts
  // the giant and YOU: it goes for you when it is this near behind; where it will land is settled this long before it does, and
  // it has you if you are this near that (on the machine, on foot). Miss, and it comes up again this far behind you.
  nearYou: 210, fix: 0.55, lead: 0.35, hitSled: 56, hitFoot: 38, after: 480
};
// where the giant is between takes (monsters/giant.js)
export const CHASE = { near: 118, catchUp: 270, off: 48, lag: 780, start: 820, wait: 5, atGate: 430, stop: 780 };
export const rideLane = y => MAP_W / 2 + Math.sin(y / 1000) * 420 + Math.sin(y / 410) * 85;
export const rideStart = stage => [MAP_H - RIDE.up, RIDE.gateY - 260, RIDE.beat2Y - 200, RIDE.beat3Y - 200][stage] || MAP_H - RIDE.up;
// what the slope is made of (raid/slope.js), and where it has to be open: the start, the gate, where the giant comes for someone, the marker
const SLOPE = seed => ({ seed: seed || RIDE.seed, lane: rideLane, half: RIDE.lane, from: rideStart(0) - 760, to: RIDE.pickY + 640, clear: [[RIDE.gateY - 760, RIDE.gateY + 640], [RIDE.beat2Y - 1350, RIDE.beat2Y + 160], [RIDE.beat3Y - 1350, RIDE.beat3Y + 160]] });
const ease = k => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };

// ---------- the slope: the same every time, so a retry is the same ride ----------
export function makeRideMap(seed) {
  const o = SLOPE(seed), start = { x: rideLane(rideStart(0)), y: rideStart(0) }, P = plan(o);
  G.pad = G.escape.place(start);
  G.huts = []; G.bumps = []; G.scenery = []; G.cocoons = [];
  // buildings off to the side, wherever there is open snow near the height each is wanted at
  const busy = y => P.some(f => y < f.y0 + 330 && y > f.y1 - 230);
  [[17800, 1], [13600, -1], [11900, 1], [8800, -1], [4700, 1]].forEach(([want, side], i) => { let y = want; for (let d = 0; d < 900 && busy(y); d += 30) y = want + (busy(want + d) ? -d : d); if (!busy(y)) G.huts.push({ x: clamp(rideLane(y) + side * (340 + i * 12), 220, MAP_W - 220), y, kind: ['cabin', 'shed', 'radio'][i % 3], chest: true, open: false, see: 0 }); });
  const pick = { x: rideLane(RIDE.pickY), y: RIDE.pickY };
  layOut(o, (x, y) => {
    if (Math.abs(y - RIDE.gateY) < 80) return false;
    const d = Math.hypot(x - pick.x, y - pick.y); if (d < 300 || (d < 620 && Math.hypot(x % 260 - 130, y % 260 - 130) > 34)) return false;      // (thin round the marker, where you ride in circles)
    return !G.huts.some(h => Math.hypot(h.x - x, h.y - y) < 150 || (Math.abs(x - h.x) < 110 && y > h.y && y < h.y + 260));
  });
  terrainLayout(start);
  placeCocoons(start);
  return start;
}
export const slopeTest = { plan: s => plan(SLOPE(s)), make: s => makeRideMap(s), open: r => passable({ x: rideLane(rideStart(0)), y: rideStart(0) }, { x: rideLane(RIDE.pickY), y: RIDE.pickY }, r), PASS, way: (y, x, from) => way(SLOPE(), y, x, from) };      // (test/raid/slope.cjs, ride-bot.js)

// what the sixth of you wears and is called: their own kind's coat, or the captain's
export function dressMate(type) {
  const m = PEOPLE.mate, k = PEOPLE[type];
  if (dressMate.is === (type || 'pilot')) return; const first = !dressMate.is; dressMate.is = type || 'pilot';
  if (!dressMate.own) dressMate.own = LOOKS.mate;
  LOOKS.mate = !k || type === 'pilot' ? dressMate.own : LOOKS[type];
  m.letter = k ? k.letter : 'P'; m.color = !k || type === 'pilot' ? '#4f7fb8' : k.color;
  if (!first || LOOKS.mate !== dressMate.own) { forgetLook('mate'); forgetSledLook('mate'); }
}

// The pictures the first stretch of the ride needs, made before it starts (or while the wrecked camp is on the screen). `crews` as campReady
export const rideReady = (crews, most) => { const jobs = [], monsters = () => { if (waiting()) { pump(10); jobs.push(monsters); } }; jobs.push(warmNight, warmGiant, warmBreach, ...sledJobs('sci', null, -Math.PI / 2, 5), ...crews.flatMap(([a, b]) => sledJobs(b || null, a, -Math.PI / 2, 5)), ...(crews.some(q => q[0] === 'mech' && q[1]) ? sledJobs(null, 'mate', -Math.PI / 2, 4) : []), monsters); return inTurn(jobs, most); };

// (from raidSetup in descent.js, after sledSetup) everyone on their machines
export function rideSetup() {
  const at = G.attempt || {}, stage = clamp(at.stage | 0, 0, 3), info = G.level.raidInfo || {}, p = G.player, s = G.sled;
  dressMate(info.mate);
  const R = G.raid = {
    ride: true, stage, beat: null, t: 0, told: {},
    gate: { x: rideLane(RIDE.gateY), y: RIDE.gateY, half: RIDE.gateHalf, open: stage >= 1, k: stage >= 1 ? 1 : 0 },
    names: { sci: 'Ansel', mech: 'Rosa', mate: 'Captain Ito', pilot: 'Mara', medic: 'Tomas', ...(info.names || {}) },
    sleds: [], holes: [], strike: null
  };
  p.y = rideStart(stage); p.x = rideLane(p.y); p.fx = 0; p.fy = -1; G.path = [{ x: p.x, y: p.y }];
  const a = Math.atan2(-60, rideLane(p.y - 60) - p.x);
  Object.assign(s, { raid: true, x: p.x, y: p.y, a, on: true, from: RIDE.quiet, waitT: 0 }); s.told.knocked = 1;
  for (const role of G.roles) G.party.push({ role, x: p.x, y: p.y, fx: 0, hx: 0, hy: -1, aboard: true, ...(role.id === 'sci' ? { keep: true } : {}) });      // (keep: nothing ever takes him, sled/ferry.js)
  const has = id => G.roles.some(r => r.id === id), pair = (a1, b1) => [a1, b1].filter(has);
  // [who, how far ahead of you, how far to the side]
  for (const [who, ahead, side] of [[pair('mech', 'mate'), 165, -92], [pair('pilot', 'medic'), 85, 96]]) if (who.length) {
    const y = p.y - ahead * 0.6; R.sleds.push({ front: who[0], back: who[1] || null, ahead, side, x: rideLane(y) + side, y, a, v: 0, lean: 0, track: [], w: side > 0 ? 1 : 0 });
  }
  G.seizeTold = true; G.spotTold = true;      // (tips about being on foot)
  if (stage >= 1) G.fix.ready = true;
  prewarmSled('sci'); prewarm('sci', PEOPLE.sci);
  for (const q of R.sleds) prewarmSled(q.back, q.front);
  if (has('mech')) prewarm('mech', PEOPLE.mech);
  if (has('mate')) prewarmSled(null, 'mate');
}
const N = k => G.raid.names[k];
const member = id => G.party.find(f => f.role.id === id) || null;
const sledOf = id => G.raid.sleds.findIndex(q => q.front === id || q.back === id);

// ---------- the other machines ----------
function others(dt) {
  const R = G.raid, s = G.sled, g = R.gate;
  R.sleds.forEach((q, i) => {
    // who is on it goes where it goes
    const seat = (id, k) => { const f = id && member(id); if (f && f.aboard) { f.x = q.x - Math.cos(q.a) * k; f.y = q.y - Math.sin(q.a) * k; f.hx = Math.cos(q.a); f.hy = Math.sin(q.a); } };
    if (!q.front || q.parked) { q.v = Math.max(0, q.v - 200 * dt); q.lean *= 0.9; seat(q.front, 0); seat(q.back, 9); return; }
    let ty, tx, slow = 1;
    if (q.to) { tx = q.to.x; ty = q.to.y; }
    else {
      ty = s.y - q.ahead * (q.fear ? 0.88 : 1) - (q.fled || 0);
      const near = clamp(Math.abs(ty - g.y) / 420, 0, 1);
      if (!g.open && ty < g.y + 96) ty = g.y + 96 + i * 34;
      tx = rideLane(ty) + clamp(s.x - rideLane(s.y), -50, 50) * near + q.side * (0.36 + 0.64 * near) * (q.fear ? 0.12 : 1) + Math.sin(G.t * 0.7 + i * 2) * 10;
      const w = way(SLOPE(), ty, tx, q.x); if (w) tx = w.x;                       // (round the outcrops, and through the trees by the lane)
    }
    const back = q.y - ty, d = Math.hypot(tx - q.x, back);
    let want;
    if (q.to) want = d < 14 ? 0 : clamp(d * 1.5, 40, 190); else want = clamp(s.v * (s.on ? 1 : 0) + back * 1.05, 0, 330);
    if (!q.to && back < 26 && s.v < 40) want = 0;
    // which way: at a point down the way from where it should be, bent round whatever is near ahead
    const look = q.to ? 0 : 70 + q.v * 0.55, ly = Math.min(q.y, ty) - look, want0 = rideLane(ly) + (tx - rideLane(ty)), aw = q.to ? null : way(SLOPE(), ly, want0, q.x), ax = q.to ? tx : aw ? aw.x : want0, ay = q.to ? ty : ly;
    let aim = Math.atan2(ay - q.y, ax - q.x), best = aim, cost = 1e9; const reach = 60 + q.v * 0.95;
    if (q.v > 20) {
      q.nearT = (q.nearT || 0) - dt;
      if (q.nearT <= 0 || !q.by) { q.nearT = 0.2; q.by = G.scenery.filter(o => Math.abs(o.x - q.x) < 330 && o.y < q.y + 40 && o.y > q.y - 420).map(o => [o.x, o.y, solidR(o) + SLED.r + 7]); }
      const all = [...q.by, ...R.sleds.filter(o => o !== q).map(o => [o.x, o.y, 34]), [s.x, s.y, 46]];
      for (let k = 0; k < 13; k++) {
        const an = aim + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.13, c = Math.cos(an), n = Math.sin(an); let clear = reach;
        for (const [ox, oy, r] of all) { const dx = ox - q.x, dy = oy - q.y, al = dx * c + dy * n; if (al > 0 && al < clear && Math.abs(dy * c - dx * n) < r) clear = al; }
        const v = Math.abs(an - aim) + (1 - clear / reach) * 2.6 + Math.abs(angDiff(q.a, an)) * 0.2; if (v < cost) { cost = v; best = an; slow = clear < reach * 0.4 ? 0.75 : 1; }
      }
    }
    if (q.fear) best += Math.sin(G.t * 7) * 0.16;
    want *= slow;
    q.v += clamp(want - q.v, -300 * dt, 250 * dt); if (q.v < 1 && !want) q.v = 0;
    const rate = (2.7 - Math.min(1, q.v / 240)) * dt, turn = q.v > 6 ? clamp(angDiff(q.a, best), -rate, rate) : 0; q.a += turn;
    q.lean += (clamp(turn / Math.max(dt, 0.001) / 1.7, -1, 1) * Math.min(1, q.v / 90) - q.lean) * Math.min(1, dt * 9);
    q.x += Math.cos(q.a) * q.v * dt; q.y += Math.sin(q.a) * q.v * dt;
    if (!g.open && q.y < g.y + 40) q.y = g.y + 40; else if (g.open && Math.abs(q.y - g.y) < 26) q.x = clamp(q.x, g.x - g.half + 14, g.x + g.half - 14);
    // eased off anything it touches (it is never stuck, and never thrown)
    for (const [ox, oy, r] of q.by || []) { const dx = q.x - ox, dy = q.y - oy, m = Math.hypot(dx, dy) || 1, w = r - 7; if (m < w) { q.x = ox + dx / m * w; q.y = oy + dy / m * w; } }
    { const dx = q.x - s.x, dy = q.y - s.y, m = Math.hypot(dx, dy) || 1; if (m < 30 && s.on) { q.x = s.x + dx / m * 30; q.y = s.y + dy / m * 30; } }
    q.x = clamp(q.x, 50, MAP_W - 50);
    const l = q.track[q.track.length - 1];
    if (q.v > 6 && (!l || Math.hypot(l.x - q.x, l.y - q.y) > 15)) { q.track.push({ x: q.x - Math.cos(q.a) * 12, y: q.y - Math.sin(q.a) * 12, t: G.t }); if (q.track.length > 160) q.track.shift(); }
    if (q.v > 60 && Math.random() < dt * 20 && vis(q.x, q.y, 40)) { const sd = Math.random() < 0.5 ? -1 : 1, r = Math.random; G.parts.push({ x: q.x - Math.cos(q.a) * 17, y: q.y - Math.sin(q.a) * 17, vx: -Math.sin(q.a) * sd * (30 + r() * 60), vy: Math.cos(q.a) * sd * (30 + r() * 60), life: 0.5, max: 0.5, r: 1.4 + r() * 2, z: r() * 5 }); }
    seat(q.front, 0); seat(q.back, 9);
  });
  if (R.wall && R.t - R.wall > 1) R.wall = 0;
}

// ---------- the giant comes for someone (what it looks like, and its clock, are raid/breach.js) ----------
// who: role ids. i: which machine they are on, -1 for someone on foot, -2 for you
// the one thing said while you wait (raid/vigil.js)
export function waitLine(R) { if (R.vigil && R.vigil.t > 4.6 && !R.told.wait) { R.told.wait = true; toast(`${N('sci')}: "They are only waiting."`); } }
function strike(who, i, build) {
  const R = G.raid, q = i >= 0 ? R.sleds[i] : i === -2 ? G.player : member(who[0]), pl = G.player;
  // it comes up on the outside of them: away from you, or, for you, on the side with more open snow
  const side = i === -1 ? -1 : i === -2 ? (pl.x > rideLane(pl.y) ? -1 : 1) : (q.side || q.x - pl.x) < 0 ? -1 : 1;
  R.strike = { who, i, you: i === -2, t: 0, build, side, wx: q.x + side * 170, wy: q.y + (i === -1 ? -40 : RIDE.far), sx: 0, sy: 0, ax: 0, ay: 0, bx: q.x, by: q.y, hit: false, pts: [], names: who.map(N) };
  R.strike.sx = R.strike.wx; R.strike.sy = R.strike.wy; warmBreach();
  R.strikes = (R.strikes || 0) + 1;
  sfx.growl(); sfx.wake(); G.shake = Math.max(G.shake, 6); buzz('medium');
}
// anything standing where it breaks through goes (never an outcrop: there are none where it does this, raid/slope.js `clear`)
function smash(x, y, r) {
  G.scenery = G.scenery.filter(o => { if (o.crag || o.hide || Math.hypot(o.x - x, o.y - y) > r) return true; crack(o.x, o.y, 6, 170); puff(o.x, o.y, 6, 110, 0.6); return false; });
}
// (on an outcrop, or nearly: the nearest place that is not. `off`: how far clear of it. Coming down on you it is right up against the rock: pressed to an outcrop is not a place to hide)
function offRock(x, y, off = 58) {
  for (const o of G.scenery) if (o.crag || o.hide) { const d = Math.hypot(x - o.x, y - o.y) || 1, m = solidR(o) + off; if (d < m) { x = o.x + (x - o.x) / d * m; y = o.y + (y - o.y) / d * m; } }
  return { x: clamp(x, 70, MAP_W - 70), y };
}
// (monsters/giant.js: it is close behind you) it goes for you
export function giantAtYou() {
  const R = G.raid; if (R.strike || R.beat || G.inside || G.radio || G.mode !== 'play' || R.t < (R.rest || 0)) return false;
  strike([], -2, RIDE.buildYou); return true;
}
// The strike at the gate is off to your left as you ride through: how far the camera leans that way for all of it to be on the
// screen, the whole of the hole it breaks out of included (sled/ride.js sledStep adds it to where you are looking)
const GATE_A = { x: 172, y: 96 };
export function gateLean() {
  const R = G.raid, b = R && R.ride && R.beat, k = R && R.strike; if (!b || !(b.kind === 'open' || (k && k.i === -1))) return 0;
  const m = member('mech'), ax = k ? k.ax || k.bx - GATE_A.x : m ? m.x - GATE_A.x : null;
  return ax == null ? 0 : clamp(ax - 116 - G.player.x + VW / 2, -130, 0);
}
function strikeStep(dt) {
  const R = G.raid, k = R.strike; if (!k) return; k.t += dt;
  const t = k.t - k.build, q = k.i >= 0 && !k.hit ? R.sleds[k.i] : null, s = G.sled, p = G.player;
  if (!k.hit) {
    // where it will land: where they will be by then. For you it is settled a moment before, and short of where you are going.
    const f = k.you ? p : q || member(k.who[0]), left = AIR.land - t;
    if (f && !(k.you && left < RIDE.fix)) {
      const a = q ? q.a : s.a, v = q ? q.v : k.you && s.on ? s.v * RIDE.lead : 0, to = offRock(f.x + Math.cos(a) * v * left, f.y + Math.sin(a) * v * left, k.you ? -4 : 58);
      const m = t < 0 ? 1 : Math.min(1, dt * (left < 0.35 ? 40 : 14)); k.bx += (to.x - k.bx) * m; k.by += (to.y - k.by) * m;
    }
    if (k.spare) { const d = Math.hypot(k.bx - p.x, k.by - p.y) || 1, c = 150; if (d < c) { const m = Math.min(1, dt * 14); k.bx += (p.x + (k.bx - p.x) / d * c - k.bx) * m; k.by += (p.y + (k.by - p.y) / d * c - k.by) * m; } }      // (you called for the pickup while it was in the air: it comes down clear of you, raid/vigil.js)
    if (q && left < 0.06) { k.bx = q.x; k.by = q.y; }
    if (t < 0) { const at = k.i === -1 ? { x: k.bx - GATE_A.x, y: k.by - GATE_A.y } : offRock(k.bx + k.side * ARC.span, k.by + 16); k.ax = at.x; k.ay = at.y; }
  }
  if (t < 0) {
    // the swelling: from behind them and to one side, quicker and quicker, to where it will break out
    const u = clamp(k.t / k.build, 0, 1), e = u * u * (3 - 2 * u); k.wx = k.sx + (k.ax - k.sx) * e; k.wy = k.sy + (k.ay - k.sy) * e;
    if (q) { q.fear = true; q.fled = Math.min(24, (q.fled || 0) + dt * 16); }
    G.shake = Math.max(G.shake, 2 + u * 5);
    const l = k.pts[k.pts.length - 1]; if (!l || Math.hypot(l.x - k.wx, l.y - k.wy) > 16) k.pts.push({ x: k.wx, y: k.wy });
    if (Math.random() < dt * 24) { const x = k.wx + (Math.random() - 0.5) * 110; crack(x, k.wy, 2, 140); puff(x, k.wy - 6, 3, 120, 0.6); }
    if (u > 0.04 && !k.said) {
      k.said = true;
      if (k.who[0] === 'mate') toast(`${N('mate')}: "Do not slow down for me!"`);
      else if (k.i >= 0) toast(`${k.names[0]}: "Get ${N('sci')} down this mountain!"`);
    }
    return;
  }
  if (!k.out) {
    k.out = true; R.holes.push({ x: k.ax, y: k.ay, t: G.t, s: 0.92 }); smash(k.ax, k.ay, 92);
    if (k.i === -1) R.gate.burst = k.ax;
    G.shake = 11; puff(k.ax, k.ay, 34, 230, 0.8); crack(k.ax, k.ay, 18, 240); sfx.growl(); noiseHit(420, 0.8, 0.45, 0.5, 'lowpass'); tone(70, 150, 0.5, 0.6, 'sawtooth'); buzz('heavy');
  }
  if (!k.hit && t >= AIR.took) {
    k.hit = true; R.holes.push({ x: k.bx, y: k.by, t: G.t, s: 1.12 }); smash(k.bx, k.by, 104);
    if (k.i === -1) { G.fix.started = false; G.fix.on = false; R.gate.broken = true; }
    for (const id of k.who) { const m = member(id); if (m) G.party.splice(G.party.indexOf(m), 1); G.lost.push(id); track('person_taken', { level: G.level.id, monster: 'giant', decoy: false }); }
    if (k.i >= 0) R.sleds.splice(k.i, 1);                  // the machine and everyone on it: gone
    G.shake = 19; puff(k.bx, k.by, 50, 280, 0.9); crack(k.bx, k.by, 30, 290); if (!k.you) sfx.caught(); sfx.thud(); noiseHit(260, 0.8, 0.7, 0.9, 'lowpass'); tone(120, 34, 0.7, 1, 'sawtooth'); buzz('heavy');
    if (k.you && G.mode === 'play') {
      const d = Math.hypot(p.x - k.bx, p.y - k.by);
      if (!k.spare && d < (s.on ? RIDE.hitSled : RIDE.hitFoot) && !G.inside) { k.got = true; const m = G.beasts.find(b => b.type === 'giant'); G.hp = 0; if (m) m.fed = true; die('caught', m || { a: 0, type: 'giant' }); }
      else if (d < 190) closeCall();
    }
    hud();
  }
  if (t < AIR.gone) G.shake = Math.max(G.shake, k.hit ? 9 * (1 - (t - AIR.land) / (AIR.gone - AIR.land)) : 3);
  if (t > AIR.end && F.playing) { R.strike = null; for (const o of R.sleds) { o.fear = false; o.fled = 0; } if (k.you) R.rest = R.t + 4; else taken(k); }
}
function taken(k) {
  const R = G.raid, [a, b] = k.names;
  R.beat = null;
  if (k.who[0] === 'mech') { note(`${a} held the gate until you were through. Then the giant leviathan broke out of the snow and came down on ${a}.`); checkpoint(1); }
  else if (k.who[0] === 'mate') { note(`The giant leviathan came down on ${a}'s snowmobile. ${a} is gone, and so is the machine.`); checkpoint(2); }
  else {
    note(`The giant leviathan took ${b ? `${a} and ${b} together` : a}. "Keep moving," says ${N('sci')}. He does not look back.`);
    lastTwo();
  }
}
function lastTwo() { note(`It is only you and ${N('sci')} now. Ride on down to the marker. From there the radio will reach the base.`); checkpoint(3); }
function checkpoint(stage) { const R = G.raid; R.stage = stage; R.beat = null; track('raid_checkpoint', { stage }); toast('Checkpoint'); hud(); }

// ---------- the gate: the mechanic gets off, and whoever was behind takes the handlebars ----------
function startGate() {
  const R = G.raid, f = member('mech'), i = sledOf('mech'), fx = G.fix;
  if (!f) { R.gate.open = true; fx.ready = true; toast('The gate is open'); checkpoint(1); return; }
  R.beat = { kind: 'toGate', t: 0 };
  R.sleds[i].to = { x: G.pad.x + 6, y: G.pad.y + 44 };
}
function offAtGate() {
  const R = G.raid, f = member('mech'), q = R.sleds[sledOf('mech')], fx = G.fix, mate = q.back;
  f.aboard = false; f.x = q.x + 12; f.y = q.y - 8; f.atJob = true; fx.started = true; fx.done = 0; fx.ready = false; sfx.door();
  q.front = mate; q.back = null; q.to = null; if (!mate) q.parked = true;
  R.beat = { kind: 'gate', t: 0 };
  note(`The gate in the snow fence is iced shut. ${N('mech')} gets off. "I can free it. When it opens, go. Do not wait for me."` + (mate ? ` ${N('mate')} takes the handlebars.` : ''));
}

// ---------- every frame (from updateRaid in descent.js) ----------
export function updateRide(dt) {
  const R = G.raid, p = G.player, s = G.sled, g = R.gate, fx = G.fix;
  G.level.loot.radio = !!R.inRange;
  g.k += ((g.open ? 1 : 0) - g.k) * Math.min(1, dt * 3);
  if (!F.playing && G.mode === 'dying' && R.strike) strikeStep(dt);      // (it has you: let it finish coming down)
  if (!F.playing) return;
  R.t += dt;
  others(dt);
  strikeStep(dt);
  if (!R.told.start && R.t > 0.6) {
    R.told.start = true;
    if (R.stage === 0) note('The camp is gone. There is a military base at the foot of the mountain, but your radio cannot reach the base from up here. Ride down the mountain to the marker, where the radio will be in range, and call them for a pickup. The giant leviathan is coming down the slope behind you. Do not stop for long.');
    else toast('Get down to the marker and call the base');
  }
  if (!R.inRange && !R.beat && R.stage >= 3 && !G.inside && Math.hypot(p.x - rideLane(RIDE.pickY), p.y - RIDE.pickY) < RIDE.rangeR) {
    R.inRange = true; G.level.loot.radio = true;
    const rb = document.getElementById('radio'); if (rb) rb.hidden = false;
    tone(1200, 0, 0.12, 0.1, 'square'); tone(1600, 0, 0.12, 0.12, 'square', 0.12); buzz('medium');
    note('You are in range. Use the Radio and call the base for a pickup. The helicopter can be with you in ten seconds.', { hi: ['radio'] });
    hud();
  }
  const b = R.beat;
  if (G.radio) { waitLine(R); return; }
  if (R.strike && R.strike.you) return;
  if (!b) {
    if (R.stage === 0 && p.y < g.y + RIDE.gateNear + 180) startGate();
    else if (R.stage === 1 && p.y < RIDE.beat2Y) { const i = sledOf('mate'); if (i < 0) checkpoint(2); else { R.beat = { kind: 'take', t: 0 }; strike(['mate'], i, RIDE.build); } }
    else if (R.stage === 2 && p.y < RIDE.beat3Y) { const i = R.sleds.findIndex(q => q.front && !q.parked); if (i < 0) lastTwo(); else { R.beat = { kind: 'take', t: 0 }; strike([R.sleds[i].front, R.sleds[i].back].filter(Boolean), i, RIDE.build); } }
  } else {
    b.t += dt;
    if (b.kind === 'toGate') { const q = R.sleds[sledOf('mech')]; if (!q || dist(q, q.to) < 20 || b.t > 5) offAtGate(); }
    else if (b.kind === 'gate') {
      const f = member('mech'); fx.on = !!f && dist(f, G.escape.workSpot()) < 8;
      if (fx.on) {
        fx.done += dt; fx.tick -= dt;
        if (fx.tick <= 0) { fx.tick = 0.3; sfx.clank(0.8); if (Math.random() < 0.4) sfx.wrench(); }
        if (fx.done >= fx.total) {
          fx.done = fx.total; fx.on = false; fx.ready = true; g.open = true; R.beat = { kind: 'open', t: 0 };
          tone(180, 90, 0.4, 0.5, 'sawtooth'); noiseHit(900, 1, 0.3, 0.5, 'lowpass'); G.shake = Math.max(G.shake, 5); buzz('medium');
          toast('The gate is open. Go!');
        }
      }
    // (as you come up to the open gate: by the time the giant lands you are through, and it is there to see beside you)
    } else if (b.kind === 'open' && (p.y < g.y - RIDE.through || (s.on && s.v > 70 && p.y < g.y + RIDE.nearly))) { R.beat = { kind: 'take', t: 0 }; strike(['mech'], -1, RIDE.buildGate); }
  }
  // nothing touches Ansel: said the first time a leviathan has thrown you both, once he is up
  if (s.hits > 0 && !R.told.pass && !s.fall && !R.strike) {
    R.told.pass = true;
    note(`The leviathan threw you both off. Then it went right past ${N('sci')} and did not touch him. ${N('sci')} did not even flinch. Get back on before the leviathan comes round again.`);
  }
  if (G.radio && !R.told.radio) {
    R.told.radio = true;
    sfx.wake(); G.shake = Math.max(G.shake, 6);
  }
}
// how fast the giant comes on, `d` behind you
export function rideSpeed(m, d) {
  const R = G.raid, s = G.sled;
  if (R.beat && (R.beat.kind === 'gate' || R.beat.kind === 'toGate')) return d > CHASE.atGate + 40 ? CHASE.off : 0;
  return d > CHASE.lag ? CHASE.catchUp : s.on ? CHASE.near : CHASE.off;
}

// ---------- drawing ----------
export function drawRideFlat() {
  const R = G.raid; if (!R || !R.ride) return;
  drawHoles(R.holes);
  const k = R.strike, b = R.beat, m = b && b.kind === 'open' && !k ? member('mech') : null;
  if (m) { drawCracks(m.x - 70, m.y + 10, Math.min(0.55, b.t * 0.16), 0.3); drawCracks(m.x, m.y + 6, Math.min(0.4, b.t * 0.12), 2); }      // (the ground is already going under the mechanic while the gate is held for you)
  if (k) drawBreachFlat(k);
  for (const q of R.sleds) { strokeTrail(q.track, 40, '104,130,166', 0.34, 11, 0, 0, false); strokeTrail(q.track, 40, '244,248,252', 0.4, 4.5, 0, 0, false); if (vis(q.x, q.y, 60)) drawSledShadow(q.x, q.y, q.a); }
}
export function drawRideUp(put) {
  const R = G.raid; if (!R || !R.ride) return;
  for (const q of R.sleds) if (vis(q.x, q.y, 80)) put(q.y, () => drawSledAt(q.x, q.y, q.a, { lean: q.lean, on: !!q.front, by: q.front, who: q.back, lift: q.v > 20 ? Math.sin(G.t * 47 + q.w * 2) * 0.35 : Math.sin(G.t * 38 + q.w) * 0.18 }));
  const k = R.strike; if (!k) return;
  if (k.t < k.build) { if (vis(k.wx, k.wy, 260)) put(k.wy, () => drawMound(k)); }
  else if (vis(k.bx, k.by, 700)) put(Math.max(k.ay, k.by) + 60, () => drawBreach(k));
}
// the other machines' headlights, and the snow the giant throws up catching them
export function rideLights(beam, pool) {
  const R = G.raid; if (!R) return;
  if (R.cine) { for (const q of R.sleds || []) if (q.lamp) beam(q.x + Math.cos(q.a) * 14, q.y + Math.sin(q.a) * 14, q.a, { reach: 330, half: 0.5, pool: 54 }, 0.85); return; }
  if (!R.ride) return;
  for (const q of R.sleds) beam(q.x + Math.cos(q.a) * 14, q.y + Math.sin(q.a) * 14, q.a, { reach: 470, half: 0.5, pool: 66 }, 0.85);
  const k = R.strike; if (!k) return;
  const t = k.t - k.build; if (t < 0) { pool(k.wx, k.wy - 20, 210, 0.5); return; }
  // (the snow it has thrown up catches the lamps: over the leap, then where it lands, going out as the cloud settles)
  const up = Math.min(1, t * 5), out = 1 - clamp((t - AIR.gone) / (AIR.end - AIR.gone), 0, 1), mx = (k.ax + k.bx) / 2;
  pool(k.ax, k.ay - 40, 240, 0.62 * up * out); pool(mx, (k.ay + k.by) / 2 - 190, 330, 0.74 * up * out); pool(k.bx, k.by - 60, 270, 0.74 * up * out);
}
export function drawRideGlow() {
  const R = G.raid; if (!R) return;
  if (R.ride) { for (const q of R.sleds) if (vis(q.x, q.y, 60)) lampGlow(q.x, q.y, q.a); }
  else if (R.cine) for (const q of R.sleds || []) if (q.lamp) lampGlow(q.x, q.y, q.a);
}
