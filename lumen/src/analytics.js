// Telemetry through the RUN SDK, read by RUN's reports and the Studio game coach.
// F12's shim turns every analytics call into a no-op, so the kids' version sends nothing.
// Names are stable snake_case: renaming an event or renumbering a funnel step breaks its history.
import RundotGameAPI from '@series-inc/rundot-game-sdk/api';
import { store } from './run.js';

// analytics calls are fire-and-forget; a rejection must never reach the host as an error
function swallow(fn) {
  try { const r = fn(); if (r && typeof r.catch === 'function') r.catch(() => {}); } catch (e) {}
}
export function track(name, payload) { swallow(() => RundotGameAPI.analytics.recordCustomEvent(name, payload)); }
function step(n, name, funnel, order) { swallow(() => RundotGameAPI.analytics.trackFunnelStep(n, name, funnel, order)); }

// Funnel steps fire once per player, ever (marks are kept in the save), so replays don't inflate them.
// The ftue and tutorial funnels only count players who started on this build: a player who was
// already past level 1 would otherwise fire later steps without the early ones.
if (store.get('ftue') === undefined) store.set('ftue', !store.get('tutorial', false) && store.get('level', 1) === 1);
function once(n, name, funnel, order) {
  if (!store.get('ftue', false)) return;
  const marks = store.get('fmarks', []), key = `${funnel}:${n}`;
  if (marks.includes(key)) return;
  store.set('fmarks', [...marks, key]);
  step(n, name, funnel, order);
}
// a new player's way in, from load to the third level cleared (funnel order 1)
export const FTUE = ['ftue_load_complete', 'ftue_first_tap', 'ftue_play_pressed', 'ftue_tutorial_done',
  'ftue_level_1_started', 'ftue_first_star', 'ftue_level_1_cleared', 'ftue_level_2_started',
  'ftue_level_2_cleared', 'ftue_level_3_started', 'ftue_complete'];
export const ftue = name => { const i = FTUE.indexOf(name); if (i >= 0) once(i + 1, name, 'ftue', 1); };
// each tutorial step shown, then finished (funnel order 2); skipping simply stops it
export const TUTORIAL = ['tut_move', 'tut_embers', 'tut_loop', 'tut_close_calls', 'tut_pulse', 'tut_shield',
  'tut_figure_8', 'tut_clover_3', 'tut_clover_4', 'tut_goals', 'tut_ready', 'tut_finished'];
export const tutorial = i => { if (TUTORIAL[i]) once(i + 1, TUTORIAL[i], 'tutorial', 2); };

// uncaught errors and rejections become error_occurred
export function installErrorCapture() {
  addEventListener('error', e => track('error_occurred', { type: 'window_error', message: String(e.message).slice(0, 200), source: String(e.filename || '').split('/').pop(), line: e.lineno }));
  addEventListener('unhandledrejection', e => track('error_occurred', { type: 'unhandled_rejection', message: String(e.reason && e.reason.message || e.reason).slice(0, 200) }));
}
