// Known echo runs for every level (recorded in this order). Moves: U/D/L/R step, W wait.
// scripts/verify-levels.ts checks them (they can be recorded, a live run wins with them, and for
// story jobs that fewer echoes can't win). The game uses them for hints ("a spare note").
// Pure data: no imports, so node scripts and the game bundle share it.

/** The main story. */
export const SOLUTIONS: Record<string, string[]> = {
  'market-1': ['RRRR'],
  'market-2': ['RR'],
  'market-crowd': ['DDRRWR'],
  'market-3': ['WRRR'],
  'docks-1': ['WWRRRWL'],
  'docks-light': ['RRRRRRDDLD'],
  'docks-crane': ['RRRRRRDDD'],
  'docks-2': ['LLL', 'RRR'],
  'manor-1': ['RRRUU', 'LUULL'],
  'manor-ball': ['RRUUL', 'DDRRRRRR'],
  'manor-study': ['LLLLLL', 'WWWWWDDDLLLLLL'],
  'manor-2': ['RRRRRUUR', 'UURRWWWRUURRUR'],
  'vault-lobby': ['RRRRRRRRWWWWL', 'RRRRRWWWDDR'],
  'vault-tunnel': ['LLLLLL', 'WWWWWDDDLLLLLDL'],
  'vault-1': ['LLLL', 'RRRR', 'WWWWDDLLLL'],
};

/** "The Honest Man" prequel. */
export const PREQUEL_SOLUTIONS: Record<string, string[]> = {
  'honest-claim': ['WDDD'],
  'honest-deed': ['UUURRRDWWWWWU'],
  'honest-casing': ['RRR', 'DDRRRRD'],
  'honest-vault-1': ['RRRRR', 'WWWWWWDDRRR', 'WDDRRRRWWDWWURRRRD'],
  'honest-vault-2': ['LL', 'WLDDLLLLL', 'WWWWWWLDDRRRDWWWWWWU', 'WWWWWWLDDLD'],
  'honest-envelopes': ['WRRRRLLWRRRR'],
  'honest-milk': ['DLLLLLLULL', 'WWWWWLLLLUUUULLLL'],
};

/** Side jobs: no-gear solutions (a `&` counts as cracked when bumped). */
export const SIDE_SOLUTIONS: Record<string, string[]> = {
  'side-errand': ['DDDRRLLUU'],
  'side-cleaners': ['WRRR'],
  'side-cargo': ['RRRRRRRRDDLLWWWWRR'],
  'side-harbor': ['WWWWWRR'],
  'side-garden': ['WWWWWWWWWWWWWWDDRD'],
  'side-wallsafe': ['URUDLU'],
  'side-deposits': ['LLLLWWWWWWWWWWWWWWWRRRRRRRR'],
  'side-alarmlogs': ['LLLLLL', 'WWWWWDDDLLLLLL'],
};

/** Founders' Night: no-gear solutions (a `&` counts as cracked when bumped). */
export const FINALE_SOLUTIONS: Record<string, string[]> = {
  'finale-1': ['LLLL', 'WWWWWWDDDLLLDL'],
  'finale-2': ['WWRRRRR', 'WWDDDDRR'],
  'finale-3': ['LLLL', 'RRRR', 'WWWWWWWWDDLLLL'],
  'finale-4': ['LLLL', 'WWWWDDLLLLDDDRR', 'WWWWWWDDRRDWDD'],
  'finale-5': ['LLLL', 'RRRR', 'WWWWDDLLLL', 'WWWWDDDDLLL'],
};

/** Jobs with no echoes to show: the first live moves of a winning run (the hint shows ~8). None right now: every story job needs an echo. */
export const LIVE_HINTS: Record<string, string> = {
};

export const ALL_SOLUTIONS: Record<string, string[]> = { ...SOLUTIONS, ...PREQUEL_SOLUTIONS, ...SIDE_SOLUTIONS, ...FINALE_SOLUTIONS };

/**
 * Proof that gear earns the side-job bounties it's meant for, and that it beats par in the finale:
 * full runs (echoes + live, gear moves included, see GearMove in sim.ts; an echo string may hold
 * gear moves too) that verify-levels replays. `ghost`: no guard ever sees anyone.
 */
