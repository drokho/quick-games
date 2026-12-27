// The frame loop, and stopping the game while it's hidden.
import { onPause, onResume } from '../run.js';
import { AC } from './audio.js';
import { inp } from './input.js';
import { msgs, pumpMsgs } from './messages.js';
import { draw } from './render.js';
import { G } from './state.js';
import { setQuality, wasResized } from './view.js';
import { uiOpen, uiTick } from './settings.js';
import { tutHold, tutLive, tutTick } from './tutorial.js';
import { update } from '../level.js';
import { figureCost } from '../party/figure.js';
import { warningOpen } from '../meta/warning.js';

// The game stops while it's hidden or RUN covers it, and picks up where it left off.
export let paused = false;
export function setPaused(on) {
  if (paused === on) return;
  paused = on; inp.active = false; inp.keys.clear();
  if (AC) (on || msgs.open ? AC.suspend() : AC.resume()).catch(() => {});
}

let lastT = performance.now();
export function resetClock() { lastT = performance.now(); }

// One step of the game never covers more than STEP seconds. A slow frame is played as up to
// MAX_STEPS steps, so the game keeps real time down to about 7 frames a second (it used to go
// into slow motion below 20).
const STEP = 0.05, MAX_STEPS = 3;
// The picture's sharpness follows the device. Frame times are averaged over ADAPT_MS of play; if
// the average is over SLOW_MS (under about 45 frames a second) the canvas drops to the next
// entry of QUALITY. If a drop doesn't make frames at least 12% quicker (a screen held at 30
// frames a second, say) it is put back and left alone. A fast device never leaves 1.
const QUALITY = [1, 0.75, 0.6, 0.5], ADAPT_MS = 1500, SLOW_MS = 22;
let qi = 0, qFrom = 0, qSum = 0, qN = 0, qBefore = 0, qLocked = false, qSkip = 0;
export const quality = () => QUALITY[qi];
function adapt(ms) {
  if (qLocked || window.__test.speed > 1) return;
  if (ms > 250) { qSum = qN = 0; return; }           // a hitch or a tab switch: not a measurement
  if (qSkip > 0) { qSkip--; return; }
  qSum += ms; qN++;
  if ((qSum < ADAPT_MS || qN < 12) && !(qN >= 6 && qSum / qN > SLOW_MS * 2.2)) return;      // (hopelessly slow is plain after half a dozen frames)
  const avg = qSum / qN; qSum = qN = 0;
  if (qBefore) {
    if (avg > qBefore * 0.88) { qi = qFrom; qLocked = true; setQuality(QUALITY[qi]); return; }
    qBefore = 0;
  }
  if (avg > SLOW_MS && qi < QUALITY.length - 1) { qBefore = avg; qFrom = qi; qi = Math.min(QUALITY.length - 1, qi + (avg > SLOW_MS * 1.8 ? 2 : 1)); qSkip = 4;      // (a long way short: two steps at once, not three seconds apart)
    setQuality(QUALITY[qi]); }
}
let still = 0;      // frames drawn since the game last stopped for a card or a menu
export function frame(now) {
  // (a frame's own time can be a little BEFORE the clock was last reset, when the page was busy: never step backwards)
  const ms = Math.max(0, now - lastT), dt = Math.min(STEP * MAX_STEPS, ms / 1000); lastT = now;
  if (!paused) {
    pumpMsgs();
    // a message card stops everything: the picture stays up, nothing moves
    // (so do the pause menu, the settings and the layout editor)
    uiTick();
    tutTick();                 // the first play: a hold waiting for its button, and what it has put on the page
    // (and the warning screen at load, and the main menu, which covers the whole screen with its own picture)
    const stopped = msgs.open || uiOpen() || warningOpen() || G.mode === 'title' || tutHold();
    if (!stopped) {
      const n = Math.max(1, Math.ceil(dt / STEP - 1e-6)), h = dt / n;
      for (let i = Math.max(1, window.__test.speed | 0) * n; i > 0 && !msgs.open; i--) { update(h); pumpMsgs(); }
    }
    // Nothing on the canvas changes while the game is stopped, and the map, camp and briefing
    // cover it completely, so it isn't redrawn then (a resize wipes the canvas, so that redraws).
    still = stopped || G.mode === 'meta' ? still + 1 : 0;
    // A shake that was running when the game stopped dies away behind the card (in real time), and
    // the stopped picture is drawn without it: update() isn't running to wind it down, and a card
    // that keeps the picture going would otherwise jitter for as long as it is open.
    if (stopped && G.shake > 0) G.shake = Math.max(0, G.shake - dt * 22);
    if (wasResized() || still < 3 || tutLive()) draw(stopped);   // (a card of the first play that points at a pulsing arrow keeps the picture going)
    // (time spent drawing people's pictures for the first time is not the device's pace: party/figure.js)
    const made = figureCost(); if (!still) adapt(Math.max(1, ms - made));
    if (wasResized()) draw(stopped);      // (a change of sharpness wipes the canvas: without this one frame of bare snow flashed up)
  }
}
// The next frame is asked for BEFORE this one runs, so a frame that throws can't stop the game for good
// (the error still shows in the console).
function tick(now) { requestAnimationFrame(tick); frame(now); }

export function startLoop() {
onPause(() => setPaused(true));
onResume(() => setPaused(false));
document.addEventListener('visibilitychange', () => setPaused(document.hidden));
requestAnimationFrame(tick);
}
