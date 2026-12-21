// BUILDINGS ARE SOLID TO MONSTERS. Nothing under the snow can pass under a building: every hut
// (people's, supply and fishing huts) and anything the way out says is solid (the garage).
// A monster that runs into one at speed while it's after something BONKS: it stops against the
// wall, sees stars for BONK.daze seconds, lets go of anyone it was dragging, then backs off and
// listens. One that is only prowling slides round the building instead.
// updateMonsters() calls keepOut() for every monster after its own update, so a new kind of
// monster gets this for free. A kind may set `headR` (how wide its head is) and `rams(m)` (true
// while it's going fast enough at something to hurt itself; isAttacking is used if it has none).
import { sfx } from '../core/audio.js';
import { crack, puff } from '../core/fx.js';
import { F, G } from '../core/state.js';
import { K, Y, ctx } from '../core/view.js';
import { dropSeized } from '../party/losses.js';
import { MONSTERS } from '../registry.js';
import { HUT_D, HUT_H, HUT_W } from '../world/buildings.js';

export const BONK = {
  daze: 2.5,      // seconds it sees stars
  cd: 5,          // seconds after that before it can bonk again (it goes round buildings meanwhile)
  fast: 95,       // it has to be moving at least this fast
  square: 0.45,   // ...and hit the wall at least this squarely (1 = head on); a glancing touch slides
  back: 7,        // how far it's knocked back off the wall
  hear: 900       // you hear the thud from this far
};

// every solid footprint on the map: { x, y, hw, hd } (centre and half sizes), plus `hut` for a hut
export function solids() {
  const out = G.huts.map(h => ({ x: h.x, y: h.y, hw: HUT_W / 2, hd: HUT_D / 2, hut: h, top: HUT_H }));
  const s = G.escape && G.escape.solid && G.pad ? G.escape.solid() : null;
  if (s) out.push(s);
  return out;
}
export const headR = m => MONSTERS[m.type].headR || 14;
// moves a point out of every footprint grown by r (to the nearest wall); true if it was moved
export function pushOut(pt, r, list = solids()) {
  let moved = false;
  for (const s of list) {
    const dx = pt.x - s.x, dy = pt.y - s.y, ex = s.hw + r, ey = s.hd + r;
    if (Math.abs(dx) >= ex || Math.abs(dy) >= ey) continue;
    if (ex - Math.abs(dx) < ey - Math.abs(dy)) pt.x = s.x + (dx < 0 ? -1 : 1) * ex; else pt.y = s.y + (dy < 0 ? -1 : 1) * ey;
    moved = true;
  }
  return moved;
}
// is this point under a building?
export const underBuilding = (x, y) => solids().some(s => Math.abs(x - s.x) < s.hw && Math.abs(y - s.y) < s.hd);

// After a monster's own update: (ox, oy) is where its head was before it. Keeps the head out of
// every footprint, and decides between a bonk and sliding round.
export function keepOut(m, ox, oy, dt) {
  const kind = MONSTERS[m.type], R = headR(m), list = solids();
  m.bonkCd = Math.max(0, (m.bonkCd || 0) - dt); m.dodgeT = Math.max(0, (m.dodgeT || 0) - dt);
  if (G.mode !== 'play') return;                 // an ending moves them by script
  // the spots it prowls to are never under a building
  if (m.wp) pushOut(m.wp, R + 8, list);
  if (m.lost) pushOut(m.lost, R + 8, list);
  for (const s of list) {
    const dx = m.x - s.x, dy = m.y - s.y, ex = s.hw + R, ey = s.hd + R;
    if (Math.abs(dx) >= ex || Math.abs(dy) >= ey) continue;
    // the wall it came through: the side it was outside of a moment ago, or else the nearest
    let nx = 0, ny = 0;
    const odx = ox - s.x, ody = oy - s.y;
    if (Math.abs(odx) >= ex) nx = odx < 0 ? -1 : 1;
    else if (Math.abs(ody) >= ey) ny = ody < 0 ? -1 : 1;
    else if (ex - Math.abs(dx) < ey - Math.abs(dy)) nx = dx < 0 ? -1 : 1; else ny = dy < 0 ? -1 : 1;
    const px = m.x, py = m.y;
    const into = -(Math.cos(m.a) * nx + Math.sin(m.a) * ny);        // how squarely it's heading at the wall
    const tx = -ny, ty = nx, along = Math.cos(m.a) * tx + Math.sin(m.a) * ty;
    if (nx) m.x = s.x + nx * ex; else m.y = s.y + ny * ey;
    const rams = kind.rams ? kind.rams(m) : kind.isAttacking(m);
    if (F.playing && !m.fed && m.bonkCd <= 0 && m.sp >= BONK.fast && into > BONK.square && rams) bonk(m, s, nx, ny);
    else if (F.playing && m.bonkCd <= 0 && G.seize && G.seize.b === m) bonk(m, s, nx, ny);   // dragging someone into a wall
    else if (into > 0.05) {
      // going round: it picks a way (the way it's already leaning, or the nearer corner) and keeps to it
      if (m.dodgeT <= 0 || along * m.dodge < -0.5) m.dodge = Math.abs(along) > 0.3 ? Math.sign(along) : (dx * tx + dy * ty >= 0 ? 1 : -1);
      m.dodgeT = 1;
      const go = m.dodge * Math.max(m.sp, 40) * dt;
      if (nx) m.y = oy + ty * go; else m.x = ox + tx * go;
    }
    fixHist(m, px, py);
    return;
  }
}
// its own update has already added this frame's spot to its body and its ridge: move that too
function fixHist(m, px, py) {
  for (const list of [m.hist, m.trail]) {
    const l = list && list[list.length - 1];
    if (l && l.x === px && l.y === py) { l.x = m.x; l.y = m.y; }
  }
}

