// THE DESCENT, in the game: what makes the escape from the raided camp (levels/raid.js) different
// from an ordinary mission. Everything here runs only on a level with `raid: true`; its state is G.raid.
//   - The map is a corridor, laid out the same every time (a fixed seed), with a snow fence across it
//     and one gate (RAID.gateY). The four you first rescued are with you from the first step.
//   - Three things happen whatever you do, one at each stage of the run:
//       1  the gate is iced shut. The mechanic frees it (a loud job) and holds it open. Once you are
//          through, the leviathan takes her at the wheel.
//       2  the pilot runs off making noise, the leviathans go for her, and one takes her.
//       3  someone screams behind you; the medic goes back, and is taken.
//     Each one is a checkpoint (G.raid.stage 1, 2, 3): if you are caught afterwards, meta/raid/index.js
//     starts you again from there. Nobody else in the line can be seized on this level.
//   - The scientist is never touched. The first time a leviathan passes right under him, the game says so
//     and does not explain it.
//   - After the third, the radio comes on. The pickup point is at the bottom of the run (the top of the map).
//   - The giant leviathan behind you is monsters/giant.js; the way out (no vehicle) is escapes/descent.js.
import { track } from '../core/analytics.js';
import { buzz } from '../run.js';
import { noiseHit, sfx, tone } from '../core/audio.js';
import { crack, puff } from '../core/fx.js';
import { hud } from '../core/hud.js';
import { note, toast } from '../core/messages.js';
import { F, G } from '../core/state.js';
import { clamp, dist } from '../core/util.js';
import { Y, cam, ctx, VW, setZoom, vis } from '../core/view.js';
import { spawnMonster } from '../monsters/index.js';
import { SEIZE_TIME, seize } from '../party/losses.js';
import { MONSTERS, PEOPLE } from '../registry.js';
import { quitMission } from '../level.js';
import { HUT_D } from '../world/buildings.js';
import { placeCocoons } from '../world/cocoons.js';
import { MAP_H, MAP_W } from '../world/map.js';
import { sceneryFits } from '../world/props.js';
import { terrainLayout } from '../world/terrain/index.js';

export const RAID = {
  gateY: 6900,          // the snow fence and its gate
  gateHalf: 40,         // half the width of the gateway
  gateTime: 9,          // seconds it takes the mechanic to free it
  gateNear: 170,        // come this close and the mechanic goes to it
  through: 90,          // this far past the open gate and the leviathan comes for her
  beat2Y: 5300,         // where the pilot runs
  beat3Y: 3800,         // where the medic goes back
  pickY: 820,           // the point far down the slope where the radio reaches the base: where you are going, and where the pickup lands
  rangeR: 120,          // come this close to it and you are in range
  hold: 1.5,            // seconds a leviathan has someone before it takes them (these cannot be stopped)
  decoyTime: 6,         // seconds the pilot runs before one has her, at the most
  backTime: 5,          // and the medic
  runSpeed: 150,        // how fast they run
  moreAtRadio: 2,       // leviathans that join when the radio is called
  seed: 20261224
};
// the middle of the run at a height: the trees stand back from it, so the way reads in the dark
export const laneX = y => MAP_W / 2 + Math.sin(y / 620) * 290 + Math.sin(y / 233) * 55;
// where a retry from each checkpoint puts you: the start, just past the gate, where the pilot ran, where the medic turned back
const startY = stage => [MAP_H - 760, RAID.gateY - 130, RAID.beat2Y - 120, RAID.beat3Y - 120][stage] || MAP_H - 760;
export const raidPick = () => ({ x: laneX(RAID.pickY), y: RAID.pickY });
export const gateSite = () => ({ x: laneX(RAID.gateY) + RAID.gateHalf + 34, y: RAID.gateY + 16 });

