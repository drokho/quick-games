import RundotGameAPI from '@series-inc/rundot-game-sdk/api';
import { hasSeen, markSeen } from './save';

/**
 * Like / feedback prompts. RUN renders the real Like dialog and Comments panel;
 * we only pick good moments and never nag: each ask is remembered in the save.
 */

/** Level ids after which we ask for a like, and for feedback. */
export const LIKE_AFTER = 'market-2';
export const FEEDBACK_AFTER = ['docks-1', 'vault-1']; // after job 4, and once more at the end if skipped

export const FEEDBACK_TITLE = 'Got a minute?';
export const FEEDBACK_TEXT =
  "Echo Heist is a brand-new game and I'm looking for feedback. Anything at all helps: what you loved, what confused you, what bugged you. I'd really appreciate it!";

/** Ask for a like once, after a satisfying win. Skips players who already liked. */
export async function maybeAskLike(levelId: string) {
  if (levelId !== LIKE_AFTER || hasSeen('ask:like')) return;
  try {
    if (!(await RundotGameAPI.popups.canShowLikeDialog()).available) return;
    if ((await RundotGameAPI.popups.getLikeState()).isLiked) {
      markSeen('ask:like');
      return;
    }
    const r = await RundotGameAPI.popups.showLikeDialog();
    if (r.shown) markSeen('ask:like');
    try {
      RundotGameAPI.analytics.recordCustomEvent('like_prompt', { shown: r.shown, liked: r.shown && r.liked });
    } catch {
      /* best-effort */
    }
  } catch {
    /* platform without popups: skip */
  }
}

/** Should we show our feedback card after this level? (once ever, unless they skipped the first one) */
export function shouldAskFeedback(levelId: string) {
  if (!FEEDBACK_AFTER.includes(levelId) || hasSeen('ask:feedback-done')) return false;
  return !hasSeen(`ask:feedback:${levelId}`);
}

export async function canComment() {
  try {
    return (await RundotGameAPI.popups.canShowCommentsPanel()).available;
  } catch {
    return false;
  }
}

/** Records that we asked. `opened` = they tapped through to the comments panel. */
export function markFeedbackAsked(levelId: string, opened: boolean) {
  markSeen(`ask:feedback:${levelId}`);
  if (opened) markSeen('ask:feedback-done');
  try {
    RundotGameAPI.analytics.recordCustomEvent('feedback_prompt', { level: levelId, opened });
  } catch {
    /* best-effort */
  }
}

export async function openComments() {
  try {
    const r = await RundotGameAPI.popups.showCommentsPanel();
    return r.shown;
  } catch {
    return false;
  }
}
