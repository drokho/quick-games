// The tracker: a narrow, fast thing under the snow that hunts by FOOTPRINTS, not by sound.
// It finds fresh prints and follows the trail to whoever made them, faster the fresher the trail.
// Standing still or creeping doesn't shake it: your prints are still there. What does:
//   - bare ice (no prints: see world/terrain/lake.js), or anywhere else you leave none
//   - a building: your prints stop at the door, and it circles there until it gives up
//   - getting far enough ahead that the trail goes cold (TR.cold seconds old)
// At the end of the trail, if you're standing there, it rears up and bursts out at you: step aside.
// It only grabs in that burst. Noisemakers, sticks and squirrels mean nothing to it.
import { sfx } from '../core/audio.js';
import { crack, puff, strokeTrail } from '../core/fx.js';
import { note } from '../core/messages.js';
import { F, G } from '../core/state.js';
import { angDiff, clamp, dist, rand } from '../core/util.js';
import { K, Y, ctx } from '../core/view.js';
import { capTop, dome, drawJaws, makeBeast } from './leviathan.js';
import { NEAR_R, PLAYER_SPEED, closeCall, dropping, grab } from '../party/player.js';
import { catchWho } from '../party/losses.js';
import { monsterNear, partyEdge } from '../party/train.js';
import { MONSTERS } from '../registry.js';
import { clean } from '../core/look.js';
import { MAP_H, MAP_W } from '../world/map.js';
import { ferrying } from '../sled/ferry.js';
import { cutAcross, riding } from '../sled/ride.js';

export const TR = {
  speedFresh: 1.3,   // on a trail just laid it moves this many times your walking speed...
  speedOld: 0.85,    // ...and on one about to go cold, this
  fresh: 2,          // seconds: prints younger than this are "just laid"
  cold: 6.5,         // seconds: prints older than this it can't smell (they still show on the snow a little longer)
  sense: 300,        // searching, it picks up prints within this distance of its head
  nose: 44,          // prints this close to its head count as reached
  gap: 125,          // the next print farther off than this: the trail is broken
  find: 150,         // while circling where a trail ended, it picks one up again only this close...
  circle: 5,         // ...for this many seconds, and then gives up
  blind: 5,          // after giving up it searches without smelling anything for this long
  reach: 48,         // once it's this close to you it bursts out
  wind: 0.45,        // seconds it rears up first, turning to face you (your cue to step ASIDE: walking straight on isn't enough)
  dash: 0.4,         // seconds the burst lasts, in a straight line
  lock: 0.15,        // it stops turning this long before it leaps: move aside then and it goes past
  dashSpeed: 330,
  daze: 2.2,         // seconds it lies still after a burst, hit or miss
  prowl: 62,         // how fast it searches
  near: 150, far: 380, // searching, it circles this far from you
  comeBack: 640,     // farther off than this it comes straight back
  catchR: 17,        // how close its head has to get, in the burst, to grab you
  turn: 3.1,         // radians a second on a trail
  // after the snowmobile (its track is a trail like any other: G.prints with `m`)
  sledFresh: 206, sledOld: 150,   // how fast it follows the track, just laid and about to go cold (the machine does 240, 211 with someone behind you)
  loop: 260,         // a track that crosses itself after at least this much riding sends it round in circles...
  cross: 30,         // ...where the two parts of it are this close...
  dizzy: 3.6         // ...for this many seconds, and then it has to look for you again
};
export const TR_TRAIL_LIFE = 3.2;   // seconds its furrow stays on the snow

function spawn(far) {
  const b = makeBeast(far);       // a place about that far from you, on the map
  return { x: b.x, y: b.y, a: b.a, sp: TR.prowl, state: 'seek', st: 0, blind: 3, lastT: -1, lost: null, wp: null, wt: 0,
    wob: Math.random() * 6, hist: [], trail: [], rise: 0.4, fed: false, close: false, closeCd: 0, told: false };
}

// the first of your prints laid after time t (they're kept oldest first), or null
const printAfter = t => { const P = G.prints; for (let i = 0; i < P.length; i++) if (P[i].t > t) return P[i]; return null; };
// the freshest print it can smell within r of its head, laid after time t
function freshestNear(m, r, t) {
  const P = G.prints;
  for (let i = P.length - 1; i >= 0; i--) {
    const q = P[i];
    if (q.t <= t || G.t - q.t > TR.cold) break;
    if (Math.hypot(q.x - m.x, q.y - m.y) < r) return q;
  }
  return null;
}
const steer = (m, x, y, rate, dt) => { m.a += clamp(angDiff(m.a, Math.atan2(y - m.y, x - m.x)), -rate * dt, rate * dt); };

