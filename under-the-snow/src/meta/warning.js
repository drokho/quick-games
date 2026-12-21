// The warning screen: the first thing on every load, before the title. Hazard tape, yellow and
// black. It says the game is hard and that any level can be replayed. Nothing runs behind it
// (core/loop.js stops the game while it is up) and no press reaches the game until it is gone.
import './warning.css';
import { resetClock } from '../core/loop.js';

const GUARD_MS = 350;     // presses this soon after it appears are ignored, so a stray touch can't skip it
let node = null, shownAt = 0;

export const warningOpen = () => !!node;

// force: skip the guard (tests)
export function closeWarning(force) {
  if (!node || (!force && performance.now() - shownAt < GUARD_MS)) return false;
  node.remove(); node = null;
  resetClock();           // the time spent reading it is not game time
  return true;
}

// While it is up it takes every key and press. Enter and Space dismiss it; nothing gets through
// to the title screen underneath, so the press that closes it can never also press Start.
function swallow(e) {
  if (!node) return;
  e.stopPropagation();
  if (e.type !== 'keydown' || e.key === 'Tab') return;
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!e.repeat) closeWarning(); }
}

export function initWarning() {
  // The markup is in index.html so it is on screen from the first paint, before the game has loaded.
  node = document.getElementById('warn');
  if (!node) return;
  const ok = document.getElementById('warnOk');
  ok.addEventListener('click', () => closeWarning());
  shownAt = performance.now();
  for (const type of ['keydown', 'keyup', 'pointerdown', 'pointerup', 'mousedown', 'touchstart']) window.addEventListener(type, swallow, true);
  try { ok.focus({ preventScroll: true }); } catch (e) {}

  // Tests: anything a script starts through __test closes the warning first, so the bots'
  // entry points work as before; __ui has the hooks for testing the screen itself.
  const t = window.__test || {};
  for (const k of Object.keys(t)) {
    const d = Object.getOwnPropertyDescriptor(t, k), f = d && d.value;   // (leave the getters alone)
    if (typeof f === 'function') t[k] = (...a) => { closeWarning(true); return f(...a); };
  }
  window.__ui = Object.assign(window.__ui || {}, { warningOpen, skipWarning: () => closeWarning(true) });
}
