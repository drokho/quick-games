// The lurker: a broad, pale ambusher that does not hunt at all. It lies still under the snow
// looking like one of the bumps you dig up, somewhere on the way to wherever you are going, and
// strikes at whatever WALKS past it or stands on it. Then it goes and lies in wait somewhere new,
// ahead of you again.
//   - Creeping past is safe (unless you step right on it): it feels footfalls, it does not listen.
//   - A noisemaker, a stick or a squirrel landing near one springs it at that instead.
//   - It rears before it strikes and leaps in a straight line: keep moving sideways and it misses.
//   - A bump that BREATHES (it swells and sinks, a hairline crack, a wisp of steam now and then) is one.
//   - A ground pinger (world/devices.js) shows every one of them near you for a while.
// It only grabs in its strike; like the others it can take the last of the line as it goes by.
import { sfx } from '../core/audio.js';
import { crack, puff, strokeTrail } from '../core/fx.js';
import { note } from '../core/messages.js';
import { F, G } from '../core/state.js';
import { angDiff, clamp, rand } from '../core/util.js';
import { K, Y, ctx } from '../core/view.js';
import { capTop, dome, drawJaws } from './leviathan.js';
import { NEAR_R, PACE, PLAYER_SPEED, closeCall, dropping, grab } from '../party/player.js';
import { catchWho } from '../party/losses.js';
import { monsterNear } from '../party/train.js';
import { MONSTERS } from '../registry.js';
import { clean } from '../core/look.js';
import { drawBump } from '../world/bumps.js';
import { hutAt } from '../world/buildings.js';
import { MAP_H, MAP_W } from '../world/map.js';
import { CREEP_V, bareIce } from '../world/terrain/lake.js';
import { ferrying, rider } from '../sled/ferry.js';
import { riding } from '../sled/ride.js';
import { vis } from '../core/view.js';
import { radioMarker } from '../escapes/radio.js';

export const LK = {
  wake: 76,          // you WALKING (or digging) this close wakes it; creeping does not
  touch: 24,         // this close wakes it whatever your pace: you are standing on it
  lureR: 130,        // a noisemaker, stick or squirrel this close springs it at that instead of you
  wind: 0.8,         // seconds it rears first: the crust cracks and the mound heaves (your cue to TURN aside)
  windSeen: 1.3,     // ...and this long when a ground pinger is showing it: it is slow to strike while it shows
  travel: 0.12,      // (it aims at where you will be when it lands if you keep going as you are: the rest of the rear plus about this long in the air)
  aimFor: 0.4,       // it takes aim for this long after it starts to rear, then stops turning: change direction after that and it misses
  dash: 0.3,         // seconds the strike lasts, in a straight line
  dashSpeed: 300,
  catchR: 18,        // how close its head has to get, in the strike, to grab
  daze: 2.4,         // seconds it lies still after a strike, hit or miss
  speed: 1.2,        // going to its next place it tunnels at this many times your walking speed
  ahead: [300, 470], // it lies in wait this far ahead of you, on the way to where you are heading...
  side: 80,          // ...and up to this far off the straight line
  clear: 190,        // it never settles closer to you than this
  settle: 1.7,       // seconds it takes to sink and go still (it cannot strike while it does)
  far: 800,          // left this far behind...
  farTime: 5,        // ...for this long, it moves ahead of you again
  stale: 70,         // and it moves anyway after lying this long with nobody near
  apart: 150,        // two of them never lie closer together than this
  rideWind: 0.85, rideSeen: 1.45, rideAim: 0.3, rideCatch: 13,   // how long it rears for the snowmobile (and one a ground pinger is showing), when it stops taking aim, and how near its head has to get
  rideOff: 58, rideFor: 0.86,        // it feels the machine coming: headed to pass this near it within this many seconds
  rideAhead: [900, 1500],            // how far ahead of the snowmobile it lies in wait (out of sight: it is put there)
  reach: 60,         // going for a decoy or a radio call, it strikes from this close
  breath: 3.4,       // seconds for one breath: the tell (a real bump is perfectly still)
  swell: 0.09,       // how much it swells with each breath
  steam: 5.5         // seconds between wisps of steam
};
export const windOf = m => m.windT || LK.wind;   // how long this one rears before this strike
export const LK_TRAIL_LIFE = 2.6;   // seconds its furrow stays on the snow

