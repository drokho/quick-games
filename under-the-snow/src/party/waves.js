// SOUND WAVES: the noise you make, drawn as ripples spreading over the snow from your feet. Always on.
// They are driven by the same numbers the monsters hear (monsters/noise.js), so the picture is honest:
//   - how OFTEN a ripple leaves you and how FAST it travels both rise with how loud you are;
//   - each ripple travels out to the distance that sound can be heard from, and fades to nothing there,
//     so the outer edge of the ripples is how far your noise carries;
//   - creeping (or standing still, or being indoors) makes no noise, so there are no ripples at all.
// Digging, a thrown noisemaker and the way out's loud job make their own ripples from where they are.
import { G } from '../core/state.js';
import { clamp, lerp } from '../core/util.js';
import { ctx } from '../core/view.js';
import { hearRange, jobNoise, lureNoise } from '../monsters/noise.js';
import { DIG_HEAR } from '../world/bumps.js';
import { partyShows } from './train.js';

export const WAVES = {
  style: 'rings',            // 'rings', 'arcs' (broken rings) or 'off'
  gapQuiet: 1.0, gapLoud: 0.3, gapBoost: 0.22,      // seconds between ripples: just above a creep / a full walk / a speed boost
  speedQuiet: 62, speedLoud: 250, speedBoost: 330,   // how fast a ripple travels (ground units a second)
  dig: { gap: 0.32, speed: 95 }, lure: { gap: 0.26, speed: 340 }, job: { gap: 0.45, speed: 430 }
};
const N = 48;
const pool = [];
for (let i = 0; i < N; i++) pool.push({ on: false, x: 0, y: 0, r: 0, max: 0, v: 0, a: 0, hot: false, rot: 0 });
let tYou = 0, tDig = 0, tLure = 0, tJob = 0, next = 0, spin = 0;

function emit(x, y, max, v, a, hot) {
  const w = pool[next]; next = (next + 1) % N;
  w.on = true; w.x = x; w.y = y; w.r = 6; w.max = max; w.v = v; w.a = a; w.hot = hot; w.rot = (spin += 0.9);
}
export function clearWaves() { for (const w of pool) w.on = false; tYou = tDig = tLure = tJob = 0; }

// is a monster that hunts by sound inside this much noise?
function heard(x, y, range) {
  for (const b of G.beasts) if (b.type === 'leviathan' && !b.gone && Math.hypot(b.x - x, b.y - y) < range) return true;
  return false;
}

export function updateWaves(dt) {
  if (G.mode === 'play' && WAVES.style !== 'off') {
    const p = G.player;
    if (G.loud > 0) {
      const boost = G.boost > 0, L = G.loud, range = hearRange(L);
      tYou -= dt;
      if (tYou <= 0) {
        tYou = boost ? WAVES.gapBoost : lerp(WAVES.gapQuiet, WAVES.gapLoud, L);
        emit(p.x, p.y, range, boost ? WAVES.speedBoost : lerp(WAVES.speedQuiet, WAVES.speedLoud, L), lerp(0.3, 0.62, L), heard(p.x, p.y, range));
      }
    } else tYou = Math.min(tYou, 0.08);       // silent: nothing leaves you (what is already out there fades on its way)
    if (G.digging && !G.inside) {
      tDig -= dt;
      if (tDig <= 0) { tDig = WAVES.dig.gap; emit(p.x, p.y, DIG_HEAR, WAVES.dig.speed, 0.5, heard(p.x, p.y, DIG_HEAR)); }
    } else tDig = 0;
    const lure = lureNoise();
    if (lure) { tLure -= dt; if (tLure <= 0) { tLure = WAVES.lure.gap; emit(lure.x, lure.y, lure.range, WAVES.lure.speed, 0.5, false); } } else tLure = 0;
    const job = jobNoise();
    if (job) { tJob -= dt; if (tJob <= 0) { tJob = WAVES.job.gap; emit(job.x, job.y, job.range, WAVES.job.speed, 0.55, false); } } else tJob = 0;
  }
  for (const w of pool) if (w.on) { w.r += w.v * dt; if (w.r >= w.max) w.on = false; }
}

// THE SCIENTIST'S INSTRUMENTS: a ring round each leviathan at the distance it would hear you from.
// While you are making a noise that is how far this noise carries (step inside the ring, or let
// the ring reach you, and you are heard: it turns red). While you are silent it is a faint dashed
// ring at the distance a full walk would be heard from, so you can see how close a walk can take you.
function drawHearRings() {
  if (G.mode !== 'play' || !partyShows('hearRing')) return;
  const p = G.player, loud = G.loud > 0, want = hearRange(loud ? G.loud : 1);
  for (const b of G.beasts) {
    if (b.type !== 'leviathan') continue;
    b.hearShown = b.hearShown ? b.hearShown + (want - b.hearShown) * 0.12 : want;
    const inside = loud && Math.hypot(b.x - p.x, b.y - p.y) < b.hearShown;
    ctx.lineWidth = inside ? 3 : 2;
    ctx.strokeStyle = inside ? 'rgba(196,62,48,.6)' : loud ? 'rgba(18,130,122,.5)' : 'rgba(18,130,122,.28)';
    ctx.setLineDash(loud ? [14, 7] : [5, 11]);
    ctx.beginPath(); ctx.arc(b.x, b.y, b.hearShown, 0, 6.2832); ctx.stroke();
  }
  ctx.setLineDash([]);
}

// flat on the snow (the squashed ground pass), under everything that stands up
export function drawWaves() {
  drawHearRings();
  if (WAVES.style === 'off') return;
  const arcs = WAVES.style === 'arcs';
  for (const w of pool) {
    if (!w.on) continue;
    const k = w.r / w.max;
    // bright as it leaves you, fading to nothing as it reaches the edge of where it can be heard
    const a = w.a * clamp(w.r / 14, 0, 1) * (1 - k) * (1 - k * k * 0.5) * 1.35;
    if (a < 0.03) continue;
    ctx.lineWidth = 2.6 - 1.2 * k;
    ctx.strokeStyle = w.hot ? `rgba(196,62,48,${a})` : `rgba(44,84,150,${a})`;
    ctx.beginPath();
    if (arcs) { for (let i = 0; i < 3; i++) { const s = w.rot + i * 2.094; ctx.moveTo(w.x + Math.cos(s) * w.r, w.y + Math.sin(s) * w.r); ctx.arc(w.x, w.y, w.r, s, s + 1.45); } }
    else ctx.arc(w.x, w.y, w.r, 0, 6.2832);
    ctx.stroke();
    // a thin pale crest just inside it, so it reads as a ripple on the snow and not a drawn line
    // (only on the near ones: far out it can't be seen, and a big circle is the dear part of this)
    if (k > 0.35) continue;
    ctx.lineWidth = 1.2; ctx.strokeStyle = `rgba(255,255,255,${Math.min(1, a * 1.5)})`;
    ctx.beginPath();
    if (arcs) { for (let i = 0; i < 3; i++) { const s = w.rot + i * 2.094; ctx.moveTo(w.x + Math.cos(s) * (w.r - 2.6), w.y + Math.sin(s) * (w.r - 2.6)); ctx.arc(w.x, w.y, Math.max(1, w.r - 2.6), s, s + 1.45); } }
    else ctx.arc(w.x, w.y, Math.max(1, w.r - 2.6), 0, 6.2832);
    ctx.stroke();
  }
}