function loseTrail(m) {
  m.state = 'circle'; m.st = 0; m.lost = { x: m.x, y: m.y }; m.wp = null;
  if (F.playing) G.pops.push({ x: m.x, y: m.y - 26, t: G.t, text: 'TRAIL LOST', gold: true });
}

// After the snowmobile it takes the track in the order it was laid. Where the track crosses itself it cannot tell which way you
// went last: round and round it goes.
function followTrack(m, P) {
  let i = P.findIndex(q => q.t > m.lastT); if (i < 0) return;
  for (let n = 0; n < 6 && i < P.length; n++, i++) {
    const q = P[i]; if (Math.hypot(q.x - m.x, q.y - m.y) >= TR.nose) { if (!m.joining) return; continue; }
    m.lastT = q.t; m.joining = false;
    for (let j = 0, far = Math.ceil(TR.loop / 26); j < P.length; j++) if (Math.abs(j - i) >= far && q.m && P[j].m && Math.hypot(P[j].x - q.x, P[j].y - q.y) < TR.cross) {
      m.state = 'circle'; m.st = 0; m.dizzy = G.t + TR.dizzy; m.lost = { x: q.x, y: q.y }; m.wp = null; m.lastT = G.t; m.loops = (m.loops || 0) + 1;
      G.pops.push({ x: m.x, y: m.y - 26, t: G.t, text: 'GOING IN CIRCLES', gold: true, long: true }); return;
    }
  }
}
// A trail sweeper has wiped your prints (world/devices.js): it loses the trail where it is and smells nothing for a while.
function loseScent(m, blind) {
  if (m.state === 'trail' && !m.prey) loseTrail(m);
  if (m.state !== 'burst' && m.state !== 'dazed') m.blind = Math.max(m.blind, blind);
}