const RISE = { wait: 0, settle: 0.15, move: 0.8, strike: 1.25, dazed: 0.7 };   // how far its back stands out of the snow in each state
const steer = (m, x, y, rate, dt) => { m.a += clamp(angDiff(m.a, Math.atan2(y - m.y, x - m.x)), -rate * dt, rate * dt); };
const others = m => G.beasts.filter(o => o !== m && o.type === 'lurker');

// Where you are heading: the people still to find, anyone in a cocoon, a pickup that has been
// called, and the way out when there is nobody left to fetch. Nearest to you first.
function goals() {
  const p = G.player, out = [];
  if (ferrying() && rider()) return [{ x: G.pad.x, y: G.pad.y }];          // (someone behind you: you are going back)
  for (const h of G.huts) if (h.role && !h.found) out.push({ x: h.x, y: h.y + 46 });
  for (const c of G.cocoons || []) if (!c.freed) out.push({ x: c.x, y: c.y });
  const pick = radioMarker(); if (pick) out.push({ x: pick.x, y: pick.y });
  if (!out.length && G.pad) out.push({ x: G.pad.x, y: G.pad.y });
  return out.sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y));
}
const okSpot = (m, x, y) => x > 70 && x < MAP_W - 70 && y > 110 && y < MAP_H - 70 && !hutAt(x, y) && !G.huts.some(h => Math.abs(x - h.x) < 62 && Math.abs(y - h.y) < 66) && !bareIce(x, y) &&
  Math.hypot(x - G.player.x, y - G.player.y) > LK.clear && !others(m).some(o => Math.hypot((o.spot || o).x - x, (o.spot || o).y - y) < LK.apart) && !(G.pad && Math.hypot(x - G.pad.x, y - G.pad.y) < 130);
// A place to lie in wait: ahead of you on the way to one of the places you are heading for (each
// lurker takes a different one when there are several), a little off the line, and beside a real
// bump when there is one about, so that it is one bump among others.
export function ambushSpot(m) {
  const p = G.player, gs = goals(), all = G.beasts.filter(o => o.type === 'lurker'), n = all.includes(m) ? all.indexOf(m) : all.length;
  for (let i = 0; i < 40; i++) {
    const g = gs.length ? gs[(Math.max(0, n) + (i > 14 ? i : 0)) % gs.length] : { x: p.x + rand(-1, 1) * 600, y: p.y + rand(-1, 1) * 600 };
    const gd = Math.hypot(g.x - p.x, g.y - p.y) || 1, ux = (g.x - p.x) / gd, uy = (g.y - p.y) / gd;
    const ah = ferrying() ? LK.rideAhead : LK.ahead, d = Math.min(rand(ah[0], ah[1]) * (i > 25 ? 1.5 : 1), Math.max(LK.clear + 20, gd - rand(40, 110))), s = rand(-LK.side, LK.side) * (i > 20 ? 2 : 1);
    let x = p.x + ux * d - uy * s, y = p.y + uy * d + ux * s;
    // one bump among others
    let nb = null, nd = 170;
    for (const b of G.bumps) { if (b.dug) continue; const q = Math.hypot(b.x - x, b.y - y); if (q < nd) { nd = q; nb = b; } }
    if (nb && i < 20) { const a = rand(0, 6.283), r = rand(40, 64); x = nb.x + Math.cos(a) * r; y = nb.y + Math.sin(a) * r; }
    if (G.bumps.some(b => !b.dug && Math.hypot(b.x - x, b.y - y) < 34)) continue;
    if (okSpot(m, x, y) && !(ferrying() && G.started && vis(x, y, 30))) return { x, y };
  }
  // (on the snowmobile: beside any bump on the shore that you cannot see)
  if (ferrying()) for (let i = 0; i < 60 && G.bumps.length; i++) { const b = G.bumps[Math.floor(rand(0, G.bumps.length))], a = rand(0, 6.283), x = b.x + Math.cos(a) * 52, y = b.y + Math.sin(a) * 52; if (!b.dug && okSpot(m, x, y) && !vis(x, y, 30)) return { x, y }; }
  return { x: clamp(m.x + rand(-200, 200), 80, MAP_W - 80), y: clamp(m.y + rand(-200, 200), 120, MAP_H - 80) };
}

