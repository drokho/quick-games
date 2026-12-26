// SOMEONE SPEAKS AT CAMP after each level (the owner: "have people say stuff at the camp after each level"). One level is
// one day at camp (see the timeline in CLAUDE.md, "Five days"), so each line belongs to a day. It is said once, on the
// first visit after getting out of that level; a replay does not bring it back, and only the latest day's is ever said, so
// nobody gets a pile of old ones. `save().said` holds the levels whose day has been spoken for.
//   DAYS[n]: { who: [person ids, the one it suits first], text: in their own words, any: what anyone else at camp says }
// The mood goes from relief to settling in, unease, false confidence and quiet. Nobody says why the leviathans are near,
// and nobody mentions a giant one. Ansel and the child never speak here (Ansel is only ever seen listening).
import { everyone, sorted } from './progress.js';
import { allSaved, persist, save } from './save.js';

export const DAYS = [
  { who: ['l1-mech', 'l1-pilot', 'l1-medic'], text: 'The door shuts and the stove works. Tonight I am not asking for anything else.', any: 'A fire, and a door that shuts. Tonight I am not asking for anything else.' },
  { who: ['l2-neighbor'], text: 'I have put the kettle on. Somebody has to make this place decent.', any: 'We put up shelves today. Funny how fast a place starts to feel like yours.' },
  { who: ['l3-lock'], text: 'I checked the lab door twice tonight. It was locked both times. I do not know why I went back.', any: 'Nobody slept much. Nothing happened. I keep waiting for something to.' },
  { who: ['l3-pilot', 'l4-pilot', 'l1-pilot'], text: 'We saw a few of the leviathans last night, a long way out past the trees. They never came close. If they do, everyone here has a device ready.' },
  { who: ['l1-pilot', 'l3-pilot', 'l4-pilot'], text: 'Not a sound out there tonight. I could get used to this.' }
];
const SILENT = q => q.id === 'l1-sci' || q.type === 'child';

const out = lv => (save().levels[lv.id] || {}).escapes > 0;
// A save from before anyone spoke: the days it has already had are over. (The last one is left, for a save that still has
// the raid to come: it is what is said just before it.)
export function syncSaid(levels) {
  const s = save(); if (Array.isArray(s.said)) return;
  const list = sorted(levels), last = list[list.length - 1];
  s.said = list.filter(lv => out(lv) && !(lv === last && !s.raid)).map(lv => lv.id);
}
// What is to be said now: { day, level, who, text }, or null
export function sayNow(levels) {
  syncSaid(levels);
  const list = sorted(levels), i = list.reduce((n, lv, k) => (out(lv) ? k : n), -1), D = DAYS[i];
  if (!D || save().raid || save().said.includes(list[i].id)) return null;
  const got = allSaved(), home = everyone(levels).filter(q => got.has(q.id) && !SILENT(q)), who = D.who.map(id => home.find(q => q.id === id)).find(Boolean);
  if (who) return { day: i + 1, level: list[i].id, who, text: D.text };
  // (whoever came home last: they have the newest eyes on the place)
  const other = home[home.length - 1];
  return other ? { day: i + 1, level: list[i].id, who: other, text: D.any || D.text } : null;
}
// It has been heard (and any day before it that nobody was at camp for has gone by)
export function saidNow(levels, say) {
  const list = sorted(levels), i = list.findIndex(lv => lv.id === say.level), s = save();
  s.said = [...new Set([...s.said, ...list.slice(0, i + 1).map(lv => lv.id)])]; persist();
}
