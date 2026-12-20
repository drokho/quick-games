// The injured one: someone to rescue who can barely walk. Everyone goes at their pace, unless
// the medic is with you: she straps the leg up and they keep up.
import { G } from '../../core/state.js';
import { Y, ctx } from '../../core/view.js';
import { drawFigure } from '../train.js';
import { PEOPLE } from '../../registry.js';

export const INJURED_SLOW = 0.75;    // everyone's walking speed with the injured one along and no medic

const medicHere = () => G.party.some(f => f.role.id === 'medic' && !f.gone);

export const injured = {
  id: 'injured', name: 'Injured', the: 'the injured one', letter: 'I', color: '#6c7f93', kind: 'rescue',
  harder: 'slows the whole group down until the medic is with you',
  joinText: 'can barely walk, and everyone goes at their pace. With the medic along they keep up',
  get speed() { return medicHere() ? 1 : INJURED_SLOW; },
  // a grey coat, a bandaged head, and a crutch they lean on until the medic has seen to them
  look(x, y, fx, step, sc) {
    const helped = medicHere(), gy = Y(y);
    if (!helped) {
      ctx.strokeStyle = '#6b5235'; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x + fx * 8, gy); ctx.lineTo(x + fx * 6, gy - 20 * sc); ctx.moveTo(x + fx * 3, gy - 20 * sc); ctx.lineTo(x + fx * 9, gy - 20 * sc); ctx.stroke();
    }
    drawFigure(x, y, fx, helped ? step : step * 0.45, '#6c7f93', '#f4f6f8', sc, 0);
    ctx.fillStyle = '#d2262b'; ctx.fillRect(x + fx * 1.2 - 1.2, gy - 31.5 * sc, 2.4, 2.4);   // a spot of red on the bandage
  }
};
PEOPLE.injured = injured;
