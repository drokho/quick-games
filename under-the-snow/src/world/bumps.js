// Bumps in the snow to dig up, and what comes out: supplies, a stick, a squirrel or nothing.
import { buzz } from '../run.js';
import { sfx } from '../core/audio.js';
import { crack, puff } from '../core/fx.js';
import { hud } from '../core/hud.js';
import { note } from '../core/messages.js';
import { F, G } from '../core/state.js';
import { tutHides } from '../core/tutorial.js';
import { clamp, dist, rand } from '../core/util.js';
import { K, Y, ctx, vis } from '../core/view.js';
import { dropping } from '../party/player.js';
import { giveLoot, hutAt, pickLoot } from './buildings.js';
import { BUMP_PARTS, gainParts, gained, onBelt, takeGains } from './devices.js';
import { MAP_H, MAP_W } from './map.js';
import { riding } from '../sled/ride.js';

export const DIG_TIME = 1.5;         // seconds of standing still on one to dig it up
export const DIG_R = 18;             // how close to its middle you have to stand
export const DIG_HEAR = 70;          // digging scrapes: a leviathan this close hears it
export const DIG_ODDS = { item: 0.40, stick: 0.20, squirrel: 0.15 };   // the rest of the time there's nothing there
export const MAX_STICKS = Infinity;  // sticks you can carry: no limit (it was 3)
export const STICK_TIME = 1.5;       // a thrown stick clatters for this long (a noisemaker rattles for LURE_TIME)...
export const STICK_RANGE = 110;      // ...flies this far (a noisemaker: THROW_RANGE)...
export const STICK_HEAR = 260;       // ...and only leviathans this close go for it
export const SQ_TIME = 3.5;          // seconds a squirrel scampers about chattering before it's down a hole
export const SQ_SPEED = 170;         // how fast it runs (faster than any leviathan, so it always gets away)
export const SQ_HEAR = 420;          // leviathans this close go after the squirrel and not you

// Digging up a bump. Most often it's supplies; sometimes a stick you can throw, sometimes a
// squirrel that bolts and takes the leviathan's attention with it, sometimes nothing at all.
let forceDig = null;   // tests can say what the next bump holds
export function setForceDig(kind) { forceDig = kind; }

export function digUp(b) {
  const p = G.player;
  b.dug = true; G.dig = null; G.dug++;
  puff(b.x, b.y, 12, 80, 0.5); crack(b.x, b.y, 5, 70);
  const r = Math.random();
  let kind = forceDig || (r < DIG_ODDS.item ? pickLoot(1) : r < DIG_ODDS.item + DIG_ODDS.stick ? 'stick' : r < DIG_ODDS.item + DIG_ODDS.stick + DIG_ODDS.squirrel ? 'squirrel' : 'none');
  forceDig = null;
  let text;
  takeGains();
  if (kind === 'stick' && !onBelt('noise')) { gained('stick', 'A STICK:'); text = 'A STICK: ' + gainParts({ scrap: 1 }); sfx.pickup(); }   // nothing to throw it with: it's scrap
  else if (kind === 'stick') { G.sticks = Math.min(MAX_STICKS, G.sticks + 1); text = gained('stick', 'A STICK!'); sfx.pickup(); }
  else if (kind === 'squirrel') {
    // it runs from the nearest leviathan (or just away from you), zigzagging, and they go after it
    let from = p, nd = 520;
    for (const q of G.beasts) { const d = dist(q, b); if (d < nd) { nd = d; from = q; } }
    const a = Math.atan2(b.y - from.y, b.x - from.x) + rand(-0.5, 0.5);
    G.sq = { x: b.x, y: b.y, a, left: SQ_TIME, t: 0, tick: 0 };
    G.lure = { x: b.x, y: b.y, left: SQ_TIME, tick: 0, sq: G.sq, r: SQ_HEAR };
    text = 'A SQUIRREL!'; sfx.squeak();
  }
  else if (kind === 'none') { text = 'NOTHING HERE'; sfx.door(); }
  else { text = giveLoot(kind) + ' · ' + gainParts(BUMP_PARTS); sfx.pickup(); }
  G.digLog.push(kind);
  if (kind !== 'none' && kind !== 'squirrel') G.finds.push({ x: b.x, y: b.y, kind, t: G.t });
  const items = takeGains();
  G.pops.push({ x: b.x, y: b.y - 6, t: G.t, text, gold: kind !== 'none', long: true, items: items.length ? items : null });
  buzz('light'); hud();
}

