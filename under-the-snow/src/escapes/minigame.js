// DOING THE JOB YOURSELF. When the person who should do an escape's loud job (the mechanic and the
// helicopter) has been taken, you do it, badly, as a small timing game: a marker sweeps a bar at
// the bottom of the screen and you tap (or press Space) while it's inside the target. A clean hit
// adds progress and is only heard from close by; a miss is a loud clang heard from far off. The
// world keeps going above the bar. Your followers can go out as decoys while you work (tap their
// slot; see party/losses.js), and you can walk away at any time: progress is kept.
//
// It is driven by DATA on the escape's job, so a new escape needs no code here:
//   job: { ..., minigame: { kind: 'timing', prompt: 'Tighten the bolts', hits: 10, zone: 0.22, speed: 1.2 }, selfHarder: 1.5 }
//     kind    only 'timing' exists
//     prompt  what the bar says
//     hits    clean hits an expert would need; you need hits x selfHarder (rounded up)
//     zone    the target's width as a share of the bar for an expert; yours is zone / selfHarder
//     speed   bar lengths the marker crosses a second
// To use it in an escape: call beginJob(job) when the job should start (it sends the performer to
// the job, or starts the minigame if they've been taken, and returns 'performer' or 'self'), and keep
// stepping the job with runJob() from job.js, which hands over to runSelfJob() here by itself.
import { buzz } from '../run.js';
import { sfx } from '../core/audio.js';
import { msgs } from '../core/messages.js';
import { F, G } from '../core/state.js';
import { $, clamp, dist, rand } from '../core/util.js';
import { lost } from '../party/losses.js';
import { WARM_LOSS } from '../party/player.js';
import { member } from '../party/train.js';
import { capName } from '../monsters/names.js';

export const SELF_HARDER = 1.5;      // how much worse you are at the job than the person whose job it is
export const SELF_REACH = 70;        // how close to the job you have to stand to work on it
export const HIT_HEAR = 0.3;         // a clean hit is heard from this share of the job's usual range...
export const HIT_LOUD = 0.5;         // ...for this many seconds
export const MISS_LOUD = 3;          // a miss is heard from the full range for this many seconds
export const MISS_WAIT = 0.4;        // seconds after a miss before you can try again
export const DEFAULT_GAME = { kind: 'timing', prompt: 'Do the job yourself', hits: 10, zone: 0.22, speed: 1.2 };

// Starts an escape's job: the performer goes to it, or, if they've been taken, you do it yourself.
export function beginJob(job) {
  job.started = true;
  const m = member(job.performer);
  if (m && !lost(job.performer)) { m.atJob = true; return 'performer'; }
  job.self = true;
  const g = job.minigame || DEFAULT_GAME, harder = job.selfHarder || SELF_HARDER;
  job.mini = {
    prompt: g.prompt || DEFAULT_GAME.prompt, need: Math.ceil((g.hits || 10) * harder), zone: (g.zone || 0.22) / harder, speed: g.speed || 1.2,
    hits: 0, misses: 0, pos: 0, dir: 1, at: 0.5, wait: 0, active: false, flash: 0
  };
  job.hearFull = job.hear;
  newTarget(job.mini);
  return 'self';
}
function newTarget(m) { m.at = rand(m.zone / 2 + 0.04, 1 - m.zone / 2 - 0.04); }

// One frame of a job you're doing yourself (runJob() in job.js calls this when job.self is set).
// h: the same hooks as runJob: { onPause(first), onTick(), onDone() }
export function runSelfJob(job, dt, h) {
  if (!inited) init();
  const m = job.mini, was = job.paused;
  hooks = h; current = job;
  const by = G.beasts.find(b => !b.fed && dist(b, job) < job.guard);
  job.paused = !!by; job.by = by || null;      // (which monster: the bar and the card name it)
  if (job.paused && !was) { job.pauses++; if (h.onPause) h.onPause(!job.pauseTold, by); job.pauseTold = true; }
  m.near = dist(G.player, job) < (job.reach || SELF_REACH);
  m.active = m.near && !job.paused && F.playing;
  m.wait = Math.max(0, m.wait - dt); m.flash = Math.max(0, m.flash - dt);
  // it only makes a noise around each hit: a little for a clean one, a lot for a miss
  job.loudT = Math.max(0, (job.loudT || 0) - dt);
  job.on = job.loudT > 0;
  if (m.active) {
    // working keeps you warm: standing at the job doesn't cost warmth (waiting for a monster to leave does)
    if (!G.player.moving) G.warm = Math.min(100, G.warm + WARM_LOSS * dt);
    m.pos += m.dir * m.speed * dt;
    if (m.pos > 1) { m.pos = 2 - m.pos; m.dir = -1; } else if (m.pos < 0) { m.pos = -m.pos; m.dir = 1; }
  }
}
let hooks = null, current = null;

// a tap on the bar (or Space)
export function hitMini() {
  const job = current;
  if (!job || !job.self || job.ready || !job.mini.active || job.mini.wait > 0 || msgs.open || G.mode !== 'play') return false;
  const m = job.mini, clean = Math.abs(m.pos - m.at) <= m.zone / 2;
  if (clean) {
    m.hits++; m.flash = 0.25; m.good = true;
    job.done = job.total * m.hits / m.need;
    job.hear = job.hearFull * HIT_HEAR; job.loudT = HIT_LOUD;
    sfx.wrench(); buzz('light');
    if (hooks && hooks.onTick) hooks.onTick();
    newTarget(m);
    if (m.hits >= m.need) {
      job.done = job.total; job.on = false; job.paused = false; job.ready = true; job.loudT = 0; job.hear = job.hearFull; m.active = false;
      if (hooks && hooks.onDone) hooks.onDone();
    }
  } else {
    m.misses++; m.flash = 0.35; m.good = false; m.wait = MISS_WAIT;
    job.hear = job.hearFull; job.loudT = MISS_LOUD;
    sfx.clank(1.6); sfx.snap(); buzz('heavy'); G.shake = Math.max(G.shake, 5);
    G.pops.push({ x: job.x, y: job.y - 30, t: G.t, text: 'CLANG!', long: true });
    G.rings.push({ x: job.x, y: job.y, t: G.t });
  }
  return true;
}

// the bar at the bottom of the screen (called every frame from party/losses.js's HUD sync)
export function syncMini() {
  if (!inited) init();
  const job = G.fix, on = !!(job && job.self && job.started && !job.ready && G.mode === 'play');
  const el = $('mini');
  if (el.hidden === on) el.hidden = !on;
  if (!on) { if (current && (!job || job !== current)) current = null; return; }
  current = job;
  const m = job.mini;
  el.classList.toggle('off', !m.active);
  el.classList.toggle('good', m.flash > 0 && m.good); el.classList.toggle('bad', m.flash > 0 && !m.good);
  $('miniTxt').textContent = job.paused ? `${capName(job.by)} is too close!` : !m.near ? 'Go back to the job to carry on' : m.prompt + ': tap in the green';
  $('miniCount').textContent = m.hits + ' / ' + m.need;
  $('miniZone').style.left = (m.at - m.zone / 2) * 100 + '%'; $('miniZone').style.width = m.zone * 100 + '%';
  $('miniMark').style.left = clamp(m.pos, 0, 1) * 100 + '%';
}

let inited = false;
function init() {
  inited = true;
  $('mini').addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); hitMini(); });
  // Space is a hit while the bar is up (it would otherwise throw a noisemaker; E still throws)
  window.addEventListener('keydown', e => {
    if (e.key !== ' ' || msgs.open || $('mini').hidden) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (!e.repeat) hitMini();
  }, true);
}
