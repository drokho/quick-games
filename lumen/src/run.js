// Thin wrapper over the RUN SDK: cloud save, haptics, ads and lifecycle.
// Every SDK call is guarded, since an unhandled rejection crashes the game.
import RundotGameAPI from '@series-inc/rundot-game-sdk/api';
import { HapticFeedbackStyle } from '@series-inc/rundot-game-sdk';

// the boot triad starts here, the first thing the game does (load_finished and first_tap are in main.js)
export const bootAt = Date.now();
try { RundotGameAPI.analytics.recordCustomEvent('load_started').catch(() => {}); } catch (e) {}

const SAVE_KEY = 'save';
let save = {};
try {
  const raw = await RundotGameAPI.appStorage.getItem(SAVE_KEY);
  if (raw) save = JSON.parse(raw) || {};
} catch (e) { console.warn('[lumen] load failed', e); }

// Writes are coalesced so a burst of set() calls costs one storage request.
let flushT = 0;
function flush() {
  flushT = 0;
  RundotGameAPI.appStorage.setItem(SAVE_KEY, JSON.stringify(save)).catch(e => console.warn('[lumen] save failed', e));
}
export const store = {
  get(k, d) { return save[k] === undefined ? d : save[k]; },
  set(k, v) { save[k] = v; if (!flushT) flushT = setTimeout(flush, 250); }
};

// Takes a haptic style name ('light', 'heavy', ...) or an old navigator.vibrate pattern.
export function buzz(p) {
  const style = typeof p === 'string' ? p : Array.isArray(p) ? (p.length > 3 ? HapticFeedbackStyle.Success : HapticFeedbackStyle.Heavy)
    : p >= 60 ? HapticFeedbackStyle.Heavy : p >= 30 ? HapticFeedbackStyle.Medium : HapticFeedbackStyle.Light;
  RundotGameAPI.triggerHapticAsync(style).catch(() => {});
}

let adsOn = false;
try { adsOn = !!RundotGameAPI.system.getEnvironment().capabilities.ads; } catch (e) {}
export const adsAvailable = () => adsOn;

// both ads say what happened: 'not_ready', 'error', or for the rewarded one whether it was earned
export async function rewardedAd() {
  try {
    if (!(await RundotGameAPI.ads.isRewardedAdReadyAsync())) return 'not_ready';
    return (await RundotGameAPI.ads.showRewardedAdAsync({ adDisplayId: 'continue', adDisplayName: 'Continue after death' })) ? 'earned' : 'not_earned';
  } catch (e) { return 'error'; }
}
export async function interstitialAd() {
  try {
    if (!(await RundotGameAPI.ads.isInterstitialAdReadyAsync())) return 'not_ready';
    await RundotGameAPI.ads.showInterstitialAd({ adDisplayId: 'level_transition', adDisplayName: 'Level transition' });
    return 'shown';
  } catch (e) { return 'error'; }
}

export function onPause(cb) { try { RundotGameAPI.lifecycles.onPause(cb); } catch (e) {} }
export function onResume(cb) { try { RundotGameAPI.lifecycles.onResume(cb); } catch (e) {} }
export function onQuit(cb) { try { RundotGameAPI.lifecycles.onQuit(cb); } catch (e) {} }

// Leaderboards: one all-time board per mode ('level', 'embers'), keep-best. RUN only accepts one
// submit a minute per player, so each mode sends its best value at most once a minute and holds a
// newer, higher one until the wait is over.
const sent = {}, sentAt = {}, waiting = {};
export function postScore(mode, score, duration) {
  score = Math.floor(score);
  if (score < 1 || score <= (sent[mode] || 0)) return;
  const wait = (sentAt[mode] || 0) + 61000 - Date.now();
  if (wait > 0) {
    clearTimeout(waiting[mode]);
    waiting[mode] = setTimeout(() => postScore(mode, score, duration), wait);
    return;
  }
  sent[mode] = score; sentAt[mode] = Date.now();
  RundotGameAPI.leaderboard.submitScore({ score, duration: Math.max(1, Math.round(duration)), mode })
    .catch(e => { sent[mode] = 0; console.warn('[lumen] score not sent', e); });
}
// the top 10 plus your own entry (null when you have none, or the board can't be reached)
export async function topScores(mode) {
  try {
    const r = await RundotGameAPI.leaderboard.getPodiumScores({ mode, topCount: 10, contextAhead: 0, contextBehind: 0 });
    return { top: r.context?.topEntries || r.entries || [], me: r.context?.playerEntry || null };
  } catch (e) { console.warn('[lumen] leaderboard failed', e); return null; }
}
