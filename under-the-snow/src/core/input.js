// Touch, mouse and keyboard: the stick, the keys, and the buttons on the screen.
import { audioInit } from './audio.js';
import { dismissMsg, msgs } from './messages.js';
import { escKey, fixedStick, setKnob, stickGeom, uiOpen } from './settings.js';
import { G } from './state.js';
import { $, lerp } from './util.js';
import { K, ctx } from './view.js';
import { tutHold, tutKey } from './tutorial.js';
import { begin } from '../level.js';
import { PACE } from '../party/player.js';
import { useDevice, useKit } from '../world/devices.js';
import { useBoost } from '../world/items.js';
import { sledButton } from '../sled/ride.js';
import { STICK_REACH } from './settings.js';
import { buzz } from '../run.js';

// k: how much the layout has scaled the fixed stick (1 for the floating one); fixed: this press is on the fixed stick
export const inp = { active: false, id: null, ax: 0, ay: 0, cx: 0, cy: 0, keys: new Set(), shift: false, k: 1, fixed: false };
// a tick under your thumb as it crosses the edge of the creep zone (with a little slack, so it can't chatter)
let creeping = true;
function edgeTick() {
  const d = Math.hypot(inp.cx - inp.ax, inp.cy - inp.ay) / (inp.k || 1);
  const now = creeping ? d <= PACE.stickQuiet + 3 : d < PACE.stickQuiet - 3;
  if (now !== creeping) { creeping = now; if (G.mode === 'play') buzz('light'); }
}
export const lift = e => { if (e.pointerId === inp.id) { inp.active = false; if (inp.fixed) setKnob(0, 0); } };
export const KEYS = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0], w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0] };

export function initInput() {
window.addEventListener('pointerdown', e => {
  if (e.target.closest && e.target.closest('button')) return;
  if (msgs.open) return;   // a message card is up: nothing in the game takes a press
  if (uiOpen()) return;       // the pause menu, the settings or the layout editor is up
  if (tutHold()) return;      // the first play is waiting for one button (core/tutorial.js)
  if (G.mode === 'title') return;   // the title screen scrolls under your finger; only its Start button (or a key) starts a run
  begin();
  if (fixedStick()) {
    // the fixed stick: only a touch on it moves you, and its centre never follows your thumb
    const g = stickGeom();
    if (!g || Math.hypot(e.clientX - g.cx, e.clientY - g.cy) > g.r * STICK_REACH) return;
    inp.fixed = true; inp.k = g.k; inp.ax = g.cx; inp.ay = g.cy;
    inp.active = true; inp.id = e.pointerId; inp.cx = e.clientX; inp.cy = e.clientY;
    setKnob(inp.cx - inp.ax, inp.cy - inp.ay, inp.k); creeping = true;
    return;
  }
  if (inp.active && !inp.fixed && e.pointerId !== inp.id) return;   // a second finger doesn't take the floating stick from the first
  inp.fixed = false; inp.k = 1;
  inp.active = true; inp.id = e.pointerId;
  inp.ax = inp.cx = e.clientX; inp.ay = inp.cy = e.clientY; creeping = true;
});
window.addEventListener('pointermove', e => {
  if (!inp.active || e.pointerId !== inp.id) return;
  inp.cx = e.clientX; inp.cy = e.clientY;
  edgeTick();
  if (inp.fixed) { setKnob(inp.cx - inp.ax, inp.cy - inp.ay, inp.k); return; }
  // the stick's centre follows a long drag, so turning back is always quick
  const dx = inp.cx - inp.ax, dy = inp.cy - inp.ay, d = Math.hypot(dx, dy), max = PACE.stickFull;
  if (d > max) { inp.ax = inp.cx - dx / d * max; inp.ay = inp.cy - dy / d * max; }
});
window.addEventListener('pointerup', lift);
window.addEventListener('pointercancel', lift);
window.addEventListener('contextmenu', e => e.preventDefault());
window.addEventListener('keydown', e => {
  if (msgs.open) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!e.repeat) dismissMsg(); } return; }
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  // the first play is waiting for one button: only its key does anything
  if (tutHold()) { e.preventDefault(); if (!e.repeat) tutKey(k, what => { if (what === 'noise') useDevice(0); else useBoost(); }); return; }
  if (k === 'Escape' || k === 'p') { e.preventDefault(); if (!e.repeat) escKey(); return; }   // pause, or back out of a menu
  if (uiOpen()) return;       // a menu is up: its own buttons take Enter and Space
  inp.shift = e.shiftKey;
  if (KEYS[k]) { e.preventDefault(); inp.keys.add(k); begin(); }
  else if (k === ' ' || k === 'e' || k === '1') { e.preventDefault(); if (G.mode === 'play') useDevice(0); else if (k !== '1') begin(); }   // belt device 1
  else if (k === 'q' || k === '2') { if (G.mode === 'play') useDevice(1); }    // belt device 2
  else if (k === '3') { if (G.mode === 'play') useDevice(2); }                 // belt device 3 (a camp upgrade)
  else if (k === 'h') { if (G.mode === 'play') useKit(); }                      // health pack
  else if (k === 'g') { if (G.mode === 'play') sledButton(); }                  // get on or off the snowmobile (a supply run)
  else if (k === 'f') { if (G.mode === 'play') useBoost(); }
  else if (k === 'Enter') begin();
});
window.addEventListener('keyup', e => { inp.shift = e.shiftKey; inp.keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key); });
window.addEventListener('blur', () => { inp.keys.clear(); inp.active = false; if (inp.fixed) setKnob(0, 0); });
$('start').addEventListener('click', () => { if (G.mode === 'title') begin(); });
$('throw').addEventListener('pointerdown', e => { e.preventDefault(); audioInit(); useDevice(0); });
$('dev2').addEventListener('pointerdown', e => { e.preventDefault(); audioInit(); useDevice(1); });
$('dev3').addEventListener('pointerdown', e => { e.preventDefault(); audioInit(); useDevice(2); });
$('kit').addEventListener('pointerdown', e => { e.preventDefault(); audioInit(); useKit(); });
$('sledBtn').addEventListener('pointerdown', e => { e.preventDefault(); audioInit(); sledButton(); });
$('boost').addEventListener('pointerdown', e => { e.preventDefault(); audioInit(); useBoost(); });
}

