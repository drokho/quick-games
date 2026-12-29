// THE RULES outside a mission: which levels are open, what a finished mission banks, what the
// people at camp give you, and who belongs with whom. Reads level definitions and the save.
//   From a level:  id, name, zone, overworld { order, zone, needs }, briefing { text }, escape { type },
//                  people [{ id, type, name, kind: 'useful' | 'rescue', family, relation }], loot
//   From a person type (PEOPLE): name, the, benefit { text, apply(run, count) }, harder, speed
//   From a result: levelId, outcome, method, time, saved [ids], taken [ids] (also as `lost`), restart
import { PEOPLE } from '../registry.js';
import { bankGear, inventAfter } from './gear.js';
import { allSaved, levelRec, persist, save, savedIn, takenIn } from './save.js';

export const ZONE_NAMES = { pines: 'The pine slopes', lake: 'The frozen lake', station: 'The research station', glacier: 'The glacier', summit: 'The summit', mountain: 'The mountain' };
export const zoneOf = lv => (lv.overworld && lv.overworld.zone) || lv.zone || 'mountain';
export const zoneName = z => ZONE_NAMES[z] || (z.charAt(0).toUpperCase() + z.slice(1));
export const orderOf = lv => (lv.overworld && lv.overworld.order) || 0;
export const needsOf = lv => (lv.overworld && lv.overworld.needs) || 0;
export const sorted = levels => levels.slice().sort((a, b) => orderOf(a) - orderOf(b));

// A level's people, each with everything the screens need. A level written before names existed
// ({ type } only) still works: the id falls back to "<level>-<type>" and the name to the type's.
export function peopleOf(lv) {
  return lv.people.map((q, i) => {
    const kind = PEOPLE[q.type];
    return {
      id: q.id || `${lv.id}-${q.type}${lv.people.filter((o, j) => j < i && o.type === q.type).length || ''}`,
      type: q.type, name: q.name || (kind ? kind.name : q.type),
      typeName: kind ? kind.name : q.type,
      kind: q.kind || (kind && kind.benefit ? 'useful' : 'rescue'),
      family: q.family || null, relation: q.relation || null, harder: q.harder || (kind && (lv.ferry && 'harderRide' in kind ? kind.harderRide : kind.harder)) || (kind && kind.speed < 1 ? 'slows the whole group down' : null),
      benefit: kind && kind.benefit ? kind.benefit.text.replace('{name}', q.name || kind.name) : null, level: lv
    };
  });
}
export const everyone = levels => sorted(levels).flatMap(peopleOf);
export const personById = (levels, id) => everyone(levels).find(q => q.id === id) || null;
// the relative of a person, whichever of the two names the other
export function relativeOf(levels, q) {
  const all = everyone(levels);
  return (q.family && all.find(o => o.id === q.family)) || all.find(o => o.family === q.id) || null;
}

