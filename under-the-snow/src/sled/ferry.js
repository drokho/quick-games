// FERRYING: a mountain level played on the snowmobile (a level with `ferry: true`; see levels/index.js).
// You land a short walk from a snowmobile, get on, and bring people back ONE AT A TIME to the way out (the helicopter, the
// truck, the garage...), which stands in the middle of things. Where all that is comes from the level's `plan` (PLAN below). The riding, the crashes and the chase are the supply run's
// (sled/ride.js); this file is what is different. State: G.sled (with `ferry: true`), G.garage, and on each person in
// G.party (everyone found and not taken):
//   aboard  sitting behind you           fall   thrown off, tumbling           safe  back at the way out, waiting at `home`
//   none of them: walking behind you, as on foot. Only ONE person is ever with you (`rider()`).
// Anyone else you find while somebody is with you stays where they are until you come back.
// What a person does for you starts when they are SAFE (they are not beside you any more): see HELP.
import { clean } from '../core/look.js';
import { sfx, noiseHit, tone } from '../core/audio.js';
import { crack, puff } from '../core/fx.js';
import { hud } from '../core/hud.js';
import { note, toast } from '../core/messages.js';
import { F, G } from '../core/state.js';
import { tutBack, tutEveryone, tutGarage, tutWord } from '../core/tutorial.js';
import { clamp, dist, rand } from '../core/util.js';
import { Y, ctx, vis } from '../core/view.js';
import { buzz } from '../run.js';
import { drawGarage, garageShadow } from '../escapes/garage.js';
import { lost, seize, SEIZE_GAP } from '../party/losses.js';
import { prewarm } from '../party/figure.js';
import { HP_MAX } from '../party/player.js';
import { PANIC_EVERY, PANIC_HEAR, PANIC_LOUD, PANIC_R } from '../party/people/panicker.js';
import { MONSTERS } from '../registry.js';
import { HUT_D, HUT_W } from '../world/buildings.js';
import { gainDevice, takeGains } from '../world/devices.js';
import { placeCocoons } from '../world/cocoons.js';
import { MAP_H, MAP_W } from '../world/map.js';
import { terrainLayout, terrainShape } from '../world/terrain/index.js';
import { onIce } from '../world/terrain/lake.js';
import { coverOff, drawCover, drawCoverFlat, drawPoles, drawRoad } from './places.js';
import { drawFall, drawSledAt, fallHeight, prewarmSled } from './art.js';
import { easeEarly, easeHold } from './ease.js';
import { SLED, landing, strew, throwRider } from './ride.js';

export const FERRY = {
  top: 0.88, turn: 0.86, accel: 0.88,   // how the machine goes with someone behind you (x its usual)
  tuned: 1.07,          // its top speed once the mechanic is back
  homeR: 125,           // this near the way out you are there: whoever is with you gets off
  fixCut: 0.75,         // the repair, x its seconds, once the pilot is back
  heal: 40,             // health the medic gives you each time you come in
  boardR: 15,           // a passenger this near the machine is on it...
  boardMost: 4,         // ...and is on it anyway after this many seconds
  hold: 1.7,            // seconds a leviathan that took your passenger off the machine waits before its 3 seconds run (you are getting up)
  quiet: 6,             // seconds of the first ride before anything comes after you
  doorR: 62, doorTime: 1.3,             // the garage: how near you have to come, and how long the door takes
  gw: 190, gd: 46,      // the garage's footprint
  coverR: 44, coverTime: 0.9,           // a snowmobile left out on the snow: how near, and how long what is lying on it takes to come off
  limp: 62,             // how fast someone injured gets to the machine (the others: 150)
  brew: 100             // warmth each time you come in, once somebody has something hot going
};
// Where things are on a level's map: these numbers with the level's own `plan` laid over them.
//   home [x, y as shares of the map, +-x, +-y]   start: what the machine is found in (sled/places.js), side and down: how far from
//   home it is, land: how far beyond it you come down   first: [nearest, furthest] of the first person from home and [2] how far they
//   are from the machine; ring: the others   apart: between people   huts, hutApart: the supply buildings   trees, groves, rocks
//   lane: this far either side of the line from the machine to the first person and on home, nothing stands in the way
//   road: a road through the wood, clear of trees   where: 'ice' or 'shore', where the people are on a lake
export const PLAN = { home: [0.5, 0.45, 350, 150], start: 'garage', side: [250, 900], down: [1350, 1600], land: [400, 460], first: [1350, 2100, 1200], ring: [1750, 2800], apart: 1300, huts: [750, 2950], hutApart: 620,
  trees: 720, groves: 40, rocks: 0.24, gap: 120, lane: 0, road: 0, where: null, nearStart: 420 };
