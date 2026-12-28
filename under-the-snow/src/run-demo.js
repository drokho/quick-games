// Stand-in for run.js in the demo build (`vite build --mode demo`): no RUN SDK, no leaderboard.
// The save lives in memory, with a copy in the browser's storage when that's allowed.
const KEY = 'under-the-snow-demo';
let save = {};
try { save = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) {}
export const store = {
  get(k, d) { return save[k] === undefined ? d : save[k]; },
  set(k, v) { save[k] = v; try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) {} }
};
// the mission in progress (core/midsave.js): two items of its own, beside the save
const MISSION_KEYS = { live: KEY + '-mission', map: KEY + '-mission-map' };
const mission = { live: null, map: null };
for (const part in MISSION_KEYS) { try { mission[part] = JSON.parse(localStorage.getItem(MISSION_KEYS[part])) || null; } catch (e) { mission[part] = null; } }
export const missionStore = {
  get(part) { return mission[part]; },
  set(part, obj, text) { mission[part] = obj; try { localStorage.setItem(MISSION_KEYS[part], text); } catch (e) {} },
  clear() { for (const part in MISSION_KEYS) { mission[part] = null; try { localStorage.removeItem(MISSION_KEYS[part]); } catch (e) {} } }
};
export function buzz(kind) { try { if (navigator.vibrate && navigator.userActivation && navigator.userActivation.hasBeenActive) navigator.vibrate(kind === 'heavy' ? 30 : kind === 'medium' ? 18 : 8); } catch (e) {} }
export function onPause() {}
export function onResume() {}
export function postScore() {}
export async function topScores() { return null; }
// no analytics in the demo build
export function sendEvent() {}
export function sendFunnel() {}
// nobody to like the game or to be told about it outside RUN (meta/nextchapter.js is off here anyway)
export const fans = { state: async () => ({ can: false, liked: false, notify: 'unsupported' }), like: async () => 'unavailable', notify: async () => 'unavailable' };
