/**
 * Navigation between jobs and the hub. CONTRACT: GameScene calls these instead of picking scenes itself.
 * The hub owns the implementation.
 */
import type Phaser from 'phaser';
import { LEVELS } from './levels';
import { FINALE_LEVELS } from './finale';
import { chapterAfter } from './story';
import { hasSeen } from './save';
import { sideJob } from './jobs';
import { prequelOwnedCached } from './prequelAccess';
import { PREQUEL_TITLES } from './hub';

export type JobRef =
  | { campaign: 'main'; index: number }
  | { campaign: 'prequel'; index: number }
  | { campaign: 'side'; id: string }
  | { campaign: 'finale'; stage: number };

/** City scene data: no district = the overview; `opened` = a district that just opened (highlight it). */
export interface CityData {
  district?: number;
  opened?: number;
}

function gameData(job: JobRef) {
  switch (job.campaign) {
    case 'main':
    case 'prequel':
      return { index: job.index, campaign: job.campaign };
    case 'side':
      return { sideId: job.id, campaign: 'side' as const };
    case 'finale':
      return { campaign: 'finale' as const, stage: job.stage };
  }
}

/** The story chapter that should play before this job (if it hasn't been seen yet). */
function chapterBefore(job: JobRef): string | null {
  if (job.campaign === 'main') {
    if (job.index === 0) return hasSeen('prologue') ? null : 'prologue';
    const ch = chapterAfter(LEVELS[job.index - 1].id);
    return ch && !hasSeen(ch.id) ? ch.id : null;
  }
  if (job.campaign === 'prequel' && job.index === 0 && !hasSeen('honest-intro')) return 'honest-intro';
  if (job.campaign === 'finale') {
    if (job.stage === 0) return hasSeen('finale-intro') ? null : 'finale-intro';
    // Picking Founders' Night back up mid-way: the chapter between stages, if it was missed.
    const ch = chapterAfter(FINALE_LEVELS[job.stage - 1].id);
    return ch && !hasSeen(ch.id) ? ch.id : null;
  }
  return null;
}

/** Start a job from the hub: plays a missed chapter first (the prologue before job 1, etc.). */
export function startJob(scene: Phaser.Scene, job: JobRef) {
  const ch = chapterBefore(job);
  if (ch) scene.scene.start('story', { id: ch, next: { scene: 'job', job } });
  else playJob(scene, job);
}

/** Start the job without any chapter check (StoryScene uses this after a chapter). */
export function playJob(scene: Phaser.Scene, job: JobRef) {
  scene.scene.start('game', gameData(job));
}

const districtOf = (index: number) => LEVELS[index].act;
const lastOfDistrict = (index: number) => !LEVELS.slice(index + 1).some((l) => l.act === LEVELS[index].act);

/** After a win (and after any story chapter for it has played): where to go. */
export function afterWin(scene: Phaser.Scene, job: JobRef) {
  switch (job.campaign) {
    case 'main': {
      const d = districtOf(job.index);
      // The last story job: the case is ready, so home to the Case Board and Ruth.
      if (job.index === LEVELS.length - 1) return scene.scene.start('hideout');
      // A district's last story job: the city, so the next district's opening is felt.
      if (lastOfDistrict(job.index)) return scene.scene.start('city', { opened: d + 1 } satisfies CityData);
      return scene.scene.start('city', { district: d } satisfies CityData);
    }
    case 'prequel': {
      const next = job.index + 1;
      if (next >= PREQUEL_TITLES.length) return scene.scene.start('menu', { open: 'prequel' });
      if (prequelOwnedCached()) return startJob(scene, { campaign: 'prequel', index: next });
      return scene.scene.start('menu', { open: 'prequel' }); // job 1 done, not owned: the unlock modal
    }
    case 'side':
      return scene.scene.start('city', { district: sideJob(job.id)?.district ?? 0 } satisfies CityData);
    case 'finale': {
      // Straight on to the next stage (GameScene already played any chapter after this one).
      if (job.stage < FINALE_LEVELS.length - 1) return playJob(scene, { campaign: 'finale', stage: job.stage + 1 });
      // The last stage: the epilogue played after it; its second half, then home.
      if (!hasSeen(EPILOGUE_END)) return scene.scene.start('story', { id: EPILOGUE_END, next: { scene: 'hideout' } });
      return scene.scene.start('hideout');
    }
  }
}

/** The epilogue's last chapter (plays after 'epilogue', which follows the last finale stage). */
export const EPILOGUE_END = 'epilogue-2';

/** Leaving a job without winning (the menu button). */
export function leaveJob(scene: Phaser.Scene, job: JobRef) {
  switch (job.campaign) {
    case 'main':
      return scene.scene.start('city', { district: districtOf(job.index) } satisfies CityData);
    case 'side':
      return scene.scene.start('city', { district: sideJob(job.id)?.district ?? 0 } satisfies CityData);
    case 'prequel':
      return scene.scene.start('menu', { open: 'prequel' });
    case 'finale':
      return scene.scene.start('hideout');
  }
}
