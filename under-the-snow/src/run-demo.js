// Stand-in for run.js in the demo build (`vite build --mode demo`): no RUN SDK, no leaderboard.
// The save lives in memory, with a copy in the browser's storage when that's allowed.
const KEY = import.meta.env.VITE_WAVES_DEMO ? 'under-the-snow-waves-demo' : 'under-the-snow-demo';
let save = {};
try { save = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) {}
export const store = {
  get(k, d) { return save[k] === undefined ? d : save[k]; },
  set(k, v) { save[k] = v; try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) {} }
};
export function buzz(kind) { try { if (navigator.vibrate && navigator.userActivation && navigator.userActivation.hasBeenActive) navigator.vibrate(kind === 'heavy' ? 30 : kind === 'medium' ? 18 : 8); } catch (e) {} }
export function onPause() {}
export function onResume() {}
export function postScore() {}
export async function topScores() { return null; }
// no analytics in the demo build
export function sendEvent() {}
export function sendFunnel() {}