function spawn() {
  // already lying in wait somewhere on your way when the mission starts
  const m = { x: G.player.x, y: G.player.y - 400, a: rand(0, 6.283), sp: 0, pvx: 0, pvy: 0, lp: null, state: 'wait', st: 0, lay: 0, farT: 0, seen: 0, spot: null,
    wob: Math.random() * 6, breath: Math.random() * 6, steamT: rand(1, LK.steam), hist: [], trail: [], rise: 0, fed: false, close: false, closeCd: 0, calmed: 0 };
  m.type = 'lurker';
  const s = ambushSpot(m); m.x = s.x; m.y = s.y;
  return m;
}
function go(m) {
  m.state = 'move'; m.st = 0; m.spot = ambushSpot(m); m.lay = 0; m.farT = 0;
  if (ferrying() && !vis(m.x, m.y, 60) && !vis(m.spot.x, m.spot.y, 30)) { m.x = m.spot.x; m.y = m.spot.y; m.spot = null; m.state = 'wait'; m.sp = 0; m.hist = []; m.trail = []; m.rise = 0; }     // (out of sight, it is simply there: nothing under the snow keeps up with the machine)
}
// the snowmobile, not creeping, headed past close by (it is felt from further off than feet are: there has to be time to turn aside)
function passing(m) {
  const s = G.sled, dx = m.x - s.x, dy = m.y - s.y, c = Math.cos(s.a), n = Math.sin(s.a), on = dx * c + dy * n;
  return s.v > CREEP_V && on > 0 && on < 20 + s.v * LK.rideFor && Math.abs(dy * c - dx * n) < LK.rideOff;
}
function rear(m, aim) {
  m.state = 'strike'; m.st = 0; m.leapt = false; m.aim = aim; m.high = 0; m.windT = riding() && !aim ? (m.seen > 0 ? LK.rideSeen : LK.rideWind) : m.seen > 0 ? LK.windSeen : LK.wind; m.aimT = riding() && !aim ? LK.rideAim : LK.aimFor;
  m.a = Math.atan2((aim || G.player).y - m.y, (aim || G.player).x - m.x);
  m.strikes = (m.strikes || 0) + 1;      // (counted for tests)
  m.hist = []; sfx.growl(); crack(m.x, m.y, 8, 110); puff(m.x, m.y, 10, 90, 0.5); G.shake = Math.max(G.shake, 3);
  if (F.playing) G.pops.push({ x: m.x, y: m.y - 30, t: G.t, text: aim && aim !== G.player ? 'SPRUNG!' : 'UNDER THE BUMP!' });
  if (F.playing && !G.lurkerTold && (!aim || aim === G.player)) {
    G.lurkerTold = true;
    note('That bump was alive: a lurker. It lies still and strikes at whatever walks past. TURN ASIDE when a lurker rears: it strikes where you were heading. The bumps that breathe are lurkers: creep past them, go ' + (ferrying() ? 'well round' : 'round') + ', or throw something at one to spring it.');
  }
}

