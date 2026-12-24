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
  tuning: {}
};
