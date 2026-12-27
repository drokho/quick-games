// THE GIANT LEVIATHAN of the descent (levels/raid.js): the one that came up under the camp. It does not
// hunt by sound. It ploughs down the slope behind you from one side of the run to the other, slower than
// a walk and a little faster than a creep, and whatever it reaches is lost: trees, buildings, you.
// It keeps up (GIANT.lag): get far ahead and it comes faster until it is that close again.
//   Like every monster it has no light of its own. You know where it is by the shaking, the noise, its
// arrow at the edge of the screen, and by turning your flashlight on it.
import { hud } from '../core/hud.js';
import { toast } from '../core/messages.js';
import { F, G } from '../core/state.js';
import { clamp } from '../core/util.js';
import { Y, cam, ctx, VH, VW } from '../core/view.js';
import { die } from '../party/player.js';
import { CHASE, RIDE, giantAtYou, rideSpeed } from '../raid/sleds.js';
import { waiting, vigilGiant } from '../raid/vigil.js';
import { drawSwelling, drawSwellingTrail } from '../raid/breach.js';
import { RAID, raidCrush } from '../raid/descent.js';
import { MONSTERS } from '../registry.js';
import { MAP_H } from '../world/map.js';
import { crack, puff } from '../core/fx.js';
import { sfx } from '../core/audio.js';

export const GIANT = {
  speed: 34,        // how fast it comes on (a creep is about 30, a walk 95)
  catchUp: 100,     // ...and when you are more than `lag` ahead of it
  lag: 760,
  start: 560,       // how far behind you it starts
  wait: 4,          // seconds before it starts to move
  reach: 34,        // its front edge is this far ahead of where it is
  stop: 520,        // it never comes nearer the pickup point than this
  shake: 300,       // the ground shakes when it is this close
  wide: 460         // how wide the part of it that shows above the snow is
};

function spawn() {
  const p = G.player;
  return { x: p.x, y: Math.min(MAP_H - 30, p.y + (G.level.ride ? CHASE.start : GIANT.start)), a: -Math.PI / 2, fed: false, t: 0, wob: 0, crushT: 0, told: false, hist: [], trail: [] };
}
function update(m, dt) {
  const p = G.player;
  m.wob += dt;
  if (waiting()) { vigilGiant(m, dt); return; }        // (you have called for the pickup: it goes round with the rest, raid/vigil.js)
  if (!F.playing) return;
  m.t += dt;
  const R = G.raid, ride = !!(R && R.ride);
  // it has gone under to take someone (raid/sleds.js draws that); it comes up again behind you
  if (ride && R.strike) { m.under = 1; m.y = Math.min(MAP_H - 30, p.y + (R.strike.you ? RIDE.after : CHASE.lag)); m.x = p.x; return; }
  if (ride) m.under = Math.max(0, (m.under || 0) - dt * 0.7);
  const d = m.y - p.y;
  if (ride && d < RIDE.nearYou && giantAtYou()) return;      // (ridden, it does not run you over from behind: it breaks out beside you and comes down on you, raid/breach.js)
  if (G.started && m.t > (ride ? CHASE.wait : GIANT.wait) && !G.rend) {
    const sp = ride ? rideSpeed(m, d) : d > GIANT.lag ? GIANT.catchUp : GIANT.speed;
    m.y = Math.max(ride ? RIDE.pickY + CHASE.stop : RAID.pickY + GIANT.stop, m.y - sp * dt);
  }
  m.x += (p.x - m.x) * Math.min(1, dt * 0.5);
  m.crushT -= dt;
  if (m.crushT <= 0) { m.crushT = 0.35; if (raidCrush(m.y - 10)) sfx.clack(); }
  if (d < F.near) { F.near = Math.max(0, d - GIANT.reach); F.nearHunting = true; }
  if (d < GIANT.shake) {
    G.shake = Math.max(G.shake, (1 - d / GIANT.shake) * 5);
    if (!m.told) { m.told = true; toast('The giant leviathan is right behind you. Move!'); sfx.growl(); }
  } else if (d > GIANT.shake + 200) m.told = false;
  if (Math.random() < dt * 5) { const x = m.x + (Math.random() - 0.5) * GIANT.wide; crack(x, m.y - 8, 2, 150); puff(x, m.y - 6, 3, 110, 0.7); }
  if (G.mode === 'play' && p.y > m.y - GIANT.reach) { G.hp = 0; m.fed = true; die('caught', m); hud(); }
}