export const plan = () => ({ ...PLAN, ...((G.level && G.level.plan) || {}) });
export const ferrying = () => !!G.sled && !!G.sled.ferry;
// the one person who is with you: walking, riding or in the air (not one a leviathan has hold of)
export const rider = () => (G.sled && G.sled.raid ? G.party.find(f => f.role.id === 'sci') || null : ferrying() ? G.party.find(f => !f.safe && !f.atJob) || null : null);
export const aboard = () => { const f = rider(); return f && f.aboard ? f : null; };
export const backCount = () => G.party.filter(f => f.safe).length;
const nameOf = role => { const q = ((G.level && G.level.people) || []).find(x => x.type === role.id); return (q && q.name) || role.name; };
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
// what the place is called: on the cards, and on its sign
const wayOut = () => (G.level && G.level.escape ? G.level.escape.type : 'helicopter');
const isGone = () => !!G.escape && G.escape.id === 'gone';
export const homeWord = () => (wayOut() === 'garage' ? 'garage' : wayOut() === 'truck' ? (isGone() ? 'pickup point' : 'truck') : isGone() ? 'helipad' : 'helicopter');
export const homeSign = () => ({ garage: 'GARAGE', truck: 'TRUCK', helicopter: 'HELI', helipad: 'HELI', 'pickup point': 'PICKUP' })[homeWord()];
const stillOut = () => G.roles.filter(r => !lost(r.id) && !G.party.some(f => f.safe && f.role.id === r.id));
const listed = a => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);

// what each kind of person does from the moment they are back: words, and what happens then
const shorter = () => { if (!G.fix.started) G.fix.total = Math.round(G.fix.total * FERRY.fixCut); };
export const HELP = {
  // (with a scientist already at camp the instruments are read for you from the start: this one builds you something instead)
  sci: { text: n => (G.bonus.shows.hearRing ? `${n} has built you a noisemaker out of spare parts.` : `${n} hears them coming: the red ! at the edge of the screen shows up sooner now.`),
    start() { if (!G.bonus.shows.hearRing) return; const text = gainDevice('noise'); G.pops.push({ x: G.pad.x, y: G.pad.y - 62, t: G.t, text, gold: true, long: true, items: takeGains() }); } },
  mech: { text: n => `${n} has gone over the snowmobile. It is a little faster now.`, start() { G.sled.tune = FERRY.tuned; } },
  pilot: { text: n => (wayOut() === 'helicopter' ? `${n} is getting the helicopter ready. Fixing it will take a quarter less time.` : `${n} is on the radio, talking a helicopter in through the mountains. If you call for a pickup, the helicopter comes in 40 seconds, not 60.`),
    textGone: n => `${n} is watching the sky for you. If you call for a pickup, the helicopter comes in 40 seconds, not 60.`, start() { if (wayOut() === 'helicopter' && !isGone()) shorter(); else G.radioFast = true; } },
  medic: { text: n => `${n} will patch you up every time you come back here.` },
  driver: { text: n => `${n} is clearing the snow off the cab, quietly, by hand. Digging out the truck will take a quarter less time.`, textGone: n => `${n} is keeping an eye on the road for you.`, start: shorter },
  lock: { text: n => `${n} is taking a good look at the lock. Forcing the door will take a quarter less time.`, textGone: n => `${n} is keeping the garage warm for you.`, start: shorter },
  neighbor: { text: n => `${n} has a flask of hot tea going. You warm right up every time you come back here.`, start() { G.brew = true; } },
  child: { text: n => `${n} wants to know if you can go even faster next time.` },
  panicker: { text: n => `${n} is sitting with both hands over their ears. Nothing can reach anyone here.` },
  injured: { text: n => `${n} is sitting down at last, out of the cold.` }
};
// Two people who belong together, both back: what is said, on the card of the second one. And Hank, who will not go without his mother.
const PAIRS = [['driver', 'neighbor', (d, m) => `${m} takes ${d}'s face in both hands. "Look at you. No hat."`], ['pilot', 'injured', (p, i) => `${p} runs to ${i} and does not let go. "I knew somebody would come for you, Dad."`]];
const isBack = id => G.party.some(f => f.safe && f.role.id === id), roleOf = id => G.roles.find(r => r.id === id);
function beat(f) {
  for (const [a, b, say] of PAIRS) if ((f.role.id === a || f.role.id === b) && isBack(a) && isBack(b)) return say(nameOf(roleOf(a)), nameOf(roleOf(b)));
  if (f.role.id === 'driver' && roleOf('neighbor') && !isBack('neighbor') && !lost('neighbor')) return `"I am not going anywhere without my mother," ${nameOf(f.role)} says.`;
  return '';
}

