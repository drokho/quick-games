// THE SAVE for everything outside a mission: who you've saved on each level, who has been taken,
// reunions, which hints you've had, and settings. One versioned blob under one key of run.js's
// `store` (RUN appStorage; the F12 shim; the browser in the demo build). The flag game's old
// keys (best, money, shop, seen...) are left alone and ignored.
//   A mission in progress is kept apart from this, in items of its own: core/midsave.js.
import { onPause, store } from '../run.js';
import { dropMission } from '../core/midsave.js';

export const SAVE_KEY = 'saga';
export const SAVE_VERSION = 3;       // 2: no radio batteries, `taken` per level. 3: devices, the belt, parts, health packs, pages (meta/gear.js)
export const START_STOCK = { boosts: 5, lures: 5, sticks: 0, kits: 3 };   // what a new game owns: boosts, noisemakers (a belt device), sticks, health packs
export const START_DEVICES = { heat: 2 };          // devices owned besides noisemakers (which stay in stock.lures), by device id
export const START_KNOWN = ['noise', 'heat'];      // device kinds the camp can build from the start; a scientist adds the rest
export const START_BELT = ['noise', 'heat'];       // the kinds on your belt (meta/gear.js keeps it to the slots you have)

let data = null;
const blank = () => ({
  v: SAVE_VERSION,
  levels: {},                   // by level id: { saved: [person ids], taken: [person ids], heard: [person ids brought home out of a cocoon; may be missing], tries, escapes, bestTime }
  stock: { ...START_STOCK },    // speed boosts, noisemakers, sticks and health packs you own (no limit on owning)
  devices: { ...START_DEVICES },// the other devices you own, by id (world/devices.js DEVICES)
  known: [...START_KNOWN],      // device kinds that exist at camp (can be built and put on the belt)
  belt: [...START_BELT],        // the kinds you last chose to carry
  parts: { elec: 0, engine: 0, scrap: 0 },   // electronics, engine parts, scrap: spent at the workshop
  pages: [],                    // field notes found: [{ level, about (a monster id, or 'story'), n }]
  met: [],                      // kinds of monster you have been on a level with
  up: {},                       // camp upgrades bought, by id -> how many times (meta/gear.js UPGRADES)
  camp: { pages: 0, known: [...START_KNOWN], people: '0/0' },   // what the camp's buildings held when last opened (meta/base.js: a "!" shows for anything newer)
  reunions: [],                 // family pairs already brought together ("idA|idB", ids sorted)
  seen: {},                     // messages already shown once, by key
  said: [],                     // levels whose day at camp has had its line (meta/campsay.js)
  settings: {},                 // anything a settings screen wants kept
  at: null,                     // the level last picked on the map, or played
  played: false,                // a mission has been started at least once
  raid: null,                   // the raid on the camp and what follows (meta/raid/state.js): null until it happens
  sled: null,                   // supply runs on the snowmobile (meta/sled/index.js): null until the first
  tut: { done: false, seen: {} }   // the first play (core/tutorial.js): over or not, and which of its steps have been shown
});
// Brings an older save up to this version. v1 is the first, so anything that isn't a v1+ blob starts fresh.
function migrate(d) {
  if (!d || typeof d !== 'object' || !(d.v >= 1)) return blank();
  if (d.v < 2) {
    // radio batteries are gone (the radio always works). Anyone a level recorded as lost and who was
    // never saved is `taken` now: they wait in a cocoon on the next attempt.
    delete d.batteries;
    for (const id in d.levels || {}) {
      const r = d.levels[id];
      r.saved = r.saved || [];
      r.taken = [...new Set([...(r.taken || []), ...(r.lost || [])])].filter(p => !r.saved.includes(p));
      delete r.lost;
    }
    d.v = 2;
  }
  // (a save from before supplies were kept has no `stock`: it gets the new-game amounts from blank(), once)
  // v3: nothing is lost. Noisemakers stay where they were (stock.lures) and are now a belt device;
  // health packs, the heat packs, parts and the rest start at the new-game amounts (from blank()).
  // meta/gear.js works out `met` from the levels already played, and the belt, the first time it runs.
  const fresh = d.v < 3;
  const out = { ...blank(), ...d, v: SAVE_VERSION };
  out.stock = { ...blank().stock, ...(d.stock || {}) };
  if (fresh) out.fromV2 = true;
  if (!Array.isArray(d.said)) out.said = null;      // (from before anyone spoke at camp: meta/campsay.js works out which days are over)
  // a save from before the guided first play: anyone who has started a mission or has anything on a level has had their intro
  if (!d.tut || typeof d.tut !== 'object') out.tut = { done: !!d.played || Object.keys(d.levels || {}).length > 0, seen: {} };
  if (!out.tut.seen) out.tut.seen = {};
  return out;
}

export function save() { if (!data) data = migrate(store.get(SAVE_KEY, null)); return data; }
export function persist() { store.set(SAVE_KEY, save()); }
// (tests, and a future "start over") wipes the save
export function wipeSave() { data = blank(); persist(); dropMission(); }   // (a mission in progress goes with it)

export function levelRec(id) {
  const s = save();
  const r = s.levels[id] || (s.levels[id] = { saved: [], taken: [], tries: 0, escapes: 0, bestTime: 0 });
  if (!r.taken) r.taken = [];
  return r;
}
export const savedIn = id => new Set((save().levels[id] || { saved: [] }).saved);
// the people of a level who have been dragged away and not rescued yet
export const takenIn = id => new Set((save().levels[id] || {}).taken || []);
// everyone saved so far, across every level
export function allSaved() {
  const out = new Set();
  for (const id in save().levels) for (const p of save().levels[id].saved) out.add(p);
  return out;
}
export const seen = key => !!save().seen[key];
export function markSeen(key) { save().seen[key] = 1; persist(); }
export const setting = (k, d) => (save().settings[k] === undefined ? d : save().settings[k]);
export function setSetting(k, v) { save().settings[k] = v; persist(); }

export function initSave() {
  save();
  onPause(() => persist());     // RUN sends this every time the player leaves
}
