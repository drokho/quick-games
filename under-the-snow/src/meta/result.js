// AFTER A MISSION: THE FIELD REPORT (the owner picked this look, 2026-12-22). A typed report clipped to
// the lamp-lit desk: how it ended, a photo of everyone on the level stamped SAVED / AT CAMP / TAKEN /
// OUT THERE, a rubber-stamp verdict, a handwritten note; under it the haul in trays, what went to camp,
// what changed as label-maker strips, what you carry now, and the level's tally. Every fact the old
// plain screen showed is still here (ids kept for keys and tests: mResultTitle, mResultTaken, mChanges,
// mResultParts, mResultPage, mResultCamp, mResultStock, mTally, mResultAgain, mResultMap).
// The photos drop on one by one, the tray counts tick up and the stamp comes down last; a tap anywhere
// (or reduced motion) goes straight to the end, and the buttons work from the start.
// Then a card for each family brought back together.
import './result.css';
import { sfx } from '../core/audio.js';
import { iconEl, itemChips } from '../core/icons.js';
import { ESCAPES } from '../registry.js';
import { capName } from '../monsters/names.js';
import { DEVICES } from '../world/devices.js';
import { photo } from './camp/desk.js';
import { belt, kitCap, owned, partsText } from './gear.js';
import { peopleOf, startsCocooned, statusOf } from './progress.js';
import { portrait } from './sprites.js';
import { clear, clockText, el, names, screen } from './ui.js';

let root = null, modal = null, timers = [], reportNo = 0;
export function initResult() {
  root = screen('mResult', 'Mission result'); root.classList.add('rpt');
  modal = screen('mReunion', 'Reunion'); modal.classList.add('mModal');
}

const PART_IDS = ['elec', 'engine', 'scrap'], PART_NAME = { elec: 'Electronics', engine: 'Engine parts', scrap: 'Scrap' };
const partChips = got => itemChips(PART_IDS.filter(k => got[k]).map(k => ({ id: k, n: got[k] })), 18);
const STAMP = { saved: 'Saved', home: 'At camp', taken: 'Taken', out: 'Out there' };
// the rubber stamp: how it ended
function verdict(ch) {
  if (ch.outcome === 'froze') return { big: 'Frozen', small: 'Nobody got out', bad: true };
  if (ch.outcome !== 'escaped') return { big: 'Lost', small: 'Nobody got out', bad: true };
  const by = { helicopter: ['Extracted', 'By helicopter'], truck: ['Drove out', 'In the truck'], garage: ['Rode out', 'By snowmobile'], radio: ['Extracted', 'By radio pickup'] }[ch.method] || ['Got out', ''];
  return { big: by[0], small: by[1], bad: false };
}
// one line of the typed form: LABEL ........ value
const row = (label, value, id) => el('p', { class: 'rRow' }, el('span', { text: label }), el('i', { 'aria-hidden': 'true' }), el('b', id ? { id, text: value } : { text: value }));
const tape = text => el('li', { class: 'rTape' }, text);

// the end state: everything on the page, counts at their numbers
function finish() {
  for (const t of timers) clearTimeout(t); timers = [];
  if (!root || root.classList.contains('rDone')) return;
  root.classList.add('rDone');
  for (const b of root.querySelectorAll('[data-n]')) b.textContent = b.dataset.pre + b.dataset.n;
}
// count a tray up to its number
function tick(b, delay) {
  const n = +b.dataset.n, t0 = performance.now() + delay, dur = Math.min(900, 220 + n * 60);
  const step = now => { if (!b.isConnected || root.classList.contains('rDone')) return; const k = Math.max(0, Math.min(1, (now - t0) / dur)); b.textContent = b.dataset.pre + Math.round(n * k); if (k < 1) requestAnimationFrame(step); };
  b.textContent = b.dataset.pre + '0'; requestAnimationFrame(step);
}

