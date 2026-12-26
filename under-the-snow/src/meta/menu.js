// THE MAIN MENU: what you see after the warning screen. It is the #title overlay dressed as the
// game card: the key art, the title lettered over it, and Start (nothing saved yet) or Continue
// and Restart (a game in progress), with How to play and Settings underneath. Nothing of the
// game runs or draws behind it (core/loop.js stops for the title).
//   Start / Continue is the same #start button as ever (core/input.js -> begin() -> flow.js).
import { introReset, track } from '../core/analytics.js';
import './menu.css';
import artUrl from './menu-art.jpg';
import { uiOpen } from '../core/settings.js';
import { G } from '../core/state.js';
import { $, show } from '../core/util.js';
import { mountainClosed } from './raid/state.js';
import { save, wipeSave } from './save.js';
import { warningOpen } from './warning.js';
import { replayIntro } from '../core/tutorial.js';

let panel = null;              // 'how' | 'startOver' | 'introAsk' | 'resumeAsk' while one of the menu's own cards is up
let resume = null;             // the mission in progress being asked about: { go(), abandon(), armed }
let startFresh = null;         // what Restart does once the save is wiped (flow.js: the guided first play, or the map)
let skipIntro = null;          // marks the intro as had (flow.js), for "Skip the intro" after a Restart
export const menuPanelOpen = () => !!panel;
const titleUp = () => G.mode === 'title' && $('title').classList.contains('on');

// Start when there's nothing saved, Continue and Restart when there is
export function paintMenu() {
  const going = !!save().played;
  $('start').textContent = going ? 'Continue' : 'Start';
  $('restartGame').hidden = !going;
}

function openPanel(p) {
  panel = p; show(p, true);
  (p === 'how' ? $('howClose') : p === 'introAsk' ? $('introPlay') : p === 'resumeAsk' ? $('resumeYes') : $('startOverNo')).focus({ preventScroll: true });   // (No is the default answer; Play the intro is)
  if (p === 'how') { $('howLost').hidden = $('howSled').hidden = !mountainClosed(); $('howText').scrollTop = 0; }
}
function closePanel() {
  if (!panel) return;
  show(panel, false); panel = null;
  if (titleUp()) $('start').focus({ preventScroll: true });
}
function startOver() {
  closePanel();
  track('menu_restart', {}); introReset();
  wipeSave();                  // the same wipe as Settings': progress goes, settings and layout stay
  paintMenu();
  // Someone starting over has played before: the guided first play is offered, not forced. (A brand
  // new player is never asked: Start drops them straight into it.) Closing the card leaves the menu
  // on Start, which plays the intro.
  openPanel('introAsk');
}
function afterRestart(skip) {
  if (panel !== 'introAsk') return;
  closePanel();
  if (skip) track('intro_skipped', { where: 'restart_card' });
  if (skip && skipIntro) skipIntro();   // the normal game: the map, with level 1's briefing
  if (startFresh) startFresh();
}

// "Mission in progress" (flow.js, when a mission was left half way): Continue goes back into it; Abandon asks
// once more (a second press), since it can't be undone. Closing the card (Esc) leaves the menu up and the mission waiting.
const ABANDON = 'Abandon mission', ABANDON_SURE = 'Press again to abandon';
export function askResume(line, go, abandon) {
  if (panel) closePanel();
  resume = { go, abandon, armed: false };
  $('resumeAskText').textContent = line;
  $('resumeNote').textContent = 'Abandoning ends the mission. Nothing you found on it is kept.';
  $('resumeNo').textContent = ABANDON;
  openPanel('resumeAsk');
}
function answerResume(yes) {
  if (panel !== 'resumeAsk' || !resume) return;
  if (!yes && !resume.armed) { resume.armed = true; $('resumeNo').textContent = ABANDON_SURE; return; }
  const r = resume; resume = null;
  closePanel();
  if (yes) r.go(); else r.abandon();
}

// The menu's keys. Enter / Space press the main button (or the one that has the focus), the
// arrows move between buttons, Esc closes a card. Nothing gets through to the game underneath.
function buttons() {
  if (panel === 'how') return [$('howClose'), $('howReplay')];
  if (panel === 'startOver') return [$('startOverNo'), $('startOverYes')];
  if (panel === 'introAsk') return [$('introPlay'), $('introSkip')];
  if (panel === 'resumeAsk') return [$('resumeYes'), $('resumeNo')];
  return [$('start'), $('restartGame'), $('howLink'), $('settingsLink')].filter(b => !b.hidden);
}
function onKey(e) {
  if (warningOpen() || uiOpen()) return;           // the warning or the settings have the keys
  if (!panel && !titleUp()) return;
  const k = e.key;
  if (k === 'Tab') return;
  e.stopPropagation();
  const list = buttons(), at = list.indexOf(document.activeElement);
  if (k === 'ArrowDown' || k === 'ArrowRight' || k === 'ArrowUp' || k === 'ArrowLeft') {
    e.preventDefault();
    if (panel === 'how' && (k === 'ArrowDown' || k === 'ArrowUp')) { $('howText').scrollTop += k === 'ArrowDown' ? 60 : -60; return; }
    const step = k === 'ArrowDown' || k === 'ArrowRight' ? 1 : -1;
    list[at < 0 ? 0 : (at + step + list.length) % list.length].focus({ preventScroll: true });
  } else if (k === 'Escape') {
    e.preventDefault(); if (!e.repeat) closePanel();
  } else if (k === 'Enter' || k === ' ') {
    if (at >= 0) return;                           // the focused button takes it as a click
    e.preventDefault();
    if (!e.repeat) list[0].click();                // otherwise the main one: Start / Continue, Close, No
  }
}

export function initMenu(hooks) {
  startFresh = hooks && hooks.startFresh; skipIntro = hooks && hooks.skipIntro;
  // the art: fetched straight away, while the warning screen is being read; the dark shows until it's in
  const img = $('menuArt');
  img.addEventListener('load', () => img.classList.add('in'));
  img.src = artUrl;
  paintMenu();
  // whenever the menu comes back (from Settings, where the save can be wiped, or from a test) its buttons are brought up to date
  // repaint whenever the menu comes up, and when Settings closes over it (its Wipe save changes the buttons)
  const repaint = new MutationObserver(() => { if ($('title').classList.contains('on')) paintMenu(); });
  for (const id of ['title', 'settings']) repaint.observe($(id), { attributes: true, attributeFilter: ['class'] });
  $('restartGame').addEventListener('click', () => { if (titleUp() && !panel) openPanel('startOver'); });
  $('startOverNo').addEventListener('click', closePanel);
  $('startOverYes').addEventListener('click', startOver);
  $('introPlay').addEventListener('click', () => afterRestart(false));
  $('introSkip').addEventListener('click', () => afterRestart(true));
  $('resumeYes').addEventListener('click', () => answerResume(true));
  $('resumeNo').addEventListener('click', () => answerResume(false));
  $('howLink').addEventListener('click', () => { if (titleUp() && !panel) openPanel('how'); });
  $('howClose').addEventListener('click', closePanel);
  $('howReplay').addEventListener('click', () => { if (panel !== 'how') return; closePanel(); replayIntro(); });
  window.addEventListener('keydown', onKey, true);
  try { $('start').focus({ preventScroll: true }); } catch (e) {}
  window.__ui = Object.assign(window.__ui || {}, { menuPanel: () => panel, paintMenu });
}
