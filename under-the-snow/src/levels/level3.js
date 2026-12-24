// Level 3: the snowmobile garage. Plain data; imports nothing. (The fields are described in levels/index.js.)
export const LEVEL_3 = {
  id: 'level-3', name: 'The snowmobile garage', zone: 'pines',
  mapSize: [5000, 5200],          // wider than level 1: the team is spread out sideways
  terrain: 'pines',
  monsters: [
    { type: 'leviathan', count: 1, wakeAtPeople: 0, far: 1200 },
    { type: 'leviathan', count: 1, wakeAtPeople: 2, far: 1100, props: { second: true } }   // the second one wakes a person sooner
  ],
  people: [
    { id: 'l3-lock', type: 'lock', name: 'Wren', kind: 'useful' },
    { id: 'l3-pilot', type: 'pilot', name: 'Captain Ito', kind: 'useful' },
    { id: 'l3-mech', type: 'mech', name: 'Sal', kind: 'useful' },
    { id: 'l3-medic', type: 'medic', name: 'Dr. Brandt', kind: 'useful' }
  ],
  cocooned: 'medic',              // Dr. Brandt is in a cocoon when you arrive
  escape: { type: 'garage' },
  grabHurt: 28,                 // health a grab costs here (34 if left out): the knob that sets how forgiving the level is
  loot: { supplyHuts: 16, bumps: 46 },   // a wider map with more on it to find
  tuning: {
    CURVE: {
      speed: [1.11, 1.14, 1.17, 1.21, 1.26],
      turn:  [1.38, 1.45, 1.53, 1.61, 1.68],
      react: [0.66, 0.60, 0.54, 0.48, 0.43],
      guess: [0.48, 0.44, 0.40, 0.36, 0.33]
    }
  },
  overworld: { order: 3, zone: 'pines', needs: 6 },
  briefing: {
    text: 'The ski patrol kept its snowmobiles in a garage at the top of the run, and the door is locked. Wren can force it, given time and a lot of noise. Find all four, get them to the garage, and keep the leviathans away from the door until it gives. The leviathans have already taken Dr. Brandt, who is alive in a cocoon out on the snow.'
  }
};