function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// The corridor. The same every time, so a retry from a checkpoint is the same slope.
export function makeRaidMap() {
  if (G.level.cine) return makeCineMap();
  const rng = mulberry(RAID.seed), R = (a, b) => a + rng() * (b - a);
  const start = { x: laneX(MAP_H - 760), y: MAP_H - 760 };
  G.pad = G.escape.place(start);
  // a few buildings off to the side of the way: somewhere a leviathan cannot reach you, and a chest
  G.huts = [];
  [[8080, 1], [7400, -1], [6240, 1], [5640, -1], [4520, 1], [3320, -1], [2320, 1]].forEach(([y, side], i) => {
    G.huts.push({ x: clamp(laneX(y) + side * R(300, 430), 200, MAP_W - 200), y, kind: ['cabin', 'shed', 'radio'][i % 3], chest: true, open: false, see: 0 });
  });
  G.bumps = [];
  G.scenery = [];
  const pick = raidPick();
  const tree = (x, y) => {
    if (x < 20 || x > MAP_W - 20 || y < 40 || y > MAP_H - 20) return;
    if (Math.abs(x - laneX(y)) < 84 || Math.abs(y - RAID.gateY) < 52) return;                 // the way, and the fence
    if (G.huts.some(h => Math.hypot(h.x - x, h.y - y) < 95 || (Math.abs(x - h.x) < 34 && y > h.y && y < h.y + HUT_D / 2 + 80))) return;
    if (Math.hypot(x - pick.x, y - pick.y) < 190 || Math.hypot(x - start.x, y - start.y) < 90) return;
    const o = G.scenery.length % 5 === 0 ? { x, y, rock: true, s: R(0.7, 1.5), v: rng() } : { x, y, s: R(0.8, 1.35), v: rng() };
    if (sceneryFits(o)) G.scenery.push(o);
  };
  for (let i = 0; i < 950; i++) tree(R(20, MAP_W - 20), R(40, MAP_H - 20));
  for (let g = 0; g < 26; g++) {
    const gy = R(300, MAP_H - 200), gx = clamp(laneX(gy) + (rng() < 0.5 ? -1 : 1) * R(190, 620), 120, MAP_W - 120), gr = R(90, 170);
    for (let i = 0; i < 26; i++) { const a = R(0, 6.283), r = gr * Math.sqrt(rng()); tree(gx + Math.cos(a) * r, gy + Math.sin(a) * r); }
  }
  terrainLayout(start);
  placeCocoons(start);
  return start;
}