function update(m, dt) {
  const W = windOf(m);
  const p = G.player, playing = F.playing && !dropping();
  const dp = Math.hypot(p.x - m.x, p.y - m.y);
  if (RISE[m.state] === undefined) { m.state = 'wait'; m.st = 0; }     // (a test put it in a state it doesn't have)
  m.st += dt; m.closeCd -= dt; m.seen = Math.max(0, m.seen - dt); m.calmed = Math.max(0, m.calmed - dt);
  m.breath += dt * 6.283 / LK.breath;
  // how fast you are going, smoothed a little
  if (dt > 0 && m.lp) { const k = Math.min(1, dt * 12); m.pvx += ((p.x - m.lp.x) / dt - m.pvx) * k; m.pvy += ((p.y - m.lp.y) / dt - m.pvy) * k; if (Math.hypot(m.pvx, m.pvy) > 400) { m.pvx = 0; m.pvy = 0; } }
  m.lp = { x: p.x, y: p.y };
  let want = 0, grip = 9;
  if (m.fed) { want = 0; }
  else if (m.state === 'strike') {
    // rears up, then strikes in a straight line and lies dazed where it lands
    // (at you it aims a little ahead of the way you are going, until it locks)
    const hold = m.aimT || LK.aimFor, aim = m.aim || { x: p.x + m.pvx * (W - hold + LK.travel), y: p.y + m.pvy * (W - hold + LK.travel) };
    if (m.st < W) { if (G.mode !== 'ending' && m.st < hold) steer(m, aim.x, aim.y, riding() ? 14 : 5, dt); }
    else if (m.st < W + LK.dash) {
      if (!m.leapt) { m.leapt = true; sfx.lunge(); crack(m.x, m.y, 9, 140); G.shake = Math.max(G.shake, 4); }
      m.sp = want = LK.dashSpeed;
    } else { m.state = 'dazed'; m.st = 0; m.sp = 20; m.high = 0; puff(m.x, m.y, 10, 100, 0.5); }
  }
  else if (m.state === 'dazed') { if (m.st > LK.daze) go(m); }
  else if (m.prey && playing) {
    // a noise even it can't lie still for: a decoy sent out from the job, or you with the radio on
    const q = m.prey, dq = Math.hypot(q.x - m.x, q.y - m.y);
    m.state = 'move'; m.spot = null;
    if (dq < LK.reach && G.safe <= 0 && !(q === p && G.inside)) rear(m, q);
    else if (q === p && G.inside && dq < 120) { want = 0; }            // you are indoors: it waits outside
    else { steer(m, q.x, q.y, 3 * (m.preyTurn || 1), dt); want = PLAYER_SPEED * LK.speed * (m.preyEdge || 1); grip = 4; }
  }
  else if (m.state === 'move') {
    if (!m.spot) m.spot = ambushSpot(m);
    const d = Math.hypot(m.spot.x - m.x, m.spot.y - m.y);
    // it goes still where it is if you come close while it's on its way (never right beside you: then it keeps going)
    if (d < 12 || m.st > 30 || (playing && dp < 240 && dp > LK.clear && m.st > 3)) { m.state = 'settle'; m.st = 0; }
    else { steer(m, m.spot.x, m.spot.y, 3, dt); want = PLAYER_SPEED * LK.speed * (dp > 900 ? 1.8 : 1); grip = 4; }
  }
  else if (m.state === 'settle') { if (m.st > LK.settle) { m.state = 'wait'; m.st = 0; m.lay = 0; m.farT = 0; m.hist = []; } }
  else {
    // lying in wait, looking like a bump
    m.lay += dt;
    m.farT = dp > LK.far ? m.farT + dt : 0;
    const lure = G.lure, dl = lure ? Math.hypot(lure.x - m.x, lure.y - m.y) : 1e9;
    const walking = F.pace > PACE.quiet + 0.004 || (G.digging && !G.inside);
    if (!playing || m.calmed > 0) { /* nothing wakes it */ }
    else if (dl < LK.lureR) rear(m, { x: lure.x, y: lure.y });                                     // sprung by something thrown
    else if (!G.inside && G.safe <= 0 && (dp < LK.touch || (riding() ? passing(m) : dp < LK.wake && walking && G.started))) rear(m, null);
    else if (m.farT > LK.farTime || (m.lay > LK.stale && dp > 420)) go(m);                          // you went another way: it moves ahead of you again
    // steam: a wisp from the crack now and then
    m.steamT -= dt;
    if (m.steamT <= 0) { m.steamT = LK.steam * rand(0.8, 1.2); m.steamAt = G.t; }
  }
  m.sp += (want - m.sp) * Math.min(1, dt * grip);
  m.x += Math.cos(m.a) * m.sp * dt; m.y += Math.sin(m.a) * m.sp * dt;
  m.wob += dt * (m.state === 'move' ? 12 : 5);
  const up = RISE[m.state];
  m.rise += (up - m.rise) * Math.min(1, dt * (m.state === 'settle' ? 2.2 : 6));
  if (m.state !== 'wait') {
    const lh = m.hist[m.hist.length - 1];
    if (!lh || Math.hypot(m.x - lh.x, m.y - lh.y) > 2.5) { m.hist.push({ x: m.x, y: m.y }); if (m.hist.length > 30) m.hist.shift(); }
  }
  if (m.state === 'move') { const last = m.trail[m.trail.length - 1]; if (!last || Math.hypot(m.x - last.x, m.y - last.y) > 6) m.trail.push({ x: m.x, y: m.y, t: G.t }); }
  while (m.trail.length && G.t - m.trail[0].t > LK_TRAIL_LIFE) m.trail.shift();

  // only one that has shown itself counts as "near" (the rumble and the people's skills would give a hidden one away)
  const awake = m.state === 'strike' || m.state === 'dazed' || m.state === 'move';
  if (awake && dp < F.near) { F.near = dp; F.nearHunting = lurker.isAttacking(m); }
  if (!F.playing) return;
  if (awake) monsterNear(m, dp, lurker);
  if (m.state === 'strike' && m.st >= W && G.safe <= 0 && !m.fed) { const who = catchWho(m, riding() ? LK.rideCatch : LK.catchR); if (who) { m.hits = (m.hits || 0) + 1; grab(m, who); return; } }
  if (dp < NEAR_R && m.sp > 150 && m.closeCd <= 0 && !G.inside) m.close = true;
  else if (m.close && dp > NEAR_R + 12) { m.close = false; m.closeCd = 1.5; closeCall(); }
}

