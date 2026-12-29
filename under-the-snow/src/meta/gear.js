// WHAT YOU OWN AND WHAT IT COSTS, outside a mission: devices and the belt, health packs, parts,
// the workshop, camp upgrades, the pages of field notes and the devices a scientist builds from
// them. The mission side (what a device does, the buttons, what a chest gives) is world/devices.js.
//   Save fields (meta/save.js): stock { boosts, lures (= noisemakers owned), sticks, kits }, devices { id: owned },
//   known [device ids the camp can build], belt [ids last chosen], parts { elec, engine, scrap },
//   pages [{ level, about, n }], met [monster ids], up { upgrade id: times bought }; per level: rec.page.
import { track } from '../core/analytics.js';
import { LORE, STORY } from '../monsters/lore.js';
import { BELT_SLOTS, DEVICES, KIT_CARRY, PART_NAMES, SUPPLIES } from '../world/devices.js';
import { everyone, sorted } from './progress.js';
import { allSaved, levelRec, persist, save } from './save.js';

export const GIFT_EARLY = 3;         // devices a scientist hands you when the page was found before the monster's first level...
export const GIFT_LATE = 2;          // ...and when it is built only after you have met the monster
export const REPLAY_PAY = 0.5;       // parts picked up on a level where everyone was already saved count this much (rounded down)
export const FIRST_CLEAR = { elec: 2, engine: 2, scrap: 3 };   // parts for getting out of a level the first time
export const VEHICLE_PARTS = { truck: { engine: 3 }, garage: { engine: 3 } };   // more, the first time, by the way out (stripped from the vehicle)
// what a person hands over when they first reach camp, by kind of person (anyone else: DEFAULT_PARTS)
export const PERSON_PARTS = { sci: { elec: 3 }, mech: { engine: 3 }, driver: { engine: 3 }, pilot: { elec: 2, engine: 1 }, lock: { engine: 1, scrap: 2 }, medic: { scrap: 3 } };
export const DEFAULT_PARTS = { scrap: 2 };
// Camp upgrades: bought with parts, kept for good. `costs` has one entry per time it can be bought.
export const UPGRADES = {
  pack: { id: 'pack', name: 'Bigger medical bag', text: 'Carry 2 more health packs on every mission.', costs: [{ scrap: 10, elec: 5 }, { scrap: 20, elec: 10 }] },
  tools: { id: 'tools', name: 'Better tools', text: 'Everything the workshop builds comes out two at a time for the same parts.', costs: [{ engine: 12, elec: 12 }] },
  slot: { id: 'slot', name: 'A third belt place', text: 'Carry three kinds of device instead of two.', costs: [{ elec: 30, engine: 30, scrap: 40 }] }
};

