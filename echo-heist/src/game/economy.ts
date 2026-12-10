import RundotGameAPI from '@series-inc/rundot-game-sdk/api';
import type { GearId } from './gear';
import { getProgress, saveProgress } from './save';

/**
 * Everything the open city adds on top of story progress: gear, cosmetics, hideout upgrades,
 * evidence, bounties, Ruth's fee and the daily features. Stored separately from Progress.
 * Cash itself lives in Progress (save.ts) so story rewards and spending share one wallet.
 */
export interface Economy {
  gear: Partial<Record<GearId, number>>;
  cosmetics: string[]; // owned cosmetic ids (e.g. 'echo-gold')
  equipped: { echo: string; gaiter: string };
  upgrades: string[]; // hideout upgrade ids
  evidence: string[]; // evidence ids pinned to the Case Board
  tips: string[]; // tips bought from Gus (unlock evidence side jobs)
  ruthPaid: boolean;
  bounties: string[]; // completed bounty ids ("<jobId>:<bountyId>")
  /** Hints earned by watching ads (bought hints are entitlements). */
  freeHints: number;
  daily: {
    day: string; // UTC yyyy-mm-dd the daily state below belongs to
    contractDone: boolean;
    letterRead: boolean;
    camelCoatTaken: boolean;
    streak: number;
    lastActiveDay: string;
    graceUsed: boolean;
    letterIndex: number;
    theoSunday: string; // last Sunday (yyyy-mm-dd) whose Theo scene was seen
    theoIndex: number;
    theoFund: number; // cash set aside for Theo
    fence: { amount: number; readyDay: string } | null;
    /** UTC day the fence was last used (one hold per day). */
    fenceDay: string;
    /** UTC day the streak bonus was last paid. */
    streakPaidDay: string;
    /** Letters delivered so far (letter n uses LETTERS[n % 30]); letterIndex = letters read. */
    lettersDelivered: number;
    lastLetterDay: string;
    /** Total ever set aside for Theo (theoFund is what he hasn't mentioned yet). */
    theoGiven: number;
  };
}

const KEY = 'echo-heist-economy-v1';

function fresh(): Economy {
  return {
    gear: {},
    cosmetics: [],
    equipped: { echo: 'cyan', gaiter: 'black' },
    upgrades: [],
    evidence: [],
    tips: [],
    ruthPaid: false,
    bounties: [],
    freeHints: 0,
    daily: {
      day: '',
      contractDone: false,
      letterRead: false,
      camelCoatTaken: false,
      streak: 0,
      lastActiveDay: '',
      graceUsed: false,
      letterIndex: 0,
      theoSunday: '',
      theoIndex: 0,
      theoFund: 0,
      fence: null,
      fenceDay: '',
      streakPaidDay: '',
      lettersDelivered: 0,
      lastLetterDay: '',
      theoGiven: 0,
    },
  };
}

let eco: Economy = fresh();

export async function loadEconomy() {
  try {
    const raw = await Promise.race([
      RundotGameAPI.appStorage.getItem(KEY),
      new Promise<null>((_, rej) => setTimeout(() => rej(new Error('timeout')), 3000)),
    ]);
    if (raw) {
      const p = JSON.parse(raw) as Partial<Economy>;
      const f = fresh();
      eco = { ...f, ...p, equipped: { ...f.equipped, ...p.equipped }, daily: { ...f.daily, ...p.daily } };
    }
  } catch (e) {
    console.warn('[economy] load failed', e);
  }
}

export function economy(): Economy {
  return eco;
}

export function saveEconomy() {
  RundotGameAPI.appStorage.setItem(KEY, JSON.stringify(eco)).catch((e) => console.warn('[economy] write failed', e));
}

// ---------------------------------------------------------------- cash (shared wallet in Progress)
export function cash() {
  return getProgress().cash;
}
/** Add cash. `earned` is the part that counts toward rank (all of it, unless it's money coming back). */
export function addCash(n: number, earned = n) {
  const p = getProgress();
  p.cash += Math.round(n);
  p.earned = Math.max(p.earned + Math.max(0, Math.round(earned)), p.cash);
  saveProgress();
}
export function spendCash(n: number): boolean {
  if (getProgress().cash < n) return false;
  getProgress().cash -= n;
  saveProgress();
  return true;
}

// ---------------------------------------------------------------- gear
export function gearCount(id: GearId) {
  return eco.gear[id] ?? 0;
}
export function addGear(id: GearId, n = 1) {
  eco.gear[id] = gearCount(id) + n;
  saveEconomy();
}
/** Use one (returns false if none left). */
export function useGear(id: GearId): boolean {
  if (gearCount(id) <= 0) return false;
  eco.gear[id] = gearCount(id) - 1;
  saveEconomy();
  return true;
}