// ---------- THE RAID AS A SCENE IN THE GAME'S OWN VIEW (meta/raid/index.js `playCine`) ----------
// The middle of the cutscene is not drawn over the photograph: it is the engine itself, with no controls. A level
// with `cine: true` lays out the camp (a fire, the lab, the workshop, a shed, trees behind), stands the people at
// camp round the fire, and lets real leviathans come in and take three of them the way they take people in a
// level (scriptTake: the same seizing and dragging). The camera is scripted (G.raid.cam). When it is over the
// mission is ended as a quit, and whoever started it carries on.
export const CINE = { takes: 3, hold: 0.8, end: 0.45, max: 12.5 };
const cineC = () => ({ x: MAP_W / 2, y: MAP_H / 2 });
function makeCineMap() {
  const c = cineC(), rng = mulberry(77), R = (a, b) => a + rng() * (b - a), start = { x: c.x + 54, y: c.y + 46 };
  G.pad = { x: c.x + 330, y: c.y + 250 };
  G.huts = [{ x: c.x - 118, y: c.y - 190, kind: 'radio', see: 0 }, { x: c.x + 122, y: c.y - 150, kind: 'cabin', see: 0 }, { x: c.x - 132, y: c.y + 190, kind: 'shed', see: 0 }];
  G.bumps = []; G.scenery = [];
  for (let i = 0; i < 900 && G.scenery.length < 150; i++) {
    const x = R(c.x - 900, c.x + 900), y = R(c.y - 950, c.y + 700), d = Math.hypot(x - c.x, (y - c.y) * 1.15);
    if (d < 400 || (Math.abs(x - c.x) < 60 && y < c.y) || G.huts.some(h => Math.hypot(h.x - x, h.y - y) < 110)) continue;
    const o = G.scenery.length % 6 === 0 ? { x, y, rock: true, s: R(0.7, 1.4), v: rng() } : { x, y, s: R(0.8, 1.35), v: rng() };
    if (sceneryFits(o)) G.scenery.push(o);
  }
  terrainLayout(start); placeCocoons(start);
  return start;
}
function cineSetup() {
  const c = cineC(), kinds = (G.level.cineCrowd || []).slice(0, 8), n = kinds.length, p = G.player;
  G.raid = { cine: true, t: 0, n: 0, wait: 1.9, cam: { x: c.x, y: c.y - 250 }, fire: { x: c.x, y: c.y }, told: {}, gate: { x: -999, y: -999, open: true, k: 1 }, names: {}, stage: 0 };
  p.x = c.x + 54; p.y = c.y + 46; p.fx = -1; p.fy = -1; G.path = [{ x: p.x, y: p.y }];
  kinds.forEach((type, i) => {
    const a = Math.PI * 2 * (0.1 + 0.8 * (i + 0.5) / n), x = c.x + Math.sin(a) * 52, y = c.y - Math.cos(a) * 44 - 4;
    G.party.push({ role: PEOPLE[type] || PEOPLE.sci, x, y, fx: x < c.x ? 1 : -1, hx: (c.x - x) / 60, hy: (c.y - y) / 60, solo: { tx: x, ty: y } });
  });
  G.seizeTold = true; G.started = false;
  setZoom(1.3);
}
function updateCine(dt) {
  const R = G.raid, c = R.fire;
  R.t += dt;
  // the camera: down from the trees onto the camp, then a slow drift in
  const k = Math.min(1, R.t / 3.2), e = k * k * (3 - 2 * k);
  R.cam.x = c.x + Math.sin(R.t * 0.3) * 14; R.cam.y = c.y - 230 + 230 * e + Math.min(70, R.t * 6);
  G.pops.length = 0; G.warm = 100; G.boost = 0; G.medicCd = 99; G.mechCd = 99; G.rings.length = 0;      // (no words, no skills going off: it is a scene)
  for (const f of G.party) if (f.solo && !f.seized) runSolo(f, dt);
  // they come in from the trees, one after another; each takes someone and drags them back
  if (!G.beasts.length && R.t > 0.4) for (let i = 0; i < 3; i++) { const m = spawnMonster('leviathan', 500); m.x = c.x + [-30, 150, -210][i]; m.y = c.y + [-400, -460, 360][i]; m.a = Math.PI / 2; m.hist = []; m.trail = []; m.state = 'hunt'; m.rest = 0; }
  const free = !G.seize && !G.haul;
  if (free) R.wait -= dt;
  if (free && R.wait <= 0 && R.n < CINE.takes) {
    // (whichever of them is nearest somebody goes for that somebody)
    const pool = G.party.filter(f => !f.seized), near = q => Math.min(...pool.map(f => dist(f, q)));
    const m = pool.length ? G.beasts.filter(q => !q.fed).sort((a, b2) => near(a) - near(b2))[0] : null;
    if (m && pool.length) {
      const f = pool.sort((a, b2) => dist(a, m) - dist(b2, m))[0];
      if (dist(m, f) > 34) { m.prey = f; m.preyBy = 'raid'; m.preyEdge = 2.3; m.preyTurn = 2.5; m.state = 'hunt'; }
      else {
        R.n++; R.wait = 0.2; scriptTake(f); if (G.seize) G.seize.t = SEIZE_TIME - CINE.hold;
        // the first one taken: everybody else runs
        if (R.n === 1) for (const q of G.party) if (q !== f) { const a = Math.atan2(q.y - c.y, q.x - c.x) + (Math.random() - 0.5); q.solo = { tx: clamp(q.x + Math.cos(a) * 95, c.x - 120, c.x + 120), ty: q.y + Math.abs(Math.sin(a)) * 150 + 60 + Math.random() * 80 }; }
      }
    }
  }
  if (R.n === 1 && !R.told.ran) { R.told.ran = true; const p = G.player; p.fx = 0; p.fy = 1; }
  if (((R.n >= CINE.takes || !G.party.length) && free && R.wait < -CINE.end) || R.t > CINE.max) { if (!R.told.end) { R.told.end = true; quitMission(false); } }
}
export function drawCineUp(put) {
  const R = G.raid; if (!R || !R.cine) return;
  const f = R.fire;
  put(f.y + 1, () => {
    const t = G.t, gy = Y(f.y), tongue = (off, wd, h2, col, ph) => { const sway = Math.sin(t * 7 + ph) * 1.6, top = gy - 2 - h2 * (0.86 + Math.sin(t * 11 + ph) * 0.14); ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(f.x + off - wd, gy); ctx.quadraticCurveTo(f.x + off - wd * 1.1 + sway * 0.3, gy - h2 * 0.5, f.x + off + sway, top); ctx.quadraticCurveTo(f.x + off + wd * 1.1 + sway * 0.3, gy - h2 * 0.5, f.x + off + wd, gy); ctx.fill(); };
    ctx.fillStyle = '#2a2018'; ctx.beginPath(); ctx.ellipse(f.x, gy, 11, 4.4, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#5c6470'; for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283; ctx.beginPath(); ctx.ellipse(f.x + Math.cos(a) * 11, gy + Math.sin(a) * 4.6, 2.6, 1.8, 0, 0, 7); ctx.fill(); }
    tongue(-4, 4, 16, '#e0661a', 1); tongue(4, 4, 18, '#e87a1c', 2.3); tongue(0, 5.5, 23, '#f2a516', 0); tongue(0, 3, 14, '#ffe08a', 4);
  });
}

// (called from reset() in level.js, before the monsters are placed) the party is with you already,
// and a retry starts from the checkpoint the level was handed (`attempt.stage`)
export function raidSetup() {
  if (G.level.cine) { cineSetup(); return; }
  const at = G.attempt || {}, stage = clamp(at.stage | 0, 0, 3), info = G.level.raidInfo || {}, p = G.player;
  G.raid = {
    stage, beat: null, t: 0, told: {},
    gate: { x: laneX(RAID.gateY), y: RAID.gateY, open: stage >= 1, k: stage >= 1 ? 1 : 0 },
    names: { sci: 'Ansel', mech: 'Rosa', pilot: 'Mara', medic: 'Tomas', ...(info.names || {}) },
    kid: info.kid || null
  };
  p.y = startY(stage); p.x = laneX(p.y);
  G.path = [{ x: p.x, y: p.y + 90 }, { x: p.x, y: p.y }];
  G.roles.forEach((role, i) => G.party.push({ role, x: p.x + (i % 2 ? 9 : -9), y: p.y + 16 * (i + 1), fx: 0, hx: 0, hy: -1 }));
  G.seizeTold = true;               // (the "you have 3 seconds" card is about something that cannot be done here)
  if (stage >= 1) G.fix.ready = true;
}

const N = k => G.raid.names[k];
const who = id => G.party.find(f => f.role.id === id) || null;
const leviathans = () => G.beasts.filter(m => m.type === 'leviathan');
function checkpoint(stage) {
  const R = G.raid;
  R.stage = stage; R.beat = null;
  track('raid_checkpoint', { stage });
  toast('Checkpoint');
  hud();
}

// A leviathan takes someone, and nothing you do stops it. The nearest one comes up beside them.
function scriptTake(f) {
  if (G.seize) { G.seize.f.seized = false; G.seize.b.fed = false; G.seize = null; }
  let b = leviathans().filter(m => !m.fed).sort((a, c) => dist(a, f) - dist(c, f))[0];
  if (!b) b = spawnMonster('leviathan', 400);
  if (dist(b, f) > 44) {
    const p = G.player, a = Math.atan2(f.y - p.y, f.x - p.x);
    b.x = f.x + Math.cos(a) * 24; b.y = f.y + Math.sin(a) * 24; b.a = a + Math.PI; b.hist = []; b.trail = [];
  }
  b.prey = null; b.preyBy = null; b.rise = 1; b.fed = false;
  f.solo = null; f.atJob = false; f.decoy = null;
  seize(b, f);
  if (G.seize && G.seize.f === f) { G.seize.script = true; G.seize.t = SEIZE_TIME - RAID.hold; }
}
const gone = id => (G.lost || []).includes(id) && !G.haul && !G.seize;

function startGate() {
  const R = G.raid, f = who('mech'), fx = G.fix;
  if (!f) { R.gate.open = true; fx.ready = true; toast('The gate is open'); checkpoint(1); return; }
  f.atJob = true; fx.started = true; fx.done = 0; fx.ready = false;
  R.beat = { kind: 'gate', t: 0 };
  note(`The gate in the snow fence is iced shut. ${N('mech')}: "I can free it. When it opens, go. Do not wait for me."`);
}
function startDecoy() {
  const R = G.raid, f = who('pilot'), p = G.player;
  if (!f) { checkpoint(2); return; }
  const side = p.x < MAP_W / 2 ? 1 : -1;
  f.solo = { tx: clamp(p.x + side * 560, 80, MAP_W - 80), ty: p.y + 120, loud: true };
  R.beat = { kind: 'decoy', t: 0, tick: 0 };
  for (const b of leviathans()) if (!b.fed) { b.prey = f; b.preyBy = 'raid'; b.preyEdge = 1.25; }
  note(`The leviathans are closing in from both sides. ${N('pilot')}: "They go for noise. I will give them some. Get ${N('sci')} down this mountain."`);
}
function startBack() {
  const R = G.raid, f = who('medic'), p = G.player;
  if (!f) { lastTwo(); return; }
  f.solo = { tx: p.x, ty: Math.min(MAP_H - 80, p.y + 640) };
  R.beat = { kind: 'back', t: 0 };
  tone(1250, 820, 0.22, 0.7, 'triangle'); tone(1400, 900, 0.16, 0.5, 'triangle', 0.5);
  note(R.kid ? `Behind you, back toward the camp, a child is screaming. ${N('medic')} stops. "That is ${R.kid}." ${N('medic')} is already running.`
    : `Behind you, back toward the camp, someone is screaming for help. ${N('medic')} stops. "I cannot leave them." ${N('medic')} is already running.`);
}
function lastTwo() {
  note(`It is only you and ${N('sci')} now. Keep going down to the marker. From there the radio will reach the base.`);
  checkpoint(3);
}

// someone running on their own (the pilot drawing them off, the medic going back): straight for where they are going
function runSolo(f, dt) {
  const s = f.solo, dx = s.tx - f.x, dy = s.ty - f.y, d = Math.hypot(dx, dy) || 1, step = Math.min(d, RAID.runSpeed * dt);
  f.x += dx / d * step; f.y += dy / d * step; f.hx = dx / d; f.hy = dy / d;
  if (Math.abs(dx) > 0.3) f.fx = Math.sign(dx);
  f.moving = step > 0.2; f.walk = (f.walk || 0) + dt * 15; f.walkAt = G.t;
}

// (every frame, from update() in level.js, before the monsters move)
export function updateRaid(dt) {
  const R = G.raid;
  if (!R) return;
  if (R.cine) { if (G.mode === 'play') updateCine(dt); return; }
  const p = G.player, fx = G.fix, g = R.gate;
  G.level.loot.radio = !!R.inRange;                  // the radio is no use until you are far enough down to reach the base
  g.k += ((g.open ? 1 : 0) - g.k) * Math.min(1, dt * 3);
  for (const f of G.party) if (f.solo && !f.seized) runSolo(f, dt);
  if (!F.playing) return;
  R.t += dt;
  if (!R.told.start && R.t > 0.6) {
    R.told.start = true;
    if (R.stage === 0) note('The camp is gone. There is a military base at the foot of the mountain, but your radio cannot reach the base from up here. Run down the mountain to the marker, where the radio will be in range, and call them for a pickup. The giant leviathan is coming down the slope behind you. Do not stop for long.');
    else toast('Get down to the marker and call the base');
  }
  // in range: far enough down. The card says to call, with the Radio button lit; from then on the button stays.
  if (!R.inRange && !R.beat && R.stage >= 3 && !G.inside && Math.hypot(p.x - laneX(RAID.pickY), p.y - RAID.pickY) < RAID.rangeR) {
    R.inRange = true; G.level.loot.radio = true;
    const rb = document.getElementById('radio'); if (rb) rb.hidden = false;
    tone(1200, 0, 0.12, 0.1, 'square'); tone(1600, 0, 0.12, 0.12, 'square', 0.12); buzz('medium');
    note('You are in range. Use the Radio and call the base for a pickup. The helicopter will take a minute to reach you: hold out here.', { hi: ['radio'] });
    hud();
  }
  const b = R.beat;
  if (!b) {
    if (R.stage === 0 && p.y < g.y + RAID.gateNear) startGate();
    else if (R.stage === 1 && p.y < RAID.beat2Y) startDecoy();
    else if (R.stage === 2 && p.y < RAID.beat3Y) startBack();
  } else {
    b.t += dt;
    if (b.kind === 'gate') {
      // the mechanic at the wheel: a loud job (the leviathans hear it and come for the gate)
      const f = who('mech');
      if (!f) { g.open = true; fx.ready = true; fx.on = false; fx.started = false; checkpoint(1); }
      else {
        fx.on = dist(f, G.escape.workSpot()) < 8;
        if (fx.on) {
          fx.done += dt; fx.tick -= dt;
          if (fx.tick <= 0) { fx.tick = 0.3; sfx.clank(0.8); if (Math.random() < 0.4) sfx.wrench(); }
          if (fx.done >= fx.total) {
            fx.done = fx.total; fx.on = false; fx.ready = true; g.open = true; b.kind = 'open'; b.t = 0;
            tone(180, 90, 0.4, 0.5, 'sawtooth'); noiseHit(900, 1, 0.3, 0.5, 'lowpass'); G.shake = Math.max(G.shake, 5); buzz('medium');
            toast('The gate is open. Go!');
          }
        }
      }
    } else if (b.kind === 'open') {
      // she holds it until you are through; then the leviathan that came for the noise has her
      const f = who('mech');
      if (!f) checkpoint(1);
      else if (p.y < g.y - RAID.through) { b.kind = 'take'; b.who = 'mech'; b.t = 0; scriptTake(f); }
    } else if (b.kind === 'decoy') {
      const f = who('pilot');
      if (!f) checkpoint(2);
      else {
        b.tick -= dt;
        if (b.tick <= 0) { b.tick = 0.32; G.rings.push({ x: f.x, y: f.y, t: G.t }); if (dist(f, p) < 520) sfx.step(0.1); }
        if (b.t > 0.4 && !b.said) { b.said = true; G.pops.push({ x: f.x, y: f.y - 26, t: G.t, text: 'OVER HERE!', long: true }); }
        const near = leviathans().some(m => !m.fed && dist(m, f) < 34);
        if ((near && b.t > 1.6) || b.t > RAID.decoyTime) { b.kind = 'take'; b.who = 'pilot'; b.t = 0; scriptTake(f); }
      }
    } else if (b.kind === 'back') {
      const f = who('medic'), giant = G.beasts.find(m => m.type === 'giant');
      if (!f) lastTwo();
      else if (b.t > RAID.backTime || (giant && f.y > giant.y - 150) || (b.t > 1.6 && leviathans().some(m => !m.fed && dist(m, f) < 34))) { b.kind = 'take'; b.who = 'medic'; b.t = 0; scriptTake(f); }
    } else if (b.kind === 'take' && gone(b.who)) {
      for (const m of leviathans()) if (m.preyBy === 'raid') { m.prey = null; m.preyBy = null; m.preyEdge = 1; }
      if (b.who === 'mech') {
        fx.started = false;
        note(`${N('mech')} held the gate until you were through. Then the leviathan came up at the wheel and took ${N('mech')}.`);
        checkpoint(1);
      } else if (b.who === 'pilot') {
        note(`${N('pilot')} led the leviathans away from you. One of them took ${N('pilot')}.`);
        checkpoint(2);
      } else {
        note(`${N('medic')} ran back into the dark. The screaming stopped. "Keep moving," says ${N('sci')}. He does not look back.`);
        lastTwo();
      }
    }
  }
  // the scientist: a leviathan that is after something goes right under him, and does nothing
  const s = who('sci');
  if (s && !R.told.pass && R.stage >= 1 && !R.beat && !G.inside) {
    const m = leviathans().find(q => !q.fed && MONSTERS.leviathan.isAttacking(q) && dist(q, s) < 26 && dist(q, p) > 34);
    if (m) {
      R.told.pass = true;
      G.rings.push({ x: s.x, y: s.y, t: G.t });
      G.pops.push({ x: s.x, y: s.y - 30, t: G.t, text: 'IT PASSED ' + N('sci').toUpperCase(), long: true });
      note(`The leviathan went right under ${N('sci')}, and did not touch him. ${N('sci')} did not even flinch.`);
    }
  }
  // the radio has been called: more of the squadron come
  if (G.radio && !R.told.radio) {
    R.told.radio = true;
    for (let i = 0; i < RAID.moreAtRadio; i++) spawnMonster('leviathan', 1100);
    sfx.wake(); G.shake = Math.max(G.shake, 6);
    toast('More leviathans are coming. Hold out!');
  }
}

// The fence can only be crossed at the gate, and only when it is open. (world/buildings.js canStep asks.)
export function raidBlocks(ox, oy, nx, ny) {
  const R = G.raid; if (!R || R.cine) return false;
  const gy = R.gate.y;
  if ((oy >= gy) === (ny >= gy)) return false;
  return !(R.gate.open && Math.abs(nx - R.gate.x) < RAID.gateHalf - 4 && Math.abs(ox - R.gate.x) < RAID.gateHalf - 4);
}
// the arrow to where you are going next (the way out's `marker`)
export function raidMarker() {
  const R = G.raid; if (!R || R.cine || G.radio) return null;
  const q = raidPick();
  return { x: q.x, y: q.y, color: '#e0531f', letter: 'R', id: 'pad' };
}
// (a second arrow, while the gate is still shut: the way through the fence)
export function raidGateMarker() {
  const R = G.raid; if (!R || R.cine || R.gate.open || G.mode !== 'play') return null;
  return { x: R.gate.x, y: R.gate.y, color: G.fix.started ? '#b3261e' : '#f2a516', letter: 'G', id: 'gate' };
}
// how far there is to go, and how much signal: a small plate under the bars (screen pixels; from draw() in core/render.js)
export function drawRaidHud(top) {
  const R = G.raid; if (!R || R.cine || G.mode !== 'play' || G.radio) return;
  const p = G.player, q = raidPick(), d = Math.max(0, Math.hypot(p.x - q.x, p.y - q.y) - RAID.rangeR), total = MAP_H - 760 - RAID.pickY;
  const k = R.inRange ? 1 : clamp(1 - d / total, 0, 0.99), bars = R.inRange ? 4 : Math.floor(k * 4);
  const text = R.inRange ? 'In range: use the Radio' : `Radio range in ${Math.round(d / 10)} m`;
  ctx.font = '800 12px system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  const tw = ctx.measureText(text).width, w = tw + 50, x = ctx.canvas.clientWidth / 2 - w / 2, y = top + 18;
  ctx.fillStyle = R.inRange && Math.floor(G.t * 3) % 2 ? 'rgba(31,120,72,.92)' : 'rgba(22,32,44,.8)'; ctx.beginPath(); ctx.roundRect(x, y - 12, w, 24, 12); ctx.fill();
  for (let i = 0; i < 4; i++) { ctx.fillStyle = i < bars ? (R.inRange ? '#fff' : '#f2a516') : 'rgba(255,255,255,.28)'; ctx.fillRect(x + 11 + i * 6, y + 6 - (4 + i * 3), 4, 4 + i * 3); }
  ctx.fillStyle = '#fff'; ctx.fillText(text, x + 40, y + 0.5);
  ctx.textBaseline = 'alphabetic';
}

// ---------- drawing: the snow fence, its gate and the wheel that works it ----------
// Each piece is painted once, large, and reduced (the house rule for art drawn in code).
const PX = 6, SPAN = 64, POST_H = 30;
let spanPic = null, leafPic = null, winchPic = null;
const canvasOf = (w, h) => { const c = document.createElement('canvas'); c.width = Math.ceil(w); c.height = Math.ceil(h); return c; };
function shrunk(w, h, paint) {
  const big = canvasOf(w * PX * 3, h * PX * 3), x = big.getContext('2d');
  x.scale(PX * 3, PX * 3); x.lineCap = 'round'; x.lineJoin = 'round'; paint(x);
  const out = canvasOf(w * PX, h * PX), o = out.getContext('2d');
  o.imageSmoothingEnabled = true; o.imageSmoothingQuality = 'high'; o.drawImage(big, 0, 0, out.width, out.height);
  return out;
}
function build() {
  // one span of fence: two timber posts, slats between them, snow along the top and piled at the foot
  spanPic = shrunk(SPAN, POST_H + 10, x => {
    x.translate(0, POST_H + 4);
    for (let i = 0; i < 9; i++) { const sx = 4 + i * 7.1, lean = Math.sin(i * 2.3) * 0.5; x.fillStyle = i % 2 ? '#5d5346' : '#6b6052'; x.fillRect(sx + lean, -POST_H + 6 + (i % 3), 4.6, POST_H - 8 - (i % 3)); x.fillStyle = 'rgba(20,16,12,.35)'; x.fillRect(sx + lean + 3.4, -POST_H + 6 + (i % 3), 1.2, POST_H - 8 - (i % 3)); }
    x.fillStyle = '#4a4035'; x.fillRect(0, -POST_H + 10, SPAN, 2.6); x.fillRect(0, -11, SPAN, 2.6);
    x.fillStyle = '#3a3027'; x.fillRect(-2.2, -POST_H, 4.4, POST_H); x.fillRect(SPAN - 2.2, -POST_H, 4.4, POST_H);
    x.fillStyle = '#eef4fa'; x.beginPath(); x.ellipse(0, -POST_H, 4, 2.2, 0, 0, 7); x.ellipse(SPAN, -POST_H, 4, 2.2, 0, 0, 7); x.fill();
    x.fillRect(0, -POST_H + 8.6, SPAN, 1.8);
    x.fillStyle = '#e4edf6'; x.beginPath(); x.moveTo(0, 2); for (let i = 0; i <= 8; i++) x.lineTo(i * SPAN / 8, -3.5 - Math.abs(Math.sin(i * 1.7)) * 3.5); x.lineTo(SPAN, 2); x.closePath(); x.fill();
  });
  // one leaf of the gate: a steel frame with bars
  leafPic = shrunk(RAID.gateHalf, POST_H + 8, x => {
    x.translate(0, POST_H + 4); x.strokeStyle = '#7c8794'; x.lineWidth = 2.2;
    x.strokeRect(1.5, -POST_H + 3, RAID.gateHalf - 3, POST_H - 5);
    x.lineWidth = 1.5; for (let i = 1; i < 5; i++) { x.beginPath(); x.moveTo(1.5 + i * (RAID.gateHalf - 3) / 5, -POST_H + 3); x.lineTo(1.5 + i * (RAID.gateHalf - 3) / 5, -2); x.stroke(); }
    x.strokeStyle = '#9aa5b3'; x.beginPath(); x.moveTo(1.5, -2); x.lineTo(RAID.gateHalf - 1.5, -POST_H + 3); x.stroke();
    x.fillStyle = 'rgba(238,244,250,.9)'; x.fillRect(1.5, -POST_H + 1.4, RAID.gateHalf - 3, 1.8);
  });
  // the winch: a steel box on a post, a hand wheel, a lamp on top
  winchPic = shrunk(30, 44, x => {
    x.translate(15, 40);
    x.fillStyle = '#3a3027'; x.fillRect(-2.4, -24, 4.8, 24);
    x.fillStyle = '#56616e'; x.fillRect(-9, -34, 18, 13); x.fillStyle = '#3f4954'; x.fillRect(-9, -23.5, 18, 2.5);
    x.strokeStyle = '#c9a227'; x.lineWidth = 1.8; x.beginPath(); x.arc(0, -27.5, 5.2, 0, 7); x.stroke();
    x.lineWidth = 1.2; for (let i = 0; i < 3; i++) { const a = i * Math.PI / 3; x.beginPath(); x.moveTo(-Math.cos(a) * 5.2, -27.5 - Math.sin(a) * 5.2); x.lineTo(Math.cos(a) * 5.2, -27.5 + Math.sin(a) * 5.2); x.stroke(); }
    x.fillStyle = '#2b3138'; x.fillRect(-1.6, -39, 3.2, 5); x.fillStyle = '#ffd98a'; x.beginPath(); x.arc(0, -40, 2.4, 0, 7); x.fill();
    x.fillStyle = '#eef4fa'; x.beginPath(); x.ellipse(0, -34.4, 9.4, 1.8, 0, 0, 7); x.fill();
  });
}
// flat on the snow: the fence's shadow, and the worn snow through the gateway
// the marker where the radio is in range: a ring on the snow and a lit beacon pole (it shows in the dark: core/night.js)
export function drawRaidGoalFlat() {
  const R = G.raid; if (!R || R.cine || G.radio || G.rend) return;
  const q = raidPick(); if (!vis(q.x, q.y, 320)) return;
  ctx.fillStyle = 'rgba(255,170,90,.14)'; ctx.beginPath(); ctx.arc(q.x, q.y, RAID.rangeR, 0, 7); ctx.fill();
  ctx.strokeStyle = R.inRange ? '#1f9d55' : `rgba(224,83,31,${0.7 + 0.3 * Math.sin(G.t * 5)})`; ctx.lineWidth = 5; ctx.setLineDash([18, 12]); ctx.lineDashOffset = -G.t * 16;
  ctx.beginPath(); ctx.arc(q.x, q.y, RAID.rangeR, 0, 7); ctx.stroke(); ctx.setLineDash([]); ctx.lineDashOffset = 0;
  const k = (G.t * 0.6) % 1; ctx.strokeStyle = `rgba(224,83,31,${0.5 * (1 - k)})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(q.x, q.y, RAID.rangeR + k * 90, 0, 7); ctx.stroke();
}
export function drawRaidGoalUp(put) {
  drawCineUp(put);
  const R = G.raid; if (!R || R.cine || G.radio || G.rend) return;
  const q = raidPick(); if (!vis(q.x, q.y, 320)) return;
  put(q.y - 30, () => {
    const x = q.x, gy = Y(q.y - 30), fl = 0.7 + 0.3 * Math.sin(G.t * 6);
    ctx.strokeStyle = '#2b3442'; ctx.lineWidth = 2.4; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x, gy); ctx.lineTo(x, gy - 52); ctx.stroke();
    ctx.fillStyle = `rgba(255,120,60,${0.3 * fl})`; ctx.beginPath(); ctx.arc(x, gy - 54, 20 * fl, 0, 7); ctx.fill();
    ctx.fillStyle = '#ff7a3c'; ctx.beginPath(); ctx.arc(x, gy - 54, 4.5, 0, 7); ctx.fill(); ctx.fillStyle = '#fff1c2'; ctx.beginPath(); ctx.arc(x, gy - 54, 2, 0, 7); ctx.fill();
    for (let i = 1; i <= 2; i++) { const rk = ((G.t * 0.8 + i * 0.5) % 1); ctx.strokeStyle = `rgba(255,150,90,${0.6 * (1 - rk)})`; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(x, gy - 54, 8 + rk * 18, -2.4, -0.74); ctx.stroke(); }
  });
}
export function drawRaidFlat() {
  const R = G.raid; if (!R || R.cine) return;
  const g = R.gate;
  ctx.fillStyle = 'rgba(52,74,108,.3)'; ctx.fillRect(cam.x - 20, g.y + 1, VW + 40, 9);
  ctx.fillStyle = 'rgba(92,120,158,.28)'; ctx.beginPath(); ctx.ellipse(g.x, g.y + 4, RAID.gateHalf + 6, 60, 0, 0, 7); ctx.fill();
}
export function drawRaidUp(put) {
  const R = G.raid; if (!R || R.cine) return;
  if (!spanPic) build();
  const g = R.gate, gy = Y(g.y), h = spanPic.height / PX, top = gy - h + 6;
  put(g.y, () => {
    const x0 = Math.floor((cam.x - SPAN) / SPAN) * SPAN, x1 = cam.x + VW + SPAN;
    for (let x = x0; x < x1; x += SPAN) {
      if (x + SPAN > g.x - RAID.gateHalf && x < g.x + RAID.gateHalf) continue;       // the gateway
      ctx.drawImage(spanPic, x, top, SPAN, h);
    }
    // the gateway's own posts, and its two leaves: shut across it, or swung back flat against the fence
    const lw = RAID.gateHalf * (1 - 0.86 * g.k), lh = leafPic.height / PX;
    ctx.drawImage(leafPic, g.x - RAID.gateHalf, gy - lh + 4, lw, lh);
    ctx.save(); ctx.translate(g.x + RAID.gateHalf, 0); ctx.scale(-1, 1); ctx.drawImage(leafPic, 0, gy - lh + 4, lw, lh); ctx.restore();
    ctx.fillStyle = '#2f2720';
    for (const sx of [-RAID.gateHalf - 3, RAID.gateHalf - 1]) ctx.fillRect(g.x + sx, gy - POST_H - 4, 4.5, POST_H + 4);
    ctx.fillStyle = '#eef4fa'; for (const sx of [-RAID.gateHalf - 1, RAID.gateHalf + 1]) { ctx.beginPath(); ctx.ellipse(g.x + sx, gy - POST_H - 4, 4.2, 2.2, 0, 0, 7); ctx.fill(); }
  });
  put(G.pad.y - 6, () => {
    const w = winchPic.width / PX, hh = winchPic.height / PX;
    ctx.drawImage(winchPic, G.pad.x - w / 2, Y(G.pad.y - 8) - hh + 4, w, hh);
  });
}
// (the giant: what it has been through is gone)
export function raidCrush(y) {
  let n = 0;
  for (let i = G.scenery.length - 1; i >= 0; i--) if (G.scenery[i].y > y) { const o = G.scenery[i]; G.scenery.splice(i, 1); if (o.y < y + 90 && n++ < 4) { crack(o.x, o.y, 5, 120); puff(o.x, o.y, 6, 90, 0.6); } }
  for (let i = G.huts.length - 1; i >= 0; i--) if (G.huts[i].y > y - 30 && G.huts[i] !== G.inside) { const hh = G.huts[i]; G.huts.splice(i, 1); crack(hh.x, hh.y, 14, 170); puff(hh.x, hh.y, 26, 150, 0.9); }
  return n;
}
