// The pause menu, the settings screen and the joystick choice (floating or fixed).
// Saved: `stick` ('float' | 'fixed'), `stickChosen` (the player picked a joystick in Settings), `muted` (by core/audio.js)
// and `hud` (the layout, by core/layout.js). Floating is the default (the owner's call, 2026-12-23); Fixed sticks if the player
// chose it in Settings, or had already moved or resized the fixed joystick in the layout editor.
import { track } from './analytics.js';
import { store } from '../run.js';
import { AC } from './audio.js';
import { hud } from './hud.js';
import { inp } from './input.js';
import { closeEdit, editing, initLayout, openEdit, placeLayout, resetLayout } from './layout.js';
import { resetClock } from './loop.js';
import { msgs, toast } from './messages.js';
import { G } from './state.js';
import { $, show } from './util.js';
import { quitMission } from '../level.js';
import { wipeSave } from '../meta/save.js';
import { PACE } from '../party/player.js';
import { replayIntro, skipTutorial, tutActive } from './tutorial.js';

export const STICK_REACH = 1.3;      // a touch this many stick-radii from the fixed stick's centre still takes hold of it
export const opts = { stick: 'float' };
let screen = null;                   // which of our screens is up: null | 'pause' | 'settings'
let back = 'title';                  // where Settings was opened from, so Done goes back there

// true while the pause menu, the settings or the layout editor is up: the game stands still
export const uiOpen = () => !!screen || editing();
export const fixedStick = () => opts.stick === 'fixed';

// ----- the fixed stick: a control that stays put (bottom left unless you move it) -----
// where it is on the screen right now: centre, radius, and k = how much the layout has scaled it
export function stickGeom() {
  const e = $('stick'); if (!e || e.hidden) return null;
  const r = e.getBoundingClientRect(); if (!r.width) return null;
  return { cx: r.left + r.width / 2, cy: r.top + r.height / 2, r: r.width / 2, k: r.width / (PACE.stickFull * 2) };
}
// the fixed stick's rings are the size the pace settings say (party/player.js PACE)
export function syncStickSize() {
  const s = $('stick'); if (!s) return;
  s.style.setProperty('--full', `${PACE.stickFull * 2}px`); s.style.setProperty('--quiet', `${PACE.stickQuiet * 2}px`);
}
// moves the knob to where the thumb is (dx, dy in screen pixels from the stick's centre)
export function setKnob(dx, dy, k) {
  const b = $('stickKnob'); if (!b) return;
  let x = dx / (k || 1), y = dy / (k || 1);
  const d = Math.hypot(x, y);
  if (d > PACE.stickFull) { x *= PACE.stickFull / d; y *= PACE.stickFull / d; }
  b.style.translate = `${x}px ${y}px`;
  b.classList.toggle('quiet', d > 9 && d <= PACE.stickQuiet);
  b.classList.toggle('held', d > 0 || inp.active);
}
// shows the fixed stick during play (and in the layout editor), hides it otherwise
export function paintControls() {
  const s = $('stick');
  // only written when it changes (this runs every frame)
  if (fixedStick()) { if (s.dataset.off) delete s.dataset.off; if (!editing() && s.hidden !== (G.mode !== 'play')) s.hidden = G.mode !== 'play'; }
  else { if (s.dataset.off !== '1') s.dataset.off = '1'; if (!s.hidden) s.hidden = true; }
}
function setStick(mode) {
  if (opts.stick !== mode) track('controls_changed', { stick: mode === 'float' ? 'floating' : 'fixed', layout_edited: false });
  opts.stick = mode; store.set('stick', mode); store.set('stickChosen', true);
  inp.active = false; setKnob(0, 0);
  paintControls(); placeLayout(); paintSettings();
}

// ----- the pause menu -----
function halt() { inp.active = false; inp.keys.clear(); inp.shift = false; setKnob(0, 0); if (AC) AC.suspend().catch(() => {}); }
function go() { resetClock(); if (AC && !msgs.open && !document.hidden) AC.resume().catch(() => {}); }
export function openPause() {
  if (G.mode !== 'play' || msgs.open || uiOpen()) return false;
  const run = G.sled && !G.sled.ferry && !G.sled.raid; $('restart').textContent = run ? 'Start the run again' : 'Restart mission'; $('quit').textContent = run ? 'Give up and go to the base' : 'Quit to map';
  $('skipIntro').hidden = !tutActive();          // (only while the guided first play is on)
  screen = 'pause'; halt(); show('pause', true); $('resume').focus({ preventScroll: true });
  return true;
}
export function closePause() {
  if (screen !== 'pause') return;
  screen = null; show('pause', false); go();
}
function leave(restart) {
  screen = null; show('pause', false); resetClock();
  quitMission(restart);
  if (AC && !document.hidden) AC.resume().catch(() => {});
  paintControls();
}

