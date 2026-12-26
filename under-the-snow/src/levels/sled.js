// THE SUPPLY RUN: out of the military base on a snowmobile, to the cabins the storm emptied, for parts and
// supplies. Played from the base as often as you like after the raid (meta/sled/index.js runs it; it is not in
// LEVELS and not on the map). Plain data; imports nothing. The ground is laid out afresh every time
// (sled/ride.js makeSledMap); the riding, the crashes, the hunt and getting home are in sled/ride.js too.
export const SLED_LEVEL = {
  id: 'supply-run', name: 'Supply run', zone: 'pines',
  sled: true,
  mapSize: [6000, 7600],         // the base gate is at the bottom, in the middle
  terrain: 'pines',
  monsters: [{ type: 'leviathan', count: 1, wakeAtPeople: 0, far: 1700 }],   // more come the longer you are out: SLED.join
  people: [],
  escape: { type: 'sledgate' },
  grabHurt: 34,                  // health a catch costs: a third, as on the mountain
  loot: { supplyHuts: 0, bumps: 0, radio: false },
  tuning: {
    // on foot they hunt as they do on the middle of the mountain; riding, sled/ride.js sledHunt sets their pace
    CURVE: { speed: [1.12, 1.12, 1.12, 1.12, 1.12], turn: [1.5, 1.5, 1.5, 1.5, 1.5], react: [0.7, 0.7, 0.7, 0.7, 0.7], listen: [1.6, 1.6, 1.6, 1.6, 1.6], rest: [2.6, 2.6, 2.6, 2.6, 2.6] },
    // ...and they prowl wider, so stopping at a cabin does not gather all of them at its door
    LURK: { near: 240, far: 620, close: 0.14, comeBack: 1000 }
  }
};
