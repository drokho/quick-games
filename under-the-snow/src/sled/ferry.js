// FERRYING: a mountain level played on the snowmobile (a level with `ferry: true`; level 1 today, see levels/index.js).
// You land a short walk from the drilling team's garage, take the snowmobile out of it, and bring people back ONE AT A
// TIME to the way out, which stands in the middle of the map. The riding, the crashes and the chase are the supply run's
// (sled/ride.js); this file is what is different. State: G.sled (with `ferry: true`), G.garage, and on each person in
// G.party (everyone found and not taken):
//   aboard  sitting behind you           fall   thrown off, tumbling           safe  back at the way out, waiting at `home`
//   none of them: walking behind you, as on foot. Only ONE person is ever with you (`rider()`).
// Anyone else you find while somebody is with you stays where they are until you come back.
// What a person does for you starts when they are SAFE (they are not beside you any more): see HELP.
import { sfx, noiseHit, tone } from '../core/audio.js';
import { crack, puff } from '../core/fx.js';
import { hud } from '../core/hud.js';
import { note, toast } from '../core/messages.js';
import { F, G } from '../core/state.js';
import { tutBack, tutEveryone, tutGarage } from '../core/tutorial.js';
import { clamp, dist, rand } from '../core/util.js';
import { Y, ctx, vis } from '../core/view.js';
import { buzz } from '../run.js';
import { drawGarage, garageShadow } from '../escapes/garage.js';
import { lost, seize, SEIZE_GAP } from '../party/losses.js';
import { prewarm } from '../party/figure.js';
import { HP_MAX } from '../party/player.js';
import { HUT_D, HUT_W } from '../world/buildings.js';
import { placeCocoons } from '../world/cocoons.js';
import { MAP_H, MAP_W } from '../world/map.js';
import { terrainLayout } from '../world/terrain/index.js';
import { drawFall, drawSledAt, fallHeight, prewarmSled } from './art.js';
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
  gw: 190, gd: 46       // the garage's footprint
};
export const ferrying = () => !!G.sled && !!G.sled.ferry;
// the one person who is with you: walking, riding or in the air (not one a leviathan has hold of)
export const rider = () => (ferrying() ? G.party.find(f => !f.safe && !f.atJob) || null : null);
export const aboard = () => { const f = rider(); return f && f.aboard ? f : null; };
export const backCount = () => G.party.filter(f => f.safe).length;
const nameOf = role => { const q = ((G.level && G.level.people) || []).find(x => x.type === role.id); return (q && q.name) || role.name; };
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
export const homeWord = () => (G.escape && G.escape.id === 'gone' ? 'helipad' : 'helicopter');
const stillOut = () => G.roles.filter(r => !lost(r.id) && !G.party.some(f => f.safe && f.role.id === r.id));
const listed = a => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);

// what each kind of person does from the moment they are back: words, and what happens then
export const HELP = {
  sci: { text: n => `${n} reads the instruments from here: you now see how close you can get to a leviathan before it hears you.` },
  mech: { text: n => `${n} has gone over the snowmobile. It is a little faster now.`, start() { G.sled.tune = FERRY.tuned; } },
  pilot: { text: n => `${n} is getting the helicopter ready. Fixing it will take a quarter less time.`, textGone: n => `${n} is watching the sky for you.`, start() { if (!G.fix.started) G.fix.total = Math.round(G.fix.total * FERRY.fixCut); } },
  medic: { text: n => `${n} will patch you up every time you come back here.` }
};

