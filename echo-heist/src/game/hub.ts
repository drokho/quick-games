import { levelsFor } from './campaigns';
/**
 * Open-city rules shared by the hub scenes: which districts and jobs are open, evidence,
 * Founders' Night, the prequel entry.
 */
import { LEVELS } from './levels';
import { DISTRICTS, RUTH_FEE, SIDE_JOBS, STORY_EVIDENCE, type SideJobMeta } from './jobs';
import { addEvidence, economy, hasEvidence, hasTip } from './economy';
import { getProgress, hasSeen } from './save';
import { prequelOwnedCached } from './prequelAccess';
import { ON_F12 } from './platform';
import { PREQUEL_UNLOCK_CHAPTER } from './story';

export { DISTRICTS, RUTH_FEE };

const stars = (id: string) => getProgress().stars[id] ?? 0;
export const cleared = (id: string) => stars(id) > 0;

/** Story jobs of a district, with their index into LEVELS. */
export function storyJobs(d: number) {
  return LEVELS.map((l, index) => ({ l, index })).filter((o) => o.l.act === d);
}

export function districtCleared(d: number) {
  return storyJobs(d).every((o) => cleared(o.l.id));
}

/** District 0 is always open; the next opens when the previous district's story jobs are all cleared. */
export function districtOpen(d: number) {
  return d === 0 || districtCleared(d - 1);
}

/** Story job unlock: the first, anything cleared, or the job right after a cleared one. */
export function storyUnlocked(index: number) {
  if (index === 0) return true;
  return cleared(LEVELS[index].id) || cleared(LEVELS[index - 1].id);
}

/** Side jobs listed on a district's board (tip-locked ones included once Gus offers the tip). */
export function sideJobs(d: number): SideJobMeta[] {
  return SIDE_JOBS.filter((j) => j.district === d && (sideJobVisible(j) || tipOffered(j)));
}

/** Tip-locked side jobs stay hidden until the tip is bought. */
export function sideJobVisible(j: SideJobMeta) {
  return !j.tipPrice || hasTip(j.id);
}

/** Gus offers a side job's tip (some wait for a story chapter, so they don't get ahead of it). */
export function tipOffered(j: SideJobMeta) {
  return !j.tipAfter || hasSeen(j.tipAfter);
}

/** Side jobs are cleared when their first-clear reward was paid; the gameplay code records that
 *  as a star entry under the side job id (stars[id] > 0), same as story jobs. */
export const sideCleared = (j: SideJobMeta) => cleared(j.id);

export function bountiesDone(j: SideJobMeta) {
  return j.bounties.filter((b) => economy().bounties.includes(`${j.id}:${b.id}`)).length;
}

export const BONUS_EVIDENCE = SIDE_JOBS.filter((j) => j.evidence).map((j) => ({ ...j.evidence!, job: j }));

/** Pin story evidence for every story job already cleared (call on hub entry). Returns new pins. */
export function syncEvidence(): string[] {
  const added: string[] = [];
  for (const e of STORY_EVIDENCE) if (cleared(e.after) && addEvidence(e.id)) added.push(e.id);
  return added;
}

export function storyEvidenceCount() {
  return STORY_EVIDENCE.filter((e) => hasEvidence(e.id)).length;
}
export function bonusEvidenceCount() {
  return BONUS_EVIDENCE.filter((e) => hasEvidence(e.id)).length;
}

export function finaleUnlocked() {
  return storyEvidenceCount() === STORY_EVIDENCE.length && economy().ruthPaid;
}

/** Cleared finale (the gameplay code marks stars['finale'] when the last stage is won). */
export const finaleCleared = () => cleared('finale') || hasSeen('epilogue');

/** Founders' Night stage ids (finale-1..finale-5). */
export const FINALE_IDS = levelsFor('finale').map((l) => l.id);
/** Where Founders' Night picks up: the first stage not won yet (stage 1 again once it's all done). */
export function finaleNextStage(): number {
  if (finaleCleared()) return 0;
  const i = FINALE_IDS.findIndex((id) => !cleared(id));
  return i < 0 ? 0 : i;
}

// ---------------------------------------------------------------- what the player knows yet
// (docs/STORYBOARD.md Part 3: hub text must not get ahead of the story chapters)

/** Founders' Night is revealed in Chapter 7 (or any finale progress exists). */
export function foundersKnown() {
  return hasSeen('ch7') || hasSeen('finale-intro') || finaleUnlocked() || finaleCleared() || FINALE_IDS.some((id) => cleared(id));
}

/** Holden is confirmed in Chapter 5 ("Keep Her Close": his file on your family). */
export function holdenKnown() {
  return hasSeen('ch5') || foundersKnown();
}

/** Chapter 4: the manifest is signed "C.H." Suspected, not proven. */
export function holdenSuspected() {
  return hasSeen('ch4') || holdenKnown();
}

// ---------------------------------------------------------------- the prequel
export const PREQUEL_TITLES = levelsFor('prequel').map((l) => l.title);
export const PREQUEL_IDS = levelsFor('prequel').map((l) => l.id);

export const prequelCleared = (i: number) => cleared(PREQUEL_IDS[i]);
export function prequelAnyStar() {
  return Object.keys(getProgress().stars).some((k) => k.startsWith('honest-') && cleared(k));
}
export function prequelVisible() {
  return hasSeen(PREQUEL_UNLOCK_CHAPTER) || prequelAnyStar() || (prequelOwnedCached() && !ON_F12);
}
export function prequelIsNew() {
  return prequelVisible() && !hasSeen('ui:prequel-opened');
}
export function prequelNextIndex(): number {
  const i = PREQUEL_IDS.findIndex((id) => !cleared(id));
  return i < 0 ? 0 : i;
}

/** Next story job to play (or null when all are cleared). */
export function nextStoryIndex(): number | null {
  const i = LEVELS.findIndex((l) => !cleared(l.id));
  return i < 0 ? null : i;
}

export const fmtCash = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;
