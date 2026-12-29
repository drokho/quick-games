// THE RADIO: always there, on every mission (there are no batteries). It is the way out when the
// level's own escape has gone wrong or you've had enough, and the ONLY way out on a later attempt
// at a level you've already got out of (escapes/gone.js).
//   You call for a pickup. An EXTRACTION POINT is chosen PICK_MIN to PICK_MAX away (250 to 350 m on
// the tracker) and marked with a flare and a landing ring; it gets a tracker arrow and the bar at
// the top counts RADIO_TIME (60) seconds down from the moment of the call. All that time every
// monster on the map can hear the radio and comes straight for you, however quietly you move,
// indoors as well (they can't get into a building, so they circle it). The pickup happens when
// the count has reached zero AND you are inside the ring: early, and you hold out there; late,
// and the helicopter hovers over the point until you get to it (it waits for ever). Whoever is
// with you climbs the ladder: the mission ends 'escaped' with method 'radio'.
import { clean } from '../core/look.js';
import { allFound } from '../party/train.js';
import { track } from '../core/analytics.js';
import { buzz } from '../run.js';
import { AC, sfx, startEngine, tone } from '../core/audio.js';
import { hud } from '../core/hud.js';
import { inp } from '../core/input.js';
import { ask, toast } from '../core/messages.js';
import { F, G } from '../core/state.js';
import { tutHides, tutWord } from '../core/tutorial.js';
import { $, clamp, clock, dist, rand } from '../core/util.js';
import { Y, ctx, vis } from '../core/view.js';
import { drawHeli } from './helicopter.js';
import { finish } from '../level.js';
import { dropping } from '../party/player.js';
import { MONSTERS } from '../registry.js';
import { HUT_D, HUT_W } from '../world/buildings.js';
import { MAP_H, MAP_W } from '../world/map.js';
import { bareIce, thinAt } from '../world/terrain/lake.js';
import { ferryOff, ferryPick, ferrying, homeWord } from '../sled/ferry.js';
import { raidPick } from '../raid/descent.js';
import { WAIT, vigilStart, vigilStep } from '../raid/vigil.js';

export const RADIO_TIME = 60;        // seconds from the call to the helicopter being over the point (always: any party, indoors or out)
export const PICK_MIN = 2500;        // the extraction point is at least this far from where you call it in (250 m on the tracker)...
export const PICK_MAX = 3500;        // ...and at most this far (350 m)
export const PICK_R = 62;            // the landing ring: stand inside it to be picked up
export const PICK_EDGE = 220;        // the point is never nearer the edge of the map than this
export const RADIO_WIN = 'A rescue helicopter pulled you out.';
export const RADIO_EDGE = 1.15;       // the signal maddens them: this much faster than their usual hunt...
export const RADIO_TURN = 1.6;        // ...and this much sharper on the turn, so walking in circles won't do
export const RADIO_HOVER = 78;       // how high the rescue helicopter hovers over the point
export const radioTime = () => RADIO_TIME;
const callTime = () => G.raid ? WAIT.time : (G.radioFast ? 40 : RADIO_TIME);      // (a pilot who is safe with no helicopter to see to talks one in: sled/ferry.js HELP)

export const radioAllowed = () => !!G.level && !(G.level.loot && G.level.loot.radio === false);
export const canCall = () => G.mode === 'play' && radioAllowed() && !G.radio && !dropping() && G.started && !tutHides('radio');   // (the first play keeps the radio back until it has explained it)

// (called from reset() in level.js)
export function resetRadio() { G.radio = null; G.rend = null; }

