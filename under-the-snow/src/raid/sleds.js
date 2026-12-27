// THE DESCENT, RIDDEN (a level with `raid` and `ride`: levels/raid.js RAID_RIDE). The same story as the run on foot
// (descent.js, kept behind a switch in the test build), on the camp's three snowmobiles: you with Ansel behind you, the
// mechanic with the sixth of you behind (`mate`: Captain Ito), the pilot with the medic behind.
//   - The riding, the crash and the leviathans' chase are sled/ride.js; G.sled.raid says it is this one. Ansel is the
//     passenger (sled/ferry.js rider()), and nothing ever takes him.
//   - The other two machines ride themselves (`others`): ahead of you and to either side, down the open way (laneX), at your pace.
//     They slow when you slow and wait when you stop; they steer round what is in the way and are never thrown.
//   - THE GIANT takes everyone (`strike`): it goes under, a wave of snow comes up the slope faster than any machine, and it comes
//     up under them. 1 the mechanic, at the gate; 2 the mate, riding alone; 3 the pilot and the medic together. Each is a
//     checkpoint (G.raid.stage), as on foot. The machine is left lying with its lamp on. Nobody is hurt: they are taken.
//   - Between takes it ploughs after you (monsters/giant.js, `rideSpeed`): it catches someone who dawdles, not someone who rides.
// State is G.raid (ride: true), all of it plain data, so a mission half way is kept like any other (core/midsave.js).
import { track } from '../core/analytics.js';
import { noiseHit, sfx, tone } from '../core/audio.js';
import { crack, puff, strokeTrail } from '../core/fx.js';
import { hud } from '../core/hud.js';
import { note, toast } from '../core/messages.js';
import { F, G } from '../core/state.js';
import { angDiff, clamp, dist } from '../core/util.js';
import { Y, ctx, vis } from '../core/view.js';
import { spawnMonster } from '../monsters/index.js';
import { LOOKS, drawPerson, forgetLook, lookOf, prewarm } from '../party/figure.js';
import { PEOPLE } from '../registry.js';
import { buzz } from '../run.js';
import { drawSledAt, drawSledKnocked, drawSledShadow, forgetSledLook, prewarmSled } from '../sled/art.js';
import { SLED, lampGlow, strew } from '../sled/ride.js';
import { placeCocoons } from '../world/cocoons.js';
import { MAP_H, MAP_W } from '../world/map.js';
import { solidR } from '../world/props.js';
import { terrainLayout } from '../world/terrain/index.js';
import { drawGiant } from './camp.js';

export const RIDE = {
  gateY: 15200, gateHalf: 64, gateTime: 9, gateNear: 300, through: 50,
  beat2Y: 10700, beat3Y: 6200,           // where the giant comes for the second machine, and the third
  pickY: 1700, rangeR: 170,
  up: 800,                               // you start this far from the bottom of the map
  lane: 150,                             // half the width of the open way down
  moreAtRadio: 1, quiet: 4, seed: 20261226,
  build: 2.6, buildGate: 1.25,            // seconds from the wave of snow showing to the giant coming up
  out: 1.9, down: 1.1,                   // seconds it stands out of the snow, and seconds it takes to go back under
  far: 720,                              // how far off the wave starts
  size: 330                              // how long it is (540 in the cutscene, seen from much further off)
};
// where the giant is between takes (monsters/giant.js)
export const CHASE = { near: 118, catchUp: 270, off: 48, lag: 780, start: 820, wait: 5, atGate: 430, stop: 780 };
export const rideLane = y => MAP_W / 2 + Math.sin(y / 1000) * 420 + Math.sin(y / 410) * 85;
export const rideStart = stage => [MAP_H - RIDE.up, RIDE.gateY - 260, RIDE.beat2Y - 200, RIDE.beat3Y - 200][stage] || MAP_H - RIDE.up;
const mulberry = a => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const ease = k => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };

// ---------- the slope: the same every time, so a retry is the same ride ----------
export function makeRideMap() {
  const rng = mulberry(RIDE.seed), R = (a, b) => a + rng() * (b - a), start = { x: rideLane(rideStart(0)), y: rideStart(0) };
  G.pad = G.escape.place(start);
  G.huts = []; G.bumps = []; G.scenery = []; G.cocoons = [];
  [[17800, 1], [13600, -1], [11900, 1], [8800, -1], [4700, 1]].forEach(([y, side], i) => G.huts.push({ x: clamp(rideLane(y) + side * R(330, 400), 220, MAP_W - 220), y, kind: ['cabin', 'shed', 'radio'][i % 3], chest: true, open: false, see: 0 }));
  const pick = { x: rideLane(RIDE.pickY), y: RIDE.pickY };
  // what stands in the way itself: one thing at a time, on one side or the other, with room to go past
  const quiet = y => y > start.y - 700 || Math.abs(y - RIDE.gateY) < 620 || y < RIDE.pickY + 620;
  let side = 1;
  for (let y = start.y - 800; y > RIDE.pickY; y -= R(430, 640)) { side = -side; if (quiet(y)) continue; const x = rideLane(y) + side * R(46, 112); G.scenery.push(rng() < 0.5 ? { x, y, rock: true, s: R(0.9, 1.5), v: rng(), lane: 1 } : { x, y, s: R(0.85, 1.2), v: rng(), lane: 1 }); }
  // the trees either side, for riding among; thin round the marker, where you have to ride in circles
  strew((x, y) => {
    if (Math.abs(x - rideLane(y)) < RIDE.lane + 14 || Math.abs(y - RIDE.gateY) < 80) return false;
    const d = Math.hypot(x - pick.x, y - pick.y); if (d < 300 || (d < 620 && Math.hypot(x % 260 - 130, y % 260 - 130) > 34)) return false;
    return !G.huts.some(h => Math.hypot(h.x - x, h.y - y) < 150 || (Math.abs(x - h.x) < 110 && y > h.y && y < h.y + 260));
  }, { bottom: MAP_H - 20, n: 620, groves: 56, groveTo: MAP_H - 200, rnd: rng });
  terrainLayout(start);
  placeCocoons(start);
  return start;
}

// what the sixth of you wears and is called: their own kind's coat, or the captain's
export function dressMate(type) {
  const m = PEOPLE.mate, k = PEOPLE[type];
  if (dressMate.is === (type || 'pilot')) return; const first = !dressMate.is; dressMate.is = type || 'pilot';
  if (!dressMate.own) dressMate.own = LOOKS.mate;
  LOOKS.mate = !k || type === 'pilot' ? dressMate.own : LOOKS[type];
  m.letter = k ? k.letter : 'P'; m.color = !k || type === 'pilot' ? '#4f7fb8' : k.color;
  if (!first || LOOKS.mate !== dressMate.own) { forgetLook('mate'); forgetSledLook('mate'); }
}