// has this person been brought home out of a cocoon?
export const wasCocooned = q => ((save().levels[(q.level && q.level.id) || q.levelId] || {}).heard || []).includes(q.id);
// how many people came home out of a cocoon (the camp's treeline shows it, and nobody says so: raid/camp.js TRACKS)
export const freedHome = () => { const got = allSaved(); return Object.values(save().levels).reduce((n, r) => n + (r.heard || []).filter(id => got.has(id)).length, 0); };
export const totalSaved = () => allSaved().size;
// A level is open when you've saved enough people in all, and you've got out of the one before it at least once.
export function lockOf(levels, lv) {
  const list = sorted(levels), i = list.indexOf(lv), prev = list[i - 1];
  if (prev && !(levelRec(prev.id).escapes > 0)) return { why: 'prev', prev };
  if (totalSaved() < needsOf(lv)) return { why: 'needs', needs: needsOf(lv), have: totalSaved() };
  return null;
}
export const isOpen = (levels, lv) => !lockOf(levels, lv);
export function statusOf(levels, lv) {
  const ppl = peopleOf(lv), got = savedIn(lv.id), n = ppl.filter(q => got.has(q.id)).length, tk = takenIn(lv.id);
  return { open: isOpen(levels, lv), saved: n, of: ppl.length, complete: n === ppl.length && ppl.length > 0, escaped: levelRec(lv.id).escapes > 0,
    taken: ppl.filter(q => tk.has(q.id) && !got.has(q.id)).length };
}
// Where each of a level's people stands before an attempt: 'saved' (at camp), 'taken' (dragged
// away on an earlier attempt: in a cocoon) or 'waiting' (in their hut, not found yet).
// Every level has one person who is in a cocoon before you ever get there (the level's `cocooned`, a type):
// until they are saved they are in a cocoon on every attempt, taken by you or not.
export const startsCocooned = (lv, q) => !!lv.cocooned && q.type === lv.cocooned;
export const inCocoon = (lv, q) => stateOf(lv, q) === 'taken' || (stateOf(lv, q) === 'waiting' && startsCocooned(lv, q));
export function stateOf(lv, q) { return savedIn(lv.id).has(q.id) ? 'saved' : takenIn(lv.id).has(q.id) ? 'taken' : 'waiting'; }
// What the next attempt at a level looks like (handed to the game as the level's `attempt`):
//   away      types already saved: not out there, not in the line
//   cocoons   types taken before and not rescued: in a cocoon instead of a hut
//   noVehicle the level has been got out of once, so its way out has gone: leave by radio
//   forFun    everyone here is saved already: it plays like a first visit and banks nobody
//   found     the types among `cocoons` who were in one before you ever got here (the level's `cocooned`), not dragged off on a try of yours
export function attemptFor(levels, lv) {
  const ppl = peopleOf(lv), st = statusOf(levels, lv);
  const found = ppl.filter(q => startsCocooned(lv, q) && (st.complete || stateOf(lv, q) === 'waiting')).map(q => q.type);
  if (st.complete) return { away: [], cocoons: found, found, noVehicle: false, forFun: true };
  return {
    away: ppl.filter(q => stateOf(lv, q) === 'saved').map(q => q.type),
    cocoons: ppl.filter(q => inCocoon(lv, q)).map(q => q.type), found,
    noVehicle: st.escaped, forFun: false
  };
}

// What the people at camp give you in a mission: one entry per kind of person with a benefit.
export function bonusesNow(levels) {
  const got = allSaved(), count = {}, by = {};       // (by: whose it is, the first of each kind)
  for (const q of everyone(levels)) if (got.has(q.id) && PEOPLE[q.type] && PEOPLE[q.type].benefit) { count[q.type] = (count[q.type] || 0) + 1; by[q.type] = by[q.type] || q.name; }
  return Object.keys(count).map(type => ({ type, count: count[type], text: PEOPLE[type].benefit.text.replace('{name}', by[type]), name: PEOPLE[type].name }));
}

// Is this the person their kind's bonus comes from? One of each kind counts, so nobody is promised a second one: once somebody of
// the kind is home it is the first of them; before that, any of them.
export function bringsBonus(levels, q) {
  if (!q.benefit) return false;
  const got = allSaved(), first = everyone(levels).find(o => o.type === q.type && got.has(o.id));
  return !first || first.id === q.id;
}

// A result's `saved` / `lost` lists as this level's person ids. They may arrive as person ids
// ('l1-mech') or as kinds ('mech'); a kind stands for everyone of that kind on the level.
export function idsFrom(lv, list) {
  const ppl = peopleOf(lv), out = new Set();
  for (const x of list || []) {
    const one = ppl.find(q => q.id === x);
    if (one) out.add(one.id); else for (const q of ppl) if (q.type === x) out.add(q.id);
  }
  return out;
}

