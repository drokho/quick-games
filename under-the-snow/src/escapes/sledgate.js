// THE WAY HOME FROM A SUPPLY RUN: the gate in the base's wall, at the bottom of the map. `G.pad` is the gate.
// There is no job: coming back to it ends the run with whatever you carry (sled/ride.js sees you arrive).
import { clean } from '../core/look.js';
import { sfx } from '../core/audio.js';
import { G } from '../core/state.js';
import { Y, ctx, vis } from '../core/view.js';
import { finish } from '../level.js';
import { drawGen } from '../world/gen.js';
import { gateAt, SLED } from '../sled/ride.js';
import { ESCAPES } from '../registry.js';
import { beginEnding } from './common.js';

const W = 104, STEP = 101, TOWERS = [-190, 190];
const lamps = () => { const g = G.pad; return TOWERS.map(dx => ({ x: g.x + dx, y: g.y + 34 })); };
export const sledgate = {
  id: 'sledgate', name: 'The base gate',
  requires: [], tag: 'B', readyText: '', goText: '',
  winText: 'You brought the snowmobile home.',
  job: { label: '', total: 1, hear: 0, guard: 0, performer: null },
  place: () => gateAt(),
  workSpot: () => G.pad,
  update() {},
  // in through the gate: the machine runs on past the guard post and you are home
  ending: {
    start() { G.method = 'sled'; beginEnding({ x: G.pad.x, y: G.pad.y }, 'Home'); G.safe = 9; },
    update(dt) {
      const e = G.end, s = G.sled, p = G.player, g = G.pad; e.t += dt;
      const q = s.on ? s : p, tx = g.x, ty = g.y + 70, d = Math.hypot(tx - q.x, ty - q.y) || 1, v = (s.on ? 150 : 90) * dt;
      if (d > 4) {
        q.x += (tx - q.x) / d * Math.min(d, v); q.y += (ty - q.y) / d * Math.min(d, v);
        if (s.on) { s.a += Math.atan2(Math.sin(Math.PI / 2 - s.a), Math.cos(Math.PI / 2 - s.a)) * Math.min(1, dt * 5); p.x = s.x; p.y = s.y; }
        else { p.fx = (tx - q.x) / d; p.fy = (ty - q.y) / d; p.moving = true; p.walk += dt * 12; }
      } else p.moving = false;
      if (!e.eng && e.t > 0.3) { e.eng = true; sfx.join(); }
      if (e.t > 1.7) finish(true);
    }
  },
  visible: () => vis(G.pad.x, G.pad.y, 1400),
  marker: () => ({ x: G.pad.x, y: G.pad.y, color: G.sled && G.sled.cabins ? '#f2a516' : '#4a5568', letter: 'B', id: 'pad' }),
  drawFlat() {
    const g = G.pad;
    // trodden snow through the gateway, and the wall's shadow
    ctx.fillStyle = 'rgba(92,120,158,.26)'; ctx.beginPath(); ctx.ellipse(g.x, g.y, 74, 120, 0, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(40,58,92,.3)'; ctx.fillRect(g.x - 1500, g.y + 14, 1440, 12); ctx.fillRect(g.x + 60, g.y + 14, 1440, 12);
    if (G.sled && G.sled.out && G.mode === 'play') {
      const k = (G.t * 0.6) % 1; ctx.strokeStyle = 'rgba(242,165,22,.85)'; ctx.lineWidth = 4; ctx.setLineDash([16, 12]); ctx.lineDashOffset = -G.t * 16; ctx.beginPath(); ctx.arc(g.x, g.y - 20, SLED.gateR - 14, 0, 7); ctx.stroke(); ctx.setLineDash([]); ctx.lineDashOffset = 0;
      if (!clean()) ctx.strokeStyle = `rgba(242,165,22,${0.5 * (1 - k)})`; else return; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(g.x, g.y - 20, SLED.gateR - 14 + k * 50, 0, 7); ctx.stroke();
    }
  },
  drawUpright(put) {
    const g = G.pad;
    for (let i = -14; i <= 14; i++) {
      const x = g.x + i * STEP; if (!vis(x, g.y, 180)) continue;
      put(g.y + (i ? 16 : 22), () => { if (!drawGen(i ? 'wall' : 'gate', i ? x : x + 4, Y(g.y + 20) + 2, W) && i) { ctx.fillStyle = '#5a6472'; ctx.fillRect(x - W / 2, Y(g.y + 20) - 30, W, 30); } });
    }
    for (const q of lamps()) if (vis(q.x, q.y, 200)) put(q.y, () => drawGen('tower', q.x, Y(q.y) + 2, 34));

  }
};
// the floodlights by the gate (core/night.js)
export function gateLights(pool) { const g = G.pad; for (const q of lamps()) { pool(q.x, q.y, 70, 0.6); pool(q.x * 0.5 + g.x * 0.5, g.y - 40, 230, 0.75); } }
ESCAPES.sledgate = sledgate;
