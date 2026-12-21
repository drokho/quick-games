// THE BRIEFING: the card before a level. Who is out there (useful, or a rescue and who's waiting
// for them), where each of them is for THIS attempt (saved and at camp, taken and in a cocoon, or
// waiting to be found), how you get out, and who makes it harder.
import { ESCAPES, PEOPLE } from '../registry.js';
import { attemptFor, peopleOf, relativeOf, stateOf, statusOf, zoneName, zoneOf } from './progress.js';
import { allSaved, save, savedIn } from './save.js';
import { portrait } from './sprites.js';
import { DEVICES } from '../world/devices.js';
import { belt, owned } from './gear.js';
import { clear, el, names, screen } from './ui.js';
import { beltBlock } from './workshop.js';

let root = null;
export function initBriefing() { root = screen('mBrief', 'Mission briefing'); }

// how a person is described next to their relative: "Mara's daughter", or who is waiting
function familyLine(levels, q) {
  const r = relativeOf(levels, q);
  if (!r) return null;
  const home = allSaved().has(r.id);
  if (q.relation) return `${r.name}'s ${q.relation}` + (home ? `. ${r.name} is waiting at camp.` : `. ${r.name} hasn't been found yet.`);
  return home ? `${r.name} is waiting for them at camp.` : `Family of ${r.name}, who hasn't been found yet.`;
}

const beltLine = () => belt().map(id => `${DEVICES[id].name} ×${owned(id)}`).join(', ') || 'nothing';

// opts: { onStart(), onBack(), backLabel }
export function showBriefing(levels, lv, opts) {
  const ppl = peopleOf(lv), got = savedIn(lv.id), st = statusOf(levels, lv);
  const esc = ESCAPES[lv.escape.type];
  const need = esc && esc.requires ? esc.requires.map(id => (PEOPLE[id] ? PEOPLE[id].the : id)) : [];
  const at = attemptFor(levels, lv), out = ppl.filter(q => at.forFun || stateOf(lv, q) !== 'saved');
  const hard = out.filter(q => q.harder);
  // each person's place this attempt: [tag class, tag text]
  const tagOf = q => { const s = stateOf(lv, q); return s === 'saved' ? ['done', '✓ Saved: at camp'] : s === 'taken' ? ['taken', 'Taken: in a cocoon'] : ['wait', 'Waiting to be found']; };
  clear(root);
  root.append(
    el('div', { class: 'mScroll mPad', tabindex: '0' },
      el('p', { class: 'mKicker', text: zoneName(zoneOf(lv)) }),
      el('h2', { text: lv.name }),
      lv.briefing && lv.briefing.text ? el('p', { class: 'mLead', text: lv.briefing.text }) : null,
      st.complete ? el('p', { class: 'mNoteLine', id: 'mBriefFun', text: 'You have saved everyone here. Playing it again is for fun: everyone is out there as on a first visit, and nobody new is saved.' })
        : st.saved || st.taken ? el('p', { class: 'mNoteLine', id: 'mBriefFun', text: `${st.saved} of ${st.of} saved here. This time you are going back for ${names(out.map(q => q.name))}.` }) : null,
      // what's on your belt, at the top: tap it to jump to the picker further down
      el('button', { class: 'mBeltJump', id: 'mBeltJump', onclick: () => { const b = root.querySelector('#mBeltH'); if (b) b.scrollIntoView({ block: 'start' }); } },
        el('b', { text: 'Your belt: ' }), el('span', { id: 'mBeltNow', text: beltLine() }), el('em', { text: 'Change' })),
      el('h3', { text: 'Who is out there' }),
      el('ul', { class: 'mPeople' }, ppl.map(q => el('li', { class: got.has(q.id) ? 'got' : '', 'data-state': stateOf(lv, q) },
        portrait(q.type, 54),
        el('div', {},
          el('p', { class: 'mWho' }, el('b', { text: q.name }), el('span', { text: ' · ' + q.typeName }),
            el('em', { class: 'mTag ' + q.kind, text: q.kind === 'useful' ? 'Useful' : 'Rescue' }),
            el('em', { class: 'mTag ' + tagOf(q)[0], text: tagOf(q)[1] })),
          stateOf(lv, q) === 'taken' ? el('p', { class: 'mWhy hard', text: 'Dragged away on an earlier try. Your tracker points to the cocoon: stand on it and keep still, 15 seconds in all, to break them out.' }) : null,
          q.kind === 'useful' && q.benefit ? el('p', { class: 'mWhy', text: 'At camp: ' + q.benefit + '.' }) : null,
          familyLine(levels, q) ? el('p', { class: 'mWhy', text: familyLine(levels, q) }) : null,
          q.harder ? el('p', { class: 'mWhy hard', text: 'Harder: ' + q.harder + '.' }) : null)))),
      el('h3', { text: 'The way out' }),
      el('p', { id: 'mBriefWay', text: at.noVehicle ? `${(esc && esc.goneText) || 'The way out has gone.'} Radio for pickup when you have them.` : esc ? `${esc.name}.` + (need.length ? ` You need ${names(need)} for it.` : '') : 'Unknown.' }),
      hard.length ? el('p', { text: `${names(hard.map(q => q.name))} will make this harder. Plan the order you fetch people in.` }) : null,
      el('h3', { id: 'mBeltH', text: 'Your belt' }),
      beltBlock(levels, lv),
      el('p', { class: 'mWhy', id: 'mBriefStock', text: 'What you get out with comes back with you. Parts and anything you find that is not on your belt go to camp, if you get out.' }),
      el('p', { class: 'mWhy', id: 'mBriefRadio', text: at.noVehicle
        ? 'The Radio button calls a helicopter to a flare about 300m from where you call it, 60 seconds later. Get there with whoever is with you: every monster hears the call.'
        : 'You can also leave at any time with the Radio button: a helicopter comes to a flare about 300m away in 60 seconds for you and whoever is with you, and anyone else stays out here for next time. Every monster hears the call.' })),
    el('div', { class: 'mBar' },
      el('button', { class: 'mBtn ghost', id: 'mBriefBack', text: opts.backLabel || 'Map', onclick: opts.onBack }),
      el('button', { class: 'mBtn', id: 'mBriefStart', text: 'Start', onclick: opts.onStart })));
  root.classList.add('on');
  root.querySelector('.mScroll').scrollTop = 0;
}
export function hideBriefing() { root.classList.remove('on'); }
export const briefingOpen = () => root.classList.contains('on');