// ---------- drawing ----------
// What shows above the snow: a long humped back of broken slabs with a row of spines on it, painted once
// at several times its size and reduced. The ground behind it is churned from edge to edge.
const PX = 4;
let pic = null;
function build() {
  const W = GIANT.wide + 80, H = 150, big = document.createElement('canvas'); big.width = W * PX * 2; big.height = H * PX * 2;
  const x = big.getContext('2d'); x.scale(PX * 2, PX * 2); x.translate(W / 2, H - 14);
  let seed = 7; const r = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const hump = t => 62 * Math.pow(Math.cos(t * Math.PI / 2), 0.7);          // the back's height at -1..1 across it
  // thrown snow at its foot
  x.fillStyle = '#dfe8f2'; x.beginPath(); x.moveTo(-W / 2 + 6, 8);
  for (let i = 0; i <= 40; i++) { const t = i / 40 * 2 - 1; x.lineTo(t * (W / 2 - 6), -hump(t) * 0.5 - 6 - r() * 10); }
  x.lineTo(W / 2 - 6, 8); x.closePath(); x.fill();
  // the back: dark plates, lighter along the top edge
  const g = x.createLinearGradient(0, -80, 0, 6); g.addColorStop(0, '#39424f'); g.addColorStop(0.5, '#222933'); g.addColorStop(1, '#141a22');
  x.fillStyle = g; x.beginPath(); x.moveTo(-GIANT.wide / 2, 4);
  for (let i = 0; i <= 60; i++) { const t = i / 60 * 2 - 1; x.lineTo(t * GIANT.wide / 2, -hump(t) + Math.sin(i * 1.9) * 2.2); }
  x.lineTo(GIANT.wide / 2, 4); x.closePath(); x.fill();
  x.strokeStyle = 'rgba(8,10,14,.55)'; x.lineWidth = 1.4;
  for (let i = -9; i <= 9; i++) { const t = i / 10; x.beginPath(); x.moveTo(t * GIANT.wide / 2, -hump(t) + 2); x.quadraticCurveTo(t * GIANT.wide / 2 + 9, -hump(t) * 0.5, t * GIANT.wide / 2 + 3, 3); x.stroke(); }
  x.strokeStyle = 'rgba(150,170,196,.35)'; x.lineWidth = 1.6; x.beginPath();
  for (let i = 0; i <= 60; i++) { const t = i / 60 * 2 - 1, px = t * GIANT.wide / 2, py = -hump(t) + Math.sin(i * 1.9) * 2.2; if (i) x.lineTo(px, py); else x.moveTo(px, py); }
  x.stroke();
  // the spines
  for (let i = -8; i <= 8; i++) {
    const t = i / 9, bx = t * GIANT.wide / 2, by = -hump(t) + 2, hgt = (30 + r() * 22) * (1 - Math.abs(t) * 0.45), lean = t * 9 + (r() - 0.5) * 6;
    const sg = x.createLinearGradient(bx, by, bx + lean, by - hgt); sg.addColorStop(0, '#2a323d'); sg.addColorStop(1, '#9fb0c4');
    x.fillStyle = sg; x.beginPath(); x.moveTo(bx - 6.5, by); x.lineTo(bx + lean, by - hgt); x.lineTo(bx + 6.5, by); x.closePath(); x.fill();
    x.strokeStyle = 'rgba(8,10,14,.6)'; x.lineWidth = 0.9; x.stroke();
  }
  // snow lying on it, and slabs riding up its front
  x.fillStyle = 'rgba(236,243,250,.9)';
  for (let i = 0; i < 26; i++) { const t = r() * 2 - 1; x.beginPath(); x.ellipse(t * GIANT.wide / 2 * 0.94, -hump(t) * (0.25 + r() * 0.6), 5 + r() * 9, 2 + r() * 3, r() * 0.6 - 0.3, 0, 7); x.fill(); }
  for (let i = 0; i < 22; i++) { const sx = (r() * 2 - 1) * W / 2 * 0.95, sy = -r() * 16, s = 5 + r() * 9, a = r() * 3; x.save(); x.translate(sx, sy); x.rotate(a); x.fillStyle = i % 3 ? '#f3f8fc' : '#cfdbe8'; x.fillRect(-s, -s * 0.45, s * 2, s * 0.9); x.strokeStyle = 'rgba(90,112,140,.6)'; x.lineWidth = 0.7; x.strokeRect(-s, -s * 0.45, s * 2, s * 0.9); x.restore(); }
  const out = document.createElement('canvas'); out.width = W * PX; out.height = H * PX;
  const o = out.getContext('2d'); o.imageSmoothingEnabled = true; o.imageSmoothingQuality = 'high'; o.drawImage(big, 0, 0, out.width, out.height);
  pic = { c: out, w: W, h: H, foot: H - 14 };
}
export const warmGiant = () => { if (!pic) build(); };      // (before the ride starts: raid/sleds.js rideReady)
// flat on the snow: everything behind it is torn up, from one edge of the screen to the other
function drawFlat(m) {
  if (m.vig) { drawSwellingTrail(m); return; }
  if (m.under > 0.5) return;
  const top = m.y - 6, bottom = cam.y + VH + 40; if (top > bottom) return;
  ctx.fillStyle = 'rgba(46,62,88,.62)'; ctx.fillRect(cam.x - 30, top, VW + 60, bottom - top);
  ctx.fillStyle = 'rgba(226,236,246,.5)';
  for (let i = 0; i < 60; i++) {
    const sx = cam.x + ((i * 173.3 + Math.floor(top / 400) * 31) % (VW + 60)) - 30, sy = top + 14 + ((i * 97.7) % Math.max(40, bottom - top));
    if (sy > bottom) continue;
    ctx.save(); ctx.translate(sx, sy); ctx.rotate(i * 1.3); ctx.fillRect(-9 - (i % 4) * 3, -5, 18 + (i % 4) * 6, 10); ctx.restore();
  }
  // the furrow's ragged leading edge
  ctx.fillStyle = 'rgba(244,249,253,.85)'; ctx.beginPath(); ctx.moveTo(cam.x - 30, top + 12);
  for (let x = cam.x - 30; x <= cam.x + VW + 30; x += 22) ctx.lineTo(x, top - 6 - Math.abs(Math.sin(x * 0.045 + m.wob * 3)) * 9);
  ctx.lineTo(cam.x + VW + 30, top + 12); ctx.closePath(); ctx.fill();
}
function drawUpright(m, shape, put) {
  if (m.vig) { put(m.y, () => drawSwelling(m.x, m.y, m.vk, 1.45)); return; }
  if (m.y - 200 > cam.y + VH || m.under >= 1) return;
  if (!pic) build();
  put(m.y, () => {
    const rise = (0.92 + Math.sin(m.wob * 2.4) * 0.05) * (1 - 0.95 * (m.under || 0)), w = pic.w, h = pic.h * rise;
    ctx.drawImage(pic.c, m.x - w / 2 + Math.sin(m.wob * 1.3) * 3, Y(m.y) - pic.foot * rise, w, h);
  });
}
export const giant = {
  id: 'giant', name: 'Giant leviathan',
  spawn, update,
  isAttacking: () => true, isChasing: () => false, isAfterYou: () => true,
  headR: 1, noWalls: true,          // buildings do not stop it (monsters/index.js): it flattens them (raidCrush)
  daze() {}, calm() {}, standDown() {}, snapAt() {},
  marker: m => m.vig ? { x: m.x, y: m.y, color: '#7a0f0a', letter: '!', id: 'giant', danger: true, alert: true } : G.raid && G.raid.strike ? { x: G.raid.strike.wx, y: G.raid.strike.wy, color: '#7a0f0a', letter: '!', id: 'giant', danger: true, alert: true } : ({ x: clamp(G.player.x, m.x - GIANT.wide / 2, m.x + GIANT.wide / 2), y: m.y, color: '#7a0f0a', letter: '!', id: 'giant', danger: true, alert: true }),
  shape: () => null, drawTrail() {}, drawFlat, drawUpright, drawTag() {},
  drawCatch: j => G.raid && G.raid.strike && G.raid.strike.got ? null : MONSTERS.leviathan.drawCatch(j)
};
MONSTERS.giant = giant;