// Can the helicopter come to (x, y)? Open ground inside the map: not in or close behind a building,
// not at the level's way out, not on thin ice, not on a cocoon. `ice` false also rules out bare ice.
export function pickOk(x, y, ice) {
  if (x < PICK_EDGE || x > MAP_W - PICK_EDGE || y < PICK_EDGE + 120 || y > MAP_H - PICK_EDGE) return false;
  if (G.huts.some(h => Math.abs(h.x - x) < HUT_W / 2 + PICK_R + 30 && y > h.y - HUT_D / 2 - PICK_R - 70 && y < h.y + HUT_D / 2 + PICK_R + 30)) return false;
  if (G.pad && Math.hypot(G.pad.x - x, G.pad.y - y) < 260) return false;
  if ((G.cocoons || []).some(c => Math.hypot(c.x - x, c.y - y) < 110)) return false;
  if (G.scenery.some(s => Math.abs(s.x - x) < 46 && Math.abs(s.y - y) < 46)) return false;   // not on a tree or a rock (they are solid)
  for (const [dx, dy] of [[0, 0], [45, 0], [-45, 0], [0, 45], [0, -45]]) { if (thinAt(x + dx, y + dy)) return false; if (!ice && bareIce(x + dx, y + dy)) return false; }
  return true;
}
// Where the pickup will be: a random direction, PICK_MIN to PICK_MAX from `from`. On a lake the
// shore or a drift is tried first. If no direction works at full distance it shrinks toward
// PICK_MIN, and only below that if the map has no such place at all.
export function pickPoint(from) {
  for (const ice of [false, true]) for (let i = 0; i < 260; i++) {
    const a = rand(0, 6.283), d = i < 200 ? rand(PICK_MIN, PICK_MAX) : PICK_MIN + rand(0, 60);
    const x = from.x + Math.cos(a) * d, y = from.y + Math.sin(a) * d;
    if (pickOk(x, y, ice)) return { x, y };
  }
  // (a map too small to hold one that far from here: the farthest good spot there is)
  let best = null, bd = -1;
  for (let i = 0; i < 1500; i++) {
    const x = rand(PICK_EDGE, MAP_W - PICK_EDGE), y = rand(PICK_EDGE + 120, MAP_H - PICK_EDGE), d = Math.hypot(x - from.x, y - from.y);
    if (d > bd && d <= PICK_MAX && pickOk(x, y, true)) { bd = d; best = { x, y }; }
  }
  return best || { x: clamp(from.x, PICK_EDGE, MAP_W - PICK_EDGE), y: clamp(from.y, PICK_EDGE + 120, MAP_H - PICK_EDGE) };
}

// the Radio button: asks first, because it can't be called off
export function askRadio() {
  if (!canCall()) return false;
  if (G.raid) { ask(`Call the base for a pickup? The helicopter can be here in ${WAIT.time} seconds. Every leviathan will hear the call.`, 'Call for pickup', 'Not yet', startRadio); return true; }
  if (ferrying()) { ask(tutWord('call', callTime()) || `Radio for pickup? A helicopter will come to the ${homeWord()} in ${callTime()} seconds. Every monster will hear the call and come for you, indoors as well. It takes everyone who is back there, and whoever is with you. Anyone else stays out here for another try.`, 'Call for pickup', 'Not yet', startRadio); return true; }
  ask(`Radio for pickup? A helicopter will come to a spot about 300m away in ${RADIO_TIME} seconds. Every monster will hear the call and come for you, indoors as well. You and whoever is with you have to get there. Anyone who isn't with you stays out here.`,
    'Call for pickup', 'Not yet', startRadio);
  return true;
}
// (the escape: it comes to where you are standing, unless you have ridden a long way from the open ground round the marker)
function callSpot() { const q = raidPick(), p = G.player; return dist(q, p) < (G.raid.ride ? 230 : 120) ? { x: p.x, y: p.y } : q; }
export function startRadio() {
  if (!canCall()) return false;
  const at = G.raid ? callSpot() : ferrying() ? ferryPick() : pickPoint(G.player);       // (the descent's pickup is at the bottom of the run)
  track('radio_called', { level: G.level.id, reason: G.escape && G.escape.id === 'gone' ? 'no_vehicle' : G.fix && G.fix.started ? 'job_started' : allFound() ? 'has_everyone' : 'early', with: G.party.length });
  G.radio = { t: 0, total: callTime(), tick: 0, on: true, x: at.x, y: at.y, far: dist(at, G.player), here: false, v: Math.random() };
  toast(ferrying() ? 'Pickup called. Get back to the ' + homeWord() + '!' : G.raid ? 'Pickup called. The helicopter is on its way' : 'Pickup called. Get to the flare!');
  tone(1200, 0, 0.14, 0.1, 'square'); tone(1600, 0, 0.14, 0.14, 'square', 0.12); buzz('medium');
  if (G.raid) vigilStart();
  hud();
  return true;
}
// its tracker arrow (core/hud.js): a flare-orange arrow with a small helicopter on it
export const radioMarker = () => G.radio && G.mode === 'play' ? { x: G.radio.x, y: G.radio.y, color: '#e0531f', letter: '', id: 'pickup', pickup: true } : null;

