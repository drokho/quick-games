// THE FIELD DESK: the look of every panel that opens from the camp, and of the briefing. A lamp-lit
// table with paper pages, clipped photos, parts trays and the belt laid out. These are building
// blocks: each takes plain data and returns an element. Nothing here reads the save or knows the
// rules; the screen that uses them passes the data in and gets taps back through callbacks.
// How to call them is in under-the-snow/CLAUDE.md, "Camp scene and desk panels".
import { hasIcon, iconEl } from '../../core/icons.js';
import './desk.css';
import { lookOf, LOOKS } from '../../party/figure.js';
import { photoImg } from '../photos.js';
import { SPRITE_H, SPRITE_W, sprite } from '../sprites.js';
import { el } from '../ui.js';

export const PARTS = [
  { id: 'electronics', name: 'Electronics', short: 'Elec', color: '#3fd0c0' },
  { id: 'engine', name: 'Engine parts', short: 'Engine', color: '#e58a3a' },
  { id: 'scrap', name: 'Scrap', short: 'Scrap', color: '#aab4c2' }
];
// the round mark beside a thing: its icon when it has one (core/icons.js), else a dot of its colour
const mark = (it, px = 22) => { const k = it && (it.icon || it.id); return k && hasIcon(k) ? el('span', { class: 'deskIcon pic', 'aria-hidden': 'true' }, iconEl(k, px, '')) : el('i', { class: 'deskIcon', style: `background:${(it && it.color) || '#8fa3bd'}`, 'aria-hidden': 'true' }); };
const partOf = id => PARTS.find(p => p.id === id) || { id, name: id, short: id, color: '#aab4c2' };

