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
  },
  // PLAYED ON THE SNOWMOBILE (sled/ferry.js). What makes this one different: wide open slopes. Hardly a tree, long rides at full
  // speed, nothing to slow the leviathans down either; the garage is at the top and everybody is below it.
  ferry: {
    on: true,
    mapSize: [8200, 7800],
    monsters: [
      { type: 'leviathan', count: 2, wakeAtPeople: 0, far: 1300 },                               // two from the start: there is room to outrun them
      { type: 'leviathan', count: 1, wakeAtPeople: 3, far: 1100, props: { second: true } }
    ],
    loot: { supplyHuts: 13, bumps: 30 },
    plan: { start: 'chute', home: [0.5, 0.3, 500, 120], side: [300, 1000], down: [1500, 1800], land: [170, 220], nearStart: 320, first: [1400, 2400, 1100], ring: [2000, 3700], apart: 1500, huts: [800, 3500], hutApart: 700,
      trees: 250, groves: 11, rocks: 0.6,
      card: { id: 'open', text: 'These slopes are wide open. You can ride flat out nearly all the way, but there are no trees here to slow a leviathan down. When one is close behind, do not stop: turn hard, or lead it round a rock.' } },
    briefing: { text: 'The ski patrol locked its snowmobiles in a garage at the top of the run. One is coming down with you by parachute, but it only carries two, and there will be five of you: to ride out together you need the ones in the garage. Find all four and bring them up to the garage, one at a time. Wren can force the door, given time and a lot of noise, so keep the leviathans away from it until it gives. The leviathans have already taken Dr. Brandt, who is alive in a cocoon out on the snow.' }
  }
};
