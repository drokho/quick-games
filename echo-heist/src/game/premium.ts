import RundotGameAPI from '@series-inc/rundot-game-sdk/api';
import { idemKey, withTimeout } from './sdk';
import { ON_F12 } from './platform';

/**
 * Premium echo colors: one non-consumable shop item each (rundot/shop.config.json), entitlement id
 * = item id. Same pattern as prequelAccess: ownership is server-side, cached in appStorage.
 */
export const PREMIUM_ECHO_ITEMS: Record<string, string> = { violet: 'echo_violet', red: 'echo_red' };
const CACHE_KEY = 'echo-heist-premium-owned';

let owned = new Set<string>();

export async function loadPremium() {
  try {
    const raw = await withTimeout(RundotGameAPI.appStorage.getItem(CACHE_KEY), 3000);
    if (raw) owned = new Set(JSON.parse(raw) as string[]);
  } catch {
    /* keep empty */
  }
  void refreshPremium();
}

function persist() {
  RundotGameAPI.appStorage.setItem(CACHE_KEY, JSON.stringify([...owned])).catch(() => {});
}

export function ownsPremium(itemId: string) {
  return ON_F12 || owned.has(itemId);
}

/** Ask the server about every premium item (never downgrades a cached unlock). */
export async function refreshPremium() {
  let changed = false;
  await Promise.all(
    Object.values(PREMIUM_ECHO_ITEMS).map(async (id) => {
      try {
        const q = await withTimeout(RundotGameAPI.entitlements.getQuantity(id), 6000);
        if (q > 0 && !owned.has(id)) {
          owned.add(id);
          changed = true;
        }
      } catch {
        /* offline */
      }
    }),
  );
  if (changed) persist();
}

let buying = false;
export async function buyPremium(itemId: string): Promise<'ok' | 'cancelled' | 'error'> {
  if (buying) return 'cancelled';
  buying = true;
  try {
    const r = await RundotGameAPI.shop.purchase(itemId, idemKey());
    if (!r.success) return 'cancelled';
    owned.add(itemId);
    persist();
    try {
      RundotGameAPI.analytics.recordCustomEvent('premium_purchase', { item: itemId });
    } catch {
      /* ignore */
    }
    return 'ok';
  } catch (e) {
    if ((e as { code?: string })?.code === 'USER_CANCELLED') return 'cancelled';
    console.warn('[premium] purchase failed', e);
    return 'error';
  } finally {
    buying = false;
  }
}
