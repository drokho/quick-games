// AFTER A MISSION: who got out, who was lost, and what changed at camp (new people, benefits,
// reunions, radio batteries, levels opened). Then a card for each family brought back together.
import { statusOf } from './progress.js';
import { portrait } from './sprites.js';
import { carrying, clear, clockText, el, names, screen } from './ui.js';

let root = null, modal = null;
export function initResult() {
  root = screen('mResult', 'Mission result');
  modal = screen('mReunion', 'Reunion'); modal.classList.add('mModal');
}

const faces = list => el('div', { class: 'mFaces' }, list.map(q => el('span', {}, portrait(q.type, 46), el('small', { text: q.name }))));

// ch is what bank() in progress.js returned. opts: { onMap(), onAgain() }
export function showResult(levels, lv, ch, opts) {
  const st = statusOf(levels, lv), out = ch.outcome === 'escaped', radio = ch.method === 'radio';
  const title = !out ? (ch.outcome === 'froze' ? 'You froze' : 'It got you') : radio ? 'Radio extraction' : ch.saved.length === st.of ? 'Everyone got out' : 'You got out';
  const bat = ch.batteries.after - ch.batteries.before;
  // someone lost on this run who was saved on an earlier one is still safe: a replay never takes anyone back
  const safe = ch.lost.filter(q => ch.banked.includes(q.id)), gone = ch.lost.filter(q => !ch.banked.includes(q.id));
  const changes = [
    ch.fresh.length ? el('li', {}, el('b', { text: 'New at camp: ' }), names(ch.fresh.map(q => q.name)) + '.') : null,
    ...ch.benefits.map(b => el('li', {}, el('b', { text: 'Now on for every mission: ' }), b.text + '.')),
    ...ch.reunions.map(([a, b]) => el('li', {}, el('b', { text: 'Reunited: ' }), `${a.name} and ${b.name}.`)),
    ch.completeNow ? el('li', {}, el('b', { text: 'Level complete: ' }), 'everyone here is saved. You earned a radio battery.') : null,
    radio ? el('li', {}, el('b', { text: 'Radio battery used. ' }), `${ch.batteries.after} left.`) : null,
    !radio && !ch.completeNow && bat ? el('li', {}, el('b', { text: 'Radio batteries: ' }), String(ch.batteries.after)) : null,
    ch.stock ? el('li', { id: 'mResultStock' }, el('b', { text: out ? 'You came out carrying: ' : 'Your supplies are back to what you went in with: ' }), carrying(ch.stock.after) + '.') : null,
    ...ch.opened.map(l => el('li', {}, el('b', { text: 'Opened: ' }), l.name + '.'))
  ].filter(Boolean);
  clear(root);
  root.append(
    el('div', { class: 'mScroll mPad', tabindex: '0' },
      el('p', { class: 'mKicker', text: lv.name }),
      el('h2', { id: 'mResultTitle', text: title }),
      el('p', { class: 'mLead', text: out ? `Time ${clockText(ch.time)}.` + (radio ? ' You left by radio, so this level is not complete.' : '') : 'Nobody got out this time. Everyone you saved before is still safe at camp.' }),
      out ? el('h3', { text: 'Got out this time' }) : null,
      out ? (ch.saved.length ? faces(ch.saved) : el('p', { class: 'mWhy', text: 'Only you.' })) : null,
      ch.lost.length ? el('h3', { text: 'Lost this time' }) : null,
      ch.lost.length ? faces(ch.lost) : null,
      gone.length ? el('p', { class: 'mWhy', text: `${names(gone.map(q => q.name))} can still be saved: play this level again.` }) : null,
      safe.length ? el('p', { class: 'mWhy', text: `${names(safe.map(q => q.name))} ${safe.length > 1 ? 'were' : 'was'} saved on an earlier run, so ${safe.length > 1 ? 'they are' : 'they are'} still safe at camp.` }) : null,
      changes.length ? el('h3', { text: 'What changed' }) : null,
      changes.length ? el('ul', { class: 'mChanges', id: 'mChanges' }, changes) : null,
      el('p', { class: 'mNoteLine', id: 'mTally', text: st.complete ? `This level: everyone saved (${st.of}/${st.of}).` : `This level: ${st.saved} of ${st.of} saved so far.` })),
    el('div', { class: 'mBar' },
      el('button', { class: 'mBtn ghost', id: 'mResultAgain', text: 'Try again', onclick: opts.onAgain }),
      el('button', { class: 'mBtn', id: 'mResultMap', text: 'Map', onclick: opts.onMap })));
  root.classList.add('on');
}
export function hideResult() { root.classList.remove('on'); }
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
      el('div', { class: 'mTogether' }, portrait(a.type, 84), portrait(b.type, b.relation === 'daughter' || b.relation === 'son' || b.relation === 'child' ? 64 : 84)),
      el('h2', { text: 'Together again' }),
      el('p', { class: 'mLead', id: 'mReunionText', text: `${a.name} has ${b.relation ? 'their ' + b.relation + ' ' : ''}${b.name} back.` }),
      el('button', { class: 'mBtn', id: 'mReunionOk', text: 'OK', onclick: next })));
    modal.classList.add('on');
    modal.querySelector('#mReunionOk').focus({ preventScroll: true });
  };
  next();
}
export const reunionOpen = () => modal.classList.contains('on');
