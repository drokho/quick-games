// The things you carry and use: noisemakers (and sticks) to throw, and speed boosts.
import { clean } from '../core/look.js';
import { buzz } from '../run.js';
import { sfx } from '../core/audio.js';
import { puff } from '../core/fx.js';
import { hud } from '../core/hud.js';
import { msgs } from '../core/messages.js';
import { F, G } from '../core/state.js';
import { clamp, rand } from '../core/util.js';
import { Y, ctx } from '../core/view.js';
import { dropping } from '../party/player.js';
import { STICK_HEAR, STICK_RANGE, STICK_TIME, drawStick } from './bumps.js';
import { MAP_H, MAP_W } from './map.js';
import { riding } from '../sled/ride.js';

export const LURE_TIME = 4.5;        // seconds a thrown noisemaker keeps them busy
export const THROW_RANGE = 170;      // how far a noisemaker flies
// What you carry (boosts, noisemakers, sticks) is kept from level to level by the save (meta/save.js `stock`)
// and has NO LIMIT. START_* is what a new game begins with, and what a mission started without the map gets.
// MAX_* are kept only because other files import them: nothing is capped any more.
export const START_LURES = 5, MAX_LURES = Infinity;
export const START_BOOSTS = 5, MAX_BOOSTS = Infinity;
export const SHORT_OF = 4;           // with fewer than this of something, chests and bumps are likelier to give it
export const BOOST_SPEED = 1.5;      // a speed boost makes the whole party this much faster...
export const BOOST_TIME = 6;         // ...for this many seconds. It is loud: boosted, you're heard as far off as it gets

// Throws a noisemaker the way you're facing. While it rattles, they go for it and can't hear you.
export function throwLure() {
  if (msgs.open) return;
  if (G.mode !== 'play' || G.lures + G.sticks < 1 || G.shot || dropping()) return;
  const p = G.player;
  // a stick goes first if you have one: it's a weaker noisemaker (shorter throw, shorter clatter, heard from less far)
  const stick = G.sticks > 0, far = riding() ? -70 : stick ? STICK_RANGE : THROW_RANGE;      // (off the back of the snowmobile, into the path of whatever is behind you)
  if (stick) G.sticks--; else { G.lures--; if (G.used) G.used.noise = (G.used.noise || 0) + 1; }   // (noisemakers thrown, for the mission's summary)
  G.shot = { x0: p.x, y0: p.y, x1: clamp(p.x + p.fx * far, 16, MAP_W - 16), y1: clamp(p.y + p.fy * far, 16, MAP_H - 16), t: 0, stick };
  sfx.throw(); buzz('light'); hud();
}
// A speed boost: the whole party moves BOOST_SPEED times faster for a few seconds. It's the only
// way to outrun a leviathan, and it is loud.
export function useBoost() {
  if (msgs.open) return;
  if (G.mode !== 'play' || G.boosts < 1 || dropping() || G.boost > 0.6) return false;
  const p = G.player;
  G.boosts--; G.boost = G.boostOf = BOOST_TIME;
  if (G.used) G.used.boost = (G.used.boost || 0) + 1;      // (counted for the mission's summary, with the devices)
  G.pops.push({ x: p.x, y: p.y - 18, t: G.t, text: 'SPEED BOOST!', gold: true, items: [{ id: 'boost', text: 'SPEED BOOST!' }] });
  sfx.boost(); buzz('medium'); hud();
  return true;
}

// a thrown noisemaker flies, lands and rattles
export function updateThrown(dt) {
  const playing = F.playing;
  if (G.shot) {
    G.shot.t += dt / 0.45;
    if (G.shot.t >= 1) {
      G.lure = G.shot.stick ? { x: G.shot.x1, y: G.shot.y1, left: STICK_TIME, tick: 0, stick: true, r: STICK_HEAR } : { x: G.shot.x1, y: G.shot.y1, left: LURE_TIME, tick: 0 };
      puff(G.lure.x, G.lure.y, 8, 60, 0.4); G.shot = null;
    }
  }
  if (G.lure) {
    G.lure.left -= dt; G.lure.tick -= dt;
    if (G.lure.sq) { G.lure.x = G.lure.sq.x; G.lure.y = G.lure.sq.y; }   // the squirrel is the noise, and it's moving
    if (G.lure.tick <= 0) { G.lure.tick = G.lure.sq ? 0.3 : 0.16; if (G.lure.stick) sfx.clack(); else if (!G.lure.sq) sfx.rattle(); G.rings.push({ x: G.lure.x, y: G.lure.y, t: G.t }); if (clean() && !G.lure.sq) puff(G.lure.x, G.lure.y + 2, 2, 46, 0.35); }
    if (G.lure.left <= 0 || !playing) G.lure = null;
  }
}

export function drawCan(x, y, up) {
  const cy = Y(y) - 5 - up;
  ctx.fillStyle = '#12827a';
  ctx.beginPath(); ctx.arc(x, cy, 6, 0, 7); ctx.fill();
  ctx.fillStyle = '#7fe3d6';
  ctx.beginPath(); ctx.arc(x - 1.5, cy - 1.5, 2.4, 0, 7); ctx.fill();
}

export function drawThrownShadows() {
  ctx.fillStyle = 'rgba(52,74,108,.35)';
  if (G.lure && !G.lure.sq) { ctx.beginPath(); ctx.arc(G.lure.x + 2, G.lure.y + 3, 6, 0, 7); ctx.fill(); }
  if (G.shot) {
    const s = G.shot;
    ctx.beginPath(); ctx.arc(s.x0 + (s.x1 - s.x0) * s.t, s.y0 + (s.y1 - s.y0) * s.t, 5, 0, 7); ctx.fill();
  }
}

export function drawThrown(put) {
  if (G.lure && G.lure.stick) put(G.lure.y, () => drawStick(G.lure.x + rand(-1, 1), G.lure.y, rand(0, 2.5), 0.4 + G.t * 9));
  else if (G.lure && !G.lure.sq) put(G.lure.y, () => drawCan(G.lure.x + rand(-1.2, 1.2), G.lure.y, clean() ? Math.abs(Math.sin(G.t * 19)) * 6 + rand(0, 1) : rand(0, 1.5)));        // (it jumps about as it rattles)
  if (G.shot) {
    const s = G.shot, k = s.t, sx = s.x0 + (s.x1 - s.x0) * k, sy = s.y0 + (s.y1 - s.y0) * k;
    put(sy, () => s.stick ? drawStick(sx, sy, Math.sin(k * Math.PI) * 34, k * 14) : drawCan(sx, sy, Math.sin(k * Math.PI) * 44));
  }
}
