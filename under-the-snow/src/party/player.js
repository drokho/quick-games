// You: walking, warmth, the parachute drop, being grabbed, and how you're drawn.
import { clean } from '../core/look.js';
import { track } from '../core/analytics.js';
import { buzz } from '../run.js';
import { sfx } from '../core/audio.js';
import { crack, puff } from '../core/fx.js';
import { hud } from '../core/hud.js';
import { moveDir } from '../core/input.js';
import { F, G } from '../core/state.js';
import { clamp, rand } from '../core/util.js';
import { H, S, Y, ctx } from '../core/view.js';
import { finish } from '../level.js';
import { hearRange } from '../monsters/noise.js';
import { seize } from './losses.js';
import { PS, SHOULDER, drawYou } from './figure.js';
import { drawCharge, figureOf, grabHurt, partyShows, partySpeed, walkOf } from './train.js';
import { MONSTERS } from '../registry.js';
import { canStep, doorPull, hutAt } from '../world/buildings.js';
import { BODY_R, clearOfScenery } from '../world/props.js';
import { BOOST_SPEED } from '../world/items.js';
import { MAP_H, MAP_W } from '../world/map.js';
import { litShadow } from './light.js';
import { easeCold, easeHp, easeHurt, easeWarm, waitingThere } from '../sled/ease.js';
import { ferrying, takesPassenger } from '../sled/ferry.js';
import { drawSledFlat, drawSledUp, riding, sledBusy, sledMove, throwRider } from '../sled/ride.js';

export const PLAYER_SPEED = 95;      // world units a second
export const WARM_LOSS = 9;          // warmth lost a second while standing still outside
export const WARM_GAIN = 13;         // warmth gained a second at a normal walk (pace 1); see PACE for the rest
export const WARM_MAX_GAIN = 18;     // warmth a second while a speed boost is on
export const FREEZE_AT = 15;         // below this much warmth the screen warns you that you're freezing
export const INSIDE_GAIN = 8;        // warmth gained a second inside a building, whatever you are doing (empty to full in 12.5 s); walking indoors still gives its own, higher rate
export const INSIDE_LOSS = 0;        // (was 0.5: indoors, standing still used to cost half the usual warmth. Now nothing is lost indoors: see INSIDE_GAIN)
export const PRINT_LIFE = 9;         // seconds a footprint stays visible
export const DROP_TIME = 2.6;        // seconds the parachute drop at the start of a run takes
// Pace: how hard you push the stick, from a creep to a walk, as a multiple of PLAYER_SPEED. One number
// drives noise and warmth:
//   pace      noise                 warmth a second
//   0 (still) none                  -WARM_LOSS
//   quiet     none (the sweet spot) 0, it holds steady
//   1 (walk)  a lot                 +WARM_GAIN
// A full push of the stick is a normal walk, and the leviathan is always a little faster than
// that. The only ways to outrun it are a speed boost or the medic's burst. Creeping is always
// safe from being heard; it's just very slow.
export const PACE = {
  quiet: 0.32,     // at or below this you make no noise at all (about a third of a normal walk: safe, and very slow)
  walk: 1,         // the stick pushed all the way
  // The stick's creep zone is the inner half and a bit of its travel, and anywhere inside it you
  // creep at the one quiet pace (flat: true), so a wobbling thumb doesn't matter. Before, it was
  // 26 of 56 pixels and the pace inside it ran from 60% to 100% of the quiet pace.
  stickQuiet: 42,  // the stick's quiet zone: pushed less than this many pixels you creep...
  stickFull: 78,   // ...and pushed this far you walk
  flat: true       // one creep pace anywhere in the quiet zone
};

export const HP_MAX = 100;
export const GRAB_HURT = 34;         // health a grab costs (a level can set its own: `grabHurt` in its data)
export const grabCost = () => (G.level && G.level.grabHurt) || GRAB_HURT;
export const SAFE_TIME = 2.5;        // seconds nothing can grab anyone after a grab
export const NEAR_R = 36;            // a pass this close without a grab is a close call
export const NEAR_WARM = 20;         // warmth a close call gives back