function update(m, dt) {
  const p = G.player, playing = F.playing && !dropping();
  const dp = Math.hypot(p.x - m.x, p.y - m.y);
  m.st += dt; m.blind = Math.max(0, m.blind - dt); m.closeCd -= dt;
  let want = TR.prowl, grip = 3.5;
  if (m.fed) { want = 0; grip = 9; }
  else if (m.state === 'burst') {
    // rears up, then bursts out in a straight line and lies dazed where it lands
    const aim = m.aim || p;   // you, or a decoy it was sent after
    if (m.st < TR.wind) { want = 0; grip = 12; if (G.mode !== 'ending' && m.st < TR.wind - TR.lock) steer(m, aim.x, aim.y, 2.6, dt); }
    else if (m.st < TR.wind + TR.dash) {
      if (!m.leapt) { m.leapt = true; sfx.lunge(); crack(m.x, m.y, 9, 140); G.shake = Math.max(G.shake, 4); }
      m.sp = want = TR.dashSpeed;
    } else { m.state = 'dazed'; m.st = 0; m.sp = 20; want = 0; m.high = 0; m.lastT = G.t; puff(m.x, m.y, 10, 100, 0.5); }
  }
  else if (m.state === 'dazed') { want = 0; grip = 9; if (m.st > TR.daze) { m.state = 'seek'; m.st = 0; m.blind = 1; } }
  else if (m.prey && playing) {
    // a noise even it can't ignore: a decoy sent out from the job, or you with the radio on
    // (party/losses.js, escapes/radio.js). It goes straight there and bursts out when it arrives.
    const q = m.prey, dq = Math.hypot(q.x - m.x, q.y - m.y);
    m.state = 'trail'; m.joining = false; m.lastT = G.t;
    if (dq < TR.reach && G.safe <= 0 && !(q === p && G.inside)) { m.state = 'burst'; m.st = 0; m.leapt = false; m.aim = q; want = 0; sfx.growl(); }
    else { steer(m, q.x, q.y, TR.turn * (m.preyTurn || 1), dt); want = PLAYER_SPEED * TR.speedFresh * (m.preyEdge || 1); grip = 4; }
  }
  else if (m.state === 'trail' && playing) {
    // everything within a nose of its head is behind it now
    const P = G.prints, sled = P.length && P[P.length - 1].m;
    if (sled) followTrack(m, P); else
    for (let i = P.length - 1; i >= 0 && P[i].t > m.lastT; i--) if (Math.hypot(P[i].x - m.x, P[i].y - m.y) < TR.nose) { m.lastT = P[i].t; m.joining = false; break; }
    const next = printAfter(m.lastT);
    if (m.state === 'circle') { /* sent round in circles by a track that crosses itself */ want = 74; }
    else if (!G.inside && dp < TR.reach && G.safe <= 0) { m.state = 'burst'; m.st = 0; m.leapt = false; m.aim = null; want = 0; sfx.growl(); }   // it has caught up with you
    else if (!next) {
      // the end of the trail. If you're standing at it, it has you; if you've gone (inside, or over bare ice), it hasn't.
      if (!G.inside && dp < TR.gap && !(G.sweep > 0)) {   // (a trail sweeper running: there is nothing to follow)
        steer(m, p.x, p.y, TR.turn, dt); want = riding() ? TR.sledFresh : PLAYER_SPEED * TR.speedFresh * partyEdge();
      } else loseTrail(m);
    } else if (m.joining && G.t - next.t <= TR.cold) {
      // it has smelled a print some way off and is making for it: the trail starts there
      steer(m, next.x, next.y, TR.turn, dt); want = next.m ? TR.sledFresh : PLAYER_SPEED * TR.speedFresh * partyEdge(); grip = 4;
      if (Math.hypot(next.x - m.x, next.y - m.y) < TR.nose) m.joining = false;
    } else if (Math.hypot(next.x - m.x, next.y - m.y) > TR.gap || G.t - next.t > TR.cold) loseTrail(m);
    else {
      steer(m, next.x, next.y, TR.turn, dt);
      const age = G.t - next.t, k = clamp((age - TR.fresh) / (TR.cold - TR.fresh), 0, 1);
      want = next.m ? TR.sledFresh + (TR.sledOld - TR.sledFresh) * k : PLAYER_SPEED * (TR.speedFresh + (TR.speedOld - TR.speedFresh) * k) * partyEdge(); grip = 4;
    }
  }
  else {
    if (m.state === 'trail') { m.state = 'seek'; m.st = 0; }
    // searching: circling where the trail ended, or prowling the snow around you. Either way it's
    // sniffing for prints: the freshest one close enough puts it back on a trail.
    const circling = m.state === 'circle';
    const q = playing && m.blind <= 0 && !(circling && G.t < (m.dizzy || 0)) ? freshestNear(m, circling ? TR.find : TR.sense, circling ? m.lastT : -1) : null;
    if (q) {
      m.state = 'trail'; m.st = 0; m.lastT = q.t - 0.001; m.joining = true; sfx.growl();
      G.pops.push({ x: m.x, y: m.y - 26, t: G.t, text: 'ON YOUR TRAIL' });
      if (!G.trackerTold) { G.trackerTold = true; note(ferrying() ? 'The tracker is on your trail. It follows the marks the snowmobile leaves, not the noise, and it is nearly as fast as you are.\n\nRide a loop and cross your own track: the tracker goes round in circles. It loses you on bare ice too, and in a building.' : "The tracker has found your footprints. Standing still won't shake it. Break your trail: cross bare ice, or go into a building and wait."); }
    } else if (circling) {
      if (m.st > (m.dizzy > G.t - 1 ? TR.dizzy : TR.circle)) { m.state = 'seek'; m.st = 0; m.blind = TR.blind; m.wp = null; }
      else {
        m.wt -= dt;
        if (!m.wp || m.wt <= 0 || Math.hypot(m.wp.x - m.x, m.wp.y - m.y) < 14) { const a = rand(0, 6.283), r = rand(20, 60); m.wp = { x: m.lost.x + Math.cos(a) * r, y: m.lost.y + Math.sin(a) * r }; m.wt = rand(0.8, 1.6); }
        steer(m, m.wp.x, m.wp.y, 3.4, dt); want = 74;
      }
    } else {
      const e = 46;
      m.wt -= dt;
      if (ferrying() && dp > 1400 && playing) cutAcross(m);
      if (dp > TR.comeBack) { steer(m, p.x, p.y, 1.6, dt); want = riding() ? TR.sledFresh : dp > 1100 ? 170 : 120; m.wp = null; }
      else {
        if (!m.wp || m.wt <= 0 || Math.hypot(m.wp.x - m.x, m.wp.y - m.y) < 20 || Math.hypot(m.wp.x - p.x, m.wp.y - p.y) > TR.far + 140) {
          const a = rand(0, 6.283), r = rand(TR.near, TR.far);
          m.wp = { x: clamp(p.x + Math.cos(a) * r, e, MAP_W - e), y: clamp(p.y + Math.sin(a) * r, e, MAP_H - e) }; m.wt = rand(3, 6);
        }
        steer(m, m.wp.x, m.wp.y, 1.9, dt);
      }
    }
  }
  m.sp += (want - m.sp) * Math.min(1, dt * grip);
  m.x += Math.cos(m.a) * m.sp * dt; m.y += Math.sin(m.a) * m.sp * dt;
  m.wob += dt * (m.state === 'trail' ? 15 : m.state === 'circle' ? 11 : 6);
  const up = { seek: 0.5, circle: 0.8, trail: 0.95, burst: 1.25, dazed: 0.7 }[m.state];
  m.rise += (up - m.rise) * Math.min(1, dt * 5);
  const lh = m.hist[m.hist.length - 1];
  if (!lh || Math.hypot(m.x - lh.x, m.y - lh.y) > 2.5) { m.hist.push({ x: m.x, y: m.y }); if (m.hist.length > 40) m.hist.shift(); }
  const last = m.trail[m.trail.length - 1];
  if (!last || Math.hypot(m.x - last.x, m.y - last.y) > 6) m.trail.push({ x: m.x, y: m.y, t: G.t });
  while (m.trail.length && G.t - m.trail[0].t > TR_TRAIL_LIFE) m.trail.shift();
  // sniffing: little puffs of snow from its nose while it's on a trail
  if (m.state === 'trail' && dp < 700 && Math.random() < dt * 9) G.parts.push({ x: m.x + Math.cos(m.a) * 12, y: m.y + Math.sin(m.a) * 12, vx: rand(-30, 30), vy: rand(-30, 30), life: 0.35, max: 0.35, r: rand(1, 2.2) });

  if (dp < F.near) { F.near = dp; F.nearHunting = tracker.isAttacking(m); }
  if (!F.playing) return;
  monsterNear(m, dp, tracker);     // anyone with a skill for when one closes in
  // it grabs only in its burst: you, or a decoy it was sent after (never the line behind you: they can't step aside)
  if (m.state === 'burst' && m.st >= TR.wind && G.safe <= 0 && !m.fed) { const who = catchWho(m, TR.catchR); if (who) { grab(m, who); return; } }
  if (dp < NEAR_R && m.sp > 150 && m.closeCd <= 0 && !G.inside) m.close = true;
  else if (m.close && dp > NEAR_R + 12) { m.close = false; m.closeCd = 1.5; closeCall(); }
}

