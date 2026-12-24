// THE MONSTER REGISTRY (MONSTERS in registry.js). To add a kind of monster: write monsters/<name>.js
// with an object like leviathan.js has, ending `MONSTERS.<id> = <object>;`, and import it below.
// A level lists which ones it has (levels/index.js). Fields:
//   id, name
//   spawn(far)                  a new monster object about `far` from the player; it needs x, y, fed and whatever else it uses
//   update(m, dt, heard)        one frame. heard = { hearR, lureR } from noise.js; the rest it reads from G, F and noise.js.
//                               It must set F.near / F.nearHunting when it's the nearest, call monsterNear(m, dist, kind)
//                               for the party's skills, and call grab(m, G.player) when it catches you.
//   isAttacking(m), isChasing(m), isAfterYou(m)   what it's doing, for skills, the rumble and the tracker
//   daze(m), calm(m)            after a grab that didn't end the run; when the run is over
//   standDown(m), snapAt(m, x, y, tx, ty)   for an escape's ending: give up the hunt; come up and lunge at a point
//   marker(m)                   its tracker arrow: { x, y, color, letter, id: 'beast', danger, alert }
//   headR, rams(m)              optional, for running into buildings (walls.js): its head's radius; true while it's going at something
//   shape(m), drawTrail(m), drawFlat(m, shape), drawUpright(m, shape, put), drawTag(m), drawCatch(jaws)
import { F, G } from '../core/state.js';
import { hearRange, lureRange } from './noise.js';
import { MONSTERS } from '../registry.js';
import { headR, keepOut, pushOut, seeingStars, solids } from './walls.js';
import './leviathan.js';
import './tracker.js';
import './lurker.js';
import './giant.js';

export function spawnMonster(type, far, props) {
  const m = MONSTERS[type].spawn(far);
  m.type = type; Object.assign(m, props);
  if (!MONSTERS[type].noWalls) pushOut(m, headR(m) + 2);      // never under a building (walls.js)
  G.beasts.push(m);
  return m;
}
// the level's monsters: those there from the start, and those that wake once enough people are found
export function spawnMonsters() {
  G.woken = G.level.monsters.map(e => !e.wakeAtPeople);
  for (const e of G.level.monsters) if (!e.wakeAtPeople) for (let i = 0; i < (e.count || 1); i++) spawnMonster(e.type, e.far || 1400, e.props);
}
// How many people it takes to wake an entry's monsters this attempt. A level says it for its full
// list of people; with fewer out there (a replay: the rest are already saved) it scales, so a
// party of one or two still wakes what a full party would.
export const wakeAt = e => !e.wakeAtPeople ? 0 : Math.max(1, Math.min(e.wakeAtPeople, Math.round(e.wakeAtPeople * G.roles.length / (G.level.people.length || 1))));
// More wake once enough of the team has been found. Returns the types that woke (so the card can
// name them), or false if none did.
export function wakeIfDue() {
  const woke = [];
  G.level.monsters.forEach((e, i) => {
    if (G.woken[i] || G.party.length < wakeAt(e)) return;
    G.woken[i] = true; woke.push(e.type);
    for (let n = 0; n < (e.count || 1); n++) spawnMonster(e.type, e.far || 1100, e.props);
  });
  return woke.length ? woke : false;
}
export function updateMonsters(dt) {
  const heard = { hearR: hearRange(G.loud), lureR: lureRange() };
  F.near = 9999; F.nearHunting = false;
  for (const m of G.beasts) {
    if (MONSTERS[m.type].noWalls) { MONSTERS[m.type].update(m, dt, heard); continue; }   // (the giant: buildings do not stop it, it flattens them)
    if (seeingStars(m, dt)) continue;            // it ran into a building (walls.js)
    const ox = m.x, oy = m.y;
    MONSTERS[m.type].update(m, dt, heard);
    keepOut(m, ox, oy, dt);                      // buildings are solid to it
  }
  // a grab knocks every monster nearby back, dazed ones too: none of them may land under a building
  if (G.mode === 'play') { const list = solids(); for (const m of G.beasts) if (!MONSTERS[m.type].noWalls) pushOut(m, headR(m), list); }
}
export const kindOf = m => MONSTERS[m.type];