// (called every frame from update() in level.js, before the monsters move)
export function updateRadio(dt) {
  if (!inited) init();
  const r = G.radio, playing = F.playing, p = G.player;
  const off = !canCall(), rb = $('radio');
  if (rb.hidden !== off) rb.hidden = off;       // (written only when it changes: this runs every frame)
  $('radiobar').classList.toggle('on', !!r && G.mode === 'play');
  if (!r || !playing) return;
  // the count runs from the call, wherever you are; so does the signal
  if (G.raid) { if (r.total > WAIT.time) { r.t = Math.max(0, WAIT.time - (r.total - r.t)); r.total = WAIT.time; } vigilStep(dt); }      // (saved by an older build, half way through its minute: what is left of it, ten seconds at the most)
  r.t += dt; r.tick -= dt;
  if (r.tick <= 0) { r.tick = 1; G.rings.push({ x: p.x, y: p.y, t: G.t }); tone(1500, 0, 0.05, 0.05, 'square'); }
  const due = r.t >= r.total;
  if (G.raid && !r.heli && r.t >= r.total - WAIT.come) { r.heli = { t: 0, rot: 0, come: WAIT.come }; startEngine(); }      // (seen coming in, so it is over you on the second)
  if (due && !r.heli) {
    // time's up and you aren't in the ring: it comes in and hovers over the point, waiting for you
    r.heli = { t: 0, rot: 0 }; startEngine();
    if (dist(p, r) >= PICK_R) toast("The helicopter is here. Get to the flare!");
  }
  if (r.heli) { r.heli.t += dt; r.heli.rot += dt * 47; }
  r.here = dist(p, r) < PICK_R && !G.inside;
  // the signal: every monster knows where you are (unless you've just been grabbed)
  if (!G.raid) for (const b of G.beasts) {
    if (G.safe <= 0 && !b.fed) { b.prey = p; b.preyBy = 'radio'; b.preyEdge = RADIO_EDGE; b.preyTurn = RADIO_TURN; }
    else if (b.preyBy === 'radio') { b.prey = null; b.preyBy = null; b.preyEdge = b.preyTurn = 1; }
  }
  const m = Math.round(dist(p, r) / 10);
  const txt = due ? (r.here ? 'Pickup!' : `Helicopter waiting · ${m}m`) : `Pickup in ${clock(Math.max(0, r.total - r.t) + 0.99)}` + (r.here ? (G.raid ? ' · stay here' : ' · hold out here') : ` · ${m}m`);
  const wide = Math.round(clamp(r.t / r.total * 100, 0, 100) * 2) / 2 + '%';
  $('radiobar').classList.toggle('stopped', false);
  $('radiobar').classList.toggle('late', due);
  if ($('radioTxt').textContent !== txt) $('radioTxt').textContent = txt;
  if ($('radioFill').style.width !== wide) $('radioFill').style.width = wide;
  if (due && r.here) startRadioEnding();
}

