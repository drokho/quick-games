// Progress: which boxes are open and how many stars each got (RUN appStorage, cloud-synced).
import RundotGameAPI from '@series-inc/rundot-game-sdk/api';

const KEY = 'progress';
export const progress: { stars: Record<string, number> } = { stars: {} };

export async function loadProgress() {
  try {
    const raw = await RundotGameAPI.appStorage.getItem(KEY);
    if (raw) { const p = JSON.parse(raw); if (p && typeof p.stars === 'object') progress.stars = p.stars; }
  } catch (e) { console.warn('[save] load failed', e); }
}

export async function saveProgress() {
  try { await RundotGameAPI.appStorage.setItem(KEY, JSON.stringify(progress)); }
  catch (e) { console.warn('[save] write failed', e); }
}
