// THE RAID, as the save knows it (the story's turn at the end of the first mountain). Small and
// free of the screens, so anything can ask. The chapter itself is run by meta/raid/index.js.
//   save().raid = null                       it has not happened
//                 { stage, cp, tries, cut, cast }   stage: 'cutscene' | 'descent' | 'arrival' | 'done';
//                                            cp: the descent's checkpoint (0..3); cut: the cutscene has been seen to its end;
//                                            rode: you got down on the snowmobiles (not there: on foot, `fled`)
//                                            cast: who was the mechanic, the pilot and the medic on the way down
import { PEOPLE } from '../../registry.js';
import { everyone, relativeOf, sorted } from '../progress.js';
import { allSaved, levelRec, save } from '../save.js';

// AFTER THE RAID, IS THE MOUNTAIN STILL THERE TO PLAY? 'closed': the five levels are gone ("The mountain
// is lost"), the base is home and the airstrip waits for chapter 2. 'open': the map still opens from the
// airstrip and the levels can be replayed. The owner decided it (2026-12-25): "Yeah the mountain is closed. There's no
// point in rescuing the others that are still there.".
export const MOUNTAIN_AFTER_RAID = 'closed';
export const ANSEL = 'l1-sci';          // the first scientist: the raid does not happen until he is home

// The raid is part of the released game (the owner, 2026-12-25: "It triggers after level 5"; "Yeah the mountain is closed.
// ... Ship it w the raid"). Only the ways in for trying it (`?raid`, the preview's card, the photograph camp) are kept to
// the test build and the dev server: RAID_DEV is false in the RUN and F12 builds, and the bundler drops what hangs on it.
export const RAID_DEV = import.meta.env.MODE === 'demo' || import.meta.env.DEV;
export const raid = () => save().raid || null;
// The escape was made on foot: in the released game before the snowmobiles (its saves say nothing about it), or in a mission from
// then picked up again. The report and the board tell it as it happened.
export const fled = r => !!r && !r.rode;
// (the test build only: the escape as it was, on foot. `?raidfoot`, or its button in the raid preview)
export const onFoot = () => RAID_DEV && (/[?&]raidfoot\b/.test(location.search) || !!window.__raidFoot);
export const raidDone = () => { const r = raid(); return !!r && r.stage === 'done'; };
export const raidActive = () => { const r = raid(); return !!r && r.stage !== 'done'; };
export const mountainClosed = () => raidDone() && MOUNTAIN_AFTER_RAID === 'closed';
// It is due the first time you are at camp after getting out of the last level of the mountain, with Ansel home.
export function raidDue(levels) {
  if (raid() || !levels.length) return false;
  const last = sorted(levels)[levels.length - 1];
  return !!last && (save().levels[last.id] || {}).escapes > 0 && allSaved().has(ANSEL);
}
// (a nudge for someone who has finished the mountain without ever cutting Ansel out)
export function raidWaitsForAnsel(levels) {
  if (raid() || !levels.length) return false;
  const last = sorted(levels)[levels.length - 1];
  return !!last && (save().levels[last.id] || {}).escapes > 0 && !allSaved().has(ANSEL);
}
// Who goes down the mountain with you: the four you first rescued. If one of them was never brought home,
// someone else of that trade who is at camp takes the place; if there is nobody, that part of the run is skipped.
export function castFor(levels) {
  const got = allSaved(), all = everyone(levels), out = { ids: {}, names: {}, kid: null };
  for (const type of ['sci', 'mech', 'pilot', 'medic']) {
    const q = all.find(o => o.type === type && got.has(o.id) && o.level === sorted(levels)[0]) || (type === 'sci' ? null : all.find(o => o.type === type && got.has(o.id)));
    if (q) { out.ids[type] = q.id; out.names[type] = q.name; }
  }
  // the sixth of you, behind the mechanic: Captain Ito, who spoke up at camp after the fourth level. Without him another pilot, then
  // whoever else is home and can ride (not a child, nor someone who can barely walk).
  const free = all.filter(o => got.has(o.id) && !Object.values(out.ids).includes(o.id)), m = free.find(o => o.id === 'l3-pilot') || ['pilot', 'mech', 'medic', 'driver', 'lock', 'sci', 'panicker', 'neighbor'].map(k => free.find(o => o.type === k)).find(Boolean);
  if (m) { out.ids.mate = m.id; out.names.mate = m.name; out.mate = m.type; }
  const medic = out.ids.medic && all.find(o => o.id === out.ids.medic), kid = medic && relativeOf(levels, medic);
  if (kid && got.has(kid.id) && PEOPLE[kid.type] && kid.type === 'child') out.kid = kid.name;
  return out;
}
// (for tests and the preview) a save that has finished the mountain with everyone home
export function fakeFinished(levels) {
  const s = save();
  s.played = true; s.tut = { done: true, seen: {} };
  for (const lv of levels) { const r = levelRec(lv.id); r.saved = lv.people.map(q => q.id); r.taken = []; r.tries = Math.max(1, r.tries); r.escapes = Math.max(1, r.escapes); }
  s.raid = null; s.said = levels.map(l => l.id);      // (nobody has anything left to say at camp: meta/campsay.js)
}
