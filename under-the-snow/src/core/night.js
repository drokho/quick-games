// NIGHT: every mission is in the dark. You and each person with you carry a flashlight: a cone of
// light the way they are heading and a small pool at their feet. Outside the light the snow is
// very dark, not black (there is a little moon), so you can still find your way.
// How it is drawn: one small off-screen canvas is filled with the dark and the lights are rubbed
// out of it (soft-edged pictures made once, large, and shrunk), then it is laid over the frame.
// A few things show in the dark on their own, so the game stays fair: lit windows, the way out,
// a flare, a noisemaker and a cocoon. No monster has a light of its own:
// you see them where a flashlight falls, and by the red ring, the ripples and the sound.
// Light is only for you to see by: the leviathan is blind, and nothing else reacts to it either.
import { drawDusk } from './fx.js';
import { vigilLights, waiting } from '../raid/vigil.js';
import { drawWaves } from '../party/waves.js';
import { G } from './state.js';
import { clamp } from './util.js';
import { H, K, S, W, cam, ctx, vis } from './view.js';
import { lampLevel } from '../party/player.js';
import { HUT_D, HUT_H, HUT_W } from '../world/buildings.js';
import { genHas, genMeta } from '../world/gen.js';
import { raidPick } from '../raid/descent.js';
import { campLights, campTorches } from '../raid/camp.js';
import { rideLights } from '../raid/sleds.js';
import { sledLamp } from '../sled/ride.js';
import { gateLights } from '../escapes/sledgate.js';

export const NIGHT = {
  on: true,
  dark: 0.86,                 // how dark it is outside every light (1 = black)
  tint: '5,9,22',             // the colour of the dark
  down: 4,                    // the dark is drawn at 1/4 of the screen's size and stretched
  you: { reach: 285, half: 0.62, pool: 52 },      // your flashlight: how far, half its angle, the pool at your feet
  them: { reach: 185, half: 0.55, pool: 36 },     // the people with you
  dropped: { reach: 130, half: 0.5, pool: 48 },   // a flashlight lying in the snow where someone was taken
  turn: 7                     // how quickly a beam swings round to a new heading
};
let cv = null, x = null, cone = null, spot = null, warm = null;

// The beam, made once: a master 512 wide, shrunk to 192. The lamp is at the middle of the left edge,
// shining right. Bright near the lamp, fading with distance and toward the edges of the cone.
function build() {
  const M = 512, m = document.createElement('canvas'); m.width = m.height = M;
  const mx = m.getContext('2d'), img = mx.createImageData(M, M), d = img.data;
  for (let py = 0; py < M; py++) for (let px = 0; px < M; px++) {
    const dx = px / M, dy = (py - M / 2) / M, r = Math.hypot(dx, dy), an = Math.abs(Math.atan2(dy, dx));
    // (the picture holds a cone 0.8 radians either side; drawBeam squeezes it to the angle wanted)
    const along = clamp(1 - r, 0, 1), across = clamp(1 - an / 0.8, 0, 1);
    const a = Math.pow(along, 0.75) * Math.min(1, along * 4) * (across * across * (3 - 2 * across));
    const i = (py * M + px) * 4; d[i] = d[i + 1] = d[i + 2] = 255; d[i + 3] = Math.round(255 * clamp(a * 1.25, 0, 1));
  }
  mx.putImageData(img, 0, 0);
  cone = shrink(m, 192);
  spot = shrink(glow(M, '255,255,255'), 96);
  warm = shrink(glow(M, '255,196,120'), 96);
}
function glow(M, rgb) {
  const m = document.createElement('canvas'); m.width = m.height = M;
  const g = m.getContext('2d'), gr = g.createRadialGradient(M / 2, M / 2, 0, M / 2, M / 2, M / 2);
  gr.addColorStop(0, `rgba(${rgb},1)`); gr.addColorStop(0.35, `rgba(${rgb},.7)`); gr.addColorStop(0.7, `rgba(${rgb},.22)`); gr.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = gr; g.fillRect(0, 0, M, M);
  return m;
}
function shrink(m, n) {
  const c = document.createElement('canvas'); c.width = c.height = n;
  const g = c.getContext('2d'); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(m, 0, 0, n, n);
  return c;
}

