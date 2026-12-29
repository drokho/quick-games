// THE BRIEFING: the field desk before a level (meta/camp/desk.js). The job on a sheet of paper,
// a photo of everyone on the level with where each of them is for THIS attempt (saved and at camp,
// taken and in a cocoon, or waiting to be found), how you get out and who makes it harder, whether
// the level's page is still out there, and your belt. The belt you last chose is already on, so
// Start needs nothing else.
import { ESCAPES, PEOPLE } from '../registry.js';
import { deskButton, panel, paper, photoBoard, section } from './camp/desk.js';
import { attemptFor, bringsBonus, peopleOf, relativeOf, inCocoon, startsCocooned, stateOf, statusOf, zoneName, zoneOf } from './progress.js';
import { allSaved, levelRec } from './save.js';
import { clear, el, names, screen } from './ui.js';
import { beltJump, beltView } from './workshop.js';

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
// everything about one person on this level, shown under the board when their photo is tapped
function noteOf(levels, lv, q) {
  const s = stateOf(lv, q);
  return [
    s === 'saved' ? 'Saved: at camp.' : s === 'taken' ? `Dragged away on an earlier try. ${q.name} is alive in a cocoon: your tracker points to the cocoon. Stand on it and keep still, 15 seconds in all, to break it open.` : startsCocooned(lv, q) ? `Taken before you got here. ${q.name} is alive in a cocoon: your tracker points to the cocoon. Stand on it and keep still, 15 seconds in all, to break it open.` : 'Waiting to be found.',
    q.kind === 'useful' && bringsBonus(levels, q) ? `At camp: ${q.benefit}.` : '',
    familyLine(levels, q) || '',
    q.harder ? `Harder: ${q.harder}.` : ''
  ].filter(Boolean);
}

// opts: { onStart(), onBack(), backLabel }
export function showBriefing(levels, lv, opts) {
  const ppl = peopleOf(lv), st = statusOf(levels, lv);
  const esc = ESCAPES[lv.escape.type];
  const need = esc && esc.requires ? esc.requires.map(id => (PEOPLE[id] ? PEOPLE[id].the : id)) : [];
  const at = attemptFor(levels, lv), out = ppl.filter(q => at.forFun || stateOf(lv, q) !== 'saved');
  const hard = out.filter(q => q.harder);
  const job = [
    lv.briefing && lv.briefing.text ? lv.briefing.text : null,
    st.complete ? el('p', { class: 'deskMark', id: 'mBriefFun', text: 'You have saved everyone here. Playing this level again is for fun: everyone is out there as on a first visit, and nobody new is saved.' })
      : st.saved || st.taken ? el('p', { class: 'deskMark', id: 'mBriefFun', text: `${st.saved} of ${st.of} saved here. This time you are going back for ${names(out.map(q => q.name))}.` }) : null
  ].filter(Boolean);
  const board = photoBoard(ppl.map(q => ({ id: q.id, kind: q.type, name: q.name, state: at.forFun ? (startsCocooned(lv, q) ? 'taken' : 'waiting') : inCocoon(lv, q) ? 'taken' : stateOf(lv, q), known: true, sub: `${q.typeName} \u00b7 ${q.kind === 'useful' ? 'useful' : 'a rescue'}`, lines: noteOf(levels, lv, q) })));
  board.id = 'mBriefPeople';
  const way = [
    el('p', { id: 'mBriefWay', text: at.noVehicle ? `${(esc && esc.goneText) || 'The way out has gone.'} Radio for pickup when you have them.` : esc ? `${esc.name}.` + (need.length ? ` You need ${names(need)} for this way out.` : '') : 'Unknown.' }),
    hard.length ? el('p', { id: 'mBriefHard', text: `${names(hard.map(q => q.name))} will make this harder. Plan the order you fetch people in.` }) : null,
    el('p', { id: 'mBriefRadio', text: lv.ferry ? `The Radio button calls a helicopter to the ${{ truck: at.noVehicle ? 'place where the truck was' : 'truck', garage: 'garage' }[lv.escape.type] || 'helipad'}, 60 seconds later. It takes everyone you have brought back, and whoever is with you. ${at.noVehicle ? '' : 'Anyone else stays out here for next time. '}Every monster hears the call.` : at.noVehicle
      ? 'The Radio button calls a helicopter to a flare about 300m from where you call it, 60 seconds later. Get there with whoever is with you: every monster hears the call.'
      : 'You can also leave at any time with the Radio button: a helicopter comes to a flare about 300m away in 60 seconds for you and whoever is with you, and anyone else stays out here for next time. Every monster hears the call.' })
  ].filter(Boolean);
  const page = levelRec(lv.id).page
    ? el('p', { class: 'deskSmall', id: 'mBriefPage', text: 'You have found the page of notes that was here.' })
    : el('p', { class: 'deskSmall', id: 'mBriefPage', text: 'A page of notes is in one of the chests here. Each chest you open makes the next likelier to hold it; the sixth is certain.' });
  const start = deskButton('Start', opts.onStart), back = deskButton(opts.backLabel || 'Map', opts.onBack, { ghost: true });
  start.id = 'mBriefStart'; back.id = 'mBriefBack';
  const jump = beltJump();
  const p = panel(lv.name, [
    jump,
    paper(zoneName(zoneOf(lv)), job, { tilt: true }),
    section('Out there', el('p', { class: 'deskSmall', text: 'Tap a photo to see who they are.' }), board),
    section('The way out', paper('', way)),
    section('Your belt', beltView(levels, lv, () => jump && jump.refresh()), page,
      el('p', { class: 'deskSmall', id: 'mBriefStock', text: 'What you get out with comes back with you. Parts and anything you find that is not on your belt go to camp, if you get out.' }))
  ].filter(Boolean), null, { foot: [back, start] });
  p.dataset.panel = 'briefing';
  clear(root);
  root.append(p);
  root.classList.add('on');
  p.querySelector('.deskBody').scrollTop = 0;
  start.focus({ preventScroll: true });
}
export function hideBriefing() { root.classList.remove('on'); clear(root); }
export const briefingOpen = () => root.classList.contains('on');
