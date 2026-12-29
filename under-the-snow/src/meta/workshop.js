// THE WORKSHOP, THE BELT, THE JOURNAL AND THE BOARD as pieces of the field desk (meta/camp/desk.js),
// filled from the save. The rules are all in meta/gear.js and meta/progress.js; this file only turns
// what they say into the plain data the desk's blocks take, and passes taps back. The camp
// (meta/base.js) puts these in the panels its buildings open; the briefing uses the belt and the board.
//   beltView(levels, lv, onChange)   the belt picker. With a level: says so when a monster there has a device you left off
//   workshopView(onChange)           parts, one row per thing that can be built, camp upgrades
//   journalView(levels, o)           the pages found, pinned up; `o.newFrom`: pages from this number on are marked New
//   labView(levels, o)               what the lab has made, and what it still has no answer for
//   boardView(levels, o)             a photo of everyone: saved, TAKEN, or still out there
//   campData(levels, seen)           the object the camp scene draws from (meta/camp/scene.js `set`)
import { iconEl } from '../core/icons.js';
import { LORE, heardLine } from '../monsters/lore.js';
import { DEVICES, SUPPLIES, kitText } from '../world/devices.js';
import { beltPicker, journal as deskJournal, partsTrays, photoBoard, workshopList } from './camp/desk.js';
import { UPGRADES, belt, build, buildMakes, buyUpgrade, canAfford, costOf, journal, kitCap, known, owned, parts, setBelt, slots, upLevel, upgradeCost } from './gear.js';
import { bonusesNow, bringsBonus, everyone, freedHome, isOpen, relativeOf, sorted, stateOf, wasCocooned } from './progress.js';
import { allSaved, levelRec, save } from './save.js';
import { MEDIC_PACK } from '../party/people/medic.js';
import { el } from './ui.js';
import { ANSEL, fled, mountainClosed, raid, raidDone } from './raid/state.js';

const BOOST_COLOR = '#c98a00', KIT_COLOR = '#b3261e';
// the desk names parts in full; the save keeps them short
export const deskParts = p => ({ electronics: (p && p.elec) || 0, engine: (p && p.engine) || 0, scrap: (p && p.scrap) || 0 });
const kitsCarried = () => Math.min(owned('kit'), kitCap());
// short names for the narrow slots in the camp's bar
const SHORT = { noise: 'Noise', sweep: 'Sweep', heat: 'Heat', ping: 'Ping' };
const monstersOf = lv => [...new Set(((lv && lv.monsters) || []).map(m => m.type))];
export const alwaysWithYou = () => [{ name: 'Boost', icon: 'boost', count: owned('boost'), color: BOOST_COLOR }, { name: 'Health', icon: 'kit', count: kitsCarried(), color: KIT_COLOR }];
const devList = lv => {
  const here = monstersOf(lv);
  return known().map(id => {
    const d = DEVICES[id], vs = here.filter(m => LORE[m] && LORE[m].device === id);
    return { id, name: d.name, short: SHORT[id], count: owned(id), color: d.color, desc: d.text + (vs.length ? ` Made for ${vs.map(m => LORE[m].name).join(' and ')}, which ${vs.length > 1 ? 'are' : 'is'} here.` : '') };
  });
};
// a monster on this level whose device you own but have left off the belt: said, never enforced
export function beltWarning(lv) {
  const b = belt(), all = known(), off = monstersOf(lv).filter(m => LORE[m] && all.includes(LORE[m].device) && !b.includes(LORE[m].device));
  return off.length ? `${off.map(m => LORE[m].name).join(' and ')} ${off.length > 1 ? 'are' : 'is'} on this level, and the ${off.map(m => DEVICES[LORE[m].device].name.toLowerCase()).join(' and ')} is not on your belt.` : '';
}

// The belt picker. Nothing here blocks Start: the belt you last chose is already on.
export function beltView(levels, lv, onChange) {
  const warn = el('p', { class: 'deskWarn', id: 'mBeltWarn', 'aria-live': 'polite' });
  const say = () => { const w = lv ? beltWarning(lv) : ''; warn.textContent = w; warn.hidden = !w; };
  const pick = beltPicker(devList(lv), belt(), ids => { setBelt(ids); say(); if (onChange) onChange(belt()); }, { slots: slots(), fixed: alwaysWithYou() });
  say();
  return el('div', { class: 'deskBeltView', id: 'mBelt' }, pick, warn,
    el('p', { class: 'deskSmall', id: 'mBeltAlways', text: `Always with you: ${owned('boost')} speed boosts and ${kitsCarried()} health packs (you can carry ${kitCap()}; you own ${owned('kit')}).` }));
}

