// The leviathan: a long thing under the snow that hunts by sound.
import { sfx } from '../core/audio.js';
import { toast } from '../core/messages.js';
import { TRAIL_BANDS, crack, drawSlab, puff, slab, slabPath, strokeTrail } from '../core/fx.js';
import { F, G } from '../core/state.js';
import { angDiff, clamp, dist, rand } from '../core/util.js';
import { PING_HARK, SWEEP_SLOW, SWEEP_SLOWED } from '../world/devices.js';
import { K, Y, ctx } from '../core/view.js';
import { prefersPlayer } from './noise.js';
import { catchWho } from '../party/losses.js';
import { NEAR_R, PLAYER_SPEED, closeCall, dropping, grab } from '../party/player.js';
import { monsterNear, partyEdge, partyShows } from '../party/train.js';
import { MONSTERS } from '../registry.js';
import { clean } from '../core/look.js';
import { EARLY } from './alert.js';
import { DIG_HEAR } from '../world/bumps.js';
import { MAP_H, MAP_W } from '../world/map.js';
import { WAIT, keepOff, vigilSwim, waiting } from '../raid/vigil.js';
import { LAKE, bareIce } from '../world/terrain/lake.js';
import { easeChase, easeReact } from '../sled/ease.js';
import { SLED, sledHunt } from '../sled/ride.js';

export const CATCH_R = 14;           // how close its head has to get to grab someone
export const TRAIL_LIFE = 5.5;       // seconds a tunnel ridge stays visible
// Lurking: when it loses you it doesn't leave. It prowls the snow around you, on the screen or
// just off it. It still only grabs when it's attacking, so one prowling past does nothing.
export const LURK = {
  near: 100, far: 300,        // it prowls in a ring this far from you...
  close: 0.4,                 // ...and this share of the time it cuts in much closer (60 to 130), right past you
  speed: 62,                  // how fast it prowls
  comeBack: 480               // farther off than this it stops prowling and comes straight back
};
export const FIGHT = {               // (exposed as __F)
  speed: 112,                 // how fast one goes for the fixing noise (slower than it hunts you: the trip back is your repair time)
  rest: 2,                    // during the fight, one that has lost you stays deaf this long before the fixing draws it back
  chase: 6                    // during the fight, one that has chased you this long without a catch gives up and goes back for the fixing noise
};
export const DRIFT_AFTER = 12;       // seconds into a run before the first leviathan comes looking for you
export const LUNGE_FROM = 4;         // people found before it starts lunging (the whole team)
export const LUNGE_WIND = 0.42;      // seconds it rears up before a lunge (your cue to step aside)
export const LUNGE_TIME = 0.3;       // seconds the lunge lasts
export const LUNGE_SPEED = 320;
export const LUNGE_EVERY = 5;        // seconds between lunges
export const SECOND_SPEED = 1;    // ...and how fast it hunts compared with the first (a little slower, so two aren't twice the trouble)
// How it hunts, by how many of the team you've found (0 to 4; a level with more or fewer people
// is spread over the same five steps, see curvePos). It is always a little faster than
// you in a straight line, so you can't simply walk away from it: you stop, hide, use a speed boost or throw a
// noisemaker. Early on it's fair because it reacts slowly, turns wide and guesses badly. Finding
// people makes it only a little faster; most of the extra pressure is better guessing, quicker
// reactions, the second leviathan (SECOND_BEAST_AT) and lunges (LUNGE_FROM).
export const CURVE = {
  speed:  [1.10, 1.13, 1.16, 1.20, 1.25],   // its hunting speed, as a multiple of your normal walking speed
  turn:   [1.35, 1.42, 1.50, 1.58, 1.66],   // how sharply it turns, radians a second
  react:  [0.70, 0.64, 0.58, 0.52, 0.46],   // the beat before it comes after you, seconds
  guess:  [0.50, 0.46, 0.42, 0.38, 0.34],   // (not used since it stopped guessing: see STRIKE. Kept so a level's tuning that names it still loads)
  listen: [1.6, 1.5, 1.4, 1.3, 1.2],        // how long it stops to listen, seconds
  rest:   [2.2, 2, 1.8, 1.6, 1.4]           // after it gives up listening it is deaf for this long: a short window to get moving
};
// When you go quiet it goes to the EXACT spot it last heard you (no guessing, no miss), comes up
// there and takes anyone still within `strike` of the spot, then quarters the snow close round it.
// So stopping dead does not save you: you have to drop to a creep and get clear of the spot
// before it arrives (a creep covers about 30 units a second).
export const STRIKE = {
  r: 24,          // how near the spot you are caught when it comes up
  time: 0.3,      // seconds the strike lasts
  sweeps: 2,      // then it makes this many passes...
  spread: 42,     // ...to points this near the spot
  pace: 0.6       // ...at this share of its hunting speed
};
export const TUNE = { deaf: 18, wander: 66, grip: 2,
  grabDaze: 1.2,  // after a grab it is stunned this long on top of its usual listening
  dazed: 0.7 };   // after a noisemaker it only rests this share of its usual time (they buy seconds, not a free walk)