// ---------------------------------------------------------------- cosmetics
export const ECHO_COLORS: Record<string, { name: string; tint: number; price: number; premiumBits?: number }> = {
  cyan: { name: 'Cyan', tint: 0x6fe3ff, price: 0 },
  gold: { name: 'Gold', tint: 0xffcf5a, price: 400 },
  green: { name: 'Green', tint: 0x7dff9a, price: 300 },
  violet: { name: 'Violet', tint: 0xc08bff, price: 0, premiumBits: 60 },
  red: { name: 'Ember', tint: 0xff6b5a, price: 0, premiumBits: 60 },
};
export function echoTint(): number {
  return (ECHO_COLORS[eco.equipped.echo] ?? ECHO_COLORS.cyan).tint;
}

// ---------------------------------------------------------------- bounties / evidence
export function bountyDone(jobId: string, bountyId: string) {
  return eco.bounties.includes(`${jobId}:${bountyId}`);
}
export function markBounty(jobId: string, bountyId: string) {
  if (bountyDone(jobId, bountyId)) return false;
  eco.bounties.push(`${jobId}:${bountyId}`);
  saveEconomy();
  return true;
}
export function hasEvidence(id: string) {
  return eco.evidence.includes(id);
}
export function addEvidence(id: string) {
  if (hasEvidence(id)) return false;
  eco.evidence.push(id);
  saveEconomy();
  return true;
}

// ---------------------------------------------------------------- shop helpers (the hub)
export const MAX_GEAR_STOCK = 9;

export function buyGear(id: GearId, price: number): boolean {
  if (gearCount(id) >= MAX_GEAR_STOCK) return false;
  if (!spendCash(price)) return false;
  addGear(id, 1);
  return true;
}

export function hasTip(jobId: string) {
  return eco.tips.includes(jobId);
}
export function buyTip(jobId: string, price: number): boolean {
  if (hasTip(jobId) || !spendCash(price)) return false;
  eco.tips.push(jobId);
  saveEconomy();
  return true;
}

/** Cash cosmetics (premium ones are entitlements, see premium.ts). */
export function ownsCosmetic(id: string) {
  return id === 'echo-cyan' || eco.cosmetics.includes(id);
}
export function buyCosmetic(id: string, price: number): boolean {
  if (ownsCosmetic(id) || !spendCash(price)) return false;
  eco.cosmetics.push(id);
  saveEconomy();
  return true;
}
export function equipEcho(color: string) {
  eco.equipped.echo = color;
  saveEconomy();
}

export const UPGRADES: { id: 'lamp' | 'desk' | 'record' | 'bunk'; name: string; price: number; blurb: string }[] = [
  { id: 'lamp', name: 'A Lamp', price: 150, blurb: 'A tin shade for the bare bulb. Warm light, finally.' },
  { id: 'desk', name: 'A Desk', price: 300, blurb: 'Somewhere to lay the case out properly.' },
  { id: 'record', name: 'Record Player', price: 400, blurb: 'A suitcase player and a stack of old records. Gus says one of them came out of your old apartment.' },
  { id: 'bunk', name: "Theo's Bunk", price: 500, blurb: 'For the day he can come and stay. Top bunk is his.' },
];
export type UpgradeId = (typeof UPGRADES)[number]['id'];
export function hasUpgrade(id: UpgradeId) {
  return eco.upgrades.includes(id);
}
export function buyUpgrade(id: UpgradeId): boolean {
  const def = UPGRADES.find((x) => x.id === id);
  if (!def || hasUpgrade(id) || !spendCash(def.price)) return false;
  eco.upgrades.push(id);
  saveEconomy();
  return true;
}

export function payRuth(fee: number): boolean {
  if (eco.ruthPaid || !spendCash(fee)) return false;
  eco.ruthPaid = true;
  saveEconomy();
  return true;
}

// ---------------------------------------------------------------- free hints (ads); see hints.ts
export function freeHints() {
  return eco.freeHints ?? 0;
}
export function addFreeHints(n: number) {
  eco.freeHints = freeHints() + n;
  saveEconomy();
}
export function takeFreeHint(): boolean {
  if (freeHints() <= 0) return false;
  eco.freeHints = freeHints() - 1;
  saveEconomy();
  return true;
}

/** New Game: wipe the run (gear, upgrades, evidence, tips, fee, bounties, fence) but keep cosmetics,
 *  free hints and the real-time daily features (streak, letters, Theo). */
export function resetEconomy() {
  const keep = eco;
  eco = fresh();
  eco.cosmetics = keep.cosmetics;
  eco.equipped = keep.equipped;
  eco.freeHints = keep.freeHints;
  eco.daily = { ...keep.daily, fence: null };
  saveEconomy();
}
