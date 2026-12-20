// Trees and rocks: landmarks, nothing more.
import { G } from '../core/state.js';
import { Y, ctx, vis } from '../core/view.js';

// A pine tree or a rock: something to walk past, so you can tell you're moving.
export function drawScenery(o) {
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
  for (const o of G.scenery) if (vis(o.x, o.y, 40)) {
    const cx = o.x + 7 * o.s, cy = o.y + 5 * o.s, rx = (o.rock ? 14 : 15) * o.s;
    ctx.moveTo(cx + rx * Math.cos(0.3), cy + rx * Math.sin(0.3)); ctx.ellipse(cx, cy, rx, 7 * o.s, 0.3, 0, 7);
  }
  ctx.fill();
}

export function drawSceneryUp(put) {
  for (const o of G.scenery) if (vis(o.x, o.y, 70)) put(o.y, () => drawScenery(o));
}
