import RundotGameAPI from '@series-inc/rundot-game-sdk/api';
import { withTimeout } from './sdk';

/**
 * Local reminders only (no guilt messages). The host handles opt-in; anything it declines
 * (muted, no permission, unsupported) is simply skipped.
 */
async function schedule(title: string, body: string, at: Date, collapseKey: string) {
  try {
    const delaySeconds = Math.round((at.getTime() - Date.now()) / 1000);
    if (delaySeconds < 60 || delaySeconds > 7 * 86400) return;
    await withTimeout(
      RundotGameAPI.notifications.submitMessageAsync({ channels: ['local'], title, body, delaySeconds, collapseKey, notificationId: collapseKey }),
      5000,
    );
  } catch {
    /* best-effort */
  }
}

/** Tomorrow at ~18:00 local time. */
function tomorrowEvening() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(18, 0, 0, 0);
  return d;
}

export function notifyLetterTomorrow() {
  void schedule('A letter from Mom arrived', 'Mail call at the hideout.', tomorrowEvening(), 'letter');
}

/** The fence pays out on the next UTC day; remind in the local evening after that. */
export function notifyFenceReady(readyAtMs: number) {
  const at = new Date(Math.max(readyAtMs + 30 * 60 * 1000, tomorrowEvening().getTime()));
  void schedule('Gus has your money', 'Plus half again, like he promised.', at, 'fence');
}