const addParts = (to, got, k = 1) => { for (const p in got || {}) to[p] = (to[p] || 0) + Math.floor(got[p] * k); return to; };
export const partWord = (p, n) => (p === 'engine' && n === 1 ? 'engine part' : PART_NAMES[p]);
export const partsText = got => Object.keys(PART_NAMES).filter(p => got[p]).map(p => `${got[p]} ${partWord(p, got[p])}`).join(', ') || 'nothing';
export const parts = () => save().parts;
export const upLevel = id => save().up[id] || 0;
export const slots = () => BELT_SLOTS + (upLevel('slot') ? 1 : 0);
export const kitCap = () => KIT_CARRY + 2 * upLevel('pack');
export const buildMakes = () => (upLevel('tools') ? 2 : 1);
export const known = () => save().known.filter(id => DEVICES[id]);
// how many of a device (or supply: 'boost', 'kit') you own
export function owned(id) {
  const s = save();
  return id === 'noise' ? s.stock.lures : id === 'boost' ? s.stock.boosts : id === 'kit' ? (s.stock.kits || 0) : (s.devices[id] || 0);
}
function addOwned(id, n) {
  const s = save();
  if (id === 'noise') s.stock.lures = Math.max(0, s.stock.lures + n);
  else if (id === 'boost') s.stock.boosts = Math.max(0, s.stock.boosts + n);
  else if (id === 'kit') s.stock.kits = Math.max(0, (s.stock.kits || 0) + n);
  else s.devices[id] = Math.max(0, (s.devices[id] || 0) + n);
}
// The belt as it stands: kinds you chose that the camp knows, no more than your slots, noisemaker first.
export function belt() {
  const k = known(), out = [...new Set(save().belt)].filter(id => k.includes(id)).slice(0, slots());
  return out.sort((a, b) => (a === 'noise' ? -1 : b === 'noise' ? 1 : 0));
}
// Tap a kind on the briefing: on if there is room (or it takes the place of the last one), off if it was on.
export function toggleBelt(id) {
  const s = save();
  let b = belt();
  if (b.includes(id)) b = b.filter(x => x !== id);
  else { if (b.length >= slots()) b.pop(); b.push(id); }
  s.belt = b; persist();
  track('belt_set', { ids: b });
  return belt();
}
// Sets the belt outright (the camp's belt picker): kinds the camp knows, no more than your slots.
export function setBelt(ids) {
  const k = known();
  save().belt = [...new Set(ids)].filter(id => k.includes(id)).slice(0, slots()); save().seen.beltSet = 1; persist();
  track('belt_set', { ids: save().belt });
  return belt();
}

// IS THERE A CHOICE TO MAKE that has not been pointed out? True once you own something that is not on your belt, until the tip
// at camp has been read (meta/base.js) or you have changed the belt yourself. A new game owns two kinds and carries both, so this
// is the third kind: the trail sweeper, on level 4 or just after it. A save from before `beltSet` shows it by its belt: left
// alone, the belt is the noisemaker and the newest kind (see invent()).
export const spare = () => { const b = belt(); return known().filter(id => owned(id) > 0 && !b.includes(id)); };
export function beltTipDue() {
  const s = save(), b = belt(), k = known();
  return !s.seen.beltTip && !s.seen.beltSet && spare().length > 0 && b.includes('noise') && b.includes(k[k.length - 1]);
}

// ---- the workshop ----
export const costOf = id => (DEVICES[id] || SUPPLIES[id]).cost;
export const canAfford = cost => Object.keys(cost).every(p => (parts()[p] || 0) >= cost[p]);
export const buildable = () => [...known(), 'boost', 'kit'];
export function build(id) {
  const cost = costOf(id);
  if (!buildable().includes(id) || !canAfford(cost)) return false;
  for (const p in cost) parts()[p] -= cost[p];
  addOwned(id, buildMakes()); persist();
  track('device_built', { id, made: buildMakes() });
  return true;
}
export const upgradeCost = id => UPGRADES[id].costs[upLevel(id)] || null;   // null: nothing more to buy
export function buyUpgrade(id) {
  const cost = upgradeCost(id);
  if (!cost || !canAfford(cost)) return false;
  for (const p in cost) parts()[p] -= cost[p];
  save().up[id] = upLevel(id) + 1; persist();
  track('upgrade_bought', { id, level: upLevel(id) });
  return true;
}

