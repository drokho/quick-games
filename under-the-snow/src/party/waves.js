// THE OLD LOOK's SOUND WAVES (core/look.js): not drawn since 29 Dec 2026, kept for comparing in the test build.
// SOUND WAVES: the noise you make, drawn as ripples spreading over the snow from your feet.
// They are driven by the same numbers the monsters hear (monsters/noise.js), so the picture is honest:
//   - how OFTEN a ripple leaves you and how FAST it travels both rise with how loud you are;
//   - each ripple travels out to the distance that sound can be heard from, and fades to nothing there,
//     so the outer edge of the ripples is how far your noise carries;
//   - creeping (or standing still, or being indoors) makes no noise, so there are no ripples at all.
// Digging, a thrown noisemaker and the way out's loud job make their own ripples from where they are.
import { clean } from '../core/look.js';
import { G } from '../core/state.js';
import { clamp, lerp } from '../core/util.js';
import { ctx } from '../core/view.js';
import { hearRange, jobNoise, lureNoise } from '../monsters/noise.js';
import { DIG_HEAR } from '../world/bumps.js';
import { waiting } from '../raid/vigil.js';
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
  if (G.mode === 'play' && WAVES.style !== 'off' && !clean()) {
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
export function drawHearRings() {
  if (clean() || G.mode !== 'play' || waiting() || !partyShows('hearRing')) return;      // (nothing out there is listening for you while you wait for the pickup: raid/vigil.js)
  const p = G.player, loud = G.loud > 0, want = hearRange(loud ? G.loud : 1);
  for (const b of G.beasts) {
    if (b.type !== 'leviathan') continue;
    b.hearShown = b.hearShown ? b.hearShown + (want - b.hearShown) * 0.12 : want;
    const inside = loud && Math.hypot(b.x - p.x, b.y - p.y) < b.hearShown;
    ctx.lineWidth = inside ? 3 : 2;
    ctx.strokeStyle = inside ? 'rgba(232,84,66,.75)' : loud ? 'rgba(70,200,186,.6)' : 'rgba(70,200,186,.36)';   // (bright enough to read in the dark)
    ctx.setLineDash(loud ? [14, 7] : [5, 11]);
    ctx.beginPath(); ctx.arc(b.x, b.y, b.hearShown, 0, 6.2832); ctx.stroke();
  }
  ctx.setLineDash([]);
}

// Flat on the snow (the squashed ground pass), drawn over the night's dark so they show in it.
// Each ripple is a soft swell, not a line: a wide band that is strongest along its middle and
// fades to nothing either side (four strokes of the same circle, each narrower than the last),
// widening as it travels and fading out where the sound stops carrying. A mid blue reads on lit
// snow and in the dark alike; red means a leviathan is inside this noise.
const BAND = [1, 0.74, 0.5, 0.27];
// (`ctx` here is the night's own small canvas, core/night.js: they are wide and soft, and the one copy of the night to the screen
// carries them. The sharp rings of the scientist's instruments are drawn on the screen: drawHearRings)
export function drawWaves(ctx) {
  if (WAVES.style === 'off' || clean()) return;
  const arcs = WAVES.style === 'arcs';
  ctx.lineCap = 'butt';
  for (const w of pool) {
    if (!w.on) continue;
    const k = w.r / w.max;
    // strongest as it leaves you, gone by the edge of where it can be heard
    const a = w.a * clamp(w.r / 18, 0, 1) * (1 - k) * (1 - k * k * 0.5) * 0.0425;   // (a quarter as strong as first shipped: the owner asked twice for them to be more see-through; do not raise it)
    if (a < 0.006) continue;
    const wide = Math.min(w.r * 1.4, 16 + 38 * k);
    ctx.strokeStyle = w.hot ? `rgba(226,84,66,${a})` : `rgba(126,168,232,${a})`;
    for (const b of BAND) {
      if (b < 0.3 && k > 0.7) continue;             // (far out the swell is too faint for its core to matter)
      ctx.lineWidth = wide * b;
      ctx.beginPath();
      if (arcs) { for (let i = 0; i < 3; i++) { const s = w.rot + i * 2.094; ctx.moveTo(w.x + Math.cos(s) * w.r, w.y + Math.sin(s) * w.r); ctx.arc(w.x, w.y, w.r, s, s + 1.45); } }
      else ctx.arc(w.x, w.y, w.r, 0, 6.2832);
      ctx.stroke();
    }
  }
}