// A ground pinger has found it (world/devices.js): it shows for `secs` seconds wherever it goes.
function reveal(m, secs) { m.seen = Math.max(m.seen, secs); }
// how hidden it is: 1 lying in wait (drawn as a bump), 0 otherwise; in between while it settles
export const hiddenK = m => m.fed ? 0 : m.state === 'wait' ? 1 : m.state === 'settle' ? clamp(m.st / LK.settle, 0, 1) : 0;

// ---- drawing (the plain version: monsters/art/lurker-art.js draws the animal itself) ----
function drawTrail(m) {
  const tr = m.trail;
  if (tr.length < 2) return;
  strokeTrail(tr, LK_TRAIL_LIFE, '96,126,164', 0.3, 15, 2, 3, false);
  strokeTrail(tr, LK_TRAIL_LIFE, '250,253,255', 0.95, 11, 0, 0, false);
}
const BODY = [[10, 11], [20, 10.5], [30, 9], [40, 7], [49, 4.6]];   // [distance behind the head, size]: short and broad
function shape(m) {
  const h = m.hist, pts = [];
  let i = h.length - 1, px = m.x, py = m.y, run = 0;
  for (const [d, r] of BODY) {
    while (i >= 0) { const step = Math.hypot(px - h[i].x, py - h[i].y); if (run + step >= d) break; run += step; px = h[i].x; py = h[i].y; i--; }
    if (i < 0) { pts.push({ x: m.x - Math.cos(m.a) * d, y: m.y - Math.sin(m.a) * d, r }); continue; }
    const step = Math.hypot(px - h[i].x, py - h[i].y) || 1, f = (d - run) / step;
    pts.push({ x: px + (h[i].x - px) * f, y: py + (h[i].y - py) * f, r });
  }
  const W = windOf(m), out = m.state === 'strike' && m.st >= W, rearing = m.state === 'strike' && !out;
  const u = out ? (m.st - W) / LK.dash : 0, rise = Math.min(1.25, m.rise), hid = hiddenK(m);
  const parts = pts.map((s, n) => ({ ...s, i: n + 1 })).reverse();
  parts.push({ x: m.x + (rearing ? rand(-1.4, 1.4) : 0), y: m.y, r: 12.5, i: 0, head: true });
  for (const s of parts) {
    // as it settles its body sinks out of sight and its head becomes the bump
    s.R = s.r * (0.7 + 0.3 * rise) * 1.15 * (s.head ? 1 - hid * 0.2 : 1 - hid);
    s.h = s.R * 0.5 * rise * (s.head && rearing ? 2.4 : 1);
    s.z = out ? Math.sin(clamp(u * 1.7 - s.i * 0.13, 0, 1) * Math.PI) * 26 * (m.high || 1) : 0;
  }
  return { parts, out, rearing, rise, hid };
}
function drawFlat(m, sh) {
  if (sh.out) {
    for (const s of sh.parts) {
      if (s.z < 2) continue;
      const r = s.R * 0.9, x = s.x + 3 + s.z * 0.2, y = s.y + 5 + s.z * 0.15;
      ctx.fillStyle = `rgba(70,98,140,${0.26 * Math.min(1, s.z / 16)})`; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
    }
  }
  // the ring it can grab inside, while it's striking
  if (G.mode === 'play' && m.state === 'strike' && !clean()) {
    ctx.strokeStyle = 'rgba(200,50,40,.6)'; ctx.lineWidth = 2; ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.arc(m.x, m.y, LK.catchR + 2, 0, 7); ctx.stroke(); ctx.setLineDash([]);
  }
}
// Flat on the snow while it lies hidden: the same shadow a real bump has; and, when a pinger has
// found it, how close you can WALK (the dashed ring) and how close you can go at all (the inner one).
export function drawHiddenFlat(m, k) {
  ctx.fillStyle = `rgba(52,74,108,${0.36 * k})`;
  ctx.beginPath(); ctx.ellipse(m.x + 7, m.y + 4, 13, 7, 0.3, 0, 7); ctx.fill();
  drawSeenFlat(m);
}
export function drawSeenFlat(m) {
  if (m.seen <= 0 || G.mode !== 'play' || clean()) return;        // (in the clean look only the mark over it: drawSeenUp)
  const fade = Math.min(1, m.seen / 2), pulse = 0.55 + 0.3 * Math.sin(G.t * 6);
  ctx.strokeStyle = `rgba(190,40,60,${pulse * fade})`; ctx.lineWidth = 2.5; ctx.setLineDash([7, 6]);
  ctx.beginPath(); ctx.arc(m.x, m.y, LK.wake, 0, 7); ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = `rgba(190,40,60,${0.16 * fade})`;
  ctx.beginPath(); ctx.arc(m.x, m.y, LK.touch, 0, 7); ctx.fill();
}
// Standing up while it lies hidden: a bump like any other, except that it breathes. `k` is how
// far it has settled (1 = still).
export function drawHiddenUp(m, k) {
  const sw = 1 + LK.swell * Math.sin(m.breath) * k, gy = Y(m.y);
  ctx.save();
  ctx.translate(m.x, gy); ctx.scale(sw * (0.6 + 0.4 * k), (1 + LK.swell * 1.6 * Math.sin(m.breath)) * (0.5 + 0.5 * k)); ctx.translate(-m.x, -gy);
  drawBump(m);
  // a hairline crack across the top, where it will open
  ctx.strokeStyle = `rgba(74,98,134,${0.5 * k})`; ctx.lineWidth = 0.9; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(m.x - 6.5, gy - 8.2); ctx.lineTo(m.x - 2, gy - 9.6); ctx.lineTo(m.x + 1.5, gy - 8.9); ctx.lineTo(m.x + 6, gy - 9.8); ctx.stroke();
  ctx.restore();
  // a wisp of steam now and then
  const st = m.steamAt !== undefined ? (G.t - m.steamAt) / 1.3 : 2;
  if (st >= 0 && st < 1 && k > 0.9) {
    ctx.fillStyle = `rgba(206,222,240,${0.6 * (1 - st)})`;
    ctx.beginPath(); ctx.arc(m.x + 1 + st * 4, gy - 12 - st * 13, 1.6 + st * 4, 0, 7); ctx.arc(m.x - 2 + st * 2, gy - 10 - st * 8, 1.2 + st * 3, 0, 7); ctx.fill();
  }
  if (m.seen > 0 && G.mode === 'play') drawSeenUp(m, gy - 16);
}
// the mark over one a pinger has found
export function drawSeenUp(m, top) {
  const fade = Math.min(1, m.seen / 2), bob = Math.sin(G.t * 5) * 1.5;
  ctx.globalAlpha = fade;
  ctx.fillStyle = '#be283c'; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(m.x, top - 2 + bob); ctx.lineTo(m.x - 7, top - 15 + bob); ctx.lineTo(m.x + 7, top - 15 + bob); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#ffffff'; ctx.fillRect(m.x - 0.9, top - 13.5 + bob, 1.8, 5.2); ctx.fillRect(m.x - 0.9, top - 7 + bob, 1.8, 1.8);
  ctx.globalAlpha = 1;
}
function drawPart(m, sh, s) {
  const x = s.x, gy = Y(s.y);
  if (sh.out) {
    const cy = gy - s.z - s.R * 0.5;
    ctx.fillStyle = s.head ? '#3b3f4f' : '#aab2bd'; ctx.beginPath(); ctx.arc(x, cy, s.R * (s.head ? 1.2 : 0.95), 0, 7); ctx.fill();
    return;
  }
  ctx.globalAlpha = 0.55 + 0.45 * Math.min(1, sh.rise);
  dome(x, s.y, s.R, s.h);
  ctx.globalAlpha = 1;
  if (s.head && m.state === 'dazed') {
    ctx.fillStyle = '#f2c230';
    for (let i = 0; i < 3; i++) { const a = G.t * 4 + i * 2.1; ctx.beginPath(); ctx.arc(x + Math.cos(a) * 12, gy - capTop(s.R, s.h) - 12 + Math.sin(a) * 4, 1.8, 0, 7); ctx.fill(); }
  }
}
// its arrow at the edge of the screen: none while it lies hidden (unless a pinger has found it)
function marker(m) {
  const striking = m.state === 'strike';
  if (hiddenK(m) > 0.5 && m.seen <= 0) return null;
  return { x: m.x, y: m.y, color: striking || m.seen > 0 ? '#b3261e' : '#3b3f4f', letter: 'L', id: 'beast', danger: striking || (m.seen > 0 && m.state === 'wait'), alert: striking };
}

