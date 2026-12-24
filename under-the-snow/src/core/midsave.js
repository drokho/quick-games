// A MISSION IN PROGRESS, kept so that closing the game, a phone call or a reload doesn't cost the level.
// While a mission started from the map is being played, everything on G (core/state.js) is written out
// every few seconds, at once when something that matters changes (someone found, seized or taken, a chest,
// a hit), and when the page is hidden. level.js makes and reads the picture (snapshotMission, resumeMission);
// meta/flow.js offers "Mission in progress" on the next launch. This module is the plumbing: turning G into
// text and back, when to write, and where it is kept.
//
// - It is kept in two items beside the save (run.js `missionStore`): `live` (everything that changes) and
//   `map` (the trees and rocks, which don't, written once a mission). Both carry the same random `mapId`.
// - G is plain data except for three things, which the coding below deals with: the same object held in two
//   places (a seized follower is in G.party and in G.seize), which must still be ONE object afterwards;
//   the kinds from registry.js (a follower's `role`, G.escape), stored by name; and pictures or functions
//   something has cached on an object, which are left out (they are made again when needed).
// - SNAP_VERSION is the shape of a mission's state. RAISE IT whenever a change to the game alters what is
//   on G or how it is read (a new field a monster needs, a renamed state): a picture from an older shape
//   is thrown away on launch rather than loaded into code that can't read it.
import { missionStore, onPause } from '../run.js';
import { ESCAPES, MONSTERS, PEOPLE } from '../registry.js';

export const SNAP_VERSION = 1;   // 1: the first (2026-12-24, with the night, solid trees and the exact-spot leviathan)
export const AUTOSAVE_EVERY = 5;     // seconds between pictures while nothing in particular happens
export const AUTOSAVE_MIN_GAP = 0.6; // seconds between two pictures at the very least (a burst of events is one write)
const SKIP = new Set(['level', 'flakes', 'scenery', 'mode']);   // level: rebuilt from the level's definition; flakes: the snow in the air; scenery: in the `map` item
const DIGITS = 100;                  // numbers are kept to 2 decimal places (a snapshot is a third smaller for it)

// ----- G <-> plain data -----
const REG = { PEOPLE, MONSTERS, ESCAPES };
function regNames() {
  const m = new Map();
  for (const n in REG) for (const k in REG[n]) m.set(REG[n][k], n + '.' + k);
  return m;
}
const plain = v => { const p = Object.getPrototypeOf(v); return p === Object.prototype || p === null; };
const keep = v => v === null || typeof v !== 'object' || Array.isArray(v) || plain(v) || v instanceof Set || v instanceof Map;

// Turns `root` (an object of plain data, with shared and looping references allowed) into something JSON can hold.
// `skip`: top-level keys to leave out. `dropped` (optional array) collects the paths of things left out.
export function encode(root, skip, dropped) {
  const names = regNames(), count = new Map();
  const visit = v => {
    if (v === null || typeof v !== 'object' || names.has(v) || !keep(v)) return;
    const n = count.get(v) || 0; count.set(v, n + 1);
    if (n) return;
    if (v instanceof Set || v instanceof Map) { for (const x of v.values()) visit(x); return; }
    if (Array.isArray(v)) { for (const x of v) visit(x); return; }
    for (const k in v) visit(v[k]);
  };
  for (const k in root) if (!skip || !skip.has(k)) visit(root[k]);
  const ids = new Map(); let nextId = 1;
  const enc = (v, path) => {
    const t = typeof v;
    if (t === 'number') return Number.isFinite(v) ? (Number.isInteger(v) ? v : Math.round(v * DIGITS) / DIGITS) : { $n: String(v) };
    if (v === null || t === 'string' || t === 'boolean') return v;
    if (t !== 'object') { if (dropped && t !== 'undefined') dropped.push(path); return undefined; }
    if (names.has(v)) return { $r: names.get(v) };
    if (!keep(v)) { if (dropped) dropped.push(path); return undefined; }
    if (ids.has(v)) return { $ref: ids.get(v) };
    const shared = count.get(v) > 1, id = shared ? nextId++ : 0;
    if (shared) ids.set(v, id);
    if (v instanceof Set) return { $i: id || undefined, $set: [...v].map((x, i) => enc(x, path + '{' + i + '}')) };
    if (v instanceof Map) return { $i: id || undefined, $map: [...v].map(([k, x]) => [k, enc(x, path + '{' + k + '}')]) };
    if (Array.isArray(v)) {
      const a = v.map((x, i) => { const e = enc(x, path + '[' + i + ']'); return e === undefined ? null : e; });
      return shared ? { $i: id, $a: a } : a;
    }
    const o = shared ? { $i: id } : {};
    for (const k in v) { const e = enc(v[k], path + '.' + k); if (e !== undefined) o[k] = e; }
    return o;
  };
  const out = {};
  for (const k in root) { if (skip && skip.has(k)) continue; const e = enc(root[k], k); if (e !== undefined) out[k] = e; }
  return out;
}
// The other way. Throws if a kind it names is no longer in the registries.
export function decode(data) {
  const byId = new Map();
  const dec = v => {
    if (v === null || typeof v !== 'object') return v;
    if (Array.isArray(v)) return v.map(dec);
    if ('$n' in v) return Number(v.$n);
    if ('$r' in v) { const [n, k] = v.$r.split('.'), o = REG[n] && REG[n][k]; if (!o) throw new Error('unknown kind ' + v.$r); return o; }
    if ('$ref' in v) { if (!byId.has(v.$ref)) throw new Error('bad reference'); return byId.get(v.$ref); }
    if ('$a' in v) { const a = []; byId.set(v.$i, a); for (const x of v.$a) a.push(dec(x)); return a; }
    if ('$set' in v) { const s = new Set(); if (v.$i) byId.set(v.$i, s); for (const x of v.$set) s.add(dec(x)); return s; }
    if ('$map' in v) { const m = new Map(); if (v.$i) byId.set(v.$i, m); for (const [k, x] of v.$map) m.set(k, dec(x)); return m; }
    const o = {};
    if (v.$i) byId.set(v.$i, o);
    for (const k in v) if (k !== '$i') o[k] = dec(v[k]);
    return o;
  };
  const out = {};
  for (const k in data) out[k] = dec(data[k]);
  return out;
}

