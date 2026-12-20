// THE LEVELS. A level is plain data; startMission(level) in level.js plays it. This file imports only
// other level files, which are plain data too and import nothing.
import { LEVEL_2 } from './level2.js';
import { LEVEL_3 } from './level3.js';
export { LEVEL_2, LEVEL_3 };

// Level 1: the rescue test as it has been played so far.
export const LEVEL_1 = {
  id: 'level-1', name: 'The research team', zone: 'mountain',
  mapSize: [4400, 5800],        // the snowfield, in world units (a phone screen shows about 470 x 1500 of it)
  terrain: 'pines',             // only 'pines' exists so far
  // What's under the snow. type: a kind from MONSTERS; count; wakeAtPeople: how many people must be found
  // before they wake (0 = there from the start); far: how far from you they start; props: set on each one.
  monsters: [
    { type: 'leviathan', count: 1, wakeAtPeople: 0, far: 1400 },
    { type: 'leviathan', count: 1, wakeAtPeople: 3, far: 1100, props: { second: true } }   // a second one wakes with the third person
  ],
  // who there is to find (kinds from PEOPLE); each waits in a building of their own
  people: [{ type: 'sci' }, { type: 'mech' }, { type: 'pilot' }, { type: 'medic' }],
  escape: { type: 'helicopter' },   // a kind from ESCAPES
  loot: {
    supplyHuts: 14,             // supply buildings on the map (besides the ones the team is in)
    bumps: 40,                  // bumps in the snow to dig up
    startLures: 2, startBoosts: 2
  },
  // overrides for the tunable tables, by name (CURVE, TUNE, PACE, LURK, FIGHT, PULL): e.g. { CURVE: { speed: [...] } }
  tuning: {}
};
// Levels 2 and 3 (their own files) also carry:
//   overworld: { order, zone, needs }   where it sits on the map of levels, and the survivors needed to unlock it
//   briefing: { text }                  two or three sentences shown before it starts
//   and on each person: id (unique in the whole game), name, kind: 'useful' | 'rescue', family (a relative's id)
export const LEVELS = [LEVEL_1, LEVEL_2, LEVEL_3];
