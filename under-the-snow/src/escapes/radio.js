// THE RADIO: the way out when the level's own escape has gone wrong (or you've had enough). You
// call for a pickup; a rescue helicopter takes RADIO_TIME seconds to arrive, and for all that
// time every monster on the map can hear the radio and comes straight for you, however quietly
// you move. It doesn't work indoors (the count stops, and so does the signal). Hold out and
// whoever is alive and with you climbs the ladder: the mission ends 'escaped' with method 'radio'.
// A level can switch it off with `loot: { radio: false }`.
import { buzz } from '../run.js';
import { AC, sfx, startEngine, tone } from '../core/audio.js';
import { hud } from '../core/hud.js';
import { inp } from '../core/input.js';
import { ask, toast } from '../core/messages.js';
import { F, G } from '../core/state.js';
import { $, clamp, clock, dist } from '../core/util.js';
import { Y, ctx } from '../core/view.js';
import { drawHeli } from './helicopter.js';
import { finish } from '../level.js';
import { dropping } from '../party/player.js';
import { MONSTERS } from '../registry.js';

export const RADIO_TIME = 60;        // seconds the pickup takes to arrive (only counted while you're outdoors)
export const RADIO_WIN = 'A rescue helicopter pulled you out.';
export const RADIO_EDGE = 1.15;       // the signal maddens them: this much faster than their usual hunt...
export const RADIO_TURN = 1.6;        // ...and this much sharper on the turn, so walking in circles won't do
export const RADIO_HOVER = 78;       // how high the rescue helicopter hovers over you

export const radioAllowed = () => !!G.level && !(G.level.loot && G.level.loot.radio === false);
export const canCall = () => G.mode === 'play' && radioAllowed() && !G.radio && !dropping() && G.started;

// (called from reset() in level.js)
export function resetRadio() { G.radio = null; G.rend = null; }

// the Radio button: asks first, because it can't be called off
export function askRadio() {
  if (!canCall()) return false;
  ask(`Call for a pickup on the radio? A helicopter will come for you and whoever is with you in ${RADIO_TIME} seconds. Every monster will hear the radio and come for you, and it doesn't work indoors. Anyone you haven't found is left behind.`,
    'Call it in', 'Not yet', startRadio);
  return true;
}
export function startRadio() {
  if (!canCall()) return false;
  G.radio = { t: 0, total: RADIO_TIME, tick: 0, on: false };
  toast('Pickup on its way. Hold out!');
  tone(1200, 0, 0.14, 0.1, 'square'); tone(1600, 0, 0.14, 0.14, 'square', 0.12); buzz('medium');
  hud();
  return true;
}

// (called every frame from update() in level.js, before the monsters move)
export function updateRadio(dt) {
  if (!inited) init();
  const r = G.radio, playing = F.playing, p = G.player;
  const off = !canCall(), rb = $('radio');
  if (rb.hidden !== off) rb.hidden = off;       // (written only when it changes: this runs every frame)
  $('radiobar').classList.toggle('on', !!r && G.mode === 'play');
  if (!r || !playing) return;
  r.on = !G.inside;
  if (r.on) {
    r.t += dt; r.tick -= dt;
    if (r.tick <= 0) { r.tick = 1; G.rings.push({ x: p.x, y: p.y, t: G.t }); tone(1500, 0, 0.05, 0.05, 'square'); }
  }
  // the signal: every monster knows where you are (unless you've just been grabbed, or you're indoors)
  for (const b of G.beasts) {
    if (r.on && G.safe <= 0 && !b.fed) { b.prey = p; b.preyBy = 'radio'; b.preyEdge = RADIO_EDGE; b.preyTurn = RADIO_TURN; }
    else if (b.preyBy === 'radio') { b.prey = null; b.preyBy = null; b.preyEdge = b.preyTurn = 1; if (!r.on) MONSTERS[b.type].standDown(b); }
  }
  $('radiobar').classList.toggle('stopped', !r.on);
  const txt = r.on ? 'Pickup in ' + clock(Math.max(0, r.total - r.t) + 0.99) : 'No signal indoors', wide = Math.round(clamp(r.t / r.total * 100, 0, 100) * 2) / 2 + '%';
  if ($('radioTxt').textContent !== txt) $('radioTxt').textContent = txt;
  if ($('radioFill').style.width !== wide) $('radioFill').style.width = wide;
  if (r.t >= r.total) startRadioEnding();
}

