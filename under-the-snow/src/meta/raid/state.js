// THE RAID, as the save knows it (the story's turn at the end of the first mountain). Small and
// free of the screens, so anything can ask. The chapter itself is run by meta/raid/index.js.
//   save().raid = null                       it has not happened
//                 { stage, cp, tries, cut, cast }   stage: 'cutscene' | 'descent' | 'arrival' | 'done';
//                                            cp: the descent's checkpoint (0..3); cut: the cutscene has been seen to its end;
//                                            cast: who was the mechanic, the pilot and the medic on the way down
import { PEOPLE } from '../../registry.js';
import { everyone, relativeOf, sorted } from '../progress.js';
import { allSaved, levelRec, save } from '../save.js';

// AFTER THE RAID, IS THE MOUNTAIN STILL THERE TO PLAY? 'closed': the five levels are gone ("The mountain
// is lost"), the base is home and the airstrip waits for chapter 2. 'open': the map still opens from the
// airstrip and the levels can be replayed. One switch, the owner's to set.
export const MOUNTAIN_AFTER_RAID = 'closed';
export const ANSEL = 'l1-sci';          // the first scientist: the raid does not happen until he is home

// THE RAID IS NOT RELEASED. In the builds players get (RUN, F12) none of it can be reached and nothing of it is read
// from or written to a save: `CAN` is false there whatever the address or the save says. In the test build
// (`build:demo`) and on the dev server it still does not start by itself: it needs the way in switched on
// (`?raid` in the address, a build made with VITE_RAID_PREVIEW=1, or the tests' window.__raidOn).
const MODE = import.meta.env && import.meta.env.MODE;
export const RAID_CAN = MODE === 'demo' || !!(import.meta.env && import.meta.env.DEV);
export const raidOn = () => RAID_CAN && typeof window !== 'undefined' && (!!window.__raidOn || /[?&]raid\b/.test(location.search) || !!(import.meta.env && import.meta.env.VITE_RAID_PREVIEW));
export const raid = () => (RAID_CAN ? save().raid || null : null);
export const raidDone = () => { const r = raid(); return !!r && r.stage === 'done'; };
export const raidActive = () => { const r = raid(); return !!r && r.stage !== 'done'; };
export const mountainClosed = () => raidDone() && MOUNTAIN_AFTER_RAID === 'closed';
// It is due the first time you are at camp after getting out of the last level of the mountain, with Ansel home.
export function raidDue(levels) {
  if (!raidOn() || raid() || !levels.length) return false;
  const last = sorted(levels)[levels.length - 1];
  return !!last && (save().levels[last.id] || {}).escapes > 0 && allSaved().has(ANSEL);
}
// (a nudge for someone who has finished the mountain without ever cutting Ansel out)
export function raidWaitsForAnsel(levels) {
  if (!raidOn() || raid() || !levels.length) return false;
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
  const medic = out.ids.medic && all.find(o => o.id === out.ids.medic), kid = medic && relativeOf(levels, medic);
  if (kid && got.has(kid.id) && PEOPLE[kid.type] && kid.type === 'child') out.kid = kid.name;
  return out;
}
// (for tests and the preview) a save that has finished the mountain with everyone home
export function fakeFinished(levels) {
  const s = save();
  s.played = true; s.tut = { done: true, seen: {} };
  for (const lv of levels) { const r = levelRec(lv.id); r.saved = lv.people.map(q => q.id); r.taken = []; r.tries = Math.max(1, r.tries); r.escapes = Math.max(1, r.escapes); }
  s.raid = null;
}