// 0 at the quiet pace or below, 1 at a full walk
export const loudness = pace => pace <= PACE.quiet + 0.004 ? 0 : clamp((pace - PACE.quiet) / (PACE.walk - PACE.quiet), 0.02, 1);
// warmth a second at a pace, outside (see PACE)
export const warmRate = pace => pace <= PACE.quiet ? -WARM_LOSS * (1 - pace / PACE.quiet) : Math.min(WARM_MAX_GAIN, WARM_GAIN * (pace - PACE.quiet) / (1 - PACE.quiet));
export const walkSpeed = pace => PLAYER_SPEED * pace * partySpeed() * G.bonus.speed * (G.boost > 0 ? BOOST_SPEED : 1);

// The start of a run: you come down under a parachute and land where the mission begins. Until
// you touch down you can't move, nothing can hear you and you don't get colder.
export const dropping = () => !!G.drop && !G.drop.landed;
export function startDrop() {
  G.drop = { t: 0, landed: false, since: 0 };
  sfx.whoosh();
}
// Your flashlight: off in the air, so you come down in the gloom. A beat after you touch down it
// clicks on with a flicker. 0 = off, 1 = fully on. (A mission picked up again has no drop: on.)
export const LAMP = { beat: 0.5, flick: 0.28 };
export function lampLevel() {
  const dr = G.drop;
  if (!dr) return 1;
  if (!dr.landed) return 0;
  const u = dr.since - LAMP.beat;
  if (u < 0) return 0;
  if (u >= LAMP.flick) return 1;
  const k = u / LAMP.flick;                 // on, a blink off, on again
  return k < 0.3 ? 0.85 : k < 0.55 ? 0.12 : k < 0.8 ? 0.7 : 1;
}
export function land() {
  const p = G.player;
  G.drop.landed = true; G.drop.since = 0;
  puff(p.x, p.y, 16, 90, 0.6); sfx.thump(); buzz('light'); G.shake = Math.max(G.shake, 3);
}

// the parachute drop at the start of a run, and the speed boost running down
export function updateDrop(dt) {
  const playing = F.playing;
  if (playing && G.drop) {
    const dr = G.drop;
    if (!dr.landed) { dr.t += dt; if (dr.t >= DROP_TIME) land(); }
    else {
      const was = dr.since; dr.since += dt;
      if (was < LAMP.beat && dr.since >= LAMP.beat) sfx.lamp();
      if (dr.since > 1) G.drop = null;
    }
  }
  if (playing) G.boost = Math.max(0, G.boost - dt);
}

// you: where the stick (or the keys, or a test) says to go
export function movePlayer(dt) {
  if (G.sled && sledMove(dt)) return;            // on the snowmobile, or coming off it (sled/ride.js)
  const p = G.player, playing = F.playing;
  const dir = playing && !dropping() ? (G.raid && G.raid.cine ? G.raid.dir : moveDir()) : null;   // (nobody steers the raid's scene: its script does, raid/camp.js)
  p.moving = false;
  let moved = false, pace = 0;
  if (dir) {
    G.started = true;
    p.fx = dir[0]; p.fy = dir[1];
    pace = clamp(dir[2], 0.15, PACE.walk);   // as fast as you asked for, up to a normal walk
    const sp = walkSpeed(pace);
    const nx = clamp(p.x + dir[0] * sp * dt, 30, MAP_W - 30), ny = clamp(p.y + dir[1] * sp * dt, 60, MAP_H - 30);
    const ox = p.x, oy = p.y;
    const door = canStep(ox, oy, nx, ny) ? null : doorPull(ox, oy, dir[1]);
    if (door != null) {                              // at the front wall beside the door: slid along to it, then through
      const sx = ox + clamp(door - ox, -sp * dt, sp * dt);
      if (canStep(ox, oy, sx, ny)) { p.x = sx; p.y = ny; } else if (canStep(ox, oy, sx, oy)) p.x = sx;
    }
    else if (canStep(ox, oy, nx, ny)) { p.x = nx; p.y = ny; }
    else if (canStep(ox, oy, nx, oy)) p.x = nx;      // slide along the wall
    else if (canStep(ox, oy, ox, ny)) p.y = ny;
    // trees and rocks are solid: you slide round them (and are never pushed through a wall doing it)
    if (!G.inside) { const sx = p.x, sy = p.y; if (clearOfScenery(p, BODY_R, dir[0], dir[1], sp * dt) && !canStep(sx, sy, p.x, p.y)) { p.x = ox; p.y = oy; } }
    moved = p.x !== ox || p.y !== oy;
    p.moving = true;   // pushing against a wall still counts as walking: it keeps you warm and makes noise
  }
  F.dir = dir; F.pace = pace; F.moved = moved;
}

