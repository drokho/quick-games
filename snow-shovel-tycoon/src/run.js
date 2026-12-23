// Thin wrapper over the RUN SDK: cloud save (appStorage), trusted time, haptics, lifecycles.
// Every SDK call is guarded: an unhandled rejection would crash the game.
import RundotGameAPI from '@series-inc/rundot-game-sdk/api';
import { HapticFeedbackStyle } from '@series-inc/rundot-game-sdk';

const KEY = 'save';

export async function loadSave() {
  try {
    const raw = await RundotGameAPI.appStorage.getItem(KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) { console.warn('[snow-shovel] cloud load failed', e); }
  return null;
}

let pending = null, timer = 0;
function flush() {
  clearTimeout(timer); timer = 0;
  if (pending == null) return;
  const data = pending; pending = null;
  try { RundotGameAPI.appStorage.setItem(KEY, data).catch(e => console.warn('[snow-shovel] save failed', e)); } catch (e) {}
}
// Writes are coalesced: a burst of saves costs one storage request.
export function save(obj, now = false) {
  pending = JSON.stringify(obj);
  if (now) flush(); else if (!timer) timer = setTimeout(flush, 1500);
}
export function wipeSave() {
  pending = null; clearTimeout(timer); timer = 0;
  try { RundotGameAPI.appStorage.removeItem(KEY).catch(() => {}); } catch (e) {}
}

// Trusted clock: sample the server once, then extrapolate with performance.now().
let base = Date.now(), mono = performance.now();
export async function syncTime() {
  try {
    const info = await RundotGameAPI.requestTimeAsync();
    if (info && typeof info.serverTime === 'number' && info.serverTime > 0) { base = info.serverTime; mono = performance.now(); }
  } catch (e) { /* keep the device clock */ }
}
export const now = () => base + (performance.now() - mono);

const STYLES = { light: HapticFeedbackStyle.Light, medium: HapticFeedbackStyle.Medium, heavy: HapticFeedbackStyle.Heavy };
export function buzz(style = 'light') {
  try { const p = RundotGameAPI.triggerHapticAsync(STYLES[style] || HapticFeedbackStyle.Light); if (p && p.catch) p.catch(() => {}); } catch (e) {}
}

// RUN sends onPause every time the player leaves, so the waiting save goes out then.
export function onPause(cb) { try { RundotGameAPI.lifecycles.onPause(() => { try { cb(); } finally { flush(); } }); } catch (e) {} }
export function onResume(cb) { try { RundotGameAPI.lifecycles.onResume(() => { syncTime(); cb(); }); } catch (e) {} }
