// Trees and rocks. They are solid: nobody walks through a trunk or a rock, you go round.
// (The monsters travel under the snow, so they pass straight underneath.)
import { G } from '../core/state.js';
import { drawGenExact, genHas, genMeta, genNumbers } from './gen.js';
import { Y, ctx, vis } from '../core/view.js';

// What you bump into is the trunk at the foot of a tree, or the rock's base: never the branches,
// so there is always room to pass between two trees (world/map.js keeps GAP between any two).
export const BODY_R = 5;             // half the width of a person, for bumping into things
export const GAP = 30;               // the least clear snow between any two trees or rocks
export const solidR = o => o.r || (o.rock ? 10.5 : 5.5) * o.s;
// The big outcrops of the escape (raid/slope.js): half the width and half the depth of the foot of each. Their pictures are
// modelled and lit by art/outcrops.py, seen from the game's own angle; `up` in meta.json is how far the picture goes on below the middle of the foot.
export const CRAGS = [{ a: 112, b: 56 }, { a: 78, b: 52 }, { a: 168, b: 52 }];
const CRAG_TALL = [215, 240, 165];      // how far behind one (on the ground) someone is still hidden by it
function drawCrag(o) {
  const n = 'crag' + o.crag, m = genNumbers(n), c = CRAGS[o.crag - 1], flip = o.v > 0, p = G.player;
  // you behind it: it goes thin, more the further in behind it you are
  const dy = o.y - p.y, k = p.gone || dy < 0 ? 0 : Math.min(1, dy / 30, (CRAG_TALL[o.crag - 1] - dy) / 40, (c.a + 34 - Math.abs(p.x - o.x)) / 34);
  if (k > 0) ctx.globalAlpha = 1 - 0.55 * k;
  if (!drawGenExact(n, o.x, Y(o.y), m.wide, flip, m.up)) {
    ctx.fillStyle = '#5f6c7d'; ctx.beginPath(); ctx.moveTo(o.x - c.a, Y(o.y) + 12); ctx.lineTo(o.x - c.a * 0.5, Y(o.y) - 80); ctx.lineTo(o.x + c.a * 0.2, Y(o.y) - 110); ctx.lineTo(o.x + c.a, Y(o.y) + 12); ctx.ellipse(o.x, Y(o.y) + 8, c.a, c.b * 0.6, 0, 0, Math.PI); ctx.fill();
    ctx.fillStyle = '#f6f9fc'; ctx.beginPath(); ctx.ellipse(o.x - c.a * 0.1, Y(o.y) - 92, c.a * 0.45, 18, -0.1, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
}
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

// The photographed trees and rocks (world/gen.js). Which one a tree or rock is comes from its own
// `v` (set when the map is made, and saved with it), so it is the same one every frame and after a
// reload. Three in four trees are snow-loaded spruce and pine; the rest are dead, bare ones.
const PINES = ['tree1', 'tree2', 'tree3', 'tree4'], DEAD = ['tree5', 'tree6', 'tree7', 'tree8'];
const ROCKS = ['rock1', 'rock2', 'rock3', 'rock4'];
const ROCK_W = { rock1: 31, rock2: 21, rock3: 33, rock4: 30 };      // how wide each is drawn (x its size), to sit on its solid base
function drawSceneryGen(o) {
  const v = o.v == null ? (o.x * 0.618 + o.y * 0.382) % 1 : o.v, pick = Math.floor(v * 1000);
  // (sizes go in steps of a twelfth, so a picture reduced for one tree serves every tree near its size)
  const x = o.x, gy = Y(o.y), s = Math.round(o.s * 12) / 12, flip = pick % 2 === 1;
  if (o.rock) { const n = ROCKS[(pick >> 1) % 4]; return drawGenExact(n, x, gy, ROCK_W[n] * s, flip, 3.5 * s); }
  const dead = (pick >> 1) % 4 === 3, n = (dead ? DEAD : PINES)[(pick >> 3) % 4];
  if (!genHas(n)) return false;
  // someone standing just behind a tree: let them show through it
  const p = G.player, behind = p && !p.gone && p.y < o.y && o.y - p.y < 64 * s && Math.abs(p.x - x) < 15 * s;
  if (behind) ctx.globalAlpha = 0.5;
  const m = genMeta(n);
  drawGenExact(n, x, gy, (dead ? 62 : 72) * s * m.w / m.h, flip, 1.5 * s);
  if (behind) ctx.globalAlpha = 1;
  return true;
}

// A pine tree or a rock.
export function drawScenery(o) {
  if (drawSceneryGen(o)) return;
  const x = o.x, gy = Y(o.y), s = o.s;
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
  for (const o of G.scenery) if (!o.hide && vis(o.x, o.y, o.crag ? 260 : 40)) {
    if (o.crag) { const c = CRAGS[o.crag - 1]; ctx.moveTo(o.x + 46 + c.a * 1.04, o.y + 14); ctx.ellipse(o.x + 46, o.y + 14, c.a * 1.04, c.b * 1.12, 0, 0, 7); continue; }
    const cx = o.x + 7 * o.s, cy = o.y + 5 * o.s, rx = (o.rock ? 14 : 15) * o.s;
    ctx.moveTo(cx + rx * Math.cos(0.3), cy + rx * Math.sin(0.3)); ctx.ellipse(cx, cy, rx, 7 * o.s, 0.3, 0, 7);
  }
  ctx.fill();
}

export function drawSceneryUp(put) {
  for (const o of G.scenery) if (!o.hide && vis(o.x, o.y, o.crag ? 260 : 70)) put(o.y, () => (o.crag ? drawCrag(o) : drawScenery(o)));
}