// ----- when to write -----
// level.js hands over, at the start of a mission that is to be kept: { can(): a picture may be taken now,
// take(): the picture's `state` and anything else for the live item, scenery(): the trees and rocks, sig(): a
// short text that changes when something that matters has, head: what goes with every picture (level id, the
// level as it was set up) }.
let src = null, mapId = null, lastAt = 0, lastSig = '', due = false;
export const stats = { writes: 0, bytes: 0, mapBytes: 0, ms: 0, lastMs: 0, dropped: [] };   // (tests, and the notes in CLAUDE.md)
const nowS = () => performance.now() / 1000;

export function keepMission(source) {
  src = source; mapId = null; lastAt = 0; lastSig = ''; due = true;
}
// The mission is over (or was never to be kept): nothing more is written, and what was kept is thrown away.
export function dropMission() { src = null; mapId = null; due = false; missionStore.clear(); }
// (a mission that isn't kept, a test's, is running: the one waiting from before is left alone)
export function stopKeeping() { src = null; due = false; }
export const keeping = () => !!src;

function write(extra) {
  const t0 = performance.now();
  try {
    if (!mapId) {
      mapId = Math.random().toString(36).slice(2, 10);
      const map = { v: SNAP_VERSION, mapId, scenery: encode({ s: src.scenery() }).s }, text = JSON.stringify(map);
      stats.mapBytes = text.length;
      missionStore.set('map', map, text);
    }
    stats.dropped.length = 0;
    const live = { v: SNAP_VERSION, mapId, at: Date.now(), ...src.head, ...src.take(), ...extra };
    live.state = encode(live.state, SKIP, stats.dropped);
    const text = JSON.stringify(live);
    missionStore.set('live', live, text);
    stats.writes++; stats.bytes = text.length;
  } catch (e) { console.warn('[under-the-snow] mission not saved', e); }
  lastAt = nowS(); due = false;
  stats.lastMs = performance.now() - t0; stats.ms += stats.lastMs;
}
// Once a step of the game (level.js update): a picture if one is due.
export function keepTick() {
  if (!src) return;
  const sig = src.sig();
  if (sig !== lastSig) { lastSig = sig; due = true; }
  const since = nowS() - lastAt;
  if ((due && since >= AUTOSAVE_MIN_GAP) || since >= AUTOSAVE_EVERY) { if (src.can()) write(); }
}
// The page is going away (hidden, closed, RUN's pause): a picture now, if the game is somewhere one can be taken.
export function keepNow() { if (src && src.can()) write(); }
// The mission has just been decided (the jaws, the cold, the take-off): the picture says so, so coming
// back to it is coming back to that ending and not to the moment before it.
export function keepEnding(end) { if (src) { write({ end }); src = null; } }

// ----- reading it back -----
// The mission waiting from last time, or null: { v, levelId, def, at, end, state (still coded), scenery (coded) ... }.
export function waitingMission() {
  const live = missionStore.get('live'), map = missionStore.get('map');
  if (!live) return null;
  if (live.v !== SNAP_VERSION || !map || map.v !== SNAP_VERSION || map.mapId !== live.mapId || !live.state || !live.levelId) { missionStore.clear(); return null; }
  return { ...live, scenery: map.scenery };
}
// (the picture just read is the one being played again: later pictures go on with the same map item)
export function keepAgain(source, snap) { src = source; mapId = snap.mapId; lastAt = nowS(); lastSig = source.sig(); due = false; }

export function initMidsave() {
  const leave = () => keepNow();
  document.addEventListener('visibilitychange', () => { if (document.hidden) leave(); });
  window.addEventListener('pagehide', leave);
  onPause(leave);
  if (window.__test) window.__test.midsave = { stats, encode, decode, waiting: waitingMission, now: keepNow, keeping, SNAP_VERSION, clear: dropMission,
    picture: () => (src ? encode(src.take().state, SKIP) : null), can: () => !!src && src.can(), AUTOSAVE_EVERY, AUTOSAVE_MIN_GAP };
}
