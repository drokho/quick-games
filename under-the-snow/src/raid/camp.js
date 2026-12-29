// THE CAMP IN THE GAME'S OWN VIEW. One place, laid out once (PLAN), drawn by the engine with the photographed
// buildings, tents and trees, used for two things:
//   - the camp screen (meta/camp/scene.js, the "drawn" site): `campStill` has the engine draw the empty camp
//     once, the screen keeps that picture and animates its own people, fire and lights over it;
//   - the raid's cutscene (meta/raid/index.js `playCine`): a mission with `cine: true` on the same map, with
//     no controls. People stand round the fire, something comes through the trees, leviathans take people the
//     way they do in a level (scriptTake), the giant comes up under the fire, and the scene ends on the same
//     camp destroyed. `updateCamp` is its script; the camera is G.raid.cam.
// Everything is in world units measured from the middle of the map (C).
import { clean } from '../core/look.js';
import { G } from '../core/state.js';
import { clamp, dist } from '../core/util.js';
import { H, K, S, VH, VW, W, Y, aimCamera, cam, ctx, cv, dpr, setZoom } from '../core/view.js';
import farArt from '../art/gen/far.webp';
import { HUT_D, HUT_H, HUT_W } from '../world/buildings.js';
import { draw } from '../core/render.js';
import { borrowLevel } from '../level.js';
import { warmNight } from '../core/night.js';
import { inTurn, puff as mist, puffsClose, puffsOpen, trims, warmPuffs } from '../core/soft.js';
import { RAID_LEVEL } from '../levels/raid.js';
import { paintGiant } from '../meta/raid/scenes.js';
import { spawnMonster } from '../monsters/index.js';
import { SEIZE_TIME, drawFurrow, drawScuff, seize } from '../party/losses.js';
import { noiseHit, sfx, sledEngine } from '../core/audio.js';
import { puff as dust } from '../core/fx.js';
import { drawCan } from '../world/items.js';
import { PACE } from '../party/player.js';
import { PEOPLE } from '../registry.js';
import { placeCocoons } from '../world/cocoons.js';
import { drawFire as burn, drawFireBed, fireJobs } from '../art/fire.js';
import { pump, waiting } from '../monsters/art/sprites.js';
import { stats as figures } from '../party/figure.js';
import { drawGen, genMeta, genReady } from '../world/gen.js';
import { MAP_H, MAP_W } from '../world/map.js';
import { sceneryFits } from '../world/props.js';
import { terrainLayout } from '../world/terrain/index.js';
import { runSolo, scriptTake } from './descent.js';
import { drawSledAt, drawSledShadow, sledJobs } from '../sled/art.js';
import { dressMate } from './sleds.js';

export const PLAN = {
  wide: 400, deep: 640, look: [0, 4],          // what has to be in view, and the point in the middle of it
  fire: [0, 40], lab: [-104, -150], shop: [108, -104], mast: [6, -232], board: [-150, 26], crates: [168, -24],
  tents: [[-128, 112], [-106, 204], [152, 80]], pad: [112, 200], sleds: [[-62, 170, 1.42], [-31, 178, 1.57], [0, 170, 1.72]],      // the camp's three snowmobiles, facing down the mountain
  sci: [-82, -98], mech: [82, -52], pilot: [50, 152], bench: [70, -62], pipe: [142, -150]
};
// THE MILITARY BASE, after the raid: the same kind of place, laid out the same way (the lab and the workshop stand where
// the camp's did, so the screen's buttons do too), inside a wall with a gate, under floodlights, beside the airstrip.
export const BASE_PLAN = {
  wide: 400, deep: 640, look: [0, 4], base: true,
  fire: [0, 40], lab: [-104, -150], shop: [108, -104], mast: null, board: [-138, 24], crates: [168, -24],
  tents: [[152, 80]], pad: [112, 206], sled: [2, 108], hangar: [-106, 176], towers: [[-178, -212], [178, -212], [190, 254]], wallY: -262, strip: 304,
  sci: [-30, 22], mech: [82, -52], pilot: [50, 160], bench: [70, -62], pipe: null,
  guards: [[-34, -238, 4], [36, -238, 4], [160, 150, 6], [-168, -60, 2], [-40, 200, 3]]
};
const plan = () => (G.level && G.level.camp && G.level.camp.site === 'base' ? BASE_PLAN : PLAN);
const TOWER_W = 34, TOWER_H = TOWER_W * 453 / 90;
const MAST_H = 78;
const HORIZON = -384;                 // behind the trees the ground ends, and the mountain stands (drawCampFar)
const C = () => ({ x: MAP_W / 2, y: MAP_H / 2 });
const at = a => ({ x: MAP_W / 2 + a[0], y: MAP_H / 2 + a[1] });
const rng = seed => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const ease = k => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
const span = (t, a, b) => clamp((t - a) / (b - a), 0, 1);
// how large the camp is drawn so that all of it fits a view w by h (CSS pixels)
export const campScale = (w, h) => clamp(Math.min(w / PLAN.wide, (h - 96) / (PLAN.deep * K)), 0.6, 1.5);
const baseS = () => Math.min(1.7, Math.max(0.55, Math.min(window.innerWidth, window.innerHeight) / 470));
const setS = s => setZoom(s / baseS());
// puts the world point (wx, wy) at the screen point (sx, sy)
function aim(R, wx, wy, sx, sy) { R.cam.x = wx - sx / S + VW / 2; R.cam.y = wy - sy / (S * K) + VH * 0.56; }

// ---------- the map ----------
export function makeCampMap() {
  const PL = plan(), c = C(), R = rng(PL.base ? 31 : 77), r = (a, b) => a + R() * (b - a), o = G.level.camp || {}, start = at(PL.fire);
  G.pad = at(PL.pad);
  G.huts = [{ ...at(PL.lab), kind: 'lab', role: PEOPLE.sci, found: true, see: 0, dark: !!o.labDark }, { ...at(PL.shop), kind: PL.base ? 'shed' : 'cabin', see: 0 }];
  G.bumps = []; G.scenery = [];
  // the trees stand round the camp, thick behind it and thin in front
  for (let i = 0; i < 3200 && G.scenery.length < 300; i++) {
    const x = r(c.x - 820, c.x + 820), y = i < 1500 ? r(c.y + HORIZON + 8, c.y - 246) : r(c.y + HORIZON + 8, c.y + 800), e = Math.hypot((x - c.x) / 204, (y - c.y - 10) / 356);
    if (e < 1 || (y > c.y + 180 && R() < 0.72) || (y > c.y - 240 && y <= c.y + 180 && R() < 0.4)) continue;
    if (Math.abs(x - c.x + 30) < 26 && y < c.y) continue;                 // the way up into the trees
    if (!PL.base && Math.abs(x - c.x + 31) < 130 && y > c.y + 212) continue;      // the way the snowmobiles go out
    if (PL.base && y > c.y + PL.wallY - 10 && (Math.abs(x - c.x) < 330 || y > c.y + PL.strip - 70)) continue;      // the base: nothing grows inside the wall or on the strip
    const q = G.scenery.length % 7 === 0 ? { x, y, rock: true, s: r(0.7, 1.4), v: R() } : { x, y, s: r(0.8, 1.35), v: R() };
    if (sceneryFits(q)) G.scenery.push(q);
  }
  terrainLayout(start); placeCocoons(start);
  return start;
}
function propsFor(o) {
  const PL = plan(), n = Math.min(PL.tents.length, o.tents == null ? 3 : o.tents), list = [{ n: 'board', ...at(PL.board), w: 34 }];
  if (PL.base) {
    for (let wx = -505; wx <= 505; wx += 101) list.push(wx === 0 ? { n: 'gate', ...at([4, PL.wallY + 6]), w: 104, flat: true } : { n: 'wall', ...at([wx, PL.wallY]), w: 104, flat: true });
    list.push({ n: 'hangar', ...at(PL.hangar), w: 150 });
    list.push({ n: 'sled', ...at(PL.sled), w: 40, sled: true });
    for (const q of PL.towers) list.push({ n: 'tower', ...at(q), w: TOWER_W, tower: true });
  }
  [['tent1', 86], ['tent2', 68], ['tent1', 78, true]].slice(0, n).forEach(([name, w, flip], i) => list.push({ n: name, ...at(PL.tents[i]), w, flip: !!flip, tent: true, lit: i < (o.lit == null ? 3 : o.lit) }));
  // (on the camp screen they are part of the picture; in the raid they are R.sleds, and somebody rides them)
  if (PL.sleds && G.level.still) PL.sleds.slice(0, o.sleds || 0).forEach(q => list.push({ n: 'sled', ...at(q), w: 40, sled: true, a: q[2] }));
  if (o.crates !== false) list.push({ n: 'crates', ...at(PL.crates), w: 52 });
  return list;
}
// (from raidSetup in descent.js, for a level with `cine`)
export function campSetup() {
  const PL = plan(), c = C(), lv = G.level, o = lv.camp || {}, p = G.player, fire = at(PL.fire);
  const R = G.raid = { cine: true, still: !!lv.still, t: 0, n: 0, wait: 0, phase: 'idle', cam: { x: c.x, y: c.y }, camP: null, s: 0, fire, base: !!PL.base, fireK: o.fire === false || PL.base ? 0 : 1, mastOn: !PL.base,
    props: propsFor(o), fly: [], wrecks: [], told: {}, gate: { x: -999, y: -999, open: true, k: 1 }, names: {}, stage: 0, white: 0, tG: null, tB: null, wreck: false, dir: null };
  G.seizeTold = true; G.started = false;
  R.lightAt = campLight;
  if (R.still) { p.gone = true; return; }
  // everyone at camp: the four you came down with (the scientist apart, by the lab), the rest and you round the fire
  const cast = (lv.cineCast || []).filter(k => PEOPLE[k]), crowd = (lv.cineCrowd || []).filter(k => PEOPLE[k]).slice(0, 10), ring = [...cast.filter(k => k !== 'sci').map(k => [k, k]), ...crowd.map(k => [k, null])];
  const n = ring.length + 1;
  const spot = i => { const a = Math.PI * 2 * (0.08 + 0.84 * (i + 0.5) / n), rr = 40 + n * 1.6; return { x: fire.x + Math.sin(a) * rr, y: fire.y - Math.cos(a) * rr * 0.8 - 4 }; };
  const stand = (type, castAs, q) => G.party.push({ role: PEOPLE[type], x: q.x, y: q.y, fx: q.x < fire.x ? 1 : -1, hx: (fire.x - q.x) / 60, hy: (fire.y - q.y) / 60, solo: { tx: q.x, ty: q.y }, cast: castAs, crowd: !castAs, tw: 0 });
  const mine = Math.floor(n / 2), ps = spot(mine);
  p.x = ps.x; p.y = ps.y; p.fx = 0; p.fy = -1; G.path = [{ x: p.x, y: p.y }];
  ring.forEach(([type, castAs], i) => stand(type, castAs, spot(i < mine ? i : i + 1)));
  if (cast.includes('sci')) stand('sci', 'sci', { x: fire.x - 58, y: fire.y - 44 });
  // who is taken, in what order: back and forth across the fire, so each take is somewhere new
  const mob = G.party.filter(f => f.crowd), half = Math.ceil(mob.length / 2);
  R.order = mob.map((_, i) => mob[i % 2 ? half + (i >> 1) : i >> 1]).filter(Boolean);
  R.gap = Math.min(T.gap, T.span / Math.max(1, R.order.length));
  R.cans = []; R.thrown = 0; R.landed = 0;
  // who rides what: the mechanic with the sixth of you, you with the scientist, the pilot with the medic
  dressMate(lv.cineMate);
  const inCast = (...k) => k.filter(id => cast.includes(id));
  R.sleds = PL.sleds.map((q, i) => ({ ...at(q), a: q[2], v: 0, lean: 0, lamp: false, front: null, back: null, crew: [inCast('mech', 'mate'), ['you', ...inCast('sci')], inCast('pilot', 'medic')][i], w: i }));
  R.left = 1 + cast.length; R.rnd = rng(5); G.hauls = []; R.hunt = []; R.paths = [];
  frame(R, 0, 0, 1);
}

