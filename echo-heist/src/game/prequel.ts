import type { LevelDef } from './sim';

/**
 * "The Honest Man": the paid prequel. Eight years before the main game you play Elliot Cole,
 * the insurance adjuster who found out Holden & Rowe forges loan papers to take families' homes.
 * He already knows the watch, so these jobs can ask for more echoes than the main game.
 *
 * Its own rules (see the LevelDef map legend in sim.ts):
 *  - "Take only what was taken": % is someone else's money. Step on it and the run is blown.
 *    Echoes can cross it (they can't keep anything). Honest folk (H) block a guard's view and
 *    wait for whoever stands in their way; never bump them from the side or behind.
 *  - Reverse heists: * is a drop (cabinet, mailbox, bed). Bump into it to deliver; only the
 *    live run can.
 */
export const PREQUEL_TITLE = 'The Honest Man';

const job = (n: number) => `THE HONEST MAN · JOB ${n}`;

/** A patrol that waits, walks in, and then stands its ground for good: police closing in. */
const closeIn = (wait: number, steps: string) => 'W'.repeat(wait) + steps + 'W'.repeat(60);

export const PREQUEL_LEVELS: LevelDef[] = [
  {
    // Aha: the plate is fenced in by money that isn't yours. An echo can walk over it.
    id: 'honest-claim',
    act: 3,
    heading: job(1),
    title: 'Claim #4471',
    blurb:
      "Holden & Rowe's records room, after midnight. Lift the Mercers' real loan file. You take back only what was stolen: step on anyone else's money and the run is blown. An echo can walk right over it. Echoes can't keep a thing.",
    map: [
      '#########',
      '#S..#.$.#',
      '#...A...#',
      '#%%.#####',
      '#a%.....#',
      '###G...E#',
      '#########',
    ],
    guards: [{ facing: 'R', route: 'RRRLLL', range: 3 }],
    lootArt: 'loot-bag',
    maxEchoes: 2,
    loopTurns: 30,
    parEchoes: 1,
    reward: 0,
  },
  {
    // Aha: the clerk's rounds go through the hall door. Hold it for him, then let it shut behind him.
    id: 'honest-deed',
    act: 2,
    heading: job(2),
    title: 'The Deed',
    blurb:
      'A heist in reverse. The county lost the Mercer deed the week the bank needed it lost. Put it back: bump the cabinet to file it. Only you can; an echo carries nothing. The night clerk walks his rounds through the hall door. Let him through, then shut it behind him.',
    map: [
      '###########',
      '#....A..G.#',
      '#.##a###*.#',
      '#.#######.#',
      '#S#######E#',
      '###########',
    ],
    guards: [{ facing: 'L', route: 'LLLLLLLRRRRRRR', range: 3 }],
    dropLabel: 'DEED',
    dropDone: 'FILED',
    dropHint: 'CABINET: bump into it to file the deed. Only you can, not an echo.',
    maxEchoes: 2,
    loopTurns: 30,
    parEchoes: 1,
    reward: 0,
  },
  {
    // Aha: stop the cleaner in front of the guard's lamp; everything behind her goes dark.
    id: 'honest-casing',
    act: 3,
    heading: job(3),
    title: 'Casing',
    blurb:
      "The bank at night. Copy the vault guards' rota off the duty-room board. The cleaner blocks the guard's lamp wherever she stands, and honest folk wait for whoever is in their way. Never brush past them from the side or behind.",
    map: [
      '###########',
      '#####G#####',
      '#S.....H..#',
      '#.###.###.#',
      '#.........#',
      '#E###a##A##',
      '########*##',
      '###########',
    ],
    guards: [{ facing: 'D', route: 'W', range: 4 }],
    marks: [{ facing: 'L', route: 'LLLLLRRRRR', honest: true }],
    dropLabel: 'ROTA',
    dropDone: 'COPIED',
    dropHint: 'ROTA BOARD: bump into it to copy the rota. Only you can, not an echo.',
    maxEchoes: 2,
    loopTurns: 24,
    parEchoes: 2,
    reward: 0,
  },
  {
    // Aha: one echo over the teller cage to hold the door, then two decoys: one gets chased
    // back to the lobby while the other ducks into the side passage and walks on to the plate.
    id: 'honest-vault-1',
    act: 3,
    heading: job(4),
    title: 'The Impossible Job I',
    blurb:
      "Into the vault. The door's plate sits behind the tellers' cash, and that money belongs to depositors. Past the door, the vault guard stares down the hall at anyone who comes through. Give him somebody to chase, and somewhere else to look.",
    map: [
      '###########',
      '#S...%a####',
      '#.#########',
      '#...A....G#',
      '#####.###b#',
      '#####B#####',
      '#####E#####',
      '###########',
    ],
    guards: [{ facing: 'L', route: 'W', range: 4 }],
    maxEchoes: 3,
    loopTurns: 26,
    parEchoes: 3,
    reward: 0,
  },
  {
    // Aha (the showpiece): every echo has a different job. One holds the way out, one drags the
    // guard onto the plate he guards, one stands in the open door after it dies, one holds the cage.
    id: 'honest-vault-2',
    act: 3,
    heading: job(5),
    title: 'The Impossible Job II',
    blurb:
      "The vault itself. The bank's cash sits behind two more locks, between the deposit boxes of people who did nothing wrong. All four echoes, all at once. The cameras will swear more than one man was inside.",
    map: [
      '###########',
      '#E...a.S###',
      '######A####',
      '#b%.....G.#',
      '#####B###c#',
      '####..%####',
      '###%C%#####',
      '###%$%#####',
      '###########',
    ],
    guards: [{ facing: 'L', route: 'W', range: 4 }],
    maxEchoes: 4,
    loopTurns: 34,
    parEchoes: 4,
    reward: 0,
  },
  {
    // Aha: an echo standing in the milkman's way holds him in his driveway, out of your lane.
    id: 'honest-envelopes',
    act: 0,
    heading: job(6),
    title: 'Envelopes',
    blurb:
      'Dawn on Larch Street, the first street of many. One envelope for every family the bank robbed. The neighbors are up early. Honest folk wait for whoever stands in their way, and you never brush past them. Not even the milkman.',
    map: [
      '###########',
      '##*#H#*####',
      '#S......HE#',
      '####*##.#*#',
      '###########',
    ],
    marks: [
      { facing: 'D', route: 'DRRRLLLU', honest: true },
      { facing: 'L', route: 'LDULLRRR', honest: true },
    ],
    dropLabel: 'ENVELOPES',
    dropHint: 'MAILBOX: bump into it to post an envelope. Only you can, not an echo.',
    maxEchoes: 2,
    loopTurns: 20,
    parEchoes: 1,
    reward: 0,
  },
  {
    // Aha: two decoys, two different moments. The first pulls the cop off the front step; the
    // second slips in behind you and is already in the alley when the back-door cop arrives.
    id: 'honest-milk',
    act: 0,
    heading: job(7),
    title: 'Milk',
    blurb:
      "The last night. You've told Dana you're going out for milk. Police are turning into the street, and more are coming round the back. Get the watch into Remy's hand and get out the back before they close in.",
    map: [
      '###########',
      '#####E#####',
      '#........G#',
      '#####.#####',
      '#*........#',
      '#####.#####',
      '#....G...S#',
      '#.........#',
      '###########',
    ],
    guards: [
      { facing: 'L', route: closeIn(10, 'LLLL'), range: 3 },
      { facing: 'L', route: 'W', range: 4 },
    ],
    dropLabel: 'WATCH',
    dropDone: 'FOR REMY',
    dropHint: "REMY'S BED: bump into it to put the watch in his hand. Only you can, not an echo.",
    maxEchoes: 3,
    loopTurns: 30,
    parEchoes: 2,
    reward: 0,
  },
];