// At the top of a briefing (a level's, or a supply run's), once you own more kinds than you carry: what is on the belt, and a
// tap goes down to the picker, which is below everything else. Null while there is nothing to choose between.
export function beltJump() {
  if (known().length <= slots()) return null;
  const words = el('span', {}), fill = () => { const b = belt(); words.replaceChildren('On your belt: ' + (b.length ? b.map(id => DEVICES[id].name).join(', ') : 'nothing')); };
  fill();
  const go = el('button', { class: 'deskBeltJump', id: 'mBeltJump', type: 'button', onclick: () => { const to = document.getElementById('mBelt'); if (to) to.closest('.deskSec').scrollIntoView({ block: 'start' }); } }, words, el('b', { text: 'Change' }));
  go.refresh = fill;
  return go;
}

// The workshop: what you hold, what can be built, and the camp's upgrades. It repaints itself after
// a build; onChange() lets the camp redraw (parts, counts, the new prop for an upgrade).
export function workshopView(onChange, levels) {
  const medic = levels && bonusesNow(levels).some(b => b.type === 'medic'), kit = medic ? { ...SUPPLIES.kit, text: kitText(MEDIC_PACK) } : SUPPLIES.kit;
  const box = el('div', { class: 'deskShop', id: 'mShop' });
  const paint = () => {
    const have = deskParts(parts()), two = buildMakes() > 1;
    const item = (id, d, color) => { const cost = costOf(id), can = canAfford(cost); return { id, name: d.name, count: owned(id), color, desc: d.text + (two ? ' Makes 2 at a time.' : ''), cost: deskParts(cost), can, why: can ? '' : 'Not enough parts', button: 'Build' }; };
    const items = [...known().map(id => item(id, DEVICES[id], DEVICES[id].color)), item('boost', SUPPLIES.boost, BOOST_COLOR), item('kit', kit, KIT_COLOR)];
    const ups = Object.values(UPGRADES).map(u => {
      const cost = upgradeCost(u.id), n = upLevel(u.id), can = !!cost && canAfford(cost);
      return { id: 'up-' + u.id, up: u.id, icon: { pack: 'kit', tools: 'tools', slot: 'belt' }[u.id], name: u.name + (u.costs.length > 1 ? ` (${n} of ${u.costs.length})` : ''), color: '#f2c531', desc: u.text, cost: cost ? deskParts(cost) : {}, can, why: cost ? 'Not enough parts' : '', button: cost ? 'Buy' : 'Done' };
    });
    const locked = Object.keys(LORE).filter(m => DEVICES[LORE[m].device] && !known().includes(LORE[m].device));
    box.replaceChildren(...[
      partsTrays(have),
      el('p', { class: 'deskSmall', text: mountainClosed() ? 'Parts come from supply runs on the snowmobile. They only count once you are back through the gate.' : 'Parts come out of chests and bumps, and everyone you bring home hands some over. They only count if you get out.' }),
      el('h3', { class: 'deskH', text: 'Build' }),
      workshopList(items, it => { if (build(it.id)) { paint(); if (onChange) onChange(); } }, have),
      locked.length ? el('p', { class: 'deskSmall', id: 'mShopLocked', text: mountainClosed() ? NO_ANSWER : 'A monster out there has no answer yet. Find the field notes about that monster in a chest and a scientist will build a device against it.' }) : null,
      el('h3', { class: 'deskH', text: 'Camp upgrades' }),
      workshopList(ups, it => { if (buyUpgrade(it.up)) { paint(); if (onChange) onChange(); } }, have)].filter(Boolean));
  };
  paint();
  return box;
}