// ---- drawing ----
// Your footprints light up faintly red while it's following them (called from render.js, whether or
// not the tracker itself is on the screen).
export function drawTrackedPrints() {
  if (G.mode !== 'play' || clean()) return;       // (in the clean look the arrow says it is on your trail)
  let from = Infinity;
  for (const m of G.beasts) if (m.type === 'tracker' && m.state === 'trail') from = Math.min(from, m.lastT);
  if (from === Infinity) return;
  const pulse = 0.5 + 0.25 * Math.sin(G.t * 7);
  for (const q of G.prints) {
    if (q.t <= from) continue;
    const k = clamp(1 - (G.t - q.t) / TR.cold, 0, 1);
    ctx.fillStyle = `rgba(214,60,40,${pulse * k})`;
    ctx.beginPath(); ctx.ellipse(q.x, q.y, 5.2, 3.2, q.a, 0, 7); ctx.fill();
  }
}
// the thin furrow it leaves
function drawTrail(m) {
  const tr = m.trail;
  if (tr.length < 2) return;
  strokeTrail(tr, TR_TRAIL_LIFE, '96,126,164', 0.34, 9, 2, 3, false);
  strokeTrail(tr, TR_TRAIL_LIFE, '250,253,255', 0.95, 6.5, 0, 0, false);
  strokeTrail(tr, TR_TRAIL_LIFE, '110,70,50', 0.5, 1.4, 0, 0, false);
}
const BODY = [[9, 8.5], [18, 8], [27, 7.5], [36, 7], [45, 6.2], [54, 5.2], [62, 4]];   // [distance behind the head, size]: long and narrow
function shape(m) {
  const h = m.hist, pts = [];
  let i = h.length - 1, px = m.x, py = m.y, run = 0;
  for (const [d, r] of BODY) {
    while (i >= 0) { const step = Math.hypot(px - h[i].x, py - h[i].y); if (run + step >= d) break; run += step; px = h[i].x; py = h[i].y; i--; }
    if (i < 0) { pts.push({ x: m.x - Math.cos(m.a) * d, y: m.y - Math.sin(m.a) * d, r }); continue; }
    const step = Math.hypot(px - h[i].x, py - h[i].y) || 1, f = (d - run) / step;
    pts.push({ x: px + (h[i].x - px) * f, y: py + (h[i].y - py) * f, r });
  }
  const out = m.state === 'burst' && m.st >= TR.wind, rearing = m.state === 'burst' && !out;
  const u = out ? (m.st - TR.wind) / TR.dash : 0, rise = Math.min(1.25, m.rise);
  const parts = pts.map((s, n) => ({ ...s, i: n + 1 })).reverse();
  // its head sweeps from side to side along your prints as it sniffs
  const sweep = m.state === 'trail' || m.state === 'circle' ? Math.sin(m.wob) * 5 : 0;
  parts.push({ x: m.x - Math.sin(m.a) * sweep + (rearing ? rand(-1.2, 1.2) : 0), y: m.y + Math.cos(m.a) * sweep, r: 10.5, i: 0, head: true });
  for (const s of parts) {
    s.R = s.r * (0.7 + 0.3 * rise) * 1.15;
    s.h = s.R * 0.5 * rise * (s.head && rearing ? 2.3 : 1);
    s.z = out ? Math.sin(clamp(u * 1.7 - s.i * 0.11, 0, 1) * Math.PI) * 34 * (m.high || 1) : 0;
  }
  return { parts, out, rearing, rise };
}
function drawFlat(m, sh) {
  if (sh.out) {
    for (const s of sh.parts) {
      if (s.z < 2) continue;
      const r = s.R * 0.9, x = s.x + 3 + s.z * 0.2, y = s.y + 5 + s.z * 0.15;
      ctx.fillStyle = `rgba(70,98,140,${0.26 * Math.min(1, s.z / 16)})`; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
    }
  } else {
    ctx.lineCap = 'round'; ctx.strokeStyle = `rgba(244,248,251,${0.9 * Math.min(1, sh.rise)})`;
    for (let i = 1; i < sh.parts.length; i++) { const a = sh.parts[i - 1], c = sh.parts[i]; ctx.lineWidth = (a.R + c.R) * 0.9; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(c.x, c.y); ctx.stroke(); }
  }
  // the ring it can grab inside, while it's bursting out
  if (G.mode === 'play' && m.state === 'burst' && !clean()) {
    ctx.strokeStyle = 'rgba(200,50,40,.6)'; ctx.lineWidth = 2; ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.arc(m.x, m.y, TR.catchR + 2, 0, 7); ctx.stroke(); ctx.setLineDash([]);
  }
}
function drawPart(m, sh, s) {
  const x = s.x, gy = Y(s.y), pa = Math.atan2(Math.sin(m.a) * K, Math.cos(m.a));
  if (sh.out) {
    // out of the snow: a slim rust-dark body
    const cy = gy - s.z - s.R * 0.5;
    if (!s.head) {
      ctx.fillStyle = '#4b332a'; ctx.beginPath(); ctx.arc(x, cy, s.R * 0.95, 0, 7); ctx.fill();
      ctx.fillStyle = '#6b4a3a'; ctx.beginPath(); ctx.arc(x - s.R * 0.25, cy - s.R * 0.3, s.R * 0.4, 0, 7); ctx.fill();
      return;
    }
    const R = s.R * 1.25;
    ctx.save(); ctx.translate(x, cy); ctx.rotate(pa); ctx.scale(1.5, 0.85);
    ctx.fillStyle = '#4b332a'; ctx.beginPath(); ctx.arc(0, 0, R, 0.5, Math.PI * 2 - 0.5); ctx.lineTo(R * 0.1, 0); ctx.fill();
    ctx.fillStyle = '#eef3f8';
    for (const sd of [-1, 1]) for (let i = 0; i < 3; i++) { const t0 = 0.35 + i * 0.25, x0 = R * (0.1 + t0 * 0.8), y0 = sd * R * 0.5 * t0; ctx.beginPath(); ctx.moveTo(x0 - 2, y0); ctx.lineTo(x0 + 2, y0); ctx.lineTo(x0, y0 - sd * 4); ctx.fill(); }
    ctx.restore();
    return;
  }
  ctx.globalAlpha = 0.55 + 0.45 * Math.min(1, sh.rise);
  dome(x, s.y, s.R, s.h);
  ctx.globalAlpha = 1;
  if (!s.head) {
    // a row of small rust bristles down its back while it's on a trail
    if (m.state === 'trail' || m.state === 'burst') {
      const top = gy - capTop(s.R, s.h);
      ctx.strokeStyle = '#8a3b1c'; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x, top + 3); ctx.lineTo(x - Math.cos(m.a) * 3, top - 5); ctx.stroke();
    }
    return;
  }
  // its nose: a long rust-coloured snout always poking out of the front of the mound, nostrils flaring
  const fx = Math.cos(pa), fy = Math.sin(pa), cx = x + fx * s.R * 0.8, cy = gy - s.h * 0.35 + fy * s.R * K * 0.8;
  const len = sh.rearing ? 17 : 12 + Math.abs(Math.sin(m.wob * 0.8)) * 3;
  ctx.fillStyle = '#8a3b1c';
  ctx.beginPath(); ctx.moveTo(cx + fx * len, cy + fy * len); ctx.lineTo(cx - fy * 4.5, cy + fx * 4.5 - 1.5); ctx.lineTo(cx + fy * 4.5, cy - fx * 4.5 - 1.5); ctx.fill();
  ctx.fillStyle = '#2a1710';
  ctx.beginPath(); ctx.arc(cx + fx * (len - 3) - fy * 1.6, cy + fy * (len - 3) + fx * 1.6 - 1, 1.2, 0, 7); ctx.arc(cx + fx * (len - 3) + fy * 1.6, cy + fy * (len - 3) - fx * 1.6 - 1, 1.2, 0, 7); ctx.fill();
  if (m.state === 'dazed') {
    // seeing stars
    ctx.fillStyle = '#f2c230';
    for (let i = 0; i < 3; i++) { const a = G.t * 4 + i * 2.1; ctx.beginPath(); ctx.arc(x + Math.cos(a) * 12, gy - s.h - 12 + Math.sin(a) * 4, 1.8, 0, 7); ctx.fill(); }
  }
}
function marker(m) {
  const on = m.state === 'trail' || m.state === 'burst';
  return { x: m.x, y: m.y, color: on ? '#c2571a' : '#7a6a58', letter: 'T', id: 'beast', danger: on, alert: on };
}

