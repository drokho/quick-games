// Level 4: the first level on the frozen lake. A leviathan from the start; the tracker wakes with the first person.
// (Plain data; imports nothing.)
export const LEVEL_4 = {
  id: 'level-4', name: 'Thin ice', zone: 'lake',
  overworld: { order: 4, zone: 'lake', needs: 9 },
  briefing: { text: "A helicopter went down on the frozen lake. Its crew are sheltering in the fishing huts, and the medic's little boy is out there with them. Something on this side of the mountain follows footprints: bare ice hides yours, and the leviathan is slower under it, but the ice is bitterly cold and the dark patches crack if you walk on them." },
  mapSize: [4400, 5600],
  terrain: 'lake',
  terrainOpts: { thin: 18, drifts: 34 },
  monsters: [
    { type: 'leviathan', count: 1, wakeAtPeople: 0, far: 1400 },
    { type: 'tracker', count: 1, wakeAtPeople: 1, far: 900 }
  ],
  people: [
    { id: 'l4-mechanic', type: 'mech', name: 'Odile', kind: 'useful' },
    { id: 'l4-pilot', type: 'pilot', name: 'Jonas', kind: 'useful' },
    { id: 'l4-child', type: 'child', name: 'Milo', kind: 'rescue', family: 'l1-medic', relation: 'son' },
    { id: 'l4-panicker', type: 'panicker', name: 'Gus', kind: 'rescue' }
  ],
  escape: { type: 'helicopter' },
  grabHurt: 32,                 // health a grab costs here (34 if left out): the knob that sets how forgiving the level is
  loot: { supplyHuts: 12, bumps: 26, startLures: 2, startBoosts: 2 },
  tuning: {}
};
