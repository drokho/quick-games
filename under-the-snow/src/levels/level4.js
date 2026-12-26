// Level 4: the first level on the frozen lake. A leviathan and the tracker from the start.
// (Plain data; imports nothing.)
export const LEVEL_4 = {
  id: 'level-4', name: 'Thin ice', zone: 'lake',
  overworld: { order: 4, zone: 'lake', needs: 9 },
  briefing: { text: "A helicopter went down on the frozen lake. Its crew are sheltering in the fishing huts, and the medic's little boy is out there with them. A second monster on this side of the mountain follows footprints. Bare ice hides yours, and the leviathan is slower under the ice, but the ice is bitterly cold and the dark patches crack if you walk on them. Gus was taken before you got here: he is alive in a cocoon out on the snow." },
  mapSize: [4400, 5600],
  terrain: 'lake',
  terrainOpts: { thin: 18, drifts: 34 },
  monsters: [
    { type: 'leviathan', count: 1, wakeAtPeople: 0, far: 1400 },
    { type: 'tracker', count: 1, wakeAtPeople: 0, far: 1100 }
  ],
  people: [
    { id: 'l4-mechanic', type: 'mech', name: 'Odile', kind: 'useful' },
    { id: 'l4-pilot', type: 'pilot', name: 'Jonas', kind: 'useful' },
    { id: 'l4-child', type: 'child', name: 'Milo', kind: 'rescue', family: 'l1-medic', relation: 'son' },
    { id: 'l4-panicker', type: 'panicker', name: 'Gus', kind: 'rescue' }
  ],
  cocooned: 'panicker',           // Gus is in a cocoon when you arrive
  escape: { type: 'helicopter' },
  grabHurt: 24,                 // health a grab costs here (34 if left out): the knob that sets how forgiving the level is
  loot: { supplyHuts: 12, bumps: 26 },
  tuning: {},
  // PLAYED ON THE SNOWMOBILE (sled/ferry.js). What makes this one different: the ice. The helicopter and most of the people are out
  // on it, the machine slides there, and the tracker follows the track you leave everywhere else.
  ferry: {
    on: true,
    mapSize: [7000, 7400],
    terrainOpts: { top: 700, bottom: 1500, side: 300, thin: 26, drifts: 26, island: [260, 215] },
    loot: { supplyHuts: 11, bumps: 24 },
    plan: { start: 'tarp', home: [0.5, 0.42, 300, 100], side: [100, 700], down: [2850, 3000], land: [170, 220], nearStart: 300, first: [1450, 2500, 1500], ring: [1500, 2700], apart: 1300, huts: [750, 2900], where: 'ice', trees: 900 },
    briefing: { text: "A helicopter came down on the frozen lake. Its crew are sheltering in the fishing huts, and the medic's little boy is out there with them. There is a snowmobile under a tarpaulin on the shore, and it carries one passenger: bring all four back to the helicopter, one at a time. A second monster on this side of the mountain follows tracks, and a snowmobile leaves plenty. It leaves none on bare ice, but it slides there, and the dark patches crack if you ride over them. Gus was taken before you got here: he is alive in a cocoon out on the snow." }
  }
};
