// WHAT TO CALL A MONSTER IN A SENTENCE. The game's text names a monster ("the leviathan") rather
// than saying "it" out of nowhere (see "Writing the game's text" in CLAUDE.md). These give the
// words; they read G only when called.
import { G } from '../core/state.js';
import { LORE } from './lore.js';

const typeOf = m => (m && typeof m === 'object' ? m.type : m) || '';
// "the leviathan", "the tracker", "the lurker" (m: a monster object or a type id; anything else: "the monster")
const OTHERS = { giant: 'the giant leviathan' };     // kinds with no page of their own
export const theName = m => (LORE[typeOf(m)] || {}).name || OTHERS[typeOf(m)] || 'the monster';
export const capName = m => { const s = theName(m); return s.charAt(0).toUpperCase() + s.slice(1); };
// the same without "the", for "a second leviathan"
export const bareName = m => theName(m).replace(/^the /, '');

// The monsters that come for a noise on this level, for a line that can't know which one it will
// be: "the leviathan", "the leviathans", "the leviathans and the tracker". (Lurkers lie in wait:
// they don't come.) Counts everything the level has, woken yet or not.
export function hunters() {
  const n = {};
  for (const e of (G.level && G.level.monsters) || []) if (e.type !== 'lurker') n[e.type] = (n[e.type] || 0) + (e.count || 1);
  const parts = Object.keys(n).map(t => (n[t] > 1 ? theName(t) + 's' : theName(t)));
  return parts.length ? parts.join(' and ') : 'the monsters';
}
// one of them, when it doesn't matter which: "the leviathan" on a level with only leviathans, else "a monster"
export function aHunter() {
  const kinds = [...new Set(((G.level && G.level.monsters) || []).filter(e => e.type !== 'lurker').map(e => e.type))];
  return kinds.length === 1 ? theName(kinds[0]) : 'a monster';
}