// The helicopter comes in over the point and drops a ladder; everyone climbs it, it lifts away, and a
// monster comes up under it and just misses. Nothing can hurt you now.
export function startRadioEnding() {
  const r = G.radio;
  ferryOff();
  G.mode = 'ending'; G.method = 'radio'; G.lure = null; G.shot = null; G.slow = 0; G.seize = null; inp.active = false; inp.keys.clear();
  // (it is already hovering over the point if you were late: then the ladder is down at once)
  const waiting = !!(r && r.heli && r.heli.t > 1.5);
  G.rend = { t: waiting ? 1.5 : 0, x: r.x, y: r.y - 6, z: waiting ? RADIO_HOVER : 330, dx: 0, spin: 1, rot: 0, bit: false, snap: false };
  G.end = null;
  for (const f of G.party) { f.seized = false; f.decoy = null; }
  for (const b of G.beasts) { b.prey = null; b.preyBy = null; b.preyEdge = b.preyTurn = 1; b.fed = false; if (!G.raid) MONSTERS[b.type].standDown(b); }
  startEngine();
  toast('Grab the ladder!'); sfx.join(); hud();
}
export function updateRadioEnding(dt) {
  const e = G.rend, p = G.player;
  e.t += dt; e.rot += dt * 47;
  if (G.raid) vigilStep(dt);
  const foot = { x: e.x, y: e.y };
  if (e.t < 1.5) e.z = 330 - (330 - RADIO_HOVER) * (1 - Math.pow(1 - e.t / 1.5, 2));
  // everyone runs to the foot of the ladder and goes up it, one after another
  [p, ...G.party].forEach((f, i) => {
    if (f.gone || e.t < 1.2 + i * 0.3) { f.moving = false; return; }
    const dx = foot.x - f.x, dy = foot.y - f.y, d = Math.hypot(dx, dy), step = 160 * dt;
    if (d <= step + 4) { f.gone = true; f.moving = false; if (AC) sfx.door(); return; }
    f.x += dx / d * step; f.y += dy / d * step; f.fx = Math.sign(dx) || 1; f.moving = true;
  });
  if (p.moving) p.walk += dt * 14;
  const u = Math.max(0, e.t - 3.6);
  e.z = e.t < 1.5 ? e.z : RADIO_HOVER + 70 * u * u; e.dx = 30 * u * u;
  if (e.t > 3.9 && !e.bit && G.beasts.length && !G.raid) {      // (the escape: they only go on circling, raid/vigil.js)
    e.bit = true;
    const b = [...G.beasts].sort((a, c) => dist(a, foot) - dist(c, foot))[0];
    MONSTERS[b.type].snapAt(b, foot.x - 100, foot.y + 56, foot.x, foot.y - 10);
  }
  if (e.t > 4.4 && !e.snap && !G.raid) {
    e.snap = true; sfx.snap(); G.shake = 9; buzz('heavy');
    G.pops.push({ x: foot.x + e.dx, y: foot.y - 60, t: G.t, text: 'MISSED!', long: true });
  }
  if (e.t > 6.6) finish(true);
}

