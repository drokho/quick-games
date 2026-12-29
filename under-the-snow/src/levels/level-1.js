// Level 1: the research team on the pine slopes. A level is plain data; this file imports nothing.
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
  // Each entry: id (unique in the whole game), type (a kind from PEOPLE), name, kind ('useful': their
  // type has a camp benefit; 'rescue': someone to get home), and optionally family (the id of a relative
  // on any level) and relation ("daughter": how they're described next to that relative).
  people: [
    { id: 'l1-sci', type: 'sci', name: 'Ansel', kind: 'useful' },
    { id: 'l1-mech', type: 'mech', name: 'Rosa', kind: 'useful' },
    { id: 'l1-pilot', type: 'pilot', name: 'Mara', kind: 'useful' },
    { id: 'l1-medic', type: 'medic', name: 'Tomas', kind: 'useful' }
  ],
  // who is already in a cocoon when you arrive (a type from `people`): taken before you got here. Every level has one
  // (the owner's rule, 2026-12-24): see "Someone starts in a cocoon" in CLAUDE.md
  cocooned: 'sci',
  escape: { type: 'helicopter' },   // a kind from ESCAPES
  grabHurt: 24,                 // health a grab costs here (34 if left out): the knob that sets how forgiving the level is
  loot: {
    supplyHuts: 14,             // supply buildings on the map (besides the ones the team is in)
    bumps: 40                   // bumps in the snow to dig up
    // (what you carry in comes from the save, not the level: see meta/save.js `stock`)
  },
  // overrides for the tunable tables, by name (CURVE, TUNE, PACE, LURK, FIGHT, PULL): e.g. { CURVE: { speed: [...] } }
  tuning: {},
  // where it sits on the mountain map (src/meta/overworld.js): order along the path, the zone it's drawn
  // in, and how many people you must have saved in all before it opens
  overworld: { order: 1, zone: 'pines', needs: 0 },
  // PLAYED ON THE SNOWMOBILE (the owner, 2026-12-26: "you get dropped in, you get the ski, you pick up an person at a time and
  // bring them back to a central location"): sled/ferry.js. `on: false` puts the walking level above back, unchanged. What is
  // listed here replaces the same fields above.
  ferry: {
    on: true,
    mapSize: [6800, 8000],
    loot: { supplyHuts: 11, bumps: 26 },
    // the first person is a short, clear ride from the garage and on the way home; fewer trees everywhere (sled/ferry.js PLAN)
    plan: { first: [850, 1500, 700], trees: 470, groves: 22, lane: 85 },
    // kinder than the other levels (the owner, 2026-12-29): sled/ease.js. [until the first person is back, after that]
    ease: { cold: [0.35, 0.35], warmFloor: 10, hurt: [10, 14], hpFloor: 30, chase: [0.78, 0.9], second: 0.88, react: [0.6, 0.25], rest: [1.8, 1.5], run: [0.7, 0.8], daze: [1.8, 1.7], hold: 2.8, cocoon: 9, crashAt: 160, job: 0.6 },
    briefing: { text: 'A drilling company\'s research team went quiet on the pine slopes two nights ago. You will be dropped near their garage, where the company says a snowmobile is waiting. It carries one passenger: find all four and bring them back to the helicopter, one at a time. The helicopter won\'t start until someone fixes it. The leviathan has already taken one of them: Ansel is alive in a cocoon out on the snow.' }
  },
  // what the briefing card says before you drop in
  briefing: { text: 'A research team went quiet on the pine slopes two nights ago. Their helicopter is still on its pad, but it won\'t start. Find all four and get them to the helicopter. The leviathan has already taken one of them: Ansel is alive in a cocoon out on the snow.' }
};
