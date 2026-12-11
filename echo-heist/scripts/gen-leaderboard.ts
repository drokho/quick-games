// Writes rundot/leaderboard.config.json from the current levels (runs before every build).
// One "fewest moves" mode for the main campaign + one "fastest time" mode per level (both campaigns).
// Adding levels changes MOVES_MODE, which is how the moves leaderboard resets.
import { writeFileSync, mkdirSync } from 'node:fs';
import { LEVELS } from '../src/game/levels.ts';
import { DAILY_MODE, MOVES_MODE, timeMode } from '../src/game/boardIds.ts';
import { levelsFor } from '../src/game/campaigns.ts';

const modes: Record<string, { displayName: string }> = {
  [MOVES_MODE]: { displayName: `Fewest moves (${LEVELS.length} jobs)` },
};
for (const l of LEVELS) modes[timeMode(l.id)] = { displayName: `Fastest: ${l.title}` };
// The Daily Contract: fewest moves on today's job (submitted with period 'daily', resets at UTC midnight).
modes[DAILY_MODE] = { displayName: 'Daily Contract (fewest moves)' };
// The prequel ("The Honest Man") gets time boards too; it isn't part of the moves board.
for (const l of levelsFor('prequel')) modes[timeMode(l.id)] = { displayName: `Fastest: ${l.title} (The Honest Man)` };

const config = {
  requiresToken: false,
  scoreOrder: 'lowest', // fewer moves / less time is better
  minScore: 1,
  maxScore: 999999999,
  minDurationSec: 0,
  maxDurationSec: 604800,
  modes,
  periods: { alltime: { displayName: 'All Time', type: 'alltime' }, daily: { displayName: 'Daily', type: 'daily' } },
  antiCheat: { enableRateLimit: true, minTimeBetweenSubmissionsSec: 1, enableZScoreDetection: false },
  displaySettings: { maxEntriesPerPage: 50 },
};

mkdirSync('rundot', { recursive: true });
writeFileSync('rundot/leaderboard.config.json', JSON.stringify(config, null, 2) + '\n');
console.log(`leaderboard config: ${Object.keys(modes).length} modes (moves board: ${MOVES_MODE})`);