// ---------- the map: the way out in the middle, the garage and your landing below it, people all round ----------
export function makeFerryMap() {
  const pad = { x: MAP_W / 2 + rand(-350, 350), y: MAP_H * 0.45 + rand(-150, 150) };
  const side = Math.random() < 0.5 ? -1 : 1;
  const gar = { x: clamp(pad.x + side * rand(250, 900), 700, MAP_W - 700), y: pad.y + rand(1350, 1600) };
  const start = { x: gar.x + side * rand(90, 190), y: gar.y + rand(400, 460) };
  G.escape.place(start); G.pad = { ...pad };
  G.garage = { x: gar.x, y: gar.y, k: 0, t: 0, open: false };
  G.huts = []; G.bumps = []; G.scenery = []; G.cocoons = [];
  const away = (x, y, d) => G.huts.every(h => Math.hypot(h.x - x, h.y - y) >= d);
  const clear = (x, y) => x > 380 && x < MAP_W - 380 && y > 480 && y < MAP_H - 480 && Math.hypot(x - pad.x, y - pad.y) > 620 && Math.hypot(x - gar.x, y - gar.y) > 420 && Math.hypot(x - start.x, y - start.y) > 420;
  // the people: spread round the way out, the first of them not far from the garage
  const waiting = [...G.roles].filter(r => !((G.attempt && G.attempt.cocoons) || []).includes(r.id)).sort(() => Math.random() - 0.5);
  waiting.forEach((role, i) => {
    let best = null, bs = -1e9;
    for (let k = 0; k < 500; k++) {
      const a = rand(0, 6.283), r = rand(i ? 1750 : 1350, i ? 2800 : 2100), x = pad.x + Math.cos(a) * r, y = pad.y + Math.sin(a) * r;
      if (!clear(x, y) || !away(x, y, 1300)) continue;
      const g = Math.hypot(x - gar.x, y - gar.y), s = i ? G.huts.reduce((m, h) => Math.min(m, Math.hypot(h.x - x, h.y - y)), 2600) + rand(0, 500) : -Math.abs(g - 1200);
      if (s > bs) { bs = s; best = { x, y }; }
    }
    if (!best) best = { x: clamp(pad.x + (i % 2 ? 1500 : -1500), 400, MAP_W - 400), y: clamp(pad.y - 1300 + i * 500, 500, MAP_H - 500) };
    G.huts.push({ ...best, kind: 'lab', role, found: false, see: 0 });
  });
  // supply buildings, within reach of the middle
  const KINDS = ['cabin', 'shed', 'radio'];
  for (let i = 0; i < G.level.loot.supplyHuts; i++) for (let k = 0; k < 400; k++) {
    const a = rand(0, 6.283), r = rand(750, 2950), x = pad.x + Math.cos(a) * r, y = pad.y + Math.sin(a) * r;
    if (!clear(x, y) || !away(x, y, k < 300 ? 620 : 420)) continue;
    G.huts.push({ x, y, kind: KINDS[i % 3], chest: true, open: false, see: 0 }); break;
  }
  // bumps: by the buildings, where you are on foot anyway
  for (let i = 0; i < 3000 && G.bumps.length < G.level.loot.bumps; i++) {
    const h = G.huts[i % G.huts.length], a = rand(0, 6.283), r = rand(105, 230), x = h.x + Math.cos(a) * r, y = h.y + Math.sin(a) * r;
    if (Math.abs(x - h.x) < 70 && y > h.y) continue;
    if (!away(x, y, 95) || !clear(x, y) || G.bumps.some(b => Math.hypot(b.x - x, b.y - y) < 170)) continue;
    G.bumps.push({ x, y, v: Math.random() });
  }
  strew((x, y) => {
    if (Math.hypot(x - pad.x, y - pad.y) < 340 || Math.hypot(x - start.x, y - start.y) < 90) return false;
    if (Math.abs(x - gar.x) < 230 && y > gar.y - 170 && y < gar.y + 330) return false;                                     // the garage and the snow in front of it
    if (G.bumps.some(b => Math.hypot(b.x - x, b.y - y) < 40)) return false;
    return !G.huts.some(h => Math.hypot(h.x - x, h.y - y) < 150 || (Math.abs(x - h.x) < 110 && y > h.y && y < h.y + 300));
  }, { bottom: MAP_H - 20, n: 720, groves: 40, groveTo: MAP_H - 300 });
  terrainLayout(start);
  placeCocoons(start);
  return start;
}
// (from sledSetup in ride.js) the machine is in the garage, its door shut
export function ferrySetup(s) {
  const g = G.garage;
  Object.assign(s, { ferry: true, on: false, locked: true, armed: true, x: g.x, y: g.y - 12, a: Math.PI / 2, tune: 1, rides: 0, from: 1e9, home: false, waitT: 0 });
  prewarmSled();
}
// The garage's walls, for you and the machine (r: half the width of what is moving).
export function inGarage(x, y, r) { const g = G.garage; return !!g && Math.abs(x - g.x) < FERRY.gw / 2 + r && y > g.y - FERRY.gd - r && y < g.y - 1 + r * 0.6; }
export const garageStops = (ox, oy, nx, ny) => inGarage(nx, ny, 3) && !inGarage(ox, oy, 3);
export const garageSolid = () => ({ x: G.garage.x, y: G.garage.y - FERRY.gd / 2, hw: FERRY.gw / 2, hd: FERRY.gd / 2 - 1, top: 74 });