// The helicopter comes in over you and drops a ladder; everyone climbs it, it lifts away, and a
// monster comes up under it and just misses. Nothing can hurt you now.
export function startRadioEnding() {
  const p = G.player;
  G.mode = 'ending'; G.method = 'radio'; G.lure = null; G.shot = null; G.slow = 0; G.seize = null; inp.active = false; inp.keys.clear();
  G.rend = { t: 0, x: p.x, y: p.y - 6, z: 330, dx: 0, spin: 1, rot: 0, bit: false, snap: false };
  G.end = null;
  for (const f of G.party) { f.seized = false; f.decoy = null; }
  for (const b of G.beasts) { b.prey = null; b.preyBy = null; b.preyEdge = b.preyTurn = 1; b.fed = false; MONSTERS[b.type].standDown(b); }
  startEngine();
  toast('Grab the ladder!'); sfx.join(); hud();
}
export function updateRadioEnding(dt) {
  const e = G.rend, p = G.player;
  e.t += dt; e.rot += dt * 47;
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
  if (e.t > 3.9 && !e.bit && G.beasts.length) {
    e.bit = true;
    const b = [...G.beasts].sort((a, c) => dist(a, foot) - dist(c, foot))[0];
    MONSTERS[b.type].snapAt(b, foot.x - 100, foot.y + 56, foot.x, foot.y - 10);
  }
  if (e.t > 4.4 && !e.snap) {
    e.snap = true; sfx.snap(); G.shake = 9; buzz('heavy');
    G.pops.push({ x: foot.x + e.dx, y: foot.y - 60, t: G.t, text: 'MISSED!', long: true });
  }
  if (e.t > 6.6) finish(true);
}

// drawing: the signal ring while you wait, then the rescue helicopter and its ladder
export function drawRadioFlat() {
  const r = G.radio, e = G.rend, p = G.player;
  if (r && r.on && G.mode === 'play') {
    const k = (G.t * 0.9) % 1;
    ctx.strokeStyle = `rgba(200,40,34,${0.5 * (1 - k)})`; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(p.x, p.y, 20 + k * 70, 0, 7); ctx.stroke();
  }
  if (e) {
    ctx.fillStyle = `rgba(30,40,58,${0.3 * Math.max(0, 1 - e.z / 380)})`;
    ctx.beginPath(); ctx.ellipse(e.x + 8 + e.dx + e.z * 0.25, e.y + e.z * 0.3, 44 * (1 - Math.min(0.5, e.z / 500)), 16, 0, 0, 7); ctx.fill();
  }
}
export function drawRadioUp(put) {
  const e = G.rend;
  if (!e) return;
  put(e.y + 20 + e.z * 4, () => {
    const x = e.x + e.dx, top = Y(e.y) - e.z, bottom = Math.min(Y(e.y), top + RADIO_HOVER + 6);
    // the ladder
    ctx.strokeStyle = '#2b3442'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(x - 5, top); ctx.lineTo(x - 5, bottom); ctx.moveTo(x + 5, top); ctx.lineTo(x + 5, bottom);
    for (let y = top + 6; y < bottom; y += 8) { ctx.moveTo(x - 5, y); ctx.lineTo(x + 5, y); }
    ctx.stroke();
    drawHeli({ x: e.x, y: e.y + 18 }, e);
  });
}

let inited = false;
function init() {
  inited = true;
  $('radio').addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); askRadio(); });
}
