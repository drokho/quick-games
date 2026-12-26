// Level 2: the buried truck. Plain data; imports nothing. (The fields are described in levels/index.js.)
export const LEVEL_2 = {
  id: 'level-2', name: 'The buried truck', zone: 'pines',
  mapSize: [3600, 5000],          // narrower and shorter than level 1: less walking, less room to run
  terrain: 'pines',
  monsters: [
    { type: 'leviathan', count: 1, wakeAtPeople: 0, far: 1250 },
    { type: 'leviathan', count: 1, wakeAtPeople: 3, far: 1000, props: { second: true } }
  ],
  // id: unique in the whole game; type: a kind from PEOPLE; kind: 'useful' (has a skill) or 'rescue'
  people: [
    { id: 'l2-driver', type: 'driver', name: 'Hank', kind: 'useful' },
    { id: 'l2-sci', type: 'sci', name: 'Dr. Okafor', kind: 'useful' },
    { id: 'l2-medic', type: 'medic', name: 'Dr. Vance', kind: 'useful' },
    { id: 'l2-neighbor', type: 'neighbor', name: 'Mrs. Alder', kind: 'rescue', family: 'l2-driver', relation: 'mother' }   // Hank's mother
  ],
  cocooned: 'neighbor',           // Mrs. Alder is in a cocoon when you arrive
  escape: { type: 'truck' },
  grabHurt: 25,                 // health a grab costs here (34 if left out): the knob that sets how forgiving the level is
  loot: { supplyHuts: 11, bumps: 34 },
  // a little harder than level 1: it reacts and guesses slightly better at every step
  tuning: {},                     // the shipped curve: the narrow map is what makes this one harder (a raised curve won bots 1 in 4)
  overworld: { order: 2, zone: 'pines', needs: 3 },
  briefing: {
    text: "The logging road is gone under the snow, and Hank's truck with it. Hank can dig it out and get it started, but he won't leave without his mother. Find all four and bring them to the truck; the digging is loud, so keep the leviathan off the truck. The leviathan has already taken Mrs. Alder: she is alive in a cocoon out on the snow."
  },
  // PLAYED ON THE SNOWMOBILE (sled/ferry.js): what is listed here replaces the same fields above. `plan`: where things are.
  // What makes this one different: a thick wood with one old road through it. The road is quick and clear, and marked with poles;
  // the people are off among the trees, where you have to thread your way and so does a leviathan.
  ferry: {
    on: true,
    mapSize: [5200, 8800],
    monsters: [
      { type: 'leviathan', count: 1, wakeAtPeople: 0, far: 1250 },
      { type: 'leviathan', count: 1, wakeAtPeople: 2, far: 1000, props: { second: true } }     // (a person sooner than on foot)
    ],
    loot: { supplyHuts: 10, bumps: 24 },
    plan: { start: 'drift', home: [0.5, 0.47, 200, 100], side: [0, 0], down: [1250, 1450], land: [190, 240], nearStart: 300, first: [1250, 1950, 900], ring: [1700, 3300], apart: 1150, huts: [700, 3300], hutApart: 560,
      road: 1050, trees: 1500, groves: 70, gap: 84,
      card: { id: 'road', text: 'The old logging road runs under the snow here. Orange poles mark it, and no trees stand on it, so you can ride fast. The people are off in the woods on either side. Go slowly among the trees.' } },
    briefing: { text: "The logging road is gone under the snow, and Hank's truck with it. There is a snowmobile by the side of the road, and it carries one passenger: find all four and bring them back to the truck, one at a time. Hank can dig the truck out and get it started, but he won't leave without his mother. The digging is loud, so keep the leviathans off the truck. The leviathan has already taken Mrs. Alder: she is alive in a cocoon out on the snow." }
  }
};
