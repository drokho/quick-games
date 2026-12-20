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
//   shape(m), drawTrail(m), drawFlat(m, shape), drawUpright(m, shape, put), drawTag(m), drawCatch(jaws)
import { F, G } from '../core/state.js';
import { hearRange, lureRange } from './noise.js';
import { MONSTERS } from '../registry.js';
import './leviathan.js';
import './tracker.js';

export function spawnMonster(type, far, props) {
  const m = MONSTERS[type].spawn(far);
  m.type = type; Object.assign(m, props);
  G.beasts.push(m);
  return m;
}
// the level's monsters: those there from the start, and those that wake once enough people are found
export function spawnMonsters() {
  G.woken = G.level.monsters.map(e => !e.wakeAtPeople);
  for (const e of G.level.monsters) if (!e.wakeAtPeople) for (let i = 0; i < (e.count || 1); i++) spawnMonster(e.type, e.far || 1400, e.props);
}
// More wake once enough of the team has been found. Returns true if any did.
export function wakeIfDue() {
  let woke = false;
  G.level.monsters.forEach((e, i) => {
    if (G.woken[i] || G.party.length < e.wakeAtPeople) return;
    G.woken[i] = true; woke = true;
    for (let n = 0; n < (e.count || 1); n++) spawnMonster(e.type, e.far || 1100, e.props);
  });
  return woke;
}
export function updateMonsters(dt) {
  const heard = { hearR: hearRange(G.loud), lureR: lureRange() };
  F.near = 9999; F.nearHunting = false;
  for (const m of G.beasts) MONSTERS[m.type].update(m, dt, heard);
}
export const kindOf = m => MONSTERS[m.type];
