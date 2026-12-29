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
  noiseBoost: 0,        // extra distance you're heard from this frame (thin ice cracking, a shout); set to 0 each frame by terrainUpdate
  trackerTold: false,   // the tracker's explanation has been shown this run (monsters/tracker.js)
  lurkerTold: false,    // the lurker's explanation has been shown this run (monsters/lurker.js)
  lake: null,           // the frozen lake's layout on a 'lake' level (world/terrain/lake.js), else null
  slabs: [], pops: [], jaws: null, slow: 0, closeCalls: 0, bonks: 0 /* times a monster ran into a building */, safe: 0,
  shake: 0, dieT: 0, overT: 0, cause: '',
  // losing people (party/losses.js): ids taken (dragged away), where each struggle was, who it has hold of, who it's about to reach;
  // haul = someone being dragged off now, furrows = the grooves that leaves, away = monsters gone under with someone ({ m, left })
  haul: null, furrows: [], away: [],
  // this attempt at the level (level.js applyLevel, from the save): { away: [types already saved], cocoons: [types taken earlier], noVehicle, forFun }
  attempt: {}, cocoons: [], cocoon: null, cocoonTold: false, freed: [],
  lost: [], scuffs: [], seize: null, mark: null, markT: 0, seizeTold: false, seizeAt: -999, saves: 0,
  // the radio (escapes/radio.js): the pickup on its way, its ending, and how you got out if not by the level's escape
  radio: null, rend: null, method: null,
  // devices, the belt, health packs, parts and the page (world/devices.js): the device kinds on your belt, how many of each
  // (noisemakers stay in G.lures), health packs carried and their limit, what is set aside for camp, parts picked up,
  // seconds left of the trail sweeper and the heat pack, how many of each device were used, the page in this level's chests
  belt: ['noise'], dev: {}, kits: 0, kitCap: 3, kitCd: 0, toCamp: { dev: {}, kits: 0 }, partsGot: { elec: 0, engine: 0, scrap: 0 },
  sweep: 0, heat: 0, ping: 0 /* seconds a ground pinger's finds stay shown */, used: {}, page: null,
  raid: null,           // the descent after the raid (raid/descent.js): its stage, the gate, who is called what; null on every other level
  sled: null,           // a supply run on the snowmobile (sled/ride.js): the machine, whether you are on it; null on every other level
  garage: null,         // the garage the snowmobile starts in on a level played on it: { x, y, k (door, 0 to 1), open } (sled/ferry.js)
  tut: null,            // the first play (core/tutorial.js): its state while level 1 is being played as the guided intro, else null
  // the mission being played (see level.js): its definition, the people to find, the way out
  level: null, roles: [], escape: null, woken: [],
  // what the people you've already saved give you this mission (set in reset() from the level's `bonuses`):
  // speed (x walking speed), fixTime (x the escape job's seconds), medicEvery (x the medic's recharge, on foot),
  // steer (x how sharply the snowmobile turns), kitHeal (health on top of what a health pack gives),
  // lures / boosts (extra to start with), shows ({ hearRing, monsterMood } on from the start)
  bonus: { speed: 1, fixTime: 1, medicEvery: 1, steer: 1, kitHeal: 0, lures: 0, boosts: 0, shows: {} }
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