// (from raidSetup in descent.js, after sledSetup) everyone on their machines
export function rideSetup() {
  const at = G.attempt || {}, stage = clamp(at.stage | 0, 0, 3), info = G.level.raidInfo || {}, p = G.player, s = G.sled;
  dressMate(info.mate);
  const R = G.raid = {
    ride: true, stage, beat: null, t: 0, told: {},
    gate: { x: rideLane(RIDE.gateY), y: RIDE.gateY, half: RIDE.gateHalf, open: stage >= 1, k: stage >= 1 ? 1 : 0 },
    names: { sci: 'Ansel', mech: 'Rosa', mate: 'Captain Ito', pilot: 'Mara', medic: 'Tomas', ...(info.names || {}) },
    sleds: [], wrecks: [], holes: [], strike: null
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
      ty = s.y - q.ahead - (q.fled || 0);
      const near = clamp(Math.abs(ty - g.y) / 420, 0, 1);
      if (!g.open && ty < g.y + 96) ty = g.y + 96 + i * 34;
      tx = rideLane(ty) + clamp(s.x - rideLane(s.y), -50, 50) * near + q.side * (0.36 + 0.64 * near) + Math.sin(G.t * 0.7 + i * 2) * 10;
    }
    const back = q.y - ty, d = Math.hypot(tx - q.x, back);
    let want;
    if (q.to) want = d < 14 ? 0 : clamp(d * 1.5, 40, 190); else want = clamp(s.v * (s.on ? 1 : 0) + back * 1.05, 0, 330);
    if (!q.to && back < 26 && s.v < 40) want = 0;
    // which way: at a point down the way from where it should be, bent round whatever is near ahead
    const look = q.to ? 0 : 70 + q.v * 0.55, ly = Math.min(q.y, ty) - look, ax = q.to ? tx : rideLane(ly) + (tx - rideLane(ty)), ay = q.to ? ty : ly;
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

// ---------- the giant comes for someone ----------
// who: role ids. i: which machine they are on, or -1 for someone on foot at (x, y)
function strike(who, i, build) {
  const R = G.raid, q = i >= 0 ? R.sleds[i] : member(who[0]), side = q.x < G.player.x ? -1 : 1;
  R.strike = { who, i, t: 0, build, side, x: q.x, y: q.y, wx: q.x + side * 150, wy: q.y + RIDE.far, hit: false, pts: [], names: who.map(N) };
  R.strikes = (R.strikes || 0) + 1;
  sfx.growl(); sfx.wake(); G.shake = Math.max(G.shake, 6); buzz('medium');
}
function strikeStep(dt) {
  const R = G.raid, k = R.strike; if (!k) return; k.t += dt;
  const q = k.i >= 0 ? R.sleds[k.i] : null, f = q || member(k.who[0]);
  if (!k.hit) {
    if (f) { k.x = f.x; k.y = f.y; }
    // the wave: from behind them and to one side, quicker and quicker
    const u = clamp(k.t / k.build, 0, 1), left = 1 - u * u * (1.6 - 0.6 * u);
    k.wx = k.x + k.side * 150 * left * left; k.wy = k.y + RIDE.far * left;
    if (q) { q.fear = true; q.fled = Math.min(80, (q.fled || 0) + dt * 46); }
    G.shake = Math.max(G.shake, 2 + u * 7);
    const l = k.pts[k.pts.length - 1]; if (!l || Math.hypot(l.x - k.wx, l.y - k.wy) > 16) k.pts.push({ x: k.wx, y: k.wy });
    if (Math.random() < dt * 34) { const x = k.wx + (Math.random() - 0.5) * 120; crack(x, k.wy, 2, 150); puff(x, k.wy - 6, 3, 130, 0.7); }
    if (u > 0.25 && !k.said) {
      k.said = true;
      if (k.who[0] === 'mate') toast(`${N('mate')}: "Do not slow down for me!"`);
      else if (k.i >= 0) toast(`${k.names[0]}: "Get ${N('sci')} down this mountain!"`);
    }
    if (u >= 1) {
      k.hit = true; k.tH = 0; R.holes.push({ x: k.x, y: k.y });
      for (const id of k.who) { const m = member(id); if (m) G.party.splice(G.party.indexOf(m), 1); G.lost.push(id); track('person_taken', { level: G.level.id, monster: 'giant', decoy: false }); }
      if (k.i < 0) { G.fix.started = false; G.fix.on = false; R.gate.broken = true; }
      else {
        // the machine goes over and over and lies where it stops, its lamp still on
        const sd = -k.side || 1, an = q.a + sd * 0.9; R.sleds.splice(k.i, 1);
        R.wrecks.push({ x0: q.x, y0: q.y, x1: q.x + Math.cos(an) * 96, y1: q.y + Math.sin(an) * 96, x: q.x, y: q.y, z: 0, a: q.a, a1: q.a + sd * 1.1, side: sd, t: 0 });
      }
      G.shake = 15; puff(k.x, k.y, 46, 230, 0.9); crack(k.x, k.y, 22, 230); sfx.caught(); sfx.growl(); noiseHit(300, 0.8, 0.5, 0.7, 'lowpass'); tone(140, 45, 0.6, 0.9, 'sawtooth'); buzz('heavy'); hud();
    }
    return;
  }
  k.tH += dt; G.shake = Math.max(G.shake, 6 * (1 - k.tH / (RIDE.out + RIDE.down)));
  if (k.tH > RIDE.out + RIDE.down + 0.25) { R.strike = null; for (const o of R.sleds) { o.fear = false; o.fled = 0; } taken(k); }
}
function taken(k) {
  const R = G.raid, [a, b] = k.names;
  R.beat = null;
  if (k.who[0] === 'mech') { note(`${a} held the gate until you were through. Then the giant leviathan came up under the wheel and took ${a}.`); checkpoint(1); }
  else if (k.who[0] === 'mate') { note(`The giant leviathan came up under ${a}'s snowmobile and took ${a}. The machine is lying in the snow with its headlight still on.`); checkpoint(2); }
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
  for (const w of R.wrecks) if (w.t < 1.3) { w.t += dt; const u = clamp(w.t / 1.05, 0, 1), e = 1 - (1 - u) * (1 - u); w.x = w.x0 + (w.x1 - w.x0) * e; w.y = w.y0 + (w.y1 - w.y0) * e; w.z = Math.max(0, Math.sin(Math.min(1, u * 1.35) * Math.PI) * 52); if (w.z < 2 && !w.down && u > 0.5) { w.down = true; puff(w.x, w.y, 14, 120, 0.6); crack(w.x, w.y, 6, 110); sfx.thump(); } }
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
    note('You are in range. Use the Radio and call the base for a pickup. The helicopter will take a minute to reach you. Stay near the marker, and keep riding: circle it to stay clear of the leviathans.', { hi: ['radio'] });
    hud();
  }
  const b = R.beat;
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
    } else if (b.kind === 'open' && p.y < g.y - RIDE.through) { R.beat = { kind: 'take', t: 0 }; strike(['mech'], -1, RIDE.buildGate); }
  }
  // nothing touches Ansel: said the first time a leviathan has thrown you both, once he is up
  if (s.hits > 0 && !R.told.pass && !s.fall && !R.strike) {
    R.told.pass = true;
    note(`The leviathan threw you both off. Then it went right past ${N('sci')} and did not touch him. ${N('sci')} did not even flinch. Get back on before the leviathan comes round again.`);
  }
  if (G.radio && !R.told.radio) {
    R.told.radio = true;
    for (let i = 0; i < RIDE.moreAtRadio; i++) spawnMonster('leviathan', 1100);
    sfx.wake(); G.shake = Math.max(G.shake, 6); toast('Another leviathan is coming. Hold out!');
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
  for (const h of R.holes) if (vis(h.x, h.y, 140)) { const live = R.strike && R.strike.hit && R.strike.x === h.x ? ease(R.strike.tH / 0.4) : 1, g = ctx.createRadialGradient(h.x, h.y, 5, h.x, h.y, 92 * live + 1); g.addColorStop(0, 'rgba(6,10,18,.95)'); g.addColorStop(0.55, 'rgba(14,22,36,.9)'); g.addColorStop(0.72, 'rgba(214,226,240,.85)'); g.addColorStop(1, 'rgba(236,243,250,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(h.x, h.y, 92 * live + 1, 0, 7); ctx.fill(); }
  const k = R.strike;
  if (k && k.pts.length > 1) {
    const line = () => { ctx.beginPath(); k.pts.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y))); }; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const [w, c] of [[96, 'rgba(250,253,255,.6)'], [70, 'rgba(92,120,158,.5)'], [30, 'rgba(48,68,102,.45)']]) { ctx.lineWidth = w; ctx.strokeStyle = c; line(); ctx.stroke(); }
  }
  for (const q of R.sleds) { strokeTrail(q.track, 40, '104,130,166', 0.34, 11, 0, 0, false); strokeTrail(q.track, 40, '244,248,252', 0.4, 4.5, 0, 0, false); if (vis(q.x, q.y, 60)) drawSledShadow(q.x, q.y, q.a); }
  for (const w of R.wrecks) if (vis(w.x, w.y, 60)) drawSledShadow(w.x, w.y, w.a + (w.a1 - w.a) * clamp(w.t / 1.05, 0, 1));
}
// the wave of snow it pushes up as it comes: a long heap of broken slabs, steep in front
function drawWave(k) {
  const x = k.wx, y = Y(k.wy), u = clamp(k.t / k.build, 0, 1), h = 26 + 30 * Math.min(1, u * 2.2), w = k.i < 0 ? 118 : 84;
  const g = ctx.createLinearGradient(0, y - h, 0, y + 10); g.addColorStop(0, '#f4f8fc'); g.addColorStop(0.6, '#c3d2e4'); g.addColorStop(1, '#8fa5c1');
  ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x - w, y + 8);
  for (let i = 0; i <= 26; i++) { const t = i / 26 * 2 - 1; ctx.lineTo(x + t * w, y - h * Math.pow(Math.cos(t * Math.PI / 2), 0.8) * (0.86 + 0.14 * Math.sin(i * 2.7 + G.t * 19))); }
  ctx.lineTo(x + w, y + 8); ctx.closePath(); ctx.fill();
  for (let i = 0; i < 20; i++) { const t = ((i * 37) % 40) / 20 - 1, up = h * Math.cos(t * Math.PI / 2) * (0.35 + ((i * 13) % 10) / 14), sz = 5 + (i % 4) * 2.6; ctx.save(); ctx.translate(x + t * w * 0.92, y - up + Math.sin(G.t * 21 + i) * 3); ctx.rotate(i * 1.4 + Math.sin(G.t * 9 + i) * 0.3); ctx.fillStyle = i % 3 ? '#e8f0f8' : '#a9bcd6'; ctx.fillRect(-sz, -sz * 0.5, sz * 2, sz); ctx.restore(); }
}
export function drawRideUp(put) {
  const R = G.raid; if (!R || !R.ride) return;
  for (const q of R.sleds) if (vis(q.x, q.y, 80)) put(q.y, () => drawSledAt(q.x, q.y, q.a, { lean: q.lean, on: !!q.front, by: q.front, who: q.back, lift: q.v > 20 ? Math.sin(G.t * 47 + q.w * 2) * 0.35 : Math.sin(G.t * 38 + q.w) * 0.18 }));
  R.wrecks.forEach((w, i) => { if (vis(w.x, w.y, 120)) put(w.y, () => { const u = clamp(w.t / 1.05, 0, 1), q = Math.round(u * 26) / 26, spin = q < 1 ? q * (6.283 + 1.25) : 7.533; ctx.save(); ctx.translate(0, -w.z); drawSledKnocked(w.x, w.y, w.a + (w.a1 - w.a) * q, spin * w.side, 0, 0, 'wreck' + i); ctx.restore(); }); });
  const k = R.strike; if (!k) return;
  if (!k.hit) { if (vis(k.wx, k.wy, 260)) put(k.wy, () => drawWave(k)); return; }
  put(k.y + 60, () => drawGiant({ x: k.x, y: k.y, tt: k.tH + 0.12, t: G.t, size: RIDE.size, down: ease((k.tH - RIDE.out) / RIDE.down), lean: k.side,
    // whoever it came for, in its mouth: waving, whole, and gone under with it
    mouth: sc => k.who.forEach((id, i) => { ctx.save(); ctx.translate(i * 17 - (k.who.length - 1) * 8, i * 5); ctx.scale(sc, sc); drawPerson(lookOf(PEOPLE[id]), 0, 0, { key: id, facing: i ? 7 : 1, frame: 's', pose: { up: 1, wide: 1, wave: Math.floor(G.t * 7 + i) % 2 }, sc: 1.5, tilt: Math.sin(G.t * 11 + i * 2) * 0.22 }); ctx.restore(); }) }));
}
// the other machines' headlights, one still burning where a machine lies, and the snow the giant throws up catching them
export function rideLights(beam, pool) {
  const R = G.raid; if (!R) return;
  if (R.cine) { for (const q of R.sleds || []) if (q.lamp) beam(q.x + Math.cos(q.a) * 14, q.y + Math.sin(q.a) * 14, q.a, { reach: 330, half: 0.5, pool: 54 }, 0.85); return; }
  if (!R.ride) return;
  for (const q of R.sleds) beam(q.x + Math.cos(q.a) * 14, q.y + Math.sin(q.a) * 14, q.a, { reach: 470, half: 0.5, pool: 66 }, 0.85);
  for (const w of R.wrecks) beam(w.x, w.y, w.a + (w.a1 - w.a) * clamp(w.t / 1.05, 0, 1), { reach: 300, half: 0.5, pool: 62 }, Math.sin(G.t * 23 + w.x) * Math.sin(G.t * 1.9) > 0.86 ? 0.3 : 0.85);
  const k = R.strike; if (!k) return;
  if (!k.hit) pool(k.wx, k.wy - 20, 210, 0.5); else { pool(k.x, k.y - 150, 330, 0.72); pool(k.x, k.y, 230, 0.7); }
}
export function drawRideGlow() {
  const R = G.raid; if (!R) return;
  if (R.ride) { for (const q of R.sleds) if (vis(q.x, q.y, 60)) lampGlow(q.x, q.y, q.a); }
  else if (R.cine) for (const q of R.sleds || []) if (q.lamp) lampGlow(q.x, q.y, q.a);
}
