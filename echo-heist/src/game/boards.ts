import RundotGameAPI from '@series-inc/rundot-game-sdk/api';
import { DAILY_MODE, MOVES_MODE, timeMode } from './boardIds';
import { totalBestMoves } from './save';

/**
 * Leaderboards (all "lower is better"):
 *  - MOVES_MODE: fewest total moves to beat every job (resets whenever jobs are added)
 *  - time-<level>: fastest clear of each job
 * Every call is best-effort: offline / unsupported hosts just show nothing.
 */

export interface Rec {
  username: string;
  score: number;
  mine: boolean;
}

const PERIOD = 'alltime';

/** Leaderboard calls can stall on some hosts; never let the UI wait forever. */
function timeout<T>(p: Promise<T>, ms = 6000): Promise<T> {
  return Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
}
const recordCache = new Map<string, Rec | null>();

export function myProfile(): { id: string; username: string } | null {
  try {
    const p = RundotGameAPI.getProfile();
    return { id: p.id, username: p.username };
  } catch {
    return null;
  }
}

const shortName = (s: string) => (s.length > 14 ? s.slice(0, 13) + '…' : s);

/** The current #1 for a level's fastest time (cached; pass fresh=true to re-fetch).
 *  null = nobody has set one yet, undefined = couldn't reach the leaderboard. */
export async function levelRecord(levelId: string, fresh = false): Promise<Rec | null | undefined> {
  const mode = timeMode(levelId);
  if (!fresh && recordCache.has(mode)) return recordCache.get(mode)!;
  try {
    const r = await timeout(RundotGameAPI.leaderboard.getPagedScores({ mode, period: PERIOD, limit: 1 }));
    const e = r.entries?.[0];
    const me = myProfile();
    const rec = e && typeof e.score === 'number' ? { username: shortName(e.username || 'someone'), score: e.score, mine: !!me && e.profileId === me.id } : null;
    recordCache.set(mode, rec);
    return rec;
  } catch {
    return undefined;
  }
}

let lastSubmit = 0;
async function submit(mode: string, score: number, durationSec: number, metadata?: Record<string, unknown>, period = PERIOD) {
  // The server wants a gap between submissions; space ours out.
  const wait = Math.max(0, lastSubmit + 1500 - Date.now());
  lastSubmit = Date.now() + wait;
  if (wait) await new Promise((r) => setTimeout(r, wait));
  try {
    const r = await timeout(RundotGameAPI.leaderboard.submitScore({ mode, period, score, duration: Math.max(0, Math.round(durationSec)), metadata }), 10000);
    return r.accepted ? (r.rank ?? null) : null;
  } catch {
    return null;
  }
}

/** Submit a level time (ms). Returns the new rank if it was a personal best on the server. */
export async function submitLevelTime(levelId: string, ms: number, moves: number) {
  const rank = await submit(timeMode(levelId), Math.max(1, Math.round(ms)), ms / 1000, { moves });
  recordCache.delete(timeMode(levelId));
  return rank;
}

/** When every job is cleared, submit the sum of best moves. */
export async function submitTotalMoves() {
  const t = totalBestMoves();
  if (!t) return null;
  return submit(MOVES_MODE, t.moves, t.ms / 1000);
}

export interface BoardRow {
  rank: number;
  username: string;
  score: number;
  mine: boolean;
}

export type Board = { rows: BoardRow[]; myRank: number | null; myScore: number | null; total: number };

export function movesBoard(limit = 10): Promise<Board | null> {
  return board(MOVES_MODE, PERIOD, limit);
}

/** Today's Daily Contract board (fewest moves). */
export function dailyBoard(limit = 10): Promise<Board | null> {
  return board(DAILY_MODE, 'daily', limit);
}

/** Submit a Daily Contract clear (moves; lower is better). */
export function submitDaily(moves: number, ms: number, levelId: string, day: string) {
  return submit(DAILY_MODE, Math.max(1, Math.round(moves)), ms / 1000, { levelId, day }, 'daily');
}

async function board(mode: string, period: string, limit: number): Promise<Board | null> {
  try {
    const r = await timeout(RundotGameAPI.leaderboard.getPagedScores({ mode, period, limit }));
    const me = myProfile();
    const rows = (r.entries ?? []).map((e, i) => ({
      rank: e.rank ?? i + 1,
      username: shortName(e.username || 'someone'),
      score: e.score,
      mine: !!me && e.profileId === me.id,
    }));
    let myScore: number | null = rows.find((x) => x.mine)?.score ?? null;
    let myRank = r.playerRank ?? null;
    if (myRank !== null && myScore === null) {
      try {
        const mr = await timeout(RundotGameAPI.leaderboard.getMyRank({ mode, period }));
        myScore = mr.score ?? null;
        myRank = mr.rank ?? myRank;
      } catch {
        /* ignore */
      }
    }
    return { rows, myRank, myScore, total: r.totalEntries ?? rows.length };
  } catch {
    return null;
  }
}

/** 83456 ms -> "1:23.4" */
export function fmtTime(ms: number) {
  const t = Math.max(0, Math.floor(ms / 100));
  const m = Math.floor(t / 600);
  const s = Math.floor((t % 600) / 10);
  return `${m}:${String(s).padStart(2, '0')}.${t % 10}`;
}
