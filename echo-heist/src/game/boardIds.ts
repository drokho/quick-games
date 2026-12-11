// Leaderboard mode ids. Pure (no SDK import) so the config generator can use it too.
import { LEVELS } from './levels.ts';
import { levelsFor } from './campaigns.ts';
import type { LevelDef } from './sim.ts';

/** FNV-1a, 8 hex chars. */
function hash(s: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/** Everything that changes how a level plays (not its title, blurb or reward). */
function levelContent(l: LevelDef) {
  return JSON.stringify([l.id, l.map, l.guards ?? [], l.marks ?? [], l.maxEchoes, l.loopTurns]);
}

/** Short hash of one level's layout and rules: redesigning a level gives it fresh boards. */
export const levelHash = (l: LevelDef) => hash(levelContent(l));

/**
 * "Fewest moves to beat the game" board. Its id is derived from the content of every
 * level, so adding, reordering or redesigning levels automatically starts a fresh board.
 */
export const MOVES_MODE = `moves-${LEVELS.length}-${hash(LEVELS.map(levelContent).join('\n'))}`;

/** Every campaign's levels get a fastest-time board (the moves board is main-campaign only). */
const timeModes = new Map([...LEVELS, ...levelsFor('prequel')].map((l) => [l.id, `time-${l.id}-${levelHash(l)}`]));

/** Fastest clear of one level (per layout: `time-<id>-<hash8>`). */
export const timeMode = (levelId: string) => timeModes.get(levelId) ?? `time-${levelId}`;

/** Daily Contract board (period 'daily'): fewest moves on the day's job. */
export const DAILY_MODE = 'daily';