// Every level's page: the ones found (tap to read), and a dark sheet for each one still out there
// on a level you can reach.
export function journalPages(levels, newFrom = Infinity) {
  const found = journal(levels), out = found.map((p, i) => ({ id: 'page' + i, title: p.title, text: p.text, from: p.where ? `Found on "${p.where}"` : '', found: true, isNew: i >= newFrom }));
  if (!mountainClosed()) for (const lv of sorted(levels)) if (!levelRec(lv.id).page && isOpen(levels, lv)) out.push({ id: 'lost-' + lv.id, found: false, hint: lv.name });
  return out;
}
export function journalView(levels, o = {}) {
  const pages = journalPages(levels, o.newFrom);
  return el('div', { class: 'deskJournalView', id: 'mJournal' },
    pages.some(p => p.found) ? null : el('p', { class: 'deskSmall', text: mountainClosed() ? 'No pages came down from the mountain.' : 'No pages yet. Each level has one, somewhere in its chests: the more chests you open, the likelier the next one holds it.' }),
    deskJournal(pages));
}
// What the lab has made so far, and whether something out there still has no answer.
export function labView(levels, o = {}) {
  const isNew = id => (o.newDevices || []).includes(id);
  const made = known().map(id => { const d = DEVICES[id], m = Object.keys(LORE).find(k => LORE[k].device === id); return el('li', { class: 'deskItem', 'data-id': id },
    el('span', { class: 'deskIcon pic', 'aria-hidden': 'true' }, iconEl(id, 30, '')),
    el('div', { class: 'deskWhat' }, el('b', { text: d.name }), el('span', { class: 'deskHave', text: 'You have ' + owned(id) }), el('p', { text: d.text }), m ? el('p', { class: 'deskFor', text: `Built against ${LORE[m].name}.` }) : null),
    isNew(id) ? el('em', { class: 'deskNew', text: 'New' }) : null); });
  const locked = Object.keys(LORE).filter(m => DEVICES[LORE[m].device] && !known().includes(LORE[m].device));
  return el('div', { class: 'deskLab', id: 'mLab' }, el('ul', { class: 'deskList' }, made),
    locked.length ? el('p', { class: 'deskSmall', id: 'mLabLocked', text: mountainClosed() ? NO_ANSWER : 'A monster out there has no answer yet. Bring back the field notes about that monster and the lab will build a device against it. If you meet the monster first, the lab works the device out afterwards.' })
      : el('p', { class: 'deskSmall', text: 'The lab has an answer for everything you have met so far.' }));
}

// ---- people ----
// a few lines about a person, as the camp tells it
function linesOf(levels, q, state) {
  const r = relativeOf(levels, q), got = allSaved(), home = state === 'saved', gives = bringsBonus(levels, q);
  return [
    home ? (gives ? `Gives you: ${q.benefit}.` : 'Safe at camp.') : state === 'taken' ? `Dragged away on "${q.level.name}". ${q.name} is alive in a cocoon there: go back and break the cocoon open.` : `Not found yet. Look on "${q.level.name}".`,
    !home && gives ? `At camp, ${q.name} gives you: ${q.benefit}.` : '',
    q.harder ? `On a mission: ${q.harder}.` : '',
    r ? (got.has(r.id) && home ? `Together with ${r.name}.` : home ? `Waiting for ${r.name}, who is still out on "${r.level.name}".` : got.has(r.id) ? `${r.name} is waiting for ${q.name} here.` : `Family: ${r.name}.`) : '',
    home ? `Saved on "${q.level.name}".` : '',
    home && wasCocooned(q) ? `Came home out of a cocoon. "${heardLine(q.type)}"` : ''
  ].filter(Boolean);
}
const subOf = q => `${q.typeName} \u00b7 ${q.kind === 'useful' ? 'useful' : 'a rescue'} \u00b7 ${q.level.name}`;
// Everyone on the mountain, in the order of the levels, as the scene and the board want them.
// Someone on a level you can't reach yet is a stranger: a "?" with no name.
// AFTER THE RAID (meta/raid/): the camp is gone and everyone who was at it has been taken, the three who came
// down the mountain with you among them. Only Ansel is left. (The save's own records are not touched: this is
// how the board and the base show them.)
const NO_ANSWER = 'One of the monsters on the mountain never got its answer. The notes about that monster are still up there.';
const LAST = {
  mech: q => `Taken at the gate on the way down. "When it opens, go. Do not wait for me."`,
  mate: () => `Taken on the way down, off the second snowmobile. "Do not slow down for me."`,
  pilot: (q, c) => `Taken on the way down${c.names.medic ? ` with ${c.names.medic}` : ''}, off the last of the other snowmobiles. "Get ${c.names.sci || 'Ansel'} down this mountain."`,
  medic: (q, c) => `Taken on the way down${c.names.pilot ? ` with ${c.names.pilot}` : ''}, off the last of the other snowmobiles.`
};
// (someone who got down on foot, before the snowmobiles, sees it as it was)
const LAST_FOOT = {
  mech: LAST.mech,
  pilot: (q, c) => `Taken on the way down, leading the leviathans away from you. "Get ${c.names.sci || 'Ansel'} down this mountain."`,
  medic: (q, c) => `Went back up the slope for ${c.kid || 'someone calling in the dark'}, and was taken too.`
};
function peopleAfterRaid(levels) {
  const got = allSaved(), cast = (raid() && raid().cast) || { ids: {}, names: {} };
  const L = fled(raid()) ? LAST_FOOT : LAST;
  return everyone(levels).map(q => {
    const home = got.has(q.id), part = Object.keys(L).find(k => cast.ids[k] === q.id);
    if (q.id === ANSEL) return { id: q.id, kind: q.type, name: q.name, state: 'saved', with: null, known: false, far: false, sub: subOf(q), lines: ['With you at the base. He has not slept since the camp.', '"I can still hear them."', 'The leviathans went straight past him on the way down. Nobody has said why.'] };
    // (someone never brought home was not at the camp: they are still up there, and it is over: nobody can fly back)
    const r = relativeOf(levels, q), rel = !r ? '' : got.has(r.id) ? `Family: ${r.name}, ${r.id === ANSEL ? 'here at the base' : home ? 'taken too' : 'taken in the raid'}.` : `Family: ${r.name}, still on the mountain${home ? '' : ' too'}.`;
    return { id: q.id, kind: q.type, name: q.name, state: home ? 'taken' : 'waiting', with: null, known: true, far: false, sub: subOf(q),
      lines: [part ? L[part](q, cast) : home ? 'Taken in the raid on the camp.' : `Still on the mountain. It was lost before anyone could reach ${q.name}, and nothing flies up there now.`, rel].filter(Boolean) };
  });
}
export function peopleNow(levels) {
  if (raidDone()) return peopleAfterRaid(levels);
  return everyone(levels).map(q => {
    const state = stateOf(q.level, q), r = relativeOf(levels, q), reach = state !== 'waiting' || isOpen(levels, q.level);
    return { id: q.id, kind: q.type, name: reach ? q.name : '', state, with: r ? r.id : null, known: false, far: !reach, sub: reach ? subOf(q) : '', lines: reach ? linesOf(levels, q, state) : ['Somewhere further up the mountain. Nobody knows who yet.'] };
  });
}
export function boardView(levels, o = {}) {
  const b = photoBoard(peopleNow(levels), null, raidDone() ? { saved: 'here', out: 'still on the mountain', big: { saved: 'With you', waiting: 'On the mountain' } } : undefined);
  b.id = 'mBoard';
  if (o.pick) setTimeout(() => { if (b.isConnected) b.open(o.pick); }, 0);   // (once the board is on its panel: the card goes over the panel)
  return b;
}