export const GEAR_SOLUTIONS: { id: string; note: string; echoes: string[]; live: string[]; ghost?: boolean }[] = [
  { id: 'side-errand', note: 'solo with a noisemaker', echoes: [], live: ['D', 'R', 'R', 'D', 'L', 'R', 'R', 'U', 'N@4,1', 'D', 'R', 'U', 'R', 'D', 'D', 'D'] },
  { id: 'side-cleaners', note: 'never seen (no gear)', echoes: ['WRRR'], live: [...'DRRDDRRRDRDDLLLLLL'], ghost: true },
  { id: 'side-cargo', note: 'solo with a smoke bomb', echoes: [], live: ['R', 'R', 'R', 'R', 'R', 'R', 'R', 'R', 'D', 'D', 'L', 'S@5,3', 'L', 'L', 'L', 'D', 'D', 'L', 'L', 'L', 'L'] },
  { id: 'side-harbor', note: 'solo and never seen with a lockpick', echoes: [], live: ['D', 'D', 'R', 'R', 'R', 'PD', 'D', 'D', 'D', 'L', 'L', 'L', 'R', 'R', 'R', 'R', 'R'], ghost: true },
  { id: 'side-garden', note: 'solo with a noisemaker', echoes: [], live: ['R', 'R', 'R', 'D', 'R', 'R', 'U', 'D', 'R', 'D', 'N@7,1', 'L', 'L', 'L', 'L', 'L', 'L', 'D', 'D'] },
  { id: 'side-wallsafe', note: 'never seen: smoke + lockpick', echoes: [], live: ['U', 'R', 'R', 'S@3,3', 'U', 'PU', 'U', 'U', 'U', 'L', 'L', 'R', 'R', 'R', 'R', 'R'], ghost: true },
  { id: 'side-deposits', note: 'solo with two lockpicks', echoes: [], live: ['PD', 'D', 'D', 'L', 'L', 'L', 'L', 'D', 'R', 'R', 'R', 'U', 'R', 'R', 'R', 'R', 'R', 'D', 'L', 'L', 'L', 'L', 'PD', 'D', 'D', 'L', 'L', 'L', 'L'] },
  { id: 'side-alarmlogs', note: 'never seen, 23 moves: two lockpicks', echoes: [], live: ['W', 'W', 'W', 'W', 'D', 'PD', 'D', 'D', 'L', 'D', 'PD', 'D', 'D', 'L', 'L', 'L', 'L', 'L', 'R', 'R', 'R', 'R', 'R'], ghost: true },
  { id: 'finale-1', note: 'one echo fewer: a lockpick on the staff stairs', echoes: ['LLLL'], live: ['W', 'W', 'D', 'D', 'D', 'D', 'R', 'R', 'R', 'U', 'R', 'U', 'U', 'PU', 'U', 'U'] },
  { id: 'finale-1', note: 'solo with two lockpicks', echoes: [], live: ['D', 'PD', 'D', 'D', 'D', 'R', 'R', 'R', 'U', 'R', 'U', 'U', 'PU', 'U', 'U'] },
  { id: 'finale-2', note: 'one echo fewer: a noisemaker draws the night guard off his desk', echoes: ['WWRRRRR'], live: ['W', 'W', 'D', 'D', 'D', 'D', 'N@1,2', 'R', 'R', 'R', 'R', 'R', 'R', 'R', 'R', 'U', 'D'] },
  { id: 'finale-2', note: 'one echo fewer: a lockpick on the office door', echoes: ['WWDDDDRR'], live: ['R', 'R', 'R', 'R', 'R', 'R', 'PD', 'D', 'D', 'D', 'D', 'R', 'R', 'U', 'D'] },
  { id: 'finale-2', note: 'solo: noisemaker + lockpick', echoes: [], live: ['R', 'R', 'R', 'R', 'R', 'N@9,1', 'W', 'W', 'W', 'W', 'W', 'R', 'PD', 'D', 'D', 'D', 'D', 'R', 'R', 'U', 'D'] },
  { id: 'finale-3', note: 'one echo fewer: a lockpick on the lift door', echoes: ['LLLL', 'RRRR'], live: ['W', 'W', 'W', 'D', 'D', 'D', 'D', 'D', 'U', 'U', 'R', 'R', 'R', 'PD', 'D', 'D', 'D'] },
  { id: 'finale-3', note: 'two echoes fewer: two lockpicks', echoes: ['LLLL'], live: ['W', 'W', 'W', 'D', 'D', 'PD', 'D', 'D', 'D', 'U', 'U', 'R', 'R', 'R', 'PD', 'D', 'D', 'D'] },
  { id: 'finale-4', note: 'one echo fewer: a lockpick on the hall door', echoes: ['LLLL', 'WWWWDDLLLLDDDRR'], live: ['W', 'W', 'W', 'W', 'W', 'W', 'W', 'W', 'W', 'D', 'D', 'R', 'R', 'PD', 'D', 'D', 'D', 'R', 'R', 'U', 'D'] },
  { id: 'finale-4', note: 'only the bait: two lockpicks (the bait picks the stair door)', echoes: ['PDDDLLLLDDDRR'], live: ['W', 'W', 'W', 'W', 'W', 'W', 'D', 'D', 'R', 'R', 'PD', 'D', 'D', 'D', 'R', 'R', 'U', 'D'] },
  { id: 'finale-5', note: 'two echoes fewer: two lockpicks', echoes: ['LLLL', 'RRRR'], live: ['W', 'W', 'W', 'D', 'D', 'D', 'D', 'PD', 'D', 'D', 'PD', 'D', 'D', 'D', 'U', 'U', 'U', 'U', 'U', 'U', 'U', 'U', 'R'] },
  { id: 'finale-5', note: 'one echo and three lockpicks', echoes: ['LLLL'], live: ['W', 'W', 'W', 'D', 'D', 'PD', 'D', 'D', 'PD', 'D', 'D', 'PD', 'D', 'D', 'D', 'U', 'U', 'U', 'U', 'U', 'U', 'U', 'U', 'R'] },
];