// drawing: the signal ring round you, the landing ring and flare at the point, the helicopter waiting, then the pickup
export function drawRadioFlat() {
  const r = G.radio, e = G.rend, p = G.player;
  if (r && G.mode === 'play' && !clean()) {
    const k = (G.t * 0.9) % 1;
    ctx.strokeStyle = `rgba(200,40,34,${0.5 * (1 - k)})`; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(p.x, p.y, 20 + k * 70, 0, 7); ctx.stroke();
  }
  if (r && (G.mode === 'play' || e) && vis(r.x, r.y, 260)) {
    // the landing ring: scorched snow, a dashed orange circle that turns green while you stand in it, and an H
    ctx.fillStyle = 'rgba(255,170,90,.16)'; ctx.beginPath(); ctx.arc(r.x, r.y, PICK_R + 8, 0, 7); ctx.fill();
    ctx.strokeStyle = r.here ? '#1f9d55' : `rgba(224,83,31,${0.75 + 0.25 * Math.sin(G.t * 6)})`; ctx.lineWidth = 5; ctx.setLineDash([16, 10]); ctx.lineDashOffset = -G.t * 18;
    ctx.beginPath(); ctx.arc(r.x, r.y, PICK_R, 0, 7); ctx.stroke(); ctx.setLineDash([]); ctx.lineDashOffset = 0;
    const k2 = (G.t * 0.7) % 1;
    if (!clean()) { ctx.strokeStyle = `rgba(224,83,31,${0.55 * (1 - k2)})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(r.x, r.y, PICK_R + k2 * 60, 0, 7); ctx.stroke(); }
    ctx.strokeStyle = 'rgba(224,83,31,.55)'; ctx.lineWidth = 6; ctx.lineCap = 'butt';
    ctx.beginPath(); ctx.moveTo(r.x - 13, r.y - 20); ctx.lineTo(r.x - 13, r.y + 20); ctx.moveTo(r.x + 13, r.y - 20); ctx.lineTo(r.x + 13, r.y + 20); ctx.moveTo(r.x - 13, r.y); ctx.lineTo(r.x + 13, r.y); ctx.stroke();
    if (r.heli && !e && r.heli.t >= (r.heli.come || 0) * 0.9) { ctx.fillStyle = 'rgba(30,40,58,.26)'; ctx.beginPath(); ctx.ellipse(r.x + 8 + RADIO_HOVER * 0.25, r.y + RADIO_HOVER * 0.3, 40, 16, 0, 0, 7); ctx.fill(); }
  }
  if (e) {
    ctx.fillStyle = `rgba(30,40,58,${0.3 * Math.max(0, 1 - e.z / 380)})`;
    ctx.beginPath(); ctx.ellipse(e.x + 8 + e.dx + e.z * 0.25, e.y + e.z * 0.3, 44 * (1 - Math.min(0.5, e.z / 500)), 16, 0, 0, 7); ctx.fill();
  }
}
// the flare at the point: a red stick burning on the snow, its glow, and smoke that climbs high enough to see from far off
function drawFlare(r) {
  const x = r.x + PICK_R * 0.55, gy = Y(r.y - PICK_R * 0.5);
  for (let i = 0; i < 9; i++) {
    const k = ((G.t * 0.28 + i / 9 + r.v) % 1), up = k * 150, sway = Math.sin(k * 5 + r.v * 6 + i) * (6 + k * 22);
    ctx.fillStyle = `rgba(${226 - k * 60},${96 + k * 70},${60 + k * 110},${0.5 * (1 - k)})`;
    ctx.beginPath(); ctx.arc(x + sway, gy - 8 - up, 5 + k * 17, 0, 7); ctx.fill();
  }
  const fl = 0.75 + 0.25 * Math.sin(G.t * 31) * Math.sin(G.t * 17);
  ctx.fillStyle = `rgba(255,120,60,${0.28 * fl})`; ctx.beginPath(); ctx.arc(x, gy - 7, 20 * fl, 0, 7); ctx.fill();
  ctx.strokeStyle = '#8f1d17'; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x - 5, gy); ctx.lineTo(x, gy - 7); ctx.stroke();
  ctx.fillStyle = '#fff1c2'; ctx.beginPath(); ctx.arc(x, gy - 8, 3.4 * fl, 0, 7); ctx.fill();
  ctx.fillStyle = `rgba(255,90,50,${0.8 * fl})`; ctx.beginPath(); ctx.arc(x, gy - 8, 6 * fl, 0, 7); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, gy - 8, 2 * fl, 0, 7); ctx.fill();
}
function drawLadder(x, top, bottom) {
  ctx.strokeStyle = '#2b3442'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(x - 5, top); ctx.lineTo(x - 5, bottom); ctx.moveTo(x + 5, top); ctx.lineTo(x + 5, bottom);
  for (let y = top + 6; y < bottom; y += 8) { ctx.moveTo(x - 5, y); ctx.lineTo(x + 5, y); }
  ctx.stroke();
}
export function drawRadioUp(put) {
  const e = G.rend, r = G.radio;
  if (r && (G.mode === 'play' || e) && vis(r.x, r.y, 300)) {
    put(r.y - PICK_R * 0.5, () => drawFlare(r));
    // late: it hovers over the point with the ladder down, rotor going, until you get there
    if (r.heli && !e) put(r.y + 20 + RADIO_HOVER * 4, () => {
      const k = r.heli.come ? clamp(r.heli.t / r.heli.come, 0, 1) : 1, far = (1 - k) * (1 - k), bob = Math.sin(G.t * 2.2) * 3, h = { t: 9, z: RADIO_HOVER + bob + far * 420, dx: far * 520, spin: 1, rot: r.heli.rot };
      if (k > 0.96) drawLadder(r.x, Y(r.y - 6) - h.z, Math.min(Y(r.y - 6), Y(r.y - 6) - h.z + RADIO_HOVER + 6));
      drawHeli({ x: r.x, y: r.y + 12 }, h);
    });
  }
  if (!e) return;
  put(e.y + 20 + e.z * 4, () => {
    const x = e.x + e.dx, top = Y(e.y) - e.z, bottom = Math.min(Y(e.y), top + RADIO_HOVER + 6);
    drawLadder(x, top, bottom);
    drawHeli({ x: e.x, y: e.y + 18 }, e);
  });
}

let inited = false;
function init() {
  inited = true;
  $('radio').addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); askRadio(); });
}
