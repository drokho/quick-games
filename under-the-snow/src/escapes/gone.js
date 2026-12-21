// THE WAY OUT HAS GONE. Once you have got out of a level (by its way out or by radio), the
// helicopter, truck or snowmobiles are not there on a later attempt: there is no job and no
// last fight, and you leave by RADIO with whoever you came back for (escapes/radio.js). This
// stands in for the level's own escape on such an attempt (level.js applyLevel, `attempt.noVehicle`):
// it keeps the place (G.pad) and draws what's left there, so the map still makes sense.
import { G } from '../core/state.js';
import { Y, ctx, vis } from '../core/view.js';
import { ESCAPES } from '../registry.js';
import { drawPadFlat } from './helicopter.js';
import { drawGarage, garageShadow } from './garage.js';

const was = () => ESCAPES[G.level.escape.type] || ESCAPES.helicopter;

// where the truck was: the pit it was dug out of, the heap beside it, and its ruts going off down the slope
function truckHole(pd) {
  ctx.fillStyle = 'rgba(250,253,255,.9)'; ctx.beginPath(); ctx.ellipse(pd.x, pd.y + 6, 112, 40, 0, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(92,120,158,.4)'; ctx.beginPath(); ctx.ellipse(pd.x, pd.y + 6, 92, 30, 0, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(52,74,108,.45)'; ctx.beginPath(); ctx.ellipse(pd.x + 3, pd.y + 8, 78, 22, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(92,120,158,.5)'; ctx.lineWidth = 7; ctx.lineCap = 'round';
  for (const off of [-10, 16]) { ctx.beginPath(); ctx.moveTo(pd.x - 40, pd.y + off); ctx.quadraticCurveTo(pd.x - 260, pd.y + off + 20, pd.x - 620, pd.y + off + 150); ctx.stroke(); }
}
function truckHeap(pd) {
  const hx = pd.x + 62, hy = Y(pd.y + 30), r = 34;
  ctx.fillStyle = '#f4f8fb'; ctx.beginPath(); ctx.ellipse(hx, hy - r * 0.2, r, r * 0.45, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(120,145,175,.5)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(hx, hy - r * 0.2, r, r * 0.45, 0, Math.PI, Math.PI * 2); ctx.stroke();
}

export const gone = {
  id: 'gone', name: 'Radio pickup',
  requires: [],
  winText: 'A rescue helicopter pulled you out.',
  goText: 'You have everyone you came for. Call for a pickup with the Radio button, then get to the flare.',
  // (nothing to do here: the job never starts. G.fix still exists because the HUD and the monsters read it.)
  job: { label: '', total: 1, hear: 0, guard: 0, performer: null },
  place: start => was().place(start),
  solid: () => (was().solid ? was().solid() : null),      // the empty garage still stands
  workSpot: () => G.pad,
  update() {},
  ending: { start() {}, update() {} },
  visible: () => vis(G.pad.x, G.pad.y, 700),
  marker: () => null,                                    // no arrow: there is nothing to go to
  drawFlat() {
    const t = G.level.escape.type;
    if (t === 'truck') truckHole(G.pad); else if (t === 'garage') garageShadow(G.pad); else drawPadFlat(G.pad, true);
  },
  drawUpright(put) {
    const t = G.level.escape.type;
    if (t === 'truck') put(G.pad.y + 2, () => truckHeap(G.pad)); else if (t === 'garage') put(G.pad.y - 1, () => drawGarage(true));
  }
};
ESCAPES.gone = gone;
