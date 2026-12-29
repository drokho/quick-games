// THE SUPPLY RUN, in the game: what makes a run on the snowmobile (levels/sled.js) different from an ordinary
// mission. Everything here works only on a level with `sled: true`; its state is G.sled.
//   - The map is open snow with trees and rocks to weave between, eight cabins at three distances from the base
//     gate, and a new layout each time (makeSledMap). The further cabins hold more.
//   - Riding (ride): the same stick. It says which way to go and how hard; the machine takes time to turn and to
//     slow down, and slides a little. You are G.player the whole time, sitting on it.
//   - Hit something fast and you are thrown (throwRider): you tumble, get up, and walk back to it. Slowly, it just stops.
//   - Stop by a cabin's door and you get off by yourself; walk back to the machine and you get on. There is a
//     button for both (#sledBtn).
//   - The engine is loud, and the leviathans it brings are a little slower than you flat out (sledHunt): they come from behind or
//     from the side, never head on; they cannot turn as tightly, trees and rocks slow them, they tire. More of them
//     join the longer you are out.
//   - What you find counts only when you are back through the gate (escapes/sledgate.js draws it).
import { clean } from '../core/look.js';
import { track } from '../core/analytics.js';
import { noiseHit, sfx, sledEngine, tone } from '../core/audio.js';
import { crack, puff, strokeTrail } from '../core/fx.js';
import { note, toast } from '../core/messages.js';
import { flatOut } from '../core/gauge.js';
import { tutOff } from '../core/tutorial.js';
import { moveDir } from '../core/input.js';
import { F, G } from '../core/state.js';
import { angDiff, clamp, dist, rand } from '../core/util.js';
import { K, Y, ctx, vis } from '../core/view.js';
import { buzz } from '../run.js';
import { spawnMonster } from '../monsters/index.js';
import { prewarm } from '../party/figure.js';
import { SAFE_TIME } from '../party/player.js';
import { HUT_D, HUT_W, doorOf } from '../world/buildings.js';
import { PART_NAMES } from '../world/devices.js';
import { BOOST_SPEED } from '../world/items.js';
import { MAP_H, MAP_W } from '../world/map.js';
import { BODY_R, solidR } from '../world/props.js';
import { terrainLayout } from '../world/terrain/index.js';
import { bareIce, CREEP_V } from '../world/terrain/lake.js';
import { MONSTERS } from '../registry.js';
import { raidBlocks } from '../raid/descent.js';
import { gateLean } from '../raid/sleds.js';
import { capName, theName } from '../monsters/names.js';
import { FERRY, aboard, boarding, drawFerryFlat, drawFerryUp, ferryPlate, ferrySetup, ferryStep, ferrying, garageStops, gotOff, gotOn, inGarage, passengerThrown, passengerStep, rider, within } from './ferry.js';
import { easeChase, easeCrash, easeDaze, easeRest, easeRun } from './ease.js';
import { drawFall, drawSledAt, drawSledKnocked, drawSledShadow, fallHeight, lampAt } from './art.js';

export const SLED = {
  zoom: 0.86,          // the camera stands a little further back than on foot, for the whole run
  top: 240,            // top speed (a walk is 95)
  accel: 135, brake: 260, coast: 85,
  turnSlow: 2.9, turnFast: 1.7,     // how sharply it turns, radians a second, standing and flat out
  grip: 4.2,           // how quickly it stops sliding sideways after a turn (lower slides more)
  r: 8,                // half its width, for hitting things
  crashAt: 118,        // hitting something square at more than this throws you
  tumble: 0.95, up: 0.55, tossed: 74,   // seconds in the air and rolling, seconds getting up, how far you land from the machine
  on: 15, arm: 27,     // walk this near the machine and you get on, once you have been this far from it
  doorR: 78,           // stopping this near a cabin's door gets you off
  noise: 300,          // how much further the engine is heard flat out, on top of a full walk
  idle: 0.16,          // how loud it is ticking over (1 = a full walk)
  chase: 185, creepUp: 150,        // how fast a leviathan goes after the machine, and after one that is nearly standing (yours is `top`)
  daze: 5.5,           // seconds every leviathan leaves you be after you are thrown (getting up and back on takes about 3)
  catchR: 21,          // how near a leviathan has to get to the machine to hit it
  quiet: 18,           // seconds before the first one comes
  join: [55, 100, 150, 210],        // seconds out at which another one joins
  most: 5,
  tire: [7, 18],       // seconds one can chase the machine before it falls back...
  rest: [9, 4],        // ...and seconds it rests then (first number at the start of a run, second after three and a half minutes)
  // on bare ice, x its usual: how well it holds, brakes, coasts, turns and pulls away
  ice: { grip: 0.3, brake: 0.45, coast: 0.5, turn: 0.8, accel: 0.8 },
  print: 26,           // how far apart the marks are that a tracker follows (monsters/tracker.js)
  gateR: 96, away: 520 // you are home this near the gate, once you have been this far from it
};
// the escape from the camp after the raid is ridden too (raid/sleds.js): Ansel is behind you, and what else goes on is there
export const raiding = () => !!G.sled && !!G.sled.raid;
// what a cabin holds in parts, by how far out it is (0 near, 1 further, 2 far), split by the kind of building
export const HAUL = [2, 4, 6];
const RING = [[1000, 1900], [2300, 3500], [4300, 6200]], COUNT = [2, 3, 3];
export const gateAt = () => ({ x: MAP_W / 2, y: MAP_H - 560 });
// the south edge of where you can go: the base's wall on a supply run, the map's own edge on the mountain
const southY = () => (G.garage || raiding() ? MAP_H - 30 : gateAt().y);
const kindParts = (kind, n) => (kind === 'radio' ? { elec: Math.ceil(n * 0.7), scrap: Math.floor(n * 0.3) } : kind === 'shed' ? { engine: Math.ceil(n * 0.7), scrap: Math.floor(n * 0.3) } : { elec: Math.floor(n * 0.3), engine: Math.floor(n * 0.2), scrap: n - Math.floor(n * 0.3) - Math.floor(n * 0.2) });