// ---- pages ----
const monstersOf = lv => [...new Set((lv.monsters || []).map(m => m.type))];
const pagesAbout = about => save().pages.filter(p => p.about === about).length;
// the next kind of monster the campaign brings that you have not met (and that is not on this level)
export function nextUnseen(levels, lv) {
  const met = save().met, here = lv ? monstersOf(lv) : [];
  for (const l of sorted(levels)) for (const m of monstersOf(l)) if (!met.includes(m) && !here.includes(m) && LORE[m]) return m;
  return null;
}
// The page this level's chests hold on the next attempt, or null if it has been found here.
export function pageFor(levels, lv) {
  if (levelRec(lv.id).page) return null;
  const about = nextUnseen(levels, lv);
  if (about && pagesAbout(about) < LORE[about].pages.length) {
    const n = pagesAbout(about), of = LORE[about].pages.length;
    return { level: lv.id, about, n, title: `FIELD NOTES: ${LORE[about].name.toUpperCase()} (${n + 1} of ${of})`, text: LORE[about].pages[n] };
  }
  const n = pagesAbout('story'), text = STORY[lv.id] || STORY.more[n % STORY.more.length];
  return { level: lv.id, about: 'story', n, title: 'A PAGE OF NOTES', text };
}
// every page found, oldest first, for the journal
export function journal(levels) {
  return save().pages.map(p => {
    const lv = levels.find(l => l.id === p.level), lore = LORE[p.about];
    return lore ? { title: `Field notes: ${lore.name} (${p.n + 1} of ${lore.pages.length})`, text: lore.pages[p.n], where: lv ? lv.name : '', about: p.about }
      : { title: 'A page of notes', text: STORY[p.level] || STORY.more[p.n % STORY.more.length], where: lv ? lv.name : '', about: 'story' };
  });
}

// ---- the scientist ----
// who builds things: a scientist you have saved, by name, or "a researcher at camp"
function scientist(levels) {
  const got = allSaved(), q = everyone(levels).find(o => o.type === 'sci' && got.has(o.id));
  return q ? q.name : 'A researcher at camp';
}
function invent(levels, monster, early) {
  const s = save(), lore = LORE[monster], id = lore.device, d = DEVICES[id], n = early ? GIFT_EARLY : GIFT_LATE;
  s.known.push(id); addOwned(id, n);
  // the belt defaults to the noisemaker and the newest device
  let b = belt().filter(x => x !== id); const had = b;
  if (b.length >= slots()) b = b.includes('noise') ? ['noise', ...b.filter(x => x !== 'noise')].slice(0, slots() - 1) : b.slice(0, slots() - 1);
  s.belt = [...b, id]; persist();
  const off = had.filter(x => !b.includes(x) && owned(x) > 0).map(x => DEVICES[x].name.toLowerCase());
  track('scientist_device', { id, path: early ? 'page' : 'after_first_mission' });
  const who = scientist(levels);
  return { device: id, monster, early, count: n, title: `New device: ${d.name}`,
    text: `${who} ${early ? lore.built : `has seen what ${lore.name} does now, and built a ${d.name.toUpperCase()}. ${d.text}`}\n\n${n} are on your belt.${off.length ? ` The ${off.join(' and ')} came off to make room. You can swap them.` : ''} The workshop at camp can build more.` };
}
// Before a level: a monster on it that you found a page about, and have no device for yet. Returns the cards to show.
export function inventBefore(levels, lv) {
  const out = [];
  for (const m of monstersOf(lv)) { const l = LORE[m]; if (l && DEVICES[l.device] && !save().known.includes(l.device) && pagesAbout(m) > 0) out.push(invent(levels, m, true)); }
  return out;
}
// After a level (however it went): a monster you have now met and have no device for.
export function inventAfter(levels) {
  const out = [];
  for (const m of save().met) { const l = LORE[m]; if (l && DEVICES[l.device] && !save().known.includes(l.device)) out.push(invent(levels, m, false)); }
  return out;
}