// a round light on the ground at (gx, gy), r ground units across its radius, a = how much dark it lifts
function pool(gx, gy, r, a) {
  if (!vis(gx, gy, r)) return;
  x.globalAlpha = a; x.drawImage(spot, gx - r, gy - r, r * 2, r * 2);
}
// a flashlight at (gx, gy) pointing along `ang`
function beam(gx, gy, ang, o, lv = 1) {
  if (lv <= 0 || !vis(gx, gy, o.reach)) return;
  const wide = Math.tan(o.half) / Math.tan(0.8) * o.reach;     // squeeze the picture's cone to the angle wanted
  x.save(); x.translate(gx, gy); x.rotate(ang);
  x.globalAlpha = lv; x.drawImage(cone, -4, -wide, o.reach, wide * 2);
  x.restore();
  pool(gx, gy, o.pool, 0.9 * lv);
}
// which way someone's light points: it swings round to their heading
function aim(q, hx, hy, dt) {
  const want = Math.atan2(hy, hx);
  if (q.la == null || !Number.isFinite(q.la)) q.la = want;
  let d = want - q.la; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
  q.la += d * Math.min(1, dt * NIGHT.turn);
  return q.la;
}

export const warmNight = () => { if (!cone) build(); };
let lastT = 0;
// laid over the finished frame (before the HUD's arrows); (shx, shy) is this frame's shake
export function drawNight(shx, shy) {
  if (!NIGHT.on) return;
  if (!cone) build();
  const w = Math.ceil(W / NIGHT.down), h = Math.ceil(H / NIGHT.down);
  if (!cv) { cv = document.createElement('canvas'); x = cv.getContext('2d'); }
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  const dt = clamp(G.t - lastT, 0, 0.1); lastT = G.t;
  x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1;
  x.clearRect(0, 0, w, h); x.fillStyle = `rgba(${NIGHT.tint},${NIGHT.dark})`; x.fillRect(0, 0, w, h);
  // the lights, in ground units (squashed like everything that lies on the snow)
  x.globalCompositeOperation = 'destination-out';
  x.setTransform(w / W * S, 0, 0, h / H * S * K, (shx - cam.x * S) * w / W, (shy - cam.y * K * S) * h / H);
  const p = G.player;
  if (p && !p.gone) {
    if (G.inside) pool(G.inside.x, G.inside.y, 120, 1);            // indoors: the room is lit
    else if (!(G.sled && (G.sled.on || G.sled.fall))) beam(p.x, p.y, aim(p, p.fx || 0, p.fx || p.fy ? p.fy : -1, dt), NIGHT.you, lampLevel() * (G.raid && G.raid.cine ? 0.6 * campTorches() : 1));   // off under the parachute; it clicks on a beat after you land
  }
  const lamp = sledLamp(); if (lamp) beam(lamp.x, lamp.y, lamp.a, lamp.o, lamp.lv);         // the snowmobile's headlight (sled/ride.js)
  if (G.raid) rideLights(beam, pool);                                                       // the raid: the other two machines, the giant over the snow, and the camp's as they leave (raid/sleds.js)
  if (G.sled && G.sled.fall) pool(p.x, p.y, 70, 0.8);
  for (const f of G.party) {
    if (f.gone || f.aboard) continue;
    if (f.fall) { pool(f.x, f.y, 60, 0.8); continue; }
    if (f.seized || f.atJob) { pool(f.x, f.y, 60, G.raid && G.raid.cine ? 0.5 : 0.85); continue; }
    if (G.inside) continue;
    beam(f.x, f.y, aim(f, f.hx ?? (f.fx || 1), f.hy ?? 0, dt), NIGHT.them, G.raid && G.raid.cine ? 0.2 * campTorches() : 1);      // (dimmer in the raid's scene: a dozen lamps would wash the snow white)
  }
  // the flashlight someone dropped when they were dragged away: still lit, pointing after them, failing now and then
  // (in the raid's scene ten are dropped: the first three shine, dimly, and the rest are out, or the camp would never go dark)
  const scene = !!(G.raid && G.raid.cine);
  for (const q of scene ? G.scuffs.slice(0, 3) : G.scuffs || []) beam(q.x, q.y, q.a, NIGHT.dropped, Math.sin(G.t * 23 + q.x) * Math.sin(G.t * 1.9 + q.y) > 0.82 ? 0.25 : scene ? 0.42 : 0.8);
  // what shows in the dark without your light
  for (const hh of G.huts) if (!hh.dark) pool(hh.x, hh.y + HUT_D / 2 + 6, 58, 0.5);                       // a lit window and the snow by the door
  if (G.escape && G.escape.visible && G.escape.visible() && G.pad) pool(G.pad.x, G.pad.y, 150, 0.8);
  if (G.garage) { if (G.garage.kind === 'garage' || !G.garage.open) pool(G.garage.x, G.garage.y + (G.garage.kind === 'garage' ? 16 : 0), 120, 0.75); pool(G.pad.x, G.pad.y, 190, 0.6); }     // a lamp over the garage door, and the way out
  else if (G.sled && !G.sled.raid) gateLights(pool);                                    // the floodlights by the base gate
  if (waiting()) vigilLights(pool);                                // the escape's pickup has been called (raid/vigil.js)
  else if (G.radio) pool(G.radio.x, G.radio.y, 150, 0.9);
  else if (G.raid && G.raid.cine) campLights(pool);                // the camp: its fire and lamps (raid/camp.js)
  else if (G.raid) { const q = raidPick(); pool(q.x, q.y, 150, 0.8); }     // the descent: the marker where the radio is in range
  if (G.lure) pool(G.lure.x, G.lure.y, 70, 0.7);
  if (G.rend) pool(G.rend.x, G.rend.y, 170, 0.9);                 // the pickup helicopter's lamp
  if (G.end && G.end.x != null) pool(G.end.x, G.end.y, 170, 0.9);
  for (const c of G.cocoons || []) if (!c.freed) pool(c.x, c.y, 46, 0.42);
  // No monster has a light of its own (the owner's rule): a leviathan, a tracker or a lurker, even as
  // it strikes, shows only where a flashlight falls on it.
  x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1;
  drawDusk(x, w, h);              // the dim edges and the frost of the cold go on the same small canvas: one copy to the screen, not two
  if (!scene) { x.setTransform(w / W * S, 0, 0, h / H * S * K, (shx - cam.x * S) * w / W, (shy - cam.y * K * S) * h / H); drawWaves(x); x.setTransform(1, 0, 0, 1, 0, 0); }      // the noise you are making, as ripples on the snow
  ctx.drawImage(cv, 0, 0, W, H);
}
// warm light at the buildings' windows and the flare, drawn over the dark (upright space, world units)
export function drawNightGlows() {
  if (!NIGHT.on || !warm) return;
  ctx.globalCompositeOperation = 'lighter';
  for (const hh of G.huts) if (!hh.dark && vis(hh.x, hh.y, 120) && !(hh.kind === 'lab' && G.raid && G.raid.cine)) {      // (the camp's lab is lit teal by raid/camp.js)
    const yf = (hh.y + HUT_D / 2) * K, n = 'hut-' + hh.kind;
    ctx.globalAlpha = 0.32; ctx.drawImage(warm, hh.x - 34, yf - 44, 68, 60);
    // a photographed building's two windows are where its picture has them: each one glows
    if (genHas(n) && genMeta(n).m.win && hh.see < 0.5) {
      const [a, b, down] = genMeta(n).m.win, wy = yf - HUT_H + HUT_H * down;
      ctx.globalAlpha = 0.62 * (1 - hh.see * 2);
      for (const f of [a, b]) ctx.drawImage(warm, hh.x - HUT_W / 2 + HUT_W * f - 13, wy - 11, 26, 22);
    }
  }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}