// Everything the scene will need that takes long to paint, made before it starts (meta/raid/index.js waits for this behind a dark
// screen, `most` ms at the longest): painted when it was first wanted, the giant stopped the picture for a third of a second just
// as it came up. `crews`: [front, back] of the two machines that are not yours.
export async function campReady(crews, most) {
  wantFar(); warmPuffs(); const t0 = performance.now(), left = () => Math.max(0, most - (performance.now() - t0));
  while (!(genReady() && farImg.complete) && left() > 0) await new Promise(go => setTimeout(go, 40));
  const down = Math.PI / 2, swim = { ms: 0 }, monsters = () => { if (waiting() && swim.ms < 500) { const t = performance.now(); pump(16); swim.ms += performance.now() - t; jobs.unshift(monsters); } }, px = campScale(W, H * 0.82) * 1.18 * dpr;
  const jobs = [warmNight, ...fireJobs(), () => { if (farImg.complete && farImg.naturalWidth) farOf(); }, () => { if (!giantPic) { giantFor = Math.max(700, Math.round(540 * px / 1.18)); giantPic = paintGiant(giantFor); } }, () => { if (!giantPic.trim) giantPic.trim = trims(giantPic.body, 30); }, () => { if (!rims) makeRims(); }, () => { if (!CRACKS) CRACKS = makeCracks(); },
    monsters, ...sledJobs('sci', null, down, 3), ...crews.flatMap(([a, b]) => sledJobs(b || null, a, down, 3))];
  await inTurn(jobs, left());
  // (a slow phone does not get through them all: the rest one at a time while everyone is still sitting round the fire)
  const rest = () => { const j = jobs.shift(); if (!j || (G.raid && G.raid.tB != null)) return; try { j(); } catch (e) { /* made when it is wanted */ } setTimeout(rest, 90); };
  if (jobs.length) setTimeout(rest, 300);
  const t1 = performance.now(); while (figures.queued > 0 && left() > 0 && performance.now() - t1 < 500) await new Promise(go => setTimeout(go, 30));
}

// ---------- the camp screen's picture ----------
// Has the engine draw the camp with nobody in it, so that the world point C + PLAN.look is at (o.cx, o.cy) on the
// screen at `o.s` CSS pixels a unit, and hands the game's canvas to `use(canvas, pixelsPerCssPixel)` before
// putting everything back. o.camp: { tents, lit, crates, labDark }. Returns false if the pictures are not in yet.
export function campStill(o, use) {
  if (G.mode === 'play' || G.mode === 'dying') return false;
  const def = { ...RAID_LEVEL, id: 'camp-still', name: 'Camp', cine: true, still: true, camp: o.camp || {}, mapSize: [2400, 3000], monsters: [], people: [{ type: 'sci' }], attempt: {}, loot: { ...RAID_LEVEL.loot, stock: {} }, escape: { type: 'helicopter' } };
  try {
    borrowLevel(def, () => {
      const R = G.raid, c = C(); setS(o.s); aim(R, c.x + PLAN.look[0], c.y + PLAN.look[1], o.cx, o.cy); aimCamera(1);
      G.t = 0; draw(true);
      use(cv, dpr);
    });
  } catch (e) { console.warn('[under-the-snow] camp picture', e); setZoom(1); return false; }
  setZoom(1);
  return genReady() && !!(farImg && farImg.complete);
}