const pairKey = (a, b) => [a, b].sort().join('|');
// Banks a finished mission into the save and says what changed:
//   { outcome, method, time, saved: [people], taken: [people dragged away this time and not out], fresh: [people saved for the first time],
//     banked: [ids saved on this level so far], stillTaken: [people in cocoons now], completeNow, benefits: [new benefits], opened: [levels], reunions: [[a, b]] }
// (`lost` is `taken` under its old name.) A replay can only add people to a level, never take one away.
// Nobody is banked unless you got out. Who was dragged away is recorded whatever the outcome, and
// stays recorded until that person is got out.
// `went`: what the mission was handed that the result doesn't repeat: { page (the page its chests could hold), kitCap }
export function bank(levels, lv, res, went = {}) {
  const s = save(), rec = levelRec(lv.id), ppl = peopleOf(lv);
  const openBefore = levels.filter(l => isOpen(levels, l)), benefitsBefore = bonusesNow(levels).map(b => b.type);
  const wasComplete = statusOf(levels, lv).complete, stockBefore = { ...s.stock };
  const escaped = res.outcome === 'escaped';
  const savedIds = escaped ? idsFrom(lv, res.saved) : new Set(), lostIds = idsFrom(lv, res.taken || res.lost);
  const fresh = ppl.filter(q => savedIds.has(q.id) && !rec.saved.includes(q.id));
  const firstEscape = escaped && !(rec.escapes > 0);
  rec.tries++;
  if (escaped) {
    rec.escapes++;
    for (const q of fresh) rec.saved.push(q.id);
    // anyone who came home out of a cocoon is marked for good (`heard`: the story uses it later; world/cocoons.js HEARD)
    const out = idsFrom(lv, res.freed);
    for (const q of ppl) if (out.has(q.id) && savedIds.has(q.id) && !(rec.heard || (rec.heard = [])).includes(q.id)) rec.heard.push(q.id);
    if (res.method !== 'radio' && (!rec.bestTime || res.time < rec.bestTime)) rec.bestTime = Math.round(res.time);
  }
  // what you came out carrying is your stock now (any other ending leaves it as it was when you went in);
  // parts, devices set aside for camp and the page are banked by meta/gear.js, along with what each new person hands over
  const gear = res.stock || res.page ? bankGear(levels, lv, res, { escaped, firstEscape, wasComplete, fresh, page: went.page, kitCap: went.kitCap }) : null;
  const built = inventAfter(levels);       // a scientist builds the device for a monster you have now met
  // dragged away this time: they're taken until they're got out (anyone already saved stays saved)
  for (const id of lostIds) if (!rec.saved.includes(id) && !rec.taken.includes(id)) rec.taken.push(id);
  rec.taken = rec.taken.filter(id => !rec.saved.includes(id));
  const completeNow = !wasComplete && statusOf(levels, lv).complete;
  const got = allSaved(), reunions = [];
  for (const q of fresh) {
    const r = relativeOf(levels, q);
    if (r && got.has(r.id) && !s.reunions.includes(pairKey(q.id, r.id))) { s.reunions.push(pairKey(q.id, r.id)); reunions.push([r, q]); }
  }
  persist();
  return {
    outcome: res.outcome, method: res.method, time: res.time, by: res.by || null,
    saved: ppl.filter(q => savedIds.has(q.id)), taken: ppl.filter(q => lostIds.has(q.id) && !savedIds.has(q.id)), lost: ppl.filter(q => lostIds.has(q.id) && !savedIds.has(q.id)), fresh,
    stillTaken: ppl.filter(q => rec.taken.includes(q.id)), wasComplete,
    banked: rec.saved.slice(),                           // everyone saved on this level so far, this run included
    completeNow, complete: statusOf(levels, lv).complete, stock: { before: stockBefore, after: { ...s.stock } },
    gear, built,                                         // parts and devices banked (meta/gear.js bankGear); devices a scientist has just built
    benefits: bonusesNow(levels).filter(b => !benefitsBefore.includes(b.type)),
    opened: levels.filter(l => isOpen(levels, l) && !openBefore.includes(l)), reunions
  };
}