// ---------- the map ----------
export function makeSledMap() {
  const gate = gateAt(), start = { x: gate.x, y: gate.y - 70 };
  G.pad = G.escape.place(start);
  G.huts = []; G.bumps = []; G.scenery = []; G.cocoons = [];
  // cabins: each distance spread across the whole width, none near another
  const kinds = [['cabin', 'shed', 'radio'], ['radio', 'shed', 'cabin'], ['shed', 'radio', 'cabin']];
  for (let t = 0; t < 3; t++) {
    const turn = Math.floor(rand(0, 3));
    for (let i = 0; i < COUNT[t]; i++) {
      let best = null, bd = -1;
      for (let k = 0; k < 260; k++) {
        const x = rand(320, MAP_W - 320), y = rand(420, gate.y - 700), d = Math.hypot(x - gate.x, y - gate.y);
        if (d < RING[t][0] || d > RING[t][1]) continue;
        const near = G.huts.reduce((m, h) => Math.min(m, Math.hypot(h.x - x, h.y - y)), 9999);
        // (as far as it can be from the others, and one each side of the way out rather than all together)
        if (near > bd) { bd = near; best = { x, y }; }
        if (near > 1500 - t * 100 && k > 40) break;
      }
      const kind = kinds[t][(i + turn) % 3];
      G.huts.push({ ...best, kind, chest: true, open: false, see: 0, tier: t, haul: kindParts(kind, HAUL[t]) });
    }
  }
  strew((x, y) => {
    if (y > gate.y - 90) return false;
    if (Math.abs(x - gate.x) < 230 && y > gate.y - 620) return false;                                  // the way out of the gate
    if (Math.abs(x - gate.x) < 420 && y > gate.y - 260) return false;
    return !G.huts.some(h => Math.hypot(h.x - x, h.y - y) < 150 || (Math.abs(x - h.x) < 110 && y > h.y && y < h.y + 300));     // round a cabin, and the run up to its door
  }, { bottom: MAP_H - 20, n: 760, groves: 46, groveTo: gate.y - 700 });
  terrainLayout(start);
  return start;
}
// Trees and rocks for riding among: wide apart on the open snow, closer in groves you can thread or go round. `ok(x, y)`:
// may one stand here? A grid keeps the checks quick.
// (`rnd`: where its chance comes from, for a map that has to come out the same every time)
export function strew(ok, { bottom, n, groves, groveTo, rocks = 0.24, gap = 120, rnd = Math.random }) {
  const rand = (a, b) => a + rnd() * (b - a);
  const cell = 160, grid = new Map(), key = (x, y) => Math.floor(x / cell) + '|' + Math.floor(y / cell);
  const fits = (o, gap) => {
    const cx = Math.floor(o.x / cell), cy = Math.floor(o.y / cell);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const s of grid.get((cx + i) + '|' + (cy + j)) || []) if (Math.hypot(s.x - o.x, s.y - o.y) < solidR(s) + solidR(o) + gap) return false;
    return true;
  };
  const put = (x, y, gap, rocks) => {
    if (x < 20 || x > MAP_W - 20 || y < 40 || !ok(x, y)) return;
    const o = rnd() < rocks ? { x, y, rock: true, s: rand(0.9, 1.7), v: rnd() } : { x, y, s: rand(0.85, 1.4), v: rnd() };
    if (!fits(o, gap)) return;
    G.scenery.push(o); const k = key(x, y); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(o);
  };
  for (let i = 0; i < n; i++) put(rand(20, MAP_W - 20), rand(40, bottom), gap, rocks);
  for (let g = 0; g < groves; g++) {
    const gx = rand(100, MAP_W - 100), gy = rand(200, groveTo), gr = rand(130, 300);
    for (let i = 0, n = gr / 8; i < n; i++) { const a = rand(0, 6.283), r = gr * Math.sqrt(rnd()); put(gx + Math.cos(a) * r, gy + Math.sin(a) * r * 1.15, 58, rocks / 2); }
  }
}

// (from reset() in level.js)
export function sledSetup() {
  const p = G.player;
  G.sled = { x: p.x, y: p.y, a: -Math.PI / 2, vx: 0, vy: 0, v: 0, lean: 0, on: true, armed: false, still: 0, throwT: 0, fall: null, track: [], crashes: 0, bumpT: 0, out: false, joined: 0, hits: 0, far: 0, told: {}, cabins: 0, look: { x: 0, y: 0 }, free: !!G.level.free };
  p.fx = 0; p.fy = -1;
  if (G.level.ferry) ferrySetup(G.sled);
}
export const riding = () => !!G.sled && G.sled.on;
export const sledBusy = () => !!G.sled && (G.sled.on || !!G.sled.fall);          // you are not on your own feet
export const haulCount = () => Object.values(G.partsGot || {}).reduce((n, v) => n + v, 0);
const first = (k, text) => { if (tutOff(k)) return true; const T = G.level.toldCards || {}; if (T[k] || G.sled.told[k]) return false; G.sled.told[k] = 1; note(text); return true; };

