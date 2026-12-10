/**
 * Daily features (contract, letters, camel coat, fence, streak, Theo Sundays).
 * CONTRACT for gameplay code (GameScene): activeContract(), completeContract(), camelCoatAvailable(),
 * takeCamelCoat(). The hub owns the implementation.
 *
 * Days are UTC days from server time (RundotGameAPI.requestTimeAsync), falling back to the device clock.
 */
import RundotGameAPI from '@series-inc/rundot-game-sdk/api';
import type { Bounty, DailyContract } from './jobs';
import { LEVELS } from './levels';
import { addCash, cash, economy, saveEconomy, spendCash } from './economy';
import { getProgress, hasSeen } from './save';
import { LETTERS, THEO_SUNDAYS, theoThanks } from './letters';
import { submitDaily } from './boards';
import { notifyFenceReady, notifyLetterTomorrow } from './notify';
import { withTimeout } from './sdk';

export const CONTRACT_REWARD = 150;
export const LETTER_CASH = 25;
export const CAMEL_COAT_CASH = 60;
export const FENCE_MAX = 200;
export const FENCE_BONUS = 0.5;
export const STREAK_STEP = 10;
export const STREAK_MAX = 70;

// ---------------------------------------------------------------- clock
let offset = 0; // serverTime - Date.now()
let devShift = 0; // dev hook only

/** Sync with the host's clock (best-effort, ~2.5 s max). */
export async function syncTime() {
  try {
    const t = await withTimeout(RundotGameAPI.requestTimeAsync(), 2500);
    if (t && typeof t.serverTime === 'number' && t.serverTime > 1e12) offset = t.serverTime - Date.now();
  } catch {
    /* device clock it is */
  }
}

/** Dev/testing: shift the clock by whole days. */
export function devShiftDays(n: number) {
  devShift += n * 86400000;
}

export const now = () => Date.now() + offset + devShift;
const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const today = () => dayOf(now());
const dayMs = (day: string) => Date.parse(`${day}T00:00:00Z`);
const daysBetween = (a: string, b: string) => Math.round((dayMs(b) - dayMs(a)) / 86400000);
export const isSunday = () => new Date(now()).getUTCDay() === 0;
/** ms until the next UTC midnight. */
export const msToNextDay = () => dayMs(today()) + 86400000 - now();
export function fmtCountdown(ms: number) {
  const m = Math.max(0, Math.floor(ms / 60000));
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
}