export const found = () => Math.min(G.party.length, 4);
// Where a mission is on the curve: 0 with nobody found, 4 with everyone, however many people the
// level has (3, 5, 6...). With four people it is exactly the number found, as the tables were written.
export const curvePos = () => { const n = G.roles.length || 4; return clamp(G.party.length / n, 0, 1) * 4; };
// a table's value there, sliding between the two entries either side
export const curveAt = table => { const k = curvePos(), i = Math.min(3, Math.floor(k)); return k === Math.round(k) ? table[k] : table[i] + (table[i + 1] - table[i]) * (k - i); };
// the whole team: when it starts lunging (LUNGE_FROM of every four people, rounded up)
export const lungeFrom = () => Math.ceil(LUNGE_FROM * (G.roles.length || 4) / 4);
export const hearing = () => curveAt(CURVE.guess);
export const listenTime = () => curveAt(CURVE.listen);
export const reactTime = () => easeReact(curveAt(CURVE.react));
export const restTime = () => curveAt(CURVE.rest);
export const huntSpeed = () => PLAYER_SPEED * curveAt(CURVE.speed) * partyEdge();
export const huntTurn = () => curveAt(CURVE.turn);

// A leviathan, starting about `far` away from you, somewhere on the map.
export function makeBeast(far) {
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

// One step for one leviathan: what it can hear, what it does about it, and what happens if it reaches you.
function update(b, dt, heard) {
  const p = G.player, playing = F.playing, hearR = heard.hearR, lureR = heard.lureR;
  const dp = Math.hypot(p.x - b.x, p.y - b.y);
  const calm = waiting() && !(b.state === 'lunge' && b.leapt);      // you have called for the pickup in the escape: it only circles (raid/vigil.js; one already in the air comes down first)
  // it hears you on the snow within hearR, which grows with how fast you're going. At the quiet
  // pace or slower it hears nothing at all; nor inside a building, nor over a noisemaker.
  b.rest = Math.max(0, (b.rest || 0) - dt);
  if (b.slowed > 0 && Math.random() < dt * 9) puff(b.x, b.y, 2, 60, 0.45);
  b.slowed = Math.max(0, (b.slowed || 0) - dt); b.hark = Math.max(0, (b.hark || 0) - dt);      // a trail sweeper's snow in its way; a ground pinger's thump (world/devices.js)
  // (digging scrapes: one that's close hears that too)
  const ride = G.sled && !calm ? sledHunt(b, dt, dp) : null;             // you are on the snowmobile: how it goes after that (sled/ride.js)
  const hearsYou = !calm && b.hark <= 0 && !(ride && ride.deaf) && playing && !dropping() && !G.lure && G.safe <= 0 && b.rest <= 0 && ((G.loud > 0 && (dp < hearR || (b.state === 'hunt' && dp < hearR * 1.6))) || (G.digging && !G.inside && dp < DIG_HEAR));
  // The last fight. Fixing the helicopter is loud: it hears that from a long way off. If it can
  // hear you as well, it goes for you only if you're the nearer, louder noise (see PULL). Once it
  // has gone for the pad it stays on it (b.camp), fixing or not, until you pull it off.
  const fight = playing && G.fix.started && !G.fix.ready, dpad = dist(b, G.pad);
  const hearsFix = fight && G.fix.on && !G.lure && b.rest <= 0 && dpad < G.fix.hear;
  const forPad = hearsFix && !(hearsYou && prefersPlayer(dp, dpad));
  b.hunting = hearsYou && !forPad;
  // about to be after you: what Ansel hears (monsters/alert.js). One keeping clear of the start of a ride is not coming yet
  const wait = Math.max(b.rest, b.tired || 0, b.daze || 0), held = ride && ride.deaf && !(b.tired > 0 || b.daze > 0);
  const soon = playing && !calm && !held && !b.hunting && G.loud > 0 && !G.lure && G.safe <= 0 && !dropping() && !(b.hark > 0) && !b.fed && dp < hearR + EARLY.far && wait <= EARLY.secs;
  b.soon = soon ? EARLY.hold : Math.max(0, (b.soon || 0) - dt);
  if (b.hunting) { b.hx = p.x; b.hy = p.y; b.hAt = G.t; }      // the last place it heard you: exactly where you were
  // it won't chase you round the pad for ever: after a while it breaks off and goes back for the fixing
  b.chaseT = fight && b.hunting && G.fix.on ? (b.chaseT || 0) + dt : fight && b.hunting ? b.chaseT || 0 : 0;
  if (b.chaseT > FIGHT.chase && b.state === 'hunt') { b.chaseT = 0; b.rest = FIGHT.rest; b.hunting = false; b.camp = true; b.state = 'pad'; }
  if (forPad) b.camp = true;
  if (b.hunting || !fight) b.camp = false;
  const chase = ride && !ride.deaf && b.hunting ? ride : null;
  const hs = chase ? chase.speed : easeChase(huntSpeed() * (b.second ? SECOND_SPEED : 1), b), ht = chase ? chase.turn : huntTurn();
  let want, grip = 3.2;
  b.lungeCd -= dt; b.closeCd -= dt;
  if (calm) { want = vigilSwim(b, dt); grip = 3; }
  else if (b.fed) { want = 0; grip = 9; }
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
  else if (b.hark > 0) { want = 0; grip = 9; b.state = 'listen'; b.st = 0; b.camp = false; b.wp = null; }       // stopped dead: something thumped, and it is working out what
  else if (G.lure && Math.hypot(G.lure.x - b.x, G.lure.y - b.y) < (G.lure.r || lureR)) {
    // the rattle drowns you out: it goes for the noise and sits on it
    const d = Math.hypot(G.lure.x - b.x, G.lure.y - b.y);
    b.a += clamp(angDiff(b.a, Math.atan2(G.lure.y - b.y, G.lure.x - b.x)), -ht * 1.3 * dt, ht * 1.3 * dt);
    want = d < 16 ? 0 : hs; if (d < 16) grip = 9;
    b.state = 'listen'; b.st = 0; b.dazed = true; b.camp = false;   // when the noise stops it listens, then wanders
  }
  else if (b.prey) {
    // something is making a noise it can't ignore: a decoy, or you with the radio on (party/losses.js,
    // escapes/radio.js). It goes straight for them, after a beat to work out where the sound is.
    if (b.state !== 'hunt') { b.state = 'hunt'; b.react = reactTime(); }
    b.react -= dt; b.camp = false; b.hunting = false;
    // (whoever set the prey can make it keener: b.preyEdge multiplies its speed, b.preyTurn how sharply it turns)
    const pt = ht * (b.preyTurn || 1);
    b.a += clamp(angDiff(b.a, Math.atan2(b.prey.y - b.y, b.prey.x - b.x)), -pt * dt, pt * dt);
    want = b.react > 0 ? b.sp : hs * (b.preyEdge || 1); grip = TUNE.grip;
  }
  else if (b.camp) {
    // it's going for the helipad, or sitting on it: the work has stopped and it prowls the pad,
    // waiting for the noise to start again
    b.state = 'pad';
    if (dpad > G.fix.guard * 0.75) {
      b.a += clamp(angDiff(b.a, Math.atan2(G.pad.y - b.y, G.pad.x - b.x)), -ht * dt, ht * dt);
      want = FIGHT.speed; b.wp = null;
    } else {
      b.wt -= dt;
      if (!b.wp || b.wt <= 0 || Math.hypot(b.wp.x - b.x, b.wp.y - b.y) < 18) {
        const a = rand(0, 6.283), r = rand(20, G.fix.guard * 0.7);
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
    const gx = chase ? chase.x : p.x, gy = chase ? chase.y : p.y;
    b.a += clamp(angDiff(b.a, Math.atan2(gy - b.y, gx - b.x)), -ht * dt, ht * dt);
    want = b.react > 0 ? b.sp : hs; grip = TUNE.grip;
    if (!chase && G.party.length >= lungeFrom() && b.react <= 0 && b.lungeCd <= 0 && dp > 50 && dp < 100 &&
        Math.abs(angDiff(b.a, Math.atan2(p.y - b.y, p.x - b.x))) < 0.35) {
      b.state = 'lunge'; b.st = 0; b.leapt = false; sfx.growl();
    }
  } else {
    if (b.state === 'pad') { b.state = 'wander'; b.wp = null; b.wt = 0; }
    if (b.state === 'hunt') {
      // you went quiet: it charges at the exact spot it last heard you (see STRIKE)
      const fresh = G.t - (b.hAt ?? -9) < 0.5;       // (after a decoy or the radio it has no sound of yours to go on: it goes for you)
      b.tx = b.ox = clamp(fresh ? b.hx : p.x, 10, MAP_W - 10);
      b.ty = b.oy = clamp(fresh ? b.hy : p.y, 10, MAP_H - 10);
      b.state = 'charge'; b.st = 0; b.sweeps = 0; b.strikeT = 0;
      b.farT = Math.max(60, Math.hypot(b.tx - b.x, b.ty - b.y)); b.saidT = G.t;
      G.rings.push({ x: b.tx, y: b.ty, t: G.t, hot: true });
      // (said once a mission, without stopping the game)
      if (playing && !G.spotTold && dp < 420 && !(G.sled && G.sled.on)) { G.spotTold = true; toast("The leviathan heard you. Creep away, don't stop!"); }
    }
    b.st += dt;
    if (b.state === 'charge') {
      const d = Math.hypot(b.tx - b.x, b.ty - b.y);
      const off = angDiff(b.a, Math.atan2(b.ty - b.y, b.tx - b.x));
      b.a += clamp(off, -ht * dt, ht * dt);
      want = (Math.abs(off) > 0.9 && d < 90 ? hs * 0.45 : hs) * (b.sweeps ? STRIKE.pace : 1);
      b.strikeT = Math.max(0, (b.strikeT || 0) - dt);
      if (d < 12 || b.st > 6) {
        if (!b.sweeps) {
          // it comes up through the snow right where the sound was
          b.strikeT = STRIKE.time; b.sx = b.tx; b.sy = b.ty;
          crack(b.x, b.y, 12, 150); puff(b.x, b.y, 16, 130, 0.6); G.shake = Math.max(G.shake, dp < 200 ? 5 : 0); if (dp < 420) sfx.lunge();
        }
        if (b.sweeps < STRIKE.sweeps) {
          // ...then quarters the snow close round the spot
          const a = rand(0, 6.283), r = rand(STRIKE.spread * 0.5, STRIKE.spread);
          b.tx = clamp(b.ox + Math.cos(a) * r, 10, MAP_W - 10); b.ty = clamp(b.oy + Math.sin(a) * r, 10, MAP_H - 10);
          b.sweeps++; b.st = 0;
        } else { b.state = 'listen'; b.st = 0; }
      }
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
  // under bare lake ice it has to break its way along: slower there (not in the air on a lunge)
  const ice = G.lake && b.state !== 'lunge' && bareIce(b.x, b.y) ? LAKE.iceSlow : 1;
  const go = b.sp * ice * (b.slowed > 0 && b.state !== 'lunge' ? SWEEP_SLOWED : 1);        // (pushing through what a trail sweeper threw back at it)
  b.x += Math.cos(b.a) * go * dt; b.y += Math.sin(b.a) * go * dt;
  if (calm) keepOff(b, WAIT.clear * 0.8);
  b.wob += dt * (b.state === 'wander' ? 5 : 13);
  // how far it has pushed up through the snow, how much of its back shows, and its ear fins
  const up = calm ? [1, 1] : { wander: [0.45, 0], pad: [0.9, 0.45], hunt: [0.9, 0.45], charge: [1, 1], listen: [1, 0], lunge: [1.25, 1] }[b.state];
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
  
  if (dp < F.near) { F.near = dp; F.nearHunting = leviathan.isAttacking(b); }
  if (!playing || waiting()) return;
  
  // anyone with a skill for when one closes in (the medic's burst, the mechanic's noisemaker)
  monsterNear(b, dp, leviathan);
  // grabs: only you. The people following you are never grabbed: you can't steer them out of the
  // way, so they would be hits you couldn't avoid. And only when it's after something (hunting,
  // charging, lunging): one that's wandering or listening can pass right under you.
  if (G.safe <= 0 && !b.fed && (b.state === 'hunt' || b.state === 'charge' || b.state === 'lunge')) {
    // (you, a decoy it was after, or the last person in the line: see catchWho in party/losses.js)
    let who = catchWho(b, chase ? SLED.catchR : CATCH_R);
    // coming up at the spot it heard: anyone still standing near it is taken
    if (!who && b.state === 'charge' && b.strikeT > 0 && !G.inside && Math.hypot(p.x - b.sx, p.y - b.sy) < STRIKE.r) who = p;
    if (who) { grab(b, who); return; }
  }
  if (dp < NEAR_R && b.sp > 60 && b.closeCd <= 0 && !G.inside) b.close = true;
  else if (b.close && dp > NEAR_R + 12) { b.close = false; b.closeCd = 1.5; closeCall(); }
}

// The trench it leaves: a heaved-up ridge split down the middle, with broken crust along the edges.
export function drawTrail(b) {
  // (in the raid's scene a dozen of them come at once, and the furrow each leaves is kept by the scene: raid/camp.js. Only the fresh end is drawn here)
  const tr = G.raid && G.raid.cine && b.trail.length > 34 ? b.trail.slice(-34) : b.trail;
  if (tr.length < 2) return;
  strokeTrail(tr, TRAIL_LIFE, '96,126,164', 0.36, 18, 3, 4.5, false);      // shadow side of the ridge
  strokeTrail(tr, TRAIL_LIFE, '250,253,255', 0.95, 14, 0, 0, false);       // lit top of the ridge
  strokeTrail(tr, TRAIL_LIFE, '74,100,138', 0.6, 3.2, 0, 0, true);         // the split down the middle
  // broken crust along the edges: slabs that have faded about as much share a fill (shadows, then tops)
  for (let pass = 0; pass < 2; pass++) {
    let band = -1, open = false;
    for (let i = 0; i < tr.length; i += 2) {
      const c = tr[i], k = 1 - (G.t - c.t) / TRAIL_LIFE;
      if (k <= 0 || c.h === undefined) continue;
      const bn = Math.min(TRAIL_BANDS, Math.ceil(k * TRAIL_BANDS));
      if (bn !== band) {
        if (open) ctx.fill();
        band = bn; open = true;
        const kk = (bn - 0.5) / TRAIL_BANDS;
        ctx.fillStyle = pass ? `rgba(252,254,255,${kk})` : `rgba(84,112,150,${0.45 * kk})`;
        ctx.beginPath();
      }
      const side = c.c < 0 ? -1 : 1, off = 8 + Math.abs(c.c) * 5;
      slabPath(c.x - Math.sin(c.h) * off * side + (pass ? 0 : 1.5), c.y + Math.cos(c.h) * off * side + (pass ? 0 : 2.5), c.cs, c.cr);
    }
    if (open) ctx.fill();
  }
}
// Where the body is: points trailing back along the path its head took.
export const BODY = [[15, 14], [28, 12.5], [40, 11], [51, 9], [61, 6.5]];   // [distance behind the head, size]
export function bodyPoints(b) {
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
export function capTop(R, h) { return h + R * K * 0.45; }   // how far above the ground point its top edge is drawn
export function dome(x, y, R, h) {
  R = Math.max(0, R);                                       // (a negative size would make the canvas throw)
  const gy = Y(y), H = Math.max(0, capTop(R, h));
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
export function beastParts(b) {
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
export function beastShadows(b, shape) {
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
export function drawBeastPart(b, shape, s) {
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
export function drawJaws(j) {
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

// flat on the snow under it: its shadow, and the ring it can grab inside
function drawFlat(b, shape) {
  beastShadows(b, shape);
}
// (drawn over the night's dark, so it shows)
function drawReach(b) {
  if (clean()) return;            // (the snow says it instead: warn, below)
  const p = G.player;
  // the spot it is coming up at: a red ring as wide as its strike, so you can see what to get clear of
  if (G.mode === 'play' && b.state === 'charge' && !b.sweeps) {
    const k = 0.5 + 0.5 * Math.sin(G.t * 9);
    ctx.fillStyle = `rgba(236,76,60,${0.1 + 0.08 * k})`; ctx.beginPath(); ctx.arc(b.tx, b.ty, STRIKE.r, 0, 7); ctx.fill();
    ctx.strokeStyle = `rgba(240,84,66,${0.6 + 0.3 * k})`; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(b.tx, b.ty, STRIKE.r, 0, 7); ctx.stroke();
  }
  // the ring it can grab inside, shown when it's close: up-and-down distances are hard to judge at this angle
  const d = dist(b, p);
  if (G.mode === 'play' && d < 170 && (b.state === 'hunt' || b.state === 'charge' || b.state === 'lunge')) {
    ctx.strokeStyle = `rgba(236,76,60,${0.75 * (1 - d / 170)})`; ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.arc(b.x, b.y, CATCH_R + 2, 0, 7); ctx.stroke(); ctx.setLineDash([]);
  }
}
// What it is doing to the snow (monsters/heave.js), at the same times and as wide as the red rings above: the spot it heard you
// at, from the moment it sets off for it until it comes up there, swelling as it nears; and the crust round its head when it is
// after you and close.
function warn(b) {
  const out = [], d = dist(b, G.player), ride = !!G.sled && G.sled.on;
  if (b.state === 'charge' && !b.sweeps) out.push({ x: b.tx, y: b.ty, r: STRIKE.r, k: 0.4 + 0.6 * clamp(1 - Math.hypot(b.tx - b.x, b.ty - b.y) / (b.farT || 300), 0, 1), up: 1, seed: (b.tx * 0.37 + b.ty * 0.11) % 3 });
  if (d < 170 && (b.state === 'hunt' || b.state === 'charge' || (b.state === 'lunge' && b.st < LUNGE_WIND))) out.push({ x: b.x, y: b.y, r: (ride ? SLED.catchR : CATCH_R) + 2, k: 0.35 + 0.65 * (1 - d / 170), up: 0, seed: b.wob * 0.02 % 3 });
  return out;
}
// What a device has done to it, for as long as it lasts (world/devices.js). A tag in a ring that runs out, drawn over the dark like the
// other tags: "?" while it listens, a snowflake while it is slowed. Slowed, snow is heaped on it too, drawn with it, so the night falls on that.
export function drawHark(b) {
  const hark = b.hark > 0; if (!hark && !(b.slowed > 0)) return;
  const x = b.x, y = Y(b.y) - 48, r = 13, left = hark ? b.hark / PING_HARK : b.slowed / SWEEP_SLOW; ctx.fillStyle = '#24364f'; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5; ctx.lineCap = 'round'; ctx.beginPath(); ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + 6.283 * Math.min(1, left)); ctx.stroke();
  if (hark) { ctx.fillStyle = '#ffffff'; ctx.font = '900 17px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('?', x, y + 0.5); ctx.textBaseline = 'alphabetic'; }
  else { ctx.lineWidth = 2; for (let i = 0; i < 3; i++) { const a = i * 1.0472 + 0.5236, c = Math.cos(a) * 7.5, n = Math.sin(a) * 7.5; ctx.beginPath(); ctx.moveTo(x - c, y - n); ctx.lineTo(x + c, y + n); ctx.stroke(); } }
  ctx.lineCap = 'butt';
}
function drawHeap(b) {
  const k = Math.min(1, b.slowed);
  for (let i = 0; i < 9; i++) { const a = i * 0.9 + 0.3, r = 6 + (i * 37 % 14), s = (4.5 + (i * 53 % 4)) * k, x = b.x + Math.cos(a) * r * 1.4, y = Y(b.y + Math.sin(a) * r) - 10; ctx.fillStyle = '#aebccd'; ctx.beginPath(); ctx.arc(x, y + 1.8, s, 0, 7); ctx.fill(); ctx.fillStyle = '#eef3f8'; ctx.beginPath(); ctx.arc(x, y, s, 0, 7); ctx.fill(); }
}
// which noise it's after during the escape's job: the job (gold H) or you (red !)
function drawTag(b) {
  if (b.hark > 0) return;
  const you = b.state === 'hunt' || b.state === 'charge' || b.state === 'lunge';
  if (b.state !== 'pad' && !you) return;
  const tx = b.x, ty = Y(b.y) - 46 - Math.abs(Math.sin(G.t * 5)) * 3;
  ctx.fillStyle = you ? '#b3261e' : '#c98a00'; ctx.beginPath(); ctx.arc(tx, ty, 9, 0, 7); ctx.fill();
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.fillStyle = '#ffffff'; ctx.font = '900 11px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(you ? '!' : (G.escape.tag || 'H'), tx, ty + 0.5); ctx.textBaseline = 'alphabetic';
}
// its arrow at the edge of the screen. With someone who shows a monster's mood (the scientist) you can
// tell whether it has heard you: red and flashing when it's after something, grey and steady when it isn't.
function marker(b) {
  // (while a device has hold of it the arrow says so too: riding, it is usually behind you and off the screen)
  if (b.hark > 0) return { x: b.x, y: b.y, color: '#3f5f8a', letter: '?', id: 'beast', danger: false, alert: false };
  const alert = !(b.slowed > 0) && (b.state === 'hunt' || b.state === 'charge' || b.state === 'lunge');
  if (b.slowed > 0) return { x: b.x, y: b.y, color: '#7d93ad', letter: '!', id: 'beast', danger: true, alert: false };
  const calm = partyShows('monsterMood') && !alert;
  // (gold: it's going for the helicopter, not for you)
  if (b.state === 'pad') return ({ x: b.x, y: b.y, color: '#c98a00', letter: '!', id: 'beast', danger: false, alert: false, pad: true });
  return ({ x: b.x, y: b.y, color: calm ? '#5b6a80' : '#b3261e', letter: '!', id: 'beast', danger: !calm, alert });
}

export const leviathan = {
  id: 'leviathan', name: 'Leviathan',
  spawn: makeBeast,                 // (far) => a new one, about that far from you
  update,                           // (monster, dt, heard)
  // what it's doing, for anything that needs to know without knowing its states
  isAttacking: b => b.state === 'hunt' || b.state === 'charge' || b.state === 'lunge',   // after something: it can grab
  isChasing: b => b.state === 'hunt' || (b.state === 'lunge' && b.st < LUNGE_WIND),      // coming for you right now
  isAfterYou: b => b.state === 'hunt' || b.state === 'charge',
  // running into a building (walls.js): its head is this wide, and it hurts itself when it's going at something
  headR: 18, rams: b => b.state === 'hunt' || b.state === 'charge' || b.state === 'lunge' || (!!b.prey && !(b.prey === G.player && G.inside)),   // (one after a radio call circles a building you're in: it doesn't ram it)
  // called when a grab doesn't end the run: it lets go and is dazed
  daze(b) { b.state = 'listen'; b.st = -TUNE.grabDaze; b.sp = 0; b.close = false; },
  // the way out has begun: it gives up whatever it was after
  standDown(b) { b.state = 'listen'; b.st = 0; b.hunting = false; b.camp = false; },
  // for an ending: it comes up at (x, y) and lunges at (tx, ty), and misses
  snapAt(b, x, y, tx, ty) {
    b.x = x; b.y = y; b.hist = []; b.trail = [];
    b.a = Math.atan2(ty - b.y, tx - b.x);
    b.state = 'lunge'; b.st = LUNGE_WIND * 0.35; b.leapt = false; b.high = 1.9; b.fed = false; b.rise = 1; b.spine = 1;
    sfx.growl(); crack(b.x, b.y, 12, 150);
  },
  calm(b) { b.fed = false; b.state = 'wander'; b.close = false; },     // the run is over
  marker,
  shape: beastParts,                // (monster) => what drawFlat and drawUpright need
  drawTrail, drawFlat, drawReach, warn,
  drawUpright(b, shape, put) { for (const s of shape.parts) put(s.y + (s.head ? 0.5 : 0), () => drawBeastPart(b, shape, s)); if (b.slowed > 0) put(b.y + 14, () => drawHeap(b)); },
  drawTag,
  drawCatch: drawJaws               // the catch that ends a run
};
MONSTERS.leviathan = leviathan;
