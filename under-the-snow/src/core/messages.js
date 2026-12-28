// Messages. note() is a card that stops the game until it's dismissed; toast() is a passing line.
import { iconURL } from './icons.js';
import { AC } from './audio.js';
import { inp } from './input.js';
import { paused, resetClock } from './loop.js';
import { G } from './state.js';
import { $, show } from './util.js';
import { dropping } from '../party/player.js';
import { cardClosed, cardOpened, tutHold } from './tutorial.js';

// A passing line at the top of the screen that doesn't stop anything. Only for things you don't
// need to read (and for a message you've already had as a card this run).
let noteTimer = 0;
export function toast(text) {
  if (G.raid && G.raid.cine) return;            // (the raid's scene is watched: nothing is said to you in it, raid/camp.js)
  $('note').textContent = text; show('note', true);
  clearTimeout(noteTimer); noteTimer = setTimeout(() => show('note', false), 3200);
}
// Messages that matter come up as a card in the middle of the screen and STOP the game until you
// press OK (or Enter / Space). They queue, one at a time. A card waits its turn while you're still
// under the parachute, and the take-off at the end is never interrupted.
export const MSG_GUARD = 350;         // ms a new card ignores presses, so a thumb already down can't dismiss it unread
export const msgs = { queue: [], open: null, at: 0, log: [] };
// opts (the first play's cards, core/tutorial.js): { onOpen(), onClose(), at: 'top' | 'bottom', with ' clear-left' or ' clear-right' if wanted, or a function returning that (where the card sits),
// icon (an item id from core/icons.js, shown at the top of the card), clear (no dimming of its own), live (the picture behind keeps moving), hi: [button ids lit while it is up], spot: a thing ringed while it is up }
const textOf = m => (m && typeof m === 'object' ? m.text : m);
export function note(text, opts) {
  if (G.raid && G.raid.cine) return;            // (the raid's scene is watched: nothing is said to you in it, raid/camp.js)
  msgs.log.push(text); if (msgs.log.length > 60) msgs.log.shift();
  if (window.__test && window.__test.autoDismiss) { if (opts && opts.onOpen) opts.onOpen(); if (opts && opts.onClose) opts.onClose(); return; }   // tests can wave messages through
  if (textOf(msgs.open) === text || msgs.queue.some(m => textOf(m) === text)) return;
  msgs.queue.push(opts ? { ...opts, text, note: true } : text);
}
// A question: the same card with two buttons. onYes runs if the first is pressed; the game is
// stopped either way until one is. (Enter / Space answer "no": a question is never agreed to by accident.)
export function ask(text, yes, no, onYes) {
  if (window.__test && window.__test.autoDismiss) { msgs.log.push(text); onYes(); return; }
  if (msgs.open && msgs.open.text === text) return;
  if (msgs.queue.some(m => textOf(m) === text)) return;
  msgs.queue.push({ text, yes, no, onYes });
}
export const msgReady = () => G.mode === 'play' && !dropping() && !tutHold();
export function openMsg() {
  msgs.open = msgs.queue.shift(); msgs.at = performance.now();
  inp.active = false; inp.keys.clear(); inp.shift = false;
  const m = msgs.open, n = typeof m === 'object' && m.note ? m : null, q = typeof m === 'object' && !n ? m : null, text = String(textOf(m));
  if (n && n.onOpen) n.onOpen();
  const at = n && (typeof n.at === 'function' ? n.at() : n.at), box = $('msg');
  for (const c of ['top', 'bottom']) box.classList.toggle('at-' + c, !!at && at.includes(c));
  for (const c of ['clear-left', 'clear-right']) box.classList.toggle(c, !!at && at.includes(c));     // (leaves that edge of the screen free: an arrow is there)
  box.classList.toggle('tut-clear', !!(n && n.clear)); box.classList.toggle('tut-live', !!(n && n.live));
  const ic = $('msgIcon'), icon = n && n.icon; ic.hidden = !icon; if (icon) ic.src = iconURL(icon, 44);   // (a page of notes shows the page)
  $('msgText').textContent = text; show('msg', true);
  $('msgText').parentNode.classList.toggle('long', text.length > 170);
  $('msgText').parentNode.classList.toggle('parts', text.includes('\n'));     // (short lines apart: no last word left on a line by itself)   // a page of notes: smaller, left-aligned
  if (n) cardOpened(n);
  $('msgOk').textContent = q ? q.yes : 'OK'; $('msgNo').textContent = q ? q.no : ''; $('msgNo').hidden = !q;
  (q ? $('msgNo') : $('msgOk')).focus({ preventScroll: true });
  if (AC && !paused) AC.suspend().catch(() => {});   // the rumble and the engine stop with everything else
}
export function dismissMsg(force, yes) {
  if (!msgs.open || (!force && performance.now() - msgs.at < MSG_GUARD)) return false;
  const m = msgs.open, n = typeof m === 'object' && m.note ? m : null, q = typeof m === 'object' && !n ? m : null;
  msgs.open = null; show('msg', false);
  inp.active = false; inp.keys.clear();   // the press that closed the card is not a step, a throw or a boost
  resetClock();
  if (n) { cardClosed(n); if (n.onClose) n.onClose(); }
  if (q && yes) q.onYes();
  if (msgs.queue.length && msgReady()) openMsg();
  else if (AC && !paused) AC.resume().catch(() => {});
  return true;
}
// called every frame: opens the next card when the game can be stopped, drops stale ones when a run ends
export function pumpMsgs() {
  if (msgs.open) return;
  if (G.mode === 'over' || G.mode === 'won' || G.mode === 'title' || G.mode === 'ending') { msgs.queue.length = 0; return; }
  if (msgs.queue.length && msgReady()) openMsg();
}

export function initMessages() {
$('msgOk').addEventListener('click', () => dismissMsg(false, true));
$('msgNo').addEventListener('click', () => dismissMsg(false, false));
}