function hash(s: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

/** Roll the per-day flags over when the UTC day changes. */
function rollDay() {
  const d = economy().daily;
  const t = today();
  if (d.day === t) return;
  d.day = t;
  d.contractDone = false;
  d.camelCoatTaken = false;
  saveEconomy();
}

// ---------------------------------------------------------------- streak
/**
 * Call once per hub visit. Consecutive days add +$10/day (max +$70); one missed day is forgiven
 * (once per streak). Returns the bonus paid now (0 if already paid today).
 */
export function checkIn(): { bonus: number; streak: number } {
  rollDay();
  const d = economy().daily;
  const t = today();
  if (d.streakPaidDay === t) return { bonus: 0, streak: d.streak };
  const gap = d.lastActiveDay ? daysBetween(d.lastActiveDay, t) : 99;
  if (gap === 1) d.streak += 1;
  else if (gap === 2 && !d.graceUsed) {
    d.streak += 1;
    d.graceUsed = true;
  } else if (gap !== 0 || d.streak < 1) {
    d.streak = 1;
    d.graceUsed = false;
  }
  d.lastActiveDay = t;
  d.streakPaidDay = t;
  const bonus = Math.min(STREAK_MAX, STREAK_STEP * d.streak);
  saveEconomy();
  addCash(bonus);
  return { bonus, streak: d.streak };
}

export function streakDays() {
  return economy().daily.streak;
}

// ---------------------------------------------------------------- daily contract
const clearedLevel = (id: string) => (getProgress().stars[id] ?? 0) > 0;

/** Levels in today's order: the same for everyone. [0] is the "global" contract job. */
function todaysOrder(day: string) {
  return [...LEVELS].sort((a, b) => hash(`${day}:${a.id}`) - hash(`${day}:${b.id}`));
}

const fmtSec = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

function contractBounty(day: string, levelId: string): Bounty {
  const def = LEVELS.find((l) => l.id === levelId)!;
  // Generous on purpose: a calm clear plus thinking time per echo the job needs.
  const secs = 45 + 35 * def.parEchoes;
  const opts: Bounty[] = [
    { id: 'daily-ghost', kind: 'ghost', reward: CONTRACT_REWARD, label: 'Never seen by a guard' },
    { id: 'daily-time', kind: 'time', param: secs, reward: CONTRACT_REWARD, label: `Under ${fmtSec(secs)}` },
  ];
  if (def.parEchoes === 0) opts.push({ id: 'daily-solo', kind: 'solo', reward: CONTRACT_REWARD, label: 'No echoes' });
  return opts[hash(`${day}:mod`) % opts.length];
}

/** Today's contract for this player (a job they've cleared), whether or not it's done. */
export function todaysContract(): DailyContract | null {
  const day = today();
  const pick = todaysOrder(day).find((l) => clearedLevel(l.id));
  if (!pick) return null;
  return { day, levelId: pick.id, bounty: contractBounty(day, pick.id) };
}

/** True if this contract is today's job for everyone (only those scores go on the daily board). */
export function contractIsGlobal(c: DailyContract) {
  return todaysOrder(c.day)[0].id === c.levelId;
}
export function globalContractLevel() {
  return todaysOrder(today())[0];
}

export function contractDone() {
  rollDay();
  return economy().daily.contractDone;
}

/** Today's contract (same for everyone, by UTC day), or null if already done / unavailable. */
export function activeContract(): DailyContract | null {
  if (contractDone()) return null;
  return todaysContract();
}

/** Call when the player wins `levelId` and the contract's bounty condition held. Returns cash earned.
 *  `ms` (clear time) is optional; it rides along as the board entry's duration. */
export function completeContract(levelId: string, moves: number, ms = 0): number {
  const c = activeContract();
  if (!c || c.levelId !== levelId) return 0;
  economy().daily.contractDone = true;
  saveEconomy();
  addCash(CONTRACT_REWARD);
  if (contractIsGlobal(c)) void submitDaily(moves, ms, levelId, c.day);
  return CONTRACT_REWARD;
}

// ---------------------------------------------------------------- the man in the camel coat
/** True if the man in the camel coat should appear in the next story job played today. */
export function camelCoatAvailable(): boolean {
  rollDay();
  return hasSeen('prologue') && !economy().daily.camelCoatTaken;
}

/** Lifted his wallet. Returns cash earned. */
export function takeCamelCoat(): number {
  if (!camelCoatAvailable()) return 0;
  economy().daily.camelCoatTaken = true;
  saveEconomy();
  addCash(CAMEL_COAT_CASH);
  return CAMEL_COAT_CASH;
}

// ---------------------------------------------------------------- after the finale
/** Founders' Night is won: Mom and Theo are home, so no more letters or Sundays at the fence.
 *  (Same test as hub.ts finaleCleared(); kept here so daily.ts doesn't import the hub.) */
export function familyHome() {
  return hasSeen('epilogue') || (getProgress().stars['finale'] ?? 0) > 0;
}

// ---------------------------------------------------------------- letters from Mom
/** Letters start once the first job is done. A new one arrives each UTC day once the last was read. */
function deliverLetters() {
  const d = economy().daily;
  if (!clearedLevel(LEVELS[0].id) || familyHome()) return;
  const t = today();
  if (d.letterIndex >= d.lettersDelivered && d.lastLetterDay !== t) {
    d.lettersDelivered += 1;
    d.lastLetterDay = t;
    saveEconomy();
  }
}

export interface LetterInfo {
  n: number; // 0-based delivery number
  text: string;
  unread: boolean;
}

/** Every letter received so far, newest first. */
export function letters(): LetterInfo[] {
  deliverLetters();
  const d = economy().daily;
  const out: LetterInfo[] = [];
  for (let n = d.lettersDelivered - 1; n >= 0; n--) out.push({ n, text: LETTERS[n % LETTERS.length], unread: n >= d.letterIndex });
  return out;
}

export function unreadLetters() {
  deliverLetters();
  const d = economy().daily;
  return Math.max(0, d.lettersDelivered - d.letterIndex);
}

/** Read letter n. Returns the cash that was folded inside (first read only). */
export function readLetter(n: number): number {
  const d = economy().daily;
  if (n < d.letterIndex || n >= d.lettersDelivered) return 0;
  d.letterIndex = n + 1;
  d.letterRead = true;
  saveEconomy();
  addCash(LETTER_CASH);
  notifyLetterTomorrow();
  return LETTER_CASH;
}

// ---------------------------------------------------------------- Theo Sundays
/** True if it's Sunday (UTC) and today's scene at the fence hasn't been seen yet. */
export function theoSundayDue(): boolean {
  return hasSeen('prologue') && !familyHome() && isSunday() && economy().daily.theoSunday !== today();
}

/** Today's scene lines (plus his thanks if money was set aside last week). */
export function theoScene(): string[] {
  const d = economy().daily;
  const lines = [...THEO_SUNDAYS[d.theoIndex % THEO_SUNDAYS.length]];
  if (d.theoFund > 0) lines.push(theoThanks(d.theoFund));
  return lines;
}

/** Mark today's Theo scene as seen. */
export function finishTheoSunday() {
  const d = economy().daily;
  if (d.theoSunday === today()) return;
  d.theoSunday = today();
  d.theoIndex += 1;
  d.theoFund = 0;
  saveEconomy();
}

/** Scenes already seen, oldest first (for re-reading). */
export function pastTheoScenes(): string[][] {
  const n = Math.min(economy().daily.theoIndex, THEO_SUNDAYS.length);
  return THEO_SUNDAYS.slice(0, n);
}

export function theoFund() {
  return economy().daily.theoFund;
}

/** Put money aside for Theo (up to $100 a week; he mentions it next Sunday). */
export const THEO_MAX_WEEK = 100;
export function setAsideForTheo(amount: number): boolean {
  const d = economy().daily;
  if (amount <= 0 || d.theoFund + amount > THEO_MAX_WEEK || !spendCash(amount)) return false;
  d.theoFund += amount;
  d.theoGiven += amount;
  saveEconomy();
  return true;
}

/** Days until next Sunday (0 = today). */
export function daysToSunday() {
  return (7 - new Date(now()).getUTCDay()) % 7;
}

// ---------------------------------------------------------------- Gus's fence
export interface FenceState {
  holding: { amount: number; readyDay: string; ready: boolean; payout: number } | null;
  canHold: boolean; // a hold is allowed right now
  maxHold: number;
}

export function fenceState(): FenceState {
  const d = economy().daily;
  const t = today();
  const f = d.fence;
  const holding = f ? { amount: f.amount, readyDay: f.readyDay, ready: t >= f.readyDay, payout: Math.round(f.amount * (1 + FENCE_BONUS)) } : null;
  return { holding, canHold: !f && d.fenceDay !== t && cash() > 0, maxHold: Math.min(FENCE_MAX, cash()) };
}

/** Hand Gus up to $200 to hold overnight (+50% from the next UTC day). One hold at a time, one per day. */
export function fenceHold(amount: number): boolean {
  const s = fenceState();
  amount = Math.round(amount);
  if (!s.canHold || amount <= 0 || amount > FENCE_MAX || !spendCash(amount)) return false;
  const d = economy().daily;
  const readyMs = dayMs(today()) + 86400000;
  d.fence = { amount, readyDay: dayOf(readyMs) };
  d.fenceDay = today();
  saveEconomy();
  notifyFenceReady(readyMs - offset - devShift);
  return true;
}

/** Collect a ready hold. Returns the payout (0 if nothing ready). */
export function fenceCollect(): number {
  const s = fenceState();
  if (!s.holding?.ready) return 0;
  economy().daily.fence = null;
  saveEconomy();
  addCash(s.holding.payout, s.holding.payout - s.holding.amount); // only Gus's half counts as earned
  return s.holding.payout;
}
