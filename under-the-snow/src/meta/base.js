// THE CAMP: where everyone you've saved gathers. It fills up as you save people: more tents, a
// bigger fire, and each person standing there. Tap someone for who they are and what they give.
// A parent whose child is still out there stands beside an empty place. No timers, no currency:
// a benefit is on from the moment that person is saved.
import { bonusesNow, everyone, relativeOf, totalSaved } from './progress.js';
import { allSaved, takenIn } from './save.js';
import { portrait } from './sprites.js';
import { clear, el, screen } from './ui.js';
import { journalBlock, workshopBlock } from './workshop.js';

let root = null, info = null;
export function initBase() { root = screen('mBase', 'Camp'); }

// the camp behind the people: hills, pines, tents (one for every three people) and the fire
function drawCamp(c, n) {
  const w = c.clientWidth || 360, h = 150, d = Math.min(2, window.devicePixelRatio || 1);
  c.width = w * d; c.height = h * d;
  const x = c.getContext('2d'); x.scale(d, d);
  const sky = x.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, '#31455f'); sky.addColorStop(1, '#9fb4cb');
  x.fillStyle = sky; x.fillRect(0, 0, w, h);
  x.fillStyle = '#c9d6e3'; x.beginPath(); x.moveTo(0, 96); x.quadraticCurveTo(w * 0.3, 50, w * 0.62, 88); x.quadraticCurveTo(w * 0.85, 104, w, 70); x.lineTo(w, h); x.lineTo(0, h); x.fill();
  x.fillStyle = '#dfe7ef'; x.fillRect(0, 112, w, h);
  for (let i = 0; i < 9; i++) {                       // pines along the ridge
    const px = (i + 0.5) * w / 9 + (i % 2 ? 9 : -7), py = 100 + (i % 3) * 5, s = 12 + (i % 3) * 4;
    x.fillStyle = '#1e4a3c'; x.beginPath(); x.moveTo(px, py - s * 2); x.lineTo(px + s * 0.7, py); x.lineTo(px - s * 0.7, py); x.fill();
  }
  const tents = Math.min(6, Math.max(1, Math.ceil(n / 3)));
  for (let i = 0; i < tents; i++) {
    const side = i % 2 ? 1 : -1, tx = w / 2 + side * (58 + Math.floor(i / 2) * 62), ty = 128 + (i % 2) * 4;
    x.fillStyle = 'rgba(52,74,108,.3)'; x.beginPath(); x.ellipse(tx + 4, ty + 3, 30, 5, 0, 0, 7); x.fill();
    x.fillStyle = ['#d83a2e', '#e08a1e', '#2f7fd6'][i % 3]; x.beginPath(); x.moveTo(tx, ty - 34); x.lineTo(tx + 27, ty); x.lineTo(tx - 27, ty); x.fill();
    x.fillStyle = '#1d2a3a'; x.beginPath(); x.moveTo(tx, ty - 20); x.lineTo(tx + 7, ty); x.lineTo(tx - 7, ty); x.fill();
  }
  // the fire: logs always, flames once someone is here, bigger with more people
  const fx = w / 2, fy = 134, big = Math.min(1, n / 8);
  x.strokeStyle = '#4a3423'; x.lineWidth = 4; x.lineCap = 'round';
  x.beginPath(); x.moveTo(fx - 12, fy + 2); x.lineTo(fx + 12, fy - 3); x.moveTo(fx - 12, fy - 3); x.lineTo(fx + 12, fy + 2); x.stroke();
  if (n > 0) {
    const g = x.createRadialGradient(fx, fy - 8, 2, fx, fy - 8, 46 + big * 30);
    g.addColorStop(0, 'rgba(255,190,80,.55)'); g.addColorStop(1, 'rgba(255,190,80,0)');
    x.fillStyle = g; x.fillRect(fx - 80, fy - 80, 160, 120);
    x.fillStyle = '#f2a516'; x.beginPath(); x.moveTo(fx - 8, fy - 2); x.quadraticCurveTo(fx - 9, fy - 16 - big * 8, fx, fy - 26 - big * 12); x.quadraticCurveTo(fx + 9, fy - 14 - big * 8, fx + 8, fy - 2); x.fill();
    x.fillStyle = '#ffe08a'; x.beginPath(); x.moveTo(fx - 4, fy - 2); x.quadraticCurveTo(fx - 3, fy - 10, fx, fy - 15 - big * 6); x.quadraticCurveTo(fx + 4, fy - 9, fx + 4, fy - 2); x.fill();
  }
}

