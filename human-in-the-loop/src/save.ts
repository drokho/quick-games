// Endings found, play count and settings, on RUN appStorage (on F12: this device only). Nothing else is stored.
import RundotGameAPI from '@series-inc/rundot-game-sdk/api';

const KEY = 'progress';
export const progress: { endings: string[]; plays: number; lastName: string; muted: boolean } = {
  endings: [],
  plays: 0,
  lastName: '',
  muted: false,
};

export async function loadProgress() {
  try {
    const raw = await RundotGameAPI.appStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw);
      if (Array.isArray(p.endings)) progress.endings = p.endings.filter((x: unknown) => typeof x === 'string');
      if (typeof p.plays === 'number') progress.plays = p.plays;
      if (typeof p.lastName === 'string') progress.lastName = p.lastName;
      if (typeof p.muted === 'boolean') progress.muted = p.muted;
    }
  } catch (e) {
    console.warn('[save] load failed', e);
  }
}

export async function saveProgress() {
  try {
    await RundotGameAPI.appStorage.setItem(KEY, JSON.stringify(progress));
  } catch (e) {
    console.warn('[save] write failed', e);
  }
}
