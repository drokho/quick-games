// THE BRIEFING: the card before a level. Who is out there (useful, or a rescue and who's waiting
// for them), who the way out needs, who makes it harder, and who you've already saved.
import { ESCAPES, PEOPLE } from '../registry.js';
import { peopleOf, relativeOf, statusOf, zoneName, zoneOf } from './progress.js';
import { allSaved, save, savedIn } from './save.js';
import { portrait } from './sprites.js';
import { carrying, clear, el, names, screen } from './ui.js';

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

// opts: { onStart(), onBack(), backLabel }
export function showBriefing(levels, lv, opts) {
  const ppl = peopleOf(lv), got = savedIn(lv.id), st = statusOf(levels, lv);
  const esc = ESCAPES[lv.escape.type];
  const need = esc && esc.requires ? esc.requires.map(id => (PEOPLE[id] ? PEOPLE[id].the : id)) : [];
  const hard = ppl.filter(q => q.harder);
  clear(root);
  root.append(
    el('div', { class: 'mScroll mPad', tabindex: '0' },
      el('p', { class: 'mKicker', text: zoneName(zoneOf(lv)) }),
      el('h2', { text: lv.name }),
      lv.briefing && lv.briefing.text ? el('p', { class: 'mLead', text: lv.briefing.text }) : null,
      st.saved ? el('p', { class: 'mNoteLine', text: st.complete ? 'You have already saved everyone here.' : `You have already saved ${st.saved} of ${st.of} here. Anyone ticked stays saved whatever happens.` }) : null,
      el('h3', { text: 'Who is out there' }),
      el('ul', { class: 'mPeople' }, ppl.map(q => el('li', { class: got.has(q.id) ? 'got' : '' },
        portrait(q.type, 54),
        el('div', {},
          el('p', { class: 'mWho' }, el('b', { text: q.name }), el('span', { text: ' · ' + q.typeName }),
            el('em', { class: 'mTag ' + q.kind, text: q.kind === 'useful' ? 'Useful' : 'Rescue' }),
            got.has(q.id) ? el('em', { class: 'mTag done', text: '✓ Saved' }) : null),
          q.kind === 'useful' && q.benefit ? el('p', { class: 'mWhy', text: 'At camp: ' + q.benefit + '.' }) : null,
          familyLine(levels, q) ? el('p', { class: 'mWhy', text: familyLine(levels, q) }) : null,
          q.harder ? el('p', { class: 'mWhy hard', text: 'Harder: ' + q.harder + '.' }) : null)))),
      el('h3', { text: 'The way out' }),
      el('p', { text: esc ? `${esc.name}.` + (need.length ? ` You need ${names(need)} for it.` : '') : 'Unknown.' }),
      hard.length ? el('p', { text: `${names(hard.map(q => q.name))} will make this harder. Plan the order you fetch people in.` }) : null,
      el('p', { class: 'mWhy', id: 'mBriefStock', text: `Carrying: ${carrying(save().stock)}. What you get out with comes with you to the next level.` }),
      el('p', { class: 'mWhy', text: save().batteries > 0
        ? `Radio batteries: ${save().batteries}. If it goes wrong you can radio for an extraction with whoever you have. It uses a battery.`
        : 'No radio batteries: there is no extraction if it goes wrong. Saving everyone on a level earns one.' })),
    el('div', { class: 'mBar' },
      el('button', { class: 'mBtn ghost', id: 'mBriefBack', text: opts.backLabel || 'Map', onclick: opts.onBack }),
      el('button', { class: 'mBtn', id: 'mBriefStart', text: 'Start', onclick: opts.onStart })));
  root.classList.add('on');
  root.querySelector('.mScroll').scrollTop = 0;
}
export function hideBriefing() { root.classList.remove('on'); }
export const briefingOpen = () => root.classList.contains('on');
