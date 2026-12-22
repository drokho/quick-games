// The mechanic: throws a noisemaker by himself when one closes in, and does the escape's repair job.
import { sfx } from '../../core/audio.js';
import { G } from '../../core/state.js';
import { clamp, dist } from '../../core/util.js';
import { PEOPLE } from '../../registry.js';
import { MAP_H, MAP_W } from '../../world/map.js';

export const MECH_RANGE = 200;       // the mechanic throws a noisemaker when one that's after you gets this close...
export const MECH_EVERY = 34;        // ...at most once every this many seconds
export const MECH_THROW = 150;       // how far from you his noisemaker lands

// The mechanic lobs a noisemaker of his own when a leviathan closes in: off to the side it's
// coming from and behind the way you're heading, so it pulls it off your line.
export function mechThrow(b) {
  const p = G.player, m = G.party.find(f => f.role.id === 'mech');
  const d = dist(b, p) || 1;
  let dx = (b.x - p.x) / d - p.fx, dy = (b.y - p.y) / d - p.fy, n = Math.hypot(dx, dy);
  if (n < 0.3) { dx = -p.fy; dy = p.fx; n = 1; }      // it's dead ahead: throw it out to the side
  G.shot = { x0: m.x, y0: m.y, x1: clamp(p.x + dx / n * MECH_THROW, 16, MAP_W - 16), y1: clamp(p.y + dy / n * MECH_THROW, 16, MAP_H - 16), t: 0 };
  G.mechCd = MECH_EVERY;
  G.pops.push({ x: m.x, y: m.y - 18, t: G.t, text: 'NOISEMAKER!' });
  sfx.throw();
}

export const mechanic = {
  id: 'mech', name: 'Mechanic', the: 'the mechanic', letter: 'M', color: '#e08a1e',
  joinText: 'throws a noisemaker of their own when a monster gets close, and will fix the helicopter',
  recharge: { cd: 'mechCd', every: MECH_EVERY, readyText: 'NOISEMAKER READY', color: '#2fc4b4' },
  // at camp: what a saved mechanic gives every later mission
  benefit: { text: 'Repairs and other escape jobs take 15% less time', apply(run) { run.fixTime *= 0.85; } },
  // (not while he's busy with the escape's job)
  onMonsterNear(f, b, dp, kind) {
    if (G.mechCd <= 0 && !f.seized && !f.decoy && !G.fix.started && !G.inside && !G.lure && !G.shot && dp < MECH_RANGE && kind.isAfterYou(b)) mechThrow(b);
  }
};
PEOPLE.mech = mechanic;