// ch is what bank() in progress.js returned. opts: { onMap(), onAgain(), mapLabel }
export function showResult(levels, lv, ch, opts) {
  const st = statusOf(levels, lv), out = ch.outcome === 'escaped', radio = ch.method === 'radio';
  const title = !out ? (ch.outcome === 'froze' ? 'You froze' : capName(ch.by || 'leviathan') + ' got you') : radio ? 'Radio extraction' : ch.saved.length === st.of ? 'Everyone got out' : 'You got out';
  // someone dragged away on this run who was saved on an earlier one is still safe: a replay never takes anyone back
  const safe = ch.lost.filter(q => ch.banked.includes(q.id)), gone = ch.lost.filter(q => !ch.banked.includes(q.id));
  const ppl = peopleOf(lv), savedNow = new Set(ch.saved.map(q => q.id)), takenNow = new Set(gone.map(q => q.id)), stillTaken = new Set((ch.stillTaken || []).map(q => q.id));
  const stateOf = q => (savedNow.has(q.id) ? 'saved' : ch.banked.includes(q.id) ? 'home' : takenNow.has(q.id) || stillTaken.has(q.id) ? 'taken' : 'out');
  const waiting = ppl.filter(q => stateOf(q) === 'out'), wrapped = waiting.filter(q => startsCocooned(lv, q)), huts = waiting.filter(q => !startsCocooned(lv, q));
  const v = verdict(ch), g = ch.gear, way = out ? (radio ? 'Radio pickup' : (ESCAPES[ch.method] || {}).name || 'On foot') : 'none';
  for (const t of timers) clearTimeout(t); timers = [];
  root.classList.remove('rDone');
  const still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---- the report on its clipboard ----
  let d = 0.25;
  const photos = ppl.map((q, i) => { const s = stateOf(q); d += 0.16;
    return el('figure', { class: 'rPh ' + s, 'data-id': q.id, 'data-state': s, style: `--r:${((i * 37) % 7 - 3) * 0.8}deg;--d:${d.toFixed(2)}s`, 'aria-label': `${q.name}, ${q.typeName.toLowerCase()}: ${STAMP[s].toLowerCase()}` },
      el('i', { class: 'rClip', 'aria-hidden': 'true' }), el('span', { class: 'rFace' }, el('span', { class: 'rPic' }, photo(q.type, q.id)), el('em', { class: 'rSt ' + s, 'aria-hidden': 'true', text: STAMP[s] })),
      el('figcaption', {}, el('b', { text: q.name }), el('small', { text: q.typeName }))); });
  const stampAt = d + 0.45;
  const typed = [
    gone.length ? `${names(gone.map(q => q.name))} ${gone.length > 1 ? 'were' : 'was'} dragged away. ${gone.length > 1 ? 'They are alive, in cocoons' : 'They are alive, in a cocoon'} out there. Play this level again to break them out.` : null,
    safe.length ? `${names(safe.map(q => q.name))} ${safe.length > 1 ? 'were' : 'was'} dragged off this time but saved on an earlier run, so they are still safe at camp.` : null,
    wrapped.length && !st.complete ? `${names(wrapped.map(q => q.name))} ${wrapped.length > 1 ? 'are' : 'is'} still in a cocoon out there, alive.` : null,
    huts.length && !st.complete ? `${names(huts.map(q => q.name))} ${huts.length > 1 ? 'are' : 'is'} still waiting out there.` : null,
    out && radio && !st.complete ? 'You left by radio. The people still out there can be fetched on another try.' : null,
    out && !ch.saved.length ? 'Only you got out this time.' : null
  ].filter(Boolean);
  const sci = ppl.find(q => q.type === 'sci' && ch.banked.includes(q.id));
  const pageNote = g && g.page ? el('p', { class: 'rHand', id: 'mResultPage' }, iconEl('page', 20, ''), !out ? ' Page found! The page is kept: look in the journal at camp.' : g.page.about === 'story' ? ' Page found! The page is in the journal at camp.' : ` Page found! ${sci ? sci.name + ' is' : 'The scientists at camp are'} reading it. It is in the journal.`) : null;
  const hand = !out ? el('p', { class: 'rHand red', id: 'mResultLead', text: 'Nobody got out this time. Everyone you saved before is still safe at camp.' })
    : pageNote || (ch.completeNow ? el('p', { class: 'rHand', text: 'Everyone here is home.' }) : null);
  const paper = el('article', { class: 'rPaper' },
    el('i', { class: 'rBar', 'aria-hidden': 'true' }),
    el('p', { class: 'rHd' }, el('span', { text: 'Mountain rescue · Field report' }), el('span', { text: 'No. ' + String(++reportNo).padStart(2, '0') })),
    el('h2', { class: 'rName', text: lv.name }),
    row('Outcome', title, 'mResultTitle'),
    row('Way out', way),
    row('Time on the mountain', clockText(ch.time)),
    row('Brought home', out ? `${ch.saved.length} of ${ppl.length}` : `0 of ${ppl.length}`),
    ch.lost.length ? row('Dragged away', String(ch.lost.length), 'mResultTaken') : null,
    el('div', { class: 'rPhotos', id: 'mResultPhotos' }, photos),
    typed.map(t => el('p', { class: 'rTyped', text: t })),
    el('div', { class: 'rEnd' },
      el('div', { class: 'rStamp ' + (v.bad ? 'bad' : 'ok'), id: 'mResultStamp', style: `--d:${stampAt.toFixed(2)}s`, role: 'img', 'aria-label': `${v.big}${v.small ? ', ' + v.small.toLowerCase() : ''}` }, el('b', { text: v.big }), v.small ? el('small', { text: v.small }) : null),
      hand),
    !out ? pageNote : null);      // a page kept from a failed mission is still yours

  // ---- the haul: parts in trays, what went to camp ----
  const t = g ? g.parts.total : {}, any = out && g && (t.elec || t.engine || t.scrap);
  const sent = g ? Object.keys(g.toCamp.dev).map(id => ({ id, n: g.toCamp.dev[id], text: DEVICES[id].name.toLowerCase() })).concat(g.toCamp.kits ? [{ id: 'kit', n: g.toCamp.kits, text: `health pack${g.toCamp.kits > 1 ? 's' : ''}` }] : []) : [];
  const from = g ? [['found', g.parts.found], ['from the people you brought home', g.parts.people], ['first time out of here', g.parts.first]].filter(([, got]) => Object.keys(got).length) : [];
  const haul = out && g ? el('section', { class: 'rSec', id: 'mResultParts' },
    el('h3', {}, el('span', { text: 'The haul' }), Object.keys(g.parts.first || {}).length ? el('em', { text: 'first time out: bonus included' }) : g.replay ? el('em', { text: 'everyone was saved already: half pay' }) : null),
    el('div', { class: 'rTrays' }, PART_IDS.map((k, i) => el('div', { class: 'rTray' + (t[k] ? '' : ' none'), 'data-part': k, 'aria-label': `${t[k] || 0} ${PART_NAME[k].toLowerCase()}` },
      iconEl(k, 30, ''), el('b', { 'data-n': t[k] || 0, 'data-pre': '+', 'data-delay': 500 + i * 220, text: '+' + (t[k] || 0) }), el('span', { text: PART_NAME[k] })))),
    any ? el('p', { class: 'rFrom' }, from.flatMap(([label, got], i) => [(i ? ' · ' : '') + label + ': ', partChips(got)])) : el('p', { class: 'rFrom', text: 'No parts this time.' }),
    any && g.replay ? el('p', { class: 'rFrom', text: 'Everyone here was already saved, so what you found counts half.' }) : null,
    el('p', { class: 'rSr', text: `Parts for the workshop: ${partsText(t)}.` }),
    sent.length ? el('div', { class: 'rTag', id: 'mResultCamp' }, el('span', { text: 'Sent to camp' }), itemChips(sent, 20)) : null)
    : !out ? el('section', { class: 'rSec', id: 'mResultParts' }, el('h3', {}, el('span', { text: 'The haul' }), el('em', { text: 'left on the mountain' })),
      el('p', { class: 'rFrom', text: 'Parts: none. What you pick up only counts if you get out.' })) : null;

  // ---- what changed, as label-maker strips ----
  const on = ch.benefits.map(b => tape(b.text));
  const news = [
    ch.fresh.length ? tape('New at camp: ' + names(ch.fresh.map(q => q.name))) : null,
    ...ch.reunions.map(([a, b]) => tape(`Reunited: ${a.name} and ${b.name}`)),
    ch.completeNow ? tape('Level complete: everyone here is saved') : null,
    ...(ch.built || []).map(b => el('li', { class: 'rTape', 'data-built': b.device }, iconEl(b.device, 18, ''), ' New device: ' + DEVICES[b.device].name)),
    ...ch.opened.map(l => tape('Opened: ' + l.name))
  ].filter(Boolean);
  const changes = on.length || news.length ? el('section', { class: 'rSec', id: 'mChanges' },
    on.length ? [el('h3', {}, el('span', { text: 'Now on for every mission' })), el('ul', { class: 'rTapes' }, on)] : null,
    news.length ? [el('h3', {}, el('span', { text: 'News' })), el('ul', { class: 'rTapes' }, news)] : null) : null;

  // ---- what you carry now, and the level's tally ----
  const stock = ch.stock ? el('section', { class: 'rStock', id: 'mResultStock' }, el('em', { text: out ? 'You have now' : 'Your supplies are back to what you went in with' }),
    itemChips([{ id: 'boost', n: owned('boost'), text: 'speed boosts' }, { id: 'kit', n: Math.min(owned('kit'), kitCap()), text: 'health packs' }, ...belt().map(id => ({ id, n: owned(id), text: DEVICES[id].name.toLowerCase() + 's' }))], 20)) : null;
  const tally = el('p', { class: 'rTally', id: 'mTally', text: st.complete ? `This level: everyone saved (${st.of}/${st.of}).` : `This level: ${st.saved} of ${st.of} saved so far` + (st.taken ? `, ${st.taken} taken.` : '.') });

  const again = el('button', { class: 'rBtn' + (out ? ' ghost' : ''), id: 'mResultAgain', type: 'button', text: 'Try again', onclick: opts.onAgain });
  const map = el('button', { class: 'rBtn' + (out ? '' : ' ghost'), id: 'mResultMap', type: 'button', text: opts.mapLabel || 'Map', onclick: opts.onMap });
  clear(root);
  const scroll = el('div', { class: 'mScroll rScroll', tabindex: '0', onpointerdown: finish }, el('div', { class: 'rWrap' }, paper, haul, changes, stock, tally));
  root.append(scroll, el('div', { class: 'rFoot' }, out ? [again, map] : [map, again]));
  root.classList.add('on');
  if (still || (window.__test && window.__test.autoDismiss)) { finish(); return; }
  for (const b of root.querySelectorAll('[data-n]')) tick(b, +b.dataset.delay);
  timers.push(setTimeout(() => { if (resultOpen() && !root.classList.contains('rDone')) { try { sfx.thump(); } catch (e) { /* no sound yet */ } } }, stampAt * 1000 + 120));
  timers.push(setTimeout(finish, stampAt * 1000 + 1200));
}
export function hideResult() { for (const t of timers) clearTimeout(t); timers = []; root.classList.remove('on'); }
export const resultOpen = () => root.classList.contains('on');

// One card per family brought back together, then done().
export function showReunions(pairs, done) {
  const list = pairs.slice();
  const next = () => {
    const pair = list.shift();
    if (!pair) { modal.classList.remove('on'); done(); return; }
    let [a, b] = pair;
    if (a.relation && !b.relation) [a, b] = [b, a];   // the relation word describes the second one
    clear(modal);
    modal.append(el('div', { class: 'mCard' },
      el('p', { class: 'mKicker', text: 'At camp' }),
      el('div', { class: 'mTogether' }, portrait(a.type, 84, a.id), portrait(b.type, b.relation === 'daughter' || b.relation === 'son' || b.relation === 'child' ? 64 : 84, b.id)),
      el('h2', { text: 'Together again' }),
      el('p', { class: 'mLead', id: 'mReunionText', text: `${a.name} has ${b.relation ? 'their ' + b.relation + ' ' : ''}${b.name} back.` }),
      el('button', { class: 'mBtn', id: 'mReunionOk', text: 'OK', onclick: next })));
    modal.classList.add('on');
    modal.querySelector('#mReunionOk').focus({ preventScroll: true });
  };
  next();
}
export const reunionOpen = () => modal.classList.contains('on');