function tell(levels, q, home) {
  const r = relativeOf(levels, q), got = allSaved();
  clear(info);
  info.append(...[
    el('p', { class: 'mWho' }, el('b', { text: q.name }), el('span', { text: ' · ' + q.typeName }),
      el('em', { class: 'mTag ' + q.kind, text: q.kind === 'useful' ? 'Useful' : 'Rescue' })),
    !home ? el('p', { class: 'mWhy hard', text: takenIn(q.level.id).has(q.id) ? `Dragged away on "${q.level.name}". They are in a cocoon there: go back and break them out.` : `Not found yet. Look on "${q.level.name}".` }) : null,
    home && q.benefit ? el('p', { class: 'mWhy', text: 'Gives you: ' + q.benefit + '.' }) : null,
    home && !q.benefit ? el('p', { class: 'mWhy', text: 'Safe at camp.' }) : null,
    r ? el('p', { class: 'mWhy', text: got.has(r.id) && home ? `Together with ${r.name}.` : home ? `Waiting for ${r.name}, who is still out on "${r.level.name}".` : `${r.name} is waiting for them here.` }) : null,
    home ? el('p', { class: 'mWhy', text: `Saved on "${q.level.name}".` }) : null
  ].filter(Boolean));
}

// opts: { onBack() }
export function showBase(levels, opts) {
  const all = everyone(levels), got = allSaved(), here = all.filter(q => got.has(q.id)), used = new Set();
  const groups = [];
  // families stand together; a relative who isn't here yet is an empty place beside them
  for (const q of here) {
    if (used.has(q.id)) continue;
    used.add(q.id);
    const r = relativeOf(levels, q);
    if (r && !used.has(r.id)) { used.add(r.id); groups.push([q, r]); } else groups.push([q]);
  }
  const person = q => {
    const home = got.has(q.id);
    return el('button', { class: 'mPerson' + (home ? '' : ' missing'), 'data-id': q.id, 'aria-label': home ? `${q.name}, ${q.typeName}` : `${q.name}, not found yet`, onclick: () => tell(levels, q, home) },
      home ? portrait(q.type, 62) : el('span', { class: 'mEmpty', 'aria-hidden': 'true', text: '?' }),
      el('span', { text: q.name }));
  };
  const bonuses = bonusesNow(levels);
  const scene = el('canvas', { class: 'mCampArt', 'aria-hidden': 'true' });
  info = el('div', { class: 'mInfo', id: 'mBaseInfo', 'aria-live': 'polite' });
  clear(root);
  root.append(
    el('div', { class: 'mScroll', tabindex: '0' },
      scene,
      el('div', { class: 'mPad' },
        el('h2', { text: 'Camp' }),
        el('p', { class: 'mLead', id: 'mBaseCount', text: here.length ? `${totalSaved()} of ${all.length} people saved.` : 'Nobody here yet. Everyone you get out comes here.' }),
        el('div', { class: 'mCrowd' }, groups.map(g => el('div', { class: 'mFam' + (g.length > 1 ? ' pair' : '') }, g.map(person)))),
        info,
        el('h3', { text: 'What they give you' }),
        bonuses.length
          ? el('ul', { class: 'mBenefits' }, bonuses.map(b => el('li', {}, el('b', { text: b.name + (b.count > 1 ? ' ×' + b.count : '') }), el('span', { text: b.text + '.' }))))
          : el('p', { class: 'mWhy', text: 'Nothing yet. Useful people switch on a benefit for every mission after you save them.' }),
        el('p', { class: 'mWhy', text: 'Benefits are always on. Nothing to wait for and nothing to buy.' }),
        // the workshop and the journal (meta/workshop.js): blocks a new camp picture can place where it likes
        el('h3', { text: 'Workshop' }), workshopBlock(levels),
        el('h3', { text: 'Journal' }), journalBlock(levels))),
    el('div', { class: 'mBar' }, el('button', { class: 'mBtn', id: 'mBaseBack', text: 'Map', onclick: opts.onBack })));
  root.classList.add('on');
  drawCamp(scene, here.length);
  if (here.length) tell(levels, here[here.length - 1], true); else info.append(el('p', { class: 'mWhy', text: 'Tap a person to see who they are.' }));
}
export function hideBase() { root.classList.remove('on'); }
export const baseOpen = () => root.classList.contains('on');
