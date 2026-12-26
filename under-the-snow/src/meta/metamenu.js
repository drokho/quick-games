// THE MENU BUTTON ON THE CAMP AND THE MAP (2026-12-22, the owner's ask): a round button in the top
// corner of both screens that opens a small menu: Back, Settings (joystick, layout editor, sound,
// Replay the intro, the save), How to play, Quit to main menu. Nothing here is about a mission, so
// there is no Restart and no Skip the intro. The markup of the menu is in index.html (#metaMenu);
// the How to play card is the main menu's (#how).
import { $, show } from '../core/util.js';
import { openSettings, setMetaReturn } from '../core/settings.js';
import { replayIntro } from '../core/tutorial.js';
import { mountainClosed } from './raid/state.js';
import { save } from './save.js';
import { el } from './ui.js';

let hooks = {}, up = null;       // up: 'menu' | 'how' | 'settings' while one of them is open from here
export const metaMenuOpen = () => up === 'menu' || up === 'how';
// the button itself, one per screen (the camp and the map each append one to their root)
export function menuButton() {
  return el('button', { class: 'metaMenuBtn', type: 'button', 'aria-label': 'Menu', onclick: openMetaMenu }, el('span', { 'aria-hidden': 'true' }));
}
export function openMetaMenu() {
  if (up) return;
  up = 'menu'; if (hooks.pause) hooks.pause(true);
  show('metaMenu', true); $('metaBack').focus({ preventScroll: true });
}
export function closeMetaMenu() {
  if (!up) return;
  show('metaMenu', false); show('how', false); up = null;
  if (hooks.pause) hooks.pause(false);
}
function back() { if (up === 'how') { show('how', false); up = 'menu'; show('metaMenu', true); $('metaHow').focus({ preventScroll: true }); } else closeMetaMenu(); }
// Esc and Enter while it is up (meta/flow.js hands the keys over); true if the key was used
export function metaMenuKey(k) {
  if (!metaMenuOpen()) return false;
  if (k === 'Escape') back();
  return true;
}
// h: { pause(on): stop / restart what moves behind the menu; toTitle(): back to the main menu }
export function initMetaMenu(h) {
  hooks = h || {};
  $('metaBack').addEventListener('click', closeMetaMenu);
  $('metaSettings').addEventListener('click', () => { if (up !== 'menu') return; show('metaMenu', false); up = 'settings'; openSettings('meta'); });
  $('metaHow').addEventListener('click', () => { if (up !== 'menu') return; show('metaMenu', false); up = 'how'; show('how', true); $('howLost').hidden = $('howSled').hidden = !mountainClosed(); $('howText').scrollTop = 0; $('howClose').focus({ preventScroll: true }); });
  $('metaQuit').addEventListener('click', () => { if (up !== 'menu') return; closeMetaMenu(); if (hooks.toTitle) hooks.toTitle(); });
  // the How to play card belongs to the main menu (meta/menu.js), which ignores these presses when it didn't open it
  $('howClose').addEventListener('click', () => { if (up === 'how') back(); });
  $('howReplay').addEventListener('click', () => { if (up === 'how') { closeMetaMenu(); replayIntro(); } });
  // Settings opened from here: Done comes back to this menu, unless the save was wiped (then the main menu) or the intro was started
  setMetaReturn(how => {
    if (up !== 'settings') return;
    up = null;
    if (how === 'intro') { if (hooks.pause) hooks.pause(false); return; }
    if (!save().played) { if (hooks.pause) hooks.pause(false); if (hooks.toTitle) hooks.toTitle(); return; }
    up = 'menu'; show('metaMenu', true); $('metaSettings').focus({ preventScroll: true });
  });
  if (window.__test) window.__test.metaMenu = { open: openMetaMenu, close: closeMetaMenu, up: () => up };
}
