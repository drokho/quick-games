// The frame loop, and stopping the game while it's hidden.
import { onPause, onResume } from '../run.js';
import { AC } from './audio.js';
import { inp } from './input.js';
import { msgs, pumpMsgs } from './messages.js';
import { draw } from './render.js';
import { uiOpen, uiTick } from './settings.js';
import { update } from '../level.js';

// The game stops while it's hidden or RUN covers it, and picks up where it left off.
export let paused = false;
export function setPaused(on) {
  if (paused === on) return;
  paused = on; inp.active = false; inp.keys.clear();
  if (AC) (on || msgs.open ? AC.suspend() : AC.resume()).catch(() => {});
}

let lastT = performance.now();
export function resetClock() { lastT = performance.now(); }

export function frame(now) {
  const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
  if (!paused) {
    pumpMsgs();
    // a message card stops everything: the picture stays up, nothing moves
    // (so do the pause menu, the settings and the layout editor)
    uiTick();
    if (!msgs.open && !uiOpen()) for (let i = Math.max(1, window.__test.speed | 0); i > 0 && !msgs.open; i--) { update(dt); pumpMsgs(); }
    draw();
  }
  requestAnimationFrame(frame);
}

export function startLoop() {
onPause(() => setPaused(true));
onResume(() => setPaused(false));
document.addEventListener('visibilitychange', () => setPaused(document.hidden));
requestAnimationFrame(frame);
}