// ---------- finding people ----------
// Someone in a building or a cocoon, with somebody already with you: they wait. True = they do not join now.
export function mustWait(place, role) {
  const f = rider(); if (!ferrying() || !f) return false;
  if (place.toldBy !== f.role.id) {
    place.toldBy = f.role.id; place.met = true;
    const a = nameOf(role), b = nameOf(f.role);
    note(`The snowmobile takes one passenger. ${a} is safe to wait here.\n\nTake ${b} back to the ${homeWord()} first, then come back for ${a}.`);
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
  const f = aboard(); if (!f || G.seize || G.time - G.seizeAt <= SEIZE_GAP) return false;
  throwRider('monster'); f.fall = null; f.aboard = false; f.x = b.x; f.y = b.y;
  seize(b, f);
  if (G.seize) G.seize.t = -FERRY.hold;                   // (you have to get up first)
  return true;
}
const homeSpot = n => { const a = [2.45, 0.7, 2.0, 1.15, 2.9, 0.25][n % 6]; return { x: G.pad.x + Math.cos(a) * 84, y: G.pad.y + Math.sin(a) * 78 }; };
export const seatAt = () => ({ x: G.sled.x - Math.cos(G.sled.a) * 9, y: G.sled.y - Math.sin(G.sled.a) * 9 });
// is the machine held while someone climbs on?
export const boarding = () => { const f = rider(); return !!f && G.sled.on && !f.aboard && !f.seized && !f.fall; };

function deliver(f) {
  const s = G.sled, was = f.aboard;
  if (was) { f.aboard = false; const q = seatAt(); f.x = q.x; f.y = q.y; }
  f.safe = true; f.fall = null; f.home = homeSpot(backCount() - 1); f.fx = f.home.x > f.x ? 1 : -1;
  const h = HELP[f.role.id], n = nameOf(f.role), gone = G.escape.id === 'gone';
  if (h && h.start) h.start();
  G.pops.push({ x: f.x, y: f.y - 28, t: G.t, text: n.toUpperCase() + ' IS SAFE', gold: true, long: true });
  sfx.join(); buzz('medium'); s.stop = false;
  const out = stillOut(), help = h ? (gone && h.textGone ? h.textGone(n) : h.text(n)) : '';
  if (out.length) {
    const left = `${backCount()} back, ${out.length} still out there: ${listed(out.map(nameOf))}.`, first = tutBack(n, homeWord());
    note(`${n} is safe at the ${homeWord()}.${first ? ' ' + first : ''}\n\n${help}\n\n${left}`);
  } else {
    if (help && !G.tut) note(`${n} is safe at the ${homeWord()}.\n\n${help}`);
    const all = tutEveryone();
    if (all) note(all.text, all.opts);
    else if (gone) note('Everyone you came for is back. Call for a pickup with the Radio button: the helicopter lands right here.');
    else if (!G.fix.started) toast('Everyone is back');
  }
  hud();
}

// ---------- every frame (from sledStep in ride.js) ----------
export function ferryStep(dt) {
  const s = G.sled, p = G.player, g = G.garage;
  // the garage: come up to its door and it rolls up, with the snowmobile behind it
  if (!g.open && g.t <= 0 && Math.hypot(p.x - g.x, p.y - g.y - 14) < FERRY.doorR && !G.drop) { g.t = 0.001; sfx.door(); G.rings.push({ x: g.x, y: g.y, t: G.t }); }
  if (g.t > 0 && !g.open) {
    g.t += dt; g.k = clamp(g.t / FERRY.doorTime, 0, 1); g.tick = (g.tick || 0) - dt;
    if (g.tick <= 0) { g.tick = 0.11; noiseHit(rand(700, 1300), 3, 0.16, 0.08); tone(rand(120, 170), 70, 0.08, 0.08, 'square'); }
    s.y = g.y - 12 + 26 * g.k * g.k;
    if (g.k >= 1) {
      g.open = true; s.locked = false; s.armed = true; s.y = g.y + 14; sfx.thump(); puff(g.x, g.y + 20, 8, 70, 0.4);
      const c = tutGarage(); if (c) { note(c.text, c.opts); for (const b of G.beasts) b.rest = Math.max(b.rest || 0, 7); }
      else if (!s.told.ride) { s.told.ride = 1; toast('Walk up to the snowmobile to get on'); }
    }
  }
  const f = rider();
  if (f && f.fall) {
    const q = f.fall; q.t += dt; const k = clamp(q.t / SLED.tumble, 0, 1), e = 1 - (1 - k) * (1 - k);
    f.x = q.x0 + (q.x1 - q.x0) * e; f.y = q.y0 + (q.y1 - q.y0) * e; f.moving = false; f.hx = Math.cos(q.a); f.hy = Math.sin(q.a);
    if (!q.landed && q.t > 0.45) { q.landed = true; puff(f.x, f.y, 6, 90, 0.4); crack(f.x, f.y, 3, 70); }
    if (q.t > SLED.tumble + SLED.up) f.fall = null;
  } else if (f && f.aboard) { const q = seatAt(); f.x = q.x; f.y = q.y; f.moving = false; f.hx = Math.cos(s.a); f.hy = Math.sin(s.a); }
  else if (boarding()) {
    s.waitT += dt; const q = seatAt();
    if (dist(f, q) < FERRY.boardR || s.waitT > FERRY.boardMost) { f.aboard = true; s.waitT = 0; sfx.door(); buzz('light'); }
  }
  // back at the way out
  const d = dist(p, G.pad);
  if (d < FERRY.homeR && !s.fall) {
    if (!s.home) {
      s.home = true;
      if (G.party.some(q => q.safe && q.role.id === 'medic') && G.hp < HP_MAX && G.mode === 'play') { G.hp = Math.min(HP_MAX, G.hp + FERRY.heal); G.warm = Math.max(G.warm, 80); G.pops.push({ x: p.x, y: p.y - 34, t: G.t, text: 'PATCHED UP', gold: true, long: true }); sfx.pickup(); hud(); }
    }
    if (f && !f.seized && !f.fall) { if (s.on && f.aboard && s.v > 45) s.stop = 'home'; else if (dist(f, G.pad) < FERRY.homeR + 40) deliver(f); }
  } else if (d > FERRY.homeR + 140) s.home = false;
}
// Everybody off: an ending is starting (the helicopter, or the radio's)
export function ferryOff() {
  const s = G.sled; if (!s || !s.ferry) return;
  const f = rider(); if (f) { f.fall = null; if (f.aboard) { f.aboard = false; f.x = s.x - 14; f.y = s.y + 8; } }
  if (s.on) { s.on = false; G.player.x = s.x + 12; G.player.y = s.y + 6; }
  s.fall = null; s.v = s.vx = s.vy = 0; s.armed = false; s.over = true;
}
// where a pickup called on the radio lands: at the way out, clear of a helicopter that is still standing there
export const ferryPick = () => (G.escape.id === 'gone' ? { x: G.pad.x, y: G.pad.y } : { x: G.pad.x, y: G.pad.y + 185 });

// ---------- drawing ----------
export function drawFerryFlat() {
  const g = G.garage;
  if (g && vis(g.x, g.y, 260)) garageShadow(g);
  if (!ferrying() || G.mode !== 'play') return;
  for (const f of G.party) if (f.fall) { const h = fallHeight(f.fall.kind, f.fall.side, f.fall.t), k = 1 - Math.min(0.5, h / 60); ctx.fillStyle = `rgba(30,44,70,${0.32 * k})`; ctx.beginPath(); ctx.ellipse(f.x, f.y, 13 * k, 7 * k, f.fall.a, 0, 7); ctx.fill(); }
  // bringing someone in: the ring to ride into
  if (rider() && vis(G.pad.x, G.pad.y, 300)) {
    const k = (G.t * 0.6) % 1; ctx.strokeStyle = 'rgba(242,165,22,.85)'; ctx.lineWidth = 4; ctx.setLineDash([16, 12]); ctx.lineDashOffset = -G.t * 16; ctx.beginPath(); ctx.arc(G.pad.x, G.pad.y, FERRY.homeR - 6, 0, 7); ctx.stroke(); ctx.setLineDash([]); ctx.lineDashOffset = 0;
    ctx.strokeStyle = `rgba(242,165,22,${0.5 * (1 - k)})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(G.pad.x, G.pad.y, FERRY.homeR - 6 + k * 50, 0, 7); ctx.stroke();
  }
}
export function drawFerryUp(put) {
  const g = G.garage, s = G.sled;
  if (g && vis(g.x, g.y, 260)) put(g.y - 1, () => {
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