// ---- into and out of a mission ----
// What meta/flow.js lays over a level's `loot` when it plays it.
export function loadoutFor(levels, lv) {
  const s = save(), b = belt(), dev = {};
  for (const id of b) if (id !== 'noise') dev[id] = owned(id);
  return { stock: { boosts: s.stock.boosts, lures: s.stock.lures, sticks: s.stock.sticks, kits: s.stock.kits || 0, dev }, belt: b, kitCap: kitCap(), known: known(), page: pageFor(levels, lv) };
}
// A mission is starting on this level: its monsters have been met.
export function markMet(lv) {
  const s = save();
  for (const m of monstersOf(lv)) if (!s.met.includes(m)) s.met.push(m);
}
// Banks what a finished mission brought (called from bank() in progress.js, before it persists).
//   ctx: { escaped, firstEscape, wasComplete, fresh: [people saved for the first time], page (the page this attempt could find) }
// Returns what changed, for the result screen: { parts: { found, people, first, total }, toCamp, page, have }
export function bankGear(levels, lv, res, ctx) {
  const s = save(), out = { parts: { found: {}, people: {}, first: {}, total: {} }, toCamp: { dev: {}, kits: 0 }, page: null, replay: false };
  // the page is knowledge: it is kept however the mission ended
  if (res.page && ctx.page && !levelRec(lv.id).page) {
    levelRec(lv.id).page = true;
    s.pages.push({ level: lv.id, about: ctx.page.about, n: ctx.page.n });
    out.page = ctx.page;
  }
  if (ctx.escaped) {
    const st = res.stock || {}, onBelt = res.belt || ['noise'], tc = res.toCamp || { dev: {}, kits: 0 };
    if (res.stock) s.stock.boosts = Math.max(0, st.boosts | 0);
    // what was on your belt comes back as you held it; what was not is untouched, plus anything set aside for camp
    for (const id of Object.keys(DEVICES)) {
      if (onBelt.includes(id)) { if (id === 'noise') { if (res.stock) s.stock.lures = Math.max(0, st.lures | 0); } else if (st.dev && st.dev[id] !== undefined) s.devices[id] = Math.max(0, st.dev[id] | 0); }
      if (tc.dev && tc.dev[id]) { addOwned(id, tc.dev[id]); out.toCamp.dev[id] = tc.dev[id]; }
    }
    if (res.stock && onBelt.includes('noise')) s.stock.sticks = Math.max(0, st.sticks | 0);
    if (st.kits !== undefined) {
      const carriedIn = Math.min(s.stock.kits || 0, ctx.kitCap || kitCap());
      s.stock.kits = Math.max(0, (s.stock.kits || 0) - carriedIn + (st.kits | 0) + (tc.kits | 0));
      out.toCamp.kits = tc.kits | 0;
    }
    out.replay = !!ctx.wasComplete;
    addParts(out.parts.found, res.parts, ctx.wasComplete ? REPLAY_PAY : 1);
    for (const q of ctx.fresh || []) addParts(out.parts.people, PERSON_PARTS[q.type] || DEFAULT_PARTS);
    if (ctx.firstEscape) { addParts(out.parts.first, FIRST_CLEAR); addParts(out.parts.first, VEHICLE_PARTS[res.method]); }
    for (const k of ['found', 'people', 'first']) addParts(out.parts.total, out.parts[k]);
    addParts(s.parts, out.parts.total);
  }
  out.have = { ...s.parts };
  return out;
}

// A save from before any of this: work out which monsters it has met from the levels it has
// played, and put the belt in order. (Its noisemakers were kept where they are; see migrate() in save.js.)
export function syncOldSave(levels) {
  const s = save();
  if (!s.fromV2) return false;
  for (const lv of levels) if ((s.levels[lv.id] || {}).tries > 0) markMet(lv);
  delete s.fromV2; persist();
  return true;
}
// what you'd carry into a mission now, in words
export function carryText() {
  const s = save(), b = belt();
  const dv = b.length ? b.map(id => `${owned(id)} ${DEVICES[id].name.toLowerCase()}${owned(id) === 1 ? '' : 's'}`).join(', ') : 'no devices';
  return `${s.stock.boosts} speed boost${s.stock.boosts === 1 ? '' : 's'}, ${Math.min(s.stock.kits || 0, kitCap())} health pack${Math.min(s.stock.kits || 0, kitCap()) === 1 ? '' : 's'}; on your belt: ${dv}`;
}