export const lurker = {
  id: 'lurker', name: 'Lurker',
  spawn, update, reveal,
  isAttacking: m => m.state === 'strike',
  isChasing: m => m.state === 'strike',
  isAfterYou: m => m.state === 'strike' && (!m.aim || m.aim === G.player),
  headR: 14, rams: m => m.state === 'strike' || (!!m.prey && !(m.prey === G.player && G.inside)),
  daze(m) { if (m.state === 'wait' || m.state === 'settle') { m.calmed = Math.max(m.calmed, 2.5); return; } m.state = 'dazed'; m.st = 0; m.sp = 0; m.close = false; },
  standDown(m) { if (m.state !== 'wait' && m.state !== 'settle') { m.state = 'dazed'; m.st = 0; } m.calmed = 99; },
  snapAt(m, x, y, tx, ty) {
    m.x = x; m.y = y; m.hist = []; m.trail = []; m.a = Math.atan2(ty - y, tx - x); m.aim = { x: tx, y: ty };
    m.state = 'strike'; m.windT = LK.wind; m.st = LK.wind * 0.4; m.leapt = false; m.high = 2.2; m.fed = false; m.rise = 1;
    sfx.growl(); crack(x, y, 10, 140);
  },
  calm(m) { m.fed = false; m.state = 'wait'; m.st = 0; m.close = false; m.calmed = 99; },
  marker, shape, drawTrail, drawFlat,
  warn: m => m.state !== 'strike' ? [] : [{ x: m.x, y: m.y, r: LK.catchR + 2, k: m.st < windOf(m) ? 0.4 + 0.6 * m.st / windOf(m) : 0.6, up: 0, seed: 2.2 }],      // (monsters/heave.js; it rears up by itself)
  drawUpright(m, sh, put) {
    if (sh.hid >= 1) { put(m.y, () => drawHiddenUp(m, 1)); return; }
    for (const s of sh.parts) put(s.y + (s.head ? 0.5 : 0), () => drawPart(m, sh, s));
  },
  drawTag() {},
  drawCatch: j => drawJaws(j)
};
MONSTERS.lurker = lurker;