// panel(title, content, onClose, { foot, lead }) -> a full-screen desk with a heading, a Close
// button, a scrolling middle (content: an element or a list of them) and an optional bar of
// buttons along the bottom (`foot`). The caller appends it to the page and removes it on close.
export function panel(title, content, onClose, o = {}) {
  const close = () => { if (onClose) onClose(); };
  const body = el('div', { class: 'deskBody', tabindex: '0' }, o.lead ? el('p', { class: 'deskLead', text: o.lead }) : null, content);
  const p = el('section', { class: 'desk', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    el('header', { class: 'deskHead' }, el('h2', { text: title }), onClose ? el('button', { class: 'deskClose', type: 'button', 'aria-label': 'Close', text: 'Close', onclick: close }) : null),
    body,
    o.foot ? el('footer', { class: 'deskFoot' }, o.foot) : null);
  // Esc closes it, wherever the focus is (the game listens for keys on the window too, so this goes
  // first); the listener takes itself away once the panel has left the page
  const key = e => { if (!p.isConnected) { if (seen) window.removeEventListener('keydown', key, true); return; } seen = true; if (e.key === 'Escape' && onClose) { e.stopPropagation(); e.preventDefault(); const r = p.querySelector('.deskReader'); if (r) r.remove(); else close(); } };
  let seen = false; window.addEventListener('keydown', key, true);
  return p;
}
// a heading for a part of the desk, and the two kinds of button
export const section = (title, ...kids) => el('div', { class: 'deskSec' }, el('h3', { text: title }), kids);
export const deskButton = (text, onclick, o = {}) => el('button', { class: 'deskBtn' + (o.ghost ? ' ghost' : ''), type: 'button', disabled: o.disabled ? '' : null, text, onclick });

// a person's photo: their photograph when there is one (meta/photos.js, by person id), else head and
// shoulders cut from the game's own figure
export function photo(kind, id) {
  const im = photoImg(id, false, 'deskFace'); if (im) return im;
  const src = sprite(kind, 4), s = src.width / SPRITE_W, kid = !!(LOOKS[kind] || lookOf(kind) || {}).child;
  const c = document.createElement('canvas'), side = 26, top = kid ? 12 : 3; c.width = c.height = Math.round(side * s);
  const x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 0, c.height); g.addColorStop(0, '#42546e'); g.addColorStop(1, '#1f2a3a'); x.fillStyle = g; x.fillRect(0, 0, c.width, c.height);
  x.drawImage(src, (SPRITE_W - side) / 2 * s, top * s, side * s, side * s, 0, 0, c.width, c.height);
  c.className = 'deskFace'; c.setAttribute('aria-hidden', 'true');
  return c;
}
// a big picture of a person for their card: the whole figure, from the large master
function bigPhoto(kind, id) {
  const im = photoImg(id, true, 'deskBig shot'); if (im) return im;
  // head to waist, from the large master (the whole figure would leave the face small)
  const src = sprite(kind, 10), k = src.width / SPRITE_W, kid = !!(LOOKS[kind] || lookOf(kind) || {}).child;
  const w = SPRITE_W, h = 25, top = kid ? 13 : 3, c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
  c.getContext('2d').drawImage(src, 0, top * k, w * k, h * k, 0, 0, c.width, c.height); c.className = 'deskBig'; c.setAttribute('aria-hidden', 'true');
  return c;
}
// photoBoard(people, onPick) -> the board of everyone. people: [{ id, kind, name, state:
// 'saved'|'taken'|'waiting', known, sub, lines | note }]. A waiting person is a dark photo with a
// question mark unless `known` is set (a briefing knows who is out there), which shows their picture.
// Tapping a photo opens that person's CARD over the panel: a big picture, their name, `sub` (what
// they are and where), a stamp, and `lines` (or `note`, split into sentences): who they are, what
// they give, where to look. One card at a time; X, a tap outside or Esc closes it, and the arrows
// step through the board. onPick(person) is also called. `words` changes what the states are called
// ({ saved, out, big: { saved, taken, waiting } }): the base says it differently from the camp.
// board.open(id) opens a card from outside.
export function photoBoard(people, onPick, words = {}) {
  const STAMP = { saved: 'Saved', taken: 'Taken', waiting: '?' }, BIG = { saved: 'Saved', taken: 'Taken', waiting: 'Out there', ...words.big }, OUT = words.out || 'still out there';
  const board = el('div', { class: 'deskBoard' });
  let card = null, onKey = null;
  const shut = () => { if (card) card.remove(); card = null; if (onKey) { window.removeEventListener('keydown', onKey, true); onKey = null; } for (const c of cards) c.classList.remove('on'); };
  const show = i => {
    const p = people[i], face = !(p.state === 'waiting' && !p.known), had = card;
    if (card) card.remove();
    for (const c of cards) c.classList.toggle('on', c === cards[i]);
    const lines = p.lines || (p.note ? String(p.note).split(/(?<=[.!?])\s+(?=[A-Z"])/) : [p.state === 'saved' ? `${p.name} is safe at camp.` : p.state === 'taken' ? `${p.name} was dragged away. They can still be found.` : 'Still out there.']);
    const step = d => () => show((i + d + people.length) % people.length);
    card = el('div', { class: 'deskReader deskWho', role: 'dialog', 'aria-label': p.name || 'Unknown' },
      el('article', { class: 'deskSheet deskWhoCard ' + p.state },
        el('button', { class: 'deskX', type: 'button', 'aria-label': 'Close', text: '\u00d7', onclick: shut }),
        el('div', { class: 'deskWhoPic' }, face ? bigPhoto(p.kind, p.id) : el('span', { class: 'deskUnknown', 'aria-hidden': 'true', text: '?' }),
          el('em', { class: 'deskStamp big ' + p.state, text: BIG[p.state] })),
        el('h4', { text: p.name || 'Unknown' }), p.sub ? el('p', { class: 'deskFrom', text: p.sub }) : null,
        el('div', { class: 'deskNote' }, lines.map(t => el('p', { text: t }))),
        people.length > 1 ? el('div', { class: 'deskWhoNav' },
          el('button', { class: 'deskBtn ghost', type: 'button', 'aria-label': 'Previous person', text: '\u2039', onclick: step(-1) }),
          el('span', { text: `${i + 1} of ${people.length}` }),
          el('button', { class: 'deskBtn ghost', type: 'button', 'aria-label': 'Next person', text: '\u203a', onclick: step(1) })) : null));
    card.addEventListener('click', e => { if (e.target === card) shut(); });
    const desk = board.closest('.desk');
    if (!desk) card.classList.add('loose');           // not on a desk panel: it covers the whole screen itself
    (desk || document.body).append(card);
    // (a desk panel closes a .deskReader on Esc by itself; anywhere else, and to clear the lit photo, this does)
    if (!onKey) { onKey = e => { if (!card || !card.isConnected) { shut(); return; } if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); shut(); } else if (e.key === 'ArrowLeft') step(-1)(); else if (e.key === 'ArrowRight') step(1)(); }; window.addEventListener('keydown', onKey, true); }
    if (!had) card.querySelector('.deskX').focus();
    if (onPick) onPick(p);
  };
  const cards = people.map((p, i) => {
    const b = el('button', { class: 'deskPhoto ' + p.state + (p.known ? ' known' : ''), type: 'button', 'data-id': p.id, style: `--r:${((i * 37) % 7 - 3) * 0.7}deg`, 'aria-label': `${p.name || 'Unknown'}: ${p.state === 'saved' ? 'saved' : p.state === 'taken' ? 'taken' : OUT}`,
      onclick: () => show(i) },
      el('i', { class: 'deskClip', 'aria-hidden': 'true' }),
      el('span', { class: 'deskPic' }, p.state === 'waiting' && !p.known ? el('span', { class: 'deskUnknown', 'aria-hidden': 'true', text: '?' }) : photo(p.kind, p.id)),
      el('span', { class: 'deskName', text: p.state === 'waiting' && !p.name ? '?' : p.name }),
      p.state !== 'waiting' ? el('em', { class: 'deskStamp ' + p.state, 'aria-hidden': 'true', text: STAMP[p.state] }) : null);
    return b;
  });
  const n = k => people.filter(p => p.state === k).length;
  board.append(
    el('p', { class: 'deskTally', text: `${n('saved')} ${words.saved || 'saved'}` + (n('taken') ? ` · ${n('taken')} taken` : '') + (n('waiting') ? ` · ${n('waiting')} ${OUT}` : '') }),
    el('div', { class: 'deskPhotos' }, cards));
  board.open = id => { const i = people.findIndex(p => p.id === id); if (i >= 0) show(i); };
  board.shut = shut;
  return board;
}

// journal(pages, onRead) -> the pages you've found, pinned up. pages: [{ id, title, text, from,
// found, isNew }]. A found page opens to read (in place, over the panel); one not found yet is a
// dark sheet with a question mark. onRead(page) is called when a page is opened.
export function journal(pages, onRead) {
  const wrap = el('div', { class: 'deskJournal' });
  const read = pg => {
    const sheet = el('div', { class: 'deskReader', role: 'dialog', 'aria-label': pg.title },
      el('article', { class: 'deskSheet' }, el('i', { class: 'deskPin', 'aria-hidden': 'true' }),
        el('h4', { text: pg.title }), pg.from ? el('p', { class: 'deskFrom', text: pg.from }) : null,
        String(pg.text || '').split(/\n+/).map(t => el('p', { text: t })),
        el('button', { class: 'deskBtn', type: 'button', text: 'Put it back', onclick: () => sheet.remove() })));
    sheet.addEventListener('click', e => { if (e.target === sheet) sheet.remove(); });
    (wrap.closest('.desk') || wrap).append(sheet); sheet.querySelector('button').focus();
    if (onRead) onRead(pg);
  };
  wrap.append(...pages.map((pg, i) => pg.found
    ? el('button', { class: 'deskPage' + (pg.isNew ? ' new' : ''), type: 'button', 'data-id': pg.id, style: `--r:${((i * 53) % 5 - 2) * 0.8}deg`, onclick: e => { e.currentTarget.classList.remove('new'); read(pg); } },
        el('i', { class: 'deskPin', 'aria-hidden': 'true' }), el('b', { text: pg.title }), el('span', { class: 'deskLines', 'aria-hidden': 'true' }), pg.isNew ? el('em', { class: 'deskNew', text: 'New' }) : null)
    : el('div', { class: 'deskPage lost', style: `--r:${((i * 53) % 5 - 2) * 0.8}deg`, 'aria-label': 'A page not found yet' }, el('i', { class: 'deskPin', 'aria-hidden': 'true' }), el('span', { class: 'deskUnknown', 'aria-hidden': 'true', text: '?' }), pg.hint ? el('small', { text: pg.hint }) : null)));
  return wrap;
}

// partsTrays(parts) -> three trays with what you hold. parts: { electronics, engine, scrap }
export function partsTrays(parts) {
  return el('div', { class: 'deskTrays' }, PARTS.map((p, k) => {
    const n = parts[p.id] || 0, bits = Math.min(14, n);
    return el('div', { class: 'deskTray', 'data-part': p.id, 'aria-label': `${p.name}: ${n}` },
      el('span', { class: 'deskBits', 'aria-hidden': 'true' }, Array.from({ length: bits }, (_, i) => el('i', { style: `background:${p.color};left:${6 + ((i * 29 + k * 7) % 78)}%;top:${10 + ((i * 47 + k * 13) % 46)}%;transform:rotate(${(i * 67) % 180}deg)` }))),
      el('span', { class: 'deskTrayName' }, iconEl(p.id, 22, ''), p.name), el('b', { text: String(n) }));
  }));
}
// what something costs, as chips: cost { electronics: 2, scrap: 1 }, have { ... } (short ones go red)
export function costChips(cost, have = {}) {
  return el('span', { class: 'deskCost' }, Object.keys(cost || {}).filter(k => cost[k] > 0).map(k => { const p = partOf(k), short = (have[k] || 0) < cost[k]; return el('span', { class: 'deskChip' + (short ? ' short' : ''), 'aria-label': `${cost[k]} ${p.name}${short ? ' (not enough)' : ''}` }, iconEl(k, 18, ''), el('b', { text: String(cost[k]) }), el('span', { text: p.short })); }));
}

// workshopList(items, onBuild, have) -> things that can be built. items: [{ id, name, desc, color,
// count, cost: { electronics, engine, scrap }, can, why, button }]. `count` is how many you own
// (left out for upgrades), `can` false greys the button and `why` says why not. `have` is the parts
// you hold, so a cost you can't meet shows red. onBuild(item) is called on the button.
export function workshopList(items, onBuild, have = {}) {
  return el('ul', { class: 'deskList' }, items.map(it => el('li', { class: 'deskItem' + (it.can === false ? ' cant' : ''), 'data-id': it.id },
    mark(it, 30),
    el('div', { class: 'deskWhat' }, el('b', { text: it.name }), it.count != null ? el('span', { class: 'deskHave', text: 'You have ' + it.count }) : null, it.desc ? el('p', { text: it.desc }) : null,
      el('div', { class: 'deskRow' }, costChips(it.cost, have), it.can === false && it.why ? el('small', { text: it.why }) : null)),
    el('button', { class: 'deskBtn small', type: 'button', disabled: it.can === false ? '' : null, text: it.button || 'Build', onclick: () => onBuild && onBuild(it) }))));
}

// beltPicker(owned, belt, onChange, { slots, fixed }) -> the belt laid out, and what you own under
// it. owned: [{ id, name, count, color, desc, isNew }]; belt: the ids on it now. Tap something you
// own to put it on the belt (when the belt is full it takes the place of the one put on longest
// ago, but never the noisemaker's: new players depend on it, so only they take that off); tap it again, or its slot, to take it off. onChange(ids) gets the new belt each time.
// `fixed` are the things that are always with you: [{ name, count, color }] (boost, health packs).
export function beltPicker(owned, belt, onChange, o = {}) {
  const slots = o.slots || 2; let on = belt.filter(id => owned.some(d => d.id === id)).slice(0, slots);
  const strip = el('div', { class: 'deskBelt' }), shelf = el('div', { class: 'deskShelf' }), say = el('p', { class: 'deskNote deskBeltSay', 'aria-live': 'polite' });
  const dev = id => owned.find(d => d.id === id);
  // what a tap did is said in one line under the belt: what came off as well as what went on
  const flip = id => {
    const was = on;
    if (on.includes(id)) on = on.filter(v => v !== id); else { if (on.length >= slots) { const off = on.find(v => v !== 'noise') || on[0]; on = on.filter(v => v !== off); } on = [...on, id]; }
    draw(); say.textContent = [...was.filter(v => !on.includes(v)).map(v => `${dev(v).name} is off.`), on.includes(id) ? `${dev(id).name} is on.` : ''].filter(Boolean).join(' ');
    if (onChange) onChange([...on]);
  };
  function draw() {
    strip.replaceChildren(
      ...Array.from({ length: slots }, (_, i) => { const d = dev(on[i]); return el('button', { class: 'deskSlot' + (d ? '' : ' empty'), type: 'button', 'data-slot': i, 'aria-label': d ? `${d.name}, ${d.count}. Tap to take off the belt` : 'Empty belt slot', onclick: () => { if (d) flip(d.id); else say.textContent = 'Tap a device below to put it here.'; } }, d ? mark(d, 22) : null, el('span', { text: d ? d.short || d.name : 'Empty' }), d ? el('b', { text: String(d.count) }) : null, d ? el('i', { class: 'deskOff', 'aria-hidden': 'true', text: '\u00d7' }) : null); }),
      el('i', { class: 'deskBuckle', 'aria-hidden': 'true' }),
      ...(o.fixed || []).map(f => el('div', { class: 'deskSlot fixed', 'aria-label': `${f.name}, ${f.count}, always with you` }, mark(f, 22), el('span', { text: f.name }), el('b', { text: String(f.count) }))));
    shelf.replaceChildren(...owned.map(d => el('button', { class: 'deskDev' + (on.includes(d.id) ? ' on' : '') + (d.count ? '' : ' none'), type: 'button', 'data-id': d.id, 'aria-pressed': on.includes(d.id) ? 'true' : 'false', onclick: () => flip(d.id) },
      mark(d, 30), el('span', { class: 'deskDevName' }, el('b', { text: d.name }), d.desc ? el('small', { text: d.desc }) : null), el('span', { class: 'deskDevCount', text: '×' + d.count }), d.isNew ? el('em', { class: 'deskNew', text: 'New' }) : null, el('span', { class: 'deskTick', 'aria-hidden': 'true' }, el('span', { text: on.includes(d.id) ? '\u2713 On' : 'Put on' }), on.includes(d.id) ? el('small', { text: 'Tap to take off' }) : null))));
  }
  draw();
  return el('div', { class: 'deskPicker' }, el('p', { class: 'deskAsk', text: `Tap a device to put it on your belt. You can carry ${slots}.` }), el('div', { class: 'deskWorn' }, strip, say), shelf);
}

// a page laid on the desk for a briefing or a notice: paper(title, [lines]) -> element
export const paper = (title, lines, o = {}) => el('article', { class: 'deskSheet inline' + (o.tilt ? ' tilt' : '') }, el('i', { class: 'deskPin', 'aria-hidden': 'true' }), title ? el('h4', { text: title }) : null, [].concat(lines).map(t => (typeof t === 'string' ? el('p', { text: t }) : t)));
