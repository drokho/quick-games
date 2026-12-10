// The game's campaigns: the main story, "The Honest Man" prequel, side jobs and the finale.
// Pure (no SDK import) so node scripts (leaderboard config, level checks) can use it too.
import { LEVELS } from './levels.ts';
import { PREQUEL_LEVELS } from './prequel.ts';
import { SIDE_LEVELS } from './sidelevels.ts';
import { FINALE_LEVELS } from './finale.ts';
import type { LevelDef } from './sim.ts';

export type CampaignId = 'main' | 'prequel' | 'side' | 'finale';

export const CAMPAIGNS: CampaignId[] = ['main', 'prequel', 'side', 'finale'];

export function levelsFor(c: CampaignId): LevelDef[] {
  switch (c) {
    case 'prequel':
      return PREQUEL_LEVELS;
    case 'side':
      return SIDE_LEVELS;
    case 'finale':
      return FINALE_LEVELS;
    default:
      return LEVELS;
  }
}

/** Story jobs (main + prequel): leaderboards and hints, never gear. */
export const isStory = (c: CampaignId) => c === 'main' || c === 'prequel';

/** Find a level in any campaign. */
export function findLevel(id: string): { def: LevelDef; campaign: CampaignId; index: number } | null {
  for (const campaign of CAMPAIGNS) {
    const index = levelsFor(campaign).findIndex((l) => l.id === id);
    if (index >= 0) return { def: levelsFor(campaign)[index], campaign, index };
  }
  return null;
}