export const tracker = {
  id: 'tracker', name: 'Tracker',
  spawn, update, loseScent,
  isAttacking: m => m.state === 'trail' || m.state === 'burst',     // on your trail, or bursting out
  isChasing: m => m.state === 'trail' || (m.state === 'burst' && m.st < TR.wind),
  isAfterYou: m => m.state === 'trail',
  // running into a building (walls.js). Not when you've gone indoors: it loses the trail at the door instead.
  headR: 12, rams: m => m.state === 'burst' || (!!m.prey && !(m.prey === G.player && G.inside)) || (m.state === 'trail' && !G.inside),
  daze(m) { m.state = 'dazed'; m.st = 0; m.sp = 0; m.close = false; m.lastT = G.t; },
  standDown(m) { m.state = 'dazed'; m.st = 0; },
  snapAt(m, x, y, tx, ty) {
    m.x = x; m.y = y; m.hist = []; m.trail = []; m.a = Math.atan2(ty - y, tx - x);
    m.state = 'burst'; m.st = TR.wind * 0.4; m.leapt = false; m.high = 2.2; m.fed = false; m.rise = 1;
    sfx.growl(); crack(x, y, 10, 140);
  },
  calm(m) { m.fed = false; m.state = 'seek'; m.close = false; m.blind = 99; },
  marker, shape, drawTrail, drawFlat,
  // the snow over it while it gathers itself to burst out, and round its head as it does (monsters/heave.js)
  warn: m => m.state !== 'burst' ? [] : [{ x: m.x, y: m.y, r: TR.catchR + 2, k: m.st < TR.wind ? 0.4 + 0.6 * m.st / TR.wind : 0.6, up: m.st < TR.wind ? 0.7 : 0, seed: 1.1 }],
  drawUpright(m, sh, put) { for (const s of sh.parts) put(s.y + (s.head ? 0.5 : 0), () => drawPart(m, sh, s)); },
  drawTag() {},
  drawCatch: j => drawJaws(j)
};
MONSTERS.tracker = tracker;