// A noisy step kicks up snow, more the louder it is. A creeping one kicks up none: that is how you see that you are silent.
function kick(p) {
  if (!clean() || G.loud <= 0) return;
  for (let i = 0, n = G.loud > 0.6 ? 4 : 2; i < n; i++) { const a = Math.atan2(-p.fy, -p.fx) + rand(-0.9, 0.9), v = rand(18, 34 + 40 * G.loud); G.parts.push({ x: p.x - p.fx * 3, y: p.y - p.fy * 3 + 2, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.4, max: 0.4, r: rand(1, 1.6 + 1.2 * G.loud), z: rand(0, 4) }); }
}
// going in and out of buildings, how loud you are, footprints and the path the train follows
export function updateSteps(dt) {
  const p = G.player, playing = F.playing, pace = F.pace, moved = F.moved;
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
    if (p.printT <= 0 && !G.inside && moved && !(G.sweep > 0)) {   // (a trail sweeper running: no prints)
      p.printT = 0.15; p.foot = -p.foot;
      G.prints.push({ x: p.x - p.fy * 3.6 * p.foot, y: p.y + p.fx * 3.6 * p.foot, a: Math.atan2(p.fy, p.fx), t: G.t });
    }
    if (p.stepT <= 0) { p.stepT = 0.27 / Math.max(0.5, pace) / quick; if (!G.inside && moved) { sfx.step(0.02 + 0.13 * G.loud); kick(p); } }
    const last = G.path[G.path.length - 1];
    if (Math.hypot(p.x - last.x, p.y - last.y) >= 2) { G.path.push({ x: p.x, y: p.y }); if (G.path.length > 400) G.path.shift(); }
  }
  while (G.prints.length && G.t - G.prints[0].t > PRINT_LIFE) G.prints.shift();
  if (G.prints.length > 400) G.prints.splice(0, G.prints.length - 400);
}

export function updateWarmth(dt) {
  const p = G.player, playing = F.playing, pace = F.pace;
  if (playing && G.started) {
    // warmth follows your pace (see PACE): still is coldest, a walk is warm, a boosted dash warmest
    // Inside a building you warm up whatever you do: at least INSIDE_GAIN a second, standing still included.
    let rate = !p.moving ? -WARM_LOSS : G.boost > 0 && pace > PACE.quiet ? WARM_MAX_GAIN : warmRate(pace);
    if (G.sled && sledBusy()) rate = G.sled.v > 20 || G.sled.fall ? 0 : -3;      // riding, the engine keeps you as warm as you are; sitting still on it you cool slowly
    if (G.inside) rate = Math.max(rate, INSIDE_GAIN);
    if (G.cocoon && rate < 0) rate = 0;            // breaking someone out of a cocoon is work: you get no colder while you are at it
    if (G.heat > 0 && rate < 0) rate = 0;          // a heat pack: nothing is lost while it lasts
    G.warm = easeWarm(clamp(G.warm + easeCold(rate) * dt, 0, 100));      // (level 1 is kinder: sled/ease.js)
    // freezing: a shiver every second or so while the warning is up
    if (G.warm <= FREEZE_AT && !waitingThere()) { G.coldT -= dt; if (G.coldT <= 0) { G.coldT = 1.1; sfx.shiver(); } } else G.coldT = 0;
    G.safe = Math.max(0, G.safe - dt);
    if (G.warm <= 0) die('froze');
  }
}

