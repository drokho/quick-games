// ANALYTICS (RUN only). One small door for every event the game reports: track(name, props) for a
// thing that happened, introStep(name) for the first play's funnel. Nothing else in the game calls
// the SDK's analytics. It is fire-and-forget: it never throws, never waits, and the game plays the
// same whether a call lands or not.
// - Only game facts go out: level ids, outcomes, counts, device ids. No names, no free text, nothing
//   about the person or their device.
// - On F12 (the `pwa` build) and in the demo build NOTHING is sent: F12 is a kids' platform with no
//   tracking, so `OFF` stops every call before it is made (the F12 shim's analytics is a no-op as well).
// - `?analyticsdebug=1` in a dev build prints each event to the console. `window.__an` is for tests:
//   `off`, `sent` (what was handed to the SDK, newest last), `clear()`.
// The list of events and where each fires is in under-the-snow/CLAUDE.md, "Analytics (RUN only)".
import { sendEvent, sendFunnel } from '../run.js';

const MODE = import.meta.env.MODE;
export const OFF = MODE === 'pwa' || MODE === 'demo';
const DEBUG = !!import.meta.env.DEV && typeof location !== 'undefined' && /[?&]analyticsdebug=1/.test(location.search);
const sent = [];

// the first play, in the order it is meant to go. Never rename or renumber these once shipped: add at the end.
export const INTRO_STEPS = ['intro_start', 'intro_monster_seen', 'intro_noisemaker_used', 'intro_boost_used', 'intro_first_rescue', 'intro_everyone_found', 'intro_helipad_reached', 'intro_level1_escaped'];
const INTRO_FUNNEL = 'intro', INTRO_ORDER = 1;
const stepsDone = new Set();

// props are kept small and plain: numbers, true / false, short words, short lists of words, and one
// level of { word: number }. Anything else is dropped rather than sent.
const word = v => typeof v === 'string' && v.length <= 40;
function clean(props) {
  const out = {};
  for (const k in props || {}) {
    const v = props[k];
    if (typeof v === 'number') { if (Number.isFinite(v)) out[k] = Math.round(v * 100) / 100; }
    else if (typeof v === 'boolean' || word(v)) out[k] = v;
    else if (Array.isArray(v)) out[k] = v.filter(word).slice(0, 8).join(',');
    else if (v && typeof v === 'object') { for (const j in v) if (typeof v[j] === 'number' && Number.isFinite(v[j]) && word(j)) out[k + '_' + j] = v[j]; }
  }
  return out;
}
function note(kind, name, props) {
  sent.push({ kind, name, props }); if (sent.length > 400) sent.shift();
  if (DEBUG) console.log('[analytics]', kind, name, JSON.stringify(props || {}));
}

// Something happened. `name` is short snake_case and never changes once shipped.
export function track(name, props) {
  if (OFF) return;
  try { const p = clean(props); note('event', name, p); sendEvent(name, p); } catch (e) { /* analytics never breaks the game */ }
}
// A step of the first play. Each is reported once a session, as a funnel step and as an event of the
// same name (the funnel drops a step that arrives after a later one, and the boost lesson often
// comes after the first rescue: the event keeps it).
export function introStep(name) {
  if (OFF) return;
  try {
    const i = INTRO_STEPS.indexOf(name); if (i < 0 || stepsDone.has(name)) return;
    stepsDone.add(name);
    note('funnel', name, { step: i + 1 }); sendFunnel(i + 1, name, INTRO_FUNNEL, INTRO_ORDER);
    note('event', name, {}); sendEvent(name, {});
  } catch (e) { /* analytics never breaks the game */ }
}
// a new game on the same device starts the funnel again (the menu's Restart, Replay the intro)
export function introReset() { stepsDone.clear(); }

export function initAnalytics() {
  try { window.__an = { off: OFF, sent, clear() { sent.length = 0; stepsDone.clear(); }, INTRO_STEPS }; } catch (e) { /* no window */ }
}