// ---------- moving: called by movePlayer (party/player.js) in place of walking. True = dealt with. ----------
export function sledMove(dt) {
  const s = G.sled, p = G.player;
  if (!s) return false;
  if (s.fall) { tumble(dt); F.dir = null; F.pace = 0; F.moved = false; p.moving = false; return true; }
  if (!s.on) return false;
  const dir = F.playing ? moveDir() : null;
  if (dir) G.started = true;
  ride(dt, dir);
  F.dir = dir; F.pace = clamp(s.v / SLED.top, 0, 1); F.moved = s.v > 2;
  p.moving = false;                                // (nothing walks: no footprints, no steps. Noise and warmth are set below)
  return true;
}
function ride(dt, dir) {
  const s = G.sled, p = G.player, boosted = G.boost > 0 ? BOOST_SPEED * 0.9 : 1, two = !!aboard() && aboard().role.id !== 'child', icy = !!G.lake && bareIce(s.x, s.y), I = icy ? SLED.ice : null, top = SLED.top * boosted * (s.tune || 1) * (two ? FERRY.top : 1);
  s.bumpT = Math.max(0, s.bumpT - dt); s.max = top / boosted;           // (how fast it can go now, without a boost: the speed bar, core/gauge.js)
  let want = 0, turn = 0;
  if (boarding()) { s.v = s.vx = s.vy = 0; dir = null; }                // someone is climbing on behind you
  if (s.stop === 'home') { dir = null; if (s.v < 40 || !aboard()) s.stop = false; }     // bringing someone in: it pulls up by itself (sled/ferry.js)
  else if (s.stop) { dir = null; if (s.v < 16) { s.stop = false; getOff(); return; } }
  if (dir) {
    const d = angDiff(s.a, Math.atan2(dir[1], dir[0])), k = clamp(s.v / SLED.top, 0, 1), rate = (SLED.turnSlow + (SLED.turnFast - SLED.turnSlow) * k) * (G.bonus.steer || 1) * (two ? FERRY.turn : 1) * (icy ? I.turn : 1);
    turn = clamp(d, -rate * dt, rate * dt); s.a += turn;
    // (pointed well away from where it is going it eases off by itself, so a turn is tighter: one thumb is enough)
    want = top * dir[2] * (Math.abs(d) > 2 ? 0.22 : 1 - 0.42 * Math.min(1, Math.abs(d) / 1.6));
  }
  const rate = want > s.v ? SLED.accel * (two ? FERRY.accel : 1) * (G.boost > 0 ? 2 : 1) * (icy ? I.accel : 1) : s.stop ? SLED.brake * 1.3 * (icy ? I.brake : 1) : dir ? SLED.brake * 0.55 * (icy ? I.brake : 1) : SLED.coast * (icy ? I.coast : 1);
  s.v += clamp(want - s.v, -rate * dt, rate * dt);
  if (s.v < 1 && !want) s.v = 0;
  s.lean += (clamp(turn / Math.max(dt, 0.001) / 1.7, -1, 1) * Math.min(1, s.v / 90) - s.lean) * Math.min(1, dt * 9);
  // the way it is really sliding catches up with the way it points
  const g = Math.min(1, dt * SLED.grip * (s.v < 60 ? 3 : 1) * (icy ? I.grip : 1));
  s.vx += (Math.cos(s.a) * s.v - s.vx) * g; s.vy += (Math.sin(s.a) * s.v - s.vy) * g;
  const ox = s.x, oy = s.y;
  s.x += s.vx * dt; s.y += s.vy * dt;
  const cx = clamp(s.x, 40, MAP_W - 40), cy = clamp(s.y, 70, southY() - 18);
  if (cx !== s.x || cy !== s.y) { s.x = cx; s.y = cy; s.v = Math.min(s.v, 90); }
  const hit = strikes() || (raiding() && raidBlocks(ox, oy, s.x, s.y) ? { h: true, nx: 0, ny: oy >= G.raid.gate.y ? 1 : -1 } : null);      // (the descent: the snow fence, except at its open gate)
  if (hit) { s.x = ox; s.y = oy; collide(hit); if (s.fall) return; }
  p.x = s.x; p.y = s.y; p.fx = Math.cos(s.a); p.fy = Math.sin(s.a);
  // the track it leaves, and the snow it throws up
  const last = s.track[s.track.length - 1];
  if (icy) { if (last) s.offIce = true; }                    // (bare ice takes no track)
  else if (s.v > 6 && (!last || Math.hypot(last.x - s.x, last.y - s.y) > 15)) { s.track.push({ x: s.x - Math.cos(s.a) * 12, y: s.y - Math.sin(s.a) * 12, t: G.t, ...(s.offIce ? { cut: true } : {}) }); s.offIce = false; if (s.track.length > 420) s.track.shift(); }
  if (s.ferry) { mark(s, icy); if (G.level.bumpy) overBumps(dt); if (!s.on) return; if (icy) first('ice', 'Bare ice! The snowmobile slides here: it turns wide and takes a long way to stop, so start early. You leave no trail on bare ice, and a leviathan is slower under it. The dark patches are thin ice. They crack loudly, unless you creep across.'); }
  const spray = (s.v / SLED.top) * (0.5 + Math.abs(s.lean) * 1.6) + (want > s.v + 40 ? 0.5 : 0);
  // the faster, the higher the snow stands behind it; flat out it is a steady tail to both sides
  if (clean() && !icy) { const f = clamp(s.v / s.max, 0, 1.3); if (f > 0.45 && Math.random() < dt * 30 * (f * f - 0.15)) { const sd = Math.random() < 0.5 ? -1 : 1, q = rand(24, 40 + 62 * f * f); G.parts.push({ x: s.x - Math.cos(s.a) * 18 - Math.sin(s.a) * sd * 5, y: s.y - Math.sin(s.a) * 18 + Math.cos(s.a) * sd * 5, vx: s.vx * 0.3 - Math.sin(s.a) * sd * q, vy: s.vy * 0.3 + Math.cos(s.a) * sd * q, life: 0.35 + 0.3 * f, max: 0.35 + 0.3 * f, r: rand(1.4, 2.2 + 2.2 * f), z: rand(0, 3 + 15 * f * f) }); } }
  if (s.v > 40 && Math.random() < dt * 34 * spray) {
    const side = Math.abs(s.lean) > 0.3 ? -Math.sign(s.lean) : Math.random() < 0.5 ? -1 : 1, bx = s.x - Math.cos(s.a) * 17, by = s.y - Math.sin(s.a) * 17;
    G.parts.push({ x: bx, y: by, vx: s.vx * 0.25 - Math.sin(s.a) * side * rand(30, 90), vy: s.vy * 0.25 + Math.cos(s.a) * side * rand(30, 90), life: 0.55, max: 0.55, r: rand(1.4, 3.6), z: rand(0, 5) });
  }
  // stopped by a cabin's door that has not been opened: off you get
  s.still = !dir && s.v < 10 && Math.hypot(s.vx, s.vy) < 26 ? s.still + dt : 0;
  if (s.still > 0.25 && !s.stayed && F.playing) { const h = doorNear(), c = h ? null : cocoonNear(); if (h) getOff(h); else if (c) getOff(null, c); }
  s.stayT = Math.max(0, (s.stayT || 0) - dt); if (s.v > 25 || s.stayT <= 0) s.stayed = false;
}
// what the machine has run into, if anything: { x, y, r } a tree or rock, or { wall, nx, ny }
function strikes() {
  const s = G.sled;
  for (const o of G.scenery) {
    const R = solidR(o) + SLED.r, dx = s.x - o.x, dy = s.y - o.y;
    if (dx >= R || dx <= -R || dy >= R || dy <= -R || dx * dx + dy * dy >= R * R) continue;
    const d = Math.hypot(dx, dy) || 1; return { o, nx: dx / d, ny: dy / d, tree: !o.rock };
  }
  for (const h of G.huts) {
    const ex = HUT_W / 2 + SLED.r + 2, ey = HUT_D / 2 + SLED.r + 2, dx = s.x - h.x, dy = s.y - h.y;
    if (Math.abs(dx) >= ex || Math.abs(dy) >= ey) continue;
    return ex - Math.abs(dx) < ey - Math.abs(dy) ? { h, nx: Math.sign(dx) || 1, ny: 0 } : { h, nx: 0, ny: Math.sign(dy) || 1 };
  }
  if (G.garage) {
    const g = within(s.x, s.y, SLED.r); if (g) { const dx = s.x - g.x, dy = s.y - (g.y - g.d / 2), ex = g.hw + SLED.r, ey = g.d / 2 + SLED.r; return ex - Math.abs(dx) < ey - Math.abs(dy) ? { h: g, nx: Math.sign(dx) || 1, ny: 0 } : { h: g, nx: 0, ny: Math.sign(dy) || 1 }; }
    // a cocoon, and the helicopter on its pad
    const round = (o, r) => { const dx = s.x - o.x, dy = s.y - o.y, d = Math.hypot(dx, dy) || 1; return d < r + SLED.r ? { nx: dx / d, ny: dy / d } : null; };
    for (const c of G.cocoons || []) if (!c.freed) { const q = round(c, 13); if (q) return q; }
    if (G.escape.id === 'helicopter') return round({ x: G.pad.x, y: G.pad.y - 14 }, 24);
  }
  return null;
}
function collide(q) {
  const s = G.sled, into = -(s.vx * q.nx + s.vy * q.ny);
  if (into > easeCrash(SLED.crashAt)) { throwRider(q.h ? 'building' : q.tree ? 'tree' : 'rock'); return; }
  // a slow knock, or a glancing one: it is turned aside along whatever it hit
  if (into > 34 && s.bumpT <= 0) { s.bumpT = 0.4; sfx.thump(); G.shake = Math.max(G.shake, 2 + into / 30); buzz('light'); crack(s.x - q.nx * 8, s.y - q.ny * 8, 3, 60); }
  s.vx += q.nx * (into + 14); s.vy += q.ny * (into + 14);
  s.v *= clamp(1 - into / 170, 0.25, 0.97);
  s.x += q.nx * 1.6; s.y += q.ny * 1.6;
  const along = Math.atan2(s.vy, s.vx); if (s.v > 24) s.a += clamp(angDiff(s.a, along), -0.12, 0.12);
}
// Somewhere to land, thrown the way `a`: clear of everything, over what was hit or round the side of it (`not`: a spot already taken)
export function landing(a, side, fars, not) {
  const s = G.sled;
  for (const off of [0.55 * side, -0.55 * side, 0.95 * side, -0.95 * side, 1.4 * side, -1.4 * side, 1.9 * side, -1.9 * side, 2.5 * side, -2.5 * side, Math.PI]) {
    for (const far of fars) {
      const x = clamp(s.x + Math.cos(a + off) * far, 50, MAP_W - 50), y = clamp(s.y + Math.sin(a + off) * far, 90, southY() - 24);
      if (not && Math.hypot(not.x - x, not.y - y) < 26) continue;
      if (G.scenery.some(o => Math.hypot(o.x - x, o.y - y) < solidR(o) + 12) || G.huts.some(h => [0.2, 0.4, 0.6, 0.8, 1].some(k => Math.abs(h.x - s.x - (x - s.x) * k) < HUT_W / 2 + 9 && Math.abs(h.y - s.y - (y - s.y) * k) < HUT_D / 2 + 9))) continue;      // (never over a building)
      if (raiding() && raidBlocks(s.x, s.y, x, y)) continue;                                                                // (nor over the snow fence)
      if (G.garage && [0.25, 0.5, 0.75, 1].some(k => inGarage(s.x + (x - s.x) * k, s.y + (y - s.y) * k, 9))) continue;
      return { x, y };
    }
  }
  return null;
}
// You come off: the machine stops where it is, you land ahead of it in the snow. (why: tree, rock, building, or a monster)
export function throwRider(why, by) {
  const s = G.sled, p = G.player; if (!s || !s.on) return;
  const caught = why === 'monster', a = caught ? s.a + rand(-0.5, 0.5) : s.a, side = Math.random() < 0.5 ? 1 : -1;
  s.on = false; s.stop = false; s.armed = false; s.crashes++;
  let to = landing(a, side, [SLED.tossed, 52, 100]);
  if (!to) to = { x: s.x, y: s.y + 30 };
  s.fall = { t: 0, x0: s.x, y0: s.y, x1: to.x, y1: to.y, a: Math.atan2(to.y - s.y, to.x - s.x), kind: Math.random() < 0.55 ? 0 : 1, side, landed: false, why, a0: s.a, slew: side * -rand(0.35, 0.7), hard: caught ? 1 : 0.8, by: by ? by.type : 'leviathan' };
  s.v = s.vx = s.vy = 0; s.lean = 0; s.still = 0;
  if (s.ferry || s.raid) passengerThrown(why, a, side);
  G.boost = 0; prewarm('player');
  // whatever hit you needs a while to come round again, and the others lose you for a moment: time to get back on
  for (const b of G.beasts) { const d = dist(b, s); b.run = 0; if (b.type !== 'leviathan') { MONSTERS[b.type].daze(b); if (b.type === 'tracker') b.blind = Math.max(b.blind, SLED.daze); continue; } b.daze = Math.max(b.daze || 0, easeDaze(SLED.daze) + (caught && d < 110 ? 2.5 : 0)); b.state = 'wander'; b.st = 0; b.strikeT = 0; if (d < 420) { const g = Math.atan2(b.y - s.y, b.x - s.x); b.wp = { x: clamp(s.x + Math.cos(g) * 280, 60, MAP_W - 60), y: clamp(s.y + Math.sin(g) * 280, 60, MAP_H - 60) }; b.wt = 4; } }
  // (nothing can catch you while you are in the air and finding your feet)
  G.safe = Math.max(G.safe, SLED.tumble + SLED.up + (caught ? SAFE_TIME : 0.8));
  G.shake = 11; puff(s.x, s.y, 24, 160, 0.7); crack(s.x, s.y, 10, 140); if (!caught) sfx.thud(); noiseHit(1400, 1, 0.3, 0.25, 'lowpass'); buzz('heavy');
  track('sled_crash', { into: why, out: Math.round(G.time) });
}
function tumble(dt) {
  const s = G.sled, p = G.player, f = s.fall; f.t += dt;
  const k = clamp(f.t / SLED.tumble, 0, 1), e = 1 - (1 - k) * (1 - k), w = clamp(f.t / 0.42, 0, 1);
  s.a = f.a0 + f.slew * (1 - (1 - w) * (1 - w));                    // the machine slews round where it struck
  p.x = f.x0 + (f.x1 - f.x0) * e; p.y = f.y0 + (f.y1 - f.y0) * e; p.fx = Math.cos(Math.atan2(f.y1 - f.y0, f.x1 - f.x0)); p.fy = Math.sin(Math.atan2(f.y1 - f.y0, f.x1 - f.x0));
  const c = Math.cos(f.a), n = Math.sin(f.a), spray = (m, v, up) => { for (let i = 0; i < m; i++) { const o = rand(-1, 1); G.parts.push({ x: p.x + c * 9 - n * o * 9, y: p.y + n * 9 + c * o * 9, vx: c * rand(0.2, 1) * v - n * o * v, vy: n * rand(0.2, 1) * v + c * o * v, life: 0.5, max: 0.5, r: rand(0.9, 2.5), z: rand(0, up) }); } };
  if (!f.landed && f.t > 0.45) { f.landed = true; f.gx = p.x; f.gy = p.y; puff(p.x + c * 10, p.y + n * 10, 4, 90, 0.4); spray(18, 130, 6); sfx.thump(); G.shake = Math.max(G.shake, 4); }
  if (f.landed && k < 1 && Math.random() < dt * 45) spray(2, 95 * (1.25 - k), 3);                                                        // sliding: snow thrown ahead and to both sides
  if (f.landed) { const g = s.groove || (s.groove = []); if (!f.dug) { f.dug = true; g.push({ x0: f.gx, y0: f.gy, x1: p.x, y1: p.y }); if (g.length > 6) g.shift(); } const q = g[g.length - 1]; q.x1 = p.x; q.y1 = p.y; }
  if (f.t > 1.18 && f.t < 1.32 && Math.random() < dt * 60) G.parts.push({ x: p.x + c * 8, y: p.y + n * 8, vx: rand(-45, 45), vy: rand(-45, 45), life: 0.35, max: 0.35, r: rand(0.8, 1.7), z: rand(8, 13) });       // shaking it off
  if (f.t < SLED.tumble + SLED.up) return;
  s.fall = null; s.armT = 0; G.path = [{ x: p.x, y: p.y }];
  if (f.why !== 'monster') first('thrown', 'You hit something and came off. ' + (rider() ? 'You are both fine.' : 'Nothing is broken.') + ' Walk back to the snowmobile to get on again. Ride slower among the trees, and look ahead in the headlight.');
  else first('knocked', `${capName(f.by)} hit the snowmobile and threw you off. Get back on before ${theName(f.by)} comes round again` + (f.by === 'leviathan' ? ', or creep away and let it lose you.' : '.'));
}
// ---------- on and off ----------
const doorSpot = h => ({ x: h.x + doorOf(h.kind).off, y: h.y + HUT_D / 2 + 20 });
// What the machine leaves for a tracker to follow: a mark every so often, on snow only, and none while a trail sweeper runs.
// (They are in G.prints with your own footprints, `m` on each: nothing draws them, the track is there to see.)
function mark(s, icy) {
  const q = s.mk;
  if (icy || G.sweep > 0) { s.mk = null; return; }
  if (s.v < 6 || (q && Math.hypot(q.x - s.x, q.y - s.y) < SLED.print)) return;
  s.mk = { x: s.x, y: s.y }; G.prints.push({ x: s.x - Math.cos(s.a) * 12, y: s.y - Math.sin(s.a) * 12, a: s.a, t: G.t, m: 1 });
}
// Bumps on a level with `bumpy`: over one at speed the machine leaves the ground, lands hard and loses half its speed. A lurker
// lying among them is another matter (monsters/lurker.js).
function overBumps(dt) {
  const s = G.sled; s.hop = Math.max(0, (s.hop || 0) - dt);
  if (s.v < CREEP_V || s.hop > 0) return;
  for (const b of G.bumps) if (!b.dug && Math.abs(b.x - s.x) < 17 && Math.abs(b.y - s.y) < 17) {
    s.hop = 0.8; s.v *= 0.5; s.vx *= 0.6; s.vy *= 0.6; sfx.thump(); buzz('medium'); G.shake = Math.max(G.shake, 6); puff(b.x, b.y, 12, 110, 0.5); crack(b.x, b.y, 5, 90);
    G.pops.push({ x: s.x, y: s.y - 26, t: G.t, text: 'BUMP!' }); first('bump', 'Hit a bump at speed and it knocks half your speed off you. Watch for bumps in the headlight and steer round them. The ones that breathe are lurkers: a lurker can throw you off. Creep past, or go well round.'); return;
  }
}
export const doorNear = (R = SLED.doorR) => { const s = G.sled; return G.huts.find(h => (h.role ? !h.found && !rider() : !h.open) && dist(doorSpot(h), s) < R) || null; };
const cocoonNear = () => (ferrying() && !rider() ? (G.cocoons || []).find(c => !c.freed && dist(c, G.sled) < 74) || null : null);
function clearSpot(x, y) { return x > 34 && x < MAP_W - 34 && y > 64 && y < southY() - 20 && !inGarage(x, y, 5) && !G.scenery.some(o => Math.hypot(o.x - x, o.y - y) < solidR(o) + BODY_R + 1) && !G.huts.some(h => Math.abs(h.x - x) < HUT_W / 2 + 4 && Math.abs(h.y - y) < HUT_D / 2 + 4); }
function getOff(h, at) {
  const s = G.sled, p = G.player, toward = at ? Math.atan2(at.y - s.y, at.x - s.x) : h ? Math.atan2(doorSpot(h).y - s.y, doorSpot(h).x - s.x) : s.a + Math.PI / 2;
  let to = null;
  for (const d of [0, 0.7, -0.7, 1.4, -1.4, 2.2, -2.2, Math.PI]) { const x = s.x + Math.cos(toward + d) * 19, y = s.y + Math.sin(toward + d) * 19; if (clearSpot(x, y) && !(raiding() && raidBlocks(s.x, s.y, x, y))) {      // (never over the snow fence)
      to = { x, y }; break; } }
  if (!to) return;
  s.on = false; s.v = s.vx = s.vy = 0; s.armed = false; s.armT = 0; s.still = 0; s.lean = 0; s.mk = null;
  p.x = to.x; p.y = to.y; p.fx = Math.cos(toward); p.fy = Math.sin(toward); G.path = [{ x: p.x, y: p.y }];
  if (s.ferry || s.raid) gotOff();
  sfx.door(); buzz('light');
}
function getOn() {
  const s = G.sled, p = G.player;
  s.on = true; s.v = s.vx = s.vy = 0; s.still = 0; s.stayed = true; s.stayT = 3;       // (stayed: do not get straight off again beside the door)
  p.x = s.x; p.y = s.y; p.fx = Math.cos(s.a); p.fy = Math.sin(s.a);
  tone(60, 110, 0.3, 0.3, 'sawtooth'); buzz('light');
  if (s.ferry) gotOn();
}
export function sledButton() {
  const s = G.sled; if (!s || G.mode !== 'play' || s.fall) return;
  if (s.on) s.stop = true; else if (nearSled()) getOn();
}
const nearSled = () => !G.sled.locked && !G.sled.over && !G.sled.on && !G.sled.fall && !G.inside && dist(G.player, G.sled) < 46;
// what the button says now, or null for none
export const sledButtonText = () => (!G.sled || G.mode !== 'play' || G.sled.fall ? null : G.sled.on ? 'Get off' : nearSled() ? 'Get on' : null);
// On foot the machine is something you walk round, and into (that is how you get on); and nothing goes through the base's wall.
export function sledBlocks(ox, oy, nx, ny) { return raiding() ? false : G.garage ? garageStops(ox, oy, nx, ny) : ny > gateAt().y - 16; }