// how many are home and how many are taken, as one mark: the board has news when it changes
export const peopleMark = people => people.filter(p => p.state === 'saved').length + '/' + people.filter(p => p.state === 'taken').length;

// ---- the camp scene's data ----
// `seen`: { pages, known: [device ids], people } as they stood when each building was last opened (kept in the save)
export function campData(levels, seen = {}) {
  const people = peopleNow(levels), s = save(), b = belt(), ups = Object.keys(UPGRADES).filter(id => upLevel(id) > 0);
  const anySci = people.some(p => p.kind === 'sci' && p.state === 'saved');
  const newDevice = known().some(id => !(seen.known || []).includes(id)), newPage = s.pages.length > (seen.pages || 0);
  // the workshop calls you over when an upgrade is within reach, or you have run out of something it could make
  const wantBuild = Object.keys(UPGRADES).some(id => upgradeCost(id) && canAfford(upgradeCost(id))) || [...known(), 'boost', 'kit'].some(id => owned(id) === 0 && canAfford(costOf(id)));
  return {
    people,
    buildings: {
      lab: { built: anySci || s.pages.length > 0 || known().length > 2, hasNew: newDevice || newPage },
      workshop: { built: true, hasNew: wantBuild },
      board: { hasNew: peopleMark(people) !== (seen.people || '0/0') },
      helipad: { label: raidDone() ? 'Airstrip' : 'Map' },
      sled: { hasNew: !(s.sled && s.sled.runs) }
    },
    upgrades: ups, tracks: freedHome(),
    sleds: Math.min(3, levels.filter(lv => levelRec(lv.id).escapes > 0).length),      // the camp's snowmobiles: one for each level got out of, three in the end (the raid needs them)
    parts: deskParts(parts()),
    belt: Array.from({ length: slots() }, (_, i) => (b[i] ? { id: b[i], name: SHORT[b[i]] || DEVICES[b[i]].name, count: owned(b[i]), color: DEVICES[b[i]].color } : null)),
    boosts: owned('boost'), health: kitsCarried(), canFly: true, flyLabel: mountainClosed() ? 'Airstrip' : 'Map'
  };
}