// ---------- the script ----------
// Seconds on the scene's clock. The attack is timed, not hunted: every take happens on its beat, so every run shows
// the same thing. The breach and what follows are timed from when it starts (tB).
const T = { signs: 2.2, sci: 4.4, come: 6.0, first: 9.5, lead: 3.1, gap: 1.15, span: 9, gather: 2.2, flee: 1.7, w0: 5.2, w1: 5.9, w2: 6.6, w3: 7.8, run: 8.1 };
const SPAWN = [[-110, -292], [132, -300], [-236, 300]], FROM = [[-420, -330], [430, -332], [-700, 380]];
// THE WAYS IN: they come under the snow the way they do in a level (the moving mound, the furrow behind it), down
// the trodden way out of the trees and in from the open sides, clear of the buildings, the tents and the mast.
const LANES = [[-28, -344], [-344, -72], [344, 28], [58, 424]];
const WORD = ['None', 'One', 'Two', 'Three', 'Four', 'Five', 'Six'];
export const CINE_LEN = 34;                                   // about how long it runs to the Run button with a full camp
function say(text) { const R = G.raid; if (R.cap === text) return; R.cap = text; const h = G.level.cineOn; if (h && h.cap) h.cap(text); }
// the camera: where it looks and how close, eased (a change of scale is a cut)
function frame(R, dx, dy, zoom, snap) {
  const c = C(), s = campScale(W, H * 0.82) * zoom, tx = c.x + PLAN.look[0] + dx, ty = c.y + PLAN.look[1] + dy;
  if (Math.abs(s - R.s) > 0.001) { R.s = s; setS(s); snap = true; }
  if (!R.camP || snap) R.camP = { x: tx, y: ty }; else { const k = Math.min(1, (R.dt || 0.016) * 2.4); R.camP.x += (tx - R.camP.x) * k; R.camP.y += (ty - R.camP.y) * k; }
  aim(R, R.camP.x, R.camP.y, W / 2, H / 2);
}
// (inside the camp, clear of the buildings' doors and off the helipad)
const inCamp = (x, y, c) => { const q = { x: clamp(x, c.x - 172, c.x + 172), y: clamp(y, c.y - 14, c.y + 200) }; if (G.pad && dist(q, G.pad) < 84) q.x = G.pad.x - 84; if (q.y > c.y + 92 && q.x < c.x + 24) q.y = c.y + 92; return q; };      // (nor through the snowmobiles)
function nearestBeast(q) { let b = null, d = 1e9; for (const m of G.beasts) { const dd = dist(m, q); if (dd < d) { d = dd; b = m; } } return b; }
// somewhere to run: away from the nearest of them, never far, never the same way for long
function bolt(R, q, c) {
  const b = nearestBeast(q), a = (b ? Math.atan2(q.y - b.y, q.x - b.x) : R.rnd() * 6.283) + (R.rnd() - 0.5) * 2.2, d = 60 + R.rnd() * 80;
  return inCamp(q.x + Math.cos(a) * d, q.y + Math.sin(a) * d, c);
}
const FORM = [[-36, 18], [32, 4], [-14, -26], [24, 34]];
// everyone who is left runs for the machines, gets on, and goes: out of the bottom of the camp with the lamps on
function machines(R, dt) {
  const p = G.player, late = R.tB != null && R.t - R.tB > T.flee - 0.35, go = R.phase === 'flee';
  for (const q of R.sleds) {
    q.crew.forEach((id, i) => {
      if (q.front === id || q.back === id) return;
      const f = id === 'you' ? p : G.party.find(o => o.cast === id); if (!f) return;
      const seat = { x: q.x - Math.cos(q.a) * (i ? 12 : 2) + (i ? 9 : -9), y: q.y - Math.sin(q.a) * (i ? 12 : 2) };
      if (dist(f, seat) > 9 && !late) { if (f !== p) { f.solo = { tx: seat.x, ty: seat.y }; runSolo(f, dt); } return; }
      if (i) q.back = id; else { q.front = id; q.lamp = true; }
      if (f === p) p.gone = true; else f.aboard = true;
      sfx.door();
    });
    if (go && q.crew.length) {
      const lead = q.w === 1 ? 0 : 1, out = (q.w - 1) * 44, want = Math.PI / 2 - clamp((G.player.x0 + (q.w - 1) * 31 + out * Math.min(1, (R.t - R.tB - T.flee) * 0.9) + Math.sin(R.t * 1.9 + q.w) * 13 - q.x) / 90, -0.5, 0.5);
      q.v = Math.min(262 + lead * 22, q.v + (lead ? 270 : 235) * dt); const was = q.a; q.a += clamp(want - q.a, -2 * dt, 2 * dt); q.lean += (clamp((q.a - was) / Math.max(dt, 0.001), -1, 1) - q.lean) * Math.min(1, dt * 8);
      q.x += Math.cos(q.a) * q.v * dt; q.y += Math.sin(q.a) * q.v * dt;
      if (Math.random() < dt * 40) { const sd = Math.random() < 0.5 ? -1 : 1, v = 40 + Math.random() * 70; G.parts.push({ x: q.x - Math.cos(q.a) * 17, y: q.y - Math.sin(q.a) * 17, vx: -Math.sin(q.a) * sd * v, vy: Math.cos(q.a) * sd * v, life: 0.55, max: 0.55, r: 1.4 + Math.random() * 2.2, z: Math.random() * 5 }); }
      const l = R.tracks[q.w] || (R.tracks[q.w] = [{ x: q.x, y: q.y }]), e = l[l.length - 1]; if (Math.hypot(e.x - q.x, e.y - q.y) > 12) l.push({ x: q.x, y: q.y });
    }
    for (const id of [q.front, q.back]) { const f = id === 'you' ? p : id && G.party.find(o => o.cast === id); if (f) { f.x = q.x; f.y = q.y; } }
  }
  if (p.gone) sledEngine(go ? 0.2 + 0.8 * R.sleds[1].v / 262 : 0.15, true);
}
function people(R, dt) {
  const c = R.fire, p = G.player, g = { x: c.x - 6, y: c.y + 176 };
  let gi = 0;
  for (const f of G.party) {
    if (f.seized || f.gone || f.aboard || (f.cast && R.tG != null)) continue;      // (the ones who are left are at the machines: `machines`)
    const idx = f.cast ? gi++ : 0, o = FORM[idx % 4];
    if (R.phase === 'flee') {
      // the five of you run: out of the bottom of the camp and down the slope, together
      const q = { x: p.x + o[0], y: p.y + o[1] + 34 };
      if (dist(f, q) > 10) { f.solo = { tx: q.x, ty: q.y }; runSolo(f, dt); f.x += (p.x + o[0] - f.x) * Math.min(1, dt * 0.8); } else { f.hx = 0; f.hy = 1; }
      continue;
    }
    if (f.cast === 'sci' && R.phase !== 'gather' && R.phase !== 'breach') {
      // the scientist: stops, turns to the trees, and does not move again until they are pulled away
      if (R.t > T.sci) { f.hx = -0.2; f.hy = -1; f.fx = -1; f.moving = false; }
      continue;
    }
    if (R.phase === 'idle') { if (R.t > T.sci + 1.2 && f.cast) { f.hx = (c.x - 58 - f.x) / 80; f.hy = -0.8; } continue; }
    if (R.phase === 'panic') {
      if (R.order[R.n] === f && R.t > T.first + R.n * R.gap - 0.55) { f.moving = false; continue; }      // the one it has come for: rooted to the spot
      f.tw -= dt;
      if (f.tw <= 0 || dist(f, { x: f.solo.tx, y: f.solo.ty }) < 6) { const q = bolt(R, f, c); f.solo = { tx: q.x, ty: q.y }; f.tw = 0.6 + R.rnd() * 0.9; }
      runSolo(f, dt); continue;
    }
    // the ones who are left come together at the bottom of the camp, and turn to look
    const mine = { x: g.x + o[0], y: g.y + o[1] };
    if (dist(f, mine) > 5) { f.solo = { tx: mine.x, ty: mine.y }; runSolo(f, dt); }
    else { f.moving = false; f.hx = (c.x - f.x) / 200; f.hy = (c.y - f.y) / 200; f.fx = f.x < c.x ? 1 : -1; }
  }
}
// you: by the fire, turning to see what the scientist hears, backing off as the first one surfaces, then running:
// after whoever is being dragged (never fast enough), away from whatever comes near, to the others, and out
function you(R, dt) {
  const p = G.player, c = R.fire, to = (q, pace) => { const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy); R.dir = d > 4 ? [dx / d, dy / d, pace] : null; return d; };
  R.dir = null;
  if (R.phase === 'idle') {
    if (R.t > T.sci + 0.5) { p.fx = -0.75; p.fy = -0.66; }
    if (R.t > T.come + 0.6) to(inCamp(p.x + 14, p.y + 70, c), PACE.walk * 0.5);
    return;
  }
  if (R.phase === 'panic') {
    const b = nearestBeast(p), h = G.haul && G.haul.f, s = G.seize && G.seize.f;
    R.pw = (R.pw || 0) - dt;
    if (b && dist(b, p) < 64 && !(G.haul && G.haul.b === b)) { R.pq = bolt(R, p, c); R.pw = 0.45; }   // one is right there: away
    else if (s && dist(s, p) > 40) { R.pq = inCamp(s.x, s.y + 26, c); R.pw = 0.2; }                 // someone has been caught: to them
    else if (h) { R.pq = inCamp(h.x, h.y, c); R.pw = 0.2; }                                         // someone is being dragged off: after them
    else if (R.pw <= 0 || !R.pq) { R.pq = bolt(R, p, c); R.pw = 0.5 + R.rnd() * 0.6; }
    to(R.pq, PACE.walk);
    return;
  }
  if (p.gone) return;
  const q = R.sleds[1]; to({ x: q.x - 9, y: q.y }, PACE.walk);
}
function destroy(R) {
  const c = R.fire;
  R.wreck = true; R.sleds = []; R.tracks = []; sledEngine(0, false); R.fireK = 0; R.mastOn = false; R.fly.length = 0;
  for (const h of G.huts) R.wrecks.push({ n: h.kind === 'lab' ? 'wreck-lab' : 'wreck-cabin', x: h.x + (h.x - c.x) * 0.12, y: h.y + 10, w: 118 });
  for (const q of R.props) if (q.tent) R.wrecks.push({ n: 'wreck-tent', x: q.x + (q.x - c.x) * 0.2, y: q.y + (q.y - c.y) * 0.15, w: 84 });
  G.huts = []; R.props = []; R.paths = []; R.cans = []; G.beasts = []; G.seize = null; G.haul = null; G.hauls = []; G.scuffs = []; G.furrows = []; G.prints = [];
  G.scenery = G.scenery.filter(o => Math.hypot(o.x - c.x, (o.y - c.y) * 0.8) > 290);
  G.party = []; G.player.gone = true;                     // the five of you have gone: down the mountain
}
// THE DEVICES DO NOTHING (the owner: "people throw a bunch of devices but they don't work"). As the leviathans come in,
// whoever is nearest throws a noisemaker down right beside one's way, ahead of it. The can lands, rattles and rings as it
// does in a level, and the leviathan goes on past to the person it has come for. The cans are the scene's own (R.cans),
// not G.lure: the rules of noise are not touched, and on the way down the mountain noise still works.
const THROWS = [[7.0, 0], [7.3, 1], [7.6, 2], [7.9, 3], [8.5, 1], [9.2, 0], [10.0, 3], [10.9, 2]];      // [when, at which of the four that come first]
const CAN_LIFE = 5.5;
function throwCans(R, dt) {
  const c = R.fire, p = G.player;
  while (R.thrown < THROWS.length && R.t >= THROWS[R.thrown][0]) {
    const k = R.thrown++, [, i] = THROWS[k], m = R.hunt[i] || R.hunt.find(Boolean); if (!m || R.tG != null) continue;
    // (early ones land on its way in; later ones, once it is among them, beside its way back)
    const lane = m.lane, to = m.mine && !m.mine.seized && !m.mine.taken ? m.mine : c, u = k < 4 ? clamp(0.3 + (dist(m, lane) + 70) / Math.max(1, dist(lane, to)) * 0.5, 0.35, 0.72) : 0.5, side = k % 2 ? 1 : -1;
    const dx = to.x - lane.x, dy = to.y - lane.y, d = Math.hypot(dx, dy) || 1, q = { x: lane.x + dx * u - dy / d * 24 * side, y: lane.y + dy * u + dx / d * 24 * side };
    const next = R.order[R.n], who = [...G.party.filter(f => !f.seized && !f.gone && f !== next && f.cast !== 'sci'), ...(p.gone ? [] : [p])].filter(f => f !== m.mine && dist(f, q) > 40 && R.t - (f.threw || -9) > 1.4).sort((a, b) => dist(a, q) - dist(b, q))[0];
    if (!who) continue;
    who.threw = R.t; if (who !== p) { who.hx = (q.x - who.x) / 60; who.hy = (q.y - who.y) / 60; who.fx = q.x < who.x ? -1 : 1; } else { p.fx = Math.sign(q.x - p.x) || 1; p.fy = Math.sign(q.y - p.y); }
    R.cans.push({ x0: who.x, y0: who.y, x: q.x, y: q.y, t: 0, land: 0.55, tick: 0, rings: [] }); sfx.throw();
  }
  for (const q of R.cans) {
    const was = q.t; q.t += dt;
    if (was < q.land && q.t >= q.land) { dust(q.x, q.y, 7, 60, 0.4); noiseHit(1800, 2, 0.12, 0.08); R.landed = R.landed || R.t; }
    if (q.t < q.land || q.t > q.land + CAN_LIFE || R.tB != null) continue;
    q.tick -= dt; if (q.tick <= 0) { q.tick = 0.3; q.rings.push(q.t); if (R.t - (R.rattleAt || -9) > 0.14) { R.rattleAt = R.t; sfx.rattle(); } }
    q.rings = q.rings.filter(r => q.t - r < 0.8);
  }
  if (R.tB != null) R.cans = R.cans.filter(q => q.t < q.land ? false : Math.hypot(q.x - c.x, q.y - c.y) > 40 + (R.t - R.tB) * 190);      // (the snow the giant throws buries them)
}
function drawCansFlat(R) {
  const x = ctx;
  for (const q of R.cans || []) if (q.t >= q.land) { x.fillStyle = 'rgba(52,74,108,.35)'; x.beginPath(); x.arc(q.x + 2, q.y + 3, 6, 0, 7); x.fill(); }
}
// (every frame, from updateRaid in descent.js)
export function updateCamp(dt) {
  const R = G.raid, c = R.fire, p = G.player;
  if (R.still) return;
  R.dt = dt; R.t += dt;
  G.pops.length = 0; G.warm = 100; G.hp = Math.max(G.hp, 80); G.boost = 0; G.medicCd = 99; G.mechCd = 99; G.away = [];      // (no words, no skills going off: it is a scene)
  // ---- what is said
  if (R.t > 0.8 && R.t < 4.0) say('The camp. Everyone you brought home.');
  else if (R.t > T.sci && R.t < T.come + 1.4) say(`${G.level.cineNames && G.level.cineNames.sci || 'Ansel'} is listening to something.`);
  else if (R.landed && R.t > R.landed + 0.4 && R.t < R.landed + 3.6) say('The leviathans do not turn for the noise.');
  else if (!R.wreck) say('');
  throwCans(R, dt);
  // ---- the camera
  if (R.phase === 'idle') { const up = ease(span(R.t, T.signs, T.signs + 2)) * (1 - ease(span(R.t, T.come, T.first - 0.3))); frame(R, 0, -150 * up, 1); }
  else if (R.phase === 'panic') { const q = (G.seize && G.seize.f) || (G.haul && G.haul.f) || p; frame(R, (q.x - c.x) * 0.25, 40 + (q.y - c.y) * 0.25, 1.18); }
  else if (R.phase === 'gather') frame(R, 0, 90, 1.12);
  else if (R.phase === 'breach') frame(R, 0, -250, 0.8);
  else if (R.phase === 'flee') frame(R, (p.x - c.x) * 0.5, (p.y - c.y) * 0.86 - 96, 1.08);
  else frame(R, 0, 0, 1);
  // ---- the attack: one after another they come up out of the snow beside someone, take hold, and drag them straight off
  // each of them has someone it is coming for; it is sent in so as to arrive on its beat
  R.order.forEach((f, i) => {
    const due = T.first + i * R.gap, t0 = Math.min(due - T.lead, T.come + i * 0.35 + (i > 3 ? 99 : 0));
    if (R.hunt[i] || R.t < (i > 3 ? due - T.lead : t0) || R.phase === 'gather' || R.tB != null) return;
    const q = at(LANES[i % 4]), m = spawnMonster('leviathan', 500);
    m.x = q.x + (R.rnd() - 0.5) * 36; m.y = q.y + (R.rnd() - 0.5) * 36; m.a = Math.atan2(f.y - m.y, f.x - m.x); m.hist = []; m.trail = []; m.state = 'hunt'; m.rest = 0; m.lane = q; m.mine = f;
    R.hunt[i] = m; R.paths.push({ m, pts: [{ x: m.x, y: m.y }] });
  });
  for (const m of G.beasts) if (m.mine && !m.fed && !m.mine.seized && G.party.includes(m.mine)) { m.prey = m.mine; m.preyBy = 'raid'; m.preyEdge = 2.3; m.preyTurn = 2.5; }
  for (const q of R.paths) if (G.beasts.includes(q.m)) { const l = q.pts[q.pts.length - 1]; if (Math.hypot(q.m.x - l.x, q.m.y - l.y) > 8) q.pts.push({ x: q.m.x, y: q.m.y }); }
  if (R.phase === 'idle' && R.t > T.first - 1.1) R.phase = 'panic';
  if (R.phase === 'panic') {
    const due = T.first + R.n * R.gap, f = R.order[R.n];
    if (f && R.t >= due && !G.seize) {
      R.n++;
      if (!f.seized && !f.gone && G.party.includes(f)) {
        const b = R.hunt[R.n - 1];
        if (b && G.beasts.includes(b) && !b.fed) {
          // the one that came for them: up out of the snow right beside them (brought the last of the way if it is not there yet)
          if (dist(b, f) > 30) { const a = Math.atan2(b.y - f.y, b.x - f.x); b.x = f.x + Math.cos(a) * 24; b.y = f.y + Math.sin(a) * 24; b.a = a + Math.PI; }
          b.prey = null; b.preyBy = null; b.rise = 1; f.solo = null; seize(b, f); if (G.seize && G.seize.f === f) G.seize.script = true;
        } else scriptTake(f);
        if (G.seize) G.seize.t = SEIZE_TIME - 0.32;
      }
      // each one that goes puts a light out
      if (R.n === 2 && G.huts[0]) G.huts[0].dark = true; else if (R.n === 4 && G.huts[1]) G.huts[1].dark = true; else if (R.n === 5) R.mastOn = false; else if (R.n >= 3) { const q = R.props.find(k => k.tent && k.lit); if (q) q.lit = false; }
    }
    if (!f && !G.seize && R.t > T.first + R.order.length * R.gap + 0.6) { R.phase = 'gather'; R.tG = R.t; R.tracks = []; p.x0 = R.sleds[1].x; }
  }
  // (whoever has just been taken is dragged straight out of the camp, away from the fire)
  if (G.haul && !G.haul.set) { const h = G.haul, low = h.b.lane && h.b.lane.y > c.y + 300 && h.f.x < c.x + 34, to = low ? at(LANES[h.f.x < c.x ? 1 : 2]) : h.b.lane, a = to ? Math.atan2(to.y - h.f.y, to.x - h.f.x) : Math.atan2(h.f.y - c.y, h.f.x - c.x); h.set = true; /* back the way it came */ h.ux = Math.cos(a); h.uy = Math.sin(a); h.turn = 0; const q = G.scuffs[G.scuffs.length - 1]; if (q) q.a = a; }
  if (R.tG != null && !R.wreck) {
    const g = R.t - R.tG;
    G.shake = Math.max(G.shake, 1.5 + g * 2.6);
    R.fireK = Math.max(0, 1 - g / T.gather * 0.7);
    if (R.tB == null && g > T.gather) { R.tB = R.t; R.phase = 'breach'; R.fireK = 0; for (const h of G.huts) h.dark = true; R.mastOn = false; for (const q of R.props) q.lit = false; }
  }
  // ---- the giant: what it throws, the five of you running, the white, and what is left
  if (R.tB != null) {
    const tt = R.t - R.tB, rr = 20 + span(tt, 0.2, 2.6) * 420;
    if (!R.wreck) {
      G.shake = Math.max(G.shake, 7 * (1 - span(tt, 2.4, 4.4)) + 2);
      if (tt > T.flee && R.phase === 'breach') R.phase = 'flee';
      for (const q of R.props) if (!q.gone && Math.hypot(q.x - c.x, q.y - c.y) < rr) { q.gone = true; const a = Math.atan2(q.y - c.y, q.x - c.x); R.fly.push({ n: q.n, x: q.x, y: q.y, z: 0, w: q.w, flip: q.flip, vx: Math.cos(a) * 190, vy: Math.sin(a) * 150, vz: 250 + R.rnd() * 120, rot: 0, vr: (R.rnd() - 0.5) * 9 }); }
      for (const h of G.huts) if (!h.hit && Math.hypot(h.x - c.x, h.y - c.y) < rr + 30) { h.hit = true; R.wrecks.push({ n: h.kind === 'lab' ? 'wreck-lab' : 'wreck-cabin', x: h.x + (h.x - c.x) * 0.12, y: h.y + 10, w: 118, t0: R.t }); }
      G.huts = G.huts.filter(h => !h.hit);
      for (const f of R.fly) { f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt; f.vz -= 520 * dt; f.rot += f.vr * dt; }
      R.fly = R.fly.filter(f => f.z > -4);
      if (tt > T.w1 + 0.15) { destroy(R); R.phase = 'wreck'; }
    }
    R.white = tt < T.w0 ? 0 : tt < T.w1 ? ease(span(tt, T.w0, T.w1)) : tt < T.w2 ? 1 : 1 - ease(span(tt, T.w2, T.w3));
    if (R.wreck) { G.shake = 0; if (tt > T.w2 + 0.4) say(`The camp is gone, and everyone else has been taken. There are ${(WORD[R.left] || String(R.left)).toLowerCase()} of you left. Ride.`); }
    if (tt > T.run && !R.told.end) { R.told.end = true; const h = G.level.cineOn; if (h && h.end) h.end(); }
  }
  // (whoever comes in from below goes round the snowmobiles)
  for (const m of G.beasts) if (m.mine && m.lane && m.lane.y > c.y + 300 && !m.fed && !m.past && m.prey === m.mine) { const q = { x: c.x + 26, y: c.y + 118 }; m.wayT = (m.wayT || 0) + dt; if (dist(m, q) < 46 || m.y < q.y || m.wayT > 2) m.past = true; else m.prey = q; }
  if (!R.wreck) { people(R, dt); you(R, dt); if (R.tG != null) machines(R, dt); }
}
// (tests, and Skip-to-the-end) straight to the camp destroyed
export function campJump() { const R = G.raid; if (!R || !R.cine || R.still || R.wreck) return; R.tG = R.t - T.gather - T.run; R.tB = R.t - T.run; destroy(R); R.phase = 'wreck'; }