// ---------- every frame, after the ground has had its say (level.js) ----------
export function sledStep(dt) {
  const s = G.sled; if (!s) return;
  const p = G.player, gate = gateAt();
  s.look.x += ((s.on ? Math.cos(s.a) * s.v / SLED.top * 118 : 0) + (s.raid ? gateLean() : 0) - s.look.x) * Math.min(1, dt * 2.2);
  s.look.y += ((s.on ? Math.sin(s.a) * s.v / SLED.top * 170 : 0) - s.look.y) * Math.min(1, dt * 2.2);
  sledEngine(G.mode === 'play' && !s.fall && s.on ? 0.12 + 0.88 * s.v / SLED.top : 0, s.on && G.mode === 'play', clean() && flatOut());
  if (!F.playing) return;
  const d = Math.hypot(p.x - gate.x, p.y - gate.y); s.far = Math.max(s.far, d);
  if (s.on) {
    G.loud = Math.max(SLED.idle, clamp(s.v / (SLED.top * 0.62), 0, 1)); G.noiseBoost += SLED.noise * clamp(s.v / SLED.top, 0, 1.2);
  } else {
    s.armT = (s.armT || 0) + dt;
    const m = dist(p, s);
    if (m > SLED.arm || (s.armT > 1.6 && m > SLED.on + 5) || s.armT > 2.4) s.armed = true;
    if (s.armed && !s.locked && !G.inside && m < SLED.on) getOn();
  }
  if (s.ferry) { ferryStep(dt); return; }
  if (s.raid) { passengerStep(rider(), dt); return; }
  // cards, each once: how to ride, and, with the first thing found, that it counts only at home
  if (G.time > 0.4 || G.t > 0.8) first('ride', 'Push the stick the way you want to go, and further to ride faster. The snowmobile takes time to turn, so look ahead in the headlight. The signs with a crate point to cabins: stop at a door to get off. The engine is loud, and the leviathans can hear it from a long way off.');
  const n = G.huts.reduce((k, h) => k + (h.open ? 1 : 0), 0);
  if (n > s.cabins) { s.cabins = n; first('bank', 'What you find is yours only once you are back through the base gate. The yellow BASE sign points home. Cabins further out hold more, but more leviathans come the longer you stay out. Go home whenever you like.'); if (n === G.huts.length) toast('That is every cabin. Head home'); }
  if (!s.free && s.joined < SLED.join.length && G.time > SLED.join[s.joined]) {
    s.joined++;
    if (G.beasts.length + (G.away || []).length < SLED.most) { place(spawnMonster('leviathan', 1500), 820); sfx.wake(); toast('Another leviathan has heard the engine'); }
  }
  // home
  if (d > SLED.away) s.out = true;
  if (s.out && d < SLED.gateR && !s.fall) { G.escape.ending.start(); }
}
// (a tracker left a long way behind: it cuts across to somewhere nearer, out of sight)
export const cutAcross = b => { if (place(b, 900)) { b.state = 'seek'; b.lost = null; } };
// (the first of them holds off for a while, and one left far behind comes round again closer)
function place(b, far) {
  const s = G.sled, p = G.player;
  for (let i = 0; i < 24; i++) {
    const a = s.a + (i % 2 ? 1 : -1) * rand(0.8, 2.4), x = p.x + Math.cos(a) * far, y = p.y + Math.sin(a) * far;
    if (x < 80 || x > MAP_W - 80 || y < 80 || y > (G.garage || raiding() ? MAP_H - 80 : gateAt().y - 200)) continue;
    b.x = x; b.y = y; b.a = Math.atan2(p.y - y, p.x - x); b.hist = []; b.trail = []; b.state = 'wander'; b.st = 0; b.wp = null; return true;
  }
  return false;
}

