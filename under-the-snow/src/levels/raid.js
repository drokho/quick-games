// THE DESCENT: the escape from the camp after the raid (the end of the first mountain). It is not on
// the map and not in LEVELS: meta/raid/index.js plays it when the story gets there. Plain data; imports nothing.
//   A long run down the slope with the four you first rescued. The giant leviathan that destroyed the camp
// ploughs along behind you (monsters/giant.js): anything it reaches is lost. Three things happen on the
// way whatever you do (raid/descent.js): the mechanic frees a jammed gate and is taken at it, the pilot
// draws the leviathans off and is taken, the medic goes back for someone and is taken. The scientist is
// never touched. Then the radio: a helicopter from the base at the foot of the mountain.
export const RAID_LEVEL = {
  id: 'raid-descent', name: 'The descent', zone: 'pines',
  raid: true,                    // laid out by raid/descent.js `makeRaidMap`, with the party already with you
  mapSize: [2400, 9400],         // a corridor: you start at the bottom of it (the wrecked camp) and run to the top
  terrain: 'pines',
  monsters: [
    { type: 'leviathan', count: 3, wakeAtPeople: 0, far: 1000 },
    { type: 'giant', count: 1, wakeAtPeople: 0 }
  ],
  people: [{ type: 'sci' }, { type: 'mech' }, { type: 'pilot' }, { type: 'medic' }],
  escape: { type: 'descent' },
  grabHurt: 26,                  // health a grab costs (level 5 is 32: here there are more of them and nowhere to wait)
  loot: { supplyHuts: 0, bumps: 0, radio: false },   // (the radio comes on when it is only you and the scientist: raid/descent.js)
  // the leviathans of the squadron hunt the same from start to finish (the tables are read by how many people are with you)
  tuning: { CURVE: { speed: [1.15, 1.15, 1.15, 1.15, 1.15], turn: [1.5, 1.5, 1.5, 1.5, 1.5], react: [0.56, 0.56, 0.56, 0.56, 0.56], listen: [1.5, 1.5, 1.5, 1.5, 1.5], rest: [2.1, 2.1, 2.1, 2.1, 2.1] } }
};

// THE SAME, ON THE CAMP'S THREE SNOWMOBILES (the owner, 26 Dec 2026): raid/sleds.js. The run on foot above is kept behind a switch
// in the test build until the owner has approved this one.
export const RAID_RIDE = {
  ...RAID_LEVEL, ride: true,
  mapSize: [2600, 20600],
  monsters: [{ type: 'leviathan', count: 3, wakeAtPeople: 0, far: 1300 }, { type: 'giant', count: 1, wakeAtPeople: 0 }],
  people: [{ type: 'sci' }, { type: 'mech' }, { type: 'mate' }, { type: 'pilot' }, { type: 'medic' }]
};
