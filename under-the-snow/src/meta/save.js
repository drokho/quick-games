// THE SAVE for everything outside a mission: who you've saved on each level, radio batteries,
// reunions, which hints you've had, and settings. One versioned blob under one key of run.js's
// `store` (RUN appStorage; the F12 shim; the browser in the demo build). The flag game's old
// keys (best, money, shop, seen...) are left alone and ignored.
//   A mission in progress is NOT saved: leave mid-mission and that run is gone.
import { onPause, store } from '../run.js';

export const SAVE_KEY = 'saga';
export const SAVE_VERSION = 1;
export const START_BATTERIES = 2;    // radio batteries you begin with (one radio extraction each)
export const START_STOCK = { boosts: 10, lures: 10, sticks: 0 };   // what a new game carries; after that it's whatever you escaped with

let data = null;
const blank = () => ({
  v: SAVE_VERSION,
  levels: {},                   // by level id: { saved: [person ids], tries, escapes, bestTime }
  batteries: START_BATTERIES,
  stock: { ...START_STOCK },    // speed boosts, noisemakers and sticks you carry from level to level (no limit)
  reunions: [],                 // family pairs already brought together ("idA|idB", ids sorted)
  seen: {},                     // messages already shown once, by key
  settings: {},                 // anything a settings screen wants kept
  at: null,                     // the level the figure on the map is standing at
  played: false                 // a mission has been started at least once
});
// Brings an older save up to this version. v1 is the first, so anything that isn't a v1+ blob starts fresh.
function migrate(d) {
  if (!d || typeof d !== 'object' || !(d.v >= 1)) return blank();
  // (when SAVE_VERSION goes to 2: `if (d.v < 2) { ...change d...; d.v = 2; }`)
  // (a save from before supplies were kept has no `stock`: it gets the new-game amounts from blank(), once)
  return { ...blank(), ...d, v: SAVE_VERSION };
}

export function save() { if (!data) data = migrate(store.get(SAVE_KEY, null)); return data; }
export function persist() { store.set(SAVE_KEY, save()); }
// (tests, and a future "start over") wipes the save
export function wipeSave() { data = blank(); persist(); }

export function levelRec(id) {
  const s = save();
  return s.levels[id] || (s.levels[id] = { saved: [], tries: 0, escapes: 0, bestTime: 0 });
}
export const savedIn = id => new Set((save().levels[id] || { saved: [] }).saved);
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
