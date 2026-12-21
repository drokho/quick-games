// THE WORKSHOP, THE BELT AND THE JOURNAL as blocks of page that the camp and the briefing put in.
// They only read and call meta/gear.js, so a new look for the camp can lay them out differently
// (or draw them as buildings) without touching the rules:
//   beltBlock(levels, lv)     the loadout picker on the briefing: tap up to `slots()` kinds of device
//   workshopBlock(levels)     parts you have, one row per thing that can be built, camp upgrades
//   journalBlock(levels)      every page of field notes found so far
import { LORE } from '../monsters/lore.js';
import { DEVICES, PART_NAMES, SUPPLIES } from '../world/devices.js';
import { UPGRADES, partWord, belt, build, buildMakes, buildable, buyUpgrade, canAfford, costOf, journal, kitCap, known, owned, parts, slots, toggleBelt, upLevel, upgradeCost } from './gear.js';
import { save } from './save.js';
import { clear, el } from './ui.js';

const costText = cost => Object.keys(PART_NAMES).filter(p => cost[p]).map(p => `${cost[p]} ${partWord(p, cost[p])}`).join(' + ');
// a small coloured tile standing for a device (or a supply)
const tile = (id, color) => el('span', { class: 'mDevIcon', 'data-dev': id, style: `--dc:${color || '#16202c'}`, 'aria-hidden': 'true' });
const partsLine = () => el('p', { class: 'mParts', id: 'mParts' }, Object.keys(PART_NAMES).map(p => el('span', { 'data-part': p }, el('b', { text: String(parts()[p] || 0) }), ' ' + PART_NAMES[p])));

// The loadout picker. Nothing here blocks Start: the belt you last chose is already on.
export function beltBlock(levels, lv) {
  const box = el('div', { class: 'mBelt', id: 'mBelt' });
  const here = [...new Set((lv.monsters || []).map(m => m.type))];
  const paint = () => {
    const b = belt(), all = known();
    clear(box);
    box.append(
      el('p', { class: 'mWhy', id: 'mBeltLead', text: `Tap to choose ${slots()} kinds of device for this level. Each one gets a button. The rest stay at camp.` }),
      el('div', { class: 'mBeltRow' }, all.map(id => {
        const d = DEVICES[id], on = b.includes(id), vs = here.filter(m => LORE[m] && LORE[m].device === id);
        return el('button', { class: 'mDev' + (on ? ' on' : ''), 'data-dev': id, 'aria-pressed': on ? 'true' : 'false', onclick: () => { toggleBelt(id); paint(); const now = document.getElementById('mBeltNow'); if (now) now.textContent = belt().map(x => `${DEVICES[x].name} ×${owned(x)}`).join(', ') || 'nothing'; } },
          tile(id, d.color),
          el('span', { class: 'mDevText' }, el('b', { text: `${d.name} ×${owned(id)}` }), el('small', { text: d.text }),
            vs.length ? el('small', { class: 'mDevVs', text: `Made for ${vs.map(m => LORE[m].name).join(' and ')}, which ${vs.length > 1 ? 'are' : 'is'} here.` }) : null),
          el('em', { class: 'mDevTick', text: on ? 'On belt' : 'At camp' }));
      })),
      el('p', { class: 'mWhy', id: 'mBeltAlways', text: `Always with you: ${save().stock.boosts} speed boosts and ${Math.min(save().stock.kits || 0, kitCap())} health packs (you can carry ${kitCap()}; you own ${save().stock.kits || 0}).` }));
    // a monster here whose device you own but left off the belt: say so, don't stop them
    const off = here.filter(m => LORE[m] && all.includes(LORE[m].device) && !b.includes(LORE[m].device));
    if (off.length) box.append(el('p', { class: 'mWhy hard', id: 'mBeltWarn', text: `${off.map(m => LORE[m].name).join(' and ')} ${off.length > 1 ? 'are' : 'is'} on this level, and the ${off.map(m => DEVICES[LORE[m].device].name.toLowerCase()).join(' and ')} is not on your belt.` }));
  };
  paint();
  return box;
}

export function workshopBlock(levels) {
  const box = el('div', { class: 'mShop', id: 'mShop' });
  const paint = () => {
    clear(box);
    const row = (id, d, have, color) => {
      const cost = costOf(id), ok = canAfford(cost);
      return el('li', { class: 'mBuild', 'data-build': id },
        tile(id, color),
        el('span', { class: 'mDevText' }, el('b', { text: `${d.name} ×${have}` }), el('small', { text: `${costText(cost)}${buildMakes() > 1 ? ' (makes 2)' : ''}` })),
        el('button', { class: 'mBtn small', 'data-build-btn': id, disabled: ok ? null : 'disabled', 'aria-label': `Build a ${d.name}`, text: 'Build', onclick: () => { if (build(id)) paint(); } }));
    };
    const ups = Object.values(UPGRADES).map(u => {
      const cost = upgradeCost(u.id), n = upLevel(u.id);
      return el('li', { class: 'mBuild', 'data-up': u.id },
        el('span', { class: 'mDevText' }, el('b', { text: u.name + (u.costs.length > 1 ? ` (${n} of ${u.costs.length})` : n ? ' (done)' : '') }), el('small', { text: u.text + (cost ? ` ${costText(cost)}.` : '') })),
        cost ? el('button', { class: 'mBtn small', 'data-up-btn': u.id, disabled: canAfford(cost) ? null : 'disabled', text: 'Buy', onclick: () => { if (buyUpgrade(u.id)) paint(); } }) : el('em', { class: 'mDevTick', text: 'Done' }));
    });
    const locked = Object.keys(LORE).filter(m => DEVICES[LORE[m].device] && !known().includes(LORE[m].device));
    box.append(...[
      partsLine(),
      el('p', { class: 'mWhy', text: 'Parts come out of chests and bumps, and everyone you bring home hands some over. They only count if you get out.' }),
      el('ul', { class: 'mBuilds' },
        known().map(id => row(id, DEVICES[id], owned(id), DEVICES[id].color)),
        row('boost', SUPPLIES.boost, owned('boost'), '#c98a00'), row('kit', SUPPLIES.kit, owned('kit'), '#b3261e')),
      locked.length ? el('p', { class: 'mWhy', id: 'mShopLocked', text: 'Something out there has no answer yet. Find the field notes about it in a chest and a scientist will build one.' }) : null,
      el('h3', { text: 'Camp upgrades' }),
      el('ul', { class: 'mBuilds' }, ups)].filter(Boolean));
  };
  paint();
  return box;
}

export function journalBlock(levels) {
  const list = journal(levels);
  return el('div', { class: 'mJournal', id: 'mJournal' },
    list.length ? list.map(p => el('details', { class: 'mPage' }, el('summary', {}, el('b', { text: p.title }), p.where ? el('small', { text: ' · found on "' + p.where + '"' }) : null), el('p', { text: p.text })))
      : el('p', { class: 'mWhy', text: 'No pages yet. Each level has one, somewhere in its chests: the more chests you open, the likelier the next one holds it.' }));
}
