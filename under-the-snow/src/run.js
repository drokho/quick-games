// Thin wrapper over the RUN SDK: cloud save, haptics, lifecycle and the leaderboard.
// Every SDK call is guarded, since an unhandled rejection crashes the game.
import RundotGameAPI from '@series-inc/rundot-game-sdk/api';
import { HapticFeedbackStyle } from '@series-inc/rundot-game-sdk';

const SAVE_KEY = 'save';
// A mission in progress (core/midsave.js) is kept apart from the save, in two items of its own: the
// part that changes ('mission', written every few seconds while you play) and the part that doesn't
// (`missionMap`: the trees and rocks, written once a mission).
const MISSION_KEYS = { live: 'mission', map: 'missionMap' };
let save = {};
const mission = { live: null, map: null };
try {
  const [raw, live, map] = await Promise.all([SAVE_KEY, MISSION_KEYS.live, MISSION_KEYS.map].map(k => RundotGameAPI.appStorage.getItem(k).catch(() => null)));
  if (raw) save = JSON.parse(raw) || {};
  try { mission.live = live ? JSON.parse(live) : null; mission.map = map ? JSON.parse(map) : null; } catch (e) { mission.live = mission.map = null; }
} catch (e) { console.warn('[under-the-snow] load failed', e); }

// Writes are coalesced so a burst of set() calls costs one storage request.
let flushT = 0;
function flush() {
  clearTimeout(flushT); flushT = 0;
  try {
    RundotGameAPI.appStorage.setItem(SAVE_KEY, JSON.stringify(save)).catch(e => console.warn('[under-the-snow] save failed', e));
  } catch (e) {}
}
export const store = {
  get(k, d) { return save[k] === undefined ? d : save[k]; },
  set(k, v) { save[k] = v; if (!flushT) flushT = setTimeout(flush, 250); }
};

// The mission in progress. set() takes the text already made (the caller has measured it); writes to one
// item never overlap: while one is on its way only the newest waiting text is kept, and sent when it lands.
const sending = {}, waitingText = {};
function put(part, text) {
  if (sending[part]) { waitingText[part] = text; return; }
  sending[part] = true;
  const done = () => { sending[part] = false; if (part in waitingText) { const t = waitingText[part]; delete waitingText[part]; put(part, t); } };
  try {
    const p = text === null ? RundotGameAPI.appStorage.removeItem(MISSION_KEYS[part]) : RundotGameAPI.appStorage.setItem(MISSION_KEYS[part], text);
    p.then(done, e => { console.warn('[under-the-snow] mission save failed', e); done(); });
  } catch (e) { done(); }
}
export const missionStore = {
  get(part) { return mission[part]; },
  set(part, obj, text) { mission[part] = obj; put(part, text); },
  clear() { for (const part in MISSION_KEYS) { if (mission[part] !== null || sending[part]) put(part, null); mission[part] = null; } }
};

const STYLES = { light: HapticFeedbackStyle.Light, medium: HapticFeedbackStyle.Medium, heavy: HapticFeedbackStyle.Heavy };
export function buzz(style) {
  try { RundotGameAPI.triggerHapticAsync(STYLES[style] || HapticFeedbackStyle.Light).catch(() => {}); } catch (e) {}
}

// RUN sends onPause every time the player leaves, so a waiting save goes out then
export function onPause(cb) { try { RundotGameAPI.lifecycles.onPause(() => { if (flushT) flush(); cb(); }); } catch (e) {} }
export function onResume(cb) { try { RundotGameAPI.lifecycles.onResume(cb); } catch (e) {} }

// One all-time board: most flags in a run, keep-best. RUN accepts one submit a minute per
// player, so a newer, higher score is held until the wait is over.
const MODE = 'flags';
let sent = 0, sentAt = 0, waiting = 0;
export function postScore(score, duration) {
  score = Math.floor(score);
  if (score < 1 || score <= sent) return;
  const wait = sentAt + 61000 - Date.now();
  if (wait > 0) {
    clearTimeout(waiting);
    waiting = setTimeout(() => postScore(score, duration), wait);
    return;
  }
  sent = score; sentAt = Date.now();
  try {
    RundotGameAPI.leaderboard.submitScore({ score, duration: Math.max(1, Math.round(duration)), mode: MODE })
      .catch(e => { sent = 0; console.warn('[under-the-snow] score not sent', e); });
  } catch (e) { sent = 0; }
}
// the top 5 plus your own entry (null when the board can't be reached)
export async function topScores() {
  try {
    const r = await RundotGameAPI.leaderboard.getPodiumScores({ mode: MODE, topCount: 5, contextAhead: 0, contextBehind: 0 });
    return { top: r.context?.topEntries || r.entries || [], me: r.context?.playerEntry || null };
  } catch (e) { console.warn('[under-the-snow] leaderboard failed', e); return null; }
}

// Analytics: the only two calls the SDK has. Both are guarded and never awaited (core/analytics.js is
// the one caller; on F12 the shim makes them no-ops, and core/analytics.js does not call them there at all).
export function sendEvent(name, props) {
  try { const p = RundotGameAPI.analytics.recordCustomEvent(name, props); if (p && typeof p.catch === 'function') p.catch(() => {}); } catch (e) {}
}
export function sendFunnel(step, name, funnel, order) {
  try { const p = RundotGameAPI.analytics.trackFunnelStep(step, name, funnel, order); if (p && typeof p.catch === 'function') p.catch(() => {}); } catch (e) {}
}

// WORD OF THE NEXT CHAPTER (meta/nextchapter.js is the one caller, on RUN only). RUN tells the players who like a game when
// a deploy is announced; how loudly depends on the phone's notification permission. Every answer here is a plain value and
// nothing rejects. Questions give up after 4 s; the two dialogs wait for the player, however long that takes.
const ask = (f, or, ms = 4000) => new Promise(done => {
  const no = () => done(or); if (ms) setTimeout(no, ms);
  try { Promise.resolve(f()).then(v => done(v === undefined || v === null ? or : v), no); } catch (e) { no(); }
});
export const fans = {
  // { can: the Like prompt works in this app, liked, notify: 'granted' | 'quiet' | 'askable' | 'blocked' | 'unsupported' | 'unknown' }
  async state() {
    const [can, like, notify] = await Promise.all([ask(() => RundotGameAPI.popups.canShowLikeDialog(), {}), ask(() => RundotGameAPI.popups.getLikeState(), {}), ask(() => RundotGameAPI.notifications.getPermissionStatusAsync(), 'unknown')]);
    return { can: can.available === true, liked: like.isLiked === true, notify };
  },
  // 'liked' | 'dismissed' | 'unavailable' (RUN holds the prompt back: just asked, three a session, or not enabled)
  async like() { const r = await ask(() => RundotGameAPI.popups.showLikeDialog(), {}, 0); return r.shown !== true ? 'unavailable' : r.liked === true ? 'liked' : 'dismissed'; },
  // 'granted' | 'denied' | 'blocked' | 'unavailable'. It opens the phone's own dialog, so only ever from a tap.
  async notify() { const o = (await ask(() => RundotGameAPI.notifications.requestPermissionAsync(), {}, 0)).outcome; return o === 'granted' || o === 'already_granted' ? 'granted' : o === 'denied' || o === 'blocked' ? o : 'unavailable'; }
};
