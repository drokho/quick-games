import RundotGameAPI from '@series-inc/rundot-game-sdk/api';
import { addFreeHints, freeHints, takeFreeHint } from './economy';
import { idemKey, withTimeout } from './sdk';
import { ON_F12 } from './platform';

/**
 * "A spare note": hints for story jobs.
 * - Bought: shop item `hints_5` (consumable, 50 RUN Bits) grants entitlement `hint` x5.
 * - Free: one per rewarded ad, stored in the economy save.
 * useHint() spends a free one first, then a bought one.
 */
export const HINT_ITEM = 'hints_5';
export const HINT_ENTITLEMENT = 'hint';
export const HINT_PACK = 5;
export const HINT_PRICE = 50;

let lastBought = 0; // last known entitlement quantity (instant UI)

async function boughtHints(): Promise<number> {
  try {
    lastBought = Math.max(0, await withTimeout(RundotGameAPI.entitlements.getQuantity(HINT_ENTITLEMENT), 6000));
  } catch {
    /* offline: keep the last known value */
  }
  return lastBought;
}

/** Free + bought hints. */
export async function hintCount(): Promise<number> {
  if (ON_F12) return 1;
  return freeHints() + (await boughtHints());
}

/** Instant (possibly stale) count for UI that can't wait. */
export function hintCountCached() {
  if (ON_F12) return 1;
  return freeHints() + lastBought;
}

/** Spend one hint. False if there are none (or the server refused). */
export async function useHint(): Promise<boolean> {
  if (ON_F12) return true;
  if (takeFreeHint()) return true;
  if ((await boughtHints()) <= 0) return false;
  const ref = idemKey();
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await withTimeout(RundotGameAPI.entitlements.consumeEntitlement(HINT_ENTITLEMENT, 1, undefined, 'hint', ref), 8000);
      lastBought = Math.max(0, lastBought - 1);
      return true;
    } catch (e) {
      const msg = String((e as Error)?.message ?? e);
      if (/insufficient|not consumable|positive integer/i.test(msg)) return false;
      // network trouble: retry once with the same reference id (no double spend)
    }
  }
  return false;
}

let buying = false;
/** Buy a pack of 5 with RUN Bits. True if the purchase went through. */
export async function buyHints(): Promise<boolean> {
  if (buying) return false;
  buying = true;
  try {
    const r = await RundotGameAPI.shop.purchase(HINT_ITEM, idemKey());
    if (!r.success) return false;
    lastBought += HINT_PACK;
    void boughtHints();
    try {
      RundotGameAPI.analytics.recordCustomEvent('hints_purchase', { price: HINT_PRICE });
    } catch {
      /* ignore */
    }
    return true;
  } catch (e) {
    if ((e as { code?: string })?.code !== 'USER_CANCELLED') console.warn('[hints] purchase failed', e);
    return false;
  } finally {
    buying = false;
  }
}

/** Watch a rewarded video for one free hint. */
export async function earnHintByAd(): Promise<boolean> {
  try {
    const ready = await withTimeout(RundotGameAPI.ads.isRewardedAdReadyAsync(), 5000);
    if (!ready) return false;
    const earned = await RundotGameAPI.ads.showRewardedAdAsync();
    if (!earned) return false;
    addFreeHints(1);
    return true;
  } catch {
    return false;
  }
}
