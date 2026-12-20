// The game's state: everything about the mission in progress lives on G. This module imports
// nothing, so anything can import it.

export const G = {
  mode: 'title',        // title | play | dying | over | won | meta (a screen from src/meta/ is up: map, briefing, camp, result)
  t: 0, time: 0, warm: 100, hp: 100, started: false,
  player: null, party: [], path: [], beasts: [], huts: [], scenery: [], pad: null,
  prints: [], parts: [], rings: [], flakes: [], zaps: [],
  lures: 0, boosts: 0, boost: 0, boostOf: 1, lure: null, shot: null, inside: null, medicCd: 0, mechCd: 0, padNote: 0,
  fix: null, atPad: false, drop: null,
  bumps: [], holes: [], dig: null, digging: false, dug: 0, sticks: 0, sq: null, finds: [],
  pace: 0, loud: 0, end: null, coldT: 0,
  slabs: [], pops: [], jaws: null, slow: 0, closeCalls: 0, safe: 0,
  shake: 0, dieT: 0, overT: 0, cause: '',
  // the mission being played (see level.js): its definition, the people to find, the way out
  level: null, roles: [], escape: null, woken: [],
  // what the people you've already saved give you this mission (set in reset() from the level's `bonuses`):
  // speed (x walking speed), fixTime (x the escape job's seconds), medicEvery (x the medic's recharge),
  // lures / boosts (extra to start with), shows ({ noiseRing, monsterMood } on from the start)
  bonus: { speed: 1, fixTime: 1, medicEvery: 1, lures: 0, boosts: 0, shows: {} }
};

// This frame: set by update() in level.js as it goes, read by the pieces it calls.
export const F = {
  dt: 0,                // seconds this step (already slowed during a close call)
  playing: false,       // G.mode was 'play' when the step began
  dir: null,            // which way you asked to go: [x, y, pace] or null
  pace: 0, moved: false,
  near: 9999,           // how far off the nearest monster is...
  nearHunting: false    // ...and whether it's after something
};
