// The medic: gives everyone a burst of speed when a monster that's chasing you closes in.
import { buzz } from '../../run.js';
import { sfx } from '../../core/audio.js';
import { G } from '../../core/state.js';
import { drawFigure } from '../train.js';
import { PEOPLE } from '../../registry.js';

export const MEDIC_RANGE = 150;      // the medic gives everyone a burst of speed when one that's after you gets this close...
export const MEDIC_EVERY = 25;       // ...at most once every this many seconds
export const MEDIC_BURST = 4;        // seconds his burst lasts (a boost, a bit shorter)

// The medic's burst: the same thing for a little less time, when a leviathan that's after you closes in.
export function medicBurst() {
  const m = G.party.find(f => f.role.id === 'medic');
  if (G.boost < MEDIC_BURST) { G.boost = G.boostOf = MEDIC_BURST; }
  G.medicCd = MEDIC_EVERY * G.bonus.medicEvery;
  G.pops.push({ x: m.x, y: m.y - 18, t: G.t, text: 'SPEED BURST!', gold: true });
  sfx.boost(); buzz('light');
}

export const medic = {
  id: 'medic', name: 'Medic', the: 'the medic', letter: '+', color: '#d6457a',
  joinText: 'gives everyone a burst of speed when it gets close',
  recharge: { cd: 'medicCd', every: MEDIC_EVERY, readyText: 'BURST READY', color: '#ffc21f' },
  // at camp: what a saved medic gives every later mission
  benefit: { text: 'The medic\'s speed burst recharges 20% faster', apply(run) { run.medicEvery *= 0.8; } },
  // a white coat with a red cross
  look(x, y, fx, step, sc) { drawFigure(x, y, fx, step, '#f4f6f8', '#d2262b', sc, 0, true); },
  onMonsterNear(f, b, dp, kind) {
    if (G.medicCd <= 0 && !f.seized && !G.inside && dp < MEDIC_RANGE && kind.isChasing(b)) medicBurst();
  }
};
PEOPLE.medic = medic;