// ---------- the hunt: how a leviathan goes after the machine (monsters/leviathan.js asks, every frame, before it moves) ----------
// Returns null when you are on foot (it hunts as it always does), or { deaf, speed, turn, x, y }: whether it lets you be for
// now, how fast it goes, how sharply it turns and the point it heads for.
export function sledHunt(b, dt, dp) {
  const s = G.sled; if (!s || s.free) return s && s.free ? { deaf: true } : null;
  if (s.raid ? G.time < s.from || !!G.raid.strike : s.ferry ? s.on && G.time < s.from : G.time < SLED.quiet) return { deaf: true };      // (they keep clear of the giant while it takes someone)
  b.tired = Math.max(0, (b.tired || 0) - dt); b.daze = Math.max(0, (b.daze || 0) - dt);
  if (b.daze > 0) return { deaf: true };                               // you have just been thrown: time to get up and back on
  if (!s.on) { b.run = 0; return b.tired > 0 && dp > 170 ? { deaf: true } : null; }
  if (dp > 1300 && b.state !== 'hunt') place(b, 760);
  if (b.tired > 0) return { deaf: true };
  const late = s.raid ? 0.6 : s.ferry ? 0.7 * G.party.length / (G.roles.length || 4) : clamp(G.time / 210, 0, 1);
  if (b.state === 'hunt') {
    b.run = (b.run || 0) + dt;
    if (b.run > easeRun(SLED.tire[0] + (SLED.tire[1] - SLED.tire[0]) * late)) { b.run = 0; b.tired = easeRest(SLED.rest[0] + (SLED.rest[1] - SLED.rest[0]) * late); return { deaf: true }; }
  } else b.run = Math.max(0, (b.run || 0) - dt);
  // One speed, well under the machine's: flat out on open snow you leave it behind. It gains when you slow, turn hard, hit
  // something or stop. Staying out longer brings more of them, from more sides; never faster ones.
  let speed = easeChase(s.v < 60 ? SLED.creepUp : SLED.chase, b);
  // roots and rock slow it: weave, and it falls back
  for (const o of G.scenery) { const dx = o.x - b.x, dy = o.y - b.y, R = solidR(o) + 8; if (dx < R && dx > -R && dy < R && dy > -R) { b.snag = 0.45; if (Math.random() < dt * 12) crack(b.x, b.y, 2, 90); break; } }
  b.snag = Math.max(0, (b.snag || 0) - dt);
  if (b.snag > 0) speed *= 0.66;
  // it never comes head on: one in front of you goes wide and swings in from the side
  const fx = Math.cos(s.a), fy = Math.sin(s.a), dx = b.x - s.x, dy = b.y - s.y, ahead = dx * fx + dy * fy, side = -dx * fy + dy * fx;
  const lead = clamp(dp / 420, 0.32, 1.1) * (ahead > -60 ? 1 : 0.35);             // from the side it cuts across to where you will be
  let x = s.x + s.vx * lead, y = s.y + s.vy * lead;
  if (ahead > 40 && ahead > Math.abs(side) * 0.8) { const sd = side >= 0 ? 1 : -1; x = s.x - fy * sd * 230 - fx * 40; y = s.y + fx * sd * 230 - fy * 40; b.wide = true; } else b.wide = false;
  return { deaf: false, speed, turn: 1.55, x, y };
}