// ----- settings -----
function paintSettings() {
  const tab = (id, on) => { $(id).classList.toggle('on', on); $(id).setAttribute('aria-checked', on); };
  tab('stickFloat', !fixedStick()); tab('stickFixed', fixedStick());
  $('stickNote').textContent = fixedStick()
    ? 'The joystick stays in one place. Push it a little to creep, further to walk. Touches elsewhere do nothing.'
    : 'Wherever you touch becomes the joystick. Push a little to creep, further to walk.';
  const off = $('mute').classList.contains('off');
  tab('soundOn', !off); tab('soundOff', off);
}
let metaReturn = null;
// meta/metamenu.js: what Done does when Settings was opened from the camp's or the map's menu
export function setMetaReturn(fn) { metaReturn = fn; }
export function openSettings(from) {
  back = from;
  if (from === 'pause') show('pause', false);
  $('introSet').hidden = from !== 'title' && from !== 'meta';   // (replaying the intro starts a mission: not from inside one)
  screen = 'settings'; halt(); paintSettings(); show('settings', true); $('settingsDone').focus({ preventScroll: true });
}
function closeSettings() {
  show('settings', false);
  if (back === 'pause') { screen = 'pause'; show('pause', true); $('resume').focus({ preventScroll: true }); }
  else { screen = null; go(); if (back === 'meta' && metaReturn) metaReturn('done'); }
}
function editLayout() {
  show('settings', false); screen = null;            // (the editor itself keeps the game standing still)
  const title = G.mode === 'title', meta = G.mode === 'meta';
  if (title) show('title', false);
  if (meta) document.body.classList.add('metaEdit');   // (the camp or the map steps aside so the controls can be seen)
  paintControls();
  openEdit(() => {
    if (title && G.mode === 'title') show('title', true);
    document.body.classList.remove('metaEdit');
    hud(); paintControls();
    screen = 'settings'; paintSettings(); show('settings', true);
  });
}

// Esc / P: backs out of whatever is up, or pauses
export function escKey() {
  if (editing()) closeEdit(false);
  else if (screen === 'settings') closeSettings();
  else if (screen === 'pause') closePause();
  else openPause();
}

// every frame (core/loop.js), whether the game is moving or not
export function uiTick() {
  const b = $('pauseBtn');
  const dis = G.mode !== 'play' || !!msgs.open;       // a message card has to be read first
  if (b.disabled !== dis) b.disabled = dis;
  if (uiOpen() && AC && AC.state === 'running') AC.suspend().catch(() => {});
}

export function initSettings() {
  // Floating unless the player picked a joystick in Settings (`stickChosen`), which is kept either way.
  // A save with no pick was on the old default (Fixed): it moves to Floating, unless its layout has
  // the fixed joystick moved, resized or faded, which shows the player wanted that one.
  const saved = store.get('stick', 'float'), hudSaved = store.get('hud', {}) || {};
  const placed = Object.values(hudSaved).some(l => l && l.stick);
  opts.stick = store.get('stickChosen', false) ? (saved === 'fixed' ? 'fixed' : 'float') : placed ? 'fixed' : 'float';
  if (saved !== opts.stick) store.set('stick', opts.stick);
  const s = $('stick');
  syncStickSize();
  paintControls();
  initLayout();
  $('pauseBtn').addEventListener('click', () => openPause());
  $('resume').addEventListener('click', closePause);
  $('restart').addEventListener('click', () => leave(true));
  $('quit').addEventListener('click', () => leave(false));
  $('pauseSettings').addEventListener('click', () => openSettings('pause'));
  $('skipIntro').addEventListener('click', () => { closePause(); skipTutorial(); hud(); });
  $('replayIntro').addEventListener('click', () => {
    if (G.mode === 'title') { closeSettings(); replayIntro(); }
    else if (back === 'meta') { show('settings', false); screen = null; go(); if (metaReturn) metaReturn('intro'); replayIntro(); }
  });
  $('settingsLink').addEventListener('click', () => { if (G.mode === 'title') openSettings('title'); });
  $('settingsDone').addEventListener('click', closeSettings);
  $('stickFloat').addEventListener('click', () => setStick('float'));
  $('stickFixed').addEventListener('click', () => setStick('fixed'));
  for (const [id, wantOff] of [['soundOn', false], ['soundOff', true]]) $(id).addEventListener('click', () => {
    if ($('mute').classList.contains('off') !== wantOff) $('mute').click();   // the mute button owns the sound setting
    paintSettings();
  });
  // wipe the saved game: a second tap within a few seconds confirms it
  let wipeArmed = 0;
  $('wipeSave').addEventListener('click', () => {
    const b = $('wipeSave');
    if (performance.now() < wipeArmed) { wipeSave(); wipeArmed = 0; b.textContent = 'Save wiped'; setTimeout(() => { b.textContent = 'Wipe save'; }, 2500); return; }
    wipeArmed = performance.now() + 4000; b.textContent = 'Tap again to wipe';
    setTimeout(() => { if (wipeArmed && performance.now() >= wipeArmed) { wipeArmed = 0; b.textContent = 'Wipe save'; } }, 4100);
  });
  $('editLayout').addEventListener('click', editLayout);
  $('resetLayout').addEventListener('click', () => { resetLayout(); toast('Layout reset'); });
  // for tests and the console
  window.__ui = Object.assign(window.__ui || {}, { opts, uiOpen, openPause, closePause, openSettings, setStick, stickGeom, state: () => ({ screen, editing: editing() }) });
}