// digging: stand on a bump and keep still
export function updateDig(dt) {
  const p = G.player, playing = F.playing, dir = F.dir;
  G.digging = false;
  if (playing && !dropping() && !dir && G.started && !riding()) {
    const bmp = G.bumps.find(q => !q.dug && Math.hypot(q.x - p.x, q.y - p.y) < DIG_R);
    if (bmp) {
      if (!G.dig || G.dig.b !== bmp) G.dig = { b: bmp, t: 0, tick: 0 };
      const dg = G.dig;
      dg.t += dt; dg.tick -= dt; G.digging = true;
      if (dg.tick <= 0) {
        dg.tick = 0.17; sfx.scrape();
        for (let i = 0; i < 3; i++) { const a = rand(-2.6, -0.5); G.parts.push({ x: bmp.x + rand(-5, 5), y: bmp.y, vx: Math.cos(a) * rand(30, 70), vy: rand(-12, 12), life: 0.4, max: 0.4, r: rand(1.2, 2.6), z: rand(4, 14) }); }
      }
      if (dg.t >= DIG_TIME) digUp(bmp);
    } else G.dig = null;
  } else G.dig = null;
  if (playing && !riding() && !G.digHint && G.started && !tutHides('dig') && G.bumps.some(q => !q.dug && Math.hypot(q.x - p.x, q.y - p.y) < 60)) {
    G.digHint = true; note('A bump in the snow. Stand on it and keep still to dig it up');
  }
}

// a squirrel you dug up: it scampers off chattering, then it's gone down a hole
export function updateSquirrel(dt) {
  const p = G.player, playing = F.playing;
  if (G.sq) {
    const s = G.sq;
    s.t += dt; s.left -= dt; s.tick -= dt;
    s.a += Math.sin(s.t * 7) * 2.2 * dt;
    let nx = s.x + Math.cos(s.a) * SQ_SPEED * dt, ny = s.y + Math.sin(s.a) * SQ_SPEED * dt;
    if (nx < 40 || nx > MAP_W - 40 || ny < 80 || ny > MAP_H - 40 || hutAt(nx, ny)) { s.a += 2.2; nx = s.x; ny = s.y; }
    s.x = nx; s.y = ny;
    if (s.tick <= 0) { s.tick = rand(0.14, 0.26); if (Math.hypot(s.x - p.x, s.y - p.y) < 700) sfx.squeak(); }
    if (s.left <= 0 || !playing) {
      G.holes.push({ x: s.x, y: s.y }); puff(s.x, s.y, 8, 60, 0.4);
      if (G.lure && G.lure.sq === s) G.lure = null;
      G.sq = null;
    }
  }
}

