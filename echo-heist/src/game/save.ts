import RundotGameAPI from '@series-inc/rundot-game-sdk/api';
import { LEVELS, RANKS } from './levels';
import { levelHash } from './boardIds';
import { findLevel } from './campaigns';
import { sideJob } from './jobs';

export interface Progress {
  cash: number;
  stars: Record<string, number>;
  seen: string[]; // story chapters already shown (+ 'ask:*' prompt markers)
  /** Personal bests per level: fewest moves and fastest time (ms) for a clear. Kept across New Game. */
  best: Record<string, { moves: number; ms: number }>;
  /** Every move ever made, across all levels and runs. Never reset. */
  lifetimeMoves: number;
  /** All cash ever earned this game (spending never lowers it). Rank is based on this. */
  earned: number;
}

const KEY = 'echo-heist-progress-v1';
let cache: Progress = { cash: 0, stars: {}, seen: ['story-v2'], best: {}, lifetimeMoves: 0, earned: 0 };

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
}

export async function loadProgress(): Promise<Progress> {
  try {
    const raw = await withTimeout(RundotGameAPI.appStorage.getItem(KEY), 3000);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Progress>;
      cache = {
        cash: parsed.cash ?? 0,
        stars: parsed.stars ?? {},
        seen: parsed.seen ?? [],
        best: parsed.best ?? {},
        lifetimeMoves: parsed.lifetimeMoves ?? 0,
        // older saves have no total yet: start it from the cash on hand
        earned: Math.max(parsed.earned ?? 0, parsed.cash ?? 0),
      };
      // The story was rewritten (v2): let returning players read the new chapters.
      if (!cache.seen.includes('story-v2')) {
        cache.seen = cache.seen.filter((s) => s.startsWith('ask:') || s.startsWith('tour:'));
        cache.seen.push('story-v2');
        persist();
      }
    }
  } catch (e) {
    console.warn('[save] load failed, starting fresh', e);
  }
  return cache;
}

export function getProgress(): Progress {
  return cache;
}

/** Save Progress now (used by economy.ts for the shared cash wallet). */
export function saveProgress() {
  persist();
}

function persist() {
  RundotGameAPI.appStorage.setItem(KEY, JSON.stringify(cache)).catch((e) => console.warn('[save] write failed', e));
}

/**
 * Records a clear in any campaign. Returns cash earned this time: story jobs pay for newly earned
 * stars (the prequel pays nothing), side jobs pay their reward once, on the first clear.
 */
export function recordClear(levelId: string, stars: number): number {
  const def = findLevel(levelId)?.def;
  const prev = cache.stars[levelId] ?? 0;
  if (stars <= prev) return 0;
  const side = sideJob(levelId);
  const earned = side ? (prev > 0 ? 0 : side.reward) : Math.round(((def?.reward ?? 0) * (stars - prev)) / 3);
  cache.stars[levelId] = stars;
  cache.cash += earned;
  cache.earned += earned;
  persist();
  return earned;
}

/** New Game: wipes cash, stars and story. Personal bests, lifetime moves and "already asked" markers stay.
 *  Walkthrough tours (`tour:*`) are cleared, so a new game is shown around again. */
export function resetProgress() {
  // The prequel (honest-*) is its own chapter: its progress and story survive a New Game.
  const keepStars = Object.fromEntries(Object.entries(cache.stars).filter(([id]) => id.startsWith('honest-')));
  cache = { cash: 0, stars: keepStars, seen: cache.seen.filter((s) => s.startsWith('ask:') || s.startsWith('honest-') || s === 'story-v2'), best: cache.best, lifetimeMoves: cache.lifetimeMoves, earned: 0 };
  persist();
}

let movesDirty = 0;
/** Count a move toward the lifetime total (saved in small batches). */
export function addLifetimeMove() {
  cache.lifetimeMoves++;
  if (++movesDirty >= 10) flushLifetimeMoves();
}
export function flushLifetimeMoves() {
  if (!movesDirty) return;
  movesDirty = 0;
  persist();
}

/** Bests are kept per level layout, so a redesigned level starts with a clean slate. */
function bestKey(levelId: string) {
  const def = findLevel(levelId)?.def;
  return def ? `${levelId}@${levelHash(def)}` : levelId;
}

/** This level's personal best (current layout only). */
export function getBest(levelId: string): { moves: number; ms: number } | undefined {
  return cache.best[bestKey(levelId)];
}

/** Record a clear's moves/time. Returns which personal bests improved. */
export function recordBest(levelId: string, moves: number, ms: number) {
  const b = getBest(levelId);
  const better = { moves: !b || moves < b.moves, ms: !b || ms < b.ms };
  cache.best[bestKey(levelId)] = { moves: b ? Math.min(b.moves, moves) : moves, ms: b ? Math.min(b.ms, ms) : ms };
  persist();
  return better;
}

/** Sum of best moves over every current level, or null until all are cleared. */
export function totalBestMoves(): { moves: number; ms: number } | null {
  let moves = 0;
  let ms = 0;
  for (const l of LEVELS) {
    const b = getBest(l.id);
    if (!b) return null;
    moves += b.moves;
    ms += b.ms;
  }
  return { moves, ms };
}

export function hasSeen(id: string) {
  return cache.seen.includes(id);
}

export function unmarkSeen(id: string) {
  if (!hasSeen(id)) return;
  cache.seen = cache.seen.filter((s) => s !== id);
  persist();
}

export function markSeen(id: string) {
  if (hasSeen(id)) return;
  cache.seen.push(id);
  persist();
}

/** True once the player has done anything worth continuing. */
export function hasProgress() {
  return Object.keys(cache.stars).length > 0 || cache.seen.some((s) => !s.startsWith('ask:') && !s.startsWith('tour:') && s !== 'story-v2');
}

/** The first job not yet cleared (or null when everything is done). */
export function nextLevelIndex(): number | null {
  const i = LEVELS.findIndex((l) => !(cache.stars[l.id] > 0));
  return i < 0 ? null : i;
}

export function isUnlocked(index: number): boolean {
  if (index === 0) return true;
  // Already cleared stays open even if new jobs were added before it.
  return (cache.stars[LEVELS[index].id] ?? 0) > 0 || (cache.stars[LEVELS[index - 1].id] ?? 0) > 0;
}

/** Rank goes by everything earned this game, so spending never demotes you. */
export function currentRank() {
  let idx = 0;
  const total = Math.max(cache.earned, cache.cash);
  RANKS.forEach((r, i) => {
    if (total >= r.minCash) idx = i;
  });
  return { idx, rank: RANKS[idx], next: RANKS[idx + 1] ?? null };
}