// ---------- drawing ----------
let puffPic = null, giantPic = null, giantFor = 0;
const puff = (px, py, w, h, a) => {
  if (a <= 0) return;
  if (!puffPic) { puffPic = document.createElement('canvas'); puffPic.width = puffPic.height = 64; const g2 = puffPic.getContext('2d'), gr = g2.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(236,244,252,.95)'); gr.addColorStop(0.5, 'rgba(222,234,248,.55)'); gr.addColorStop(1, 'rgba(222,234,248,0)'); g2.fillStyle = gr; g2.fillRect(0, 0, 64, 64); }
  ctx.globalAlpha = Math.min(1, a); ctx.drawImage(puffPic, px - w / 2, py - h / 2, w, h); ctx.globalAlpha = 1;
};
const flatGen = (n, x, y, w) => { const s = genMeta(n); if (!s) return; const hh = w * s.h / s.w; drawGen(n, x, y + hh / 2, w); };
// THE GROUND BREAKING UP: cracks run out from the hole and branch, the snow heaves along them, and the ground between
// them near the hole breaks into slabs that tilt and drop in. All of it is on the ground (the caller squashes it), grows
// with the time since the breach, and is what the wrecked camp is left with. Made once, the same every time.
let CRACKS = null;
const HOLE = 106;                     // the hole the giant comes out of, as wide as it needs (its neck is 160 across, and leans)
const CRACK_V = 250;
function makeCracks() {
  const R = rng(9), list = [], n = 9;
  for (let i = 0; i < n; i++) {
    let a = i / n * 6.283 + (R() - 0.5) * 0.3, d = 0;
    const len = 210 + R() * 230, pts = [{ x: Math.cos(a) * (HOLE - 8), y: Math.sin(a) * (HOLE - 8), d: 0 }], cr = { pts, len, w: 7 + R() * 4.5, t0: R() * 0.45, a0: a, kids: [] };
    while (d < len) {
      const st = 22 + R() * 16, q = pts[pts.length - 1]; a += (R() - 0.5) * 0.62; d += st; pts.push({ x: q.x + Math.cos(a) * st, y: q.y + Math.sin(a) * st, d });
      if (d > len * 0.25 && d < len * 0.8 && R() < 0.42) {
        let b = a + (R() < 0.5 ? -1 : 1) * (0.55 + R() * 0.4), bd = 0; const bl = len * (0.18 + R() * 0.2), bp = [{ ...pts[pts.length - 1], d: 0 }];
        while (bd < bl) { const s2 = 18 + R() * 12, k = bp[bp.length - 1]; b += (R() - 0.5) * 0.5; bd += s2; bp.push({ x: k.x + Math.cos(b) * s2, y: k.y + Math.sin(b) * s2, d: bd }); }
        cr.kids.push({ pts: bp, len: bl, w: cr.w * 0.5, at: d });
      }
    }
    list.push(cr);
  }
  return list;
}
// one crack, opened as far as L along it: heaved snow either side, the dark gap narrowing to its tip, a lit lip
function fissure(x, c, pts, len, w, L) {
  if (L <= 2) return null;
  const left = [], right = [], mid = []; let tip = null;
  for (let i = 0; i < pts.length; i++) {
    let q = pts[i];
    if (q.d > L) { const p0 = pts[i - 1], k = (L - p0.d) / (q.d - p0.d); q = { x: p0.x + (q.x - p0.x) * k, y: p0.y + (q.y - p0.y) * k, d: L }; }
    const n0 = pts[Math.max(0, i - 1)], n1 = pts[Math.min(pts.length - 1, i + 1)], tl = Math.hypot(n1.x - n0.x, n1.y - n0.y) || 1, nx = -(n1.y - n0.y) / tl, ny = (n1.x - n0.x) / tl;
    const ww = w * Math.pow(Math.max(0, 1 - q.d / len), 0.7) * Math.min(1, (L - q.d) / 50 + 0.1) * 0.5 + 0.3;
    left.push([c.x + q.x + nx * ww, c.y + q.y + ny * ww]); right.push([c.x + q.x - nx * ww, c.y + q.y - ny * ww]); mid.push([c.x + q.x, c.y + q.y, ww]);
    tip = q; if (q.d >= L) break;
  }
  if (mid.length < 2) return tip;
  const line = (P, off) => { x.beginPath(); P.forEach((q, i) => (i ? x.lineTo(q[0] + (off || 0), q[1] + (off || 0)) : x.moveTo(q[0] + (off || 0), q[1] + (off || 0)))); };
  x.lineCap = 'round'; x.lineJoin = 'round';
  x.strokeStyle = 'rgba(250,253,255,.42)'; x.lineWidth = w * 1.5 + 7; line(mid); x.stroke();                 // the snow heaved up along it
  x.strokeStyle = 'rgba(70,96,136,.38)'; x.lineWidth = w * 0.9 + 3; line(mid, 2.2); x.stroke();              // and its shadow
  x.fillStyle = '#121b2b'; x.beginPath(); left.forEach((q, i) => (i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]))); for (let i = right.length - 1; i >= 0; i--) x.lineTo(right[i][0], right[i][1]); x.closePath(); x.fill();
  x.strokeStyle = 'rgba(252,254,255,.9)'; x.lineWidth = 1.8; line(left, -0.8); x.stroke();                    // the lip that catches the light
  return tip;
}
function drawBreak(x, R, tt) {
  const c = R.fire; if (!CRACKS) CRACKS = makeCracks();
  const n = CRACKS.length; R.tips = [];
  // the slabs: the ground between two cracks, near the hole, breaks off, tilts and slides in
  for (let i = 0; i < n; i++) {
    const A = CRACKS[i], B = CRACKS[(i + 1) % n], k = ease(span(tt, Math.max(A.t0, B.t0) + 0.3, Math.max(A.t0, B.t0) + 1.5)); if (k <= 0) continue;
    let a0 = A.a0, a1 = B.a0; if (a1 < a0) a1 += 6.283;
    const r0 = HOLE - 10, r1 = HOLE + 38 + (i % 3) * 16, sink = 20 * k, am = (a0 + a1) / 2, ox = -Math.cos(am) * sink, oy = -Math.sin(am) * sink;
    const P = (a, r) => [c.x + Math.cos(a) * r, c.y + Math.sin(a) * r], arc = (r, from, to, sx, sy) => { for (let j = 0; j <= 6; j++) { const q = P(from + (to - from) * j / 6, r + Math.sin(j * 2.1 + i) * 5); x.lineTo(q[0] + sx, q[1] + sy); } };
    // the face it broke from: dark, where the slab has dropped away
    x.fillStyle = `rgba(12,18,30,${0.85 * k})`; x.beginPath(); { const q = P(a0, r1 + 2); x.moveTo(q[0], q[1]); } arc(r1 + 2, a0, a1, 0, 0); arc(r1, a1, a0, ox, oy); x.closePath(); x.fill();
    // the slab itself: lit or in shade by which way it tips
    const lit = Math.sin(am + 0.9) > 0, g = x.createLinearGradient(c.x + Math.cos(am) * r0, c.y + Math.sin(am) * r0, c.x + Math.cos(am) * r1, c.y + Math.sin(am) * r1);
    g.addColorStop(0, lit ? 'rgba(150,170,200,1)' : 'rgba(84,104,138,1)'); g.addColorStop(1, lit ? 'rgba(236,243,250,1)' : 'rgba(168,186,212,1)');
    x.globalAlpha = k; x.fillStyle = g; x.beginPath(); { const q = P(a0 + 0.05, r0); x.moveTo(q[0] + ox, q[1] + oy); } arc(r1, a0 + 0.05, a1 - 0.05, ox, oy); arc(r0, a1 - 0.05, a0 + 0.05, ox, oy); x.closePath(); x.fill();
    x.strokeStyle = 'rgba(252,254,255,.8)'; x.lineWidth = 1.4; x.beginPath(); { const q = P(a0 + 0.05, r1); x.moveTo(q[0] + ox, q[1] + oy); } arc(r1, a0 + 0.05, a1 - 0.05, ox, oy); x.stroke(); x.globalAlpha = 1;
  }
  // the hole
  { const k = ease(span(tt, 0, 0.7)), g = x.createRadialGradient(c.x, c.y, 6, c.x, c.y, HOLE + 6); g.addColorStop(0, `rgba(5,8,14,${0.96 * k})`); g.addColorStop(0.86, `rgba(14,22,36,${0.9 * k})`); g.addColorStop(1, 'rgba(30,44,66,0)'); x.fillStyle = g; x.beginPath(); x.arc(c.x, c.y, HOLE + 6, 0, 7); x.fill(); }
  // the cracks, out from the hole, each with its branches
  for (const cr of CRACKS) {
    const L = Math.min(cr.len, (tt - cr.t0) * CRACK_V), tip = fissure(x, c, cr.pts, cr.len, cr.w, L);
    if (tip && L < cr.len) R.tips.push({ x: c.x + tip.x, y: c.y + tip.y });
    for (const kid of cr.kids) { const Lk = Math.min(kid.len, L - kid.at), t2 = fissure(x, c, kid.pts, kid.len, kid.w, Lk); if (t2 && Lk > 2 && Lk < kid.len) R.tips.push({ x: c.x + t2.x, y: c.y + t2.y }); }
    // blocks of snow and ice thrown up along it, lying where they fell
    for (let i = 2; i < cr.pts.length; i += 2) { const q = cr.pts[i]; if (q.d > L - 20) break; const sz = 4 + ((i * 7 + cr.len | 0) % 5) * 1.6, sd = i % 4 ? 1 : -1; x.save(); x.translate(c.x + q.x + sd * (cr.w + 6), c.y + q.y + sd * 5); x.rotate(i * 1.7 + cr.a0); x.fillStyle = 'rgba(70,96,136,.4)'; x.fillRect(-sz + 1.5, -sz * 0.5 + 2, sz * 2, sz); x.fillStyle = i % 3 ? '#e4ecf5' : '#b3c4da'; x.fillRect(-sz, -sz * 0.5, sz * 2, sz); x.restore(); }
  }
}
// flat on the snow (ground units, squashed by the caller): the trodden way up into the trees, shadows, and after
// the giant the crater and what is left of the buildings
// THE TREELINE. For every person who has come home out of a cocoon there is one more furrow at the edge of the trees: something
// came as far as that, turned, and went back. They are the same marks a leviathan leaves in a level. Nobody at camp ever
// mentions them, and nothing in the game explains them (story plan, CLAUDE.md). [from, bend, turn, bend, back], world units.
const TRACKS = [
  [[-212, -372], [-176, -306], [-138, -290], [-96, -300], [-92, -384]], [[196, -384], [178, -318], [146, -282], [98, -300], [70, -384]],
  [[-330, 168], [-200, 176], [-142, 204], [-150, 262], [-330, 286]], [[330, 296], [220, 300], [146, 330], [160, 384], [330, 410]],
  [[-20, 430], [22, 330], [-14, 262], [-72, 306], [-96, 430]], [[58, -384], [66, -320], [44, -284], [18, -304], [14, -384]],
  [[-330, -196], [-216, -212], [-168, -240], [-196, -282], [-330, -300]], [[330, -206], [220, -200], [172, -232], [196, -276], [330, -290]],
  [[150, 440], [120, 372], [70, 300], [40, 350], [46, 440]]
];
function drawTracks(x, n) {
  for (const P of TRACKS.slice(0, n)) {
    const [a, b, c, d, e] = P.map(at), line = () => { x.beginPath(); x.moveTo(a.x, a.y); x.quadraticCurveTo(b.x, b.y, c.x, c.y); x.quadraticCurveTo(d.x, d.y, e.x, e.y); };
    x.strokeStyle = 'rgba(250,253,255,.62)'; x.lineWidth = 18; line(); x.stroke(); x.strokeStyle = 'rgba(92,120,158,.42)'; x.lineWidth = 11; line(); x.stroke(); x.strokeStyle = 'rgba(58,80,116,.34)'; x.lineWidth = 4.5; line(); x.stroke();
  }
}
function drawTrodden(x, c) {
  // the way up into the trees: a trodden groove
  const way = () => { x.beginPath(); x.moveTo(c.x - 12, c.y - 60); x.bezierCurveTo(c.x - 60, c.y - 170, c.x + 2, c.y - 270, c.x - 34, c.y - 40 + HORIZON); };
  x.strokeStyle = 'rgba(250,253,255,.5)'; x.lineWidth = 22; way(); x.stroke(); x.strokeStyle = 'rgba(92,120,158,.34)'; x.lineWidth = 14; way(); x.stroke(); x.strokeStyle = 'rgba(64,88,124,.2)'; x.lineWidth = 5; way(); x.stroke();
  drawTracks(x, (G.level.camp && G.level.camp.tracks) || 0);
}
function drawPath(x, q) {
  const P = q.pts; if (P.length < 2) return;
  const line = () => { x.beginPath(); P.forEach((o, i) => (i ? x.lineTo(o.x, o.y) : x.moveTo(o.x, o.y))); };
  x.lineCap = 'round'; x.lineJoin = 'round'; x.strokeStyle = 'rgba(250,253,255,.7)'; x.lineWidth = 19; line(); x.stroke(); x.strokeStyle = 'rgba(92,120,158,.42)'; x.lineWidth = 12; line(); x.stroke(); x.strokeStyle = 'rgba(64,88,124,.3)'; x.lineWidth = 4.5; line(); x.stroke();
}
// THE GROUND OF THE SCENE, KEPT. Everything that has marked the snow and will not change again (the trodden way, the furrows of
// those that have gone, the churned snow, the cracks once they have run, the wrecks once they lie there) is drawn once on a picture
// of the ground round the camp, and that is copied to the screen: drawn afresh, line by line, it was a third of every frame by
// the end. What is still moving is drawn over it as before. The cracks, while they run, are redrawn on a picture of their own
// BREAK_EVERY seconds.
const MAT = { x: -620, y: -470, w: 1240, h: 1150 }, BREAK_EVERY = 0.07;
let matPic = null, breakPic = null;
function matCanvas(c, was, less = 1) {
  const k = campScale(W, H * 0.82) * 1.12 * Math.min(1.5, window.devicePixelRatio || 1) * less, w = Math.round(MAT.w * k), h = Math.round(MAT.h * k * K), o = was || document.createElement('canvas');
  if (o.width !== w || o.height !== h) { o.width = w; o.height = h; }
  const x = o.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, w, h); x.setTransform(k, 0, 0, k * K, -(c.x + MAT.x) * k, -(c.y + MAT.y) * k * K); x.lineCap = 'round'; x.lineJoin = 'round'; return { c: o, x, k };
}
// (the part of it that is on the screen)
function copyMat(m, c) {
  const x0 = Math.max(cam.x - 30, c.x + MAT.x), y0 = Math.max(cam.y - 30, c.y + MAT.y), x1 = Math.min(cam.x + VW + 30, c.x + MAT.x + MAT.w), y1 = Math.min(cam.y + VH + 30, c.y + MAT.y + MAT.h); if (x1 <= x0 || y1 <= y0) return;
  ctx.drawImage(m.c, (x0 - c.x - MAT.x) * m.k, (y0 - c.y - MAT.y) * m.k * K, (x1 - x0) * m.k, (y1 - y0) * m.k * K, x0, y0, x1 - x0, y1 - y0);
}
const flatOn = (x, q) => { const s = genMeta(q.n); if (!s || !s.mips) return; const hh = q.w * s.h / s.w; x.drawImage(s.mips[0], q.x - q.w * s.ax, q.y - hh / 2, q.w, hh); };
function layMat(R) {
  const c = R.fire, tt = R.wreck ? 99 : R.tB != null ? R.t - R.tB : -1;
  if (!R.mat || R.mat !== matPic || R.matWreck !== !!R.wreck) { matPic = R.mat = matCanvas(c, matPic && matPic.c); R.matWreck = !!R.wreck; R.matBreak = false; drawTrodden(matPic.x, c); }
  const M = R.mat.x;
  for (const q of R.paths || []) if (!q.kept && !G.beasts.includes(q.m) && !(G.away || []).some(a => a.m === q.m)) { drawPath(M, q); q.kept = true; }
  for (const q of G.furrows) if (!q.kept) { if (q.len !== q.pts.length) { q.len = q.pts.length; q.since = R.t; } else if (R.t - q.since > 0.6) { drawFurrow(M, q); q.kept = true; } }
  for (const q of G.scuffs) if (!q.kept && G.t - q.t > 0.6) { drawScuff(M, q); q.kept = true; }
  if (tt > 2.45 && !R.matBreak) { drawBreak(M, R, tt); R.matBreak = true; R.tips = []; for (const q of R.wrecks) q.kept = false; }
  if (R.matBreak) for (const q of R.wrecks) if (!q.kept && q.n !== 'wreck-mast' && genMeta(q.n) && genMeta(q.n).mips && (!q.t0 || R.t - q.t0 > 0.55 || R.wreck)) { flatOn(M, q); q.kept = true; }
  copyMat(R.mat, c);
  if (tt >= 0 && !R.matBreak) {
    if (!R.brk || R.t - R.brk > BREAK_EVERY) { R.brk = R.t; breakPic = matCanvas(c, breakPic && breakPic.c, 0.62);      // (smaller while it is all shaking: the finished one is laid down sharp)
      drawBreak(breakPic.x, R, tt); }
    copyMat(breakPic, c);
  }
}
export function drawCampFlat() {
  const R = G.raid; if (!R || !R.cine) return;
  const c = R.fire, x = ctx, mat = !R.still && !R.base; x.lineCap = 'round'; x.lineJoin = 'round';
  if (R.base) {
    // the airstrip: cleared tarmac with snow blown across it, a broken centre line
    const sy = c.y - 40 + BASE_PLAN.strip, g = x.createLinearGradient(0, sy - 40, 0, sy + 40); g.addColorStop(0, 'rgba(60,72,90,0)'); g.addColorStop(0.14, 'rgba(44,54,70,.94)'); g.addColorStop(0.86, 'rgba(38,48,62,.94)'); g.addColorStop(1, 'rgba(60,72,90,0)');
    x.fillStyle = g; x.fillRect(c.x - 1100, sy - 40, 2200, 80);
    x.fillStyle = 'rgba(226,234,244,.22)'; for (let i = 0; i < 60; i++) x.fillRect(c.x - 1080 + ((i * 197) % 2160), sy - 30 + ((i * 53) % 60), 30 + (i % 5) * 16, 2.4);
    x.fillStyle = 'rgba(232,238,246,.7)'; for (let i = -18; i <= 18; i++) x.fillRect(c.x + i * 60 - 14, sy - 1.6, 28, 3.2);
  }
  else if (mat) layMat(R); else drawTrodden(x, c);
  drawCansFlat(R);
  for (const P of R.tracks || []) if (P && P.length > 1) for (const [w, col] of [[11, 'rgba(104,130,166,.34)'], [4.5, 'rgba(244,248,252,.45)']]) { x.strokeStyle = col; x.lineWidth = w; x.beginPath(); P.forEach((o, i) => (i ? x.lineTo(o.x, o.y) : x.moveTo(o.x, o.y))); x.stroke(); }
  for (const q of R.sleds || []) drawSledShadow(q.x, q.y, q.a);
  for (const q of R.paths || []) if (!q.kept) drawPath(x, q);
  x.fillStyle = 'rgba(40,60,96,.3)';
  for (const q of R.props) if (!q.gone && !q.flat) { const sw = q.tower ? 12 : q.w * 0.5; x.beginPath(); x.ellipse(q.x + 4, q.y + 2, sw, sw * 0.4, 0, 0, 7); x.fill(); }
  for (const q of R.wrecks) { if (q.kept) continue; if (q.n === 'wreck-mast') continue; x.globalAlpha = q.t0 ? ease(span(R.t, q.t0, q.t0 + 0.5)) : 1; flatGen(q.n, q.x, q.y, q.w); x.globalAlpha = 1; }
}
function drawMast(R) {
  const m = at(PLAN.mast), x = ctx, gy = Y(m.y);
  if (R.wreck) { drawGen('wreck-mast', m.x, gy + 4, 44); return; }
  const lean = R.tB != null ? ease(span(R.t - R.tB, 0.5, 2.2)) * 1.3 : 0;
  x.save(); x.translate(m.x, gy); x.rotate(lean);
  x.strokeStyle = 'rgba(20,28,40,.55)'; x.lineWidth = 0.7; for (const s of [-1, 1]) { x.beginPath(); x.moveTo(0, -MAST_H * 0.8); x.lineTo(s * 26, 3); x.stroke(); }
  x.strokeStyle = '#2c3644'; x.lineWidth = 2.6; x.beginPath(); x.moveTo(0, 0); x.lineTo(0, -MAST_H); x.stroke();
  x.strokeStyle = '#56647a'; x.lineWidth = 1; x.beginPath(); x.moveTo(-0.9, 0); x.lineTo(-0.9, -MAST_H); x.stroke();
  x.strokeStyle = '#2c3644'; x.lineWidth = 1.4; for (const [yy, ww] of [[-MAST_H + 10, 7], [-MAST_H + 22, 5]]) { x.beginPath(); x.moveTo(-ww, yy); x.lineTo(ww, yy); x.stroke(); }
  x.restore();
}
// (art/fire.js: the same fire the camp screen has)
function drawFire(R) {
  const f = R.fire, k = R.fireK;
  if (k <= 0.02 || R.still) drawFireBed(ctx, f.x, Y(f.y)); else burn(ctx, f.x, Y(f.y), 32, G.t, k);
}
// The rim: the ground heaved up round the hole and broken into blocks, painted once, large, in two halves (0 the far side,
// 1 the near side), reduced, and stretched to the hole's size as it opens.
let rims = null;
const RIM = { w: 330, h: 250, ox: 165, oy: 125, px: 2 };
function makeRims() {
  const P = 2, both = [0, 1].map(() => { const c = document.createElement('canvas'); c.width = RIM.w * RIM.px * P; c.height = RIM.h * RIM.px * P; const g = c.getContext('2d'); g.scale(RIM.px * P, RIM.px * P); g.translate(RIM.ox, RIM.oy); g.lineJoin = 'round'; return [c, g]; }), R = rng(23);
  const at = (a, r) => [Math.cos(a) * r, Math.sin(a) * r * K];
  // the bank: snow pushed up all the way round, lit on top, in shade on its outer face
  both.forEach(([, g], near) => {
    const a0 = near ? -0.12 : Math.PI - 0.12, a1 = a0 + Math.PI + 0.24, n = 46, out = [], crest = [], ins = [];
    for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n, w = Math.sin(a * 5.3 + 1) * 2.4 + Math.sin(a * 11.7) * 1.8 + R() * 2, p = at(a, HOLE + 36 + w * 2), q = at(a, HOLE + 6 + w), s = at(a, HOLE - 3 + w * 0.6), up = (near ? 13 : 8) + w * 1.5; out.push([p[0], p[1] + 2]); crest.push([q[0], q[1] - up]); ins.push([s[0], s[1] + (near ? 1 : 4)]); }
    const band = (A, B, fill) => { g.fillStyle = fill; g.beginPath(); A.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); for (let i = B.length - 1; i >= 0; i--) g.lineTo(B[i][0], B[i][1]); g.closePath(); g.fill(); };
    const s = g.createLinearGradient(0, near ? 0 : -100, 0, near ? 112 : 0); s.addColorStop(0, near ? '#cfdbea' : '#aebfd6'); s.addColorStop(1, near ? '#a9bad2' : '#c6d4e6'); band(crest, out, s); band(crest, ins, near ? '#5a6d8c' : '#8497b4');
    g.strokeStyle = 'rgba(248,252,255,.85)'; g.lineWidth = 1.6; g.beginPath(); crest.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.stroke();
    // blocks of it, broken and tipped outward: a lit top and a shaded side
    const list = []; for (let i = 0; i < 48; i++) { const a = a0 + (a1 - a0) * R(), r = HOLE + R() * 40; list.push([a, r, 3 + 17 * Math.pow(R(), 1.8)]); } list.sort((p, q) => Math.sin(p[0]) * p[1] - Math.sin(q[0]) * q[1]);
    for (const [a, r, z] of list) {
      const [bx, by] = at(a, r), tip = Math.cos(a) * 0.5 + (R() - 0.5) * 0.5, th = z * (0.45 + R() * 0.25), T = [[-z, -z * 0.35], [-z * 0.2, -z * (0.75 + R() * 0.25)], [z * 0.9, -z * (0.4 + R() * 0.25)], [z * (0.7 + R() * 0.3), z * 0.2], [-z * 0.5, z * (0.25 + R() * 0.15)]];
      g.save(); g.translate(bx, by - 5 - R() * 5); g.rotate(tip); g.fillStyle = 'rgba(40,56,86,.35)'; g.beginPath(); g.ellipse(1, th + 2, z * 1.05, z * 0.35, 0, 0, 7); g.fill();
      g.fillStyle = R() < 0.5 ? '#8197b8' : '#7087a9'; g.beginPath(); g.moveTo(T[0][0], T[0][1]); g.lineTo(T[4][0], T[4][1]); g.lineTo(T[3][0], T[3][1]); g.lineTo(T[2][0], T[2][1]); g.lineTo(T[2][0] - 0.6, T[2][1] + th); g.lineTo(T[3][0] - 0.6, T[3][1] + th); g.lineTo(T[4][0], T[4][1] + th); g.lineTo(T[0][0] + 0.8, T[0][1] + th); g.closePath(); g.fill();
      const tg = g.createLinearGradient(-z, -z, z, z * 0.4); tg.addColorStop(0, '#edf3fa'); tg.addColorStop(1, '#bccbe0'); g.fillStyle = tg; g.beginPath(); T.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath(); g.fill(); g.restore();
    }
  });
  rims = both.map(([c]) => { const o = document.createElement('canvas'); o.width = c.width / P; o.height = c.height / P; const g = o.getContext('2d'); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, o.width, o.height); return o; });
}
export const warmRims = () => { if (!rims) makeRims(); };
export function rimOf(near, rx, a, jolt) {
  if (a <= 0) return; if (!rims) makeRims();
  const s = rx / HOLE; ctx.globalAlpha = a; ctx.drawImage(rims[near], -RIM.ox * s, -RIM.oy * s + (near ? jolt : -jolt), RIM.w * s, RIM.h * s); ctx.globalAlpha = 1;
}
// THE GIANT (the picture is meta/raid/scenes.js paintGiant): head first out of ONE hole, the rest following through the
// same hole. Each slice of the picture sits on a curve that leaves the hole going up, leans over and whips, so the
// body bends; a geyser of snow at the hole hides the join for as long as it is coming.
// (o: x, y the hole on the ground; tt seconds since it broke out; size its length; down 0..1 how far back under it has gone;
// lean which way it falls, 1 as in the cutscene; mouth(scale) draws whoever is in its mouth, there. The descent has it too: sleds.js.)
export function drawGiant(o) {
  ctx.save(); ctx.translate(o.x, Y(o.y)); const z = (o.size || 540) / 540; ctx.scale(z * (o.lean < 0 ? -1 : 1), z); giantAt(o, z); ctx.restore();
}
function giantAt(o, z) {
  const x = ctx, t = o.t, tt = o.tt, hole = { x: 0, y: 0 }, Lw = 540, N = 30, still = 1 - (o.down || 0);
  const need = Math.max(700, Math.round(Lw * S * dpr));
  if (!giantPic || need > giantFor + 260) { giantPic = paintGiant(need); giantPic.trim = trims(giantPic.body, 30); giantFor = need; }
  const E = Lw * 0.86 * (1 - Math.exp(-tt * 1.9) * Math.cos(tt * 2.6)) * Math.min(1, tt * 3) * still;
  const lean = -0.34 * Math.min(1, tt * 0.7) + Math.sin(tt * 2.3) * 0.13 * Math.exp(-tt * 0.35), whip = Math.sin(tt * 4.2 - 0.6) * 0.5 * Math.exp(-tt * 0.7);
  const sc = Lw / giantPic.body.width, hgt = giantPic.body.height * sc, sw = giantPic.body.width / N;
  const on = d => { let px = hole.x, py = hole.y, an = -Math.PI / 2; const n = 12; for (let i = 1; i <= n; i++) { const dd = d * i / n, k = dd / Lw; an = -Math.PI / 2 + lean * k * 1.6 + whip * k * k * 1.4 + Math.sin(k * 5 - tt * 3.4) * 0.09 * k; px += Math.cos(an) * d / n; py += Math.sin(an) * d / n; } return { x: px, y: py, an }; };
  puffsOpen(); for (let i = 0; i < 14; i++) mist(hole.x + Math.cos(i * 0.9 + t * 0.5) * 100, hole.y - 30 - Math.abs(Math.sin(i * 1.3 + t * 3.1)) * 90, 150, 104, 0.34); puffsClose();
  // the hole: dark, with the far side of its broken rim behind the body and the near side in front, so that where the body
  // goes down is never seen (rimOf). It opens as the giant comes and is there until the last of it has gone.
  const grow = ease(span(tt, -0.02, 0.4)), sunk = 1 - span(o.down || 0, 0.9, 1), rx = HOLE * (0.45 + 0.55 * grow), ry = rx * K, jolt = Math.sin(t * 47) * 1.2 * Math.exp(-tt * 0.8);
  rimOf(0, rx, sunk, jolt);
  { x.save(); x.translate(hole.x, hole.y); x.scale(1, K); const g = x.createRadialGradient(0, 0, rx * 0.3, 0, 0, rx); g.addColorStop(0, '#070b13'); g.addColorStop(0.8, '#0e1624'); g.addColorStop(1, '#22304a'); x.globalAlpha = sunk; x.fillStyle = g; x.beginPath(); x.arc(0, 0, rx, 0, 7); x.fill(); x.restore(); }
  x.save(); x.beginPath(); x.moveTo(hole.x - 3000, hole.y - 4000); x.lineTo(hole.x + 3000, hole.y - 4000); x.lineTo(hole.x + 3000, hole.y); x.lineTo(hole.x + rx, hole.y); x.ellipse(hole.x, hole.y, rx, ry, 0, 0, Math.PI); x.lineTo(hole.x - 3000, hole.y); x.closePath(); x.clip();
  const headN = 11;                                      // (the skull and the back of the jaw are one stiff piece)
  const lap = 2.6 / sc;                                       // (the slices overlap, or the outside of a bend opens up in slits)
  for (let i = -7; i < N - headN; i++) {                      // (below its end the first slice is repeated: there is always more of it down the hole)
    const mid = (i + 0.5) / N * Lw, d = E - (Lw - mid), src = Math.max(0, i), far = i === N - headN - 1 ? 4 : 1; if (d < -HOLE * K - 12) continue;
    const q = d < 0 ? { x: hole.x, y: hole.y - d, an: -Math.PI / 2 } : on(d);
    x.save(); x.translate(q.x, q.y); x.rotate(q.an); const [ta, tb] = giantPic.trim[src]; x.drawImage(giantPic.body, Math.max(0, src * sw - lap), ta, sw + lap * (1 + far), tb - ta, -Lw / N / 2 - lap * sc, -hgt / 2 + ta * sc, Lw / N + lap * (1 + far) * sc, (tb - ta) * sc); x.restore();
  }
  { const x0 = (N - headN) / N * Lw, d0 = E - (Lw - x0); if (d0 > -Lw * headN / N) {
    const q = d0 < 0 ? { x: hole.x, y: hole.y - d0, an: -Math.PI / 2 } : on(d0), hw = headN / N * Lw, open = (0.1 + 0.3 * ease(span(tt, 0.15, 0.9)) + Math.sin(tt * 5) * 0.04) * (1 - 0.3 * span(tt, 1.6, 2.4));
    x.save(); x.translate(q.x, q.y); x.rotate(q.an + Math.sin(tt * 3.1) * 0.05);
    const J = giantPic.jaw, mid = giantPic.body.height / 2;
    { // the skin of the throat, stretched to the open jaw
      const [ax, ay, bx, by] = J.skin, co = Math.cos(open), si = Math.sin(open), X = v => v * sc - x0, YY = v => (v - mid) * sc, ex = X(J.hx + bx * co - by * si), ey = YY(J.hy + bx * si + by * co), g = x.createLinearGradient(0, YY(J.hy), 0, YY(J.hy + (ay - J.hy) * 1.05));
      g.addColorStop(0, '#87918a'); g.addColorStop(0.45, '#6c7876'); g.addColorStop(1, '#414c55'); x.fillStyle = g;
      x.beginPath(); x.moveTo(X(J.hx), YY(J.hy)); x.lineTo(X(ax), YY(ay) - 0.4); x.quadraticCurveTo(X(ax) + (ex - X(ax)) * 0.5, YY(ay) + (ey - YY(ay)) * 0.15, ex, ey); x.closePath(); x.fill();
    }
    x.save(); x.translate(J.hx * sc - x0, (J.hy - giantPic.body.height / 2) * sc); x.rotate(open); x.drawImage(J.c, -J.ox * sc, -J.oy * sc, J.c.width * sc, J.c.height * sc); x.restore();
    x.drawImage(giantPic.body, (N - headN) * sw, 0, headN * sw, giantPic.body.height, 0, -hgt / 2, hw, hgt);
    if (o.mouth && E > Lw * 0.2) { x.save(); x.translate(hw * 0.67, hgt * 0.147); x.rotate(-q.an); x.scale(o.lean < 0 ? -1 : 1, 1); o.mouth(1 / z); x.restore(); }
    x.restore();
  } }
  // the dark of the hole coming up over it, then the near rim
  { const g = x.createLinearGradient(0, hole.y - 26, 0, hole.y + ry * 0.7); g.addColorStop(0, 'rgba(7,11,19,0)'); g.addColorStop(1, 'rgba(7,11,19,.94)'); x.fillStyle = g; x.fillRect(hole.x - rx, hole.y - 26, rx * 2, ry + 30); }
  x.restore();
  rimOf(1, rx, sunk, jolt);
  x.fillStyle = 'rgba(226,238,250,.8)'; for (let i = 0; i < 80; i++) { const k = ((t * (0.7 + (i % 5) * 0.12) + i * 0.137) % 1), q = on(Math.max(0, E * (0.15 + ((i * 13) % 80) / 100))); if (q.y + k * k * 210 > hole.y - 8) continue; x.globalAlpha = 0.7 * (1 - k); x.fillRect(q.x + ((i * 29) % 76) - 38, q.y + k * k * 210, 1.6, 6 + k * 11); } x.globalAlpha = 1;
  const gush = Math.min(1, tt * 4) * (1 - 0.35 * span(tt, 1.6, 2.6)) * (o.down != null ? Math.min(1, still * 1.6 + 0.12) : 1);
  puffsOpen();
  for (let i = 0; i < 46; i++) { const k = ((t * (1.1 + (i % 7) * 0.13) + i * 0.071) % 1), an = -Math.PI / 2 + ((i * 37) % 100 - 50) / 50 * 0.95, v = 116 + (i % 6) * 44, px = hole.x + Math.cos(an) * v * k * 1.25, py = hole.y - 8 + Math.sin(an) * v * k * 1.5 + k * k * 150; mist(px, py, 70 + k * 90, 56 + k * 66, 0.42 * (1 - k * k) * gush); }
  for (let i = 0; i < 18; i++) { const an = i * 1.1 - t * 0.3, rr = 50 + (i % 4) * 17; mist(hole.x + Math.cos(an) * rr, hole.y + Math.sin(an) * rr * K * 0.8 - 6 - Math.abs(Math.sin(i * 1.9 + t * 4)) * 34, 120 + (i % 3) * 22, 70 + (i % 5) * 9, 0.4 * gush); }
  // the ring of thrown snow running out across the camp
  { const rk = span(tt, 0.2, 2.6); if (rk > 0 && rk < 1) for (let i = 0; i < 34; i++) { const an = i / 34 * 6.283, rr = HOLE - 14 + rk * 330; mist(hole.x + Math.cos(an) * rr, hole.y + Math.sin(an) * rr * K, 90, 46, 0.55 * (1 - rk)); } }
  puffsClose();
  for (let i = 0; i < 26; i++) { const k = ((t * (0.9 + (i % 5) * 0.15) + i * 0.19) % 1), an = -Math.PI / 2 + ((i * 53) % 100 - 50) / 50 * 1.15, v = 150 + (i % 7) * 38, px = hole.x + Math.cos(an) * v * k * 1.4, py = hole.y - 10 + Math.sin(an) * v * k * 1.7 + k * k * 260, sz = 4 + (i % 4) * 2.8;
    x.save(); x.translate(px, py); x.rotate(i + k * 6); x.globalAlpha = (1 - k) * gush; x.fillStyle = i % 4 ? '#c9d8ea' : '#8fa6c2'; x.beginPath(); x.moveTo(-sz, -sz * 0.6); x.lineTo(sz * 0.8, -sz * 0.8); x.lineTo(sz, sz * 0.5); x.lineTo(-sz * 0.6, sz * 0.7); x.closePath(); x.fill(); x.restore(); } x.globalAlpha = 1;
}
// standing things (world x, screen-squashed y), sorted with everything else by `put`
export function drawCampUp(put) {
  const R = G.raid; if (!R || !R.cine) return;
  const c = R.fire, m = at(PLAN.mast);
  for (const q of R.props) if (!q.gone) put(q.y, () => q.sled ? drawSledAt(q.x, q.y, q.a == null ? 0.5 : q.a, { light: sledLight(q) }) : drawGen(q.n, q.x, Y(q.y) + 2, q.w, q.flip));
  for (const q of R.cans || []) {
    const k = clamp(q.t / q.land, 0, 1), px = q.x0 + (q.x - q.x0) * k, py = q.y0 + (q.y - q.y0) * k, on = k >= 1 && q.t < q.land + CAN_LIFE;
    put(py, () => drawCan(px + (on ? Math.sin(q.t * 61) * 1.3 : 0), py, k < 1 ? Math.sin(k * Math.PI) * 48 : on ? Math.abs(Math.sin(q.t * 47)) * 1.6 : 0));
  }
  for (const q of R.sleds || []) put(q.y, () => drawSledAt(q.x, q.y, q.a, { light: sledLight(q), lean: q.lean, on: !!q.front, by: q.front === 'you' ? null : q.front, who: q.back, lift: q.front ? Math.sin(G.t * 40 + q.w * 2) * 0.3 : 0 }));
  if (!R.base) put(m.y, () => drawMast(R));
  // window panes: the lab's are teal, and a building whose light has died has dark ones
  for (const h of G.huts) if (h.dark || h.kind === 'lab') put(h.y + HUT_D / 2 + 0.6, () => {
    const s = genMeta('hut-' + h.kind); if (!s || !s.m.win) return;
    const yf = Y(h.y + HUT_D / 2), wy = yf - HUT_H + HUT_H * s.m.win[2];
    for (const f of [s.m.win[0], s.m.win[1]]) { const wx = h.x - HUT_W / 2 + HUT_W * f; ctx.fillStyle = h.dark ? 'rgba(9,13,20,.94)' : 'rgba(84,236,218,.92)'; ctx.fillRect(wx - 4.4, wy - 5.4, 8.8, 10.8); if (!h.dark) { ctx.fillStyle = 'rgba(20,60,62,.55)'; ctx.fillRect(wx - 0.5, wy - 5.4, 1, 10.8); } }
  });
  // mist lying in the trees under the mountain
  for (let i = 0; i < 2; i++) put(c.y - 40 + HORIZON + 30 + i * 70, () => { const drift = R.still ? 0 : G.t * (5 + i * 3); for (let j = 0; j < 7; j++) { const px = c.x - 660 + ((j * 230 + i * 110 + drift) % 1380); puff(px, Y(c.y - 40 + HORIZON + 30 + i * 70) - 26, 320, 64 - i * 14, 0.2 - i * 0.06); } });
  // snow thrown up where each crack is opening
  if (R.tips && R.tB != null && !R.wreck) for (const q of R.tips) put(q.y + 2, () => { for (let j = 0; j < 3; j++) puff(q.x + Math.sin(G.t * 23 + j * 2) * 8, Y(q.y) - 6 - j * 9, 44 - j * 8, 30 - j * 5, 0.5 - j * 0.12); });
  if (!R.wreck && !R.base) put(c.y + 1, () => drawFire(R));
  for (const f of R.fly) put(f.y + 40, () => { ctx.save(); ctx.translate(f.x, Y(f.y) - f.z); ctx.rotate(f.rot); drawGen(f.n, 0, f.w * 0.2, f.w, f.flip); ctx.restore(); });
  if (R.tG != null && R.tB == null) put(c.y + 2, () => {
    // the ground lifting before it comes
    const k = ease(span(R.t, R.tG + 0.6, R.tG + T.gather)), gy = Y(c.y);
    for (let i = 0; i < 10; i++) puff(c.x + Math.cos(i * 1.9) * 84 * k, gy - 8 * k + Math.sin(i * 1.9) * 18 * k, 150 * k + 10, 50 * k + 4, 0.2 * k);
  });
  // (sorted at the near edge of its hole: the snowmobiles stand in front of that, and are seen)
  if (R.tB != null && !R.wreck) put(c.y + HOLE + 20, () => drawGiant({ x: c.x, y: c.y, t: R.t, tt: R.t - R.tB }));
}
// Nobody round a camp fire has a flashlight on: they come on when the running starts. (A dozen of them pointed at the fire
// was what washed the snow there white, and everyone on it looked cut out.)
export function campTorches() { const R = G.raid; return ease(span(R.t, T.come, T.come + 1.6)); }
// THE LIGHT ON THE PEOPLE (party/light.js), the scene's own: the fire while it burns, the lab's teal by its door, and what
// the night leaves. (The dark itself is laid over everything afterwards by core/night.js, so `am` is only a little cool.)
const NIGHT_LEFT = [0.55, 0.61, 0.75], FIRELIGHT = [1.12, 0.7, 0.38], TEAL = [0.4, 0.95, 0.9];
export function campLight(x, y) {
  const R = G.raid, f = R.fire, lab = G.huts.find(h => h.kind === 'lab' && !h.dark);
  const from = (q, reach, k) => { const dx = q.x - x, dy = q.y - y, d = Math.hypot(dx, dy) || 1; return { k: k * clamp(1.25 - d / reach, 0, 1), gx: dx / d, gy: dy / d }; };
  const a = from(f, 150, R.fireK), b = lab ? from({ x: lab.x, y: lab.y + 20 }, 62, 0.8) : { k: 0 };
  return a.k >= b.k ? { am: NIGHT_LEFT, col: FIRELIGHT, ...a } : { am: NIGHT_LEFT, col: TEAL, ...b };
}
// ...and on the machines and whoever is on them: the same as they mount, and, a step at a time as they ride out, up to the plain
// colours the ride down the mountain is drawn in (its own headlights light it: raid/sleds.js)
const RIDE_OUT = [NIGHT_LEFT, [0.68, 0.72, 0.82], [0.8, 0.83, 0.89], [0.92, 0.94, 0.96]];
function sledLight(q) { const f = G.raid.fire, L = campLight(q.x, q.y); return { ...L, am: RIDE_OUT[clamp(Math.floor((q.y - f.y - 330) / 90), 0, 3)] }; }
// what shows in the dark (core/night.js): the fire, lamps in the tents, the mast's lamp; the giant in its own snow;
// and afterwards a grey light over what is left
export function campLights(pool) {
  const R = G.raid; if (!R || !R.cine) return;
  const c = R.fire, m = at(PLAN.mast);
  pool(c.x, c.y + HORIZON - 500, 700, 0.6);                    // the mountain and the mist behind the trees
  if (R.wreck) { pool(c.x, c.y + 40, 560, 0.62); return; }
  if (R.base) {
    // floodlights: a hard pool under each tower thrown in toward the yard, and the lamp over the hangar's door
    for (const q of R.props) if (q.tower) { const dx = c.x - q.x, dy = c.y - q.y, d = Math.hypot(dx, dy) || 1; pool(q.x + dx / d * 70, q.y + dy / d * 70, 190, 0.72); pool(q.x, q.y, 60, 0.5); }
    const hg = at(BASE_PLAN.hangar); pool(hg.x + 40, hg.y + 14, 70, 0.5); pool(c.x, c.y - 40 + BASE_PLAN.strip, 420, 0.3);
  }
  if (R.phase === 'flee') pool(G.player.x, G.player.y + 10, 150, 0.5);
  pool(c.x, c.y - 30, 470, 0.3);                              // the night is never black over the camp: snow light
  for (const h of G.huts) if (!h.dark) pool(h.x, h.y + 30, 96, 0.5);
  if (R.fireK > 0.02) pool(c.x, c.y, 130 + 80 * R.fireK, Math.min(1, R.fireK + 0.15) * (0.9 + (R.still ? 0 : Math.sin(G.t * 9) * 0.05)));
  if (R.mastOn) pool(m.x, m.y, 46, 0.4);
  for (const b of G.beasts) pool(b.x, b.y, 110, 0.34);            // (the snow lifted a little where each of them is, so their coming can be followed; they give no light)
  for (const q of R.props) if (q.tent && q.lit && !q.gone) pool(q.x, q.y + 10, 50, 0.5);
  if (R.tB != null) { const k = ease(span(R.t - R.tB, 0, 0.8)); pool(c.x, c.y - 300, 560, 0.72 * k); pool(c.x, c.y, 330, 0.8 * k); }
  else if (R.t > T.signs && R.t < T.come + 3) { const k = ease(span(R.t, T.signs, T.signs + 1.5)) * (1 - ease(span(R.t, T.come + 1, T.come + 3))); SPAWN.forEach(([dx, dy]) => pool(c.x + dx, c.y - 40 + dy - 90, 230, 0.42 * k)); }
}
const glows = {};
function glowPic(id, stops) { if (glows[id]) return glows[id]; const o = glows[id] = document.createElement('canvas'); o.width = o.height = 192; const g = o.getContext('2d'), q = g.createRadialGradient(96, 96, 2, 96, 96, 96); for (const [k, c] of stops) q.addColorStop(k, c); g.fillStyle = q; g.fillRect(0, 0, 192, 192); return o; }
// drawn over the dark (upright space): snow coming down out of the trees in lines that move toward the camp, and the
// mast's red lamp
export function drawCampGlow() {
  const R = G.raid; if (!R || !R.cine) return;
  const c = R.fire, m = at(PLAN.mast), x = ctx;
  // the noise of the cans: the ring a noisemaker sends out in a level
  if (!clean()) for (const q of R.cans || []) for (const r of q.rings) { const k = (q.t - r) / 0.8; x.strokeStyle = `rgba(110,232,218,${0.75 * (1 - k)})`; x.lineWidth = 2; x.beginPath(); x.ellipse(q.x, Y(q.y), 8 + k * 44, (8 + k * 44) * K, 0, 0, 7); x.stroke(); }
  x.globalCompositeOperation = 'lighter';
  // the fire's light is warm: orange close in, falling away fast
  if (R.fireK > 0.02 && !R.still) { const rr = 210 * (0.6 + 0.4 * R.fireK) * (1 + Math.sin(G.t * 9) * 0.02); x.globalAlpha = R.fireK; x.drawImage(glowPic('fire', [[0, 'rgba(255,150,60,.34)'], [0.35, 'rgba(255,120,40,.14)'], [1, 'rgba(255,110,30,0)']]), c.x - rr, Y(c.y) - rr * K, rr * 2, rr * 2 * K); x.globalAlpha = 1; }
  // the lab's light is teal: at its windows, and on the snow by its door
  for (const h of G.huts) if (h.kind === 'lab' && !h.dark) {
    const yf = Y(h.y + HUT_D / 2), s = genMeta('hut-lab'), win = s && s.m.win ? s.m.win : [0.31, 0.69, 0.42], wy = yf - HUT_H + HUT_H * win[2];
    for (const f of [win[0], win[1]]) { const wx = h.x - HUT_W / 2 + HUT_W * f, g = x.createRadialGradient(wx, wy, 1, wx, wy, 19); g.addColorStop(0, 'rgba(80,240,222,.6)'); g.addColorStop(1, 'rgba(80,240,222,0)'); x.fillStyle = g; x.fillRect(wx - 20, wy - 20, 40, 40); }
    x.drawImage(glowPic('lab', [[0, 'rgba(70,225,208,.26)'], [1, 'rgba(70,225,208,0)']]), h.x - 84, yf + 16 - 84 * K, 168, 168 * K);
  }
  if (R.base) {
    // the floodlights themselves, and the strip's lights running away either side
    for (const q of R.props) if (q.tower) { const ly = Y(q.y) - TOWER_H + 6, g = x.createRadialGradient(q.x, ly, 1, q.x, ly, 30); g.addColorStop(0, 'rgba(236,244,255,.85)'); g.addColorStop(0.3, 'rgba(200,220,250,.3)'); g.addColorStop(1, 'rgba(200,220,250,0)'); x.fillStyle = g; x.fillRect(q.x - 30, ly - 30, 60, 60); }
    const sy = c.y - 40 + BASE_PLAN.strip; for (let i = -18; i <= 18; i++) for (const e of [-34, 34]) { const lx = c.x + i * 60, ly = Y(sy + e), on = R.still ? 1 : 0.55 + 0.45 * Math.sin(G.t * 3 - i * 0.6); x.fillStyle = `rgba(255,196,96,${0.75 * on})`; x.beginPath(); x.arc(lx, ly, 1.6, 0, 7); x.fill(); x.fillStyle = `rgba(255,180,80,${0.16 * on})`; x.beginPath(); x.arc(lx, ly, 6, 0, 7); x.fill(); }
  }
  x.globalCompositeOperation = 'source-over';
  if (!R.still && R.t > T.signs && R.t < T.come + 2.5) {
    x.fillStyle = 'rgba(226,236,250,.9)';
    SPAWN.forEach(([dx, dy], i) => {
      const k = span(R.t, T.signs + i * 0.7, T.come + i * 0.2), hx = c.x + FROM[i][0] + (dx - FROM[i][0]) * k, hy = c.y - 40 + FROM[i][1] + (dy - FROM[i][1]) * k, fade = 1 - span(R.t, T.come + i * 0.2, T.come + 2.5);
      if (k <= 0) return;
      for (let j = 0; j < 16; j++) {
        const q = ((R.t * 1.25 + j * 0.0625 + i * 0.3) % 1), px = hx + ((j * 47) % 110) - 55 - (dx - FROM[i][0]) * 0.07 * ((j * 13) % 5), py = Y(hy + ((j * 31) % 60) - 30) - 78 + q * q * 78;
        x.globalAlpha = 0.8 * (1 - q) * fade; x.fillRect(px, py, 2.6, 6 + q * 11);
        if (j % 2 === 0) puff(px, py + 10, 44 + q * 30, 28 + q * 20, 0.34 * (1 - q) * fade);
      }
    });
    x.globalAlpha = 1;
  }
  if (R.mastOn && !R.still && !R.wreck) { const b = (G.t % 2.4) < 0.25 ? 1 : 0.3; x.globalAlpha = b; x.fillStyle = '#ff5a48'; x.beginPath(); x.arc(m.x, Y(m.y) - MAST_H, 2.2, 0, 7); x.fill(); x.globalAlpha = 0.25 * b; x.beginPath(); x.arc(m.x, Y(m.y) - MAST_H, 8, 0, 7); x.fill(); x.globalAlpha = 1; }
}
// under everything but the snow: where the ground ends behind the trees the mountain stands, in mist
let farImg = null, farPic = null;
function wantFar() { if (!farImg) { farImg = new Image(); farImg.decoding = 'async'; farImg.src = farArt; } }
// (reduced once to about the width of the screen: a photograph shrunk afresh every frame is slow to draw)
function farOf() {
  const w = Math.min(farImg.naturalWidth, Math.round(W * dpr * 1.5)); if (farPic && Math.abs(farPic.width - w) < 260) return farPic;
  farPic = document.createElement('canvas'); farPic.width = w; farPic.height = Math.round(w * farImg.naturalHeight / farImg.naturalWidth); const g = farPic.getContext('2d'); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(farImg, 0, 0, farPic.width, farPic.height); return farPic;
}
export function drawCampFar(shx, shy) {
  const R = G.raid; if (!R || !R.cine) return;
  wantFar();
  const c = C(), hy = (c.y + HORIZON - cam.y) * K * S + (shy || 0);
  if (hy <= -80 * S) return;
  const x = ctx, ov = 60 * S, dh = Math.max(1, hy + ov);
  x.setTransform(dpr, 0, 0, dpr, 0, 0);
  x.fillStyle = '#0a0e15'; x.fillRect(0, 0, W, Math.max(0, hy));
  if (farImg.complete && farImg.naturalWidth) {
    // the picture covers the strip: all of its width where that fits, otherwise its top (the summit is never cut off)
    const pic = farOf(), iw = pic.width, ih = pic.height, top = ih * 0.03;
    let sw = iw, sh = sw * dh / W; if (sh > ih - top) { sh = ih - top; sw = sh * W / dh; }
    const sx = clamp((iw - sw) / 2 + (cam.x + VW / 2 - c.x) * 0.2 * iw / farImg.naturalWidth, 0, iw - sw);
    x.drawImage(pic, sx, top, sw, sh, (shx || 0) * 0.4, 0, W, dh);
  }
  const g = x.createLinearGradient(0, hy - 100 * S, 0, hy + ov + 60 * S); g.addColorStop(0, 'rgba(176,192,214,0)'); g.addColorStop(0.5, 'rgba(182,198,220,.8)'); g.addColorStop(0.72, 'rgba(223,231,239,.96)'); g.addColorStop(1, 'rgba(223,231,239,0)');
  x.fillStyle = g; x.fillRect(0, hy - 100 * S, W, 160 * S + ov);
}
// over everything: the white-out
export function drawCampOver() {
  const R = G.raid; if (!R || !R.cine || !(R.white > 0)) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.globalAlpha = R.white; ctx.fillStyle = '#e9f0f8'; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1;
}
