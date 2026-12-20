// THE LEVELS. A level is plain data; startMission(level) in level.js plays it. This file imports
// nothing but the other level files (one file per level), which import nothing at all.
import { LEVEL_4 } from './level4.js';
import { LEVEL_5 } from './level5.js';

// Level 1: the rescue test as it has been played so far.
export const LEVEL_1 = {
  id: 'level-1', name: 'The research team', zone: 'mountain',
  mapSize: [4400, 5800],        // the snowfield, in world units (a phone screen shows about 470 x 1500 of it)
  terrain: 'pines',             // 'pines' (plain snow) or a kind from world/terrain (e.g. 'lake'); options for it go in terrainOpts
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
export const LEVELS = [LEVEL_1];
LEVELS.push(LEVEL_4, LEVEL_5);      // zone 2, the frozen lake
export { LEVEL_4, LEVEL_5 };
