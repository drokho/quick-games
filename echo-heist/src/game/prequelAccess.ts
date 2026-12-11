import RundotGameAPI from '@series-inc/rundot-game-sdk/api';
import { testerOn } from './tester';
import { ON_F12 } from './platform';

/**
 * "The Honest Man" prequel: job 1 is free; the rest unlock with a one-time RUN Bits purchase
 * (shop item + non-consumable entitlement in rundot/shop.config.json). Ownership is server-side;
 * we cache it in appStorage so the menu knows instantly and works offline.
 */
export const PREQUEL_ITEM = 'prequel_honest_man';
export const PREQUEL_PRICE = 100;
const CACHE_KEY = 'echo-heist-prequel-owned';

let owned: boolean | null = null;

function timeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
}

/** Last known ownership (instant). */
export function prequelOwnedCached(): boolean {
  return owned === true || testerOn() || ON_F12;
}

/** Load the cached flag at boot. */
export async function loadPrequelOwned() {
  try {
    owned = (await timeout(RundotGameAPI.appStorage.getItem(CACHE_KEY), 3000)) === '1';
  } catch {
    owned = false;
  }
  void refreshPrequelOwned();
}

function remember(v: boolean) {
  owned = v;
  RundotGameAPI.appStorage.setItem(CACHE_KEY, v ? '1' : '0').catch(() => {});
}

/** Ask the server. Keeps the cached value if the server can't be reached. */
export async function refreshPrequelOwned(): Promise<boolean> {
  try {
    const q = await timeout(RundotGameAPI.entitlements.getQuantity(PREQUEL_ITEM), 6000);
    // Never downgrade a cached unlock on a flaky answer of 0 from a host without entitlements.
    if (q > 0) remember(true);
    else if (owned === null) remember(false);
  } catch {
    /* offline / unsupported host: keep cache */
  }
  return owned === true;
}

export type BuyResult = 'ok' | 'cancelled' | 'error';

let buying = false;
export async function buyPrequel(): Promise<BuyResult> {
  if (buying) return 'cancelled';
  buying = true;
  try {
    const key = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
    const r = await RundotGameAPI.shop.purchase(PREQUEL_ITEM, key);
    if (!r.success) return 'cancelled';
    remember(true);
    try {
      RundotGameAPI.analytics.recordCustomEvent('prequel_purchase', { price: PREQUEL_PRICE });
    } catch {
      /* ignore */
    }
    return 'ok';
  } catch (e) {
    const code = (e as { code?: string })?.code;
    if (code === 'USER_CANCELLED') return 'cancelled';
    console.warn('[prequel] purchase failed', e);
    return 'error';
  } finally {
    buying = false;
  }
}