function bonk(m, s, nx, ny) {
  const p = G.player, near = Math.hypot(p.x - m.x, p.y - m.y) < BONK.hear;
  const cx = m.x, cy = m.y;
  m.x += nx * BONK.back; m.y += ny * BONK.back;
  dropSeized(m);                                  // it lets go of anyone it was dragging
  MONSTERS[m.type].daze(m);
  m.prey = null; m.preyBy = null; m.hunting = false;
  m.bonkT = BONK.daze; m.bonkCd = BONK.daze + BONK.cd; m.bonkA = Math.atan2(ny, nx); m.sp = 0;
  G.bonks = (G.bonks || 0) + 1;
  // the thud, and snow shaken off the roof
  crack(cx, cy, 7, 110); puff(cx, cy, 12, 110, 0.6);
  const roof = s.y + s.hd - (s.top || HUT_H) / K;
  for (let i = 0; i < 14; i++) G.parts.push({ x: s.x + (Math.random() - 0.5) * s.hw * 2, y: roof + Math.random() * 10, vx: (Math.random() - 0.5) * 50, vy: 20 + Math.random() * 60, life: 0.8, max: 0.8, r: 1.5 + Math.random() * 2.2 });
  G.pops.push({ x: cx, y: cy - 30, t: G.t, text: 'BONK!', gold: true, long: true });
  if (near) { sfx.thump(); sfx.clack(); G.shake = Math.max(G.shake, 7); }
}

// While it's seeing stars its own update doesn't run. True if this monster sat this frame out.
export function seeingStars(m, dt) {
  if (!(m.bonkT > 0)) return false;
  m.bonkT -= dt; m.sp = 0;
  m.a = m.bonkA + Math.PI + Math.sin(G.t * 9) * 0.5 * Math.min(1, m.bonkT);      // its head lolls about, facing the wall
  if (m.bonkT <= 0) { m.bonkT = 0; m.a = m.bonkA; }                                // then it turns away from the building
  const dp = Math.hypot(G.player.x - m.x, G.player.y - m.y);
  if (dp < F.near) { F.near = dp; F.nearHunting = false; }
  return true;
}

// the stars going round its head
export function drawBonks() {
  for (const m of G.beasts) {
    if (!(m.bonkT > 0)) continue;
    const k = Math.min(1, m.bonkT * 2), x = m.x, y = Y(m.y) - 30;
    ctx.save(); ctx.globalAlpha = k;
    ctx.strokeStyle = 'rgba(120,84,0,.55)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(x, y, 17, 6, 0, 0, 7); ctx.stroke();
    for (let i = 0; i < 3; i++) {
      const a = G.t * 5 + i * 2.094, sx = x + Math.cos(a) * 17, sy = y + Math.sin(a) * 6;
      ctx.fillStyle = '#ffd23c'; ctx.strokeStyle = '#7a5200'; ctx.lineWidth = 1;
      ctx.beginPath();
      for (let j = 0; j < 10; j++) { const r = j % 2 ? 2.4 : 5.6, b = a * 0.6 + j * 0.6283; j ? ctx.lineTo(sx + Math.cos(b) * r, sy + Math.sin(b) * r) : ctx.moveTo(sx + Math.cos(b) * r, sy + Math.sin(b) * r); }
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  }
}