let botMove = null;   // tests can drive the player: return [x, y] or [x, y, pace], or null to stand still
export function setBotMove(f) { botMove = f; }

// Which way you want to go and how fast: [x, y, pace]. The stick is pressure-sensitive: inside its
// quiet ring you creep without a sound, and the farther out you push the faster (and louder) you go,
// up to a normal walk. On a keyboard the arrow keys walk and holding Shift creeps.
export function moveDir() {
  if (botMove) { const r = botMove(G); return r ? [r[0], r[1], r[2] === undefined ? PACE.walk : r[2]] : null; }
  let x = 0, y = 0, want = inp.shift ? PACE.quiet : PACE.walk;
  for (const k of inp.keys) { x += KEYS[k][0]; y += KEYS[k][1]; }
  if (inp.active) {
    // (a fixed stick the layout has made bigger or smaller keeps the same feel: its rings scale with it)
    const dx = inp.cx - inp.ax, dy = inp.cy - inp.ay, d = Math.min(PACE.stickFull, Math.hypot(dx, dy) / (inp.k || 1));
    if (d > 9) {
      x = dx; y = dy;
      want = d <= PACE.stickQuiet ? (PACE.flat ? PACE.quiet : PACE.quiet * lerp(0.6, 1, (d - 9) / (PACE.stickQuiet - 9)))
        : lerp(PACE.quiet, PACE.walk, (d - PACE.stickQuiet) / (PACE.stickFull - PACE.stickQuiet));
    }
  }
  y /= K;   // so you walk the way your thumb points on the tilted ground
  const d = Math.hypot(x, y);
  return d > 0 ? [x / d, y / d, want] : null;
}

// the stick under your thumb: the inner ring is the quiet zone (creep, no noise); push past it to walk
export function drawStickUI() {
  if (inp.fixed) return;      // the fixed stick is drawn by the page (#stick), not on the canvas
  if (inp.active && G.mode === 'play') {
    const d = Math.hypot(inp.cx - inp.ax, inp.cy - inp.ay), quiet = d <= PACE.stickQuiet;
    ctx.strokeStyle = 'rgba(22,32,44,.22)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(inp.ax, inp.ay, PACE.stickFull, 0, 7); ctx.stroke();
    ctx.fillStyle = quiet ? 'rgba(47,125,58,.2)' : 'rgba(47,125,58,.08)';
    ctx.beginPath(); ctx.arc(inp.ax, inp.ay, PACE.stickQuiet, 0, 7); ctx.fill();
    ctx.strokeStyle = quiet ? 'rgba(47,125,58,.85)' : 'rgba(47,125,58,.6)'; ctx.lineWidth = quiet ? 2.5 : 2; ctx.setLineDash([5, 4]);
    ctx.beginPath(); ctx.arc(inp.ax, inp.ay, PACE.stickQuiet, 0, 7); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = quiet ? 'rgba(47,125,58,.5)' : 'rgba(22,32,44,.26)';
    ctx.beginPath(); ctx.arc(inp.cx, inp.cy, 18, 0, 7); ctx.fill();
  }
}