// ---------- the plate at the top (the signs that show the way are sled/arrows.js) ----------
export function drawSledHud(top) {
  const s = G.sled; if (!s || s.raid || G.mode !== 'play') return;
  const got = Object.keys(PART_NAMES).reduce((n, k) => n + (G.partsGot[k] || 0), 0), m = Math.round(Math.hypot(G.player.x - gateAt().x, G.player.y - gateAt().y) / 10);
  const text = s.ferry ? ferryPlate() : `${got} part${got === 1 ? '' : 's'}  ·  Base ${m} m`;
  if (!text) return;
  ctx.font = '800 12px system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  const w = ctx.measureText(text).width + 24, x = ctx.canvas.clientWidth / 2 - w / 2, y = s.ferry ? 101 : top;      // (under the row of people, where a level has one)
  ctx.fillStyle = 'rgba(22,32,44,.8)'; ctx.beginPath(); ctx.roundRect(x, y - 12, w, 24, 12); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.fillText(text, x + 12, y + 0.5); ctx.textBaseline = 'alphabetic';
}

// ---------- drawing ----------
const loadNow = () => { if (ferrying() || raiding()) return 0; const n = haulCount(); return n >= 12 ? 2 : n >= 1 ? 1 : 0; };
export function drawSledFlat() {
  const s = G.sled; if (!s) return;
  if (s.ferry) drawFerryFlat();
  // the track: a packed band with a groove either side
  strokeTrail(s.track, 60, '104,130,166', 0.34, 11, 0, 0, false); strokeTrail(s.track, 60, '244,248,252', 0.4, 4.5, 0, 0, false);
  if (G.end && G.end.gone) return;
  // the groove where you slid, and your shadow while you are in the air
  for (const g of s.groove || []) if (vis(g.x1, g.y1, 60)) { ctx.lineCap = 'round'; for (const [w, col] of [[14, 'rgba(244,249,254,.6)'], [8.5, 'rgba(84,108,146,.6)']]) { ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(g.x0, g.y0); ctx.lineTo(g.x1, g.y1); ctx.stroke(); } }
  if (s.fall) { const f = s.fall, h = fallHeight(f.kind, f.side, f.t), k = 1 - Math.min(0.5, h / 60); ctx.save(); ctx.translate(G.player.x, G.player.y); ctx.rotate(f.a); ctx.fillStyle = `rgba(30,44,70,${0.32 * k})`; ctx.beginPath(); ctx.ellipse(0, 0, 13 * k, 7 * k, 0, 0, 7); ctx.fill(); ctx.restore(); }
  if (!s.locked && vis(s.x, s.y, 60)) drawSledShadow(s.x, s.y, s.a);
  if (!clean() && !s.on && !s.fall && !s.locked && G.mode === 'play' && vis(s.x, s.y, 80)) { const k = (G.t * 0.7) % 1; ctx.strokeStyle = `rgba(236,130,60,${0.7 * (1 - k)})`; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(s.x, s.y, 18 + k * 20, 0, 7); ctx.stroke(); }
}
export function drawSledUp(put, psc) {
  const s = G.sled; if (!s || (G.end && G.end.gone)) return;
  if (s.ferry) drawFerryUp(put);
  if (s.locked) return;
  const hop = s.hop > 0.35 ? Math.sin((0.8 - s.hop) / 0.45 * Math.PI) * 13 : 0, shake = hop + (s.on && s.v > 20 ? Math.sin(G.t * 47) * 0.35 * s.v / SLED.top : s.on ? Math.sin(G.t * 38) * 0.18 : 0);
  const w = s.fall && s.fall.t < 0.85 ? s.fall : null;
  if (w && vis(s.x, s.y, 80)) {
    // it digs its nose in, goes up on one ski and drops back
    const q = Math.round(w.t * 40) / 40, tip = -Math.sign(w.slew) * 0.62 * w.hard * (q < 0.55 ? Math.sin(q / 0.55 * Math.PI) : -0.12 * Math.sin((q - 0.55) / 0.3 * Math.PI)), dip = 0.3 * w.hard * Math.exp(-7 * q) * Math.min(1, q * 25);
    put(s.y, () => drawSledKnocked(s.x, s.y, s.a, tip, dip, loadNow()));
  } else if (vis(s.x, s.y, 80)) put(s.y, () => drawSledAt(s.x, s.y, s.a, { lean: s.lean, load: loadNow(), on: s.on && psc > 0.02, lift: shake, who: aboard() ? aboard().role.id : null }));
  const f = s.fall;
  if (f) put(G.player.y + 0.5, () => drawFall(G.player.x, G.player.y, f.a, f.kind, f.side, f.t));
}
// the headlight, for core/night.js: where it is, which way, and how strong (dimmer once you are off it)
export const SLED_BEAM = { reach: 700, half: 0.56, pool: 78 };
export const SLED_PARKED = { reach: 330, half: 0.5, pool: 60 };
export function sledLamp() { const s = G.sled; if (!s || (s.locked && !(G.garage && G.garage.kind === 'left')) || (G.end && G.end.gone)) return null; return { x: s.x + Math.cos(s.a) * 14, y: s.y + Math.sin(s.a) * 14, a: s.a, o: s.on ? SLED_BEAM : SLED_PARKED, lv: s.on ? 1 : 0.7 }; }
export function drawSledGlow() {
  const s = G.sled; if (!s || (s.locked && !(G.garage && G.garage.kind === 'left')) || (G.end && G.end.gone) || !vis(s.x, s.y, 80)) return;
  lampGlow(s.x, s.y, s.a);
}
export function lampGlow(sx, sy, a) {
  const s = { x: sx, y: sy, a }, q = lampAt(s.x, s.y, s.a), away = Math.sin(s.a) < -0.35;
  if (away) { ctx.fillStyle = 'rgba(255,60,44,.75)'; ctx.beginPath(); ctx.arc(s.x - Math.cos(s.a) * 16, Y(s.y - Math.sin(s.a) * 16) - 6, 1.5, 0, 7); ctx.fill(); return; }
  ctx.globalCompositeOperation = 'lighter'; const g = ctx.createRadialGradient(q.x, q.y, 0.5, q.x, q.y, 13); g.addColorStop(0, 'rgba(255,246,214,.9)'); g.addColorStop(0.3, 'rgba(255,236,180,.35)'); g.addColorStop(1, 'rgba(255,226,160,0)');
  ctx.fillStyle = g; ctx.fillRect(q.x - 13, q.y - 13, 26, 26); ctx.globalCompositeOperation = 'source-over';
}
