// Trees and rocks. They are solid: nobody walks through a trunk or a rock, you go round.
import { GEN, genOn } from './gen-sprites.js';
// (The monsters travel under the snow, so they pass straight underneath.)
import { G } from '../core/state.js';
import { Y, ctx, vis } from '../core/view.js';

// What you bump into is the trunk at the foot of a tree, or the rock's base: never the branches,
// so there is always room to pass between two trees (world/map.js keeps GAP between any two).
export const BODY_R = 5;             // half the width of a person, for bumping into things
export const GAP = 30;               // the least clear snow between any two trees or rocks
export const solidR = o => (o.rock ? 10.5 : 5.5) * o.s;
// Keeps `q` ({x, y}) out of every tree and rock. (vx, vy) is the way it was heading (a unit
// vector, or 0, 0) and `step` how far it meant to go: walked into head-on, it slips round the side
// it is leaning toward, so nobody stands pushing against a trunk. Returns true if anything was hit.
export function clearOfScenery(q, r, vx, vy, step) {
  let hit = false;
  for (const o of G.scenery) {
    const R = solidR(o) + r, dx = q.x - o.x, dy = q.y - o.y;
    if (dx >= R || dx <= -R || dy >= R || dy <= -R) continue;
    const d = Math.hypot(dx, dy);
    if (d >= R) continue;
    hit = true;
    const nx = d > 0.01 ? dx / d : -(vx || 0) || 1, ny = d > 0.01 ? dy / d : -(vy || 0);
    q.x = o.x + nx * R; q.y = o.y + ny * R;
    if ((vx || vy) && vx * nx + vy * ny < -0.6) {
      const tx = -ny, ty = nx, s = vx * tx + vy * ty >= 0 ? 1 : -1;
      q.x += tx * s * step * 0.7; q.y += ty * s * step * 0.7;
    }
  }
  return hit;
}
// (map making) would a tree or rock here leave GAP of clear snow to every other one?
export const sceneryFits = o => G.scenery.every(s => Math.abs(s.x - o.x) > 80 || Math.abs(s.y - o.y) > 80 || Math.hypot(s.x - o.x, s.y - o.y) >= solidR(s) + solidR(o) + GAP);

// A pine tree or a rock.
export function drawScenery(o) {
  const x = o.x, gy = Y(o.y), s = o.s;
  if (genOn(o.rock ? 'rock' : 'tree')) {
    const im = GEN[o.rock ? 'rock' : 'tree'], w = (o.rock ? 30 : 30) * s, h = w * im.naturalHeight / im.naturalWidth;
    ctx.drawImage(im, x - w / 2, gy - h + (o.rock ? 3 * s : 1), w, h); return;
  }
  if (o.rock) {
    ctx.fillStyle = '#7b8898'; ctx.beginPath(); ctx.ellipse(x, gy - 6 * s, 13 * s, 9 * s, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#5f6c7d'; ctx.beginPath(); ctx.ellipse(x + 4 * s, gy - 4 * s, 9 * s, 6 * s, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#f6f9fc'; ctx.beginPath(); ctx.ellipse(x - 2 * s, gy - 11 * s, 10 * s, 4.5 * s, -0.1, 0, 7); ctx.fill();
    return;
  }
  ctx.fillStyle = '#4b3a2c'; ctx.fillRect(x - 2.2 * s, gy - 10 * s, 4.4 * s, 10 * s);
  for (let i = 0; i < 3; i++) {
    const by = gy - (7 + i * 13) * s, w = (17 - i * 4) * s, h = 19 * s;
    ctx.fillStyle = i % 2 ? '#2c5a47' : '#24503f';
    ctx.beginPath(); ctx.moveTo(x - w, by); ctx.lineTo(x, by - h); ctx.lineTo(x + w, by); ctx.fill();
    ctx.fillStyle = '#f4f8fb';                                  // snow lying on the branches
    ctx.beginPath(); ctx.moveTo(x - w * 0.62, by - h * 0.38); ctx.lineTo(x, by - h); ctx.lineTo(x + w * 0.3, by - h * 0.7); ctx.lineTo(x - w * 0.1, by - h * 0.52); ctx.fill();
  }
}

export function drawSceneryShadows() {
  ctx.fillStyle = 'rgba(52,74,108,.22)';
  ctx.beginPath();      // one shape for all of them, filled once
  for (const o of G.scenery) if (vis(o.x, o.y, 40)) {
    const cx = o.x + 7 * o.s, cy = o.y + 5 * o.s, rx = (o.rock ? 14 : 15) * o.s;
    ctx.moveTo(cx + rx * Math.cos(0.3), cy + rx * Math.sin(0.3)); ctx.ellipse(cx, cy, rx, 7 * o.s, 0.3, 0, 7);
  }
  ctx.fill();
}

export function drawSceneryUp(put) {
  for (const o of G.scenery) if (vis(o.x, o.y, 70)) put(o.y, () => drawScenery(o));
}
