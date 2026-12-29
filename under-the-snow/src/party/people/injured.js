// The injured one: someone to rescue who can barely walk. Everyone goes at their pace, unless
// the medic is with you: she straps the leg up and they keep up.
import { G } from '../../core/state.js';
import { drawRole } from '../figure.js';
import { PEOPLE } from '../../registry.js';

export const INJURED_SLOW = 0.75;    // everyone's walking speed with the injured one along and no medic

const medicHere = () => G.party.some(f => f.role.id === 'medic' && !f.gone);

export const injured = {
  id: 'injured', name: 'Injured', the: 'the injured one', letter: 'I', color: '#6c7f93', kind: 'rescue',
  harder: 'slows the whole group down until the medic is with you', harderRide: 'walks slowly, so stop close by',
  joinText: 'can barely walk, and everyone goes at their pace. With the medic along they keep up',
  get speed() { return medicHere() ? 1 : INJURED_SLOW; },
  // a grey coat, a bandaged head, and a crutch they lean on until the medic has seen to them
  look(x, y, fx, step, sc) { drawRole(injured, x, y, fx, step, sc, { limp: !medicHere() }); }
};
PEOPLE.injured = injured;