// ---------- the map: the way out in the middle, the garage and your landing below it, people all round ----------
export function makeFerryMap() {
  const P = plan(), pad = { x: MAP_W * P.home[0] + rand(-P.home[2], P.home[2]), y: MAP_H * P.home[1] + rand(-P.home[3], P.home[3]) };
  let side = Math.random() < 0.5 ? -1 : 1;
  const gar = { x: clamp(pad.x + side * rand(P.side[0], P.side[1]), 700, MAP_W - 700), y: pad.y + rand(P.down[0], P.down[1]) };
  G.road = null;
  if (P.road) { layRoad(pad); gar.x = roadAt(gar.y) + side * 46; }
  const start = { x: gar.x + side * rand(90, 190) * (P.land[0] < 300 ? 0.6 : 1), y: gar.y + rand(P.land[0], P.land[1]) };
  G.escape.place(start); G.pad = { ...pad };
  G.garage = { x: gar.x, y: gar.y, k: 0, t: 0, open: false, kind: P.start, a: P.start === 'garage' ? Math.PI / 2 : -Math.PI / 2 + rand(-0.7, 0.7) };
  G.huts = []; G.bumps = []; G.scenery = []; G.cocoons = [];
  terrainShape(start);                                       // (a lake: where the ice is, before anybody is put on it)
  const away = (x, y, d) => G.huts.every(h => Math.hypot(h.x - x, h.y - y) >= d);
  const clear = (x, y) => x > 380 && x < MAP_W - 380 && y > 480 && y < MAP_H - 480 && Math.hypot(x - pad.x, y - pad.y) > 620 && Math.hypot(x - gar.x, y - gar.y) > P.nearStart && Math.hypot(x - start.x, y - start.y) > P.nearStart && (!G.road || Math.abs(x - roadAt(y)) > 230);
  const fits = (x, y) => (P.where === 'ice' ? onIce(x, y) : P.where === 'shore' ? !onIce(x, y) && !onIce(x, y + 60) : !G.road || Math.abs(x - roadAt(y)) < P.road);
  // the people: spread round the way out, the first of them not far from the machine
  const waiting = [...G.roles].filter(r => !((G.attempt && G.attempt.cocoons) || []).includes(r.id)).sort(() => Math.random() - 0.5);
  waiting.forEach((role, i) => {
    let best = null, bs = -1e9;
    for (let k = 0; k < 900; k++) {
      const e = k > 600 ? 0.7 : 1, a = rand(0, 6.283), r = rand(i ? P.ring[0] * e : P.first[0], i ? P.ring[1] : P.first[1]), x = pad.x + Math.cos(a) * r, y = pad.y + Math.sin(a) * r;
      if (k > 500 && best) break;
      if (!clear(x, y) || !fits(x, y) || !away(x, y, P.apart * e)) continue;
      const g = Math.hypot(x - gar.x, y - gar.y), s = i ? G.huts.reduce((m, h) => Math.min(m, Math.hypot(h.x - x, h.y - y)), 2600) + rand(0, 500) : -Math.abs(g - P.first[2]);
      if (s > bs) { bs = s; best = { x, y }; }
    }
    if (!best) best = { x: clamp(pad.x + (i % 2 ? 1500 : -1500), 400, MAP_W - 400), y: clamp(pad.y - 1300 + i * 500, 500, MAP_H - 500) };
    G.huts.push({ ...best, kind: 'lab', role, found: false, see: 0 });
  });
  // supply buildings, within reach of the middle
  const KINDS = ['cabin', 'shed', 'radio'];
  for (let i = 0; i < G.level.loot.supplyHuts; i++) for (let k = 0; k < 400; k++) {
    const a = rand(0, 6.283), r = rand(P.huts[0], P.huts[1]), x = pad.x + Math.cos(a) * r, y = pad.y + Math.sin(a) * r;
    if (!clear(x, y) || !away(x, y, k < 300 ? P.hutApart : 420) || (G.road && k < 250 && Math.abs(x - roadAt(y)) > P.road)) continue;
    G.huts.push({ x, y, kind: KINDS[i % 3], chest: true, open: false, see: 0 }); break;
  }
  // bumps: by the buildings, where you are on foot anyway
  for (let i = 0; i < 3000 && G.bumps.length < G.level.loot.bumps; i++) {
    const h = G.huts[i % G.huts.length], a = rand(0, 6.283), r = rand(105, 230), x = h.x + Math.cos(a) * r, y = h.y + Math.sin(a) * r;
    if (Math.abs(x - h.x) < 70 && y > h.y) continue;
    if (!away(x, y, 95) || !clear(x, y) || G.bumps.some(b => Math.hypot(b.x - x, b.y - y) < 170)) continue;
    G.bumps.push({ x, y, v: Math.random() });
  }
  // (the first ride out and back, kept open: level 1)
  const one = G.huts.find(h => h.role), near = (x, y, a, b) => { const dx = b.x - a.x, dy = b.y - a.y, k = clamp(((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1); return Math.hypot(x - a.x - dx * k, y - a.y - dy * k); };
  const door = one && { x: one.x, y: one.y + 90 };
  strew((x, y) => {
    if (P.lane && door && (near(x, y, gar, door) < P.lane || near(x, y, door, pad) < P.lane)) return false;
    if (Math.hypot(x - pad.x, y - pad.y) < 340 || Math.hypot(x - start.x, y - start.y) < 90) return false;
    if (G.road && Math.abs(x - roadAt(y)) < 88) return false;
    if (Math.abs(x - gar.x) < 230 && y > gar.y - 170 && y < gar.y + 330) return false;                                     // the garage and the snow in front of it
    if (G.bumps.some(b => Math.hypot(b.x - x, b.y - y) < 40)) return false;
    return !G.huts.some(h => Math.hypot(h.x - x, h.y - y) < 150 || (Math.abs(x - h.x) < 110 && y > h.y && y < h.y + 300));
  }, { bottom: MAP_H - 20, n: P.trees, groves: P.groves, groveTo: MAP_H - 300, rocks: P.rocks, gap: P.gap });
  terrainLayout(start);
  placeCocoons(start);
  return start;
}
// THE OLD ROAD (level 2): it winds from one end of the map to the other past the way out, and no tree stands on it. Kept as
// points down the map; the marker poles along it are drawn in sled/places.js.
function layRoad(pad) {
  const a = rand(0, 6.283), b = rand(0, 6.283), wave = y => Math.sin(y / 620 + a) * 420 + Math.sin(y / 270 + b) * 130, off = pad.x - 96 - wave(pad.y), pts = [];
  for (let y = 0; y <= MAP_H + 60; y += 60) pts.push(Math.round(clamp(off + wave(y), 420, MAP_W - 420)));
  G.road = pts;
}
export const roadAt = y => { const R = G.road, i = clamp(y / 60, 0, R.length - 1.001), k = Math.floor(i); return R[k] + (R[k + 1] - R[k]) * (i - k); };
// (from sledSetup in ride.js) the machine is in the garage, its door shut
export function ferrySetup(s) {
  const g = G.garage;
  Object.assign(s, { ferry: true, on: false, locked: true, armed: true, x: g.x, y: g.kind === 'garage' ? g.y - 12 : g.y, a: g.a, tune: 1, rides: 0, from: 1e9, home: false, waitT: 0 });
  prewarmSled();
}
// Walls, for you and the machine (r: half the width of what is moving): the garage the machine was in, and the way out's own
// (the ski patrol's garage; the truck). `within` gives the one (x, y) is inside of, or null.
function walls() {
  const out = [], g = G.garage, w = wayOut();
  if (g && g.kind === 'garage') out.push({ x: g.x, y: g.y, hw: FERRY.gw / 2, d: FERRY.gd });
  if (g && G.pad && w === 'garage') out.push({ x: G.pad.x, y: G.pad.y, hw: FERRY.gw / 2, d: FERRY.gd });
  if (g && G.pad && w === 'truck' && !isGone()) out.push({ x: G.pad.x, y: G.pad.y + 8, hw: 84, d: 26, car: true });
  return out;
}
export function within(x, y, r, foot) { return walls().find(q => !(foot && q.car) && Math.abs(x - q.x) < q.hw + r && y > q.y - q.d - r && y < q.y - 1 + r * 0.6) || null; }
export const inGarage = (x, y, r) => !!within(x, y, r);
export const garageStops = (ox, oy, nx, ny) => !!within(nx, ny, 3, true) && !within(ox, oy, 3, true);
export const garageSolid = () => (G.garage.kind === 'garage' ? { x: G.garage.x, y: G.garage.y - FERRY.gd / 2, hw: FERRY.gw / 2, hd: FERRY.gd / 2 - 1, top: 74 } : null);

// ---------- finding people ----------
// Someone in a building or a cocoon, with somebody already with you: they wait. True = they do not join now.
export function mustWait(place, role) {
  const f = rider(); if (!ferrying() || !f) return false;
  if (place.toldBy !== f.role.id) {
    place.toldBy = f.role.id; place.met = true;
    const a = nameOf(role), b = nameOf(f.role);
    note(tutWord('wait', b, homeWord()) || `The snowmobile takes one passenger. ${a} is safe to wait here.\n\nTake ${b} back to the ${homeWord()} first, then come back for ${a}.`);
  }
  return true;
}
// the words for someone who has just joined you (party/train.js)
// (a card the first time and out of a cocoon, where somebody has something to say; after that a passing line, so the ride is not stopped)
export function joinWords(role, more) {
  const n = nameOf(role);
  prewarmSled(role.id); prewarm(role.id, role);
  const first = !G.sled.told.pick, go = `Walk back to the snowmobile and ${n} gets on behind you. Then ride to the yellow sign, back to the ${homeWord()}.`;
  G.sled.told.pick = 1;
  if (more) { note(`${n} is out of the cocoon.\n\n"${more}"` + (first ? `\n\n${go}` : '')); return; }
  if (first) note(`You found ${n}, ${role.the}.\n\n${go}`); else toast(`${n} is with you. Back to the snowmobile!`);
}

// ---------- on, off, and thrown off ----------
export function gotOn() {
  const s = G.sled; s.rides++; s.waitT = 0;
  if (s.rides === 1) s.from = G.time + FERRY.quiet + (G.tut ? 5 : 0);
}
export function gotOff() {
  const f = aboard(), s = G.sled, p = G.player; if (!f) return;
  f.aboard = false; f.x = s.x - Math.cos(s.a) * 15 - (p.x - s.x) * 0.3; f.y = s.y - Math.sin(s.a) * 15 - (p.y - s.y) * 0.3; f.hx = p.fx; f.hy = p.fy;
}
export function passengerThrown(why, a, side) {
  const f = aboard(), s = G.sled; if (!f) return;
  f.aboard = false;
  const to = landing(a, -side, [62, 46, 84], s.fall ? { x: s.fall.x1, y: s.fall.y1 } : null) || { x: s.x, y: s.y + 26 };
  f.fall = { t: 0, x0: s.x, y0: s.y, x1: to.x, y1: to.y, a: Math.atan2(to.y - s.y, to.x - s.x), kind: s.fall && s.fall.kind ? 0 : 1, side: -side, landed: false };
}
// A leviathan has caught the machine with someone behind you: it goes for them. False = it has you, as when you are alone.
export function takesPassenger(b) {
  const f = aboard(); if (!f || f.keep || easeEarly() || G.seize ||        // (`keep` on someone in G.party: nothing ever takes them; you are thrown off together. Nor the first one on level 1)
     G.time - G.seizeAt <= SEIZE_GAP) return false;
  throwRider('monster', b); f.fall = null; f.aboard = false; f.x = b.x; f.y = b.y;
  seize(b, f);
  if (G.seize) G.seize.t = -easeHold(FERRY.hold);                   // (you have to get up first)
  return true;
}
const homeSpot = n => { const a = [2.45, 0.7, 2.0, 1.15, 2.9, 0.25][n % 6], far = wayOut() === 'truck' ? 1.24 : 1; return { x: G.pad.x + Math.cos(a) * 84 * far, y: G.pad.y + Math.sin(a) * 78 }; };
export const seatAt = () => ({ x: G.sled.x - Math.cos(G.sled.a) * 9, y: G.sled.y - Math.sin(G.sled.a) * 9 });
// is the machine held while someone climbs on?
export const boarding = () => { const f = rider(); return !!f && G.sled.on && !f.aboard && !f.seized && !f.fall; };

function deliver(f) {
  const s = G.sled, was = f.aboard;
  if (was) { f.aboard = false; const q = seatAt(); f.x = q.x; f.y = q.y; }
  f.safe = true; f.fall = null; f.home = homeSpot(backCount() - 1); f.fx = f.home.x > f.x ? 1 : -1;
  const h = HELP[f.role.id], n = nameOf(f.role), gone = G.escape.id === 'gone';
  if (h && h.start && !(gone && h.start === shorter)) h.start();
  const said = beat(f), more = said ? '\n\n' + said : '';
  G.pops.push({ x: f.x, y: f.y - 28, t: G.t, text: n.toUpperCase() + ' IS SAFE', gold: true, long: true });
  sfx.join(); buzz('medium'); s.stop = false;
  const out = stillOut(), help = h ? (gone && h.textGone ? h.textGone(n) : h.text(n)) : '';
  if (out.length) {
    const short = tutBack(f.role, n, out.length); if (short) { note(short); hud(); return; }
    const left = `${backCount()} back, ${out.length} still out there: ${listed(out.map(nameOf))}.`;
    note(`${n} is safe at the ${homeWord()}.\n\n${help}${more}\n\n${left}`);
  } else {
    if (help && !G.tut) note(`${n} is safe at the ${homeWord()}.\n\n${help}${more}`);
    const all = tutEveryone();
    if (all) note(all.text, all.opts);
    else if (gone) note('Everyone you came for is back. Call for a pickup with the Radio button: the helicopter lands ' + (wayOut() === 'helicopter' ? 'right here.' : 'close by.'));
    else if (!G.fix.started && !G.tut) toast('Everyone is back');
  }
  hud();
}

// ---------- every frame (from sledStep in ride.js) ----------
// the person with you: in the air, sitting behind you, or climbing on
export function passengerStep(f, dt) {
  const s = G.sled;
  if (f && f.fall) {
    const q = f.fall; q.t += dt; const k = clamp(q.t / SLED.tumble, 0, 1), e = 1 - (1 - k) * (1 - k);
    f.x = q.x0 + (q.x1 - q.x0) * e; f.y = q.y0 + (q.y1 - q.y0) * e; f.moving = false; f.hx = Math.cos(q.a); f.hy = Math.sin(q.a);
    if (!q.landed && q.t > 0.45) { q.landed = true; puff(f.x, f.y, 6, 90, 0.4); crack(f.x, f.y, 3, 70); }
    if (q.t > SLED.tumble + SLED.up) f.fall = null;
  } else if (f && f.aboard) { const q = seatAt(); f.x = q.x; f.y = q.y; f.moving = false; f.hx = Math.cos(s.a); f.hy = Math.sin(s.a); }
  else if (boarding()) {
    s.waitT += dt; const q = seatAt();
    if (dist(f, q) < FERRY.boardR || s.waitT > FERRY.boardMost * (f.role.id === 'injured' ? 2.5 : 1)) { f.aboard = true; s.waitT = 0; sfx.door(); buzz('light'); }
  }
}
export function ferryStep(dt) {
  const s = G.sled, p = G.player, g = G.garage;
  // the garage: come up to its door and it rolls up, with the snowmobile behind it
  if (g.kind !== 'garage') { if (!g.open && !G.drop) coverOff(dt); }
  else if (!g.open && g.t <= 0 && Math.hypot(p.x - g.x, p.y - g.y - 14) < FERRY.doorR && !G.drop) { g.t = 0.001; sfx.door(); G.rings.push({ x: g.x, y: g.y, t: G.t }); }
  if (g.kind === 'garage' && g.t > 0 && !g.open) {
    g.t += dt; g.k = clamp(g.t / FERRY.doorTime, 0, 1); g.tick = (g.tick || 0) - dt;
    if (g.tick <= 0) { g.tick = 0.11; noiseHit(rand(700, 1300), 3, 0.16, 0.08); tone(rand(120, 170), 70, 0.08, 0.08, 'square'); }
    s.y = g.y - 12 + 26 * g.k * g.k;
    if (g.k >= 1) {
      g.open = true; s.locked = false; s.armed = true; s.y = g.y + 14; sfx.thump(); puff(g.x, g.y + 20, 8, 70, 0.4);
      if (tutGarage()) { for (const b of G.beasts) b.rest = Math.max(b.rest || 0, 7); }
    }
  }
  const f = rider();
  passengerStep(f, dt);
  if (f && f.aboard) {
    const q = f.role.id;
    if (q === 'child' && s.v > SLED.top * 0.93 && G.t > (s.cheer || 0)) { s.cheer = G.t + 14; G.pops.push({ x: s.x, y: s.y - 30, t: G.t, text: 'FASTER!', gold: true, long: true }); tone(880, 1320, 0.12, 0.22, 'triangle'); }
    // the panicker keeps still on the machine, but not quiet: with a monster coming for you they scream, and grab hold of you
    if (q === 'panicker') {
      if (G.t > (f.calmT || 0) && G.beasts.some(b => MONSTERS[b.type].isAttacking(b) && dist(b, s) < PANIC_R * 1.4)) {
        f.calmT = G.t + PANIC_EVERY; f.scream = G.t + PANIC_LOUD; s.a += (Math.random() < 0.5 ? -1 : 1) * 0.16; G.shake = Math.max(G.shake, 3);
        G.pops.push({ x: s.x, y: s.y - 30, t: G.t, text: 'AAAH!' }); tone(880, 1500, 0.3, 0.5, 'sawtooth'); tone(1320, 1900, 0.14, 0.45, 'square', 0.05); noiseHit(2600, 2, 0.16, 0.4);
      }
      if (G.t < (f.scream || 0)) { G.loud = 1; G.noiseBoost += PANIC_HEAR; }
    }
  }
  // back at the way out
  const d = dist(p, G.pad);
  if (d < FERRY.homeR && !s.fall) {
    if (!s.home) {
      s.home = true;
      if (G.party.some(q => q.safe && q.role.id === 'medic') && G.hp < HP_MAX && G.mode === 'play') { G.hp = Math.min(HP_MAX, G.hp + FERRY.heal); G.warm = Math.max(G.warm, 80); G.pops.push({ x: p.x, y: p.y - 34, t: G.t, text: 'PATCHED UP', gold: true, long: true }); sfx.pickup(); hud(); }
      if (G.brew && G.warm < 85 && G.mode === 'play') { G.warm = FERRY.brew; G.pops.push({ x: p.x, y: p.y - 50, t: G.t, text: 'HOT TEA', gold: true, long: true }); sfx.pickup(); }
    }
    if (f && !f.seized && !f.fall) { if (s.on && f.aboard && s.v > 45) s.stop = 'home'; else if (dist(f, G.pad) < FERRY.homeR + 40) deliver(f); }
  } else if (d > FERRY.homeR + 140) s.home = false;
}
// Everybody off: an ending is starting (the helicopter, or the radio's)
export function ferryOff() {
  const s = G.sled; if (!s || !(s.ferry || s.raid)) return;
  const f = rider(); if (f) { f.fall = null; if (f.aboard) { f.aboard = false; f.x = s.x - 14; f.y = s.y + 8; } }
  if (s.on) { s.on = false; G.player.x = s.x + 12; G.player.y = s.y + 6; }
  s.fall = null; s.v = s.vx = s.vy = 0; s.armed = false; s.over = true;
}
// where a pickup called on the radio lands: at the way out, clear of a helicopter that is still standing there
export const ferryPick = () => (G.escape.id === 'gone' && wayOut() === 'helicopter' ? { x: G.pad.x, y: G.pad.y } : { x: G.pad.x, y: G.pad.y + 185 });

// ---------- drawing ----------
export function drawFerryFlat() {
  const g = G.garage;
  if (G.road) drawRoad();
  if (g && g.kind === 'garage' && vis(g.x, g.y, 260)) garageShadow(g);
  else if (g) drawCoverFlat();
  if (!ferrying() || G.mode !== 'play') return;
  for (const f of G.party) if (f.fall) { const h = fallHeight(f.fall.kind, f.fall.side, f.fall.t), k = 1 - Math.min(0.5, h / 60); ctx.fillStyle = `rgba(30,44,70,${0.32 * k})`; ctx.beginPath(); ctx.ellipse(f.x, f.y, 13 * k, 7 * k, f.fall.a, 0, 7); ctx.fill(); }
  // bringing someone in: the ring to ride into
  if (rider() && vis(G.pad.x, G.pad.y, 300)) {
    const k = (G.t * 0.6) % 1; ctx.strokeStyle = 'rgba(242,165,22,.85)'; ctx.lineWidth = 4; ctx.setLineDash([16, 12]); ctx.lineDashOffset = -G.t * 16; ctx.beginPath(); ctx.arc(G.pad.x, G.pad.y, FERRY.homeR - 6, 0, 7); ctx.stroke(); ctx.setLineDash([]); ctx.lineDashOffset = 0;
    if (clean()) return;
    ctx.strokeStyle = `rgba(242,165,22,${0.5 * (1 - k)})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(G.pad.x, G.pad.y, FERRY.homeR - 6 + k * 50, 0, 7); ctx.stroke();
  }
}
export function drawFerryUp(put) {
  const g = G.garage, s = G.sled;
  if (G.road) drawPoles(put);
  if (g && g.kind !== 'garage') drawCover(put);
  else if (g && vis(g.x, g.y, 260)) put(g.y - 1, () => {
    drawGarage(true, { x: g.x, y: g.y, k: g.open ? 1 : g.k, jolt: g.t > 0 && !g.open ? 0.5 : 0 });
    if (s && s.locked && g.k > 0.05) {         // seen under the door as it comes up
      ctx.save(); ctx.beginPath(); ctx.rect(g.x - 48, Y(g.y) - 50 * 0.9 * g.k, 96, 50 * 0.9 * g.k + 30); ctx.clip(); drawSledAt(s.x, s.y, s.a); ctx.restore();
    }
  });
  if (ferrying()) for (const f of G.party) if (f.fall) put(f.y + 0.4, () => drawFall(f.x, f.y, f.fall.a, f.fall.kind, f.fall.side, f.fall.t, f.role.id));
}
// the plate at the top: who is back, and how far it is
export function ferryPlate() {
  const n = G.roles.length - G.lost.length, f = rider(), m = Math.round(dist(G.player, G.pad) / 10);
  if (G.fix.started || G.radio) return '';
  return `${backCount()} of ${n} back` + (f && !f.seized ? `  ·  ${nameOf(f.role)} with you` : '') + (G.sled.locked ? '' : `  ·  ${cap(homeWord())} ${m} m`);
}
