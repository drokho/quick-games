// A CARD over one of the screens outside a mission: a title, some text, OK. They queue, one at a
// time, and each must be dismissed (the same rule as message cards in a mission).
// Used for a device a scientist has built, and anything else that must be read at camp or on the map.
import { hasIcon, iconEl } from '../core/icons.js';
import { clear, el, screen } from './ui.js';

let modal = null, queue = [], after = null;
export function initCards() { modal = screen('mCards', 'Notice'); modal.classList.add('mModal'); }
function next() {
  const c = queue.shift();
  if (!c) { modal.classList.remove('on'); const f = after; after = null; if (f) f(); return; }
  clear(modal);
  // (a card that runs itself: it fills its own box, may fill it again, and calls next() when it is done with)
  if (c.fill) { const box = el('div', { class: 'mCard' }); modal.append(box); modal.classList.add('on'); let over = false; c.fill(box, () => { if (!over) { over = true; next(); } }); return; }
  modal.append(el('div', { class: 'mCard' },
    el('p', { class: 'mKicker', text: c.kicker || 'At camp' }),
    (c.icon || c.device) && hasIcon(c.icon || c.device) ? el('div', { class: 'mCardIcon' }, iconEl(c.icon || c.device, 56, '')) : null,
    el('h2', { id: 'mCardTitle', text: c.title }),
    el('p', { class: 'mLead mCardText', id: 'mCardText', text: c.text }),
    el('button', { class: 'mBtn', id: 'mCardOk', text: 'OK', onclick: next })));
  modal.classList.add('on');
  modal.querySelector('#mCardOk').focus({ preventScroll: true });
}
// Shows the cards in order, then calls done(). With one already up, the new ones wait behind it.
export function showCards(list, done) {
  if (!list || !list.length) { if (done) done(); return; }
  queue.push(...list);
  if (done) { const before = after; after = () => { if (before) before(); done(); }; }
  if (!modal.classList.contains('on')) next();
}
export const cardsOpen = () => !!modal && modal.classList.contains('on');
export const cardText = () => (cardsOpen() ? modal.querySelector('#mCardTitle').textContent + '\n' + modal.querySelector('#mCardText').textContent : null);