export function die(cause, by) {
  G.mode = 'dying'; G.cause = cause; G.dieT = 0; G.slow = 0;
  if (cause === 'caught') {
    // jaws come up out of the snow around you and snap shut
    G.jaws = { x: G.player.x, y: G.player.y, a: by ? by.a : 0, t: 0, snapped: false, type: by ? by.type : 'leviathan' };
    G.shake = 14; puff(G.player.x, G.player.y, 46, 190, 0.9); crack(G.player.x, G.player.y, 16, 150); sfx.caught();
    buzz('heavy');
  } else sfx.froze();
}
// It got hold of someone in the train. Everyone shares one health bar: a grab costs GRAB_HURT,
// whoever it was is tossed clear, the leviathans are dazed for a moment and nobody can be
// grabbed again for SAFE_TIME. At zero health the run ends.
export function grab(b, who) {
  if (who !== G.player) { seize(b, who); return; }   // one of your people: it drags them off (party/losses.js)
  if (riding() && takesPassenger(b)) return;         // someone was riding behind you: it goes for them (sled/ferry.js)
  G.grabs++; G.grabbed = who === G.player ? 'you' : who.role.id;
  const hurt = easeHurt(grabHurt(grabCost()));
  G.hp = easeHp(G.hp - hurt);
  track('player_caught', { level: G.level.id, monster: b.type, fatal: G.hp <= 0 });
  if (G.hp <= 0) { G.hp = 0; b.fed = true; die('caught', b); hud(); return; }
  G.safe = SAFE_TIME;
  for (const o of G.beasts) {
    const d = Math.hypot(o.x - who.x, o.y - who.y) || 1;
    if (d < 90) { o.x += (o.x - who.x) / d * 45; o.y += (o.y - who.y) / d * 45; o.hist = []; }
    MONSTERS[o.type].daze(o);
  }
  G.shake = 12; puff(who.x, who.y, 30, 170, 0.8); crack(who.x, who.y, 14, 150);
  G.pops.push({ x: who.x, y: who.y - 18, t: G.t, text: '-' + hurt + ' HEALTH' });
  sfx.grab(); buzz('heavy'); hud();
  if (riding()) { G.sled.hits++; throwRider('monster', b); }        // it hit the snowmobile: you come off (sled/ride.js)
}
// It went right past you and missed: a beat of slow motion and some warmth back.
export function closeCall() {
  const p = G.player;
  G.closeCalls++; G.warm = Math.min(100, G.warm + NEAR_WARM); if (!riding()) G.slow = 0.4; G.shake = Math.max(G.shake, 6);
  G.pops.push({ x: p.x, y: p.y - 18, t: G.t, text: 'CLOSE!' });
  sfx.close(); buzz('medium');
}

// the end of a run that went wrong: the jaws, then the result
export function updateDeath(dt) {
  if (G.jaws) {
    G.jaws.t += dt;
    if (!G.jaws.snapped && G.jaws.t > 0.26) { G.jaws.snapped = true; sfx.snap(); G.shake = 10; }
  }
  if (G.mode === 'dying') {
    G.dieT += dt;
    if (G.dieT > 1.15) finish(false);
  } else if (G.mode === 'over' || G.mode === 'won') G.overT += dt;
}

