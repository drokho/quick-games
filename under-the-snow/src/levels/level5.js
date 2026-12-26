// Level 5: a bigger lake with more thin ice, five people, and one of them hurt.
// (Plain data; imports nothing.)
export const LEVEL_5 = {
  id: 'level-5', name: 'The far shore', zone: 'lake',
  overworld: { order: 5, zone: 'lake', needs: 13 },
  briefing: { text: "The ice-research camp on the far side of the lake has gone quiet. Five people are still out there, and one of them can barely walk: find the medic early and she can help him keep up. There is more thin ice here, and two monsters hunting: the leviathan by sound, the tracker by your footprints. And something new: not every bump in the snow on these shores is a bump. Watch for the ones that breathe. Walt was taken before you got here: he is alive in a cocoon out on the snow." },
  mapSize: [4800, 6600],
  terrain: 'lake',
  terrainOpts: { thin: 30, drifts: 44, holes: 12 },
  monsters: [
    { type: 'leviathan', count: 1, wakeAtPeople: 0, far: 1400 },
    { type: 'tracker', count: 1, wakeAtPeople: 1, far: 900 },
    { type: 'leviathan', count: 1, wakeAtPeople: 4, far: 1100, props: { second: true } },
    { type: 'lurker', count: 2, wakeAtPeople: 0 }      // lying in wait on the snow from the start, looking like bumps (never under bare ice)
  ],
  people: [
    { id: 'l5-scientist', type: 'sci', name: 'Ines', kind: 'useful' },
    { id: 'l5-mechanic', type: 'mech', name: 'Bram', kind: 'useful' },
    { id: 'l5-pilot', type: 'pilot', name: 'Kaya', kind: 'useful' },
    { id: 'l5-medic', type: 'medic', name: 'Noor', kind: 'useful' },
    { id: 'l5-injured', type: 'injured', name: 'Walt', kind: 'rescue', family: 'l5-pilot', relation: 'father' }
  ],
  cocooned: 'injured',            // Walt is in a cocoon when you arrive (never a scientist: the only scientist found in one is Ansel, on level 1)
  escape: { type: 'helicopter' },
  grabHurt: 32,                 // health a grab costs here (34 if left out): the knob that sets how forgiving the level is
  loot: { supplyHuts: 14, bumps: 30 },
  tuning: {},
  // PLAYED ON THE SNOWMOBILE (sled/ferry.js). What makes this one different: the helicopter is on an island in the middle of the lake
  // and everybody is on the shore round it, so every trip crosses the ice both ways and ends among bumps, some of them alive.
  ferry: {
    grabHurt: 24,
    on: true, bumpy: true,        // (bumps are something to hit: sled/ride.js)
    mapSize: [7600, 8400],
    terrainOpts: { top: 1900, bottom: 2100, side: 1050, thin: 34, drifts: 22, holes: 12, island: [430, 340] },
    loot: { supplyHuts: 13, bumps: 60 },
    plan: { start: 'left', home: [0.5, 0.49, 250, 100], side: [100, 700], down: [2650, 2800], land: [190, 240], nearStart: 300, first: [2250, 3300, 1300], ring: [2300, 3700], apart: 1500, huts: [1500, 3800], where: 'shore', trees: 900 },
    briefing: { text: "The ice-research camp on the far side of the lake has gone quiet, and its helicopter is standing on an island in the middle. Five people are out on the shores. Someone left a snowmobile near where you will land, with its lamp still on. It carries one passenger: bring them back to the island, one at a time. The leviathan hunts by sound and the tracker by your trail. And something new: not every bump in the snow on these shores is a bump. Watch for the ones that breathe. Walt can barely walk, and he was taken before you got here: he is alive in a cocoon out on the snow." }
  }
};
