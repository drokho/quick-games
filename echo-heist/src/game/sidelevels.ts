import type { LevelDef } from './sim';
import { SIDE_JOBS } from './jobs.ts';

/**
 * Side-job maps (one per SIDE_JOBS id; act = district for the art). Gear is allowed here, but
 * every job can be beaten without it: the known no-gear solutions live in solutions.ts and
 * `npm run verify-levels` checks them. `&` is the job's minigame tile (see SIDE_JOBS.minigame).
 */
const meta = (id: string) => SIDE_JOBS.find((j) => j.id === id)!;
const side = (id: string, d: Omit<LevelDef, 'id' | 'act' | 'title' | 'blurb' | 'reward' | 'heading'> & { blurb?: string }): LevelDef => {
  const m = meta(id);
  return { id, act: m.district, title: m.title, blurb: m.blurb, reward: 0, heading: 'SIDE JOB', ...d };
};

export const SIDE_LEVELS: LevelDef[] = [
  side('side-errand', {
    map: [
      '#########',
      '#S......#',
      '#...M...#',
      '#.M...M.#',
      '#......G#',
      '#######.#',
      '#######.#',
      '#######E#',
      '#########',
    ],
    marks: [
      { facing: 'R', route: 'RRLL' },
      { facing: 'U', route: 'W' },
      { facing: 'L', route: 'W' },
    ],
    guards: [
      { facing: 'L', route: 'W', range: 4 },
    ],
    maxEchoes: 1,
    loopTurns: 40,
    parEchoes: 1,
  }),
  side('side-cleaners', {
    map: [
      '#########',
      '#S..a...#',
      '#.......#',
      '###A#####',
      '#.......#',
      '#G.....$#',
      '#.......#',
      '#E......#',
      '#########',
    ],
    guards: [
      { facing: 'R', route: 'RRRRRRLLLLLL', range: 3 },
    ],
    lootArt: 'loot-wallet',
    maxEchoes: 1,
    loopTurns: 40,
    parEchoes: 1,
  }),
  side('side-cargo', {
    map: [
      '###########',
      '#S........#',
      '#.#######.#',
      '#G...$....#',
      '#.###.###.#',
      '#E........#',
      '###########',
    ],
    guards: [
      { facing: 'R', route: 'W', range: 6 },
    ],
    maxEchoes: 1,
    loopTurns: 40,
    parEchoes: 1,
  }),
  side('side-harbor', {
    map: [
      '#########',
      '#S.a...G#',
      '#.......#',
      '#.......#',
      '####A####',
      '#...G...#',
      '#&.....E#',
      '#########',
    ],
    guards: [
      { facing: 'L', route: 'W', range: 4 },
      { facing: 'R', route: 'RRRLLLLLLRRR', range: 2 },
    ],
    maxEchoes: 2,
    loopTurns: 30,
    parEchoes: 1,
  }),
  side('side-garden', {
    map: [
      '#########',
      '#S....M.#',
      '#..H....#',
      '#....M.$#',
      '#G......#',
      '#.#######',
      '#E#######',
      '#########',
    ],
    marks: [
      { facing: 'L', route: 'W' },
      { honest: true, facing: 'R', route: 'W' },
      { facing: 'U', route: 'W', optional: true },
    ],
    guards: [
      { facing: 'R', route: 'W', range: 5 },
    ],
    maxEchoes: 1,
    loopTurns: 40,
    parEchoes: 1,
  }),
  side('side-wallsafe', {
    map: [
      '#########',
      '#&.....E#',
      '#.......#',
      '###A#####',
      '#a..G...#',
      '#.......#',
      '#S......#',
      '#########',
    ],
    guards: [
      { facing: 'L', route: 'W', range: 3 },
    ],
    maxEchoes: 2,
    loopTurns: 30,
    parEchoes: 1,
  }),
  side('side-deposits', {
    map: [
      '###########',
      '#a...S...b#',
      '#####A#####',
      '#$...G...$#',
      '#.........#',
      '#####B#####',
      '#E...$....#',
      '###########',
    ],
    guards: [
      { facing: 'R', route: 'RRRRLLLLLLLLRRRR', range: 2 },
    ],
    maxEchoes: 2,
    loopTurns: 40,
    parEchoes: 1,
  }),
  side('side-alarmlogs', {
    map: [
      '#########',
      '#a.....S#',
      '#.......#',
      '#######A#',
      '#b......#',
      '#....G..#',
      '######B##',
      '#&.....E#',
      '#########',
    ],
    guards: [
      { facing: 'L', route: 'LLLLRRRR', range: 2 },
    ],
    maxEchoes: 2,
    loopTurns: 30,
    parEchoes: 2,
  }),
];

export const sideLevel = (id: string) => SIDE_LEVELS.find((l) => l.id === id);