// how much of you is left: 1 normally, shrinking to 0 as the jaws shut
export function playerScale() {
  if ((G.mode === 'dying' || G.mode === 'over') && G.cause === 'caught') return G.mode === 'over' ? 0 : 1 - clamp((G.dieT - 0.2) / 0.08, 0, 1);
  return 1;
}
// The parachute you come down under: a red and white canopy with lines to your shoulders.
// `open` is 1 while you're in the air and falls to 0 as it collapses after you land.
export function drawChute(x, y, open) {
  const top = Y(y) - SHOULDER - 2;             // your shoulders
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
export function dropAt() {
  const dr = G.drop;
  if (!dr || dr.landed) return { z: 0, sway: 0, k: 1 };
  const k = clamp(dr.t / DROP_TIME, 0, 1);
  const z0 = (H * 0.56 / S) + 110;             // from just above the top of the screen
  return { z: z0 * Math.pow(1 - k, 1.25), sway: Math.sin(dr.t * 2.4) * 16 * (1 - k), k };
}
export function drawPlayer(p) {
  const sc = playerScale();
  if (sc <= 0.02) return;
  if (G.safe > 0 && !G.sled && G.mode === 'play' && !(G.raid && G.raid.cine) && Math.floor(G.t * 12) % 2) return;   // flashing: nobody can be grabbed
  let frozen = 0;
  if ((G.mode === 'dying' || G.mode === 'over') && G.cause === 'froze') frozen = G.mode === 'over' ? 1 : Math.min(1, G.dieT / 0.7);
  const d = dropAt();
  ctx.save(); ctx.translate(d.sway, -d.z);
  if (G.drop && G.mode === 'play') drawChute(p.x, p.y, G.drop.landed ? clamp(1 - G.drop.since / 0.7, 0, 1) : 1);
  drawYou(p, { sc, frozen, hang: !!(G.drop && G.mode === 'play' && !G.drop.landed) });
  ctx.restore();
}

export function drawPrints() {
  for (const q of G.prints) {
    if (q.m) continue;                 // (a mark in the snowmobile's track: the track itself is drawn, sled/ride.js)
    const k = 1 - (G.t - q.t) / PRINT_LIFE;
    ctx.fillStyle = `rgba(92,120,158,${0.55 * k})`;
    ctx.beginPath(); ctx.ellipse(q.x, q.y, 3.6, 2.1, q.a, 0, 7); ctx.fill();
  }
}

// flat on the snow under the party: shadows, the boost rings, the hole a catch leaves
export function drawPartyFlat(psc) {
  const p = G.player;
  ctx.fillStyle = 'rgba(52,74,108,.4)';
  if (G.sled) drawSledFlat();
  if (psc > 0.02 && !p.gone && !(G.sled && G.sled.on) && !(G.raid && G.raid.cine)) {
    // (during the drop your shadow starts faint and wide and sharpens as you come down)
    const dk = dropAt().k, big = 1 + (1 - dk) * 1.2;
    ctx.fillStyle = `rgba(52,74,108,${0.4 * (0.2 + 0.8 * dk * dk)})`;
    ctx.beginPath(); ctx.ellipse(p.x + 7 * dk * PS, p.y + 5 * dk * PS, 11 * psc * big * PS, 7 * psc * big * PS, 0.4, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(52,74,108,.4)';
  }
  if (G.raid && G.raid.cine && G.raid.lightAt) { for (const f of [p, ...G.party]) if (!f.gone && !f.aboard) litShadow(ctx, f.x, f.y, G.raid.lightAt(f.x, f.y), 1, 0.9); return; }      // (the camp's scene: thrown by the fire)
  for (const f of G.party) { if (f.gone || f.aboard || f.fall) continue; ctx.beginPath(); ctx.ellipse(f.x + 7 * PS, f.y + 5 * PS, 11 * PS, 7 * PS, 0.4, 0, 7); ctx.fill(); }
  if (G.mode === 'play' && G.boost > 0 && !(clean() && G.sled && G.sled.on)) {      // (riding, the speed bar says it: core/gauge.js)
    // a speed boost: a yellow ring under everyone, counting down
    ctx.strokeStyle = 'rgba(242,165,22,.95)'; ctx.lineWidth = 3.5; ctx.lineCap = 'round';
    for (const f of [p, ...G.party]) {
      if (f.atJob || f.gone || f.aboard || f.safe) continue;
      ctx.beginPath(); ctx.arc(f.x, f.y, 17, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(G.boost / G.boostOf, 0, 1)); ctx.stroke();
    }
  }
  if (G.mode === 'dying' && G.cause === 'caught') {
    // the hole it leaves
    const hole = Math.max(0, 1 - Math.max(0, G.dieT - 0.5) / 0.6);
    ctx.fillStyle = `rgba(52,74,108,${0.6 * hole})`;
    ctx.beginPath(); ctx.arc(p.x, p.y, 8 + (1 - psc) * 20, 0, 7); ctx.fill();
  }
}

export function drawParty(put, psc) {
  const p = G.player;
  const flash = G.safe > 0 && G.mode === 'play' && !(G.raid && G.raid.cine) && Math.floor(G.t * 12) % 2;      // (not in the raid's scene: every take in it would set everybody blinking)
  G.party.forEach((f, i) => { if (!(flash && !f.seized) && !(f.shaken > 0 && Math.floor(G.t * 12) % 2) && psc > 0.02 && !f.gone && !f.aboard && !f.fall) put(f.y, () => { const duck = f.atJob && G.fix.paused && G.mode === 'play'; figureOf(f.role, f.x, f.y, f.atJob && !f.moving ? -1 : f.fx || 1, f.moving ? walkOf(f, i) : f.atJob && G.fix.on ? Math.sin(G.t * 16) * 0.35 : 0, duck ? 0.66 : 1); if (G.mode === 'play' && !f.atJob && f.role.recharge && !ferrying()) drawCharge(f); }); });
  if (G.sled) drawSledUp(put, psc);
  if (!p.gone && !(G.sled && sledBusy())) put(p.y, () => drawPlayer(p));
}
