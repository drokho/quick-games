// AFTER A MISSION: who got out, who was dragged away, and what changed at camp (new people, benefits,
// reunions, levels opened). Then a card for each family brought back together.
import { itemChips } from '../core/icons.js';
import { statusOf } from './progress.js';
import { portrait } from './sprites.js';
import { DEVICES } from '../world/devices.js';
import { belt, kitCap, owned, partsText } from './gear.js';
import { clear, clockText, el, names, screen } from './ui.js';

let root = null, modal = null;
export function initResult() {
  root = screen('mResult', 'Mission result');
  modal = screen('mReunion', 'Reunion'); modal.classList.add('mModal');
}

const faces = list => el('div', { class: 'mFaces' }, list.map(q => el('span', {}, portrait(q.type, 46), el('small', { text: q.name }))));

// parts, devices sent to camp and the page (ch.gear from meta/gear.js bankGear)
// parts as chips: [icon n]
const PART_IDS = ['elec', 'engine', 'scrap'];
const partChips = got => itemChips(PART_IDS.filter(k => got[k]).map(k => ({ id: k, n: got[k] })), 22);
function gearLines(ch, out) {
  const g = ch.gear; if (!g) return [];
  const sent = Object.keys(g.toCamp.dev).map(id => ({ id, n: g.toCamp.dev[id], text: DEVICES[id].name.toLowerCase() })).concat(g.toCamp.kits ? [{ id: 'kit', n: g.toCamp.kits, text: `health pack${g.toCamp.kits > 1 ? 's' : ''}` }] : []);
  const t = g.parts.total, any = t.elec || t.engine || t.scrap;
  const from = [Object.keys(g.parts.found).length ? `found: ${partsText(g.parts.found)}` : null, Object.keys(g.parts.people).length ? `from the people you brought home: ${partsText(g.parts.people)}` : null, Object.keys(g.parts.first).length ? `first time out of here: ${partsText(g.parts.first)}` : null].filter(Boolean);
  return [
    g.page ? el('li', { id: 'mResultPage', class: 'mHasIco' }, itemChips([{ id: 'page' }], 22), el('b', { text: 'Page found: ' }), g.page.about === 'story' ? 'it is in the journal at camp.' : 'the scientists at camp are reading it. It is in the journal.') : null,
    out && any ? el('li', { id: 'mResultParts' }, el('b', { text: 'Parts for the workshop: ' }), partChips(t), el('span', { class: 'mSub', text: ` (${from.join('; ')}).` + (g.replay ? ' Everyone here was already saved, so what you found counts half.' : '') })) : null,
    !out && ch.outcome !== 'quit' ? el('li', { id: 'mResultParts' }, el('b', { text: 'Parts: ' }), 'none. What you pick up only counts if you get out.') : null,
    out && sent.length ? el('li', { id: 'mResultCamp' }, el('b', { text: 'Sent to camp: ' }), itemChips(sent, 22)) : null,
    ...(ch.built || []).map(b => el('li', { 'data-built': b.device }, el('b', { text: 'New device: ' }), itemChips([{ id: b.device, text: DEVICES[b.device].name }], 22)))
  ].filter(Boolean);
}

// ch is what bank() in progress.js returned. opts: { onMap(), onAgain() }
export function showResult(levels, lv, ch, opts) {
  const st = statusOf(levels, lv), out = ch.outcome === 'escaped', radio = ch.method === 'radio';
  const title = !out ? (ch.outcome === 'froze' ? 'You froze' : 'It got you') : radio ? 'Radio extraction' : ch.saved.length === st.of ? 'Everyone got out' : 'You got out';
  // someone dragged away on this run who was saved on an earlier one is still safe: a replay never takes anyone back
  const safe = ch.lost.filter(q => ch.banked.includes(q.id)), gone = ch.lost.filter(q => !ch.banked.includes(q.id));
  const changes = [
    ch.fresh.length ? el('li', {}, el('b', { text: 'New at camp: ' }), names(ch.fresh.map(q => q.name)) + '.') : null,
    ...ch.benefits.map(b => el('li', {}, el('b', { text: 'Now on for every mission: ' }), b.text + '.')),
    ...ch.reunions.map(([a, b]) => el('li', {}, el('b', { text: 'Reunited: ' }), `${a.name} and ${b.name}.`)),
    ch.completeNow ? el('li', {}, el('b', { text: 'Level complete: ' }), 'everyone here is saved.') : null,
    ...gearLines(ch, out),
    ch.stock ? el('li', { id: 'mResultStock' }, el('b', { text: out ? 'You have now: ' : 'Your supplies are back to what you went in with: ' }), itemChips([{ id: 'boost', n: owned('boost'), text: 'speed boosts' }, { id: 'kit', n: Math.min(owned('kit'), kitCap()), text: 'health packs' }, ...belt().map(id => ({ id, n: owned(id), text: DEVICES[id].name.toLowerCase() + 's' }))], 22)) : null,
    ...ch.opened.map(l => el('li', {}, el('b', { text: 'Opened: ' }), l.name + '.'))
  ].filter(Boolean);
  clear(root);
  root.append(
    el('div', { class: 'mScroll mPad', tabindex: '0' },
      el('p', { class: 'mKicker', text: lv.name }),
      el('h2', { id: 'mResultTitle', text: title }),
      el('p', { class: 'mLead', text: out ? `Time ${clockText(ch.time)}.` + (st.complete ? '' : radio ? ' You left by radio. The people still out there can be fetched on another try.' : '') : 'Nobody got out this time. Everyone you saved before is still safe at camp.' }),
      out ? el('h3', { text: 'Got out this time' }) : null,
      out ? (ch.saved.length ? faces(ch.saved) : el('p', { class: 'mWhy', text: 'Only you.' })) : null,
      ch.lost.length ? el('h3', { id: 'mResultTaken', text: 'Dragged away this time' }) : null,
      ch.lost.length ? faces(ch.lost) : null,
      gone.length ? el('p', { class: 'mWhy', text: `${names(gone.map(q => q.name))} ${gone.length > 1 ? 'are' : 'is'} alive, in a cocoon out there. Play this level again to break them out.` }) : null,
      safe.length ? el('p', { class: 'mWhy', text: `${names(safe.map(q => q.name))} ${safe.length > 1 ? 'were' : 'was'} saved on an earlier run, so they are still safe at camp.` }) : null,
      changes.length ? el('h3', { text: 'What changed' }) : null,
      changes.length ? el('ul', { class: 'mChanges', id: 'mChanges' }, changes) : null,
      el('p', { class: 'mNoteLine', id: 'mTally', text: st.complete ? `This level: everyone saved (${st.of}/${st.of}).` : `This level: ${st.saved} of ${st.of} saved so far` + (st.taken ? `, ${st.taken} taken.` : '.') })),
    el('div', { class: 'mBar' },
      el('button', { class: 'mBtn ghost', id: 'mResultAgain', text: 'Try again', onclick: opts.onAgain }),
      el('button', { class: 'mBtn', id: 'mResultMap', text: opts.mapLabel || 'Map', onclick: opts.onMap })));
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
