import type { LevelDef } from './sim';
import type { MinigameKind } from './minigames';

/**
 * Founders' Night: the finale campaign, five stages played back to back ('finale-1'..'finale-5').
 * "This is where I lost. I don't know what comes next. Bring everything."
 *
 * Finale stages play like side jobs: gear is allowed (loadout on the intro card), `&` tiles start
 * a minigame (FINALE_MINIGAMES below: kind + difficulty per stage id), no leaderboards, no hints.
 * Every stage can be beaten without gear: the known solutions are in FINALE_SOLUTIONS
 * (solutions.ts) and `npm run verify-levels` proves par is the fewest echoes that can win. Gear
 * runs that beat par (a lockpick standing in for an echo, a noisemaker for a bait) are in
 * GEAR_SOLUTIONS. Winning the last stage marks stars['finale'].
 */
export const FINALE_LEVELS: LevelDef[] = [
  {
    // In with the caterers. One echo holds the dock door, the other walks onto the plate the
    // kitchen guard is staring at: he goes for it, and the staff stairs stand open while he does.
    id: 'finale-1',
    act: 3,
    heading: "FOUNDERS' NIGHT · 1 OF 5",
    title: 'The Service Door',
    blurb:
      "In with the caterers. The dock door's plate is at the far end of the loading bay, and the kitchen guard never takes his eyes off the plate for the staff stairs. Take a waiter's jacket from the locker on your way. The guests' coats are not yours.",
    map: [
      '###########',
      '#a.%.S.%#E#',
      '#.......#B#',
      '#####A###.#',
      '##......&.#',
      '#b..G.....#',
      '###########',
    ],
    guards: [{ facing: 'L', route: 'W', range: 3 }],
    maxEchoes: 3,
    loopTurns: 19,
    parEchoes: 2,
    reward: 0,
  },
  {
    // The closet trap: the office guard sees an echo on the closet plate through the open door,
    // chases it in, and the door shuts behind him. He can't find his way back to his desk.
    id: 'finale-2',
    act: 3,
    heading: "FOUNDERS' NIGHT · 2 OF 5",
    title: 'The Security Office',
    blurb:
      "The alarm panel is behind the night guard's desk, and he won't leave it. Not unless somebody shows up in the supply closet. Let him go in after them, and let the door shut behind him. Then kill the alarm.",
    map: [
      '###########',
      '#S....b...#',
      '#.#####B###',
      '#.#####.###',
      '#.#####.#&#',
      '#..aA...G.#',
      '#########E#',
      '###########',
    ],
    guards: [{ facing: 'L', route: 'W', range: 5 }],
    maxEchoes: 3,
    loopTurns: 23,
    parEchoes: 2,
    reward: 0,
  },
  {
    // Two plates on the stairs, a third in the hall under a guard's nose: he eats whoever stands
    // on it, so the way to the lift is only open for a moment. Crack the desk safe first.
    id: 'finale-3',
    act: 3,
    heading: "FOUNDERS' NIGHT · 3 OF 5",
    title: "Holden's Office",
    blurb:
      "The executive floor. The key to the vault lift is in the safe behind Holden's desk. The lift door's plate is at the end of the hall, and a guard in the alcove below it watches it. He'll go for whoever stands there. Be at the lift when he does.",
    map: [
      '###########',
      '#a...S...b#',
      '#####A#####',
      '#c........#',
      '#.###B##C##',
      '#.##...#.##',
      '#G###&##E##',
      '###########',
    ],
    guards: [{ facing: 'U', route: 'W', range: 3 }],
    maxEchoes: 3,
    loopTurns: 19,
    parEchoes: 3,
    reward: 0,
  },
  {
    // Everything so far at once: hold the stair door, hold the hall door, and lock the vault
    // guard in the cage behind him. Two turns to spare.
    id: 'finale-4',
    act: 3,
    heading: "FOUNDERS' NIGHT · 4 OF 5",
    title: 'The Vault Stairs',
    blurb:
      "The last guard before the boxes stands between you and the vault gate. Hold the stair door, hold the hall door, and give him somebody to chase into the cage. Then pick the gate. Somewhere upstairs, the speeches are ending.",
    map: [
      '###########',
      '#c...S#####',
      '#####C#####',
      '#.....b.###',
      '#.#####B###',
      '#.#####.#&#',
      '#..aA...G.#',
      '#########E#',
      '###########',
    ],
    guards: [{ facing: 'L', route: 'W', range: 5 }],
    maxEchoes: 3,
    loopTurns: 22,
    parEchoes: 3,
    reward: 0,
  },
  {
    // Four locks, and every key but the first is behind one. All four echoes, all at once, all
    // the way down and all the way back up. The other boxes belong to people who did nothing wrong.
    id: 'finale-5',
    act: 3,
    heading: "FOUNDERS' NIGHT · 5 OF 5",
    title: 'Box 1147',
    blurb:
      "Four locks between you and box 1147, and every key but the first is behind one of them. All four echoes, all at once, all the way down and all the way back up. Don't touch the other boxes. The dial on 1147 is the best in the building: four numbers, and the clicks are faint.",
    map: [
      '###########',
      '#a...SE..b#',
      '#####A#####',
      '#c........#',
      '#####B#####',
      '##d......##',
      '#####C#####',
      '#####.#####',
      '#####D#####',
      '###%...%###',
      '#####&#####',
      '###########',
    ],
    maxEchoes: 4,
    loopTurns: 26,
    parEchoes: 4,
    reward: 0,
  },
];

/** Which minigame a stage's `&` tiles run (default: safe, difficulty 3). Only a difficulty-3 panel can trip the alarm. */
export const FINALE_MINIGAMES: Record<string, { kind: MinigameKind; difficulty: 1 | 2 | 3 }> = {
  'finale-1': { kind: 'lockpick', difficulty: 2 }, // the staff locker
  'finale-2': { kind: 'panel', difficulty: 2 }, // the alarm
  'finale-3': { kind: 'echosafe', difficulty: 2 }, // Holden's desk safe: two dials, you and your echo
  'finale-4': { kind: 'lockpick', difficulty: 2 }, // the vault gate
  'finale-5': { kind: 'safe', difficulty: 3 }, // box 1147
};