// the noisemaker: a small teal can, `up` above the snow
// A stick, lying or flying.
export function drawStick(x, y, up, spin) {
  const cy = Y(y) - 3 - up, c = Math.cos(spin) * 9, s = Math.sin(spin) * 9 * (up > 2 ? 1 : K);
  ctx.strokeStyle = '#6b4a2c'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x - c, cy - s); ctx.lineTo(x + c, cy + s); ctx.stroke();
  ctx.strokeStyle = '#8d6841'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(x - c * 0.6, cy - s * 0.6 - 1); ctx.lineTo(x + c * 0.5, cy + s * 0.5 - 1); ctx.stroke();
}
// A bump: a small half-round mound of snow, still and smooth (the leviathan's back is long, low
// and broken). It shakes and sinks as you dig it out.
export function drawBump(b) {
  const dg = G.dig && G.dig.b === b ? G.dig.t / DIG_TIME : 0;
  const R = 11.5 * (1 - dg * 0.45), x = b.x + (dg > 0 ? rand(-0.8, 0.8) : 0), gy = Y(b.y);
  ctx.beginPath();
  ctx.arc(x, gy, R, Math.PI, Math.PI * 2);                   // the half circle
  ctx.ellipse(x, gy, R, R * 0.3, 0, 0, Math.PI);             // its flat base, seen from a little above
  ctx.closePath();
  const g = ctx.createLinearGradient(x - R * 0.8, gy - R, x + R * 0.8, gy + R * 0.3);
  g.addColorStop(0, '#ffffff'); g.addColorStop(0.45, '#edf2f7'); g.addColorStop(1, '#93a9c4');
  ctx.fillStyle = g; ctx.fill();
  ctx.strokeStyle = 'rgba(70,98,138,.7)'; ctx.lineWidth = 1.3;
  ctx.beginPath(); ctx.ellipse(x, gy, R, R * 0.3, 0, 0.2, Math.PI - 0.5); ctx.stroke();
}
// The squirrel, bounding along.
export function drawSquirrel(s) {
  const hop = Math.abs(Math.sin(s.t * 16)) * 7, x = s.x, y = Y(s.y) - 4 - hop, d = Math.cos(s.a) >= 0 ? 1 : -1;
  ctx.fillStyle = '#8a4f24';                                  // tail, up and curled behind it
  ctx.beginPath(); ctx.ellipse(x - d * 6, y - 5, 3.6, 6.5, d * 0.5, 0, 7); ctx.fill();
  ctx.fillStyle = '#a8662f';
  ctx.beginPath(); ctx.ellipse(x, y, 5.5, 3.6, 0, 0, 7); ctx.fill();   // body
  ctx.beginPath(); ctx.arc(x + d * 5, y - 2.5, 2.8, 0, 7); ctx.fill();  // head
  ctx.fillStyle = '#1d2a3a'; ctx.beginPath(); ctx.arc(x + d * 6, y - 3, 0.8, 0, 7); ctx.fill();
}
// What you just dug up, rising out of the hole for a moment.
export function drawFind(q) {
  const k = (G.t - q.t) / 1.1, x = q.x, y = Y(q.y) - 8 - Math.sin(Math.min(1, k * 1.6) * Math.PI / 2) * 22;
  ctx.save(); ctx.globalAlpha = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1; ctx.translate(x, y);
  if (q.kind === 'stick') { ctx.restore(); ctx.save(); ctx.globalAlpha = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1; drawStick(x, (y + 3) / K, 0, 0.5 + k * 3); ctx.restore(); return; }
  ctx.fillStyle = '#1d2a3a'; ctx.beginPath(); ctx.arc(0, 0, 10, 0, 7); ctx.fill();
  if (q.kind === 'boost') {
    ctx.fillStyle = '#ffc93c';
    ctx.beginPath(); ctx.moveTo(2, -8); ctx.lineTo(-5, 1.5); ctx.lineTo(-0.5, 1.5); ctx.lineTo(-2, 8); ctx.lineTo(5, -1.5); ctx.lineTo(0.5, -1.5); ctx.closePath(); ctx.fill();
  } else if (q.kind === 'lure') {
    ctx.fillStyle = '#2fc4b4'; ctx.beginPath(); ctx.arc(0, 0, 4.2, 0, 7); ctx.fill();
    ctx.fillStyle = '#7fe3d6'; ctx.beginPath(); ctx.arc(-1.2, -1.2, 1.6, 0, 7); ctx.fill();
  } else if (q.kind === 'kit') {
    ctx.fillStyle = '#f4f8fb'; ctx.fillRect(-6, -5, 12, 10);
    ctx.fillStyle = '#d83a2e'; ctx.fillRect(-1.5, -3.5, 3, 7); ctx.fillRect(-3.5, -1.5, 7, 3);
  } else {
    ctx.fillStyle = '#f4f8fb'; ctx.fillRect(-4.5, -3.5, 8, 8);                      // a mug
    ctx.strokeStyle = '#f4f8fb'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(4.2, 0.5, 2.6, -1.3, 1.3); ctx.stroke();
    ctx.strokeStyle = '#f2a516'; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.moveTo(-2, -5.5); ctx.lineTo(-1, -8); ctx.moveTo(1.5, -5.5); ctx.lineTo(2.5, -8); ctx.stroke();
  }
  ctx.restore();
}

// flat on the snow: holes, the bumps' shadows, the ring that fills as you dig
export function drawBumpsFlat() {
  for (const b of G.bumps) if (b.dug && vis(b.x, b.y, 30)) { ctx.fillStyle = 'rgba(52,74,108,.42)'; ctx.beginPath(); ctx.arc(b.x, b.y, 9, 0, 7); ctx.fill(); ctx.strokeStyle = 'rgba(250,253,255,.9)'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(b.x, b.y, 11, 0, 7); ctx.stroke(); }
  for (const q of G.holes) if (vis(q.x, q.y, 30)) { ctx.fillStyle = 'rgba(40,58,90,.55)'; ctx.beginPath(); ctx.arc(q.x, q.y, 4.5, 0, 7); ctx.fill(); }
  ctx.fillStyle = 'rgba(52,74,108,.36)';
  for (const b of G.bumps) if (!b.dug && vis(b.x, b.y, 30)) { ctx.beginPath(); ctx.ellipse(b.x + 7, b.y + 4, 13, 7, 0.3, 0, 7); ctx.fill(); }
  if (G.sq) { ctx.beginPath(); ctx.ellipse(G.sq.x + 2, G.sq.y + 2, 6, 4, 0, 0, 7); ctx.fill(); }
  if (G.dig && G.mode === 'play') {
    // digging: a ring round the bump fills as you go
    const b = G.dig.b;
    ctx.strokeStyle = 'rgba(22,32,44,.2)'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(b.x, b.y, 22, 0, 7); ctx.stroke();
    ctx.strokeStyle = '#12827a'; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(b.x, b.y, 22, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(G.dig.t / DIG_TIME, 0, 1)); ctx.stroke();
  }
}

export function drawBumps(put) {
  for (const b of G.bumps) if (!b.dug && vis(b.x, b.y, 30)) put(b.y, () => drawBump(b));
  if (G.sq) put(G.sq.y, () => drawSquirrel(G.sq));
}
