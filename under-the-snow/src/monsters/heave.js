// THE SNOW GIVES IT AWAY: what stands where the red circles stood (core/look.js). Where a monster is about to come up the crust
// breaks in a patch as wide as its strike, cracks run out of it, the snow swells and chunks of it jump; round the head of one that
// is after you and close, the crust breaks too. The pictures are the giant's (raid/breach.js), small.
// It is laid down twice: with everything else on the snow, and faintly again over the night, in the same place, so in your light it
// looks the same and out of it you still see broken snow by the moon. Only the snow: no monster has a light of its own.
// Each kind of monster says what it is doing to the snow with `warn(m)`: a list of { x, y, r (how wide the danger is), k (0..1 how
// far on), up (0..1 how much it swells), seed }.
import { clean } from '../core/look.js';
import { G } from '../core/state.js';
import { clamp } from '../core/util.js';
import { Y, ctx, vis } from '../core/view.js';
import { MONSTERS } from '../registry.js';
import { groundPics } from '../raid/breach.js';

export const MOON = 0.44;            // how strongly it shows again over the dark
const under = q => Math.hypot(G.player.x - q.x, G.player.y - q.y) < q.r;        // you are standing on it: your own light is on it, and you are not to be hidden by it
let list = [];
export function heaves() {
  list = [];
  if (!clean() || G.mode !== 'play' || (G.raid && G.raid.cine)) return list;
  for (const m of G.beasts) { const w = MONSTERS[m.type].warn; if (w) for (const q of w(m)) if (q && q.k > 0 && vis(q.x, q.y, 90)) list.push(q); }
  return list;
}
export function drawHeavesFlat(alpha = 1) {
  if (!list.length) return;
  const { crack, crust } = groundPics();
  for (const q of list) {
    if (alpha < 1 && under(q)) continue;
    const k = clamp(q.k, 0, 1), jolt = Math.sin(G.t * 41 + q.x) * 0.7 * k;
    ctx.save(); ctx.translate(q.x + jolt, q.y); ctx.rotate((q.seed || 0) * 1.7);
    ctx.globalAlpha = alpha * Math.min(1, 0.35 + k); const c = q.r * 3.7 * (0.55 + 0.45 * k); ctx.drawImage(crack, -c / 2, -c / 2, c, c);
    if (q.up || alpha === 1) { ctx.globalAlpha = alpha * Math.min(1, 0.45 + 0.75 * k); const w = q.r * 2.16; ctx.drawImage(crust, -w / 2, -w / 2, w, w); }        // (not over the back of one that is in it)
    ctx.restore();
  }
}
function up(q, alpha) {
  const { mound } = groundPics(), k = clamp(q.k, 0, 1), gy = Y(q.y), n = q.up ? 9 : 6;
  if (q.up) {
    // (standing on it, it lifts round your feet and not over your head)
    const near = under(q) ? 0.4 : 1, w = q.r * 2.05, h = q.r * 1.5 * q.up * (0.35 + 0.65 * k) * near * (1 + Math.sin(G.t * 27) * 0.06);
    ctx.globalAlpha = alpha; ctx.drawImage(mound, q.x - w / 2 + Math.sin(G.t * 33) * 0.8 * k, gy - h * 0.86, w, h);
  }
  // chunks of crust hopping, each on its own beat, higher as it comes
  for (let i = 0; i < n; i++) {
    const t = (G.t * (2.1 + (i % 3) * 0.35) + i * 0.37 + (q.seed || 0)) % 1, a = i * 2.4 + (q.seed || 0), r = q.r * (0.45 + (i * 37 % 60) / 100), hop = Math.sin(t * Math.PI) * (7 + 15 * k) * (0.6 + (i % 4) * 0.2), s = (2 + (i * 53 % 5) * 0.45) * (0.7 + 0.5 * k);
    const x = q.x + Math.cos(a) * r * (1 + t * 0.25), y = gy + Math.sin(a) * r * 0.62 * (1 + t * 0.25);
    ctx.globalAlpha = alpha * 0.4; ctx.fillStyle = '#33486b'; ctx.fillRect(x - s, y - s * 0.3, s * 2, s * 0.8);
    ctx.globalAlpha = alpha; ctx.save(); ctx.translate(x, y - hop); ctx.rotate(t * 5 + i); ctx.fillStyle = '#8fa6c6'; ctx.fillRect(-s, -s * 0.5, s * 2, s * 1.3); ctx.fillStyle = '#f6fafe'; ctx.fillRect(-s, -s * 0.8, s * 2, s * 1.1); ctx.restore();
  }
  ctx.globalAlpha = 1;
}
export function drawHeavesUp(put) { for (const q of list) put(under(q) ? Math.min(q.y, G.player.y - 1) : q.y + 1, () => up(q, 1)); }
export function drawHeavesMoon() { for (const q of list) if (!under(q)) up(q, MOON); }
export { list as heaveList };
